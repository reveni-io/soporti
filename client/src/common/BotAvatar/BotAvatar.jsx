import { Botijo } from 'botijo/react'
import { DEFAULT_BOT_AVATAR_MOOD } from '../../constants.js'
import './BotAvatar.css'

const DEFAULT_SIZE = 32
const THINKING_STATE = 'thinking'

export default function BotAvatar({
  seed,
  avatarStyle = null,
  size = DEFAULT_SIZE,
  className,
  animate = true,
  isThinking = false,
  isFollowingPointer = false,
}) {
  const classes = className ? `bot-avatar ${className}` : 'bot-avatar'
  const mood = avatarStyle?.mood ?? DEFAULT_BOT_AVATAR_MOOD

  return (
    <Botijo
      name={seed}
      size={size}
      className={classes}
      animate={animate}
      follow={isFollowingPointer}
      shape={avatarStyle?.shape}
      color={avatarStyle?.color}
      eyes={avatarStyle?.eyes}
      finish={avatarStyle?.finish}
      state={isThinking ? THINKING_STATE : mood}
    />
  )
}
