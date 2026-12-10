import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  tool: vi.fn(options => options),
}))

vi.mock('../db/bot-memories.js', () => ({
  saveBotMemory: vi.fn(),
  deleteBotMemory: vi.fn(),
}))

const { saveBotMemory, deleteBotMemory } = await import('../db/bot-memories.js')
const { buildMemoryTools } = await import('./memory-tools.js')

const SCOPE = { botId: 4, userId: 7 }

async function execute(name, input) {
  const tool = buildMemoryTools(SCOPE).find(candidate => candidate.name === name)
  return JSON.parse(await tool.execute(input))
}

beforeEach(() => {
  vi.clearAllMocks()
  saveBotMemory.mockResolvedValue({ memory: { id: 12, content: 'x' }, dropped: [] })
})

describe('buildMemoryTools', () => {
  it('builds save_memory and forget_memory', () => {
    expect(buildMemoryTools(SCOPE).map(candidate => candidate.name)).toEqual(['save_memory', 'forget_memory'])
  })

  describe('save_memory', () => {
    it('collapses whitespace and keeps at most 50 memories', async () => {
      const result = await execute('save_memory', { content: '  Warned about\n  CHK-123  ', replaces: null })

      expect(saveBotMemory).toHaveBeenCalledTimes(1)
      expect(saveBotMemory).toHaveBeenCalledWith(SCOPE, { content: 'Warned about CHK-123', replaces: null, keep: 50 })
      expect(result).toEqual({ id: 12, saved: true, replaced: null, dropped: [] })
    })

    it('reports the memories dropped to make room', async () => {
      saveBotMemory.mockResolvedValue({
        memory: { id: 12, content: 'x' },
        dropped: [{ id: 1, content: 'old', createdAt: new Date() }],
      })

      const result = await execute('save_memory', { content: 'x', replaces: 3 })

      expect(result).toEqual({ id: 12, saved: true, replaced: 3, dropped: [{ id: 1, content: 'old' }] })
    })

    it('rejects an empty memory without touching the database', async () => {
      const result = await execute('save_memory', { content: '   ', replaces: null })

      expect(result).toEqual({ error: 'The memory is required.' })
      expect(saveBotMemory).not.toHaveBeenCalled()
    })

    it('rejects a memory longer than 500 characters without touching the database', async () => {
      const result = await execute('save_memory', { content: 'a'.repeat(501), replaces: null })

      expect(result).toEqual({ error: 'The memory is too long (max 500 characters).' })
      expect(saveBotMemory).not.toHaveBeenCalled()
    })

    it('reports a memory to replace that does not exist', async () => {
      saveBotMemory.mockResolvedValue(null)

      const result = await execute('save_memory', { content: 'x', replaces: 99 })

      expect(result.error).toContain('No memory with id 99')
    })
  })

  describe('forget_memory', () => {
    it('forgets an owned memory', async () => {
      deleteBotMemory.mockResolvedValue(true)

      expect(await execute('forget_memory', { id: 12 })).toEqual({ id: 12, forgotten: true })
      expect(deleteBotMemory).toHaveBeenCalledWith(12, SCOPE)
    })

    it('reports a memory that does not exist', async () => {
      deleteBotMemory.mockResolvedValue(false)

      expect((await execute('forget_memory', { id: 5 })).error).toContain('No memory with id 5')
    })
  })
})
