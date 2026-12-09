function ignoreStart() {}

async function mapInWorkers(items, limit, { mapIndex, beforeWorker }) {
  const results = new Array(items.length)
  let next = 0

  async function work(worker) {
    await beforeWorker(worker)

    while (next < items.length) {
      const index = next++
      results[index] = await mapIndex(index)
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, (_, worker) => work(worker)))

  return results
}

export function mapWithConcurrency(items, limit, mapItem) {
  return mapInWorkers(items, limit, { mapIndex: index => mapItem(items[index]), beforeWorker: ignoreStart })
}

export function mapWithLeader(items, limit, mapItem) {
  let releaseFollowers
  const leaderStarted = new Promise(resolve => {
    releaseFollowers = resolve
  })

  async function mapIndex(index) {
    if (index > 0) return mapItem(items[index], ignoreStart)

    try {
      return await mapItem(items[index], releaseFollowers)
    } finally {
      releaseFollowers()
    }
  }

  return mapInWorkers(items, limit, { mapIndex, beforeWorker: worker => (worker === 0 ? null : leaderStarted) })
}
