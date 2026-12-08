import { createHash } from 'node:crypto'
import { desc, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { voiceAvatars } from './schema.js'

export async function getVoiceAvatarInfo() {
  const [row] = await getDb()
    .select({
      sha256: voiceAvatars.sha256,
      bytes: sql`octet_length(${voiceAvatars.data})`.mapWith(Number),
      updatedAt: voiceAvatars.updatedAt,
    })
    .from(voiceAvatars)
    .orderBy(desc(voiceAvatars.id))
    .limit(1)

  return row ?? null
}

export async function getVoiceAvatar() {
  const [row] = await getDb()
    .select({ data: voiceAvatars.data, sha256: voiceAvatars.sha256 })
    .from(voiceAvatars)
    .orderBy(desc(voiceAvatars.id))
    .limit(1)

  return row ?? null
}

export async function saveVoiceAvatar(buffer) {
  const sha256 = createHash('sha256').update(buffer).digest('hex')

  const [saved] = await getDb().transaction(async tx => {
    await tx.delete(voiceAvatars)
    return tx
      .insert(voiceAvatars)
      .values({ data: buffer, sha256 })
      .returning({ sha256: voiceAvatars.sha256, updatedAt: voiceAvatars.updatedAt })
  })

  return { sha256: saved.sha256, bytes: buffer.length, updatedAt: saved.updatedAt }
}

export async function deleteVoiceAvatar() {
  const deleted = await getDb().delete(voiceAvatars).returning({ id: voiceAvatars.id })

  return deleted.length > 0
}
