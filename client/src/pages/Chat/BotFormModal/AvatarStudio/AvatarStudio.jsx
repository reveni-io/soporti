import { useId } from 'react'
import { COLORS } from 'botijo'
import BotAvatar from '../../../../common/BotAvatar/BotAvatar.jsx'
import Icon from '../../../../common/Icon/Icon.jsx'
import {
  BOT_AVATAR_COLORS,
  BOT_AVATAR_EYES,
  BOT_AVATAR_FINISHES,
  BOT_AVATAR_MOODS,
  BOT_AVATAR_SHAPES,
  DEFAULT_BOT_AVATAR_MOOD,
} from '../../../../constants.js'
import './AvatarStudio.css'

const STAGE_SIZE = 112
const SWATCH_SIZE = 30
const SHUFFLE_ICON_SIZE = 14
const SHUFFLE_LABEL = 'Shuffle avatar'

export default function AvatarStudio({ seed, avatarStyle, isThinking, onPick, onShuffle }) {
  function renderFace(traits) {
    return <BotAvatar seed={seed} avatarStyle={{ ...avatarStyle, ...traits }} size={SWATCH_SIZE} animate="hover" />
  }

  return (
    <div className="avatar-studio">
      <div className="avatar-studio__stage">
        <BotAvatar seed={seed} avatarStyle={avatarStyle} size={STAGE_SIZE} isThinking={isThinking} isFollowingPointer />
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          aria-label={SHUFFLE_LABEL}
          title={SHUFFLE_LABEL}
          onClick={onShuffle}
        >
          <Icon name="refresh" size={SHUFFLE_ICON_SIZE} />
          Shuffle
        </button>
      </div>

      <div className="avatar-studio__pickers">
        <SwatchPicker
          legend="Shape"
          options={BOT_AVATAR_SHAPES}
          selectedId={avatarStyle.shape}
          onSelect={shape => onPick('shape', shape.id)}
          renderSwatch={shape => renderFace({ shape: shape.id })}
        />
        <SwatchPicker
          legend="Color"
          options={BOT_AVATAR_COLORS}
          selectedId={avatarStyle.color}
          onSelect={color => onPick('color', color.id)}
          renderSwatch={color => <ColorDot color={COLORS[color.id]} />}
        />
        <SwatchPicker
          legend="Eyes"
          options={BOT_AVATAR_EYES}
          selectedId={avatarStyle.eyes}
          onSelect={eyes => onPick('eyes', eyes.id)}
          renderSwatch={eyes => renderFace({ eyes: eyes.id, mood: DEFAULT_BOT_AVATAR_MOOD })}
        />
        <SwatchPicker
          legend="Finish"
          options={BOT_AVATAR_FINISHES}
          selectedId={avatarStyle.finish}
          onSelect={finish => onPick('finish', finish.id)}
          renderSwatch={finish => renderFace({ finish: finish.id })}
        />
        <SwatchPicker
          legend="Mood"
          options={BOT_AVATAR_MOODS}
          selectedId={avatarStyle.mood}
          onSelect={mood => onPick('mood', mood.id)}
          renderSwatch={mood => renderFace({ mood: mood.id })}
        />
      </div>
    </div>
  )
}

function SwatchPicker({ legend, options, selectedId, onSelect, renderSwatch }) {
  const name = useId()

  return (
    <fieldset className="avatar-studio__picker">
      <legend className="avatar-studio__legend">{legend}</legend>
      <div className="avatar-studio__swatches">
        {options.map(option => (
          <label
            key={option.id}
            className={`avatar-studio__swatch${option.id === selectedId ? ' avatar-studio__swatch--selected' : ''}`}
            title={option.label}
          >
            <input
              type="radio"
              className="avatar-studio__radio"
              name={name}
              value={option.id}
              aria-label={option.label}
              checked={option.id === selectedId}
              onChange={() => onSelect(option)}
            />
            {renderSwatch(option)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function ColorDot({ color }) {
  return <span className="avatar-studio__dot" style={{ backgroundColor: color }} />
}
