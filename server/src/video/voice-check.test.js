import { describe, it, expect } from 'vitest'
import { checkVoices } from './voice-check.js'

function placed(sceneId, from, to) {
  return { sceneId, from, to }
}

describe('checkVoices', () => {
  it('passes when every voiceover plays once, one after another, inside the video', () => {
    const voices = [placed('b2', 4, 7.5), placed('a1', 0.5, 4)]

    expect(checkVoices({ voices, clipIds: ['a1', 'b2'] }, 8)).toEqual([])
  })

  it('passes a video without a voiceover', () => {
    expect(checkVoices({ voices: [], clipIds: [] }, 8)).toEqual([])
  })

  it('fails a voiceover that is never placed or placed twice', () => {
    const voices = [placed('a1', 0, 1), placed('a1', 2, 3)]

    expect(checkVoices({ voices, clipIds: ['a1', 'b2'] }, 8)).toEqual([
      'The voiceover of scene a1 is placed 2 times: place it exactly once.',
      'The voiceover of scene b2 is never placed: call R.voice("b2", t) once, at the second that scene starts speaking.',
    ])
  })

  it('fails two voiceovers that speak at once, whatever order they were placed in', () => {
    const voices = [placed('b2', 3.5, 6), placed('a1', 1, 4.25)]

    expect(checkVoices({ voices, clipIds: ['a1', 'b2'] }, 8)).toEqual([
      'The voiceover of scene b2 starts at 3.5 s, before the one of scene a1 ends at 4.25 s: two voices never speak at once.',
    ])
  })

  it('names every voiceover a long one runs over, not only its neighbour', () => {
    const voices = [placed('a1', 0, 10), placed('b2', 1, 2), placed('c3', 3, 4), placed('d4', 10, 12)]

    expect(checkVoices({ voices, clipIds: ['a1', 'b2', 'c3', 'd4'] }, 12)).toEqual([
      'The voiceover of scene b2 starts at 1 s, before the one of scene a1 ends at 10 s: two voices never speak at once.',
      'The voiceover of scene c3 starts at 3 s, before the one of scene a1 ends at 10 s: two voices never speak at once.',
    ])
  })

  it('fails a voiceover that ends after the video', () => {
    const voices = [placed('a1', 6, 8.4)]

    expect(checkVoices({ voices, clipIds: ['a1'] }, 8)).toEqual([
      'The voiceover of scene a1 ends at 8.4 s, after the video ends at 8 s: start it earlier or make the video longer.',
    ])
  })

  it('tolerates rounding at the seams and at the end', () => {
    const voices = [placed('a1', 0, 4.0004), placed('b2', 4, 8.0004)]

    expect(checkVoices({ voices, clipIds: ['a1', 'b2'] }, 8)).toEqual([])
  })
})
