import { describe, it, expect } from 'vitest'
import { createUrlAllowlist } from './url-allowlist.js'

describe('createUrlAllowlist', () => {
  it('allows the urls written in the request text, without the punctuation around them', () => {
    const allowlist = createUrlAllowlist(
      'Look at https://status.example.com/incidents. Also (https://docs.example.com/api) and <https://slack.example.com/a|this link>'
    )

    expect(
      allowlist.refused([
        'https://status.example.com/incidents',
        'https://docs.example.com/api',
        'https://slack.example.com/a',
      ])
    ).toEqual([])
  })

  it('keeps the parentheses that belong to the url', () => {
    const allowlist = createUrlAllowlist(
      'See https://en.wikipedia.org/wiki/Shopify_(company). And (https://en.wikipedia.org/wiki/Klarna_(company)).'
    )

    expect(
      allowlist.refused([
        'https://en.wikipedia.org/wiki/Shopify_(company)',
        'https://en.wikipedia.org/wiki/Klarna_(company)',
      ])
    ).toEqual([])
    expect(allowlist.refused(['https://en.wikipedia.org/wiki/Shopify_(company'])).toEqual([
      'https://en.wikipedia.org/wiki/Shopify_(company',
    ])
  })

  it('refuses any url the request text does not contain', () => {
    const allowlist = createUrlAllowlist('Read https://docs.example.com/api please')

    expect(
      allowlist.refused(['https://evil.example.com/?d=customer@example.com', 'https://docs.example.com/api?d=x'])
    ).toEqual(['https://evil.example.com/?d=customer@example.com', 'https://docs.example.com/api?d=x'])
  })

  it('refuses everything when there is no request text', () => {
    expect(createUrlAllowlist(null).refused(['https://docs.example.com'])).toEqual(['https://docs.example.com'])
  })

  it('allows urls added later, such as search results', () => {
    const allowlist = createUrlAllowlist(null)

    allowlist.allow(['https://docs.example.com/webhooks', 'not a url'])

    expect(allowlist.refused(['https://docs.example.com/webhooks', 'not a url'])).toEqual(['not a url'])
  })

  it('matches the same url written differently: host case, missing root slash, fragment', () => {
    const allowlist = createUrlAllowlist('https://Docs.Example.com and https://docs.example.com/page#intro')

    expect(allowlist.refused(['https://docs.example.com/', 'https://docs.example.com/page#other'])).toEqual([])
  })

  it('never allows a url that is not http or https', () => {
    const allowlist = createUrlAllowlist(null)

    allowlist.allow(['file:///etc/passwd', 'javascript:alert(1)'])

    expect(allowlist.refused(['file:///etc/passwd', 'javascript:alert(1)'])).toEqual([
      'file:///etc/passwd',
      'javascript:alert(1)',
    ])
  })
})
