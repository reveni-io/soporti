import { useState } from 'react'

const STORAGE_KEY = 'soporti_snowfall'

function readSnowfall() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function useSnowfall() {
  const [isSnowing, setIsSnowing] = useState(readSnowfall)

  function toggleSnowfall() {
    const next = !isSnowing
    setIsSnowing(next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off')
    } catch {}
  }

  return { isSnowing, toggleSnowfall }
}
