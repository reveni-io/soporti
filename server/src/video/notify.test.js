import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../config.js', () => ({ default: { publicUrl: 'https://soporti.acme.com' } }))
vi.mock('../db/users.js', () => ({ findUserById: vi.fn() }))
vi.mock('../slack/settings.js', () => ({ isSlackConfigured: vi.fn() }))
vi.mock('../slack/client.js', () => ({ postDirectMessage: vi.fn() }))
vi.mock('../push/notify.js', async importOriginal => ({ ...(await importOriginal()), notifyUser: vi.fn() }))

const { findUserById } = await import('../db/users.js')
const { isSlackConfigured } = await import('../slack/settings.js')
const { postDirectMessage } = await import('../slack/client.js')
const { notifyUser } = await import('../push/notify.js')
const { notifyExportOutcome, notifyVersionOutcome } = await import('./notify.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const JOB = { videoId: VIDEO_ID, version: 2, video: { userId: 7, title: 'Share a report in one click' } }

beforeEach(() => {
  vi.clearAllMocks()
  isSlackConfigured.mockResolvedValue(true)
  findUserById.mockResolvedValue({ id: 7, slackId: 'U0123ABCD', email: 'ana@acme.com' })
  postDirectMessage.mockResolvedValue({ channel: 'D1', ts: '1' })
  notifyUser.mockResolvedValue(1)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('notifyVersionOutcome', () => {
  it('DMs the owner the title, the version, the duration and the link when a version is ready', async () => {
    const sent = await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 62_000 })

    expect(sent).toEqual({ slack: true, pushed: 1 })
    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: 'U0123ABCD', email: 'ana@acme.com' },
      `Your video *Share a report in one click* is ready: version 2, 1:02.\nhttps://soporti.acme.com/videos/${VIDEO_ID}`
    )
  })

  it('DMs a Slack-only owner by their Slack id', async () => {
    findUserById.mockResolvedValue({ id: 7, slackId: 'U0999ZZZZ', email: null })

    const sent = await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 7000 })

    expect(sent.slack).toBe(true)
    expect(findUserById).toHaveBeenCalledWith(7)
    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage.mock.calls[0][0]).toEqual({ slackId: 'U0999ZZZZ', email: null })
  })

  it('DMs the failure in one sentence when a version fails', async () => {
    await notifyVersionOutcome({ job: JOB, status: 'failed', error: 'The page threw on boot.' })

    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: 'U0123ABCD', email: 'ana@acme.com' },
      `Version 2 of your video *Share a report in one click* failed: The page threw on boot.\nhttps://soporti.acme.com/videos/${VIDEO_ID}`
    )
  })

  it('logs and skips when Slack is not configured', async () => {
    isSlackConfigured.mockResolvedValue(false)

    const sent = await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 1000 })

    expect(sent.slack).toBe(false)
    expect(findUserById).not.toHaveBeenCalled()
    expect(postDirectMessage).not.toHaveBeenCalled()
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('Slack is not configured'))
  })

  it('logs and skips when the owner has neither a Slack id nor an email', async () => {
    findUserById.mockResolvedValue({ id: 7, slackId: null, email: null })

    const sent = await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 1000 })

    expect(sent.slack).toBe(false)
    expect(postDirectMessage).not.toHaveBeenCalled()
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('has no Slack id or email'))
  })

  it('logs and skips when Slack cannot find the owner', async () => {
    postDirectMessage.mockRejectedValue(new Error('No Slack user has that email address.'))

    const sent = await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 1000 })

    expect(sent.slack).toBe(false)
    expect(console.log).toHaveBeenCalledWith(
      `[videos] Could not DM the owner of video ${VIDEO_ID} on Slack: No Slack user has that email address.`
    )
  })

  it('pushes the ready version to the devices of the owner, with a link to the video', async () => {
    await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 62_000 })

    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Your video is ready',
      body: '"Share a report in one click", version 2 (1:02).',
      url: `/videos/${VIDEO_ID}`,
      tag: `video-${VIDEO_ID}`,
    })
  })

  it('pushes the failure of a version to the devices of the owner', async () => {
    await notifyVersionOutcome({ job: JOB, status: 'failed', error: 'The page threw on boot.' })

    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'A video version failed',
      body: 'Version 2 of "Share a report in one click" failed: The page threw on boot.',
      url: `/videos/${VIDEO_ID}`,
      tag: `video-${VIDEO_ID}`,
    })
  })

  it('pushes even when Slack is not configured', async () => {
    isSlackConfigured.mockResolvedValue(false)
    notifyUser.mockResolvedValue(2)

    const sent = await notifyVersionOutcome({ job: JOB, status: 'ready', durationMs: 1000 })

    expect(sent).toEqual({ slack: false, pushed: 2 })
    expect(notifyUser).toHaveBeenCalledTimes(1)
  })
})

describe('notifyExportOutcome', () => {
  it('DMs and pushes a short notice when the MP4 is ready', async () => {
    const sent = await notifyExportOutcome({ job: JOB, status: 'ready' })

    expect(sent).toEqual({ slack: true, pushed: 1 })
    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: 'U0123ABCD', email: 'ana@acme.com' },
      `The MP4 of version 2 of *Share a report in one click* is ready.\nhttps://soporti.acme.com/videos/${VIDEO_ID}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Your MP4 is ready',
      body: '"Share a report in one click", version 2.',
      url: `/videos/${VIDEO_ID}`,
      tag: `video-${VIDEO_ID}`,
    })
  })

  it('DMs and pushes the reason when the export fails', async () => {
    await notifyExportOutcome({ job: JOB, status: 'failed', error: 'ffmpeg exited with code 1.' })

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: 'U0123ABCD', email: 'ana@acme.com' },
      `The MP4 of version 2 of *Share a report in one click* failed: ffmpeg exited with code 1.\nhttps://soporti.acme.com/videos/${VIDEO_ID}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'An MP4 export failed',
      body: 'The MP4 of version 2 of "Share a report in one click" failed: ffmpeg exited with code 1.',
      url: `/videos/${VIDEO_ID}`,
      tag: `video-${VIDEO_ID}`,
    })
  })
})
