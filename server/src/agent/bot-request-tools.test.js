import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  tool: vi.fn(options => options),
}))

const { buildBotRequestTools } = await import('./bot-request-tools.js')

const BOTS = [
  { id: 5, name: 'Legal', description: 'Answer the disputes.' },
  { id: 6, name: 'Ops', description: 'Watch the alerts.' },
]
const DISPUTES = { id: 31, title: 'Disputes sweep', paused: true }
const LIMIT_ERROR =
  'You already sent 5 requests or routine runs to other bots, the most one turn or run can send. Say which work was not handed over.'

async function execute(tool, input) {
  return JSON.parse(await tool.execute(input))
}

function toolNamed(tools, name) {
  return tools.find(candidate => candidate.name === name)
}

function makeRoutines() {
  return {
    list: vi.fn().mockResolvedValue([]),
    launch: vi.fn().mockResolvedValue({ routine: DISPUTES, refusal: null }),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('buildBotRequestTools', () => {
  it('builds only ask_bot without the way to reach the routines of the other bots', () => {
    const tools = buildBotRequestTools({ bots: BOTS, ask: vi.fn() })

    expect(tools.map(candidate => candidate.name)).toEqual(['ask_bot'])
  })

  it('adds the tools to list and run the routines of the other bots when it can reach them', () => {
    const tools = buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines: makeRoutines() })

    expect(tools.map(candidate => candidate.name)).toEqual(['ask_bot', 'list_bot_routines', 'run_bot_routine'])
  })

  it('shares one limit of five between requests and routine runs', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'ok' })
    const routines = makeRoutines()
    const tools = buildBotRequestTools({ bots: BOTS, ask, routines })

    for (let index = 0; index < 3; index += 1) {
      await toolNamed(tools, 'ask_bot').execute({ botId: 6, message: `Check alert ${index}.` })
    }
    await toolNamed(tools, 'run_bot_routine').execute({ botId: 5, routineId: 31 })
    await toolNamed(tools, 'run_bot_routine').execute({ botId: 5, routineId: 32 })
    const request = await execute(toolNamed(tools, 'ask_bot'), { botId: 6, message: 'One more.' })
    const run = await execute(toolNamed(tools, 'run_bot_routine'), { botId: 5, routineId: 33 })

    expect(ask).toHaveBeenCalledTimes(3)
    expect(routines.launch).toHaveBeenCalledTimes(2)
    expect(request).toEqual({ error: LIMIT_ERROR })
    expect(run).toEqual({ error: LIMIT_ERROR })
  })

  it('does not count listing the routines toward the limit', async () => {
    const routines = makeRoutines()
    const tools = buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines })

    for (let index = 0; index < 6; index += 1) {
      await toolNamed(tools, 'list_bot_routines').execute({ botId: 5 })
    }
    const run = await execute(toolNamed(tools, 'run_bot_routine'), { botId: 5, routineId: 31 })

    expect(routines.list).toHaveBeenCalledTimes(6)
    expect(run).toEqual({ bot: 'Legal', routine: 'Disputes sweep', started: true })
  })

  it('starts each turn or run from zero', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'ok' })
    const [first] = buildBotRequestTools({ bots: BOTS, ask })
    for (let index = 0; index < 5; index += 1) {
      await first.execute({ botId: 6, message: `Check alert ${index}.` })
    }

    const [next] = buildBotRequestTools({ bots: BOTS, ask })

    expect(await execute(next, { botId: 6, message: 'Check again.' })).toEqual({ bot: 'Ops', answer: 'ok' })
  })
})

describe('ask_bot', () => {
  it('sends the trimmed request to the bot and returns its answer', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'Reply drafted for dispute 4821.' })
    const [tool] = buildBotRequestTools({ bots: BOTS, ask })

    const result = await execute(tool, { botId: 5, message: '  Draft a reply to dispute 4821.  ' })

    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenCalledWith({ botId: 5, message: 'Draft a reply to dispute 4821.' })
    expect(result).toEqual({ bot: 'Legal', answer: 'Reply drafted for dispute 4821.' })
  })

  it('refuses a bot that is not in the list and names the ones it can ask', async () => {
    const ask = vi.fn()
    const [tool] = buildBotRequestTools({ bots: BOTS, ask })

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
    const [tool] = buildBotRequestTools({ bots: BOTS, ask })

    expect(await execute(tool, { botId: 5, message })).toEqual({ error })
    expect(ask).not.toHaveBeenCalled()
  })

  it('stops after five requests in the same run', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'ok' })
    const [tool] = buildBotRequestTools({ bots: BOTS, ask })

    for (let index = 0; index < 5; index += 1) {
      await tool.execute({ botId: 6, message: `Check alert ${index}.` })
    }
    const result = await execute(tool, { botId: 6, message: 'Check one more alert.' })

    expect(ask).toHaveBeenCalledTimes(5)
    expect(result).toEqual({ error: LIMIT_ERROR })
  })

  it('tells the model the bot failed, without asking it to try again', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ask = vi.fn().mockRejectedValue(new Error('model overloaded'))
    const [tool] = buildBotRequestTools({ bots: BOTS, ask })

    const result = await execute(tool, { botId: 5, message: 'Draft a reply.' })

    expect(result).toEqual({ error: 'Legal could not handle the request. Do not send it again in this run.' })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[bots] Failed to run a request for bot 5:', expect.any(Error))
    consoleError.mockRestore()
  })
})

