import { z } from 'zod'
import { Agent, MaxTurnsExceededError } from '@openai/agents'
import { resolveModelForAgent } from '../llm/model.js'
import { buildRepoTools } from '../agent/tools.js'
import { buildAgentInput } from '../agent/agent-input.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import { runStreamed } from '../agent/run-streamed.js'
import { failInterruptedStoryboards, failStoryboard, getVideo, saveStoryboard } from '../db/videos.js'
import { getVideoModelSelection, isVideoConfigured } from './settings.js'
import { briefTitle, loadAttachmentImages } from './brief.js'
import { splitStoryboardAttachments } from './message-attachments.js'
import { listStoryboardBriefChanges } from './brief-changes.js'
import { verifySceneSources } from './sources.js'
import { loadPullRequest } from './pull-request.js'
import { describeUnreadStory, isStorySource, loadStory } from './story.js'
import { describeUnreadBranch, isPullRequestSource, withBriefWorkspace } from './workspace.js'
import {
  STORYBOARD_NOTICE_FIELDS,
  completeReply,
  describeLongNarrations,
  storyboardNotices,
} from './storyboard-notices.js'
import { buildStoryboardPrompt, buildStoryboardTurnLimitMessage, storyboardInstructions } from './storyboard-prompt.js'
import { assignSceneIds, capSceneTexts, roundTime } from './scenes.js'
import { capNarrations, findLongNarrations, fitNarrations, isNarrated } from './narration.js'
import { loadNarrationDurations } from './voiceover.js'
import {
  AGENT_CHANNEL_VIDEO_STORYBOARD,
  AGENT_RUN_TRACING,
  MAX_VIDEO_DURATION_SECONDS,
  MIN_VIDEO_DURATION_SECONDS,
  TOOL_NOT_FOUND_BEHAVIOR,
} from '../constants.js'

const AGENT_NAME = 'Video storyboard'
const STORYBOARD_MAX_TURNS = 80
const WRAP_UP_TURNS = 1
const MIN_SCENE_SECONDS = 0.5

const NO_OUTPUT_ERROR = 'The storyboard agent returned no storyboard.'
const NOT_CONFIGURED_ERROR =
  'Video generation is not configured yet. Ask an admin to set it up in /admin (Video section).'
const NO_SCENES_ERROR = 'The storyboard came back without scenes. Try again.'
const TURN_LIMIT_ERROR = 'The storyboard agent ran out of turns before proposing a storyboard. Try again.'
const GENERIC_ERROR = 'The storyboard could not be drafted. Try again.'
const INTERRUPTED_ERROR = 'The storyboard was interrupted by a restart. Try again.'

const SOURCE_SCHEMA = z.object({ repo: z.string(), path: z.string() })

const SCENE_SCHEMA = z.object({
  id: z.string(),
  start: z.number(),
  end: z.number(),
  title: z.string(),
  visual: z.string(),
  onScreenText: z.string(),
  sound: z.string(),
  sources: z.array(SOURCE_SCHEMA),
})

const NARRATED_SCENE_SCHEMA = SCENE_SCHEMA.extend({ narration: z.string() })

function storyboardOutputSchema(sceneSchema) {
  return z.object({
    reply: z.string(),
    ...STORYBOARD_NOTICE_FIELDS,
    storyboard: z.object({
      title: z.string(),
      summary: z.string(),
      durationSeconds: z.number(),
      scenes: z.array(sceneSchema),
      music: z.object({ style: z.string(), bpm: z.number().int(), mood: z.string() }),
    }),
  })
}

const STORYBOARD_OUTPUT_SCHEMA = storyboardOutputSchema(SCENE_SCHEMA)
const NARRATED_STORYBOARD_OUTPUT_SCHEMA = storyboardOutputSchema(NARRATED_SCENE_SCHEMA)

const activeDrafts = new Map()

class StoryboardError extends Error {}

