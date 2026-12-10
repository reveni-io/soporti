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
  saveBotMemory.mockResolvedValue({ memory: { id: 12, content: 'x' } })
})

describe('buildMemoryTools', () => {
  it('builds save_memory and forget_memory', () => {
    expect(buildMemoryTools(SCOPE).map(candidate => candidate.name)).toEqual(['save_memory', 'forget_memory'])
  })

  describe('save_memory', () => {
    it('collapses whitespace and caps the memories at 50', async () => {
      const result = await execute('save_memory', { content: '  Warned about\n  CHK-123  ', replaces: null })

      expect(saveBotMemory).toHaveBeenCalledTimes(1)
      expect(saveBotMemory).toHaveBeenCalledWith(SCOPE, { content: 'Warned about CHK-123', replaces: null, keep: 50 })
      expect(result).toEqual({ id: 12, saved: true, replaced: null })
    })

    it('refuses when the memory is full and tells the model how to make room', async () => {
      saveBotMemory.mockResolvedValue({ full: true })

      const result = await execute('save_memory', { content: 'x', replaces: null })

      expect(result.error).toContain('Your memory is full (50 memories)')
      expect(result.error).toContain('forget_memory')
      expect(result.error).toContain('replaces')
      expect(result.saved).toBeUndefined()
    })

    it('saves over an existing memory with replaces', async () => {
      const result = await execute('save_memory', { content: 'x', replaces: 3 })

      expect(saveBotMemory).toHaveBeenCalledWith(SCOPE, { content: 'x', replaces: 3, keep: 50 })
      expect(result).toEqual({ id: 12, saved: true, replaced: 3 })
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
