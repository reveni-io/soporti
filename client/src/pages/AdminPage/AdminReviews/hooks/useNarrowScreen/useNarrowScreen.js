import { useSyncExternalStore } from 'react'

const NARROW_SCREEN_QUERY = '(max-width: 768px)'

function subscribe(onChange) {
  const query = window.matchMedia(NARROW_SCREEN_QUERY)

  query.addEventListener('change', onChange)

  return () => query.removeEventListener('change', onChange)
}

function isNarrow() {
  return window.matchMedia(NARROW_SCREEN_QUERY).matches
}

export function useNarrowScreen() {
  const isNarrowScreen = useSyncExternalStore(subscribe, isNarrow)

  return { isNarrowScreen }
}
