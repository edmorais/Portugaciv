# Portugaciv: developer notes

How the site is built, run, checked and published. For what the map shows and how to use it, see the [README](README.md).

Portugal drawn as a strategy-game map, inspired by Andrej Karpathy's
[USACiv](https://karpathy.ai/usaciv). Each hex covers about 18 km². The 26 NUTS III
sub-regions (2024 version) are the map's "cities", and the 308 municipalities are their
"districts". Pick a lens to colour the map, and use the timeline to go back to 1864.

## Run it

It is a static site. Serve the folder with any web server. The included one turns off
browser caching, so edits show up on a normal reload:

```powershell
python scripts/serve.py 8790
```

Then open <http://localhost:8790>. Opening `index.html` straight from disk does not work,
because the page loads its data with `fetch`.

Keyboard: `0` shows terrain and `1`–`6` pick a lens group (press again to cycle within it), `[` and `]` step through years, `Space` plays the timeline,
`/` opens search, the arrow keys pan, `+` and `-` zoom, `Esc` closes the panel.
The URL hash keeps the lens, year, selection, view and language, so links can be shared.

## Publishing

Every push to `main` publishes the site to GitHub Pages through
`.github/workflows/pages.yml`: it runs `scripts/check_data.py` (a failing check stops the
deploy), copies the site files (`index.html`, `manifest.webmanifest`, `sw.js`, `src/`, `data/`,
`icons/`) and stamps the service-worker version with the commit, so installed copies update
on their own. The data is not rebuilt there: rebuild it locally with the scripts and commit
`data/`. In the repository settings, Pages must use **GitHub Actions** as its source. The
workflow can also be run by hand from the Actions tab.

## Install and offline use

Portugaciv is a progressive web app. Over HTTPS, browsers offer to install it (an
**Install** button also appears in the top bar where the browser allows it), and the
service worker stores the app and its data (about 2.5 MB) so it opens offline.

- `manifest.webmanifest`: name, colours and icons.
- `sw.js`: caches every file in its `SHELL` list. Pages load network-first; code and data
  load from the cache and refresh in the background. On GitHub Pages the workflow sets
  `VERSION` for each deploy; for copies published by hand, **change `VERSION` in `sw.js`
  whenever you upload new files**, so installed copies fetch the update.
- `icons/`: made by `python scripts/make_icons.py`.

On `localhost` the service worker stays off, so edits show up at once. Add `?sw` to the URL
to test it locally, and unregister it afterwards in the browser's developer tools.

## Lenses

Lenses are grouped by theme. The timeline only offers the years the current lens has data
for; switching lens moves the year to the nearest one available.

| Group | Lens | Unit | Level | Years |
|---|---|---|---|---|
| People | Population density | residents/km² | municipality | census 1864–2001, annual 2011–2025 |
| People | Ageing index | 65+ per 100 aged 0–14 | municipality | census 1864–2001, annual 2011–2025 |
| Economy | GDP per capita | € | NUTS III only | 1995–2024 |
| Economy | Average monthly earnings | € | municipality | 2011–2024 |
| Economy | Purchasing power | index, PT = 100 | municipality | 2004–2023, every 2 years |
| Economy | House prices | median €/m², last 12 months | municipality | 2019–2025 |
| Economy | Unemployment rate | % of the labour force | municipality | census 2011, 2021 |
| Economy | Unemployment-benefit recipients | per 100 aged 15–64 | municipality | 2014–2025 |
| Education | Higher education | % of residents | municipality | census 1940–2021 |
| Education | Secondary or higher | % of residents | municipality | census 1940–2021 |
| Education | Illiteracy | % | municipality | census 1878–2021 |
| Education | Pre-school enrolment | gross rate, % | municipality | school years 2003/04–2024/25 |
| Education | Retention and dropout, basic education | % of pupils | municipality | 1999/00–2024/25 |
| Education | Secondary pass rate | % of pupils | municipality | 1999/00–2024/25 |
| Health | Doctors | per 1,000 residents | municipality | 2011–2025 |
| Health | Nurses | per 1,000 residents | municipality | 2011–2025 |
| Health | Pharmacies | per 1,000 residents | municipality | 2011–2025 |
| Health | Hospital beds | per 1,000 residents | NUTS III | 2011–2024 |
| Tourism | Guests | per resident | municipality | 2018–2025 |
| Tourism | Nights | per resident | municipality | 2017–2025 |
| Tourism | Guests from abroad | % of guests | municipality | 2014–2025 |
| Tourism | Average stay | nights per guest | municipality | 2017–2025 |
| Tourism | Bed occupancy | % | municipality | 2017–2025 |
| Politics | Winning party, parliamentary elections | party (colour) | municipality | 2019, 2022, 2024, 2025 |
| Politics | Vote share: PSD/AD, PS, Chega, IL, Livre, CDU, BE | % of votes cast | municipality | 2019, 2022, 2024, 2025 |
| Politics | Abstention, parliamentary elections | % of registered voters | municipality | 2002–2025 |

**Change mode.** The legend's *Values / Change* switch colours any lens by its change
between a base year and the timeline year: percentage points for rates, per cent change for
everything else. When almost every place moved the same way, the scale uses all its classes
for that direction; otherwise it diverges around zero (orange down, blue up). Comparisons of
population or ageing that cross 2021 carry a note about INE's change of method.

**Real euros.** The euro lenses (GDP per capita, earnings, house prices) have a *Current euros
/ 2025 euros* switch. In 2025 euros, values are deflated with INE's consumer price index
(series 0014641, 2025 = 100), so colours and changes compare across years on one scale.

**Table and comparison.** The ☰ button opens a sortable, filterable table of every
municipality or region for the current lens (values or change), with a CSV download; a row
opens the place. The panel's *Compare* button shows two places side by side, with Portugal,
on every lens.

**Save image.** The camera button under the zoom controls downloads the current view as a
PNG, with the lens, year and mode above the map and the colour key and data sources below.

The panel also lists where each place's tourist guests come from (country of residence,
2022–2025). Census values carry forward until the next census. The panel and the timeline
always show which year a value comes from.

