import { CONFLICT_STATUS } from '../constants.js'

const GLB_CONTENT_TYPE = 'model/gltf-binary'
const TOO_MANY_REQUESTS_STATUS = 429
const SERVER_ERROR_STATUS = 500

function apiBase() {
  return import.meta.env.VITE_API_URL || ''
}

function apiUrl(path) {
  return `${apiBase()}${path}`
}

export function absoluteApiUrl(path) {
  return `${apiBase() || window.location.origin}${path}`
}

export function absoluteAppUrl(path) {
  return `${window.location.origin}${path}`
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function isUnauthorized(error) {
  return error?.status === 401
}

export function isConflict(error) {
  return error?.status === CONFLICT_STATUS
}

export function isTemporaryFailure(error) {
  return !error?.status || error.status === TOO_MANY_REQUESTS_STATUS || error.status >= SERVER_ERROR_STATUS
}

async function readJson(response) {
  try {
    return (await response.json()) ?? {}
  } catch {
    return {}
  }
}

function send(path, { method = 'GET', token, body, file, contentType, signal, keepalive } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (file) headers['Content-Type'] = contentType
  else if (body !== undefined) headers['Content-Type'] = 'application/json'

  const payload = file ?? (body === undefined ? undefined : JSON.stringify(body))

  return fetch(apiUrl(path), {
    method,
    headers,
    ...(payload === undefined ? {} : { body: payload }),
    ...(signal ? { signal } : {}),
    ...(keepalive ? { keepalive } : {}),
  })
}

async function assertOk(response, errorMessage) {
  if (response.ok) return
  const data = await readJson(response)
  throw new ApiError(data.error || errorMessage || `HTTP ${response.status}`, response.status)
}

async function request(path, options = {}) {
  const response = await send(path, options)
  await assertOk(response, options.errorMessage)
  return readJson(response)
}

async function requestBlob(path, options = {}) {
  const response = await send(path, options)
  await assertOk(response, options.errorMessage)
  return response.blob()
}

export function getAuthMethods() {
  return request('/api/auth/methods', { errorMessage: 'unavailable' })
}

export function signInWithGoogle(credential) {
  return request('/api/auth/google', { method: 'POST', body: { credential }, errorMessage: 'Login failed' })
}

export function signInWithGoogleCode(code) {
  return request('/api/auth/google/code', { method: 'POST', body: { code }, errorMessage: 'Login failed' })
}

export function signInWithPassword(email, password) {
  return request('/api/auth/login', { method: 'POST', body: { email, password }, errorMessage: 'Login failed' })
}

export function getPasskeyLoginOptions() {
  return request('/api/auth/passkeys/login/options', {
    method: 'POST',
    errorMessage: 'Could not start passkey sign-in.',
  })
}

export function verifyPasskeyLogin(credential) {
  return request('/api/auth/passkeys/login/verify', {
    method: 'POST',
    body: { credential },
    errorMessage: 'Passkey sign-in failed.',
  })
}

export function getPasskeys(token) {
  return request('/api/auth/passkeys', { token, errorMessage: 'Could not load your passkeys.' })
}

export function getPasskeyRegistrationOptions(token, signal) {
  return request('/api/auth/passkeys/register/options', {
    method: 'POST',
    token,
    signal,
    errorMessage: 'Could not start passkey registration.',
  })
}

export function verifyPasskeyRegistration(token, name, credential) {
  return request('/api/auth/passkeys/register/verify', {
    method: 'POST',
    token,
    body: { name, credential },
    errorMessage: 'Could not add the passkey.',
  })
}

export function removePasskey(token, id) {
  return request(`/api/auth/passkeys/${id}`, { method: 'DELETE', token, errorMessage: 'Could not remove the passkey.' })
}

export function createFirstAdmin(email, password, name, setupCode) {
  return request('/api/admin/bootstrap', {
    method: 'POST',
    body: { email, password, name, setupCode },
    errorMessage: 'Login failed',
  })
}

export function refreshSession(token) {
  return request('/api/auth/refresh', { method: 'POST', token, errorMessage: 'Failed to refresh the session' })
}

export function getAdminStatus() {
  return request('/api/admin/status', { errorMessage: 'Failed to check the admin status' })
}

export function getRepos(token) {
  return request('/api/repos', { token, errorMessage: 'Failed to fetch repos' })
}

export function getIntegrations(token) {
  return request('/api/integrations', { token, errorMessage: 'Failed to load the integrations' })
}

export function getStats(token) {
  return request('/api/stats', { token, errorMessage: 'Failed to load the stats' })
}

export function getAdminStats(token, hours) {
  return request(`/api/admin/stats?hours=${hours}`, { token, errorMessage: 'Failed to load the stats' })
}

export function getReviewActivity(token) {
  return request('/api/admin/reviews/activity', { token, errorMessage: 'Failed to load the reviews in progress' })
}

export function getReview(token, id) {
  return request(`/api/admin/reviews/${encodeURIComponent(id)}`, { token, errorMessage: 'Failed to load the review' })
}

export function getReviewedPullRequest(token, { owner, repo, prNumber }) {
  const address = [owner, repo, prNumber].map(part => encodeURIComponent(part)).join('/')

  return request(`/api/admin/reviews/${address}`, { token, errorMessage: 'Failed to load the pull request' })
}

export function listReviewedPullRequests(token, { tab, page, query, repo, severity }) {
  const params = new URLSearchParams({ tab, page: String(page) })

  if (query) params.set('q', query)
  if (repo) params.set('repo', repo)
  if (severity) params.set('severity', severity)

  return request(`/api/admin/reviews?${params}`, { token, errorMessage: 'Failed to load the pull requests' })
}

export function cancelReview(token, id) {
  return request(`/api/admin/reviews/${encodeURIComponent(id)}/cancel`, {
    token,
    method: 'POST',
    errorMessage: 'Failed to cancel the review',
  })
}

export function moveReviewUp(token, id) {
  return request(`/api/admin/reviews/${encodeURIComponent(id)}/move-up`, {
    token,
    method: 'POST',
    errorMessage: 'Failed to move the review up',
  })
}

function pullRequestAddress({ repoFullName, prNumber }) {
  return [...repoFullName.split('/'), prNumber].map(part => encodeURIComponent(part)).join('/')
}

export function requestReview(token, pullRequest) {
  return request(`/api/admin/reviews/${pullRequestAddress(pullRequest)}/reviews`, {
    token,
    method: 'POST',
    errorMessage: 'Failed to ask for a review',
  })
}

export function getReviewAttention(token) {
  return request('/api/admin/reviews/attention', {
    token,
    errorMessage: 'Failed to count the pull requests that need attention',
  })
}

export function dismissReviewNotice(token, pullRequest, noticeAt) {
  return request(`/api/admin/reviews/${pullRequestAddress(pullRequest)}/dismiss`, {
    token,
    method: 'POST',
    body: { noticeAt },
    errorMessage: 'Failed to dismiss the notice',
  })
}

export function getWrapped(token) {
  return request('/api/wrapped', { token, errorMessage: 'Could not load your Wrapped.' })
}

export function getWrappedAvailability(token) {
  return request('/api/wrapped/availability', { token, errorMessage: 'Could not check the Wrapped.' })
}

export function getAdminSetupStatus(token) {
  return request('/api/admin/setup-status', { token, errorMessage: 'Failed to load the setup status' })
}

export async function streamChat(token, body, signal) {
  const response = await send('/api/chat', { method: 'POST', token, body, signal })
  await assertOk(response, 'Server error')
  return response
}

export function stopChat(token, requestId) {
  return request('/api/chat/stop', {
    method: 'POST',
    token,
    body: { requestId },
    errorMessage: 'Failed to stop the answer',
  })
}

export function getVoiceConfig(token) {
  return request('/api/voice', { token, errorMessage: 'Failed to load the voice settings' })
}

export function transcribeSpeech(token, audio) {
  return request('/api/voice/transcriptions', {
    method: 'POST',
    token,
    file: audio,
    contentType: audio.type,
    errorMessage: 'Failed to understand the recording',
  })
}

export async function streamSpeech(token, text, signal) {
  const response = await send('/api/voice/speech', { method: 'POST', token, body: { text }, signal })
  await assertOk(response, 'Failed to read the answer aloud')
  return response
}

export function getVoiceAvatar(token) {
  return requestBlob('/api/voice/avatar', { token, errorMessage: 'Failed to load the avatar' })
}

export function uploadAttachment(token, file, contentType, name) {
  return request(`/api/attachments?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    token,
    file,
    contentType,
    errorMessage: 'Failed to read the file',
  })
}

export function getAttachmentImage(token, imageId) {
  return request(`/api/attachments/images/${imageId}`, { token, errorMessage: 'Failed to load the image' })
}

export function saveAttachmentThumbnail(token, imageId, thumbnail) {
  return request(`/api/attachments/images/${imageId}/thumbnail`, {
    method: 'PUT',
    token,
    body: { thumbnail },
    errorMessage: 'Failed to save the thumbnail',
  })
}

export function getConversations(token) {
  return request('/api/conversations', { token, errorMessage: 'Failed to load the conversations' })
}

export function searchConversations(token, query) {
  return request(`/api/conversations?q=${encodeURIComponent(query)}`, {
    token,
    errorMessage: 'Failed to search the conversations',
  })
}

export function getConversation(token, id) {
  return request(`/api/conversations/${id}`, { token })
}

export function deleteConversation(token, id) {
  return request(`/api/conversations/${id}`, { method: 'DELETE', token })
}

export function createShare(token, conversationId) {
  return request('/api/share', {
    method: 'POST',
    token,
    body: { conversationId },
    errorMessage: 'Failed to create share',
  })
}

export function getSharedConversation(shareId) {
  return request(`/api/share/${shareId}`, { errorMessage: 'not_found' })
}

export function renderMermaid(token, chart) {
  return request('/api/mermaid/render', { method: 'POST', token, body: { chart } })
}

export function getArtifact(token, id) {
  return request(`/api/artifacts/${id}`, { token, errorMessage: 'Failed to load the artifact' })
}

export function getArtifactHtml(token, id, version) {
  const query = version ? `?version=${version}` : ''
  return request(`/api/artifacts/${id}/html${query}`, { token, errorMessage: 'Failed to load the artifact' })
}

export function listArtifacts(token) {
  return request('/api/artifacts', { token, errorMessage: 'Failed to load your artifacts' })
}

export function deleteArtifact(token, id) {
  return request(`/api/artifacts/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the artifact',
  })
}

