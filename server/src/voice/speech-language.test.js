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

  it('says nothing for a language it does not know', () => {
    expect(detectLanguage('Die Bestellung ist unterwegs.')).toBeNull()
  })
})
