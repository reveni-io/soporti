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
} from '../constants.js'
import {
  countSchedules,
  createSchedule,
  deleteSchedule,
  getSchedule,
  listSchedules,
  setSchedulePaused,
  updateSchedule,
} from '../db/schedules.js'
import { isConfigured } from '../llm/model.js'
import { startManualRun } from '../schedules/manual-run.js'
import { computeNextRun, isValidTimezone } from '../schedules/next-run.js'
import { parsePaused, resumedRunAt } from '../schedules/pause.js'
import { isScheduleRunning } from '../schedules/run-tracker.js'
import { parseScheduleTiming } from '../schedules/timing.js'

const ID_RE = /^\d{1,9}$/
const SCHEDULE_NOT_FOUND = 'Scheduled query not found.'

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

  return { value: { title: title.value, question: question.value, ...settings.value, ...timing.value } }
}

function withRunning(schedule) {
  return { ...schedule, running: isScheduleRunning(schedule.id) }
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

  router.post('/', async (req, res) => {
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

  router.put('/:id', async (req, res) => {
    const { error, value } = parseScheduleInput(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const schedule = await updateSchedule(req.scheduleId, req.user.id, { ...value, nextRunAt: computeNextRun(value) })
      if (!schedule) return res.status(404).json({ error: SCHEDULE_NOT_FOUND })

      res.json({ schedule: withRunning(schedule) })
    } catch (err) {
      console.error('Failed to update a schedule:', err)
      res.status(500).json({ error: 'Failed to update the scheduled query.' })
    }
  })

  router.patch('/:id', async (req, res) => {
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

      res.json({ runs: await conversationStore.listScheduleRuns(schedule.id, req.user.id) })
    } catch (err) {
      console.error('Failed to list the runs of a schedule:', err)
      res.status(500).json({ error: 'Failed to list the runs of the scheduled query.' })
    }
  })

  return router
}
