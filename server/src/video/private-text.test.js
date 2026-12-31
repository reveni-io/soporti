import { describe, it, expect } from 'vitest'
import { buildPrivateText, holdsPrivateText } from './private-text.js'

const SLOW_INPUT_BUDGET_MS = 1000

function video({ idea = 'A short tour', attachments = [], storyboard = { scenes: [] }, title = 'Tour' } = {}) {
  return { title, brief: { idea, attachments }, storyboard }
}

function privateTextOf(options = {}) {
  const { requests = [], data = null, ...rest } = options

  return buildPrivateText({ video: video(rest), requests, data })
}

function phrasesIn(options = {}) {
  return privateTextOf(options).phrases
}

describe('buildPrivateText', () => {
  it('takes every run of three words of the prose, lowercased and without punctuation', () => {
    const text = phrasesIn({ idea: 'Show how an agent, quickly, issues refunds.' })

    expect([...text]).toEqual([
      'show how an',
      'how an agent',
      'an agent quickly',
      'agent quickly issues',
      'quickly issues refunds',
    ])
  })

  it('takes a text of two words whole and leaves out a single word that opens it', () => {
    expect([...phrasesIn({ idea: 'Refunds', title: 'Checkout demo' })]).toEqual(['checkout demo'])
  })

  it('takes a single capitalized word inside a sentence, which a name usually is, but not the word that opens it', () => {
    const text = phrasesIn({ idea: 'Show how Contoso agents work. Then open the API docs', title: 'Demo' })

    expect(text.has('contoso')).toBe(true)
    expect(text.has('api')).toBe(true)
    expect(text.has('show')).toBe(false)
    expect(text.has('then')).toBe(false)
    expect(text.has('agents')).toBe(false)
  })

  it('also takes every pair of capitalized words of the prose, which names usually are', () => {
    const text = phrasesIn({ idea: 'Our partner Northwind Traders asked for it', title: 'Demo' })

    expect(text.has('northwind traders')).toBe(true)
    expect(text.has('our partner')).toBe(false)
  })

  it('reads the title, the idea, the attached documents, the storyboard and the change requests', () => {
    const text = phrasesIn({
      title: 'Tour of refunds',
      idea: 'Refund in one click',
      attachments: [
        { name: 'notes.pdf', text: 'Quarterly goals for support' },
        { name: 'shot.png', imageId: 'x' },
      ],
      storyboard: { scenes: [{ title: 'Opening scene here', caption: ['Two clicks only'] }] },
      requests: ['Make it faster please'],
    })

    for (const phrase of [
      'tour of refunds',
      'refund in one',
      'quarterly goals for',
      'opening scene here',
      'two clicks only',
      'make it faster',
    ]) {
      expect(text.has(phrase)).toBe(true)
    }
  })

  it('reads the names of the attached files as prose', () => {
    const attachments = [{ name: 'acme-pricing_2025.pdf', text: 'Plans and prices' }, { name: 'contoso logo.png' }]

    const text = privateTextOf({ attachments })

    expect(text.phrases.has('acme pricing 2025')).toBe(true)
    expect(text.phrases.has('contoso logo png')).toBe(true)
    expect(holdsPrivateText("R.setText(n, 'Acme Pricing 2025')", text)).toBe(true)
  })

  it('leaves out the source files the storyboard names', () => {
    const storyboard = { scenes: [{ title: 'Hi', sources: [{ repo: 'acme/shop', path: 'src/order/page/view' }] }] }

    expect([...phrasesIn({ storyboard })].some(phrase => phrase.includes('order'))).toBe(false)
  })

  it('reads escaped quotes inside a string literal of the data and skips a string left open at the end of its line', () => {
    const text = phrasesIn({ data: `R.DATA = { a: 'Contoso\\'s', b: "open\n c: 'Fabrikam' }` })

    expect(text.has('contoso s')).toBe(true)
    expect(text.has('fabrikam')).toBe(true)
    expect(text.has('open')).toBe(false)
  })

  it('takes a capitalized word that opens a sentence as a name, as written, unless the prose also uses it in lowercase', () => {
    const { names } = privateTextOf({
      idea: 'Contoso helps support agents. Show how to show a refund',
      title: 'Demo',
      storyboard: { scenes: [{ caption: 'Agents love it' }] },
    })

    expect([...names]).toEqual(['Demo', 'Contoso'])
  })

  it('skips the comments of the data, so a quote inside one opens no string', () => {
    const data = "// the user's ` list\n/* don't ` */\nR.DATA = { line: `Refunds in two clicks`, name: 'Fabrikam' }"

    const text = phrasesIn({ data })

    expect(text.has('refunds in two')).toBe(true)
    expect(text.has('fabrikam')).toBe(true)
    expect(text.has('list')).toBe(false)
  })

  it('reads the strings after a // that a regular expression of the data holds', () => {
    const text = privateTextOf({ data: "const re = /\\/\\//; const name = 'Lucía Gómez'" })

    expect(text.phrases.has('lucía gómez')).toBe(true)
    expect(text.isDataReadable).toBe(true)
  })

  it('skips the regular expressions of the data, so a quote inside one opens no string, and still reads a division', () => {
    const regexes = privateTextOf({ data: "const re = /'/; const a = 'Lucía'; const b = /[/']/" })
    const division = privateTextOf({ data: "const x = a / b; const n = 'Fabrikam'; const y = c / d" })

    expect(regexes.phrases.has('lucía')).toBe(true)
    expect(regexes.isDataReadable).toBe(true)
    expect(division.phrases.has('fabrikam')).toBe(true)
    expect(division.isDataReadable).toBe(true)
  })

  it('reads a regular expression after a keyword such as return, and a division after a name ending like one', () => {
    const data =
      "function isQuoted(s) {\n  return /'/.test(s)\n}\nR.DATA = { name: 'Lucía Gómez', ratio: total / 2, of: 'Northwind' }"

    const text = privateTextOf({ data })

    expect(text.phrases.has('lucía gómez')).toBe(true)
    expect(text.phrases.has('northwind')).toBe(true)
    expect(text.isDataReadable).toBe(true)
  })

  it('calls the data unreadable when a string of its code never closes, and readable when only a comment holds a stray quote', () => {
    const strayInCode = privateTextOf({ data: "R.DATA = { name: `Lucía Gómez, team: 'Support' }" })
    const strayInComment = privateTextOf({ data: "// the user's ` list\nR.DATA = { name: 'Fabrikam' }" })

    expect(strayInCode.isDataReadable).toBe(false)
    expect(strayInComment.isDataReadable).toBe(true)
    expect(privateTextOf({ data: '' }).isDataReadable).toBe(true)
  })

  it('still reads every string of the data after a backtick that never closes', () => {
    const text = phrasesIn({ data: '// one ` too many\nR.DATA = { a: \'Contoso\', b: "Fabrikam" }' })

    expect(text.has('contoso')).toBe(true)
    expect(text.has('fabrikam')).toBe(true)
  })

  it('takes the string literals of the data, a distinctive single word included', () => {
    const data = `R.DATA = { name: "Lucía", full: 'Lucía Gómez', line: \`Refunds in two clicks\`, short: 'ok', hex: '#ff5a00', n: '42' }`

    const text = phrasesIn({ data })

    expect(text.has('lucía')).toBe(true)
    expect(text.has('lucía gómez')).toBe(true)
    expect(text.has('refunds in two')).toBe(true)
    expect(text.has('in two clicks')).toBe(true)
    expect(text.has('ok')).toBe(false)
    expect(text.has('ff5a00')).toBe(false)
    expect(text.has('42')).toBe(false)
  })
})

