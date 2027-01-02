import { Link } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import './MissingNotice.css'

export default function MissingNotice({ title, text }) {
  return (
    <section className="card missing-notice">
      <h1 className="missing-notice__title">{title}</h1>
      <p className="missing-notice__text">{text}</p>
      <Link className="btn btn--secondary missing-notice__action" to={ROUTES.ADMIN_REVIEWS}>
        Back to PR reviews
      </Link>
    </section>
  )
}
