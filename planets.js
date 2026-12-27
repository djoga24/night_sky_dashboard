let period = 'all'
all('[data-period]').forEach(
  (b) =>
    (b.onclick = () => {
      period = b.dataset.period
      planetMode = 'best'
      planetView()
    }),
)
let chosenPlanet = isPlanet() ? prefs.target : '',
  planetMode = 'best',
  planetCache,
  customTime
const equipment = {
  Saturn: 'Naked eye',
  Neptune: 'Telescope',
  Uranus: 'Binoculars',
}
const planetTips = {
  Neptune:
    'Use a telescope and a detailed finder chart to identify Neptune. A high score describes the conditions for observing with equipment.',
  Uranus:
    'Use binoculars or a telescope and a detailed finder chart. Uranus can look like a faint star, even when the sky is clear.',
  Moon: 'Use a clear horizon when the Moon is low. The lit edge of the Moon is a good place to look for crater shadows.',
  Mercury:
    'Mercury stays close to the Sun in the sky. Look for a small bright point in twilight above an unobstructed horizon.',
  Venus:
    'Venus often stands out as an especially bright white point in evening or morning twilight.',
  Mars: 'Look for a warm orange or reddish point. Its brightness varies considerably.',
  Jupiter:
    'Look for a bright, steady cream-coloured point. Binoculars can reveal its largest moons on clear nights.',
  Saturn: 'Look for a steady golden point. Its rings require a telescope.',
}
const windNames = [
  'north',
  'north-northeast',
  'northeast',
  'east-northeast',
  'east',
  'east-southeast',
  'southeast',
  'south-southeast',
  'south',
  'south-southwest',
  'southwest',
  'west-southwest',
  'west',
  'west-northwest',
  'northwest',
  'north-northwest',
]
function gauges(p, ok) {
  const az = Math.round(p.azimuth) % 360,
    alt = Math.round(p.altitude)
  const svg = (body) =>
    '<svg aria-hidden="true" viewBox="0 0 240 224" fill="none" stroke="#595d82" stroke-width="1.3">' +
    body +
    '</svg>'
  const label = (x, y, value, size = 14) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="#e2e0ff" text-anchor="middle" stroke="none" font-size="' +
    size +
    '" font-weight="700">' +
    value +
    '</text>'
  const line = (x, y, a, b, style = '') =>
    '<line x1="' +
    x +
    '" y1="' +
    y +
    '" x2="' +
    a +
    '" y2="' +
    b +
    '" ' +
    style +
    '/>'
  const turn = (a, x, y) => 'transform="rotate(' + a + ' ' + x + ' ' + y + ')"'
  const accent = 'stroke="#c8b9ff" stroke-width="3"'
  let dial = '<circle cx="120" cy="112" r="79" fill="#101326"/>'
  for (let a = 0; a < 360; a += 10)
    dial += line(120, 34, 120, a % 30 ? 39 : 44, turn(a, 120, 112))
  dial +=
    label(120, 23, 'N') +
    label(120, 214, 'S') +
    label(23, 117, 'W') +
    label(217, 117, 'E')
  if (ok)
    dial +=
      '<g ' +
      turn(p.azimuth, 120, 112) +
      '><path d="M120 43 L111 78 L120 73 L129 78 Z" stroke="none" fill="#c4afff"/></g>'
  $('#bearing').innerHTML =
    svg(dial + label(120, 120, ok ? az + '°' : '—', 24)) +
    '<small>True bearing</small>'
  let slope =
    line(35, 181, 210, 181) +
    line(35, 181, 35, 15) +
    '<path d="M35 35 A146 146 0 0 1 181 181" stroke-dasharray="3 5"/>'
  for (let a of [30, 60])
    slope += line(
      35,
      181,
      181,
      181,
      turn(-a, 35, 181) + ' stroke-opacity=".55"',
    )
  slope += label(64, 26, '90°') + label(207, 201, '0°')
  if (ok)
    slope +=
      '<g ' +
      turn(-p.altitude, 35, 181) +
      '>' +
      line(35, 181, 181, 181, accent) +
      '<circle cx="181" cy="181" r="7" fill="' +
      colors[p.name] +
      '" stroke="#fff"/></g>'
  $('#elevation').innerHTML =
    svg(slope + label(181, 51, ok ? alt + '°' : '—', 24)) +
    '<small>Above the horizon</small>'
}
function planetView() {
  all('[data-period]').forEach((b) =>
    b.setAttribute('aria-pressed', b.dataset.period === period),
  )
  if (planetCache?.hours !== hours) {
    planetCache = { hours, tracks: planetNight() }
    if (customTime == null || customTime < first || customTime > hours.at(-1).t)
      customTime = hours[index].t
  }
  const now = Date.now(),
    plans = guideBodies.map((name) => ({
      name,
      best: choosePlanetTime(planetCache.tracks[name], now, period),
    }))
  if (!chosenPlanet)
    chosenPlanet =
      plans
        .filter((x) => x.best && mainPlanets.includes(x.name))
        .sort((a, b) => planetRank(b.best) - planetRank(a.best))[0]?.name ||
      'Jupiter'
  const selectedBefore = document.activeElement?.dataset.planet
  $('#picks').innerHTML = plans
    .map(
      ({ name, best }) =>
        '<button data-planet="' +
        name +
        '" aria-pressed="' +
        (chosenPlanet === name) +
        '"><strong><i class="planet ' +
        name +
        '" style="--color:' +
        colors[name] +
        '"></i>' +
        name +
        '</strong><small>' +
        (best
          ? (best.cloud >= 80
              ? 'Cloudy · '
              : best.cloud == null
                ? 'Sky · '
                : 'Best · ') + timeLabel(best.t)
          : 'No window') +
        '</small><span>' +
        (best
          ? direction(best.azimuth) + ' · ' + Math.round(best.altitude) + '° up'
          : '—') +
        '</span></button>',
    )
    .join('')
  if (selectedBefore)
    $('#picks [data-planet="' + selectedBefore + '"]')?.focus({
      preventScroll: true,
    })
  all('[data-planet]').forEach(
    (b) =>
      (b.onclick = () => {
        chosenPlanet = b.dataset.planet
        planetView()
        $('#picks [aria-pressed=true]').scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
        })
      }),
  )
  const name = chosenPlanet,
    best = plans.find((x) => x.name === name).best
  const t =
    planetMode === 'now'
      ? now
      : planetMode === 'custom'
        ? customTime
        : (best?.t ?? hours[index].t)
  const p = planetPoint(name, t),
    missing = planetMode === 'best' && !best
  const tooDim = name === 'Moon' && p.light < 0.01
  const ok = !missing && p.altitude > 0 && p.sun <= sunLimit(name) && !tooDim
  const az = Math.round(p.azimuth) % 360,
    alt = Math.round(p.altitude)
  const when = dateText(t) + ' · ' + timeLabel(t)
  $('#which').textContent =
    name + (sunLimit(name) === -12 ? ' · ' + equipment[name] : '')
  $('#peak').setAttribute('aria-pressed', planetMode === 'best')
  $('#now').setAttribute('aria-pressed', planetMode === 'now')
  $('#custom').setAttribute('aria-pressed', planetMode === 'custom')
  const title = missing
    ? period === 'all'
      ? 'No suitable time left'
      : 'No window in this period'
    : p.altitude <= 0
      ? 'Below the horizon'
      : p.sun > sunLimit(name)
        ? 'Too bright for this guide'
        : tooDim
          ? 'Too close to new moon'
          : 'Face ' +
            windNames[Math.round(p.azimuth / 22.5) % 16] +
            ' (' +
            az +
            '°).<br>Look ' +
            alt +
            '° up.'
  const conditions =
    p.cloud == null
      ? 'Cloud forecast unavailable.'
      : p.cloud +
        '% cloud cover.' +
        (p.cloud >= 80
          ? ' Clouds may block the view.'
          : p.cloud >= 45
            ? ' Watch for gaps in the clouds.'
            : '')
  const message = missing
    ? period === 'all'
      ? 'No remaining time meets the viewing cutoffs. Check the seven-night forecast below.'
      : 'Try All night or choose another date.'
    : (ok
        ? p.altitude < 10
          ? 'Very low. Find an open horizon. '
          : 'About ' +
            (p.altitude / 10).toFixed(1) +
            ' fists above the horizon. '
        : best
          ? 'Try ' + dateText(best.t) + ' at ' + timeLabel(best.t) + '. '
          : '') + conditions
  const span =
    best && planetMode === 'best'
      ? viewingSpan(planetCache.tracks[name], best, now, period)
      : null
  const windowText = span
    ? '<div class="goodSpan">' +
      icon('clock-3') +
      'Clearer stretch · ' +
      timeLabel(span[0]) +
      ' – ' +
      timeLabel(span[1]) +
      '</div>'
    : ''
  $('#steps').innerHTML =
    '<div class="accent">' +
    esc(site.name) +
    ' · ' +
    (missing ? dateText(first) : when) +
    '</div><h3>' +
    title +
    '</h3><p>' +
    message +
    '</p>' +
    windowText
  gauges(p, ok)
  const track = planetCache.tracks[name]
  drawTrack(track, t, best, missing)
  targetWeek(name, now)
  $('#calEvent').disabled = !ok || missing || (planetMode !== 'now' && t < now)
  $('#calEvent').onclick = () => downloadPlan(p)
  $('#planetMap').disabled = missing || t < first || t > hours.at(-1).t
  const mapIndex = forecastIndex(t)
  $('#planetMap').onclick = () => {
    index = mapIndex
    location.hash = 'map'
  }
  $('#planetMap').textContent = missing
    ? 'Check cloud map'
    : 'Cloud map · ' + timeLabel(hours[mapIndex].t)
  if (t < first || t > hours.at(-1).t)
    $('#planetMap').textContent = 'Outside forecast hours'

  $('#minute').max = (hours.at(-1).t - first) / 60000
  $('#minute').value = Math.round((t - first) / 600000) * 10
  $('#minute').setAttribute(
    'aria-valuetext',
    clock(first + Number($('#minute').value) * 60000),
  )
  $('#planetStamp').textContent = missing ? 'Pick a time' : when
  $('#backTen').disabled = +$('#minute').value === 0
  $('#aheadTen').disabled = +$('#minute').value >= +$('#minute').max
  $('#tip').textContent = planetTips[name]
  $('#explain').textContent =
    'Times use ' +
    site.tz +
    '. Best time balances height, darkness and available cloud forecasts every 10 minutes from 4 PM to 8 AM. The target must be at least 5° up and the Sun at least ' +
    Math.abs(sunLimit(name)) +
    '° down. The Moon must be at least 1% lit. Clearer stretches show consecutive samples at least 10° up with at most 30% cloud cover. A cloudy time can still rank first. Without cloud data, times use sky position alone.'
}
function pickMinute(m) {
  planetMode = 'custom'
  customTime = first + clamp(m, 0, +$('#minute').max) * 60000
  index = nearestIndex(customTime)
  planetView()
}
$('#minute').oninput = (e) => pickMinute(+e.target.value)
$('#backTen').onclick = () => pickMinute(+$('#minute').value - 10)
$('#aheadTen').onclick = () => pickMinute(+$('#minute').value + 10)
$('#custom').onclick = () =>
  pickMinute(
    planetMode === 'best'
      ? +$('#minute').value
      : (hours[index].t - first) / 60000,
  )
$('#peak').onclick = () => {
  planetMode = 'best'
  planetView()
}
$('#now').onclick = () => {
  planetMode = 'now'
  buildNight(currentNight())
  render()
}
setInterval(() => {
  if (page === 'sky' && planetMode !== 'custom' && !document.hidden) {
    if (planetMode === 'now' && night !== currentNight()) {
      buildNight(currentNight())
      render()
    } else planetView()
  }
}, 60000)