export function deleteArtifactVersion(token, id, version) {
  return request(`/api/artifacts/${id}/versions/${version}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the artifact version',
  })
}

export function shareArtifact(token, id, version) {
  return request(`/api/artifacts/${id}/share`, {
    method: 'POST',
    token,
    body: { version },
    errorMessage: 'Failed to share the artifact',
  })
}

export function getSharedArtifact(shareId) {
  return request(`/api/share/artifact/${shareId}`, { errorMessage: 'Failed to load the shared artifact' })
}

export function getUserInstructions(token) {
  return request('/api/user/instructions', { token, errorMessage: 'Failed to load instructions' })
}

export function saveUserInstructions(token, instructions) {
  return request('/api/user/instructions', {
    method: 'PUT',
    token,
    body: { instructions },
    errorMessage: 'Failed to save',
  })
}

export function getGranolaConnection(token) {
  return request('/api/user/granola', { token, errorMessage: 'Failed to load the Granola connection' })
}

export function saveGranolaApiKey(token, apiKey) {
  return request('/api/user/granola', {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the Granola API key',
  })
}

export function getGoogleConnection(token) {
  return request('/api/user/google', { token, errorMessage: 'Failed to load the Google connection' })
}

export function connectGoogle(token, code) {
  return request('/api/user/google', {
    method: 'PUT',
    token,
    body: { code },
    errorMessage: 'Failed to connect Google',
  })
}

export function disconnectGoogle(token) {
  return request('/api/user/google', { method: 'DELETE', token, errorMessage: 'Failed to disconnect Google' })
}

export function getZendeskConnection(token) {
  return request('/api/user/zendesk', { token, errorMessage: 'Failed to load the Zendesk connection' })
}

export function connectZendesk(token, { subdomain, email, apiToken }) {
  return request('/api/user/zendesk', {
    method: 'PUT',
    token,
    body: { subdomain, email, apiToken },
    errorMessage: 'Failed to save the Zendesk connection',
  })
}

export function disconnectZendesk(token) {
  return request('/api/user/zendesk', { method: 'DELETE', token, errorMessage: 'Failed to disconnect Zendesk' })
}

export function getZendeskViews(token) {
  return request('/api/user/zendesk/views', { token, errorMessage: 'Failed to load the Zendesk views' })
}

export function getUsableGuards(token) {
  return request('/api/user/guards', { token, errorMessage: 'Failed to load the guards' })
}

export function getShortcutTeams(token) {
  return request('/api/user/shortcut/teams', { token, errorMessage: 'Failed to load the Shortcut teams' })
}

export function saveZendeskWrites(token, enabled) {
  return request('/api/user/zendesk/writes', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to save the Zendesk write access',
  })
}

export function getSkills(token) {
  return request('/api/skills', { token, errorMessage: 'Failed to load skills' })
}

export function getSkill(token, id) {
  return request(`/api/skills/${id}`, { token, errorMessage: 'Failed to load the skill.' })
}

export function createSkill(token, skill) {
  return request('/api/skills', { method: 'POST', token, body: skill, errorMessage: 'Failed to save skill' })
}

export function updateSkill(token, id, skill) {
  return request(`/api/skills/${id}`, { method: 'PUT', token, body: skill, errorMessage: 'Failed to save skill' })
}

export function deleteSkill(token, id) {
  return request(`/api/skills/${id}`, { method: 'DELETE', token, errorMessage: 'Failed to delete skill' })
}

export function getApiKeys(token) {
  return request('/api/api-keys', { token, errorMessage: 'Failed to load the API keys' })
}

export function createApiKey(token, apiKey) {
  return request('/api/api-keys', {
    method: 'POST',
    token,
    body: apiKey,
    errorMessage: 'Failed to create the API key',
  })
}

export function revokeApiKey(token, id) {
  return request(`/api/api-keys/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to revoke the API key',
  })
}

