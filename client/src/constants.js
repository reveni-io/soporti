const FLOW_TIME_TEN_MINUTES = 'ten_minutes'
const FLOW_TIME_WEEK = 'week'

export const YOLO_SOURCE = 'yolo'

export const BROWSER_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

export const QUESTION_PARAM = 'q'
export const CONVERSATION_PARAM = 'conversation'
export const SHARED_PARAM = 'shared'

export const SHARE_CACHE_NAME = 'soporti-share-target'
export const SHARE_PAYLOAD_PATH = '/share-target/payload'

export const CONFLICT_STATUS = 409

const SKILL_NAME_CHARS = '[a-z0-9-]'

export const SKILL_NAME_MAX_LENGTH = 50
export const SKILL_NAME_RE = new RegExp(`^${SKILL_NAME_CHARS}{1,${SKILL_NAME_MAX_LENGTH}}$`)
export const SKILL_COMMAND_RE = new RegExp(`^/(${SKILL_NAME_CHARS}*)(\\s[\\s\\S]*)?$`)
export const BOT_SKILL_PART = 'bot_skill'
export const BOT_SKILL_USED = 'used'
export const BOT_SKILL_SAVED = 'saved'
export const BOT_SKILL_UPDATED = 'updated'
export const BOT_SKILL_FORGOTTEN = 'forgotten'

export const MAX_ATTACHMENTS = 3
export const MAX_ATTACHMENT_MB = 10
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024

const DOCUMENT_MIME_TYPES = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
}

export const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export const ATTACHMENT_MIME_TYPES = { ...DOCUMENT_MIME_TYPES, ...IMAGE_MIME_TYPES }

export const ATTACHMENT_ACCEPT = Object.keys(ATTACHMENT_MIME_TYPES).join(',')

export const THUMBNAIL_MAX_PIXELS = 96
export const THUMBNAIL_MIME_TYPE = 'image/webp'
export const THUMBNAIL_QUALITY = 0.7

export const MAX_IMAGE_MB = 7
export const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024
export const IMAGE_MAX_PIXELS = 8000
export const SHRINK_MIME_TYPE = 'image/webp'
export const SHRINK_QUALITY = 0.85
export const SHRINK_STEP = 0.75
export const SHRINK_ATTEMPTS = 6

export const PAPERCLIP_GLYPH = '\u{1F4CE}'

export const MAX_DESCRIPTION_LENGTH = 200
export const MAX_INSTRUCTIONS_LENGTH = 50_000
export const MAX_API_KEY_NAME_LENGTH = 80
export const MAX_PASSKEY_NAME_LENGTH = 80

export const SUBAGENT_NAME_MAX_LENGTH = 40
export const SUBAGENT_NAME_RE = new RegExp(`^[a-z][a-z0-9_]{1,${SUBAGENT_NAME_MAX_LENGTH - 1}}$`)
export const MAX_SUBAGENT_DESCRIPTION_LENGTH = 1000
export const SUBAGENT_TOOL_PREFIX = 'ask_'

export const SCHEDULE_EVERY_15_MINUTES = 'every_15_minutes'
export const SCHEDULE_EVERY_30_MINUTES = 'every_30_minutes'
export const SCHEDULE_HOURLY = 'hourly'
export const SCHEDULE_DAILY = 'daily'
export const SCHEDULE_WEEKLY = 'weekly'
export const SCHEDULE_MONTHLY = 'monthly'
export const SCHEDULE_WEEKDAYS = 'weekdays'
export const SCHEDULE_ONCE = 'once'

export const FLOW_ZENDESK_TICKETS_BLOCK = 'zendesk_tickets'
export const FLOW_GMAIL_EMAILS_BLOCK = 'gmail_emails'
export const FLOW_SCHEDULE_BLOCK = 'schedule'
export const FLOW_AGENT_BLOCK = 'agent'
export const FLOW_WAIT_BLOCK = 'wait'
export const FLOW_BOT_BLOCK = 'bot'
export const FLOW_CONDITION_BLOCK = 'condition'
export const FLOW_GUARD_BLOCK = 'guard'
export const FLOW_APPROVAL_BLOCK = 'approval'
export const FLOW_QUESTION_BLOCK = 'question'
export const FLOW_SLACK_MESSAGE_BLOCK = 'slack_message'
export const FLOW_ZENDESK_NOTE_BLOCK = 'zendesk_note'
export const FLOW_SHORTCUT_STORY_BLOCK = 'shortcut_story'
export const FLOW_GMAIL_REPLY_BLOCK = 'gmail_reply'
export const FLOW_GMAIL_LABEL_BLOCK = 'gmail_label'

