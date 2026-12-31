import Icon from '../../../common/Icon/Icon.jsx'
import VoiceOrb from '../../../common/VoiceOrb/VoiceOrb.jsx'
import PreviewWindow from '../PreviewWindow/PreviewWindow.jsx'
import Section from '../Section/Section.jsx'
import SectionHeading from '../SectionHeading/SectionHeading.jsx'
import { SECTION_IDS } from '../constants.js'
import { staggerStyle } from '../stagger.js'
import { readDemoSpeechLevel } from './demo-level.js'
import './VoiceSection.css'

const ICON_SIZE = 18
const CONTROL_ICON_SIZE = 16
const FIRST_POINT_INDEX = 3
const QUESTION = 'Is checkout failing for any merchant right now?'
const ANSWER =
  'No, checkout is healthy. The only errors in the last hour were two carrier timeouts, and both recovered.'

const POINTS = [
  {
    icon: 'mic',
    title: 'Hands-free',
    text: 'Tap once and talk. It notices when you stop, answers out loud and listens again, and you can cut it off mid-sentence.',
  },
  {
    icon: 'zap',
    title: 'The same Soporti',
    text: 'Same sources, skills and tools as the text chat. It says the answer like a colleague would and leaves code, tables and links on screen instead of reading them out.',
  },
  {
    icon: 'volume',
    title: 'Your choice of voice',
    text: 'Pick the voice provider in the admin panel, search its voices by name or language and listen to each one before choosing.',
  },
  {
    icon: 'bot',
    title: 'A face, if you want one',
    text: 'Upload a 3D head from the admin panel and it lip-syncs every answer. Without one, a cloud of light ripples with the voice.',
  },
]

export default function VoiceSection() {
  return (
    <Section id={SECTION_IDS.VOICE}>
      <div className="lp-voice">
        <div className="lp-voice__copy">
          <SectionHeading
            eyebrow="Voice mode"
            title={
              <>
                Ask out loud, <em>hear the answer</em>.
              </>
            }
            lead="When your hands are busy or the question is easier to say than to type, talk to Soporti like a teammate on a call."
          />
          <ul className="lp-voice__points">
            {POINTS.map((point, index) => (
              <li key={point.title} className="lp-voice__point lp-rise" style={staggerStyle(FIRST_POINT_INDEX + index)}>
                <span className="lp-icon-tile">
                  <Icon name={point.icon} size={ICON_SIZE} />
                </span>
                <span>
                  <strong>{point.title}</strong>
                  {point.text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <PreviewWindow className="lp-voice__window lp-rise" title="Voice mode" badge="Speaking" isDark>
          <VoiceCall />
        </PreviewWindow>
      </div>
    </Section>
  )
}

function VoiceCall() {
  return (
    <div className="lp-voice__call" style={staggerStyle(2)}>
      <div className="lp-voice__stage">
        <VoiceOrb phase="speaking" readLevel={readDemoSpeechLevel} />
        <div className="lp-voice__controls" aria-hidden="true">
          <span className="lp-voice__control">
            <Icon name="mic" size={CONTROL_ICON_SIZE} />
          </span>
          <span className="lp-voice__control lp-voice__control--main">
            <Icon name="square" size={CONTROL_ICON_SIZE} strokeWidth={0} />
          </span>
          <span className="lp-voice__control lp-voice__control--end">
            <Icon name="phone-off" size={CONTROL_ICON_SIZE} />
          </span>
        </div>
      </div>
      <div className="lp-voice__transcript">
        <p className="lp-voice__transcript-title">Transcript</p>
        <p className="lp-voice__question">{QUESTION}</p>
        <p className="lp-voice__answer">{ANSWER}</p>
      </div>
    </div>
  )
}
