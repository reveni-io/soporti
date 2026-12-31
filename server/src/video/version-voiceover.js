import { getActiveVoice, isSpeechReady, recordSpeech } from '../voice/client.js'
import { findVoiceClipDurations, readVoiceClips, saveVoiceClip } from '../db/video-voice-clips.js'
import { findVersionVoiceover, getVersionVoiceover, saveVersionVoiceover } from '../db/video-versions.js'
import { clipKey, pcmDurationMs } from './voiceover.js'
import { fitScenesToVoice, isNarrated } from './narration.js'
import { formatClock } from './progress.js'
import { VideoProjectError } from './project-error.js'
import { MAX_VIDEO_DURATION_SECONDS } from '../constants.js'

const NO_VOICE_NOTE = 'It has no voiceover: no voice is set up in /admin → Voice.'
const PROVIDER_FAILURE = 'the voice provider failed'

function storyboardLines(storyboard) {
  return storyboard.scenes
    .filter(scene => scene.narration.trim())
    .map(scene => ({ sceneId: scene.id, text: scene.narration.trim() }))
}

async function scriptLines(job) {
  const base = job.basedOn === null ? null : await findVersionVoiceover(job.videoId, job.basedOn)

  if (base) return base.map(({ sceneId, text }) => ({ sceneId, text }))

  return storyboardLines(job.video.storyboard)
}

function sceneTitle(job, sceneId) {
  return job.video.storyboard.scenes.find(scene => scene.id === sceneId)?.title ?? sceneId
}

async function recordOnce(job, { line, voice, signal }) {
  const options = { voice, language: job.video.brief.language, userId: job.video.userId, signal }

  try {
    return await recordSpeech(line.text, options)
  } catch (error) {
    if (signal.aborted) throw error

    return recordSpeech(line.text, options)
  }
}

async function recordLine(job, { line, voice, signal }) {
  try {
    const pcm = await recordOnce(job, { line, voice, signal })
    const durationMs = pcmDurationMs(pcm)

    await saveVoiceClip({ videoId: job.videoId, key: line.key, text: line.text, voice, pcm, durationMs })

    return durationMs
  } catch (error) {
    if (signal.aborted) throw error

    const reason = error.userMessage ?? PROVIDER_FAILURE

    throw new VideoProjectError(
      `The voiceover of the scene "${sceneTitle(job, line.sceneId)}" could not be recorded: ${reason}`
    )
  }
}

async function voiceLines(job, { voice, signal }) {
  const lines = (await scriptLines(job)).map(line => {
    return { ...line, key: clipKey(line.text, job.video.brief.language, voice) }
  })
  const stored = await findVoiceClipDurations(job.videoId, [...new Set(lines.map(line => line.key))])
  const script = []

  for (const line of lines) {
    const durationMs = stored.get(line.key) ?? (await recordLine(job, { line, voice, signal }))

    stored.set(line.key, durationMs)
    script.push({ ...line, durationMs })
  }

  return script
}

function describeLengthened(lengthened, storyboard) {
  const names = lengthened.map(title => `"${title}"`).join(', ')

  return `The voice took longer than planned, so ${names} got more time (now ${formatClock(storyboard.durationSeconds)}).`
}

function fitToScript(job, script) {
  const durations = new Map(script.map(line => [line.sceneId, line.durationMs]))
  const fitted = fitScenesToVoice(job.video.storyboard, durations)

  if (fitted.storyboard.durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    throw new VideoProjectError(
      `The voiceover needs ${formatClock(fitted.storyboard.durationSeconds)} but a video lasts at most ${formatClock(MAX_VIDEO_DURATION_SECONDS)}: shorten the voiceover of ${fitted.lengthened.join(', ')}.`
    )
  }

  if (fitted.lengthened.length === 0) return { storyboard: fitted.storyboard, notes: [] }

  return { storyboard: fitted.storyboard, notes: [describeLengthened(fitted.lengthened, fitted.storyboard)] }
}

export async function prepareVersionVoiceover(job, { signal }) {
  const { storyboard } = job.video

  if (!isNarrated(job.video.brief)) return { script: null, storyboard, notes: [] }
  if (!(await isSpeechReady())) return { script: null, storyboard, notes: [NO_VOICE_NOTE] }

  const script = await voiceLines(job, { voice: await getActiveVoice(), signal })

  await saveVersionVoiceover(job.id, script)

  return { script, ...fitToScript(job, script) }
}

export async function loadVersionVoiceover(versionId, videoId) {
  const script = await getVersionVoiceover(versionId)

  if (!script) return []

  const clips = await readVoiceClips(videoId, [...new Set(script.map(line => line.key))])

  return script
    .filter(line => clips.has(line.key))
    .map(line => ({ sceneId: line.sceneId, pcm: clips.get(line.key) }))
}
