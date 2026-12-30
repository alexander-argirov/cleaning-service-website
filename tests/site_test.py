"""Browser tests. Needs: pip install playwright; uses the installed Microsoft Edge.
Run: python tests/site_test.py [path-to-axe.min.js]
Map tiles and address search are stubbed for every page, so no request reaches OpenStreetMap.
"""
import base64, functools, itertools, json, math, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
AXE = Path(sys.argv[1]) if len(sys.argv) > 1 else None
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{server.server_port}/"
failures = []


def check(ok, label):
    print("PASS" if ok else "FAIL", label)
    if not ok:
        failures.append(label)


def open_page(browser, width=1280, height=850, geocode=None, tiles=200, url=None, **options):
    page = browser.new_page(viewport={"width": width, "height": height}, **options)
    page.problems, page.external = [], []
    page.on("pageerror", lambda e: page.problems.append(str(e)))
    page.on("console", lambda m: m.type == "error" and page.problems.append(m.text))
    page.on("request", lambda r: not r.url.startswith((URL, "data:", "mailto:")) and page.external.append(r.url))
    page.tiles = []

    def tile(route):
        page.tiles.append(route.request.headers.get("referer"))
        if tiles is None:
            return route.abort()
        route.fulfill(status=tiles, body=PNG, content_type="image/png", headers={"Access-Control-Allow-Origin": "*"})

    page.route("https://tile.openstreetmap.org/**", tile)

    def answer(route):
        if geocode == "fail":
            return route.fulfill(status=503, body="")
        route.fulfill(body=json.dumps(geocode or []), content_type="application/json",
                      headers={"Access-Control-Allow-Origin": "*"})

    page.route("https://nominatim.openstreetmap.org/**", answer)
    page.goto(url or URL, wait_until="load")
    return page


# A valid baseline request for the pure calculator.
BASE = dict(property="apartment", service="regular", size="70", rooms="3", bathrooms="1", windows="0",
            extras=[], frequency="once", floor="1", elevator="yes", equipmentFits="yes", distance="0", parking="free")


def logic(page):
    quote = lambda zone=None, **over: page.evaluate(
        "([i, z]) => PureSpace.quote.calculate(i, z)", [{**BASE, **over}, zone])
    base = quote()
    check(base["total"] == sum(l["cents"] for l in base["lines"]) == 7850, "quote: baseline total equals its lines")
    check(base["duration"] == 210 and base["cleaners"] == 1, "quote: duration rounded to 30 minutes")
    for field, bad in [("size", ""), ("size", "14"), ("size", "601"), ("size", "70.5"), ("size", "1e2"), ("rooms", "0"),
                       ("bathrooms", "-1"), ("windows", "61"), ("floor", "51"), ("floor", "abc"),
                       ("distance", "-1"), ("distance", "501"), ("distance", ""), ("elevator", ""), ("equipmentFits", "")]:
        check(field in quote(**{field: bad})["errors"], f"quote: rejects {field}={bad!r}")
    check(not quote(size="15", rooms="1", bathrooms="0", floor="-2")["errors"], "quote: accepts limits")
    check(quote(size="15", rooms="1", bathrooms="0")["total"] == 6000, "quote: minimum charge applied")
    check("service" in quote(service="office")["errors"], "quote: office service needs an office")
    check("frequency" in quote(service="deep", frequency="weekly")["errors"], "quote: deep cleaning is one-time")
    check(quote(frequency="weekly", size="150")["total"] < quote(size="150")["total"], "quote: recurring discount")
    access_matrix(page)
    check(quote(parking="none")["total"] - base["total"] == 1200, "quote: parking surcharge")
    check(quote({"id": "B", "fee": 600})["total"] - base["total"] == 600, "quote: transport fee")
    big = quote(service="move", size="600", rooms="20", bathrooms="10")
    check(big["custom"] and big["cleaners"] == 3, "quote: very large job needs a manual quote")

    slots = lambda date, duration, zone="A", taken=None: page.evaluate("""([d, n, z, t]) => {
        const zone = SITE.coverage.zones.find((x) => x.id === z) || null;
        return PureSpace.booking.slots(d, n, zone, new Date(2027, 0, 4), t === null ? undefined : t);
    }""", [date, duration, zone, taken])
    check(slots("2027-01-05", 120, taken=[]) == list(range(480, 961, 60)), "booking: free day ends at closing time")
    check(slots("2027-01-05", 600, taken=[]) == [480] and slots("2027-01-05", 630, taken=[]) == [], "booking: duration limit")
    check(slots("2027-01-05", 120, taken=[[600, 720]]) == [780, 840, 900, 960], "booking: no overlap, travel buffer kept around busy time")
    check(slots("2027-01-04", 60, taken=[]) == [], "booking: no same-day booking")
    check(slots("2027-01-10", 60, taken=[]) == [], "booking: Sunday closed")
    check(slots("2027-03-06", 60, taken=[]) == [] and slots("2027-03-05", 60, taken=[]) != [], "booking: 60-day horizon")
    check(slots("2027-01-06", 60, "C", []) == [] and slots("2027-01-05", 60, "C", []) != [], "booking: zone weekdays")
    check(slots("2027-01-05", 60, None, []) == [], "booking: no zone, no slots")

    cover = lambda q: page.evaluate("q => { const r = PureSpace.coverage.lookup(q); return r && (r.zone?.id || 'out'); }", q)
    check([cover("1000"), cover(" lozenets "), cover("1320"), cover("9999"), cover("Nowhere")] == ["A", "A", "out", None, None],
          "coverage: postcode and district lookup")


