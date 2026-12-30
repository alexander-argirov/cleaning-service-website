# PureSpace Cleaning

One-page website for a **fictional** cleaning company in Sofia: coverage map, quote calculator, printable quote and simulated booking, in English and Bulgarian. Portfolio demo, not a paid client project; no service is offered and nothing is booked.

HTML, CSS and vanilla JavaScript. No build step, backend or API key. [Leaflet](https://leafletjs.com/) is bundled in `vendor/`.

## Run

```powershell
python -m http.server 8000
```

Opening `index.html` directly mostly works, but map images are deliberately not requested from `file://` and some fonts need HTTP.

## Customize

| What | Where |
| --- | --- |
| Name, city, contacts, hours, zones, transport fees, districts, postcodes | `config.js` |
| Stair, carrying-distance and parking fees and times | `access` in `config.js` |
| Service prices, discounts, durations, team limits | `pricing.js` |
| Opening hours, booking horizon, public holidays | `booking` in `config.js` |
| Travel buffer per zone | `coverage.zones[].buffer` in `config.js` |
| Bulgarian translations | `js/i18n.js` |
| Texts, photos, SEO tags, contact fallbacks | `index.html` (also the city name in static texts and the map search country in `js/coverage.js`) |
| Colors and fonts | `:root` in `styles.css` |

## Access pricing

- Stairs are charged per floor only when there is no elevator or the equipment does not fit. Basement floors count; the ground floor (0) is free. `freeFloors` can exempt lower floors.
- Carrying distance is charged per started step beyond the free metres.
- Access and parking fees are added after the minimum booking amount. Recurring discounts do not reduce them.
- Carrying time is added to the visit; the total duration is rounded up to 30 minutes, so a small addition may not change it.

## Languages

English is the default; the choice is kept in `localStorage` (`ps-lang`). English text is the lookup key: an entry missing from `js/i18n.js` stays in English. Elements marked `data-no-i18n` are rendered by scripts through `t()`. Changing a price, service or zone label needs a matching dictionary entry.

## External services and privacy

- Map tiles load from OpenStreetMap only once the map section is visible. They need an accurate `Referer`, so do not add a `no-referrer` or `same-origin` policy. If tiles are blocked or unreachable, the zones show on a plain schematic with a notice. The provider is set in `map` in `config.js`.
- A street address is sent to OpenStreetMap Nominatim only when **Check** is pressed. Postcodes and district names are matched in the browser. A Latin-letter address with no result is retried once in Cyrillic.
- Only the language choice is stored. Nothing else is sent or stored. Requests become email drafts in the visitor's own email app.

The public [tile](https://operations.osmfoundation.org/policies/tiles/) and [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) servers are for light use. Use a hosted provider for a real business.

## Demo limits

Availability is generated, prices are invented, zones are straight-line circles, and district coordinates and postcodes are approximate. The dirt in the "before" images is digitally painted onto the same photo. The public holiday list is a demo and must be verified.

## Backend integration

Replace `availability.month` and `requests.prepare` in `js/booking.js` with API calls of the same shape. The server must recalculate prices and coverage, validate input and prevent double booking.

## GitHub Pages

Put this folder's contents at the root of a repository, then **Settings → Pages → Deploy from a branch**. Paths are relative. Afterwards add canonical, `og:url` and `og:image` tags.

## Test

Needs `pip install playwright` and Microsoft Edge. OpenStreetMap requests are stubbed.

```powershell
python tests/site_test.py            # add the path to axe.min.js for the accessibility audit
```

## Credits and licenses

| Files | Source | License |
| --- | --- | --- |
| `hero-island-*` | [NeONBRAND, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Blue_white_kitchen_interior_(Unsplash).jpg) | CC0 |
| `hero-loft-*` | [Naomi Hébert, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kitchen_(Unsplash).jpg) | CC0 |
| `living-room-*` | [rawpixel](https://www.rawpixel.com/image/5924880/photo-image-public-domain-living-room) | CC0 |
| `floor-*` | [rawpixel](https://www.rawpixel.com/image/5903577/photo-image-public-domain-house-living-room) | CC0 |
| `cleaning-surface-*` | [rawpixel](https://www.rawpixel.com/image/6074009/cleaning-kitchen-counter) | CC0 |
| `kitchen-*` | [Matt Bango, StockSnap](https://stocksnap.io/photo/farmhouse-kitchen-QSX4WH8BDB) | CC0 |
| `job-floor-*` | [rawpixel](https://www.rawpixel.com/image/5903631/free-mop-public-domain-cc0-photo) | CC0 |
| `job-vacuum-*` | [Shixart1985, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Cooking_in_a_kitchen_with_vegetables_and_a_handheld_kitchen_appliance_on_a_wooden_table.jpg), cropped and resized | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `job-windows-*` | [Myfreeweb, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Cleaners_(68409171).jpeg), cropped and resized | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `compare-kitchen-*` | Derived from `hero-loft` | CC0 |
| `compare-bathroom-*` | Derived from [Choi Kwang-mo, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2020-08-16_things_places_in_south_korea_IMG_0296.jpg) | CC0 |
| `compare-upholstery-*` | Derived from `living-room` source photo | CC0 |
| `office-*` | [Benjamin Child, StockSnap](https://stocksnap.io/photo/table-chairs-7OPWOSQFXS) | CC0 |
| Manrope, Fraunces | Google Fonts via Fontsource | [OFL](assets/fonts/OFL.txt), [OFL](assets/fonts/OFL-fraunces.txt) |
| Cyrillic: Manrope, Playfair Display | Google Fonts via Fontsource | [OFL](assets/fonts/OFL.txt), [OFL](assets/fonts/OFL-playfair.txt) |
| Leaflet 1.9.4 | [leafletjs.com](https://leafletjs.com/) | [BSD-2-Clause](vendor/leaflet/LICENSE) |

Photo licenses are as listed by Wikimedia Commons or the Openverse catalog on 2026-12-30; recheck before commercial use. No code license has been chosen.
