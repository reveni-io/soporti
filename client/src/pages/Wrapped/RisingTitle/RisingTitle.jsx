import { Fragment } from 'react'
import './RisingTitle.css'

export default function RisingTitle({ text, startStep = 1, className = '' }) {
  const words = text.split(' ')

  return (
    <h2 className={`wrapped-card__title rising-title ${className}`}>
      {words.map((word, index) => (
        <Fragment key={`${word}-${index}`}>
          {index > 0 && ' '}
          <span className="rising-title__word wrapped-rise" style={{ '--wrapped-step': startStep + index }}>
            {word}
          </span>
        </Fragment>
      ))}
    </h2>
  )
}
