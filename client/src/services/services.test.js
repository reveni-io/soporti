import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  ApiError,
  absoluteApiUrl,
  absoluteAppUrl,
  addDatabaseConnection,
  connectGoogle,
  createAdminUser,
  createBot,
  createSchedule,
  createShare,
  createSkill,
  createSubagent,
  cancelVideo,
  cancelVideoExport,
  createVideo,
  createVideoVariant,
  deleteBot,
  clearBotMemories,
  deleteBotMemory,
  deleteBotRoutine,
  deleteBotSkill,
  getBotMemories,
  getBotSkill,
  getBotSkills,
  deleteConversation,
  deleteSchedule,
  deleteSkill,
  deleteSubagent,
  deleteVideo,
  disconnectGoogle,
  exportVideoVersion,
  decideOAuthAuthorization,
  generateVideo,
  getAdminStatus,
  getAuthConfig,
  getAuthMethods,
  getBotMessages,
  getBotRoutines,
  getBots,
  getConversation,
  getGoogleConnection,
  getHubspotConfig,
  getRepos,
  getSchedules,
  getSharedConversation,
  getSkill,
  getSkills,
  getSubagents,
  getVideo,
  getVideoFile,
  getVideoStoryTools,
  getVersionSubtitles,
  getVideoFrame,
  getVideoPreview,
  getVideoThumbnail,
  getSceneVoice,
  isConflict,
  isTemporaryFailure,
  isUnauthorized,
  listVideos,
  markBotRead,
  redraftStoryboard,
  refreshSession,
  removeDatabaseConnection,
  renderMermaid,
  retryVideoVersion,
  saveDatabaseMaxRows,
  saveGithubToken,
  saveGoogleClientSecret,
  saveHubspotPermissions,
  saveHubspotToken,
  saveSlackCredential,
  saveStoryboard,
  saveUserInstructions,
  setBotRoutinePaused,
  runBotRoutine,
  updateBotRoutine,
  updateBotSkill,
  getScheduleSharing,
  setScheduleSharing,
  getScheduleRun,
  searchConversations,
  sendVideoMessage,
  shareVideoVersion,
  signInWithGoogle,
  signInWithGoogleCode,
  signInWithPassword,
  streamChat,
  testHubspotConnection,
  getAwsConfig,
  saveAwsEnabled,
  saveAwsRegion,
  saveAwsAccessKey,
  testAwsConnection,
  updateBot,
  updateDatabaseConnection,
  updateSchedule,
  updateSkill,
  updateSubagent,
  listAnalyticsDashboards,
  createAnalyticsDashboard,
  updateAnalyticsDashboard,
  deleteAnalyticsDashboard,
  listAnalyticsCards,
  createAnalyticsCard,
  reviseAnalyticsCard,
  retryAnalyticsCard,
  updateAnalyticsCard,
  deleteAnalyticsCard,
  getAnalyticsCardData,
  runAnalyticsQuery,
  saveAnalyticsLayout,
  getPushPublicKey,
  savePushSubscription,
  deletePushSubscription,
  sendTestPush,
  stopChat,
  getVoiceConfig,
  transcribeSpeech,
  streamSpeech,
  getVoiceAvatar,
  getVoiceSettings,
  saveVoice,
  saveVoiceEnabled,
  uploadVoiceAvatar,
  deleteVoiceAvatar,
  answerFlowAsk,
  createFlow,
  deleteFlow,
  deleteFlowTemplate,
  getFlow,
  getFlowAsk,
  getFlowTemplates,
  getFlowTest,
  getShortcutTeams,
  getUsableGuards,
  goOnFlowRun,
  listFlowAsks,
  listFlowRuns,
  listFlows,
  runFlow,
  setFlowEnabled,
  shareFlowTemplate,
  stopFlowRun,
  stopFlowTest,
  testFlow,
  updateFlow,
} from './services.js'
import { CONFLICT_STATUS } from '../constants.js'

const ORIGINAL_BASE = import.meta.env.VITE_API_URL
const REJECTED_KEY =
  'HubSpot rejected the key (401): it is invalid, expired or was revoked. An admin has to add a Service Key in /admin → HubSpot.'
