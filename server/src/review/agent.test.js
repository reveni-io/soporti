import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockRunStreamed = vi.fn()
const mockWithTrace = vi.fn((_name, runAgent) => runAgent())
class MockMaxTurnsExceededError extends Error {}
const MockAgent = vi.fn(function (options) {
  this.options = options
  this.clone = config => new MockAgent({ ...options, ...config })
})

vi.mock('@openai/agents', () => ({
  Agent: MockAgent,
  withTrace: mockWithTrace,
  MaxTurnsExceededError: MockMaxTurnsExceededError,
  tool: def => def,
}))

vi.mock('../agent/run-streamed.js', () => ({ runStreamed: (...a) => mockRunStreamed(...a) }))

const mockGetDirectoryContents = vi.fn()
const mockGetFileContents = vi.fn()
const mockSearchCode = vi.fn()
const mockFindFiles = vi.fn()
const mockGitLogFile = vi.fn()
const mockGitBlame = vi.fn()
const mockGetDirectoryContentsAt = vi.fn()
const mockGetFileContentsAt = vi.fn()
const mockSearchCodeAt = vi.fn()
const mockFindFilesAt = vi.fn()
const mockGitLogFileAt = vi.fn()
const mockGitBlameAt = vi.fn()
const mockGitDiffAt = vi.fn()

vi.mock('../repo-pool/index.js', async () => ({
  pageLines: (await vi.importActual('../repo-pool/operations.js')).pageLines,
  gitDiffAt: (...a) => mockGitDiffAt(...a),
  getDirectoryContents: (...a) => mockGetDirectoryContents(...a),
  getFileContents: (...a) => mockGetFileContents(...a),
  searchCode: (...a) => mockSearchCode(...a),
  findFiles: (...a) => mockFindFiles(...a),
  gitLogFile: (...a) => mockGitLogFile(...a),
  gitBlame: (...a) => mockGitBlame(...a),
  getDirectoryContentsAt: (...a) => mockGetDirectoryContentsAt(...a),
  getFileContentsAt: (...a) => mockGetFileContentsAt(...a),
  searchCodeAt: (...a) => mockSearchCodeAt(...a),
  findFilesAt: (...a) => mockFindFilesAt(...a),
  gitLogFileAt: (...a) => mockGitLogFileAt(...a),
  gitBlameAt: (...a) => mockGitBlameAt(...a),
}))

const mockShortcutConfigured = vi.fn()
const mockSentryConfigured = vi.fn()
const mockPostgresConfigured = vi.fn()
const mockBetterstackConfigured = vi.fn()

vi.mock('../shortcut/client.js', () => ({
  isConfigured: () => mockShortcutConfigured(),
  getStory: vi.fn(),
  searchStories: vi.fn(),
}))
vi.mock('../sentry/client.js', () => ({
  isConfigured: () => mockSentryConfigured(),
  getIssue: vi.fn(),
  searchIssues: vi.fn(),
}))
vi.mock('../postgres/client.js', () => ({
  isConfigured: () => mockPostgresConfigured(),
  listSchemas: vi.fn(),
  listTables: vi.fn(),
  describeTables: vi.fn(),
  runQuery: vi.fn(),
}))
vi.mock('../betterstack/client.js', () => ({
  isConfigured: () => mockBetterstackConfigured(),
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

const CACHE_BREAKPOINT = { providerData: { anthropic: { cacheControl: { type: 'ephemeral' } } } }
const REVIEW_MODEL_ID = 'claude-haiku-5-5'
const mockResolveModel = vi.fn(async () => resolvedModel({}))
const mockCacheBreakpoint = vi.fn(async () => CACHE_BREAKPOINT)
vi.mock('../llm/model.js', () => ({
  resolveModelForAgent: (...a) => mockResolveModel(...a),
  cacheBreakpoint: (...a) => mockCacheBreakpoint(...a),
}))
vi.mock('../db/agent-runs.js', () => ({ recordAgentRun: vi.fn() }))

function resolvedModel(modelSettings, finalAnswerModelSettings = { ...modelSettings, toolChoice: 'none' }) {
  return { model: 'test-model', modelSettings, finalAnswerModelSettings }
}

const { recordAgentRun } = await import('../db/agent-runs.js')
const { buildReviewInstructions } = await import('./prompt.js')
const { MAX_PAGE_CHARS, REVIEW_OUTPUT_ERROR, REVIEW_TURN_LIMIT_ERROR } = await import('../constants.js')
const { buildRepoTools, buildDataTools, buildDiffTools, buildReviewToolkit, runReviewAgent } =
  await import('./agent.js')

function overview(overrides = {}) {
  return {
    walkthrough: 'Rounds refunds to cents before persisting them.',
    changes: [{ label: 'Refund rounding', files: ['src/refunds.js'], summary: 'Rounds before saving.' }],
    effort: 2,
    reviewMinutes: 10,
    diagram: null,
    tests: null,
    previousFindings: null,
    fixedThreads: [],
    verdict: 'comment',
    ...overrides,
  }
}

function finding(overrides = {}) {
  return {
    path: 'src/refunds.js',
    startLine: null,
    line: 12,
    severity: 'minor',
    category: 'bug',
    title: 'Rounding drops the last cent.',
    body: 'Math.floor truncates negative amounts.',
    suggestion: null,
    fixPrompt: 'Use Math.round in roundToCents and add a test for -0.005.',
    ...overrides,
  }
}

function toolNames(tools) {
  return tools.map(t => t.name)
}

function verdict(overrides = {}) {
  return {
    id: 'F1',
    verdict: 'confirmed',
    severity: 'major',
    checked: true,
    duplicateOf: null,
    suggestionValid: false,
    evidence: 'src/refunds.js:12 truncates.',
    ...overrides,
  }
}

function reviewOutput(overrides = {}) {
  return { overview: null, findings: [], note: '', verdicts: [], ...overrides }
}

const HISTORY = [
  { role: 'user', content: '# Pull Request #7 — Fix rounding\n\n## Your task: the security pass' },
  { type: 'function_call', name: 'get_file_contents', callId: 'call-1', arguments: '{"path":"src/refunds.js"}' },
  { type: 'function_call_result', name: 'get_file_contents', callId: 'call-1', output: 'export function round() {}' },
]

const WRAPPED_UP_OUTPUT = reviewOutput({
  findings: [finding()],
  note: 'Stopped at the turn limit after reading src/refunds.js.',
})

function runContext() {
  return { usage: { requests: 42, inputTokens: 850_000, outputTokens: 10_000 } }
}

function hitTurnLimit(context = runContext()) {
  return async (agent, input, options) => {
    const error = new MockMaxTurnsExceededError('Max turns (42) exceeded')

    const handled = await options.errorHandlers.maxTurns({ error, context, runData: { history: HISTORY } })
    if (!handled) throw error

    return {
      finalOutput: handled.finalOutput,
      state: { usage: context.usage },
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'get_file_contents' } }],
    }
  }
}