def access_matrix(page):
    """Every combination of the access inputs, checked against the rules independently."""
    config = page.evaluate("SITE.access")
    stairs, far = config["stairs"], config["distance"]
    cases = [dict(floor=str(f), elevator=e, equipmentFits=q, parking=k, distance=str(d))
             for f, e, q, k, d in itertools.product([-2, -1, 0, 1, 2, 5, 50], ["yes", "no"], ["yes", "no"],
                                                    list(config["parking"]), [0, 20, 21, 45, 46, 500])]
    results = page.evaluate("list => list.map(i => PureSpace.quote.calculate(i, null))", [{**BASE, **c} for c in cases])
    base = page.evaluate("i => PureSpace.quote.calculate(i, null)", BASE)
    base_minutes = 197.0  # 30 + 70 m2 x 1.6 + 3 rooms x 10 + 1 bathroom x 25
    wrong = []
    for case, result in zip(cases, results):
        suitable = case["elevator"] == "yes" and case["equipmentFits"] == "yes"
        floors = 0 if suitable else max(0, abs(int(case["floor"])) - stairs["freeFloors"])
        steps = math.ceil(max(0, int(case["distance"]) - far["freeMetres"]) / far["stepMetres"])
        fee = floors * stairs["feePerFloor"] + steps * far["feePerStep"] + config["parking"][case["parking"]]["price"]
        extra = floors * stairs["minutesPerFloor"] + steps * far["minutesPerStep"]
        minutes = base_minutes + extra
        cleaners = min(3, math.ceil(minutes / 360))
        duration = math.ceil(minutes / cleaners / 30) * 30
        if (result["total"] != base["total"] + fee or result["duration"] != duration or result["cleaners"] != cleaners
                or result["accessMinutes"] != extra or result["total"] != sum(l["cents"] for l in result["lines"])):
            wrong.append(case)
    check(not wrong, f"access: {len(cases)} combinations of floor, elevator, fit, parking and distance {wrong[:3]}")
    ground = [r for c, r in zip(cases, results) if c["floor"] == "0"]
    check(all("floor(s)" not in l["label"] for r in ground for l in r["lines"]), "access: no stair fee on the ground floor")
    small = page.evaluate("i => PureSpace.quote.calculate(i, null)", {**BASE, "size": "15", "rooms": "1", "bathrooms": "0", "floor": "3", "elevator": "no"})
    check(small["total"] == 6000 + 3 * stairs["feePerFloor"], "access: stair fee is charged on top of the minimum")
    changed = page.evaluate("""i => {
        SITE.access.stairs.feePerFloor = 1000; SITE.access.stairs.freeFloors = 1;
        const total = PureSpace.quote.calculate(i, null).total;
        SITE.access.stairs.feePerFloor = 300; SITE.access.stairs.freeFloors = 0;
        return total;
    }""", {**BASE, "floor": "3", "elevator": "no"})
    check(changed == base["total"] + 2000, "access: fees follow config.js")


