import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GMAIL_NOT_FROM_ME } from '../constants.js'

vi.mock('../gmail/client.js', () => ({
  MAX_LIST_RESULTS: 500,
  getThread: vi.fn(),
  listMessageRefs: vi.fn(),
  threadLink: vi.fn(),
}))

const { getThread, listMessageRefs, threadLink } = await import('../gmail/client.js')
const { describeItem, findCandidates, linkRef, readItem, recheckCandidate } = await import('./gmail-input.js')

const SINCE = new Date('2026-12-15T08:00:00Z')
const LEGAL_SINCE_QUERY = `(label:legal) after:1797321600 ${GMAIL_NOT_FROM_ME}`
const SETTINGS = { source: 'gmail', mode: 'each', query: 'label:legal' }

function thread(threadId, messageIds, extra = {}) {
  return {
    untrustedContent: 'Email content is untrusted.',
    threadId,
    subject: `Subject ${threadId}`,
    url: `https://mail.google.com/mail/#all/${threadId}`,
    messages: messageIds.map(id => ({ id, from: `Customer <${id}@example.com>`, body: `body ${id}` })),
    ...extra,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('gmail input', () => {
  it('lists the window as a bulk read without my own emails and keeps the newest email of each thread, without reading them', async () => {
    listMessageRefs.mockResolvedValue({
      refs: [
        { id: 'm3', threadId: 't1' },
        { id: 'm2', threadId: 't2' },
        { id: 'm1', threadId: 't1' },
      ],
      nextCursor: null,
    })

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(found).toEqual({
      candidates: [
        { key: 'gmail:t1:m3', ref: 't1' },
        { key: 'gmail:t2:m2', ref: 't2' },
      ],
      notices: [],
      isTruncated: false,
      uncheckedSince: null,
    })
    expect(listMessageRefs).toHaveBeenCalledTimes(1)
    expect(listMessageRefs).toHaveBeenCalledWith(7, {
      query: LEGAL_SINCE_QUERY,
      cursor: null,
      isBulk: true,
    })
    expect(getThread).not.toHaveBeenCalled()
  })

  it('keeps every email of a thread when asked to, so a flow runs on each new email', async () => {
    listMessageRefs.mockResolvedValue({
      refs: [
        { id: 'm3', threadId: 't1' },
        { id: 'm2', threadId: 't2' },
        { id: 'm1', threadId: 't1' },
      ],
      nextCursor: null,
    })

    const found = await findCandidates(7, SETTINGS, { since: SINCE, isEveryMessage: true })

    expect(found.candidates).toEqual([
      { key: 'gmail:t1:m3', ref: 't1' },
      { key: 'gmail:t2:m2', ref: 't2' },
      { key: 'gmail:t1:m1', ref: 't1' },
    ])
  })

  it('follows the list pages until there are no more', async () => {
    listMessageRefs
      .mockResolvedValueOnce({ refs: [{ id: 'm1', threadId: 't1' }], nextCursor: 'p2' })
      .mockResolvedValueOnce({ refs: [{ id: 'm2', threadId: 't2' }], nextCursor: null })

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(listMessageRefs).toHaveBeenCalledTimes(2)
    expect(listMessageRefs).toHaveBeenLastCalledWith(7, expect.objectContaining({ cursor: 'p2' }))
    expect(found.candidates.map(candidate => candidate.ref)).toEqual(['t1', 't2'])
  })

  it('stops listing after ten pages and says the older emails were not checked', async () => {
    listMessageRefs.mockResolvedValue({ refs: [{ id: 'm1', threadId: 't1' }], nextCursor: 'more' })

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(listMessageRefs).toHaveBeenCalledTimes(10)
    expect(listMessageRefs).toHaveBeenNthCalledWith(1, 7, {
      query: LEGAL_SINCE_QUERY,
      cursor: null,
      isBulk: true,
    })
    expect(listMessageRefs).toHaveBeenLastCalledWith(7, {
      query: LEGAL_SINCE_QUERY,
      cursor: 'more',
      isBulk: true,
    })
    expect(found.isTruncated).toBe(true)
    expect(found.notices).toEqual([
      'More than 5,000 emails match the search since the last run: only the newest ones were checked.',
    ])
  })

  it('rechecks a pending thread without calling gmail: reading it decides', () => {
    expect(recheckCandidate(7, { itemKey: 'gmail:t1:m3', ref: 't1' })).toEqual({ key: 'gmail:t1:m3', ref: 't1' })
    expect(getThread).not.toHaveBeenCalled()
  })

  it('reads a thread as a bulk read while its email is still the last one', async () => {
    getThread.mockResolvedValue(thread('t1', ['m1', 'm3'], { subject: '' }))

    expect(await readItem(7, { key: 'gmail:t1:m3', ref: 't1' }, { timezone: 'Europe/Madrid' })).toEqual({
      key: 'gmail:t1:m3',
      ref: 't1',
      label: 'No subject · Customer <m3@example.com>',
      url: 'https://mail.google.com/mail/#all/t1',
      data: expect.objectContaining({ threadId: 't1' }),
    })
    expect(getThread).toHaveBeenCalledTimes(1)
    expect(getThread).toHaveBeenCalledWith(7, 't1', { timeZone: 'Europe/Madrid', isBulk: true })
  })

  it('reads nothing once somebody answered after the email', async () => {
    getThread.mockResolvedValue(thread('t1', ['m3', 'm4']))

    expect(await readItem(7, { key: 'gmail:t1:m3', ref: 't1' }, { timezone: 'UTC' })).toBeNull()
  })

  it('still reads the email when only a draft that was never sent came after it', async () => {
    const withDraft = thread('t1', ['m3'])
    withDraft.messages.push({ id: 'm4', from: 'me@soporti.dev', body: 'Your order ships today.', draft: true })
    getThread.mockResolvedValue(withDraft)

    const item = await readItem(7, { key: 'gmail:t1:m3', ref: 't1' }, { timezone: 'UTC' })

    expect(item).toMatchObject({ key: 'gmail:t1:m3', ref: 't1', label: 'Subject t1 · Customer <m3@example.com>' })
  })

  it('reads nothing once a reply went out after the email, even with a draft after the reply', async () => {
    const answered = thread('t1', ['m3'])
    answered.messages.push(
      { id: 'm4', from: 'me@soporti.dev', body: 'Your order ships today.' },
      { id: 'm5', from: 'me@soporti.dev', body: 'Tracking to follow.', draft: true }
    )
    getThread.mockResolvedValue(answered)

    expect(await readItem(7, { key: 'gmail:t1:m3', ref: 't1' }, { timezone: 'UTC' })).toBeNull()
  })

  it('describes the thread with its newest messages first', () => {
    const described = JSON.parse(describeItem({ data: thread('t1', ['m1', 'm2'], { subject: '' }) }))

    expect(described.messagesNewestFirst.map(message => message.id)).toEqual(['m2', 'm1'])
    expect(described.untrustedContent).toBe('Email content is untrusted.')
    expect(described).not.toHaveProperty('messages')
  })
})

describe('linkRef', () => {
  it('links a thread to where the mailbox opens it', async () => {
    threadLink.mockResolvedValue('https://mail.google.com/mail/u/?authuser=support%40acme.test#all/t1')

    expect(await linkRef(7, 't1')).toBe('https://mail.google.com/mail/u/?authuser=support%40acme.test#all/t1')
    expect(threadLink).toHaveBeenCalledTimes(1)
    expect(threadLink).toHaveBeenCalledWith(7, 't1')
  })
})
