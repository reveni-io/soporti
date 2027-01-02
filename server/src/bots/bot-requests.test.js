import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../db/bots.js', () => ({ getBot: vi.fn(), incrementBotUnread: vi.fn() }))
vi.mock('../db/routines.js', () => ({ getRoutine: vi.fn(), updateRoutine: vi.fn() }))
vi.mock('../schedules/unattended-run.js', () => ({ loadCustomInstructions: vi.fn(), runUnattended: vi.fn() }))
vi.mock('../push/notify.js', async importOriginal => ({ ...(await importOriginal()), notifyUser: vi.fn() }))

const { getBot, incrementBotUnread } = await import('../db/bots.js')
const { loadCustomInstructions, runUnattended } = await import('../schedules/unattended-run.js')
const { notifyUser } = await import('../push/notify.js')
const { withConversationLock } = await import('../sessions/conversation-lock.js')
const { askBot, bindBotRequests } = await import('./bot-requests.js')

const NOW = new Date('2026-11-17T16:00:30Z')
const LEGAL = { id: 5, name: 'Legal', description: 'Answer the disputes.', profile: 'support' }
const TRIAGER = { id: 4, name: 'Ticket triager' }
const SESSION = { id: 'legal-session' }
const MESSAGE = 'Draft a reply to dispute 4821.'
const READ_ONLY_OUTPUT = 'text'
const REQUEST = { userId: 7, timezone: 'Europe/Madrid', from: TRIAGER, botId: 5, message: MESSAGE }
const OUTCOME = {
  answer: 'Reply drafted for dispute 4821.',
  text: 'Reply drafted for dispute 4821.\n\n---\n_Sources consulted: Gmail_',
  wrappedUp: false,
  botSkills: [],
}

const ROUTINE = {
  id: 9,
  title: 'Dispute digest',
  instruction: 'List the open disputes.',
  frequency: 'weekdays',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  paused: true,
}

function makeStore() {
  return {
    resolveBot: vi.fn().mockResolvedValue({ conversationId: 'legal-conversation', session: SESSION }),
    saveTurn: vi.fn().mockResolvedValue(undefined),
  }
}

function changeRoutineDuringRun(changes, outcome = OUTCOME) {
  runUnattended.mockImplementation(async task => {
    for (const change of changes) task.handlingRequest.onRoutineChanged(change)
    if (outcome instanceof Error) throw outcome

    return outcome
  })
}

