// Service coverage: pure functions plus one user-initiated geocoding call.
window.PureSpace = window.PureSpace || {};
(() => {
  const config = () => window.SITE.coverage;
  const km = (a, b) => {
    const rad = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  };
  const locate = (point) => {
    const distance = km(config().hub, point);
    const zone = config().zones.find((z) => distance <= z.maxKm) || null;
    const district = config().districts.reduce((best, d) => (km(d, point) < km(best, point) ? d : best));
    return { lat: point.lat, lng: point.lng, distance, zone, district };
  };
  const districtName = (d) => (window.PureSpace.i18n.lang === "bg" ? d.bg : d.name);
  // Offline match on a 4-digit postcode and/or a district name, in English or Bulgarian.
  const lookup = (query) => {
    const text = query.trim().toLowerCase().replace(/,/g, " ").replace(/(^|\s)(sofia|софия|гр\.)(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    const code = text.match(/^(\d{4})(?: |$)/)?.[1] || text.match(/(?: |^)(\d{4})$/)?.[1] || null;
    const name = code ? text.replace(code, "").trim() : text;
    const list = config().districts;
    const byName = list.find((d) => d.name.toLowerCase() === name || d.bg.toLowerCase() === name);
    if (name && !byName) return null;
    const byCode = code && list.find((d) => d.postcodes.includes(code));
    const district = byCode || byName;
    if (!district || (code && !byCode)) return null;
    return { ...locate(district), district, get label() { return code ? `${code} ${districtName(district)}` : districtName(district); } };
  };
  // OpenStreetMap Nominatim: only on explicit submit, at most one request per second,
  // results cached. Replace with your own geocoder before production traffic.
  let last = 0;
  const cache = new Map();
  // Many Sofia streets are only indexed in Cyrillic, so a Latin query that finds
  // nothing is retried once in Bulgarian spelling.
  const LATIN = { sht: "щ", zh: "ж", ts: "ц", ch: "ч", sh: "ш", yu: "ю", ya: "я", a: "а", b: "б", c: "к", d: "д", e: "е", f: "ф", g: "г",
    h: "х", i: "и", j: "дж", k: "к", l: "л", m: "м", n: "н", o: "о", p: "п", q: "к", r: "р", s: "с", t: "т", u: "у", v: "в", w: "в", x: "кс", y: "й", z: "з" };
  const cyrillic = (query) => {
    const lower = query.toLowerCase();
    const kind = /\b(boulevard|bulevard|blvd|bul)\b\.?/.test(lower) ? "бул. " : /\b(street|str|ulitsa|ul)\b\.?/.test(lower) ? "ул. " : "";
    const rest = lower.replace(/\b(boulevard|bulevard|blvd|bul|street|str|ulitsa|ul|sofia)\b\.?/g, "").replace(/sht|zh|ts|ch|sh|yu|ya|[a-z]/g, (m) => LATIN[m]);
    return (kind + rest).replace(/[\s,]+/g, " ").trim();
  };
  const search = async (query, lang) => {
    const wait = Math.max(0, last + 1100 - Date.now());
    last = Date.now() + wait;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const city = /[а-я]/i.test(query) ? "София" : window.SITE.city;
    const params = new URLSearchParams({ format: "jsonv2", limit: "1", countrycodes: "bg", "accept-language": lang, q: `${query}, ${city}` });
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Geocoder returned ${response.status}`);
    return (await response.json())[0];
  };
  const geocode = async (query) => {
    const lang = window.PureSpace.i18n.lang;
    const key = `${lang}|${query.toLowerCase()}`;
    if (cache.has(key)) return cache.get(key);
    let hit = await search(query, lang);
    if (!hit && !/[а-я]/i.test(query)) hit = await search(cyrillic(query), lang);
    const found = hit ? { ...locate({ lat: Number(hit.lat), lng: Number(hit.lon) }), label: hit.display_name } : null;
    cache.set(key, found);
    return found;
  };
  window.PureSpace.coverage = { km, locate, lookup, geocode, districtName };
})();
