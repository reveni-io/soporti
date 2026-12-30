import { useState } from 'react'

const NO_VERSIONS = []

export function useVersionSelection(versions = NO_VERSIONS) {
  const [picked, setPicked] = useState({ latest: null, number: null })
  const [latest = null] = versions
  const number = picked.latest === latest?.version ? picked.number : null
  const version = versions.find(candidate => candidate.version === number) ?? latest

  function select(versionNumber) {
    setPicked({ latest: latest?.version, number: versionNumber })
  }

  return { version, latest, select }
}
