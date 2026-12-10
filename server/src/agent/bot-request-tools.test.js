import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  tool: vi.fn(options => options),
}))

const { buildAskBotTool } = await import('./bot-request-tools.js')

const BOTS = [
  { id: 5, name: 'Legal', description: 'Answer the disputes.' },
  { id: 6, name: 'Ops', description: 'Watch the alerts.' },
]

async function execute(tool, input) {
  return JSON.parse(await tool.execute(input))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('buildAskBotTool', () => {
  it('sends the trimmed request to the bot and returns its answer', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'Reply drafted for dispute 4821.' })
    const tool = buildAskBotTool({ bots: BOTS, ask })

    const result = await execute(tool, { botId: 5, message: '  Draft a reply to dispute 4821.  ' })

    expect(tool.name).toBe('ask_bot')
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenCalledWith({ botId: 5, message: 'Draft a reply to dispute 4821.' })
    expect(result).toEqual({ bot: 'Legal', answer: 'Reply drafted for dispute 4821.' })
  })

  it('refuses a bot that is not in the list and names the ones it can ask', async () => {
    const ask = vi.fn()
    const tool = buildAskBotTool({ bots: BOTS, ask })

    const result = await execute(tool, { botId: 4, message: 'Do it.' })

    expect(result).toEqual({
      error: 'No bot with id 4 can take a request. The bots you can ask are: Legal (id 5), Ops (id 6).',
    })
    expect(ask).not.toHaveBeenCalled()
  })

  it.each([
    ['an empty request', '   ', 'The request is required.'],
    ['a request that is too long', 'x'.repeat(4001), 'The request is too long (max 4000 characters).'],
  ])('refuses %s', async (_label, message, error) => {
    const ask = vi.fn()
    const tool = buildAskBotTool({ bots: BOTS, ask })

    expect(await execute(tool, { botId: 5, message })).toEqual({ error })
    expect(ask).not.toHaveBeenCalled()
  })

  it('stops after five requests in the same run', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'ok' })
    const tool = buildAskBotTool({ bots: BOTS, ask })

    for (let index = 0; index < 5; index += 1) {
      await tool.execute({ botId: 6, message: `Check alert ${index}.` })
    }
    const result = await execute(tool, { botId: 6, message: 'Check one more alert.' })

    expect(ask).toHaveBeenCalledTimes(5)
    expect(result.error).toBe(
      'You already sent 5 requests, the most one turn or run can send. Say which work was not handed over.'
    )
  })

  it('counts the requests of each tool apart, so a new run starts from zero', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'ok' })
    const first = buildAskBotTool({ bots: BOTS, ask })
    for (let index = 0; index < 5; index += 1) {
      await first.execute({ botId: 6, message: `Check alert ${index}.` })
    }

    const result = await execute(buildAskBotTool({ bots: BOTS, ask }), { botId: 6, message: 'Check again.' })

    expect(result).toEqual({ bot: 'Ops', answer: 'ok' })
  })

  it('tells the model the bot failed, without asking it to try again', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ask = vi.fn().mockRejectedValue(new Error('model overloaded'))
    const tool = buildAskBotTool({ bots: BOTS, ask })

    const result = await execute(tool, { botId: 5, message: 'Draft a reply.' })

    expect(result).toEqual({ error: 'Legal could not handle the request. Do not send it again in this run.' })
    expect(consoleError).toHaveBeenCalledWith('[bots] Failed to run a request for bot 5:', expect.any(Error))
    consoleError.mockRestore()
  })
})
