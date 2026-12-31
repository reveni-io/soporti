import { describe, it, expect } from 'vitest'
import {
  capNarrations,
  estimateNarrationSeconds,
  findLongNarrations,
  fitNarrations,
  fitScenesToVoice,
  isNarrated,
  withNarrationSeconds,
} from './narration.js'
import { MAX_NARRATION_LENGTH } from '../constants.js'

function words(count) {
  return Array.from({ length: count }, (_item, index) => `word${index}`).join(' ')
}

function scene(title, start, end, narration) {
  return { id: title.toLowerCase(), title, start, end, onScreenText: title, narration }
}

function timings(scenes) {
  return scenes.map(({ title, start, end }) => [title, start, end])
}

describe('isNarrated', () => {
  it('reads a brief saved without the option as having no voiceover', () => {
    expect(isNarrated({ voiceover: true })).toBe(true)
    expect(isNarrated({ voiceover: false })).toBe(false)
    expect(isNarrated({})).toBe(false)
  })
})

describe('estimateNarrationSeconds', () => {
  it('counts 2.6 words per second, to a tenth of a second', () => {
    expect(estimateNarrationSeconds(words(13))).toBe(5)
    expect(estimateNarrationSeconds(words(26))).toBe(10)
    expect(estimateNarrationSeconds(words(1))).toBe(0.4)
  })

  it('counts words across any whitespace and takes no time for an empty script', () => {
    expect(estimateNarrationSeconds('  Pick the day,\n\tand  forget it.  ')).toBe(estimateNarrationSeconds(words(6)))
    expect(estimateNarrationSeconds('')).toBe(0)
    expect(estimateNarrationSeconds('   ')).toBe(0)
  })
})

describe('capNarrations', () => {
  it('trims the script and cuts it at the length a hand edit accepts, never inside a character', () => {
    const scenes = capNarrations([
      scene('Hook', 0, 5, '  Hello there.  '),
      scene('Long', 5, 10, `${'x'.repeat(MAX_NARRATION_LENGTH - 1)}😀`),
    ])

    expect(scenes.map(item => item.narration)).toEqual(['Hello there.', 'x'.repeat(MAX_NARRATION_LENGTH - 1)])
  })
})

describe('fitNarrations', () => {
  it('leaves the timings alone when every script fits its scene', () => {
    const scenes = [scene('Hook', 0, 5, words(13)), scene('End', 5, 10, '')]

    expect(fitNarrations(scenes)).toBe(scenes)
  })

  it('lengthens a scene to its script with the time the others have to spare, keeping the total', () => {
    const fitted = fitNarrations([
      scene('Hook', 0, 3, words(13)),
      scene('Screen', 3, 9, words(5)),
      scene('End', 9, 12, ''),
    ])

    expect(timings(fitted)).toEqual([
      ['Hook', 0, 5],
      ['Screen', 5, 9.5],
      ['End', 9.5, 12],
    ])
    expect(findLongNarrations(fitted)).toEqual([])
  })

  it('takes the spare time from each scene in proportion to what it can give', () => {
    const fitted = fitNarrations([
      scene('Hook', 0, 2, words(13)),
      scene('Screen', 2, 8.5, ''),
      scene('End', 8.5, 10, ''),
    ])

    expect(timings(fitted)).toEqual([
      ['Hook', 0, 5],
      ['Screen', 5, 8.5],
      ['End', 8.5, 10],
    ])
  })

  it('gives what time there is and still reports the scenes whose script does not fit', () => {
    const fitted = fitNarrations([
      scene('Hook', 0, 3, words(26)),
      scene('Screen', 3, 7, words(10)),
      scene('End', 7, 10, ''),
    ])

    expect(timings(fitted)).toEqual([
      ['Hook', 0, 4.7],
      ['Screen', 4.7, 8.5],
      ['End', 8.5, 10],
    ])
    expect(findLongNarrations(fitted)).toEqual(['1. Hook'])
  })

  it('shares the time out to the tenth so the scenes still add up to the total', () => {
    const fitted = fitNarrations([
      scene('One', 0, 1, words(4)),
      scene('Two', 1, 2, words(4)),
      scene('Three', 2, 3, words(4)),
      scene('Spare', 3, 10, ''),
    ])

    expect(fitted.at(-1).end).toBe(10)
    expect(findLongNarrations(fitted)).toEqual([])
    fitted.slice(1).forEach((item, index) => expect(item.start).toBe(fitted[index].end))
  })
})

describe('findLongNarrations', () => {
  it('names the scenes whose script takes longer to say than they last, by position and title', () => {
    const scenes = [scene('Hook', 0, 4, words(13)), scene('Screen', 4, 9, words(13)), scene('End', 9, 10, words(3))]

    expect(findLongNarrations(scenes)).toEqual(['1. Hook', '3. End'])
  })
})

describe('findLongNarrations with recorded audio', () => {
  it('judges a scene by the real length of its audio over the estimate, to the tenth above', () => {
    const scenes = [scene('Hook', 0, 4, words(13)), scene('Screen', 4, 9, words(2)), scene('End', 9, 10, words(1))]
    const durations = new Map([
      ['hook', 3900],
      ['screen', 5010],
    ])

    expect(findLongNarrations(scenes, durations)).toEqual(['2. Screen'])
  })
})

describe('fitScenesToVoice', () => {
  it('leaves the storyboard as it is when every voice fits its scene', () => {
    const storyboard = { durationSeconds: 10, scenes: [scene('Hook', 0, 5, 'Hi.'), scene('End', 5, 10, '')] }

    expect(fitScenesToVoice(storyboard, new Map([['hook', 4900]]))).toEqual({ storyboard, lengthened: [] })
  })

  it('lengthens a scene to its voice and a short lead-in, to the tenth above, and moves the scenes after it', () => {
    const storyboard = {
      durationSeconds: 10,
      scenes: [scene('Hook', 0, 4, 'Hi.'), scene('Screen', 4, 7, 'Look.'), scene('End', 7, 10, '')],
    }

    const fitted = fitScenesToVoice(
      storyboard,
      new Map([
        ['hook', 4210],
        ['screen', 2000],
      ])
    )

    expect(fitted.lengthened).toEqual(['Hook'])
    expect(fitted.storyboard.durationSeconds).toBe(10.6)
    expect(timings(fitted.storyboard.scenes)).toEqual([
      ['Hook', 0, 4.6],
      ['Screen', 4.6, 7.6],
      ['End', 7.6, 10.6],
    ])
  })
})

describe('withNarrationSeconds', () => {
  it('gives the real length of the scenes whose audio is recorded', () => {
    const storyboard = { scenes: [scene('Hook', 0, 5, words(13)), scene('End', 5, 10, words(2))] }

    const timed = withNarrationSeconds(storyboard, new Map([['hook', 4210]]))

    expect(timed.scenes.map(item => item.narrationSeconds)).toEqual([4.3, 0.8])
  })

  it('adds how long each script takes to say to its scene', () => {
    const storyboard = { title: 'Reports', scenes: [scene('Hook', 0, 5, words(13)), scene('End', 5, 10, '')] }

    expect(withNarrationSeconds(storyboard)).toEqual({
      title: 'Reports',
      scenes: [
        { ...storyboard.scenes[0], narrationSeconds: 5 },
        { ...storyboard.scenes[1], narrationSeconds: 0 },
      ],
    })
  })
})
