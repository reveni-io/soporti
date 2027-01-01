import { Agent, MaxTurnsExceededError } from '@openai/agents'
import config from '../config.js'
import { resolveModelForAgent } from '../llm/model.js'
import { buildAgentInput } from '../agent/agent-input.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import { runStreamed } from '../agent/run-streamed.js'
import { listProjectFiles } from '../db/video-files.js'
import { getBaseVersion, listReadSources } from '../db/video-versions.js'
import { listMessageAttachments, listMessageInstants } from '../db/videos.js'
import { getVideoModelSelection, isVideoConfigured } from './settings.js'
import { attachmentImageIds, loadAttachmentImages } from './brief.js'
import { splitVersionAttachments } from './message-attachments.js'
import { drawInstantFrames } from './instant-frames.js'
import {
  buildCompositionPrompt,
  buildCompositionTurnLimitMessage,
  buildInstantLabel,
  VIDEO_INSTRUCTIONS,
} from './prompt.js'
import { buildVideoTools, describeToolStep, runVideoCheck } from './tools.js'
import { VideoProjectError } from './project-error.js'
import { seedUiPieces } from './seed-ui-pieces.js'
import { describeSources, describeUnreadSources, mapReadSources, resolvePendingSources, sourceKey } from './sources.js'
import { describeUnreadBranch, withBriefWorkspace } from './workspace.js'
import { AGENT_CHANNEL_VIDEO, AGENT_RUN_TRACING, MS_PER_SECOND, TOOL_NOT_FOUND_BEHAVIOR } from '../constants.js'

const AGENT_NAME = 'Video composer'
const WRAP_UP_TURNS = 1

const NOT_CONFIGURED_ERROR =
  'Video generation is not configured yet. Ask an admin to set it up in /admin (Video section).'
const TURN_LIMIT_ERROR = 'The video agent ran out of turns before the video passed its checks.'
const DEFAULT_SUMMARY = 'The video is composed.'
const MISSING_SOURCES_NOTE =
  "These files of the storyboard's screens are no longer in the repository, so the video was drawn without them:"

function describeCheckFailure(check) {
  if (!check || check.ok) return null

  const [first, ...rest] = check.errors
  const more = rest.length > 0 ? ` (and ${rest.length} more problem${rest.length === 1 ? '' : 's'})` : ''
  return `The video did not pass its last check: ${first}${more}`
}

async function loadSources(job, workspaceFor) {
  const read = await listReadSources(job.id)
  const { pending, missing } = await resolvePendingSources(job.video, read, workspaceFor)

  return { pending, missing, read }
}

async function seedUiPiecesQuietly(job) {
  try {
    return await seedUiPieces(job)
  } catch (err) {
    console.error('[videos] Failed to start a video with the UI pieces of earlier videos:', job.id, err)
    return { uiPieces: [], isSeeded: false }
  }
}

async function loadAttachments(job) {
  const rows = await listMessageAttachments(job.videoId)

  return splitVersionAttachments(rows, job.version)
}

async function loadFrames(job, signal) {
  const instants = await listMessageInstants(job.videoId, job.version)

  return drawInstantFrames(job, instants, { signal })
}

async function loadPromptContext(job, { signal, workspace }) {
  const { video } = job
  const { uiPieces, isSeeded } = await seedUiPiecesQuietly(job)
  const [attachments, files, base, sources, frames] = await Promise.all([
    loadAttachments(job),
    listProjectFiles(job.id),
    job.basedOn === null ? null : getBaseVersion(job.videoId, job.basedOn),
    loadSources(job, workspace.workspaceFor),
    loadFrames(job, signal),
  ])
  const images = await loadAttachmentImages([...video.brief.attachments, ...attachments.current], video.userId)

  return { images, attachments, frames, hasFiles: !isSeeded && files.length > 0, base, sources, uiPieces }
}

function listAttachmentImageIds(job, { current, earlier }) {
  return new Set(attachmentImageIds([...job.video.brief.attachments, ...current, ...earlier]))
}

function listFrameImages(frames) {
  return frames.flatMap((frame, index) => {
    return frame.image ? [{ label: buildInstantLabel(frame, index), image: frame.image }] : []
  })
}

function buildInput(job, { images, attachments, frames, hasFiles, base, sources, uiPieces, isBranchRead }) {
  const prompt = buildCompositionPrompt({
    video: job.video,
    version: job,
    previousSummary: base?.summary ?? null,
    baseBrief: base?.brief ?? null,
    attachments,
    frames,
    availableImageIds: new Set(images.map(image => image.id)),
    hasFiles,
    sources,
    uiPieces,
    isBranchRead,
  })

  return buildAgentInput(prompt, [...images.map(image => image.image), ...listFrameImages(frames)])
}

