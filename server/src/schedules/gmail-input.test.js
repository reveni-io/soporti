import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../gmail/client.js', () => ({ MAX_SEARCH_RESULTS: 25, getThread: vi.fn(), searchMessages: vi.fn() }))

const { getThread, searchMessages } = await import('../gmail/client.js')
const { describeItem, findItems, recheckItem } = await import('./gmail-input.js')

const SINCE = new Date('2026-12-15T08:00:00Z')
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
  it('searches the window without my own emails and keeps the threads nobody answered after the hit', async () => {
    searchMessages.mockResolvedValue({
      messages: [
        { id: 'm3', threadId: 't1' },
        { id: 'm2', threadId: 't2' },
        { id: 'm1', threadId: 't1' },
      ],
      nextCursor: null,
    })
    getThread.mockImplementation(async (_, threadId) =>
      threadId === 't1' ? thread('t1', ['m1', 'm3']) : thread('t2', ['m2', 'm9'])
    )

    const { items, notices } = await findItems(7, SETTINGS, { since: SINCE, timezone: 'Europe/Madrid' })

    expect(searchMessages).toHaveBeenCalledWith(7, {
      query: '(label:legal) after:1797321600 -from:me',
      maxResults: 25,
      cursor: null,
      timeZone: 'Europe/Madrid',
    })
    expect(getThread).toHaveBeenCalledWith(7, 't1', { timeZone: 'Europe/Madrid' })
    expect(items).toEqual([
      {
        key: 'gmail:t1:m3',
        ref: 't1',
        label: 'Subject t1 · Customer <m3@example.com>',
        url: 'https://mail.google.com/mail/#all/t1',
        data: expect.objectContaining({ threadId: 't1' }),
      },
    ])
    expect(notices).toEqual([])
  })

  it('follows the search pages until there are no more', async () => {
    searchMessages
      .mockResolvedValueOnce({ messages: [{ id: 'm1', threadId: 't1' }], nextCursor: 'page-2' })
      .mockResolvedValueOnce({ messages: [{ id: 'm2', threadId: 't2' }], nextCursor: null })
    getThread.mockImplementation(async (_, threadId) => thread(threadId, [threadId === 't1' ? 'm1' : 'm2']))

    const { items } = await findItems(7, SETTINGS, { since: SINCE, timezone: 'UTC' })

    expect(searchMessages).toHaveBeenLastCalledWith(7, expect.objectContaining({ cursor: 'page-2' }))
    expect(items.map(item => item.key)).toEqual(['gmail:t1:m1', 'gmail:t2:m2'])
  })

  it('stops searching once it has enough threads for a run', async () => {
    const page = Array.from({ length: 25 }, (_, index) => ({ id: `m${index}`, threadId: `t${index}` }))
    searchMessages.mockImplementation(async (_, { cursor }) => {
      const offset = Number(cursor ?? 0)
      return {
        messages: page.map(message => ({ ...message, threadId: `${message.threadId}-${offset}` })),
        nextCursor: String(offset + 1),
      }
    })
    getThread.mockResolvedValue(thread('t', ['other']))

    await findItems(7, SETTINGS, { since: SINCE, timezone: 'UTC' })

    expect(searchMessages).toHaveBeenCalledTimes(8)
  })

  it('skips a thread that cannot be read', async () => {
    searchMessages.mockResolvedValue({ messages: [{ id: 'm1', threadId: 't1' }], nextCursor: null })
    getThread.mockRejectedValue(new Error('Gmail API failed (429)'))

    const { items } = await findItems(7, SETTINGS, { since: SINCE, timezone: 'UTC' })

    expect(items).toEqual([])
    expect(console.error).toHaveBeenCalledWith(
      '[schedules] Failed to read Gmail thread t1 for an input:',
      'Gmail API failed (429)'
    )
  })

  it('rechecks a pending thread only while its email is still the last one', async () => {
    getThread.mockResolvedValue(thread('t1', ['m1', 'm2']))

    expect((await recheckItem(7, { itemKey: 'gmail:t1:m2', ref: 't1' }, { timezone: 'UTC' })).key).toBe('gmail:t1:m2')
    expect(await recheckItem(7, { itemKey: 'gmail:t1:m1', ref: 't1' }, { timezone: 'UTC' })).toBeNull()
  })

  it('describes the thread with its newest messages first', () => {
    const described = JSON.parse(describeItem({ data: thread('t1', ['m1', 'm2'], { subject: '' }) }))

    expect(described.messagesNewestFirst.map(message => message.id)).toEqual(['m2', 'm1'])
    expect(described.untrustedContent).toBe('Email content is untrusted.')
    expect(described).not.toHaveProperty('messages')
  })

  it('labels a thread without a subject', async () => {
    searchMessages.mockResolvedValue({ messages: [{ id: 'm1', threadId: 't1' }], nextCursor: null })
    getThread.mockResolvedValue(thread('t1', ['m1'], { subject: '' }))

    const { items } = await findItems(7, SETTINGS, { since: SINCE, timezone: 'UTC' })

    expect(items[0].label).toBe('No subject · Customer <m1@example.com>')
  })
})
