import {
  getPullRequest,
  listIssueComments,
  listReviewComments,
  createIssueComment,
  createReviewCommentReply,
} from '../github/client.js'
import { acquireWorkspace } from './workspace.js'
import { loadPullRequestContext, refreshTrigger } from './pr-context.js'
import { runMentionAgent } from './mention-agent.js'
import { redactSecrets } from './output-guard.js'

export async function runMention(mention, { logger = console, reviewerLogin = null, signal } = {}) {
  const { repoFullName, prNumber, dedupeKey } = mention
  logger.log(`[review] Replying to ${dedupeKey} (${mention.channel})`)

  let workspace = null
  try {
    const pr = await getPullRequest(repoFullName, prNumber)
    workspace = await acquireWorkspace(repoFullName, prNumber, logger)
    const [thread, context] = await Promise.all([
      loadThread(mention, logger),
      loadContext(refreshTrigger(mention, pr), { workspace, reviewerLogin, logger }),
    ])

    const reply = await runMentionAgent({
      mention,
      pr,
      thread,
      rootPath: workspace?.localPath ?? null,
      context,
    })

    signal?.throwIfAborted()

    const body = redactSecrets(`${quoteTrigger(mention)}\n\n${reply}`)
    if (mention.channel === 'review_thread') {
      await createReviewCommentReply(repoFullName, prNumber, mention.commentId, body)
    } else {
      await createIssueComment(repoFullName, prNumber, body)
    }

    logger.log(`[review] Replied to ${dedupeKey}`)
  } catch (err) {
    if (signal?.aborted) {
      logger.log(`[review] Stopped replying to ${dedupeKey}: the server is shutting down; posting nothing`)
      return
    }

    logger.error(`[review] Failed to reply to ${dedupeKey}:`, err)
    await postMentionFailure(mention, logger)
  } finally {
    await workspace?.release()
  }
}

export async function postMentionFailure(mention, logger) {
  const { repoFullName, prNumber, channel, commentId, dedupeKey } = mention
  const notice = '⚠️ Soporti could not reply to the mention. Mention it again to retry.'
  try {
    if (channel === 'review_thread') {
      await createReviewCommentReply(repoFullName, prNumber, commentId, notice)
    } else {
      await createIssueComment(repoFullName, prNumber, notice)
    }
  } catch (commentErr) {
    logger.error(`[review] Could not post the mention-failure notice for ${dedupeKey}:`, commentErr)
  }
}

const MAX_QUOTE_CHARS = 300

function quoteTrigger(mention) {
  let text = mention.commentBody.replace(/\r\n/g, '\n').trim()
  if (text.length > MAX_QUOTE_CHARS) text = `${text.slice(0, MAX_QUOTE_CHARS)}…`
  const [first, ...rest] = text.split('\n')
  return [`> **${mention.commentAuthor}**: ${first}`, ...rest.map(line => `> ${line}`)].join('\n')
}

async function loadContext(trigger, { workspace, reviewerLogin, logger }) {
  try {
    return await loadPullRequestContext(trigger, { workspace, reviewerLogin, logger })
  } catch (err) {
    logger.warn(
      `[review] Could not load the PR context for ${trigger.dedupeKey} (${err.message}); replying from the PR description and the thread`
    )
    return null
  }
}

async function loadThread(mention, logger) {
  try {
    if (mention.channel === 'review_thread') {
      const all = await listReviewComments(mention.repoFullName, mention.prNumber)
      const rootId = mention.inReplyToId ?? mention.commentId
      return all.filter(c => (c.id === rootId || c.in_reply_to_id === rootId) && c.id !== mention.commentId)
    }

    const all = await listIssueComments(mention.repoFullName, mention.prNumber)
    return all.filter(c => c.id !== mention.commentId)
  } catch (err) {
    logger.warn(
      `[review] Could not load the thread for ${mention.dedupeKey} (${err.message}); replying from the mention alone`
    )
    return []
  }
}