const FLOW_GRAPH = { blocks: [], lines: [] }
const FLOW_ENDPOINTS = [
  {
    name: 'lists the flows',
    call: token => listFlows(token),
    path: '/api/flows',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load your flows',
  },
  {
    name: 'lists the flows shared with everyone',
    call: token => getFlowTemplates(token),
    path: '/api/flows/templates',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the flows shared with everyone',
  },
  {
    name: 'shares a flow as a template',
    call: token => shareFlowTemplate(token, { flowId: 3, about: 'Sorts tickets.' }),
    path: '/api/admin/flow-templates',
    method: 'POST',
    body: { flowId: 3, about: 'Sorts tickets.' },
    errorMessage: 'Failed to share the flow',
  },
  {
    name: 'deletes a template, with its id made safe for the path',
    call: token => deleteFlowTemplate(token, 'triage tickets'),
    path: '/api/admin/flow-templates/triage%20tickets',
    method: 'DELETE',
    body: undefined,
    errorMessage: 'Failed to delete the template',
  },
  {
    name: 'creates a flow',
    call: token => createFlow(token, { name: 'Triage', graph: FLOW_GRAPH }),
    path: '/api/flows',
    method: 'POST',
    body: { name: 'Triage', graph: FLOW_GRAPH },
    errorMessage: 'Failed to create the flow',
  },
  {
    name: 'loads a flow',
    call: token => getFlow(token, 3),
    path: '/api/flows/3',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the flow',
  },
  {
    name: 'saves a flow',
    call: token => updateFlow(token, 3, { name: 'Triage', graph: FLOW_GRAPH }),
    path: '/api/flows/3',
    method: 'PUT',
    body: { name: 'Triage', graph: FLOW_GRAPH },
    errorMessage: 'Failed to save the flow',
  },
  {
    name: 'deletes a flow',
    call: token => deleteFlow(token, 3),
    path: '/api/flows/3',
    method: 'DELETE',
    body: undefined,
    errorMessage: 'Failed to delete the flow',
  },
  {
    name: 'turns a flow on',
    call: token => setFlowEnabled(token, 3, true),
    path: '/api/flows/3',
    method: 'PATCH',
    body: { enabled: true },
    errorMessage: 'Failed to turn the flow on or off',
  },
  {
    name: 'lists the runs of a flow',
    call: token => listFlowRuns(token, 3),
    path: '/api/flows/3/runs',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the runs of the flow',
  },
  {
    name: 'goes on with a run',
    call: token => goOnFlowRun(token, 3, 8),
    path: '/api/flows/3/runs/8/go-on',
    method: 'POST',
    body: undefined,
    errorMessage: 'Failed to go on with the run',
  },
  {
    name: 'stops a run',
    call: token => stopFlowRun(token, 3, 8),
    path: '/api/flows/3/runs/8/stop',
    method: 'POST',
    body: undefined,
    errorMessage: 'Failed to stop the run',
  },
  {
    name: 'runs a flow on a ticket',
    call: token => runFlow(token, 3, '123'),
    path: '/api/flows/3/runs',
    method: 'POST',
    body: { ticket: '123' },
    errorMessage: 'Failed to run the flow',
  },
  {
    name: 'tests a flow on a sample',
    call: token => testFlow(token, 3, { subject: 'Wrong size' }),
    path: '/api/flows/3/tests',
    method: 'POST',
    body: { sample: { subject: 'Wrong size' } },
    errorMessage: 'Failed to test the flow',
  },
  {
    name: 'loads a test',
    call: token => getFlowTest(token, 3, 8),
    path: '/api/flows/3/tests/8',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the test',
  },
  {
    name: 'stops a test',
    call: token => stopFlowTest(token, 3),
    path: '/api/flows/3/tests',
    method: 'DELETE',
    body: undefined,
    errorMessage: 'Failed to stop the test',
  },
  {
    name: 'lists what the flows ask',
    call: token => listFlowAsks(token),
    path: '/api/flow-asks',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load what your flows ask you',
  },
  {
    name: 'loads a question',
    call: token => getFlowAsk(token, 21),
    path: '/api/flow-asks/21',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the question',
  },
  {
    name: 'answers with the text as changed',
    call: token => answerFlowAsk(token, 21, { port: 'yes', text: 'We delete it.' }),
    path: '/api/flow-asks/21/answer',
    method: 'POST',
    body: { answer: 'yes', text: 'We delete it.' },
    errorMessage: 'Failed to send your answer',
  },
  {
    name: 'answers without a text the person could not change',
    call: token => answerFlowAsk(token, 21, { port: 'yes', text: 'We delete it.', isEditable: false }),
    path: '/api/flow-asks/21/answer',
    method: 'POST',
    body: { answer: 'yes' },
    errorMessage: 'Failed to send your answer',
  },
  {
    name: 'lists the usable guards',
    call: token => getUsableGuards(token),
    path: '/api/user/guards',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the guards',
  },
  {
    name: 'lists the Shortcut teams',
    call: token => getShortcutTeams(token),
    path: '/api/user/shortcut/teams',
    method: 'GET',
    body: undefined,
    errorMessage: 'Failed to load the Shortcut teams',
  },
]

function ok(body = {}) {
  return { ok: true, status: 200, json: async () => body }
}

function fail(status, body = {}) {
  return { ok: false, status, json: async () => body }
}

function lastCall() {
  return global.fetch.mock.calls[global.fetch.mock.calls.length - 1]
}

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue(ok())
})

afterEach(() => {
  import.meta.env.VITE_API_URL = ORIGINAL_BASE
})

describe('base url', () => {
  it('requests a relative path when no base url is configured', async () => {
    import.meta.env.VITE_API_URL = ''

    await getSkills('tok')

    expect(lastCall()[0]).toBe('/api/skills')
  })

  it('prefixes the configured base url', async () => {
    import.meta.env.VITE_API_URL = 'https://api.example.com'

    await getSkills('tok')

    expect(lastCall()[0]).toBe('https://api.example.com/api/skills')
  })

  it('falls back to the page origin only for absolute urls', () => {
    import.meta.env.VITE_API_URL = ''
    expect(absoluteApiUrl('/api/webhooks/github')).toBe(`${window.location.origin}/api/webhooks/github`)

    import.meta.env.VITE_API_URL = 'https://api.example.com'
    expect(absoluteApiUrl('/api/webhooks/github')).toBe('https://api.example.com/api/webhooks/github')
  })

  it('builds a share link on the app origin, never on the API host', () => {
    import.meta.env.VITE_API_URL = 'https://api.example.com'

    expect(absoluteAppUrl('/a/abc')).toBe(`${window.location.origin}/a/abc`)
  })
})

describe('request', () => {
  it('sends the bearer token and no body on reads', async () => {
    await getSkills('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/skills')
    expect(options.method).toBe('GET')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' })
    expect(options.body).toBeUndefined()
  })

  it('omits the authorization header on public endpoints', async () => {
    await getAuthMethods()

    const [url, options] = lastCall()
    expect(url).toBe('/api/auth/methods')
    expect(options.headers).toEqual({})
  })

  it('serializes the body and sets the json content type on writes', async () => {
    await createSkill('tok', { name: 'qa', description: '', instructions: 'do it' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/skills')
    expect(options.method).toBe('POST')
    expect(options.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(options.body)).toEqual({ name: 'qa', description: '', instructions: 'do it' })
  })

  it('returns the parsed json payload', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ skills: [{ id: 1 }] }))

    await expect(getSkills('tok')).resolves.toEqual({ skills: [{ id: 1 }] })
  })

  it('resolves to an empty object when the response has no json body', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204 })

    await expect(deleteConversation('tok', 'c1')).resolves.toEqual({})
  })

  it('throws an ApiError carrying the status', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(401))

    const error = await getSkills('tok').catch(err => err)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(isUnauthorized(error)).toBe(true)
  })

  it('prefers the server error message over the fallback', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(409, { error: 'A skill with that name already exists' }))

    await expect(createSkill('tok', {})).rejects.toThrow('A skill with that name already exists')
  })

  it('falls back to the per-call message when the error body is empty', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(getSkills('tok')).rejects.toThrow('Failed to load skills')
  })

  it('falls back to the status when there is no per-call message', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(503))

    await expect(getConversation('tok', 'c1')).rejects.toThrow('HTTP 503')
  })

  it('propagates network failures untouched', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(getSkills('tok')).rejects.toThrow('Failed to fetch')
  })
})

