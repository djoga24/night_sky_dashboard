// All timestamps are UTC milliseconds. Calendar operations use the observing site's zone.
const A = Astronomy,
  HOUR = 3600000,
  DAY = 24 * HOUR,
  rad = Math.PI / 180
const home = {
  name: 'Barrhaven, ON',
  lat: 45.27,
  lon: -75.75,
  tz: 'America/Toronto',
}
const favorites = [
  home,
  { name: 'Ottawa, ON', lat: 45.42, lon: -75.69, tz: home.tz },
  {
    name: 'North Frontenac Astronomy Park',
    lat: 44.91791,
    lon: -76.93947,
    tz: home.tz,
  },
  { name: 'Toronto, ON', lat: 43.65, lon: -79.38, tz: home.tz },
  { name: 'Vancouver, BC', lat: 49.28, lon: -123.12, tz: 'America/Vancouver' },
  { name: 'Pune, India', lat: 18.52, lon: 73.86, tz: 'Asia/Kolkata' },
]
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('atlas-' + key)) ?? fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  try {
    localStorage.setItem('atlas-' + key, JSON.stringify(value))
  } catch {}
}
let site = read('place', home),
  prefs = read('prefs', { imperial: false, military: false, target: 'Stars' }),
  observer
let night,
  first,
  hours = [],
  index = 0,
  weather = null,
  source = '',
  busy = false,
  forecastTime = 0
const formatters = new Map()
function fmt(ms, opts) {
  const key = site.tz + JSON.stringify(opts)
  if (!formatters.has(key))
    formatters.set(
      key,
      new Intl.DateTimeFormat('en-US', { timeZone: site.tz, ...opts }),
    )
  return formatters.get(key).format(ms)
}
const clock = (t) =>
  fmt(t, {
    hour: prefs.military ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: prefs.military ? 'h23' : 'h12',
  })
const dateText = (t) => fmt(t, { month: 'short', day: 'numeric' })
function localParts(t) {
  const v = fmt(t, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  })
    .match(/\d+/g)
    .map(Number)
  return Date.UTC(v[2], v[0] - 1, v[1], v[3], v[4])
}
function instant(local) {
  let t = local
  for (let i = 0; i < 3; i++) t += local - localParts(t)
  return t
}
function currentNight() {
  return Math.floor((localParts(Date.now()) - 8 * HOUR) / DAY) * DAY
}
function horizontal(body, t, locationObserver = observer) {
  const date = new Date(t),
    eq = A.Equator(body, date, locationObserver, true, true)
  return A.Horizon(date, locationObserver, eq.ra, eq.dec, 'normal')
}
const direction = (az) =>
  [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ][Math.round((az + 360) / 22.5) % 16]
