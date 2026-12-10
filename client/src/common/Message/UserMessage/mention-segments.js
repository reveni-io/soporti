const REGEX_SPECIAL_RE = /[.*+?^${}()|[\]\\]/g

function escapeRegex(text) {
  return text.replace(REGEX_SPECIAL_RE, '\\$&')
}

function mentionPattern(mentions) {
  const names = mentions.map(mention => escapeRegex(mention.name)).sort((a, b) => b.length - a.length)

  return new RegExp(`(@(?:${names.join('|')}))`)
}

export function mentionSegments(content, mentions = []) {
  if (mentions.length === 0) return [{ text: content, isMention: false }]

  return content
    .split(mentionPattern(mentions))
    .map((text, index) => ({ text, isMention: index % 2 === 1 }))
    .filter(segment => segment.text)
}
