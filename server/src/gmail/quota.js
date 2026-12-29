const QUOTA_UNITS_PER_MINUTE = 6_000
const BULK_QUOTA_SHARE = 0.75
const BULK_QUOTA_UNITS = QUOTA_UNITS_PER_MINUTE * BULK_QUOTA_SHARE
const WINDOW_MS = 60_000

const mailboxes = new Map()

function mailboxOf(userId) {
  if (!mailboxes.has(userId)) mailboxes.set(userId, { spent: [], used: 0, urgent: [], bulk: [], timer: null })

  return mailboxes.get(userId)
}

function forgetExpired(mailbox, now) {
  while (mailbox.spent.length > 0 && mailbox.spent[0].at + WINDOW_MS <= now) {
    mailbox.used -= mailbox.spent.shift().units
  }
}

function spend(mailbox, units, now) {
  mailbox.spent.push({ at: now, units })
  mailbox.used += units
}

function hasRoom(mailbox, { units, isBulk }) {
  return mailbox.used + units <= (isBulk ? BULK_QUOTA_UNITS : QUOTA_UNITS_PER_MINUTE)
}

function waitingAhead(mailbox, isBulk) {
  return isBulk ? mailbox.urgent.length + mailbox.bulk.length : mailbox.urgent.length
}

function grantInOrder(mailbox, queue, { isBulk, now }) {
  while (queue.length > 0 && hasRoom(mailbox, { units: queue[0].units, isBulk })) {
    const waiter = queue.shift()
    spend(mailbox, waiter.units, now)
    waiter.resolve()
  }
}

function watch(userId, mailbox) {
  if (mailbox.timer) return
  if (mailbox.spent.length === 0) {
    mailboxes.delete(userId)
    return
  }

  mailbox.timer = setTimeout(() => release(userId, mailbox), mailbox.spent[0].at + WINDOW_MS - Date.now())
  mailbox.timer.unref?.()
}

function grantWaiting(mailbox) {
  const now = Date.now()

  forgetExpired(mailbox, now)
  grantInOrder(mailbox, mailbox.urgent, { isBulk: false, now })
  if (mailbox.urgent.length === 0) grantInOrder(mailbox, mailbox.bulk, { isBulk: true, now })
}

function release(userId, mailbox) {
  mailbox.timer = null
  grantWaiting(mailbox)
  watch(userId, mailbox)
}

function enqueue(userId, mailbox, { units, isBulk, signal }) {
  const queue = isBulk ? mailbox.bulk : mailbox.urgent

  return new Promise((resolve, reject) => {
    function leave() {
      queue.splice(queue.indexOf(waiter), 1)
      reject(signal.reason)
      grantWaiting(mailbox)
    }
    const waiter = {
      units,
      resolve: () => {
        signal?.removeEventListener('abort', leave)
        resolve()
      },
    }

    signal?.addEventListener('abort', leave, { once: true })
    queue.push(waiter)
    watch(userId, mailbox)
  })
}

export function reserveGmailUnits(userId, { units, isBulk = false, signal = null }) {
  const mailbox = mailboxOf(userId)
  const now = Date.now()

  forgetExpired(mailbox, now)
  if (waitingAhead(mailbox, isBulk) === 0 && hasRoom(mailbox, { units, isBulk })) {
    spend(mailbox, units, now)
    watch(userId, mailbox)
    return Promise.resolve()
  }
  if (signal?.aborted) return Promise.reject(signal.reason)

  return enqueue(userId, mailbox, { units, isBulk, signal })
}

export function _countTrackedMailboxesForTests() {
  return mailboxes.size
}
