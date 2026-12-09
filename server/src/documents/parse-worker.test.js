import { fork } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./parsers.js', () => ({
  parsePdf: vi.fn(),
  parseDocx: vi.fn(),
  parseXlsx: vi.fn(),
  parseCsv: vi.fn(),
}))

const { parseDocx, parsePdf } = await import('./parsers.js')
const { startWorker } = await import('./parse-worker.js')

const WORKER_PATH = fileURLToPath(new URL('./parse-worker.js', import.meta.url))

function createChannel() {
  const channel = new EventEmitter()
  channel.send = vi.fn()
  channel.exit = vi.fn()
  return channel
}

async function answerOf(channel, request) {
  channel.emit('message', request)
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(1))

  return channel.send.mock.calls[0][0]
}

describe('parse worker', () => {
  beforeEach(() => vi.clearAllMocks())

  it('parses with the named parser and sends back no more than the character budget', async () => {
    parseDocx.mockResolvedValue('a'.repeat(150))
    const channel = createChannel()
    startWorker(channel)

    const answer = await answerOf(channel, { parser: 'docx', buffer: Buffer.from('docx'), maxChars: 100 })

    expect(answer).toEqual({ text: 'a'.repeat(100) })
    expect(parseDocx).toHaveBeenCalledTimes(1)
    expect(parseDocx).toHaveBeenCalledWith(Buffer.from('docx'), 100)
    expect(parsePdf).not.toHaveBeenCalled()
  })

  it('reports a failure instead of the parser error', async () => {
    parsePdf.mockRejectedValue(new Error('Invalid PDF structure.'))
    const channel = createChannel()
    startWorker(channel)

    const answer = await answerOf(channel, { parser: 'pdf', buffer: Buffer.from('pdf'), maxChars: 100 })

    expect(answer).toEqual({ failed: true })
  })

  it('exits when the server goes away', () => {
    const channel = createChannel()
    startWorker(channel)

    channel.emit('disconnect')

    expect(channel.exit).toHaveBeenCalledTimes(1)
    expect(channel.exit).toHaveBeenCalledWith(0)
  })

  it('runs as its own process and parses a buffer sent over the channel', async () => {
    const child = fork(WORKER_PATH, [], { execArgv: [], env: {}, serialization: 'advanced' })

    const answer = await new Promise((resolve, reject) => {
      child.once('message', resolve)
      child.once('error', reject)
      child.send({ parser: 'csv', buffer: Buffer.from('order,total\n1042,120 EUR'), maxChars: 100 })
    })
    child.kill('SIGKILL')

    expect(answer).toEqual({ text: 'order,total\n1042,120 EUR' })
  })
})
