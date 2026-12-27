# Night Sky Atlas

Plan when and where to see the Moon and seven planets. Compare seven nights, point your compass and inspect a moving hourly cloud forecast. The dashboard starts in Barrhaven, Ottawa and supports worldwide city search, decimal coordinates, device location and map selection.

[Open Night Sky Atlas](https://night-sky-atlas-dj.ambercherry32.chatgpt.site/) · [Planet finder](https://night-sky-atlas-dj.ambercherry32.chatgpt.site/#sky) · [Cloud map](https://night-sky-atlas-dj.ambercherry32.chatgpt.site/#map)

![Illustrative Milky Way panorama](night.webp)

## Quick start

Run `python -m http.server 8000` in the extracted project folder and open http://localhost:8000. No build, account, API key or package installation is needed. For GitHub Pages, upload the **extracted contents** with index.html at the repository root. Enable Pages for the main branch at the root. Use HTTPS for device location.

Run `node --test tests/atlas.test.cjs` with Node.js 20 or later. Tests use a recorded Open-Meteo forecast for Barrhaven from December 2026. The app never uses the fixture as live weather.

## Explore

- Choose a place and night, then select an hour in the chart. Change the chart metric or download the whole observing night as CSV. CSV units stay metric and UTC timestamps disambiguate repeated local hours.
- Choose Stargazing, Moon, Saturn, Neptune or Uranus on the overview. The three planets open an hourly visibility graph scored out of 100. Select Altitude for elevation in degrees, with a dashed horizon at zero. Negative angles are below the horizon. Click an hour to see its bearing, then open the nightly path for detailed pointing instructions. The settings menu changes units and clock format. The seven-night outlook ranks each night by its highest remaining hourly score. Select a night to jump to that hour.
- Open Planets to compare Mercury, Venus, Mars, Jupiter, Saturn, Uranus and Neptune, plus the Moon. Filter by local evening or morning, or scan the entire night. Choose Best time, Now or a ten-minute step. Face the true compass bearing and look up by the indicated elevation. Tap the altitude curve or move the ten-minute slider to see that moment. Dark blue on the cloud strip means clear, white means overcast and grey indicates no data. The shaded background marks daylight and twilight.
- Select any of seven nights for a target. Times after midnight belong to the night that began the previous evening. Save a 15-minute observing appointment as an ICS calendar file. Times are stored in UTC and your calendar displays them in its own time zone.
- Enter coordinates such as `45.27, -75.75` in the location picker. Name the spot and save it locally. The map compares the selected site with up to five saved places or nearby suggestions for the same instant. Distances are straight-line estimates.
- Pan the cloud map, play the hourly sequence and select Cloudiest or Clearest to find a matching sample. Tap any point to estimate its cloud cover, then change the hour to track it. Percentages describe sky area, not the chance of cloudy weather. The map takes 45 hourly forecasts per desktop view or 35 on narrow screens and interpolates between them in projected coordinates. Zoom in for closer sampling. These forecasts cannot resolve every individual cloud.

## Top Moon viewing spots

Choose **Moon** and select an hour scoring above **60/100**. The panel also works when you jump to the best hour or a night in the seven-night outlook. Exactly 60 leaves it hidden.

- The browser looks for nearby named parks, viewpoints, beaches, squares, pedestrian crossings and mapped walkways near landmarks. A wider search runs in sparse areas. Ottawa also includes three manually selected pedestrian crossings. Local park picks are filtered in the Ottawa area from 11 PM until 5 AM using an approximate geographic boundary and [City of Ottawa park hours](https://ottawa.ca/en/recreation-and-parks/facilities/parks-and-green-space). Posted hours and closures always take precedence.
- The map check uses the true lunar azimuth at each candidate and samples rays at that bearing and 10° either side, from 8 to 180 metres. Mapped water and open ground raise the ranking. Buildings and woodland can lower it when estimated heights intersect the sightline. The estimate assumes level ground, 1.6 m eye height, 15 m woodland and 9 m buildings where height is missing. Outside detailed coverage only the other ranking factors apply.
- The app compares up to eight candidates in one weather request. It filters out known scores of 60 or below, combines local scores with distance, setting and the map estimate, then displays up to three distinct places. Missing weather is labelled. Results are approximate and may be fewer than three where map coverage or weather is poor. Check hours, public access, conditions and obstacles independently. Pins may be on walking routes, not vehicle drop-off points.
- [OpenFreeMap](https://openfreemap.org/) provides [OpenMapTiles](https://openmaptiles.org/) vector data from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Tile requests reveal the selected area. Open-Meteo receives candidate coordinates and the map links open the chosen point in Google Maps. The map analysis runs in the browser. The bundled moon-tiles.js decoder uses @mapbox/vector-tile 3, @mapbox/point-geometry and pbf 5. See LICENSES.txt.

## Compare places

Select **Compare places** below the hourly graph to compare the same instant at nearby or saved locations. Click a different hour to update all rows. The overview and comparison use the same scoring function with a separate astronomical observer at each location. Ground visibility is horizontal distance, while cloud cover describes the sky overhead. A warning appears if a location within 30 km differs by at least 50 percentage points of cloud cover. This is a display rule, not a forecast confidence estimate. Map colours are interpolated and may differ from direct forecasts. Comparison data is reused for ten minutes.

## How the score works

The score is a planning heuristic. It does not measure probability. Let clamp limit a value to the interval [0,1].

    visibility = clamp(visibility_metres / 15000)
    dryness = clamp((100 − humidity_percent) / 45)
    weather = (1 − cloud_percent / 100) × (75 + 15 × visibility + 10 × dryness)
    stars = weather × clamp((−sun_altitude − 3) / 15)
            × (1 − 0.35 × illumination_fraction × max(0, sin(moon_altitude)))
    moon = weather × clamp(moon_altitude / 25)
           × clamp((6 − sun_altitude) / 12) × clamp(illumination_fraction / 0.08)

For the three planet targets, multiply the weather score by the sine of altitude and a darkness factor of 0.65 + 0.35 × clamp((−sun_altitude − 6) / 9). The score is zero below 5° altitude or when the Sun is less than 6° below the horizon for Saturn or 12° for Uranus and Neptune. These planning cutoffs assume binoculars for Uranus and a telescope for Neptune. The overview includes humidity and visibility, while the ten-minute finder ranks sky position and clouds. Their recommended times can differ. Rise and set times span local noon to noon. The planet illustrations are decorative.

Missing visibility or dryness defaults to 0.5. A missing cloud forecast leaves the score blank. Altitudes are in degrees. Scores round to integers. Poor is 0–34, fair 35–59, good 60–79 and excellent 80–100. Only hours with the Sun below −3° qualify for the nightly recommendation. Moon mode also requires the Moon at least 5° up and 1% illuminated. Ties go to the earliest remaining hour. Even the best hour can be poor.

The observing night spans 4 PM through 8 AM local time. Weather uses the nearest whole UTC hour. Moonrise and moonset are searched over 24 hours starting at local noon. +1 indicates the next calendar day. The finder computes apparent topocentric positions. It ranks remaining ten-minute samples with altitude ≥5° and Sun altitude ≤−6° (≤−12° for Uranus and Neptune) by sine of altitude, weighted by darkness and cloud cover when available. If only some samples have forecasts, the finder uses the known ones. When none have forecasts it uses sky position alone. A fully overcast night can still show the highest position with a cloudy warning. Clearer stretches cover at least three consecutive ten-minute samples with altitude ≥10°, the same Sun cutoff and forecast cloud cover ≤30%. Local visibility can differ. Use it for orientation, not precision telescope pointing. The Moon illustration is north-up. Terrain, buildings, atmospheric seeing and local artificial lighting are not factored into scores.

## Architecture

- **engine.js** handles time zones, astronomical calculations, API data alignment, caching and scoring.
- **app.js** renders the forecast, lunar disc, solar system, timeline and seven-night comparison.
- **planets.js** renders compass and elevation diagrams. **explore.js** handles maps and place selection. **planner.js** draws the trajectory and handles saved locations, forecast comparisons and calendar downloads.
- **cities.js** and **icons.js** contain compact local data and vector paths. Vendor assets are bundled for static hosting.

Open-Meteo receives search terms and selected coordinates. Device location is optional. Preferences, bookmarks, the last place and recent forecasts are stored in browser local storage. Clear site data to remove them. The cloud map requests forecasts for the visible grid and comparison locations. Cached weather less than 24 hours old can be used when a refresh fails. Recent location forecasts are reused for ten minutes and maps for thirty minutes. Refresh requests a new forecast. A provider rate limit pauses new forecast calls for at least a minute. Unavailable data stays blank when there is no usable cache. Map providers receive tile requests for the displayed region. Without network access the astronomical calculations still work for the built-in places once the files load.

## Data and credits

- [Open-Meteo](https://open-meteo.com/) forecasts and GeoNames search, CC BY 4.0. Review provider terms before commercial use.
- [Astronomy Engine](https://github.com/cosinekitty/astronomy) by Don Cross, MIT.
- [NASA Scientific Visualization Studio](https://svs.gsfc.nasa.gov/4720/) Moon texture, NASA/GSFC/Arizona State University. Generated mountain panorama is decorative.
- [Natural Earth](https://www.naturalearthdata.com/) populated places, public domain. [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Respect the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and switch providers for high-volume use.
- [Leaflet](https://leafletjs.com/), [Manrope](https://fontsource.org/fonts/manrope) and [Lucide](https://lucide.dev/). See LICENSES.txt and vendor headers.

## Getting to a Moon viewing spot

The address link opens the street destination. Walk requests a pedestrian route in Google Maps from there to the viewing pin. Confirm hours, pedestrian access and permitted drop-off areas before travelling. Distances in the cards are straight-line estimates.

Ottawa park addresses are bundled from the [City park inventory](https://maps.ottawa.ca/arcgis/rest/services/Parks_Inventory/MapServer/24). Contains information licensed under the [Open Government Licence – City of Ottawa](https://ottawa.ca/en/city-hall/get-know-your-city/open-data/open-data-licence-version-20). Three Ottawa crossings have separate street approaches. For other named destinations and reference landmarks, [Photon](https://photon.komoot.io/) receives the viewing spot coordinates to look for a matching numbered OpenStreetMap address within 180 metres. Otherwise the card identifies a nearby mapped intersection within 450 metres or gives the viewing coordinates. A nearby residence is never substituted for a missing venue address.
