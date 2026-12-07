import { useState } from 'react'
import './PeoplePicker.css'

function matchesPerson(person, query) {
  return [person.name, person.email].some(value => value?.toLowerCase().includes(query))
}

export default function PeoplePicker({ people, selectedIds, onToggle }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visiblePeople = query ? people.filter(person => matchesPerson(person, query)) : people

  return (
    <div className="people-picker">
      <input
        type="search"
        className="input people-picker__search"
        placeholder="Search people…"
        aria-label="Search people"
        value={search}
        onChange={event => setSearch(event.target.value)}
      />
      <PeopleList people={visiblePeople} selectedIds={selectedIds} onToggle={onToggle} />
    </div>
  )
}

function PeopleList({ people, selectedIds, onToggle }) {
  if (people.length === 0) return <p className="people-picker__empty">No people match.</p>

  return (
    <ul className="people-picker__list" aria-label="People">
      {people.map(person => (
        <li key={person.id}>
          <label className="people-picker__row">
            <input
              type="checkbox"
              checked={selectedIds.includes(person.id)}
              onChange={() => onToggle(person.id)}
            />
            <span className="people-picker__person">
              <span className="people-picker__name">{person.name}</span>
              {person.email !== person.name && <span className="people-picker__email">{person.email}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}
