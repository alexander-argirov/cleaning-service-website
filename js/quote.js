// Pure quote calculation. A backend must recalculate; never trust client prices.
window.PureSpace = window.PureSpace || {};
(() => {
  const whole = (value) => (typeof value === "number" ? Number.isInteger(value) : /^\s*-?\d+\s*$/.test(value));
  const t = (key, vars) => window.PureSpace.i18n.t(key, vars);
  const validate = (input, P = window.PRICING) => {
    const errors = {};
    for (const [field, [min, max]] of Object.entries(P.limits)) {
      const n = Number(input[field]);
      if (!whole(input[field]) || n < min || n > max) errors[field] = t("Enter a whole number from {min} to {max}.", { min, max });
    }
    const service = P.services[input.service];
    if (!service) errors.service = t("Choose a service.");
    if (!P.properties[input.property]) errors.property = t("Choose a property type.");
    if (service?.only && input.property !== service.only) errors.service = t("Office cleaning is for office properties.");
    if (!window.SITE.access.parking[input.parking]) errors.parking = t("Choose a parking option.");
    if (!P.frequency[input.frequency]) errors.frequency = t("Choose how often.");
    else if (input.frequency !== "once" && service && !service.recurring) errors.frequency = t("{name} is a one-time service.", { name: t(service.label) });
    if (!["yes", "no"].includes(input.elevator)) errors.elevator = t("Say whether there is an elevator.");
    if (input.elevator === "yes" && !["yes", "no"].includes(input.equipmentFits)) errors.equipmentFits = t("Say whether equipment fits.");
    return errors;
  };

  // Floors to carry up or down, and distance steps beyond the free metres.
  const access = (input, A = window.SITE.access) => {
    const suitable = input.elevator === "yes" && input.equipmentFits === "yes";
    const floors = suitable ? 0 : Math.max(0, Math.abs(Number(input.floor)) - A.stairs.freeFloors);
    const steps = Math.ceil(Math.max(0, Number(input.distance) - A.distance.freeMetres) / A.distance.stepMetres);
    return {
      floors, steps,
      stairsFee: floors * A.stairs.feePerFloor,
      distanceFee: steps * A.distance.feePerStep,
      minutes: floors * A.stairs.minutesPerFloor + steps * A.distance.minutesPerStep,
    };
  };

  const calculate = (input, zone, P = window.PRICING) => {
    const errors = validate(input, P);
    if (Object.keys(errors).length) return { errors };
    const service = P.services[input.service];
    const property = P.properties[input.property];
    const n = (field) => Number(input[field]);
    const lines = [];
    const add = (label, cents) => { if (cents) lines.push({ label, cents }); };

    add(t("{name}: call-out", { name: t(service.label) }), service.base);
    add(t("{n} m²", { n: n("size") }), n("size") * service.perM2);
    add(t("{n} room(s)", { n: n("rooms") }), n("rooms") * P.room.price);
    add(t("{n} bathroom(s)", { n: n("bathrooms") }), n("bathrooms") * P.bathroom.price);
    const subtotal = () => lines.reduce((sum, line) => sum + line.cents, 0);
    add(t("{name} adjustment", { name: t(property.label) }), Math.round(subtotal() * property.percent / 100));

    let minutes = P.baseMinutes + n("size") * service.minPerM2 + n("rooms") * P.room.minutes + n("bathrooms") * P.bathroom.minutes;
    for (const key of input.extras || []) {
      const extra = P.extras[key];
      if (extra) { add(t(extra.label), extra.price); minutes += extra.minutes; }
    }
    add(t("{n} window(s)", { n: n("windows") }), n("windows") * P.window.price);
    minutes = (minutes + n("windows") * P.window.minutes) * (1 + property.percent / 100);

    const frequency = P.frequency[input.frequency];
    add(t("{name} discount", { name: t(frequency.label) }), -Math.round(subtotal() * frequency.percent / 100));
    // Access fees come after the minimum, so they are always charged on top.
    add(t("Minimum booking adjustment"), Math.max(0, P.minimum - subtotal()));
    const carry = access(input);
    add(t("Carrying equipment, {n} floor(s)", { n: carry.floors }), carry.stairsFee);
    add(t("Carrying from parking, {n} m", { n: n("distance") }), carry.distanceFee);
    const parking = window.SITE.access.parking[input.parking];
    add(t(parking.label), parking.price);
    minutes += carry.minutes;
    if (zone) add(t("Transport, zone {id}", { id: zone.id }), zone.fee);

    const cleaners = Math.min(P.team.max, Math.ceil(minutes / P.team.minutesPerCleaner));
    const duration = Math.ceil(minutes / cleaners / 30) * 30;
    const recurring = input.frequency !== "once";
    const oneTime = recurring ? calculate({ ...input, frequency: "once" }, zone, P).total : subtotal();
    return { errors, lines, total: subtotal(), recurring, oneTime, duration, cleaners, accessMinutes: carry.minutes, custom: duration > P.team.maxVisitMinutes };
  };

  const money = (cents) => new Intl.NumberFormat(window.PureSpace.i18n.lang === "bg" ? "bg-BG" : "en-IE", { style: "currency", currency: window.PRICING.currency }).format(cents / 100);
  const time = (minutes) => [t("{n} h", { n: Math.floor(minutes / 60) }), minutes % 60 ? t("{n} min", { n: minutes % 60 }) : ""].filter(Boolean).join(" ");
  window.PureSpace.quote = { validate, access, calculate, money, time };
})();
