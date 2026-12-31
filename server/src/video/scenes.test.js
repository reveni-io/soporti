import { describe, it, expect } from 'vitest'
import {
  applyStoryboardEdit,
  assignSceneIds,
  capSceneTexts,
  fromTimeSteps,
  msToTimeSteps,
  parseStoryboardEdit,
  roundTime,
  withSceneIds,
} from './scenes.js'
import { MAX_NARRATION_LENGTH } from '../constants.js'

const SCENE_ID_RE = /^[0-9a-f]{8}$/

function scene(id, start, end, onScreenText) {
  return {
    id,
    start,
    end,
    title: `Scene ${id}`,
    visual: `The headline "${onScreenText}" rises`,
    onScreenText,
    sound: 'Soft whoosh',
    sources: [{ repo: 'acme/shop', path: `screens/${id}.jsx` }],
  }
}

function storyboard() {
  return {
    title: 'Refunds',
    summary: 'Refunds in one click.',
    durationSeconds: 30,
    scenes: [scene('hook', 0, 9.7, 'Refunds'), scene('cart', 9.7, 29, 'One click'), scene('end', 29, 30, 'Try it')],
    music: { style: 'lo-fi house', bpm: 112, mood: 'warm' },
  }
}

function edit(id, onScreenText, durationSeconds) {
  return { id, onScreenText, durationSeconds }
}

describe('roundTime', () => {
  it('rounds to a tenth of a second', () => {
    expect(roundTime(9.66)).toBe(9.7)
    expect(roundTime(19.299999999999997)).toBe(19.3)
  })
})

describe('msToTimeSteps', () => {
  it('rounds a length in milliseconds up to the next tenth of a second, exactly', () => {
    expect(msToTimeSteps(1100)).toBe(11)
    expect(msToTimeSteps(1101)).toBe(12)
    expect(msToTimeSteps(0)).toBe(0)
    expect(fromTimeSteps(msToTimeSteps(1100))).toBe(1.1)
  })
})

describe('assignSceneIds', () => {
  it('gives every scene a new id when none is known', () => {
    const scenes = assignSceneIds([{ id: '' }, { id: 'made-up' }])

    expect(scenes.map(item => item.id)).toEqual([
      expect.stringMatching(SCENE_ID_RE),
      expect.stringMatching(SCENE_ID_RE),
    ])
    expect(scenes[0].id).not.toBe(scenes[1].id)
  })

  it('keeps a known id once and never reuses a known id for another scene', () => {
    const known = new Set(['aaaa1111', 'bbbb2222'])

    const scenes = assignSceneIds([{ id: 'aaaa1111' }, { id: 'aaaa1111' }, { id: '' }], known)

    expect(scenes[0].id).toBe('aaaa1111')
    expect(scenes[1].id).toMatch(SCENE_ID_RE)
    expect(scenes[2].id).toMatch(SCENE_ID_RE)
    expect(new Set([...known, scenes[1].id, scenes[2].id]).size).toBe(4)
  })
})

describe('withSceneIds', () => {
  it('numbers the scenes of a storyboard written before scenes had ids', () => {
    const legacy = { title: 'Old', scenes: [{ title: 'One' }, { title: 'Two' }] }

    expect(withSceneIds(legacy).scenes).toEqual([
      { title: 'One', id: 'scene-1' },
      { title: 'Two', id: 'scene-2' },
    ])
  })

  it('keeps the ids a storyboard already has and leaves a missing storyboard alone', () => {
    expect(withSceneIds(storyboard())).toEqual(storyboard())
    expect(withSceneIds(null)).toBeNull()
  })
})

