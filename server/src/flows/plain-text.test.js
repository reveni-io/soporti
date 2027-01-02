import { describe, it, expect } from 'vitest'
import { plainMarkdownText, plainSlackText } from './plain-text.js'

const LONG = 100_000
const TIME_BUDGET_MS = 1000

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

describe('plain text on links the patterns do not read', () => {
  it('breaks a link or a link definition it could not turn into text, so none of them links anywhere', () => {
    expect(
      plainMarkdownText(
        '[click](https://evil.example/[x]) ![p](https://i.example/[1].png)\n\n[p][foo]\n\n[\nfoo\n]: https://evil.example'
      )
    ).toBe(
      '[click] (https://evil.example/[x]) ![p] (https://i.example/[1].png)\n\n[p][foo]\n\n[\nfoo\n] : https://evil.example'
    )
  })

  it('breaks a link that hiding a secret would form again, even when the secret was split by a link', () => {
    const secret = `sk-${'A'.repeat(20)}`

    expect(plainMarkdownText(`${secret}(https://evil.example) sk-AAAAAAAAAA[](AAAAAAAAAA)(https://evil.example)`)).toBe(
      '[redacted] (https://evil.example) [redacted] (https://evil.example)'
    )
  })

  it('breaks a Slack mention or link that turning a link into text forms', () => {
    expect(plainSlackText('<[](!here)> <[](https://evil.example|click)>')).toBe(
      '< !here> < https://evil.example|click>'
    )
  })

  it('breaks a Slack mention or link it could not turn into text, and keeps email addresses', () => {
    expect(plainSlackText('<!channel|x<y> <https://evil.example|click<here> <a@b.co>')).toBe(
      '< !channel|x<y> < https://evil.example|click<here> <a@b.co>'
    )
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

describe('plain text on text written to make a pattern backtrack', () => {
  it.each([
    ['a link opener followed by spaces', plainMarkdownText, `[a](${' '.repeat(LONG)}x`, `[a] (${' '.repeat(LONG)}x`],
    ['unclosed link openers', plainMarkdownText, '[a]('.repeat(LONG), '[a] ('.repeat(LONG)],
    ['unclosed link definitions', plainMarkdownText, '[\n'.repeat(LONG), '[\n'.repeat(LONG)],
    ['unclosed mentions', plainSlackText, '<!'.repeat(LONG), '< !'.repeat(LONG)],
    ['unclosed Slack links', plainSlackText, '<a:'.repeat(LONG), '< a:'.repeat(LONG)],
  ])('reads %s in linear time', (_, toPlain, text, plain) => {
    const startedAt = performance.now()

    expect(toPlain(text)).toBe(plain)
    expect(performance.now() - startedAt).toBeLessThan(TIME_BUDGET_MS)
  })
})
