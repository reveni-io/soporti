import { Octokit } from '@octokit/rest'
import {
  COMMIT_FILES_PER_PAGE,
  DEFAULT_COMMIT_RESULTS,
  MAX_COMMIT_RESULTS,
  MAX_MERGED_PULL_REQUEST_PAGES,
  MAX_PATCH_CHARS,
  MAX_PULL_REQUEST_FILES,
  MERGED_PULL_REQUESTS_PAGE_SIZE,
  PR_STATE_OPEN,
} from '../constants.js'
import { getGithubToken } from './settings.js'
import { parseRepo } from './sanitize.js'

const REVIEW_THREADS_PER_PAGE = 100
const COMMENTS_PER_REVIEW_THREAD = 100
const GRAPHQL_OPEN_STATE = 'OPEN'
const PR_STATE_CLOSED = 'closed'

const REVIEW_THREADS_QUERY = `query ($owner: String!, $repo: String!, $number: Int!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      state
      mergedAt
      closedAt
      updatedAt
      reviewThreads(first: ${REVIEW_THREADS_PER_PAGE}, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          isResolved
          isOutdated
          resolvedBy { login }
          path
          line
          originalLine
          comments(first: ${COMMENTS_PER_REVIEW_THREAD}) {
            pageInfo {
              hasNextPage
            }
            nodes {
              fullDatabaseId
              author { login }
              authorAssociation
              body
              url
              createdAt
              updatedAt
            }
          }
        }
      }
    }
  }
}`

const RESOLVE_REVIEW_THREAD_MUTATION = `mutation ($threadId: ID!) {
  resolveReviewThread(input: { threadId: $threadId }) {
    thread { id }
  }
}`

const SEARCH_PAGE_SIZE = 100
const SEARCH_RESULTS_LIMIT = 1000

const REVIEWED_PULL_REQUESTS_QUERY = `query ($query: String!, $cursor: String) {
  search(query: $query, type: ISSUE, first: ${SEARCH_PAGE_SIZE}, after: $cursor) {
    issueCount
    pageInfo {
      hasNextPage
      endCursor
    }
    nodes {
      ... on PullRequest {
        number
        title
        state
        createdAt
        updatedAt
        mergedAt
        closedAt
        additions
        deletions
        changedFiles
        headRefName
        headRefOid
        repository { nameWithOwner }
      }
    }
  }
}`

const PATH_HISTORY_LIMIT = 20
const PULL_REQUEST_REVIEWS_LIMIT = 30
const COLLABORATION_LIMIT = 50
const PUSH_PERMISSIONS = new Set(['admin', 'write'])
const NEXT_LINK_RE = /rel="next"/

let octokitInstance = null
let octokitInstanceToken = null

async function getOctokit() {
  const token = await getGithubToken()
  if (!token) {
    throw new Error('GitHub token not configured. Set it in the admin panel (GitHub section).')
  }
  if (!octokitInstance || octokitInstanceToken !== token) {
    octokitInstance = new Octokit({ auth: token })
    octokitInstanceToken = token
  }
  return octokitInstance
}

function parseTimestamp(value, label) {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) throw new Error(`Invalid ${label}: "${value}".`)

  return time
}

function parseWindow({ since, until }) {
  const sinceTime = parseTimestamp(since, 'since timestamp')
  const untilTime = until === null ? null : parseTimestamp(until, 'until timestamp')

  if (untilTime !== null && untilTime < sinceTime) {
    throw new Error('The until timestamp must be after the since timestamp.')
  }

  return { sinceTime, untilTime }
}

function isWithinWindow(timestamp, sinceTime, untilTime) {
  const time = Date.parse(timestamp)
  if (!Number.isFinite(time)) return false

  return time >= sinceTime && (untilTime === null || time <= untilTime)
}

function isOlderThan(timestamp, sinceTime) {
  const time = Date.parse(timestamp)

  return Number.isFinite(time) && time < sinceTime
}

function clampCommitsPerPage(perPage) {
  if (!Number.isFinite(perPage)) return DEFAULT_COMMIT_RESULTS

  return Math.min(MAX_COMMIT_RESULTS, Math.max(1, Math.floor(perPage)))
}

function summarizeFile(file) {
  const patch = typeof file.patch === 'string' ? file.patch : ''

  return {
    filename: file.filename,
    status: file.status,
    additions: file.additions ?? 0,
    deletions: file.deletions ?? 0,
    changes: file.changes ?? 0,
    previousFilename: file.previous_filename ?? null,
    patch: patch.slice(0, MAX_PATCH_CHARS),
    patchTruncated: patch.length > MAX_PATCH_CHARS,
  }
}

