import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  run: vi.fn(),
  withTrace: vi.fn((_name, runAgent) => runAgent()),
}))
vi.mock('../config.js', () => ({ default: { agent: { maxIterations: 7 }, schedules: { maxTurns: 42 } } }))
vi.mock('../llm/model.js', () => ({ resolveModelForAgent: vi.fn() }))
vi.mock('../agent/assistant.js', () => ({ createAgent: vi.fn() }))
vi.mock('../db/users.js', () => ({ getCustomInstructions: vi.fn() }))
vi.mock('../db/agent-runs.js', () => ({ recordAgentRun: vi.fn() }))
vi.mock('../db/legal-cases.js', () => ({ deleteLegalCases: vi.fn() }))
vi.mock('../push/notify.js', async importOriginal => ({ ...(await importOriginal()), notifyUser: vi.fn() }))
vi.mock('./input-items.js', () => ({ collectInputItems: vi.fn(), hasInputToReport: vi.fn() }))
vi.mock('./input-run.js', () => ({ runInputItems: vi.fn() }))

const { run } = await import('@openai/agents')
const { resolveModelForAgent } = await import('../llm/model.js')
const { createAgent } = await import('../agent/assistant.js')
const { getCustomInstructions } = await import('../db/users.js')
const { recordAgentRun } = await import('../db/agent-runs.js')
const { deleteLegalCases } = await import('../db/legal-cases.js')
const { conversationTarget, notifyUser } = await import('../push/notify.js')
const { collectInputItems, hasInputToReport } = await import('./input-items.js')
const { runInputItems } = await import('./input-run.js')
const { runSchedule } = await import('./runner.js')

const SCHEDULE = {
  id: 3,
  userId: 7,
  question: 'Failed payments in the last 24h',
  sources: ['yolo'],
  profile: 'support',
  timezone: 'Europe/Madrid',
}

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111'

function makeStore() {
  return {
    createScheduled: vi.fn().mockResolvedValue({ conversationId: CONVERSATION_ID, session: { id: 'session' } }),
    saveTurn: vi.fn().mockResolvedValue(undefined),
    deleteWeb: vi.fn().mockResolvedValue(true),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  createAgent.mockResolvedValue({ name: 'agent', clone: vi.fn() })
  resolveModelForAgent.mockResolvedValue({ finalAnswerModelSettings: { toolChoice: 'none' } })
  getCustomInstructions.mockResolvedValue('Be brief.')
  run.mockResolvedValue({ finalOutput: 'Two payments failed.', lastResponseId: 'resp_1', newItems: [] })
  notifyUser.mockResolvedValue(1)
})

