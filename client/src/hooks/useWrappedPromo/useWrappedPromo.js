import { useReducer } from 'react'
import { WRAPPED_BANNER_DISMISSED_KEY, WRAPPED_SEEN_KEY } from '../../constants.js'

function isFlaggedFor(key, year) {
  return year !== null && localStorage.getItem(key) === String(year)
}

function countChange(count) {
  return count + 1
}

export function useWrappedPromo(year) {
  const [, rerender] = useReducer(countChange, 0)

  function flag(key) {
    localStorage.setItem(key, String(year))
    rerender()
  }

  return {
    isSeen: isFlaggedFor(WRAPPED_SEEN_KEY, year),
    isBannerDismissed: isFlaggedFor(WRAPPED_BANNER_DISMISSED_KEY, year),
    markSeen: () => flag(WRAPPED_SEEN_KEY),
    dismissBanner: () => flag(WRAPPED_BANNER_DISMISSED_KEY),
  }
}
