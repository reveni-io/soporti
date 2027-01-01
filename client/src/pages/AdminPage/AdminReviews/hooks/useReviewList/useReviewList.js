import { useCallback, useEffect, useState } from 'react'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { REVIEWED_PR_TAB_OPEN } from '../../../../../constants.js'
import { getReviewActivity, listReviewedPullRequests } from '../../../../../services/services.js'
import { isUnfinished } from '../../review-text.js'
import { useRetryAfterFailedLoad } from '../useRetryAfterFailedLoad/useRetryAfterFailedLoad.js'

const POLL_INTERVAL_MS = 5000
const FIRST_PAGE = 1

function isActive(activity) {
  return activity.running.length + activity.waiting.length > 0
}

function hasLiveRow(list) {
  return list.pullRequests.some(pr => pr.review && isUnfinished(pr.review))
}

function lastPageOf(list) {
  return Math.max(FIRST_PAGE, Math.ceil(list.total / list.pageSize))
}

export function useReviewList({ token, onLogout }) {
  const [tab, setTab] = useState(REVIEWED_PR_TAB_OPEN)
  const [page, setPage] = useState(FIRST_PAGE)

  const fetchScreen = useCallback(
    async authToken => {
      const [activity, list] = await Promise.all([
        getReviewActivity(authToken),
        listReviewedPullRequests(authToken, { tab, page }),
      ])

      return { activity, list, tab, page, clockOffsetMs: Date.parse(activity.now) - Date.now() }
    },
    [tab, page]
  )

  function isShowing(screen) {
    return screen.tab === tab && screen.page === page
  }

  const { data, loading, error, reload } = usePolledResource(fetchScreen, {
    token,
    intervalMs: POLL_INTERVAL_MS,
    shouldPoll: screen => isActive(screen.activity) || hasLiveRow(screen.list) || !isShowing(screen),
    onLogout,
  })

  useRetryAfterFailedLoad({ hasData: Boolean(data), error, reload, intervalMs: POLL_INTERVAL_MS })

  const isUpdating = Boolean(data) && !isShowing(data)
  const lastPage = data ? lastPageOf(data.list) : FIRST_PAGE

  useEffect(() => {
    if (!isUpdating && page > lastPage) setPage(lastPage)
  }, [isUpdating, page, lastPage])

  function selectTab(next) {
    if (next === tab) return

    setTab(next)
    setPage(FIRST_PAGE)
  }

  const hasActivity = Boolean(data) && isActive(data.activity)

  return { data, loading, error, tab, selectTab, setPage, isUpdating, hasActivity }
}
