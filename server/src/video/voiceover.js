import { createHash } from 'node:crypto'
import { getActiveVoice, isSpeechReady, recordSpeech } from '../voice/client.js'
import {
  findVoiceClipDurations,
  listVoiceClipDurations,
  pruneVoiceClips,
  readVoiceClip,
  saveVoiceClip,
} from '../db/video-voice-clips.js'
import { isNarrated } from './narration.js'
import { MS_PER_SECOND, SPEECH_BYTES_PER_SAMPLE, SPEECH_SAMPLE_RATE } from '../constants.js'

const RECORDINGS = new Map()
const ABORT_ERROR = 'AbortError'
const UNAVAILABLE_ERROR =
  'No voice is set up to read the voiceover. Ask an admin to set up a voice provider in /admin → Voice.'

export class VoiceoverUnavailableError extends Error {
  constructor() {
    super(UNAVAILABLE_ERROR)
    this.name = 'VoiceoverUnavailableError'
  }
}

export function clipKey(text, language, voice) {
  return createHash('sha256')
    .update(JSON.stringify([text, language, voice.provider, voice.id]))
    .digest('hex')
}

export function pcmDurationMs(pcm) {
  return Math.round((pcm.length / SPEECH_BYTES_PER_SAMPLE / SPEECH_SAMPLE_RATE) * MS_PER_SECOND)
}

function toClip(video, scene, voice) {
  const text = scene.narration.trim()

  return { sceneId: scene.id, text, key: clipKey(text, video.brief.language, voice) }
}

function sceneClips(video, voice) {
  return video.storyboard.scenes.filter(scene => scene.narration.trim()).map(scene => toClip(video, scene, voice))
}

function sceneClipKeys(video, voice) {
  return sceneClips(video, voice).map(clip => clip.key)
}

function hasScript(video) {
  return Boolean(video.storyboard) && isNarrated(video.brief)
}

function findNarratedScene(video, sceneId) {
  if (!hasScript(video)) return null

  return video.storyboard.scenes.find(scene => scene.id === sceneId && scene.narration.trim()) ?? null
}

function matchDurations(video, { voice, stored }) {
  const clips = sceneClips(video, voice)

  return new Map(clips.filter(clip => stored.has(clip.key)).map(clip => [clip.sceneId, stored.get(clip.key)]))
}

export async function loadNarrationDurations(video) {
  if (!hasScript(video)) return new Map()

  const voice = await getActiveVoice()
  const stored = await findVoiceClipDurations(video.id, [...new Set(sceneClipKeys(video, voice))])

  return matchDurations(video, { voice, stored })
}

export async function loadRecordedVoice(videoId) {
  const [voice, stored] = await Promise.all([getActiveVoice(), listVoiceClipDurations(videoId)])

  return { voice, stored }
}

export function narrationDurations(video, recorded) {
  if (!hasScript(video)) return new Map()

  return matchDurations(video, recorded)
}

function narrationTexts(storyboard) {
  return [...new Set(storyboard.scenes.map(scene => scene.narration.trim()).filter(Boolean))]
}

async function pruneUnusedClips(videoId) {
  try {
    await pruneVoiceClips(videoId, narrationTexts)
  } catch (err) {
    console.error('[videos] Failed to drop the voiceover clips the storyboard no longer says:', videoId, err)
  }
}

async function recordClip(video, { clip, voice, userId }) {
  const pcm = await recordSpeech(clip.text, { voice, language: video.brief.language, userId })

  await saveVoiceClip({ videoId: video.id, key: clip.key, text: clip.text, voice, pcm, durationMs: pcmDurationMs(pcm) })
  await pruneUnusedClips(video.id)

  return pcm
}

function recordAgainIfAborted(videoId, key, record) {
  return error => {
    if (error?.name !== ABORT_ERROR) throw error

    return recordClipOnce(videoId, key, record)
  }
}

export function recordClipOnce(videoId, key, record) {
  const id = `${videoId}:${key}`

  if (RECORDINGS.has(id)) return RECORDINGS.get(id).catch(recordAgainIfAborted(videoId, key, record))

  const recording = record().finally(() => RECORDINGS.delete(id))

  RECORDINGS.set(id, recording)

  return recording
}

export async function readSceneVoice(video, sceneId, { userId }) {
  const scene = findNarratedScene(video, sceneId)

  if (!scene) return null
  if (!(await isSpeechReady())) throw new VoiceoverUnavailableError()

  const voice = await getActiveVoice()
  const clip = toClip(video, scene, voice)
  const stored = await readVoiceClip(video.id, clip.key)

  if (stored) return stored

  return recordClipOnce(video.id, clip.key, () => recordClip(video, { clip, voice, userId }))
}
