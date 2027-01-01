import { describe, it, expect } from 'vitest'
import { readDetails, readFencedCode, splitBlocks } from './markdown-blocks.js'

describe('splitBlocks', () => {
  it('splits the text at its blank lines', () => {
    expect(splitBlocks('**Title**\n\nFirst line\nsecond line\n\n\nLast')).toEqual([
      '**Title**',
      'First line\nsecond line',
      'Last',
    ])
  })

  it('keeps a details block whole, blank lines and nested details included', () => {
    const details =
      '<details>\n<summary>Outer</summary><blockquote>\n\n<details>\n<summary>Inner</summary>\n\nText\n\n</details>\n\n</blockquote></details>'

    expect(splitBlocks(`Head\n\n${details}\n\nTail`)).toEqual(['Head', details, 'Tail'])
  })

  it('keeps a fenced block whole and ignores what looks like markup inside it', () => {
    const code = '````md\n</details>\n\n```\nnot a close\n```\n\n<details>\n````'

    expect(splitBlocks(`Head\n\n${code}\n\nTail`)).toEqual(['Head', code, 'Tail'])
  })

  it('does not open a fence on a line of inline code that starts with three backticks', () => {
    expect(splitBlocks('```inline``` code\n\nSecond\n\n~~~ not `closed`\n\nInside')).toEqual([
      '```inline``` code',
      'Second',
      '~~~ not `closed`\n\nInside',
    ])
  })

  it('reads windows line breaks and an empty text', () => {
    expect(splitBlocks('One\r\n\r\nTwo')).toEqual(['One', 'Two'])
    expect(splitBlocks(null)).toEqual([])
  })
})

describe('readDetails', () => {
  it('reads the summary and the content of a quoted and of a plain details block', () => {
    expect(
      readDetails('<details open>\n<summary>Nits (2)</summary><blockquote>\n\nText\n\n</blockquote></details>')
    ).toEqual({ summary: 'Nits (2)', content: 'Text' })
    expect(readDetails('<details>\n<summary>Info</summary>\n\n- one\n\n</details>')).toEqual({
      summary: 'Info',
      content: '- one',
    })
  })

  it('refuses a block that is not a whole details block', () => {
    expect(readDetails('Plain text')).toBeNull()
    expect(readDetails('<details>\n<summary>Open</summary>\n\nText')).toBeNull()
  })
})

describe('readFencedCode', () => {
  it('returns the code of the first fenced block', () => {
    expect(readFencedCode('> Note\n\n```suggestion\nconst a = 1\n\nconst b = 2\n```')).toBe(
      'const a = 1\n\nconst b = 2'
    )
  })

  it('returns null without a closed fence', () => {
    expect(readFencedCode('No code here')).toBeNull()
    expect(readFencedCode('```\nnever closed')).toBeNull()
  })
})
