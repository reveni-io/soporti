import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import { GUARD_IDS_SEPARATOR, JEV_CHECK_ANSWERED } from '../constants.js'
import { countCasesByGuardSince, countSentRepliesByGuardSince } from '../db/legal-cases.js'
import { countJevCallsByProjectSince, countJevCallsBySetVersion } from '../db/jev-calls.js'
import {
  deleteJevDocument,
  getJevDocument,
  getLatestJevSave,
  listJevSetVersions,
  saveJevDocument,
} from '../db/jev-documents.js'
import { runJevCheck } from '../jev/check.js'
import { JevApiError, listModels } from '../jev/client.js'
import {
  defaultJevDocument,
  isGuardId,
  isJevDocument,
  parseGuardName,
  parseJevDocument,
  parseJevSet,
  planJevSave,
} from '../jev/documents.js'
import { findGuardByName, listGuards } from '../guards/registry.js'
import { isConfigured, setJevApiKey } from '../jev/settings.js'

const CUSTOM_GUARD_PREFIX = 'guard-'
const CUSTOM_GUARD_ID_BYTES = 4
const MAX_API_KEY_LENGTH = 300
const WHITESPACE_RE = /\s/
const PAGE_RE = /^[1-9]\d{0,5}$/
const NO_KEY_TEST_MESSAGE = 'No API key saved. Save the key above and test again.'
const USAGE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

const router = Router()

function parseApiKey(value) {
  if (typeof value !== 'string') return { error: '"apiKey" must be a string (empty to remove it).' }

  const apiKey = value.trim()
  if (apiKey.length > MAX_API_KEY_LENGTH || WHITESPACE_RE.test(apiKey)) {
    return { error: 'That does not look like a valid Jev API key.' }
  }

  return { value: apiKey }
}

function parseRestoredFrom(value) {
  if (value === undefined || value === null) return { value: null }
  if (!Number.isInteger(value) || value < 1) return { error: '"restoredFrom" must be a set version.' }

  return { value }
}

function parseSaveRequest(id, body) {
  if (!Number.isInteger(body?.rev) || body.rev < 0) return { error: '"rev" must be the version you edited.' }

  const restoredFrom = parseRestoredFrom(body.restoredFrom)
  if (restoredFrom.error) return restoredFrom

  if (!isPlainObject(body.data)) return { error: '"data" must be an object.' }

  const data = parseJevDocument(id, { ...defaultJevDocument(id), ...body.data })
  if (data.error) return data

  return { value: { rev: body.rev, data: body.data, restoredFrom: restoredFrom.value } }
}