function agentRun(overrides = {}) {
  return {
    name: 'Soporti Review Finder (security)',
    repoFullName: 'acme-io/app',
    tools: [{ name: 'get_file_diff' }],
    sharedContext: { text: '# Pull Request #7 — Fix rounding', inlinedPaths: [] },
    task: '## Your task: the security pass',
    channel: 'pr_review',
    subject: 'acme-io/app#7',
    maxTurns: 42,
    logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  }
}

describe('the output format every review agent shares', () => {
  beforeEach(() => vi.clearAllMocks())

  async function reviewOutputSchema() {
    mockRunStreamed.mockResolvedValueOnce({ finalOutput: reviewOutput() })
    await runReviewAgent(agentRun())

    return MockAgent.mock.calls.at(-1)[0].outputType
  }

  it('accepts the overview of the overview agent, with no findings and no verdicts', async () => {
    const output = reviewOutput({
      overview: overview({
        verdict: 'approve',
        diagram: 'sequenceDiagram\n  A->>B: refund',
        previousFindings: '- Fixed',
        fixedThreads: ['T1', 'T3'],
      }),
    })

    expect((await reviewOutputSchema()).parse(output)).toEqual(output)
  })

  it('accepts the tests of the overview: what each test file verifies, what is not covered and the concerns', async () => {
    const schema = await reviewOutputSchema()
    const tests = {
      suites: [{ file: 'src/refunds.test.js', verifies: 'Rounds a partial refund to cents.' }],
      untested: ['`src/refunds.js` → `roundToCents`: negative amounts.'],
      concerns: ['`src/refunds.test.js` → "rounds": only checks that `convert` was called.'],
    }
    const output = reviewOutput({ overview: overview({ tests }) })

    expect(schema.parse(output)).toEqual(output)
    expect(schema.parse(reviewOutput({ overview: overview({ tests: null }) })).overview.tests).toBeNull()
    expect(() => schema.parse(reviewOutput({ overview: overview({ tests: { suites: [], untested: [] } }) }))).toThrow()
  })

  it('accepts the findings and the note of a finder pass, with no overview', async () => {
    const schema = await reviewOutputSchema()
    const output = reviewOutput({
      findings: [finding({ startLine: 10, suggestion: 'const cents = Math.round(amount * 100)' })],
      note: 'Follows CLAUDE.md.',
    })

    expect(schema.parse(output)).toEqual(output)
    expect(schema.parse(reviewOutput({ findings: [finding({ line: null })] })).findings[0].line).toBeNull()
  })

  it('accepts the verdicts of a verifier', async () => {
    const output = reviewOutput({ verdicts: [verdict({ verdict: 'duplicate', duplicateOf: 'F2', severity: 'minor' })] })

    expect((await reviewOutputSchema()).parse(output)).toEqual(output)
  })

  it('tags every finding with one of the review categories and leaves the effort unbounded for the server to clamp', async () => {
    const schema = await reviewOutputSchema()

    for (const category of ['bug', 'security', 'performance', 'maintainability', 'tests', 'standards', 'spec']) {
      expect(schema.parse(reviewOutput({ findings: [finding({ category })] })).findings[0].category).toBe(category)
    }
    expect(schema.parse(reviewOutput({ overview: overview({ effort: 9 }) })).overview.effort).toBe(9)
  })

  it('rejects unknown verdicts, severities and categories and a finding without a title or fix prompt', async () => {
    const schema = await reviewOutputSchema()

    expect(() => schema.parse(reviewOutput({ overview: overview({ verdict: 'request_changes' }) }))).toThrow()
    expect(() => schema.parse(reviewOutput({ overview: overview({ fixedThreads: undefined }) }))).toThrow()
    expect(() => schema.parse(reviewOutput({ findings: [finding({ severity: 'blocker' })] }))).toThrow()
    expect(() => schema.parse(reviewOutput({ findings: [finding({ category: 'vibes' })] }))).toThrow()
    expect(() => schema.parse(reviewOutput({ findings: [finding({ title: undefined })] }))).toThrow()
    expect(() => schema.parse(reviewOutput({ findings: [finding({ fixPrompt: undefined })] }))).toThrow()
    expect(() => schema.parse(reviewOutput({ verdicts: [verdict({ verdict: 'maybe' })] }))).toThrow()
    expect(() => schema.parse(reviewOutput({ verdicts: [verdict({ suggestionValid: undefined })] }))).toThrow()
    expect(() => schema.parse(reviewOutput({ verdicts: [verdict({ checked: undefined })] }))).toThrow()
  })

  it('requires the part of every role, so every agent answers in exactly the same format', async () => {
    const schema = await reviewOutputSchema()

    for (const part of ['overview', 'findings', 'note', 'verdicts']) {
      expect(() => schema.parse({ ...reviewOutput(), [part]: undefined })).toThrow()
    }
  })
})

