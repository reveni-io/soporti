const IMAGE_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_IMAGE_ID = '22222222-2222-4222-8222-222222222222'

export const briefFixture = {
  idea: 'Share a report in one click',
  repos: ['acme/shop', 'acme/ui'],
  path: null,
  audience: 'customers',
  language: 'en',
  format: '16:9',
  durationSeconds: 30,
  pace: 'relaxed',
  attachments: [
    { name: 'logo.png', imageId: IMAGE_ID },
    { name: 'spec.pdf', text: 'Reports are shared at once.' },
  ],
  voiceover: false,
}

export const silentStoryboardFixture = { scenes: [{ id: 'a1', title: 'Hook' }] }
export const scriptedStoryboardFixture = { scenes: [{ id: 'a1', title: 'Hook', narration: 'Share it in one click.' }] }

export const briefChangeCasesFixture = [
  { name: 'nothing', edit: {}, changes: [], redraft: false },
  { name: 'the idea', edit: { idea: 'Export a report' }, changes: ['idea'], redraft: true },
  { name: 'the length', edit: { durationSeconds: 60 }, changes: ['durationSeconds'], redraft: true },
  { name: 'the audience', edit: { audience: 'sales' }, changes: ['audience'], redraft: true },
  { name: 'the language', edit: { language: 'es' }, changes: ['language'], redraft: true },
  { name: 'the format', edit: { format: '9:16' }, changes: ['format'], redraft: true },
  { name: 'an added repo', edit: { repos: ['acme/shop', 'acme/ui', 'acme/api'] }, changes: ['repos'], redraft: true },
  { name: 'a removed repo', edit: { repos: ['acme/shop'] }, changes: ['repos'], redraft: true },
  { name: 'the order of the repos only', edit: { repos: ['acme/ui', 'acme/shop'] }, changes: [], redraft: false },
  { name: 'the folder', edit: { path: 'apps/web' }, changes: ['path'], redraft: true },
  {
    name: 'an added attachment',
    edit: { attachments: [...briefFixture.attachments, { name: 'b.png', imageId: OTHER_IMAGE_ID }] },
    changes: ['attachments'],
    redraft: true,
  },
  {
    name: 'a removed attachment',
    edit: { attachments: [briefFixture.attachments[0]] },
    changes: ['attachments'],
    redraft: true,
  },
  {
    name: 'the order of the attachments only',
    edit: { attachments: [...briefFixture.attachments].reverse() },
    changes: [],
    redraft: false,
  },
  { name: 'the pace', edit: { pace: 'fast' }, changes: ['pace'], redraft: false },
  {
    name: 'the voiceover turned off',
    base: { voiceover: true },
    edit: { voiceover: false },
    storyboard: scriptedStoryboardFixture,
    changes: ['voiceover'],
    redraft: false,
  },
  {
    name: 'the voiceover turned on with a script',
    edit: { voiceover: true },
    storyboard: scriptedStoryboardFixture,
    changes: ['voiceover'],
    redraft: false,
  },
  {
    name: 'the voiceover turned on without a script',
    edit: { voiceover: true },
    changes: ['voiceover'],
    redraft: true,
  },
  {
    name: 'the voiceover turned on with blank scripts',
    edit: { voiceover: true },
    storyboard: { scenes: [{ narration: '  ' }] },
    changes: ['voiceover'],
    redraft: true,
  },
  {
    name: 'the voiceover turned on before any storyboard',
    edit: { voiceover: true },
    storyboard: null,
    changes: ['voiceover'],
    redraft: true,
  },
  {
    name: 'the pace and the audience',
    edit: { pace: 'fast', audience: 'sales' },
    changes: ['audience', 'pace'],
    redraft: true,
  },
]
