import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('drizzle-orm', () => ({
  eq: (col, val) => ({ kind: 'eq', col, val }),
  and: (...conds) => ({ kind: 'and', conds }),
  asc: col => ({ dir: 'asc', col }),
  desc: col => ({ dir: 'desc', col }),
  sql: (strings, ...values) => ({ kind: 'sql', strings, values }),
}))

vi.mock('../db/index.js', () => ({ getDb: vi.fn(() => null) }))

vi.mock('../llm/settings.js', () => ({
  getAnthropicApiKey: vi.fn(async () => 'sk-ant-test'),
  getAnthropicModel: vi.fn(async () => 'claude-haiku-5-5'),
}))

import { z } from 'zod'
import { Agent, protocol, run, tool } from '@openai/agents'
import * as anthropic from '../llm/anthropic.js'
import { conversationItems } from '../db/schema.js'
import { buildBotTurnItems } from '../bots/bot-chat.js'
import { PostgresSession } from './postgres-session.js'

function hasReplayableOnlyPredicate(pred) {
  if (!pred) return false
  if (pred.kind === 'sql') return true
  if (pred.kind === 'and') return pred.conds.some(hasReplayableOnlyPredicate)
  return false
}

function anthropicStream(blocks, stopReason) {
  const events = [
    {
      type: 'message_start',
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [],
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    ...blocks.flatMap((block, index) => [
      { type: 'content_block_start', index, content_block: { ...block.start } },
      { type: 'content_block_delta', index, delta: block.delta },
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: stopReason }, usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ]
  const body = events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')

  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function thinkingBlock(signature) {
  return { start: { type: 'thinking', thinking: '' }, delta: { type: 'signature_delta', signature } }
}

function textBlock(text) {
  return { start: { type: 'text', text: '' }, delta: { type: 'text_delta', text } }
}

function queryBlock(sql) {
  return {
    start: { type: 'tool_use', id: `toolu_${sql}`, name: 'query_database', input: {} },
    delta: { type: 'input_json_delta', partial_json: `{"sql":"${sql}"}` },
  }
}

async function runToEnd(agent, input, session) {
  const result = await run(agent, input, { stream: true, session })
  for await (const _event of result) continue
  await result.completed
}

function makeFakeDb() {
  let rows = []
  let nextId = 1

  function makeSelect() {
    const state = { limit: null, order: null, pred: null }
    const q = {
      from: () => q,
      where: pred => {
        state.pred = pred
        return q
      },
      orderBy: o => {
        state.order = o
        return q
      },
      limit: n => {
        state.limit = n
        return q
      },
      then: (resolve, reject) => {
        let result = [...rows]
        if (hasReplayableOnlyPredicate(state.pred)) {
          result = result.filter(r => r.item?.type !== 'reasoning')
        }
        result.sort((a, b) => (state.order?.dir === 'desc' ? b.seq - a.seq : a.seq - b.seq))
        if (state.limit != null) result = result.slice(0, state.limit)
        return Promise.resolve(result).then(resolve, reject)
      },
    }
    return q
  }

  return {
    _rows: () => rows,
    select: () => makeSelect(),
    insert: () => ({
      values: vals => {
        const arr = Array.isArray(vals) ? vals : [vals]
        arr.forEach(v => rows.push({ id: nextId++, ...v, item: JSON.parse(JSON.stringify(v.item)) }))
        return Promise.resolve()
      },
    }),
    delete: () => ({
      where: pred => {
        if (pred?.col === conversationItems.id) {
          rows = rows.filter(r => r.id !== pred.val)
        } else {
          rows = []
        }
        return Promise.resolve()
      },
    }),
  }
}

describe('PostgresSession', () => {
  let db
  let session

  beforeEach(() => {
    db = makeFakeDb()
    session = new PostgresSession('conv-1', db)
  })

  it('getSessionId returns the conversation id', async () => {
    expect(await session.getSessionId()).toBe('conv-1')
  })

  it('addItems assigns increasing seq and getItems returns chronological order', async () => {
    await session.addItems([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
    ])
    await session.addItems([{ role: 'user', content: 'c' }])

    const items = await session.getItems()
    expect(items).toEqual([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
      { role: 'user', content: 'c' },
    ])
    expect(db._rows().map(r => r.seq)).toEqual([1, 2, 3])
  })

  it('addItems is a no-op for empty input', async () => {
    await session.addItems([])
    expect(db._rows()).toHaveLength(0)
  })

  it('getItems with a limit returns the most recent items in chronological order', async () => {
    await session.addItems([{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }])
    const items = await session.getItems(2)
    expect(items).toEqual([{ n: 3 }, { n: 4 }])
  })

  it('getItems drops reasoning items but keeps messages and tool items', async () => {
    await session.addItems([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'reasoning', id: 'rs_1', content: 'thinking' },
      { type: 'function_call', call_id: 'c1', name: 'search', arguments: '{}' },
      { type: 'function_call_output', call_id: 'c1', output: 'result' },
      { type: 'message', role: 'assistant', content: 'b' },
    ])

    const items = await session.getItems()
    expect(items).toEqual([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'function_call', call_id: 'c1', name: 'search', arguments: '{}' },
      { type: 'function_call_output', call_id: 'c1', output: 'result' },
      { type: 'message', role: 'assistant', content: 'b' },
    ])
    expect(db._rows()).toHaveLength(5)
  })

  it('replays signed thinking without its id when the provider replays reasoning, and stores it untouched', async () => {
    const replaying = new PostgresSession('conv-1', db, { replaysReasoning: true })
    const thinking = {
      type: 'reasoning',
      id: 'run-a:0',
      content: [{ type: 'input_text', text: '' }],
      providerData: { model: 'anthropic.messages:claude-haiku-5-5', anthropic: { signature: 'sig-1' } },
    }
    await replaying.addItems([
      { type: 'message', role: 'user', content: 'a' },
      thinking,
      { type: 'message', role: 'assistant', content: 'b' },
    ])

    const { id: _id, ...replayed } = thinking
    expect(await replaying.getItems()).toEqual([
      { type: 'message', role: 'user', content: 'a' },
      replayed,
      { type: 'message', role: 'assistant', content: 'b' },
    ])
    expect(await replaying.getItems(2)).toEqual([replayed, { type: 'message', role: 'assistant', content: 'b' }])
    expect(db._rows()[1].item).toEqual(thinking)
  })

  it('starts a follow-up message with the exact anthropic request the previous one ended on, thinking included', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(anthropicStream([thinkingBlock('sig-1'), queryBlock('a')], 'tool_use'))
      .mockResolvedValueOnce(anthropicStream([thinkingBlock('sig-2'), textBlock('Two rows.')], 'end_turn'))
      .mockResolvedValueOnce(anthropicStream([thinkingBlock('sig-3'), textBlock('Still two.')], 'end_turn'))
    vi.stubGlobal('fetch', fetch)
    const queryDatabase = tool({
      name: 'query_database',
      description: 'Runs a query.',
      parameters: z.object({ sql: z.string() }),
      execute: async ({ sql }) => `rows for ${sql}`,
    })
    const { model } = await anthropic.buildModel()
    const modelSettings = anthropic.modelSettings('claude-haiku-5-5', { effort: 'low' })
    const agent = new Agent({ name: 'Soporti', model, modelSettings, tools: [queryDatabase] })
    const replaying = new PostgresSession('conv-1', db, { replaysReasoning: anthropic.replaysReasoning })

    await runToEnd(agent, 'How many rows?', replaying)
    await runToEnd(agent, 'And now?', replaying)
    vi.unstubAllGlobals()

    expect(fetch).toHaveBeenCalledTimes(3)
    const [, lastOfFirst, firstOfFollowUp] = fetch.mock.calls.map(([, init]) => JSON.parse(init.body).messages)
    expect(firstOfFollowUp.slice(0, lastOfFirst.length)).toEqual(lastOfFirst)
    const signatures = firstOfFollowUp
      .filter(message => message.role === 'assistant')
      .map(message => message.content.filter(block => block.type === 'thinking').map(block => block.signature))
    expect(signatures).toEqual([['sig-1'], ['sig-2']])
  })

  it('leaves out reasoning with no text to replay, which the model adapter cannot send back', async () => {
    const replaying = new PostgresSession('conv-1', db, { replaysReasoning: true })
    await replaying.addItems([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'reasoning', id: 'rs_1', content: [], providerData: { encrypted_content: 'opaque' } },
      { type: 'reasoning', id: 'rs_2' },
      { type: 'message', role: 'assistant', content: 'b' },
    ])

    expect(await replaying.getItems()).toEqual([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'message', role: 'assistant', content: 'b' },
    ])
  })

  it('getItems(limit) excludes reasoning rows before applying the limit', async () => {
    await session.addItems([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'reasoning', id: 'rs_1', content: 'thinking' },
      { type: 'message', role: 'assistant', content: 'b' },
    ])
    const items = await session.getItems(2)
    expect(items).toEqual([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'message', role: 'assistant', content: 'b' },
    ])
  })

  it('getItems strips stale provider ids from assistant messages', async () => {
    await session.addItems([
      { type: 'message', role: 'assistant', id: 'msg_1', providerData: { foo: 'bar' }, content: 'hi' },
    ])
    const items = await session.getItems()
    expect(items).toEqual([{ type: 'message', role: 'assistant', content: 'hi' }])
    expect(db._rows()[0].item).toEqual({
      type: 'message',
      role: 'assistant',
      id: 'msg_1',
      providerData: { foo: 'bar' },
      content: 'hi',
    })
  })

  it('getItems strips ids from function_call items (compaction writes bypass SDK normalization)', async () => {
    await session.addItems([{ type: 'function_call', id: 'fc_1', call_id: 'c1', name: 'search', arguments: '{}' }])
    const items = await session.getItems()
    expect(items).toEqual([{ type: 'function_call', call_id: 'c1', name: 'search', arguments: '{}' }])
  })

  it('getItems strips ids from function_call_result items so another provider can replay them', async () => {
    await session.addItems([{ type: 'function_call_result', id: 'fcr_1', call_id: 'c1', output: 'result' }])
    const items = await session.getItems()
    expect(items).toEqual([{ type: 'function_call_result', call_id: 'c1', output: 'result' }])
  })

  it('getItems leaves user messages and items without provider ids untouched', async () => {
    await session.addItems([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'message', role: 'assistant', content: 'no id' },
      { type: 'function_call_output', call_id: 'c1', output: 'result' },
    ])
    const items = await session.getItems()
    expect(items).toEqual([
      { type: 'message', role: 'user', content: 'a' },
      { type: 'message', role: 'assistant', content: 'no id' },
      { type: 'function_call_output', call_id: 'c1', output: 'result' },
    ])
  })

  it('replays the items a bot greeting or routine stores as valid agent input, after the turns around them', async () => {
    const routineItems = JSON.parse(JSON.stringify(buildBotTurnItems('[Routine "Triage" ran.]', 'Three new tickets.')))
    await session.addItems([{ type: 'message', role: 'user', content: 'hi' }])
    await session.addItems(routineItems)
    await session.addItems([{ type: 'message', role: 'user', content: 'which ones?' }])

    const items = await session.getItems()

    expect(items).toEqual([
      { type: 'message', role: 'user', content: 'hi' },
      ...routineItems,
      { type: 'message', role: 'user', content: 'which ones?' },
    ])
    expect(protocol.UserMessageItem.parse(items[1])).toEqual(items[1])
    expect(protocol.AssistantMessageItem.parse(items[2])).toEqual(items[2])
    expect(items[2].content).toEqual([{ type: 'output_text', text: 'Three new tickets.' }])
  })

  it('replays only the recent turns that fit the budget when it has one', async () => {
    const bounded = new PostgresSession('conv-1', db, { maxReplayChars: 120 })
    const oldTurn = [
      { type: 'message', role: 'user', content: 'old question' },
      { type: 'message', role: 'assistant', content: 'o'.repeat(200) },
    ]
    const newTurn = [
      { type: 'message', role: 'user', content: 'new question' },
      { type: 'message', role: 'assistant', content: 'new answer' },
    ]
    await bounded.addItems([...oldTurn, ...newTurn])

    expect(await bounded.getItems()).toEqual(newTurn)
    expect(await session.getItems()).toEqual([...oldTurn, ...newTurn])
    expect(db._rows()).toHaveLength(4)
  })

  it('keeps the explicit limit behaviour of a bounded session', async () => {
    const bounded = new PostgresSession('conv-1', db, { maxReplayChars: 10 })
    await bounded.addItems([{ n: 1 }, { n: 2 }, { n: 3 }])

    expect(await bounded.getItems(2)).toEqual([{ n: 2 }, { n: 3 }])
  })

  it('popItem removes and returns the most recent item', async () => {
    await session.addItems([{ n: 1 }, { n: 2 }])
    const popped = await session.popItem()
    expect(popped).toEqual({ n: 2 })
    expect(await session.getItems()).toEqual([{ n: 1 }])
  })

  it('popItem returns undefined on an empty session', async () => {
    expect(await session.popItem()).toBeUndefined()
  })

  it('clearSession removes all items', async () => {
    await session.addItems([{ n: 1 }, { n: 2 }])
    await session.clearSession()
    expect(await session.getItems()).toEqual([])
  })
})