describe('buildReviewToolkit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const configured of [mockShortcutConfigured, mockPostgresConfigured, mockBetterstackConfigured]) {
      configured.mockReturnValue(false)
    }
    mockSentryConfigured.mockReturnValue(true)
  })

  it('builds the repository and data tools once, next to the tools of the overview agent', async () => {
    const overviewTools = [{ name: 'suggest_reviewer' }]

    const toolkit = await buildReviewToolkit({ repoFullName: 'acme-io/app', rootPath: '/tmp/wt-pr-7', overviewTools })

    expect(toolNames(toolkit.repoTools)).toEqual(toolNames(buildRepoTools('acme-io/app')))
    expect(toolNames(toolkit.dataTools)).toEqual(['get_sentry_issue', 'search_sentry_issues'])
    expect(toolkit.overviewTools).toBe(overviewTools)
  })
})

describe('buildRepoTools', () => {
  beforeEach(() => vi.clearAllMocks())

  it('accepts centerLine 0 as "no center line" in get_file_contents', () => {
    const getFile = buildRepoTools('acme-io/app').find(t => t.name === 'get_file_contents')

    expect(getFile.parameters.parse({ path: 'src/a.js', centerLine: 0 }).centerLine).toBe(0)
  })

  it('exposes the repository tools, pinned to the triggered repository with no repo parameter', async () => {
    const tools = buildRepoTools('acme-io/app')

    expect(toolNames(tools)).toEqual([
      'get_directory_contents',
      'get_file_contents',
      'search_code',
      'find_files',
      'git_log_file',
      'git_blame',
    ])
    for (const t of tools) expect(Object.keys(t.parameters.shape)).not.toContain('repo')

    mockGetFileContents.mockResolvedValue({ lines: [] })
    const getFile = tools.find(t => t.name === 'get_file_contents')
    await getFile.execute({ path: 'src/a.js', offset: 0, limit: 100, centerLine: null, contextLines: 100 })
    expect(mockGetFileContents).toHaveBeenCalledWith('acme-io/app', 'src/a.js', {
      offset: 0,
      limit: 100,
      centerLine: null,
      contextLines: 100,
    })

    mockSearchCode.mockResolvedValue([])
    const search = tools.find(t => t.name === 'search_code')
    await search.execute({ query: 'foo', pathGlob: '', caseInsensitive: false, regex: false, maxResults: 10 })
    expect(mockSearchCode).toHaveBeenCalledWith('acme-io/app', 'foo', {
      pathGlob: '',
      caseInsensitive: false,
      regex: false,
      maxResults: 10,
    })

    mockGitBlame.mockResolvedValue({})
    const blame = tools.find(t => t.name === 'git_blame')
    await blame.execute({ path: 'src/a.js', startLine: 1, endLine: null })
    expect(mockGitBlame).toHaveBeenCalledWith('acme-io/app', 'src/a.js', { startLine: 1, endLine: null })
  })

  it('defaults its file reads to a narrow window and bounds its search results', () => {
    const tools = buildRepoTools('acme-io/app')

    const read = tools.find(t => t.name === 'get_file_contents').parameters.parse({ path: 'src/a.js' })
    expect(read.limit).toBe(300)
    expect(read.contextLines).toBe(100)
    expect(read.centerLine).toBeNull()
    expect(tools.find(t => t.name === 'search_code').parameters.parse({ query: 'foo' }).maxResults).toBe(100)
    expect(tools.find(t => t.name === 'find_files').parameters.parse({ pattern: '*.js' }).maxResults).toBe(50)
  })

  it('tells the model how long a search_code query can be', () => {
    const search = buildRepoTools('acme-io/app').find(t => t.name === 'search_code')

    expect(search.description).toContain('The query is at most 1024 characters')
  })

  it('reads through the PR-head checkout when given one', async () => {
    const tools = buildRepoTools('acme-io/app', '/tmp/wt-pr-7')

    mockGetFileContentsAt.mockResolvedValue({ lines: [] })
    await tools
      .find(t => t.name === 'get_file_contents')
      .execute({ path: 'src/a.js', offset: 0, limit: 100, centerLine: 412, contextLines: 40 })
    expect(mockGetFileContentsAt).toHaveBeenCalledWith('/tmp/wt-pr-7', 'src/a.js', {
      offset: 0,
      limit: 100,
      centerLine: 412,
      contextLines: 40,
    })
    expect(mockGetFileContents).not.toHaveBeenCalled()

    mockFindFilesAt.mockResolvedValue({ items: [] })
    await tools.find(t => t.name === 'find_files').execute({ pattern: '*.js', maxResults: 10 })
    expect(mockFindFilesAt).toHaveBeenCalledWith('/tmp/wt-pr-7', '*.js', { maxResults: 10 })
  })
})

