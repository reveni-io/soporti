import { and, desc, eq, gt, isNotNull, isNull, lte } from 'drizzle-orm'
import { MAX_PASSKEYS_PER_USER, PASSKEY_CHALLENGE_TTL_MS } from '../constants.js'
import { getDb } from './index.js'
import { passkeyChallenges, passkeys, users } from './schema.js'

const passkeyColumns = {
  id: passkeys.id,
  name: passkeys.name,
  createdAt: passkeys.createdAt,
  lastUsedAt: passkeys.lastUsedAt,
}

export async function saveChallenge(challenge, userId = null) {
  const db = getDb()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + PASSKEY_CHALLENGE_TTL_MS)

  await db.delete(passkeyChallenges).where(lte(passkeyChallenges.expiresAt, now))
  await db.insert(passkeyChallenges).values({ challenge, userId, expiresAt })
}

export async function consumeChallenge(challenge, userId = null) {
  const owner = userId === null ? isNull(passkeyChallenges.userId) : eq(passkeyChallenges.userId, userId)
  const [row] = await getDb()
    .delete(passkeyChallenges)
    .where(and(eq(passkeyChallenges.challenge, challenge), owner, gt(passkeyChallenges.expiresAt, new Date())))
    .returning({ challenge: passkeyChallenges.challenge })

  return row?.challenge ?? null
}

export async function getPasskeyAccount(userId) {
  const [user] = await getDb()
    .select({
      email: users.email,
      name: users.name,
      role: users.role,
      passkeyHandle: users.passkeyHandle,
      hasGoogle: isNotNull(users.googleId),
      hasPassword: isNotNull(users.passwordHash),
    })
    .from(users)
    .where(eq(users.id, userId))

  return user ?? null
}

export async function listPasskeys(userId) {
  return getDb()
    .select(passkeyColumns)
    .from(passkeys)
    .where(eq(passkeys.userId, userId))
    .orderBy(desc(passkeys.createdAt))
}

export async function listCredentialIds(userId) {
  const rows = await getDb().select({ id: passkeys.credentialId }).from(passkeys).where(eq(passkeys.userId, userId))

  return rows.map(row => row.id)
}

async function lockPasskeys(tx, userId) {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')

  return tx.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.userId, userId))
}

export async function createPasskey(userId, { name, credentialId, publicKey, counter }) {
  return getDb().transaction(async tx => {
    const existing = await lockPasskeys(tx, userId)
    if (existing.length >= MAX_PASSKEYS_PER_USER) return { limitReached: true }

    const [passkey] = await tx
      .insert(passkeys)
      .values({ userId, name, credentialId, publicKey, counter })
      .onConflictDoNothing({ target: passkeys.credentialId })
      .returning(passkeyColumns)

    return { passkey: passkey ?? null }
  })
}

export async function deletePasskey(userId, id, canRemoveLast) {
  return getDb().transaction(async tx => {
    const existing = await lockPasskeys(tx, userId)
    if (!canRemoveLast && existing.length === 1 && existing[0].id === id) return { lastPasskey: true }

    const [deleted] = await tx
      .delete(passkeys)
      .where(and(eq(passkeys.userId, userId), eq(passkeys.id, id)))
      .returning({ id: passkeys.id })

    return { deleted: Boolean(deleted) }
  })
}

export async function findPasskey(credentialId) {
  const [row] = await getDb()
    .select({
      id: passkeys.id,
      credentialId: passkeys.credentialId,
      publicKey: passkeys.publicKey,
      counter: passkeys.counter,
      user: {
        id: users.id,
        email: users.email,
        name: users.name,
        picture: users.picture,
        role: users.role,
        passkeyHandle: users.passkeyHandle,
      },
    })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .where(eq(passkeys.credentialId, credentialId))

  return row ?? null
}

export async function recordPasskeyUse({ user, id, counter }, newCounter) {
  const [updated] = await getDb()
    .update(passkeys)
    .set({ counter: newCounter, lastUsedAt: new Date() })
    .where(and(eq(passkeys.id, id), eq(passkeys.userId, user.id), eq(passkeys.counter, counter)))
    .returning({ id: passkeys.id })

  return Boolean(updated)
}
