import { describe, it, expect } from 'vitest'
import {
  canRemoveScene,
  canStepDuration,
  moveScene,
  removeScene,
  sceneStarts,
  setSceneNarration,
  setSceneText,
  stepDuration,
  toEditableScenes,
  toStoryboardEdit,
  totalSeconds,
} from './storyboard-edits.js'

function scene(id, durationSeconds) {
  return { id, title: `Scene ${id}`, onScreenText: `Text ${id}`, visual: `Visual ${id}`, durationSeconds }
}

describe('storyboard-edits', () => {
  it('reads the length of every scene from its start and end, in tenths', () => {
    const scenes = toEditableScenes({
      scenes: [
        { id: 'a', start: 0, end: 4.3, title: 'Hook' },
        { id: 'b', start: 4.3, end: 10, title: 'Send' },
      ],
    })

    expect(scenes.map(item => item.durationSeconds)).toEqual([4.3, 5.7])
    expect(scenes[0].title).toBe('Hook')
  })

  it('adds up the length and the start of every scene', () => {
    const scenes = [scene('a', 4.3), scene('b', 5.7), scene('c', 2)]

    expect(totalSeconds(scenes)).toBe(12)
    expect(sceneStarts(scenes)).toEqual([0, 4.3, 10])
  })

  it('changes the text on screen of one scene only, as typed', () => {
    const scenes = setSceneText([scene('a', 4), scene('b', 4)], 'b', 'New text ')

    expect(scenes.map(item => item.onScreenText)).toEqual(['Text a', 'New text '])
  })

  it('changes the voiceover of one scene only, as typed', () => {
    const scenes = setSceneNarration([scene('a', 4), scene('b', 4)], 'a', 'Share it in one click ')

    expect(scenes.map(item => item.narration)).toEqual(['Share it in one click ', undefined])
    expect(scenes[0].narrationSeconds).toBeNull()
    expect(scenes[1]).toEqual(scene('b', 4))
  })

  it('moves a scene earlier or later and leaves the edges alone', () => {
    const scenes = [scene('a', 4), scene('b', 4), scene('c', 4)]

    expect(moveScene(scenes, 'b', -1).map(item => item.id)).toEqual(['b', 'a', 'c'])
    expect(moveScene(scenes, 'b', 1).map(item => item.id)).toEqual(['a', 'c', 'b'])
    expect(moveScene(scenes, 'a', -1)).toBe(scenes)
    expect(moveScene(scenes, 'c', 1)).toBe(scenes)
  })

  it('removes a scene unless it is the last one or the video would last under 5 seconds', () => {
    const scenes = [scene('a', 4), scene('b', 2), scene('c', 1.5)]

    expect(removeScene(scenes, 'c').map(item => item.id)).toEqual(['a', 'b'])
    expect(canRemoveScene(scenes, 'a')).toBe(false)
    expect(removeScene(scenes, 'a')).toBe(scenes)
    expect(canRemoveScene([scene('a', 30)], 'a')).toBe(false)
  })

  it('makes a scene one second longer or shorter, from 1 to 30 seconds', () => {
    const scenes = [scene('a', 4), scene('b', 1.5), scene('c', 30)]

    expect(stepDuration(scenes, 'a', 1)[0].durationSeconds).toBe(5)
    expect(stepDuration(scenes, 'a', -1)[0].durationSeconds).toBe(3)
    expect(stepDuration(scenes, 'b', -1)[1].durationSeconds).toBe(1)
    expect(canStepDuration(scenes, 'c', 1)).toBe(false)
    expect(canStepDuration(scenes, 'c', -1)).toBe(true)
  })

  it('keeps the whole video from 5 to 90 seconds', () => {
    const short = [scene('a', 3), scene('b', 2.5)]
    const long = [scene('a', 30), scene('b', 30), scene('c', 29.5)]

    expect(stepDuration(short, 'a', -1)[0].durationSeconds).toBe(2.5)
    expect(canStepDuration(stepDuration(short, 'a', -1), 'a', -1)).toBe(false)
    expect(stepDuration(long, 'c', 1)[2].durationSeconds).toBe(30)
    expect(canStepDuration(long, 'a', 1)).toBe(false)
  })

  it('never shortens a scene the agent made shorter than a second, nor stretches one longer than 30', () => {
    const scenes = [scene('a', 0.4), scene('b', 40), scene('c', 10)]

    expect(canStepDuration(scenes, 'a', -1)).toBe(false)
    expect(stepDuration(scenes, 'a', 1)[0].durationSeconds).toBe(1.4)
    expect(canStepDuration(scenes, 'b', 1)).toBe(false)
    expect(stepDuration(scenes, 'b', -1)[1].durationSeconds).toBe(39)
  })

  it('sends only the id, the text and the length of every scene, in order', () => {
    expect(toStoryboardEdit([scene('b', 2), scene('a', 4)])).toEqual([
      { id: 'b', onScreenText: 'Text b', durationSeconds: 2 },
      { id: 'a', onScreenText: 'Text a', durationSeconds: 4 },
    ])
  })

  it('sends the voiceover of every scene of a video that has one, even when it is empty', () => {
    const scenes = [
      { ...scene('a', 4), narration: 'Share it in one click', narrationSeconds: 2 },
      { ...scene('b', 2), narration: '' },
    ]

    expect(toStoryboardEdit(scenes)).toEqual([
      { id: 'a', onScreenText: 'Text a', durationSeconds: 4, narration: 'Share it in one click' },
      { id: 'b', onScreenText: 'Text b', durationSeconds: 2, narration: '' },
    ])
  })
})