function phaseName(p) {
  const a = (p + 360) % 360
  if (a <= 6 || a >= 354) return 'New moon'
  if (Math.abs(a - 90) <= 6) return 'First quarter'
  if (Math.abs(a - 180) <= 6) return 'Full moon'
  if (Math.abs(a - 270) <= 6) return 'Last quarter'
  return a < 90
    ? 'Waxing crescent'
    : a < 180
      ? 'Waxing gibbous'
      : a < 270
        ? 'Waning gibbous'
        : 'Waning crescent'
}
function shortZone(t) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: site.tz,
    timeZoneName: 'short',
  })
    .formatToParts(t)
    .find((part) => part.type === 'timeZoneName').value
}
function timeLabel(t) {
  const duplicate = [t - HOUR, t + HOUR].some(
    (v) => localParts(v) === localParts(t),
  )
  return clock(t) + (duplicate ? ' ' + shortZone(t) : '')
}
function nearestIndex(ms, samples = hours) {
  return samples.reduce(
    (i, h, j) => (Math.abs(h.t - ms) <= Math.abs(samples[i].t - ms) ? j : i),
    0,
  )
}
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const overviewPlanets = ['Saturn', 'Neptune', 'Uranus']
const isPlanet = () => overviewPlanets.includes(prefs.target)
const sunLimit = (name) => (name === 'Neptune' || name === 'Uranus' ? -12 : -6)
function qualityFactors(h) {
  const darkness = clamp((-h.sun - 3) / 15)
  const moonlight = h.light * Math.max(0, Math.sin(h.moon.altitude * rad))
  const sky = isPlanet()
    ? h.planet.altitude >= 5 && h.sun <= sunLimit(prefs.target)
      ? planetRank({ ...h.planet, sun: h.sun, cloud: null })
      : 0
    : prefs.target === 'Moon'
      ? clamp(h.moon.altitude / 25) *
        clamp((6 - h.sun) / 12) *
        clamp(h.light / 0.08)
      : darkness * (1 - 0.35 * moonlight)
  // Treat cloud as a constraint. Full overcast cannot earn clear-air points.
  const clearFraction = clamp(1 - h.cloud / 100)
  const clear = prefs.target === 'Moon' ? clearFraction ** 1.5 : clearFraction
  const visibility = Number.isFinite(h.vis) ? clamp(h.vis / 15000) : 0.5
  const dryness = Number.isFinite(h.humidity)
    ? clamp((100 - h.humidity) / 45)
    : 0.5
  return { sky, clear, air: 0.75 + 0.15 * visibility + 0.1 * dryness }
}
function quality(h) {
  if (!Number.isFinite(h.cloud)) return null
  const { sky, clear, air } = qualityFactors(h)
  return Math.round(100 * sky * clear * air)
}
// Local hours can fall between UTC observations. The compact map cache
// retains only the first timestamp, so use the hourly cadence for both forms.
const cloudFields = {
  cloud: 'cloud_cover',
  low: 'cloud_cover_low',
  mid: 'cloud_cover_mid',
  high: 'cloud_cover_high',
}
const cloudQuery = Object.values(cloudFields).join(',')
function forecastValue(hourly, field, t) {
  const start = hourly?.time?.[0]
  const values = hourly?.[field]
  if (!Number.isFinite(start) || !values?.length) return null
  const position = (t / 1000 - start) / 3600
  const lo = Math.floor(position), hi = Math.ceil(position)
  if (lo < 0 || hi >= values.length) return null
  const percentage = field.startsWith('cloud_cover') || field === 'relative_humidity_2m'
  for (const i of [lo, hi]) {
    if (hourly.time.length > 1 && hourly.time[i] !== start + i * 3600) return null
    const value = values[i]
    if (!Number.isFinite(value) || (percentage && (value < 0 || value > 100))) return null
    if ((field === 'visibility' || field === 'wind_speed_10m') && value < 0) return null
  }
  const value = values[lo] + (values[hi] - values[lo]) * (position - lo)
  return percentage ? Math.round(value) : Number(value.toFixed(2))
}
function sampleHour(t, obs, hourly) {
  let h = {
    t,
    sun: horizontal('Sun', t, obs).altitude,
    moon: horizontal('Moon', t, obs),
    light: A.Illumination('Moon', new Date(t)).phase_fraction,
  }
  if (isPlanet())
    h.planet = { name: prefs.target, ...horizontal(prefs.target, t, obs) }
  h.altitude = (h.planet || h.moon).altitude
  if (hourly?.time?.length) {
    for (let [key, col] of Object.entries({
      ...cloudFields,
      temp: 'temperature_2m',
      humidity: 'relative_humidity_2m',
      wind: 'wind_speed_10m',
      vis: 'visibility',
    }))
      h[key] = forecastValue(hourly, col, t)
  }
  h.score = quality(h)

  return h
}
function sharpDifference(first, second, metres) {
  return (
    Number.isFinite(first) &&
    Number.isFinite(second) &&
    metres <= 30000 &&
    Math.abs(first - second) >= 50
  )
}
function nightData(day) {
  const first = instant(day + 16 * HOUR)
  const end = instant(day + DAY + 8 * HOUR)
  const hours = []
  for (let t = first; t <= end; t += HOUR) {
    const h = sampleHour(t, observer, weather)
    hours.push(h)
  }
  return hours
}
function buildNight(day, keep = false) {
  observer = new A.Observer(site.lat, site.lon, 0)
  night = day
  hours = nightData(day)
  first = hours[0].t
  if (!keep)
    index =
      day === currentNight()
        ? clamp(
            Math.ceil((Date.now() - first) / HOUR),
            Date.now() < first ? 3 : 0,
            hours.length - 1,
          )
        : 5
  index = clamp(index, 0, hours.length - 1)
}
function best(samples = hours, now = Date.now()) {
  return samples
    .filter(
      (h) =>
        h.t >= now &&
        h.score != null &&
        h.sun < -3 &&
        (!isPlanet() ||
          (h.planet.altitude >= 5 && h.sun <= sunLimit(prefs.target))) &&
        (prefs.target !== 'Moon' || (h.moon.altitude >= 5 && h.light >= 0.01)),
    )
    .sort((a, b) => b.score - a.score)[0]
}
function event(body, dir, from, alt) {
  const result =
    alt === undefined
      ? A.SearchRiseSet(body, observer, dir, new Date(from), 1)
      : A.SearchAltitude(body, observer, dir, new Date(from), 1, alt)
  return result ? result.date.getTime() : null
}
function measure(h, key, short = false) {
  let n = h[key]
  if (n == null) return '—'
  let unit = '',
    places = 0
  if (key === 'altitude') unit = '°'
  if (key === 'score' && !short) unit = '/100'
  if (key === 'temp') {
    if (prefs.imperial) n = n * 1.8 + 32
    unit = '°' + (short ? '' : prefs.imperial ? 'F' : 'C')
    places = 1
  }
  if (cloudFields[key] || key === 'humidity') unit = '%'
  if (key === 'vis') {
    n /= prefs.imperial ? 1609.344 : 1000
    unit = short ? '' : prefs.imperial ? ' mi' : ' km'
    places = 1
  }
  if (key === 'wind') {
    if (prefs.imperial) n *= 0.621371
    unit = short ? '' : prefs.imperial ? ' mph' : ' km/h'
  }
  return Number(n.toFixed(places)) + unit
}
const airFields = ',temperature_2m,relative_humidity_2m,visibility,wind_speed_10m'
function weatherURL(s, layers = true) {
  return (
    'https://api.open-meteo.com/v1/forecast?latitude=' +
    s.lat +
    '&longitude=' +
    s.lon +
    '&hourly=' +
    (layers ? cloudQuery : cloudFields.cloud) + airFields +
    '&timeformat=unixtime&forecast_days=9&past_days=2'
  )
}
async function getJSON(url, signal) {
  const forecast = url.startsWith('https://api.open-meteo.com/')
  if (forecast && read('retryAfter', 0) > Date.now()) throw Error('HTTP 429')
  const res = await fetch(url, { signal: signal ?? AbortSignal.timeout(12000) })
  if (forecast && res.status === 429) {
    const value = res.headers.get('Retry-After')
    const until =
      Number(value) > 0 ? Date.now() + Number(value) * 1000 : Date.parse(value)
    save('retryAfter', Math.max(Date.now() + 60000, until || 0))
  }
  if (!res.ok) throw Error('HTTP ' + res.status)
  return res.json()
}
let request = 0
async function refresh(force = false) {
  const id = ++request,
    key = 'cache-' + site.lat + ',' + site.lon,
    cached = read(key, null)
  busy = true
  source = ''
  weather = null
  function apply(data, kind, ts) {
    if (id !== request || !data?.time?.length || !data.cloud_cover) return
    weather = data
    source = kind
    forecastTime = ts
    buildNight(night, true)
    render()
  }
  const valid = (data) =>
    Array.isArray(data?.time) && Number.isFinite(data.time[0]) &&
    Array.isArray(data.cloud_cover) && data.cloud_cover.length === data.time.length &&
    data.cloud_cover.some(Number.isFinite)
  if (valid(cached?.data) && Date.now() - cached.ts < DAY) {
    const recent = !force && Date.now() - cached.ts < 10 * 60000 &&
      Object.values(cloudFields).every(field => cached.data[field]?.length === cached.data.time.length)
    busy = !recent
    apply(cached.data, 'Cached', cached.ts)
    if (recent) return
  } else {
    buildNight(night, true)
    render()
  }
  try {
    const { hourly } = await getJSON(weatherURL(site))
    if (id !== request || !valid(hourly)) return
    const ts = Date.now()
    save(key, { data: hourly, ts })
    busy = false
    apply(hourly, 'Forecast', ts)
  } catch (error) {
    console.warn('Weather request failed', error.message)
  } finally {
    if (id === request && busy) {
      busy = false
      render()
    }
  }
}

