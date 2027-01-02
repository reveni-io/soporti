const FLOW_NAME_PATTERN = '[a-z][a-z0-9_]{0,29}'

export const DEFAULT_TIMEZONE = 'UTC'
export const MAX_INSTRUCTIONS_LENGTH = 50_000
export const MAX_DESCRIPTION_LENGTH = 200
export const SKILL_NAME_RE = /^[a-z0-9-]{1,50}$/
export const SKILL_NAME_RULE = 'lowercase letters, numbers and hyphens, at most 50 characters'

export const SCHEDULE_EVERY_15_MINUTES = 'every_15_minutes'
export const SCHEDULE_EVERY_30_MINUTES = 'every_30_minutes'
export const SCHEDULE_HOURLY = 'hourly'
export const SCHEDULE_DAILY = 'daily'
export const SCHEDULE_WEEKLY = 'weekly'
export const SCHEDULE_MONTHLY = 'monthly'
export const SCHEDULE_WEEKDAYS = 'weekdays'
export const SCHEDULE_ONCE = 'once'
export const SCHEDULE_FREQUENCIES = [
  SCHEDULE_HOURLY,
  SCHEDULE_EVERY_15_MINUTES,
  SCHEDULE_EVERY_30_MINUTES,
  SCHEDULE_DAILY,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
  SCHEDULE_MONTHLY,
]
export const SCHEDULE_INTERVAL_MINUTES = {
  [SCHEDULE_EVERY_15_MINUTES]: 15,
  [SCHEDULE_EVERY_30_MINUTES]: 30,
  [SCHEDULE_HOURLY]: 60,
}
export const SCHEDULE_WEEKDAY_MAX = 6
export const SCHEDULE_MONTH_DAY_MAX = 28
export const SCHEDULE_QUESTION_MAX_LENGTH = 150_000
export const SCHEDULE_TITLE_MAX_LENGTH = 80
export const SCHEDULE_STATUS_OK = 'ok'
export const SCHEDULE_STATUS_ERROR = 'error'
export const SCHEDULE_ERROR_MAX_LENGTH = 500

export const RUN_NOT_FOUND = 'Run not found.'
export const INVALID_RUN_ID = 'Invalid run ID.'

export const FLOW_NOT_FOUND = 'Flow not found.'

export const FLOW_MAX_BLOCKS = 30
export const FLOW_MAX_LINES = 60
export const FLOW_MAX_LOOP_TIMES = 5
export const FLOW_MAX_OUTPUTS = 3

export const FLOW_MAX_RUNNING = 3
export const FLOW_MAX_TESTING = 3
export const FLOW_MAX_PER_USER = 20

export const FLOW_RUN_RUNNING = 'running'
export const FLOW_RUN_DONE = 'done'
export const FLOW_RUN_STOPPED = 'stopped'
export const FLOW_RUN_FAILED = 'failed'
export const FLOW_RUN_WAITING = 'waiting'
export const FLOW_RUN_LEASE_MS = 2 * 60_000

export const FLOW_ASK_WAITS = { day: 86_400_000, hour: 3_600_000, none: null }
export const FLOW_WAIT_TIMES = { ten_minutes: 600_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000 }

export const FLOW_WAIT_BLOCK = 'wait'
export const FLOW_APPROVAL_BLOCK = 'approval'
export const FLOW_QUESTION_BLOCK = 'question'
export const FLOW_AGENT_BLOCK = 'agent'
export const FLOW_BOT_BLOCK = 'bot'
export const FLOW_GUARD_BLOCK = 'guard'
export const FLOW_GMAIL_REPLY_BLOCK = 'gmail_reply'
export const FLOW_ZENDESK_TICKETS_BLOCK = 'zendesk_tickets'
export const FLOW_GMAIL_EMAILS_BLOCK = 'gmail_emails'
export const FLOW_SCHEDULE_BLOCK = 'schedule'
export const FLOW_CONDITION_BLOCK = 'condition'
export const FLOW_SLACK_MESSAGE_BLOCK = 'slack_message'
export const FLOW_ZENDESK_NOTE_BLOCK = 'zendesk_note'
export const FLOW_SHORTCUT_STORY_BLOCK = 'shortcut_story'
export const FLOW_GMAIL_LABEL_BLOCK = 'gmail_label'

