import { describe, it, expect } from 'vitest'
import { plainMarkdownText, plainSlackText } from './plain-text.js'

describe('plainMarkdownText', () => {
  it('shows markdown links and images as their words and their address', () => {
    expect(plainMarkdownText('See ![chart](https://img.example/a.png) or [the order](https://shop.example/o/9).')).toBe(
      'See chart (https://img.example/a.png) or the order (https://shop.example/o/9).'
    )
  })

  it('shows a link with no words as its address, and leaves other text alone', () => {
    expect(plainMarkdownText('[](https://shop.example) <b>bold</b> [not a link]')).toBe(
      'https://shop.example <b>bold</b> [not a link]'
    )
  })
})

describe('plainMarkdownText on the other ways to write a link', () => {
  it('shows a link with a title, a label with brackets and an address in angle brackets with their address', () => {
    expect(
      plainMarkdownText('[click](https://x.example "Your refund") [a [b]](https://y.example) [c](<https://z.example>)')
    ).toBe('click (https://x.example) a [b] (https://y.example) c (https://z.example)')
  })

  it('turns a link defined apart into plain text, so the label that points to it links nowhere', () => {
    expect(
      plainMarkdownText(
        'Read [the policy][1] or ![logo][img]\n[1]: https://x.example "Policy"\n  [img]: <https://i.example/a.png>'
      )
    ).toBe('Read [the policy][1] or ![logo][img]\n1: https://x.example\n  img: https://i.example/a.png')
  })
})

describe('plainSlackText', () => {
  it('turns mentions into words and shows every link with its address, keeping email addresses', () => {
    expect(
      plainSlackText(
        '<!channel> <@U12|Lee> <#C9> <https://refund.example|your refund> [this](https://pay.example) <a@b.co>'
      )
    ).toBe('channel @Lee #C9 your refund (https://refund.example) this (https://pay.example) <a@b.co>')
  })
})