// Bilinear interpolation in projected screen coordinates. Missing cells stay blank.
function cloudAt(values, cols, rows, u, v) {
  const x = clamp(u) * (cols - 1),
    y = clamp(v) * (rows - 1)
  const i = Math.min(cols - 2, Math.floor(x)),
    j = Math.min(rows - 2, Math.floor(y)),
    a = x - i,
    b = y - j,
    k = j * cols + i
  const mix = (x, y, t) =>
    t === 0 ? x : t === 1 ? y : x == null || y == null ? null : x + (y - x) * t
  return mix(
    mix(values[k], values[k + 1], a),
    mix(values[k + cols], values[k + cols + 1], a),
    b,
  )
}
function cloudValues(results, t, key = 'cloud') {
  return results.map((row) => forecastValue(row?.hourly, cloudFields[key] || cloudFields.cloud, t))
}

const mainPlanets = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']
function planetPoint(name, t, sun = horizontal('Sun', t).altitude) {
  const { altitude, azimuth } = horizontal(name, t)
  return {
    name,
    t,
    altitude,
    azimuth,
    sun,
    cloud: forecastValue(weather, 'cloud_cover', t),
    light:
      name === 'Moon' ? A.Illumination('Moon', new Date(t)).phase_fraction : 1,
  }
}
function planetRank(p) {
  return (
    Math.sin(p.altitude * rad) *
    (0.65 + 0.35 * clamp((-p.sun - 6) / 9)) *
    (Number.isFinite(p.cloud) ? 1 - p.cloud / 100 : 1)
  )
}
function choosePlanetTime(points, now, period = 'all') {
  const midnight =
    period === 'all' || !points.length
      ? 0
      : instant(Math.floor(localParts(points[0].t) / DAY) * DAY + DAY)
  const slots = points.filter(
    (p) =>
      p.t >= now &&
      (period === 'all' ||
        (period === 'evening' ? p.t < midnight : p.t >= midnight)) &&
      p.altitude >= 5 &&
      p.sun <= sunLimit(p.name) &&
      (p.name !== 'Moon' || p.light >= 0.01),
  )
  const useCloud = slots.some((p) => Number.isFinite(p.cloud))
  return (
    slots
      .filter((p) => !useCloud || Number.isFinite(p.cloud))
      .sort(
        (a, b) => planetRank(b) - planetRank(a) || b.altitude - a.altitude,
      )[0] ?? null
  )
}
const guideBodies = [...mainPlanets, 'Uranus', 'Neptune', 'Moon']
function planetNight() {
  const samples = Object.fromEntries(guideBodies.map((name) => [name, []]))
  for (let t = first; t <= hours.at(-1).t; t += HOUR / 6) {
    const sun = horizontal('Sun', t).altitude
    for (const name of guideBodies)
      samples[name].push(planetPoint(name, t, sun))
  }
  return samples
}