describe('parseStoryboardEdit', () => {
  it('takes the ordered scenes with their text as typed and their length in tenths of a second', () => {
    const result = parseStoryboardEdit({ scenes: [edit('cart', 'One click ', 19.3), edit('hook', '', 9.66)] })

    expect(result).toEqual({
      value: [
        { id: 'cart', onScreenText: 'One click ', steps: 193 },
        { id: 'hook', onScreenText: '', steps: 97 },
      ],
    })
  })

  it('takes the voiceover of a scene when it is sent and leaves it out when it is not', () => {
    const result = parseStoryboardEdit({
      scenes: [{ ...edit('cart', 'One click', 10), narration: 'Pay in one click.' }, edit('hook', '', 5)],
    })

    expect(result.value.map(item => item.narration)).toEqual(['Pay in one click.', undefined])
  })

  it('refuses a voiceover that is not text or is too long', () => {
    expect(parseStoryboardEdit({ scenes: [{ ...edit('hook', 'Hi', 10), narration: null }] }).error).toBe(
      'The voiceover of every scene must be text.'
    )
    expect(
      parseStoryboardEdit({ scenes: [{ ...edit('hook', 'Hi', 10), narration: 'a'.repeat(MAX_NARRATION_LENGTH + 1) }] })
        .error
    ).toBe(`The voiceover of a scene is too long (max ${MAX_NARRATION_LENGTH} characters).`)
    expect(
      parseStoryboardEdit({ scenes: [{ ...edit('hook', 'Hi', 10), narration: 'a'.repeat(MAX_NARRATION_LENGTH) }] })
        .value
    ).toHaveLength(1)
  })

  it('needs at least one scene', () => {
    expect(parseStoryboardEdit({ scenes: [] })).toEqual({ error: 'Keep at least one scene.' })
    expect(parseStoryboardEdit({})).toEqual({ error: 'Keep at least one scene.' })
    expect(parseStoryboardEdit(null)).toEqual({ error: 'Keep at least one scene.' })
  })

  it('refuses a scene without its id or repeated', () => {
    expect(parseStoryboardEdit({ scenes: [edit('', 'Hi', 10)] }).error).toBe(
      'Every scene needs the id the storyboard gave it.'
    )
    expect(parseStoryboardEdit({ scenes: [edit(7, 'Hi', 10)] }).error).toBe(
      'Every scene needs the id the storyboard gave it.'
    )
    expect(parseStoryboardEdit({ scenes: ['hook'] }).error).toBe('Every scene must be an object.')
    expect(parseStoryboardEdit({ scenes: [edit('hook', 'Hi', 5), edit('hook', 'Hi', 5)] }).error).toBe(
      'A scene appears more than once.'
    )
  })

  it('refuses a text that is not text or is too long', () => {
    expect(parseStoryboardEdit({ scenes: [edit('hook', null, 10)] }).error).toBe(
      'The text on screen of every scene must be text.'
    )
    expect(parseStoryboardEdit({ scenes: [edit('hook', 'a'.repeat(501), 10)] }).error).toBe(
      'The text on screen of a scene is too long (max 500 characters).'
    )
    expect(parseStoryboardEdit({ scenes: [edit('hook', 'a'.repeat(500), 10)] }).value).toHaveLength(1)
  })

  it('refuses a scene that lasts less than a tenth of a second, more than the longest video or no number', () => {
    const message = 'Every scene must last from 0.1 to 90 seconds.'

    expect(parseStoryboardEdit({ scenes: [edit('a', '', 0.04), edit('b', '', 10)] }).error).toBe(message)
    expect(parseStoryboardEdit({ scenes: [edit('a', '', 90.1)] }).error).toBe(message)
    expect(parseStoryboardEdit({ scenes: [edit('a', '', '10')] }).error).toBe(message)
    expect(parseStoryboardEdit({ scenes: [edit('a', '', Infinity)] }).error).toBe(message)
    expect(parseStoryboardEdit({ scenes: [edit('a', '', 0.1), edit('b', '', 4.9)] }).value).toHaveLength(2)
  })

  it('keeps the whole video from 5 to 90 seconds', () => {
    const message = 'The video must last from 5 to 90 seconds in total.'

    expect(parseStoryboardEdit({ scenes: [edit('a', '', 2), edit('b', '', 2.9)] }).error).toBe(message)
    expect(parseStoryboardEdit({ scenes: [edit('a', '', 60), edit('b', '', 30.1)] }).error).toBe(message)
    expect(parseStoryboardEdit({ scenes: [edit('a', '', 60), edit('b', '', 30)] }).value).toHaveLength(2)
  })

  it('accepts a storyboard as the agent wrote it, without changes', () => {
    const scenes = storyboard().scenes.map(item => edit(item.id, item.onScreenText, item.end - item.start))

    expect(parseStoryboardEdit({ scenes }).value.map(item => item.steps)).toEqual([97, 193, 10])
  })
})