describe('list_bot_routines', () => {
  it('lists the routines of the bot from the list, by the id of that bot', async () => {
    const routines = makeRoutines()
    const summary = { id: 31, title: 'Disputes sweep', schedule: 'daily', paused: true, running: false }
    routines.list.mockResolvedValue([summary])
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'list_bot_routines')

    const result = await execute(tool, { botId: 5 })

    expect(routines.list).toHaveBeenCalledTimes(1)
    expect(routines.list).toHaveBeenCalledWith(5)
    expect(result).toEqual({ bot: 'Legal', routines: [summary] })
  })

  it('refuses a bot that is not one of the other bots of the user', async () => {
    const routines = makeRoutines()
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'list_bot_routines')

    const result = await execute(tool, { botId: 4 })

    expect(result.error).toBe(
      'No bot with id 4 can take a request. The bots you can ask are: Legal (id 5), Ops (id 6).'
    )
    expect(routines.list).not.toHaveBeenCalled()
  })

  it('tells the model when the routines cannot be listed', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const routines = makeRoutines()
    routines.list.mockRejectedValue(new Error('db down'))
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'list_bot_routines')

    const result = await execute(tool, { botId: 5 })

    expect(result).toEqual({ error: 'The routines of Legal could not be listed.' })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[bots] Failed to list the routines of bot 5:', expect.any(Error))
    consoleError.mockRestore()
  })
})

describe('run_bot_routine', () => {
  it('starts the routine of the bot from the list and returns at once', async () => {
    const routines = makeRoutines()
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'run_bot_routine')

    const result = await execute(tool, { botId: 5, routineId: 31 })

    expect(routines.launch).toHaveBeenCalledTimes(1)
    expect(routines.launch).toHaveBeenCalledWith({ botId: 5, routineId: 31 })
    expect(result).toEqual({ bot: 'Legal', routine: 'Disputes sweep', started: true })
  })

  it('refuses a bot that is not one of the other bots of the user', async () => {
    const routines = makeRoutines()
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'run_bot_routine')

    const result = await execute(tool, { botId: 4, routineId: 31 })

    expect(result.error).toBe(
      'No bot with id 4 can take a request. The bots you can ask are: Legal (id 5), Ops (id 6).'
    )
    expect(routines.launch).not.toHaveBeenCalled()
  })

  it.each([
    [
      'a routine the bot does not have',
      { routine: null, refusal: 'not_found' },
      'Legal has no routine with id 31. Call list_bot_routines to see its routines.',
    ],
    [
      'a routine that is already running',
      { routine: DISPUTES, refusal: 'running' },
      'The routine "Disputes sweep" of Legal is already running, so it was not started again. Its report will be in the chat of Legal.',
    ],
    [
      'any routine while the model of the bots is not configured',
      { routine: DISPUTES, refusal: 'not_configured' },
      'No routine can run because the model of the bots is not configured. Tell the user to ask an admin to set it up in /admin (LLM section).',
    ],
  ])('tells the model it did not start %s', async (_label, launched, error) => {
    const routines = makeRoutines()
    routines.launch.mockResolvedValue(launched)
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'run_bot_routine')

    expect(await execute(tool, { botId: 5, routineId: 31 })).toEqual({ error })
  })

  it('tells the model the routine could not be started, without asking it to try again', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const routines = makeRoutines()
    routines.launch.mockRejectedValue(new Error('db down'))
    const tool = toolNamed(buildBotRequestTools({ bots: BOTS, ask: vi.fn(), routines }), 'run_bot_routine')

    const result = await execute(tool, { botId: 5, routineId: 31 })

    expect(result).toEqual({ error: 'The routine could not be started. Do not try it again in this run.' })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[bots] Failed to start routine 31 of bot 5:', expect.any(Error))
    consoleError.mockRestore()
  })
})
