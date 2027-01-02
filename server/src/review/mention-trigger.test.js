import { describe, it, expect } from 'vitest'
import { detectMention } from './mention-trigger.js'

const REVIEWER = 'soporti-bot'
const PR_AUTHOR = 'pr-author'

function issuePayload(overrides = {}) {
  return {
    action: 'created',
    repository: { full_name: 'acme-io/app' },
    issue: {
      number: 7,
      title: 'Keep the cart scroll',
      user: { login: PR_AUTHOR },
      pull_request: { url: 'https://api.github.com/repos/acme-io/app/pulls/7' },
    },
    comment: {
      id: 100,
      body: 'Hey @soporti-bot, does this match sc-1234?',
      user: { login: 'dev' },
      author_association: 'MEMBER',
    },
    ...overrides,
  }
}

function reviewCommentPayload(overrides = {}) {
  return {
    action: 'created',
    repository: { full_name: 'acme-io/app' },
    pull_request: { number: 7, title: 'Round refunds down', user: { login: PR_AUTHOR } },
    comment: {
      id: 200,
      body: '@Soporti-Bot why is this rounded here?',
      user: { login: 'dev' },
      author_association: 'COLLABORATOR',
      path: 'src/refunds.js',
      line: 12,
      diff_hunk: '@@ -1 +1,2 @@',
      in_reply_to_id: 150,
    },
    ...overrides,
  }
}

