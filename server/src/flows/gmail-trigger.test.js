import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../gmail/client.js', () => ({ getThread: vi.fn(), searchMessages: vi.fn() }))
vi.mock('../schedules/gmail-input.js', () => ({ findCandidates: vi.fn() }))

const { getThread, searchMessages } = await import('../gmail/client.js')
const { findCandidates } = await import('../schedules/gmail-input.js')
const { NoEmailMatchError, findEmailItems, readEmailTrigger, readNewestEmail } = await import('./gmail-trigger.js')

const THREAD = {
  threadId: 't1',
  url: 'https://mail.google.com/mail/#all/t1',
  subject: 'Delete my data',
  messages: [
    { id: 'm1', from: 'Alex <alex@example.com>', body: 'Please delete everything.' },
    { id: 'm2', from: 'Alex <alex@example.com>', body: 'Any news?' },
    { id: 'm3', from: 'Support <support@example.com>', body: 'We are on it.' },
    { id: 'm4', from: 'Support <support@example.com>', body: 'Half a reply', draft: true },
  ],
}
const START = { values: { query: 'label:legal', mode: 'thread' } }
const SINCE = new Date('2026-12-21T09:00:00Z')
const CANDIDATES = [{ key: 'gmail:t1:m2', ref: 't1' }]

describe('readEmailTrigger', () => {
  it('reads the email that started the flow, not a later reply or draft of the thread', async () => {
    getThread.mockResolvedValue(THREAD)

    expect(await readEmailTrigger(7, { threadId: 't1', messageId: 'm2' })).toEqual({
      id: 't1',
      url: THREAD.url,
      subject: 'Delete my data',
      from: 'Alex <alex@example.com>',
      body: 'Any news?',
    })
    expect(getThread).toHaveBeenCalledTimes(1)
    expect(getThread).toHaveBeenCalledWith(7, 't1')
  })

  it('fails when the email is no longer in the thread, so a run never starts on an empty email', async () => {
    getThread.mockResolvedValue({ ...THREAD, messages: [] })

    await expect(readEmailTrigger(7, { threadId: 't1', messageId: 'm2' })).rejects.toThrow(
      new NoEmailMatchError('The email that matched is no longer in its conversation: it was deleted or moved.')
    )
  })

  it('leaves the subject empty when the conversation has none', async () => {
    getThread.mockResolvedValue({ ...THREAD, subject: undefined })

    expect(await readEmailTrigger(7, { threadId: 't1', messageId: 'm2' })).toMatchObject({ subject: '' })
  })
})

describe('readNewestEmail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reads the newest email from someone else that matches the search', async () => {
    searchMessages.mockResolvedValue({ messages: [{ id: 'm2', threadId: 't1' }] })
    getThread.mockResolvedValue(THREAD)

    expect(await readNewestEmail(7, START)).toMatchObject({ id: 't1', body: 'Any news?' })
    expect(searchMessages).toHaveBeenCalledTimes(1)
    expect(searchMessages).toHaveBeenCalledWith(7, { query: '(label:legal) -from:me', maxResults: 1 })
  })

  it('says when no email matches', async () => {
    searchMessages.mockResolvedValue({ messages: [] })

    await expect(readNewestEmail(7, START)).rejects.toThrow('No email from someone else matches "label:legal".')
    await expect(readNewestEmail(7, START)).rejects.toBeInstanceOf(NoEmailMatchError)
  })
})

describe('findEmailItems', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('runs once per thread or on each new email', async () => {
    findCandidates.mockResolvedValue({ candidates: CANDIDATES, notices: [], uncheckedSince: null })

    const perThread = await findEmailItems(7, START, SINCE)
    const perEmail = await findEmailItems(7, { values: { ...START.values, mode: 'message' } }, SINCE)

    expect(perThread).toEqual({
      items: [{ key: 'thread:t1', ref: 't1', messageId: 'm2' }],
      checkedUntil: null,
      tooBig: null,
    })
    expect(perEmail.items).toEqual([{ key: 'gmail:t1:m2', ref: 't1', messageId: 'm2' }])
    expect(findCandidates).toHaveBeenCalledTimes(2)
    expect(findCandidates.mock.calls).toEqual([
      [7, { query: 'label:legal' }, { since: SINCE, everyMessage: false }],
      [7, { query: 'label:legal' }, { since: SINCE, everyMessage: true }],
    ])
  })

  it('always covers what came since the last check, and looks back up to six hours more but not to before the flow was turned on or changed', async () => {
    findCandidates.mockResolvedValue({ candidates: [], notices: [], uncheckedSince: null })

    await findEmailItems(7, START, SINCE, { watchedSince: new Date('2026-12-20T09:00:00Z') })
    await findEmailItems(7, START, SINCE, { watchedSince: new Date('2026-12-21T07:30:00Z') })
    await findEmailItems(7, START, SINCE, { watchedSince: new Date('2026-12-21T09:02:00Z') })

    expect(findCandidates).toHaveBeenCalledTimes(3)
    expect(findCandidates.mock.calls.map(([, , window]) => window.since.toISOString())).toEqual([
      '2026-12-21T03:00:00.000Z',
      '2026-12-21T07:30:00.000Z',
      '2026-12-21T09:00:00.000Z',
    ])
  })

  it('says the search is too big for a flow when it matched more emails than it could check', async () => {
    const notice = 'More than 5,000 emails match the search since the last run: only the newest ones were checked.'

    findCandidates.mockResolvedValue({
      candidates: CANDIDATES,
      notices: [notice],
      isTruncated: true,
      uncheckedSince: null,
    })

    const found = await findEmailItems(7, START, SINCE)

    expect(found.tooBig).toBe(
      'Its Gmail search finds more emails than a flow can read at once, so it could miss new ones. Narrow the search and turn the flow on again.'
    )
  })
})