function summarizeCommit(commit) {
  const message = commit.commit?.message ?? ''
  const author = commit.commit?.author ?? {}
  const authoredAt = author.date ?? ''
  const committedAt = commit.commit?.committer?.date ?? authoredAt

  return {
    sha: commit.sha,
    shortSha: commit.sha.slice(0, 7),
    author: author.name ?? '',
    email: author.email ?? '',
    authoredAt,
    committedAt,
    date: committedAt,
    subject: message.split('\n')[0],
    message,
    url: commit.html_url,
  }
}

function summarizePullRequest(pullRequest) {
  return {
    number: pullRequest.number,
    title: pullRequest.title,
    body: pullRequest.body ?? '',
    author: pullRequest.user?.login ?? '',
    state: pullRequest.state,
    mergedAt: pullRequest.merged_at ?? null,
    url: pullRequest.html_url,
    baseRef: pullRequest.base?.ref ?? '',
    headRef: pullRequest.head?.ref ?? '',
    mergeCommitSha: pullRequest.merge_commit_sha ?? null,
  }
}

function collectMergedPullRequests(pullRequests, sinceTime, untilTime) {
  return pullRequests
    .filter(pullRequest => pullRequest.merged_at)
    .filter(pullRequest => isWithinWindow(pullRequest.merged_at, sinceTime, untilTime))
    .map(summarizePullRequest)
}

function trimTrailingSlashes(value) {
  let end = value.length
  while (end > 0 && value[end - 1] === '/') end -= 1

  return value.slice(0, end)
}

function filterFiles(files, pathPrefix) {
  if (!pathPrefix) return files

  const prefix = trimTrailingSlashes(pathPrefix)

  return files.filter(file => file.filename === prefix || file.filename.startsWith(`${prefix}/`))
}

export async function getAuthenticatedUser() {
  const octokit = await getOctokit()
  const { data } = await octokit.users.getAuthenticated()

  return { login: data.login, id: data.id, name: data.name ?? null }
}

export async function getAuthenticatedLogin() {
  const { login } = await getAuthenticatedUser()
  return login
}

export async function getRepository(repoFullName) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.repos.get({ owner, repo })
  return { fullName: data.full_name }
}

export async function getFileText(repoFullName, filePath, ref) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.repos.getContent({ owner, repo, path: filePath, ref, mediaType: { format: 'raw' } })

  return data
}

export async function getPullRequest(repoFullName, prNumber, { signal } = {}) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.pulls.get({ owner, repo, pull_number: prNumber, request: { signal } })

  return data
}

export async function createPullRequest(repoFullName, { title, body, head, base }) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.pulls.create({ owner, repo, title, body, head, base, draft: true })

  return { number: data.number, url: data.html_url, title: data.title, draft: data.draft }
}

export async function listPullRequestFiles(repoFullName, prNumber) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const results = []
  const perPage = 100
  let page = 1

  while (true) {
    const { data } = await octokit.pulls.listFiles({
      owner,
      repo,
      pull_number: prNumber,
      per_page: perPage,
      page,
    })

    results.push(...data)
    if (data.length < perPage) break
    page++
  }

  return results
}

export async function listMergedPullRequests(repoFullName, { since, until = null } = {}) {
  const { sinceTime, untilTime } = parseWindow({ since, until })
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const pullRequests = []
  let truncated = false

  for (let page = 1; page <= MAX_MERGED_PULL_REQUEST_PAGES; page++) {
    const { data, headers } = await octokit.pulls.list({
      owner,
      repo,
      state: 'closed',
      sort: 'updated',
      direction: 'desc',
      per_page: MERGED_PULL_REQUESTS_PAGE_SIZE,
      page,
    })

    pullRequests.push(...collectMergedPullRequests(data, sinceTime, untilTime))

    if (data.length < MERGED_PULL_REQUESTS_PAGE_SIZE) break
    if (isOlderThan(data.at(-1)?.updated_at, sinceTime)) break
    if (page === MAX_MERGED_PULL_REQUEST_PAGES) {
      truncated = NEXT_LINK_RE.test(String(headers?.link ?? ''))
    }
  }

  return { pullRequests, truncated }
}

export async function getPullRequestDetails(repoFullName, prNumber, { pathPrefix = '' } = {}) {
  const [pullRequest, apiFiles] = await Promise.all([
    getPullRequest(repoFullName, prNumber),
    listPullRequestFiles(repoFullName, prNumber),
  ])

  return {
    ...summarizePullRequest(pullRequest),
    files: filterFiles(apiFiles, pathPrefix).map(summarizeFile),
    filesTruncated: apiFiles.length >= MAX_PULL_REQUEST_FILES,
  }
}

