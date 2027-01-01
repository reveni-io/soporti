import { nextOutputName } from '../../../block-fields.js'

export function useOutputList({ value, onChange }) {
  const names = value ?? []
  const nextName = nextOutputName(names)

  function rename(index, name) {
    onChange(names.map((old, at) => (at === index ? name : old)))
  }

  function isTakenBy(index, candidate) {
    return names.some((other, at) => at !== index && other === candidate)
  }

  function remove(index) {
    onChange(names.filter((_, at) => at !== index))
  }

  function add() {
    onChange([...names, nextName])
  }

  return { names, nextName, rename, isTakenBy, remove, add }
}
