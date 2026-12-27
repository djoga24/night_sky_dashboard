// Local map analysis. Tile-local points become metres east/north of the selected location.
const MoonSpots = (() => {
  const RAD = Math.PI / 180,
    world = 40075016.69
  const active = (target, score) =>
    target === 'Moon' && Number.isFinite(score) && score > 60
  const range = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  const zero = { x: 0, y: 0 }
  const bridges = [
    ['Corktown Footbridge', 45.42055, -75.68453],
    ['Flora Footbridge', 45.40514, -75.68107],
    ['Adàwe Crossing', 45.42645, -75.66991],
  ]
  function frame(location, z = 14) {
    const n = 2 ** z,
      scale = (world * Math.cos(location.lat * RAD)) / n
    const cx = (n * (location.lon + 180)) / 360,
      cy = (n * (1 - Math.asinh(Math.tan(location.lat * RAD)) / Math.PI)) / 2
    const project = (lat, lon) => ({
      x: ((((lon - location.lon + 540) % 360) - 180) * n * scale) / 360,
      y:
        (cy - (n * (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI)) / 2) *
        scale,
    })
    const reverse = ({ x, y }) => ({
      lon: ((((cx + x / scale) * 360) / n + 360) % 360) - 180,
      lat:
        Math.atan(Math.sinh(Math.PI * (1 - (2 * (cy - y / scale)) / n))) / RAD,
    })
    const tiles = []
    for (let x = Math.floor(cx) - 1; x <= Math.floor(cx) + 1; x++)
      for (let y = Math.floor(cy) - 1; y <= Math.floor(cy) + 1; y++) {
        if (y < 0 || y >= n) continue
        tiles.push({
          x,
          y,
          z,
          tx: (x + n) % n,
          dist: Math.hypot(x + 0.5 - cx, y + 0.5 - cy),
          left: (x - cx) * scale,
          top: (cy - y) * scale,
          scale,
        })
      }
    return { project, reverse, tiles: tiles.sort((a, b) => a.dist - b.dist) }
  }
  function candidates(location) {
    const coords = frame(location)
    const sites = [],
      shapes = [],
      coverage = []
    for (const [name, lat, lon] of bridges) {
      const point = coords.project(lat, lon)
      if (range(point, zero) < 23000)
        sites.push({
          name,
          lat,
          lon,
          ...point,
          kind: 'Footbridge',
          local: true,
        })
    }
    return { sites, shapes, coverage, coords }
  }
  function readTile(area, t, buf) {
    const layers = MoonTiles.decode(buf)
    const paths = [],
      landmarks = []
    const detail = t.z === 14
    if (detail) area.coverage.push(t)
    for (const key of detail
      ? [
          'poi',
          'transportation_name',
          'transportation',
          'building',
          'water',
          'landcover',
          'landuse',
        ]
      : ['poi', 'transportation_name']) {
      const layer = layers[key]
      if (!layer) continue
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i),
          p = f.properties,
          c = p.class,
          sub = p.subclass
        const point = (q) => ({
          x: t.left + (q.x * t.scale) / f.extent,
          y: t.top - (q.y * t.scale) / f.extent,
        })
        if (key === 'transportation_name' && p.class !== 'path') {
          SpotAccess.roads(area, t, f, point)
          continue
        }
        if (key === 'transportation') {
          if (
            c !== 'path' ||
            !['footway', 'pedestrian'].includes(sub) ||
            p.indoor ||
            p.brunnel === 'tunnel' ||
            p.foot === 'no' ||
            ['private', 'no', 'customers'].includes(p.access)
          )
            continue
          for (const line of f.loadGeometry()) {
            if (line.length < 2) continue
            const a = point(line[0]),
              b = point(line.at(-1))
            if (range(a, b) < 30) continue
            const mid =
              line.length === 2
                ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
                : point(line[Math.floor(line.length / 2)])
            paths.push({
              ...mid,
              kind: p.brunnel === 'bridge' ? 'Footbridge' : 'Walkway',
            })
          }
          continue
        }
        if (key === 'poi' || key === 'transportation_name') {
          const name = p['name:en'] || p.name
          if (
            !name ||
            p.indoor ||
            /private|cliff|precipice|cemetery|danger|members only|dog park|cemetery|construction|closed|military|school|off.leash|parking lot/i.test(
              name,
            )
          )
            continue
          if (
            key === 'poi' &&
            [
              'museum',
              'library',
              'monument',
              'town_hall',
              'theatre',
              'art_gallery',
              'attraction',
              'park',
              'ferry_terminal',
              'railway',
            ].includes(c)
          ) {
            const a = f.loadGeometry()[0]?.[0]
            if (a) landmarks.push({ ...point(a), name, park: c === 'park' })
          }
          const kind =
            key === 'transportation_name'
              ? c === 'path' &&
                /footbridge|pedestrian bridge|passerelle|adàwe crossing/i.test(
                  name,
                )
                ? 'Footbridge'
                : null
              : sub === 'viewpoint'
                ? 'Viewpoint'
                : sub === 'park'
                  ? 'Park'
                  : sub === 'beach'
                    ? 'Beach'
                    : sub === 'square'
                      ? 'Square'
                      : null
          if (!kind) continue
          const line = f.loadGeometry().sort((a, b) => b.length - a.length)[0]
          if (!line?.length) continue
          const a = point(line[Math.floor((line.length - 1) / 2)]),
            b = point(line[Math.floor(line.length / 2)])
          const pos = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          if (range(pos, zero) > 15000) continue
          area.sites.push({ ...area.coords.reverse(pos), ...pos, name, kind })
          continue
        }
        if (f.type !== 3) continue
        const type =
          key === 'building'
            ? 'building'
            : key === 'water' && c !== 'swimming_pool'
              ? 'water'
              : key === 'landcover' && ['wood', 'forest'].includes(c)
                ? 'trees'
                : (key === 'landcover' &&
                      ['grass', 'grassland', 'sand'].includes(c)) ||
                    (key === 'landuse' && c === 'pitch')
                  ? 'field'
                  : null
        if (!type) continue
        const rings = f.loadGeometry().map((line) => line.map(point))
        let l = Infinity,
          r = -Infinity,
          b = Infinity,
          u = -Infinity
        for (const ring of rings)
          for (const q of ring) {
            l = Math.min(l, q.x)
            r = Math.max(r, q.x)
            u = Math.max(u, q.y)
            b = Math.min(b, q.y)
          }
        area.shapes.push({
          l,
          r,
          b,
          u,
          rings,
          type,
          height:
            type === 'building'
              ? p.render_height > 0
                ? p.render_height
                : 9
              : type === 'trees'
                ? 15
                : 0,
        })
      }
    }
    // Give actual mapped pedestrian features a recognizable reference point.
    for (const path of paths) {
      let closest = null,
        distance = 200
      for (const land of landmarks) {
        const metres = range(path, land)
        if (metres < distance) {
          closest = land
          distance = metres
        }
      }
      if (!closest) continue
      const name = 'Near ' + closest.name
      area.sites.push({
        ...path,
        ...area.coords.reverse(path),
        name,
        reference: closest.name,
        nearPark: closest.park,
      })
    }
  }
  function inside(x, y, shape) {
    if (x < shape.l || x > shape.r || y < shape.b || y > shape.u) return false
    let hit = false
    for (const ring of shape.rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i],
          b = ring[j]
        if (
          a.y > y !== b.y > y &&
          x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
        )
          hit = !hit
      }
    }
    return hit
  }
  // Sample a narrow fan around the true azimuth. Compare estimated obstacle
  // heights with the elevation of the sight line, assuming level ground.
  function survey(p, moon, area) {
    const nearby = area.shapes.filter(
      (s) =>
        s.l < p.x + 190 &&
        s.r > p.x - 190 &&
        s.b < p.y + 190 &&
        s.u > p.y - 190,
    )
    let water = 0,
      field = 0,
      blocked = 0,
      checked = 0
    for (const delta of [-10, 0, 10]) {
      const angle = (moon.azimuth + delta) * RAD
      let obstructed = false
      for (const d of [8, 16, 25, 36, 50, 70, 95, 130, 180]) {
        const x = p.x + d * Math.sin(angle),
          y = p.y + d * Math.cos(angle)
        if (
          !area.coverage.some(
            (t) =>
              x >= t.left &&
              x <= t.left + t.scale &&
              y <= t.top &&
              y >= t.top - t.scale,
          )
        )
          continue
        checked++
        const height = 1.6 + d * Math.tan(moon.altitude * RAD)
        let surface = ''
        for (const s of nearby) {
          if (!inside(x, y, s)) continue
          if (s.height > height) obstructed = true
          if (s.type === 'water' || s.type === 'field') surface = s.type
        }
        if (surface === 'water') water++
        else if (surface === 'field') field++
      }
      if (obstructed) blocked += delta === 0 ? 2 : 1
    }
    return { checked, water, field, blocked }
  }
  function eligible(area, t, location) {
    const time = new Intl.DateTimeFormat('en-US', {
      timeZone: location.tz,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(t)
    const late = Number(time) >= 23 || Number(time) < 5
    const seen = []
    const priority = (p) =>
      p.local
        ? 4
        : p.access?.type === 'civic'
          ? 3.5
          : p.kind === 'Footbridge' && !p.reference
            ? 3
            : late && p.reference
              ? 2
              : p.reference
                ? 0
                : 1
    for (const p of [...area.sites].sort(
      (a, b) => priority(b) - priority(a) || range(a, zero) - range(b, zero),
    )) {
      const ottawa =
        p.lat > 45.12 &&
        p.lat < 45.47 &&
        p.lon > -76.05 &&
        p.lon < -75.43 &&
        location.tz === 'America/Toronto'
      if (
        late &&
        (ottawa || p.access?.type === 'civic') &&
        (p.kind === 'Park' || p.nearPark)
      )
        continue
      if (
        seen.some(
          (other) =>
            (other.reference || other.name).toLowerCase() ===
              (p.reference || p.name).toLowerCase() || range(p, other) < 150,
        )
      )
        continue
      seen.push({ ...p, late })
      if (seen.length >= 65) break
    }
    return seen
  }
  function shortlist(area, h, location) {
    const ranked = []
    for (const p of eligible(area, h.t, location).slice(0, 65)) {
      const dist = range(p, zero)
      const moon = horizontal('Moon', h.t, new A.Observer(p.lat, p.lon, 0))
      if (moon.altitude < 5) continue
      const view = survey(p, moon, area)
      if (view.blocked >= 2) continue
      if (
        p.kind !== 'Footbridge' &&
        area.shapes.some(
          (s) => ['building', 'water'].includes(s.type) && inside(p.x, p.y, s),
        )
      )
        continue
      const openness = Math.min(18, (view.water + view.field) * 1.1)
      const base =
        {
          Footbridge: 18,
          Viewpoint: 14,
          Beach: 10,
          Square: 8,
          Park: p.late ? -9 : 5,
          Walkway: p.late ? 11 : 2,
        }[p.kind] +
        (p.local ? 5 : 0) +
        (p.access?.type === 'civic'
          ? 13
          : p.access?.type === 'entrance'
            ? 9
            : p.access
              ? 2
              : -7) -
        (p.reference && p.kind === 'Footbridge' ? 5 : 0)
      const merit =
        base -
        (p.access?.metres || 0) / 75 +
        openness +
        (view.checked >= 20 ? 4 : 0) -
        view.blocked * 8 -
        7 * Math.log1p(dist / 1000)
      ranked.push({ ...p, dist, view, merit, moon })
    }
    return ranked
      .sort((a, b) => b.merit - a.merit || a.dist - b.dist)
      .slice(0, 8)
  }
  function finish(list, data, t) {
    return list
      .map((p, i) => {
        const hourly = data?.[i]?.hourly
        const h = hourly
          ? sampleHour(t, new A.Observer(p.lat, p.lon, 0), hourly)
          : null
        const score = h?.score ?? null
        return {
          ...p,
          cloud: h?.cloud ?? null,
          score,
          rank: p.merit + (score == null ? -12 : (score - 60) * 0.55),
        }
      })
      .filter((p) => p.score == null || p.score > 60)
      .sort(
        (a, b) =>
          Number(a.score == null) - Number(b.score == null) ||
          Number(!a.access) - Number(!b.access) ||
          b.rank - a.rank,
      )
      .filter(
        (p, i, all) =>
          !p.access ||
          all.findIndex((q) => q.access?.text === p.access.text) === i,
      )
      .slice(0, 3)
  }
  let tileSource,
    areaKey = '',
    areaJob,
    lastToken = 0,
    displayKey = '',
    weatherCache = new Map()
  async function sourceURL() {
    if (!tileSource)
      tileSource = getJSON(
        'https://tiles.openfreemap.org/planet',
        AbortSignal.timeout(7000),
      )
        .then((j) => {
          const template = j.tiles[0]
          if (!template.startsWith('https://tiles.openfreemap.org/'))
            throw Error('Unknown tiles')
          return template
        })
        .catch((e) => {
          tileSource = null
          throw e
        })
    return tileSource
  }
  async function discover(location, signal) {
    const area = candidates(location)
    if (Math.abs(location.lat) > 85) return area
    try {
      const url = await sourceURL()
      async function batch(tiles) {
        await Promise.allSettled(
          tiles.map(async (t) => {
            const endpoint = url
              .replace('{z}', t.z)
              .replace('{x}', t.tx)
              .replace('{y}', t.y)
            const r = await fetch(endpoint, {
              signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
            })
            if (!r.ok) throw Error('Tile unavailable')
            const buf = await r.arrayBuffer()
            if (!signal.aborted) readTile(area, t, new Uint8Array(buf))
          }),
        )
      }
      await batch(area.coords.tiles.slice(0, 4))
      if (!signal.aborted && area.sites.filter((p) => !p.local).length < 6)
        await batch(frame(location, 12).tiles.slice(0, 4))
    } catch {}
    if (!signal.aborted) SpotAccess.assign(area, location)
    return area
  }
  function reason(p) {
    const v = p.view,
      bearing = windNames[Math.round(p.moon.azimuth / 22.5) % 16]
    if (v.blocked)
      return (
        'Possible obstruction toward ' +
        bearing +
        '. Check the sightline on arrival.'
      )
    if (v.water >= 4)
      return 'Water to the ' + bearing + ' may offer a wider view of the sky.'
    if (v.field >= 4)
      return (
        'Open ground is mapped to the ' + bearing + ', in the Moon’s direction.'
      )
    if (p.kind === 'Footbridge')
      return (
        'From the pedestrian crossing, face ' +
        bearing +
        ' and look above the railing.'
      )
    if (p.kind === 'Walkway')
      return (
        'From the mapped walkway, look ' +
        bearing +
        ' for a gap between trees or buildings.'
      )
    if (p.kind === 'Viewpoint')
      return 'Mapped lookout. Check that the view opens toward ' + bearing + '.'
    return 'Look for a public spot with open sky toward ' + bearing + '.'
  }
  function card(p, i) {
    const unit = prefs.imperial ? ' mi' : ' km'
    const distance =
      (p.dist / (prefs.imperial ? 1609.344 : 1000)).toFixed(1) + unit
    const az = Math.round(p.moon.azimuth) % 360
    return (
      '<article class="moonPick"><div class="pickMeta"><b>0' +
      (i + 1) +
      '</b>' +
      p.kind +
      ' · ' +
      distance +
      '</div><h3>' +
      esc(p.name) +
      '</h3>' +
      SpotAccess.render(p) +
      '<div class="aimLine">' +
      icon('compass') +
      direction(p.moon.azimuth) +
      ' ' +
      az +
      '° · ' +
      Math.round(p.moon.altitude) +
      '° up</div><p>' +
      reason(p) +
      (p.kind === 'Park' ? ' Check park hours.' : '') +
      '</p><div class="pickBottom"><small>' +
      (p.score == null
        ? 'Forecast unavailable'
        : p.cloud + '% cloud · ' + p.score + '/100') +
      '</small></div></article>'
    )
  }
  let controller
  function update(h, force = false) {
    const panel = $('#moonSpots')
    if (page !== 'overview' || !active(prefs.target, h.score)) {
      panel.hidden = true
      displayKey = ''
      lastToken++
      return
    }
    const loc = { ...site },
      key = placeKey(loc)
    const id = [key, h.t, forecastTime, prefs.imperial, prefs.military].join(
      '/',
    )
    if (!force && displayKey === id && !panel.hidden) return
    displayKey = id
    const token = ++lastToken
    panel.hidden = false
    $('#spotWhen').textContent =
      loc.name + ' · ' + dateText(h.t) + ' · ' + timeLabel(h.t)
    $('#spotCards').replaceChildren()
    $('#spotState').textContent =
      'Checking nearby places and the Moon’s direction…'
    $('#spotRetry').hidden = true
    if (force || areaKey !== key || !areaJob) {
      controller?.abort()
      controller = new AbortController()
      areaKey = key
      areaJob = discover(loc, controller.signal)
    }
    const current = () =>
      token === lastToken &&
      page === 'overview' &&
      active(prefs.target, hours[index].score) &&
      placeKey(site) === key &&
      hours[index].t === h.t
    areaJob
      .then(async (area) => {
        if (!current()) return
        const list = shortlist(area, h, loc)
        let data
        if (list.length) {
          $('#spotState').textContent =
            'Comparing cloud forecasts at nearby spots…'
          const ordered = [...list].sort((a, b) =>
            placeKey(a).localeCompare(placeKey(b)),
          )
          const coords = ordered.map(placeKey).join('|')
          let entry = weatherCache.get(coords)
          if (force || !entry || Date.now() - entry.ts >= 600000) {
            const url = weatherURL({
              lat: ordered.map((p) => p.lat.toFixed(5)).join(','),
              lon: ordered.map((p) => p.lon.toFixed(5)).join(','),
            })
            entry = {
              ts: Date.now(),
              job: getJSON(url)
                .then((x) => (Array.isArray(x) ? x : [x]))
                .catch(() => {
                  if (weatherCache.get(coords) === entry)
                    weatherCache.delete(coords)
                  return null
                }),
            }
            if (weatherCache.size >= 12)
              weatherCache.delete(weatherCache.keys().next().value)
            weatherCache.set(coords, entry)
          }
          const response = await entry.job
          if (response?.length === list.length)
            data = list.map((p) => response[ordered.indexOf(p)])
        }
        if (!current()) return
        const picks = finish(list, data, h.t)
        $('#spotCards').innerHTML = picks.map(card).join('')
        void SpotAccess.enrich(picks, current, $('#spotCards'))
        const missing = picks.some((p) => p.score == null)
        $('#spotState').textContent = !list.length
          ? area.coverage.length
            ? 'No suitable mapped locations found nearby for this hour. Try another location or hour.'
            : 'Nearby map data unavailable. Retry to check again.'
          : !picks.length
            ? 'None of the nearby candidates scored above 60 at this hour. Try a different time.'
            : (picks.length < 3
                ? 'Only ' +
                  picks.length +
                  ' nearby ' +
                  (picks.length === 1 ? 'candidate' : 'candidates') +
                  ' found. '
                : '') +
              (missing
                ? 'Some picks use map data alone. Check the weather before leaving.'
                : '')
        $('#spotRetry').hidden = picks.length === 3 && !missing
      })
      .catch(() => {
        if (!current()) return
        $('#spotState').textContent =
          'Unable to check nearby places. Please retry.'
        $('#spotRetry').hidden = false
      })
  }
  return {
    active,
    frame,
    readTile,
    candidates,
    eligible,
    survey,
    shortlist,
    finish,
    update,
    card,
  }
})()
