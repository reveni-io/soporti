import { createHash } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'

let queue = []
let calls = []

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target) {
  const call = { op, target: tableName(target), steps: {} }
  calls.push(call)
  const record = name => value => {
    call.steps[name] = value
    return chain
  }
  const chain = {
    from: table => {
      call.target = tableName(table)
      return chain
    },
    values: record('values'),
    orderBy: record('orderBy'),
    limit: () => chain,
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])
      return promise.then(resolve, reject)
    },
  }
  return chain
}

const handle = {
  select: () => makeChain('select'),
  insert: table => makeChain('insert', table),
  delete: table => makeChain('delete', table),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const db = await import('./voice-avatars.js')

const UPDATED_AT = new Date('2026-12-08T17:00:00Z')

beforeEach(() => {
  queue = []
  calls = []
})

describe('getVoiceAvatarInfo', () => {
  it('returns the size, hash and date of the stored avatar', async () => {
    queue = [[{ sha256: 'abc', bytes: 1024, updatedAt: UPDATED_AT }]]

    expect(await db.getVoiceAvatarInfo()).toEqual({ sha256: 'abc', bytes: 1024, updatedAt: UPDATED_AT })
    expect(calls[0].target).toBe('voice_avatars')
  })

  it('returns null when no avatar is stored', async () => {
    expect(await db.getVoiceAvatarInfo()).toBeNull()
  })
})

describe('getVoiceAvatar', () => {
  it('returns the stored file', async () => {
    const data = Buffer.from('glTF')
    queue = [[{ data, sha256: 'abc' }]]

    expect(await db.getVoiceAvatar()).toEqual({ data, sha256: 'abc' })
  })

  it('returns null when no avatar is stored', async () => {
    expect(await db.getVoiceAvatar()).toBeNull()
  })
})

describe('saveVoiceAvatar', () => {
  it('replaces the stored avatar with the new file and its hash', async () => {
    const buffer = Buffer.from('glTF-avatar')
    queue = [[], [{ sha256: 'ignored', updatedAt: UPDATED_AT }]]

    const saved = await db.saveVoiceAvatar(buffer)

    expect(calls.map(call => [call.op, call.target])).toEqual([
      ['delete', 'voice_avatars'],
      ['insert', 'voice_avatars'],
    ])
    expect(calls[1].steps.values).toEqual({ data: buffer, sha256: createHash('sha256').update(buffer).digest('hex') })
    expect(saved).toEqual({ sha256: 'ignored', bytes: buffer.length, updatedAt: UPDATED_AT })
  })
})

describe('deleteVoiceAvatar', () => {
  it('reports whether an avatar was removed', async () => {
    queue = [[{ id: 1 }], []]

    expect(await db.deleteVoiceAvatar()).toBe(true)
    expect(await db.deleteVoiceAvatar()).toBe(false)
    expect(calls.every(call => call.op === 'delete' && call.target === 'voice_avatars')).toBe(true)
  })
})
