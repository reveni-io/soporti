import { PROFILE_OPTIONS } from '../../../../constants.js'
import SegmentedControl from '../SegmentedControl/SegmentedControl.jsx'
import './ProfileField.css'

const OPTIONS = PROFILE_OPTIONS.map(profile => ({ value: profile.id, label: profile.label, icon: profile.icon }))

export default function ProfileField({ profile, onChange }) {
  const selected = PROFILE_OPTIONS.find(option => option.id === profile) ?? PROFILE_OPTIONS[0]

  return (
    <div className="profile-field">
      <SegmentedControl label="Answer for" options={OPTIONS} value={selected.id} onChange={onChange} />
      <p className="profile-field__hint">{selected.hint}.</p>
    </div>
  )
}