describe('applyStoryboardEdit', () => {
  function apply(edits) {
    return applyStoryboardEdit(storyboard(), parseStoryboardEdit({ scenes: edits }).value)
  }

  it('changes the text, reorders the scenes and times them back to back from 0', () => {
    const { value } = apply([edit('cart', 'Just one click', 6), edit('hook', 'Refunds', 4.5), edit('end', 'Try it', 2)])

    expect(value.scenes.map(({ id, start, end, onScreenText }) => [id, start, end, onScreenText])).toEqual([
      ['cart', 0, 6, 'Just one click'],
      ['hook', 6, 10.5, 'Refunds'],
      ['end', 10.5, 12.5, 'Try it'],
    ])
    expect(value.durationSeconds).toBe(12.5)
  })

  it('deletes the scenes left out of the edit', () => {
    const { value } = apply([edit('hook', 'Refunds', 9.7), edit('end', 'Try it', 1)])

    expect(value.scenes.map(item => item.id)).toEqual(['hook', 'end'])
    expect(value.durationSeconds).toBe(10.7)
  })

  it('keeps everything else of each scene and of the storyboard as the server had it', () => {
    const { value } = apply([edit('cart', 'Changed', 10)])

    expect(value).toEqual({
      ...storyboard(),
      durationSeconds: 10,
      scenes: [{ ...scene('cart', 0, 10, 'One click'), onScreenText: 'Changed' }],
    })
  })

  it('saves a storyboard as the agent wrote it unchanged', () => {
    const { value } = apply(storyboard().scenes.map(item => edit(item.id, item.onScreenText, item.end - item.start)))

    expect(value).toEqual(storyboard())
  })

  it('edits a scene that shows no product screen and keeps it without sources', () => {
    const plain = { ...storyboard(), scenes: [{ ...scene('end', 0, 30, 'Try it'), sources: [] }] }

    const { value } = applyStoryboardEdit(plain, parseStoryboardEdit({ scenes: [edit('end', 'Try it now', 6)] }).value)

    expect(value.scenes).toEqual([{ ...scene('end', 0, 6, 'Try it'), onScreenText: 'Try it now', sources: [] }])
  })

  it('refuses a scene that is not in the storyboard', () => {
    expect(apply([edit('ghost', 'Boo', 10)])).toEqual({ error: 'A scene of the edit is no longer in the storyboard.' })
  })

  it('changes the voiceover it is sent, keeps the stored one otherwise and never moves a length for it', () => {
    const narrated = {
      ...storyboard(),
      scenes: storyboard().scenes.map(item => ({ ...item, narration: `Say ${item.id}` })),
    }
    const edits = [
      { ...edit('hook', 'Refunds', 1), narration: 'A much longer voiceover than one second can hold.' },
      edit('cart', 'One click', 4),
    ]

    const { value } = applyStoryboardEdit(narrated, parseStoryboardEdit({ scenes: edits }).value)

    expect(value.scenes.map(({ id, start, end, narration }) => [id, start, end, narration])).toEqual([
      ['hook', 0, 1, 'A much longer voiceover than one second can hold.'],
      ['cart', 1, 5, 'Say cart'],
    ])
  })

  it('adds no voiceover to a storyboard that has none', () => {
    const edits = [{ ...edit('hook', 'Refunds', 10), narration: 'Read this aloud.' }]

    const { value } = apply(edits)

    expect(value.scenes[0]).not.toHaveProperty('narration')
  })
})

describe('capSceneTexts', () => {
  it('cuts a text longer than a hand edit accepts and leaves the others alone', () => {
    const scenes = capSceneTexts([scene('a', 0, 5, 'x'.repeat(600)), scene('b', 5, 10, 'Short')])

    expect(scenes.map(item => item.onScreenText)).toEqual(['x'.repeat(500), 'Short'])
    expect(scenes[0].visual).toBe(`The headline "${'x'.repeat(600)}" rises`)
  })

  it('never leaves half of a character at the cut', () => {
    const [cut] = capSceneTexts([scene('a', 0, 5, `${'x'.repeat(499)}😀 and more`)])

    expect(cut.onScreenText).toBe('x'.repeat(499))
    expect(parseStoryboardEdit({ scenes: [edit('a', cut.onScreenText, 5)] }).error).toBeUndefined()
  })
})
