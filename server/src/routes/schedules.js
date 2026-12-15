import { Router } from 'express'
import { isSourceList } from '../agent/sources.js'
import { VALID_PROFILES } from '../agent/system-prompt.js'
import {
  LLM_NOT_CONFIGURED_ERROR,
  MAX_SCHEDULES_PER_USER,
  MAX_SOURCES,
  SCHEDULE_FREQUENCIES,
  SCHEDULE_QUESTION_MAX_LENGTH,
  SCHEDULE_TITLE_MAX_LENGTH,
  UUID_RE,
} from '../constants.js'
import {
  countSchedules,
  createSchedule,
  deleteSchedule,
  getSchedule,
  listSchedules,
  setSchedulePaused,
  listScheduleShares,
  setScheduleShares,
  updateSchedule,
} from '../db/schedules.js'
import { listOtherPeople } from '../db/users.js'
import { refuseWhileImpersonating } from '../middleware/auth.js'
import { isConfigured } from '../llm/model.js'
import { isInputSelectionChanged, parseInputSettings } from '../schedules/input-settings.js'
import { resetInputProgress } from '../db/schedule-input-items.js'
import { startManualRun } from '../schedules/manual-run.js'
import { computeNextRun, isValidTimezone } from '../schedules/next-run.js'
import { parsePaused, resumedRunAt } from '../schedules/pause.js'
import { isScheduleRunning, withRunning } from '../schedules/run-tracker.js'
import { parseShareUserIds } from '../schedules/sharing.js'
import { parseScheduleTiming } from '../schedules/timing.js'

const ID_RE = /^\d{1,9}$/
const SCHEDULE_NOT_FOUND = 'Scheduled query not found.'
const OWNER_ONLY_ERROR = 'Only the owner of a scheduled query can edit, share or delete it.'
const RUN_NOT_FOUND = 'Run not found.'

function parseQuestion(question) {
  if (typeof question !== 'string' || question.trim().length === 0) {
    return { error: 'A question is required.' }
  }
  if (question.length > SCHEDULE_QUESTION_MAX_LENGTH) {
    return { error: `The question is too long (max ${SCHEDULE_QUESTION_MAX_LENGTH} characters).` }
  }

  return { value: question.trim() }
}

function parseTitle(title) {
  if (title === undefined || title === null) return { value: null }
  if (typeof title !== 'string') return { error: 'The name must be text.' }

  const trimmed = title.trim()
  if (trimmed.length > SCHEDULE_TITLE_MAX_LENGTH) {
    return { error: `The name is too long (max ${SCHEDULE_TITLE_MAX_LENGTH} characters).` }
  }

  return { value: trimmed || null }
}

function parseRunSettings({ sources, profile, frequency, timezone }) {
  if (!isSourceList(sources)) {
    return { error: `Sources must be an array of up to ${MAX_SOURCES} source names.` }
  }
  if (!VALID_PROFILES.includes(profile)) {
    return { error: `Profile must be one of: ${VALID_PROFILES.join(', ')}.` }
  }
  if (!SCHEDULE_FREQUENCIES.includes(frequency)) {
    return { error: `Frequency must be one of: ${SCHEDULE_FREQUENCIES.join(', ')}.` }
  }
  if (!isValidTimezone(timezone)) {
    return { error: 'Timezone must be a valid IANA time zone name.' }
  }

  return { value: { sources, profile, frequency, timezone } }
}

function parseScheduleInput(body) {
  const input = body ?? {}

  const question = parseQuestion(input.question)
  if (question.error) return question

  const title = parseTitle(input.title)
  if (title.error) return title

  const settings = parseRunSettings(input)
  if (settings.error) return settings

  const timing = parseScheduleTiming(input)
  if (timing.error) return timing

  const inputSettings = parseInputSettings(input.input)
  if (inputSettings.error) return inputSettings

  return {
    value: {
      title: title.value,
      question: question.value,
      ...settings.value,
      ...timing.value,
      input: inputSettings.value,
    },
  }
}

function areAllPeople(userIds, people) {
  const peopleIds = new Set(people.map(person => person.id))
  return userIds.every(userId => peopleIds.has(userId))
}

async function findOwnedSchedule(req) {
  const schedule = await getSchedule(req.scheduleId, req.user.id)
  if (!schedule) return { refusal: { status: 404, error: SCHEDULE_NOT_FOUND } }
  if (!schedule.isOwner) return { refusal: { status: 403, error: OWNER_ONLY_ERROR } }

  return { schedule }
}

async function findOwnerRefusal(req) {
  const { refusal } = await findOwnedSchedule(req)
  return refusal ?? null
}

function parseIdParam(req, res, next, raw) {
  if (!ID_RE.test(raw)) return res.status(400).json({ error: 'Invalid schedule ID.' })

  req.scheduleId = Number(raw)
  next()
}

