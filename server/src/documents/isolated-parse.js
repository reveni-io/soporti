import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const WORKER_PATH = fileURLToPath(new URL('./parse-worker.js', import.meta.url))
const PARSE_HEAP_MB = 512
const FORK_OPTIONS = { execArgv: [`--max-old-space-size=${PARSE_HEAP_MB}`], env: {}, serialization: 'advanced' }
export const PARSE_TIMED_OUT = 'parse timed out'
const PARSE_FAILED = 'parse failed'

function stopChild(child) {
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
}

export async function parseIsolated(buffer, { parser, maxChars, timeoutMs }) {
  const child = fork(WORKER_PATH, [], FORK_OPTIONS)
  let timer

  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(PARSE_TIMED_OUT)), timeoutMs)
      child.once('message', ({ text, failed }) => (failed ? reject(new Error(PARSE_FAILED)) : resolve(text)))
      child.once('exit', () => reject(new Error(PARSE_FAILED)))
      child.on('error', reject)
      child.send({ parser, buffer, maxChars })
    })
  } finally {
    clearTimeout(timer)
    stopChild(child)
  }
}