function savedMessages(store) {
  return store.saveTurn.mock.calls.map(([, turn]) => turn.uiMessages[0].parts)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  getBot.mockResolvedValue(LEGAL)
  incrementBotUnread.mockResolvedValue(undefined)
  loadCustomInstructions.mockResolvedValue('Be brief.')
  notifyUser.mockResolvedValue(1)
  runUnattended.mockResolvedValue(OUTCOME)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('askBot', () => {
  it('runs the bot like a routine, with the request as its turn, and returns its answer', async () => {
    const store = makeStore()

    const result = await askBot(REQUEST, store)

    expect(result).toEqual({ answer: 'Reply drafted for dispute 4821.' })
    expect(getBot).toHaveBeenCalledWith(5, 7)
    expect(store.resolveBot).toHaveBeenCalledWith(5, 7)
    expect(runUnattended).toHaveBeenCalledTimes(1)
    const [task, options] = runUnattended.mock.calls[0]
    expect(task).toMatchObject({
      sources: ['yolo'],
      profile: 'support',
      userId: 7,
      timezone: 'Europe/Madrid',
      bot: { id: 5, name: 'Legal', description: 'Answer the disputes.' },
      customInstructions: 'Be brief.',
      question: MESSAGE,
      handlingRequest: { onRoutineChanged: expect.any(Function) },
      readOnlyOutputType: null,
    })
    expect(task.askBot).toBeUndefined()
    expect(task.botRoutines).toBeUndefined()
    expect(task.input).toContain('## Request from Ticket triager')
    expect(task.input).toContain("Ticket triager, another of the user's bots, sends you this request.")
    expect(task.input).toContain(`<request>\n${MESSAGE}\n</request>`)
    expect(options).toEqual({ conversationId: 'legal-conversation' })
  })

  it('runs the bot without write tools, memory writes or routine changes when the request comes from a flow', async () => {
    await askBot({ ...REQUEST, isReadOnly: true, canWriteMemory: true }, makeStore())

    expect(runUnattended).toHaveBeenCalledTimes(1)
    expect(runUnattended.mock.calls[0][0]).toMatchObject({
      handlingRequest: null,
      readOnlyOutputType: READ_ONLY_OUTPUT,
      canWriteMemory: false,
    })
  })

  it('leaves the chat of the bot as it was when asked to keep no record', async () => {
    const store = makeStore()

    const result = await askBot({ ...REQUEST, isReadOnly: true, isRecorded: false }, store)

    expect(runUnattended).toHaveBeenCalledTimes(1)
    expect(runUnattended.mock.calls[0][0]).toMatchObject({
      readOnlyOutputType: READ_ONLY_OUTPUT,
      canWriteMemory: false,
    })
    expect(result.answer).toBe(OUTCOME.answer)

    await new Promise(resolve => setTimeout(resolve, 0))

    expect(store.saveTurn).not.toHaveBeenCalled()
    expect(incrementBotUnread).not.toHaveBeenCalled()
  })

  it('keeps the request and its answer in the chat of the bot as unread, without a push', async () => {
    const store = makeStore()

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(incrementBotUnread).toHaveBeenCalledTimes(1))
    expect(incrementBotUnread).toHaveBeenCalledWith(5)
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn).toHaveBeenCalledWith('legal-conversation', {
      lastResponseId: null,
      session: SESSION,
      channel: 'bots',
      unpersistedItems: [
        {
          type: 'message',
          role: 'user',
          content: `[Request from Ticket triager at Tuesday 2026-11-17 at 17:00 (Europe/Madrid): ${MESSAGE}]`,
        },
        {
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: 'Reply drafted for dispute 4821.' }],
        },
      ],
      uiMessages: [
        {
          role: 'assistant',
          parts: [
            { type: 'bot_request', fromBotId: 4, fromName: 'Ticket triager', message: MESSAGE },
            { type: 'text', content: OUTCOME.text },
          ],
        },
      ],
    })
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('labels the answer kept in the chat of the bot with the skills it used', async () => {
    const used = { type: 'bot_skill', name: 'dispute-reply', action: 'used' }
    runUnattended.mockResolvedValue({ ...OUTCOME, botSkills: [used] })
    const store = makeStore()

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(store.saveTurn).toHaveBeenCalledTimes(1))
    expect(savedMessages(store)).toEqual([
      [
        { type: 'bot_request', fromBotId: 4, fromName: 'Ticket triager', message: MESSAGE },
        used,
        { type: 'text', content: OUTCOME.text },
      ],
    ])
  })

  it('names Soporti as the sender of a request from the normal chat', async () => {
    const store = makeStore()

    await askBot({ ...REQUEST, from: null, timezone: null }, store)

    expect(runUnattended.mock.calls[0][0].input).toContain('The user, from their chat with Soporti, sends you')
    await vi.waitFor(() => expect(store.saveTurn).toHaveBeenCalledTimes(1))
    expect(savedMessages(store)[0][0]).toEqual({
      type: 'bot_request',
      fromBotId: null,
      fromName: 'Soporti',
      message: MESSAGE,
    })
    expect(store.saveTurn.mock.calls[0][1].unpersistedItems[0].content).toBe(
      `[Request from Soporti at Tuesday 2026-11-17 at 16:00 (UTC): ${MESSAGE}]`
    )
  })

  it('answers the sender while the chat of the bot is busy and records the request once it is free', async () => {
    const store = makeStore()
    let releaseChat
    const busyChat = withConversationLock('legal-conversation', () => {
      return new Promise(resolve => {
        releaseChat = resolve
      })
    })

    const result = await askBot(REQUEST, store)

    expect(result.answer).toBe('Reply drafted for dispute 4821.')
    expect(store.saveTurn).not.toHaveBeenCalled()

    releaseChat()
    await busyChat
    await vi.waitFor(() => expect(store.saveTurn).toHaveBeenCalledTimes(1))
  })

  it('records the failure in the chat of the bot and passes the error on', async () => {
    const store = makeStore()
    runUnattended.mockRejectedValue(new Error('model overloaded'))

    await expect(askBot(REQUEST, store)).rejects.toThrow('model overloaded')

    await vi.waitFor(() => expect(incrementBotUnread).toHaveBeenCalledTimes(1))
    expect(store.saveTurn.mock.calls[0][1].unpersistedItems).toEqual([])
    expect(savedMessages(store)).toEqual([
      [
        { type: 'bot_request', fromBotId: 4, fromName: 'Ticket triager', message: MESSAGE },
        { type: 'error', content: 'I could not handle this request.' },
      ],
    ])
  })

  it('fails without running anything when the bot is not one of the user', async () => {
    const store = makeStore()
    getBot.mockResolvedValue(null)

    await expect(askBot(REQUEST, store)).rejects.toThrow('Bot 5 was not found.')

    expect(runUnattended).not.toHaveBeenCalled()
    expect(store.resolveBot).not.toHaveBeenCalled()
  })

  it('announces each routine change after the answer, as unread and with a push', async () => {
    const store = makeStore()
    changeRoutineDuringRun([{ before: ROUTINE, after: { ...ROUTINE, hour: 9, paused: false } }])

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(notifyUser).toHaveBeenCalledTimes(1))
    expect(savedMessages(store)[1]).toEqual([
      { type: 'routine', routineId: 9, title: 'Dispute digest' },
      {
        type: 'text',
        content:
          'Ticket triager asked me to change this routine.\n\n- **Schedule:** every weekday at 17:00 (Europe/Madrid) → every weekday at 09:00 (Europe/Madrid)\n- **Status:** paused → active',
      },
    ])
    expect(store.saveTurn.mock.calls[1][1].unpersistedItems).toEqual([])
    expect(incrementBotUnread).toHaveBeenCalledTimes(2)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Legal',
      body: 'Ticket triager changed the routine "Dispute digest".',
      url: '/bots/5',
      tag: 'bot-5',
    })
  })

  it('shows the instruction before and after when the request rewrote it', async () => {
    const store = makeStore()
    const after = { ...ROUTINE, title: 'Disputes', instruction: 'List the open disputes.\nFlag the urgent ones.' }
    changeRoutineDuringRun([{ before: ROUTINE, after }])

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(store.saveTurn).toHaveBeenCalledTimes(2))
    expect(savedMessages(store)[1][1].content).toBe(
      'Ticket triager asked me to change this routine.\n\n- **Title:** Dispute digest → Disputes\n\n**Instruction before:**\n\n> List the open disputes.\n\n**Instruction now:**\n\n> List the open disputes.\n> Flag the urgent ones.'
    )
  })

  it('announces nothing for an update that changed nothing', async () => {
    const store = makeStore()
    changeRoutineDuringRun([{ before: ROUTINE, after: { ...ROUTINE } }])

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(incrementBotUnread).toHaveBeenCalledTimes(1))
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('still announces the routine changes of a request that failed', async () => {
    const store = makeStore()
    changeRoutineDuringRun([{ before: ROUTINE, after: { ...ROUTINE, paused: false } }], new Error('turn limit'))

    await expect(askBot(REQUEST, store)).rejects.toThrow('turn limit')

    await vi.waitFor(() => expect(notifyUser).toHaveBeenCalledTimes(1))
    expect(savedMessages(store).map(parts => parts[0].type)).toEqual(['bot_request', 'routine'])
  })

  it('still announces a routine change and pushes it when the request could not be kept in the chat', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = makeStore()
    store.saveTurn.mockRejectedValueOnce(new Error('db down'))
    changeRoutineDuringRun([{ before: ROUTINE, after: { ...ROUTINE, paused: false } }])

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(notifyUser).toHaveBeenCalledTimes(1))
    expect(store.saveTurn).toHaveBeenCalledTimes(2)
    expect(savedMessages(store)[1][0]).toEqual({ type: 'routine', routineId: 9, title: 'Dispute digest' })
    expect(incrementBotUnread).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '[bots] Failed to record a request in the chat of bot 5:',
      expect.any(Error)
    )
    consoleError.mockRestore()
  })

  it('still pushes a routine change when its notice could not be kept in the chat', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = makeStore()
    store.saveTurn.mockRejectedValue(new Error('db down'))
    changeRoutineDuringRun([{ before: ROUTINE, after: { ...ROUTINE, paused: false } }])

    await askBot(REQUEST, store)

    await vi.waitFor(() => expect(notifyUser).toHaveBeenCalledTimes(1))
    expect(notifyUser).toHaveBeenCalledWith(7, expect.objectContaining({ title: 'Legal' }))
    expect(incrementBotUnread).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith(
      '[bots] Failed to announce a routine change in the chat of bot 5:',
      expect.any(Error)
    )
    consoleError.mockRestore()
  })

  it('logs when the request cannot be kept in the chat of the bot', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = makeStore()
    store.saveTurn.mockRejectedValue(new Error('db down'))

    await askBot(REQUEST, store)

    await vi.waitFor(() =>
      expect(consoleError).toHaveBeenCalledWith(
        '[bots] Failed to record a request in the chat of bot 5:',
        expect.any(Error)
      )
    )
    consoleError.mockRestore()
  })
})

describe('bindBotRequests', () => {
  it('sends requests as the given sender, for the given user and time zone', async () => {
    const store = makeStore()
    const ask = bindBotRequests(store, { userId: 7, timezone: 'Europe/Madrid', from: TRIAGER })

    const result = await ask({ botId: 5, message: MESSAGE })

    expect(result).toEqual({ answer: 'Reply drafted for dispute 4821.' })
    expect(getBot).toHaveBeenCalledWith(5, 7)
    expect(runUnattended.mock.calls[0][0]).toMatchObject({ timezone: 'Europe/Madrid', question: MESSAGE })
    expect(runUnattended.mock.calls[0][0].input).toContain('## Request from Ticket triager')
  })
})
