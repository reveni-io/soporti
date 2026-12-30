const SECONDS_PER_MINUTE = 60

export function describeEta(etaSeconds) {
  if (etaSeconds == null) return null
  if (etaSeconds < SECONDS_PER_MINUTE) return 'Less than a minute left'

  return `About ${Math.round(etaSeconds / SECONDS_PER_MINUTE)} min left`
}
