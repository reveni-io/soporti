import { describe, it, expect } from 'vitest'
import { buildItemKey, messageIdOf } from './input-keys.js'

describe('input keys', () => {
  it('joins the source, the item and the message it waits on', () => {
    expect(buildItemKey('zendesk', '101', '9')).toBe('zendesk:101:9')
    expect(buildItemKey('gmail', 't1', 'm3')).toBe('gmail:t1:m3')
  })

  it('reads the message back from a key', () => {
    expect(messageIdOf('gmail:t1:m3')).toBe('m3')
    expect(messageIdOf(buildItemKey('zendesk', 101, 9001))).toBe('9001')
  })
})