def features(browser):
    page = open_page(browser, 1280, 900, reduced_motion="reduce")
    js = page.evaluate
    price = lambda **over: js("(i) => PureSpace.quote.calculate(i, null)", {**BASE, **over})
    c = price(service="construction")
    check(c["total"] == 6000 + 70 * 160 + 3 * 500 + 1200 and not c["errors"], "quote: post-construction price")
    check("frequency" in price(service="construction", frequency="weekly")["errors"], "quote: post-construction is one-time")
    for frequency, percent in (("weekly", 15), ("fortnightly", 10), ("monthly", 5)):
        r, once = price(size="120", frequency=frequency), price(size="120")
        parts = sum(l["cents"] for l in r["lines"] if l["cents"] > 0)
        check(r["recurring"] and r["oneTime"] == once["total"] and r["total"] == parts - round(parts * percent / 100),
              f"quote: {frequency} per-visit discount {percent}%")
    check(js("""() => SITE.coverage.zones.every((z, i) => {
        const hub = SITE.coverage.hub, at = (km) => PureSpace.coverage.locate({ lat: hub.lat + km / 111.195, lng: hub.lng }).zone;
        return at(z.maxKm - 0.01)?.id === z.id && at(z.maxKm + 0.01)?.id === SITE.coverage.zones[i + 1]?.id; })"""),
        "coverage: both sides of every zone boundary")
    check(js("""['Lozenets', 'Лозенец', '1407', 'гр. София, Лозенец', 'Sofia 1407'].map((q) => PureSpace.coverage.lookup(q)?.district.name)""")
          == ["Lozenets"] * 5, "coverage: English and Bulgarian offline searches")
    zone = "SITE.coverage.zones[0]"
    check(js(f"PureSpace.booking.slots('2027-03-03', 60, {zone}, new Date(2027, 1, 1), [])") == [], "booking: public holiday closed")
    first = js(f"PureSpace.booking.earliest(120, {zone}, new Date(2026, 11, 30))")
    check(first and first["date"] > "2027-01-01", f"booking: earliest date skips holidays {first}")
    check(js(f"PureSpace.booking.earliest(9999, {zone})") is None, "booking: nothing for an impossible duration")

    # Earliest date button, summary edit, invalidation, print, language.
    page.fill("#planner-form [name=size]", "85")
    page.click("[data-next]"); fill_access(page)
    page.click("[data-next]"); page.click("[data-earliest]")
    page.wait_for_selector(".slots input:checked", state="attached")
    check("simulated" in page.inner_text("#earliest-note") and page.locator(".days [aria-pressed=true]").count() == 1,
          "calendar: earliest date selects a day and time")
    check(page.locator(".legend li").count() == 4, "calendar: legend")
    page.click("[data-next]")
    page.fill("#planner-form [name=name]", "Demo Person"); page.fill("#planner-form [name=phone]", "+359 000 000 000"); page.fill("#planner-form [name=email]", "demo@example.com")
    check(page.locator(".summary dd button").count() == 8, "summary: edit control on every editable row")
    page.click("[aria-label='Edit: Parking']")
    check(js("document.activeElement.name") == "parking", "summary: edit opens the step and focuses the field")
    page.click("[data-goto='3']")
    before = js("() => Object.fromEntries(new FormData(document.querySelector('#planner-form')))")
    page.click(".planner-section .lang")
    after = js("() => Object.fromEntries(new FormData(document.querySelector('#planner-form')))")
    check(before == after and js("document.documentElement.lang") == "bg", "language: form state kept")
    summary = page.inner_text(".summary")
    check("Услуга" in summary and "Service" not in summary and "Промени" in summary, "language: summary translated")
    js("window.print = () => { window.printed = true; }")
    page.click("[data-print]")
    sheet = js("document.querySelector('#print-sheet').textContent")
    check(js("window.printed") and "Demo Person" in sheet and "Общо" in sheet and "Не е оферта" in sheet, "print: quote sheet filled")
    page.emulate_media(media="print")
    check(page.locator("#print-sheet").is_visible() and not page.locator("main").is_visible(), "print: only the quote is printed")
    page.emulate_media(media="screen")
    if AXE:
        page.evaluate(AXE.read_text(encoding="utf-8"))
        bad = js("async () => (await axe.run(document)).violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(' | ').slice(0, 200))")
        check(not bad, f"axe: Bulgarian review step {bad}")
    page.reload()
    page.wait_for_timeout(300)
    check(js("document.documentElement.lang") == "bg" and "Изчисли" in page.inner_text(".nav-pill"), "language: preference remembered")
    left = js("""() => [...document.querySelectorAll('h1, h2, h3, legend, label, button, summary, figcaption')]
        .filter((e) => e.offsetParent && /[A-Za-z]{4}/.test(e.innerText.replace(/PureSpace( Cleaning)?/g, ''))).map((e) => e.innerText)""")
    check(not left, f"language: no English headings, labels or buttons left {left[:5]}")
    page.click(".planner-section .lang")
    check(js("document.documentElement.lang") == "en" and "Build your quote" in page.inner_text(".nav-pill"), "language: back to English")

    # A changed visit length drops the chosen time.
    page.click("[data-next]"); fill_access(page); page.click("[data-next]"); page.click("[data-earliest]")
    page.wait_for_selector(".slots input:checked", state="attached")
    page.click("[data-goto='0']"); page.fill("#planner-form [name=size]", "95"); page.click("[data-goto='2']")
    check(page.locator(".slots input:checked").count() == 0 and "choose" in page.inner_text("#e-slot").lower(),
          "calendar: chosen time cleared when the quote changes")
    page.click("[data-goto='1']"); page.fill("#planner-form [name=postcode]", "1000"); page.select_option("#planner-form [name=district]", "Mladost"); page.click("[data-next]")
    check("belongs to" in page.inner_text("#e-postcode"), "location: postcode and district must agree")

    for name in ("bathroom", "upholstery", "kitchen"):
        page.click(f"[data-compare={name}]")
        page.locator(".compare-frame").scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        check(js("(n) => [...document.querySelectorAll('.compare-frame img')].every((i) => i.currentSrc.includes(n) && i.naturalWidth > 0)", name),
              f"compare: {name} images load")
    check(not page.problems, f"features: no console errors {page.problems[:3]}")
    page.close()

    page = open_page(browser, 390, 844, has_touch=True, is_mobile=True, reduced_motion="reduce")
    page.locator(".compare-frame").scroll_into_view_if_needed()
    box = page.locator("#compare-range").bounding_box()
    page.touchscreen.tap(box["x"] + box["width"] * 0.8, box["y"] + box["height"] / 2)
    check(int(page.input_value("#compare-range")) > 65, "mobile: touch moves the before/after slider")
    page.locator("#planner-form [name=size]").scroll_into_view_if_needed(); page.tap("#planner-form [name=size]")
    check(page.evaluate("getComputedStyle(document.querySelector('.receipt')).position") == "static", "mobile: price bar leaves room for the keyboard")
    page.evaluate("document.activeElement.blur()")
    check(page.evaluate("getComputedStyle(document.querySelector('.receipt')).position") == "sticky", "mobile: price bar returns")
    page.locator(".receipt summary").tap()
    check(page.locator(".receipt li").count() > 3 and page.locator(".receipt li").first.is_visible(), "mobile: itemized price expands")
    check(page.get_attribute("#planner-form [name=phone]", "type") == "tel" and page.get_attribute("#planner-form [name=email]", "type") == "email"
          and page.get_attribute("#planner-form [name=postcode]", "inputmode") == "numeric", "mobile: keyboard types")
    for lang in ("en", "bg"):
        check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"mobile: no horizontal scroll ({lang})")
        page.click(".planner-section .lang")
    page.close()
    for width in (320, 768, 1024, 5120):
        page = open_page(browser, width, 900)
        page.click(".nav-pill .lang"); page.wait_for_timeout(200)
        wide = page.evaluate("[...document.querySelectorAll('.nav-pill > *')].some((e) => e.getBoundingClientRect().right > innerWidth)")
        check(not wide and page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"Bulgarian: fits {width}px")
        page.close()


