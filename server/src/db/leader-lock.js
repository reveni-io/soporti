import pg from 'pg'
import config from '../config.js'
import { parseDatabaseConfig } from './index.js'

const LOG_PREFIX = '[leader]'
const LEADER_LOCK_KEY = 7_204_311
const RETRY_MS = 5_000

async function tryLock() {
  const client = new pg.Client(parseDatabaseConfig(config.database.url))

  client.on('error', err => console.error(`${LOG_PREFIX} The leader lock connection failed:`, err))
  await client.connect()

  const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LEADER_LOCK_KEY])

  if (rows[0].locked) return client

  await client.end()

  return null
}

function retryLater(options) {
  setTimeout(() => attempt(options), RETRY_MS)
}

function handleLockHeld(options) {
  if (!options.leading) return retryLater(options)

  console.error(`${LOG_PREFIX} Another process took the leader lock.`)
  options.onLost()
}

async function lead(client, options) {
  client.once('end', () => attempt({ ...options, leading: true }))

  if (options.leading) return

  console.log(`${LOG_PREFIX} This process runs the background work.`)
  await options.onAcquired()
}

async function attempt(options) {
  let client

  try {
    client = await tryLock()
  } catch (err) {
    console.error(`${LOG_PREFIX} Failed to take the leader lock:`, err)

    return retryLater(options)
  }

  if (!client) return handleLockHeld(options)

  await lead(client, options)
}

export function runAsLeader({ onAcquired, onLost }) {
  return attempt({ onAcquired, onLost, leading: false })
}