describe('isUnauthorized', () => {
  it('is false for any other error', () => {
    expect(isUnauthorized(new ApiError('nope', 403))).toBe(false)
    expect(isUnauthorized(new Error('boom'))).toBe(false)
    expect(isUnauthorized(null)).toBe(false)
  })
})

describe('isConflict', () => {
  it('is true only for a conflict', () => {
    expect(isConflict(new ApiError('taken', CONFLICT_STATUS))).toBe(true)
    expect(isConflict(new ApiError('nope', 404))).toBe(false)
    expect(isConflict(null)).toBe(false)
  })
})

describe('isTemporaryFailure', () => {
  it('is true for a failure that can pass on a retry: no answer, too many requests or a server error', () => {
    expect(isTemporaryFailure(new TypeError('Failed to fetch'))).toBe(true)
    expect(isTemporaryFailure(new ApiError('slow down', 429))).toBe(true)
    expect(isTemporaryFailure(new ApiError('down', 503))).toBe(true)
    expect(isTemporaryFailure(new ApiError('bad name', 400))).toBe(false)
    expect(isTemporaryFailure(new ApiError('read only', 403))).toBe(false)
    expect(isTemporaryFailure(new ApiError('gone', 404))).toBe(false)
  })
})

describe('streamChat', () => {
  it('returns the raw response so the caller can read the stream', async () => {
    const response = { ok: true, status: 200, body: { getReader: () => 'reader' } }
    global.fetch = vi.fn().mockResolvedValue(response)
    const signal = new AbortController().signal

    await expect(streamChat('tok', { message: 'hi', skillIds: [5] }, signal)).resolves.toBe(response)

    const [url, options] = lastCall()
    expect(url).toBe('/api/chat')
    expect(options.method).toBe('POST')
    expect(options.signal).toBe(signal)
    expect(JSON.parse(options.body)).toEqual({ message: 'hi', skillIds: [5] })
  })

  it('throws an ApiError with the status when the stream cannot start', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(401))

    const error = await streamChat('tok', {}).catch(err => err)
    expect(error.status).toBe(401)
    expect(error.message).toBe('Server error')
  })
})

describe('flow endpoints', () => {
  it.each(FLOW_ENDPOINTS)('$name', async ({ call, path, method, body, errorMessage }) => {
    await call('tok')

    const [url, options] = lastCall()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(url).toBe(path)
    expect(options.method).toBe(method)
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(options.body === undefined ? undefined : JSON.parse(options.body)).toEqual(body)

    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(call('tok')).rejects.toMatchObject({ message: errorMessage })
  })
})

