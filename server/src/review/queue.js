import {
  claimNextReviewJob,
  finishReviewJob,
  findReviewJobIds,
  requeueInterruptedReviewJobs,
  saveReviewJob,
} from '../db/review-jobs.js'

const MAX_ATTEMPTS = 3
const POLL_INTERVAL_MS = 5_000

export class ReviewQueue {
  #running = new Map()
  #timer = null
  #stopped = true
  #recovered = false
  #draining = false
  #isRerunRequested = false

  constructor({ processor, onAbandoned, concurrency = 1, logger = console }) {
    if (typeof processor !== 'function') {
      throw new Error('ReviewQueue requires a processor function.')
    }

    this.processor = processor
    this.onAbandoned = onAbandoned
    this.concurrency = Number.isFinite(concurrency) && concurrency >= 1 ? Math.floor(concurrency) : 1
    this.logger = logger
  }

  async enqueue(job) {
    if (!job || typeof job.dedupeKey !== 'string' || !job.dedupeKey) {
      return { accepted: false, reason: 'invalid-job' }
    }

    const result = await saveReviewJob(job)

    if (!result.accepted) return result

    this.#abort(result.replacedIds)
    this.wake()

    return { accepted: true, superseded: result.superseded }
  }

  start() {
    this.#stopped = false
    this.#timer = setInterval(() => this.#poll(), POLL_INTERVAL_MS)
    this.#timer.unref()
    this.wake()
  }

  stop() {
    this.#stopped = true
    clearInterval(this.#timer)
    this.#timer = null
    this.#abort([...this.#running.keys()])
  }

  wake() {
    if (this.#stopped) return

    this.#drain().catch(err => this.logger.error('[review] Failed to process the review queue:', err))
  }

  #abort(ids) {
    for (const id of ids) this.#running.get(id)?.controller.abort()
  }

  #poll() {
    this.#abortReplacedElsewhere()
      .catch(err => this.logger.error('[review] Failed to check the running review jobs:', err))
      .finally(() => this.wake())
  }

  async #abortReplacedElsewhere() {
    const ids = [...this.#running.keys()]

    if (ids.length === 0) return

    const stored = await findReviewJobIds(ids)

    this.#abort(ids.filter(id => !stored.has(id)))
  }

  async #drain() {
    if (this.#draining) {
      this.#isRerunRequested = true

      return
    }

    this.#draining = true
    try {
      do {
        this.#isRerunRequested = false
        await this.#claimWhileFree()
      } while (this.#isRerunRequested)
    } finally {
      this.#draining = false
    }
  }

  async #recover() {
    const { abandoned, requeued } = await requeueInterruptedReviewJobs(MAX_ATTEMPTS)

    this.#recovered = true

    if (requeued > 0) this.logger.log(`[review] Resuming ${requeued} review job(s) a restart interrupted`)

    for (const job of abandoned) {
      this.logger.error(`[review] Gave up on ${job.dedupeKey}: ${MAX_ATTEMPTS} restarts interrupted it`)
      await this.onAbandoned(job)
    }
  }

  async #claimWhileFree() {
    if (!this.#recovered) await this.#recover()

    while (!this.#stopped && this.#running.size < this.concurrency) {
      const claimed = await claimNextReviewJob(this.#busySupersedeKeys())

      if (!claimed || this.#stopped) return

      this.#launch(claimed)
    }
  }

  #busySupersedeKeys() {
    return [...this.#running.values()].map(({ job }) => job.supersedeKey).filter(Boolean)
  }

  #launch({ id, job, review }) {
    const controller = new AbortController()

    this.#running.set(id, { job, controller })

    Promise.resolve()
      .then(() => this.processor(job, { signal: controller.signal, review }))
      .catch(err => this.logger.error(`[review] Job failed (${job.dedupeKey}):`, err))
      .finally(() => this.#finish({ id, job, review }))
  }

  async #finish(claimed) {
    if (!this.#stopped) await this.#forget(claimed)

    this.#running.delete(claimed.id)
    this.wake()
  }

  async #forget({ id, job, review }) {
    try {
      await finishReviewJob(id, review)
    } catch (err) {
      this.logger.error(`[review] Failed to delete the finished review job ${job.dedupeKey}:`, err)
    }
  }
}