export function decideOAuthAuthorization(token, authorization) {
  return request('/api/oauth/authorize', {
    method: 'POST',
    token,
    body: authorization,
    errorMessage: 'Failed to authorize the connection',
  })
}

export function getSchedules(token) {
  return request('/api/schedules', { token, errorMessage: 'Failed to load the scheduled queries' })
}

export function createSchedule(token, schedule) {
  return request('/api/schedules', {
    method: 'POST',
    token,
    body: schedule,
    errorMessage: 'Failed to create the scheduled query',
  })
}

export function updateSchedule(token, id, schedule) {
  return request(`/api/schedules/${id}`, {
    method: 'PUT',
    token,
    body: schedule,
    errorMessage: 'Failed to update the scheduled query',
  })
}

export function setSchedulePaused(token, id, paused) {
  return request(`/api/schedules/${id}`, {
    method: 'PATCH',
    token,
    body: { paused },
    errorMessage: paused ? 'Failed to pause the scheduled query' : 'Failed to resume the scheduled query',
  })
}

export function runSchedule(token, id) {
  return request(`/api/schedules/${id}/run`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to run the scheduled query',
  })
}

export function getScheduleRuns(token, id) {
  return request(`/api/schedules/${id}/runs`, { token, errorMessage: 'Failed to load the runs' })
}

export function getScheduleSharing(token, id) {
  return request(`/api/schedules/${id}/sharing`, { token, errorMessage: 'Failed to load the people' })
}

export function setScheduleSharing(token, id, userIds) {
  return request(`/api/schedules/${id}/sharing`, {
    method: 'PUT',
    token,
    body: { userIds },
    errorMessage: 'Failed to save who the scheduled query is shared with',
  })
}

export function getScheduleRun(token, scheduleId, runId) {
  return request(`/api/schedules/${scheduleId}/runs/${runId}`, { token, errorMessage: 'Failed to load the answer' })
}

export function getLegalCases(token, ids) {
  return request(`/api/legal/cases?ids=${ids.join(',')}`, { token, errorMessage: 'Failed to load the cases' })
}

export function getLegalConversation(token, caseId) {
  return request(`/api/legal/cases/${caseId}/conversation`, {
    token,
    errorMessage: 'Failed to read the conversation',
  })
}

export function deleteSchedule(token, id) {
  return request(`/api/schedules/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the scheduled query',
  })
}

export function getBots(token) {
  return request('/api/bots', { token, errorMessage: 'Failed to load your bots' })
}

export function createBot(token, bot) {
  return request('/api/bots', { method: 'POST', token, body: bot, errorMessage: 'Failed to create the bot' })
}

export function updateBot(token, id, bot) {
  return request(`/api/bots/${id}`, { method: 'PUT', token, body: bot, errorMessage: 'Failed to save the bot' })
}

export function deleteBot(token, id) {
  return request(`/api/bots/${id}`, { method: 'DELETE', token, errorMessage: 'Failed to delete the bot' })
}

export function getBotMessages(token, id) {
  return request(`/api/bots/${id}/messages`, { token, errorMessage: 'Failed to load the conversation' })
}

export function markBotRead(token, id) {
  return request(`/api/bots/${id}/read`, { method: 'POST', token, errorMessage: 'Failed to mark the bot as read' })
}

export function getBotRoutines(token, id) {
  return request(`/api/bots/${id}/routines`, { token, errorMessage: 'Failed to load the routines' })
}

export function setBotRoutinePaused(token, botId, routineId, paused) {
  return request(`/api/bots/${botId}/routines/${routineId}`, {
    method: 'PATCH',
    token,
    body: { paused },
    errorMessage: 'Failed to update the routine',
  })
}

export function updateBotRoutine(token, botId, routineId, routine) {
  return request(`/api/bots/${botId}/routines/${routineId}`, {
    method: 'PUT',
    token,
    body: routine,
    errorMessage: 'Failed to save the routine',
  })
}

export function runBotRoutine(token, botId, routineId) {
  return request(`/api/bots/${botId}/routines/${routineId}/run`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to run the routine',
  })
}

export function deleteBotRoutine(token, botId, routineId) {
  return request(`/api/bots/${botId}/routines/${routineId}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the routine',
  })
}

export function getBotMemories(token, id) {
  return request(`/api/bots/${id}/memories`, { token, errorMessage: 'Failed to load the memory' })
}

export function deleteBotMemory(token, botId, memoryId) {
  return request(`/api/bots/${botId}/memories/${memoryId}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to forget the memory',
  })
}

export function clearBotMemories(token, botId) {
  return request(`/api/bots/${botId}/memories`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to clear the memory',
  })
}

export function getBotSkills(token, botId) {
  return request(`/api/bots/${botId}/skills`, { token, errorMessage: 'Failed to load the skills' })
}

export function getBotSkill(token, botId, name) {
  return request(`/api/bots/${botId}/skills/${name}`, { token, errorMessage: 'Failed to load the skill' })
}

export function updateBotSkill(token, botId, name, skill) {
  return request(`/api/bots/${botId}/skills/${name}`, {
    method: 'PUT',
    token,
    body: skill,
    errorMessage: 'Failed to save the skill',
  })
}

export function deleteBotSkill(token, botId, name) {
  return request(`/api/bots/${botId}/skills/${name}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the skill',
  })
}

