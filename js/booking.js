// SIMULATED availability. To connect a backend, replace `availability.month`
// with a request returning the same shape, and `requests.prepare` with a POST.
window.PureSpace = window.PureSpace || {};
(() => {
  const RULES = window.SITE.booking;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const hash = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

  // Deterministic fake bookings so the same date always looks the same.
  const busy = (date) => {
    const h = hash(date);
    if (h % 9 === 0) return [[RULES.open, RULES.close]];
    return [[], [[9 * 60, 11 * 60]], [[13 * 60, 16 * 60]], [[8 * 60, 10 * 60], [15 * 60, 18 * 60]]][(h >>> 4) % 4];
  };
  const slots = (date, duration, zone, today = new Date(), taken = busy(date)) => {
    const [y, m, d] = date.split("-").map(Number);
    const day = new Date(y, m - 1, d);
    const open = zone && zone.days.includes(day.getDay()) && !RULES.holidays.includes(date) &&
      day >= addDays(today, RULES.leadDays) && day <= addDays(today, RULES.horizonDays);
    if (!open || !duration) return [];
    const result = [];
    for (let start = RULES.open; start + duration <= RULES.close; start += RULES.step) {
      // Travel time is kept free on both sides of other bookings.
      if (taken.every(([from, to]) => start + duration + zone.buffer <= from || start >= to + zone.buffer)) result.push(start);
    }
    return result;
  };
  const availability = {
    async month(year, month, duration, zone, today = new Date()) {
      const days = new Date(year, month + 1, 0).getDate();
      return Array.from({ length: days }, (_, i) => {
        const date = iso(new Date(year, month, i + 1));
        return { date, slots: slots(date, duration, zone, today) };
      });
    },
  };
  const earliest = (duration, zone, today = new Date()) => {
    for (let i = RULES.leadDays; i <= RULES.horizonDays; i++) {
      const date = iso(addDays(today, i));
      const [start] = slots(date, duration, zone, today);
      if (start !== undefined) return { date, start };
    }
    return null;
  };
  const requests = {
    // Opens nothing and stores nothing: returns an email draft link.
    prepare: ({ subject, lines }) =>
      `mailto:${window.SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`,
  };
  const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  window.PureSpace.booking = { RULES, iso, addDays, slots, earliest, availability, requests, clock };
})();
