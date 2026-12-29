import { describe, it, expect } from 'vitest'
import { givenUpNotice, linkTo } from './input-links.js'

describe('linkTo', () => {
  it('links the label without the brackets that would break the link', () => {
    expect(linkTo({ label: '#101 · Refund [urgent]', url: 'https://t/101' })).toBe(
      '[#101 · Refund urgent](https://t/101)'
    )
  })

  it('writes the label alone when there is no link', () => {
    expect(linkTo({ label: 'ticket 101', url: null })).toBe('ticket 101')
  })
})

describe('givenUpNotice', () => {
  it('says why the emails are not tried again and links each of them', () => {
    const entries = [
      { label: 'Order t1 · Ana', url: 'https://mail/t1' },
      { label: 'Order t2 · Luis', url: 'https://mail/t2' },
    ]

    expect(givenUpNotice(entries, 'gmail')).toBe(
      'Given up after 3 tries or 24 hours of failures, and not tried again: [Order t1 · Ana](https://mail/t1), [Order t2 · Luis](https://mail/t2).'
    )
  })

  it('gives tickets only the tries as the reason, since the 24 hours apply to gmail alone', () => {
    expect(givenUpNotice([{ label: '#101', url: 'https://t/101' }], 'zendesk')).toBe(
      'Given up after 3 tries, and not tried again: [#101](https://t/101).'
    )
  })
})
