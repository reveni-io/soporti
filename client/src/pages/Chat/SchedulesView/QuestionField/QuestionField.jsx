import { useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { SCHEDULE_QUESTION_MAX_LENGTH } from '../../../../constants.js'
import './QuestionField.css'

const MIN_ROWS = 6
const MAX_ROWS = 22
const WRAP_COLUMNS = 80
const EXPAND_ICON_SIZE = 16
const COUNT_FORMAT = new Intl.NumberFormat('en-US')

function rowsFor(text) {
  const lines = text.split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / WRAP_COLUMNS)), 0)

  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, lines + 1))
}

export default function QuestionField({
  value,
  onChange,
  placeholder,
  autoFocus = false,
  label = 'Question',
  maxLength = SCHEDULE_QUESTION_MAX_LENGTH,
  textareaRef,
  onKeyDown,
  onSelect,
  onBlur,
  children,
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const className = isExpanded ? 'question-field question-field--expanded' : 'question-field'
  const expandLabel = isExpanded ? 'Exit full screen' : `Open the ${label.toLowerCase()} full screen`

  function handleKeyDown(event) {
    onKeyDown?.(event)
    if (event.defaultPrevented || event.key !== 'Escape' || !isExpanded) return

    event.stopPropagation()
    setIsExpanded(false)
  }

  return (
    <div className={className}>
      <textarea
        ref={textareaRef}
        className="question-field__input"
        aria-label={label}
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        onSelect={onSelect}
        onBlur={onBlur}
        placeholder={placeholder}
        maxLength={maxLength}
        rows={rowsFor(value)}
        autoFocus={autoFocus}
      />
      <div className="question-field__footer">
        {children && <div className="question-field__popover">{children}</div>}
        <span className="question-field__count">
          {COUNT_FORMAT.format(value.length)} / {COUNT_FORMAT.format(maxLength)}
        </span>
        <button
          type="button"
          className="icon-btn question-field__expand"
          aria-label={expandLabel}
          title={expandLabel}
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <Icon name={isExpanded ? 'minimize' : 'maximize'} size={EXPAND_ICON_SIZE} />
        </button>
      </div>
    </div>
  )
}