export async function listCommits(
  repoFullName,
  { since, until = null, path = '', branch = '', perPage = DEFAULT_COMMIT_RESULTS, page = 1 } = {}
) {
  parseWindow({ since, until })
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.repos.listCommits({
    owner,
    repo,
    sha: branch || undefined,
    path: path || undefined,
    since,
    until: until ?? undefined,
    per_page: clampCommitsPerPage(perPage),
    page,
  })

  return data.map(summarizeCommit)
}

export async function getCommit(repoFullName, sha, { pathPrefix = '', page = 1 } = {}) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data, headers } = await octokit.repos.getCommit({
    owner,
    repo,
    ref: sha,
    per_page: COMMIT_FILES_PER_PAGE,
    page,
  })
  const apiFiles = data.files ?? []
  const files = filterFiles(apiFiles, pathPrefix).map(summarizeFile)

  return {
    ...summarizeCommit(data),
    stats: {
      additions: data.stats?.additions ?? 0,
      deletions: data.stats?.deletions ?? 0,
      total: data.stats?.total ?? 0,
    },
    files,
    page,
    hasMoreFiles: NEXT_LINK_RE.test(String(headers?.link ?? '')),
  }
}

export async function createPullRequestReview(repoFullName, prNumber, { commitId, body, event, comments }) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const params = {
    owner,
    repo,
    pull_number: prNumber,
    commit_id: commitId,
    body,
    event,
  }
  if (comments?.length > 0) params.comments = comments

  const { data } = await octokit.pulls.createReview(params)
  return data
}

export async function createIssueComment(repoFullName, issueNumber, body) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.issues.createComment({ owner, repo, issue_number: issueNumber, body })
  return data
}

export async function updateIssueComment(repoFullName, commentId, body) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.issues.updateComment({ owner, repo, comment_id: commentId, body })
  return data
}

export async function listIssueComments(repoFullName, issueNumber) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  return paginate(page => octokit.issues.listComments({ owner, repo, issue_number: issueNumber, per_page: 100, page }))
}

export async function listReviewComments(repoFullName, prNumber) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  return paginate(page => octokit.pulls.listReviewComments({ owner, repo, pull_number: prNumber, per_page: 100, page }))
}

export async function listCommentsOfReview(repoFullName, prNumber, reviewId) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const review = { owner, repo, pull_number: prNumber, review_id: reviewId, per_page: 100 }

  return paginate(page => octokit.pulls.listCommentsForReview({ ...review, page }))
}

export async function listPullRequestReviews(repoFullName, prNumber) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  return paginate(page => octokit.pulls.listReviews({ owner, repo, pull_number: prNumber, per_page: 100, page }))
}

function summarizeThreadComment(comment) {
  return {
    databaseId: comment.fullDatabaseId ?? null,
    author: comment.author?.login ?? '',
    authorAssociation: comment.authorAssociation ?? null,
    body: comment.body ?? '',
    url: comment.url ?? null,
    createdAt: comment.createdAt ?? null,
    updatedAt: comment.updatedAt ?? null,
  }
}

function summarizeReviewThread(thread) {
  return {
    id: thread.id,
    isResolved: Boolean(thread.isResolved),
    isOutdated: Boolean(thread.isOutdated),
    resolvedBy: thread.resolvedBy?.login ?? null,
    path: thread.path,
    line: thread.line ?? thread.originalLine ?? null,
    hasAllComments: thread.comments?.pageInfo?.hasNextPage === false,
    comments: (thread.comments?.nodes ?? []).map(summarizeThreadComment),
  }
}

function summarizeThreadsPullRequest(prNumber, pullRequest) {
  return {
    number: prNumber,
    state: pullRequest.state === GRAPHQL_OPEN_STATE ? PR_STATE_OPEN : PR_STATE_CLOSED,
    merged_at: pullRequest.mergedAt ?? null,
    closed_at: pullRequest.closedAt ?? null,
    updated_at: pullRequest.updatedAt,
  }
}

async function readReviewThreadsPage(octokit, { owner, repo, prNumber, cursor }) {
  const data = await octokit.graphql(REVIEW_THREADS_QUERY, { owner, repo, number: prNumber, cursor })
  const pullRequest = data.repository?.pullRequest

  if (!pullRequest) throw new Error(`Could not read the pull request ${owner}/${repo}#${prNumber}.`)

  return pullRequest
}

