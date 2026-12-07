const WINDOW_STEPS = 2

function isUserMessage(item) {
  return item?.role === 'user' && (item.type === undefined || item.type === 'message')
}

function cumulativeChars(items) {
  const offsets = [0]

  for (const item of items) offsets.push(offsets.at(-1) + JSON.stringify(item).length)

  return offsets
}

function windowOffset(chars, maxChars) {
  if (chars <= maxChars) return 0

  const step = maxChars / WINDOW_STEPS
  return Math.ceil((chars - maxChars) / step) * step
}

function findWindowStart(items, offsets, start) {
  const boundary = items.findIndex((item, index) => offsets[index] >= start && isUserMessage(item))
  if (boundary !== -1) return boundary

  return items.findLastIndex(isUserMessage)
}

function withoutStaleReasoning(items, { offsets, first, current, maxChars }) {
  let turnOffset = current

  return items.slice(first).filter((item, index) => {
    if (isUserMessage(item)) turnOffset = windowOffset(offsets[first + index], maxChars)

    return item?.type !== 'reasoning' || turnOffset === current
  })
}

export function keepRecentTurns(items, maxChars) {
  const offsets = cumulativeChars(items)
  const current = windowOffset(offsets.at(-1), maxChars)
  if (current === 0) return items

  const first = findWindowStart(items, offsets, current)
  if (first === -1) return items

  return withoutStaleReasoning(items, { offsets, first, current, maxChars })
}
