import BotAvatar from '../../../common/BotAvatar/BotAvatar.jsx'
import './BotMentionMenu.css'

const AVATAR_SIZE = 24

export default function BotMentionMenu({ bots, activeIndex, onSelect, className }) {
  const classes = className ? `bot-mention-menu ${className}` : 'bot-mention-menu'

  return (
    <ul className={classes} role="listbox" aria-label="Bots to mention">
      {bots.map((bot, index) => (
        <BotOption key={bot.id} bot={bot} isActive={index === activeIndex} onSelect={onSelect} />
      ))}
    </ul>
  )
}

function BotOption({ bot, isActive, onSelect }) {
  function handleMouseDown(event) {
    event.preventDefault()
    onSelect(bot)
  }

  return (
    <li
      role="option"
      aria-selected={isActive}
      className={`bot-mention-menu__item${isActive ? ' bot-mention-menu__item--active' : ''}`}
      onMouseDown={handleMouseDown}
    >
      <BotAvatar seed={bot.avatarSeed} avatarStyle={bot.avatarStyle} size={AVATAR_SIZE} animate="hover" />
      <span className="bot-mention-menu__text">
        <span className="bot-mention-menu__name">@{bot.name}</span>
        {bot.description && <span className="bot-mention-menu__description">{bot.description}</span>}
      </span>
    </li>
  )
}
