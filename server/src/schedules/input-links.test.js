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
  it('says why the items are not tried again and links each of them', () => {
    const notice = givenUpNotice([
      { label: 'Order t1 · Ana', url: 'https://mail/t1' },
      { label: 'Order t2 · Luis', url: 'https://mail/t2' },
    ])

    expect(notice).toBe(
      'Given up after 3 tries or 24 hours of failures, and not tried again: [Order t1 · Ana](https://mail/t1), [Order t2 · Luis](https://mail/t2).'
    )
  })
})