export const FLOW_START_KIND = 'start'
export const FLOW_THINK_KIND = 'think'
export const FLOW_DECIDE_KIND = 'decide'
export const FLOW_PAUSE_KIND = 'pause'
export const FLOW_DO_KIND = 'do'

export const FLOW_EACH_MESSAGE_MODE = 'message'
export const FLOW_TICKET_MODE = 'ticket'
export const FLOW_THREAD_MODE = 'thread'

export const FLOW_LONG_TEXT_MAX_LENGTH = 4000

export const FLOW_AGAIN_PORT = 'again'
export const FLOW_OUT_PORT = 'out'
export const FLOW_YES_PORT = 'yes'
export const FLOW_NO_PORT = 'no'
export const FLOW_PASS_PORT = 'pass'
export const FLOW_WARN_PORT = 'warn'
export const FLOW_SPENT_PORT = 'spent'

export const FLOW_NOTES_KEY = '_notes'

export const FLOWS_PATH = '/flows'
export const FLOW_ASKS_PATH = `${FLOWS_PATH}/asks`

export const FLOW_GMAIL_SEND = 'send'
export const FLOW_SHORTCUT_BUG = 'bug'
export const FLOW_SHORTCUT_FEATURE = 'feature'
export const FLOW_SHORTCUT_COMMENT = 'comment'

export const FLOW_NAME_RE = new RegExp(`^${FLOW_NAME_PATTERN}$`)
export const FLOW_REFERENCE_SIGN = '@'
export const FLOW_REFERENCE_SEPARATOR = '.'
export const FLOW_REFERENCE_PATTERN = `${FLOW_REFERENCE_SIGN}(${FLOW_NAME_PATTERN})\\${FLOW_REFERENCE_SEPARATOR}(${FLOW_NAME_PATTERN})`
export const FLOW_WHOLE_REFERENCE_RE = new RegExp(`^${FLOW_REFERENCE_PATTERN}$`)

export const FLOW_OPERATOR_IS = 'is'
export const FLOW_OPERATOR_IS_NOT = 'is_not'
export const FLOW_OPERATOR_CONTAINS = 'contains'

export const FLOW_NAME_MAX_LENGTH = 80

export const FLOW_TEMPLATE_ID_BYTES = 4

export const MAX_SCHEDULES_PER_USER = 20
export const MAX_SCHEDULE_SHARES = 100
export const SCHEDULE_RUNS_LIMIT = 20
export const LLM_NOT_CONFIGURED_ERROR =
  'The assistant is not configured yet. Ask an admin to set it up in /admin (LLM section).'
export const ROUTINE_FREQUENCIES = [...SCHEDULE_FREQUENCIES, SCHEDULE_ONCE]
export const SCHEDULE_INPUT_ZENDESK = 'zendesk'
export const SCHEDULE_INPUT_GMAIL = 'gmail'
export const SCHEDULE_INPUT_EACH = 'each'
export const SCHEDULE_INPUT_ALL = 'all'
export const SCHEDULE_INPUT_MAX_ITEMS = 200
export const SCHEDULE_INPUT_MAX_ATTEMPTS = 3
export const SCHEDULE_INPUT_RETRY_HOURS = 24
export const SCHEDULE_INPUT_CUT_MARKER = '[cut here: the rest did not fit in this run]'
export const SCHEDULE_INPUT_NOUNS = {
  [SCHEDULE_INPUT_ZENDESK]: { one: 'ticket', many: 'tickets', origin: 'Zendesk' },
  [SCHEDULE_INPUT_GMAIL]: { one: 'email thread', many: 'email threads', origin: 'Gmail' },
}

export const ZENDESK_OPEN_STATUSES = ['new', 'open', 'pending', 'hold']
export const ZENDESK_LOOK_BACK_MS = 10 * 60_000
export const GMAIL_LOOK_BACK_MS = 6 * 60 * 60_000
export const GMAIL_NOT_FROM_ME = '-from:me'

