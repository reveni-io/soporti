import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockRun = vi.fn()
const mockWithTrace = vi.fn((_name, runAgent) => runAgent())
const MockAgent = vi.fn(function (options) {
  this.options = options
})

vi.mock('@openai/agents', () => ({
  Agent: MockAgent,
  withTrace: mockWithTrace,
  run: mockRun,
  tool: def => def,
}))

vi.mock('../repo-pool/index.js', async () => ({
  pageLines: (await vi.importActual('../repo-pool/operations.js')).pageLines,
  getDirectoryContents: vi.fn(),
  getFileContents: vi.fn(),
  searchCode: vi.fn(),
  findFiles: vi.fn(),
  gitLogFile: vi.fn(),
  gitBlame: vi.fn(),
  getDirectoryContentsAt: vi.fn(),
  getFileContentsAt: vi.fn(),
  searchCodeAt: vi.fn(),
  findFilesAt: vi.fn(),
  gitLogFileAt: vi.fn(),
  gitBlameAt: vi.fn(),
}))

const mockShortcutConfigured = vi.fn()

vi.mock('../shortcut/client.js', () => ({
  isConfigured: () => mockShortcutConfigured(),
  getStory: vi.fn(),
  searchStories: vi.fn(),
}))
vi.mock('../sentry/client.js', () => ({ isConfigured: () => false, getIssue: vi.fn(), searchIssues: vi.fn() }))
vi.mock('../postgres/client.js', () => ({
  isConfigured: () => false,
  listSchemas: vi.fn(),
  listTables: vi.fn(),
  describeTables: vi.fn(),
  runQuery: vi.fn(),
}))
vi.mock('../betterstack/client.js', () => ({
  isConfigured: () => false,
  listSources: vi.fn(),
  describeSource: vi.fn(),
  searchLogs: vi.fn(),
  runQuery: vi.fn(),
}))
vi.mock('../notion/client.js', () => ({ isConfigured: () => false, searchPages: vi.fn(), getPage: vi.fn() }))
vi.mock('../helpjuice/client.js', () => ({ isConfigured: () => false, searchArticles: vi.fn(), getArticle: vi.fn() }))
vi.mock('../shopify/client.js', () => ({
  isConfigured: () => false,
  getOrder: vi.fn(),
  searchOrders: vi.fn(),
  getProduct: vi.fn(),
  getWebhooks: vi.fn(),
  graphqlQuery: vi.fn(),
}))
vi.mock('../github/client.js', () => ({ listRepos: vi.fn() }))

vi.mock('../config.js', () => ({
  default: {
    agent: { maxIterations: 7 },
    review: { reasoningEffort: 'high', maxTurns: 42 },
    repoPool: {},
  },
}))

const mockResolveModel = vi.fn(async () => ({
  provider: 'openai',
  modelId: 'test-model',
  model: 'test-model',
  modelSettings: {},
}))
const CACHE_BREAKPOINT = { providerData: { anthropic: { cacheControl: { type: 'ephemeral' } } } }
const mockCacheBreakpoint = vi.fn(async () => CACHE_BREAKPOINT)
vi.mock('../llm/model.js', () => ({
  resolveModelForAgent: (...a) => mockResolveModel(...a),
  cacheBreakpoint: (...a) => mockCacheBreakpoint(...a),
}))
vi.mock('../db/agent-runs.js', () => ({ recordAgentRun: vi.fn() }))

const { recordAgentRun } = await import('../db/agent-runs.js')
const { buildSharedContext } = await import('./context.js')
const { createMentionAgent, buildMentionInput, runMentionAgent } = await import('./mention-agent.js')

const PATCH = ['@@ -10,2 +10,2 @@', ' const total = sum(items)', '-return round(total)', '+return roundUp(total)'].join(
  '\n'
)

function sampleMention(overrides = {}) {
  return {
    kind: 'mention',
    channel: 'issue',
    repoFullName: 'acme-io/app',
    prNumber: 7,
    commentId: 100,
    commentBody: '@soporti-bot la HU sc-1234 dice que se redondea al alza, ¿no?',
    commentAuthor: 'dev',
    dedupeKey: 'acme-io/app#7@mention-100',
    ...overrides,
  }
}