describe('runSchedule', () => {
  it('stores the question and the answer in a conversation of its own', async () => {
    const store = makeStore()

    const result = await runSchedule(SCHEDULE, store)

    expect(result).toEqual({ conversationId: CONVERSATION_ID })
    expect(store.createScheduled).toHaveBeenCalledWith(7, 3)
    expect(store.saveTurn).toHaveBeenCalledWith(CONVERSATION_ID, {
      lastResponseId: 'resp_1',
      channel: 'bots',
      session: { id: 'session' },
      uiMessages: [
        { role: 'user', parts: [{ type: 'text', content: 'Failed payments in the last 24h' }] },
        { role: 'assistant', parts: [{ type: 'text', content: 'Two payments failed.' }] },
      ],
    })
  })

  it('notifies the owner with the answer, without its sources footer, and a link to the conversation', async () => {
    run.mockResolvedValue({
      finalOutput: 'Two payments failed.',
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'search_notion_pages', arguments: '{}' } }],
    })

    await runSchedule(SCHEDULE, makeStore())

    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Scheduled question',
      body: 'Two payments failed.',
      url: `/chat?conversation=${CONVERSATION_ID}`,
      tag: `conversation-${CONVERSATION_ID}`,
    })
  })

  it('titles the notification with the schedule title when it has one', async () => {
    await runSchedule({ ...SCHEDULE, title: 'Daily payments check' }, makeStore())

    expect(notifyUser.mock.calls[0][1].title).toBe('Daily payments check')
  })

  it('keeps the guard results of the run after the answer', async () => {
    const legalCase = { id: 41, guard: 'Legal', source: 'zendesk', ticketId: '48213' }
    createAgent.mockImplementationOnce(async (_sources, _profile, { guardCases }) => {
      expect(guardCases.conversationId).toBe(CONVERSATION_ID)
      guardCases.onChecked({ kind: 'case', case: legalCase })
      return { name: 'agent', clone: vi.fn() }
    })
    const store = makeStore()

    await runSchedule(SCHEDULE, store)

    const [, { uiMessages }] = store.saveTurn.mock.calls[0]
    expect(uiMessages[1].parts).toEqual([
      { type: 'text', content: 'Two payments failed.' },
      { type: 'legal-run', cases: [legalCase] },
    ])
  })

  it('builds the agent with the sources, profile and custom instructions of the schedule', async () => {
    const store = makeStore()

    await runSchedule({ ...SCHEDULE, sources: ['reveni-io/soporti'], profile: 'tech' }, store)

    expect(createAgent).toHaveBeenCalledWith(['reveni-io/soporti'], 'tech', {
      customInstructions: 'Be brief.',
      userId: 7,
      onNestedToolCall: expect.any(Function),
      onNestedUsage: expect.any(Function),
      guardCases: { conversationId: expect.any(String), onChecked: expect.any(Function) },
      unattended: true,
      timezone: 'Europe/Madrid',
      channel: 'bots',
      askBot: null,
      handlingRequest: null,
      hasNoTools: false,
      keepsEveryRepo: false,
      botRoutines: null,
      gmailWrites: [],
      onBotSkill: expect.any(Function),
    })
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ name: 'agent' }), 'Failed payments in the last 24h', {
      maxTurns: 42,
      session: { id: 'session' },
      toolNotFoundBehavior: 'return_error_to_model',
      tracing: { includeTaskAndTurnSpans: false },
      errorHandlers: { maxTurns: expect.any(Function) },
    })
  })

  it('traces the run with the conversation, the owner and the question of the schedule', async () => {
    const { withTrace } = await import('@openai/agents')
    const store = makeStore()
    store.createScheduled.mockResolvedValue({ conversationId: 'scheduled-conversation', session: { id: 'session' } })

    await runSchedule({ ...SCHEDULE, userId: 7, question: 'Failed payments in the last 24h' }, store)

    expect(withTrace).toHaveBeenCalledTimes(1)
    expect(withTrace).toHaveBeenCalledWith('Agent workflow', expect.any(Function), {
      metadata: { sessionId: 'scheduled-conversation', userId: '7', question: 'Failed payments in the last 24h' },
    })
  })

  it('sends the question as the user turn and runs on the bots channel', async () => {
    const store = makeStore()

    await runSchedule(SCHEDULE, store)

    const [, input] = run.mock.calls[0]
    expect(input).toBe('Failed payments in the last 24h')
    expect(createAgent).toHaveBeenCalledWith(['yolo'], 'support', expect.objectContaining({ channel: 'bots' }))
    expect(store.saveTurn).toHaveBeenCalledWith(CONVERSATION_ID, expect.objectContaining({ channel: 'bots' }))
  })

  it('appends the consulted sources in yolo mode', async () => {
    const store = makeStore()
    run.mockResolvedValue({
      finalOutput: 'Two payments failed.',
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'search_notion_pages', arguments: '{}' } }],
    })

    await runSchedule(SCHEDULE, store)

    const [, turn] = store.saveTurn.mock.calls[0]
    expect(turn.uiMessages[1].parts[0].content).toBe('Two payments failed.\n\n---\n_Sources consulted: Notion_')
  })

  it('does not append the consulted sources when specific sources were selected', async () => {
    const store = makeStore()
    run.mockResolvedValue({
      finalOutput: 'Two payments failed.',
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'search_notion_pages', arguments: '{}' } }],
    })

    await runSchedule({ ...SCHEDULE, sources: ['integration:notion'] }, store)

    const [, turn] = store.saveTurn.mock.calls[0]
    expect(turn.uiMessages[1].parts[0].content).toBe('Two payments failed.')
  })

  it('runs without custom instructions when they cannot be loaded', async () => {
    const store = makeStore()
    getCustomInstructions.mockRejectedValue(new Error('db down'))

    await runSchedule(SCHEDULE, store)

    expect(createAgent).toHaveBeenCalledWith(['yolo'], 'support', {
      customInstructions: '',
      userId: 7,
      onNestedToolCall: expect.any(Function),
      onNestedUsage: expect.any(Function),
      guardCases: { conversationId: expect.any(String), onChecked: expect.any(Function) },
      unattended: true,
      timezone: 'Europe/Madrid',
      channel: 'bots',
      askBot: null,
      handlingRequest: null,
      hasNoTools: false,
      keepsEveryRepo: false,
      botRoutines: null,
      gmailWrites: [],
      onBotSkill: expect.any(Function),
    })
  })

  it('serializes an answer that is not a string', async () => {
    const store = makeStore()
    run.mockResolvedValue({ finalOutput: { failed: 2 } })

    await runSchedule(SCHEDULE, store)

    const [, turn] = store.saveTurn.mock.calls[0]
    expect(turn.uiMessages[1].parts[0].content).toBe('{"failed":2}')
  })

  it('reports the original failure even when the cleanup fails', async () => {
    const store = makeStore()
    store.deleteWeb.mockRejectedValue(new Error('db down'))
    run.mockRejectedValue(new Error('model unavailable'))

    await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('model unavailable')
  })

  it('deletes the conversation and throws when the answer is empty', async () => {
    const store = makeStore()
    run.mockResolvedValue({ finalOutput: '   ' })

    await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('empty answer')

    expect(store.saveTurn).not.toHaveBeenCalled()
    expect(store.deleteWeb).toHaveBeenCalledWith(CONVERSATION_ID, 7)
  })

  it('deletes the conversation and rethrows when the agent fails', async () => {
    const store = makeStore()
    run.mockRejectedValue(new Error('model unavailable'))

    await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('model unavailable')

    expect(store.deleteWeb).toHaveBeenCalledWith(CONVERSATION_ID, 7)
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('deletes the guard cases the failed run saved, so a retry does not leave them behind', async () => {
    const store = makeStore()
    store.saveTurn.mockRejectedValue(new Error('db down'))

    await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('db down')

    expect(deleteLegalCases).toHaveBeenCalledWith(CONVERSATION_ID)
    expect(store.deleteWeb).toHaveBeenCalledWith(CONVERSATION_ID, 7)
  })

  it('reports the original failure when the cases cannot be deleted', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    deleteLegalCases.mockRejectedValueOnce(new Error('cases locked'))
    run.mockRejectedValue(new Error('model unavailable'))

    await expect(runSchedule(SCHEDULE, makeStore())).rejects.toThrow('model unavailable')

    expect(spy).toHaveBeenCalledWith('[schedules] Failed to clean up a failed run:', 'cases locked')
    spy.mockRestore()
  })

  it('records the run with its usage and the tools it called', async () => {
    const store = makeStore()
    run.mockResolvedValue({
      finalOutput: 'Two payments failed.',
      state: { usage: { requests: 2, inputTokens: 900, outputTokens: 40 } },
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'query_database', arguments: '{}' } }],
    })

    await runSchedule(SCHEDULE, store)

    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'schedule',
      status: 'ok',
      subject: null,
      userId: 7,
      usage: { requests: 2, inputTokens: 900, outputTokens: 40, cachedInputTokens: 0, cacheWriteTokens: 0 },
      durationMs: expect.any(Number),
      tools: ['query_database'],
    })
  })

  it('records a failed run when the agent throws', async () => {
    const store = makeStore()
    run.mockRejectedValue(new Error('model unavailable'))

    await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('model unavailable')

    expect(recordAgentRun).toHaveBeenCalledWith({ channel: 'schedule', status: 'error', subject: null, userId: 7 })
  })

  it('records a failed run with the tokens it burnt when the assistant answers with nothing', async () => {
    const store = makeStore()
    run.mockResolvedValue({ finalOutput: '   ', state: { usage: { requests: 20, inputTokens: 400_000 } } })

    await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('empty answer')

    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'schedule',
      status: 'error',
      subject: null,
      userId: 7,
      usage: { requests: 20, inputTokens: 400_000, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0 },
      durationMs: expect.any(Number),
      tools: [],
    })
  })

  describe('at the turn limit', () => {
    async function runUntilTurnLimit(store, { wrapUpResult }) {
      const clonedAgent = { name: 'wrap-up-agent' }
      const agent = { name: 'agent', clone: vi.fn().mockReturnValue(clonedAgent) }
      createAgent.mockResolvedValue(agent)
      run.mockImplementation(async (target, input, options) => {
        if (target === clonedAgent) return wrapUpResult()
        const handled = await options.errorHandlers.maxTurns({ context: { id: 'ctx' }, runData: { history: ['h1'] } })
        return { ...handled, lastResponseId: 'resp_1' }
      })

      await runSchedule(SCHEDULE, store)

      return { agent, clonedAgent }
    }

    it('wraps up with a final report and saves it with a notice', async () => {
      const store = makeStore()

      const { agent, clonedAgent } = await runUntilTurnLimit(store, {
        wrapUpResult: () => ({ finalOutput: 'Handled 3 of 5.' }),
      })

      expect(agent.clone).toHaveBeenCalledWith({ modelSettings: { toolChoice: 'none' } })
      expect(run).toHaveBeenCalledWith(
        clonedAgent,
        ['h1', { role: 'user', content: expect.stringContaining('all 42 turns') }],
        {
          context: { id: 'ctx' },
          maxTurns: 1,
          toolNotFoundBehavior: 'return_error_to_model',
          tracing: { includeTaskAndTurnSpans: false },
        }
      )
      const [, turn] = store.saveTurn.mock.calls[0]
      expect(turn.lastResponseId).toBeNull()
      expect(turn.uiMessages[1].parts[0].content).toBe(
        'Handled 3 of 5.\n\n---\n_Stopped at the turn limit of 42 turns: some items may not have been handled._'
      )
      expect(store.deleteWeb).not.toHaveBeenCalled()
    })

    it('logs and lets the run fail when the wrap-up fails', async () => {
      const store = makeStore()
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const wrapUpError = new Error('model unavailable')
      const clonedAgent = { name: 'wrap-up-agent' }
      createAgent.mockResolvedValue({ name: 'agent', clone: vi.fn().mockReturnValue(clonedAgent) })
      run.mockImplementation(async (target, input, options) => {
        if (target === clonedAgent) throw wrapUpError
        const handled = await options.errorHandlers.maxTurns({ context: {}, runData: { history: [] } })
        if (handled === undefined) throw new Error('Max turns exceeded')
        return handled
      })

      await expect(runSchedule(SCHEDULE, store)).rejects.toThrow('Max turns exceeded')

      expect(errorSpy).toHaveBeenCalledWith('[schedules] Failed to wrap up at the turn limit:', wrapUpError)
      expect(store.deleteWeb).toHaveBeenCalledWith(CONVERSATION_ID, 7)
      errorSpy.mockRestore()
    })
  })
})

