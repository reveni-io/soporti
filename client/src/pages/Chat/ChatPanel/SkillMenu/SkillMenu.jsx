import { useEffect, useRef } from 'react'

const EMPTY_TEXT = 'No matching skills'

function groupOffsets(groups) {
  return groups.map((_, index) => groups.slice(0, index).reduce((total, group) => total + group.skills.length, 0))
}

export default function SkillMenu({ groups, activeIndex, onSelect }) {
  if (groups.length === 0) {
    return (
      <ul className="chat__skill-menu" role="listbox">
        <li className="chat__skill-menu-empty">{EMPTY_TEXT}</li>
      </ul>
    )
  }

  const offsets = groupOffsets(groups)

  return (
    <div className="chat__skill-menu" role="listbox" aria-label="Skills">
      {groups.map((group, index) => (
        <SkillGroup
          key={group.key}
          group={group}
          offset={offsets[index]}
          activeIndex={activeIndex}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

function SkillGroup({ group, offset, activeIndex, onSelect }) {
  return (
    <ul className="chat__skill-menu-group" role="group" aria-label={group.title ?? undefined}>
      {group.title && (
        <li role="presentation" className="chat__skill-menu-title">
          {group.title}
        </li>
      )}
      {group.skills.map((skill, index) => (
        <SkillOption key={skill.id} skill={skill} isActive={offset + index === activeIndex} onSelect={onSelect} />
      ))}
    </ul>
  )
}

function SkillOption({ skill, isActive, onSelect }) {
  const optionRef = useRef(null)

  useEffect(() => {
    if (!isActive) return

    optionRef.current.scrollIntoView({ block: 'nearest' })
  }, [isActive])

  function handleMouseDown(event) {
    event.preventDefault()
    onSelect(skill)
  }

  return (
    <li
      ref={optionRef}
      role="option"
      aria-selected={isActive}
      className={`chat__skill-menu-item${isActive ? ' chat__skill-menu-item--active' : ''}`}
      onMouseDown={handleMouseDown}
    >
      <span className="chat__skill-menu-name">/{skill.name}</span>
      {skill.description && <span className="chat__skill-menu-description">{skill.description}</span>}
    </li>
  )
}