export async function listReviewThreads(repoFullName, prNumber) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const threads = []
  let cursor = null
  let pullRequest

  do {
    pullRequest = await readReviewThreadsPage(octokit, { owner, repo, prNumber, cursor })

    const { nodes, pageInfo } = pullRequest.reviewThreads

    if (pageInfo.hasNextPage && !pageInfo.endCursor) {
      throw new Error(`Could not read every review thread of ${repoFullName}#${prNumber}.`)
    }

    threads.push(...nodes.map(summarizeReviewThread))
    cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null
  } while (cursor)

  return { pullRequest: summarizeThreadsPullRequest(prNumber, pullRequest), threads }
}

export async function updateReviewComment(repoFullName, commentId, body) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.pulls.updateReviewComment({ owner, repo, comment_id: commentId, body })
  return data
}

export async function resolveReviewThread(threadId) {
  const octokit = await getOctokit()
  await octokit.graphql(RESOLVE_REVIEW_THREAD_MUTATION, { threadId })
}

export async function compareCommits(repoFullName, baseSha, headSha) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.repos.compareCommitsWithBasehead({ owner, repo, basehead: `${baseSha}...${headSha}` })
  return {
    status: data.status,
    aheadBy: data.ahead_by ?? 0,
    files: data.files ?? [],
    mergeBaseSha: data.merge_base_commit?.sha ?? null,
  }
}

export async function listCheckRuns(repoFullName, ref) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.checks.listForRef({ owner, repo, ref, per_page: 100 })

  return (data.check_runs ?? []).map(run => ({
    name: run.name,
    status: run.status,
    conclusion: run.conclusion ?? null,
    title: run.output?.title ?? '',
    summary: run.output?.summary ?? '',
  }))
}

export async function listCommitStatuses(repoFullName, ref) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.repos.getCombinedStatusForRef({ owner, repo, ref, per_page: 100 })

  return (data.statuses ?? []).map(status => ({
    context: status.context,
    state: status.state,
    description: status.description ?? '',
  }))
}

export async function createReviewCommentReply(repoFullName, prNumber, commentId, body) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.pulls.createReplyForReviewComment({
    owner,
    repo,
    pull_number: prNumber,
    comment_id: commentId,
    body,
  })
  return data
}

export async function createIssueReaction(repoFullName, issueNumber, content) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.reactions.createForIssue({ owner, repo, issue_number: issueNumber, content })
  return data
}

export async function deleteIssueReaction(repoFullName, issueNumber, reactionId) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  await octokit.reactions.deleteForIssue({ owner, repo, issue_number: issueNumber, reaction_id: reactionId })
}

export async function createIssueCommentReaction(repoFullName, commentId, content) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.reactions.createForIssueComment({ owner, repo, comment_id: commentId, content })
  return data
}

export async function createReviewCommentReaction(repoFullName, commentId, content) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const { data } = await octokit.reactions.createForPullRequestReviewComment({
    owner,
    repo,
    comment_id: commentId,
    content,
  })
  return data
}

export async function listPathReviewers(repoFullName, ref, paths, { since, limit = PATH_HISTORY_LIMIT }) {
  if (paths.length === 0) return []

  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)
  const definitions = paths.map((_, index) => `$p${index}: String!`).join(', ')
  const fields = paths
    .map((_, index) => {
      return `f${index}: history(first: ${limit}, path: $p${index}, since: $since) { nodes { associatedPullRequests(first: 1) { nodes { number reviews(first: ${PULL_REQUEST_REVIEWS_LIMIT}) { nodes { author { login } } } } } } }`
    })
    .join('\n')
  const query = `query ($owner: String!, $repo: String!, $ref: String!, $since: GitTimestamp!, ${definitions}) {
  repository(owner: $owner, name: $repo) { object(expression: $ref) { ... on Commit { ${fields} } } }
}`
  const variables = Object.fromEntries(paths.map((path, index) => [`p${index}`, path]))
  const data = await octokit.graphql(query, { owner, repo, ref, since, ...variables })
  const commit = data.repository?.object ?? {}

  return paths.map((path, index) => ({
    path,
    pullRequests: (commit[`f${index}`]?.nodes ?? [])
      .flatMap(node => node.associatedPullRequests?.nodes ?? [])
      .map(pullRequest => ({
        number: pullRequest.number,
        reviewers: (pullRequest.reviews?.nodes ?? []).map(review => review.author?.login).filter(Boolean),
      })),
  }))
}

