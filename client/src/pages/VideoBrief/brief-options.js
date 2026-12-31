import { VIDEO_FORMAT_NAMES } from '../../constants.js'

export const AUDIENCE_OPTIONS = [
  { value: 'customers', label: 'Customers' },
  { value: 'internal', label: 'Internal team' },
  { value: 'sales', label: 'Sales' },
  { value: 'developers', label: 'Developers' },
]

export const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
]

export const FORMAT_OPTIONS = Object.entries(VIDEO_FORMAT_NAMES).map(([value, name]) => ({ value, name }))

export const PACE_OPTIONS = [
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
]

export const PACE_HINTS = {
  relaxed: 'Text stays on screen long enough to read twice.',
  normal: 'Text stays long enough to read once, with time to spare.',
  fast: 'Quick cuts, for social posts.',
}

export const DEFAULT_BRIEF = {
  idea: '',
  repos: [],
  path: '',
  audience: 'customers',
  language: 'en',
  format: '16:9',
  durationSeconds: 30,
  pace: 'relaxed',
  voiceover: false,
}
