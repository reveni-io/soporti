import { describe, it, expect } from 'vitest'
import { buildUserTurn } from './user-turn.js'

const SPEC = { name: 'spec.pdf', text: 'The API returns 402 on expired tokens.', truncated: false }

describe('buildUserTurn', () => {
  it('returns the message unchanged when there is nothing to prepend', () => {
    expect(buildUserTurn('why does it 500?')).toBe('why does it 500?')
    expect(buildUserTurn('why does it 500?', {})).toBe('why does it 500?')
    expect(buildUserTurn('why does it 500?', { commands: [], attachments: [] })).toBe('why does it 500?')
  })

  it('labels the question after the attached documents and separates them', () => {
    const result = buildUserTurn('why is the refund stuck?', { attachments: [SPEC] })

    expect(result).toContain("\n\n---\n\n## The user's question")
    expect(result).toContain('This, and only this, is what the user asked')
    expect(result.endsWith('why is the refund stuck?')).toBe(true)
  })

  it('tells the agent the ids of the bots the message mentions, after the message and its commands', () => {
    const result = buildUserTurn('send it to @Legal', {
      commands: ['read-hu'],
      mentions: [
        { id: 5, name: 'Legal' },
        { id: 6, name: 'Ops' },
      ],
    })

    expect(result).toBe(
      '/read-hu send it to @Legal\n\n(Bots mentioned in this message: @Legal is bot 5, @Ops is bot 6.)'
    )
  })

  it('carries the instructions of the launched skills after the message and its mentions', () => {
    const result = buildUserTurn('order 123', {
      commands: ['report'],
      mentions: [{ id: 5, name: 'Legal' }],
      skills: [{ name: 'report', instructions: 'Report on $ARGUMENTS.' }],
    })

    expect(
      result.startsWith(
        '/report order 123\n\n(Bots mentioned in this message: @Legal is bot 5.)\n\n---\n\n## Skill instructions for this request\n\n'
      )
    ).toBe(true)
    expect(result.endsWith('### report\n\nReport on order 123.')).toBe(true)
  })

  it('carries the instructions of a skill of the bot as they are written, never filled with the message', () => {
    const result = buildUserTurn('order 123', {
      commands: ['refund-reply', 'report'],
      botSkills: [{ name: 'refund-reply', instructions: 'Refund orders of more than $50 when $1 asks.' }],
      skills: [{ name: 'report', instructions: 'Report on $ARGUMENTS.' }],
    })

    expect(
      result.startsWith('/refund-reply /report order 123\n\n---\n\n## Skill instructions for this request\n\n')
    ).toBe(true)
    expect(result).toContain('The user launched "/refund-reply", "/report" with this message.')
    expect(
      result.endsWith(
        '### refund-reply\n\nRefund orders of more than $50 when $1 asks.\n\n### report\n\nReport on order 123.'
      )
    ).toBe(true)
  })

  it('keeps the skill instructions inside the question, after the attached documents', () => {
    const result = buildUserTurn('summarize it', {
      attachments: [SPEC],
      commands: ['report'],
      skills: [{ name: 'report', instructions: 'Report on $ARGUMENTS.' }],
    })

    const questionIdx = result.indexOf("## The user's question")
    const commandIdx = result.indexOf('/report summarize it')
    expect(questionIdx).toBeGreaterThan(result.indexOf('## Attached documents'))
    expect(commandIdx).toBeGreaterThan(questionIdx)
    expect(result.indexOf('## Skill instructions for this request')).toBeGreaterThan(commandIdx)
    expect(result.endsWith('### report\n\nReport on summarize it.')).toBe(true)
  })

  it('leaves the message as it is when no launched skill has instructions', () => {
    expect(buildUserTurn('thanks', { skills: [] })).toBe('thanks')
    expect(buildUserTurn('order 123', { commands: ['report'], skills: [{ name: 'report', instructions: '  ' }] })).toBe(
      '/report order 123'
    )
  })

  it('prepends each invoked command to the question', () => {
    const result = buildUserTurn('the last commit of returns-frontend', { commands: ['code-review', 'read-hu'] })

    expect(result).toBe('/code-review /read-hu the last commit of returns-frontend')
  })

  it('prefixes the commands on the question, not on the documents block', () => {
    const result = buildUserTurn('the last commit of returns-frontend', {
      attachments: [SPEC],
      commands: ['code-review'],
    })

    expect(result.endsWith('/code-review the last commit of returns-frontend')).toBe(true)
    expect(result.indexOf('/code-review')).toBeGreaterThan(result.indexOf('## Attached documents'))
  })

  it('includes the attached documents before the question', () => {
    const result = buildUserTurn('summarize the API section', { attachments: [SPEC] })

    expect(result).toContain('## Attached documents')
    expect(result).toContain('### spec.pdf')
    expect(result).toContain('The API returns 402 on expired tokens.')
    expect(result.endsWith('\n\nsummarize the API section')).toBe(true)
  })

  it('marks a truncated document', () => {
    const result = buildUserTurn('summarize it', {
      attachments: [{ name: 'huge.xlsx', text: 'rows...', truncated: true }],
    })

    expect(result).toContain('### huge.xlsx (truncated)')
  })

  it('names an attached image without inlining any bytes', () => {
    const result = buildUserTurn('what is this error?', {
      attachments: [{ name: 'error.png', imageId: '22222222-2222-4222-8222-222222222222' }],
    })

    expect(result).toContain('## Attached images')
    expect(result).toContain('- error.png')
    expect(result).not.toContain('## Attached documents')
    expect(result).not.toContain('22222222-2222-4222-8222-222222222222')
    expect(result.endsWith('\n\nwhat is this error?')).toBe(true)
  })

  it('describes documents and images in their own sections', () => {
    const result = buildUserTurn('does the screenshot match the spec?', {
      attachments: [
        { name: 'spec.pdf', text: 'The API returns 402.', truncated: false },
        { name: 'error.png', imageId: '22222222-2222-4222-8222-222222222222' },
      ],
    })

    expect(result.indexOf('## Attached documents')).toBeLessThan(result.indexOf('## Attached images'))
    expect(result).toContain('### spec.pdf')
    expect(result).toContain('- error.png')
  })

  it('ignores an empty attachments list', () => {
    expect(buildUserTurn('hello', { attachments: [] })).toBe('hello')
    expect(buildUserTurn('hello', { attachments: null })).toBe('hello')
  })
})
