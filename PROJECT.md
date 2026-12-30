# Architecture

| Layer | Files |
| --- | --- |
| Page and styles | `index.html`, `styles.css`, `planner.css` |
| Data | `config.js` (business, coverage), `pricing.js` |
| Pure logic | `js/quote.js`, `js/coverage.js`, `js/booking.js` (availability and request adapters), `js/i18n.js` (translations) |
| UI | `js/main.js` (navigation, carousel, motion, slider, message form), `js/planner.js`, `js/map.js` |
| Third party | `vendor/leaflet/` |
| Tests | `tests/site_test.py` |

Features: full-width slideshow, expanding service panels, before/after comparisons, activity photos, English and Bulgarian, printable quote, coverage map with address and postcode search, four-step quote and booking wizard, message form, reduced-motion support, strict Content Security Policy.
