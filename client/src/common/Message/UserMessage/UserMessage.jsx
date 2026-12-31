import AttachmentChip from '../../AttachmentChip/AttachmentChip.jsx'
import SkillBadge from '../../SkillBadge/SkillBadge.jsx'
import { mentionSegments } from './mention-segments.js'

export default function UserMessage({ message, token }) {
  const segments = mentionSegments(message.content, message.mentions)
  const hasBubble = Boolean(message.content) || message.skills?.length > 0

  return (
    <div className="message message--user">
      {hasBubble && (
        <div className="message__bubble message__bubble--user">
          {message.skills?.map(skill => (
            <span key={skill.id ?? skill.name}>
              <SkillBadge skill={skill} token={token} />{' '}
            </span>
          ))}
          {segments.map((segment, index) => (
            <TextSegment key={index} segment={segment} />
          ))}
        </div>
      )}

      {message.attachments?.length > 0 && (
        <ul className="message__attachments">
          {message.attachments.map((attachment, index) => (
            <AttachmentChip key={`${attachment.name}-${index}`} attachment={attachment} token={token} />
          ))}
        </ul>
      )}
    </div>
  )
}

function TextSegment({ segment }) {
  if (!segment.isMention) return segment.text

  return <span className="message__mention">{segment.text}</span>
}
