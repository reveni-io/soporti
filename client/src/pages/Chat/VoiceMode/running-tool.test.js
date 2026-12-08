import { describe, it, expect } from 'vitest'
import { runningToolLabel } from './running-tool.js'

describe('runningToolLabel', () => {
  it('names the tool the answer is waiting for', () => {
    const message = {
      role: 'assistant',
      parts: [
        { type: 'tool_call', tool: 'get_file_contents', done: true },
        { type: 'tool_call', tool: 'search_code', done: false },
      ],
    }

    expect(runningToolLabel(message)).toBe('Searching code')
  })

  it('returns nothing when every tool finished or there is no answer yet', () => {
    expect(
      runningToolLabel({ role: 'assistant', parts: [{ type: 'tool_call', tool: 'search_code', done: true }] })
    ).toBeNull()
    expect(runningToolLabel({ role: 'user', content: 'hi' })).toBeNull()
    expect(runningToolLabel(undefined)).toBeNull()
  })
})
