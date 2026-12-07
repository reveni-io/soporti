import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { defineTool } from './define-tool.js'

describe('defineTool', () => {
  it('returns what the tool returns', async () => {
    const echo = defineTool({
      name: 'echo',
      description: 'Echoes the text.',
      parameters: z.object({ text: z.string() }),
      execute: async ({ text }) => text,
    })

    const output = await echo.invoke({}, JSON.stringify({ text: 'hello' }))

    expect(echo.name).toBe('echo')
    expect(output).toBe('hello')
  })

  it('tells the model why the tool failed', async () => {
    const failing = defineTool({
      name: 'failing',
      description: 'Always fails.',
      parameters: z.object({}),
      execute: async () => {
        throw new Error('Zendesk is not configured. Configure it in /admin.')
      },
    })

    const output = await failing.invoke({}, '{}')

    expect(output).toBe(
      'An error occurred while running the tool. Please try again. Error: Error: Zendesk is not configured. Configure it in /admin.'
    )
  })
})
