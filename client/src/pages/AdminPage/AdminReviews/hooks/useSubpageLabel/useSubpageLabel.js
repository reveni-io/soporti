import { useEffect } from 'react'

export function useSubpageLabel(label, onLabel) {
  useEffect(() => {
    onLabel(label)
  }, [label, onLabel])

  useEffect(() => () => onLabel(null), [onLabel])
}
