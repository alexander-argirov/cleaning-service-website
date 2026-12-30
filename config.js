// Business and coverage settings (demo values). Also update <head> and the
// fallback text in index.html, shown before or without JavaScript.
window.SITE = {
  name: "PureSpace Cleaning",
  city: "Sofia",
  phone: "+359 000 000 000",
  email: "hello@purespace.example",
  hours: "Monday to Saturday, 08:00–18:00",
  // Access fees. Money in euro cents, time in person-minutes. 0 disables a fee.
  access: {
    // Charged per floor only without a suitable elevator. Never on the ground floor.
    stairs: { freeFloors: 0, feePerFloor: 300, minutesPerFloor: 10 },
    // Parking to entrance: charged per started step beyond the free distance.
    distance: { freeMetres: 20, stepMetres: 25, feePerStep: 200, minutesPerStep: 5 },
    parking: {
      free: { label: "Free parking on site", price: 0 },
      paid: { label: "Paid parking nearby", price: 800 },
      none: { label: "No parking", price: 1200 },
    },
  },
  // Simulated booking rules. Times are minutes after midnight; dates are YYYY-MM-DD.
  booking: {
    open: 480, close: 1080, step: 60, leadDays: 1, horizonDays: 60,
    // Demo list of Bulgarian public holidays. Verify (including moved days off) before real use.
    holidays: ["2026-12-31", "2027-01-01", "2027-03-03", "2027-04-30", "2027-05-01", "2027-05-02", "2027-05-03", "2027-05-06",
      "2027-05-24", "2027-09-06", "2027-09-22", "2027-12-24", "2027-12-25", "2027-12-26"],
  },
  // Map tiles. Keep this host in the Content Security Policy in index.html (img-src and
  // connect-src). Set tiles to "" to show the built-in schematic without any tile requests.
  map: {
    tiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap">Report a map issue</a>',
  },
  coverage: {
    hub: { lat: 42.6977, lng: 23.3219 },
    // Straight-line distance from the hub. fee: transport in cents. days: 1=Mon … 6=Sat.
    // buffer: travel minutes kept free before and after other bookings.
    zones: [
      { id: "A", buffer: 30, label: "Central zone", maxKm: 3.5, fee: 0, days: [1, 2, 3, 4, 5, 6], color: "#0f6b4c" },
      { id: "B", buffer: 45, label: "City zone", maxKm: 7, fee: 600, days: [1, 2, 3, 4, 5, 6], color: "#3f9c78" },
      { id: "C", buffer: 60, label: "Outer zone", maxKm: 11, fee: 1200, days: [2, 4, 6], color: "#9a7b3f" },
    ],
    // Approximate district centres and a few postcodes each. Verify before real use.
    districts: [
      { name: "Center", bg: "Център", lat: 42.6955, lng: 23.3220, postcodes: ["1000", "1142", "1463"] },
      { name: "Oborishte", bg: "Оборище", lat: 42.6975, lng: 23.3440, postcodes: ["1504", "1505"] },
      { name: "Lozenets", bg: "Лозенец", lat: 42.6700, lng: 23.3200, postcodes: ["1164", "1407", "1421"] },
      { name: "Krasno Selo", bg: "Красно село", lat: 42.6780, lng: 23.2830, postcodes: ["1612", "1618"] },
      { name: "Nadezhda", bg: "Надежда", lat: 42.7300, lng: 23.3000, postcodes: ["1220", "1229"] },
      { name: "Studentski Grad", bg: "Студентски град", lat: 42.6500, lng: 23.3420, postcodes: ["1700"] },
      { name: "Druzhba", bg: "Дружба", lat: 42.6620, lng: 23.4000, postcodes: ["1582", "1592"] },
      { name: "Mladost", bg: "Младост", lat: 42.6490, lng: 23.3790, postcodes: ["1712", "1715", "1750", "1784"] },
      { name: "Lyulin", bg: "Люлин", lat: 42.7150, lng: 23.2500, postcodes: ["1324", "1335", "1359"] },
      { name: "Boyana", bg: "Бояна", lat: 42.6420, lng: 23.2680, postcodes: ["1616"] },
      { name: "Bankya", bg: "Банкя", lat: 42.7060, lng: 23.1470, postcodes: ["1320"] },
    ],
  },
};