export const MAX_BOTS_PER_USER = 10
export const MAX_ROUTINES_PER_BOT = 10
export const MAX_MEMORIES_PER_BOT = 50
export const BOT_MEMORY_MAX_LENGTH = 500
export const MAX_SKILLS_PER_BOT = 20
export const BOT_SKILL_WHEN_TO_USE_MAX_LENGTH = 300
export const BOT_SKILL_PART = 'bot_skill'
export const BOT_SKILL_USED = 'used'
export const BOT_SKILL_SAVED = 'saved'
export const BOT_SKILL_UPDATED = 'updated'
export const BOT_SKILL_FORGOTTEN = 'forgotten'
export const BOT_NAME_MAX_LENGTH = 50
export const BOT_DESCRIPTION_MAX_LENGTH = 150_000
export const ROUTINE_TITLE_MAX_LENGTH = 80
export const ROUTINE_INSTRUCTION_MAX_LENGTH = 150_000
export const ROUTINE_RESULT_MAX_LENGTH = 4000
export const NOTHING_TO_REPORT = 'NOTHING_TO_REPORT'
export const BOT_HISTORY_MAX_CHARS = 300_000
export const MAX_BOT_REQUESTS_PER_RUN = 5
export const BOT_REQUEST_MAX_LENGTH = 4000
export const SOPORTI_NAME = 'Soporti'
export const ROUTINE_LAUNCH_NOT_FOUND = 'not_found'
export const ROUTINE_LAUNCH_RUNNING = 'running'
export const ROUTINE_LAUNCH_NOT_CONFIGURED = 'not_configured'

export const DEFAULT_SENTRY_ISSUE_LIMIT = 10
export const MAX_SENTRY_ISSUE_LIMIT = 100

export const JEV_LATEST_MODEL = 'jev-latest'
export const JEV_GITHUB_DOCUMENT = 'github'
export const JEV_LEGAL_DOCUMENT = 'legal'
export const JEV_CHECK_ANSWERED = 'answered'
export const JEV_CHECK_UNAVAILABLE = 'unavailable'
export const LEGAL_CASE_CHECKED = 'checked'
export const LEGAL_CASE_NOT_CHECKED = 'not_checked'
export const LEGAL_RUN_PART = 'legal-run'
export const GUARD_CHECK_PART = 'guard-check'
export const GUARD_RESULT_CASE = 'case'
export const GUARD_RESULT_CHECK = 'check'
export const GUARD_IDS_SEPARATOR = ','
export const GUARD_NO_ANSWER_TEXT = 'no answer'
export const REPO_NAME_RE = /^[\w.-]+\/[\w.-]+$/
export const DEFAULT_COMMIT_RESULTS = 50
export const MAX_COMMIT_RESULTS = 100
export const MAX_PATH_PREFIX_LENGTH = 500
export const MERGED_PULL_REQUESTS_PAGE_SIZE = 100
export const MAX_MERGED_PULL_REQUEST_PAGES = 10
export const MAX_PULL_REQUEST_FILES = 3_000
export const COMMIT_FILES_PER_PAGE = 100
export const MAX_COMMIT_FILES = 3_000
export const MAX_PATCH_CHARS = 6_000
export const PERCENT = 100
export const PERCENT_DIGITS = 2
export const MS_PER_SECOND = 1000

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const PROMPT_SECTION_SEPARATOR = '\n\n---\n\n'

export const MAX_CHAT_MESSAGE_LENGTH = 150_000
export const MAX_ATTACHMENTS_PER_MESSAGE = 3
export const BYTES_PER_KB = 1024
export const BYTES_PER_MB = 1024 * BYTES_PER_KB
export const MAX_ATTACHMENT_MB = 10
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024
export const MAX_ATTACHMENT_CHARS = 50_000
export const MAX_THUMBNAIL_CHARS = 40_000
export const MAX_IMAGE_MB = 7
export const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024
export const MAX_ATTACHMENT_NAME_LENGTH = 200

