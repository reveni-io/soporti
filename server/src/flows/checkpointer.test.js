import { describe, it, expect, vi, beforeEach } from 'vitest'

const setup = vi.fn()
const PostgresSaver = vi.fn(function (pool, serde, options) {
  this.pool = pool
  this.options = options
  this.setup = setup
})

vi.mock('@langchain/langgraph-checkpoint-postgres', () => ({ PostgresSaver }))
vi.mock('../db/index.js', () => ({ getDb: () => ({ $client: 'pool' }) }))

const { getFlowCheckpointer, threadOf } = await import('./checkpointer.js')

describe('getFlowCheckpointer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('tries again after a failed setup, then sets it up once on the app pool in its own schema', async () => {
    setup.mockRejectedValueOnce(new Error('DB down')).mockResolvedValue()

    await expect(getFlowCheckpointer()).rejects.toThrow('DB down')

    const saver = await getFlowCheckpointer()

    expect(await getFlowCheckpointer()).toBe(saver)
    expect(saver).toMatchObject({ pool: 'pool', options: { schema: 'langgraph' } })
    expect(setup.mock.calls).toEqual([[], []])
  })
})

describe('threadOf', () => {
  it('names the saved state after the run', () => {
    expect(threadOf(11)).toBe('flow-run-11')
  })
})
