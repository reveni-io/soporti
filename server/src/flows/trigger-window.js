export function windowStart(since, { watchedSince, lookBackMs }) {
  const lookedBack = Math.max(since.getTime() - lookBackMs, watchedSince.getTime())

  return new Date(Math.min(since.getTime(), lookedBack))
}