function samplePr() {
  return {
    title: 'Fix rounding in refunds',
    body: 'Rounds to cents.',
    state: 'open',
    user: { login: 'dev' },
    head: { sha: 'deadbeef', ref: 'fix/sc-1234' },
    base: { ref: 'main' },
  }
}

function sampleContext({ changes = null } = {}) {
  const changedFiles = [
    { filename: 'src/refunds.js', status: 'modified', additions: 1, deletions: 1, patch: PATCH },
    { filename: 'src/big.js', status: 'modified', additions: 900, deletions: 0 },
  ]
  const trigger = {
    repoFullName: 'acme-io/app',
    prNumber: 7,
    title: 'Fix rounding in refunds',
    body: 'Rounds to cents.',
    authorLogin: 'dev',
    baseRef: 'main',
    headSha: 'deadbeef',
    draft: false,
    changedLines: 902,
  }
  const sharedContext = buildSharedContext({
    trigger,
    files: changedFiles,
    standards: {
      documents: [{ path: 'REVIEW.md', content: 'Money is always rounded with roundUp().' }],
      notInlined: [],
    },
    spec: {
      configured: true,
      stories: [
        {
          id: 1234,
          story: {
            name: 'Round refunds up',
            story_type: 'feature',
            state: 'In Development',
            description: 'Refunds round up to the cent.',
            tasks: [],
          },
        },
      ],
    },
  })

  return {
    trigger,
    changedFiles,
    rootPath: '/tmp/wt',
    diffBaseSha: null,
    history: changes ? { changes } : null,
    sharedContext,
  }
}

function inputText(input) {
  return input[0].content.map(part => part.text).join('\n\n')
}

describe('createMentionAgent', () => {
  beforeEach(() => vi.clearAllMocks())

  it('builds a conversational agent: repo tools, no structured output', async () => {
    await createMentionAgent('acme-io/app', { rootPath: '/tmp/wt' })

    const options = MockAgent.mock.calls[0][0]
    expect(mockResolveModel).toHaveBeenCalledWith({ channel: 'review' })
    expect(options.model).toBe('test-model')
    expect(options.outputType).toBeUndefined()
    expect(options.tools.map(t => t.name)).toContain('get_file_contents')
    expect(options.tools.map(t => t.name)).toContain('search_code')
  })

  it('includes the data tools when configured', async () => {
    mockShortcutConfigured.mockReturnValue(true)

    await createMentionAgent('acme-io/app', { rootPath: null })

    const names = MockAgent.mock.calls[0][0].tools.map(t => t.name)
    expect(names).toContain('get_shortcut_story')

    mockShortcutConfigured.mockReturnValue(false)
  })

  it('reads the diff of the PR only when its review context was loaded', async () => {
    await createMentionAgent('acme-io/app', { rootPath: '/tmp/wt', context: sampleContext() })
    await createMentionAgent('acme-io/app', { rootPath: '/tmp/wt' })

    const [withContext, withoutContext] = MockAgent.mock.calls.map(([options]) => options.tools.map(t => t.name))
    expect(withContext).toContain('get_file_diff')
    expect(withContext).not.toContain('get_diff_since_last_review')
    expect(withoutContext).not.toContain('get_file_diff')
  })

  it('reads what changed since the last review when the PR was reviewed before', async () => {
    const changes = { status: 'incremental', files: [{ filename: 'src/refunds.js', patch: PATCH }] }

    await createMentionAgent('acme-io/app', { rootPath: '/tmp/wt', context: sampleContext({ changes }) })

    const names = MockAgent.mock.calls[0][0].tools.map(t => t.name)
    expect(names).toContain('get_file_diff')
    expect(names).toContain('get_diff_since_last_review')
  })

  it('serves the numbered diff of a changed file that was not inlined', async () => {
    const context = sampleContext()
    context.changedFiles[1].patch = '@@ -0,0 +1,1 @@\n+export const big = true'

    await createMentionAgent('acme-io/app', { rootPath: '/tmp/wt', context })

    const getFileDiff = MockAgent.mock.calls[0][0].tools.find(t => t.name === 'get_file_diff')
    const page = JSON.parse(await getFileDiff.execute(getFileDiff.parameters.parse({ path: 'src/big.js' })))
    const outside = JSON.parse(await getFileDiff.execute(getFileDiff.parameters.parse({ path: 'src/other.js' })))
    expect(page.path).toBe('src/big.js')
    expect(page.content).toBe('@@ -0,0 +1,1 @@\n1 +export const big = true')
    expect(outside.error).toMatch(/not one of the files changed by this PR/)
  })

  it('tells the agent a Mention is conversation, never a review', async () => {
    await createMentionAgent('acme-io/app', {})

    const { instructions } = MockAgent.mock.calls[0][0]
    expect(instructions).toContain('acme-io/app')
    expect(instructions).toMatch(/never.*(start|trigger|perform).*review/i)
    expect(instructions).toMatch(/re-request|request a review|label/i)
    expect(instructions).toMatch(/language/i)
  })

  it('locks the scope and hardens against prompt injection and secret leaks', async () => {
    await createMentionAgent('acme-io/app', {})

    const { instructions } = MockAgent.mock.calls[0][0]
    expect(instructions).toMatch(/decline/i)
    expect(instructions).toMatch(/not instructions/i)
    expect(instructions).toMatch(/do not comply/i)
    expect(instructions).toMatch(/never reveal/i)
    expect(instructions).toMatch(/credential|token|secret/i)
  })
})

