import { and, eq, inArray, isNotNull, notInArray } from 'drizzle-orm'
import { getDb } from './index.js'
import { videoVersions, videoVoiceClips, videos } from './schema.js'

async function selectDurations(where) {
  const rows = await getDb()
    .select({ key: videoVoiceClips.key, durationMs: videoVoiceClips.durationMs })
    .from(videoVoiceClips)
    .where(where)

  return new Map(rows.map(row => [row.key, row.durationMs]))
}

export async function findVoiceClipDurations(videoId, keys) {
  if (keys.length === 0) return new Map()

  return selectDurations(and(eq(videoVoiceClips.videoId, videoId), inArray(videoVoiceClips.key, keys)))
}

export async function listVoiceClipDurations(videoId) {
  return selectDurations(eq(videoVoiceClips.videoId, videoId))
}

export async function readVoiceClip(videoId, key) {
  const [row] = await getDb()
    .select({ pcm: videoVoiceClips.pcm })
    .from(videoVoiceClips)
    .where(and(eq(videoVoiceClips.videoId, videoId), eq(videoVoiceClips.key, key)))
    .limit(1)

  return row?.pcm ?? null
}

export async function readVoiceClips(videoId, keys) {
  if (keys.length === 0) return new Map()

  const rows = await getDb()
    .select({ key: videoVoiceClips.key, pcm: videoVoiceClips.pcm })
    .from(videoVoiceClips)
    .where(and(eq(videoVoiceClips.videoId, videoId), inArray(videoVoiceClips.key, keys)))

  return new Map(rows.map(row => [row.key, row.pcm]))
}

function listVersionScripts(tx, videoId) {
  return tx
    .select({ voiceover: videoVersions.voiceover })
    .from(videoVersions)
    .where(and(eq(videoVersions.videoId, videoId), isNotNull(videoVersions.voiceover)))
}

export async function saveVoiceClip({ videoId, key, text, voice, pcm, durationMs }) {
  await getDb()
    .insert(videoVoiceClips)
    .values({ videoId, key, text, provider: voice.provider, voice: voice.id, pcm, durationMs })
    .onConflictDoNothing({ target: [videoVoiceClips.videoId, videoVoiceClips.key] })
}

export async function pruneVoiceClips(videoId, keptTexts) {
  await getDb().transaction(async tx => {
    const [video] = await tx
      .select({ storyboard: videos.storyboard })
      .from(videos)
      .where(eq(videos.id, videoId))
      .for('update')
      .limit(1)

    if (!video?.storyboard) return

    const scripts = await listVersionScripts(tx, videoId)
    const versionTexts = scripts.flatMap(row => row.voiceover.map(line => line.text))
    const texts = [...new Set([...keptTexts(video.storyboard), ...versionTexts])]
    const unused = texts.length > 0 ? notInArray(videoVoiceClips.text, texts) : undefined

    await tx.delete(videoVoiceClips).where(and(eq(videoVoiceClips.videoId, videoId), unused))
  })
}
