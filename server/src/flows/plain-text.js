import { redactSecrets } from '../review/output-guard.js'

const SLACK_MENTION_RE = /<([!@#])([^<>|]+)(?:\|([^<>]*))?>/g
const SLACK_LINK_RE = /<([a-z][a-z0-9+.-]*:[^<>|]+)(?:\|([^<>]*))?>/gi
const MARKDOWN_LINK_RE =
  /!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\(\s*<?([^)\s<>[\]]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g
const LINK_DEFINITION_RE = /^( {0,3})\[([^\]\n]+)\]:\s*<?(\S+?)>?(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?\s*$/gm

const LINK_OPENER_RE = /\]([(:])/g
const SLACK_TOKEN_OPENER_RE = /<(?=[!@#]|[a-z][a-z0-9+.-]*:)/gi
const BROKEN_LINK_OPENER = '] $1'
const BROKEN_SLACK_TOKEN_OPENER = '< '

const MENTION_SIGNS = { '!': '', '@': '@', '#': '#' }

function showLink(url, label) {
  return label ? `${label} (${url})` : url
}

export function plainMarkdownText(text) {
  const plain = text
    .replace(LINK_DEFINITION_RE, (_, indent, name, url) => `${indent}${name}: ${url}`)
    .replace(MARKDOWN_LINK_RE, (_, label, url) => showLink(url, label))

  return redactSecrets(plain).replace(LINK_OPENER_RE, BROKEN_LINK_OPENER)
}

export function plainSlackText(text) {
  const plain = text
    .replace(SLACK_MENTION_RE, (_, sign, target, label) => `${MENTION_SIGNS[sign]}${label || target}`)
    .replace(SLACK_LINK_RE, (_, url, label) => showLink(url, label))

  return plainMarkdownText(plain).replace(SLACK_TOKEN_OPENER_RE, BROKEN_SLACK_TOKEN_OPENER)
}
