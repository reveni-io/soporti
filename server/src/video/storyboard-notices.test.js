import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { STORYBOARD_NOTICE_FIELDS, completeReply } from './storyboard-notices.js'

const MISSING_LINE =
  'Not in the repositories or the attachments, so the video will show the name as text: Acme Pay. To show the real images, create a new video with them attached.'

describe('STORYBOARD_NOTICE_FIELDS', () => {
  it('requires the list of missing logos and images', () => {
    const schema = z.object(STORYBOARD_NOTICE_FIELDS)

    expect(schema.parse({ missingImages: ['Acme Pay'] })).toEqual({ missingImages: ['Acme Pay'] })
    expect(schema.safeParse({}).success).toBe(false)
  })
})

describe('completeReply', () => {
  it('keeps the reply as it is when nothing is missing', () => {
    expect(completeReply({ reply: '  Here is the storyboard.  ', missingImages: [] })).toBe('Here is the storyboard.')
  })

  it('keeps the reply as it is when it names every missing image, whatever the case', () => {
    const reply = 'Aquí tienes el guion. No encuentro el logo de ACME PAY ni la foto del equipo.'

    expect(completeReply({ reply, missingImages: ['Acme Pay', 'foto del equipo'] })).toBe(reply)
  })

  it('adds a line with the missing images the reply forgot to name', () => {
    const reply = 'Here is the storyboard. The team photo is not attached.'

    expect(completeReply({ reply, missingImages: ['team photo', ' Acme Pay ', 'Acme Pay', ''] })).toBe(
      `${reply}\n\n${MISSING_LINE}`
    )
  })

  it('gives the line on its own when the reply is empty', () => {
    expect(completeReply({ reply: ' ', missingImages: ['Acme Pay'] })).toBe(MISSING_LINE)
  })
})
