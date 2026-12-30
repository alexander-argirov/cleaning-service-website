// Demo price list. Money is in euro cents, time in person-minutes.
window.PRICING = {
  currency: "EUR",
  minimum: 6000,
  services: {
    regular: { label: "Regular home cleaning", base: 2000, perM2: 45, minPerM2: 1.6, recurring: true },
    deep: { label: "Deep cleaning", base: 4000, perM2: 95, minPerM2: 3 },
    move: { label: "Move-in / move-out", base: 4500, perM2: 110, minPerM2: 3.2 },
    construction: { label: "Post-construction cleaning", base: 6000, perM2: 160, minPerM2: 4.5 },
    office: { label: "Small office cleaning", base: 3000, perM2: 40, minPerM2: 1.3, recurring: true, only: "office" },
  },
  properties: {
    apartment: { label: "Apartment", percent: 0 },
    house: { label: "House", percent: 10 },
    office: { label: "Office", percent: 5 },
  },
  baseMinutes: 30,
  room: { price: 500, minutes: 10 },
  bathroom: { price: 1200, minutes: 25 },
  extras: {
    oven: { label: "Inside oven", price: 2000, minutes: 45 },
    fridge: { label: "Inside fridge", price: 1500, minutes: 30 },
    cupboards: { label: "Inside cupboards", price: 2500, minutes: 60 },
    balcony: { label: "Balcony", price: 1200, minutes: 30 },
    carpet: { label: "Carpet refresh", price: 3000, minutes: 60 },
  },
  window: { price: 450, minutes: 12 },
  // Access and parking fees are in config.js.
  frequency: {
    once: { label: "One-time", percent: 0 },
    weekly: { label: "Weekly", percent: 15 },
    fortnightly: { label: "Every two weeks", percent: 10 },
    monthly: { label: "Monthly", percent: 5 },
  },
  limits: { size: [15, 600], rooms: [1, 20], bathrooms: [0, 10], windows: [0, 60], floor: [-2, 50], distance: [0, 500] },
  team: { minutesPerCleaner: 360, max: 3, maxVisitMinutes: 480 },
};
