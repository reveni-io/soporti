import { readDetails, readFencedCode, splitBlocks } from './markdown-blocks.js'
import { redactSecrets } from './output-guard.js'
import {
  REVIEW_KIND_LABELED,
  REVIEW_KIND_MENTION_COMMAND,
  REVIEW_KIND_REVIEW_REQUESTED,
  REVIEW_KIND_SYNCHRONIZE,
  REVIEW_SEVERITIES,
  REVIEW_WALKTHROUGH_MARKER,
} from '../constants.js'

const REVIEW_FOOTER = '<sub>Automated review by Soporti</sub>'
const WALKTHROUGH_HEADING = `${REVIEW_WALKTHROUGH_MARKER}\n## 📝 Walkthrough`
const APPROVED_HEADER_RE = /^✅ \*\*Approved\*\*:/
const ACTIONABLE_HEADER_RE = /^\*\*Actionable comments posted: \d+\*\*/
const TEXT_FINDING_SECTION_RE =
  /^(?:💬 Actionable comments|⚠️ Outside diff range comments|🧹 Nitpick comments) \((\d+)\)$/
const REVIEW_INFO_SUMMARY = 'ℹ️ Review info'
const TRIGGER_RE = /^- \*\*Trigger:\*\* (.+)$/m
const BADGES_SHAPE_RE = /^\*\*[^*\n]+\*\* \| \*\*[^*\n]+\*\*$/
const BADGES_RE = /^\*\*\S+ ([A-Za-z]+)\*\* \| \*\*\S+ ([A-Za-z]+)\*\*$/
const TITLE_RE = /^\*\*(.+)\*\*$/
const LOCATION_RE = /^(?: at line (\d+)| around lines (\d+) - (\d+))?: ([\s\S]+)$/
const MERGE_RISK_RE = /^\*\*Merge risk:\*\* \S+ (High|Medium|Unknown|Low) ·/m
const EFFORT_RE = /^\*\*Estimated review effort:\*\* \S+ (\d+) \(/m
const LAST_COMMIT_RE = /^<sub>Last reviewed commit: `([0-9a-f]+)`/
const EVIDENCE_SUMMARY = '🔍 Why this was flagged'
const SUGGESTION_SUMMARIES = new Set(['📝 Committable suggestion', '🛠️ Proposed fix'])
const PROMPT_SUMMARY = '🤖 Prompt for AI Agents'
const FINDING_SECTIONS = new Set([EVIDENCE_SUMMARY, ...SUGGESTION_SUMMARIES, PROMPT_SUMMARY])
const PROMPT_SEPARATOR = '\n\n'
const PROMPT_PATH_PREFIX = 'In @'
const KINDS_BY_TRIGGER = new Map([
  ['label', REVIEW_KIND_LABELED],
  ['mention', REVIEW_KIND_MENTION_COMMAND],
  ['push', REVIEW_KIND_SYNCHRONIZE],
  ['review request', REVIEW_KIND_REVIEW_REQUESTED],
])

function unreadable(reason) {
  return { error: reason }
}

function findSection(blocks, summary) {
  return blocks.map(readDetails).find(details => details?.summary === summary) ?? null
}

function countTextFindings(blocks) {
  return blocks
    .map(block => TEXT_FINDING_SECTION_RE.exec(readDetails(block)?.summary ?? ''))
    .reduce((total, match) => total + (match ? Number(match[1]) : 0), 0)
}

function readKind(blocks) {
  const facts = splitBlocks(findSection(blocks, REVIEW_INFO_SUMMARY)?.content)[0]
  const trigger = TRIGGER_RE.exec(facts ?? '')?.[1]

  return KINDS_BY_TRIGGER.get(trigger) ?? null
}

export function readPublishedReview(body) {
  const blocks = splitBlocks(body)

  if (blocks.at(-1)?.trim() !== REVIEW_FOOTER) return null

  const [header] = blocks
  const approved = APPROVED_HEADER_RE.test(header)

  if (!approved && !ACTIONABLE_HEADER_RE.test(header)) return unreadable('unknown header')

  return { value: { approved, kind: readKind(blocks), textFindings: countTextFindings(blocks) } }
}

function readLocation(prompt, path) {
  const prefix = `${PROMPT_PATH_PREFIX}${path}`
  const location = prompt.startsWith(prefix) ? LOCATION_RE.exec(prompt.slice(prefix.length)) : null

  if (!location) return null

  const [, singleLine, startLine, endLine, fixPrompt] = location
  const line = singleLine ?? endLine

  return { startLine: startLine ? Number(startLine) : null, line: line ? Number(line) : null, fixPrompt }
}

function readPrompt(section, path) {
  const code = section ? readFencedCode(section.content) : null
  const separator = code?.indexOf(PROMPT_SEPARATOR) ?? -1

  return separator < 0 ? null : readLocation(code.slice(separator + PROMPT_SEPARATOR.length), path)
}

function readSuggestion(sections) {
  const section = sections.find(details => SUGGESTION_SUMMARIES.has(details.summary))

  return section ? readFencedCode(section.content) : null
}

function splitFindingBlocks(blocks) {
  const end = blocks.findIndex(block => FINDING_SECTIONS.has(readDetails(block)?.summary))
  const rest = end < 0 ? [] : blocks.slice(end)

  return { text: blocks.slice(0, end < 0 ? blocks.length : end), sections: rest.map(readDetails).filter(Boolean) }
}

export function readPublishedFinding(body, path) {
  const { text, sections } = splitFindingBlocks(splitBlocks(body))
  const [badges, heading, ...paragraphs] = text

  if (!BADGES_SHAPE_RE.test(badges ?? '')) return null

  const [, category, severity] = BADGES_RE.exec(badges) ?? []
  const title = TITLE_RE.exec(heading ?? '')?.[1]
  const prompt = readPrompt(
    sections.find(details => details.summary === PROMPT_SUMMARY),
    path
  )

  if (!REVIEW_SEVERITIES.includes(severity?.toLowerCase()) || !title) return unreadable('unknown badges or title')
  if (!prompt) return unreadable('unknown prompt for AI agents')

  return {
    value: {
      severity: severity.toLowerCase(),
      category: category.toLowerCase(),
      path: redactSecrets(path),
      startLine: prompt.startLine,
      line: prompt.line,
      title: redactSecrets(title),
      body: redactSecrets(paragraphs.join('\n\n')),
      evidence: redactSecrets(sections.find(details => details.summary === EVIDENCE_SUMMARY)?.content ?? null),
      suggestion: redactSecrets(readSuggestion(sections)),
      fixPrompt: redactSecrets(prompt.fixPrompt),
    },
  }
}

function findRiskBlock(blocks) {
  return blocks.findLastIndex(block => MERGE_RISK_RE.test(block.split('\n')[0]))
}

export function readPublishedWalkthrough(body) {
  const blocks = splitBlocks(body)
  const riskAt = findRiskBlock(blocks)
  const commit = LAST_COMMIT_RE.exec(blocks.at(-1) ?? '')?.[1]

  if (blocks[0] !== WALKTHROUGH_HEADING) return null
  if (riskAt < 1) return unreadable('unknown merge risk')
  if (!commit) return unreadable('unknown last reviewed commit')

  const effort = EFFORT_RE.exec(blocks[riskAt])?.[1]

  return {
    value: {
      commit,
      risk: MERGE_RISK_RE.exec(blocks[riskAt])[1].toLowerCase(),
      effort: effort ? Number(effort) : null,
      summary: effort ? redactSecrets(blocks.slice(1, riskAt).join('\n\n')) : null,
    },
  }
}