describe('buildDataTools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const configured of [
      mockShortcutConfigured,
      mockSentryConfigured,
      mockPostgresConfigured,
      mockBetterstackConfigured,
    ]) {
      configured.mockReturnValue(false)
    }
  })

  it('returns no tool when no data integration is configured', async () => {
    expect(await buildDataTools()).toEqual([])
  })

  it('adds the Shortcut, Sentry and Postgres tools when those integrations are configured', async () => {
    mockShortcutConfigured.mockReturnValue(true)
    mockSentryConfigured.mockReturnValue(true)
    mockPostgresConfigured.mockReturnValue(true)

    expect(toolNames(await buildDataTools())).toEqual([
      'get_shortcut_story',
      'get_shortcut_epic',
      'search_shortcut_stories',
      'get_sentry_issue',
      'search_sentry_issues',
      'list_databases',
      'list_database_schemas',
      'list_database_tables',
      'describe_database_table',
      'query_database',
    ])
  })

  it('adds only the tools of the configured integrations', async () => {
    mockSentryConfigured.mockReturnValue(true)

    expect(toolNames(await buildDataTools())).toEqual(['get_sentry_issue', 'search_sentry_issues'])
  })

  it('adds the Better Stack log tools only when the integration is configured', async () => {
    mockBetterstackConfigured.mockReturnValue(true)

    const names = toolNames(await buildDataTools())
    expect(names).toContain('list_log_sources')
    expect(names).toContain('search_logs')
    expect(names).toContain('query_logs')
  })
})