export const FLOW_OPERATOR_IS = 'is'
export const FLOW_OPERATOR_IS_NOT = 'is_not'
export const FLOW_OPERATOR_CONTAINS = 'contains'

export const FLOW_START_KIND = 'start'
export const FLOW_THINK_KIND = 'think'
export const FLOW_DECIDE_KIND = 'decide'
export const FLOW_PAUSE_KIND = 'pause'
export const FLOW_DO_KIND = 'do'

export const FLOW_ZENDESK_TICKETS_TITLE = 'Zendesk tickets'
export const FLOW_NEW_EMAILS_TITLE = 'New emails'

export const FLOW_TEXT_FIELD = 'text'
export const FLOW_TIME_FIELD = 'time'
export const FLOW_AREA_FIELD = 'area'
export const FLOW_PICK_FIELD = 'pick'
export const FLOW_REF_FIELD = 'ref'
export const FLOW_DAY_FIELD = 'day'
export const FLOW_VIEW_FIELD = 'view'
export const FLOW_BOT_FIELD = 'bot'
export const FLOW_TEAM_FIELD = 'team'
export const FLOW_GUARD_FIELD = 'guard'
export const FLOW_SOURCES_FIELD = 'sources'
export const FLOW_OUTPUTS_FIELD = 'outputs'

export const FLOW_OUT_PORT = 'out'
export const FLOW_SPENT_PORT = 'spent'
export const FLOW_YES_PORT = 'yes'
export const FLOW_NO_PORT = 'no'
export const FLOW_AGAIN_PORT = 'again'
export const FLOW_PASS_PORT = 'pass'
export const FLOW_WARN_PORT = 'warn'

export const FLOW_INTEGRATION_PREFIX = 'integration:'

export const FLOW_TICKET_MODE = 'ticket'
export const FLOW_THREAD_MODE = 'thread'
export const FLOW_EACH_MESSAGE_MODE = 'message'

export const FLOW_GMAIL_SEND = 'send'
export const FLOW_GMAIL_DRAFT = 'draft'

export const FLOW_SHORTCUT_BUG = 'bug'
export const FLOW_SHORTCUT_FEATURE = 'feature'
export const FLOW_SHORTCUT_COMMENT = 'comment'

export const FLOW_RUN_RUNNING = 'running'
export const FLOW_RUN_WAITING = 'waiting'
export const FLOW_RUN_DONE = 'done'
export const FLOW_RUN_STOPPED = 'stopped'
export const FLOW_RUN_FAILED = 'failed'

export const FLOW_RUN_LABELS = {
  [FLOW_RUN_RUNNING]: 'Running',
  [FLOW_RUN_WAITING]: 'Waiting',
  [FLOW_RUN_DONE]: 'Done',
  [FLOW_RUN_STOPPED]: 'Stopped',
  [FLOW_RUN_FAILED]: 'Failed',
}

export const FLOW_ASK_APPROVAL = 'approval'
export const FLOW_ASK_QUESTION = 'question'
export const FLOW_WAITING_FOR_YOU = 'Waiting for you'

export const FLOW_VIEW_EDITOR = 'editor'
export const FLOW_VIEW_RUNS = 'runs'
export const FLOW_VIEW_ASK = 'ask'

export const FLOW_RUN_PARAM = 'run'

export const FLOW_FIRST_DAY = 1

export const FLOW_DEFAULT_TRIES = 2

export const FLOW_SAVE_DELAY_MS = 700

export const FLOW_CHANGE_KEY_PREFIX = 'change:'

export const FLOW_KEEPALIVE_MAX_BYTES = 65_536

export const FLOW_NAME_PATTERN = '[a-z][a-z0-9_]{0,29}'
export const FLOW_REFERENCE_PREFIX = '@'
export const FLOW_REFERENCE_PATTERN = `${FLOW_REFERENCE_PREFIX}(${FLOW_NAME_PATTERN})\\.(${FLOW_NAME_PATTERN})`

export const SCHEDULE_INTERVAL_MINUTES = {
  [SCHEDULE_EVERY_15_MINUTES]: 15,
  [SCHEDULE_EVERY_30_MINUTES]: 30,
  [SCHEDULE_HOURLY]: 60,
}

export const SCHEDULE_FREQUENCY_OPTIONS = [
  { value: SCHEDULE_EVERY_15_MINUTES, label: '15 min' },
  { value: SCHEDULE_EVERY_30_MINUTES, label: '30 min' },
  { value: SCHEDULE_HOURLY, label: 'Hourly' },
  { value: SCHEDULE_DAILY, label: 'Daily' },
  { value: SCHEDULE_WEEKDAYS, label: 'Weekdays' },
  { value: SCHEDULE_WEEKLY, label: 'Weekly' },
  { value: SCHEDULE_MONTHLY, label: 'Monthly' },
]