describe('runSchedule with an input', () => {
  const INPUT_SCHEDULE = {
    ...SCHEDULE,
    title: 'Legal notes',
    question: 'Leave an internal note with the next step.',
    sources: ['zendesk'],
    input: { source: 'zendesk', mode: 'each' },
  }
  const COLLECTED = { items: [{ key: 'zendesk:101:9' }, { key: 'zendesk:102:9' }], notices: [] }
  const AGENT_INPUT = [{ role: 'user', content: [{ type: 'input_text', text: 'The ticket' }] }]
  const OUTCOME = { report: '**2 tickets · 2 done**', summary: '2 tickets · 2 done', isNothingToDo: false }

  beforeEach(() => {
    collectInputItems.mockResolvedValue(COLLECTED)
    hasInputToReport.mockReturnValue(true)
    runInputItems.mockImplementation(async (_schedule, _collected, runAgent) => {
      await runAgent(AGENT_INPUT)
      return OUTCOME
    })
  })

  it('does nothing when the input has no new items', async () => {
    const empty = { items: [], notices: [], failedReads: 0 }
    collectInputItems.mockResolvedValue(empty)
    hasInputToReport.mockReturnValue(false)
    const store = makeStore()

    const result = await runSchedule(INPUT_SCHEDULE, store)

    expect(result).toEqual({ conversationId: null })
    expect(collectInputItems).toHaveBeenCalledWith(INPUT_SCHEDULE)
    expect(hasInputToReport).toHaveBeenCalledTimes(1)
    expect(hasInputToReport).toHaveBeenCalledWith(empty)
    expect(store.createScheduled).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('posts and notifies what could not be read, without the model, when no item could be read', async () => {
    const unread = { items: [], notices: ['2 tickets could not be read: the next run tries again.'], failedReads: 2 }
    collectInputItems.mockResolvedValue(unread)
    runInputItems.mockResolvedValue({
      report: '**2 tickets · could not be read**',
      summary: '2 tickets · could not be read',
      isNothingToDo: false,
    })
    const store = makeStore()

    const result = await runSchedule(INPUT_SCHEDULE, store)

    expect(result).toEqual({ conversationId: CONVERSATION_ID })
    expect(runInputItems).toHaveBeenCalledTimes(1)
    expect(runInputItems).toHaveBeenCalledWith(INPUT_SCHEDULE, unread, expect.any(Function))
    expect(run).not.toHaveBeenCalled()
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn.mock.calls[0][1].uiMessages[1].parts[0]).toEqual({
      type: 'text',
      content: '**2 tickets · could not be read**',
    })
    expect(store.saveTurn.mock.calls[0][1].unpersistedItems[0].content).toBe(
      'Leave an internal note with the next step.\n\n[This run could not read any new tickets from Zendesk.]'
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser.mock.calls[0][1].body).toBe('2 tickets · could not be read')
  })

  it('works through the items without the conversation session, so each run starts clean', async () => {
    const store = makeStore()

    await runSchedule(INPUT_SCHEDULE, store)

    expect(runInputItems).toHaveBeenCalledWith(INPUT_SCHEDULE, COLLECTED, expect.any(Function))
    expect(createAgent).toHaveBeenCalledWith(['zendesk'], 'support', expect.objectContaining({ userId: 7 }))
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][1]).toBe(AGENT_INPUT)
    expect(run.mock.calls[0][2].session).toBeUndefined()
  })

  it('saves the report in the conversation and keeps it in the session for follow-ups', async () => {
    const store = makeStore()

    const result = await runSchedule(INPUT_SCHEDULE, store)

    expect(result).toEqual({ conversationId: CONVERSATION_ID })
    expect(store.saveTurn).toHaveBeenCalledWith(CONVERSATION_ID, {
      lastResponseId: null,
      session: { id: 'session' },
      channel: 'bots',
      unpersistedItems: [
        {
          type: 'message',
          role: 'user',
          content: 'Leave an internal note with the next step.\n\n[This run worked on 2 new tickets from Zendesk.]',
        },
        {
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: '**2 tickets · 2 done**' }],
        },
      ],
      uiMessages: [
        { role: 'user', parts: [{ type: 'text', content: 'Leave an internal note with the next step.' }] },
        { role: 'assistant', parts: [{ type: 'text', content: '**2 tickets · 2 done**' }] },
      ],
    })
  })

  it('notifies the owner with the counts and a link to the conversation', async () => {
    await runSchedule(INPUT_SCHEDULE, makeStore())

    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Legal notes',
      body: '2 tickets · 2 done',
      ...conversationTarget(CONVERSATION_ID),
    })
  })

  it('deletes the conversation and rethrows when the items cannot be worked through', async () => {
    runInputItems.mockRejectedValue(new Error('No ticket could be processed.'))
    const store = makeStore()

    await expect(runSchedule(INPUT_SCHEDULE, store)).rejects.toThrow('No ticket could be processed.')
    expect(store.deleteWeb).toHaveBeenCalledWith(CONVERSATION_ID, 7)
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('fails before creating a conversation when the input cannot be read', async () => {
    collectInputItems.mockRejectedValue(new Error('Zendesk is not connected for this user.'))
    const store = makeStore()

    await expect(runSchedule(INPUT_SCHEDULE, store)).rejects.toThrow('Zendesk is not connected for this user.')
    expect(store.createScheduled).not.toHaveBeenCalled()
  })
})