export const VOICE_OPTIONS = ['alloy', 'ash', 'ballad', 'cedar', 'coral', 'echo', 'marin', 'sage', 'shimmer', 'verse']
export const DEFAULT_VOICE = 'ash'
export const SPEECH_SAMPLE_RATE = 24_000
export const SPEECH_BYTES_PER_SAMPLE = 2
export const MAX_SPEECH_CHARS = 1_000
const MAX_VOICE_AUDIO_MB = 10
export const MAX_VOICE_AUDIO_BYTES = MAX_VOICE_AUDIO_MB * 1024 * 1024
export const MAX_VOICE_AVATAR_MB = 20
export const MAX_VOICE_AVATAR_BYTES = MAX_VOICE_AVATAR_MB * 1024 * 1024

export const MAX_SOURCES = 50
export const MAX_SOURCE_LENGTH = 200
export const MAX_SKILLS_PER_REQUEST = 10

export const MAX_ACTIVE_SUBAGENTS = 8
export const MAX_SUBAGENT_NAME_LENGTH = 40
export const MAX_SUBAGENT_DESCRIPTION_LENGTH = 1000
export const MAX_SUBAGENT_TOOLS = 40
export const SUBAGENT_MAX_TURNS = 12
export const SUBAGENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/
export const SUBAGENT_TOOL_PREFIX = 'ask_'

export const SLACK_POST_TOOL_NAME = 'post_slack_message'
export const GMAIL_DRAFT_TOOL_NAME = 'create_gmail_draft'
export const GMAIL_LABEL_TOOL_NAME = 'label_gmail_threads'
export const GMAIL_ARCHIVE_TOOL_NAME = 'archive_gmail_threads'
export const GMAIL_SEND_TOOL_NAME = 'send_gmail_message'
export const GMAIL_SEND_DRAFT_TOOL_NAME = 'send_gmail_draft'
export const SAVE_MEMORY_TOOL_NAME = 'save_memory'
export const FORGET_MEMORY_TOOL_NAME = 'forget_memory'
export const LOAD_SKILL_TOOL_NAME = 'load_skill'
export const SAVE_SKILL_TOOL_NAME = 'save_skill'
export const FORGET_SKILL_TOOL_NAME = 'forget_skill'
export const GMAIL_WRITE_SEND = 'send'
export const GMAIL_WRITE_DRAFT = 'draft'
export const GMAIL_WRITE_LABEL = 'label'
export const GMAIL_WRITE_ARCHIVE = 'archive'

export const MAX_API_KEY_NAME_LENGTH = 80
export const MAX_API_KEYS_PER_USER = 20
export const PASSKEY_BASE_PATH = '/api/auth/passkeys'
export const PASSKEY_LOGIN_OPTIONS = `${PASSKEY_BASE_PATH}/login/options`
export const PASSKEY_LOGIN_VERIFY = `${PASSKEY_BASE_PATH}/login/verify`
export const MAX_PASSKEYS_PER_USER = 10
export const MAX_PASSKEY_NAME_LENGTH = 80
export const PASSKEY_CHALLENGE_TTL_MS = 120_000

export const ARTIFACT_IDENTIFIER_RE = /^[a-z0-9][a-z0-9-]{0,60}$/
export const MAX_ARTIFACT_TITLE_LENGTH = 120
export const MAX_ARTIFACT_HTML_CHARS = 200_000
export const MERMAID_RENDER_COLORS = { bg: '#ffffff', fg: '#042503' }
export const SHARE_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const SHARE_ID_BYTES = 16
export const SHARE_ID_RE = /^[a-f0-9]{32}$/

export const ID_RE = /^\d{1,9}$/

export const SERVER_ERROR_STATUS = 500