export function getAdminUsers(token) {
  return request('/api/admin/users', { token, errorMessage: 'Failed to load users' })
}

export function createAdminUser(token, user) {
  return request('/api/admin/users', {
    method: 'POST',
    token,
    body: user,
    errorMessage: 'Failed to create the user',
  })
}

export function impersonateUser(token, userId) {
  return request('/api/admin/impersonations', {
    method: 'POST',
    token,
    body: { userId },
    errorMessage: 'Failed to open Soporti as this user',
  })
}

export function getAuthConfig(token) {
  return request('/api/admin/config/auth', { token, errorMessage: 'Failed to load the authentication settings' })
}

export function saveAuthMethods(token, { googleEnabled, passwordEnabled, passkeyEnabled }, changedMethod) {
  const body = { googleEnabled, passwordEnabled }
  if (changedMethod === 'passkey') body.passkeyEnabled = passkeyEnabled

  return request('/api/admin/config/auth/methods', {
    method: 'PUT',
    token,
    body,
    errorMessage: 'Failed to save',
  })
}

export function saveGoogleClientId(token, googleClientId) {
  return request('/api/admin/config/auth/google-client-id', {
    method: 'PUT',
    token,
    body: { googleClientId },
    errorMessage: 'Failed to save',
  })
}

export function saveGoogleClientSecret(token, googleClientSecret) {
  return request('/api/admin/config/auth/google-client-secret', {
    method: 'PUT',
    token,
    body: { googleClientSecret },
    errorMessage: 'Failed to save',
  })
}

export function saveAllowedDomains(token, domains) {
  return request('/api/admin/config/allowed-domains', {
    method: 'PUT',
    token,
    body: { domains },
    errorMessage: 'Failed to save',
  })
}

export function getLlmConfig(token) {
  return request('/api/admin/config/llm', { token, errorMessage: 'Failed to load the LLM settings' })
}

export function saveLlmProvider(token, provider) {
  return request('/api/admin/config/llm/provider', {
    method: 'PUT',
    token,
    body: { provider },
    errorMessage: 'Failed to save the provider',
  })
}

export function saveLlmChannelProvider(token, channel, provider) {
  return request(`/api/admin/config/llm/channels/${channel}/provider`, {
    method: 'PUT',
    token,
    body: { provider },
    errorMessage: 'Failed to save the channel provider',
  })
}

export function saveLlmChannelModel(token, channel, model) {
  return request(`/api/admin/config/llm/channels/${channel}/model`, {
    method: 'PUT',
    token,
    body: { model },
    errorMessage: 'Failed to save the channel model',
  })
}

export function saveOpenAIApiKey(token, apiKey) {
  return request('/api/admin/config/openai/api-key', {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the API key',
  })
}

export function saveOpenAIModel(token, model) {
  return request('/api/admin/config/openai/model', {
    method: 'PUT',
    token,
    body: { model },
    errorMessage: 'Failed to save the model',
  })
}

export function saveAnthropicApiKey(token, apiKey) {
  return request('/api/admin/config/anthropic/api-key', {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the API key',
  })
}

export function saveReasoningEffort(token, effort) {
  return request('/api/admin/config/llm/reasoning-effort', {
    method: 'PUT',
    token,
    body: { effort },
    errorMessage: 'Failed to save the reasoning effort',
  })
}

export function saveAnthropicModel(token, model) {
  return request('/api/admin/config/anthropic/model', {
    method: 'PUT',
    token,
    body: { model },
    errorMessage: 'Failed to save the model',
  })
}

export function saveOpenRouterApiKey(token, apiKey) {
  return request('/api/admin/config/openrouter/api-key', {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the API key',
  })
}

export function saveOpenRouterModel(token, model) {
  return request('/api/admin/config/openrouter/model', {
    method: 'PUT',
    token,
    body: { model },
    errorMessage: 'Failed to save the model',
  })
}

export function getWrappedSettings(token) {
  return request('/api/admin/config/wrapped', { token, errorMessage: 'Failed to load the Wrapped settings' })
}

export function saveWrappedEdition(token, edition) {
  return request('/api/admin/config/wrapped/edition', {
    method: 'PUT',
    token,
    body: { edition },
    errorMessage: 'Failed to save the Wrapped edition',
  })
}

export function saveWrappedVisibleUntil(token, visibleUntil) {
  return request('/api/admin/config/wrapped/visible-until', {
    method: 'PUT',
    token,
    body: { visibleUntil },
    errorMessage: 'Failed to save the Wrapped end date',
  })
}

export function getVoiceSettings(token) {
  return request('/api/admin/config/voice', { token, errorMessage: 'Failed to load the voice settings' })
}

export function saveVoiceEnabled(token, enabled) {
  return request('/api/admin/config/voice/enabled', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to turn voice mode on or off',
  })
}

export function saveVoice(token, voice) {
  return request('/api/admin/config/voice/voice', {
    method: 'PUT',
    token,
    body: { voice },
    errorMessage: 'Failed to save the voice',
  })
}

export function saveVoiceProvider(token, provider) {
  return request('/api/admin/config/voice/provider', {
    method: 'PUT',
    token,
    body: { provider },
    errorMessage: 'Failed to save the voice provider',
  })
}

export function saveCartesiaApiKey(token, key) {
  return request('/api/admin/config/voice/cartesia/key', {
    method: 'PUT',
    token,
    body: { key },
    errorMessage: 'Failed to save the Cartesia API key',
  })
}

export function saveCartesiaVoice(token, id) {
  return request('/api/admin/config/voice/cartesia/voice', {
    method: 'PUT',
    token,
    body: { id },
    errorMessage: 'Failed to save the voice',
  })
}

export function listVoices(token, { provider, query, language, cursor }, signal) {
  const params = new URLSearchParams({ provider })

  if (query) params.set('q', query)
  if (language) params.set('language', language)
  if (cursor) params.set('cursor', cursor)

  return request(`/api/admin/config/voice/voices?${params}`, {
    token,
    signal,
    errorMessage: 'Failed to list the voices',
  })
}