export const ROUTINE_FREQUENCY_OPTIONS = [...SCHEDULE_FREQUENCY_OPTIONS, { value: SCHEDULE_ONCE, label: 'Once' }]

export const FLOW_TIME_HOUR = 'hour'
export const FLOW_TIME_DAY = 'day'
export const FLOW_TIME_NONE = 'none'

export const FLOW_NAME_MAX_LENGTH = 80
export const FLOW_BLOCK_TITLE_MAX_LENGTH = 80

export const FLOW_SHARED_TEMPLATE_USES = 'Shared in Soporti'

export const FLOW_CUSTOMER_FIELD = 'customer'
export const FLOW_SUBJECT_FIELD = 'subject'
export const FLOW_BODY_FIELD = 'body'

export const FLOW_RUNS_POLL_MS = 3000
export const FLOW_QUIET_RUNS_POLL_MS = 30000
export const FLOW_TEST_POLL_MS = 1500
export const FLOW_CHECK_MINUTES = 5

export const FLOW_WAIT_TIMES = [
  { value: FLOW_TIME_TEN_MINUTES, name: '10 minutes' },
  { value: FLOW_TIME_HOUR, name: '1 hour' },
  { value: FLOW_TIME_DAY, name: '1 day' },
  { value: FLOW_TIME_WEEK, name: '1 week' },
]

export const FLOW_REPEATS = {
  [SCHEDULE_HOURLY]: 'Every hour',
  [SCHEDULE_DAILY]: 'Every day',
  [SCHEDULE_WEEKDAYS]: 'Weekdays',
  [SCHEDULE_WEEKLY]: 'Every week',
  [SCHEDULE_MONTHLY]: 'Every month',
}

export const SCHEDULE_INPUT_ZENDESK = 'zendesk'
export const SCHEDULE_INPUT_GMAIL = 'gmail'
export const SCHEDULE_INPUT_EACH = 'each'
export const SCHEDULE_INPUT_ALL = 'all'
export const SCHEDULE_INPUT_MAX_ITEMS = 200
export const ZENDESK_TICKET_STATUS_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'open', label: 'Open' },
  { value: 'pending', label: 'Pending' },
  { value: 'hold', label: 'On-hold' },
  { value: 'solved', label: 'Solved' },
  { value: 'closed', label: 'Closed' },
]
export const MAX_ROUTINES_PER_BOT = 10
export const ROUTINE_TITLE_MAX_LENGTH = 80
export const ROUTINE_INSTRUCTION_MAX_LENGTH = 150_000

export const WEEKDAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const SCHEDULE_MONTH_DAY_MAX = 28
export const SCHEDULE_QUESTION_MAX_LENGTH = 150_000
export const SCHEDULE_TITLE_MAX_LENGTH = 80
export const SCHEDULE_STATUS_ERROR = 'error'
export const MAX_SCHEDULES = 20

export const DEFAULT_PROFILE = 'support'

export const PROFILE_OPTIONS = [
  { id: 'support', label: 'Support', icon: 'headset', hint: 'Simplified explanations focused on behavior' },
  { id: 'tech', label: 'Tech', icon: 'code', hint: 'Detailed code, architecture, and file paths' },
]

export const BOT_NAME_MAX_LENGTH = 50
export const BOT_SKILL_WHEN_TO_USE_MAX_LENGTH = 300
export const BOT_SKILLS_ORIGIN = 'bot-skills'
export const BOT_DESCRIPTION_MAX_LENGTH = 150_000

export const BOT_AVATAR_SHAPES = [
  { id: 'circle', label: 'Circle' },
  { id: 'squircle', label: 'Squircle' },
  { id: 'pebble', label: 'Pebble' },
  { id: 'pill', label: 'Pill' },
  { id: 'egg', label: 'Egg' },
  { id: 'drop', label: 'Drop' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'star', label: 'Star' },
  { id: 'flower', label: 'Flower' },
  { id: 'clover', label: 'Clover' },
  { id: 'heart', label: 'Heart' },
  { id: 'cloud', label: 'Cloud' },
  { id: 'ghost', label: 'Ghost' },
  { id: 'cat', label: 'Cat' },
  { id: 'bear', label: 'Bear' },
  { id: 'bunny', label: 'Bunny' },
]