describe('holdsPrivateText', () => {
  const text = privateTextOf({
    idea: 'Issue a refund',
    data: `R.DATA = { customer: 'Lucía Gómez', status: 'Pending' }`,
  })

  it('finds a private phrase whatever the case and the punctuation around it', () => {
    expect(holdsPrivateText("R.setText(node,'ISSUE A REFUND')", text)).toBe(true)
    expect(holdsPrivateText('label:"lucía\ngómez"', text)).toBe(true)
    expect(holdsPrivateText("if (row.status === 'pending') return", text)).toBe(true)
  })

  it('does not take identifiers glued with dashes or underscores for words', () => {
    expect(holdsPrivateText('.btn--issue-a-refund { color: var(--status_pending) }', text)).toBe(false)
  })

  it('finds nothing in text that shares no phrase with the private text', () => {
    expect(holdsPrivateText('R.el("button", "btn", parent)', text)).toBe(false)
    expect(holdsPrivateText('', text)).toBe(false)
  })

  it('finds a private phrase spaced out or split into short strings, but not a part of one', () => {
    const text = privateTextOf({
      attachments: [{ name: 'notes.pdf', text: 'Our partner Northwind Traders asked for faster refunds' }],
    })

    expect(holdsPrivateText("R.setText(n, 'Our part' + 'ner North' + 'wind Tra' + 'ders')", text)).toBe(true)
    expect(holdsPrivateText("const s = 'o u r  p a r t n e r  n o r t h w i n d'", text)).toBe(true)
    expect(holdsPrivateText('[`faster`, `re`, `funds`].join("")', text)).toBe(false)
  })

  it('does not take a phrase written as one identifier for spaced-out or split text', () => {
    const text = privateTextOf({ storyboard: { scenes: [{ visual: 'Click the save button' }] } })

    expect(holdsPrivateText('const theSaveButton = 1', text)).toBe(false)
    expect(holdsPrivateText('const the_save_button = 1', text)).toBe(false)
    expect(holdsPrivateText("R.setText(n, 'the sa' + 've button')", text)).toBe(true)
  })

  it('finds a name that opens a sentence only as it is written', () => {
    const text = privateTextOf({ idea: 'Contoso helps agents', title: 'Demo' })

    expect(holdsPrivateText("R.setText(n, 'Contoso')", text)).toBe(true)
    expect(holdsPrivateText('.contoso-badge { color: red }', text)).toBe(false)
  })
})

describe('reading text made to be slow', () => {
  it('reads long runs of dashes and underscores and long unclosed strings in well under a second', () => {
    const glued = `a${'-'.repeat(500_000)}b ${'_'.repeat(500_000)}`
    const unclosed = `'${'"'.repeat(200_000)}\n"${"'".repeat(200_000)}\n${'(/['.repeat(100_000)}\n\`${'x'.repeat(200_000)}`
    const start = performance.now()

    const text = buildPrivateText({ video: video(), requests: [], data: unclosed })
    const holds = holdsPrivateText(glued, text)

    expect(performance.now() - start).toBeLessThan(SLOW_INPUT_BUDGET_MS)
    expect(holds).toBe(false)
  })

  it('reads a data file full of escaped quotes that never close in well under a second', () => {
    const data = `${"\\'".repeat(300_000)}\n${'\\"'.repeat(300_000)}\n\`${'\\`'.repeat(300_000)}`
    const start = performance.now()

    const text = buildPrivateText({ video: video(), requests: [], data })

    expect(performance.now() - start).toBeLessThan(SLOW_INPUT_BUDGET_MS)
    expect(text.phrases.size).toBeGreaterThan(0)
  })
})
