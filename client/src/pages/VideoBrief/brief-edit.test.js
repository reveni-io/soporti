import { describe, expect, it } from 'vitest'
import { describeBriefEdit, listBriefChanges, redraftsStoryboard, toBriefFields } from './brief-edit.js'

const IMAGE_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_IMAGE_ID = '22222222-2222-4222-8222-222222222222'

const BRIEF = {
  idea: 'Share a report in one click',
  repos: ['acme/shop', 'acme/ui'],
  path: null,
  audience: 'customers',
  language: 'en',
  format: '16:9',
  durationSeconds: 30,
  pace: 'relaxed',
  attachments: [
    { name: 'logo.png', imageId: IMAGE_ID },
    { name: 'spec.pdf', text: 'Reports are shared at once.' },
  ],
  voiceover: false,
}

const SILENT_STORYBOARD = { scenes: [{ id: 'a1', title: 'Hook' }] }
const SCRIPTED_STORYBOARD = { scenes: [{ id: 'a1', title: 'Hook', narration: 'Share it in one click.' }] }

const CASES = [
  { name: 'nothing', edit: {}, changes: [], redraft: false },
  { name: 'the idea', edit: { idea: 'Export a report' }, changes: ['idea'], redraft: true },
  { name: 'the length', edit: { durationSeconds: 60 }, changes: ['durationSeconds'], redraft: true },
  { name: 'the audience', edit: { audience: 'sales' }, changes: ['audience'], redraft: true },
  { name: 'the language', edit: { language: 'es' }, changes: ['language'], redraft: true },
  { name: 'the format', edit: { format: '9:16' }, changes: ['format'], redraft: true },
  { name: 'an added repo', edit: { repos: ['acme/shop', 'acme/ui', 'acme/api'] }, changes: ['repos'], redraft: true },
  { name: 'a removed repo', edit: { repos: ['acme/shop'] }, changes: ['repos'], redraft: true },
  { name: 'the order of the repos only', edit: { repos: ['acme/ui', 'acme/shop'] }, changes: [], redraft: false },
  { name: 'the folder', edit: { path: 'apps/web' }, changes: ['path'], redraft: true },
  {
    name: 'an added attachment',
    edit: { attachments: [...BRIEF.attachments, { name: 'b.png', imageId: OTHER_IMAGE_ID }] },
    changes: ['attachments'],
    redraft: true,
  },
  {
    name: 'a removed attachment',
    edit: { attachments: [BRIEF.attachments[0]] },
    changes: ['attachments'],
    redraft: true,
  },
  {
    name: 'the order of the attachments only',
    edit: { attachments: [...BRIEF.attachments].reverse() },
    changes: [],
    redraft: false,
  },
  { name: 'the pace', edit: { pace: 'fast' }, changes: ['pace'], redraft: false },
  {
    name: 'the voiceover turned off',
    base: { voiceover: true },
    edit: { voiceover: false },
    storyboard: SCRIPTED_STORYBOARD,
    changes: ['voiceover'],
    redraft: false,
  },
  {
    name: 'the voiceover turned on with a script',
    edit: { voiceover: true },
    storyboard: SCRIPTED_STORYBOARD,
    changes: ['voiceover'],
    redraft: false,
  },
  {
    name: 'the voiceover turned on without a script',
    edit: { voiceover: true },
    changes: ['voiceover'],
    redraft: true,
  },
  {
    name: 'the voiceover turned on with blank scripts',
    edit: { voiceover: true },
    storyboard: { scenes: [{ narration: '  ' }] },
    changes: ['voiceover'],
    redraft: true,
  },
  {
    name: 'the voiceover turned on before any storyboard',
    edit: { voiceover: true },
    storyboard: null,
    changes: ['voiceover'],
    redraft: true,
  },
  {
    name: 'the pace and the audience',
    edit: { pace: 'fast', audience: 'sales' },
    changes: ['audience', 'pace'],
    redraft: true,
  },
]

function videoWith({ storyboard = SILENT_STORYBOARD, versions = [] } = {}) {
  return { brief: BRIEF, storyboard, versions }
}

