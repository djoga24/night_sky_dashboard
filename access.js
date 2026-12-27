// Address resolution never assigns an unrelated nearby house to a park or bridge.
const SpotAccess = (() => {
  const norm = (s) =>
    String(s || '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '')
  const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
  const approaches = {
    'Corktown Footbridge': [
      'Somerset Street West & Queen Elizabeth Driveway, Ottawa, ON',
      45.420255,
      -75.685024,
      'West entrance',
    ],
    'Flora Footbridge': [
      'Clegg Street & Colonel By Drive, Ottawa, ON',
      45.404684,
      -75.680303,
      'East entrance',
    ],
    'Adàwe Crossing': [
      'Donald Street at the Rideau River, Ottawa, ON',
      45.426893,
      -75.668834,
      'East end of Donald Street',
    ],
  }
  function bridge(p) {
    const a = approaches[p.name]
    if (!p.local || !a) return null
    return { label: a[3], text: a[0], lat: a[1], lon: a[2], type: 'entrance' }
  }
  function municipal(area, location) {
    if (
      location.lat < 44.9 ||
      location.lat > 45.7 ||
      location.lon < -76.5 ||
      location.lon > -75.1
    )
      return
    for (const [name, street, lat, lon] of ottawaParks) {
      const xy = area.coords.project(lat, lon)
      if (
        Math.hypot(xy.x, xy.y) > (area.limit ? area.limit * 1.02 : 4200) ||
        /conservation forest|urban natural area|woodlot|cemetery|off.leash|dog park/i.test(
          name,
        )
      )
        continue
      const text = street + (street.includes(',') ? '' : ', Ottawa') + ', ON'
      const access = { label: 'City park address', text, type: 'civic' }
      const match = area.sites.find(
        (p) =>
          p.kind === 'Park' &&
          Math.abs(p.x - xy.x) < 350 &&
          distance(p, xy) < 350 &&
          norm(name) === norm(p.name),
      )
      if (match) {
        match.access = access
        continue
      }
      area.sites.push({ name, lat, lon, ...xy, kind: 'Park', access })
    }
  }
  // Shared vertices on two named roads identify real map junctions. Avoid
  // interpolating numbers or using the intersection of grade-separated lines.
  function roads(area, t, f, point) {
    const p = f.properties
    if (
      !p.name ||
      ![
        'minor',
        'tertiary',
        'secondary',
        'primary',
        'residential',
        'living_street',
        'unclassified',
      ].includes(p.class) ||
      p.brunnel ||
      p.indoor ||
      Number(p.layer || 0) !== 0 ||
      p.access === 'private' ||
      p.access === 'no' ||
      p.foot === 'no'
    )
      return
    const nodes = (area.roadNodes ??= new Map())
    for (const line of f.loadGeometry()) {
      for (let i = 0; i < line.length; i++) {
        const q = point(line[i]),
          key = Math.round(q.x * 10) + ',' + Math.round(q.y * 10)
        const old = nodes.get(key),
          end = i === 0 || i === line.length - 1
        if (old && old.name !== p.name && (old.end || end)) {
          const names = [old.name, p.name].sort()
          if (norm(names[0]) === norm(names[1])) continue
          const list = (area.crossings ??= [])
          list.push({ ...q, ...area.coords.reverse(q), names })
        } else if (!old || end) nodes.set(key, { name: p.name, end })
      }
    }
  }
  function assign(area, loc) {
    municipal(area, loc)
    for (const p of area.sites) {
      if (p.access) continue
      p.access = bridge(p)
      if (p.access) continue
      let best = null,
        d = 450
      for (const x of area.crossings || []) {
        if (x.x < p.x - d || x.x > p.x + d || x.y < p.y - d || x.y > p.y + d)
          continue
        const delta = distance(p, x)
        if (delta < d) {
          best = x
          d = delta
        }
      }
      if (best) {
        const suffix =
          loc.name &&
          loc.name.includes(',') &&
          !/[°0-9]/.test(loc.name) &&
          Math.hypot(best.x, best.y) < 3500
            ? ', ' + loc.name
            : ''
        p.access = {
          label: 'Nearby intersection',
          text: best.names.join(' & ') + suffix,
          lat: best.lat,
          lon: best.lon,
          type: 'junction',
          metres: Math.round(d),
        }
      }
    }
    area.roadNodes = null
  }
  const pin = (p) => p.lat.toFixed(6) + ', ' + p.lon.toFixed(6)
  const map = (q) =>
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q)
  function render(p) {
    const a = p.access
    const label = a?.label || 'Viewing coordinates · no street address'
    const value = a?.text || pin(p)
    const target = a?.lat != null ? pin(a) : value
    const walk = a
      ? '<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;origin=' +
        encodeURIComponent(target) +
        '&amp;destination=' +
        encodeURIComponent(pin(p)) +
        '&amp;travelmode=walking">Walk ↗</a>'
      : ''
    const offset =
      a?.type === 'junction'
        ? ' · ' +
          (prefs.imperial
            ? Math.round(a.metres * 3.28084) + ' ft'
            : a.metres + ' m') +
          ' away'
        : ''
    return (
      '<div class="addressBox"><small>' +
      esc(label + offset) +
      '</small><a class="streetValue" href="' +
      map(target) +
      '" target="_blank" rel="noopener noreferrer"><span>' +
      esc(value) +
      '</span> ↗</a><div class="accessBtns"><button type="button" class="copyDestination" data-copy="' +
      esc(value) +
      '">' +
      (a ? 'Copy address' : 'Copy GPS') +
      '</button>' +
      walk +
      '<a href="' +
      map(pin(p)) +
      '" target="_blank" rel="noopener noreferrer" aria-label="Open viewing pin for ' +
      esc(p.name) +
      '">Viewing pin ↗</a></div></div>'
    )
  }
  function install(root) {
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-copy]')
      if (!b) return
      const value = b.dataset.copy,
        label = b.textContent
      if (b.disabled) return
      b.disabled = true
      try {
        if (!navigator.clipboard?.writeText) throw Error()
        await navigator.clipboard.writeText(value)
        b.textContent = 'Copied ✓'
      } catch {
        const r = document.createRange()
        r.selectNodeContents(
          b.closest('.addressBox').querySelector('.streetValue span'),
        )
        const sel = window.getSelection()
        sel.removeAllRanges()
        sel.addRange(r)
        b.textContent = 'Selected · copy manually'
      }
      setTimeout(() => {
        b.textContent = label
        b.disabled = false
      }, 2100)
    })
  }

  // Only accept a numbered address on the named feature itself.
  function matchedAddress(p, features) {
    const expected = norm(p.reference || p.name)
    if (!expected) return null
    for (const item of features) {
      const f = item.properties,
        xy = item.geometry?.coordinates
      if (
        !f ||
        !xy ||
        !f.housenumber ||
        !f.street ||
        !f.city ||
        norm(f.name) !== expected ||
        !/\d/.test(f.housenumber)
      )
        continue
      if (
        !(
          p.reference
            ? [
                'museum',
                'library',
                'townhall',
                'theatre',
                'arts_centre',
                'gallery',
                'monument',
                'attraction',
                'station',
                'ferry_terminal',
                'park',
              ]
            : [
                'park',
                'viewpoint',
                'square',
                'beach',
                'bridge',
                'recreation_ground',
                'garden',
                'nature_reserve',
              ]
        ).includes(f.osm_value)
      )
        continue
      const metres = Math.hypot(
        (xy[1] - p.lat) * 111320,
        (xy[0] - p.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180),
      )
      if (!(metres < 180)) continue
      return {
        label: p.reference
          ? 'Nearby landmark address'
          : 'Mapped street address',
        type: 'numbered',
        text: [
          f.housenumber + ' ' + f.street,
          f.city,
          f.state,
          f.postcode,
          f.country,
        ]
          .filter(Boolean)
          .join(', '),
      }
    }
    return null
  }
  const resolved = new Map()
  async function enrich(picks, current, root) {
    for (const [i, p] of picks.entries()) {
      if (!current()) return
      if (p.access && p.access.type !== 'junction') continue
      const key = p.name + pin(p)
      if (!resolved.has(key)) {
        try {
          const url =
            'https://photon.komoot.io/reverse?limit=8&lat=' +
            p.lat.toFixed(5) +
            '&lon=' +
            p.lon.toFixed(5)
          const r = await fetch(url, {
            signal: AbortSignal.timeout(3200),
            referrerPolicy: 'no-referrer',
          })
          if (!r.ok) return
          if (resolved.size >= 100) resolved.clear()
          resolved.set(key, matchedAddress(p, (await r.json()).features || []))
        } catch {
          return
        }
      }
      if (!current()) return
      const access = resolved.get(key)
      const box = root.children[i]?.querySelector('.addressBox')
      if (
        access &&
        box &&
        !box.contains(document.activeElement) &&
        !picks.some((q) => q.access?.text === access.text)
      ) {
        p.access = access
        box.outerHTML = render(p)
      }
    }
  }
  return {
    matchedAddress,
    enrich,
    bridge,
    roads,
    assign,
    render,
    install,
    pin,
    norm,
  }
})()
