import { useState } from 'react'
import CopyButton from '../../CopyButton/CopyButton.jsx'
import Icon from '../../Icon/Icon.jsx'
import AgentSteps from '../../AgentSteps/AgentSteps.jsx'
import ArtifactCard from '../../ArtifactCard/ArtifactCard.jsx'
import Citations from '../../Citations/Citations.jsx'
import MarkdownContent from '../MarkdownContent/MarkdownContent.jsx'
import GuardReview from '../GuardReview/GuardReview.jsx'
import LegalRun from '../LegalRun/LegalRun.jsx'
import { useCitations } from '../../../hooks/useCitations/useCitations.js'
import { groupParts } from './group-parts.js'
import { botSkillLabels } from './bot-skill-labels.js'

const PART_SEPARATOR = '\n\n'
const ROUTINE_ICON_SIZE = 12
const REQUEST_PREVIEW_LENGTH = 280

export default function AssistantMessage({ message, isStreaming, token, onOpenArtifact, onLogout }) {
  const groups = groupParts(message.parts)
  const routine = message.parts.find(part => part.type === 'routine')
  const request = message.parts.find(part => part.type === 'bot_request')
  const skills = botSkillLabels(message.parts)
  const answer = answerMarkdown(message.parts)
  const { citations, isOpen, selectedUrl, select, toggle } = useCitations(answer)
  const canCopy = !isStreaming && answer.length > 0

  return (
    <div className="message message--assistant">
      <div className="message__bubble message__bubble--assistant">
        {routine && <RoutineLabel title={routine.title} launchedBy={routine.launchedBy} />}
        {request && <BotRequest fromName={request.fromName} text={request.message} />}
        {skills.length > 0 && <BotSkills skills={skills} />}

        {groups.map((part, index) => (
          <MessagePart
            key={index}
            part={part}
            isStreaming={isStreaming}
            isActive={isStreaming && index === groups.length - 1}
            token={token}
            onOpenArtifact={onOpenArtifact}
            onLogout={onLogout}
            citations={citations}
            onSelectCitation={select}
          />
        ))}

        {message.parts.length === 0 && <TypingIndicator />}

        {citations.length > 0 && (
          <Citations citations={citations} isOpen={isOpen} selectedUrl={selectedUrl} onToggle={toggle} />
        )}

        {canCopy && (
          <div className="message__actions">
            <CopyButton text={answer} ariaLabel="Copy answer" />
          </div>
        )}
      </div>
    </div>
  )
}

function answerMarkdown(parts) {
  return parts
    .filter(part => part.type === 'text')
    .map(part => part.content)
    .join(PART_SEPARATOR)
}

function MessagePart({ part, isStreaming, isActive, token, onOpenArtifact, onLogout, citations, onSelectCitation }) {
  if (part.type === 'text') {
    return (
      <MarkdownContent
        content={part.content}
        isStreaming={isStreaming}
        isActive={isActive}
        token={token}
        citations={citations}
        onSelectCitation={onSelectCitation}
      />
    )
  }

  if (part.type === 'artifact') {
    return (
      <ArtifactCard artifactId={part.artifactId} title={part.title} version={part.version} onOpen={onOpenArtifact} />
    )
  }

  if (part.type === 'steps') {
    return <AgentSteps steps={part.steps} active={isActive} />
  }

  if (part.type === 'guard-check') {
    return <GuardReview guard={part.guard} review={part.review} warnings={part.warnings} reason={part.reason} />
  }

  if (part.type === 'legal-run') {
    return <LegalRun cases={part.cases} token={token} onLogout={onLogout} />
  }

  if (part.type === 'error') {
    return <div className="message__error">{part.content}</div>
  }

  return null
}

function RoutineLabel({ title, launchedBy }) {
  return (
    <p className="message__routine">
      <Icon name="clock" size={ROUTINE_ICON_SIZE} />
      <span>{describeRoutine(title, launchedBy)}</span>
    </p>
  )
}

function describeRoutine(title, launchedBy) {
  if (!launchedBy) return `Routine · ${title}`

  return `Routine · ${title} · started by ${launchedBy}`
}

function BotSkills({ skills }) {
  return (
    <ul className="message__skills" aria-label="Skills">
      {skills.map(skill => (
        <li key={skill.name} className="message__skill">
          <Icon name="zap" size={ROUTINE_ICON_SIZE} />
          <span>{skill.text}</span>
          <span className="message__skill-name">{skill.name}</span>
        </li>
      ))}
    </ul>
  )
}

function BotRequest({ fromName, text }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const isLong = text.length > REQUEST_PREVIEW_LENGTH
  const isClamped = isLong && !isExpanded

  return (
    <div className="message__request">
      <p className="message__request-label">
        <Icon name="bot" size={ROUTINE_ICON_SIZE} />
        <span>Request from {fromName}</span>
      </p>
      <blockquote className={`message__request-text${isClamped ? ' message__request-text--clamped' : ''}`}>
        {text}
      </blockquote>
      {isLong && (
        <button type="button" className="message__request-toggle" onClick={() => setIsExpanded(!isExpanded)}>
          {isExpanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="message__typing">
      <span></span>
      <span></span>
      <span></span>
    </div>
  )
}