function parseTryRequest(body) {
  if (!isPlainObject(body?.set)) return { error: '"set" must be an object.' }
  if (typeof body.text !== 'string' || body.text.trim() === '') return { error: 'Write a text to check.' }

  const set = parseJevSet(body.set)
  if (set.error) return set

  return { value: { set: set.value, text: body.text.trim() } }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function planMergedSave(id, current, { data, restoredFrom }) {
  const next = parseJevDocument(id, { ...current.data, ...data })
  if (next.error) return next

  return planJevSave(current, next.value, { restoredFrom })
}

function parsePage(value) {
  if (value === undefined) return { value: 1 }
  if (typeof value !== 'string' || !PAGE_RE.test(value)) return { error: '"page" must be a positive whole number.' }

  return { value: Number(value) }
}

function toPayload(id, document, latestSave) {
  const saved = document ?? { rev: 0, data: defaultJevDocument(id), setVersion: 0 }

  return {
    id,
    rev: saved.rev,
    data: saved.data,
    setVersion: saved.setVersion,
    savedAt: latestSave?.at ?? null,
    savedBy: latestSave?.author ?? null,
  }
}

function describeConflict(document, latestSave, editedRev) {
  const author = latestSave?.author ?? 'Someone else'

  return `${author} saved version ${document.rev} while you were editing version ${editedRev}. Nothing was saved. Reload the latest version and apply your changes again.`
}

function sendFailure(res, err, action) {
  if (err instanceof JevApiError) {
    console.error(`Failed to ${action}:`, err.message)
    return res.status(502).json({ error: `Could not ${action}: ${err.message}.` })
  }

  console.error(`Failed to ${action}:`, err)
  res.status(500).json({ error: `Failed to ${action}.` })
}

router.param('id', (req, res, next, id) => {
  if (!isJevDocument(id)) return res.status(404).json({ error: 'Unknown Jev document.' })

  next()
})

router.get('/', async (_req, res) => {
  try {
    res.json({ keyConfigured: await isConfigured() })
  } catch (err) {
    console.error('Failed to load the Jev settings:', err)
    res.status(500).json({ error: 'Failed to load the Jev settings.' })
  }
})

router.put('/api-key', async (req, res) => {
  const { error, value } = parseApiKey(req.body?.apiKey)
  if (error) return res.status(400).json({ error })

  try {
    await setJevApiKey(value)
    res.json({ keyConfigured: value.length > 0 })
  } catch (err) {
    console.error('Failed to save the Jev API key:', err)
    res.status(500).json({ error: 'Failed to save the Jev API key.' })
  }
})

router.post('/test', async (_req, res) => {
  try {
    if (!(await isConfigured())) return res.status(422).json({ error: NO_KEY_TEST_MESSAGE })

    const startedAt = Date.now()
    await listModels()
    res.json({ latencyMs: Date.now() - startedAt })
  } catch (err) {
    sendFailure(res, err, 'test the Jev connection')
  }
})

function belongsTo(row, guardId) {
  return row.project === guardId || (row.guardId?.split(GUARD_IDS_SEPARATOR) ?? []).includes(guardId)
}

function countOf(rows, guardId, field) {
  return rows.filter(row => belongsTo(row, guardId)).reduce((total, row) => total + row[field], 0)
}

async function listGuardsWithUsage() {
  const since = new Date(Date.now() - USAGE_WINDOW_MS)
  const [guards, calls, cases, replies] = await Promise.all([
    listGuards(),
    countJevCallsByProjectSince(since),
    countCasesByGuardSince(since),
    countSentRepliesByGuardSince(since),
  ])

  return guards.map(guard => ({
    ...guard,
    usage: {
      calls: countOf(calls, guard.id, 'calls'),
      cases: countOf(cases, guard.id, 'cases'),
      sentReplies: countOf(replies, guard.id, 'replies'),
    },
  }))
}

function describeNameClash(name) {
  return `There is already a guard called "${name}". Pick another name.`
}

async function findNameClash(id, name) {
  if (typeof name !== 'string') return null

  return findGuardByName(await listGuards(), name, { exceptId: id }) ? describeNameClash(name) : null
}

router.post('/guards', async (req, res) => {
  const { error, value: name } = parseGuardName(req.body?.name, { required: true })
  if (error) return res.status(400).json({ error })

  try {
    if (await findNameClash(null, name)) return res.status(409).json({ error: describeNameClash(name) })

    const id = `${CUSTOM_GUARD_PREFIX}${randomBytes(CUSTOM_GUARD_ID_BYTES).toString('hex')}`
    await saveJevDocument(id, {
      expectedRev: 0,
      author: req.user.email,
      defaults: { ...defaultJevDocument(id), name },
      plan: () => null,
    })

    res.status(201).json({ id, name })
  } catch (err) {
    console.error('Failed to create the guard:', err)
    res.status(500).json({ error: 'Failed to create the guard.' })
  }
})

router.delete('/guards/:guardId', async (req, res) => {
  const { guardId } = req.params
  if (!isGuardId(guardId)) return res.status(404).json({ error: 'Unknown guard.' })

  try {
    const document = await getJevDocument(guardId)
    if (!document) return res.status(404).json({ error: 'Unknown guard.' })

    await deleteJevDocument(guardId)

    res.status(204).end()
  } catch (err) {
    console.error('Failed to delete the guard:', err)
    res.status(500).json({ error: 'Failed to delete the guard.' })
  }
})

router.get('/guards', async (_req, res) => {
  try {
    res.json({ guards: await listGuardsWithUsage() })
  } catch (err) {
    console.error('Failed to load the guards:', err)
    res.status(500).json({ error: 'Failed to load the guards.' })
  }
})

router.get('/documents/:id', async (req, res) => {
  const { id } = req.params

  try {
    const [document, latestSave] = await Promise.all([getJevDocument(id), getLatestJevSave(id)])
    res.json(toPayload(id, document, latestSave))
  } catch (err) {
    console.error('Failed to load the Jev document:', err)
    res.status(500).json({ error: 'Failed to load the settings.' })
  }
})

router.put('/documents/:id', async (req, res) => {
  const { id } = req.params
  const { error, value } = parseSaveRequest(id, req.body)
  if (error) return res.status(400).json({ error })

  try {
    const clash = await findNameClash(id, value.data.name)
    if (clash) return res.status(409).json({ error: clash })

    const {
      conflict,
      error: saveError,
      document,
    } = await saveJevDocument(id, {
      expectedRev: value.rev,
      author: req.user.email,
      defaults: defaultJevDocument(id),
      plan: current => planMergedSave(id, current, value),
    })
    if (saveError) return res.status(422).json({ error: saveError })

    const latestSave = await getLatestJevSave(id)
    if (conflict) return res.status(409).json({ error: describeConflict(document, latestSave, value.rev) })

    res.json(toPayload(id, document, latestSave))
  } catch (err) {
    console.error('Failed to save the Jev document:', err)
    res.status(500).json({ error: 'Failed to save the settings.' })
  }
})

router.post('/documents/:id/try', async (req, res) => {
  const { error, value } = parseTryRequest(req.body)
  if (error) return res.status(400).json({ error })

  try {
    const check = await runJevCheck({ project: req.params.id, state: { content: value.text }, draftSet: value.set })
    if (check.status !== JEV_CHECK_ANSWERED)
      return res.status(422).json({ error: `Could not check it: ${check.reason}.` })

    res.json({ minConfidence: check.minConfidence, rows: check.rows })
  } catch (err) {
    console.error('Failed to try the guard:', err)
    res.status(500).json({ error: 'Failed to try the guard.' })
  }
})

function pageHandler(list, label) {
  return async function handlePage(req, res) {
    const { error, value: page } = parsePage(req.query.page)
    if (error) return res.status(400).json({ error })

    try {
      res.json(await list(req.params.id, page))
    } catch (err) {
      console.error(`Failed to load the Jev ${label}:`, err)
      res.status(500).json({ error: `Failed to load the ${label}.` })
    }
  }
}

async function listVersionsWithCalls(id, page) {
  const versions = await listJevSetVersions(id, page)
  const calls = await countJevCallsBySetVersion(id)
  const callsOf = version => calls.find(row => row.setVersion === version)?.calls ?? 0

  return { ...versions, entries: versions.entries.map(entry => ({ ...entry, calls: callsOf(entry.version) })) }
}

router.get('/documents/:id/versions', pageHandler(listVersionsWithCalls, 'versions'))

export default router