describe('runReviewAgent', () => {
  beforeEach(() => vi.clearAllMocks())

  it('streams an agent with the resolved model on the shared context, cached up to there, followed by its own task', async () => {
    mockResolveModel.mockResolvedValueOnce(resolvedModel({ reasoning: { effort: 'high' } }))
    mockRunStreamed.mockResolvedValue({ finalOutput: reviewOutput({ note: 'ok' }) })
    const controller = new AbortController()
    const onAnswerStart = vi.fn()

    const result = await runReviewAgent(agentRun({ signal: controller.signal, onAnswerStart }))

    expect(result).toEqual({ output: reviewOutput({ note: 'ok' }), wrappedUp: false, unreadStandards: [] })
    expect(mockResolveModel).toHaveBeenCalledWith({ channel: 'review' })
    expect(mockCacheBreakpoint).toHaveBeenCalledWith({ channel: 'review' })
    expect(MockAgent).toHaveBeenCalledTimes(1)
    expect(MockAgent.mock.calls[0][0]).toEqual({
      name: 'Soporti Review Finder (security)',
      model: 'test-model',
      instructions: buildReviewInstructions('acme-io/app'),
      tools: [{ name: 'get_file_diff' }],
      outputType: expect.any(Object),
      modelSettings: { reasoning: { effort: 'high' } },
    })
    expect(mockRunStreamed).toHaveBeenCalledTimes(1)
    const [agentArg, inputArg, optionsArg] = mockRunStreamed.mock.calls[0]
    expect(agentArg).toBeInstanceOf(MockAgent)
    expect(inputArg).toEqual([
      {
        role: 'user',
        content: [
          { type: 'input_text', text: '# Pull Request #7 — Fix rounding', ...CACHE_BREAKPOINT },
          { type: 'input_text', text: '## Your task: the security pass' },
        ],
      },
    ])
    expect(optionsArg).toEqual({
      maxTurns: 42,
      signal: controller.signal,
      toolNotFoundBehavior: 'return_error_to_model',
      tracing: { includeTaskAndTurnSpans: false },
      errorHandlers: { maxTurns: expect.any(Function) },
      onAnswerStart,
    })
  })

  it('keeps a standards pass file and task after the cache breakpoint for its rules', async () => {
    mockRunStreamed.mockResolvedValue({ finalOutput: reviewOutput() })
    const sharedContext = { text: 'PR and root rules', fileText: '### src/a.js\n1 +a', inlinedPaths: ['src/a.js'] }

    await runReviewAgent(agentRun({ sharedContext, task: 'Check src/a.js' }))

    expect(mockRunStreamed).toHaveBeenCalledTimes(1)
    expect(mockRunStreamed.mock.calls[0][1][0].content).toEqual([
      { type: 'input_text', text: 'PR and root rules', ...CACHE_BREAKPOINT },
      { type: 'input_text', text: '### src/a.js\n1 +a' },
      { type: 'input_text', text: 'Check src/a.js' },
    ])
  })

  it('counts the inlined prefix and all distinct pages of each local standard, independently for each pass', async () => {
    const tools = buildRepoTools('acme-io/app')
    const read = tools.find(tool => tool.name === 'get_file_contents')
    const standards = {
      documents: [
        { path: 'REVIEW.md', truncated: true, nextOffset: 2 },
        { path: 'acme-io/guides/guide.md', linkedFrom: 'REVIEW.md', truncated: true },
      ],
      notInlined: [{ path: 'src/AGENTS.md' }],
    }
    mockGetFileContents.mockImplementation(async (_repo, path, { offset }) => {
      return { path, offset, lineCount: 2, totalLines: 4, content: 'a\nb' }
    })
    mockRunStreamed.mockImplementationOnce(async (_agent, _input, { context }) => {
      await read.execute({ path: 'src/AGENTS.md', offset: 2 }, { context })
      await read.execute({ path: 'REVIEW.md', offset: 2 }, { context })
      await read.execute({ path: 'src/AGENTS.md', offset: 0 }, { context })
      return { finalOutput: reviewOutput() }
    })
    mockRunStreamed.mockImplementationOnce(async (_agent, _input, { context }) => {
      await read.execute({ path: 'src/AGENTS.md', offset: 0 }, { context })
      await read.execute({ path: 'src/AGENTS.md', offset: 0 }, { context })
      await read.execute({ path: 'another/AGENTS.md', offset: 2 }, { context })
      return { finalOutput: reviewOutput() }
    })

    const first = await runReviewAgent(agentRun({ tools, standards }))
    const second = await runReviewAgent(agentRun({ tools, standards }))

    expect(first).toEqual({ output: reviewOutput(), wrappedUp: false, unreadStandards: [] })
    expect(second).toEqual({
      output: reviewOutput(),
      wrappedUp: false,
      unreadStandards: ['src/AGENTS.md', 'REVIEW.md'],
    })
    expect(recordAgentRun).toHaveBeenCalledTimes(2)
    expect(recordAgentRun.mock.calls.map(([run]) => run.status)).toEqual(['ok', 'ok'])
  })

  it('does not count a standards line cut by the tool as read even on the last page', async () => {
    const tools = buildRepoTools('acme-io/app')
    const read = tools.find(tool => tool.name === 'get_file_contents')
    const path = 'src/AGENTS.md'
    const standards = { documents: [{ path, truncated: true, nextOffset: 1 }], notInlined: [] }
    mockGetFileContents.mockResolvedValueOnce({
      path,
      offset: 1,
      lineCount: 1,
      totalLines: 2,
      truncated: false,
      cutLineChars: MAX_PAGE_CHARS + 1,
      content: 'A partial line',
    })
    mockRunStreamed.mockImplementationOnce(async (_agent, _input, { context }) => {
      await read.execute({ path, offset: 1 }, { context })
      return { finalOutput: reviewOutput() }
    })

    const result = await runReviewAgent(agentRun({ tools, standards }))

    expect(result.unreadStandards).toEqual(['src/AGENTS.md'])
  })

  it('gives every agent the same instructions and output format, whatever its role and task', async () => {
    mockRunStreamed.mockResolvedValue({ finalOutput: reviewOutput() })

    await runReviewAgent(agentRun({ name: 'Soporti Review Overview', task: '# Your role: the overview agent' }))
    await runReviewAgent(agentRun({ name: 'Soporti Review Verifier', task: '# Your role: a verifier' }))

    const [overviewAgent, verifierAgent] = MockAgent.mock.calls.map(([options]) => options)
    expect(verifierAgent.instructions).toBe(overviewAgent.instructions)
    expect(verifierAgent.outputType).toBe(overviewAgent.outputType)
    const [overviewInput, verifierInput] = mockRunStreamed.mock.calls.map(([, input]) => input[0].content)
    expect(verifierInput[0]).toEqual(overviewInput[0])
    expect(verifierInput[1]).not.toEqual(overviewInput[1])
  })

  it('marks no cache breakpoint when the provider caches the prompt on its own', async () => {
    mockCacheBreakpoint.mockResolvedValueOnce({})
    mockRunStreamed.mockResolvedValue({ finalOutput: reviewOutput() })

    await runReviewAgent(agentRun())

    const [, input] = mockRunStreamed.mock.calls[0]
    expect(input[0].content[0]).toEqual({ type: 'input_text', text: '# Pull Request #7 — Fix rounding' })
  })

  it('traces the run with the PR as the session and the pass on that PR as the question', async () => {
    mockRunStreamed.mockResolvedValue({ finalOutput: reviewOutput({ note: 'ok' }) })

    await runReviewAgent(agentRun())

    expect(mockWithTrace).toHaveBeenCalledTimes(1)
    expect(mockWithTrace).toHaveBeenCalledWith('Agent workflow', expect.any(Function), {
      metadata: { sessionId: 'acme-io/app#7', question: 'Soporti Review Finder (security) on acme-io/app#7' },
    })
  })

  it('records the run on its channel against the PR it reviewed', async () => {
    mockRunStreamed.mockResolvedValue({
      finalOutput: reviewOutput({ note: 'ok' }),
      state: { usage: { requests: 4, inputTokens: 40_000, outputTokens: 1500 } },
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'get_file_contents' } }],
    })

    await runReviewAgent(agentRun({ channel: 'pr_review_verify' }))

    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_review_verify',
      status: 'ok',
      subject: 'acme-io/app#7',
      userId: null,
      usage: { requests: 4, inputTokens: 40_000, outputTokens: 1500, cachedInputTokens: 0, cacheWriteTokens: 0 },
      durationMs: expect.any(Number),
      tools: ['get_file_contents'],
    })
  })

  it('hands the model it ran on and the tokens it spent to the caller', async () => {
    mockResolveModel.mockResolvedValueOnce({ ...resolvedModel({}), modelId: REVIEW_MODEL_ID })
    mockRunStreamed.mockResolvedValue({
      finalOutput: reviewOutput({ note: 'ok' }),
      state: { usage: { requests: 4, inputTokens: 40_000, outputTokens: 1500 } },
    })
    const onUsage = vi.fn()

    await runReviewAgent(agentRun({ onUsage }))

    expect(onUsage).toHaveBeenCalledTimes(1)
    expect(onUsage).toHaveBeenCalledWith({
      modelId: REVIEW_MODEL_ID,
      usage: { requests: 4, inputTokens: 40_000, outputTokens: 1500, cachedInputTokens: 0, cacheWriteTokens: 0 },
    })
  })

  it('hands the tokens it burnt to the caller when the run produces no final output', async () => {
    mockResolveModel.mockResolvedValueOnce({ ...resolvedModel({}), modelId: REVIEW_MODEL_ID })
    mockRunStreamed.mockResolvedValueOnce({
      finalOutput: undefined,
      state: { usage: { requests: 20, inputTokens: 400_000, outputTokens: 8000 } },
    })
    const onUsage = vi.fn()

    await expect(runReviewAgent(agentRun({ onUsage }))).rejects.toThrow(/no output/i)

    expect(onUsage).toHaveBeenCalledTimes(1)
    expect(onUsage).toHaveBeenCalledWith({
      modelId: REVIEW_MODEL_ID,
      usage: { requests: 20, inputTokens: 400_000, outputTokens: 8000, cachedInputTokens: 0, cacheWriteTokens: 0 },
    })
  })

  it('throws and records the tokens it burnt when the run produces no final output', async () => {
    mockRunStreamed.mockResolvedValueOnce({
      finalOutput: undefined,
      state: { usage: { requests: 20, inputTokens: 400_000, outputTokens: 8000 } },
      newItems: [{ type: 'tool_call_item', rawItem: { name: 'search_code' } }],
    })

    const err = await runReviewAgent(agentRun()).catch(error => error)

    expect(err.message).toMatch(/no output.*turn limit/i)
    expect(err.code).toBe(REVIEW_OUTPUT_ERROR)

    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_review',
      status: 'error',
      subject: 'acme-io/app#7',
      userId: null,
      usage: { requests: 20, inputTokens: 400_000, outputTokens: 8000, cachedInputTokens: 0, cacheWriteTokens: 0 },
      durationMs: expect.any(Number),
      tools: ['search_code'],
    })
  })

  it('hands the tokens a run spent to the caller before reporting that it hit the turn limit', async () => {
    mockResolveModel.mockResolvedValueOnce({ ...resolvedModel({}), modelId: REVIEW_MODEL_ID })
    const cause = Object.assign(new MockMaxTurnsExceededError('Max turns (42) exceeded'), {
      state: { usage: { requests: 42, inputTokens: 850_000, outputTokens: 10_000 } },
    })
    mockRunStreamed.mockRejectedValue(cause)
    const onUsage = vi.fn()

    const err = await runReviewAgent(agentRun({ onUsage })).catch(e => e)

    expect(err.code).toBe(REVIEW_TURN_LIMIT_ERROR)
    expect(onUsage).toHaveBeenCalledTimes(1)
    expect(onUsage).toHaveBeenCalledWith({
      modelId: REVIEW_MODEL_ID,
      usage: { requests: 42, inputTokens: 850_000, outputTokens: 10_000, cachedInputTokens: 0, cacheWriteTokens: 0 },
    })
  })

  it('reports the turn limit when the run exceeds it', async () => {
    const cause = new MockMaxTurnsExceededError('Max turns (42) exceeded')
    mockRunStreamed.mockRejectedValue(cause)

    const err = await runReviewAgent(agentRun()).catch(e => e)

    expect(err.message).toBe('The run hit the turn limit of 42 turns.')
    expect(err.code).toBe(REVIEW_TURN_LIMIT_ERROR)
    expect(err.maxTurns).toBe(42)
    expect(err.cause).toBe(cause)
    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_review',
      status: 'error',
      subject: 'acme-io/app#7',
      userId: null,
    })
  })

  it('wraps up at the turn limit with one more call to the same agent, without tools, on the history so far', async () => {
    mockResolveModel.mockResolvedValueOnce(resolvedModel({ reasoning: { effort: 'high' } }))
    const context = runContext()
    mockRunStreamed
      .mockImplementationOnce(hitTurnLimit(context))
      .mockResolvedValueOnce({ finalOutput: WRAPPED_UP_OUTPUT })
    const controller = new AbortController()
    const options = agentRun({ signal: controller.signal })

    const result = await runReviewAgent(options)

    expect(result).toEqual({ output: WRAPPED_UP_OUTPUT, wrappedUp: true, unreadStandards: [] })
    expect(mockRunStreamed).toHaveBeenCalledTimes(2)
    expect(mockWithTrace).toHaveBeenCalledTimes(1)
    const [wrapUpAgent, wrapUpInput, wrapUpOptions] = mockRunStreamed.mock.calls[1]
    expect(wrapUpAgent.options).toEqual({
      name: 'Soporti Review Finder (security)',
      model: 'test-model',
      instructions: buildReviewInstructions('acme-io/app'),
      tools: [{ name: 'get_file_diff' }],
      outputType: MockAgent.mock.calls[0][0].outputType,
      modelSettings: { reasoning: { effort: 'high' }, toolChoice: 'none' },
    })
    expect(wrapUpInput).toEqual([
      ...HISTORY,
      { role: 'user', content: expect.stringMatching(/^## Turn limit reached\n\nYou have used all 42 turns/) },
    ])
    expect(wrapUpOptions).toEqual({
      context,
      maxTurns: 1,
      signal: controller.signal,
      toolNotFoundBehavior: 'return_error_to_model',
      tracing: { includeTaskAndTurnSpans: false },
    })
    expect(wrapUpOptions.context).toBe(context)
    expect(options.logger.warn).not.toHaveBeenCalled()
  })

  it('records the tokens of the wrap-up call with the run it belongs to and hands them to the caller', async () => {
    mockResolveModel.mockResolvedValueOnce({ ...resolvedModel({}), modelId: REVIEW_MODEL_ID })
    mockRunStreamed.mockImplementationOnce(hitTurnLimit()).mockImplementationOnce(async (agent, input, { context }) => {
      context.usage.requests += 1
      context.usage.inputTokens += 90_000
      context.usage.outputTokens += 2000
      return { finalOutput: WRAPPED_UP_OUTPUT }
    })
    const onUsage = vi.fn()

    await runReviewAgent(agentRun({ onUsage }))

    expect(onUsage).toHaveBeenCalledTimes(1)
    expect(onUsage).toHaveBeenCalledWith({
      modelId: REVIEW_MODEL_ID,
      usage: { requests: 43, inputTokens: 940_000, outputTokens: 12_000, cachedInputTokens: 0, cacheWriteTokens: 0 },
    })
    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_review',
      status: 'ok',
      subject: 'acme-io/app#7',
      userId: null,
      usage: { requests: 43, inputTokens: 940_000, outputTokens: 12_000, cachedInputTokens: 0, cacheWriteTokens: 0 },
      durationMs: expect.any(Number),
      tools: ['get_file_contents'],
    })
  })

  it('fails with the turn limit exactly as before when the wrap-up call fails', async () => {
    mockRunStreamed.mockImplementationOnce(hitTurnLimit()).mockRejectedValueOnce(new Error('model unavailable'))
    const options = agentRun()

    const err = await runReviewAgent(options).catch(e => e)

    expect(err.message).toBe('The run hit the turn limit of 42 turns.')
    expect(err.code).toBe(REVIEW_TURN_LIMIT_ERROR)
    expect(err.cause).toBeInstanceOf(MockMaxTurnsExceededError)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_review',
      status: 'error',
      subject: 'acme-io/app#7',
      userId: null,
    })
    expect(options.logger.warn).toHaveBeenCalledTimes(1)
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] Soporti Review Finder (security) could not wrap up at the turn limit on acme-io/app#7 (model unavailable)'
    )
  })

  it('aborts the wrap-up call when the review is superseded', async () => {
    const controller = new AbortController()
    mockRunStreamed.mockImplementationOnce(hitTurnLimit()).mockImplementationOnce(
      (agent, input, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        })
    )
    const options = agentRun({ signal: controller.signal })

    const running = runReviewAgent(options)
    await vi.waitFor(() => expect(mockRunStreamed).toHaveBeenCalledTimes(2))
    controller.abort()

    await expect(running).rejects.toThrow('aborted')
    expect(options.logger.warn).not.toHaveBeenCalled()
  })

  it('rethrows any other run failure unchanged and records it', async () => {
    const failure = new Error('model unavailable')
    mockRunStreamed.mockRejectedValue(failure)

    await expect(runReviewAgent(agentRun())).rejects.toBe(failure)

    expect(recordAgentRun).toHaveBeenCalledTimes(1)
    expect(recordAgentRun).toHaveBeenCalledWith({
      channel: 'pr_review',
      status: 'error',
      subject: 'acme-io/app#7',
      userId: null,
    })
  })
})