export const BOT_AVATAR_COLORS = [
  { id: 'cherry', label: 'Cherry' },
  { id: 'rose', label: 'Rose' },
  { id: 'tangerine', label: 'Tangerine' },
  { id: 'peach', label: 'Peach' },
  { id: 'honey', label: 'Honey' },
  { id: 'lime', label: 'Lime' },
  { id: 'leaf', label: 'Leaf' },
  { id: 'mint', label: 'Mint' },
  { id: 'teal', label: 'Teal' },
  { id: 'sky', label: 'Sky' },
  { id: 'cobalt', label: 'Cobalt' },
  { id: 'grape', label: 'Grape' },
  { id: 'lilac', label: 'Lilac' },
  { id: 'bubblegum', label: 'Bubblegum' },
  { id: 'milk', label: 'Milk' },
  { id: 'ink', label: 'Ink' },
]

export const BOT_AVATAR_EYES = [
  { id: 'pill', label: 'Pill' },
  { id: 'oval', label: 'Oval' },
  { id: 'dot', label: 'Dot' },
  { id: 'tall', label: 'Tall' },
  { id: 'block', label: 'Block' },
  { id: 'big', label: 'Big' },
]

export const BOT_AVATAR_FINISHES = [
  { id: 'gloss', label: 'Gloss' },
  { id: 'matte', label: 'Matte' },
  { id: 'pearl', label: 'Pearl' },
  { id: 'glass', label: 'Glass' },
  { id: 'flat', label: 'Flat' },
  { id: 'line', label: 'Line' },
]