describe('detectMention', () => {
  it('detects a mention in a PR conversation comment', () => {
    const mention = detectMention({ eventName: 'issue_comment', payload: issuePayload(), reviewerLogin: 'soporti-bot' })

    expect(mention).toEqual({
      kind: 'mention',
      channel: 'issue',
      repoFullName: 'acme-io/app',
      prNumber: 7,
      title: 'Keep the cart scroll',
      commentId: 100,
      commentBody: 'Hey @soporti-bot, does this match sc-1234?',
      commentAuthor: 'dev',
      requestedBy: 'dev',
      dedupeKey: 'acme-io/app#7@mention-100',
    })
  })

  it('detects a mention in a review thread comment, case-insensitively', () => {
    const mention = detectMention({
      eventName: 'pull_request_review_comment',
      payload: reviewCommentPayload(),
      reviewerLogin: 'soporti-bot',
    })

    expect(mention).toMatchObject({
      kind: 'mention',
      channel: 'review_thread',
      repoFullName: 'acme-io/app',
      prNumber: 7,
      title: 'Round refunds down',
      commentId: 200,
      path: 'src/refunds.js',
      line: 12,
      diffHunk: '@@ -1 +1,2 @@',
      inReplyToId: 150,
      dedupeKey: 'acme-io/app#7@mention-200',
    })
  })

  it('ignores comments authored by the reviewer itself (loop prevention)', () => {
    const payload = issuePayload()
    payload.comment.user.login = 'Soporti-Bot'

    expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' })).toBeNull()
  })

  it('ignores comments that do not really mention the login', () => {
    for (const body of [
      'no mention here',
      'ping @soporti-botX please',
      'mail me at jose@example.com',
      'ask @soporti-bot-ops about this', // hyphenated login is a different user
    ]) {
      const payload = issuePayload()
      payload.comment.body = body
      expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' })).toBeNull()
    }
  })

  it('ignores edited and deleted comment events (one mention, one reply)', () => {
    for (const action of ['edited', 'deleted']) {
      expect(
        detectMention({ eventName: 'issue_comment', payload: issuePayload({ action }), reviewerLogin: 'soporti-bot' })
      ).toBeNull()
    }
  })

  it('ignores comments on plain issues (not pull requests)', () => {
    const payload = issuePayload({ issue: { number: 7 } })
    expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' })).toBeNull()
  })

  it('ignores mentions until the reviewer login is resolved', () => {
    expect(detectMention({ eventName: 'issue_comment', payload: issuePayload(), reviewerLogin: null })).toBeNull()
  })

  it('ignores malformed repository names and unrelated events', () => {
    const payload = issuePayload({ repository: { full_name: 'not a repo' } })
    expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' })).toBeNull()
    expect(detectMention({ eventName: 'push', payload: issuePayload(), reviewerLogin: 'soporti-bot' })).toBeNull()
  })

  it('turns a review command from a collaborator into a review of the current head', () => {
    const payload = issuePayload()
    payload.comment.body = '@soporti-bot review'
    payload.comment.author_association = 'COLLABORATOR'

    const job = detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' })

    expect(job).toEqual({
      kind: 'mention_command',
      channel: 'issue',
      commentId: 100,
      repoFullName: 'acme-io/app',
      prNumber: 7,
      headSha: 'HEAD',
      requestedBy: 'dev',
      baseRef: '',
      title: 'Keep the cart scroll',
      body: '',
      authorLogin: '',
      draft: false,
      changedLines: 0,
      dedupeKey: 'acme-io/app#7@HEAD',
      supersedeKey: 'acme-io/app#7',
    })
  })

  it('names nobody as who asked when the author of the pull request asks a question or a review', () => {
    const question = issuePayload()
    question.comment.user = { login: PR_AUTHOR.toUpperCase() }
    const command = issuePayload()
    command.comment = { ...command.comment, body: `@${REVIEWER} review`, user: { login: PR_AUTHOR } }
    const threadQuestion = reviewCommentPayload()
    threadQuestion.comment.user = { login: PR_AUTHOR }

    expect(detectMention({ eventName: 'issue_comment', payload: question, reviewerLogin: REVIEWER })).toMatchObject({
      kind: 'mention',
      requestedBy: null,
    })
    expect(detectMention({ eventName: 'issue_comment', payload: command, reviewerLogin: REVIEWER })).toMatchObject({
      kind: 'mention_command',
      requestedBy: null,
    })
    expect(
      detectMention({ eventName: 'pull_request_review_comment', payload: threadQuestion, reviewerLogin: REVIEWER })
    ).toMatchObject({ kind: 'mention', requestedBy: null, commentAuthor: PR_AUTHOR })
  })

  it('accepts the review command in a review thread, case-insensitively and with trailing text', () => {
    const payload = reviewCommentPayload()
    payload.comment.body = '  @Soporti-Bot REVIEW please, I pushed the fix'
    payload.comment.author_association = 'OWNER'

    const job = detectMention({ eventName: 'pull_request_review_comment', payload, reviewerLogin: 'soporti-bot' })

    expect(job).toMatchObject({
      kind: 'mention_command',
      channel: 'review_thread',
      commentId: 200,
      prNumber: 7,
      title: 'Round refunds down',
      dedupeKey: 'acme-io/app#7@HEAD',
      supersedeKey: 'acme-io/app#7',
    })
  })

  it('redacts secrets from the PR title it carries', () => {
    const payload = issuePayload()
    payload.issue.title = 'Rotate ghp_abcdefghijklmnopqrstuvwxyz0123'

    expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' }).title).toBe(
      'Rotate [redacted]'
    )
  })

  it('accepts the review command from an organization member', () => {
    const payload = issuePayload()
    payload.comment.body = '@soporti-bot review\nthe second commit fixes the rounding'
    payload.comment.author_association = 'MEMBER'

    expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' }).kind).toBe(
      'mention_command'
    )
  })

  it('ignores mentions and review commands from authors who are not owners, members or collaborators', () => {
    for (const association of [
      'CONTRIBUTOR',
      'FIRST_TIME_CONTRIBUTOR',
      'FIRST_TIMER',
      'NONE',
      'MANNEQUIN',
      undefined,
    ]) {
      for (const body of ['@soporti-bot review', '@soporti-bot what is in the users table?']) {
        const issue = issuePayload()
        issue.comment.body = body
        issue.comment.author_association = association
        const thread = reviewCommentPayload()
        thread.comment.body = body
        thread.comment.author_association = association

        expect(detectMention({ eventName: 'issue_comment', payload: issue, reviewerLogin: 'soporti-bot' })).toBeNull()
        expect(
          detectMention({ eventName: 'pull_request_review_comment', payload: thread, reviewerLogin: 'soporti-bot' })
        ).toBeNull()
      }
    }
  })

  it('sends mentions that are not the exact command to the mention responder', () => {
    for (const body of [
      '@soporti-bot can you review the rounding?',
      'please @soporti-bot review this',
      '@soporti-bot reviewer?',
      '@soporti-bot reviewed it already?',
      '@soporti-bot review-ish question',
    ]) {
      const payload = issuePayload()
      payload.comment.body = body
      payload.comment.author_association = 'OWNER'

      expect(detectMention({ eventName: 'issue_comment', payload, reviewerLogin: 'soporti-bot' }).kind).toBe('mention')
    }
  })
})
