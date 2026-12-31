const ELLIPSIS = '…'

export function truncateText(text, limit) {
  if (text.length <= limit) return text

  return `${text.slice(0, limit - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`
}
