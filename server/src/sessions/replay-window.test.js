import { describe, it, expect } from 'vitest'
import { keepRecentTurns } from './replay-window.js'

function user(content) {
  return { type: 'message', role: 'user', content }
}

function assistant(text) {
  return { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text }] }
}

function reasoning(text) {
  return {
    type: 'reasoning',
    content: [{ type: 'input_text', text }],
    providerData: { anthropic: { signature: text } },
  }
}

function toolCall(callId) {
  return { type: 'function_call', callId, name: 'zendesk_search_tickets', arguments: '{}' }
}

function toolResult(callId, output) {
  return { type: 'function_call_result', callId, name: 'zendesk_search_tickets', status: 'completed', output }
}

function textOf(message) {
  return typeof message.content === 'string' ? message.content : message.content[0].text
}

function charsOf(items) {
  return items.reduce((total, item) => total + JSON.stringify(item).length, 0)
}

function turn(index) {
  const label = String(index).padStart(2, '0')
  return [user(`question ${label}`), reasoning(`thinking ${label}`), assistant(`answer ${label}`)]
}

function turns(count) {
  return Array.from({ length: count }, (_, index) => turn(index)).flat()
}

const TURN_CHARS = charsOf(turn(0))
const OLD_TURN = [user('old question'), toolCall('c1'), toolResult('c1', 'x'.repeat(500)), assistant('old answer')]
const RECENT_TURN = [user('recent question'), toolCall('c2'), toolResult('c2', 'recent result'), assistant('recent')]
const NEWEST_TURN = [user('newest question'), assistant('newest answer')]

describe('keepRecentTurns', () => {
  it('leaves a history that fits the budget untouched, reasoning included', () => {
    const items = turns(4)

    expect(keepRecentTurns(items, charsOf(items))).toBe(items)
    expect(keepRecentTurns([], 10)).toEqual([])
  })

  it('cuts the oldest turns in steps of half the budget, measured on the JSON of each item', () => {
    const budget = 4 * TURN_CHARS
    const windowStarts = [5, 6, 7, 8, 9].map(count => keepRecentTurns(turns(count), budget)[0].content)

    expect(windowStarts).toEqual(['question 02', 'question 02', 'question 04', 'question 04', 'question 06'])
  })

  it('replays the previous window unchanged as the start of the next one until the cut moves', () => {
    const budget = 4 * TURN_CHARS
    let moves = 0

    for (let count = 1; count < 16; count++) {
      const before = keepRecentTurns(turns(count), budget)
      const after = keepRecentTurns(turns(count + 1), budget)

      if (after[0].content === before[0].content) {
        expect(after.slice(0, before.length)).toEqual(before)
      } else {
        moves++
      }
    }

    expect(moves).toBe(6)
  })

  it('drops the reasoning of the turns produced before the cut moved and keeps the reasoning produced after it', () => {
    const kept = keepRecentTurns(turns(6), 4 * TURN_CHARS)

    expect(kept.filter(item => item.type === 'message').map(textOf)).toEqual([
      'question 02',
      'answer 02',
      'question 03',
      'answer 03',
      'question 04',
      'answer 04',
      'question 05',
      'answer 05',
    ])
    expect(kept.filter(item => item.type === 'reasoning')).toEqual([reasoning('thinking 05')])
  })

  it('starts the window at the next user message so a tool call is never split from its result', () => {
    const items = [...OLD_TURN, ...RECENT_TURN, ...NEWEST_TURN]
    const kept = keepRecentTurns(items, charsOf([...RECENT_TURN, ...NEWEST_TURN]))

    expect(kept[0]).toMatchObject({ role: 'user' })
    expect(kept.some(item => item.type === 'function_call_result' && item.callId === 'c1')).toBe(false)
  })

  it('never keeps a tool result without its call, however the budget falls', () => {
    const items = [...OLD_TURN, ...RECENT_TURN, ...NEWEST_TURN]

    for (let budget = 1; budget <= charsOf(items); budget += 7) {
      const kept = keepRecentTurns(items, budget)
      const calls = new Set(kept.filter(item => item.type === 'function_call').map(item => item.callId))
      const results = kept.filter(item => item.type === 'function_call_result')

      expect(kept[0]).toMatchObject({ role: 'user' })
      expect(results.every(result => calls.has(result.callId))).toBe(true)
    }
  })

  it('keeps the newest full turn even when it alone is over the budget', () => {
    const hugeTurn = [user('summarize'), toolCall('c3'), toolResult('c3', 'y'.repeat(2000)), assistant('done')]
    const items = [...OLD_TURN, ...hugeTurn]

    expect(keepRecentTurns(items, 100)).toEqual(hugeTurn)
  })

  it('treats a user message without an explicit type as a turn boundary', () => {
    const items = [...OLD_TURN, { role: 'user', content: 'plain' }, assistant('reply')]

    expect(keepRecentTurns(items, charsOf(items.slice(-2)))).toEqual(items.slice(-2))
  })

  it('leaves a history without any user message as it is', () => {
    const items = [assistant('a'.repeat(300)), assistant('b')]

    expect(keepRecentTurns(items, 10)).toBe(items)
  })
})
