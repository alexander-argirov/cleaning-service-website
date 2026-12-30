// Coverage checker: works without the map; the map is loaded when scrolled near.
(() => {
  "use strict";
  const { coverage, planner, quote, i18n } = window.PureSpace;
  const { t } = i18n;
  const { zones, hub } = window.SITE.coverage;
  const form = document.getElementById("coverage-form");
  const input = document.getElementById("coverage-query");
  const output = document.getElementById("coverage-result");
  const apply = document.getElementById("coverage-apply");
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let map = null, pin = null, found = null, query = "", request = 0;

  const renderZones = () => document.querySelector(".zones").replaceChildren(...zones.map((z) => {
    const li = document.createElement("li");
    const dot = document.createElement("i");
    dot.style.background = z.color;
    li.append(dot, t("{zone}: up to {km} km, transport {fee}, {days}", {
      zone: t(z.label), km: z.maxKm, fee: z.fee ? quote.money(z.fee) : t("included"),
      days: z.days.length === 6 ? t("Mon–Sat") : z.days.map((d) => t(dayNames[d])).join(", "),
    }));
    return li;
  }));
  renderZones();

  // Shown instead of tiles. Zones, markers, clicks and address checks keep working.
  const notice = document.getElementById("map-notice");
  let problem = "";
  const drawNotice = () => {
    notice.hidden = !problem;
    notice.textContent = problem && t(problem);
  };
  const fallback = (reason, layer) => {
    problem = reason;
    layer?.remove();
    document.getElementById("map").classList.add("schematic");
    drawNotice();
  };
  // OpenStreetMap may answer a blocked client with a picture and an error status,
  // which an <img> displays normally. Check the status of one tile, once.
  const addTiles = (L) => {
    const settings = window.SITE.map;
    // A page opened from disk sends no Referer, which the tile policy requires.
    if (!/^https?:$/.test(location.protocol)) return fallback("Map images need the page to be served over http or https. Zones and address checks still work.");
    if (!settings.tiles) return fallback("Map images are switched off. Zones and address checks still work.");
    const unavailable = "Map images are unavailable right now. Zones and address checks still work.";
    const layer = L.tileLayer(settings.tiles, { maxZoom: settings.maxZoom, attribution: settings.attribution });
    let loaded = 0, failed = 0, checked = false;
    layer.on("tileload", (event) => {
      loaded++;
      if (checked) return;
      checked = true;
      fetch(event.tile.src, { cache: "force-cache" })
        .then((response) => { if (!response.ok || response.headers.get("x-blocked")) fallback(unavailable, layer); })
        .catch(() => {});
    });
    layer.on("tileerror", () => { if (++failed >= 3 && !loaded) fallback(unavailable, layer); });
    layer.addTo(map);
  };

  const createMap = () => {
    if (map || !window.L) return;
    const L = window.L;
    map = L.map("map", { scrollWheelZoom: false, maxZoom: window.SITE.map.maxZoom });
    // The floating card covers the bottom right, so attribution goes bottom left.
    map.attributionControl.setPosition("bottomleft");
    // Keep the zones visible beside the floating card on wide screens.
    const radius = zones[zones.length - 1].maxKm * 1000;
    map.fitBounds(L.latLng(hub.lat, hub.lng).toBounds(radius * 2),
      { paddingBottomRight: [innerWidth > 1000 ? 520 : 0, 0], animate: false });
    addTiles(L);
    [...zones].reverse().forEach((z) => L.circle([hub.lat, hub.lng], { radius: z.maxKm * 1000, color: z.color, weight: 1.5, fillOpacity: 0.1, interactive: false }).addTo(map));
    map.on("click", (e) => {
      const point = coverage.locate(e.latlng);
      request++;
      report({ ...point, label: t("Map point near {name}", { name: coverage.districtName(point.district) }) }, "");
    });
    if (found) mark();
  };
  const mark = () => {
    if (!map) return;
    if (pin) pin.remove();
    pin = window.L.circleMarker([found.lat, found.lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#1e2220", fillOpacity: 1 }).addTo(map);
    map.setView([found.lat, found.lng], 12, { animate: false });
  };
  new IntersectionObserver((entries, observer) => {
    if (entries.some((e) => e.isIntersecting)) { observer.disconnect(); createMap(); }
  }, { threshold: 0.05 }).observe(document.getElementById("map"));

  // Messages are kept as translation keys so a language change can redraw them.
  let message = null;
  const draw = () => {
    if (!message) return output.replaceChildren();
    const [title, detail, ok] = message();
    const strong = document.createElement("strong");
    strong.textContent = title;
    const p = document.createElement("p");
    p.textContent = detail;
    output.className = ok === undefined ? "" : ok ? "ok" : "no";
    output.replaceChildren(strong, p);
  };
  const say = (title, detail = "", ok) => { message = () => [t(title), detail && t(detail), ok]; draw(); };
  function report(result, text) {
    found = result; query = text;
    message = () => {
      const z = found.zone;
      return [z ? t("Covered: {zone}", { zone: t(z.label) }) : t("Outside the service area"),
        `${found.label}. ${t("About {km} km from the centre.", { km: found.distance.toFixed(1) })}` +
        (z ? " " + t("Transport {fee}. Availability is simulated.", { fee: z.fee ? quote.money(z.fee) : t("included") }) : ""), Boolean(z)];
    };
    draw();
    apply.hidden = !result.zone;
    mark(); // The map itself is only created once its section is visible.
  }
  // Keeps the map in step with the district chosen in the planner.
  window.PureSpace.map = { show: (result) => report(result, "") };
  document.addEventListener("ps:lang", () => { renderZones(); draw(); drawNotice(); });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    const mine = ++request;
    apply.hidden = true; found = null;
    if (text.length < 3) { say("Enter an address, district or 4-digit postcode.", "", false); input.focus(); return; }
    const local = coverage.lookup(text);
    if (local) return report(local, text);
    if (/^\d+$/.test(text)) return say("Postcode not in the demo list", "Try a street address or district name instead.", false);
    say("Searching OpenStreetMap…", "");
    try {
      const hit = await coverage.geocode(text);
      if (mine !== request) return;
      if (hit) report(hit, text);
      else say("Address not found", "Check the spelling, or try a district or postcode.", false);
    } catch {
      if (mine === request) say("Search is unavailable right now", "Try a district or postcode: those work offline.", false);
    }
  });
  input.addEventListener("input", () => { request++; apply.hidden = true; message = null; output.replaceChildren(); output.className = ""; });
  apply.addEventListener("click", () => planner.useLocation(found, query));
})();
