const SLACK_MENTION_RE = /<([!@#])([^>|]+)(?:\|([^>]*))?>/g
const SLACK_LINK_RE = /<([a-z][a-z0-9+.-]*:[^>|]+)(?:\|([^>]*))?>/gi
const MARKDOWN_LINK_RE = /!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\(\s*<?([^)\s>]*)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g
const LINK_DEFINITION_RE = /^( {0,3})\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/gm

const MENTION_SIGNS = { '!': '', '@': '@', '#': '#' }

function showLink(url, label) {
  return label ? `${label} (${url})` : url
}

export function plainMarkdownText(text) {
  return text
    .replace(LINK_DEFINITION_RE, (_, indent, name, url) => `${indent}${name}: ${url}`)
    .replace(MARKDOWN_LINK_RE, (_, label, url) => showLink(url, label))
}

export function plainSlackText(text) {
  const plain = text
    .replace(SLACK_MENTION_RE, (_, sign, target, label) => `${MENTION_SIGNS[sign]}${label || target}`)
    .replace(SLACK_LINK_RE, (_, url, label) => showLink(url, label))

  return plainMarkdownText(plain)
}
