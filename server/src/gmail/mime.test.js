import { describe, it, expect } from 'vitest'
import { addressEmail, buildRawMessage, isEmailAddress, isSingleAddress, parseAddressList } from './mime.js'

function decode(raw) {
  const [head, body] = Buffer.from(raw, 'base64url').toString('utf8').split('\r\n\r\n')

  return { headers: head.split('\r\n'), body: Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8') }
}

describe('parseAddressList', () => {
  it('splits on commas outside quotes and angle brackets', () => {
    expect(parseAddressList('"Ruiz, Ana" <ana@acme.com>, bob@acme.com ,Carl <carl@acme.com>')).toEqual([
      '"Ruiz, Ana" <ana@acme.com>',
      'bob@acme.com',
      'Carl <carl@acme.com>',
    ])
  })

  it('returns an empty list for a missing header', () => {
    expect(parseAddressList(undefined)).toEqual([])
  })
})

describe('addressEmail', () => {
  it('extracts the lowercased address from a named or bare address', () => {
    expect(addressEmail('Ana <Ana@Acme.com>')).toBe('ana@acme.com')
    expect(addressEmail(' bob@acme.com ')).toBe('bob@acme.com')
  })
})

describe('isEmailAddress', () => {
  it('accepts named and bare addresses and rejects anything else', () => {
    expect(isEmailAddress('Ana <ana@acme.com>')).toBe(true)
    expect(isEmailAddress('ana@acme.com')).toBe(true)
    expect(isEmailAddress('Ana Ruiz')).toBe(false)
    expect(isEmailAddress('ana@acme')).toBe(false)
  })
})

describe('isSingleAddress', () => {
  it('accepts one bare or named address, with a quoted name that holds a comma', () => {
    expect(isSingleAddress('ana@acme.com')).toBe(true)
    expect(isSingleAddress('Ana Ruiz <ana@acme.com>')).toBe(true)
    expect(isSingleAddress('"Ruiz, Ana" <ana@acme.com>')).toBe(true)
  })

  it('rejects an item that smuggles in a second recipient', () => {
    expect(isSingleAddress('x <a@b.com>, evil@x.com')).toBe(false)
    expect(isSingleAddress('ana@acme.com, evil@x.com')).toBe(false)
    expect(isSingleAddress('A" <evil@x.com>, "B <a@b.com>')).toBe(false)
    expect(isSingleAddress('Ana "Boss" <ana@acme.com>')).toBe(false)
  })
})

describe('buildRawMessage', () => {
  it('builds a plain-text UTF-8 reply with threading headers', () => {
    const raw = buildRawMessage({
      to: ['Ana <ana@acme.com>'],
      cc: ['bob@acme.com'],
      subject: 'Re: Pricing',
      body: 'Hola Ana,\n\nTe confirmo el envío.',
      inReplyTo: '<m1@acme.com>',
      references: '<m0@acme.com> <m1@acme.com>',
    })
    const { headers, body } = decode(raw)

    expect(headers).toEqual([
      'To: "Ana" <ana@acme.com>',
      'Cc: bob@acme.com',
      'Subject: Re: Pricing',
      'In-Reply-To: <m1@acme.com>',
      'References: <m0@acme.com> <m1@acme.com>',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
    ])
    expect(body).toBe('Hola Ana,\n\nTe confirmo el envío.')
  })

  it('encodes non-ASCII subjects and display names', () => {
    const { headers } = decode(
      buildRawMessage({ to: ['"José Núñez" <jose@acme.com>'], subject: 'Devolución', body: 'x' })
    )

    expect(headers).toContain(`To: =?UTF-8?B?${Buffer.from('José Núñez').toString('base64')}?= <jose@acme.com>`)
    expect(headers).toContain(`Subject: =?UTF-8?B?${Buffer.from('Devolución').toString('base64')}?=`)
  })

  it('keeps line breaks out of headers so no header can be injected', () => {
    const { headers } = decode(
      buildRawMessage({
        to: ['ana@acme.com'],
        bcc: ['eve@evil.com\r\nX-Evil: 1'],
        subject: 'Hi\r\nBcc: eve@evil.com',
        body: 'x',
      })
    )

    expect(headers).toContain('Subject: Hi Bcc: eve@evil.com')
    expect(headers).toContain('Bcc: eve@evil.com X-Evil: 1')
    expect(headers.some(line => line.startsWith('X-Evil'))).toBe(false)
  })

  it('escapes quotes and backslashes in a display name so it stays one quoted-string', () => {
    const { headers } = decode(
      buildRawMessage({
        to: ['Ana "Boss" Ruiz <ana@acme.com>', '"Bob \\"B\\" Lee" <bob@acme.com>', 'A\\B <c@acme.com>'],
        subject: 'Hi',
        body: 'x',
      })
    )

    expect(headers[0]).toBe(
      'To: "Ana \\"Boss\\" Ruiz" <ana@acme.com>, "Bob \\"B\\" Lee" <bob@acme.com>, "A\\\\B" <c@acme.com>'
    )
  })

  it('omits empty headers and bare angle names', () => {
    const { headers } = decode(buildRawMessage({ to: ['<ana@acme.com>'], subject: 'Hi', body: 'x' }))

    expect(headers[0]).toBe('To: ana@acme.com')
    expect(headers.some(line => line.startsWith('Cc:') || line.startsWith('In-Reply-To:'))).toBe(false)
  })
})
