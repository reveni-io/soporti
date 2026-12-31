import { describe, expect, it } from 'vitest'
import {
  diffAttachments,
  diffRepos,
  listBriefChanges,
  listStoryboardBriefChanges,
  redraftsStoryboard,
} from './brief-changes.js'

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

describe('listBriefChanges and redraftsStoryboard', () => {
  it.each(CASES)('decide what changing $name redoes', ({ base, edit, storyboard, changes, redraft }) => {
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
  })

  it('reads a brief from before the voiceover existed as one without it', () => {
    const { voiceover, ...legacy } = BRIEF

    expect(voiceover).toBe(false)
    expect(listBriefChanges(legacy, BRIEF)).toEqual([])
    expect(listBriefChanges(legacy, { ...BRIEF, voiceover: true })).toEqual(['voiceover'])
  })
})

describe('listStoryboardBriefChanges', () => {
  it('lists what changed since the brief the storyboard was drafted with', () => {
    const video = { brief: { ...BRIEF, audience: 'sales' }, storyboard: SILENT_STORYBOARD, storyboardBrief: BRIEF }

    expect(listStoryboardBriefChanges(video)).toEqual(['audience'])
  })

  it('lists nothing before the first storyboard or when the storyboard did not keep its brief', () => {
    expect(
      listStoryboardBriefChanges({ brief: BRIEF, storyboard: null, storyboardBrief: { ...BRIEF, pace: 'fast' } })
    ).toEqual([])
    expect(listStoryboardBriefChanges({ brief: BRIEF, storyboard: SILENT_STORYBOARD, storyboardBrief: null })).toEqual(
      []
    )
  })
})

describe('diffRepos and diffAttachments', () => {
  it('lists the repos added and removed', () => {
    expect(diffRepos(BRIEF, { ...BRIEF, repos: ['acme/ui', 'acme/api'] })).toEqual({
      added: ['acme/api'],
      removed: ['acme/shop'],
    })
  })

  it('tells a replaced document or image from one that kept its content', () => {
    const replaced = { name: 'spec.pdf', text: 'Reports are shared by email.' }
    const renamed = { name: 'brand.png', imageId: IMAGE_ID }

    expect(diffAttachments(BRIEF, { ...BRIEF, attachments: [renamed, replaced] })).toEqual({
      added: [replaced],
      removed: [BRIEF.attachments[1]],
    })
  })

  it('counts a removed copy of a file attached twice', () => {
    const twice = { ...BRIEF, attachments: [...BRIEF.attachments, BRIEF.attachments[1]] }

    expect(listBriefChanges(twice, BRIEF)).toEqual(['attachments'])
    expect(diffAttachments(twice, BRIEF)).toEqual({ added: [], removed: [BRIEF.attachments[1]] })
  })
})
