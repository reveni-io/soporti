import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import './BotPage.css'

const BACK_ICON_SIZE = 20

export default function BotPage({ title, backTo, backLabel, children }) {
  return (
    <section className="bot-page">
      <header className="bot-page__topbar">
        <Link className="page-back bot-page__back" to={backTo} aria-label={`Back to ${backLabel}`}>
          <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
          <span className="page-back__label">&larr; {backLabel}</span>
        </Link>
        <h1 className="bot-page__heading">{title}</h1>
      </header>

      <div className="bot-page__scroll">
        <div className="bot-page__body">{children}</div>
      </div>
    </section>
  )
}
