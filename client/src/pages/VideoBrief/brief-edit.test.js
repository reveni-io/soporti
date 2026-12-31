import { describe, expect, it } from 'vitest'
import { describeBriefEdit, listBriefChanges, redraftsStoryboard, toBriefFields } from './brief-edit.js'
import {
  briefChangeCasesFixture,
  briefFixture,
  scriptedStoryboardFixture,
  silentStoryboardFixture,
} from '../../../../__fixtures__/brief-changes.js'

function videoWith({ storyboard = silentStoryboardFixture, versions = [] } = {}) {
  return { brief: briefFixture, storyboard, versions }
}

describe('listBriefChanges and redraftsStoryboard', () => {
  it.each(briefChangeCasesFixture)(
    'decide what changing $name redoes, as the server does',
    ({ base, edit, storyboard, changes, redraft }) => {
      const before = { ...briefFixture, ...base }
      const after = { ...before, ...edit }
      const listed = listBriefChanges(before, after)

      expect(listed).toEqual(changes)
      expect(
        redraftsStoryboard(listed, {
          brief: after,
          storyboard: storyboard === undefined ? silentStoryboardFixture : storyboard,
        })
      ).toBe(redraft)
    }
  )

  it('reads a brief from before the voiceover existed as one without it', () => {
    const { voiceover, ...legacy } = briefFixture

    expect(voiceover).toBe(false)
    expect(listBriefChanges(legacy, briefFixture)).toEqual([])
    expect(listBriefChanges(legacy, { ...briefFixture, voiceover: true })).toEqual(['voiceover'])
  })
})

describe('describeBriefEdit', () => {
  it('invites a change and offers the way back while nothing changed', () => {
    expect(describeBriefEdit(videoWith(), { ...briefFixture })).toEqual({
      changes: [],
      isRedraft: false,
      isBlocked: false,
      notice: 'Change anything here and Soporti tells you what it has to redo.',
      saveLabel: 'Back to storyboard',
    })
  })

  it('says a change to a voiced brief cannot be saved while no voice can read it', () => {
    const voiced = { ...videoWith(), brief: { ...briefFixture, voiceover: true } }
    const edited = { ...briefFixture, voiceover: true, pace: 'fast' }

    expect(describeBriefEdit(voiced, edited, { lacksVoice: true })).toEqual({
      changes: ['pace'],
      isRedraft: false,
      isBlocked: true,
      notice:
        'You changed the pace. No voice is set up to read the voiceover now: turn the voiceover off to save, or ask an admin to set one up in /admin → Voice.',
      saveLabel: 'Save',
    })
    expect(describeBriefEdit(voiced, { ...edited, voiceover: false }, { lacksVoice: true }).isBlocked).toBe(false)
    expect(describeBriefEdit(voiced, edited).isBlocked).toBe(false)
  })

  it('names what changed and says the storyboard is redone while the version made stays', () => {
    const video = videoWith({
      versions: [
        { version: 3, status: 'failed' },
        { version: 2, status: 'ready' },
      ],
    })

    expect(
      describeBriefEdit(video, { ...briefFixture, idea: 'Export a report', durationSeconds: 45, pace: 'fast' })
    ).toEqual({
      changes: ['idea', 'durationSeconds', 'pace'],
      isRedraft: true,
      isBlocked: false,
      notice:
        'You changed the idea, the length and the pace. Saving redoes the storyboard; version 2 of the video stays as it is.',
      saveLabel: 'Save and redo storyboard',
    })
  })

  it('says the storyboard is redone without naming versions when none is made', () => {
    const video = videoWith({ versions: [{ version: 1, status: 'failed' }] })

    expect(describeBriefEdit(video, { ...briefFixture, path: 'apps/web' })).toEqual({
      changes: ['path'],
      isRedraft: true,
      isBlocked: false,
      notice: 'You changed the folder. Saving redoes the storyboard.',
      saveLabel: 'Save and redo storyboard',
    })
  })

  it('keeps the storyboard for the next version when only the pace or the voiceover changed', () => {
    const video = videoWith({ storyboard: scriptedStoryboardFixture, versions: [{ version: 1, status: 'ready' }] })

    expect(describeBriefEdit(video, { ...briefFixture, pace: 'fast', voiceover: true })).toEqual({
      changes: ['pace', 'voiceover'],
      isRedraft: false,
      isBlocked: false,
      notice: 'You changed the pace and the voiceover. The storyboard stays, and the next version uses it.',
      saveLabel: 'Save',
    })
  })

  it('keeps the storyboard for the video when no version is made yet', () => {
    expect(describeBriefEdit(videoWith(), { ...briefFixture, pace: 'normal' }).notice).toBe(
      'You changed the pace. The storyboard stays, and the video uses it.'
    )
  })

  it('redoes the storyboard when the voiceover is turned on and no scene has a script', () => {
    expect(describeBriefEdit(videoWith(), { ...briefFixture, voiceover: true })).toEqual({
      changes: ['voiceover'],
      isRedraft: true,
      isBlocked: false,
      notice: 'You changed the voiceover. Saving redoes the storyboard.',
      saveLabel: 'Save and redo storyboard',
    })
  })

  it('names the repos and the files when they changed', () => {
    const edited = { ...briefFixture, repos: ['acme/shop'], attachments: [briefFixture.attachments[1]] }

    expect(describeBriefEdit(videoWith(), edited).notice).toBe(
      'You changed the repos and the files. Saving redoes the storyboard.'
    )
  })
})

describe('toBriefFields', () => {
  it('fills the form with the saved brief, a missing folder as empty and a missing voiceover as off', () => {
    const { voiceover, ...legacy } = briefFixture

    expect(voiceover).toBe(false)
    expect(toBriefFields(legacy)).toEqual({
      idea: 'Share a report in one click',
      repos: ['acme/shop', 'acme/ui'],
      path: '',
      audience: 'customers',
      language: 'en',
      format: '16:9',
      durationSeconds: 30,
      pace: 'relaxed',
      voiceover: false,
    })
  })
})