export default function schedulesRoute(conversationStore) {
  const router = Router()

  router.param('id', parseIdParam)

  router.get('/', async (req, res) => {
    try {
      const schedules = await listSchedules(req.user.id)
      res.json({ schedules: schedules.map(withRunning) })
    } catch (err) {
      console.error('Failed to list schedules:', err)
      res.status(500).json({ error: 'Failed to list the scheduled queries.' })
    }
  })

  router.post('/', refuseWhileImpersonating, async (req, res) => {
    const { error, value } = parseScheduleInput(req.body)
    if (error) return res.status(400).json({ error })

    try {
      if ((await countSchedules(req.user.id)) >= MAX_SCHEDULES_PER_USER) {
        return res.status(422).json({ error: `You can only have ${MAX_SCHEDULES_PER_USER} scheduled queries.` })
      }

      const schedule = await createSchedule(req.user.id, { ...value, nextRunAt: computeNextRun(value) })
      res.status(201).json({ schedule: withRunning(schedule) })
    } catch (err) {
      console.error('Failed to create a schedule:', err)
      res.status(500).json({ error: 'Failed to create the scheduled query.' })
    }
  })

  router.put('/:id', refuseWhileImpersonating, async (req, res) => {
    const { error, value } = parseScheduleInput(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const owned = await findOwnedSchedule(req)
      if (owned.refusal) return res.status(owned.refusal.status).json({ error: owned.refusal.error })

      const schedule = await updateSchedule(req.scheduleId, req.user.id, { ...value, nextRunAt: computeNextRun(value) })
      if (!schedule) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })
      if (isInputSelectionChanged(owned.schedule.input, value.input)) await resetInputProgress(req.scheduleId)

      res.json({ schedule: withRunning(schedule) })
    } catch (err) {
      console.error('Failed to update a schedule:', err)
      res.status(500).json({ error: 'Failed to update the scheduled query.' })
    }
  })

  router.get('/:id/sharing', async (req, res) => {
    try {
      const refusal = await findOwnerRefusal(req)
      if (refusal) return res.status(refusal.status).json({ error: refusal.error })

      const sharedWith = await listScheduleShares(req.scheduleId, req.user.id)
      if (!sharedWith) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      res.json({ people: await listOtherPeople(req.user.id), sharedWith })
    } catch (err) {
      console.error('Failed to load the sharing of a schedule:', err)
      res.status(500).json({ error: 'Failed to load who the scheduled query is shared with.' })
    }
  })

  router.put('/:id/sharing', refuseWhileImpersonating, async (req, res) => {
    const { error, value: userIds } = parseShareUserIds(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const refusal = await findOwnerRefusal(req)
      if (refusal) return res.status(refusal.status).json({ error: refusal.error })
      if (!areAllPeople(userIds, await listOtherPeople(req.user.id))) {
        return res.status(400).json({ error: 'You can only share with people who have a Soporti account.' })
      }

      const updated = await setScheduleShares(req.scheduleId, req.user.id, userIds)
      if (!updated) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      res.json({ schedule: withRunning(updated) })
    } catch (err) {
      console.error('Failed to change the sharing of a schedule:', err)
      res.status(500).json({ error: 'Failed to update the scheduled query.' })
    }
  })

  router.patch('/:id', refuseWhileImpersonating, async (req, res) => {
    const { error, value: paused } = parsePaused(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const schedule = await getSchedule(req.scheduleId, req.user.id)
      if (!schedule) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      const nextRunAt = resumedRunAt(schedule, paused)
      const updated = await setSchedulePaused(req.scheduleId, req.user.id, { paused, nextRunAt })
      if (!updated) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      res.json({ schedule: withRunning(updated) })
    } catch (err) {
      console.error('Failed to pause or resume a schedule:', err)
      res.status(500).json({ error: 'Failed to update the scheduled query.' })
    }
  })

  router.delete('/:id', async (req, res) => {
    try {
      const refusal = await findOwnerRefusal(req)
      if (refusal) return res.status(refusal.status).json({ error: refusal.error })

      const removed = await deleteSchedule(req.scheduleId, req.user.id)
      if (!removed) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to delete a schedule:', err)
      res.status(500).json({ error: 'Failed to delete the scheduled query.' })
    }
  })

  router.post('/:id/run', async (req, res) => {
    try {
      const schedule = await getSchedule(req.scheduleId, req.user.id)
      if (!schedule) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })
      if (isScheduleRunning(schedule.id)) {
        return res.status(409).json({ error: 'This scheduled query is already running.' })
      }
      if (!(await isConfigured())) return res.status(422).json({ error: LLM_NOT_CONFIGURED_ERROR })

      startManualRun(schedule, conversationStore)
      res.status(202).json({ running: true })
    } catch (err) {
      console.error('Failed to start a schedule run:', err)
      res.status(500).json({ error: 'Failed to run the scheduled query.' })
    }
  })

  router.get('/:id/runs', async (req, res) => {
    try {
      const schedule = await getSchedule(req.scheduleId, req.user.id)
      if (!schedule) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      res.json({ runs: await conversationStore.listScheduleRuns(schedule.id, schedule.userId) })
    } catch (err) {
      console.error('Failed to list the runs of a schedule:', err)
      res.status(500).json({ error: 'Failed to list the runs of the scheduled query.' })
    }
  })

  router.get('/:id/runs/:runId', async (req, res) => {
    if (!UUID_RE.test(req.params.runId)) return res.status(400).json({ error: 'Invalid run ID.' })

    try {
      const schedule = await getSchedule(req.scheduleId, req.user.id)
      if (!schedule) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      const messages = await conversationStore.getScheduleRunMessages(req.params.runId, {
        scheduleId: schedule.id,
        userId: schedule.userId,
      })
      if (!messages) return res.status(404).json({ error: RUN_NOT_FOUND })

      res.json({ messages })
    } catch (err) {
      console.error('Failed to load a run of a schedule:', err)
      res.status(500).json({ error: 'Failed to load the run.' })
    }
  })

  return router
}