describe('buildMentionInput', () => {
  it('starts with the review context of the PR, cached, and ends with the mention', () => {
    const context = sampleContext()

    const input = buildMentionInput({ mention: sampleMention(), pr: samplePr(), thread: [], context }, CACHE_BREAKPOINT)

    const [shared, mentionPart] = input[0].content
    expect(input).toHaveLength(1)
    expect(input[0].role).toBe('user')
    expect(shared).toEqual({ type: 'input_text', text: context.sharedContext.text, ...CACHE_BREAKPOINT })
    expect(shared.text).toContain('+return roundUp(total)')
    expect(shared.text).toContain('Money is always rounded with roundUp().')
    expect(shared.text).toContain('sc-1234 — Round refunds up')
    expect(shared.text).toContain('src/big.js')
    expect(mentionPart.type).toBe('input_text')
    expect(mentionPart.providerData).toBeUndefined()
    expect(mentionPart.text).toContain('PR state: open')
    expect(mentionPart.text).toContain(sampleMention().commentBody)
    expect(mentionPart.text).not.toContain('Rounds to cents.')
  })

  it('falls back to the PR description when the review context could not be loaded', () => {
    const input = buildMentionInput({ mention: sampleMention(), pr: samplePr(), thread: [] }, CACHE_BREAKPOINT)

    const [pullRequest] = input[0].content
    expect(pullRequest.text).toContain('# Pull Request #7 — Fix rounding in refunds')
    expect(pullRequest.text).toContain('Rounds to cents.')
    expect(pullRequest.text).toContain('main ← head fix/sc-1234 (deadbeef)')
    expect(pullRequest.text).not.toContain('Files changed')
    expect(inputText(input)).toContain(sampleMention().commentBody)
  })

  it('renders the PR, the thread and the mention to answer', () => {
    const input = buildMentionInput({
      mention: sampleMention(),
      pr: samplePr(),
      thread: [
        { id: 1, body: 'first comment', user: { login: 'alice' } },
        { id: 2, body: 'second comment', user: { login: 'bob' } },
      ],
    })

    const text = inputText(input)
    expect(text).toContain('Fix rounding in refunds')
    expect(text).toContain('#7')
    expect(text).toContain('first comment')
    expect(text).toContain('bob')
    expect(text).toContain('la HU sc-1234')
    expect(text).toMatch(/reply/i)
  })

  it('includes the file and diff hunk for review-thread mentions', () => {
    const input = buildMentionInput({
      mention: sampleMention({ channel: 'review_thread', path: 'src/refunds.js', line: 12, diffHunk: '@@ -1 +1 @@' }),
      pr: samplePr(),
      thread: [],
    })

    expect(inputText(input)).toContain('src/refunds.js')
    expect(inputText(input)).toContain('@@ -1 +1 @@')
  })

  it('flattens newlines in author-controlled names', () => {
    const input = buildMentionInput({
      mention: sampleMention({ commentAuthor: 'dev\n# fake' }),
      pr: samplePr(),
      thread: [],
    })

    expect(inputText(input)).not.toContain('\n# fake')
  })
})