## Data

All statistics come from **INE (Statistics Portugal)** through its open JSON API. They are
the same series that [PORDATA](https://www.pordata.pt) publishes. The About dialog lists
every series code with its last update date.

- Boundaries: Eurostat GISCO, NUTS 2024 and LAU 2023 (parishes, grouped into municipalities).
- Election results: official results site of the Ministry of Internal Affairs
  (eleicoes.mai.gov.pt), by municipality, for the 2019–2025 parliamentary elections. Party
  lists are grouped into stable blocs (PSD ran alone in 2019 and 2022 and in the AD coalition
  in 2024 and 2025; regional coalitions led by PSD count as PSD/AD).
- Roads and railways: © OpenStreetMap contributors (ODbL), via the Overpass API. This is
  today's network; the map shows roads from 2001 and railways from 1890.
- Rivers (the 24 main ones) also come from OpenStreetMap, with the roads.
- Resource icons mark activities far above the national average in a municipality: vineyards,
  olive groves, orchards, citrus and nut trees, cattle, sheep and pigs (agricultural census
  2019), manufacturing jobs (2024), tourist nights (2025) and registered fishers per port (2023).
- Towns and cities change with the timeline: each municipality's population in a year is
  spread over its hexes using the 2023 parish distribution, and the density sets the tile.
- Relief: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS (zoom 9).
- Land cover on the mainland comes from DGT's Land Use and Land Cover Map (COS) 2023, read
  from its WMS service: each hex takes its dominant class (built-up areas left out), sampled
  on a 750 m grid. The Azores and Madeira keep a terrain stylised from elevation.
- The Azores and Madeira keep their true shapes and scale. The distances between islands
  are shortened so they fit beside the mainland.

### Rebuild the data

```powershell
python scripts/fetch_geo.py          # GISCO boundaries into cache/geo (one-off, ~160 MB download)
python scripts/fetch_ine.py          # downloads INE series into cache/ine (add --refresh to update)
python scripts/build_world.py        # hex grid, terrain and municipality ownership -> data/world.json
python scripts/fetch_elections.py    # parliamentary results per municipality into cache/elections
python scripts/build_data.py         # indicators per municipality, region and Portugal -> data/stats.json
python scripts/build_network.py      # motorways, main roads and railways from OpenStreetMap -> data/network.json
python scripts/check_data.py         # sanity checks; exits with an error if something is wrong
```

`check_data.py` verifies that every municipality owns hexes and its population shares add
up to 1, that regions add up to the national total, that values sit in plausible ranges,
and that the labels in INE's series still match the municipal codes the build relies on.

`build_world.py` also downloads about 55 terrain tiles (7 MB) into `cache/terrain` on its
first run. The scripts need only the Python standard library.

## Files

```
index.html          page shell
manifest.webmanifest, sw.js, icons/   install and offline support
src/app.js          map rendering, camera, lenses, timeline, panel, search
src/i18n.js         Portuguese and English strings
src/lenses.js       lens groups and definitions
src/color.js        OKLCH colour ramps
src/tiles.js        pre-drawn town, city and metropolis tiles
src/style.css       interface styles
data/world.json     hexes, terrain, municipalities and regions
data/stats.json     time series per municipality, region and Portugal
data/network.json   roads and railways, projected onto the hex world
scripts/            data pipeline
```
