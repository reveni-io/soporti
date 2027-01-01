import { useEffect, useRef } from 'react'
import './SkillMenu.css'

const EMPTY_TEXT = 'No matching skills'

export default function SkillMenu({ groups, activeIndex, onSelect, className }) {
  const classes = className ? `skill-menu ${className}` : 'skill-menu'

  if (groups.length === 0) {
    return (
      <ul className={classes} role="listbox" aria-label="Skills">
        <li className="skill-menu__empty">{EMPTY_TEXT}</li>
      </ul>
    )
  }

  return (
    <div className={classes} role="listbox" aria-label="Skills">
      {groups.map(group => (
        <SkillGroup key={group.key} group={group} activeIndex={activeIndex} onSelect={onSelect} />
      ))}
    </div>
  )
}

function SkillGroup({ group, activeIndex, onSelect }) {
  return (
    <ul className="skill-menu__group" role="group" aria-label={group.title ?? undefined}>
      {group.title && (
        <li role="presentation" className="skill-menu__title">
          {group.title}
        </li>
      )}
      {group.skills.map((skill, index) => (
        <SkillOption key={skill.id} skill={skill} isActive={group.offset + index === activeIndex} onSelect={onSelect} />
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
      className={`skill-menu__item${isActive ? ' skill-menu__item--active' : ''}`}
      onMouseDown={handleMouseDown}
    >
      <span className="skill-menu__name">/{skill.name}</span>
      {skill.description && <span className="skill-menu__description">{skill.description}</span>}
    </li>
  )
}
