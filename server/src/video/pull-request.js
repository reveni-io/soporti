import { getPullRequest, getPullRequestDetails } from '../github/client.js'
import { VIDEO_SOURCE_PULL_REQUEST } from '../constants.js'

const PULL_REQUEST_LINK_RE = /https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d{1,9})(?!\d)/i
const NOT_FOUND_STATUS = 404
const MAX_DESCRIPTION_LENGTH = 4000
const MAX_LISTED_FILES = 60
const ELLIPSIS = '…'

const PULL_REQUEST_UNAVAILABLE_ERROR =
  'Soporti cannot open that pull request. Check the link, and that its repo is one Soporti can read.'

export function findPullRequestLink(text) {
  const match = PULL_REQUEST_LINK_RE.exec(text)

  if (!match) return null

  return { repo: `${match[1]}/${match[2]}`, number: Number(match[3]) }
}

export async function resolvePullRequest(link, availableRepos, { signal } = {}) {
  const repo = availableRepos.find(name => name.toLowerCase() === link.repo.toLowerCase())

  if (!repo) return { error: PULL_REQUEST_UNAVAILABLE_ERROR }

  try {
    const pullRequest = await getPullRequest(repo, link.number, { signal })
    const source = { kind: VIDEO_SOURCE_PULL_REQUEST, repo, number: link.number }

    return { value: source, title: pullRequest.title, branch: pullRequest.head.ref }
  } catch (err) {
    if (err.status === NOT_FOUND_STATUS) return { error: PULL_REQUEST_UNAVAILABLE_ERROR }

    throw err
  }
}

function truncate(text, limit) {
  if (text.length <= limit) return text

  return `${text.slice(0, limit - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`
}

function describeState(details) {
  if (details.mergedAt) return 'merged'

  return details.state
}

function toChangedFile(file) {
  return { path: file.filename, status: file.status, additions: file.additions, deletions: file.deletions }
}

export async function loadPullRequest(source) {
  try {
    const details = await getPullRequestDetails(source.repo, source.number)

    return {
      title: details.title,
      description: truncate(details.body.trim(), MAX_DESCRIPTION_LENGTH),
      state: describeState(details),
      branch: details.headRef,
      files: details.files.slice(0, MAX_LISTED_FILES).map(toChangedFile),
      moreFiles: Math.max(details.files.length - MAX_LISTED_FILES, 0),
      isFileListCut: details.filesTruncated,
    }
  } catch (err) {
    console.error(
      '[videos] Failed to read the pull request of a video:',
      `${source.repo}#${source.number}`,
      err.message
    )

    return null
  }
}
