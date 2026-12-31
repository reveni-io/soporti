import { describe, it, expect } from 'vitest'
import { buildSubtitles, hasSubtitles, subtitleCues } from './subtitles.js'
import { MS_PER_SECOND } from '../constants.js'

const MAX_LINE_LENGTH = 42
const MAX_CUE_LINES = 2
const CUE_RE = /^(\d+)\n(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})\n([\s\S]+)$/
const TIMESTAMP_RE = /^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/
const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE

function parse(srt) {
  return srt
    .trimEnd()
    .split('\n\n')
    .map(block => {
      const [, index, start, end, text] = CUE_RE.exec(block)

      return { index: Number(index), start, end, text }
    })
}

function toSeconds(timestamp) {
  const [, hours, minutes, seconds, ms] = TIMESTAMP_RE.exec(timestamp).map(Number)

  return hours * SECONDS_PER_HOUR + minutes * SECONDS_PER_MINUTE + seconds + ms / MS_PER_SECOND
}

describe('subtitleCues', () => {
  it('times each cue of the placed lines in the order the video says them, leaving out lines never placed', () => {
    const script = [
      { sceneId: 'b2', text: 'Set it up once.', from: 6, to: 7 },
      { sceneId: 'a1', text: 'Some orders repeat. Fix them.', from: 1, to: 3 },
      { sceneId: 'c3', text: 'Never placed.' },
    ]

    expect(subtitleCues(script)).toEqual([
      { text: 'Some orders repeat.', start: 1, end: 1 + 2 * (19 / 28) },
      { text: 'Fix them.', start: 1 + 2 * (19 / 28), end: 3 },
      { text: 'Set it up once.', start: 6, end: 7 },
    ])
  })
})

describe('buildSubtitles', () => {
  it('writes one numbered cue per short sentence, in SubRip time format, at the time the voice says it', () => {
    const script = [
      { sceneId: 'b2', text: 'Set it up once.', from: 61.25, to: 62.5 },
      { sceneId: 'a1', text: 'Returns, sorted.', from: 0.4, to: 1.9 },
    ]

    expect(buildSubtitles(script)).toBe(
      '1\n00:00:00,400 --> 00:00:01,900\nReturns, sorted.\n\n2\n00:01:01,250 --> 00:01:02,500\nSet it up once.\n'
    )
  })

  it('writes hours past the first one', () => {
    const cues = parse(buildSubtitles([{ sceneId: 'a1', text: 'Late.', from: 3725.5, to: 3726 }]))

    expect(cues[0].start).toBe('01:02:05,500')
  })

  it('splits a long script into cues of at most two short lines, timed in proportion to their length', () => {
    const text =
      'Every refund used to take a whole afternoon of copying numbers between two screens. Now one click sends it, and the customer hears back the same day.'
    const line = { sceneId: 'a1', text, from: 2, to: 12 }
    const cues = parse(buildSubtitles([line]))

    expect(cues.length).toBeGreaterThan(2)
    expect(cues.map(cue => cue.index)).toEqual(cues.map((_cue, index) => index + 1))
    for (const cue of cues) {
      const lines = cue.text.split('\n')

      expect(lines.length).toBeLessThanOrEqual(MAX_CUE_LINES)
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(MAX_LINE_LENGTH)
    }
    expect(cues.map(cue => cue.text.replaceAll('\n', ' ')).join(' ')).toBe(text)
    expect(toSeconds(cues[0].start)).toBe(line.from)
    expect(toSeconds(cues.at(-1).end)).toBe(line.to)

    const first = cues[0]
    const share = first.text.length / cues.reduce((sum, cue) => sum + cue.text.length, 0)

    expect(toSeconds(first.end) - toSeconds(first.start)).toBeCloseTo((line.to - line.from) * share, 2)
  })

  it('never lets a cue start before the previous one ends', () => {
    const script = [
      {
        sceneId: 'a1',
        text: 'One. Two words here. And a third, longer sentence to wrap across lines.',
        from: 0.3,
        to: 4.7,
      },
      { sceneId: 'b2', text: 'Right after it.', from: 4.7, to: 6.1 },
    ]
    const cues = parse(buildSubtitles(script))

    for (const [index, cue] of cues.entries()) {
      expect(toSeconds(cue.end)).toBeGreaterThan(toSeconds(cue.start))
      if (index > 0) expect(toSeconds(cue.start)).toBeGreaterThanOrEqual(toSeconds(cues[index - 1].end))
    }
  })

  it('keeps a word longer than a line on its own line', () => {
    const word = 'x'.repeat(MAX_LINE_LENGTH + 5)
    const cues = parse(buildSubtitles([{ sceneId: 'a1', text: `Look ${word} now`, from: 0, to: 3 }]))

    expect(cues.map(cue => cue.text)).toEqual([`Look\n${word}`, 'now'])
  })

  it('leaves out the lines the video never placed', () => {
    const script = [
      { sceneId: 'a1', text: 'Placed.', from: 1, to: 2 },
      { sceneId: 'b2', text: 'Never placed.' },
    ]

    expect(parse(buildSubtitles(script)).map(cue => cue.text)).toEqual(['Placed.'])
  })
})

describe('hasSubtitles', () => {
  it('is true only for a script with at least one placed line', () => {
    expect(hasSubtitles(null)).toBe(false)
    expect(hasSubtitles([])).toBe(false)
    expect(hasSubtitles([{ sceneId: 'a1', text: 'Hi.' }])).toBe(false)
    expect(hasSubtitles([{ sceneId: 'a1', text: 'Hi.', from: 1, to: 2 }])).toBe(true)
  })
})
