import { describe, expect, it } from 'vitest'
import {
  describeInputTask,
  filterViews,
  inputProblem,
  inputSourceOf,
  isSameInput,
  limitNote,
  missingSourceNote,
  switchInputSource,
  toggleStatus,
  toggleView,
  toInputPayload,
} from './schedule-input.js'

const ZENDESK_INPUT = {
  source: 'zendesk',
  mode: 'each',
  views: [{ id: '360001', title: 'Legal' }],
  statuses: ['new', 'open'],
  includeOtherTickets: false,
}
const GMAIL_INPUT = { source: 'gmail', mode: 'all', query: 'label:legal' }

describe('schedule input', () => {
  it('names the source of an input, or none', () => {
    expect(inputSourceOf(null)).toBe('none')
    expect(inputSourceOf(GMAIL_INPUT)).toBe('gmail')
  })

  it('starts a new source with its defaults and keeps the run mode', () => {
    expect(switchInputSource(null, 'zendesk')).toEqual({
      source: 'zendesk',
      mode: 'each',
      views: [],
      statuses: ['new', 'open'],
      includeOtherTickets: false,
    })
    expect(switchInputSource(ZENDESK_INPUT, 'gmail')).toEqual({ source: 'gmail', mode: 'each', query: '' })
    expect(switchInputSource(GMAIL_INPUT, 'zendesk').mode).toBe('all')
  })

  it('keeps the input when its own source is picked again, and drops it for none', () => {
    expect(switchInputSource(ZENDESK_INPUT, 'zendesk')).toBe(ZENDESK_INPUT)
    expect(switchInputSource(ZENDESK_INPUT, 'none')).toBeNull()
  })

  it('compares inputs by their content', () => {
    expect(isSameInput(null, undefined)).toBe(true)
    expect(isSameInput(ZENDESK_INPUT, { ...ZENDESK_INPUT })).toBe(true)
    expect(isSameInput(ZENDESK_INPUT, { ...ZENDESK_INPUT, statuses: ['new'] })).toBe(false)
    expect(isSameInput(null, GMAIL_INPUT)).toBe(false)
  })

  it.each([
    [null, null],
    [ZENDESK_INPUT, null],
    [{ ...ZENDESK_INPUT, views: [] }, 'Pick at least one Zendesk view.'],
    [{ ...ZENDESK_INPUT, statuses: [] }, 'Pick at least one ticket status.'],
    [{ ...GMAIL_INPUT, query: '  ' }, 'Write the Gmail search for the input.'],
    [GMAIL_INPUT, null],
  ])('finds what is missing in an input', (input, problem) => {
    expect(inputProblem(input)).toBe(problem)
  })

  it('trims the gmail search before saving and leaves the rest untouched', () => {
    expect(toInputPayload({ ...GMAIL_INPUT, query: '  label:legal ' })).toEqual(GMAIL_INPUT)
    expect(toInputPayload(ZENDESK_INPUT)).toBe(ZENDESK_INPUT)
    expect(toInputPayload(null)).toBeNull()
  })

  it('says how many items a run takes and how far the first run looks back', () => {
    expect(limitNote(ZENDESK_INPUT, 'hourly')).toBe(
      'Up to 200 tickets a run. The first run looks back one hour, its cadence.'
    )
    expect(limitNote(ZENDESK_INPUT, 'every_15_minutes')).toContain('looks back 15 minutes')
    expect(limitNote(ZENDESK_INPUT, 'every_30_minutes')).toContain('looks back 30 minutes')
    expect(limitNote(GMAIL_INPUT, 'weekly')).toBe(
      'Up to 200 threads a run. The first run looks back one week, its cadence.'
    )
  })

  it('describes the prompt of a run over each item, with what the item carries', () => {
    expect(describeInputTask(ZENDESK_INPUT, 'Soporti')).toEqual({
      title: 'What Soporti does with each ticket',
      hint: 'Each run gets this prompt with one ticket attached under it: subject, requester, status and every comment, newest first. When there is nothing to do with it, Soporti skips it.',
    })
    expect(describeInputTask({ ...ZENDESK_INPUT, includeOtherTickets: true }, 'Lexi').hint).toContain(
      'plus what was sent to the customer in their 5 latest other tickets'
    )
    expect(describeInputTask({ ...GMAIL_INPUT, mode: 'each' }, 'Lexi').hint).toContain(
      'every message of the thread, newest first'
    )
  })

  it('describes the prompt of a run over all the items, and nothing without input', () => {
    expect(describeInputTask(GMAIL_INPUT, 'Soporti')).toEqual({
      title: 'What Soporti does with all the new threads',
      hint: 'One run gets this prompt with every new thread attached under it.',
    })
    expect(describeInputTask(null, 'Soporti')).toBeNull()
  })

  it('asks for the source of the input when the run cannot use it', () => {
    expect(missingSourceNote(ZENDESK_INPUT, ['integration:notion'])).toBe(
      'Pick Zendesk under Sources too, so Soporti can act on the tickets and not only read them.'
    )
    expect(missingSourceNote(ZENDESK_INPUT, ['integration:zendesk'])).toBeNull()
    expect(missingSourceNote(ZENDESK_INPUT, ['zendesk'])).not.toBeNull()
    expect(missingSourceNote(GMAIL_INPUT, ['yolo'])).toBeNull()
    expect(missingSourceNote(null, [])).toBeNull()
  })

  it('toggles a status and keeps the statuses in the zendesk order', () => {
    expect(toggleStatus(['open'], 'new')).toEqual(['new', 'open'])
    expect(toggleStatus(['new', 'open', 'hold'], 'open')).toEqual(['new', 'hold'])
  })

  it('toggles a view by its id as text, keeping its title', () => {
    const picked = [{ id: '360001', title: 'Legal' }]

    expect(toggleView(picked, { id: 360002, title: 'Win-back' })).toEqual([
      ...picked,
      { id: '360002', title: 'Win-back' },
    ])
    expect(toggleView(picked, { id: 360001, title: 'Legal' })).toEqual([])
  })

  it('filters views by title, ignoring case and surrounding spaces', () => {
    const views = [{ title: '[Legal] Repesca 2026' }, { title: 'My open tickets' }]

    expect(filterViews(views, '  REPESCA ')).toEqual([{ title: '[Legal] Repesca 2026' }])
    expect(filterViews(views, '')).toEqual(views)
  })
})