describe('endpoints', () => {
  it('signs in with a google credential', async () => {
    await signInWithGoogle('the-credential')

    const [url, options] = lastCall()
    expect(url).toBe('/api/auth/google')
    expect(JSON.parse(options.body)).toEqual({ credential: 'the-credential' })
  })

  it('signs in with a google authorization code', async () => {
    await signInWithGoogleCode('the-code')

    const [url, options] = lastCall()
    expect(url).toBe('/api/auth/google/code')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ code: 'the-code' })
  })

  it('reads the google connection of the user', async () => {
    await getGoogleConnection('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/user/google')
    expect(options.method).toBe('GET')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' })
  })

  it('connects google with an authorization code', async () => {
    await connectGoogle('tok', 'the-code')

    const [url, options] = lastCall()
    expect(url).toBe('/api/user/google')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ code: 'the-code' })
  })

  it('disconnects google', async () => {
    await disconnectGoogle('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/user/google')
    expect(options.method).toBe('DELETE')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' })
  })

  it('saves the google client secret from the admin panel', async () => {
    await saveGoogleClientSecret('tok', 'GOCSPX-secret')

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/auth/google-client-secret')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ googleClientSecret: 'GOCSPX-secret' })
  })

  it('signs in with an email and password', async () => {
    await signInWithPassword('sam@example.com', 'secret123')

    const [url, options] = lastCall()
    expect(url).toBe('/api/auth/login')
    expect(JSON.parse(options.body)).toEqual({ email: 'sam@example.com', password: 'secret123' })
  })

  it('trades the current session token for a fresh one', async () => {
    await refreshSession('the-token')

    const [url, options] = lastCall()
    expect(url).toBe('/api/auth/refresh')
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({ Authorization: 'Bearer the-token' })
  })

  it('reads the admin status without a token', async () => {
    await getAdminStatus()

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/status')
    expect(options.headers).toEqual({})
  })

  it('creates a user from the admin panel', async () => {
    await createAdminUser('tok', { email: 'a@b.com', password: 'pw', role: 'user' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/users')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ email: 'a@b.com', password: 'pw', role: 'user' })
  })

  it('reads the repositories', async () => {
    await getRepos('tok')
    expect(lastCall()[0]).toBe('/api/repos')
  })

  it('searches the conversations with the query encoded', async () => {
    await searchConversations('tok', '50% off & refund')

    const [url, options] = lastCall()
    expect(url).toBe('/api/conversations?q=50%25%20off%20%26%20refund')
    expect(options.method).toBe('GET')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' })
  })

  it('deletes a conversation', async () => {
    await deleteConversation('tok', 'c-1')

    const [url, options] = lastCall()
    expect(url).toBe('/api/conversations/c-1')
    expect(options.method).toBe('DELETE')
  })

  it('creates a share for a conversation', async () => {
    await createShare('tok', 'c-1')

    const [url, options] = lastCall()
    expect(url).toBe('/api/share')
    expect(JSON.parse(options.body)).toEqual({ conversationId: 'c-1' })
  })

  it('reads a shared conversation without a token', async () => {
    await getSharedConversation('abc123')

    const [url, options] = lastCall()
    expect(url).toBe('/api/share/abc123')
    expect(options.headers).toEqual({})
  })

  it('renders a mermaid diagram', async () => {
    await renderMermaid('tok', 'flowchart TD')

    const [url, options] = lastCall()
    expect(url).toBe('/api/mermaid/render')
    expect(JSON.parse(options.body)).toEqual({ chart: 'flowchart TD' })
  })

  it('saves the custom instructions', async () => {
    await saveUserInstructions('tok', 'be brief')

    const [url, options] = lastCall()
    expect(url).toBe('/api/user/instructions')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ instructions: 'be brief' })
  })

  it('decides an OAuth authorization with the session token', async () => {
    await decideOAuthAuthorization('tok', { decision: 'allow', client_id: 'cid' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/oauth/authorize')
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(options.body)).toEqual({ decision: 'allow', client_id: 'cid' })
  })

  it('reads a single skill', async () => {
    await getSkill('tok', 7)
    expect(lastCall()[0]).toBe('/api/skills/7')
  })

  it('updates a skill', async () => {
    await updateSkill('tok', 7, { name: 'qa' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/skills/7')
    expect(options.method).toBe('PUT')
  })

  it('deletes a skill', async () => {
    await deleteSkill('tok', 7)

    const [url, options] = lastCall()
    expect(url).toBe('/api/skills/7')
    expect(options.method).toBe('DELETE')
  })

  it('reads the authentication settings', async () => {
    await getAuthConfig('tok')
    expect(lastCall()[0]).toBe('/api/admin/config/auth')
  })

  it('saves the github token under the token key', async () => {
    await saveGithubToken('tok', 'ghp_new')

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/github/token')
    expect(JSON.parse(options.body)).toEqual({ token: 'ghp_new' })
  })

  it('reads the HubSpot settings', async () => {
    await getHubspotConfig('tok')

    const [url, options] = lastCall()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(url).toBe('/api/admin/config/hubspot')
    expect(options.method).toBe('GET')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' })
  })

  it('saves the HubSpot key under the token key', async () => {
    await saveHubspotToken('tok', 'pat-eu1-new')

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/hubspot/token')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ token: 'pat-eu1-new' })
  })

  it('saves the HubSpot permissions as one map', async () => {
    await saveHubspotPermissions('tok', { contacts: 'write', conversations: 'reply' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/hubspot/permissions')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ permissions: { contacts: 'write', conversations: 'reply' } })
  })

  it('tests the HubSpot connection and returns the portal details', async () => {
    global.fetch.mockResolvedValueOnce(ok({ portalId: 123, uiDomain: 'app-eu1.hubspot.com' }))

    const account = await testHubspotConnection('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/hubspot/test')
    expect(options.method).toBe('POST')
    expect(options.body).toBeUndefined()
    expect(account).toEqual({ portalId: 123, uiDomain: 'app-eu1.hubspot.com' })
  })

  it('surfaces the reason HubSpot rejected the key when the connection test fails', async () => {
    global.fetch.mockResolvedValueOnce(fail(422, { error: REJECTED_KEY }))

    const error = await testHubspotConnection('tok').catch(err => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(422)
    expect(error.message).toBe(REJECTED_KEY)
  })

  it('falls back to a generic message when the connection test fails without a reason', async () => {
    global.fetch.mockResolvedValueOnce(fail(500))

    await expect(testHubspotConnection('tok')).rejects.toThrow('Failed to test the HubSpot connection')
  })

  it('loads and saves the AWS settings', async () => {
    global.fetch
      .mockResolvedValueOnce(ok({ enabled: false, region: '', accessKeyConfigured: false }))
      .mockResolvedValueOnce(ok({ enabled: true }))
      .mockResolvedValueOnce(ok({ region: 'eu-central-1' }))
      .mockResolvedValueOnce(ok({ accessKeyConfigured: true }))

    expect(await getAwsConfig('tok')).toEqual({ enabled: false, region: '', accessKeyConfigured: false })
    await saveAwsEnabled('tok', true)
    await saveAwsRegion('tok', 'eu-central-1')
    await saveAwsAccessKey('tok', { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'secret' })

    const calls = global.fetch.mock.calls
    expect(calls).toHaveLength(4)
    expect(calls[0][0]).toBe('/api/admin/config/aws')
    expect(calls[1][0]).toBe('/api/admin/config/aws/enabled')
    expect(calls[1][1].method).toBe('PUT')
    expect(JSON.parse(calls[1][1].body)).toEqual({ enabled: true })
    expect(calls[2][0]).toBe('/api/admin/config/aws/region')
    expect(JSON.parse(calls[2][1].body)).toEqual({ region: 'eu-central-1' })
    expect(calls[3][0]).toBe('/api/admin/config/aws/access-key')
    expect(JSON.parse(calls[3][1].body)).toEqual({ accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'secret' })
  })

  it('tests the AWS connection and surfaces why it failed', async () => {
    global.fetch
      .mockResolvedValueOnce(ok({ account: '1', arn: 'arn:aws:sts::1:assumed-role/soporti/x', checks: [] }))
      .mockResolvedValueOnce(fail(422, { error: 'No AWS region is set.' }))

    const report = await testAwsConnection('tok')
    const error = await testAwsConnection('tok').catch(err => err)

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/admin/config/aws/test')
    expect(options.method).toBe('POST')
    expect(report.arn).toBe('arn:aws:sts::1:assumed-role/soporti/x')
    expect(error.status).toBe(422)
    expect(error.message).toBe('No AWS region is set.')
  })

  it('adds a database connection', async () => {
    await addDatabaseConnection('tok', { name: 'billing', connectionString: 'postgresql://host/billing' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/postgres/connections')
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(options.body)).toEqual({ name: 'billing', connectionString: 'postgresql://host/billing' })
  })

  it('updates a database connection', async () => {
    await updateDatabaseConnection('tok', 4, { name: 'invoices' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/postgres/connections/4')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ name: 'invoices' })
  })

  it('removes a database connection', async () => {
    await removeDatabaseConnection('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/postgres/connections/4')
    expect(options.method).toBe('DELETE')
  })

  it('falls back to a generic message when a database connection cannot be added', async () => {
    global.fetch.mockResolvedValueOnce(fail(500))

    await expect(addDatabaseConnection('tok', { name: 'a', connectionString: 'b' })).rejects.toThrow(
      'Failed to add the database connection'
    )
  })

  it('saves the query row limit', async () => {
    await saveDatabaseMaxRows('tok', 250)

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/postgres/max-rows')
    expect(JSON.parse(options.body)).toEqual({ maxRows: 250 })
  })

  it('reads the scheduled queries', async () => {
    await getSchedules('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('creates a scheduled query', async () => {
    await createSchedule('tok', { question: 'Failed payments?', frequency: 'daily', hour: 9, minute: 0 })

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({
      question: 'Failed payments?',
      frequency: 'daily',
      hour: 9,
      minute: 0,
    })
  })

  it('updates a scheduled query', async () => {
    await updateSchedule('tok', 3, { question: 'Open PRs?', frequency: 'hourly', minute: 30 })

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules/3')
    expect(options.method).toBe('PUT')
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(options.body)).toEqual({ question: 'Open PRs?', frequency: 'hourly', minute: 30 })
  })

  it('reads the people a scheduled query can be shared with', async () => {
    await getScheduleSharing('tok', 3)

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules/3/sharing')
    expect(options.method).toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('falls back to a generic message when the people cannot be read', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(getScheduleSharing('tok', 3)).rejects.toThrow('Failed to load the people')
  })

  it('shares a scheduled query with the people picked', async () => {
    await setScheduleSharing('tok', 3, [4, 7])

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules/3/sharing')
    expect(options.method).toBe('PUT')
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(options.body)).toEqual({ userIds: [4, 7] })
  })

  it('falls back to a generic message when the people cannot be saved', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(setScheduleSharing('tok', 3, [])).rejects.toThrow(
      'Failed to save who the scheduled query is shared with'
    )
  })

  it('reads the answer of one run of a scheduled query', async () => {
    await getScheduleRun('tok', 3, 'run-1')

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules/3/runs/run-1')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('falls back to a generic message when the answer of a run cannot be read', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(getScheduleRun('tok', 3, 'run-1')).rejects.toThrow('Failed to load the answer')
  })

  it('deletes a scheduled query', async () => {
    await deleteSchedule('tok', 3)

    const [url, options] = lastCall()
    expect(url).toBe('/api/schedules/3')
    expect(options.method).toBe('DELETE')
  })

  it('reads the bots', async () => {
    await getBots('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots')
    expect(options.method).toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('creates a bot with its whole definition in the body', async () => {
    await createBot('tok', {
      name: 'Ticket triager',
      description: 'Triage tickets',
      profile: 'support',
      avatarSeed: 'a1',
    })

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({
      name: 'Ticket triager',
      description: 'Triage tickets',
      profile: 'support',
      avatarSeed: 'a1',
    })
  })

  it('updates a bot by id', async () => {
    await updateBot('tok', 4, { name: 'Release notes', description: 'Write notes', profile: 'tech', avatarSeed: 'b2' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({
      name: 'Release notes',
      description: 'Write notes',
      profile: 'tech',
      avatarSeed: 'b2',
    })
  })

  it('deletes a bot', async () => {
    await deleteBot('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4')
    expect(options.method).toBe('DELETE')
  })

  it('reads the conversation of a bot', async () => {
    await getBotMessages('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/messages')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('marks a bot as read', async () => {
    await markBotRead('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/read')
    expect(options.method).toBe('POST')
  })

  it('reads the routines of a bot', async () => {
    await getBotRoutines('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/routines')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('pauses a routine of a bot', async () => {
    await setBotRoutinePaused('tok', 4, 9, true)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/routines/9')
    expect(options.method).toBe('PATCH')
    expect(JSON.parse(options.body)).toEqual({ paused: true })
  })

  it('saves the edits of a routine of a bot', async () => {
    await updateBotRoutine('tok', 4, 9, { title: 'New', frequency: 'daily' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/routines/9')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ title: 'New', frequency: 'daily' })
  })

  it('runs a routine of a bot now', async () => {
    await runBotRoutine('tok', 4, 9)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/routines/9/run')
    expect(options.method).toBe('POST')
  })

  it('deletes a routine of a bot', async () => {
    await deleteBotRoutine('tok', 4, 9)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/routines/9')
    expect(options.method).toBe('DELETE')
  })

  it('reads the memories of a bot', async () => {
    await getBotMemories('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/memories')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('forgets one memory of a bot', async () => {
    await deleteBotMemory('tok', 4, 12)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/memories/12')
    expect(options.method).toBe('DELETE')
  })

  it('reads the skills of a bot', async () => {
    await getBotSkills('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/skills')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('reads one skill of a bot by its name', async () => {
    await getBotSkill('tok', 4, 'disputes-summary')

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/skills/disputes-summary')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('saves a skill of a bot under its current name', async () => {
    const skill = { name: 'disputes-report', whenToUse: 'Weekly.', instructions: 'Answer with a table.' }

    await updateBotSkill('tok', 4, 'disputes-summary', skill)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/skills/disputes-summary')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual(skill)
  })

  it('deletes a skill of a bot by its name', async () => {
    await deleteBotSkill('tok', 4, 'disputes-summary')

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/skills/disputes-summary')
    expect(options.method).toBe('DELETE')
  })

  it('forgets every memory of a bot', async () => {
    await clearBotMemories('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/bots/4/memories')
    expect(options.method).toBe('DELETE')
  })

  it('falls back to a generic message when a bot cannot be created', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(createBot('tok', { name: 'x' })).rejects.toThrow('Failed to create the bot')
  })

  it('saves a slack credential under its own endpoint and body key', async () => {
    await saveSlackCredential('tok', { endpoint: 'app-token', bodyKey: 'token', value: 'xapp-1' })

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/config/slack/app-token')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ token: 'xapp-1' })
  })

  it('reads the subagents from the admin endpoint', async () => {
    await getSubagents('tok')

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/subagents')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('creates a subagent with the whole definition in the body', async () => {
    const subagent = {
      name: 'code_investigator',
      description: 'Owns the codebase.',
      instructions: 'Read code.',
      provider: 'anthropic',
      model: 'claude-sonnet-5',
      tools: ['search_code'],
      exclusive: true,
      enabled: true,
    }

    await createSubagent('tok', subagent)

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/subagents')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual(subagent)
  })

  it('updates a subagent by id', async () => {
    await updateSubagent('tok', 4, { name: 'context_gatherer', enabled: false })

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/subagents/4')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ name: 'context_gatherer', enabled: false })
  })

  it('deletes a subagent by id', async () => {
    await deleteSubagent('tok', 4)

    const [url, options] = lastCall()
    expect(url).toBe('/api/admin/subagents/4')
    expect(options.method).toBe('DELETE')
  })
})

describe('videos', () => {
  const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'

  it('lists the videos', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ videos: [] }))

    await expect(listVideos('tok')).resolves.toEqual({ videos: [] })
    expect(lastCall()[0]).toBe('/api/videos')
  })

  it('creates a video with the brief wrapped in the body', async () => {
    const brief = { idea: 'Explain refunds', repos: ['reveni/app'], format: '16:9' }

    await createVideo('tok', brief)

    const [url, options] = lastCall()
    expect(url).toBe('/api/videos')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ brief })
  })

  it('reads a video by id', async () => {
    await getVideo('tok', VIDEO_ID)

    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}`)
  })

  it('lists the task tools a video can start from', async () => {
    const storyTools = ['Shortcut']

    global.fetch = vi.fn().mockResolvedValue(ok({ storyTools }))

    const data = await getVideoStoryTools('tok')
    const [url, options] = lastCall()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(url).toBe('/api/videos/story-tools')
    expect(options.method).toBe('GET')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' })
    expect(data).toEqual({ storyTools })
  })

  it('says the task tools could not be loaded when the list fails without a reason', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(getVideoStoryTools('tok')).rejects.toThrow('Failed to load the task tools')
  })

  it('sends a message to the video conversation', async () => {
    const attachments = [{ name: 'logo.png', imageId: 'img-1' }]

    const instants = [{ version: 1, second: 4.5 }]

    await sendVideoMessage('tok', VIDEO_ID, { text: 'Shorter intro', attachments, instants })

    const [url, options] = lastCall()
    expect(url).toBe(`/api/videos/${VIDEO_ID}/messages`)
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ text: 'Shorter intro', attachments, instants })
  })

  it('asks for the storyboard to be drafted again', async () => {
    await redraftStoryboard('tok', VIDEO_ID)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/videos/${VIDEO_ID}/storyboard`)
    expect(options.method).toBe('POST')
    expect(options.body).toBeUndefined()
  })

  it('saves the scenes of a storyboard edited by hand', async () => {
    const scenes = [{ id: 'hook', onScreenText: 'Refunds', durationSeconds: 4 }]

    await saveStoryboard('tok', VIDEO_ID, scenes)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/videos/${VIDEO_ID}/storyboard`)
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ scenes })
  })

  it('surfaces the reason generation was refused', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(409, { error: 'Generation is not available yet.' }))

    await expect(generateVideo('tok', VIDEO_ID)).rejects.toMatchObject({
      message: 'Generation is not available yet.',
      status: 409,
    })
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/generate`)
  })

  it('deletes a video', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204 })

    await expect(deleteVideo('tok', VIDEO_ID)).resolves.toEqual({})
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}`)
    expect(lastCall()[1].method).toBe('DELETE')
  })

  it('cancels the latest version', async () => {
    await cancelVideo('tok', VIDEO_ID)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/videos/${VIDEO_ID}/cancel`)
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('retries a version, exports its MP4 and cancels the export by number', async () => {
    await retryVideoVersion('tok', VIDEO_ID, 2)
    await exportVideoVersion('tok', VIDEO_ID, 1)
    await cancelVideoExport('tok', VIDEO_ID, 1)

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      [`/api/videos/${VIDEO_ID}/versions/2/retry`, 'POST'],
      [`/api/videos/${VIDEO_ID}/versions/1/export`, 'POST'],
      [`/api/videos/${VIDEO_ID}/versions/1/export/cancel`, 'POST'],
    ])
    expect(global.fetch.mock.calls[1][1].body).toBe(JSON.stringify({ subtitles: false }))
  })

  it('asks for the subtitles burned into the MP4', async () => {
    await exportVideoVersion('tok', VIDEO_ID, 1, { subtitles: true })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/versions/1/export`)
    expect(lastCall()[1].body).toBe(JSON.stringify({ subtitles: true }))
  })

  it('reads the preview bundle of a version', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ html: '<!doctype html>' }))

    await expect(getVideoPreview('tok', VIDEO_ID, 3)).resolves.toEqual({ html: '<!doctype html>' })
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/versions/3/preview`)
  })

  it('downloads the binary files as blobs with the token', async () => {
    const blob = new Blob(['bytes'])
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => blob })

    await expect(getVideoFile('tok', VIDEO_ID, 2)).resolves.toBe(blob)
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/versions/2/video`)
    expect(lastCall()[1].headers.Authorization).toBe('Bearer tok')

    await expect(getVideoThumbnail('tok', VIDEO_ID, 1)).resolves.toBe(blob)
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/versions/1/thumbnail`)

    await expect(getVideoFrame('tok', VIDEO_ID, 42)).resolves.toBe(blob)
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/frames/42`)

    await expect(getVersionSubtitles('tok', VIDEO_ID, 3)).resolves.toBe(blob)
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/versions/3/subtitles`)

    await expect(getSceneVoice('tok', VIDEO_ID, 'a1b2c3d4')).resolves.toBe(blob)
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/scenes/a1b2c3d4/voice`)
    expect(global.fetch).toHaveBeenCalledTimes(5)
  })

  it('rejects a binary request with the server reason', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(404, { error: 'Video not found.' }))

    await expect(getVideoFile('tok', VIDEO_ID, 1)).rejects.toMatchObject({ message: 'Video not found.', status: 404 })
  })

  it('creates a share link for a version', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ url: '/api/share/videos/abc' }))

    await expect(shareVideoVersion('tok', VIDEO_ID, 2)).resolves.toEqual({ url: '/api/share/videos/abc' })
    expect(lastCall()[0]).toBe(`/api/videos/${VIDEO_ID}/versions/2/share`)
    expect(lastCall()[1].method).toBe('POST')
  })

  it('creates a variant with the requested change', async () => {
    await createVideoVariant('tok', VIDEO_ID, 'Brand it for Acme')

    const [url, options] = lastCall()
    expect(url).toBe(`/api/videos/${VIDEO_ID}/variants`)
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ request: 'Brand it for Acme' })
  })
})

describe('analytics', () => {
  const CARD_ID = '8c1d2e3f-4a5b-4c6d-9e7f-a0b1c2d3e4f5'
  const DASHBOARD_ID = '5b0c9d1e-2f3a-4b4c-8d5e-6f7a8b9c0d1e'

  it('lists the dashboards the user can open', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ configured: true, dashboards: [] }))

    await expect(listAnalyticsDashboards('tok')).resolves.toEqual({ configured: true, dashboards: [] })
    expect(lastCall()[0]).toBe('/api/analytics/dashboards')
  })

  it('creates a dashboard with its name', async () => {
    await createAnalyticsDashboard('tok', 'Returns overview')

    const [url, options] = lastCall()
    expect(url).toBe('/api/analytics/dashboards')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ name: 'Returns overview' })
  })

  it('renames or shares a dashboard', async () => {
    await updateAnalyticsDashboard('tok', DASHBOARD_ID, { shared: true })

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/dashboards/${DASHBOARD_ID}`)
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ shared: true })
  })

  it('deletes a dashboard', async () => {
    await deleteAnalyticsDashboard('tok', DASHBOARD_ID)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/dashboards/${DASHBOARD_ID}`)
    expect(options.method).toBe('DELETE')
  })

  it('lists the charts of a dashboard', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ dashboard: { id: DASHBOARD_ID }, cards: [] }))

    await expect(listAnalyticsCards('tok', DASHBOARD_ID)).resolves.toEqual({
      dashboard: { id: DASHBOARD_ID },
      cards: [],
    })
    expect(lastCall()[0]).toBe(`/api/analytics/dashboards/${DASHBOARD_ID}/cards`)
  })

  it('creates a chart on a dashboard from a prompt', async () => {
    await createAnalyticsCard('tok', DASHBOARD_ID, 'Returns per week')

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/dashboards/${DASHBOARD_ID}/cards`)
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ prompt: 'Returns per week' })
  })

  it('asks for a change to a chart', async () => {
    await reviseAnalyticsCard('tok', CARD_ID, 'Group it by month')

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/cards/${CARD_ID}/revise`)
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ prompt: 'Group it by month' })
  })

  it('retries a chart that failed', async () => {
    await retryAnalyticsCard('tok', CARD_ID)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/cards/${CARD_ID}/retry`)
    expect(options.method).toBe('POST')
  })

  it('saves the edited fields of a chart', async () => {
    await updateAnalyticsCard('tok', CARD_ID, { title: 'Weekly returns', sql: 'SELECT 1' })

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/cards/${CARD_ID}`)
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ title: 'Weekly returns', sql: 'SELECT 1' })
  })

  it('deletes a chart', async () => {
    await deleteAnalyticsCard('tok', CARD_ID)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/cards/${CARD_ID}`)
    expect(options.method).toBe('DELETE')
  })

  it('loads the rows a chart plots', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ columns: [], rows: [], truncated: false }))

    await expect(getAnalyticsCardData('tok', CARD_ID)).resolves.toEqual({ columns: [], rows: [], truncated: false })
    expect(lastCall()[0]).toBe(`/api/analytics/cards/${CARD_ID}/data`)
  })

  it('asks for a fresh run of the query when the data is refreshed', async () => {
    await getAnalyticsCardData('tok', CARD_ID, { fresh: true })

    expect(lastCall()[0]).toBe(`/api/analytics/cards/${CARD_ID}/data?fresh=true`)
  })

  it('surfaces the reason a query was rejected', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(422, { error: 'column "foo" does not exist' }))

    await expect(runAnalyticsQuery('tok', { sql: 'SELECT foo', chart: null })).rejects.toMatchObject({
      message: 'column "foo" does not exist',
      status: 422,
    })
  })

  it('runs a query with the chart it should be reconciled with', async () => {
    const chart = {
      type: 'bar',
      xKey: 'week',
      groupKey: null,
      series: [{ key: 'returns', label: 'Returns' }],
      stacked: false,
    }

    await runAnalyticsQuery('tok', { sql: 'SELECT 1', chart, connectionId: 3 })

    const [url, options] = lastCall()
    expect(url).toBe('/api/analytics/query')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ sql: 'SELECT 1', chart, connectionId: 3 })
  })

  it('saves where every chart sits on the grid', async () => {
    const items = [{ id: CARD_ID, x: 0, y: 0, w: 6, h: 4 }]

    await saveAnalyticsLayout('tok', DASHBOARD_ID, items)

    const [url, options] = lastCall()
    expect(url).toBe(`/api/analytics/dashboards/${DASHBOARD_ID}/layout`)
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ items })
  })
})

