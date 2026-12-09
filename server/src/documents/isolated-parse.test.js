import { EventEmitter } from 'node:events'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('node:child_process', () => ({ fork: vi.fn() }))

const { fork } = await import('node:child_process')
const { PARSE_TIMED_OUT, parseIsolated } = await import('./isolated-parse.js')

const REQUEST = { parser: 'pdf', maxChars: 100, timeoutMs: 1_000 }

function createChild(answer) {
  const child = new EventEmitter()
  child.exitCode = null
  child.signalCode = null
  child.send = vi.fn(() => setImmediate(() => answer?.(child)))
  child.kill = vi.fn(signal => {
    child.signalCode = signal
    child.emit('exit', null, signal)
  })
  return child
}

function useChild(answer) {
  const child = createChild(answer)
  fork.mockReturnValueOnce(child)
  return child
}

describe('parseIsolated', () => {
  beforeEach(() => vi.clearAllMocks())

  it('parses in a child process without the server environment and with capped memory, then kills it', async () => {
    const child = useChild(worker => worker.emit('message', { text: 'Invoice 1042' }))

    const text = await parseIsolated(Buffer.from('pdf'), REQUEST)

    expect(text).toBe('Invoice 1042')
    expect(fork).toHaveBeenCalledTimes(1)
    expect(fork.mock.calls[0][0].endsWith('/documents/parse-worker.js')).toBe(true)
    expect(fork.mock.calls[0][2]).toEqual({
      execArgv: ['--max-old-space-size=512'],
      env: {},
      serialization: 'advanced',
    })
    expect(child.send).toHaveBeenCalledWith({ parser: 'pdf', buffer: Buffer.from('pdf'), maxChars: 100 })
    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
  })

  it('fails when the worker reports a failure, dies before answering or cannot start', async () => {
    useChild(worker => worker.emit('message', { failed: true }))
    useChild(worker => {
      worker.exitCode = 134
      worker.emit('exit', 134, null)
    })
    const unstarted = useChild(worker => worker.emit('error', new Error('spawn EAGAIN')))

    await expect(parseIsolated(Buffer.from('pdf'), REQUEST)).rejects.toThrow('parse failed')
    await expect(parseIsolated(Buffer.from('pdf'), REQUEST)).rejects.toThrow('parse failed')
    await expect(parseIsolated(Buffer.from('pdf'), REQUEST)).rejects.toThrow('spawn EAGAIN')
    expect(unstarted.kill).toHaveBeenCalledWith('SIGKILL')
  })

  it('gives up and kills the worker when it does not answer in time', async () => {
    const child = useChild()

    await expect(parseIsolated(Buffer.from('pdf'), { ...REQUEST, timeoutMs: 10 })).rejects.toThrow(PARSE_TIMED_OUT)
    expect(child.kill).toHaveBeenCalledTimes(1)
    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
  })
})
