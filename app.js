const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
const icon = (name) =>
  `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icons[name] || ''}</svg>`
all('[data-icon]').forEach((el) =>
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)),
)
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const dialog = $('dialog')
function modal(title, html) {
  $('#modalTitle').textContent = title
  $('#content').innerHTML = html
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
$('#close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (
    (e.target === dialog && e.clientX < dialog.getBoundingClientRect().left) ||
    (e.target === dialog && e.clientX > dialog.getBoundingClientRect().right)
  )
    dialog.close()
}
let page = 'overview'
function route() {
  stopPlayback()
  page = ['sky', 'map'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'overview'
  for (let id of ['overview', 'sky', 'map'])
    $('#' + id + 'View').hidden = page !== id
  $('#details').hidden = page !== 'overview'
  all('nav a').forEach((a) =>
    a.classList.toggle('active', a.hash === '#' + page),
  )
  render()
  document.title =
    { map: 'Cloud map', sky: 'Planet finder', overview: 'Overview' }[page] +
    ' · Night Sky Atlas'
  window.scrollTo(0, 0)
  all('nav a').forEach((a) =>
    a.classList.contains('active')
      ? a.setAttribute('aria-current', 'page')
      : a.removeAttribute('aria-current'),
  )
}
window.onhashchange = route
$('#openSky').onclick = () => (location.hash = 'sky')
function changeDay(d) {
  stopPlayback()
  planetMode = 'best'
  buildNight(d)
  render()
}
$('#prev').onclick = () => changeDay(night - DAY)
$('#next').onclick = () => changeDay(night + DAY)
$('#date').onclick = () => {
  const days = Array.from({ length: 7 }, (_, j) => currentNight() + j * DAY)
  modal(
    'Choose a night',
    days
      .map(
        (d, i) =>
          `<button class="item ${night === d ? 'accent' : ''}" data-day="${d}"><span>${i === 0 ? 'Tonight' : i === 1 ? 'Tomorrow' : fmt(instant(d + 18 * HOUR), { weekday: 'long' })}</span><span>${fmt(instant(d + 18 * HOUR), { month: 'long', day: 'numeric', year: 'numeric' })}</span></button>`,
      )
      .join(''),
  )
  all('[data-day]').forEach(
    (b) =>
      (b.onclick = () => {
        dialog.close()
        changeDay(+b.dataset.day)
      }),
  )
}
function setTime(i) {
  index = clamp(Number(i), 0, hours.length - 1)
  if (planetMode === 'custom') customTime = hours[index].t
  render()
}
$('#at').onclick = () => {
  modal(
    'Viewing time',
    `<p>${esc(site.tz)} · ${dateText(first)} – ${dateText(hours.at(-1).t)}</p><div class="timeGrid">${hours.map((h, i) => `<button data-hour="${i}" class="${index === i ? 'activeTime' : ''}">${timeLabel(h.t)}</button>`).join('')}</div>`,
  )
  all('[data-hour]').forEach(
    (b) =>
      (b.onclick = () => {
        dialog.close()
        setTime(b.dataset.hour)
      }),
  )
}
$('#settings').onclick = () => {
  const choices = (key, title, list) =>
    `<h3>${title}</h3><div>${list.map(([v, label]) => `<button data-key="${key}" data-value="${v}" class="${String(prefs[key]) === String(v) ? 'activeTime' : ''}">${label}</button>`).join('')}</div>`
  modal(
    'Preferences',
    choices('target', 'Viewing target', [
      ['Stars', 'Stargazing'],
      ['Moon', 'Moon watching'],
      ...overviewPlanets.map((n) => [n, n]),
    ]) +
      choices('imperial', 'Units', [
        [false, 'Metric · °C'],
        [true, 'Imperial · °F'],
      ]) +
      choices('military', 'Time format', [
        [false, '12-hour'],
        [true, '24-hour'],
      ]) +
      '<p>Preferences are saved in this browser.</p>',
  )
  all('[data-key]').forEach(
    (b) =>
      (b.onclick = () => {
        prefs[b.dataset.key] =
          b.dataset.key === 'target'
            ? b.dataset.value
            : b.dataset.value === 'true'
        if (b.dataset.key === 'target' && isPlanet()) {
          chosenPlanet = prefs.target
          period = 'all'
          planetMode = 'best'
        }
        save('prefs', prefs)
        buildNight(night, true)
        render()
        $('#settings').click()
      }),
  )
}
function moonBreakdown(h, name) {
  if (!h || h.score == null || prefs.target !== 'Moon') return ''
  const { sky, clear, air } = qualityFactors(h)
  const steps = [
    ['Moon position and light', Math.round(h.moon.altitude) + '° altitude · ' +
      Math.round(h.light * 100) + '% illuminated · Sun ' + Math.round(h.sun) + '°', sky],
    ['Cloud cover', measure(h, 'cloud') + ' cloud', sky * clear],
    ['Visibility and humidity', measure(h, 'vis') + ' visibility · ' +
      measure(h, 'humidity') + ' humidity', sky * clear * air],
  ]
  let previous = 100
  return '<section class="scoreDetail"><div class="scoreHead"><span>' +
    esc(name) + '<small>' + dateText(h.t) + ' · ' + timeLabel(h.t) +
    '</small></span><strong>' + h.score + '/100</strong></div>' +
    '<p>Start at 100. Each step shows the points remaining.</p>' +
    steps.map(([label, info, fraction]) => {
      const left = Math.round(100 * fraction)
      const cost = previous - left
      previous = left
      return '<div class="scoreStep"><div><b>' + label + '</b><span>' +
        (cost ? '−' + cost : 'No loss') + '</span></div>' +
        '<div><small>' + info + '</small><b>' + left + '/100</b></div>' +
        '<div class="scoreTrack" aria-hidden="true"><i style="width:' + left + '%"></i></div></div>'
    }).join('') +
    '<p>The score estimates viewing conditions. It is not a probability. Ties favour lower cloud cover, then location factors.</p></section>'
}
$('#sources').onclick = $('#about').onclick = () =>
  modal(
    'Viewing quality',
    moonBreakdown(hours[index], site.name) +
    `<p>The score estimates conditions at the selected hour. Ground visibility measures horizontal viewing distance. Cloud cover measures the fraction of sky obscured. Clear air at street level can coincide with complete cloud cover overhead. The suggested time is the highest remaining hourly score with the Sun below −3°. For Moon watching, the Moon must also be at least 5° high and 1% illuminated. For planets, height above the horizon and darkness determine the score before weather adjustments. A planet must be at least 5° up, with the Sun at least 6° down for Saturn or 12° down for Uranus and Neptune. These are planning cutoffs. The finder checks every ten minutes and the overview compares whole hours. Planet illustrations are decorative. Rise and set times cover local noon to noon, with +1 for the following day. Even the highest score can be poor.</p>
<h3>How it works</h3><p>For Moon watching, altitude reaches full credit at 25° and illumination at 8%. The score scales with the clear fraction of sky raised to the power of 1.5. At 20% cloud cover, you keep about 72% of the clear-sky score. Other targets use the clear fraction directly. Visibility and humidity can reduce it by up to 15 and 10 points respectively. Missing visibility or humidity receives half weight. Darkness and moonlight affect stargazing. Lunar altitude, illumination and twilight affect Moon watching.</p>
<p>Below 35 is poor, 35–59 fair, 60–79 good and 80+ excellent. This is a planning guide. Local lighting, atmospheric turbulence and blocked horizons are excluded. The landscape is illustrative.</p>
<button id="editTarget" class="btn">Change viewing target</button>
<h3>Sources</h3>
<p><a target="_blank" href="https://open-meteo.com/">Open-Meteo</a> hourly forecast and place search (GeoNames), <a href="https://github.com/cosinekitty/astronomy" target="_blank">Astronomy Engine</a>, <a href="https://svs.gsfc.nasa.gov/4720/" target="_blank">NASA/GSFC/Arizona State University</a> lunar texture. Cloud map estimates use Open-Meteo forecasts. <a target="_blank" rel="noopener" href="https://github.com/djoga24/night_sky_dashboard/blob/1ed1c76403b64e6204ec511767421de5815cf0ef/LICENSES.txt">Licenses</a></p>
<p>Between hourly forecasts, the dashboard estimates conditions by interpolating the two neighbouring hours. Times are local to the selected place. Location search sends your query to Open-Meteo. Forecasts and map tiles use your selected coordinates or region. Saved places stay in this browser. Moon recommendations use OpenFreeMap and NASA night lights. Open-Meteo receives candidate coordinates for forecasts and Photon can receive viewing pins to look up addresses. The map requests forecasts for up to five saved places alongside your current location.</p>`,
  )
$('#content').addEventListener('click', (e) => {
  if (e.target.id === 'editTarget') $('#settings').click()
})
let plottedTarget
function overviewMetric() {
  const planet = isPlanet(),
    metric = $('#metric')
  if (plottedTarget === prefs.target) return
  plottedTarget = prefs.target
  const altitude = metric.querySelector('[value="altitude"]')
  altitude.hidden = !planet && prefs.target !== 'Moon'
  altitude.textContent = prefs.target === 'Moon' ? 'Moon altitude' : 'Altitude'
  metric.querySelector('[value="score"]').textContent = planet
    ? 'Score / 100'
    : 'Viewing quality'
  metric.value = planet ? 'score' : 'cloud'
}
function planetSummary(h) {
  const p = h.planet
  if (p.altitude <= 0) return p.name + ' is below the horizon at this hour.'
  if (p.altitude < 5)
    return p.name + ' is too low for a clear view. Try a later or earlier hour.'
  if (h.sun > sunLimit(p.name))
    return 'The sky is too bright for ' + p.name + ' at this hour.'
  if (h.cloud >= 85) return 'Heavy cloud cover may hide ' + p.name + '.'
  return (
    'Look ' +
    direction(p.azimuth) +
    ' for ' +
    p.name +
    ', ' +
    Math.round(p.altitude) +
    '° above the horizon.' +
    (h.cloud >= 45 ? ' Watch for gaps in the clouds.' : '')
  )
}
function outlook(h) {
  overviewMetric()
  const grade =
    h.score == null
      ? [busy ? 'Loading' : 'No data', '#b9b3e2']
      : h.score >= 80
        ? ['Excellent', '#86edcb']
        : h.score >= 60
          ? ['Good', '#a2dfec']
          : h.score >= 35
            ? ['Fair', '#ffd596']
            : ['Poor', '#ffa998']
  $('#score').textContent = h.score ?? '—'
  $('#grade').textContent = grade[0]
  $('#grade').style.setProperty('--tone', grade[1])
  $('#at span').textContent =
    (localParts(h.t) >= night + DAY ? dateText(h.t) + ' · ' : '') +
    timeLabel(h.t)
  $('#targetLabel').textContent = isPlanet()
    ? prefs.target + ' visibility'
    : prefs.target === 'Moon'
      ? 'Moon visibility'
      : 'Viewing quality'
  all('[data-target]').forEach((el) =>
    el.setAttribute('aria-pressed', el.dataset.target === prefs.target),
  )
  const moon = prefs.target === 'Moon'
  $('#summary').textContent =
    h.score == null
      ? busy
        ? 'Checking local conditions…'
        : 'Forecast unavailable. Sky positions are still available.'
      : isPlanet()
        ? planetSummary(h)
        : moon && h.moon.altitude <= 0
          ? 'The Moon is below the horizon at this hour.'
          : h.sun > 0
            ? 'Daylight limits the view. Check a later hour.'
            : moon && h.light < 0.01
              ? 'The Moon is too close to new for easy viewing.'
              : h.cloud >= 85
                ? 'Heavy cloud cover limits ' +
                  (moon ? 'the view of the Moon.' : 'stargazing.')
                : h.cloud >= 45
                  ? 'Clouds may leave only a few gaps for viewing.'
                  : moon
                    ? 'Look ' +
                      direction(h.moon.azimuth) +
                      ' for the Moon, ' +
                      Math.round(h.moon.altitude) +
                      '° above the horizon.'
                    : h.sun > -12
                      ? 'Twilight makes faint stars harder to see.'
                      : h.light > 0.65 && h.moon.altitude > 0
                        ? 'Bright moonlight washes out fainter stars.'
                        : 'Look for bright stars away from city lights.'
  const spot = $('#spot')
  const target = isPlanet()
    ? h.planet.altitude >= 5
      ? h.planet
      : null
    : moon
      ? h.moon.altitude >= 5 && h.light >= 0.01
        ? { ...h.moon, name: 'Moon' }
        : null
      : mainPlanets
          .map((name) => ({ name, ...horizontal(name, h.t) }))
          .filter((o) => o.altitude >= 10)
          .sort((a, b) => b.altitude - a.altitude)[0]
  spot.hidden =
    !target || h.sun > sunLimit(target.name) || h.cloud == null || h.cloud >= 45
  if (!spot.hidden) {
    spot.innerHTML =
      icon('telescope') +
      '<span>' +
      target.name +
      ' · ' +
      direction(target.azimuth) +
      ' · ' +
      Math.round(target.altitude) +
      '° up</span>' +
      icon('chevron-right')
    spot.onclick = () => {
      period = 'all'
      chosenPlanet = target.name
      planetMode = 'custom'
      customTime = h.t
      location.hash = 'sky'
    }
  }
  const b = best()
  $('#window span').innerHTML =
    b && b.score > 0
      ? (b.score < 35 ? 'Highest score at' : 'Best at') +
        ' <b>' +
        dateText(b.t) +
        ' · ' +
        timeLabel(b.t) +
        ' · ' +
        b.score +
        '/100</b>'
      : b
        ? 'No clear window this night'
        : busy
          ? 'Checking times…'
          : 'No remaining rated time'
  $('#window').disabled = !b || !b.score
  $('#window').onclick = () => setTime(hours.indexOf(b))
  $('#metrics').innerHTML = [
    ['cloud', 'Cloud cover', 'cloud'],
    ['eye', 'Ground vis.', 'vis'],
    ['thermometer', 'Temperature', 'temp'],
    ['droplets', 'Humidity', 'humidity'],
    ['wind', 'Wind speed', 'wind'],
  ]
    .map(
      ([ic, name, key]) =>
        `<div class="stat">${icon(ic)}<div><small>${name}</small><strong>${measure(h, key)}</strong></div></div>`,
    )
    .join('')
  $('#metrics .stat:nth-child(2)').title =
    'Horizontal viewing distance near the ground'
  $('#metrics .stat').outerHTML =
    '<button id="mapStat" title="View cloud map" class="stat">' +
    $('#metrics .stat').innerHTML +
    '</button>'
  $('#mapStat').onclick = () => {
    mapBand = 'cloud'
    location.hash = 'map'
  }
  $('#status').innerHTML = weather
    ? `<a href="https://open-meteo.com/" target="_blank">Open-Meteo</a> · ${busy ? 'Updating…' : Date.now() - forecastTime > 1800000 ? 'Older forecast' : source} · ${source === 'Cached' || Date.now() - forecastTime > 1800000 ? dateText(forecastTime) + ' ' : ''}${clock(forecastTime)}`
    : busy
      ? 'Updating…'
      : read('retryAfter', 0) > Date.now()
        ? 'Forecast limit reached · Try later'
        : 'No forecast · Try refreshing'
  const metric = $('#metric')
  if (weather && metric.dataset.fallback) {
    if (isPlanet()) metric.value = 'score'
    delete metric.dataset.fallback
  }
  if (request > 0 && !weather && !busy && isPlanet() && metric.value === 'score') {
    metric.dataset.fallback = 'true'
    metric.value = 'altitude'
  }
  $('#retry').disabled = busy
  $('#csv').disabled = !weather
  plot()
}
$('#retry').onclick = () => {
  MoonSpots.clearForecasts?.()
  if (!$('#overviewCompare').hidden) {
    if (!comparison?.pending) comparePlaces(hours[index], true)
  } else refresh(true)
}
$('#metric').onchange = () => {
  delete $('#metric').dataset.fallback
  plot()
}
let plotOffset = -1,
  plotNight = null
function plot() {
  const box = $('#plot'),
    w = box.clientWidth,
    height = box.clientHeight
  const n = Math.min(
    hours.length,
    Math.max(5, Math.min(10, Math.floor(w / 65))),
  )
  if (
    plotNight !== night ||
    plotOffset < 0 ||
    index < plotOffset ||
    index >= plotOffset + n
  )
    plotOffset = index - 1
  plotNight = night
  plotOffset = clamp(plotOffset, 0, hours.length - n)
  const start = plotOffset,
    subset = hours.slice(start, start + n),
    key = $('#metric').value
  $('#hourPrev').disabled = start === 0
  $('#hourNext').disabled = start + n >= hours.length
  $('#hourPrev').onclick = () => {
    plotOffset = Math.max(0, start - n + 1)
    setTime(plotOffset)
  }
  $('#hourNext').onclick = () => {
    plotOffset = Math.min(hours.length - n, start + n - 1)
    setTime(start + n)
  }
  const values = subset.map((h) => h[key]).filter(Number.isFinite)
  const percent = ['score', 'humidity', ...Object.keys(cloudFields)].includes(key)
  const min = percent
      ? 0
      : key === 'altitude'
        ? Math.min(0, ...values)
        : Math.min(...values),
    range = percent
      ? 100
      : key === 'altitude'
        ? Math.max(0, ...values) - min
        : Math.max(...values) - min
  let paths = [],
    dots = '',
    controls = '',
    path = '',
    last
  subset.forEach((h, i) => {
    const x = ((i + 0.5) * w) / n,
      y = 69 + (range ? 1 - (h[key] - min) / range : 0.5) * (height - 109)
    if (h[key] != null) {
      if (!path) path = `M${x},${y}`
      else path += ` C${x - w / n / 2} ${last} ${x - w / n / 2} ${y} ${x} ${y}`
      last = y
      dots += `<circle cx="${x}" cy="${y}" r="${i + start === index ? 5 : 3.4}" stroke="#c2b4ff" stroke-width="2" fill="${i + start === index ? 'white' : '#26263c'}"/>`
    }
    if (path && (i === n - 1 || subset[i + 1][key] == null)) {
      const from = Number(path.split(',')[0].slice(1))
      paths.push(
        `<path d="${path} L${x} ${height - 25} H${from} Z" fill="url(#area)"/><path d="${path}" fill="none" stroke="#ae9aff" stroke-width="2.5"/>`,
      )
      path = ''
    }
    const cover = cloudFields[key] ? h[key] : h.cloud
    const glyph =
      (isPlanet() || prefs.target === 'Moon') && ['score', 'altitude'].includes(key) && h.altitude <= 0
        ? 'chevron-down'
        : cover == null
          ? 'circle-help'
          : cover > 70
            ? 'cloud'
            : (cover > 25 ? 'cloud-' : '') + (h.sun > 0 ? 'sun' : 'moon')
    controls += `<button aria-pressed="${i + start === index}" aria-label="${dateText(h.t)}, ${timeLabel(h.t)}, ${measure(h, key)}" data-idx="${i + start}" class="${i + start === index ? 'chosen' : ''}" style="width:${100 / n}%;left:${(i * 100) / n}%"><span>${icon(glyph)}</span><b>${measure(h, key, true)}</b><span style="margin-top:auto">${prefs.military ? clock(h.t) : clock(h.t).replace(':00', '').replace(' ', ' ')}</span></button>`
  })
  const horizon =
    key === 'altitude' && range ? 69 + (1 + min / range) * (height - 109) : null
  const horizonLine =
    horizon == null
      ? ''
      : '<path d="M0 ' +
        horizon +
        ' H' +
        w +
        '" stroke="#efc788" stroke-dasharray="5 4" opacity=".8"/>'
  box.innerHTML = `<svg><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9072ff" stop-opacity=".42"/><stop offset="1" stop-color="#9072ff" stop-opacity=".01"/></linearGradient></defs>${[0.33, 0.66, 1].map((f) => `<path d="M0 ${55 + f * (height - 94)} H${w}" stroke="#292d3e" stroke-dasharray="4 5"/>`).join('')}${paths.join('')}${horizonLine}${dots}</svg>${controls}`
  all('[data-idx]').forEach(
    (el) =>
      (el.onclick = () => {
        setTime(el.dataset.idx)
        $('#plot .chosen')?.focus({ preventScroll: true })
      }),
  )
}
$('#csv').onclick = () => {
  const lines = [
    'utc,local_time,latitude,longitude,target,cloud_pct,temperature_c,humidity_pct,visibility_m,wind_kmh,moon_alt_deg,moon_az_deg,moon_illumination_pct,planet_alt_deg,planet_az_deg,score,low_cloud_pct,mid_cloud_pct,high_cloud_pct',
  ]
  for (const h of hours)
    lines.push(
      [
        new Date(h.t).toISOString(),
        new Date(localParts(h.t)).toISOString().slice(0, 16),
        site.lat,
        site.lon,
        prefs.target,
        h.cloud,
        h.temp,
        h.humidity,
        h.vis,
        h.wind,
        h.moon.altitude.toFixed(2),
        h.moon.azimuth.toFixed(2),
        (100 * h.light).toFixed(1),
        h.planet?.altitude.toFixed(2),
        h.planet?.azimuth.toFixed(2),
        h.score,
        h.low, h.mid, h.high,
      ].join(','),
    )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([lines.join('\n')], { type: 'text/csv' }),
  )
  a.download =
    'night-sky-' + new Date(night).toISOString().slice(0, 10) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
// Render the visible hemisphere from a cylindrical lunar albedo map.
const texture = new Image()
let pixels
texture.onload = () => {
  const c = document.createElement('canvas')
  c.width = texture.width
  c.height = texture.height
  const ctx = c.getContext('2d')
  ctx.drawImage(texture, 0, 0)
  pixels = ctx.getImageData(0, 0, c.width, c.height).data
  if (hours.length) drawMoon($('#disc'), A.MoonPhase(new Date(hours[index].t)))
}
texture.src = 'moon.jpg'
function drawMoon(canvas, angle) {
  const ctx = canvas.getContext('2d'),
    size = canvas.width,
    im = ctx.createImageData(size, size),
    a = angle * rad
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (2 * (i + 0.5)) / size - 1,
        y = (2 * (j + 0.5)) / size - 1,
        z2 = 1 - x * x - y * y
      if (z2 <= 0) continue
      const z = Math.sqrt(z2),
        u = Math.floor(
          (0.5 + Math.atan2(x, z) / (2 * Math.PI)) * texture.width,
        ),
        v = Math.floor((0.5 + Math.asin(y) / Math.PI) * texture.height)
      const p = 4 * (v * texture.width + u),
        k = 4 * (j * size + i),
        light = Math.max(0, Math.sin(a) * x - Math.cos(a) * z)
      const tone =
        (pixels ? pixels[p] : 170) * (0.16 + 1.22 * Math.pow(light, 0.35))
      im.data[k] = tone
      im.data[k + 1] = tone * 1.025
      im.data[k + 2] = tone * 1.055 + 7
      im.data[k + 3] = 255
    }
  ctx.putImageData(im, 0, 0)
}
function lunar(h) {
  const name = h.planet?.name || 'Moon'
  const planet = !!h.planet
  $('#calendar').hidden = planet
  $('#disc').hidden = planet
  $('#globe').hidden = !planet
  $('#gear').hidden = !planet
  $('#objectTitle').innerHTML = planet
    ? icon('telescope') + name
    : icon('moon') + 'Moon phase'
  if (planet) {
    const p = h.planet
    $('#gear').textContent = equipment[name]
    $('#globe').className = name
    $('#phase').innerHTML =
      '<p>' +
      direction(p.azimuth) +
      ' · ' +
      (Math.round(p.azimuth) % 360) +
      '° true</p><strong>' +
      Math.abs(p.altitude).toFixed(1) +
      '°</strong><br><small>' +
      (p.altitude >= 0 ? 'Above' : 'Below') +
      ' the horizon</small>'
    $('#moonAim').textContent = 'Find ' + name + ' · View nightly path'
    $('#moonAim').onclick = () => {
      period = 'all'
      chosenPlanet = name
      planetMode = 'best'
      customTime = h.t
      location.hash = 'sky'
    }
  } else {
    $('#moonAim').textContent =
      h.moon.altitude > 0
        ? 'Moon · ' +
          direction(h.moon.azimuth) +
          ' ' +
          (Math.round(h.moon.azimuth) % 360) +
          '° · ' +
          Math.round(h.moon.altitude) +
          '° up'
        : 'Below horizon · Find the Moon'
    $('#moonAim').onclick = () => {
      period = 'all'
      chosenPlanet = 'Moon'
      planetMode = h.moon.altitude > 0 ? 'custom' : 'best'
      customTime = h.t
      location.hash = 'sky'
    }
    const phase = A.MoonPhase(new Date(h.t))
    drawMoon($('#disc'), phase)
    $('#phase').innerHTML =
      `<p>${phaseName(phase)}</p><strong>${Math.round(h.light * 100)}%</strong><br><small>Illuminated</small>`
  }
  $('#moonTimes').innerHTML = [
    ['sunrise', planet ? 'Rise' : 'Moonrise', 1],
    ['sunset', planet ? 'Set' : 'Moonset', -1],
  ]
    .map(([ic, label, dir]) => {
      const t = event(name, dir, instant(night + 12 * HOUR))
      return `<div><i>${icon(ic)}</i><small>${label}${t && localParts(t) >= night + DAY ? ' +1' : ''}</small>${t ? clock(t) : '—'}</div>`
    })
    .join('')
}
$('#calendar').onclick = () => {
  const start = Math.max(Date.now(), first)
  modal(
    'Lunar calendar',
    `<p>Upcoming phases in ${esc(site.tz)}. The illustrations show lunar north at the top.</p>` +
      [0, 90, 180, 270]
        .map((angle) => ({
          angle,
          t: A.SearchMoonPhase(angle, new Date(start), 32).date.getTime(),
        }))
        .sort((a, b) => a.t - b.t)
        .map(
          ({ angle, t }) =>
            `<div class="item"><span><canvas width="42" height="42" data-angle="${angle}"></canvas>${phaseName(angle)}</span><span>${dateText(t)} · ${clock(t)}</span></div>`,
        )
        .join('') +
      '<p>Moonrise and moonset cover noon to noon. +1 means the following day.</p>',
  )
  all('[data-angle]').forEach((c) => drawMoon(c, +c.dataset.angle))
}
const colors = {
  Moon: '#e1e6fa',
  Mercury: '#bdaf9d',
  Venus: '#ffdaa4',
  Mars: '#f39274',
  Jupiter: '#edbb8f',
  Saturn: '#f8dca7',
  Uranus: '#a3eaf0',
  Neptune: '#7297ff',
}
function objects(t) {
  return Object.entries(colors)
    .map(([name, color]) => ({ name, color, ...horizontal(name, t) }))
    .sort((a, b) => b.altitude - a.altitude)
}
function bodyRows(items) {
  return items
    .map(
      (o) =>
        `<button class="item" data-body="${o.name}"><span><i class="planet" style="--color:${o.color}"></i>${o.name}</span><span>${o.altitude < 0 ? 'Below horizon' : Math.round(o.altitude) + '° alt · ' + direction(o.azimuth) + ' ' + (Math.round(o.azimuth) % 360) + '°'}</span></button>`,
    )
    .join('')
}
function bindBodies() {
  all('[data-body]').forEach(
    (el) =>
      (el.onclick = () => {
        const name = el.dataset.body,
          t = hours[index].t,
          o = horizontal(name, t)
        if (guideBodies.includes(name)) {
          chosenPlanet = name
          period = 'all'
          planetMode = 'best'
          location.hash = 'sky'
          return
        }
        const next = (dir) => {
          const v = event(name, dir, t)
          return v ? dateText(v) + ' · ' + clock(v) : 'None within 24h'
        }
        modal(
          name,
          `<p>${dateText(t)} · ${clock(t)} · ${esc(site.name)}</p>
  <div class="item"><span>Altitude</span><span>${o.altitude.toFixed(1)}°</span></div>
  <div class="item"><span>Azimuth</span><span>${o.azimuth.toFixed(1)}° ${direction(o.azimuth)}</span></div>
  <div class="item"><span>Next rise</span><span>${next(1)}</span></div>
  <div class="item"><span>Next set</span><span>${next(-1)}</span></div>
  <p>${o.altitude <= 0 ? 'Currently below the horizon.' : o.altitude < 10 ? 'Low on the horizon. Buildings or trees could block the view.' : 'Above the horizon. Check clouds and twilight before heading out.'} ${['Uranus', 'Neptune'].includes(name) ? 'Use binoculars or a telescope.' : ''}</p>`,
        )
      }),
  )
}
function details(h) {
  $('#bodies').innerHTML = bodyRows(objects(h.t))
  const noon = instant(night + 12 * HOUR)
  $('#events').innerHTML = [
    ['sunset', 'Sunset', -1],
    ['cloud-moon', 'Civil dusk', -1, -6],
    ['moon', 'Nautical dusk', -1, -12],
    ['sparkles', 'Astronomical dusk', -1, -18],
    ['sparkle', 'Astronomical dawn', 1, -18],
    ['cloud-sun', 'Nautical dawn', 1, -12],
    ['sun', 'Civil dawn', 1, -6],
    ['sunrise', 'Sunrise', 1],
  ]
    .map(([ic, name, dir, alt]) => {
      const t = event('Sun', dir, noon, alt)
      return `<div class="item"><span><i>${icon(ic)}</i>${name}</span><span>${t ? clock(t) : '—'}</span></div>`
    })
    .join('')
}
function render() {
  const h = hours[index]
  MoonSpots.update(h)
  $('#zone').textContent = site.tz
  $('#targetsBar').hidden = page !== 'overview'
  $('#periods').hidden = page !== 'sky'
  $('#loc span').textContent = site.name
  $('#loc').title = site.name
  $('h1').textContent =
    page === 'map'
      ? 'Cloud cover'
      : page === 'sky'
        ? 'Planet finder'
        : night === currentNight()
          ? 'Tonight’s sky'
          : 'Night outlook'

  $('#date span').textContent = fmt(first, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
  $('#prev').disabled = night <= currentNight()
  $('#next').disabled = night >= currentNight() + 6 * DAY
  $('#week').hidden = page !== 'overview'
  if (page === 'overview') {
    if ($('#places').parentElement !== $('#overviewCompare'))
      $('#overviewCompare').append($('#places'))
    outlook(h)
    lunar(h)
    if (!$('#overviewCompare').hidden) comparePlaces(h)
    week()
  }
  if (page === 'sky') return planetView()
  if (page === 'map') {
    if ($('#places').parentElement !== $('#mapCompare'))
      $('#mapCompare').append($('#places'))
    mapPage()
  } else {
    details(h)
    bindBodies()
  }
}
window.addEventListener('resize', () => {
  if (page === 'overview') plot()
})
let weekCache
function week() {
  const today = currentNight()
  if (
    !weekCache ||
    weekCache.site !== site ||
    weekCache.forecast !== weather ||
    weekCache.target !== prefs.target ||
    weekCache.day !== today
  ) {
    weekCache = {
      site,
      forecast: weather,
      target: prefs.target,
      day: today,
      rows: Array.from({ length: 7 }, (_, i) => {
        const day = today + i * DAY,
          samples = nightData(day)
        return { day, samples }
      }),
    }
  }
  const rows = weekCache.rows.map((r) => ({ ...r, peak: best(r.samples) }))
  const top = rows
    .filter((r) => r.peak?.score > 0)
    .sort((a, b) => b.peak.score - a.peak.score)[0]
  $('#switchTarget').textContent = isPlanet()
    ? prefs.target
    : prefs.target === 'Stars'
      ? 'Stargazing'
      : 'Moon watching'
  $('#switchTarget').onclick = () => $('#settings').click()
  $('#insight').textContent = top
    ? `${top.peak.score < 35 ? 'Conditions look poor all week. The highest score is' : 'Best forecast is'} ${fmt(top.peak.t, { weekday: 'long', month: 'short', day: 'numeric' })} at ${timeLabel(top.peak.t)} with a score of ${top.peak.score}/100. Each night includes the following morning.`
    : busy
      ? 'Checking the week…'
      : 'No favourable hours found in the available forecast.'
  $('#nights').innerHTML = rows
    .map(({ day, peak, samples }, i) => {
      const score = peak?.score
      return `<button data-night="${i}" class="${day === night ? 'activeTime' : ''}" style="--tone:${score >= 80 ? '#86edcb' : score >= 60 ? '#a2dfec' : score >= 35 ? '#ffd596' : '#ffa998'};--val:${score || 0}%">${i ? fmt(samples[0].t, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Tonight'}<strong>${score ?? '—'}</strong><span class="bar"></span><small>${score ? timeLabel(peak.t) : peak ? 'Poor' : 'No peak'}</small></button>`
    })
    .join('')
  all('[data-night]').forEach(
    (b) =>
      (b.onclick = () => {
        const row = rows[+b.dataset.night]
        planetMode = 'best'
        buildNight(row.day)
        if (row.peak?.score) index = row.samples.indexOf(row.peak)
        render()
        window.scrollTo({
          top: 0,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
        })
      }),
  )
}
