import { randomUUID } from 'node:crypto'
import {
  MCP_JOB_DONE,
  MCP_JOB_FAILED,
  MCP_JOB_POLL_MS,
  MCP_JOB_RETENTION_MS,
  MCP_JOB_RUNNING,
  MCP_JOB_RUN_TIMEOUT_MS,
  MCP_JOB_WAIT_MS,
  MCP_MAX_JOBS_PER_USER,
} from '../constants.js'
import { createMcpRun, deleteMcpRunsCreatedBefore, getMcpRun, settleMcpRun } from '../db/mcp-runs.js'
import { trackActiveRun } from '../shutdown/active-runs.js'

const ORPHAN_MARGIN_MS = 60_000
const SWEEP_INTERVAL_MS = 60_000
const ORPHAN_ERROR_MESSAGE = 'The run failed in another server process.'

function logStorageFailure(action, err) {
  console.error(`Failed to ${action} an MCP run:`, err)
}

function delay(ms) {
  let timer
  const promise = new Promise(resolve => {
    timer = setTimeout(resolve, ms)
    timer.unref?.()
  })

  return { promise, cancel: () => clearTimeout(timer) }
}

export class McpJobStore {
  constructor({
    waitMs = MCP_JOB_WAIT_MS,
    runTimeoutMs = MCP_JOB_RUN_TIMEOUT_MS,
    ttlMs = MCP_JOB_RETENTION_MS,
    maxPerUser = MCP_MAX_JOBS_PER_USER,
  } = {}) {
    this.waitMs = waitMs
    this.runTimeoutMs = runTimeoutMs
    this.ttlMs = ttlMs
    this.maxPerUser = maxPerUser
    this.jobs = new Map()
    this.lastSweepAt = 0
  }

  start(owner, run, onProgress) {
    if (this._sweepAndCount(owner) >= this.maxPerUser) {
      throw new Error(`Owner ${owner} already has ${this.maxPerUser} questions in flight.`)
    }

    const runId = randomUUID()
    const abort = new AbortController()
    const timeout = delay(this.runTimeoutMs)
    const job = {
      owner,
      status: MCP_JOB_RUNNING,
      answer: null,
      error: null,
      progress: null,
      sink: onProgress ?? null,
      settledAt: 0,
    }

    timeout.promise.then(() => abort.abort())

    function report(message) {
      job.progress = message

      return job.sink?.(message)
    }

    let running
    try {
      running = Promise.resolve(run(abort.signal, report))
    } catch (err) {
      running = Promise.reject(err)
    }

    const stored = this._storeStart(runId, owner)

    job.promise = trackActiveRun(async () => {
      await running
        .then(answer => {
          job.status = MCP_JOB_DONE
          job.answer = answer
        })
        .catch(err => {
          job.status = MCP_JOB_FAILED
          job.error = err
        })
        .finally(() => {
          timeout.cancel()
          job.settledAt = Date.now()
        })

      if (await stored) {
        await settleMcpRun(runId, { status: job.status, answer: job.answer }).catch(err =>
          logStorageFailure('store the outcome of', err)
        )
      }

      job.promise = null
    })

    this.jobs.set(runId, job)

    return runId
  }

  async wait(runId, owner, onProgress) {
    const job = this.jobs.get(runId)
    if (!job) return this._waitForStoredRun(runId, owner)
    if (job.owner !== owner) return null

    if (this._hasExpired(job)) {
      this.jobs.delete(runId)
      return null
    }

    if (job.status === MCP_JOB_RUNNING) {
      const window = delay(this.waitMs)
      job.sink = onProgress ?? null

      try {
        await Promise.race([job.promise, window.promise])
      } finally {
        window.cancel()
        job.sink = null
      }
    }

    return { status: job.status, answer: job.answer, error: job.error, progress: job.progress }
  }

  _storeStart(runId, owner) {
    this._sweepStoredRuns()

    return createMcpRun({ id: runId, owner }).then(
      () => true,
      err => {
        logStorageFailure('store', err)
        return false
      }
    )
  }

  _sweepStoredRuns() {
    const now = Date.now()
    if (now - this.lastSweepAt < SWEEP_INTERVAL_MS) return

    this.lastSweepAt = now
    const cutoff = new Date(now - this.runTimeoutMs - this.ttlMs)
    deleteMcpRunsCreatedBefore(cutoff).catch(err => logStorageFailure('sweep the', err))
  }

  async _waitForStoredRun(runId, owner) {
    const deadline = Date.now() + this.waitMs

    for (;;) {
      const snapshot = await this._readStoredRun(runId, owner)
      const remainingMs = deadline - Date.now()
      if (!snapshot || snapshot.status !== MCP_JOB_RUNNING || remainingMs <= 0) return snapshot

      await delay(Math.min(MCP_JOB_POLL_MS, remainingMs)).promise
    }
  }

  async _readStoredRun(runId, owner) {
    const run = await getMcpRun(runId, owner)
    if (!run) return null

    const settledAt = run.settledAt?.getTime() ?? 0
    if (settledAt > 0 && settledAt + this.ttlMs <= Date.now()) return null

    return this._describeStoredRun(run)
  }

  _describeStoredRun(run) {
    const isOrphaned = run.createdAt.getTime() + this.runTimeoutMs + ORPHAN_MARGIN_MS <= Date.now()

    if (run.status === MCP_JOB_DONE) return { status: MCP_JOB_DONE, answer: run.answer, error: null, progress: null }
    if (run.status === MCP_JOB_FAILED || isOrphaned) {
      return { status: MCP_JOB_FAILED, answer: null, error: new Error(ORPHAN_ERROR_MESSAGE), progress: null }
    }

    return { status: MCP_JOB_RUNNING, answer: null, error: null, progress: null }
  }

  _hasExpired(job) {
    return job.settledAt > 0 && job.settledAt + this.ttlMs <= Date.now()
  }

  _sweepAndCount(owner) {
    let running = 0

    for (const [runId, job] of this.jobs) {
      if (this._hasExpired(job)) {
        this.jobs.delete(runId)
        continue
      }

      if (job.owner === owner && job.status === MCP_JOB_RUNNING) running += 1
    }

    return running
  }
}
