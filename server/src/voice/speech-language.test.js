import { describe, it, expect } from 'vitest'
import { detectLanguage } from './speech-language.js'

describe('detectLanguage', () => {
  it('recognises an answer in Spanish', () => {
    expect(detectLanguage('El pedido ya está en camino y llegará el martes.')).toBe('es')
  })

  it('recognises an answer in English', () => {
    expect(detectLanguage('The order is on its way and should arrive by Tuesday.')).toBe('en')
  })

  it('recognises a short Spanish opening', () => {
    expect(detectLanguage('Hola, sí.')).toBe('es')
  })

  it('recognises a short English opening', () => {
    expect(detectLanguage('Yes, thanks.')).toBe('en')
  })

  it('counts the punctuation and letters only Spanish uses', () => {
    expect(detectLanguage('¿Mañana?')).toBe('es')
  })

  it('reads a curly apostrophe like a straight one', () => {
    expect(detectLanguage('I’m on it.')).toBe('en')
  })

  it('goes with the language most of the words are in when both appear', () => {
    expect(detectLanguage('The checkout del pedido is fine and the deploy worked.')).toBe('en')
  })

  it('says nothing when the text does not tell', () => {
    expect(detectLanguage('Checkout 2.4.1')).toBeNull()
  })

  it('says nothing for an empty text', () => {
    expect(detectLanguage('')).toBeNull()
  })

  it('recognises Spanish made only of everyday function words', () => {
    expect(detectLanguage('Lo revisamos con calma, te digo algo en un rato.')).toBe('es')
  })

  it('reads a short Spanish opening as Spanish even though its words look English', () => {
    expect(detectLanguage('Me parece bien.')).toBe('es')
    expect(detectLanguage('Me alegro.')).toBe('es')
  })

  it('recognises a short English request made only of everyday words', () => {
    expect(detectLanguage('Give me a moment.')).toBe('en')
  })

  it('does not mistake French for Spanish, leaving it to the voice', () => {
    expect(detectLanguage('La commande est en route.')).toBeNull()
  })

  it('does not mistake Portuguese for Spanish, leaving it to the voice', () => {
    expect(detectLanguage('O pedido está a caminho.')).toBeNull()
  })

  it('leaves any other language to the voice', () => {
    expect(detectLanguage('Die Bestellung ist unterwegs.')).toBeNull()
  })

  it('says nothing when two languages score the same', () => {
    expect(detectLanguage('con the')).toBeNull()
  })
})
