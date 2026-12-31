import { describe, expect, it } from 'vitest'
import {
  describeAttachmentNames,
  renderMessageAttachments,
  splitStoryboardAttachments,
  splitVersionAttachments,
} from './message-attachments.js'

const LOGO = { name: 'logo.png', imageId: 'img-1' }
const NOTES = { name: 'notes.txt', text: 'Show the export first.' }
const SHOT = { name: 'shot.png', imageId: 'img-2' }

describe('splitStoryboardAttachments', () => {
  it('takes the files sent after the last reply as the current ones', () => {
    const messages = [
      { role: 'user', content: 'First.', attachments: [LOGO] },
      { role: 'assistant', content: 'Done.', attachments: [] },
      { role: 'user', content: 'More.', attachments: [NOTES] },
      { role: 'user', content: '', attachments: [SHOT] },
    ]

    expect(splitStoryboardAttachments(messages)).toEqual({ current: [NOTES, SHOT], earlier: [LOGO] })
  })

  it('takes every file as current before the first reply', () => {
    expect(splitStoryboardAttachments([{ role: 'user', content: 'Hi', attachments: [LOGO] }])).toEqual({
      current: [LOGO],
      earlier: [],
    })
  })

  it('keeps the five newest files sent since the last reply in full and names the older ones with the earlier', () => {
    const notes = Array.from({ length: 7 }, (_, index) => ({ name: `notes-${index}.txt`, text: `Note ${index}.` }))
    const messages = [
      { role: 'user', content: '', attachments: notes.slice(0, 4) },
      { role: 'user', content: '', attachments: notes.slice(4) },
    ]

    expect(splitStoryboardAttachments(messages)).toEqual({ current: notes.slice(2), earlier: notes.slice(0, 2) })
  })
})

describe('splitVersionAttachments', () => {
  it('keeps the five newest files of the version in full and names the older ones with the earlier', () => {
    const notes = Array.from({ length: 6 }, (_, index) => ({ name: `notes-${index}.txt`, text: `Note ${index}.` }))
    const rows = [
      { version: null, attachments: [LOGO] },
      { version: 2, attachments: notes.slice(0, 3) },
      { version: 2, attachments: notes.slice(3) },
    ]

    expect(splitVersionAttachments(rows, 2)).toEqual({ current: notes.slice(1), earlier: [LOGO, notes[0]] })
  })

  it('keeps the files of the version as current, earlier ones apart and later ones out', () => {
    const rows = [
      { version: null, attachments: [LOGO] },
      { version: 1, attachments: [NOTES] },
      { version: 2, attachments: [SHOT] },
      { version: 3, attachments: [{ name: 'later.png', imageId: 'img-3' }] },
    ]

    expect(splitVersionAttachments(rows, 2)).toEqual({ current: [SHOT], earlier: [LOGO, NOTES] })
  })
})

describe('describeAttachmentNames', () => {
  it('joins the names of the files', () => {
    expect(describeAttachmentNames([LOGO, NOTES])).toBe('logo.png, notes.txt')
  })
})

describe('renderMessageAttachments', () => {
  it('renders nothing when no message carries files', () => {
    expect(renderMessageAttachments({ current: [], earlier: [] }, new Set())).toBeNull()
  })

  it('says when an image of the last message is no longer stored', () => {
    const text = renderMessageAttachments({ current: [LOGO, SHOT], earlier: [] }, new Set(['img-2']))

    expect(text).toContain('- logo.png (no longer available)\n- shot.png (attached below, imageId `img-2`)')
    expect(text).not.toContain('img-1')
  })
})