describe('buildDiffTools', () => {
  beforeEach(() => vi.clearAllMocks())

  const PATCH = '@@ -1,2 +1,3 @@\n line one\n-old two\n+new two\n+three'

  function findTool(diffTools, name) {
    return diffTools.tools.find(t => t.name === name)
  }

  async function readDiff(diffTools, input) {
    const getFileDiff = findTool(diffTools, 'get_file_diff')
    return JSON.parse(await getFileDiff.execute(getFileDiff.parameters.parse(input)))
  }

  it('returns the GitHub patch of a changed file and counts the file as reviewed', async () => {
    const diffTools = buildDiffTools({ files: [{ filename: 'src/a.js', patch: PATCH }] })

    const result = await readDiff(diffTools, { path: 'src/a.js' })

    expect(result).toEqual({
      path: 'src/a.js',
      content: '@@ -1,2 +1,3 @@\n1  line one\n  -old two\n2 +new two\n3 +three',
      offset: 0,
      lineCount: 5,
      totalLines: 5,
      truncated: false,
    })
    expect(diffTools.reviewedPaths).toEqual(new Set(['src/a.js']))
    expect(mockGitDiffAt).not.toHaveBeenCalled()
  })

  it('counts the files whose diff was inlined as reviewed from the start', () => {
    const diffTools = buildDiffTools({
      files: [
        { filename: 'src/a.js', patch: PATCH },
        { filename: 'src/b.js', patch: PATCH },
      ],
      inlinedPaths: ['src/a.js'],
    })

    expect(diffTools.reviewedPaths).toEqual(new Set(['src/a.js']))
  })

  it('pages a long diff and counts the file as reviewed only once every page was read', async () => {
    const longPatch = ['@@ -1,0 +1,2500 @@', ...Array.from({ length: 2499 }, (_, i) => `+line ${i}`)].join('\n')
    const diffTools = buildDiffTools({ files: [{ filename: 'src/big.js', patch: longPatch }] })

    const first = await readDiff(diffTools, { path: 'src/big.js' })

    expect(first.lineCount).toBe(1000)
    expect(first.totalLines).toBe(2500)
    expect(first.truncated).toBe(true)
    expect(first.nextOffset).toBe(1000)
    expect(first.hint).toMatch(/Diff has 2500 lines/)
    expect(diffTools.reviewedPaths.size).toBe(0)

    await readDiff(diffTools, { path: 'src/big.js', offset: 2000 })
    expect(diffTools.reviewedPaths.size).toBe(0)

    const middle = await readDiff(diffTools, { path: 'src/big.js', offset: first.nextOffset })
    expect(middle.content.split('\n')[0]).toBe('1000 +line 999')
    expect(diffTools.reviewedPaths).toEqual(new Set(['src/big.js']))
  })

  it('caps oversized diff lines and never marks their file as fully read after the last page', async () => {
    const minified = `{"data":{"__schema":${'x'.repeat(2_000_000)}}}`
    mockGitDiffAt.mockResolvedValue(`@@ -0,0 +1,2 @@\n+${minified}\n+${minified}`)
    const diffTools = buildDiffTools({
      files: [{ filename: 'tests/shopify_schema.json', additions: 2, deletions: 0 }],
      rootPath: '/tmp/wt-pr-7',
      diffBaseSha: 'base1234',
    })

    const pages = []
    for (let offset = 0; offset !== undefined; offset = pages.at(-1).nextOffset) {
      pages.push(await readDiff(diffTools, { path: 'tests/shopify_schema.json', offset, limit: 50 }))
    }

    expect(pages.map(page => page.lineCount)).toEqual([1, 1, 1])
    expect(pages.every(page => page.content.length <= MAX_PAGE_CHARS)).toBe(true)
    expect(pages[1].content.startsWith('1 +{"data":{"__schema":xxx')).toBe(true)
    expect(pages[1].content.endsWith(' … [line cut: 2,000,025 characters]')).toBe(true)
    expect(pages[1].hint).toMatch(/^Line 2 is 2,000,025 characters long/)
    expect(diffTools.reviewedPaths.has('tests/shopify_schema.json')).toBe(false)
  })

  it('bounds the page size to the file read limit', () => {
    const getFileDiff = findTool(buildDiffTools({ files: [] }), 'get_file_diff')

    expect(getFileDiff.parameters.parse({ path: 'a.js' })).toEqual({ path: 'a.js', offset: 0, limit: 1000 })
    expect(() => getFileDiff.parameters.parse({ path: 'a.js', limit: 5001 })).toThrow()
  })

  it('rejects paths that are not part of the PR without reading anything', async () => {
    const diffTools = buildDiffTools({
      files: [{ filename: 'src/a.js', patch: PATCH }],
      rootPath: '/tmp/wt-pr-7',
      diffBaseSha: 'base1234',
    })

    const result = await readDiff(diffTools, { path: '.env' })

    expect(result.error).toMatch(/not one of the files changed by this PR/)
    expect(mockGitDiffAt).not.toHaveBeenCalled()
    expect(diffTools.reviewedPaths.size).toBe(0)
  })

  it('falls back to a git diff in the PR-head checkout when GitHub returned no patch, running it once', async () => {
    const localDiff = 'diff --git a/package-lock.json b/package-lock.json\n@@ -1 +1 @@\n-"a"\n+"b"'
    mockGitDiffAt.mockResolvedValue(localDiff)
    const diffTools = buildDiffTools({
      files: [{ filename: 'package-lock.json', additions: 6000, deletions: 5000 }],
      rootPath: '/tmp/wt-pr-7',
      diffBaseSha: 'base1234',
    })

    const first = await readDiff(diffTools, { path: 'package-lock.json', limit: 2 })
    const second = await readDiff(diffTools, { path: 'package-lock.json', offset: 2 })

    expect(first.content).toBe('  diff --git a/package-lock.json b/package-lock.json\n@@ -1 +1 @@')
    expect(second.content).toBe('  -"a"\n1 +"b"')
    expect(mockGitDiffAt).toHaveBeenCalledTimes(1)
    expect(mockGitDiffAt).toHaveBeenCalledWith('/tmp/wt-pr-7', 'package-lock.json', { baseSha: 'base1234' })
    expect(diffTools.reviewedPaths).toEqual(new Set(['package-lock.json']))
  })

  it('cannot read a patch-less file without a PR-head checkout, which leaves it not reviewed', async () => {
    const files = [{ filename: 'db/seed.sql', additions: 9000, deletions: 0 }]

    for (const options of [{}, { rootPath: '/tmp/wt-pr-7' }, { diffBaseSha: 'base1234' }]) {
      const diffTools = buildDiffTools({ files, ...options })

      const result = await readDiff(diffTools, { path: 'db/seed.sql' })

      expect(result.error).toMatch(/no patch for this file/)
      expect(diffTools.reviewedPaths.size).toBe(0)
    }
    expect(mockGitDiffAt).not.toHaveBeenCalled()
  })

  it('surfaces a failing git diff to the agent without counting the file as reviewed', async () => {
    mockGitDiffAt.mockRejectedValue(new Error('git diff failed: bad object'))
    const diffTools = buildDiffTools({
      files: [{ filename: 'yarn.lock', additions: 10, deletions: 0 }],
      rootPath: '/tmp/wt-pr-7',
      diffBaseSha: 'base1234',
    })

    await expect(readDiff(diffTools, { path: 'yarn.lock' })).rejects.toThrow('git diff failed: bad object')
    expect(diffTools.reviewedPaths.size).toBe(0)
  })

  it('registers get_diff_since_last_review only on an incremental re-review', () => {
    const names = changes => buildDiffTools({ files: [], changes }).tools.map(t => t.name)

    expect(names(null)).toEqual(['get_file_diff'])
    expect(names({ status: 'diverged' })).toEqual(['get_file_diff'])
    expect(names({ status: 'unavailable' })).toEqual(['get_file_diff'])
    expect(names({ status: 'incremental', files: [] })).toEqual(['get_file_diff', 'get_diff_since_last_review'])
  })

  it('returns the patch pushed since the last review without counting the file as reviewed', async () => {
    const diffTools = buildDiffTools({
      files: [{ filename: 'src/a.js', patch: PATCH }],
      changes: {
        status: 'incremental',
        files: [
          { filename: 'src/a.js', patch: '@@ -3 +3 @@\n-three\n+3' },
          { filename: 'src/huge.js', additions: 7000 },
        ],
      },
    })
    const since = findTool(diffTools, 'get_diff_since_last_review')

    const changed = JSON.parse(await since.execute(since.parameters.parse({ path: 'src/a.js' })))
    const noPatch = JSON.parse(await since.execute(since.parameters.parse({ path: 'src/huge.js' })))
    const unchanged = JSON.parse(await since.execute(since.parameters.parse({ path: 'src/b.js' })))

    expect(changed).toEqual({
      path: 'src/a.js',
      content: '@@ -3 +3 @@\n  -three\n3 +3',
      offset: 0,
      lineCount: 3,
      totalLines: 3,
      truncated: false,
    })
    expect(noPatch.error).toMatch(/no patch.*get_file_diff/)
    expect(unchanged.error).toMatch(/did not change since your last review/)
    expect(diffTools.reviewedPaths.size).toBe(0)
  })
})