export async function listCollaborators(owner, login, since) {
  const octokit = await getOctokit()
  const data = await octokit.graphql(
    `query ($authored: String!, $reviewed: String!) {
  authored: search(query: $authored, type: ISSUE, first: ${COLLABORATION_LIMIT}) { nodes { ... on PullRequest { reviews(first: ${PULL_REQUEST_REVIEWS_LIMIT}) { nodes { author { login } } } } } }
  reviewed: search(query: $reviewed, type: ISSUE, first: ${COLLABORATION_LIMIT}) { nodes { ... on PullRequest { author { login } } } }
}`,
    {
      authored: `is:pr user:${owner} author:${login} updated:>=${since}`,
      reviewed: `is:pr user:${owner} reviewed-by:${login} -author:${login} updated:>=${since}`,
    }
  )
  const reviewers = (data.authored?.nodes ?? []).flatMap(pullRequest => pullRequest.reviews?.nodes ?? [])
  const logins = [...reviewers, ...(data.reviewed?.nodes ?? [])].map(node => node.author?.login).filter(Boolean)

  return [...new Set(logins)]
}

export async function countReviewsSince(owner, logins, since) {
  if (logins.length === 0) return new Map()

  const octokit = await getOctokit()
  const definitions = logins.map((_, index) => `$q${index}: String!`).join(', ')
  const fields = logins.map((_, index) => `r${index}: search(query: $q${index}, type: ISSUE, first: 1) { issueCount }`)
  const variables = Object.fromEntries(
    logins.map((login, index) => [
      `q${index}`,
      `is:pr user:${owner} reviewed-by:${login} -author:${login} updated:>=${since}`,
    ])
  )
  const data = await octokit.graphql(`query (${definitions}) {\n${fields.join('\n')}\n}`, variables)

  return new Map(logins.map((login, index) => [login, data[`r${index}`]?.issueCount ?? 0]))
}

function summarizeFoundPullRequest(node) {
  return {
    repoFullName: node.repository.nameWithOwner,
    pullRequest: {
      number: node.number,
      title: node.title,
      state: node.state === GRAPHQL_OPEN_STATE ? PR_STATE_OPEN : PR_STATE_CLOSED,
      created_at: node.createdAt,
      updated_at: node.updatedAt,
      merged_at: node.mergedAt ?? null,
      closed_at: node.closedAt ?? null,
      additions: node.additions,
      deletions: node.deletions,
      changed_files: node.changedFiles,
      head: { ref: node.headRefName, sha: node.headRefOid },
    },
  }
}

export async function searchReviewedPullRequests(login, { from, to }) {
  const octokit = await getOctokit()
  const updated = to ? `${from.toISOString()}..${to.toISOString()}` : `>=${from.toISOString()}`
  const query = `is:pr reviewed-by:${login} updated:${updated} sort:updated-asc`
  const found = []
  let cursor = null

  do {
    const { search } = await octokit.graphql(REVIEWED_PULL_REQUESTS_QUERY, { query, cursor })

    if (search.issueCount > SEARCH_RESULTS_LIMIT) return { total: search.issueCount, pullRequests: null }

    found.push(...search.nodes.filter(node => node?.repository).map(summarizeFoundPullRequest))
    cursor = search.pageInfo.hasNextPage ? search.pageInfo.endCursor : null
  } while (cursor)

  return { total: found.length, pullRequests: found }
}

export async function getRateLimits() {
  const octokit = await getOctokit()
  const { data } = await octokit.rateLimit.get()

  return [data.resources.core, data.resources.graphql].map(({ remaining, reset }) => ({ remaining, reset }))
}

export async function canPushToRepository(repoFullName, login) {
  const octokit = await getOctokit()
  const { owner, repo } = parseRepo(repoFullName)

  try {
    const { data } = await octokit.repos.getCollaboratorPermissionLevel({ owner, repo, username: login })
    return PUSH_PERMISSIONS.has(data.permission)
  } catch (err) {
    if (err.status === 404) return false
    throw err
  }
}

async function paginate(fetchPage) {
  const results = []
  const perPage = 100
  let page = 1

  while (true) {
    const { data } = await fetchPage(page)
    results.push(...data)
    if (data.length < perPage) break
    page++
  }

  return results
}

export async function listRepos({ signal } = {}) {
  const octokit = await getOctokit()
  const results = []
  const perPage = 100
  let page = 1

  while (true) {
    const { data } = await octokit.repos.listForAuthenticatedUser({
      per_page: perPage,
      page,
      sort: 'updated',
      request: { signal },
    })

    for (const repo of data) {
      results.push({
        fullName: repo.full_name,
        description: repo.description || '',
        language: repo.language,
        defaultBranch: repo.default_branch,
      })
    }

    if (data.length < perPage) break
    page++
  }

  return results
}
