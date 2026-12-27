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
      if (metres({ lat, lon }, location) <= radius * 1000)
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
          if (['motorway', 'trunk', 'primary', 'secondary'].includes(c)) {
            for (const line of f.loadGeometry())
              for (let j = 1; j < line.length; j++)
                (area.roads ??= []).push([point(line[j - 1]), point(line[j])])
          }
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
          if (range(pos, zero) > (area.limit || 15000) * 1.05) continue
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
  // Intersect the ray with each ring edge, including narrow strips between samples.
  function woodlandDistance(p, s, ux, uy) {
    if (inside(p.x, p.y, s)) return 0
    let nearest = Infinity
    for (const ring of s.rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j],
          b = ring[i],
          dx = b.x - a.x,
          dy = b.y - a.y
        const det = ux * dy - uy * dx
        if (Math.abs(det) < 1e-9) continue
        const x = a.x - p.x,
          y = a.y - p.y
        const d = (x * dy - y * dx) / det,
          u = (x * uy - y * ux) / det
        if (d >= 0 && u >= 0 && u <= 1) nearest = Math.min(nearest, d)
      }
    }
    return nearest
  }
  function canopy(p, moon, woods, trees = []) {
    const slope = Math.tan(moon.altitude * RAD)
    let hit = false,
      edges = 0,
      near = false
    const local = trees.filter((t) => range(p, t) <= 180)
    for (const offset of [0, -3, 3, -7, 7, -12, 12]) {
      const a = (moon.azimuth + offset) * RAD,
        ux = Math.sin(a),
        uy = Math.cos(a)
      let blocked = false
      function check(d, h) {
        if (d > 180) return
        const line = 1.6 + d * slope
        if (line <= h) blocked = true
        else if (!offset && line <= h + 3) near = true
      }
      for (const s of woods) check(woodlandDistance(p, s, ux, uy), s.height)
      for (const t of local) {
        const dx = t.x - p.x,
          dy = t.y - p.y
        const cross = dx * uy - dy * ux
        if (Math.abs(cross) > t.radius) continue
        const along = dx * ux + dy * uy,
          half = Math.sqrt(t.radius ** 2 - cross ** 2)
        if (along + half >= 0) check(Math.max(0, along - half), t.height)
      }
      if (blocked) {
        if (offset === 0) hit = true
        else edges++
      }
    }
    return { hit, edges, near, local: local.length }
  }
  // Query public candidate pins only. Never send the observer's GPS fix.
  async function inventory(list, area, signal) {
    const pts = list
      .filter(
        (p) => p.lat > 44.9 && p.lat < 45.7 && p.lon > -76.5 && p.lon < -75.1,
      )
      .map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)])
      .sort()
    if (!pts.length) return null
    const geometry = JSON.stringify({ points: pts })
    // Above 13 degrees even a tall estimated crown clears the ray within 100 m.
    const radius = list.every((p) => p.moon?.altitude >= 13) ? 100 : 180
    const key = radius + geometry
    const cache = (area.inventory ??= new Map())
    if (cache.has(key)) return cache.get(key)
    const job = (async () => {
      const trees = []
      const stop = AbortSignal.any([signal, AbortSignal.timeout(5500)])
      try {
        for (let offset = 0; offset < 4000; offset += 1000) {
          const params = new URLSearchParams({
            geometry,
            geometryType: 'esriGeometryMultipoint',
            inSR: 4326,
            distance: radius,
            units: 'esriSRUnit_Meter',
            outSR: 4326,
            outFields: 'DBH',
            orderByFields: 'OBJECTID',
            resultOffset: offset,
            resultRecordCount: 1000,
            f: 'json',
          })
          const r = await fetch(
            'https://maps.ottawa.ca/arcgis/rest/services/Forestry/MapServer/0/query?' +
              params,
            { signal: stop, referrerPolicy: 'no-referrer' },
          )
          if (!r.ok) break
          const json = await r.json()
          if (!Array.isArray(json.features)) break
          for (const f of json.features) {
            const g = f.geometry
            if (!Number.isFinite(g?.x) || !Number.isFinite(g?.y)) continue
            // Heuristic size classes, not measured crown dimensions.
            const dbh = f.attributes?.DBH
            const [height, radius] =
              dbh > 0 && dbh < 12 ? [5, 1.5] : dbh >= 40 ? [18, 5] : [12, 3]
            trees.push({ ...area.coords.project(g.y, g.x), height, radius })
          }
          if (!json.exceededTransferLimit) return { trees, complete: true }
        }
      } catch {}
      cache.delete(key)
      return { trees, complete: false }
    })()
    if (cache.size >= 10) cache.delete(cache.keys().next().value)
    cache.set(key, job)
    return job
  }
  function treeNote(v) {
    const c = v.canopy
    const limited = v.checked < 27
    const risk = c.edges
      ? 'Branches near sightline'
      : c.near
        ? 'Moon may skim the treetops'
        : limited && !c.local
          ? 'Limited map coverage'
          : 'No mapped blockage'
    const detail =
      v.inventory && c.local
        ? v.checked
          ? 'Woods + city trees'
          : 'City trees only'
        : v.checked
          ? 'Mapped woods only'
          : 'Woodland data unavailable'
    return (
      '<div class="treeNote"><strong style="color:' +
      (c.edges || c.near ? '#ffce95' : '#bdded7') +
      '">Trees · ' +
      risk +
      '</strong><br><small>' +
      detail +
      (limited || v.partial ? ' · Partial coverage' : '') +
      ' · Estimate</small></div>'
    )
  }
  function survey(p, moon, area, inventoryData) {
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
          if (s.type !== 'trees' && s.height > height) obstructed = true
          if (s.type === 'water' || s.type === 'field') surface = s.type
        }
        if (surface === 'water') water++
        else if (surface === 'field') field++
      }
      if (obstructed) blocked += delta === 0 ? 2 : 1
    }
    const trees = canopy(
      p,
      moon,
      nearby.filter((s) => s.type === 'trees'),
      inventoryData?.trees,
    )
    if (trees.hit) blocked += 2
    return {
      checked,
      water,
      field,
      blocked,
      canopy: trees,
      inventory: !!inventoryData,
      partial: inventoryData?.complete === false,
    }
  }
  const radii = [5, 10, 20, 40]
  let radius = radii.includes(read('moonRadius', 10))
    ? read('moonRadius', 10)
    : 10
  const clamp01 = (x) => Math.max(0, Math.min(1, x))
  function metres(a, b) {
    const h =
      Math.sin(((a.lat - b.lat) * RAD) / 2) ** 2 +
      Math.cos(a.lat * RAD) *
        Math.cos(b.lat * RAD) *
        Math.sin(((a.lon - b.lon) * RAD) / 2) ** 2
    return 12742000 * Math.asin(Math.sqrt(clamp01(h)))
  }
  function labelRadius(km) {
    return prefs.imperial ? (km / 1.609344).toFixed(1) + ' mi' : km + ' km'
  }
  function configureRadius() {
    const input = $('#moonRadius')
    if (!input) return
    function show(km) {
      $('#radiusValue').textContent = labelRadius(km)
      input.setAttribute('aria-valuetext', labelRadius(km))
    }
    input.value = radii.indexOf(radius)
    show(radius)
    const options = $('#radiusSteps')
    options.replaceChildren()
    for (const [i, km] of radii.entries()) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = labelRadius(km)
      b.setAttribute('aria-pressed', String(km === radius))
      b.onclick = () => {
        input.value = i
        input.onchange()
      }
      options.append(b)
    }
    input.oninput = () => show(radii[input.value])
    input.onchange = () => {
      radius = radii[input.value]
      save('moonRadius', radius)
      update(hours[index])
    }
  }
  // NASA's rendered Black Marble mosaic is a relative brightness proxy.
  const lightCache = new Map()
  async function loadLights(area, signal) {
    const f = frame(area.origin, 8)
    const pixels = new Map()
    area.darkness = (p) => {
      const q = f.project(p.lat, p.lon)
      const tile = f.tiles.find(
        (t) =>
          q.x >= t.left &&
          q.x < t.left + t.scale &&
          q.y <= t.top &&
          q.y > t.top - t.scale,
      )
      const data = pixels.get(tile)
      if (!data) return null
      const x = Math.floor(((q.x - tile.left) * 256) / tile.scale),
        y = Math.floor(((tile.top - q.y) * 256) / tile.scale)
      let sum = 0,
        n = 0
      for (let i = Math.max(0, x - 2); i <= Math.min(x + 2, 255); i++)
        for (let j = Math.max(0, y - 2); j <= Math.min(y + 2, 255); j++) {
          const k = (j * 256 + i) * 4
          if (!data[k + 3]) continue
          const w = 1 / (1 + (x - i) ** 2 + (y - j) ** 2)
          sum += w * (data[k] * 0.3 + data[k + 1] * 0.6 + data[k + 2] * 0.1)
          n += w
        }
      return n ? clamp01((245 - sum / n) / 225) : null
    }
    await Promise.allSettled(
      f.tiles
        .filter(
          (t) =>
            Math.hypot(
              Math.max(0, t.left, -t.left - t.scale),
              Math.max(0, -t.top, t.top - t.scale),
            ) <
            area.limit * 1.05,
        )
        .map(async (t) => {
          const key = t.y + '/' + t.tx
          if (!lightCache.has(key)) {
            const url =
              'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/8/' +
              key +
              '.png'
            const r = await fetch(url, {
              signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
            })
            if (!r.ok) return
            const image = await createImageBitmap(await r.blob())
            const canvas = document.createElement('canvas')
            canvas.width = canvas.height = 256
            const ctx = canvas.getContext('2d')
            ctx.drawImage(image, 0, 0, 256, 256)
            image.close()
            if (lightCache.size >= 16)
              lightCache.delete(lightCache.keys().next().value)
            lightCache.set(key, ctx.getImageData(0, 0, 256, 256).data)
          }
          pixels.set(t, lightCache.get(key))
        }),
    )
  }
  // Spend the extra map requests on distinct outlying places, never on alternate park pins.
  function outerTiles(area, initial) {
    const { coords, origin, limit } = area
    const choices = []
    for (const [, , lat, lon] of ottawaParks) {
      if (Math.abs(lat - origin.lat) > 0.5 || Math.abs(lon - origin.lon) > 0.8)
        continue
      const q = { lat, lon, ...coords.project(lat, lon) }
      if (metres(q, origin) <= limit) choices.push(q)
    }
    const municipal = choices.length > 10
    if (!municipal) {
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12,
          d = limit * (i % 2 ? 0.85 : 0.56)
        const q = { x: d * Math.cos(a), y: d * Math.sin(a) }
        choices.push({ ...q, ...coords.reverse(q) })
      }
    }
    for (const q of choices) {
      const dark = area.darkness(q)
      q.priority = municipal
        ? (dark ?? 0.35)
        : dark == null
          ? 0.35
          : 1 - Math.abs(dark - 0.68)
      q.priority -= (0.2 * range(q, zero)) / limit
    }
    const result = [],
      seen = new Set(initial.map((t) => t.tx + '/' + t.y))
    const base = coords.tiles[0]
    const crossings = area.sites.filter((p) => p.local)
    let otherTiles = 0
    for (const q of [
      ...crossings,
      ...choices.sort((a, b) => b.priority - a.priority),
    ]) {
      if (
        !q.local &&
        result.some((t) => !t.center.local && range(t.center, q) < limit * 0.19)
      )
        continue
      const dx = Math.floor((q.x - base.left) / base.scale),
        dy = Math.floor((base.top - q.y) / base.scale)
      const t = {
        ...base,
        tx: (base.tx + dx + 16384) % 16384,
        x: base.x + dx,
        y: base.y + dy,
        left: base.left + dx * base.scale,
        top: base.top - dy * base.scale,
        center: q,
      }
      const key = t.tx + '/' + t.y
      if (seen.has(key) || t.y < 0 || t.y >= 16384) continue
      seen.add(key)
      result.push(t)
      if (!q.local && ++otherTiles === 6) break
    }
    return result
  }
  function surroundings(p, area) {
    const dark = area.darkness?.(p) ?? null
    // Count mapped buildings and major road segments within 300 m.
    const covered = area.coverage.some(
      (t) =>
        p.x >= t.left &&
        p.x <= t.left + t.scale &&
        p.y <= t.top &&
        p.y >= t.top - t.scale,
    )
    if (!covered) return { dark, rural: null }
    let density = 0
    for (const s of area.shapes) {
      if (
        s.type !== 'building' ||
        s.l > p.x + 300 ||
        s.r < p.x - 300 ||
        s.u < p.y - 300 ||
        s.b > p.y + 300
      )
        continue
      const d = Math.hypot(
        Math.max(0, s.l - p.x, p.x - s.r),
        Math.max(0, s.b - p.y, p.y - s.u),
      )
      if (d < 300)
        density +=
          (1 - d / 300) * Math.min(8, 1 + ((s.r - s.l) * (s.u - s.b)) / 900)
    }
    for (const [a, b] of area.roads || []) {
      if (
        (a.x > p.x + 300 && b.x > p.x + 300) ||
        (a.x < p.x - 300 && b.x < p.x - 300) ||
        (a.y > p.y + 300 && b.y > p.y + 300) ||
        (a.y < p.y - 300 && b.y < p.y - 300)
      )
        continue
      const dx = b.x - a.x,
        dy = b.y - a.y
      const u = clamp01(
        ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
      )
      const d = Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy)
      if (d < 300)
        density += (Math.min(300, Math.hypot(dx, dy)) * (1 - d / 300)) / 20
    }
    return { dark, rural: 1 / (1 + density / 15) }
  }
  function settingLabel(p) {
    const light =
      p.dark == null
        ? 'Light data unavailable'
        : p.dark >= 0.65
          ? 'Darker skies'
          : p.dark >= 0.35
            ? 'Moderate lighting'
            : 'Brighter skies'
    const land =
      p.rural == null
        ? 'Limited map detail'
        : p.rural >= 0.65
          ? 'Sparse development'
          : p.rural >= 0.35
            ? 'Mixed surroundings'
            : 'Built-up area'
    return (
      '<div style="color:#c6bcff;font-size:13px;font-weight:600">' +
      light +
      ' · ' +
      land +
      '</div>'
    )
  }
  function treePoints(view) {
    return Math.max(
      0,
      (view.checked >= 20 || view.canopy.local ? 15 : 6) -
        view.canopy.edges * 2 -
        (view.canopy.near ? 4 : 0),
    )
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
    const pool = area.sites.filter(
      (p) => !area.limit || metres(p, location) <= area.limit,
    )
    for (const p of pool) p.identity = (p.reference || p.name).toLowerCase()
    const names = new Set()
    for (const p of pool.sort(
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
        names.has(p.identity) ||
        seen.some(
          (other) =>
            p.x > other.x - 150 && p.x < other.x + 150 && range(p, other) < 150,
        )
      )
        continue
      names.add(p.identity)
      seen.push({ ...p, late })
    }
    if (!area.limit) return seen
    for (const p of seen) {
      p.dist = metres(p, location)
      p.dark = area.darkness?.(p) ?? null
      p.covered = area.coverage.some(
        (t) =>
          p.x >= t.left &&
          p.x <= t.left + t.scale &&
          p.y <= t.top &&
          p.y >= t.top - t.scale,
      )
      p.pre =
        (p.dark ?? 0.2) * 10 +
        (p.covered ? 18 : 0) +
        priority(p) -
        (5 * p.dist) / area.limit
    }
    const nearest = [...seen].sort((a, b) => a.dist - b.dist).slice(0, 12)
    return [
      ...new Set([
        ...seen.filter((p) => p.local),
        ...nearest,
        ...seen.sort((a, b) => b.pre - a.pre),
      ]),
    ].slice(0, 65)
  }
  function shortlist(area, h, location) {
    const ranked = []
    for (const p of eligible(area, h.t, location).slice(0, 65)) {
      const dist = p.dist ?? range(p, zero)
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
      const { dark, rural } = surroundings(p, area)
      const open = clamp01((view.water + view.field) / 14)
      const access = p.access ? (p.access.type === 'junction' ? 2 : 4) : 0
      const sight =
        clamp01(moon.altitude / 45) * 5 +
        open * 9 +
        (7 * view.checked) / 27 +
        access
      const merit =
        Math.max(0, sight - view.blocked * 4) +
        treePoints(view) +
        10 * (dark ?? 0.2) +
        2 * (rural ?? 0.15) +
        5 * clamp01(1 - dist / (area.limit || 10000))
      ranked.push({ ...p, dist, view, merit, moon, dark, rural })
    }
    return ranked
  }
  // Rank by the integer printed on the card. Prefer fewer clouds before comparing geography on tied scores.
  function compare(a, b) {
    return (
      (b.score ?? -1) - (a.score ?? -1) ||
      (a.cloud ?? 101) - (b.cloud ?? 101) ||
      b.merit - a.merit ||
      a.dist - b.dist ||
      a.name.localeCompare(b.name)
    )
  }
  function scored(list, data, t) {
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
        }
      })
      .filter((p) => p.score == null || p.score > 60)
      .sort(compare)
  }
  function winners(pool) {
    return pool
      .slice()
      .sort(compare)
      .filter(
        (p, i, all) =>
          !p.access ||
          all.findIndex((q) => q.access?.text === p.access.text) === i,
      )
      .slice(0, 3)
  }
  function finish(list, data, t) {
    return winners(scored(list, data, t))
  }
  async function forecasts(list, force) {
    const ordered = [...list].sort((a, b) =>
      placeKey(a).localeCompare(placeKey(b)),
    )
    const bySpot = new Map()
    const jobs = []
    for (let i = 0; i < ordered.length; i += 20) {
      const group = ordered.slice(i, i + 20)
      const coords = group.map(placeKey).join('|')
      let entry = weatherCache.get(coords)
      if (force || !entry || Date.now() - entry.ts >= 600000) {
        const url = weatherURL({
          lat: group.map((p) => p.lat.toFixed(5)).join(','),
          lon: group.map((p) => p.lon.toFixed(5)).join(','),
        })
        entry = {
          ts: Date.now(),
          job: getJSON(url)
            .then((x) => {
              const rows = Array.isArray(x) ? x : [x]
              if (rows.length !== group.length)
                throw Error('Incomplete forecast batch')
              return rows
            })
            .catch(() => {
              if (weatherCache.get(coords) === entry)
                weatherCache.delete(coords)
              return null
            }),
        }
        if (weatherCache.size >= 24)
          weatherCache.delete(weatherCache.keys().next().value)
        weatherCache.set(coords, entry)
      }
      jobs.push(
        entry.job.then((rows) =>
          group.forEach((p, j) => bySpot.set(p, rows?.[j])),
        ),
      )
    }
    await Promise.all(jobs)
    return list.map((p) => bySpot.get(p))
  }
  // Check individual trees in score order. Continue past obstructed pins and
  // any ties that could still change the third-place result.
  async function checkTrees(pool, area, signal, current) {
    const checked = []
    for (let i = 0; i < pool.length; i += 10) {
      const batch = pool.slice(i, i + 10)
      const city = await inventory(batch, area, signal)
      if (!current()) return []
      for (const p of batch) {
        if (city) {
          const view = survey(p, p.moon, area, city)
          if (view.blocked >= 2) continue
          p.merit += treePoints(view) - treePoints(p.view)
          p.view = view
        }
        checked.push(p)
      }
      const third = winners(checked)[2]
      if (
        third &&
        !pool.slice(i + 10).some((p) => {
          const maxMerit = p.merit + 15 - treePoints(p.view)
          return compare({ ...p, merit: maxMerit }, third) < 0
        })
      )
        break
    }
    return checked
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
    area.origin = location
    area.limit = radius * 1000
    const lights = loadLights(area, signal)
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
      const initial = area.coords.tiles.slice(0, 4)
      const nearby = batch(initial)
      await lights
      await Promise.all([
        nearby,
        signal.aborted ? null : batch(outerTiles(area, initial)),
      ])
      if (!signal.aborted && area.sites.filter((p) => !p.local).length < 6)
        await batch(frame(location, 12).tiles.slice(0, 4))
    } catch {}
    await lights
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
      '° up</div>' +
      settingLabel(p) +
      treeNote(p.view) +
      '<p>' +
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
    const searchKey = key + '@' + radius
    const id = [
      searchKey,
      h.t,
      forecastTime,
      prefs.imperial,
      prefs.military,
    ].join('/')
    if (!force && displayKey === id && !panel.hidden) return
    displayKey = id
    const token = ++lastToken
    panel.hidden = false
    configureRadius()
    $('#spotWhen').textContent =
      loc.name + ' · ' + dateText(h.t) + ' · ' + timeLabel(h.t)
    $('#spotCards').replaceChildren()
    $('#spotState').textContent =
      'Checking night lights, open space and the Moon’s direction…'
    $('#spotRetry').hidden = true
    if (force || areaKey !== searchKey || !areaJob) {
      controller?.abort()
      controller = new AbortController()
      areaKey = searchKey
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
        $('#spotState').textContent =
          'Comparing Moon forecasts for ' + list.length + ' locations…'
        const data = await forecasts(list, force)
        if (!current()) return
        const pool = scored(list, data, h.t)
        $('#spotState').textContent =
          'Checking the highest scores for tree obstructions…'
        const checked = await checkTrees(pool, area, controller.signal, current)
        if (!current()) return
        const picks = winners(checked)
        $('#spotCards').innerHTML = picks.map(card).join('')
        void SpotAccess.enrich(picks, current, $('#spotCards'))
        const missing = pool.some((p) => p.score == null)
        $('#spotState').textContent =
          !list.length || (pool.length && !checked.length)
            ? area.coverage.length
              ? 'No suitable spot after checking nearby obstructions. Try another location or hour.'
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
                  ? 'Some forecasts are unavailable. Unscored spots appear last.'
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
    metres,
    outerTiles,
    loadLights,
    surroundings,
    discover,
    active,
    frame,
    readTile,
    candidates,
    eligible,
    inventory,
    survey,
    shortlist,
    finish,
    update,
    card,
  }
})()
