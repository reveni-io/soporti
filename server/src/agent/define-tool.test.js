import { describe, expect, it, vi } from 'vitest'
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

  it('refuses an unknown argument instead of running with the defaults', async () => {
    const execute = vi.fn().mockResolvedValue('page 1')
    const search = defineTool({
      name: 'search_gmail_messages',
      description: 'Searches mail.',
      parameters: z.object({
        query: z.string(),
        maxResults: z.number().int().min(1).max(25).default(10),
        cursor: z.string().nullable().default(null),
      }),
      execute,
    })

    const output = await search.invoke(
      {},
      JSON.stringify({ query: 'after:1765370000', nextCursor: '06483886837830513336' })
    )

    expect(output).toBe(
      `The arguments do not match the parameters of search_gmail_messages, so it did not run. Call it again with exactly the parameter names, types and limits of this schema: ${JSON.stringify(search.parameters)}`
    )
    expect(output).toContain('"cursor"')
    expect(execute).toHaveBeenCalledTimes(0)
  })

  it('runs with the cursor once the argument is named as the schema says', async () => {
    const execute = vi.fn().mockResolvedValue('page 2')
    const search = defineTool({
      name: 'search_gmail_messages',
      description: 'Searches mail.',
      parameters: z.object({
        query: z.string(),
        maxResults: z.number().int().min(1).max(25).default(10),
        cursor: z.string().nullable().default(null),
      }),
      execute,
    })

    const output = await search.invoke(
      {},
      JSON.stringify({ query: 'after:1765370000', cursor: '06483886837830513336' })
    )

    expect(output).toBe('page 2')
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute.mock.calls[0][0]).toEqual({
      query: 'after:1765370000',
      maxResults: 10,
      cursor: '06483886837830513336',
    })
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

  it('reports arguments that do not match the schema to the tool that asked for it', async () => {
    const onInvalidInput = vi.fn()
    const send = defineTool({
      name: 'send_gmail_message',
      description: 'Sends an email.',
      parameters: z.object({ threadId: z.string(), body: z.string() }),
      execute: async () => 'sent',
      onInvalidInput,
    })

    const output = await send.invoke({}, JSON.stringify({ threadId: 't1', text: 'Hi' }))

    expect(output).toContain('The arguments do not match the parameters of send_gmail_message, so it did not run.')
    expect(onInvalidInput).toHaveBeenCalledTimes(1)
    expect(onInvalidInput).toHaveBeenCalledWith()
  })

  it('does not report a tool that ran and failed as invalid arguments', async () => {
    const onInvalidInput = vi.fn()
    const send = defineTool({
      name: 'send_gmail_message',
      description: 'Sends an email.',
      parameters: z.object({ threadId: z.string() }),
      execute: async () => {
        throw new Error('Gmail request failed (500).')
      },
      onInvalidInput,
    })

    const output = await send.invoke({}, JSON.stringify({ threadId: 't1' }))

    expect(output).toContain('Gmail request failed (500).')
    expect(onInvalidInput).toHaveBeenCalledTimes(0)
  })
})