// Fold UTF-8 calendar lines on character boundaries.
function calendarText(p, place) {
  const stamp = (ms) =>
    new Date(ms)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z/, 'Z')
  const escape = (s) =>
    String(s)
      .replace(/\\/g, '\\\\')
      .replace(/\r\n?|\n/g, '\\n')
      .replace(/[;,]/g, (c) => '\\' + c)
  const fold = (s) => {
    let n = 0,
      out = ''
    for (const c of s) {
      const bytes =
        c.codePointAt(0) > 65535
          ? 4
          : c.charCodeAt(0) > 2047
            ? 3
            : c.charCodeAt(0) > 127
              ? 2
              : 1
      if (n + bytes > 75) {
        out += '\r\n '
        n = 1
      }
      out += c
      n += bytes
    }
    return out
  }
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Night Sky Atlas//Observing plan//EN',
    'BEGIN:VEVENT',
    'UID:' + p.name + '-' + p.t + '@night-sky-atlas',
    'DTSTAMP:' + stamp(Date.now()),
    'DTSTART:' + stamp(p.t),
    'DTEND:' + stamp(p.t + 15 * 60000),
    'SUMMARY:Observe ' + p.name,
    'LOCATION:' + escape(place),
    'DESCRIPTION:' +
      escape(
        'At the start, face ' +
          direction(p.azimuth) +
          ' (' +
          (Math.round(p.azimuth) % 360) +
          '° true) and look ' +
          Math.round(p.altitude) +
          '° up. Check cloud cover before leaving.',
      ),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}

// A local sample can be offset from a UTC forecast by 15 or 30 minutes.
function forecastIndex(t, samples = hours) {
  return nearestIndex(t, samples)
}
function viewingSpan(track, p, now, period = 'all') {
  const midnight = instant(Math.floor(localParts(track[0].t) / DAY) * DAY + DAY)
  const valid = (h) =>
    h &&
    h.t >= now &&
    h.sun <= sunLimit(h.name) &&
    h.altitude >= 10 &&
    Number.isFinite(h.cloud) &&
    h.cloud <= 30 &&
    (h.name !== 'Moon' || h.light >= 0.01) &&
    (period === 'all' ||
      (period === 'evening' ? h.t < midnight : h.t >= midnight))
  let lo = track.findIndex((h) => h.t === p.t),
    hi = lo
  if (!valid(track[lo])) return null
  while (valid(track[lo - 1])) lo--
  while (valid(track[hi + 1])) hi++
  return hi - lo >= 2 ? [track[lo].t, track[hi].t] : null
}
function bearingBetween(from, to) {
  const start = from.lat * rad,
    end = to.lat * rad,
    delta = (to.lon - from.lon) * rad
  return (
    (360 +
      Math.atan2(
        Math.sin(delta) * Math.cos(end),
        Math.cos(start) * Math.sin(end) -
          Math.sin(start) * Math.cos(end) * Math.cos(delta),
      ) /
        rad) %
    360
  )
}
