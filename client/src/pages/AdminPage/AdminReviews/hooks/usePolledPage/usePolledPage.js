import { REVIEW_POLL_INTERVAL_MS } from '../../../../../constants.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { useRetryAfterFailedLoad } from '../useRetryAfterFailedLoad/useRetryAfterFailedLoad.js'
import { useServerClock } from '../useServerClock/useServerClock.js'

export function usePolledPage(fetchScreen, { token, onLogout, isLive }) {
  const { data, loading, error, reload } = usePolledResource(fetchScreen, {
    token,
    intervalMs: REVIEW_POLL_INTERVAL_MS,
    shouldPoll: isLive,
    onLogout,
  })

  const isLiveNow = Boolean(data) && isLive(data)
  const { now } = useServerClock(data?.clockOffsetMs ?? 0, { isLive: isLiveNow })

  useRetryAfterFailedLoad({ hasData: Boolean(data), error, reload, intervalMs: REVIEW_POLL_INTERVAL_MS })

  return { data, loading, error, isLive: isLiveNow, now }
}
