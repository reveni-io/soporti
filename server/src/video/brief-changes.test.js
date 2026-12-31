import { describe, expect, it } from 'vitest'
import {
  diffAttachments,
  diffRepos,
  listBriefChanges,
  listStoryboardBriefChanges,
  redraftsStoryboard,
} from './brief-changes.js'
import { briefChangeCasesFixture, briefFixture, silentStoryboardFixture } from '../../../__fixtures__/brief-changes.js'

describe('listBriefChanges and redraftsStoryboard', () => {
  it.each(briefChangeCasesFixture)(
    'decide what changing $name redoes',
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

describe('listStoryboardBriefChanges', () => {
  it('lists what changed since the brief the storyboard was drafted with', () => {
    const video = {
      brief: { ...briefFixture, audience: 'sales' },
      storyboard: silentStoryboardFixture,
      storyboardBrief: briefFixture,
    }

    expect(listStoryboardBriefChanges(video)).toEqual(['audience'])
  })

  it('lists nothing before the first storyboard or when the storyboard did not keep its brief', () => {
    expect(
      listStoryboardBriefChanges({
        brief: briefFixture,
        storyboard: null,
        storyboardBrief: { ...briefFixture, pace: 'fast' },
      })
    ).toEqual([])
    expect(
      listStoryboardBriefChanges({ brief: briefFixture, storyboard: silentStoryboardFixture, storyboardBrief: null })
    ).toEqual([])
  })
})

describe('diffRepos and diffAttachments', () => {
  it('lists the repos added and removed', () => {
    expect(diffRepos(briefFixture, { ...briefFixture, repos: ['acme/ui', 'acme/api'] })).toEqual({
      added: ['acme/api'],
      removed: ['acme/shop'],
    })
  })

  it('tells a replaced document or image from one that kept its content', () => {
    const replaced = { name: 'spec.pdf', text: 'Reports are shared by email.' }
    const renamed = { name: 'brand.png', imageId: briefFixture.attachments[0].imageId }

    expect(diffAttachments(briefFixture, { ...briefFixture, attachments: [renamed, replaced] })).toEqual({
      added: [replaced],
      removed: [briefFixture.attachments[1]],
    })
  })

  it('counts a removed copy of a file attached twice', () => {
    const twice = { ...briefFixture, attachments: [...briefFixture.attachments, briefFixture.attachments[1]] }

    expect(listBriefChanges(twice, briefFixture)).toEqual(['attachments'])
    expect(diffAttachments(twice, briefFixture)).toEqual({ added: [], removed: [briefFixture.attachments[1]] })
  })
})
