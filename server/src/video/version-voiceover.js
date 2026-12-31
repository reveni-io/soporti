import { getActiveVoice, isSpeechReady, recordSpeech } from '../voice/client.js'
import { findVoiceClipDurations, readVoiceClips, saveVoiceClip } from '../db/video-voice-clips.js'
import { findVersionVoiceover, getVersionVoiceover, saveVersionVoiceover } from '../db/video-versions.js'
import { clipKey, pcmDurationMs, recordClipOnce } from './voiceover.js'
import { fitScenesToVoice, isNarrated } from './narration.js'
import { formatClock } from './progress.js'
import { VideoProjectError } from './project-error.js'
import { SpeechProviderError } from '../voice/speech-error.js'
import { MAX_VIDEO_DURATION_SECONDS, MS_PER_SECOND } from '../constants.js'

const NO_VOICE_NOTE = 'It has no voiceover: no voice is set up in /admin → Voice.'
const PROVIDER_FAILURE = 'the voice provider failed'
const SCRIPT_WRITES = new Map()
const LONGER_LINE_NOTE =
  'The new line lasts longer than its scene: give the scene that time, and say in your final message that the video got longer than asked and that a shorter line would bring it back.'
const VOICE_CHANGED_ERROR =
  'The voice set up in /admin changed since this version started, so a new line would not sound like the others. Tell the person to ask for the change once this version is done.'

function storyboardLines(storyboard) {
  return storyboard.scenes
    .filter(scene => scene.narration.trim())
    .map(scene => ({ sceneId: scene.id, text: scene.narration.trim() }))
}

async function startingScript(job) {
  const own = job.resume ? await getVersionVoiceover(job.id) : null

  if (own) return own
  if (job.basedOn === null) return null

  return findVersionVoiceover(job.videoId, job.basedOn)
}

async function scriptLines(job) {
  const base = await startingScript(job)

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

  return `The voice took longer than planned, so ${names} got more time: the video lasts ${formatSeconds(fitted.durationSeconds)} instead of ${asked}. Ask in the conversation for a shorter voiceover to bring it back to ${asked}.`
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

export async function saveVoicePlacements(versionId, { voices }) {
  const script = await getVersionVoiceover(versionId)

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

function sceneOrder(job, sceneId) {
  return job.video.storyboard.scenes.findIndex(scene => scene.id === sceneId)
}

function replaceLine(job, { script, sceneId, line }) {
  const others = script.filter(item => item.sceneId !== sceneId)
  const lines = line ? [...others, line] : others

  return lines.sort((first, second) => sceneOrder(job, first.sceneId) - sceneOrder(job, second.sceneId))
}

function updateScriptInTurn(versionId, update) {
  const previous = SCRIPT_WRITES.get(versionId) ?? Promise.resolve()
  const write = previous.then(async () => {
    const script = (await getVersionVoiceover(versionId)) ?? []

    await saveVersionVoiceover(versionId, update(script))
  })
  const settled = write.catch(() => {})

  SCRIPT_WRITES.set(versionId, settled)
  settled.then(() => {
    if (SCRIPT_WRITES.get(versionId) === settled) SCRIPT_WRITES.delete(versionId)
  })

  return write
}

function describeChange({ sceneId, durationMs, sceneSeconds }) {
  const seconds = durationMs / MS_PER_SECOND

  if (seconds <= sceneSeconds) return { sceneId, seconds, sceneSeconds }

  return { sceneId, seconds, sceneSeconds, note: LONGER_LINE_NOTE }
}

async function recordChangedLine(job, { line, voice, signal }) {
  const stored = await findVoiceClipDurations(job.videoId, [line.key])

  return stored.get(line.key) ?? recordLine(job, { line, voice, signal })
}

export async function changeVoiceoverLine(job, { sceneId, text, signal }) {
  const scene = job.video.storyboard.scenes.find(item => item.id === sceneId)

  if (!scene) throw new VideoProjectError(`This video has no scene ${sceneId}.`)

  const { language } = job.video.brief
  const script = (await getVersionVoiceover(job.id)) ?? []
  const voice = await getActiveVoice()

  if (script.some(line => line.key !== clipKey(line.text, language, voice))) {
    throw new VideoProjectError(VOICE_CHANGED_ERROR)
  }

  const sceneSeconds = scene.end - scene.start

  if (!text) {
    await updateScriptInTurn(job.id, current => replaceLine(job, { script: current, sceneId, line: null }))

    return { sceneId, seconds: 0, sceneSeconds }
  }

  const line = { sceneId, text, key: clipKey(text, language, voice) }
  const durationMs = await recordChangedLine(job, { line, voice, signal })

  await updateScriptInTurn(job.id, current => {
    return replaceLine(job, { script: current, sceneId, line: { ...line, durationMs } })
  })

  return describeChange({ sceneId, durationMs, sceneSeconds })
}