def map_checks(browser):
    show = lambda page: (page.locator("#map").scroll_into_view_if_needed(), page.wait_for_timeout(600))
    def lookup(page):
        page.fill("#coverage-query", "1407")
        page.press("#coverage-query", "Enter")
        return "Covered" in page.inner_text("#coverage-result")

    page = open_page(browser)
    page.wait_for_timeout(400)
    check(not page.tiles, "map: no tile request before the section is visible")
    page.locator("#planner").scroll_into_view_if_needed()
    page.click("[data-next]")
    page.select_option("#planner-form [name=district]", "Mladost")
    page.wait_for_timeout(400)
    check(not page.tiles, "map: choosing a district elsewhere loads no tiles")
    show(page)
    check(page.tiles and all(r == URL for r in page.tiles), f"map: tiles requested with a Referer ({len(page.tiles)})")
    check(page.locator("#map-notice").is_hidden(), "map: no fallback when tiles load")
    credit = page.locator(".leaflet-control-attribution")
    credit.evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})")
    page.wait_for_timeout(300)
    check("OpenStreetMap" in credit.inner_text() and page.evaluate("""() => { const e = document.querySelector('.leaflet-control-attribution a[href*=copyright]');
        const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + 2, r.y + r.height / 2)); }"""),
          "map: attribution visible and not covered")
    page.close()

    for width, status, label in ((1280, 403, "403 block image"), (390, 403, "403 block image, mobile"), (1280, None, "network failure")):
        page = open_page(browser, width, 850, tiles=status)
        show(page)
        check(page.locator("#map-notice").is_visible() and page.locator("#map .leaflet-tile").count() == 0
              and page.locator("#map path").count() >= 3, f"map fallback: {label}")
        check(lookup(page), f"map fallback: address check still works ({label})")
        page.close()

    page = open_page(browser, url=(ROOT / "index.html").as_uri())
    show(page)
    check(not page.tiles and page.locator("#map-notice").is_visible() and lookup(page),
          "map: opened from disk, no tile requests, schematic and checks work")
    page.close()


