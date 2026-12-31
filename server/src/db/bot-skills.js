import { and, asc, eq, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { botSkills } from './schema.js'

const BOT_SKILL_LOCK_NAMESPACE = 29704

const summaryColumns = {
  id: botSkills.id,
  name: botSkills.name,
  whenToUse: botSkills.whenToUse,
  updatedAt: botSkills.updatedAt,
}
const skillColumns = { ...summaryColumns, instructions: botSkills.instructions }

function ownedSkills({ botId, userId }) {
  return and(eq(botSkills.botId, botId), eq(botSkills.userId, userId))
}

function ownedSkill(name, scope) {
  return and(eq(botSkills.name, name), ownedSkills(scope))
}

export async function listBotSkills(scope) {
  return getDb().select(summaryColumns).from(botSkills).where(ownedSkills(scope)).orderBy(asc(botSkills.name))
}

export async function getBotSkill(name, scope) {
  const [skill] = await getDb().select(skillColumns).from(botSkills).where(ownedSkill(name, scope)).limit(1)

  return skill ?? null
}

async function lockBotSkills(tx, { botId }) {
  await tx.execute(sql`select pg_advisory_xact_lock(${BOT_SKILL_LOCK_NAMESPACE}, ${botId})`)
}

async function hasSkill(tx, name, scope) {
  const [skill] = await tx.select({ id: botSkills.id }).from(botSkills).where(ownedSkill(name, scope)).limit(1)

  return Boolean(skill)
}

async function countSkills(tx, scope) {
  const [row] = await tx
    .select({ total: sql`count(*)::int` })
    .from(botSkills)
    .where(ownedSkills(scope))

  return row?.total ?? 0
}

export async function createBotSkill(scope, { name, whenToUse, instructions }, { keep }) {
  return getDb().transaction(async tx => {
    await lockBotSkills(tx, scope)

    if (await hasSkill(tx, name, scope)) return { exists: true }
    if ((await countSkills(tx, scope)) >= keep) return { full: true }

    const [skill] = await tx
      .insert(botSkills)
      .values({ botId: scope.botId, userId: scope.userId, name, whenToUse, instructions })
      .returning(summaryColumns)

    return { skill }
  })
}

export async function updateBotSkill(name, scope, { name: newName, whenToUse, instructions }) {
  return getDb().transaction(async tx => {
    await lockBotSkills(tx, scope)

    if (!(await hasSkill(tx, name, scope))) return null
    if (newName !== name && (await hasSkill(tx, newName, scope))) return { exists: true }

    const [skill] = await tx
      .update(botSkills)
      .set({ name: newName, whenToUse, instructions, updatedAt: new Date() })
      .where(ownedSkill(name, scope))
      .returning(summaryColumns)

    return skill ? { skill } : null
  })
}

export async function deleteBotSkill(name, scope) {
  const deleted = await getDb().delete(botSkills).where(ownedSkill(name, scope)).returning({ id: botSkills.id })

  return deleted.length > 0
}
