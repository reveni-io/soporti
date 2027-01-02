import { useCallback, useEffect, useState } from 'react'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { REVIEWED_PR_TAB_OPEN, REVIEW_POLL_INTERVAL_MS } from '../../../../../constants.js'
import { listReviewedPullRequests } from '../../../../../services/services.js'
import { fetchWithActivity } from '../../fetch-with-activity.js'
import { isUnfinished } from '../../review-text.js'
import { useRetryAfterFailedLoad } from '../useRetryAfterFailedLoad/useRetryAfterFailedLoad.js'

const SEARCH_DEBOUNCE_MS = 300
const FIRST_PAGE = 1
const INITIAL_FILTERS = { tab: REVIEWED_PR_TAB_OPEN, page: FIRST_PAGE, query: '', repo: '', severity: '' }
const FILTER_NAMES = Object.keys(INITIAL_FILTERS)

function isActive(activity) {
  return activity.running.length + activity.waiting.length > 0
}

function hasLiveRow(list) {
  return list.pullRequests.some(pr => pr.review && isUnfinished(pr.review))
}

function lastPageOf(list) {
  return Math.max(FIRST_PAGE, Math.ceil(list.total / list.pageSize))
}

function isSameFilters(current, next) {
  return FILTER_NAMES.every(name => current[name] === next[name])
}

function refine(filters, change) {
  const next = { ...filters, page: FIRST_PAGE, ...change }
  const isUnchanged = Object.entries(change).every(([name, value]) => filters[name] === value)

  return isUnchanged ? filters : next
}

export function useReviewList({ token, onLogout }) {
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [search, setSearch] = useState('')

  useEffect(() => {
    const query = search.trim()
    const timer = setTimeout(() => setFilters(current => refine(current, { query })), query ? SEARCH_DEBOUNCE_MS : 0)

    return () => clearTimeout(timer)
  }, [search])

  const fetchScreen = useCallback(
    async authToken => {
      const screen = await fetchWithActivity(authToken, () => listReviewedPullRequests(authToken, filters))

      return { activity: screen.activity, list: screen.main, filters, clockOffsetMs: screen.clockOffsetMs }
    },
    [filters]
  )

  function needsPolling(screen) {
    return isActive(screen.activity) || hasLiveRow(screen.list) || !isSameFilters(screen.filters, filters)
  }

  const { data, loading, error, reload } = usePolledResource(fetchScreen, {
    token,
    intervalMs: REVIEW_POLL_INTERVAL_MS,
    shouldPoll: needsPolling,
    onLogout,
  })

  useRetryAfterFailedLoad({ hasData: Boolean(data), error, reload, intervalMs: REVIEW_POLL_INTERVAL_MS })

  const isUpdating = Boolean(data) && !isSameFilters(data.filters, filters)
  const lastPage = data ? lastPageOf(data.list) : FIRST_PAGE

  useEffect(() => {
    if (!isUpdating && filters.page > lastPage) setFilters(current => ({ ...current, page: lastPage }))
  }, [isUpdating, filters.page, lastPage])

  function selectTab(tab) {
    setFilters(current => refine(current, { tab }))
  }

  function selectRepo(repo) {
    setFilters(current => refine(current, { repo }))
  }

  function selectSeverity(severity) {
    setFilters(current => refine(current, { severity }))
  }

  function setPage(page) {
    setFilters(current => ({ ...current, page }))
  }

  const hasActivity = Boolean(data) && isActive(data.activity)
  const isFiltered = Boolean(data?.filters.query || data?.filters.repo || data?.filters.severity)

  return {
    data,
    loading,
    error,
    filters,
    search,
    setSearch,
    selectTab,
    selectRepo,
    selectSeverity,
    setPage,
    isUpdating,
    isFiltered,
    hasActivity,
  }
}