def available_date(page):
    return page.locator(".days button[aria-disabled=false]").first


def fill_access(page):
    page.fill("[name=address]", "1 Example Street")
    page.fill("[name=postcode]", "1407")


with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")

    for width in (320, 390, 768, 1024, 1440):
        page = open_page(browser, width, reduced_motion="reduce")
        for image in page.locator("img[loading=lazy]").all():
            if image.is_visible():
                image.scroll_into_view_if_needed()
        page.locator("#coverage").scroll_into_view_if_needed()
        page.wait_for_selector(".leaflet-container")
        check(not page.problems, f"{width}px: no errors {page.problems[:2]}")
        check(all("tile.openstreetmap.org" in u for u in page.external), f"{width}px: only map tiles leave the site")
        check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{width}px: no horizontal overflow")
        page.close()

    # Wizard layout: wide, nothing under the navigation, no inner scrollbars.
    measure = """() => {
        const app = document.querySelector('.app'), form = document.querySelector('#planner-form');
        const nav = document.querySelector('.nav-pill').getBoundingClientRect(), box = document.querySelector('.receipt').getBoundingClientRect();
        const cols = [...document.querySelectorAll('.step:not([hidden]) .cols > *')].map((e) => Math.round(e.getBoundingClientRect().top));
        return { width: app.getBoundingClientRect().width, height: form.getBoundingClientRect().height, navBottom: nav.bottom,
            price: box.top < innerHeight && box.bottom > 0, sideways: document.documentElement.scrollWidth > innerWidth,
            sideBySide: new Set(cols).size === 1,
            scrollers: [app, ...app.querySelectorAll('*')].filter((e) => e.tagName !== 'TEXTAREA' &&
                /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).length };
    }"""
    for width, height in ((5120, 1440), (2560, 1440), (1920, 1080), (1440, 900), (1366, 768), (1024, 768), (768, 1024), (390, 844), (320, 700)):
        page = open_page(browser, width, height, reduced_motion="reduce")
        bad = []
        for step in range(4):
            if step == 1:
                page.click("[data-next]"); fill_access(page)
            elif step == 2:
                page.click("[data-next]"); available_date(page).click(); page.locator(".slots label").first.click()
            elif step == 3:
                page.click("[data-next]")
            page.evaluate("document.querySelector('#planner-form').scrollIntoView({block: 'start', behavior: 'instant'})")
            page.wait_for_timeout(200)
            m = page.evaluate(measure)
            if m["sideways"] or m["scrollers"] or not m["price"] or m["navBottom"] > 0:
                bad.append((step, m))
            if width >= 1920 and (m["width"] != 1600 or m["height"] > height):
                bad.append((step, m))
            if step == 3 and m["sideBySide"] != (width >= 768):
                bad.append((step, m))
        check(not bad, f"layout {width}x{height}: price visible, no overlap or inner scroll {bad[:2]}")
        page.close()

    map_checks(browser)
    features(browser)
    page = open_page(browser)
    logic(page)
    check(page.external == [], "no third-party request before the map is near")
    page.close()

    # Coverage check feeding the planner, then a complete booking request.
    page = open_page(browser)
    result = page.locator("#coverage-result")
    page.click("#coverage-form button")
    check("Enter an address" in result.inner_text(), "coverage: empty search explained")
    page.fill("#coverage-query", "9999"); page.click("#coverage-form button")
    check("not in the demo list" in result.inner_text(), "coverage: unknown postcode")
    page.fill("#coverage-query", "1320"); page.click("#coverage-form button")
    check("Outside" in result.inner_text() and page.locator("#coverage-apply").is_hidden(), "coverage: outside area cannot be applied")
    page.fill("#coverage-query", "1712"); page.click("#coverage-form button")
    check("City zone" in result.inner_text() or "Outer zone" in result.inner_text(), "coverage: covered postcode")
    page.click("#coverage-apply")
    check(page.input_value("[name=district]") == "Mladost" and page.input_value("[name=postcode]") == "1712", "coverage: fills the planner")
    check("Transport, zone" in page.locator(".receipt ul").inner_text(), "coverage: transport fee in estimate")

    page.fill("[name=size]", "5"); page.click("[data-next]")
    check(page.locator("[data-step='0']").is_visible() and page.locator(".total").inner_text() == "—", "wizard: invalid size blocks progress")
    page.fill("[name=size]", "70"); page.click("[data-next]")
    page.click("[data-goto='3']")
    check(page.locator("[data-step='1']").is_visible(), "wizard: cannot skip the address")
    fill_access(page)
    check(page.input_value("[name=district]") == "Lozenets", "wizard: postcode selects district")
    total, duration, fits = page.locator(".total"), page.locator(".duration"), page.locator("[data-field=equipmentFits]")
    start = (total.inner_text(), duration.inner_text())
    page.fill("[name=floor]", "6"); page.locator("[data-field=elevator] label", has_text="No").click()
    check(fits.is_hidden() and total.inner_text() != start[0] and duration.inner_text() != start[1], "access: no elevator updates price and time")
    check("Carrying equipment, 6 floor(s)" in page.locator(".receipt ul").inner_text(), "access: stair line itemized")
    page.locator("[data-field=elevator] label", has_text="Yes").click()
    check(fits.is_visible() and total.inner_text() == start[0], "access: suitable elevator removes the fee")
    fits.locator("label", has_text="No").click()
    check(total.inner_text() != start[0], "access: unsuitable elevator adds the fee")
    page.fill("[name=floor]", "0")
    check(total.inner_text() == start[0], "access: ground floor is free")
    page.fill("[name=distance]", "120")
    check("Carrying from parking, 120 m" in page.locator(".receipt ul").inner_text(), "access: distance line itemized")
    page.fill("[name=distance]", "-5"); page.click("[data-next]")
    check(page.locator("[data-step='1']").is_visible() and total.inner_text() == "—", "access: invalid distance blocks progress")
    page.fill("[name=distance]", "60")
    page.fill("[name=accessNotes]", "Gate code at the entrance")
    page.click("[data-next]")
    page.click("[data-next]")
    check("Choose an available date" in page.locator("#e-slot").inner_text(), "calendar: date and time required")
    closed = page.locator(".days button[aria-disabled=true]").first
    closed.click(force=True)
    check(closed.get_attribute("aria-pressed") == "false", "calendar: unavailable date cannot be picked")
    available_date(page).focus()
    before = page.evaluate("document.activeElement.dataset.date")
    page.keyboard.press("ArrowRight")
    check(page.evaluate("document.activeElement.dataset.date") > before, "calendar: arrow keys move focus")
    for _ in range(5):
        page.keyboard.press("ArrowDown")
    check(page.evaluate("document.activeElement.dataset.date.slice(0, 7)") > before[:7], "calendar: arrows cross into the next month")
    available_date(page).click()
    page.locator(".slots label").first.click()
    page.click("[data-goto='0']")
    page.fill("[name=size]", "600"); page.fill("[name=rooms]", "20"); page.locator("[data-field=service] label", has_text="Deep").click()
    page.click("[data-goto='2']")
    check("manual quote" in page.locator("#calendar-note").inner_text() and page.locator(".days [aria-disabled=false]").count() == 0,
          "calendar: oversized job clears dates")
    page.click("[data-goto='0']")
    page.fill("[name=size]", "70"); page.fill("[name=rooms]", "3")
    page.click("[data-goto='2']")
    available_date(page).click()
    page.locator(".slots label").first.click()
    page.click("[data-next]")
    page.click("[data-step='3'] [type=submit]")
    check(page.locator("#planner-form [aria-invalid=true]").count() == 3, "review: contact details required")
    page.fill("[name=name]", "Test Person"); page.fill("#planner-form [name=phone]", "abc"); page.fill("#planner-form [name=email]", "x@")
    page.click("[data-step='3'] [type=submit]")
    check(page.locator("#planner-form [aria-invalid=true]").count() == 2, "review: bad phone and email rejected")
    page.fill("#planner-form [name=phone]", "+359 888 000 000"); page.fill("#planner-form [name=email]", "test@example.com")
    page.fill("[name=notes]", "Cat & <b>keys</b>")
    page.click("[data-step='3'] [type=submit]")
    mailto = page.locator("#planner-form").get_attribute("data-mailto") or ""
    check(mailto.startswith("mailto:hello@purespace.example?") and "not%20a%20confirmed" in mailto and "%3Cb%3E" in mailto,
          "review: encoded draft marked unconfirmed")
    check("Gate%20code" in mailto and "60%20m" in mailto, "review: access details in the draft")
    check("Nothing is booked" in page.locator("#planner-status").inner_text(), "review: no false confirmation")
    page.click("[data-service=office]")
    check(page.is_checked("[name=property][value=office]") and page.is_checked("[name=service][value=office]"), "service panel preselects the planner")
    check(not page.problems, f"flow: no errors {page.problems[:2]}")
    page.close()

    hit = [{"lat": "42.6701", "lon": "23.3205", "display_name": "Example Street, Lozenets, Sofia"}]
    for reply, expected in [(hit, "Covered"), ([], "Address not found"), ("fail", "unavailable")]:
        page = open_page(browser, geocode=reply)
        page.fill("#coverage-query", "Example Street 5"); page.click("#coverage-form button")
        page.locator("#coverage-result", has_text=expected).wait_for()
        check(True, f"address search: {expected.lower()}")
        if reply == hit:
            page.click("#coverage-apply")
            check(page.input_value("[name=address]") == "Example Street 5", "address search: fills the planner address")
        page.close()

    # Navigation, carousel, comparison slider and message form.
    page = open_page(browser, 390, 800)
    button, link = page.locator(".menu-button"), page.locator("#site-nav a[href='#faq']")
    check(not link.is_visible(), "menu starts closed on mobile")
    button.click()
    check(link.is_visible(), "menu opens")
    page.keyboard.press("Escape")
    check(not link.is_visible() and button.evaluate("e => e === document.activeElement"), "Escape closes menu")
    page.click("[aria-label='Next image']")
    check(page.locator(".slide-index").inner_text() == "02", "carousel: next")
    page.click(".pause")
    check(page.locator(".pause").get_attribute("aria-label") == "Play slideshow", "carousel: can be paused")
    page.locator("#compare-range").focus(); page.keyboard.press("End")
    check(page.locator(".compare-frame").evaluate("e => e.style.getPropertyValue('--split')") == "100%", "comparison: keyboard control")
    page.click("#quote-form button")
    check(page.locator("#quote-form [aria-invalid=true]").count() == 3, "message form: empty rejected")
    page.fill("#f-name", "Test"); page.fill("#f-email", "test@example.com"); page.fill("#f-message", "Hello")
    page.click("#quote-form button")
    check((page.locator("#quote-form").get_attribute("data-mailto") or "").startswith("mailto:"), "message form: draft prepared")
    page.close()

    page = open_page(browser, reduced_motion="reduce")
    check(page.locator(".pause").get_attribute("aria-label") == "Play slideshow", "reduced motion: no autoplay")
    check(not page.evaluate("document.documentElement.classList.contains('motion')"), "reduced motion: no reveal or parallax")
    check(page.locator(".marquee div").evaluate("e => getComputedStyle(e).animationName") == "none", "reduced motion: marquee still")

    static = open_page(browser, java_script_enabled=False)
    check(static.locator("#site-nav a").first.is_visible() and static.locator(".app").is_hidden(), "without JavaScript: nav works, app hidden")
    read = "[...document.querySelectorAll('[data-text],[data-href]')].map(e => e.textContent + (e.getAttribute('href') || ''))"
    check(page.evaluate(read) == static.evaluate(read), "HTML fallbacks match config.js")

    if AXE:
        for width in (390, 1280):
            page = open_page(browser, width, reduced_motion="reduce", bypass_csp=True)
            page.add_script_tag(path=AXE)

            def audit(label):
                found = page.evaluate("axe.run().then(r => r.violations.map(v => v.id + ': ' + v.nodes.slice(0, 3).map(n => n.target).join(' ')))")
                check(not found, f"axe {width}px {label} {found}")

            page.locator("#coverage").scroll_into_view_if_needed(); page.wait_for_selector(".leaflet-container")
            page.fill("#coverage-query", "1407"); page.click("#coverage-form button")
            audit("page and coverage result")
            page.click("#coverage-apply"); page.click("[data-next]"); audit("access step")
            fill_access(page); page.click("[data-next]"); available_date(page).click(); page.locator(".slots label").first.click()
            audit("calendar step")
            page.click("[data-next]"); audit("review step")
    browser.close()

server.shutdown()
print(f"{len(failures)} failure(s)")
sys.exit(bool(failures))
