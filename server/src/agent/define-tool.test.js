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

  it('shows the model the parameter schema when an argument name is wrong', async () => {
    const query = defineTool({
      name: 'query_database',
      description: 'Runs a query.',
      parameters: z.object({ database: z.string(), sql: z.string().describe('SQL SELECT query to execute.') }),
      execute: async () => 'rows',
    })

    const output = await query.invoke({}, JSON.stringify({ database: 'main', query: 'SELECT 1' }))

    expect(output).toBe(
      `The arguments do not match the parameters of query_database, so it did not run. Call it again with exactly the parameter names, types and limits of this schema: ${JSON.stringify(query.parameters)}`
    )
    expect(output).toContain('"required":["database","sql"]')
  })

  it('shows the model the limits it broke when a value is out of range', async () => {
    const search = defineTool({
      name: 'search_gmail_messages',
      description: 'Searches mail.',
      parameters: z.object({ query: z.string(), maxResults: z.number().int().min(1).max(25) }),
      execute: async () => 'messages',
    })

    const output = await search.invoke({}, JSON.stringify({ query: 'in:inbox', maxResults: 30 }))

    expect(output).toContain('The arguments do not match the parameters of search_gmail_messages, so it did not run.')
    expect(output).toContain('"maximum":25')
  })

  it('shows the model the parameter schema when the arguments are not valid JSON', async () => {
    const echo = defineTool({
      name: 'echo',
      description: 'Echoes the text.',
      parameters: z.object({ text: z.string() }),
      execute: async ({ text }) => text,
    })

    const output = await echo.invoke({}, '{"text": ')

    expect(output).toBe(
      `The arguments do not match the parameters of echo, so it did not run. Call it again with exactly the parameter names, types and limits of this schema: ${JSON.stringify(echo.parameters)}`
    )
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
