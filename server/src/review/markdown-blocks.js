const LINE_BREAK = /\r?\n/
const FENCE_OPEN_RE = /^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})/
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})\s*$/
const DETAILS_OPEN_RE = /^<details( open)?>$/
const DETAILS_CLOSE_RE = /^(<\/blockquote>)?<\/details>$/
const SUMMARY_RE = /^<summary>(.*)<\/summary>(<blockquote>)?$/

function closesFence(line, fence) {
  const close = FENCE_CLOSE_RE.exec(line)?.[1]

  return Boolean(close) && close[0] === fence[0] && close.length >= fence.length
}

function flush(state, blocks) {
  if (state.lines.length > 0) blocks.push(state.lines.join('\n'))

  state.lines = []
}

function readFencedLine(state, line) {
  if (closesFence(line, state.fence)) state.fence = null

  state.lines.push(line)
}

function readLine(state, line, blocks) {
  if (state.fence) return readFencedLine(state, line)

  const trimmed = line.trim()

  state.fence = FENCE_OPEN_RE.exec(line)?.[1] ?? null
  if (DETAILS_OPEN_RE.test(trimmed)) state.depth += 1
  if (DETAILS_CLOSE_RE.test(trimmed)) state.depth = Math.max(0, state.depth - 1)

  if (trimmed === '' && state.depth === 0) return flush(state, blocks)

  state.lines.push(line)
}

export function splitBlocks(text) {
  const blocks = []
  const state = { fence: null, depth: 0, lines: [] }

  for (const line of String(text ?? '').split(LINE_BREAK)) readLine(state, line, blocks)

  flush(state, blocks)

  return blocks
}

export function readDetails(block) {
  const lines = block.split('\n')
  const summary = SUMMARY_RE.exec(lines[1] ?? '')

  if (!DETAILS_OPEN_RE.test(lines[0]) || !summary || !DETAILS_CLOSE_RE.test(lines.at(-1))) return null

  return { summary: summary[1], content: lines.slice(2, -1).join('\n').trim() }
}

export function readFencedCode(text) {
  const block = splitBlocks(text).find(candidate => FENCE_OPEN_RE.test(candidate))

  if (!block) return null

  const lines = block.split('\n')
  const fence = FENCE_OPEN_RE.exec(lines[0])[1]

  if (lines.length < 2 || !closesFence(lines.at(-1), fence)) return null

  return lines.slice(1, -1).join('\n')
}