describe('push notifications', () => {
  const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'

  it('loads the public key the browser subscribes with', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ publicKey: 'BKey' }))

    await expect(getPushPublicKey('tok')).resolves.toEqual({ publicKey: 'BKey' })
    const [url, options] = lastCall()
    expect(url).toBe('/api/push/key')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('saves the endpoint and keys of a subscription and drops its expiration time', async () => {
    const subscription = { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p256', auth: 'secret' } }

    await savePushSubscription('tok', subscription)

    const [url, options] = lastCall()
    expect(url).toBe('/api/push/subscriptions')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ endpoint: ENDPOINT, keys: { p256dh: 'p256', auth: 'secret' } })
  })

  it('surfaces why the server refused a subscription', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(400, { error: 'Unsupported push service.' }))

    await expect(savePushSubscription('tok', { endpoint: ENDPOINT, keys: {} })).rejects.toMatchObject({
      message: 'Unsupported push service.',
      status: 400,
    })
  })

  it('deletes a subscription by its endpoint', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => Promise.reject(new Error()) })

    await expect(deletePushSubscription('tok', ENDPOINT)).resolves.toEqual({})
    const [url, options] = lastCall()
    expect(url).toBe('/api/push/subscriptions')
    expect(options.method).toBe('DELETE')
    expect(JSON.parse(options.body)).toEqual({ endpoint: ENDPOINT })
  })

  it('asks the server to send a test notification', async () => {
    global.fetch = vi.fn().mockResolvedValue(ok({ sent: 2 }))

    await expect(sendTestPush('tok')).resolves.toEqual({ sent: 2 })
    const [url, options] = lastCall()
    expect(url).toBe('/api/push/test')
    expect(options.method).toBe('POST')
  })

  it('falls back to a readable message when the test notification fails without one', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(sendTestPush('tok')).rejects.toThrow('Failed to send the test notification')
  })
})

