function placeButtons(list, selector) {
  const root = $(selector)
  root.innerHTML = list
    .map(
      (p, i) =>
        `<button class="item" data-place="${i}"><span>${icon('map-pin')}${esc(p.name)}</span><span>${p.lat.toFixed(2)}°, ${p.lon.toFixed(2)}°</span></button>`,
    )
    .join('')
  root
    .querySelectorAll('button')
    .forEach((b) => (b.onclick = () => selectPlace(list[+b.dataset.place])))
}
function selectPlace(p, keepInstant = false) {
  if (!p || !p.tz) return
  try {
    new Intl.DateTimeFormat('en', { timeZone: p.tz })
  } catch {
    return
  }

  stopPlayback()
  dialog.close()
  const oldTime = hours[index]?.t,
    oldNight = night,
    offset = localParts(oldTime) - night
  site = p
  save('place', p)
  planetMode = 'best'
  const local = localParts(oldTime)
  const matched = Math.floor((local - 8 * HOUR - 1) / DAY) * DAY
  const newDay = clamp(
    keepInstant ? matched : oldNight,
    currentNight(),
    currentNight() + 6 * DAY,
  )
  buildNight(newDay)
  if (
    keepInstant &&
    Math.abs(hours[nearestIndex(oldTime)].t - oldTime) <= HOUR / 2
  )
    index = nearestIndex(oldTime)
  else if (newDay === oldNight) index = nearestIndex(instant(newDay + offset))
  refresh()
  if (map) {
    map.setView([site.lat, site.lon], 8)
    marker.setLatLng([site.lat, site.lon])
  }
}
async function coordinates(lat, lon) {
  const p = { lat: +lat.toFixed(4), lon: +lon.toFixed(4) }
  modal(
    'Selected location',
    `<p>${p.lat}°, ${p.lon}°</p><div id="pinAction">Finding time zone…</div>`,
  )
  const target = $('#pinAction')
  try {
    const result = await getJSON(
      'https://api.open-meteo.com/v1/forecast?latitude=' +
        p.lat +
        '&longitude=' +
        p.lon +
        '&timezone=auto&forecast_days=1&daily=sunrise',
    )
    p.tz = result.timezone
    p.name = p.lat.toFixed(2) + '°, ' + p.lon.toFixed(2) + '°'
    target.innerHTML = `<p>${esc(p.tz)}</p><label>Place name (optional)<input type="search" maxlength="52" id="pinName" placeholder="My viewing spot"></label><button class="btn">View forecast here</button>`
    target.querySelector('button').onclick = () => {
      p.name = $('#pinName').value.trim() || p.name
      selectPlace(p, true)
      location.hash = 'overview'
    }
  } catch (error) {
    target.textContent =
      error.message === 'HTTP 429'
        ? 'Forecast provider temporarily busy. Try city search or a saved place.'
        : 'Could not get the time zone. Try a nearby city in location search.'
  }
}
$('#loc').onclick = () => {
  modal(
    'Choose a location',
    '<div class="savePlace"><span>' +
      esc(site.name) +
      '</span><button id="savePlace" class="btn">' +
      icon('bookmark') +
      (isSaved(site) ? 'Remove' : 'Save place') +
      '</button></div><input type="search"  id="query" placeholder="City or latitude, longitude" aria-label="City or latitude, longitude"><button id="gps" class="btn">' +
      icon('locate-fixed') +
      ' Use my location</button><div id="results"></div><div id="savedPlaces"></div><h3>Quick picks</h3><div id="quick"></div>',
  )
  if (savedPlaces.length) {
    $('#savedPlaces').innerHTML =
      '<h3>Saved on this device</h3><div id="bookmarks"></div>'
    placeButtons(savedPlaces, '#bookmarks')
  }
  $('#savePlace').onclick = () => {
    togglePlace(site)
    $('#loc').click()
  }
  placeButtons(
    favorites.filter((p) => !isSaved(p)),
    '#quick',
  )
  const result = $('#results'),
    q = $('#query')
  q.focus()
  q.onkeydown = (e) => {
    if (e.key === 'Enter' && result.querySelector('button')) {
      e.preventDefault()
      result.querySelector('button').click()
    }
  }
  let wait, seq = 0
  $('#gps').onclick = () => {
    clearTimeout(wait)
    const id = ++seq
    const current = () => id === seq && q.isConnected && dialog.open
    const fail = () => {
      if (current()) result.textContent = 'Location unavailable. Search by city instead.'
    }
    if (!navigator.geolocation) return fail()
    result.textContent = 'Finding your location…'
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (current())
          coordinates(pos.coords.latitude, pos.coords.longitude)
      },
      fail,
      { timeout: 10000 },
    )
  }
  q.oninput = () => {
    clearTimeout(wait)
    const id = ++seq,
      name = q.value.trim()
    result.textContent = name.length < 2 ? '' : 'Searching…'
    if (name.length < 2) return
    const pair = name.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/)
    if (pair) {
      const lat = Number(pair[1]),
        lon = Number(pair[2])
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        result.textContent =
          'Latitude must be within ±90° and longitude within ±180°.'
        return
      }
      result.innerHTML =
        '<button class="item">Use ' + lat + '°, ' + lon + '°</button>'
      result.querySelector('button').onclick = () => coordinates(lat, lon)
      return
    }
    if (/^[+\d.,\s-]+$/.test(name)) {
      result.textContent =
        'Enter coordinates in decimal degrees, for example 45.27, -75.75.'
      return
    }
    wait = setTimeout(async () => {
      try {
        const data = await getJSON(
          'https://geocoding-api.open-meteo.com/v1/search?name=' +
            encodeURIComponent(name) +
            '&count=6&language=en&format=json',
        )
        if (id !== seq || !q.isConnected) return
        const list = (data.results || [])
          .filter((v) => v.timezone)
          .map((v) => ({
            name: [v.name, v.admin1, v.country_code].filter(Boolean).join(', '),
            lat: v.latitude,
            lon: v.longitude,
            tz: v.timezone,
          }))
        if (list.length) placeButtons(list, '#results')
        else result.textContent = 'No matches. Try a nearby city.'
      } catch {
        if (id === seq)
          result.textContent =
            'City search unavailable. Choose a quick pick below.'
      }
    }, 350)
  }
}
let map, marker
let mapBand = 'cloud'
const bandName = { cloud: 'Total', low: 'Low', mid: 'Mid', high: 'High' }
function mapPage() {
  if (!map) initCloudMap()
  map.invalidateSize()
  const h = hours[index]
  comparePlaces(h)
  all('[data-band]').forEach(button => {
    const key = button.dataset.band
    button.setAttribute('aria-pressed', String(key === mapBand))
    button.querySelector('b').textContent = measure(h, key)
  })
  if ($('#layerCaption')) $('#layerCaption').textContent = 'Hourly coverage at ' + site.name +
    ' · Map shows ' + bandName[mapBand].toLowerCase() + ' cloud cover'
  $('#cloudTime').textContent =
    dateText(h.t) + ' · ' + clock(h.t) + ' ' + shortZone(h.t)
  const ticks = $('#mapTicks')
  const k = [night, site.tz, prefs.military].join('/')
  if (ticks.dataset.timeline !== k) {
    ticks.dataset.timeline = k
    ticks.innerHTML = Array.from({ length: 5 }, (_, i) => {
      const j = Math.round(((hours.length - 1) * i) / 4),
        t = hours[j].t
      return (
        '<button data-tick="' +
        j +
        '" aria-label="' +
        dateText(t) +
        ' ' +
        timeLabel(t) +
        '">' +
        (prefs.military ? clock(t) : clock(t).replace(':00', '')) +
        '</button>'
      )
    }).join('')
    all('[data-tick]').forEach(
      (b) =>
        (b.onclick = () => {
          stopPlayback()
          setTime(+b.dataset.tick)
        }),
    )
  }
  $('#cloudHour').max = hours.length - 1
  $('#cloudHour').value = index
  $('#cloudHour').setAttribute(
    'aria-valuetext',
    dateText(h.t) + ' ' + timeLabel(h.t),
  )
  $('#cloudPrev').disabled = index === 0
  $('#cloudNext').disabled = index === hours.length - 1
  updateClouds()
}
function initCloudMap() {
  all('[data-band]').forEach(button => {
    button.onclick = () => {
      mapBand = button.dataset.band
      mapPage()
    }
  })
  map = L.map('world', {
    minZoom: 4,
    maxZoom: 11,
    fadeAnimation: false,
    worldCopyJump: true,
  }).setView([site.lat, site.lon], 8)
  const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    className: 'streets',
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map)
  const labels = L.layerGroup().addTo(map)
  function cityLabels() {
    labels.clearLayers()
    const positions = [],
      bounds = map.getBounds()
    for (const [name, lat, lon, min] of cities) {
      if (map.getZoom() < min - 1 || !bounds.contains([lat, lon])) continue
      const pt = map.latLngToContainerPoint([lat, lon])
      if (
        positions.some(
          (p) => Math.abs(pt.x - p.x) < 112 && Math.abs(pt.y - p.y) < 32,
        )
      )
        continue
      positions.push(pt)
      L.marker([lat, lon], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'city',
          html: esc(name),
          iconSize: [130, 20],
          iconAnchor: [65, -8],
        }),
      }).addTo(labels)
    }
  }
  cityLabels()
  map.on('moveend', cityLabels)
  marker = L.circleMarker([site.lat, site.lon], {
    interactive: false,
    color: '#fff',
    weight: 2,
    radius: 7,
    fillColor: '#9875ff',
    fillOpacity: 1,
  }).addTo(map)
  map.on('moveend resize', () => {
    if (page === 'map') updateClouds()
  })
  map.on('click', (e) => showEstimate(e.latlng))
  $('#center').onclick = () => map.setView([site.lat, site.lon], 8)
  $('#opacity').oninput = (e) => cloudLayer?.setOpacity(e.target.value / 100)
  $('#cloudHour').oninput = (e) => {
    stopPlayback()
    setTime(+e.target.value)
  }
  $('#cloudPrev').onclick = () => {
    stopPlayback()
    setTime(index - 1)
  }
  $('#cloudNext').onclick = () => {
    stopPlayback()
    setTime(index + 1)
  }
  $('#reloadMap').onclick = () => {
    comparison = null
    comparePlaces(hours[index], true)
    updateClouds(true)
    refresh(true)
  }
}
let cloudLayer, cloudPins, activeGrid, cloudDelay, controller, requestedKey
const grids = new Map()
function updateClouds(force = false) {
  const { x: w, y: h } = map.getSize()
  if (!w || !h) return
  const key = [
    'layers-v1',
    map.getZoom(),
    map.getPixelBounds().min.x,
    map.getPixelBounds().min.y,
    w,
    h,
  ].join('/')
  if (!force && requestedKey === key) return
  const grid = grids.get(key)
  if (!force && grid && (Date.now() - grid.loaded < 1800000 || (grid.retryAfter > Date.now() && Date.now() - grid.loaded < DAY))) {
    clearTimeout(cloudDelay)
    if (requestedKey !== key) controller?.abort()
    requestedKey = null
    paintClouds(grid)
    return
  }

  stopPlayback()
  requestedKey = key
  clearTimeout(cloudDelay)
  controller?.abort()
  controller = new AbortController()
  const current = controller
  const signal = current.signal
  activeGrid = null
  map.closePopup()
  cloudLayer?.remove()
  cloudPins?.clearLayers()
  $('#extremes').replaceChildren()
  $('#mapNote').textContent = 'Loading hourly cloud forecasts…'
  $('#playForecast').disabled = true
  $('#reloadMap').disabled = true
  const cols = w > 800 ? 9 : 5,
    rows = w > 800 ? 5 : 7
  const points = Array.from({ length: cols * rows }, (_, i) =>
    map.containerPointToLatLng([
      ((i % cols) * w) / (cols - 1),
      (Math.floor(i / cols) * h) / (rows - 1),
    ]),
  )
  const bounds = map.getBounds()
  const previous = read('lastMap', null)
  const backup =
    grid ||
    (previous?.key === key && previous.results?.length === points.length
      ? {
          points,
          cols,
          rows,
          bounds,
          loaded: previous.loaded,
          results: previous.results,
          cached: true,
        }
      : null)
  if (!force && backup && Date.now() - backup.loaded < 1800000) {
    grids.set(key, backup)
    requestedKey = null
    paintClouds(backup)
    return
  }
  cloudDelay = setTimeout(async () => {
    const timeout = setTimeout(() => {
      if (controller === current) current.abort()
    }, 18000)
    try {
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=' +
        points.map((p) => p.lat.toFixed(3)).join(',') +
        '&longitude=' +
        points.map((p) => p.wrap().lng.toFixed(3)).join(',') +
        '&hourly=' + cloudQuery + '&timeformat=unixtime&forecast_days=9&past_days=2'
      const results = await getJSON(url, signal)
      if (
        !Array.isArray(results) ||
        results.length !== points.length ||
        results.some((r) => !r.hourly?.cloud_cover)
      )
        throw Error('Incomplete data')
      if (signal.aborted || key !== requestedKey) return
      const entry = { points, results, cols, rows, bounds, loaded: Date.now() }
      save('lastMap', {
        key,
        loaded: entry.loaded,
        results: results.map(({ hourly }) => ({
          hourly: { ...hourly, time: [hourly.time[0]] },
        })),
      })
      grids.set(key, entry)
      if (grids.size > 8) grids.delete(grids.keys().next().value)
      paintClouds(entry)
    } catch (error) {
      if (activeGrid && controller === current) {
        console.error(error)
        $('#mapNote').textContent =
          'Map display interrupted. Refresh to redraw.'
        return
      }
      if (controller === current && requestedKey === key) {
        console.warn('Map request failed', error.message)
        if (backup && Date.now() - backup.loaded < DAY) {
          backup.cached = true
          backup.retryAfter = Date.now() + 60000
          grids.set(key, backup)
          paintClouds(backup)
        } else
          $('#mapNote').textContent =
            error.message === 'HTTP 429'
              ? 'Forecast request limit reached. Try again later.'
              : 'Cloud forecast temporarily unavailable. Refresh to try again.'
      }
    } finally {
      clearTimeout(timeout)
      if (controller === current && requestedKey === key) {
        requestedKey = null
        $('#reloadMap').disabled = false
      }
    }
  }, 450)
}
function paintClouds(grid) {
  $('#playForecast').disabled = false
  $('#reloadMap').disabled = false
  const t = hours[index].t
  if (activeGrid === grid && grid.t === t && grid.band === mapBand &&
      grid.site === site && grid.military === prefs.military) return
  const pinned = map._atlasPoint
  map.closePopup()
  cloudLayer?.remove()
  if (!cloudPins) cloudPins = L.layerGroup().addTo(map)
  cloudPins.clearLayers()
  activeGrid = grid
  grid.t = t
  grid.band = mapBand
  grid.site = site
  grid.military = prefs.military
  const { cols, rows, points, bounds } = grid
  const values = (grid.values = cloudValues(grid.results, t, mapBand))
  const ordered = values
    .map((v, i) => ({ v, i }))
    .filter((p) => p.v != null)
    .sort((a, b) => a.v - b.v)
  $('#extremes').replaceChildren()
  if (!ordered.length) {
    $('#mapNote').textContent = 'No data for this layer at this hour. Try another layer or hour.'
    return
  }
  const canvas = document.createElement('canvas')
  canvas.width = (cols - 1) * 48 + 1
  canvas.height = (rows - 1) * 48 + 1
  const ctx = canvas.getContext('2d'),
    image = ctx.createImageData(canvas.width, canvas.height)
  const palette = [
    [12, 35, 66],
    [17, 118, 136],
    [56, 197, 203],
    [170, 169, 251],
    [252, 246, 255],
  ]
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      const v = cloudAt(
        values,
        cols,
        rows,
        x / (canvas.width - 1),
        y / (canvas.height - 1),
      )
      if (v == null) continue
      const f = v / 25,
        i = Math.min(3, Math.floor(f)),
        k = (y * canvas.width + x) * 4
      for (let c = 0; c < 3; c++)
        image.data[k + c] =
          palette[i][c] + (f - i) * (palette[i + 1][c] - palette[i][c])
      image.data[k + 3] = 255
    }
  ctx.putImageData(image, 0, 0)
  cloudLayer = L.imageOverlay(canvas.toDataURL(), bounds, {
    opacity: $('#opacity').value / 100,
    interactive: false,
  }).addTo(map)
  const closest = (value) =>
    ordered
      .filter((p) => p.v === value)
      .sort(
        (a, b) =>
          points[a.i].distanceTo(map.getCenter()) -
          points[b.i].distanceTo(map.getCenter()),
      )[0]
  const low = closest(ordered[0].v),
    high = closest(ordered.at(-1).v)
  const positions = []
  if (high.v !== low.v) {
    for (const [p, tone] of [
      [low, '#88f6d3'],
      [high, '#f2d0ff'],
    ]) {
      const pos = map.latLngToContainerPoint(points[p.i])
      const x = clamp(pos.x, 38, map.getSize().x - 38),
        y = clamp(
          pos.y,
          20,
          map.getSize().y - (x > map.getSize().x - 205 ? 38 : 20),
        )
      const pt = L.point(x < 84 && y < 96 ? 88 : x, y)
      if (positions.some((other) => other.distanceTo(pt) < 58)) continue
      if (pt.distanceTo(map.latLngToContainerPoint(marker.getLatLng())) < 34)
        pt.y -= 35
      positions.push(pt)
      L.polyline([points[p.i], map.containerPointToLatLng(pt)], {
        interactive: false,
        color: tone,
        weight: 2,
      }).addTo(cloudPins)
      L.marker(map.containerPointToLatLng(pt), {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'cloudPin highlighted',
          html: '<span style="color:' + tone + '">' + p.v + '%</span>',
          iconSize: [56, 28],
        }),
      }).addTo(cloudPins)
    }
  }
  for (let i = 0; i < points.length; i++) {
    const x = i % cols,
      y = Math.floor(i / cols)
    if (
      x === 0 ||
      x === cols - 1 ||
      y === 0 ||
      y === rows - 1 ||
      values[i] == null ||
      ((x + y) % 2 && cols > 5)
    )
      continue
    const pt = map.latLngToContainerPoint(points[i])
    if (
      pt.distanceTo(map.latLngToContainerPoint(marker.getLatLng())) < 32 ||
      positions.some((p) => p.distanceTo(pt) < 58)
    )
      continue
    positions.push(pt)
    L.marker(points[i], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: 'cloudPin',
        html: values[i] + '%',
        iconSize: [52, 26],
      }),
    }).addTo(cloudPins)
  }
  const relative = (p) => {
    const place = nearbyName(points[p.i].wrap())
    if (place) return place
    const dx = (p.i % cols) - (cols - 1) / 2,
      dy = Math.floor(p.i / cols) - (rows - 1) / 2
    return (
      (dy < 0 ? 'North' : dy > 0 ? 'South' : '') +
        (dx < 0 ? 'west' : dx > 0 ? 'east' : '') || 'Centre'
    ).replace(/^./, (v) => v.toUpperCase())
  }
  for (const [label, p] of high.v === low.v
    ? [['All samples', ordered[Math.floor(ordered.length / 2)]]]
    : [
        ['Cloudiest', high],
        ['Clearest', low],
      ]) {
    const button = document.createElement('button')
    button.className = label.toLowerCase()
    button.innerHTML =
      label +
      ' <b>' +
      p.v +
      '%</b>' +
      (high.v === low.v ? '' : ' · ' + esc(relative(p)))
    button.onclick = () => showEstimate(points[p.i], p.v)
    $('#extremes').append(button)
  }
  $('#mapNote').textContent =
    ordered.length +
    ' forecast points · ' +
    site.tz +
    (grid.cached
      ? ' · Cached ' + dateText(grid.loaded) + ' '
      : ' · Retrieved ') +
    clock(grid.loaded)
  if (pinned && map.getBounds().contains(pinned)) showEstimate(pinned)
}
function showEstimate(pos, sampled) {
  const point = pos.wrap(),
    size = map.getSize(),
    p = map.latLngToContainerPoint(pos)
  const v =
    sampled ??
    (activeGrid
      ? cloudAt(
          activeGrid.values,
          activeGrid.cols,
          activeGrid.rows,
          p.x / size.x,
          p.y / size.y,
        )
      : null)
  const content = document.createElement('div')
  const placeName = nearbyName(point)
  content.innerHTML =
    '<b>' +
    (v == null ? 'No estimate' : Math.round(v) + '% ' + bandName[mapBand].toLowerCase() + ' cloud cover') +
    '</b>' +
    (placeName ? esc(placeName) + '<br>' : '') +
    dateText(hours[index].t) +
    ' · ' +
    timeLabel(hours[index].t) +
    '<br>' +
    point.lat.toFixed(3) +
    '°, ' +
    point.lng.toFixed(3) +
    '°<br><button class="btn">Explore this location</button>'
  content.querySelector('button').onclick = () =>
    coordinates(point.lat, point.lng)
  const anchor = L.point(
    clamp(p.x, 120, size.x - 120),
    clamp(p.y, 205, size.y - 5),
  )
  map.closePopup()
  map._atlasPoint = pos
  const highlight = L.circleMarker(pos, {
    radius: 12,
    color: '#fff',
    weight: 3,
    fillColor: '#6233fc',
    fillOpacity: 0.7,
    interactive: false,
  }).addTo(map)
  L.popup({
    autoPan: false,
    offset: [anchor.x - p.x, anchor.y - p.y],
    minWidth: 176,
  })
    .setLatLng(pos)
    .setContent(content)
    .on('remove', () => {
      highlight.remove()
      if (map._atlasPoint === pos) map._atlasPoint = null
    })
    .openOn(map)
}
let playing
function stopPlayback() {
  clearInterval(playing)
  playing = null
  const btn = $('#playForecast')
  btn.title = 'Play hourly forecast'
  btn.setAttribute('aria-label', btn.title)
  btn.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M4 2L18 10L4 18Z"/></svg>'
}
$('#playForecast').onclick = () => {
  if (playing) return stopPlayback()
  if (index === hours.length - 1) setTime(0)
  const btn = $('#playForecast')
  btn.title = 'Pause hourly forecast'
  btn.setAttribute('aria-label', btn.title)
  btn.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M4 3H8V17H4ZM12 3H16V17H12Z"/></svg>'
  playing = setInterval(() => {
    if (page !== 'map' || !activeGrid || document.hidden) return stopPlayback()
    setTime(index + 1)
    if (index >= hours.length - 1) stopPlayback()
  }, 1500)
}
SpotAccess.install($('#spotCards'))
$('#spotRetry').onclick = () => MoonSpots.update(hours[index], true)
buildNight(currentNight())
route()
refresh()
