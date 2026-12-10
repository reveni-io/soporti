import './EditorTitle.css'

export default function EditorTitle({ label, placeholder, maxLength, value, onChange }) {
  return (
    <input
      className="editor-title"
      type="text"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      maxLength={maxLength}
      onChange={event => onChange(event.target.value)}
    />
  )
}