describe('stopChat', () => {
  it('tells the server which answer the user stopped', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => Promise.reject(new Error()) })

    await expect(stopChat('tok', 'req-1')).resolves.toEqual({})
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = lastCall()
    expect(url).toBe('/api/chat/stop')
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(options.body)).toEqual({ requestId: 'req-1' })
  })

  it('falls back to a readable message when the stop fails without one', async () => {
    global.fetch = vi.fn().mockResolvedValue(fail(500))

    await expect(stopChat('tok', 'req-1')).rejects.toThrow('Failed to stop the answer')
  })
})

describe('voice mode', () => {
  it('reads whether voice mode is available', async () => {
    global.fetch.mockResolvedValue(ok({ voice: { available: true, avatarVersion: null } }))

    expect(await getVoiceConfig('tok')).toEqual({ voice: { available: true, avatarVersion: null } })
    expect(lastCall()[0]).toBe('/api/voice')
  })

  it('uploads a recording with its own audio type', async () => {
    const audio = new Blob(['opus'], { type: 'audio/webm;codecs=opus' })
    global.fetch.mockResolvedValue(ok({ text: 'hello' }))

    expect(await transcribeSpeech('tok', audio)).toEqual({ text: 'hello' })
    const [url, options] = lastCall()
    expect(url).toBe('/api/voice/transcriptions')
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({ Authorization: 'Bearer tok', 'Content-Type': 'audio/webm;codecs=opus' })
    expect(options.body).toBe(audio)
  })

  it('streams the spoken audio of a text and can be cancelled', async () => {
    const response = { ok: true, status: 200, body: new ReadableStream() }
    global.fetch.mockResolvedValue(response)
    const controller = new AbortController()

    expect(await streamSpeech('tok', 'Hello.', controller.signal)).toBe(response)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = lastCall()
    expect(url).toBe('/api/voice/speech')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ text: 'Hello.' })
    expect(options.signal).toBe(controller.signal)
  })

  it('reports why the spoken audio could not be streamed', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 422, json: async () => ({ error: 'Voice mode is off.' }) })

    await expect(streamSpeech('tok', 'Hello.')).rejects.toMatchObject({ message: 'Voice mode is off.', status: 422 })
  })

  it('downloads the avatar', async () => {
    const glb = new Blob(['glTF'])
    global.fetch.mockResolvedValue({ ok: true, status: 200, blob: async () => glb })

    expect(await getVoiceAvatar('tok')).toBe(glb)
    expect(lastCall()[0]).toBe('/api/voice/avatar')
  })

  it('manages the voice and the avatar from the admin', async () => {
    const file = new File(['glTF'], 'cto.glb')

    await getVoiceSettings('tok')
    expect(lastCall()[0]).toBe('/api/admin/config/voice')

    await saveVoiceEnabled('tok', true)
    expect(lastCall()).toEqual([
      '/api/admin/config/voice/enabled',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ enabled: true }) }),
    ])

    await saveVoice('tok', 'onyx')
    expect(lastCall()[1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ voice: 'onyx' }) })

    await uploadVoiceAvatar('tok', file)
    expect(lastCall()[1]).toMatchObject({ method: 'PUT', body: file, headers: { 'Content-Type': 'model/gltf-binary' } })

    await deleteVoiceAvatar('tok')
    expect(lastCall()).toEqual(['/api/admin/config/voice/avatar', expect.objectContaining({ method: 'DELETE' })])
  })
})
