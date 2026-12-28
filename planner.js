// The finder and cloud map share an observing night. All exports use UTC.
function drawTrack(track, t, best, missing) {
  const box = $('#trajectory'),
    w = box.clientWidth
  if (!w) return
  const narrow = w < 600,
    left = 36,
    right = w - 12,
    bottom = 112,
    top = 12
  const x = (v) =>
    left + ((right - left) * (v - first)) / (track.at(-1).t - first)
  const y = (a) => bottom - clamp(a / 90) * (bottom - top)
  const line = (x1, y1, x2, y2, tone, dash = '') =>
    '<line x1="' +
    x1 +
    '" y1="' +
    y1 +
    '" x2="' +
    x2 +
    '" y2="' +
    y2 +
    '" stroke="' +
    tone +
    '" stroke-dasharray="' +
    dash +
    '"/>'
  const label = (x, y, txt, align = 'middle') =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="#b6bdd6" font-size="12" text-anchor="' +
    align +
    '">' +
    txt +
    '</text>'
  const above = track.filter((v) => v.altitude > 0 && v.sun <= sunLimit(v.name))
  const highest = above.sort((a, b) => b.altitude - a.altitude)[0]
  $('#trackTitle').textContent = track[0].name + ' through the night'
  $('#trackInfo').textContent = highest
    ? 'Highest in darkness · ' +
      Math.round(highest.altitude) +
      '° at ' +
      timeLabel(highest.t)
    : 'No time above the horizon in darkness'
  let content =
    '<defs><linearGradient id="skyfill" x2="0" y2="1"><stop stop-color="#aa90ff" stop-opacity=".48"/><stop offset="1" stop-color="#aa90ff" stop-opacity=".04"/></linearGradient></defs>'
  for (const a of [0, 30, 60, 90])
    content +=
      label(left - 8, y(a) + 4, a + '°', 'end') +
      line(left, y(a), right, y(a), '#343950', '3 4')
  for (let i = 0; i < track.length - 1; i++) {
    const h = track[i],
      dx = x(track[i + 1].t) - x(h.t)
    if (h.sun > sunLimit(h.name))
      content +=
        '<rect x="' +
        x(h.t) +
        '" y="' +
        top +
        '" width="' +
        dx +
        '" height="100" fill="#f7b463" opacity=".12"/>'
  }
  const d = track
    .map((p, i) => (i ? 'L' : 'M') + x(p.t) + ' ' + y(p.altitude))
    .join('')
  content += '<path d="' + d + 'V112H36Z" fill="url(#skyfill)"/>'
  let segments = ''
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i],
      b = track[i + 1]
    if (a.altitude <= 0 && b.altitude <= 0) continue
    segments +=
      'M' + x(a.t) + ' ' + y(a.altitude) + 'L' + x(b.t) + ' ' + y(b.altitude)
  }
  content +=
    '<path d="' +
    segments +
    '" stroke="#c4afff" stroke-width="2.6" fill="none"/>'
  hours.forEach((h, i) => {
    const unit = (right - left) / (hours.length - 1)
    const centre = x(h.t)
    const start = Math.max(left, centre - unit / 2),
      end = Math.min(right, centre + unit / 2)
    content +=
      '<rect rx="2" x="' +
      start +
      '" y="121" width="' +
      Math.max(1, end - start - 2) +
      '" height="10" fill="' +
      (h.cloud == null ? '#393a47' : cloudColour(h.cloud)) +
      '"/>'
    if (
      i === 0 ||
      i === hours.length - 1 ||
      (i % (narrow ? 4 : 2) === 0 && i < hours.length - (narrow ? 3 : 2))
    )
      content += label(
        x(h.t),
        150,
        prefs.military
          ? clock(h.t)
          : clock(h.t).replace(':00', '').replace(' ', ''),
        i === 0 ? 'start' : i === hours.length - 1 ? 'end' : 'middle',
      )
  })
  if (best)
    content +=
      '<circle cx="' +
      x(best.t) +
      '" cy="' +
      y(best.altitude) +
      '" r="5" stroke="#91efcb" stroke-width="2" fill="#1c3642"/>'
  if (!missing && t >= first && t <= track.at(-1).t) {
    const p = track[Math.round((t - first) / 600000)]
    content +=
      line(x(t), 6, x(t), 134, '#fafbff', '4 3') +
      '<circle cx="' +
      x(t) +
      '" cy="' +
      y(p.altitude) +
      '" r="4" fill="#fff"/>'
  }
  box.innerHTML =
    '<svg aria-hidden="true" width="100%" height="158">' +
    content +
    '</svg><div class="trackLegend"><span>Altitude</span><span>Daylight &amp; twilight</span><span>Best time</span><span>Clouds · clear to overcast</span></div>'
  box.onclick = (e) => {
    const r = box.getBoundingClientRect()
    if (e.clientY - r.top > 158) return
    pickMinute(
      10 *
        Math.round(
          (track.length - 1) *
            clamp((e.clientX - r.left - left) / (right - left)),
        ),
    )
  }
}
function cloudColour(v) {
  const f = clamp(v / 100) * 4,
    i = Math.min(3, Math.floor(f))
  const palette = [
    [12, 35, 66],
    [17, 118, 136],
    [56, 197, 203],
    [170, 169, 251],
    [252, 246, 255],
  ]
  return (
    'rgb(' +
    palette[i]
      .map((n, j) => Math.round(n + (palette[i + 1][j] - n) * (f - i)))
      .join(',') +
    ')'
  )
}
function downloadPlan(p) {
  const url = URL.createObjectURL(
    new Blob([calendarText(p, site.name)], {
      type: 'text/calendar;charset=utf-8',
    }),
  )
  const a = document.createElement('a')
  a.download = 'Night-Sky-' + p.name + '.ics'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
all('[data-target]').forEach(
  (b) =>
    (b.onclick = () => {
      prefs.target = b.dataset.target
      if (isPlanet()) {
        chosenPlanet = prefs.target
        planetMode = 'best'
        period = 'all'
      }
      save('prefs', prefs)
      buildNight(night, true)
      render()
    }),
)
$('#mapHour').onclick = () => {
  const key = $('#metric').value
  mapBand = cloudFields[key] ? key : 'cloud'
  if (location.hash === '#map') mapPage()
  else location.hash = 'map'
}
window.addEventListener('resize', () => {
  if (page === 'sky') planetView()
})
let lastTick = Date.now()
function tick() {
  if (document.hidden || !hours.length) return
  const day = currentNight(),
    now = Date.now()
  if (night < day || night > day + 6 * DAY) {
    planetMode = 'best'
    buildNight(day)
    render()
  }
  if (!busy && now - lastTick >= 1800000) {
    lastTick = now
    refresh(true)
    return
  }
  if (page === 'overview') {
    const focused = document.activeElement
    if (!dialog.open && !focused?.closest('#plot,#week,#bodies')) {
      outlook(hours[index])
      week()
    }
  }
  if (page === 'map' && activeGrid && now - activeGrid.loaded > 1800000)
    updateClouds()
}
document.addEventListener('visibilitychange', tick)
setInterval(tick, 60000)

const placeKey = (p) => p.lat.toFixed(4) + ',' + p.lon.toFixed(4)
let savedPlaces = read('bookmarks', [])
function isSaved(p) {
  return savedPlaces.some((s) => placeKey(s) === placeKey(p))
}
function togglePlace(p) {
  savedPlaces = isSaved(p)
    ? savedPlaces.filter((s) => placeKey(s) !== placeKey(p))
    : [p, ...savedPlaces]
  save('bookmarks', savedPlaces)
  if (page === 'map' || (page === 'overview' && !$('#overviewCompare').hidden))
    comparePlaces(hours[index])
}
function nearbyName(pt) {
  let km = 65,
    name = '',
    origin
  for (const [label, lat, lon] of cities) {
    if (Math.abs(pt.lat - lat) > 0.6) continue
    const dist = pt.distanceTo([lat, lon]) / 1000
    if (dist < km) {
      km = dist
      name = label
      origin = { lat, lon }
    }
  }
  if (!name) return ''
  return km < 3
    ? name
    : Math.round(km * (prefs.imperial ? 0.621371 : 1)) +
        (prefs.imperial ? ' mi' : ' km') +
        ' ' +
        direction(bearingBetween(origin, { lat: pt.lat, lon: pt.lng })) +
        ' of ' +
        name
}
let comparison = null
$('#compareHour').onclick = () => {
  const panel = $('#overviewCompare')
  panel.hidden = !panel.hidden
  $('#compareHour').setAttribute('aria-expanded', !panel.hidden)
  if (!panel.hidden) {
    comparePlaces(hours[index])
    panel.scrollIntoView({ block: 'nearest' })
  }
}
async function comparePlaces(h, force = false) {
  const here = L.latLng(site.lat, site.lon)
  const list = [
    site,
    ...savedPlaces,
    ...favorites.filter((p) => here.distanceTo([p.lat, p.lon]) < 160000),
  ]
  const unique = list
    .filter((p, i) => list.findIndex((v) => placeKey(v) === placeKey(p)) === i)
    .slice(0, 6)
  // Keep the request order independent from the selected row.
  const ordered = [...unique].sort((a, b) =>
    placeKey(a).localeCompare(placeKey(b)),
  )
  const key = 'full-v3|' + ordered.map(placeKey).join('|')
  const box = $('#places')
  function show() {
    const rows = unique.map((p, i) => {
      const forecast = i === 0 && weather && forecastTime >= (comparison.original ?? comparison.ts)
        ? weather
        : comparison.data?.[ordered.indexOf(p)]?.hourly
      const distance = here.distanceTo([p.lat, p.lon])
      const label = i
        ? Math.round(distance / (prefs.imperial ? 1609.344 : 1000)) +
          (prefs.imperial ? ' mi' : ' km')
        : 'Selected'
      const sample = forecast
        ? sampleHour(h.t, new A.Observer(p.lat, p.lon, 0), forecast)
        : i === 0
          ? h
          : null
      return { sample, distance, label, p }
    })
    const table = rows
      .map(
        ({ sample, label, p }, i) =>
          '<button class="compareRow" data-pin="' +
          i +
          '"><span>' +
          esc(p.name) +
          '<small>' +
          label +
          '</small></span><span>' +
          (sample ? measure(sample, 'cloud') : '—') +
          '</span><span>' +
          (sample ? measure(sample, 'vis') : '—') +
          '</span><b>' +
          (sample?.score == null ? '—' : sample.score + '/100') +
          '</b></button>',
      )
      .join('')
    const gap = rows.find((r) =>
      sharpDifference(rows[0].sample?.cloud, r.sample?.cloud, r.distance),
    )
    const warning = gap
      ? '<p class="gap">Cloud cover differs by ' +
        Math.abs(rows[0].sample.cloud - gap.sample.cloud) +
        ' percentage points between ' +
        esc(rows[0].p.name) +
        ' and ' +
        esc(gap.p.name) +
        '. Forecasts can change sharply across nearby locations. Check the sky before travelling.</p>'
      : ''
    const stamp = comparison.original ?? comparison.ts
    const status = comparison.pending
      ? 'Loading forecasts…'
      : comparison.error
        ? 'Comparison unavailable. Try again later.'
        : (comparison.cached ? 'Cached ' : 'Retrieved ') +
          dateText(stamp) +
          ' · ' +
          clock(stamp)
    box.innerHTML =
      '<div class="row"><h3>Compare places</h3><button id="addPlace" class="link">Manage places</button></div><p>' +
      (prefs.target === 'Stars' ? 'Stargazing' : prefs.target) +
      ' · ' +
      dateText(h.t) +
      ' · ' +
      clock(h.t) +
      ' ' +
      shortZone(h.t) +
      ' · ' +
      status +
      '</p><div class="compareRow compareLabels"><span>Place</span><span>Cloud</span><span>Ground vis.</span><b>Score</b></div>' +
      table +
      warning +
      '<p>All locations use the same moment. Ground visibility is horizontal distance. The score estimates sky conditions. Map colours interpolate between points, while these rows use direct forecasts.</p>'
    $('#addPlace').onclick = () => $('#loc').click()
    all('[data-pin]').forEach(
      (b) =>
        (b.onclick = () => {
          const p = unique[+b.dataset.pin]
          if (placeKey(site) !== placeKey(p)) selectPlace(p, true)
          else if (page === 'map') map.setView([site.lat, site.lon], 8)
          if (page === 'map') $('#world').scrollIntoView({ block: 'center' })
          else window.scrollTo(0, 0)
        }),
    )
  }
  if (
    !force &&
    comparison?.key === key &&
    Date.now() - comparison.ts < (comparison.error ? 60000 : 600000)
  ) {
    show()
    return
  }
  const previous = read('placeForecast', null)
  if (!force && previous?.key === key && Date.now() - previous.ts < 600000) {
    comparison = { ...previous, cached: true }
    show()
    return
  }
  const state = (comparison = { key, pending: true, ts: Date.now() })
  show()
  try {
    const data = await getJSON(
      weatherURL({
        lat: ordered.map((p) => p.lat).join(','),
        lon: ordered.map((p) => p.lon).join(','),
      }),
    )
    state.data = Array.isArray(data) ? data : [data]
    if (comparison !== state) return
    if (
      state.data.length !== unique.length ||
      state.data.some((x) => !x.hourly?.time?.length || !x.hourly.cloud_cover)
    )
      throw Error('Incomplete comparison')
    save('placeForecast', { key, ts: state.ts, data: state.data })
    ordered.forEach((p, i) => {
      const k = 'cache-' + p.lat + ',' + p.lon
      if ((read(k, null)?.ts || 0) < state.ts)
        save(k, { data: state.data[i].hourly, ts: state.ts })
    })
    const selected = ordered.findIndex((p) => placeKey(site) === placeKey(p))
    if (selected !== -1 && !busy && (!weather || forecastTime <= state.ts)) {
      weather = state.data[selected].hourly
      forecastTime = state.ts
      source = 'Forecast'
      buildNight(night, true)
    }
  } catch (error) {
    state.data = null
    console.warn('Comparison request failed', error.message)
    if (previous?.key === key && Date.now() - previous.ts < DAY) {
      state.data = previous.data
      state.cached = true
      state.original = previous.ts
    } else state.error = true
  }
  state.pending = false
  if (comparison === state) render()
}

// Cache the selected target only. Re-evaluate the remaining times each minute.
let weekTracks
function targetWeek(name, now) {
  const start = currentNight()
  if (
    !weekTracks ||
    weekTracks.name !== name ||
    weekTracks.site !== site ||
    weekTracks.start !== start ||
    weekTracks.weather !== weather
  ) {
    const rows = Array.from({ length: 7 }, (_, i) => {
      const day = start + i * DAY
      if (day === night) return { day, track: planetCache.tracks[name] }
      const track = [],
        end = instant(day + DAY + 8 * HOUR)
      for (let t = instant(day + 16 * HOUR); t <= end; t += 600000)
        track.push(planetPoint(name, t))
      return { day, track }
    })
    weekTracks = { name, site, start, weather, rows }
  }
  const cacheKey = [
    night,
    period,
    Math.floor(now / 60000),
    prefs.military,
    busy,
  ].join('/')
  if (weekTracks.rendered === cacheKey) return
  weekTracks.rendered = cacheKey
  const days = weekTracks.rows.map(({ day, track }) => ({
    day,
    p: choosePlanetTime(track, now, period),
  }))
  const available = days.map((d) => d.p).filter(Boolean)
  const rated = available.filter((p) => p.cloud != null)
  const pick = (rated.length ? rated : available).sort(
    (a, b) => planetRank(b) - planetRank(a),
  )[0]
  $('#targetTitle').textContent =
    name +
    ' · ' +
    (period === 'all'
      ? 'Next seven nights'
      : period === 'evening'
        ? 'Before midnight'
        : 'After midnight')
  const lead = !pick
    ? 'No suitable window this week.'
    : rated.every((p) => p.cloud >= 80) && rated.length
      ? 'Heavy clouds at every rated time.'
      : (pick.cloud == null ? 'Best sky position' : 'Best forecast') +
        ' on ' +
        fmt(pick.t, { weekday: 'short', month: 'short', day: 'numeric' }) +
        ' at ' +
        timeLabel(pick.t) +
        ' · ' +
        direction(pick.azimuth) +
        ' · ' +
        Math.round(pick.altitude) +
        '° up.'
  $('#targetAdvice').textContent =
    lead +
    ' Dates refer to the evening that starts each night. Select a night to see where to look.'
  $('#targetDays').innerHTML = days
    .map(
      ({ day, p }, i) =>
        '<button data-target-day="' +
        day +
        '" aria-pressed="' +
        (day === night) +
        '"><span>' +
        (i ? dateText(instant(day + 18 * HOUR)) : 'Tonight') +
        '</span>' +
        (p
          ? '<b>' +
            timeLabel(p.t) +
            '</b><small>' +
            direction(p.azimuth) +
            ' ' +
            Math.round(p.altitude) +
            '°</small><small class="' +
            (p.cloud != null && p.cloud <= 25 ? 'clearForecast' : '') +
            '">' +
            (p.cloud == null ? 'No forecast' : p.cloud + '% cloud') +
            '</small>'
          : '<b>None</b><small>—</small><small>—</small>') +
        '</button>',
    )
    .join('')
  all('[data-target-day]').forEach(
    (b) =>
      (b.onclick = () => {
        changeDay(+b.dataset.targetDay)
        $('#which').scrollIntoView({ block: 'start' })
      }),
  )
}