export const BOT_AVATAR_MOODS = [
  { id: 'idle', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
  { id: 'excited', label: 'Excited' },
  { id: 'laughing', label: 'Laughing' },
  { id: 'love', label: 'In love' },
  { id: 'confused', label: 'Puzzled' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'sleeping', label: 'Sleepy' },
]

export const DEFAULT_BOT_AVATAR_FINISH = 'gloss'

export const DEFAULT_BOT_AVATAR_MOOD = 'idle'

export const EMPTY_CELL = '—'

export const STATS_RANGE_ALL = 'all'

export const STATS_RANGE_OPTIONS = [
  { value: '1', label: 'Last hour', shortLabel: '1h' },
  { value: '3', label: 'Last 3 hours', shortLabel: '3h' },
  { value: '24', label: 'Last 24 hours', shortLabel: '24h' },
  { value: '168', label: 'Last 7 days', shortLabel: '7d' },
  { value: '720', label: 'Last 30 days', shortLabel: '30d' },
  { value: '2160', label: 'Last 90 days', shortLabel: '90d' },
  { value: STATS_RANGE_ALL, label: 'All time', shortLabel: 'All' },
]

export const SHARE_ID_RE = /^[a-f0-9]{32}$/
export const NUMERIC_ID_RE = /^\d{1,9}$/
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const HUBSPOT_LEVEL_LABELS = { off: 'Off', read: 'Read', write: 'Write', full: 'Full', reply: 'Reply' }

export const VIDEO_STAGES = { DRAFTING: 'drafting', STORYBOARD: 'storyboard', PRODUCTION: 'production' }
export const ACTIVE_VIDEO_STATUSES = ['drafting', 'queued', 'running']
export const GENERATING_VIDEO_STATUSES = ['queued', 'running']
export const VIDEO_READY_STATUS = 'ready'
export const VIDEO_BRIEF_FOCUS = { REPOS: 'repos' }
export const VIDEO_FORMAT_NAMES = { '16:9': 'Wide', '1:1': 'Square', '9:16': 'Tall' }
export const VIDEO_MAX_ATTACHMENTS = 5
export const VIDEO_MAX_MESSAGE_INSTANTS = 5
export const VIDEO_PREVIEW_SOURCE = 'soporti-preview'
export const VIDEO_PREVIEW_MESSAGES = { STATE: 'state', SEEK: 'seek', PAUSE: 'pause' }

export const MS_PER_SECOND = 1000
export const MS_PER_MINUTE = 60 * MS_PER_SECOND
export const MS_PER_HOUR = 60 * MS_PER_MINUTE
export const MS_PER_DAY = 24 * MS_PER_HOUR

export const VIDEO_MIN_DURATION_SECONDS = 5
export const VIDEO_MAX_DURATION_SECONDS = 90
export const VIDEO_MAX_REPOS = 5
export const VIDEO_STEPS = { BRIEF: 'brief', STORYBOARD: 'storyboard', VIDEO: 'video' }
export const STORYBOARD_SAVE_STATUS = { IDLE: 'idle', SAVING: 'saving', SAVED: 'saved', FAILED: 'failed' }
export const VIDEO_SCENE_TEXT_MAX_LENGTH = 500
export const VIDEO_NARRATION_MAX_LENGTH = 1000
export const VIDEO_START_KINDS = { SENTENCE: 'sentence', PULL_REQUEST: 'pull-request', STORY: 'story' }

export const ANALYTICS_STATUS = { GENERATING: 'generating', READY: 'ready', FAILED: 'failed' }
export const ANALYTICS_PROMPT_MAX_LENGTH = 2000
export const ANALYTICS_TITLE_MAX_LENGTH = 120
export const ANALYTICS_SQL_MAX_LENGTH = 20_000
export const ANALYTICS_DASHBOARD_NAME_MAX_LENGTH = 80

export const THEME = { LIGHT: 'light', DARK: 'dark' }

export const SEND_CASE_REPLY_TOOL = 'send_case_reply'
export const LEGAL_REPLY_SENT_EVENT = 'soporti:legal-reply-sent'

export const PERCENT = 100

export const REVIEWED_PR_TAB_OPEN = 'open'
export const REVIEWED_PR_TAB_ATTENTION = 'attention'
export const REVIEWED_PR_TAB_CLOSED = 'closed'
export const REVIEWED_PR_TAB_ALL = 'all'
export const REVIEWED_PR_SEARCH_MAX_LENGTH = 200
export const REVIEW_FINDING_PARAM = 'finding'

export const REVIEW_POLL_INTERVAL_MS = 5000

export const REVIEW_STATUS_QUEUED = 'queued'
export const REVIEW_STATUS_RUNNING = 'running'
export const REVIEW_STATUS_DONE = 'done'
export const REVIEW_STATUS_FAILED = 'failed'
export const REVIEW_STATUS_CANCELLED = 'cancelled'

export const REVIEW_MARK_LIVE = 'live'
export const REVIEW_MARK_QUEUED = 'queued'
export const REVIEW_MARK_APPROVED = 'approved'
export const REVIEW_MARK_REVIEWED = 'reviewed'
export const REVIEW_MARK_FAILED = 'failed'
export const REVIEW_MARK_CANCELLED = 'cancelled'

export const REVIEW_LENS_STANDARDS = 'standards'
export const REVIEW_PASS_FAILED = 'failed'
export const REVIEW_CODE_FROM_DEFAULT_BRANCH = 'default_branch'
export const REVIEW_CODE_FROM_DIFF = 'diff'

export const REVIEW_STEP_FINDING = 'finding'
export const REVIEW_STEP_CHECKING = 'checking'
export const REVIEW_STEP_POSTING = 'posting'
export const REVIEW_STEPS = [
  { id: 'code', label: 'Getting the code' },
  { id: 'reading', label: 'Reading the pull request' },
  { id: REVIEW_STEP_FINDING, label: 'Looking for problems' },
  { id: REVIEW_STEP_CHECKING, label: 'Checking the findings' },
  { id: REVIEW_STEP_POSTING, label: 'Posting' },
]

export const REVIEWED_PR_STATE_OPEN = 'open'
export const REVIEWED_PR_STATE_MERGED = 'merged'
export const REVIEWED_PR_STATE_CLOSED = 'closed'

export const REVIEW_SEVERITIES = ['critical', 'major', 'minor', 'nit']
export const REVIEW_SEVERITY_CRITICAL = 'critical'
export const REVIEW_SEVERITY_MAJOR = 'major'

export const REVIEW_ANSWER_FIXED = 'fixed'
export const REVIEW_ANSWER_DECLINED = 'declined'
export const REVIEW_ANSWER_CLOSED_UNANSWERED = 'closed_unanswered'
export const REVIEW_ANSWER_UNANSWERED = 'unanswered'
export const REVIEW_ANSWER_STATES = [
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_UNANSWERED,
]

export const REVIEW_STEP_STATE_WAS = 'was'
export const REVIEW_STEP_STATE_NEXT = 'next'

export const WRAPPED_SEEN_KEY = 'soporti_wrapped_seen'
export const WRAPPED_BANNER_DISMISSED_KEY = 'soporti_wrapped_banner_dismissed'

export const FLOW_MIN_ZOOM = 0.25

export const FLOW_NODE_TYPE = 'block'
export const FLOW_CANVAS_FIRST_X = 48
export const FLOW_CANVAS_FIRST_Y = 200
export const FLOW_CANVAS_COLUMN_WIDTH = 280

export const FLOW_FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1, minZoom: FLOW_MIN_ZOOM }
