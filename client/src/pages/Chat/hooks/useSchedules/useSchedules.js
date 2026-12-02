import { usePolledResource } from '../../../../hooks/usePolledResource/usePolledResource.js'
import { getSchedules } from '../../../../services/services.js'

const RUNNING_POLL_INTERVAL_MS = 4_000
const NO_SCHEDULES = []

function hasRunningSchedule(data) {
  return (data.schedules ?? NO_SCHEDULES).some(schedule => schedule.running)
}

export function useSchedules(token, onLogout) {
  const { data, loading, error, reload } = usePolledResource(getSchedules, {
    token,
    intervalMs: RUNNING_POLL_INTERVAL_MS,
    shouldPoll: hasRunningSchedule,
    onLogout,
  })

  return { schedules: data?.schedules ?? NO_SCHEDULES, loading, error, reload }
}
