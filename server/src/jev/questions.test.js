import { describe, it, expect } from 'vitest'
import { buildJevQuestions, readJevAnswers } from './questions.js'

const QUESTION = {
  id: 'q1',
  text: 'Is the customer asking for something unusual?',
  answers: [
    { label: 'No', flag: false },
    { label: 'Yes', flag: true },
  ],
}
const TONE = {
  id: 'q2',
  text: 'What tone does the reply have?',
  answers: [
    { label: 'Friendly', flag: false },
    { label: 'Neutral', flag: false },
    { label: 'Rude', flag: true },
  ],
}

describe('buildJevQuestions', () => {
  it('asks every question as a choice between its answers, keyed by its id', () => {
    expect(buildJevQuestions([QUESTION, TONE])).toEqual({
      q1: {
        type: 'choice',
        instructions: { question: 'Is the customer asking for something unusual?' },
        criteria: { No: null, Yes: null },
      },
      q2: {
        type: 'choice',
        instructions: { question: 'What tone does the reply have?' },
        criteria: { Friendly: null, Neutral: null, Rude: null },
      },
    })
  })
})

describe('readJevAnswers', () => {
  it('reads the chosen answer, its confidence and whether it warns', () => {
    const [row] = readJevAnswers([QUESTION], { q1: { type: 'choice', choice: 'Yes', confidence: 0.94 } }, 0.75)

    expect(row).toEqual({
      questionId: 'q1',
      question: 'Is the customer asking for something unusual?',
      answer: 'Yes',
      confidence: 0.94,
      flagged: true,
      unsure: false,
    })
  })

  it('lets a question warn on any of its own answers', () => {
    const [row] = readJevAnswers([TONE], { q2: { type: 'choice', choice: 'Rude', confidence: 0.9 } }, 0.75)

    expect(row).toMatchObject({ answer: 'Rude', flagged: true, unsure: false })
  })

  it('marks an answer below the min confidence as unsure', () => {
    const [row] = readJevAnswers([QUESTION], { q1: { type: 'choice', choice: 'No', confidence: 0.64 } }, 0.75)

    expect(row).toMatchObject({ answer: 'No', flagged: false, unsure: true })
  })

  it('never marks an answer as unsure for its confidence when the set has no min confidence', () => {
    const [row] = readJevAnswers([QUESTION], { q1: { type: 'choice', choice: 'No', confidence: 0.2 } }, null)

    expect(row).toMatchObject({ answer: 'No', confidence: 0.2, flagged: false, unsure: false })
  })

  it('treats a missing or malformed answer as unsure, with or without a min confidence', () => {
    const answers = { q2: { type: 'choice', choice: 3, confidence: 'high' } }

    for (const minConfidence of [0, null]) {
      const rows = readJevAnswers([QUESTION, TONE], answers, minConfidence)

      expect(rows.map(({ answer, confidence, flagged, unsure }) => ({ answer, confidence, flagged, unsure }))).toEqual([
        { answer: null, confidence: 0, flagged: false, unsure: true },
        { answer: null, confidence: 0, flagged: false, unsure: true },
      ])
    }
  })
})