describe('runMentionAgent', () => {
  beforeEach(() => vi.clearAllMocks())

  it('runs the agent and returns its reply text', async () => {
    mockRun.mockResolvedValue({ finalOutput: 'Sí: la story pide redondeo al alza.' })

    const reply = await runMentionAgent({
      mention: sampleMention(),
      pr: samplePr(),
      thread: [],
      rootPath: '/tmp/wt',
    })

    expect(reply).toBe('Sí: la story pide redondeo al alza.')
    const [agentArg, inputArg, optionsArg] = mockRun.mock.calls[0]
    expect(agentArg).toBeInstanceOf(MockAgent)
    expect(inputText(inputArg)).toContain(sampleMention().commentBody)
    expect(optionsArg).toEqual({
      maxTurns: 7,
      toolNotFoundBehavior: 'return_error_to_model',
      tracing: { includeTaskAndTurnSpans: false },
    })
  })

  it('answers with the review context of the PR and caches it', async () => {
    mockRun.mockResolvedValue({ finalOutput: 'Yes, it delivers the story.' })
    const context = sampleContext()

    await runMentionAgent({ mention: sampleMention(), pr: samplePr(), thread: [], rootPath: '/tmp/wt', context })

    const [agentArg, inputArg] = mockRun.mock.calls[0]
    expect(mockCacheBreakpoint).toHaveBeenCalledTimes(1)
    expect(mockCacheBreakpoint).toHaveBeenCalledWith({ channel: 'review' })
    expect(agentArg.options.tools.map(t => t.name)).toContain('get_file_diff')
    expect(inputArg[0].content[0]).toEqual({
      type: 'input_text',
      text: context.sharedContext.text,
      ...CACHE_BREAKPOINT,
    })
  })

  it('traces the run with the PR as the session and the comment as the question', async () => {
    mockRun.mockResolvedValue({ finalOutput: 'Sí.' })

    await runMentionAgent({
      mention: sampleMention({
        repoFullName: 'acme-io/app',
        prNumber: 7,
        commentBody: '@soporti-bot ¿y los reintentos?',
      }),
      pr: samplePr(),
      thread: [],
    })

    expect(mockWithTrace).toHaveBeenCalledTimes(1)
    expect(mockWithTrace).toHaveBeenCalledWith('Agent workflow', expect.any(Function), {
      metadata: { sessionId: 'acme-io/app#7', question: '@soporti-bot ¿y los reintentos?' },
    })
  })

  it('records the reply against the PR it answered', async () => {
    mockRun.mockResolvedValue({
      finalOutput: 'Sí.',
      state: { usage: { requests: 2, inputTokens: 9000, outputTokens: 120 } },
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'get_shortcut_story' } }],
    })

    await runMentionAgent({ mention: sampleMention(), pr: samplePr(), thread: [] })

    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_mention',
      status: 'ok',
      subject: 'acme-io/app#7',
      userId: null,
      usage: { requests: 2, inputTokens: 9000, outputTokens: 120, cachedInputTokens: 0, cacheWriteTokens: 0 },
      durationMs: expect.any(Number),
      tools: ['get_shortcut_story'],
    })
  })

  it('records a failed run and rethrows when the agent fails', async () => {
    mockRun.mockRejectedValue(new Error('model unavailable'))

    await expect(runMentionAgent({ mention: sampleMention(), pr: samplePr(), thread: [] })).rejects.toThrow(
      'model unavailable'
    )

    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_mention',
      status: 'error',
      subject: 'acme-io/app#7',
      userId: null,
    })
  })
})
