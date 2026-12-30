import { describe, it, expect } from 'vitest'
import { findEmbeddedAssets } from './embedded-assets.js'

const KB = 1024
const BODY_BYTES = 120
const PIECE_RE = /.{1,20}/g

function encode(header) {
  return Buffer.concat([Buffer.from(header, 'latin1'), Buffer.alloc(BODY_BYTES, 7)]).toString('base64')
}

function riff(format) {
  return encode(`RIFF\x10\x27\x00\x00${format}`)
}

const PNG = encode('\x89PNG\r\n\x1a\n')
const SVG = encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">')
const WOFF2 = encode('wOF2\x00\x01\x00\x00')

describe('findEmbeddedAssets', () => {
  it.each([
    ['a PNG', `data:image/png;base64,${PNG}`],
    ['an SVG', `data:image/svg+xml;charset=utf-8;base64,${SVG}`],
    ['an upper-case JPEG', `DATA:IMAGE/JPEG;BASE64,${encode('\xff\xd8\xff\xe0')}`],
    ['a WOFF2 font', `data:font/woff2;base64,${WOFF2}`],
    ['a legacy font type', 'data:application/x-font-ttf;base64,AAEAAAAOAIAAAwBgT1MvMg'],
    ['an application font type', 'data:application/font-woff;base64,d09GRgABAAAAA'],
    ['an EOT font', 'data:application/vnd.ms-fontobject;base64,dGVzdA=='],
    ['an octet stream', `data:application/octet-stream;base64,${WOFF2}`],
    ['a prefix waiting for its payload', 'data:image/png;base64,'],
  ])('finds %s written as a base64 data URI', (_label, uri) => {
    const [found] = findEmbeddedAssets(`background: url("${uri}") no-repeat`)

    expect(found).toBe(uri)
  })

  it.each([
    ['PNG', PNG],
    ['JPEG', encode('\xff\xd8\xff\xe0\x00\x10JFIF')],
    ['GIF', encode('GIF89a\x01\x00\x01\x00')],
    ['WebP', riff('WEBPVP8 ')],
    ['WOFF', encode('wOFF\x00\x01\x00\x00')],
    ['WOFF2', WOFF2],
    ['TrueType', encode('\x00\x01\x00\x00\x00\x0e\x00\x80')],
    ['OpenType', encode('OTTO\x00\x0b\x00\x80')],
    ['SVG', SVG],
    ['XML-declared SVG', encode('<?xml version="1.0"?><svg>')],
    ['BMP', encode('BM\x36\x00\x00\x00\x00\x00\x00\x00')],
    ['ICO', encode('\x00\x00\x01\x00\x01\x00\x10\x10')],
    ['little-endian TIFF', encode('II*\x00\x08\x00\x00\x00')],
    ['big-endian TIFF', encode('MM\x00*\x00\x00\x00\x08')],
    ['AVIF', encode('\x00\x00\x00\x20ftypavif\x00\x00\x00\x00')],
  ])('finds the base64 of a %s file kept apart from its data URI', (_label, payload) => {
    const text = `const LOGO = '${payload}'\nimg.src = R.DATA.prefix + LOGO`

    expect(findEmbeddedAssets(text)).toEqual([payload])
  })

  it('finds a payload split into strings shorter than a run it would flag', () => {
    const pieces = PNG.match(PIECE_RE)
    const concatenated = `const LOGO = '${pieces.join("' +\n  '")}'`
    const listed = `const LOGO = ["${pieces.join('", "')}"].join('')`
    const mixedQuotes = `const LOGO = '${pieces[0]}' + "${pieces.slice(1).join('')}"`

    expect(findEmbeddedAssets(concatenated)).toEqual([PNG])
    expect(findEmbeddedAssets(listed)).toEqual([PNG])
    expect(findEmbeddedAssets(mixedQuotes)).toEqual([PNG])
  })

  it('finds a data URI whose prefix is split into strings', () => {
    expect(findEmbeddedAssets("img.src = 'data:image/' + 'png;base64,' + LOGO")).toEqual(['data:image/png;base64,'])
  })

  it.each([
    [
      'an inline SVG cursor',
      `const CURSOR = '<svg viewBox="0 0 24 24"><path d="M4 2l16 10-7 1-4 7z" fill="#111"/></svg>'`,
    ],
    [
      'an SVG data URI in UTF-8',
      `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'><path d='M0 0h24v24H0z'/></svg>")`,
    ],
    [
      'a percent-encoded SVG data URI',
      `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E")`,
    ],
    ['a long SVG path', `<path d="${'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10A10 10 0 0 0 22 12'.repeat(20)}"/>`],
    ['base64 text that is not a file', `const GREETING = 'data:text/plain;base64,aGVsbG8gd29ybGQ='`],
    ['a sound wave', `const WAVE = '${riff('WAVEfmt ')}'`],
    [
      'a signature inside a longer word or path',
      `fetch('/media/9j/${'abcdefgh'.repeat(8)}') // xAAEAAA${'Q'.repeat(60)}`,
    ],
    ['a signature followed by a short run', "const ID = 'iVBORw0KGgoAAAANSU'"],
    ['plain copy', 'Reports go out at once: the data: field shows PHN2Zy and /9j/ in the docs.'],
    [
      'joined strings that are not a file',
      "font-family: 'Inter', 'Helvetica', sans-serif; const ID = 'iVBORw0KGgo' + id",
    ],
  ])('allows %s', (_label, text) => {
    expect(findEmbeddedAssets(text)).toEqual([])
  })

  it('reads a 400 KB file quickly even when it is built to slow a regular expression down', () => {
    const texts = [
      `data:image/png${';x'.repeat(20)}`.repeat(10_000),
      `data:image/png${';x'.repeat(200 * KB)}`,
      `iVBORw0KGgo${'A'.repeat(20)}-`.repeat(12_000),
      `'${' +'.repeat(100)}`.repeat(2000),
      'A'.repeat(400 * KB),
    ]
    const started = performance.now()

    for (const text of texts) expect(findEmbeddedAssets(text)).toEqual([])
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
