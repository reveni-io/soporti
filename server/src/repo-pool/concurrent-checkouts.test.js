import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RepoPool } from './pool.js'

const REPO = 'acme/shop'
const PULL_NUMBERS = [1, 2, 3, 4]
const ISOLATED_GIT_ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '1' }
const SEED_IDENTITY = ['-c', 'user.name=Seed', '-c', 'user.email=seed@example.com']

const savedEnv = {}
let base
let pool

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim()
}

async function commitFile(seed, content, message) {
  await writeFile(join(seed, 'app.js'), content)
  git(seed, 'add', '--all')
  git(seed, ...SEED_IDENTITY, 'commit', '--quiet', '-m', message)
}

async function seedPullRequests(origin, seed) {
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', origin])
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', seed])
  await commitFile(seed, 'main\n', 'Seed')
  git(seed, 'push', '--quiet', origin, 'main')

  for (const number of PULL_NUMBERS) {
    git(seed, 'switch', '--quiet', '-c', `pr-${number}`, 'main')
    await commitFile(seed, `pull request ${number}\n`, `Pull request ${number}`)
    git(seed, 'push', '--quiet', origin, `HEAD:refs/pull/${number}/head`)
  }
}

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'soporti-concurrent-checkouts-'))
  const origins = join(base, 'origins')
  const env = {
    ...ISOLATED_GIT_ENV,
    GIT_CONFIG_KEY_0: `url.file://${origins}/.insteadOf`,
    GIT_CONFIG_VALUE_0: 'https://x-access-token:test-token@github.com/',
  }
  for (const [key, value] of Object.entries(env)) {
    savedEnv[key] = process.env[key]
    process.env[key] = value
  }

  await seedPullRequests(join(origins, `${REPO}.git`), join(base, 'seed'))
  pool = new RepoPool({
    basePath: join(base, 'pool'),
    cleanupMs: 3_600_000,
    getGithubToken: async () => 'test-token',
  })
})

afterAll(async () => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await pool.shutdown()
  await rm(base, { recursive: true, force: true })
})

describe('RepoPool concurrent checkouts', () => {
  it('checks out several pull requests of the same repository at once, each with its own code', async () => {
    const worktrees = await Promise.all(PULL_NUMBERS.map(number => pool.acquireWorktree(REPO, number)))
    const contents = await Promise.all(worktrees.map(worktree => readFile(join(worktree.localPath, 'app.js'), 'utf8')))

    expect(contents).toEqual(PULL_NUMBERS.map(number => `pull request ${number}\n`))
    expect(pool.entries.get(REPO).refCount).toBe(PULL_NUMBERS.length)

    await Promise.all(worktrees.map(worktree => worktree.release()))

    expect(pool.entries.get(REPO).refCount).toBe(0)
    expect(git(pool.entries.get(REPO).localPath, 'worktree', 'list').split('\n')).toHaveLength(1)
  })
})