export function getVoicePreview(token, { provider, voiceId }) {
  const params = new URLSearchParams({ provider })

  return requestBlob(`/api/admin/config/voice/voices/${encodeURIComponent(voiceId)}/preview?${params}`, {
    token,
    errorMessage: 'Failed to play the voice',
  })
}

export function uploadVoiceAvatar(token, file) {
  return request('/api/admin/config/voice/avatar', {
    method: 'PUT',
    token,
    file,
    contentType: GLB_CONTENT_TYPE,
    errorMessage: 'Failed to upload the avatar',
  })
}

export function deleteVoiceAvatar(token) {
  return request('/api/admin/config/voice/avatar', {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to remove the avatar',
  })
}

export function getVideoConfig(token) {
  return request('/api/admin/config/video', { token, errorMessage: 'Failed to load the video settings' })
}

export function saveVideoProvider(token, provider) {
  return request('/api/admin/config/video/provider', {
    method: 'PUT',
    token,
    body: { provider },
    errorMessage: 'Failed to save the video provider',
  })
}

export function saveVideoModel(token, model) {
  return request('/api/admin/config/video/model', {
    method: 'PUT',
    token,
    body: { model },
    errorMessage: 'Failed to save the video model',
  })
}

export function saveVideoEffort(token, effort) {
  return request('/api/admin/config/video/effort', {
    method: 'PUT',
    token,
    body: { effort },
    errorMessage: 'Failed to save the video reasoning effort',
  })
}

export function getJevConfig(token) {
  return request('/api/admin/config/jev', { token, errorMessage: 'Failed to load the Jev settings' })
}

export function createGuard(token, name) {
  return request('/api/admin/config/jev/guards', {
    method: 'POST',
    token,
    body: { name },
    errorMessage: 'Failed to create the guard',
  })
}

export function deleteGuard(token, id) {
  return request(`/api/admin/config/jev/guards/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the guard',
  })
}

export function saveJevApiKey(token, apiKey) {
  return request('/api/admin/config/jev/api-key', {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the API key',
  })
}

export function testJevConnection(token) {
  return request('/api/admin/config/jev/test', {
    method: 'POST',
    token,
    errorMessage: 'Failed to test the connection',
  })
}

export function getGuards(token) {
  return request('/api/admin/config/jev/guards', { token, errorMessage: 'Failed to load the guards' })
}

export function getJevDocument(token, id) {
  return request(`/api/admin/config/jev/documents/${id}`, { token, errorMessage: 'Failed to load the settings' })
}

export function saveJevDocument(token, id, { rev, data, restoredFrom }) {
  return request(`/api/admin/config/jev/documents/${id}`, {
    method: 'PUT',
    token,
    body: { rev, data, restoredFrom },
    errorMessage: 'Failed to save the settings',
  })
}

export function tryJevGuard(token, id, { set, text }) {
  return request(`/api/admin/config/jev/documents/${id}/try`, {
    method: 'POST',
    token,
    body: { set, text },
    errorMessage: 'Failed to try the guard',
  })
}

export function getJevVersions(token, id, page) {
  return request(`/api/admin/config/jev/documents/${id}/versions?page=${page}`, {
    token,
    errorMessage: 'Failed to load the versions',
  })
}

export function getSubagents(token) {
  return request('/api/admin/subagents', { token, errorMessage: 'Failed to load the subagents' })
}

export function saveMainAgentTools(token, tools) {
  return request('/api/admin/agent/tools', {
    method: 'PUT',
    token,
    body: { tools },
    errorMessage: 'Failed to save the main agent tools',
  })
}

export function createSubagent(token, subagent) {
  return request('/api/admin/subagents', {
    method: 'POST',
    token,
    body: subagent,
    errorMessage: 'Failed to save the subagent',
  })
}

export function updateSubagent(token, id, subagent) {
  return request(`/api/admin/subagents/${id}`, {
    method: 'PUT',
    token,
    body: subagent,
    errorMessage: 'Failed to save the subagent',
  })
}

export function deleteSubagent(token, id) {
  return request(`/api/admin/subagents/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the subagent',
  })
}

export function getGithubConfig(token) {
  return request('/api/admin/config/github', { token, errorMessage: 'Failed to load the GitHub settings' })
}

export function saveGithubToken(token, value) {
  return request('/api/admin/config/github/token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the token',
  })
}

export function saveGithubWebhookSecret(token, secret) {
  return request('/api/admin/config/github/webhook-secret', {
    method: 'PUT',
    token,
    body: { secret },
    errorMessage: 'Failed to save the webhook secret',
  })
}

export function saveGithubCatalog(token, catalog) {
  return request('/api/admin/config/github/catalog', {
    method: 'PUT',
    token,
    body: { catalog },
    errorMessage: 'Failed to save the catalog',
  })
}

export function saveGithubWrites(token, enabled) {
  return request('/api/admin/config/github/writes', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to save the write access',
  })
}

export function getGoogleDriveConfig(token) {
  return request('/api/admin/config/google-drive', {
    token,
    errorMessage: 'Failed to load the Google Drive settings',
  })
}

export function saveGoogleDriveCredentials(token, credentials) {
  return request('/api/admin/config/google-drive/credentials', {
    method: 'PUT',
    token,
    body: { credentials },
    errorMessage: 'Failed to save the credentials',
  })
}

export function getNotionConfig(token) {
  return request('/api/admin/config/notion', { token, errorMessage: 'Failed to load the Notion settings' })
}

export function saveNotionToken(token, value) {
  return request('/api/admin/config/notion/token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the token',
  })
}

export function getHelpjuiceConfig(token) {
  return request('/api/admin/config/helpjuice', { token, errorMessage: 'Failed to load the Helpjuice settings' })
}

export function saveHelpjuiceAccount(token, account) {
  return request('/api/admin/config/helpjuice/account', {
    method: 'PUT',
    token,
    body: { account },
    errorMessage: 'Failed to save the account',
  })
}

export function saveHelpjuiceApiKey(token, apiKey) {
  return request('/api/admin/config/helpjuice/api-key', {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the API key',
  })
}

export function getDatabaseConfig(token) {
  return request('/api/admin/config/postgres', { token, errorMessage: 'Failed to load the database settings' })
}

export function addDatabaseConnection(token, { name, connectionString }) {
  return request('/api/admin/config/postgres/connections', {
    method: 'POST',
    token,
    body: { name, connectionString },
    errorMessage: 'Failed to add the database connection',
  })
}

export function updateDatabaseConnection(token, id, changes) {
  return request(`/api/admin/config/postgres/connections/${id}`, {
    method: 'PUT',
    token,
    body: changes,
    errorMessage: 'Failed to save the database connection',
  })
}

