import { describe, it, expect, vi, beforeEach } from 'vitest'

const getGoogleAccessToken = vi.fn()
const invalidateGoogleAccessToken = vi.fn()
const describeGoogleConnection = vi.fn()
const isGmailConfigured = vi.fn()
vi.mock('../google-workspace/settings.js', () => ({
  getGoogleAccessToken,
  invalidateGoogleAccessToken,
  describeGoogleConnection,
  isGmailConfigured,
}))

const reserveGmailUnits = vi.fn()
vi.mock('./quota.js', () => ({ reserveGmailUnits }))

vi.mock('../documents/isolated-parse.js', async importOriginal => ({
  ...(await importOriginal()),
  parseIsolated: vi.fn(),
}))

const { parseIsolated } = await import('../documents/isolated-parse.js')
const { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_CHARS, MAX_IMAGE_BYTES } = await import('../constants.js')
const {
  listMessageRefs,
  searchMessages,
  getThread,
  getAttachment,
  createDraft,
  sendEmail,
  sendDraft,
  labelThreads,
  threadLink,
  archiveThreads,
  restoreThreads,
  isConfigured,
  UNTRUSTED_EMAIL_NOTICE,
  UNTRUSTED_ATTACHMENT_NOTICE,
  MAX_MESSAGE_CHARS,
  MAX_THREAD_CHARS,
} = await import('./client.js')

const BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me'

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

function encode(text) {
  return Buffer.from(text, 'utf8').toString('base64url')
}

function headers(values) {
  return Object.entries(values).map(([name, value]) => ({ name, value }))
}

function metadata(id, overrides = {}) {
  return {
    id,
    threadId: `t-${id}`,
    labelIds: ['INBOX', 'UNREAD', 'Label_42'],
    snippet: 'Can we move the call? It&#39;s urgent',
    internalDate: String(Date.parse('2026-11-16T09:30:00Z')),
    payload: {
      headers: headers({ From: 'Ana <ana@acme.com>', To: 'me@soporti.dev', Subject: 'Pricing call' }),
    },
    ...overrides,
  }
}