describe('listBriefChanges and redraftsStoryboard', () => {
  it.each(CASES)(
    'decide what changing $name redoes, as the server does',
    ({ base, edit, storyboard, changes, redraft }) => {
      const before = { ...BRIEF, ...base }
      const after = { ...before, ...edit }
      const listed = listBriefChanges(before, after)

      expect(listed).toEqual(changes)
      expect(
        redraftsStoryboard(listed, {
          brief: after,
          storyboard: storyboard === undefined ? SILENT_STORYBOARD : storyboard,
        })
      ).toBe(redraft)
    }
  )

  it('reads a brief from before the voiceover existed as one without it', () => {
    const { voiceover, ...legacy } = BRIEF

    expect(voiceover).toBe(false)
    expect(listBriefChanges(legacy, BRIEF)).toEqual([])
    expect(listBriefChanges(legacy, { ...BRIEF, voiceover: true })).toEqual(['voiceover'])
  })
})

describe('describeBriefEdit', () => {
  it('invites a change and offers the way back while nothing changed', () => {
    expect(describeBriefEdit(videoWith(), { ...BRIEF })).toEqual({
      changes: [],
      isRedraft: false,
      notice: 'Change anything here and Soporti tells you what it has to redo.',
      saveLabel: 'Back to storyboard',
    })
  })

  it('names what changed and says the storyboard is redone while the version made stays', () => {
    const video = videoWith({
      versions: [
        { version: 3, status: 'failed' },
        { version: 2, status: 'ready' },
      ],
    })

    expect(describeBriefEdit(video, { ...BRIEF, idea: 'Export a report', durationSeconds: 45, pace: 'fast' })).toEqual({
      changes: ['idea', 'durationSeconds', 'pace'],
      isRedraft: true,
      notice:
        'You changed the idea, the length and the pace. Saving redoes the storyboard; version 2 of the video stays as it is.',
      saveLabel: 'Save and redo storyboard',
    })
  })

  it('says the storyboard is redone without naming versions when none is made', () => {
    const video = videoWith({ versions: [{ version: 1, status: 'failed' }] })

    expect(describeBriefEdit(video, { ...BRIEF, path: 'apps/web' })).toEqual({
      changes: ['path'],
      isRedraft: true,
      notice: 'You changed the folder. Saving redoes the storyboard.',
      saveLabel: 'Save and redo storyboard',
    })
  })

  it('keeps the storyboard for the next version when only the pace or the voiceover changed', () => {
    const video = videoWith({ storyboard: SCRIPTED_STORYBOARD, versions: [{ version: 1, status: 'ready' }] })

    expect(describeBriefEdit(video, { ...BRIEF, pace: 'fast', voiceover: true })).toEqual({
      changes: ['pace', 'voiceover'],
      isRedraft: false,
      notice: 'You changed the pace and the voiceover. The storyboard stays, and the next version uses it.',
      saveLabel: 'Save',
    })
  })

  it('keeps the storyboard for the video when no version is made yet', () => {
    expect(describeBriefEdit(videoWith(), { ...BRIEF, pace: 'normal' }).notice).toBe(
      'You changed the pace. The storyboard stays, and the video uses it.'
    )
  })

  it('redoes the storyboard when the voiceover is turned on and no scene has a script', () => {
    expect(describeBriefEdit(videoWith(), { ...BRIEF, voiceover: true })).toEqual({
      changes: ['voiceover'],
      isRedraft: true,
      notice: 'You changed the voiceover. Saving redoes the storyboard.',
      saveLabel: 'Save and redo storyboard',
    })
  })

  it('names the repos and the files when they changed', () => {
    const edited = { ...BRIEF, repos: ['acme/shop'], attachments: [BRIEF.attachments[1]] }

    expect(describeBriefEdit(videoWith(), edited).notice).toBe(
      'You changed the repos and the files. Saving redoes the storyboard.'
    )
  })
})

describe('toBriefFields', () => {
  it('fills the form with the saved brief, a missing folder as empty and a missing voiceover as off', () => {
    const { voiceover, ...legacy } = BRIEF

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
