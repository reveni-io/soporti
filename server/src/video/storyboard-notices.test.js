import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { STORYBOARD_NOTICE_FIELDS, completeReply, storyboardNotices } from './storyboard-notices.js'

const MISSING_LINE =
  'Not in the repositories or the attachments, so the video will show the name as text: Acme Pay. To show the real images, create a new video with them attached.'
const LIBRARY_LINE =
  'Component libraries whose code is not in the repositories, so the video draws their components from how the screens use them: @acme/kit. To show them as they are, create a new video that also picks their repositories.'
const NOTHING_MISSING = { missingImages: [], missingLibraries: [] }

describe('STORYBOARD_NOTICE_FIELDS', () => {
  it('requires the lists of missing logos and images and of missing component libraries', () => {
    const schema = z.object(STORYBOARD_NOTICE_FIELDS)
    const output = { missingImages: ['Acme Pay'], missingLibraries: ['@acme/kit'] }

    expect(schema.parse(output)).toEqual(output)
    expect(schema.safeParse({ missingImages: ['Acme Pay'] }).success).toBe(false)
    expect(schema.safeParse({}).success).toBe(false)
  })
})

describe('storyboardNotices', () => {
  it('keeps each list of missing things without blanks or repeats, whether or not the reply names them', () => {
    const output = {
      reply: 'I cannot find the Acme Pay logo.',
      missingImages: [' Acme Pay ', 'Acme Pay', 'team photo', ''],
      missingLibraries: [],
    }

    expect(storyboardNotices(output)).toEqual({ missingImages: ['Acme Pay', 'team photo'], missingLibraries: [] })
  })
})

describe('completeReply', () => {
  it('keeps the reply as it is when nothing is missing', () => {
    expect(completeReply({ reply: '  Here is the storyboard.  ', ...NOTHING_MISSING })).toBe('Here is the storyboard.')
  })

  it('keeps the reply as it is when it names every missing image, whatever the case', () => {
    const reply = 'Here is the storyboard. I cannot find the ACME PAY logo or the team photo.'

    expect(completeReply({ ...NOTHING_MISSING, reply, missingImages: ['Acme Pay', 'team photo'] })).toBe(reply)
  })

  it('adds a line with the missing images the reply forgot to name', () => {
    const reply = 'Here is the storyboard. The team photo is not attached.'

    expect(
      completeReply({ ...NOTHING_MISSING, reply, missingImages: ['team photo', ' Acme Pay ', 'Acme Pay', ''] })
    ).toBe(`${reply}\n\n${MISSING_LINE}`)
  })

  it('adds a line with the component libraries outside the repositories that the reply forgot to name', () => {
    const reply = 'Here is the storyboard.'

    expect(completeReply({ ...NOTHING_MISSING, reply, missingLibraries: ['@acme/kit'] })).toBe(
      `${reply}\n\n${LIBRARY_LINE}`
    )
  })

  it('keeps the reply as it is when it names every missing library', () => {
    const reply = 'Here is the storyboard. The buttons come from @acme/kit, which is not among the repositories.'

    expect(completeReply({ ...NOTHING_MISSING, reply, missingLibraries: ['@acme/kit'] })).toBe(reply)
  })

  it('gives one line per kind of missing thing', () => {
    const output = { reply: 'Done.', missingImages: ['Acme Pay'], missingLibraries: ['@acme/kit'] }

    expect(completeReply(output)).toBe(`Done.\n\n${MISSING_LINE}\n\n${LIBRARY_LINE}`)
  })

  it('gives the line on its own when the reply is empty', () => {
    expect(completeReply({ ...NOTHING_MISSING, reply: ' ', missingImages: ['Acme Pay'] })).toBe(MISSING_LINE)
  })
})
