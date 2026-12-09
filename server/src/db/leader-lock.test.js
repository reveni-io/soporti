import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const pgState = vi.hoisted(() => ({ clients: [], locks: [], connectErrors: [] }))

vi.mock('pg', async () => {
  const { EventEmitter } = await import('node:events')

  class Client extends EventEmitter {
    constructor(options) {
      super()
      this.options = options
      this.connect = vi.fn(async () => {
        const error = pgState.connectErrors.shift()
        if (error) throw error
      })
      this.query = vi.fn(async () => ({ rows: [{ locked: pgState.locks.shift() }] }))
      this.end = vi.fn(async () => {})
      pgState.clients.push(this)
    }
  }

  return { default: { Client } }
})
vi.mock('../config.js', () => ({ default: { database: { url: 'postgresql://soporti@db:5432/soporti' } } }))
vi.mock('./index.js', () => ({ parseDatabaseConfig: vi.fn(url => ({ connectionString: url, ssl: false })) }))

const { runAsLeader } = await import('./leader-lock.js')

let onAcquired
let onLost
let consoleLog
let consoleError

beforeEach(() => {
  vi.useFakeTimers()
  pgState.clients = []
  pgState.locks = []
  pgState.connectErrors = []
  onAcquired = vi.fn()
  onLost = vi.fn()
  consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  consoleLog.mockRestore()
  consoleError.mockRestore()
})

describe('runAsLeader', () => {
  it('starts the background work once it holds the lock', async () => {
    pgState.locks = [true]

    await runAsLeader({ onAcquired, onLost })

    expect(pgState.clients).toHaveLength(1)
    expect(pgState.clients[0].options).toEqual({ connectionString: 'postgresql://soporti@db:5432/soporti', ssl: false })
    expect(pgState.clients[0].query).toHaveBeenCalledTimes(1)
    expect(pgState.clients[0].query).toHaveBeenCalledWith('SELECT pg_try_advisory_lock($1) AS locked', [7_204_311])
    expect(pgState.clients[0].end).not.toHaveBeenCalled()
    expect(onAcquired).toHaveBeenCalledTimes(1)
    expect(onLost).not.toHaveBeenCalled()
  })

  it('waits while another process holds the lock and takes it once released', async () => {
    pgState.locks = [false, true]

    await runAsLeader({ onAcquired, onLost })

    expect(pgState.clients[0].end).toHaveBeenCalledTimes(1)
    expect(onAcquired).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(5_000)

    await vi.waitFor(() => expect(onAcquired).toHaveBeenCalledTimes(1))
    expect(pgState.clients).toHaveLength(2)
  })

  it('retries when the database cannot be reached', async () => {
    const refused = new Error('connect ECONNREFUSED')
    pgState.connectErrors = [refused]
    pgState.locks = [true]

    await runAsLeader({ onAcquired, onLost })

    expect(consoleError).toHaveBeenCalledWith('[leader] Failed to take the leader lock:', refused)
    expect(onAcquired).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(5_000)

    await vi.waitFor(() => expect(onAcquired).toHaveBeenCalledTimes(1))
  })

  it('logs a failed lock connection instead of crashing', async () => {
    pgState.locks = [true]
    await runAsLeader({ onAcquired, onLost })

    const terminated = new Error('Connection terminated unexpectedly')
    pgState.clients[0].emit('error', terminated)

    expect(consoleError).toHaveBeenCalledWith('[leader] The leader lock connection failed:', terminated)
  })

  it('takes the lock back after losing its connection without restarting the background work', async () => {
    pgState.locks = [true, true]
    await runAsLeader({ onAcquired, onLost })

    pgState.clients[0].emit('end')

    await vi.waitFor(() => expect(pgState.clients[1]?.listenerCount('end')).toBe(1))
    expect(pgState.clients[1].end).not.toHaveBeenCalled()
    expect(onAcquired).toHaveBeenCalledTimes(1)
    expect(onLost).not.toHaveBeenCalled()
  })

  it('stops when another process took the lock while its connection was down', async () => {
    pgState.locks = [true, false]
    await runAsLeader({ onAcquired, onLost })

    pgState.clients[0].emit('end')

    await vi.waitFor(() => expect(onLost).toHaveBeenCalledTimes(1))
    expect(consoleError).toHaveBeenCalledWith('[leader] Another process took the leader lock.')
    expect(onAcquired).toHaveBeenCalledTimes(1)
  })
})