export function removeDatabaseConnection(token, id) {
  return request(`/api/admin/config/postgres/connections/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to remove the database connection',
  })
}

export function saveDatabaseMaxRows(token, maxRows) {
  return request('/api/admin/config/postgres/max-rows', {
    method: 'PUT',
    token,
    body: { maxRows },
    errorMessage: 'Failed to save the row limit',
  })
}

export function getShopifyConfig(token) {
  return request('/api/admin/config/shopify', { token, errorMessage: 'Failed to load the Shopify settings' })
}

export function saveShopifyTokenUrl(token, tokenUrl) {
  return request('/api/admin/config/shopify/token-url', {
    method: 'PUT',
    token,
    body: { tokenUrl },
    errorMessage: 'Failed to save the token service URL',
  })
}

export function saveShopifyTokenAuthorization(token, authorization) {
  return request('/api/admin/config/shopify/token-authorization', {
    method: 'PUT',
    token,
    body: { authorization },
    errorMessage: 'Failed to save the Authorization header',
  })
}

export function getShortcutConfig(token) {
  return request('/api/admin/config/shortcut', { token, errorMessage: 'Failed to load the Shortcut settings' })
}

export function saveShortcutToken(token, value) {
  return request('/api/admin/config/shortcut/token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the token',
  })
}

export function saveShortcutWrites(token, enabled) {
  return request('/api/admin/config/shortcut/writes', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to save the write access',
  })
}

export function getFigmaConfig(token) {
  return request('/api/admin/config/figma', { token, errorMessage: 'Failed to load the Figma settings' })
}

export function saveFigmaToken(token, value) {
  return request('/api/admin/config/figma/token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the token',
  })
}

export function saveFigmaComments(token, enabled) {
  return request('/api/admin/config/figma/comments', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to save the comment access',
  })
}

export function getSentryConfig(token) {
  return request('/api/admin/config/sentry', { token, errorMessage: 'Failed to load the Sentry settings' })
}

export function saveSentryOrg(token, org) {
  return request('/api/admin/config/sentry/org', {
    method: 'PUT',
    token,
    body: { org },
    errorMessage: 'Failed to save the organization',
  })
}

export function saveSentryAuthToken(token, value) {
  return request('/api/admin/config/sentry/auth-token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the auth token',
  })
}

export function saveSentryIssueLimit(token, issueLimit) {
  return request('/api/admin/config/sentry/issue-limit', {
    method: 'PUT',
    token,
    body: { issueLimit },
    errorMessage: 'Failed to save the issue limit',
  })
}

export function getSendcloudAccounts(token) {
  return request('/api/admin/config/sendcloud', { token, errorMessage: 'Failed to load the Sendcloud accounts' })
}

export function linkSendcloudAccount(token, account) {
  return request('/api/admin/config/sendcloud/accounts', {
    method: 'POST',
    token,
    body: account,
    errorMessage: 'Failed to link the Sendcloud account',
  })
}

export function removeSendcloudAccount(token, id) {
  return request(`/api/admin/config/sendcloud/accounts/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to remove the Sendcloud account',
  })
}

export function getHubspotConfig(token) {
  return request('/api/admin/config/hubspot', { token, errorMessage: 'Failed to load the HubSpot settings' })
}

export function saveHubspotToken(token, value) {
  return request('/api/admin/config/hubspot/token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the HubSpot key',
  })
}

export function saveHubspotPermissions(token, permissions) {
  return request('/api/admin/config/hubspot/permissions', {
    method: 'PUT',
    token,
    body: { permissions },
    errorMessage: 'Failed to save the HubSpot permissions',
  })
}

export function testHubspotConnection(token) {
  return request('/api/admin/config/hubspot/test', {
    method: 'POST',
    token,
    errorMessage: 'Failed to test the HubSpot connection',
  })
}

export function getAwsConfig(token) {
  return request('/api/admin/config/aws', { token, errorMessage: 'Failed to load the AWS settings' })
}

export function saveAwsEnabled(token, enabled) {
  return request('/api/admin/config/aws/enabled', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to save the AWS switch',
  })
}

export function saveAwsRegion(token, region) {
  return request('/api/admin/config/aws/region', {
    method: 'PUT',
    token,
    body: { region },
    errorMessage: 'Failed to save the region',
  })
}

export function saveAwsAccessKey(token, { accessKeyId, secretAccessKey }) {
  return request('/api/admin/config/aws/access-key', {
    method: 'PUT',
    token,
    body: { accessKeyId, secretAccessKey },
    errorMessage: 'Failed to save the access key',
  })
}

export function saveAwsRoleArn(token, roleArn) {
  return request('/api/admin/config/aws/role-arn', {
    method: 'PUT',
    token,
    body: { roleArn },
    errorMessage: 'Failed to save the role',
  })
}

export function saveAwsAccounts(token, accounts) {
  return request('/api/admin/config/aws/accounts', {
    method: 'PUT',
    token,
    body: { accounts },
    errorMessage: 'Failed to save the accounts',
  })
}

export function testAwsConnection(token) {
  return request('/api/admin/config/aws/test', {
    method: 'POST',
    token,
    errorMessage: 'Failed to test the AWS connection',
  })
}

export function getLangfuseConfig(token) {
  return request('/api/admin/config/langfuse', { token, errorMessage: 'Failed to load the Langfuse settings' })
}

export function saveLangfusePublicKey(token, publicKey) {
  return request('/api/admin/config/langfuse/public-key', {
    method: 'PUT',
    token,
    body: { publicKey },
    errorMessage: 'Failed to save the public key',
  })
}

export function saveLangfuseSecretKey(token, secretKey) {
  return request('/api/admin/config/langfuse/secret-key', {
    method: 'PUT',
    token,
    body: { secretKey },
    errorMessage: 'Failed to save the secret key',
  })
}

export function saveLangfuseHost(token, host) {
  return request('/api/admin/config/langfuse/host', {
    method: 'PUT',
    token,
    body: { host },
    errorMessage: 'Failed to save the host',
  })
}

export function saveLangfuseMetadataOnly(token, enabled) {
  return request('/api/admin/config/langfuse/metadata-only', {
    method: 'PUT',
    token,
    body: { enabled },
    errorMessage: 'Failed to save the content setting',
  })
}

export function getBetterstackConfig(token) {
  return request('/api/admin/config/betterstack', { token, errorMessage: 'Failed to load the Better Stack settings' })
}

