import { describe, it, expect } from 'vitest'
import { STORYBOARD_INSTRUCTIONS, buildStoryboardPrompt, buildStoryboardTurnLimitMessage } from './storyboard-prompt.js'

const IMAGE_ID = '11111111-1111-4111-8111-111111111111'
const GONE_ID = '22222222-2222-4222-8222-222222222222'

function video(overrides = {}) {
  return {
    brief: {
      idea: 'Share a report in one click',
      repos: ['acme/shop', 'acme/api'],
      path: null,
      audience: 'customers',
      language: 'es',
      format: '9:16',
      durationSeconds: 30,
      pace: 'relaxed',
      attachments: [],
    },
    storyboard: null,
    messages: [],
    ...overrides,
  }
}

describe('STORYBOARD_INSTRUCTIONS', () => {
  it('asks for the logos and images that have no file, and to tell the user in the reply', () => {
    expect(STORYBOARD_INSTRUCTIONS).toContain('## Logos and images')
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      'list in `missingImages` the ones that are neither in the repositories nor among the attached images'
    )
    expect(STORYBOARD_INSTRUCTIONS).toContain('Leave it empty when nothing is missing.')
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      'unless the user creates a new video with the file attached. Images can only be attached when a video is created, so never offer to take them in this conversation.'
    )
  })
})

describe('buildStoryboardPrompt', () => {
  it('describes the brief and asks for a first draft', () => {
    const prompt = buildStoryboardPrompt(video(), new Set())

    expect(prompt).toContain('- Idea: Share a report in one click')
    expect(prompt).toContain('- Repositories: acme/shop, acme/api')
    expect(prompt).toContain('- Folder: none, the whole repositories')
    expect(prompt).toContain('- Audience: people who use the product')
    expect(prompt).toContain('- Language: Spanish (es)')
    expect(prompt).toContain('- Format: 9:16 (1080×1920, vertical)')
    expect(prompt).toContain('- Duration: 30 seconds')
    expect(prompt).toContain('- Pace: relaxed:')
    expect(prompt).toContain('## Current storyboard\n\nNone yet.')
    expect(prompt).not.toContain('## Conversation')
    expect(prompt).toMatch(/## Your task\n\nDraft the storyboard for this brief\.$/)
  })

  it('inlines the documents and lists the images with their availability', () => {
    const attachments = [
      { name: 'spec.pdf', text: 'Sharing flow spec' },
      { name: 'screen.png', imageId: IMAGE_ID },
      { name: 'old.png', imageId: GONE_ID },
    ]

    const prompt = buildStoryboardPrompt(video({ brief: { ...video().brief, attachments } }), new Set([IMAGE_ID]))

    expect(prompt).toContain('### spec.pdf\n\nSharing flow spec')
    expect(prompt).toContain('- screen.png (attached below)')
    expect(prompt).toContain('- old.png (no longer available)')
    expect(prompt).not.toContain(IMAGE_ID)
  })

  it('includes the current storyboard and the conversation, and asks to revise on a new message', () => {
    const storyboard = { title: 'Reports', scenes: [] }
    const messages = [
      { role: 'assistant', content: 'Aquí está.' },
      { role: 'user', content: 'Más corto el inicio' },
    ]

    const prompt = buildStoryboardPrompt(video({ storyboard, messages }), new Set())

    expect(prompt).toContain('"title": "Reports"')
    expect(prompt).toContain('**You:** Aquí está.\n\n**User:** Más corto el inicio')
    expect(prompt).toContain("Revise the current storyboard to answer the user's last message.")
  })

  it('gives the scene ids and keeps the length the user set by hand over the one of the brief', () => {
    const storyboard = {
      title: 'Reports',
      durationSeconds: 24.5,
      scenes: [{ id: 'a1b2c3d4', start: 0, end: 24.5, title: 'All' }],
    }

    const prompt = buildStoryboardPrompt(video({ storyboard }), new Set())

    expect(prompt).toContain('- Duration: 30 seconds')
    expect(prompt).toContain(
      '## Current storyboard\n\nIt lasts 24.5 seconds: keep that length unless the user asks for another one, even when the brief asked for a different duration.'
    )
    expect(prompt).toContain('"id": "a1b2c3d4"')
  })

  it('asks for a draft that takes the messages into account when there is no storyboard yet', () => {
    const prompt = buildStoryboardPrompt(
      video({ messages: [{ role: 'user', content: 'Focus on the editor' }] }),
      new Set()
    )

    expect(prompt).toContain("Draft the storyboard for this brief, taking the user's messages into account.")
  })

  it('asks to draft again when the last message is the assistant reply', () => {
    const prompt = buildStoryboardPrompt(
      video({ storyboard: { title: 'Reports' }, messages: [{ role: 'assistant', content: 'Listo.' }] }),
      new Set()
    )

    expect(prompt).toContain('Draft the storyboard again from the brief and the conversation.')
  })
})

describe('STORYBOARD_INSTRUCTIONS', () => {
  it('asks to return the id of every scene it keeps and an empty one for a new scene', () => {
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      'Return the `id` of every scene of the current storyboard you keep exactly as it is, even when you rewrite that scene, and an empty `id` for a scene you add.'
    )
  })

  it('keeps the length of the current storyboard on a revision unless the user asks for another one', () => {
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      "`durationSeconds` is the length of the video: the brief's duration for a first draft. For a revision, it is the length of the current storyboard, which the user may have changed by hand, unless they ask for another length (from 5 to 90 seconds)."
    )
  })

  it('tells a library of the team inside the brief, outside it and a public one apart, without naming any', () => {
    expect(STORYBOARD_INSTRUCTIONS).toContain('## Component libraries')
    expect(STORYBOARD_INSTRUCTIONS).toContain('reading its imports and the dependency manifest of its repository')
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      "list their files, with their styles, in the scene's `sources` after the screen's own. They count towards the same limit of 8: when they do not all fit, choose the components the scene shows largest or longest"
    )
    expect(STORYBOARD_INSTRUCTIONS).toContain('add its package name, as the manifest writes it, to `missingLibraries`')
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      '**A public library** (installed from a public registry and made by someone else): nothing to list or report'
    )
    expect(STORYBOARD_INSTRUCTIONS).toContain(
      "When `missingLibraries` has entries, the reply names each package, says the video draws its components from how the screens use them, and proposes to create a new video that also picks the library's repository"
    )
  })

  it('asks for the source files of every scene, with their limit', () => {
    expect(STORYBOARD_INSTRUCTIONS).toContain("`sources` lists the files the scene's screen is built from")
    expect(STORYBOARD_INSTRUCTIONS).toContain('List at most 8')
  })
})

describe('buildStoryboardTurnLimitMessage', () => {
  it('names the turn limit', () => {
    expect(buildStoryboardTurnLimitMessage(80)).toContain('all 80 turns')
  })
})