export const MCP_ENDPOINT_PATH = '/api/mcp'
export const PROTECTED_RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_ENDPOINT_PATH}`
export const AUTHORIZATION_SERVER_METADATA_PATH = '/.well-known/oauth-authorization-server'

export const OAUTH_BASE_PATH = '/api/oauth'
export const OAUTH_AUTHORIZE_PATH = `${OAUTH_BASE_PATH}/authorize`
export const OAUTH_TOKEN_PATH = `${OAUTH_BASE_PATH}/token`
export const OAUTH_REGISTER_PATH = `${OAUTH_BASE_PATH}/register`
export const OAUTH_CONSENT_PATH = '/oauth/consent'
export const OAUTH_SCOPE = 'mcp'
export const OAUTH_RESPONSE_TYPE_CODE = 'code'
export const OAUTH_CODE_CHALLENGE_METHOD = 'S256'
export const OAUTH_GRANT_AUTHORIZATION_CODE = 'authorization_code'
export const OAUTH_GRANT_REFRESH_TOKEN = 'refresh_token'
export const OAUTH_CODE_TTL_MS = 60_000
export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 3600
export const OAUTH_REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const MAX_OAUTH_CLIENT_NAME_LENGTH = 100
export const MAX_OAUTH_REDIRECT_URIS = 10
export const MAX_OAUTH_REDIRECT_URI_LENGTH = 2000

export const DEFAULT_FILE_LINES = 300
export const MAX_FILE_LINES = 5000
export const MAX_PAGE_CHARS = 100_000
export const DEFAULT_CONTEXT_LINES = 100
export const MAX_SEARCH_RESULTS = 100
export const MAX_SEARCH_QUERY_CHARS = 1024
export const DEFAULT_FIND_RESULTS = 50
export const MAX_FIND_RESULTS = 200

export const REASONING_EFFORT_LEVELS = ['low', 'medium', 'high']
export const DEFAULT_REASONING_EFFORT = 'medium'
export const EXTENDED_REASONING_EFFORT_LEVELS = [...REASONING_EFFORT_LEVELS, 'xhigh', 'max']
export const DEFAULT_VIDEO_REASONING_EFFORT = 'max'

export const LLM_CHANNEL_CHAT = 'chat'
export const LLM_CHANNEL_BOTS = 'bots'
export const LLM_CHANNEL_MCP = 'mcp'
export const LLM_CHANNEL_REVIEW = 'review'
export const LLM_CHANNELS = [LLM_CHANNEL_CHAT, LLM_CHANNEL_BOTS, LLM_CHANNEL_MCP, LLM_CHANNEL_REVIEW]

export const VIDEO_STAGE_DRAFTING = 'drafting'
export const VIDEO_STAGE_STORYBOARD = 'storyboard'
export const VIDEO_STAGE_PRODUCTION = 'production'
export const VIDEO_ROLE_USER = 'user'
export const VIDEO_ROLE_ASSISTANT = 'assistant'
export const VIDEO_KIND_COMPOSE = 'compose'
export const VIDEO_STATUS_QUEUED = 'queued'
export const VIDEO_STATUS_RUNNING = 'running'
export const VIDEO_STATUS_READY = 'ready'
export const VIDEO_STATUS_FAILED = 'failed'
export const VIDEO_STATUS_CANCELLED = 'cancelled'
export const VIDEO_ACTIVE_STATUSES = [VIDEO_STATUS_QUEUED, VIDEO_STATUS_RUNNING]
export const VIDEO_PHASE_VOICE = 'voice'
export const VIDEO_PHASE_PREPARING = 'preparing'
export const VIDEO_PHASE_COMPOSING = 'composing'
export const VIDEO_PHASE_MUSIC = 'music'
export const VIDEO_PHASE_RENDERING = 'rendering'
export const VIDEO_PHASE_FINALIZING = 'finalizing'
export const VIDEO_RESULT_OK = 'ok'
export const VIDEO_RESULT_NOT_FOUND = 'not_found'
export const VIDEO_RESULT_PENDING = 'pending'
export const VIDEO_RESULT_TOO_LONG = 'too_long'
export const VIDEO_MESSAGE_MAX_LENGTH = 4000
export const VIDEO_MAX_VERSION_INSTANTS = 10
export const VIDEO_RESULT_TOO_MANY_INSTANTS = 'too_many_instants'
export const VIDEO_BUNDLE_MODE_RENDER = 'render'
export const VIDEO_RESULT_CONFLICT = 'conflict'
export const VIDEO_RESULT_INVALID = 'invalid'
export const VIDEO_RESULT_IDLE = 'idle'
export const VIDEO_RESULT_CANCELLED = 'cancelled'
export const VIDEO_RESULT_CANCELLING = 'cancelling'
export const VIDEO_PROJECT_FILE = 'project.json'
export const VIDEO_AUDIENCE_LABELS = {
  customers: 'people who use the product',
  internal: 'the company itself',
  sales: 'the sales team and their prospects',
  developers: 'developers',
}
export const MAX_VIDEO_SCENE_SOURCES = 8
export const MAX_VIDEO_REPOS = 5
export const VIDEO_BRIEF_CHOICES = {
  audience: ['customers', 'internal', 'sales', 'developers'],
  language: ['en', 'es'],
  format: ['16:9', '1:1', '9:16'],
  pace: ['relaxed', 'normal', 'fast'],
}
export const MIN_VIDEO_DURATION_SECONDS = 5
export const MAX_VIDEO_DURATION_SECONDS = 90
export const MAX_NARRATION_LENGTH = 1000
export const VIDEO_RESULT_COMPOSING = 'composing'

export const ANALYTICS_STATUS_GENERATING = 'generating'
export const ANALYTICS_STATUS_READY = 'ready'
export const ANALYTICS_STATUS_FAILED = 'failed'
export const MAX_ANALYTICS_DASHBOARDS_PER_USER = 20
export const MAX_ANALYTICS_DASHBOARD_NAME_LENGTH = 80
export const MAX_ANALYTICS_CARDS_PER_DASHBOARD = 40
export const MAX_ANALYTICS_GENERATIONS_PER_DASHBOARD = 3
export const MAX_ANALYTICS_GENERATIONS_PER_USER = 3
export const MAX_ANALYTICS_TITLE_LENGTH = 120
export const ANALYTICS_MAX_ROWS = 2000
export const ANALYTICS_KIND_NUMBER = 'number'

export const POSTGRES_OID_DATE = 1082
export const POSTGRES_OID_TIMESTAMP = 1114
export const POSTGRES_OID_TIMESTAMPTZ = 1184

export const TOOL_NOT_FOUND_BEHAVIOR = 'return_error_to_model'
export const AGENT_RUN_TRACING = { includeTaskAndTurnSpans: false }

export const AGENT_CHANNEL_WEB = 'web'
export const AGENT_CHANNEL_SLACK = 'slack'
export const AGENT_CHANNEL_SCHEDULE = 'schedule'
export const AGENT_CHANNEL_PR_REVIEW = 'pr_review'
export const AGENT_CHANNEL_PR_MENTION = 'pr_mention'
export const AGENT_CHANNEL_PR_REVIEW_VERIFY = 'pr_review_verify'
export const AGENT_CHANNEL_PR_REVIEW_REPLY = 'pr_review_reply'
export const AGENT_CHANNEL_AUTO_DIAGNOSE = 'auto_diagnose'
export const AGENT_CHANNEL_MCP = 'mcp'
export const AGENT_CHANNEL_VIDEO_STORYBOARD = 'video_storyboard'
export const AGENT_CHANNEL_VIDEO = 'video'
export const AGENT_CHANNEL_VIDEO_BRIEF = 'video_brief'
export const VIDEO_SOURCE_PULL_REQUEST = 'pull-request'
export const VIDEO_SOURCE_STORY = 'story'
export const VIDEO_SOURCE_DESCRIPTION_MAX_LENGTH = 4000
export const AGENT_CHANNEL_ANALYTICS = 'analytics'
export const RUN_STATUS_OK = 'ok'
export const RUN_STATUS_ERROR = 'error'
export const EMPTY_ANSWER_ERROR = 'The assistant returned an empty answer.'
export const STATS_RANGE_ALL = 'all'
export const STATS_RANGE_HOURS = [1, 3, 24, 168, 720, 2160]
export const TOP_TOOLS_LIMIT = 10
export const TOP_USERS_LIMIT = 20
export const ACTIVITY_BUCKET_HOUR = 'hour'
export const ACTIVITY_BUCKET_DAY = 'day'
export const ACTIVITY_BUCKET_WEEK = 'week'

export const MCP_JOB_RUNNING = 'running'
export const MCP_JOB_DONE = 'done'
export const MCP_JOB_FAILED = 'failed'
export const MCP_JOB_WAIT_MS = 30_000
export const MCP_JOB_RUN_TIMEOUT_MS = 10 * 60_000
export const MCP_JOB_RETENTION_MS = 15 * 60_000
export const MCP_MAX_JOBS_PER_USER = 5

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MAX_CSS_ASSET_NAME_LENGTH = 200
export const CSS_ASSET_URL_RE = new RegExp(
  String.raw`url\(\s*(['"]?)assets\/([^'")\s]{0,${MAX_CSS_ASSET_NAME_LENGTH}})\1\s*\)`,
  'g'
)
export const UI_TOKENS_FILE = 'ui/tokens.css'
export const UI_PIECES_MANIFEST = 'ui/pieces.json'
export const MAX_EMAIL_LENGTH = 254

export const REVIEW_TURN_LIMIT_ERROR = 'REVIEW_TURN_LIMIT'
export const REVIEW_OUTPUT_ERROR = 'REVIEW_OUTPUT'
export const REVIEW_EVENT_APPROVE = 'APPROVE'
export const REVIEW_EVENT_COMMENT = 'COMMENT'
export const REVIEW_KIND_LABELED = 'labeled'
export const REVIEW_KIND_REVIEW_REQUESTED = 'review_requested'
export const REVIEW_KIND_MENTION_COMMAND = 'mention_command'
export const REVIEW_KIND_SYNCHRONIZE = 'synchronize'
export const REVIEW_KIND_MENTION = 'mention'
export const REVIEW_KIND_SOPORTI = 'soporti'
export const REVIEW_STATUS_QUEUED = 'queued'
export const REVIEW_STATUS_RUNNING = 'running'
export const REVIEW_STATUS_DONE = 'done'
export const REVIEW_STATUS_FAILED = 'failed'
export const REVIEW_STATUS_CANCELLED = 'cancelled'
export const REVIEW_JOB_RUNNING = 'running'
export const REVIEWED_PR_TAB_OPEN = 'open'
export const REVIEWED_PR_TAB_ATTENTION = 'attention'
export const REVIEWED_PR_TAB_CLOSED = 'closed'
export const REVIEWED_PR_TAB_ALL = 'all'
export const REVIEW_CANCELLED_SUPERSEDED = 'superseded'
export const REVIEW_CANCELLED_PR_CLOSED = 'pr_closed'
export const REVIEW_CANCELLED_BY_ADMIN = 'by_admin'
export const REVIEW_REFUSED_NOT_FOUND = 'not_found'
export const REVIEW_REFUSED_FINISHED = 'finished'
export const REVIEW_REFUSED_POSTING = 'posting'
export const REVIEW_REFUSED_STARTED = 'started'
export const PR_STATE_OPEN = 'open'
export const PR_STATE_MERGED = 'merged'
export const PR_ACTION_CLOSED = 'closed'
export const PR_ACTION_REOPENED = 'reopened'
export const PR_ACTION_EDITED = 'edited'
export const PR_ACTION_SYNCHRONIZE = 'synchronize'
export const GITHUB_REVIEW_COMMENT_EVENT = 'pull_request_review_comment'
export const GITHUB_TRUSTED_ASSOCIATIONS = ['OWNER', 'MEMBER', 'COLLABORATOR']
export const COMPARE_ANCESTOR_STATUSES = new Set(['ahead', 'identical'])
export const COMPARE_BEHIND_STATUS = 'behind'
export const REVIEW_FAILURE_MODEL = 'model_unavailable'
export const REVIEW_FAILURE_GITHUB = 'github_unavailable'
export const REVIEW_FAILURE_TURN_LIMIT = 'turn_limit'
export const REVIEW_FAILURE_RESTARTS = 'restarts'
export const REVIEW_FAILURE_OTHER = 'other'
export const REVIEW_STEP_CODE = 'code'
export const REVIEW_STEP_READING = 'reading'
export const REVIEW_STEP_FINDING = 'finding'
export const REVIEW_STEP_CHECKING = 'checking'
export const REVIEW_STEP_POSTING = 'posting'
export const PR_HEAD_PLACEHOLDER = 'HEAD'
export const REVIEW_WALKTHROUGH_MARKER = '<!-- soporti:walkthrough -->'
export const REVIEW_SEVERITIES = ['critical', 'major', 'minor', 'nit']
export const REVIEW_BLOCKING_SEVERITIES = new Set(['critical', 'major'])
export const REVIEW_VERIFIER_CALL_PATH = 'call-path'
export const REVIEW_VERIFIER_REPRODUCTION = 'reproduction'
export const REVIEW_VERIFIER_REFUTATION = 'refutation'
export const REVIEW_VERIFIER_FOCUSES = [
  REVIEW_VERIFIER_CALL_PATH,
  REVIEW_VERIFIER_REPRODUCTION,
  REVIEW_VERIFIER_REFUTATION,
]
export const REVIEW_VERDICT_DUPLICATE = 'duplicate'
export const REVIEW_VERDICT_REFUTED = 'refuted'
export const REVIEW_VERDICT_PRE_EXISTING = 'pre_existing'
export const REVIEW_BALLOT_KEEP = 'keep'
export const REVIEW_BALLOT_DROP = 'drop'
export const REVIEW_BALLOT_UNCHECKED = 'unchecked'
export const REVIEW_OVERVIEW_PASS = 'overview'
export const REVIEW_STANDARDS_PASS = 'standards'
export const REVIEW_PASS_WAITING = 'waiting'
export const REVIEW_PASS_RUNNING = 'running'
export const REVIEW_PASS_COMPLETED = 'completed'
export const REVIEW_PASS_FAILED = 'failed'
export const REVIEW_FINDING_THREAD = 'thread'
export const REVIEW_FINDING_OUTSIDE_DIFF = 'outside_diff'
export const REVIEW_FINDING_NITPICK = 'nitpick'
export const REVIEW_FINDING_INLINE_IN_BODY = 'inline_in_body'
export const REVIEW_FINDING_CUT = 'cut'
export const REVIEW_FINDING_DROPPED = 'dropped'
export const REVIEW_DROP_REJECTED = 'rejected'
export const REVIEW_DROP_DUPLICATE = 'duplicate'
export const REVIEW_DROP_OVER_LIMIT = 'over_limit'
export const REVIEW_ANSWER_FIXED = 'fixed'
export const REVIEW_ANSWER_DECLINED = 'declined'
export const REVIEW_ANSWER_CLOSED_UNANSWERED = 'closed_unanswered'
export const REVIEW_ANSWER_UNANSWERED = 'unanswered'
export const REVIEW_PUBLISHED_PLACEMENTS = [
  REVIEW_FINDING_THREAD,
  REVIEW_FINDING_OUTSIDE_DIFF,
  REVIEW_FINDING_NITPICK,
  REVIEW_FINDING_INLINE_IN_BODY,
]

export const HUBSPOT_API_VERSION = '2026-09'
export const HUBSPOT_MAX_FILTER_GROUPS = 5
export const HUBSPOT_MAX_FILTERS_PER_GROUP = 6
export const HUBSPOT_MAX_FILTERS = 18
export const HUBSPOT_MAX_SEARCH_LIMIT = 200

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
export const GMAIL_COMPOSE_SCOPE = 'https://www.googleapis.com/auth/gmail.compose'
export const GMAIL_MODIFY_SCOPE = 'https://www.googleapis.com/auth/gmail.modify'
export const CALENDAR_READONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
export const GOOGLE_WORKSPACE_SCOPES = [
  'openid',
  'email',
  'profile',
  GMAIL_READONLY_SCOPE,
  GMAIL_COMPOSE_SCOPE,
  GMAIL_MODIFY_SCOPE,
  CALENDAR_READONLY_SCOPE,
]
export const MAX_GOOGLE_CODE_LENGTH = 2048

export const PUSH_OUTCOME_DELIVERED = 'delivered'
export const PUSH_OUTCOME_GONE = 'gone'
export const PUSH_OUTCOME_FAILED = 'failed'
export const CHAT_PATH = '/chat'
