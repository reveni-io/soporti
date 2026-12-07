export const FOLLOW_ACTIVE_PROVIDER = ''

export const LLM_CHANNEL_DETAILS = {
  chat: { title: 'Chat', name: 'chat', description: 'The web chat and the questions asked to the Slack bot.' },
  bots: {
    title: 'Bots and routines',
    name: 'bots',
    description: 'Bot chats, their routines, scheduled questions and the greeting of a new bot.',
  },
  mcp: {
    title: 'MCP',
    name: 'MCP',
    description: 'ask_soporti and follow_up, called from Claude Code, Cursor or any MCP client.',
  },
  review: {
    title: 'PR review',
    name: 'review',
    description: 'Pull request reviews, their verification pass and replies to mentions.',
  },
}
