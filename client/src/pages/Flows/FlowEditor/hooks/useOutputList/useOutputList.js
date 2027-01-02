import { useState } from 'react'
import { nextOutputName } from '../../../block-fields.js'

function takeRowNamed(free, name) {
  const at = free.findIndex(row => row.name === name)

  return at === -1 ? null : free.splice(at, 1)[0]
}

function matchRows(rows, names) {
  const free = [...rows]
  const kept = names.map(name => takeRowNamed(free, name))
  const firstNewId = Math.max(0, ...rows.map(row => row.id)) + 1

  return names.map((name, at) => kept[at] ?? { id: free.shift()?.id ?? firstNewId + at, name })
}

function isMatching(rows, names) {
  return rows.length === names.length && rows.every((row, at) => row.name === names[at])
}

export function useOutputList({ value, onChange }) {
  const names = value ?? []
  const nextName = nextOutputName(names)
  const [matched, setMatched] = useState(() => matchRows([], names))
  const rows = isMatching(matched, names) ? matched : matchRows(matched, names)

  if (rows !== matched) setMatched(rows)

  function handleRename(index, name) {
    onChange(names.map((old, at) => (at === index ? name : old)))
  }

  function isTakenBy(index, candidate) {
    return names.some((other, at) => at !== index && other === candidate)
  }

  function handleRemove(index) {
    onChange(names.filter((_, at) => at !== index))
  }

  function handleAdd() {
    onChange([...names, nextName])
  }

  return { rows, nextName, handleRename, isTakenBy, handleRemove, handleAdd }
}
