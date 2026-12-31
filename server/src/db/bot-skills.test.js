import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal()),
  and: (...preds) => ({ op: 'and', preds }),
  eq: (col, val) => ({ op: 'eq', col, val }),
}))

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    where: value => {
      call.steps.where = value
      return chain
    },
    orderBy: () => chain,
    limit: () => chain,
    values: value => {
      call.steps.values = value
      return chain
    },
    set: value => {
      call.steps.set = value
      return chain
    },
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(queue.shift() ?? []).then(resolve, reject),
  }
  return chain
}

const db = {
  select: () => makeChain('select'),
  insert: () => makeChain('insert'),
  update: () => makeChain('update'),
  delete: () => makeChain('delete'),
  execute: statement => {
    calls.push({ op: 'execute', steps: { statement } })
    return Promise.resolve([])
  },
  transaction: fn => fn(db),
}

vi.mock('./index.js', () => ({ getDb: () => db }))

const { botSkills } = await import('./schema.js')
const { listBotSkills, getBotSkill, createBotSkill, updateBotSkill, deleteBotSkill } = await import('./bot-skills.js')

const SCOPE = { botId: 4, userId: 7 }
const OWNED = {
  op: 'and',
  preds: [
    { op: 'eq', col: botSkills.botId, val: 4 },
    { op: 'eq', col: botSkills.userId, val: 7 },
  ],
}
const SKILL = {
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  instructions: '1. Search the disputes.\n2. Answer with a table.',
}

function ownedNamed(name) {
  return { op: 'and', preds: [{ op: 'eq', col: botSkills.name, val: name }, OWNED] }
}

function lockText(call) {
  return call.steps.statement.queryChunks.map(chunk => chunk.value?.join('') ?? '').join('')
}

beforeEach(() => {
  queue = []
  calls = []
})

describe('listBotSkills', () => {
  it('returns the skills of the bot scoped to its owner', async () => {
    const rows = [{ id: 2, name: 'disputes-summary', whenToUse: 'Weekly.' }]
    queue = [rows]

    expect(await listBotSkills(SCOPE)).toEqual(rows)
    expect(calls[0].steps.where).toEqual(OWNED)
  })
})

describe('getBotSkill', () => {
  it('returns the skill of that name owned by the bot and its owner', async () => {
    const row = { id: 2, ...SKILL }
    queue = [[row]]

    expect(await getBotSkill('disputes-summary', SCOPE)).toEqual(row)
    expect(calls[0].steps.where).toEqual(ownedNamed('disputes-summary'))
  })

  it('returns null when the bot has no skill of that name', async () => {
    expect(await getBotSkill('missing', SCOPE)).toBeNull()
  })
})

describe('createBotSkill', () => {
  it('inserts the skill for the bot and its owner after taking the per-bot lock', async () => {
    const skill = { id: 5, name: SKILL.name, whenToUse: SKILL.whenToUse }
    queue = [[], [{ total: 3 }], [skill]]

    expect(await createBotSkill(SCOPE, SKILL, { keep: 20 })).toEqual({ skill })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'select', 'insert'])
    expect(lockText(calls[0])).toContain('pg_advisory_xact_lock')
    expect(calls[0].steps.statement.queryChunks).toContain(4)
    expect(calls[1].steps.where).toEqual(ownedNamed(SKILL.name))
    expect(calls[2].steps.where).toEqual(OWNED)
    expect(calls[3].steps.values).toEqual({ botId: 4, userId: 7, ...SKILL })
  })

  it('refuses a name the bot already uses without changing it', async () => {
    queue = [[{ id: 2 }]]

    expect(await createBotSkill(SCOPE, SKILL, { keep: 20 })).toEqual({ exists: true })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select'])
  })

  it('refuses a new skill when the bot keeps as many as it can', async () => {
    queue = [[], [{ total: 20 }]]

    expect(await createBotSkill(SCOPE, SKILL, { keep: 20 })).toEqual({ full: true })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'select'])
  })
})

describe('updateBotSkill', () => {
  it('changes the owned skill of that name even when the bot is full, without counting', async () => {
    const skill = { id: 2, name: SKILL.name, whenToUse: 'Every Monday.' }
    queue = [[{ id: 2 }], [skill]]

    const updated = await updateBotSkill(SKILL.name, SCOPE, { ...SKILL, whenToUse: 'Every Monday.' })

    expect(updated).toEqual({ skill })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'update'])
    expect(calls[1].steps.where).toEqual(ownedNamed(SKILL.name))
    expect(calls[2].steps.where).toEqual(ownedNamed(SKILL.name))
    expect(calls[2].steps.set).toEqual({ ...SKILL, whenToUse: 'Every Monday.', updatedAt: expect.any(Date) })
  })

  it('renames the skill when the new name is free', async () => {
    const skill = { id: 2, name: 'disputes-report', whenToUse: SKILL.whenToUse }
    queue = [[{ id: 2 }], [], [skill]]

    expect(await updateBotSkill(SKILL.name, SCOPE, { ...SKILL, name: 'disputes-report' })).toEqual({ skill })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'select', 'update'])
    expect(calls[2].steps.where).toEqual(ownedNamed('disputes-report'))
  })

  it('refuses to rename the skill to a name another skill of the bot uses', async () => {
    queue = [[{ id: 2 }], [{ id: 3 }]]

    expect(await updateBotSkill(SKILL.name, SCOPE, { ...SKILL, name: 'disputes-report' })).toEqual({ exists: true })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'select'])
  })

  it('returns null when the bot has no skill of that name, before looking at the new name', async () => {
    queue = [[]]

    expect(await updateBotSkill('missing', SCOPE, { ...SKILL, name: 'disputes-report' })).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['execute', 'select'])
  })

  it('returns null when the skill is forgotten between the check and the update', async () => {
    queue = [[{ id: 2 }], []]

    expect(await updateBotSkill(SKILL.name, SCOPE, SKILL)).toBeNull()
  })
})

describe('deleteBotSkill', () => {
  it('reports whether an owned skill of that name was deleted', async () => {
    queue = [[{ id: 3 }], []]

    expect(await deleteBotSkill(SKILL.name, SCOPE)).toBe(true)
    expect(await deleteBotSkill(SKILL.name, SCOPE)).toBe(false)
    expect(calls[0].steps.where).toEqual(ownedNamed(SKILL.name))
  })
})