async function buildComposer(ctx) {
  const selection = await getVideoModelSelection()
  const { model, modelSettings, finalAnswerModelSettings } = await resolveModelForAgent(selection)
  const agent = new Agent({
    name: AGENT_NAME,
    model,
    instructions: VIDEO_INSTRUCTIONS,
    tools: buildVideoTools(ctx),
    modelSettings,
  })
  agent.on('agent_tool_start', (_context, tool, { toolCall }) => {
    ctx.reporter.step(describeToolStep(tool.name, toolCall?.arguments))
  })

  return { agent, finalAnswerModelSettings, effort: selection.effort }
}

function wrapUpHandler({ agent, finalAnswerModelSettings, ctx }) {
  return async ({ context, runData }) => {
    try {
      const result = await runStreamed(
        agent.clone({ modelSettings: finalAnswerModelSettings }),
        [...runData.history, { role: 'user', content: buildCompositionTurnLimitMessage(config.video.maxTurns) }],
        {
          context,
          maxTurns: WRAP_UP_TURNS,
          signal: ctx.signal,
          toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
          tracing: AGENT_RUN_TRACING,
        }
      )

      return { finalOutput: result.finalOutput }
    } catch (err) {
      console.error('[videos] Failed to wrap up a composition at the turn limit:', ctx.job.id, err)
      return undefined
    }
  }
}

function describeUiPieceReuse(uiPieces) {
  const toRedraw = uiPieces.filter(piece => piece.changed.length > 0).length

  return { uiPiecesReused: uiPieces.length - toRedraw, uiPiecesToRedraw: toRedraw }
}

function runComposer({ agent, finalAnswerModelSettings, effort, input, ctx, uiPieces }) {
  const { job, signal } = ctx
  const { userId, brief } = job.video
  const trace = {
    sessionId: job.videoId,
    userId,
    question: brief.idea,
    effort,
    details: describeUiPieceReuse(uiPieces),
  }

  return trackAgentRun(
    {
      channel: AGENT_CHANNEL_VIDEO,
      subject: job.videoId,
      userId,
      failureReason: () => describeCheckFailure(ctx.state.lastCheck),
    },
    async () => {
      const result = await traceAgentRun(trace, () => {
        return runStreamed(agent, input, {
          maxTurns: config.video.maxTurns,
          signal,
          toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
          tracing: AGENT_RUN_TRACING,
          errorHandlers: { maxTurns: wrapUpHandler({ agent, finalAnswerModelSettings, ctx }) },
        })
      })
      if (!ctx.state.lastCheck) await runVideoCheck(ctx)

      return result
    }
  )
}

function withNotes(summary, { missing, unreadBranch }) {
  const notes = [summary]

  if (missing.length > 0) notes.push(`${MISSING_SOURCES_NOTE} ${describeSources(missing)}.`)
  if (unreadBranch) notes.push(unreadBranch)

  return notes.join('\n\n')
}

function describeTurnLimit(pendingSources) {
  const unread = describeUnreadSources(pendingSources)

  if (!unread) return TURN_LIMIT_ERROR

  return `${TURN_LIMIT_ERROR} ${unread}`
}

function toCompositionError(error, ctx) {
  const checkFailure = describeCheckFailure(ctx.state.lastCheck)
  if (checkFailure) return new VideoProjectError(checkFailure)
  if (error instanceof MaxTurnsExceededError) return new VideoProjectError(describeTurnLimit(ctx.state.pendingSources))

  return error
}

async function composeWithWorkspace(job, { signal, reporter, workspace }) {
  const context = await loadPromptContext(job, { signal, workspace })
  const { pending, missing, read } = context.sources
  const pendingSources = new Map(pending.map(source => [sourceKey(source), source]))
  const ctx = {
    job,
    reporter,
    signal,
    attachmentImageIds: listAttachmentImageIds(job, context.attachments),
    workspaceFor: workspace.workspaceFor,
    state: { lastCheck: null, revision: 0, pendingSources, readSources: mapReadSources(read) },
  }
  const { agent, finalAnswerModelSettings, effort } = await buildComposer(ctx)
  const input = buildInput(job, { ...context, isBranchRead: !workspace.isBranchUnread })

  try {
    const { result } = await runComposer({
      agent,
      finalAnswerModelSettings,
      effort,
      input,
      ctx,
      uiPieces: context.uiPieces,
    })
    const summary = typeof result.finalOutput === 'string' ? result.finalOutput.trim() : ''
    const unreadBranch = describeUnreadBranch(job.video.brief, workspace)

    return {
      summary: withNotes(summary || DEFAULT_SUMMARY, { missing, unreadBranch }),
      durationMs: Math.round(ctx.state.lastCheck.meta.duration * MS_PER_SECOND),
      voices: ctx.state.lastCheck.voices ?? [],
    }
  } catch (error) {
    throw toCompositionError(error, ctx)
  }
}

export async function composeVideo(job, { signal, reporter }) {
  if (!(await isVideoConfigured())) throw new VideoProjectError(NOT_CONFIGURED_ERROR)

  return withBriefWorkspace(job.video.brief, workspace => composeWithWorkspace(job, { signal, reporter, workspace }))
}