export function saveBetterstackApiToken(token, value) {
  return request('/api/admin/config/betterstack/api-token', {
    method: 'PUT',
    token,
    body: { token: value },
    errorMessage: 'Failed to save the API token',
  })
}

export function saveBetterstackConnectHost(token, host) {
  return request('/api/admin/config/betterstack/connect-host', {
    method: 'PUT',
    token,
    body: { host },
    errorMessage: 'Failed to save the connect host',
  })
}

export function saveBetterstackConnectionUsername(token, username) {
  return request('/api/admin/config/betterstack/connection-username', {
    method: 'PUT',
    token,
    body: { username },
    errorMessage: 'Failed to save the connection username',
  })
}

export function saveBetterstackConnectionPassword(token, password) {
  return request('/api/admin/config/betterstack/connection-password', {
    method: 'PUT',
    token,
    body: { password },
    errorMessage: 'Failed to save the connection password',
  })
}

export function getWebSearchConfig(token) {
  return request('/api/admin/config/web-search', { token, errorMessage: 'Failed to load the web search settings' })
}

export function saveWebSearchProvider(token, provider) {
  return request('/api/admin/config/web-search/provider', {
    method: 'PUT',
    token,
    body: { provider },
    errorMessage: 'Failed to save the provider',
  })
}

export function saveWebSearchApiKey(token, { provider, apiKey }) {
  return request(`/api/admin/config/web-search/providers/${encodeURIComponent(provider)}/api-key`, {
    method: 'PUT',
    token,
    body: { apiKey },
    errorMessage: 'Failed to save the API key',
  })
}

export function getSlackConfig(token) {
  return request('/api/admin/config/slack', { token, errorMessage: 'Failed to load the Slack settings' })
}

export function saveSlackCredential(token, { endpoint, bodyKey, value }) {
  return request(`/api/admin/config/slack/${endpoint}`, {
    method: 'PUT',
    token,
    body: { [bodyKey]: value },
    errorMessage: 'Failed to save',
  })
}

export function listVideos(token) {
  return request('/api/videos', { token, errorMessage: 'Failed to load your videos' })
}

export function createVideo(token, brief) {
  return request('/api/videos', { method: 'POST', token, body: { brief }, errorMessage: 'Failed to create the video' })
}

export function getVideoStoryTools(token) {
  return request('/api/videos/story-tools', { token, errorMessage: 'Failed to load the task tools' })
}

export function suggestVideoBrief(token, idea, signal) {
  return request('/api/videos/brief-suggestion', {
    method: 'POST',
    token,
    body: { idea },
    signal,
    errorMessage: 'Failed to fill in the brief',
  })
}

export function getVideo(token, id) {
  return request(`/api/videos/${id}`, { token, errorMessage: 'Failed to load the video' })
}

export function editVideoBrief(token, id, brief) {
  return request(`/api/videos/${id}/brief`, {
    method: 'PUT',
    token,
    body: { brief },
    errorMessage: 'Failed to save the brief',
  })
}

export function sendVideoMessage(token, id, { text, attachments, instants }) {
  return request(`/api/videos/${id}/messages`, {
    method: 'POST',
    token,
    body: { text, attachments, instants },
    errorMessage: 'Failed to send the message',
  })
}

export function redraftStoryboard(token, id) {
  return request(`/api/videos/${id}/storyboard`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to draft the storyboard again',
  })
}

export function saveStoryboard(token, id, scenes) {
  return request(`/api/videos/${id}/storyboard`, {
    method: 'PUT',
    token,
    body: { scenes },
    errorMessage: 'Failed to save the storyboard',
  })
}

export function generateVideo(token, id) {
  return request(`/api/videos/${id}/generate`, { method: 'POST', token, errorMessage: 'Failed to start the video' })
}

export function deleteVideo(token, id) {
  return request(`/api/videos/${id}`, { method: 'DELETE', token, errorMessage: 'Failed to delete the video' })
}

export function cancelVideo(token, id) {
  return request(`/api/videos/${id}/cancel`, { method: 'POST', token, errorMessage: 'Failed to cancel the video' })
}

export function retryVideoVersion(token, id, version) {
  return request(`/api/videos/${id}/versions/${version}/retry`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to retry the version',
  })
}

export function exportVideoVersion(token, id, version, { subtitles = false } = {}) {
  return request(`/api/videos/${id}/versions/${version}/export`, {
    method: 'POST',
    token,
    body: { subtitles },
    errorMessage: 'Failed to export the MP4',
  })
}

export function cancelVideoExport(token, id, version) {
  return request(`/api/videos/${id}/versions/${version}/export/cancel`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to cancel the export',
  })
}

export function getVideoPreview(token, id, version) {
  return request(`/api/videos/${id}/versions/${version}/preview`, {
    token,
    errorMessage: 'Failed to load the preview',
  })
}

export function getVideoFile(token, id, version) {
  return requestBlob(`/api/videos/${id}/versions/${version}/video`, { token, errorMessage: 'Failed to load the video' })
}

export function getVersionSubtitles(token, id, version) {
  return requestBlob(`/api/videos/${id}/versions/${version}/subtitles`, {
    token,
    errorMessage: 'Failed to load the subtitles',
  })
}

export function getVideoThumbnail(token, id, version) {
  return requestBlob(`/api/videos/${id}/versions/${version}/thumbnail`, {
    token,
    errorMessage: 'Failed to load the thumbnail',
  })
}

export function getVideoFrame(token, id, frameId) {
  return requestBlob(`/api/videos/${id}/frames/${frameId}`, { token, errorMessage: 'Failed to load the frames' })
}

export function getSceneVoice(token, id, sceneId) {
  return requestBlob(`/api/videos/${id}/scenes/${sceneId}/voice`, {
    token,
    errorMessage: 'Failed to read the voiceover aloud',
  })
}

export function shareVideoVersion(token, id, version) {
  return request(`/api/videos/${id}/versions/${version}/share`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to create the link',
  })
}

export function createVideoVariant(token, id, change) {
  return request(`/api/videos/${id}/variants`, {
    method: 'POST',
    token,
    body: { request: change },
    errorMessage: 'Failed to create the variant',
  })
}

export function listAnalyticsDashboards(token) {
  return request('/api/analytics/dashboards', { token, errorMessage: 'Failed to load your dashboards' })
}

export function createAnalyticsDashboard(token, name) {
  return request('/api/analytics/dashboards', {
    method: 'POST',
    token,
    body: { name },
    errorMessage: 'Failed to create the dashboard',
  })
}

