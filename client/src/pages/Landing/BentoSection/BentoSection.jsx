import ArtifactsPreview from '../ArtifactsPreview/ArtifactsPreview.jsx'
import AnalyticsTile from '../AnalyticsTile/AnalyticsTile.jsx'
import AppTile from '../AppTile/AppTile.jsx'
import BentoCard from '../BentoCard/BentoCard.jsx'
import BotsTile from '../BotsTile/BotsTile.jsx'
import HighlightsGrid from '../HighlightsGrid/HighlightsGrid.jsx'
import PullRequestTile from '../PullRequestTile/PullRequestTile.jsx'
import Section from '../Section/Section.jsx'
import SectionHeading from '../SectionHeading/SectionHeading.jsx'
import SkillsPreview from '../SkillsPreview/SkillsPreview.jsx'
import SubagentsTile from '../SubagentsTile/SubagentsTile.jsx'
import VideosTile from '../VideosTile/VideosTile.jsx'
import { SECTION_IDS } from '../constants.js'
import { useSpotlight } from '../hooks/useSpotlight/useSpotlight.js'
import './BentoSection.css'

export default function BentoSection() {
  const spotlight = useSpotlight()

  return (
    <Section id={SECTION_IDS.PRODUCT}>
      <SectionHeading
        eyebrow="Beyond the answer"
        title={
          <>
            When the answer is a <em>deliverable</em>, Soporti builds it.
          </>
        }
        lead="Reports that open beside the chat, dashboards that stay live, draft pull requests for the small fixes, product videos with their own soundtrack, and bots that keep doing the job on a schedule and remember what they already told you."
      />

      <div className="lp-bento" {...spotlight}>
        <BentoCard
          icon="artifact"
          kicker="Artifacts"
          title="Reports, runbooks and dashboards"
          description="A deliverable opens in a panel next to the chat. Ask for a change and get a new version, then export it as a PDF or share it with a link."
          isWide
        >
          <ArtifactsPreview />
        </BentoCard>
        <BentoCard
          icon="bot"
          kicker="Bots"
          title="Describe a job once"
          description="Give a bot a name and a purpose, tell it “every weekday at 17:00” and its report lands in its own chat. Correct it once and it saves how you want it done as a skill of its own, which you can read and correct on its Skills page, and a routine that names that skill with /, picked from a list as you type, follows it on every run. Mention another bot with @ to hand it the work or run one of its routines."
          index={1}
        >
          <BotsTile />
        </BentoCard>
        <BentoCard
          icon="zap"
          kicker="Skills"
          title="Your playbooks as /commands"
          description="Save a triage checklist or a review rubric once, then run it with its name. Autocomplete included, and in a bot’s chat it lists the skills that bot saved first."
          index={2}
        >
          <SkillsPreview />
        </BentoCard>
        <BentoCard
          icon="chart"
          kicker="Analytics"
          title="Ask for a chart, keep a live dashboard"
          description="An agent explores the schema, writes the SQL and picks the chart. Drag, resize and share it; the query is always one click away."
          isWide
          index={3}
        >
          <AnalyticsTile />
        </BentoCard>
        <BentoCard
          icon="pull-request"
          kicker="Pull requests"
          title="Ask for the fix, get a draft pull request"
          description="Ask for a copy change or a one-line fix and Soporti makes it on a new branch and opens a draft pull request. It never runs your code: CI checks it and a person merges it."
          isWide
          isLandscape
          index={4}
        >
          <PullRequestTile />
        </BentoCard>
        <BentoCard
          icon="video"
          kicker="Videos"
          title="Product videos from one sentence"
          description="Say what to show, or paste a pull request or a story, and it fills in the brief, reads the code, proposes a storyboard you can fix by hand, scene by scene, voiceover included. Once you approve it, it makes a video of 5 to 90 seconds, wide, square or tall, that you can watch at once, with music composed to match the scenes and, if you switch it on, a voiceover that reads a script for each scene. Changes you write while it is made go into the next version, even a new line for the voice, and the MP4 renders when you export it, with its subtitles as an .srt file when the video has a voiceover. Your videos page keeps what is still being made apart from what is ready to watch, with a search by title or repo. Pause it on any second to comment on that instant, and attach a logo, a screenshot or a document to any message in its conversation. Fix its brief later, repos included, and it tells you first whether the storyboard is redone or only the next version changes. When the storyboard misses a logo or a library, one button attaches the file or adds its repo."
          isWide
          index={5}
        >
          <VideosTile />
        </BentoCard>
        <BentoCard
          icon="subagents"
          kicker="Subagents"
          title="Specialists behind one assistant"
          description="Each specialist gets its own prompt, model and tools. The assistant decides when a question belongs to one."
          index={6}
        >
          <SubagentsTile />
        </BentoCard>
        <BentoCard
          icon="download"
          kicker="App"
          title="Soporti in your dock and in your pocket"
          description="Install it on desktop or phone, laid out for one thumb. Get notified when a bot reports, an answer lands or a video is ready, and share screenshots into a chat."
          isLandscape
          index={7}
        >
          <AppTile />
        </BentoCard>
      </div>

      <HighlightsGrid />
    </Section>
  )
}
