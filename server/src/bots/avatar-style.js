const SHAPES = [
  'circle',
  'squircle',
  'pebble',
  'pill',
  'egg',
  'drop',
  'triangle',
  'diamond',
  'hexagon',
  'star',
  'flower',
  'clover',
  'heart',
  'cloud',
  'ghost',
  'cat',
  'bear',
  'bunny',
]
const COLORS = [
  'cherry',
  'rose',
  'tangerine',
  'peach',
  'honey',
  'lime',
  'leaf',
  'mint',
  'teal',
  'sky',
  'cobalt',
  'grape',
  'lilac',
  'bubblegum',
  'milk',
  'ink',
]
const EYES = ['pill', 'oval', 'dot', 'tall', 'block', 'big']
const FINISHES = ['gloss', 'matte', 'pearl', 'glass', 'flat', 'line']
const MOODS = ['idle', 'happy', 'excited', 'laughing', 'love', 'confused', 'surprised', 'sleeping']

const TRAITS = [
  { key: 'shape', allowed: SHAPES },
  { key: 'color', allowed: COLORS },
  { key: 'eyes', allowed: EYES },
  { key: 'finish', allowed: FINISHES },
  { key: 'mood', allowed: MOODS },
]

export function parseAvatarStyle(input) {
  if (input === undefined || input === null) return { value: null }
  if (typeof input !== 'object' || Array.isArray(input)) return { error: 'The avatar style must be an object.' }

  const style = {}

  for (const { key, allowed } of TRAITS) {
    if (input[key] === undefined) continue
    if (!allowed.includes(input[key])) return { error: `The avatar ${key} must be one of: ${allowed.join(', ')}.` }

    style[key] = input[key]
  }

  return { value: style }
}