function retimeScenes(scenes, durationSeconds) {
  const ordered = [...scenes].sort((a, b) => a.start - b.start)
  const lengths = ordered.map(scene => Math.max(scene.end - scene.start, MIN_SCENE_SECONDS))
  const scale = durationSeconds / lengths.reduce((total, length) => total + length, 0)
  let elapsed = 0

  return ordered.map((scene, index) => {
    const start = roundTime(elapsed)
    elapsed += lengths[index] * scale
    const end = index === ordered.length - 1 ? durationSeconds : roundTime(elapsed)

    return { ...scene, start, end }
  })
}

function targetDuration(storyboard, video) {
  if (!video.storyboard || listStoryboardBriefChanges(video).includes('durationSeconds')) {
    return video.brief.durationSeconds
  }

  const durationSeconds = roundTime(storyboard.durationSeconds)

  return Math.min(Math.max(durationSeconds, MIN_VIDEO_DURATION_SECONDS), MAX_VIDEO_DURATION_SECONDS)
}

async function normalizeStoryboard(storyboard, video, workspaceFor) {
  if (storyboard.scenes.length === 0) throw new StoryboardError(NO_SCENES_ERROR)

  const durationSeconds = targetDuration(storyboard, video)
  const knownIds = new Set(video.storyboard?.scenes.map(scene => scene.id))
  const timed = retimeScenes(storyboard.scenes, durationSeconds).filter(scene => scene.end > scene.start)
  const capped = capSceneTexts(timed)
  const fitted = isNarrated(video.brief) ? fitNarrations(capNarrations(capped)) : capped
  const scenes = assignSceneIds(fitted, knownIds)

  return { ...storyboard, durationSeconds, scenes: await verifySceneSources(scenes, video.brief.repos, workspaceFor) }
}

async function draftReply(output, storyboard, video) {
  const reply = completeReply(output)

  if (!isNarrated(video.brief)) return reply

  const long = findLongNarrations(storyboard.scenes, await loadNarrationDurations({ ...video, storyboard }))

  return long.length > 0 ? `${reply}\n\n${describeLongNarrations(long)}` : reply
}

async function buildStoryboardAgent(brief, workspaceFor) {
  const selection = await getVideoModelSelection()
  const { model, modelSettings, finalAnswerModelSettings } = await resolveModelForAgent(selection)
  const agent = new Agent({
    name: AGENT_NAME,
    model,
    instructions: storyboardInstructions(brief),
    tools: buildRepoTools(brief.repos, { workspaceFor }),
    outputType: isNarrated(brief) ? NARRATED_STORYBOARD_OUTPUT_SCHEMA : STORYBOARD_OUTPUT_SCHEMA,
    modelSettings,
  })

  return { agent, finalAnswerModelSettings, effort: selection.effort }
}

async function loadSourceContext(brief, { workspace, signal }) {
  if (isStorySource(brief.source)) return { story: await loadStory(brief.source, { signal }) }
  if (!isPullRequestSource(brief.source)) return null

  const pullRequest = await loadPullRequest(brief.source)

  return { pullRequest, isBranchRead: !workspace.isBranchUnread }
}

async function runStoryboardAgent(video, { userId, signal, workspace, source }) {
  const { agent, finalAnswerModelSettings, effort } = await buildStoryboardAgent(video.brief, workspace.workspaceFor)
  const { current } = splitStoryboardAttachments(video.messages)
  const images = await loadAttachmentImages([...video.brief.attachments, ...current], userId)
  const prompt = buildStoryboardPrompt(video, new Set(images.map(image => image.id)), { source })
  const input = buildAgentInput(
    prompt,
    images.map(image => image.image)
  )

  async function wrapUp({ context, runData }) {
    try {
      const result = await runStreamed(
        agent.clone({ modelSettings: finalAnswerModelSettings }),
        [...runData.history, { role: 'user', content: buildStoryboardTurnLimitMessage(STORYBOARD_MAX_TURNS) }],
        {
          context,
          maxTurns: WRAP_UP_TURNS,
          signal,
          toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
          tracing: AGENT_RUN_TRACING,
        }
      )

      return { finalOutput: result.finalOutput }
    } catch (err) {
      console.error('[videos] Failed to wrap up a storyboard at the turn limit:', video.id, err)
      return undefined
    }
  }

  const { result } = await trackAgentRun(
    {
      channel: AGENT_CHANNEL_VIDEO_STORYBOARD,
      subject: video.id,
      userId,
      failureReason: runResult => (runResult?.finalOutput ? null : NO_OUTPUT_ERROR),
    },
    () => {
      return traceAgentRun({ sessionId: video.id, userId, question: video.brief.idea, effort }, () => {
        return runStreamed(agent, input, {
          maxTurns: STORYBOARD_MAX_TURNS,
          signal,
          toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
          tracing: AGENT_RUN_TRACING,
          errorHandlers: { maxTurns: wrapUp },
        })
      })
    }
  )

  return result.finalOutput
}

