# Portugaciv

**Portugal as a strategy-game map.** Colour the country's 308 municipalities with official
statistics, and move the timeline back as far as 1864.

**Open it:** <https://edmorais.github.io/Portugaciv/>

![The terrain view: Portugal drawn in hexes, with towns, roads, railways and the 26 regions](docs/terrain.png)

The map is drawn like a turn-based strategy game, after Andrej Karpathy's
[USACiv](https://karpathy.ai/usaciv). Each hex covers about 18 km². The 26 regions
(NUTS III) are the "cities", and the 308 municipalities are their "districts". Towns
and cities grow and shrink with the population of the year you choose.

The app is in Portuguese and English. Use the **PT / EN** button to change the language.

## What you can explore

Pick a theme at the bottom of the screen, then pick a lens. The map takes the colours of
that lens, and the key at the top right explains them.

| Theme | Lenses |
|---|---|
| **Terrain** | Land cover, towns and cities, motorways, railways, rivers and local resources |
| **People** | Population density, ageing |
| **Economy** | GDP per person, earnings, purchasing power, house prices, unemployment, unemployment benefits |
| **Education** | Higher education, secondary education, illiteracy, pre-school, pupils held back or dropping out, secondary pass rate |
| **Health** | Doctors, nurses, pharmacies, hospital beds |
| **Tourism** | Guests and nights per resident, guests from abroad, average stay, bed occupancy |
| **Politics** | Winning party and vote shares in the parliamentary elections (2019–2025), abstention |

![The earnings lens: average monthly earnings by municipality in 2024](docs/earnings.png)

Each lens has its own years. Population and illiteracy go back to the 19th-century
censuses, and most economic and tourism data starts after 2000. The timeline shows only the
years that the current lens has. If you change lens, the year moves to the nearest year with
data. When a value comes from an earlier year, such as the last census, the app shows that
year next to it.

## How to use it

**On a computer**

- Drag to move the map. Scroll to zoom. Double-click to zoom in on a spot.
- Click a region to open its panel. Click a municipality inside it to go one level down.
- Hover over the map to see the value of each place.
- Use the **⤢** button or **Esc** to go back to the whole country.

**On a phone or tablet**

- Drag to move the map and pinch to zoom.
- Tap a place to see its value. Tap **Details** to open its full panel.

**The timeline**

- Drag the slider to choose a year, or press **▶** to play the years in order.

**Find a place**

- Type in the search box at the top (or press **/**) and pick a municipality or region.

### More tools

- **Values / Change.** The key has a *Change* switch. It colours the map by how much each
  place changed between two years. Choose the first year in the *since* list, and the
  second year on the timeline.
- **Current euros / 2025 euros.** For money values (GDP, earnings, house prices), the
  *2025 euros* switch removes inflation, so you can compare years fairly.
- **Table.** The **☰** button opens a table of every place for the current lens. You can sort
  it, filter it and download it as a CSV file.
- **Compare.** In a place's panel, **Compare** shows two places side by side, with Portugal
  as a whole, on every lens.
- **Save image.** The camera button under the zoom controls saves the current map as a PNG
  image, with its title, colour key and data sources.
- **Map layers.** In the terrain view, the key has switches to show or hide motorways,
  railways and resource icons.
- **Share a view.** The address in the browser always holds the lens, year, place and zoom.
  Copy it to share exactly what you see.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `0` | Terrain view |
| `1` – `6` | Choose a theme. Press again to go to the next lens in that theme |
| `[` and `]` | Previous or next year |
| `Space` | Play or pause the timeline |
| `/` | Search |
| Arrow keys | Move the map |
| `+` and `-` | Zoom in and out |
| `Esc` | Close the panel or dialog |

## Install it and use it offline

Portugaciv works as an app. In Chrome, Edge and on Android, use the **Install** button in the
top bar (or the browser's own install option). On an iPhone or iPad, open the site in Safari,
tap **Share**, then **Add to Home Screen**.

After the first visit, the app and all its data (about 2.5 MB) are stored on your device,
so it also opens without an internet connection. When a new version comes out, the app
tells you and asks you to reload.

## Where the data comes from

- **Statistics:** INE, Statistics Portugal. These are the same series that
  [PORDATA](https://www.pordata.pt) publishes. The **?** button lists every series and the
  date it was last updated.
- **Election results:** the official results of the Ministry of Internal Affairs
  (eleicoes.mai.gov.pt).
- **Land cover:** DGT's Land Use and Land Cover Map (COS 2023), for the mainland.
- **Roads, railways and rivers:** © OpenStreetMap contributors.
- **Boundaries:** Eurostat GISCO. **Relief:** Terrain Tiles on AWS.

### Things to keep in mind

- The hex map simplifies shapes. Small municipalities can cover only one or two hexes.
- The Azores and Madeira keep their true shapes and size, but they are moved closer to the
  mainland.
- Towns and cities in past years are estimates. They use each municipality's population in
  that year, spread the way it is spread today.
- Roads and railways show today's network. Motorways appear from 2001 and railways from 1890.
- INE changed how it counts population in 2021. Changes that cross 2021 carry a note.
- Party lists are grouped into stable blocs. For example, PSD ran alone in 2019 and 2022 and
  in the AD coalition in 2024 and 2025. Both count as PSD/AD.

## For developers

To run it locally, rebuild the data or publish a copy, see [DEVELOPMENT.md](DEVELOPMENT.md).
