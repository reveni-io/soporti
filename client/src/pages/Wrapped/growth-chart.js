const COORDINATE_DECIMALS = 1
const PERCENT = 100

function round(value) {
  return Number(value.toFixed(COORDINATE_DECIMALS))
}

function toPoint(week, scale) {
  const elapsed = Date.parse(week.week) - scale.firstTime
  const x = scale.inset + (elapsed / scale.span) * scale.innerWidth
  const y = scale.height - scale.inset - (week.runs / scale.maxRuns) * scale.innerHeight

  return {
    week: week.week,
    runs: week.runs,
    isRecord: week.runs === scale.maxRuns,
    x: round(x),
    y: round(y),
    left: round((x / scale.width) * PERCENT),
    top: round((y / scale.height) * PERCENT),
  }
}

export function buildGrowthChart(weeks, { width, height, inset }) {
  const firstTime = Date.parse(weeks[0].week)
  const scale = {
    firstTime,
    span: Math.max(1, Date.parse(weeks.at(-1).week) - firstTime),
    maxRuns: Math.max(...weeks.map(week => week.runs)),
    inset,
    width,
    height,
    innerWidth: width - inset * 2,
    innerHeight: height - inset * 2,
  }

  const points = weeks.map(week => toPoint(week, scale))
  const line = points.map(point => `${point.x},${point.y}`).join(' ')
  const area = `M${points[0].x},${height} L${line.replaceAll(' ', ' L')} L${points.at(-1).x},${height} Z`

  return { points, line, area }
}
