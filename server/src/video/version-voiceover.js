import { getActiveVoice, isSpeechReady, recordSpeech } from '../voice/client.js'
import { findVoiceClipDurations, readVoiceClips, saveVoiceClip } from '../db/video-voice-clips.js'
import { findVersionVoiceover, getVersionVoiceover, saveVersionVoiceover } from '../db/video-versions.js'
import { clipKey, pcmDurationMs, recordClipOnce } from './voiceover.js'
import { fitScenesToVoice, isNarrated } from './narration.js'
import { formatClock } from './progress.js'
import { VideoProjectError } from './project-error.js'
import { SpeechProviderError } from '../voice/speech-error.js'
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

  if (!base) return storyboardLines(job.video.storyboard)

  const sceneIds = new Set(job.video.storyboard.scenes.map(scene => scene.id))

  return base.filter(line => sceneIds.has(line.sceneId)).map(({ sceneId, text }) => ({ sceneId, text }))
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

async function recordAndSave(job, { line, voice, signal }) {
  const pcm = await recordOnce(job, { line, voice, signal })

  await saveVoiceClip({
    videoId: job.videoId,
    key: line.key,
    text: line.text,
    voice,
    pcm,
    durationMs: pcmDurationMs(pcm),
  })

  return pcm
}

function whenAborted(signal) {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

async function recordShared(job, { line, voice, signal }) {
  signal.throwIfAborted()

  try {
    const recording = recordClipOnce(job.videoId, line.key, () => recordAndSave(job, { line, voice, signal }))

    return await Promise.race([recording, whenAborted(signal)])
  } catch (error) {
    if (signal.aborted || !(error instanceof SpeechProviderError)) throw error

    const reason = error.userMessage ?? PROVIDER_FAILURE

    throw new VideoProjectError(
      `The voiceover of the scene "${sceneTitle(job, line.sceneId)}" could not be recorded: ${reason}`
    )
  }
}

async function recordLine(job, { line, voice, signal }) {
  const pcm = await recordShared(job, { line, voice, signal })
  const stored = await findVoiceClipDurations(job.videoId, [line.key])

  return stored.get(line.key) ?? pcmDurationMs(pcm)
}

async function voiceLines(job, { voice, signal }) {
  const lines = (await scriptLines(job)).map(line => {
    return { ...line, key: clipKey(line.text, job.video.brief.language, voice) }
  })
  const known = new Map(await findVoiceClipDurations(job.videoId, [...new Set(lines.map(line => line.key))]))
  const script = []

  for (const line of lines) {
    const durationMs = known.get(line.key) ?? (await recordLine(job, { line, voice, signal }))

    known.set(line.key, durationMs)
    script.push({ ...line, durationMs })
  }

  return script
}

function formatSeconds(seconds) {
  return `${Number(seconds.toFixed(1))} s`
}

function describeLengthened(lengthened, { planned, fitted }) {
  const names = lengthened.map(title => `"${title}"`).join(', ')
  const asked = formatSeconds(planned.durationSeconds)

  return `The voice took longer than planned, so ${names} got more time: the video lasts ${formatSeconds(fitted.durationSeconds)} instead of ${asked}.`
}

function fitToScript(job, script) {
  const durations = new Map(script.map(line => [line.sceneId, line.durationMs]))
  const fitted = fitScenesToVoice(job.video.storyboard, durations)

  if (fitted.storyboard.durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    throw new VideoProjectError(
      `The voiceover needs ${formatClock(fitted.storyboard.durationSeconds)} but a video lasts at most ${formatClock(MAX_VIDEO_DURATION_SECONDS)}: the voice of ${fitted.lengthened.join(', ')} took longer than planned.`
    )
  }

  if (fitted.lengthened.length === 0) return { storyboard: fitted.storyboard, notes: [] }

  const note = describeLengthened(fitted.lengthened, { planned: job.video.storyboard, fitted: fitted.storyboard })

  return { storyboard: fitted.storyboard, notes: [note] }
}

export async function prepareVersionVoiceover(job, { signal }) {
  const { storyboard } = job.video

  if (!isNarrated(job.video.brief)) return { script: null, storyboard, notes: [] }
  if (!(await isSpeechReady())) {
    await saveVersionVoiceover(job.id, null)

    return { script: null, storyboard, notes: [NO_VOICE_NOTE] }
  }

  const script = await voiceLines(job, { voice: await getActiveVoice(), signal })

  await saveVersionVoiceover(job.id, script)

  return { script, ...fitToScript(job, script) }
}

function placeLine(line, placed) {
  const voice = placed.get(line.sceneId)

  if (!voice) return line

  return { ...line, from: voice.from, to: voice.to }
}

export async function saveVoicePlacements(versionId, { script, voices }) {
  if (!script) return

  const placed = new Map(voices.map(voice => [voice.sceneId, voice]))

  await saveVersionVoiceover(
    versionId,
    script.map(line => placeLine(line, placed))
  )
}

export async function loadVersionVoiceover(versionId, videoId) {
  const script = await getVersionVoiceover(versionId)

  if (!script) return []

  const clips = await readVoiceClips(videoId, [...new Set(script.map(line => line.key))])

  return script.filter(line => clips.has(line.key)).map(line => ({ sceneId: line.sceneId, pcm: clips.get(line.key) }))
}