function draftTitle(video, storyboard, source) {
  const sourceTitle = source?.pullRequest?.title ?? source?.story?.title

  if (sourceTitle) return briefTitle(video.brief, sourceTitle)
  if (video.brief.source) return video.title

  return storyboard.title.trim() || video.title
}

async function draftWithWorkspace(video, { userId, signal, workspace }) {
  const source = await loadSourceContext(video.brief, { workspace, signal })

  signal.throwIfAborted()

  const output = await runStoryboardAgent(video, { userId, signal, workspace, source })
  const storyboard = await normalizeStoryboard(output.storyboard, video, workspace.workspaceFor)
  const notes = [describeUnreadBranch(video.brief, workspace), describeUnreadStory(video.brief, source)]
  const reply = [await draftReply(output, storyboard, video), ...notes].filter(Boolean).join('\n\n')

  return {
    title: draftTitle(video, storyboard, source),
    storyboard,
    notices: storyboardNotices(output),
    reply,
    brief: video.brief,
  }
}

async function draftStoryboard(videoId, userId, signal) {
  const video = await getVideo(videoId, userId, { withDocumentText: true })
  if (!video) return null
  if (!(await isVideoConfigured())) throw new StoryboardError(NOT_CONFIGURED_ERROR)

  return withBriefWorkspace(video.brief, workspace => draftWithWorkspace(video, { userId, signal, workspace }))
}

async function attemptDraft(videoId, userId, signal) {
  try {
    return { draft: await draftStoryboard(videoId, userId, signal) }
  } catch (error) {
    return { error }
  } finally {
    activeDrafts.delete(videoId)
  }
}

function describeFailure(error) {
  if (error instanceof StoryboardError) return error.message
  if (error instanceof MaxTurnsExceededError) return TURN_LIMIT_ERROR

  return GENERIC_ERROR
}

async function recordOutcome(videoId, userId, { draft, error }) {
  if (draft) {
    await saveStoryboard(videoId, userId, draft)
    return
  }
  if (!error) return

  if (!(error instanceof StoryboardError)) {
    console.error('[videos] Failed to draft the storyboard of a video:', videoId, error)
  }
  await failStoryboard(videoId, userId, describeFailure(error))
}

async function draftInBackground(videoId, userId, controller) {
  const outcome = await attemptDraft(videoId, userId, controller.signal)
  if (controller.signal.aborted) return

  try {
    await recordOutcome(videoId, userId, outcome)
  } catch (err) {
    console.error('[videos] Failed to save the storyboard outcome of a video:', videoId, err)
  }
}

export function startStoryboardDraft(videoId, userId) {
  if (activeDrafts.has(videoId)) return

  const controller = new AbortController()
  activeDrafts.set(videoId, controller)
  draftInBackground(videoId, userId, controller)
}

export function cancelStoryboardDraft(videoId) {
  activeDrafts.get(videoId)?.abort()
}

export async function recoverInterruptedDrafts() {
  const count = await failInterruptedStoryboards(INTERRUPTED_ERROR, [...activeDrafts.keys()])
  if (count > 0) console.log(`[videos] Marked ${count} storyboard draft(s) interrupted by the restart as failed.`)

  return count
}