export function updateAnalyticsDashboard(token, id, changes) {
  return request(`/api/analytics/dashboards/${id}`, {
    method: 'PUT',
    token,
    body: changes,
    errorMessage: 'Failed to save the dashboard',
  })
}

export function deleteAnalyticsDashboard(token, id) {
  return request(`/api/analytics/dashboards/${id}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the dashboard',
  })
}

export function listAnalyticsCards(token, dashboardId) {
  return request(`/api/analytics/dashboards/${dashboardId}/cards`, {
    token,
    errorMessage: 'Failed to load the dashboard',
  })
}

export function createAnalyticsCard(token, dashboardId, prompt) {
  return request(`/api/analytics/dashboards/${dashboardId}/cards`, {
    method: 'POST',
    token,
    body: { prompt },
    errorMessage: 'Failed to create the chart',
  })
}

export function reviseAnalyticsCard(token, id, prompt) {
  return request(`/api/analytics/cards/${id}/revise`, {
    method: 'POST',
    token,
    body: { prompt },
    errorMessage: 'Failed to change the chart',
  })
}

export function retryAnalyticsCard(token, id) {
  return request(`/api/analytics/cards/${id}/retry`, {
    method: 'POST',
    token,
    errorMessage: 'Failed to retry the chart',
  })
}

export function updateAnalyticsCard(token, id, changes) {
  return request(`/api/analytics/cards/${id}`, {
    method: 'PUT',
    token,
    body: changes,
    errorMessage: 'Failed to save the chart',
  })
}

export function deleteAnalyticsCard(token, id) {
  return request(`/api/analytics/cards/${id}`, { method: 'DELETE', token, errorMessage: 'Failed to delete the chart' })
}

export function getAnalyticsCardData(token, id, { fresh = false } = {}) {
  const query = fresh ? '?fresh=true' : ''

  return request(`/api/analytics/cards/${id}/data${query}`, { token, errorMessage: 'Failed to load the chart data' })
}

export function runAnalyticsQuery(token, { sql, chart, connectionId }) {
  return request('/api/analytics/query', {
    method: 'POST',
    token,
    body: { sql, chart, connectionId },
    errorMessage: 'Failed to run the query',
  })
}

export function saveAnalyticsLayout(token, dashboardId, items) {
  return request(`/api/analytics/dashboards/${dashboardId}/layout`, {
    method: 'PUT',
    token,
    body: { items },
    errorMessage: 'Failed to save the layout',
  })
}

export function getPushPublicKey(token) {
  return request('/api/push/key', { token, errorMessage: 'Failed to load the notification settings' })
}

export function savePushSubscription(token, { endpoint, keys }) {
  return request('/api/push/subscriptions', {
    method: 'POST',
    token,
    body: { endpoint, keys },
    errorMessage: 'Failed to turn on notifications on this device',
  })
}

export function deletePushSubscription(token, endpoint) {
  return request('/api/push/subscriptions', {
    method: 'DELETE',
    token,
    body: { endpoint },
    errorMessage: 'Failed to turn off notifications on this device',
  })
}

export function sendTestPush(token) {
  return request('/api/push/test', { method: 'POST', token, errorMessage: 'Failed to send the test notification' })
}

export function listFlows(token) {
  return request('/api/flows', { token, errorMessage: 'Failed to load your flows' })
}

export function getFlowTemplates(token) {
  return request('/api/flows/templates', { token, errorMessage: 'Failed to load the flows shared with everyone' })
}

export function shareFlowTemplate(token, template) {
  return request('/api/admin/flow-templates', {
    method: 'POST',
    token,
    body: template,
    errorMessage: 'Failed to share the flow',
  })
}

export function deleteFlowTemplate(token, id) {
  return request(`/api/admin/flow-templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
    errorMessage: 'Failed to delete the template',
  })
}

export function createFlow(token, flow) {
  return request('/api/flows', { method: 'POST', token, body: flow, errorMessage: 'Failed to create the flow' })
}

export function getFlow(token, id) {
  return request(`/api/flows/${id}`, { token, errorMessage: 'Failed to load the flow' })
}

export function updateFlow(token, id, flow, { keepalive = false } = {}) {
  return request(`/api/flows/${id}`, {
    method: 'PUT',
    token,
    body: flow,
    keepalive,
    errorMessage: 'Failed to save the flow',
  })
}

export function deleteFlow(token, id) {
  return request(`/api/flows/${id}`, { method: 'DELETE', token, errorMessage: 'Failed to delete the flow' })
}

export function setFlowEnabled(token, id, enabled) {
  return request(`/api/flows/${id}`, {
    method: 'PATCH',
    token,
    body: { enabled },
    errorMessage: 'Failed to turn the flow on or off',
  })
}

export function listFlowRuns(token, id) {
  return request(`/api/flows/${id}/runs`, { token, errorMessage: 'Failed to load the runs of the flow' })
}

export function goOnFlowRun(token, flowId, runId) {
  return request(`/api/flows/${flowId}/runs/${runId}/go-on`, {
    token,
    method: 'POST',
    errorMessage: 'Failed to go on with the run',
  })
}

export function runFlow(token, id, ticket) {
  return request(`/api/flows/${id}/runs`, {
    token,
    method: 'POST',
    body: { ticket },
    errorMessage: 'Failed to run the flow',
  })
}

export function testFlow(token, id, sample) {
  return request(`/api/flows/${id}/tests`, {
    token,
    method: 'POST',
    body: { sample },
    errorMessage: 'Failed to test the flow',
  })
}

export function getFlowTest(token, id, runId) {
  return request(`/api/flows/${id}/tests/${runId}`, { token, errorMessage: 'Failed to load the test' })
}

export function stopFlowTest(token, id) {
  return request(`/api/flows/${id}/tests`, { token, method: 'DELETE', errorMessage: 'Failed to stop the test' })
}

export function listFlowAsks(token) {
  return request('/api/flow-asks', { token, errorMessage: 'Failed to load what your flows ask you' })
}

export function getFlowAsk(token, id) {
  return request(`/api/flow-asks/${id}`, { token, errorMessage: 'Failed to load the question' })
}

export function answerFlowAsk(token, id, { port, text, isEditable = true, note, stop }) {
  return request(`/api/flow-asks/${id}/answer`, {
    token,
    method: 'POST',
    body: { answer: port, text: isEditable ? text : undefined, note, stop },
    errorMessage: 'Failed to send your answer',
  })
}
