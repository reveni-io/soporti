import { YOLO_SOURCE } from '../../constants.js'

export function toggleSourceSelection(selected, sourceId) {
  if (sourceId === YOLO_SOURCE) {
    return selected.includes(YOLO_SOURCE) ? selected.filter(source => source !== YOLO_SOURCE) : [YOLO_SOURCE]
  }

  const withoutYolo = selected.filter(source => source !== YOLO_SOURCE)
  if (withoutYolo.includes(sourceId)) return withoutYolo.filter(source => source !== sourceId)

  return [...withoutYolo, sourceId]
}