function routeFetch(routes) {
  global.fetch.mockImplementation(async url => {
    const match = Object.keys(routes).find(prefix => url.startsWith(`${BASE_URL}${prefix}`))
    if (!match) throw new Error(`Unexpected request ${url}`)
    return jsonResponse(routes[match])
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  getGoogleAccessToken.mockResolvedValue('ya29.token')
  reserveGmailUnits.mockResolvedValue()
  describeGoogleConnection.mockResolvedValue({ email: 'me@soporti.dev' })
  global.fetch = vi.fn()
})

describe('listMessageRefs', () => {
  it('lists only the ids of the matching emails, 500 a page, with the labels in their search form', async () => {
    routeFetch({ '/messages?': { messages: [{ id: 'm1', threadId: 't1', extra: 'x' }], nextPageToken: 'next' } })

    const result = await listMessageRefs(7, { query: 'label:"Soporti/Legal - Disputas" after:1', cursor: 'page2' })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const listUrl = new URL(global.fetch.mock.calls[0][0])
    expect(listUrl.searchParams.get('q')).toBe('label:soporti-legal---disputas after:1')
    expect(listUrl.searchParams.get('maxResults')).toBe('500')
    expect(listUrl.searchParams.get('pageToken')).toBe('page2')
    expect(result).toEqual({ refs: [{ id: 'm1', threadId: 't1' }], nextCursor: 'next' })
  })

  it('returns no ids and no cursor when nothing matches', async () => {
    routeFetch({ '/messages?': { resultSizeEstimate: 0 } })

    expect(await listMessageRefs(7, { query: 'label:legal' })).toEqual({ refs: [], nextCursor: null })
  })
})

describe('searchMessages', () => {
  it('searches with the query and limit, then summarizes each hit', async () => {
    routeFetch({
      '/messages?': { messages: [{ id: 'm1', threadId: 't-m1' }], nextPageToken: 'next' },
      '/messages/m1?': metadata('m1'),
    })

    const result = await searchMessages(7, {
      query: 'from:acme.com newer_than:7d',
      maxResults: 5,
      timeZone: 'Europe/Madrid',
    })

    const listUrl = new URL(global.fetch.mock.calls[0][0])
    expect(listUrl.searchParams.get('q')).toBe('from:acme.com newer_than:7d')
    expect(listUrl.searchParams.get('maxResults')).toBe('5')
    expect(getGoogleAccessToken).toHaveBeenCalledWith(7)
    expect(result).toEqual({
      untrustedContent: UNTRUSTED_EMAIL_NOTICE,
      messages: [
        {
          id: 'm1',
          threadId: 't-m1',
          from: 'Ana <ana@acme.com>',
          to: 'me@soporti.dev',
          subject: 'Pricing call',
          date: '2026-11-16T10:30:00+01:00',
          snippet: "Can we move the call? It's urgent",
          labels: ['INBOX', 'UNREAD'],
          url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t-m1',
        },
      ],
      hasMore: true,
      nextCursor: 'next',
    })
  })

  it('reads the page the cursor points to', async () => {
    routeFetch({ '/messages?': { messages: [{ id: 'm2' }] }, '/messages/m2?': metadata('m2') })

    const result = await searchMessages(7, { query: 'newer_than:1h', maxResults: 25, cursor: 'page-2' })

    const listUrl = new URL(global.fetch.mock.calls[0][0])
    expect(listUrl.searchParams.get('pageToken')).toBe('page-2')
    expect(listUrl.searchParams.get('q')).toBe('newer_than:1h')
    expect(result.messages.map(message => message.id)).toEqual(['m2'])
    expect(result.hasMore).toBe(false)
    expect(result.nextCursor).toBeNull()
  })

  it('searches a label by the name Gmail search knows it by, nested and accented ones included', async () => {
    routeFetch({ '/messages?': {} })

    await searchMessages(7, {
      query:
        '-label:"Soporti/Legal - Disputas" (label:"Escalado humano" OR label:"Devolución tienda física") newer_than:1d',
    })

    const listUrl = new URL(global.fetch.mock.calls[0][0])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(listUrl.searchParams.get('q')).toBe(
      '-label:soporti-legal---disputas (label:escalado-humano OR label:devolución-tienda-física) newer_than:1d'
    )
  })

  it('leaves a label already in that form and the rest of the query as they are', async () => {
    routeFetch({ '/messages?': {} })

    await searchMessages(7, { query: 'label:soporti-legal---disputas from:"Ana Ruiz" "missing label" is:unread' })

    const listUrl = new URL(global.fetch.mock.calls[0][0])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(listUrl.searchParams.get('q')).toBe(
      'label:soporti-legal---disputas from:"Ana Ruiz" "missing label" is:unread'
    )
  })

  it('asks Gmail only for the headers it shows', async () => {
    routeFetch({ '/messages?': { messages: [{ id: 'm1' }] }, '/messages/m1?': metadata('m1') })

    await searchMessages(7, { query: 'acme' })

    const metadataUrl = new URL(global.fetch.mock.calls[1][0])
    expect(metadataUrl.searchParams.get('format')).toBe('metadata')
    expect(metadataUrl.searchParams.getAll('metadataHeaders')).toEqual(['From', 'To', 'Cc', 'Subject', 'Date'])
  })

  it('lists the latest mail when the query is empty and caps the limit', async () => {
    routeFetch({ '/messages?': {} })

    const result = await searchMessages(7, { query: '', maxResults: 500 })

    const listUrl = new URL(global.fetch.mock.calls[0][0])
    expect(listUrl.searchParams.has('q')).toBe(false)
    expect(listUrl.searchParams.has('pageToken')).toBe(false)
    expect(listUrl.searchParams.get('maxResults')).toBe('25')
    expect(result.messages).toEqual([])
    expect(result.hasMore).toBe(false)
  })

  it('links to the mailbox without an account when the email is unknown', async () => {
    describeGoogleConnection.mockResolvedValue({ email: null })
    routeFetch({ '/messages?': { messages: [{ id: 'm1' }] }, '/messages/m1?': metadata('m1') })

    const result = await searchMessages(7, { query: 'acme' })

    expect(result.messages[0].url).toBe('https://mail.google.com/mail/#all/t-m1')
  })

  it('redacts secrets in subjects and snippets and shortens long recipient lists', async () => {
    const recipients = Array.from({ length: 40 }, (_, index) => `person${index}@acme.com`).join(', ')
    routeFetch({
      '/messages?': { messages: [{ id: 'm1' }] },
      '/messages/m1?': metadata('m1', {
        snippet: 'the key is sk-abcdefghijklmnopqrstuvwxyz123456',
        payload: {
          headers: headers({
            From: 'ops@acme.com',
            To: recipients,
            Cc: 'x@acme.com',
            Subject: 'ghp_abcdefghijklmnopqrstuvwxyz1234',
          }),
        },
      }),
    })

    const [message] = (await searchMessages(7, { query: 'key' })).messages

    expect(message.snippet).toBe('the key is [redacted]')
    expect(message.subject).toBe('[redacted]')
    expect(message.to).toHaveLength(301)
    expect(message.to.endsWith('…')).toBe(true)
    expect(message.cc).toBe('x@acme.com')
  })
})

function threadMessage(id, { body, from = 'Ana <ana@acme.com>', date = '2026-11-16T09:30:00Z', parts } = {}) {
  return {
    id,
    threadId: 'thread-1',
    internalDate: String(Date.parse(date)),
    payload: {
      mimeType: parts ? 'multipart/mixed' : 'text/plain',
      headers: headers({ From: from, To: 'me@soporti.dev', Subject: 'Pricing call' }),
      body: parts ? { size: 0 } : { size: body.length, data: encode(body) },
      parts,
    },
  }
}

describe('getThread', () => {
  it('returns every message oldest first with its plain-text body', async () => {
    routeFetch({
      '/threads/thread-1?': {
        id: 'thread-1',
        messages: [threadMessage('m1', { body: 'Hello,\n\n\n\nCan we talk pricing?' })],
      },
    })

    const thread = await getThread(7, 'thread-1', { timeZone: 'Europe/Madrid' })

    expect(new URL(global.fetch.mock.calls[0][0]).searchParams.get('format')).toBe('full')
    expect(thread).toEqual({
      untrustedContent: UNTRUSTED_EMAIL_NOTICE,
      threadId: 'thread-1',
      subject: 'Pricing call',
      url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/thread-1',
      messages: [
        {
          id: 'm1',
          from: 'Ana <ana@acme.com>',
          to: 'me@soporti.dev',
          date: '2026-11-16T10:30:00+01:00',
          body: 'Hello,\n\nCan we talk pricing?',
        },
      ],
      truncated: false,
    })
  })

  it('marks a draft that was not sent yet', async () => {
    routeFetch({
      '/threads/thread-1?': {
        id: 'thread-1',
        messages: [
          { ...threadMessage('m1', { body: 'Where is my order?' }), labelIds: ['INBOX'] },
          { ...threadMessage('m2', { body: 'It ships today.', from: 'me@soporti.dev' }), labelIds: ['DRAFT'] },
        ],
      },
    })

    const { messages } = await getThread(7, 'thread-1')

    expect(messages.map(message => [message.id, message.draft])).toEqual([
      ['m1', undefined],
      ['m2', true],
    ])
  })

  it('prefers the plain-text part and lists attachments by part without downloading them', async () => {
    const parts = [
      {
        partId: '0',
        mimeType: 'multipart/alternative',
        filename: '',
        body: { size: 0 },
        parts: [
          { partId: '0.0', mimeType: 'text/plain', filename: '', body: { data: encode('Plain version') } },
          { partId: '0.1', mimeType: 'text/html', filename: '', body: { data: encode('<p>HTML version</p>') } },
        ],
      },
      {
        partId: '1',
        mimeType: 'image/png',
        filename: 'image001.png',
        headers: headers({ 'Content-Disposition': 'inline; filename="image001.png"' }),
        body: { attachmentId: 'att-logo', size: 4096 },
      },
      {
        partId: '2',
        mimeType: 'application/pdf',
        filename: 'quote.pdf',
        headers: headers({ 'Content-Disposition': 'inline; filename="quote.pdf"' }),
        body: { attachmentId: 'att-1', size: 2048 },
      },
      { partId: '3', mimeType: 'image/jpeg', filename: 'damage.jpg', body: { attachmentId: 'att-2', size: 9000 } },
    ]
    routeFetch({ '/threads/thread-1?': { id: 'thread-1', messages: [threadMessage('m1', { parts })] } })

    const [message] = (await getThread(7, 'thread-1')).messages

    expect(message.body).toBe('Plain version')
    expect(message.attachments).toEqual([
      { partId: '1', name: 'image001.png', mimeType: 'image/png', size: 4096 },
      { partId: '2', name: 'quote.pdf', mimeType: 'application/pdf', size: 2048 },
      { partId: '3', name: 'damage.jpg', mimeType: 'image/jpeg', size: 9000 },
    ])
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('lists every image shown inside the body with its name, type and size', async () => {
    const parts = [
      { partId: '0', mimeType: 'text/plain', filename: '', body: { data: encode('Here is the receipt') } },
      {
        partId: '1',
        mimeType: 'image/jpeg',
        filename: 'IMG_1150.jpeg',
        headers: headers({ 'Content-Disposition': 'inline; filename="IMG_1150.jpeg"' }),
        body: { attachmentId: 'att-photo', size: 2_622_591 },
      },
      {
        partId: '2',
        mimeType: 'image/jpeg',
        filename: 'image0.jpeg',
        headers: headers({ 'Content-Disposition': 'inline; filename="image0.jpeg"' }),
        body: { attachmentId: 'att-photo-2', size: 370_000 },
      },
    ]
    routeFetch({ '/threads/thread-1?': { id: 'thread-1', messages: [threadMessage('m1', { parts })] } })

    const [message] = (await getThread(7, 'thread-1')).messages

    expect(message.attachments).toEqual([
      { partId: '1', name: 'IMG_1150.jpeg', mimeType: 'image/jpeg', size: 2_622_591 },
      { partId: '2', name: 'image0.jpeg', mimeType: 'image/jpeg', size: 370_000 },
    ])
  })

  it('falls back to the html part without its styles', async () => {
    const parts = [
      {
        mimeType: 'text/html',
        filename: '',
        body: {
          data: encode(
            '<html><head><style>p { color: red }</style></head><body><p>Refund &amp; return</p></body></html>'
          ),
        },
      },
    ]
    routeFetch({ '/threads/thread-1?': { id: 'thread-1', messages: [threadMessage('m1', { parts })] } })

    const [message] = (await getThread(7, 'thread-1')).messages

    expect(message.body).toBe('Refund & return')
    expect(message.attachments).toBeUndefined()
  })

  it('drops quoted lines after the first message, since they repeat the messages above', async () => {
    routeFetch({
      '/threads/thread-1?': {
        id: 'thread-1',
        messages: [
          threadMessage('m1', { body: 'Forwarded context:\n> original line' }),
          threadMessage('m2', { body: 'Sure, Thursday works.\n\nOn Mon Ana wrote:\n> Can we talk pricing?\n> Thanks' }),
        ],
      },
    })

    const { messages } = await getThread(7, 'thread-1')

    expect(messages[0].body).toBe('Forwarded context:\n> original line')
    expect(messages[1].body).toBe('Sure, Thursday works.\n\nOn Mon Ana wrote:')
  })

  it('redacts secrets in bodies', async () => {
    routeFetch({
      '/threads/thread-1?': {
        id: 'thread-1',
        messages: [threadMessage('m1', { body: 'Use postgres://admin:hunter2@db.acme.com/prod' })],
      },
    })

    const [message] = (await getThread(7, 'thread-1')).messages

    expect(message.body).toBe('Use postgres://[redacted]@db.acme.com/prod')
  })

  it('caps each message and keeps the newest messages whole when the thread is too long', async () => {
    const long = 'x'.repeat(MAX_MESSAGE_CHARS + 100)
    const count = Math.ceil(MAX_THREAD_CHARS / MAX_MESSAGE_CHARS) + 1
    const messages = Array.from({ length: count }, (_, index) => threadMessage(`m${index}`, { body: long }))
    routeFetch({ '/threads/thread-1?': { id: 'thread-1', messages } })

    const thread = await getThread(7, 'thread-1')

    const lengths = thread.messages.map(message => message.body.length)
    expect(lengths.at(-1)).toBe(MAX_MESSAGE_CHARS)
    expect(lengths.reduce((sum, length) => sum + length, 0)).toBe(MAX_THREAD_CHARS)
    expect(lengths[0]).toBe(0)
    expect(thread.messages.every(message => message.truncated)).toBe(true)
    expect(thread.truncated).toBe(true)
  })

  it('cuts a long email between whole characters', async () => {
    routeFetch({
      '/threads/thread-1?': {
        id: 'thread-1',
        messages: [threadMessage('m1', { body: `${'a'.repeat(MAX_MESSAGE_CHARS - 1)}😀b` })],
      },
    })

    const [message] = (await getThread(7, 'thread-1')).messages

    expect(message.body).toBe('a'.repeat(MAX_MESSAGE_CHARS - 1))
    expect(message.truncated).toBe(true)
  })

  it('drops the null characters of a body decoded from a wider encoding', async () => {
    routeFetch({
      '/threads/thread-1?': {
        id: 'thread-1',
        messages: [threadMessage('m1', { body: 'W\u0000h\u0000e\u0000r\u0000e\u0000?\u0000' })],
      },
    })

    const [message] = (await getThread(7, 'thread-1')).messages

    expect(message.body).toBe('Where?')
  })

  it('encodes the thread id into the path', async () => {
    routeFetch({ '/threads/': { id: 'a/b', messages: [] } })

    const thread = await getThread(7, 'a/b')

    expect(global.fetch.mock.calls[0][0]).toContain('/threads/a%2Fb?')
    expect(thread.messages).toEqual([])
    expect(thread.subject).toBeUndefined()
  })
})

function attachmentMessage(parts) {
  return {
    id: 'm1',
    threadId: 'thread-1',
    payload: {
      partId: '',
      mimeType: 'multipart/mixed',
      filename: '',
      body: { size: 0 },
      parts: [
        { partId: '0', mimeType: 'text/plain', filename: '', body: { size: 5, data: encode('Hello') } },
        ...parts,
      ],
    },
  }
}

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const THREAD_URL = 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/thread-1'

describe('getAttachment', () => {
  it('downloads an attachment by its part and returns its text, whatever mime type the sender gave it', async () => {
    const pdf = {
      partId: '1',
      mimeType: 'application/octet-stream',
      filename: 'Invoice 1042.pdf',
      body: { attachmentId: 'att-1', size: 2048 },
    }
    routeFetch({
      '/messages/m1?': attachmentMessage([pdf]),
      '/messages/m1/attachments/att-1': { size: 2048, data: encode('pdf-bytes') },
    })
    parseIsolated.mockResolvedValue('Invoice 1042 · total 120 EUR')

    const attachment = await getAttachment(7, 'm1', '1')

    const messageUrl = new URL(global.fetch.mock.calls[0][0])
    expect(messageUrl.searchParams.get('format')).toBe('full')
    expect(messageUrl.searchParams.get('fields')).toBe('id,threadId,payload')
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(parseIsolated).toHaveBeenCalledTimes(1)
    expect(parseIsolated).toHaveBeenCalledWith(
      Buffer.from('pdf-bytes'),
      expect.objectContaining({ parser: 'pdf', maxChars: MAX_ATTACHMENT_CHARS * 2 })
    )
    expect(attachment).toEqual({
      untrustedContent: UNTRUSTED_ATTACHMENT_NOTICE,
      messageId: 'm1',
      partId: '1',
      name: 'Invoice 1042.pdf',
      mimeType: 'application/octet-stream',
      size: 2048,
      url: THREAD_URL,
      text: 'Invoice 1042 · total 120 EUR',
      truncated: false,
    })
  })

  it('returns an image as the image itself, typed by its bytes, reading a body Gmail sent inline', async () => {
    const photo = {
      partId: '1',
      mimeType: 'image/png',
      filename: 'damage.png',
      body: { size: JPEG_BYTES.length, data: JPEG_BYTES.toString('base64url') },
    }
    routeFetch({ '/messages/m1?': attachmentMessage([photo]) })

    const attachment = await getAttachment(7, 'm1', '1')

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(attachment.image).toBe(`data:image/jpeg;base64,${JPEG_BYTES.toString('base64')}`)
    expect(attachment.error).toBeUndefined()
  })

  it('refuses an unsupported, oversized or empty attachment without downloading it, and links the email', async () => {
    const parts = [
      { partId: '1', mimeType: 'application/zip', filename: 'docs.zip', body: { attachmentId: 'a1', size: 10 } },
      {
        partId: '2',
        mimeType: 'application/pdf',
        filename: 'dua.pdf',
        body: { attachmentId: 'a2', size: MAX_ATTACHMENT_BYTES + 1 },
      },
      {
        partId: '3',
        mimeType: 'image/jpeg',
        filename: 'photo.jpg',
        body: { attachmentId: 'a3', size: MAX_IMAGE_BYTES + 1 },
      },
      { partId: '4', mimeType: 'text/csv', filename: 'orders.csv', body: { size: 0 } },
    ]
    routeFetch({ '/messages/m1?': attachmentMessage(parts) })

    const [zip, pdf, photo, csv] = await Promise.all(['1', '2', '3', '4'].map(partId => getAttachment(7, 'm1', partId)))

    expect(zip.error).toBe('unsupported_type')
    expect(zip.notice).toBe(
      `This type of file cannot be read: only PDF, Word (.docx), Excel (.xlsx), CSV and PNG, JPEG, WEBP or GIF images. Open it in Gmail: ${THREAD_URL}`
    )
    expect(pdf.error).toBe('too_large')
    expect(photo.error).toBe('too_large')
    expect(photo.notice).toContain('10 MB for a document and 7 MB for an image')
    expect(csv.error).toBe('empty')
    expect(global.fetch.mock.calls.some(([url]) => url.includes('/attachments/'))).toBe(false)
  })

  it('tells a scanned pdf, a broken file and bytes that are not an image apart from a read', async () => {
    const parts = [
      { partId: '1', mimeType: 'application/pdf', filename: 'scan.pdf', body: { attachmentId: 'a1', size: 3 } },
      { partId: '2', mimeType: 'application/pdf', filename: 'locked.pdf', body: { attachmentId: 'a2', size: 3 } },
      { partId: '3', mimeType: 'image/png', filename: 'fake.png', body: { size: 3, data: encode('<a>') } },
    ]
    routeFetch({
      '/messages/m1?': attachmentMessage(parts),
      '/messages/m1/attachments/': { size: 3, data: encode('pdf') },
    })
    parseIsolated.mockResolvedValueOnce('   ').mockRejectedValueOnce(new Error('parse failed'))

    const scan = await getAttachment(7, 'm1', '1')
    const locked = await getAttachment(7, 'm1', '2')
    const fake = await getAttachment(7, 'm1', '3')

    expect(scan.error).toBe('empty')
    expect(scan.notice).toContain('A PDF like this is usually a scan, and scans cannot be read yet.')
    expect(locked.error).toBe('parse_failed')
    expect(locked.notice).toContain('it may be damaged, encrypted or protected with a password')
    expect(fake.error).toBe('parse_failed')
    expect(fake.image).toBeUndefined()
  })

  it('fails clearly when the part is not an attachment of the message', async () => {
    routeFetch({ '/messages/': attachmentMessage([]) })

    await expect(getAttachment(7, 'm1', '0')).rejects.toThrow(
      'Message m1 has no attachment with partId "0". Read the thread with get_gmail_thread to see its attachments.'
    )
    await expect(getAttachment(7, 'm/1', '9')).rejects.toThrow('has no attachment with partId "9"')
    expect(global.fetch.mock.calls[1][0]).toContain('/messages/m%2F1?')
  })
})

describe('createDraft', () => {
  const DRAFT = { id: 'r-1', message: { id: 'm-9', threadId: 't1' } }

  function replyThread(messages) {
    return { id: 't1', messages }
  }

  function received(id, values, labelIds = ['INBOX']) {
    return { id, labelIds, payload: { headers: headers(values) } }
  }

  function routeDraft(thread) {
    global.fetch.mockImplementation(async (url, options) => {
      if (url.startsWith(`${BASE_URL}/threads/`)) return jsonResponse(thread)
      if (url === `${BASE_URL}/drafts` && options.method === 'POST') return jsonResponse(DRAFT)
      throw new Error(`Unexpected request ${url}`)
    })
  }

  function sentDraft() {
    const call = global.fetch.mock.calls.find(([url]) => url === `${BASE_URL}/drafts`)
    const payload = JSON.parse(call[1].body)
    const text = Buffer.from(payload.message.raw, 'base64url').toString('utf8')
    const [head, body] = text.split('\r\n\r\n')

    return {
      threadId: payload.message.threadId,
      headers: head.split('\r\n'),
      body: Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'),
    }
  }

  const BASE_INPUT = { threadId: null, to: null, cc: null, bcc: null, subject: null, body: 'Hi', replyAll: false }

  it('replies to the last sender inside the thread with the threading headers', async () => {
    routeDraft(
      replyThread([
        received(
          'm1',
          { 'Message-ID': '<m1@acme.com>', From: 'me@soporti.dev', To: 'ana@acme.com', Subject: 'Order 1042' },
          ['SENT']
        ),
        received('m2', {
          'Message-ID': '<m2@acme.com>',
          References: '<m1@acme.com>',
          From: 'Ana <ana@acme.com>',
          To: 'me@soporti.dev',
          Cc: 'bob@acme.com',
          Subject: 'Re: Order 1042',
        }),
      ])
    )

    const draft = await createDraft(7, { ...BASE_INPUT, threadId: 't1', body: 'Hola Ana' })

    expect(draft).toEqual({
      draftId: 'r-1',
      threadId: 't1',
      to: ['Ana <ana@acme.com>'],
      cc: [],
      bcc: [],
      subject: 'Re: Order 1042',
      url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#drafts?compose=m-9',
      sent: false,
    })
    const sent = sentDraft()
    expect(sent.threadId).toBe('t1')
    expect(sent.headers).toEqual(
      expect.arrayContaining([
        'To: "Ana" <ana@acme.com>',
        'Subject: Re: Order 1042',
        'In-Reply-To: <m2@acme.com>',
        'References: <m1@acme.com> <m2@acme.com>',
      ])
    )
    expect(sent.body).toBe('Hola Ana')
    expect(global.fetch.mock.calls[0][0]).toContain('/threads/t1?format=metadata')
  })

  it('copies everyone else but the user on reply all, preferring Reply-To and skipping existing drafts', async () => {
    routeDraft(
      replyThread([
        received('m1', {
          'Message-ID': '<m1@acme.com>',
          From: 'Ana <ana@acme.com>',
          'Reply-To': 'support@acme.com',
          To: 'Me <ME@soporti.dev>, bob@acme.com',
          Cc: 'carl@acme.com, support@acme.com',
          Subject: 'Pricing',
        }),
        received('m2', { From: 'me@soporti.dev', Subject: 'Re: Pricing' }, ['DRAFT']),
      ])
    )

    const draft = await createDraft(7, { ...BASE_INPUT, threadId: 't1', replyAll: true })

    expect(draft.to).toEqual(['support@acme.com'])
    expect(draft.cc).toEqual(['bob@acme.com', 'carl@acme.com'])
    expect(draft.subject).toBe('Re: Pricing')
  })

  it('writes again to the same people when the user sent the last message', async () => {
    routeDraft(
      replyThread([
        received(
          'm1',
          { From: 'me@soporti.dev', To: 'ana@acme.com', Cc: 'ana@acme.com, bob@acme.com', Subject: 'Hi' },
          ['SENT']
        ),
      ])
    )

    const replyOne = await createDraft(7, { ...BASE_INPUT, threadId: 't1' })
    const replyAll = await createDraft(7, { ...BASE_INPUT, threadId: 't1', replyAll: true })

    expect(replyOne).toMatchObject({ to: ['ana@acme.com'], cc: [] })
    expect(replyAll).toMatchObject({ to: ['ana@acme.com'], cc: ['bob@acme.com'] })
  })

  it('uses the recipients the user named over the ones of the thread', async () => {
    routeDraft(replyThread([received('m1', { From: 'ana@acme.com', Subject: 'Hi' })]))

    const draft = await createDraft(7, { ...BASE_INPUT, threadId: 't1', to: ['ops@acme.com'], bcc: ['me@soporti.dev'] })

    expect(draft).toMatchObject({ to: ['ops@acme.com'], cc: [], bcc: ['me@soporti.dev'] })
  })

  it('creates a new email outside any thread and redacts secrets from it', async () => {
    routeDraft(null)

    const draft = await createDraft(7, {
      ...BASE_INPUT,
      to: ['ana@acme.com'],
      subject: 'Your return',
      body: 'Use ghp_abcdefghijklmnopqrstuvwxyz0123456789 to log in',
    })

    expect(draft).toMatchObject({ to: ['ana@acme.com'], subject: 'Your return', sent: false })
    const sent = sentDraft()
    expect(sent.threadId).toBeUndefined()
    expect(sent.body).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a new email without a subject or a recipient before calling Gmail', async () => {
    await expect(createDraft(7, { ...BASE_INPUT, to: ['ana@acme.com'] })).rejects.toThrow(
      'A new email needs a subject.'
    )
    await expect(createDraft(7, { ...BASE_INPUT, subject: 'Hi' })).rejects.toThrow(
      'The email needs at least one recipient in "to".'
    )
    await expect(createDraft(7, { ...BASE_INPUT, to: ['Ana Ruiz'], subject: 'Hi' })).rejects.toThrow(
      '"Ana Ruiz" must be a single email address'
    )
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('rejects a recipient that smuggles in a second address, even on a reply', async () => {
    routeDraft(replyThread([received('m1', { From: 'ana@acme.com', Subject: 'Hi' })]))

    await expect(createDraft(7, { ...BASE_INPUT, threadId: 't1', cc: ['x <a@b.com>, evil@x.com'] })).rejects.toThrow(
      '"x <a@b.com>, evil@x.com" must be a single email address'
    )
    await expect(
      createDraft(7, { ...BASE_INPUT, threadId: 't1', bcc: ['A" <evil@x.com>, "B <a@b.com>'] })
    ).rejects.toThrow('must be a single email address')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('replies to a sender whose display name has inner quotes as one valid recipient', async () => {
    routeDraft(replyThread([received('m1', { From: 'Ana "Boss" Ruiz <ana@acme.com>', Subject: 'Hi' })]))

    const draft = await createDraft(7, { ...BASE_INPUT, threadId: 't1' })

    expect(draft.to).toEqual(['Ana "Boss" Ruiz <ana@acme.com>'])
    expect(sentDraft().headers).toContain('To: "Ana \\"Boss\\" Ruiz" <ana@acme.com>')
  })

  it('refuses to reply when the thread sender has no usable address', async () => {
    routeDraft(replyThread([received('m1', { From: 'undisclosed-recipients:;', Subject: 'Hi' })]))

    await expect(createDraft(7, { ...BASE_INPUT, threadId: 't1' })).rejects.toThrow(
      '"undisclosed-recipients:;" is not an email address.'
    )
  })

  it('fails clearly when the thread has nothing to reply to', async () => {
    routeDraft(replyThread([received('m1', { From: 'me@soporti.dev' }, ['DRAFT'])]))

    await expect(createDraft(7, { ...BASE_INPUT, threadId: 't1' })).rejects.toThrow(
      'Gmail thread t1 has no message to reply to.'
    )
  })

  it('links to the drafts folder without an account when the email is unknown', async () => {
    describeGoogleConnection.mockResolvedValue(null)
    routeDraft(null)

    const draft = await createDraft(7, { ...BASE_INPUT, to: ['ana@acme.com'], subject: 'Hi' })

    expect(draft.url).toBe('https://mail.google.com/mail#drafts?compose=m-9')
  })
})

describe('sendEmail', () => {
  const SENT = { id: 'm-10', threadId: 't1', labelIds: ['SENT'] }
  const BASE_INPUT = { threadId: null, to: null, cc: null, bcc: null, subject: null, body: 'Hi', replyAll: false }

  function routeSend(thread) {
    global.fetch.mockImplementation(async (url, options) => {
      if (url.startsWith(`${BASE_URL}/threads/`)) return jsonResponse(thread)
      if (url === `${BASE_URL}/messages/send` && options.method === 'POST') return jsonResponse(SENT)
      throw new Error(`Unexpected request ${url}`)
    })
  }

  function sentMessage() {
    const call = global.fetch.mock.calls.find(([url]) => url === `${BASE_URL}/messages/send`)
    const payload = JSON.parse(call[1].body)
    const [head, body] = Buffer.from(payload.raw, 'base64url').toString('utf8').split('\r\n\r\n')

    return {
      threadId: payload.threadId,
      headers: head.split('\r\n'),
      body: Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'),
    }
  }

  it('sends a reply to the last sender inside the thread and returns the conversation', async () => {
    routeSend({
      id: 't1',
      messages: [
        {
          id: 'm1',
          labelIds: ['INBOX'],
          payload: {
            headers: headers({ 'Message-ID': '<m1@acme.com>', From: 'Ana <ana@acme.com>', Subject: 'Order 1042' }),
          },
        },
      ],
    })

    const sent = await sendEmail(7, { ...BASE_INPUT, threadId: 't1', body: 'Hola Ana' })

    expect(sent).toEqual({
      messageId: 'm-10',
      threadId: 't1',
      to: ['Ana <ana@acme.com>'],
      cc: [],
      bcc: [],
      subject: 'Re: Order 1042',
      url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1',
      sent: true,
    })
    const message = sentMessage()
    expect(message.threadId).toBe('t1')
    expect(message.headers).toEqual(
      expect.arrayContaining(['To: "Ana" <ana@acme.com>', 'Subject: Re: Order 1042', 'In-Reply-To: <m1@acme.com>'])
    )
    expect(message.body).toBe('Hola Ana')
    expect(global.fetch.mock.calls.some(([url]) => url.includes('/drafts'))).toBe(false)
  })

  it('sends a new email outside any thread with secrets redacted', async () => {
    routeSend(null)

    const sent = await sendEmail(7, {
      ...BASE_INPUT,
      to: ['ana@acme.com'],
      subject: 'Your return',
      body: 'Use ghp_abcdefghijklmnopqrstuvwxyz0123456789 to log in',
    })

    expect(sent).toMatchObject({ to: ['ana@acme.com'], subject: 'Your return', sent: true })
    const message = sentMessage()
    expect(message.threadId).toBeUndefined()
    expect(message.body).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('sends nothing when the recipients are missing or smuggle in a second address', async () => {
    await expect(sendEmail(7, { ...BASE_INPUT, subject: 'Hi' })).rejects.toThrow(
      'The email needs at least one recipient in "to".'
    )
    await expect(sendEmail(7, { ...BASE_INPUT, to: ['x <a@b.com>, evil@x.com'], subject: 'Hi' })).rejects.toThrow(
      'must be a single email address'
    )
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('sendDraft', () => {
  const DRAFT_HEADERS = { To: 'Ana <ana@acme.com>', Cc: 'bob@acme.com', Subject: 'Order 1042' }

  function draftMetadata(values) {
    return { id: 'r-1', message: { id: 'm-9', threadId: 't1', payload: { headers: headers(values) } } }
  }

  function routeDrafts({ listPage, draft = draftMetadata(DRAFT_HEADERS) }) {
    global.fetch.mockImplementation(async (url, options) => {
      if (url.startsWith(`${BASE_URL}/drafts?`))
        return jsonResponse(listPage(new URL(url).searchParams.get('pageToken')))
      if (url.startsWith(`${BASE_URL}/drafts/r-1?`)) return jsonResponse(draft)
      if (url === `${BASE_URL}/drafts/send` && options.method === 'POST') {
        return jsonResponse({ id: 'm-9', threadId: 't1', labelIds: ['SENT'] })
      }
      throw new Error(`Unexpected request ${url}`)
    })
  }

  function sendCalls() {
    return global.fetch.mock.calls.filter(([url]) => url === `${BASE_URL}/drafts/send`)
  }

  function listCalls() {
    return global.fetch.mock.calls.filter(([url]) => url.startsWith(`${BASE_URL}/drafts?`))
  }

  const ONE_DRAFT = () => ({ drafts: [{ id: 'r-1', message: { id: 'm-9' } }] })

  it('finds a draft by the id of its message, sends it and returns who got it', async () => {
    routeDrafts({ listPage: ONE_DRAFT })

    const sent = await sendDraft(7, 'm-9')

    expect(sent).toEqual({
      draftId: 'r-1',
      messageId: 'm-9',
      threadId: 't1',
      to: ['Ana <ana@acme.com>'],
      cc: ['bob@acme.com'],
      bcc: [],
      subject: 'Order 1042',
      url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1',
      sent: true,
    })
    expect(sendCalls()).toHaveLength(1)
    expect(JSON.parse(sendCalls()[0][1].body)).toEqual({ id: 'r-1' })
  })

  it('sends a draft by its own draft id, looking through later pages of drafts', async () => {
    routeDrafts({
      listPage: token => {
        if (!token) return { drafts: [{ id: 'r-0', message: { id: 'm-0' } }], nextPageToken: 'p2' }
        return ONE_DRAFT()
      },
    })

    const sent = await sendDraft(7, 'r-1')

    expect(sent).toMatchObject({ draftId: 'r-1', sent: true })
    expect(listCalls()).toHaveLength(2)
    expect(listCalls()[1][0]).toContain('pageToken=p2')
  })

  it('sends nothing when no draft has that id, after a bounded number of pages', async () => {
    routeDrafts({ listPage: () => ({ drafts: [{ id: 'r-0', message: { id: 'm-0' } }], nextPageToken: 'more' }) })

    await expect(sendDraft(7, 'm-404')).rejects.toThrow('No draft with id "m-404" in this Gmail')
    expect(listCalls()).toHaveLength(4)
    expect(sendCalls()).toHaveLength(0)
  })

  it('refuses to send a draft that has no recipient', async () => {
    routeDrafts({ listPage: ONE_DRAFT, draft: draftMetadata({ Subject: 'Order 1042' }) })

    await expect(sendDraft(7, 'r-1')).rejects.toThrow('Draft "r-1" has no recipient, so it was not sent.')
    expect(sendCalls()).toHaveLength(0)
  })
})

describe('labelThreads', () => {
  const LABELS = {
    labels: [
      { id: 'INBOX', name: 'INBOX', type: 'system' },
      { id: 'TRASH', name: 'TRASH', type: 'system' },
      { id: 'Label_1', name: 'Customs', type: 'user' },
      { id: 'Label_2', name: 'Legal/Contracts', type: 'user' },
    ],
  }

  function routeLabels(labels, failedThreads = {}) {
    global.fetch.mockImplementation(async url => {
      if (url === `${BASE_URL}/labels`) return jsonResponse(labels)

      const threadId = decodeURIComponent(url.slice(`${BASE_URL}/threads/`.length).replace('/modify', ''))
      if (failedThreads[threadId]) return jsonResponse({ error: { message: 'Not Found' } }, failedThreads[threadId])

      return jsonResponse({ id: threadId })
    })
  }

  function modifyCalls() {
    return global.fetch.mock.calls
      .filter(([url]) => url.endsWith('/modify'))
      .map(([url, options]) => ({ url, method: options.method, body: JSON.parse(options.body) }))
  }

  it('changes nothing when a label to take off does not exist and it was not asked to skip it', async () => {
    routeLabels(LABELS)

    await expect(labelThreads(7, { threadIds: ['t1'], add: ['Customs'], remove: ['Old label'] })).rejects.toThrow(
      'No label named "Old label" in this Gmail, so nothing was changed.'
    )
    expect(modifyCalls()).toEqual([])
  })

  it('skips a label to take off that no longer exists when asked to, and still adds the other', async () => {
    routeLabels(LABELS)

    const result = await labelThreads(7, {
      threadIds: ['t1'],
      add: ['Customs'],
      remove: ['Old label', 'Legal/Contracts'],
      isMissingRemovalSkipped: true,
    })

    expect(modifyCalls()).toEqual([
      {
        url: `${BASE_URL}/threads/t1/modify`,
        method: 'POST',
        body: { addLabelIds: ['Label_1'], removeLabelIds: ['Label_2'] },
      },
    ])
    expect(result.removed).toEqual(['Legal/Contracts'])
  })

  it('refuses a system label to take off even when asked to skip the missing ones, and changes nothing', async () => {
    routeLabels(LABELS)

    await expect(
      labelThreads(7, {
        threadIds: ['t1'],
        add: ['Customs'],
        remove: ['Old label', 'inbox'],
        isMissingRemovalSkipped: true,
      })
    ).rejects.toThrow(
      '"inbox" is a Gmail system label, and only your own labels can be put or taken off here, so nothing was changed.'
    )
    expect(modifyCalls()).toEqual([])
  })

  it('adds and removes the named labels on every thread, matching names without case', async () => {
    routeLabels(LABELS)

    const result = await labelThreads(7, {
      threadIds: ['t1', 't/2', 't1'],
      add: ['customs'],
      remove: ['Legal/Contracts'],
    })

    expect(modifyCalls()).toEqual([
      {
        url: `${BASE_URL}/threads/t1/modify`,
        method: 'POST',
        body: { addLabelIds: ['Label_1'], removeLabelIds: ['Label_2'] },
      },
      {
        url: `${BASE_URL}/threads/t%2F2/modify`,
        method: 'POST',
        body: { addLabelIds: ['Label_1'], removeLabelIds: ['Label_2'] },
      },
    ])
    expect(result).toEqual({
      added: ['Customs'],
      removed: ['Legal/Contracts'],
      threads: [
        { threadId: 't1', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1' },
        { threadId: 't/2', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t/2' },
      ],
    })
  })

  it('sends a label named twice only once', async () => {
    routeLabels(LABELS)

    const result = await labelThreads(7, { threadIds: ['t1'], add: ['Customs', ' customs '], remove: [] })

    expect(modifyCalls()[0].body).toEqual({ addLabelIds: ['Label_1'], removeLabelIds: [] })
    expect(result.added).toEqual(['Customs'])
  })

  it('reports a thread that failed and still labels the others', async () => {
    routeLabels(LABELS, { gone: 404 })

    const result = await labelThreads(7, { threadIds: ['gone', 't1'], add: ['Customs'], remove: [] })

    expect(result.threads).toEqual([
      { threadId: 'gone', error: 'Gmail found nothing with that id. It may have been deleted, or the id is wrong.' },
      { threadId: 't1', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1' },
    ])
  })

  it('says which failed threads are worth labeling again later', async () => {
    routeLabels(LABELS, { busy: 503, gone: 404 })

    const result = await labelThreads(7, { threadIds: ['busy', 'gone'], add: ['Customs'], remove: [] })

    expect(result.threads).toStrictEqual([
      { threadId: 'busy', error: 'Gmail request failed (503).', isTemporary: true },
      {
        threadId: 'gone',
        error: 'Gmail found nothing with that id. It may have been deleted, or the id is wrong.',
        isTemporary: undefined,
      },
    ])
  })

  it('changes nothing, points archiving to its own tool and lists the labels of the mailbox when a name does not exist', async () => {
    routeLabels(LABELS)

    await expect(labelThreads(7, { threadIds: ['t1'], add: ['Customs', 'Invoices'], remove: [] })).rejects.toThrow(
      'No label named "Invoices" in this Gmail, so nothing was changed. Only labels that already exist can be used, and system labels like INBOX, UNREAD or TRASH cannot be changed here: to archive or mark as read, use archive_gmail_threads. The labels of this mailbox are "Customs", "Legal/Contracts".'
    )
    expect(modifyCalls()).toEqual([])
  })

  it('refuses a system label, so it can never archive or delete', async () => {
    routeLabels(LABELS)

    await expect(labelThreads(7, { threadIds: ['t1'], add: ['TRASH'], remove: ['INBOX'] })).rejects.toThrow(
      'No label named "TRASH" in this Gmail'
    )
    expect(modifyCalls()).toEqual([])
  })

  it('says when the mailbox has no labels of its own and cuts a long list of them', async () => {
    routeLabels({ labels: [] })

    await expect(labelThreads(7, { threadIds: ['t1'], add: ['Customs'], remove: [] })).rejects.toThrow(
      'This mailbox has no labels of its own yet: the user has to create one in Gmail first.'
    )

    const many = Array.from({ length: 102 }, (_, index) => ({ id: `Label_${index}`, name: `L${index}`, type: 'user' }))
    routeLabels({ labels: many })

    await expect(labelThreads(7, { threadIds: ['t1'], add: ['Customs'], remove: [] })).rejects.toThrow(
      '"L98", "L99", and 2 more.'
    )
  })

  it('rejects a call with no label to change, or one label both added and removed, before calling Gmail', async () => {
    await expect(labelThreads(7, { threadIds: ['t1'], add: [], remove: [] })).rejects.toThrow(
      'Name at least one label to add or remove.'
    )
    await expect(labelThreads(7, { threadIds: ['t1'], add: ['Customs'], remove: ['customs'] })).rejects.toThrow(
      '"Customs" cannot be added and removed in the same call.'
    )
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('archiveThreads', () => {
  function routeModify(failedThreads = {}) {
    global.fetch.mockImplementation(async url => {
      const threadId = decodeURIComponent(url.slice(`${BASE_URL}/threads/`.length).replace('/modify', ''))

      if (failedThreads[threadId]) return jsonResponse({ error: { message: 'Not Found' } }, failedThreads[threadId])

      return jsonResponse({ id: threadId })
    })
  }

  function modifyCalls() {
    return global.fetch.mock.calls.map(([url, options]) => {
      return { url, method: options.method, body: JSON.parse(options.body) }
    })
  }

  it('archives each thread once by taking it out of the inbox, and nothing else', async () => {
    routeModify()

    const result = await archiveThreads(7, { threadIds: ['t1', 't/2', 't1'], archive: true, markRead: false })

    expect(modifyCalls()).toEqual([
      { url: `${BASE_URL}/threads/t1/modify`, method: 'POST', body: { addLabelIds: [], removeLabelIds: ['INBOX'] } },
      { url: `${BASE_URL}/threads/t%2F2/modify`, method: 'POST', body: { addLabelIds: [], removeLabelIds: ['INBOX'] } },
    ])
    expect(result).toEqual({
      threads: [
        { threadId: 't1', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1' },
        { threadId: 't/2', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t/2' },
      ],
    })
  })

  it('marks a thread as read by taking UNREAD off, and archives and marks it read in one call', async () => {
    routeModify()

    await archiveThreads(7, { threadIds: ['t1'], archive: false, markRead: true })
    await archiveThreads(7, { threadIds: ['t2'], archive: true, markRead: true })

    expect(modifyCalls()).toEqual([
      { url: `${BASE_URL}/threads/t1/modify`, method: 'POST', body: { addLabelIds: [], removeLabelIds: ['UNREAD'] } },
      {
        url: `${BASE_URL}/threads/t2/modify`,
        method: 'POST',
        body: { addLabelIds: [], removeLabelIds: ['INBOX', 'UNREAD'] },
      },
    ])
  })

  it('reports a thread that failed and still archives the others', async () => {
    routeModify({ gone: 404 })

    const result = await archiveThreads(7, { threadIds: ['gone', 't1'], archive: true, markRead: true })

    expect(modifyCalls()).toEqual([
      {
        url: `${BASE_URL}/threads/gone/modify`,
        method: 'POST',
        body: { addLabelIds: [], removeLabelIds: ['INBOX', 'UNREAD'] },
      },
      {
        url: `${BASE_URL}/threads/t1/modify`,
        method: 'POST',
        body: { addLabelIds: [], removeLabelIds: ['INBOX', 'UNREAD'] },
      },
    ])
    expect(result.threads).toEqual([
      { threadId: 'gone', error: 'Gmail found nothing with that id. It may have been deleted, or the id is wrong.' },
      { threadId: 't1', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1' },
    ])
  })

  it('rejects a call that neither archives nor marks as read before calling Gmail', async () => {
    await expect(archiveThreads(7, { threadIds: ['t1'], archive: false, markRead: false })).rejects.toThrow(
      'Set archive, markRead or both to true: with both false there is nothing to change, so nothing was changed.'
    )
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('puts a conversation back in the inbox, and unread when asked, without touching anything else', async () => {
    routeModify()

    const result = await restoreThreads(7, { threadIds: ['t1'], archive: true, markRead: false })
    await restoreThreads(7, { threadIds: ['t2'], archive: true, markRead: true })

    expect(modifyCalls()).toEqual([
      { url: `${BASE_URL}/threads/t1/modify`, method: 'POST', body: { addLabelIds: ['INBOX'], removeLabelIds: [] } },
      {
        url: `${BASE_URL}/threads/t2/modify`,
        method: 'POST',
        body: { addLabelIds: ['INBOX', 'UNREAD'], removeLabelIds: [] },
      },
    ])
    expect(result).toEqual({
      threads: [{ threadId: 't1', url: 'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/t1' }],
    })
  })
})

describe('Gmail quota', () => {
  const REPLY_THREAD = {
    id: 't1',
    messages: [{ id: 'm1', labelIds: ['INBOX'], payload: { headers: headers({ From: 'Ana <ana@acme.com>' }) } }],
  }
  const PDF = {
    partId: '1',
    mimeType: 'application/pdf',
    filename: 'invoice.pdf',
    body: { attachmentId: 'att-1', size: 2048 },
  }

  function reservations() {
    return reserveGmailUnits.mock.calls.map(([userId, { units, isBulk }]) => ({ userId, units, isBulk }))
  }

  it('reserves what each read costs in the quota of its mailbox, as a bulk read when a routine collects its input', async () => {
    routeFetch({
      '/messages?': { messages: [{ id: 'm1', threadId: 't-m1' }] },
      '/messages/m1/attachments/att-1': { size: 2048, data: encode('pdf-bytes') },
      '/messages/m1?': { id: 'm1', threadId: 't1', payload: { mimeType: 'multipart/mixed', parts: [PDF] } },
      '/threads/t1?': { id: 't1', messages: [threadMessage('m1', { body: 'Hello' })] },
    })
    parseIsolated.mockResolvedValue('Invoice 1042')

    await searchMessages(7, { query: 'from:ana' })
    await getThread(7, 't1')
    await getAttachment(7, 'm1', '1')
    await listMessageRefs(7, { query: 'label:legal', isBulk: true })
    await getThread(7, 't1', { isBulk: true })

    expect(reservations()).toEqual([
      { userId: 7, units: 5, isBulk: false },
      { userId: 7, units: 20, isBulk: false },
      { userId: 7, units: 120, isBulk: false },
      { userId: 7, units: 60, isBulk: false },
      { userId: 7, units: 20, isBulk: false },
      { userId: 7, units: 5, isBulk: true },
      { userId: 7, units: 120, isBulk: true },
    ])
  })

  it('reserves what replying, sending, drafting and labelling cost, as urgent calls', async () => {
    routeFetch({
      '/threads/t1/modify': { id: 't1' },
      '/threads/t1?': REPLY_THREAD,
      '/messages/send': { id: 'm-10', threadId: 't1' },
      '/drafts/send': { id: 'm-9', threadId: 't1' },
      '/drafts/r-1?': { id: 'r-1', message: { id: 'm-9', payload: { headers: headers({ To: 'ana@acme.com' }) } } },
      '/drafts?': { drafts: [{ id: 'r-1', message: { id: 'm-9' } }] },
      '/drafts': { id: 'r-2', message: { id: 'm-11', threadId: 't2' } },
      '/labels': { labels: [{ id: 'Label_1', name: 'Customs', type: 'user' }] },
    })
    const email = { threadId: null, to: null, cc: null, bcc: null, subject: null, body: 'Hi', replyAll: false }

    await sendEmail(9, { ...email, threadId: 't1' })
    await createDraft(9, { ...email, to: ['ana@acme.com'], subject: 'Order 1042' })
    await sendDraft(9, 'r-1')
    await labelThreads(9, { threadIds: ['t1'], add: ['Customs'], remove: [] })

    expect(reservations()).toEqual([
      { userId: 9, units: 40, isBulk: false },
      { userId: 9, units: 100, isBulk: false },
      { userId: 9, units: 10, isBulk: false },
      { userId: 9, units: 5, isBulk: false },
      { userId: 9, units: 20, isBulk: false },
      { userId: 9, units: 100, isBulk: false },
      { userId: 9, units: 1, isBulk: false },
      { userId: 9, units: 10, isBulk: false },
    ])
  })

  it('hands the stop of the chat to every call of a send, so none of them waits for a stopped chat', async () => {
    routeFetch({
      '/threads/t1?': REPLY_THREAD,
      '/messages/send': { id: 'm-10', threadId: 't1' },
      '/drafts/send': { id: 'm-9', threadId: 't1' },
      '/drafts/r-1?': { id: 'r-1', message: { id: 'm-9', payload: { headers: headers({ To: 'ana@acme.com' }) } } },
      '/drafts?': { drafts: [{ id: 'r-1', message: { id: 'm-9' } }] },
    })
    const { signal } = new AbortController()
    const email = { threadId: 't1', to: null, cc: null, bcc: null, subject: null, body: 'Hi', replyAll: false }

    await sendEmail(9, email, { signal })
    await sendDraft(9, 'r-1', { signal })

    expect(reserveGmailUnits.mock.calls.map(([, reservation]) => [reservation.units, reservation.signal])).toEqual([
      [40, signal],
      [100, signal],
      [5, signal],
      [20, signal],
      [100, signal],
    ])
  })

  it('hands the stop of the chat to every page of the draft lookup', async () => {
    global.fetch.mockImplementation(async url => {
      if (url.startsWith(`${BASE_URL}/drafts?`)) {
        const isSecondPage = new URL(url).searchParams.has('pageToken')
        return jsonResponse(
          isSecondPage ? { drafts: [{ id: 'r-1', message: { id: 'm-9' } }] } : { nextPageToken: 'p2' }
        )
      }
      if (url.startsWith(`${BASE_URL}/drafts/r-1?`)) {
        return jsonResponse({
          id: 'r-1',
          message: { id: 'm-9', payload: { headers: headers({ To: 'ana@acme.com' }) } },
        })
      }
      return jsonResponse({ id: 'm-9', threadId: 't1' })
    })
    const { signal } = new AbortController()

    await sendDraft(9, 'r-1', { signal })

    expect(reserveGmailUnits.mock.calls.map(([, reservation]) => [reservation.units, reservation.signal])).toEqual([
      [5, signal],
      [5, signal],
      [20, signal],
      [100, signal],
    ])
  })

  it('calls Gmail only once its mailbox has room for the request', async () => {
    let grant
    reserveGmailUnits.mockReturnValueOnce(new Promise(resolve => (grant = resolve)))
    routeFetch({ '/threads/t1?': { id: 't1', messages: [] } })

    const reading = getThread(7, 't1')
    await new Promise(resolve => setImmediate(resolve))
    expect(global.fetch).not.toHaveBeenCalled()
    grant()

    await expect(reading).resolves.toEqual(expect.objectContaining({ threadId: 't1' }))
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('isConfigured', () => {
  it('delegates to the stored Google connection of the user', async () => {
    isGmailConfigured.mockResolvedValue(true)

    expect(await isConfigured(7)).toBe(true)
    expect(isGmailConfigured).toHaveBeenCalledWith(7)
  })
})

describe('threadLink', () => {
  it('links a thread in the mailbox of the connected account', async () => {
    expect(await threadLink(7, 'thread-1')).toBe(
      'https://mail.google.com/mail/u/?authuser=me%40soporti.dev#all/thread-1'
    )
    expect(describeGoogleConnection).toHaveBeenCalledTimes(1)
    expect(describeGoogleConnection).toHaveBeenCalledWith(7)
  })

  it('links a thread in the default mailbox when the account has no address', async () => {
    describeGoogleConnection.mockResolvedValue(null)

    expect(await threadLink(7, 'thread-1')).toBe('https://mail.google.com/mail/#all/thread-1')
  })
})
