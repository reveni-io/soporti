import StoryboardPanel from '../StoryboardPanel/StoryboardPanel.jsx'
import ProductionPanel from '../ProductionPanel/ProductionPanel.jsx'
import { VIDEO_STAGES, VIDEO_STEPS } from '../../../constants.js'
import './StudioPanel.css'

const SKELETON_ROWS = ['first', 'second', 'third']

export default function StudioPanel({
  video,
  step = VIDEO_STEPS.VIDEO,
  selection,
  token,
  onLogout,
  busy,
  actions,
  editor,
  voice,
  onGenerate,
  onAddRepo,
  onAttachFiles,
  canAttachFiles,
  comments,
}) {
  const { stage, storyboard } = video

  if (stage === VIDEO_STAGES.PRODUCTION && step === VIDEO_STEPS.VIDEO) {
    return (
      <ProductionPanel
        key={video.versions[0]?.version}
        video={video}
        version={selection.version}
        onSelectVersion={selection.select}
        token={token}
        onLogout={onLogout}
        busy={busy}
        actions={actions}
        comments={comments}
      />
    )
  }
  if (storyboard) {
    return (
      <StoryboardPanel
        video={video}
        editor={editor}
        voice={voice}
        canGenerate={stage === VIDEO_STAGES.STORYBOARD && !busy}
        onGenerate={onGenerate}
        onAddRepo={onAddRepo}
        onAttachFiles={onAttachFiles}
        canAttachFiles={canAttachFiles}
      />
    )
  }
  if (stage === VIDEO_STAGES.DRAFTING) return <DraftingSkeleton />

  return <p className="studio-panel__empty">No storyboard yet. Ask Soporti to draft it again from the conversation.</p>
}

function DraftingSkeleton() {
  return (
    <div className="studio-panel__skeleton" role="status">
      <p className="studio-panel__skeleton-text">Reading the repos and drafting scenes…</p>
      {SKELETON_ROWS.map(row => (
        <div key={row} className="card studio-panel__skeleton-row" />
      ))}
    </div>
  )
}
