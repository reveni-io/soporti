import config from '../config.js'
import { findUserById } from '../db/users.js'
import { notifyUser, videoTarget } from '../push/notify.js'
import { isSlackConfigured } from '../slack/settings.js'
import { postDirectMessage } from '../slack/client.js'
import { formatClock } from './progress.js'
import { MS_PER_SECOND, VIDEO_STATUS_READY } from '../constants.js'

const READY_TITLE = 'Your video is ready'
const FAILED_TITLE = 'A video version failed'
const EXPORTED_TITLE = 'Your MP4 is ready'
const EXPORT_FAILED_TITLE = 'An MP4 export failed'

function formatDuration(durationMs) {
  return formatClock(durationMs / MS_PER_SECOND)
}

function videoUrl(videoId) {
  return `${config.publicUrl}/videos/${videoId}`
}

function buildOutcomeMessage({ job, status, durationMs, error }) {
  const { title } = job.video
  const link = videoUrl(job.videoId)

  if (status === VIDEO_STATUS_READY) {
    return `Your video *${title}* is ready: version ${job.version}, ${formatDuration(durationMs)}.\n${link}`
  }
  return `Version ${job.version} of your video *${title}* failed: ${error}\n${link}`
}

function buildPushMessage({ job, status, durationMs, error }) {
  const { title } = job.video

  if (status === VIDEO_STATUS_READY) {
    return { title: READY_TITLE, body: `"${title}", version ${job.version} (${formatDuration(durationMs)}).` }
  }

  return { title: FAILED_TITLE, body: `Version ${job.version} of "${title}" failed: ${error}` }
}

function buildExportMessage({ job, status, error }) {
  const { title } = job.video
  const link = videoUrl(job.videoId)

  if (status === VIDEO_STATUS_READY) return `The MP4 of version ${job.version} of *${title}* is ready.\n${link}`

  return `The MP4 of version ${job.version} of *${title}* failed: ${error}\n${link}`
}

function buildExportPush({ job, status, error }) {
  const { title } = job.video

  if (status === VIDEO_STATUS_READY) return { title: EXPORTED_TITLE, body: `"${title}", version ${job.version}.` }

  return { title: EXPORT_FAILED_TITLE, body: `The MP4 of version ${job.version} of "${title}" failed: ${error}` }
}

async function messageOwnerOnSlack(job, text) {
  try {
    if (!(await isSlackConfigured())) {
      console.log(`[videos] Slack is not configured: no DM for version ${job.version} of video ${job.videoId}.`)
      return false
    }

    const user = await findUserById(job.video.userId)
    if (!user?.slackId && !user?.email) {
      console.log(`[videos] User ${job.video.userId} has no Slack id or email: no DM for video ${job.videoId}.`)
      return false
    }

    await postDirectMessage({ slackId: user.slackId, email: user.email }, text)

    return true
  } catch (err) {
    console.log(`[videos] Could not DM the owner of video ${job.videoId} on Slack: ${err.message}`)
    return false
  }
}

function pushToOwner(job, message) {
  return notifyUser(job.video.userId, { ...message, ...videoTarget(job.videoId) })
}

async function notifyOwner(job, { text, push }) {
  const [slack, pushed] = await Promise.all([messageOwnerOnSlack(job, text), pushToOwner(job, push)])

  return { slack, pushed }
}

export function notifyVersionOutcome(outcome) {
  return notifyOwner(outcome.job, { text: buildOutcomeMessage(outcome), push: buildPushMessage(outcome) })
}

export function notifyExportOutcome(outcome) {
  return notifyOwner(outcome.job, { text: buildExportMessage(outcome), push: buildExportPush(outcome) })
}
