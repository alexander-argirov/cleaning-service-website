// Quote calculator and booking wizard. State lives only in this page.
(() => {
  "use strict";
  const { quote, booking, coverage, i18n } = window.PureSpace;
  const { t } = i18n;
  const P = window.PRICING;
  const form = document.getElementById("planner-form");
  const $ = (s) => form.querySelector(s);
  const $$ = (s) => [...form.querySelectorAll(s)];
  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const state = { key: "", step: 0, date: null, start: null, month: booking.addDays(new Date(), booking.RULES.leadDays), located: null, result: null, browsed: false };
  state.month.setDate(1);

  // Options built from the price list and coverage settings.
  const pills = (name, entries, type, checked) => {
    const set = $(`[data-field="${name}"]`);
    for (const [value, item] of entries) {
      set.append(make("label", {}, make("input", { type, name, value, checked: value === checked }), make("span", { textContent: item.label })));
    }
  };
  pills("property", Object.entries(P.properties), "radio", "apartment");
  pills("service", Object.entries(P.services), "radio", "regular");
  pills("extras", Object.entries(P.extras), "checkbox");
  pills("frequency", Object.entries(P.frequency), "radio", "once");
  const yesNo = [["yes", { label: "Yes" }], ["no", { label: "No" }]];
  pills("elevator", yesNo, "radio", "yes");
  pills("equipmentFits", yesNo, "radio", "yes");
  const field = (name) => form.elements[name];
  field("parking").append(...Object.entries(window.SITE.access.parking).map(([value, item]) => make("option", { value, textContent: item.label })));
  field("district").append(
    make("option", { value: "", textContent: "Choose a district" }),
    ...window.SITE.coverage.districts.map((d) => make("option", { value: d.name, textContent: d.name })),
    make("option", { value: "other", textContent: "Somewhere else" }),
  );

  const location = () => {
    if (state.located) return state.located;
    const district = window.SITE.coverage.districts.find((d) => d.name === field("district").value);
    return district ? coverage.locate(district) : null;
  };
  const values = () => {
    const data = new FormData(form);
    return { ...Object.fromEntries(data), extras: data.getAll("extras") };
  };
  const setError = (name, message = "") => {
    const slot = form.querySelector("#e-" + name);
    if (slot) slot.textContent = message;
    const input = field(name);
    if (input instanceof HTMLElement) {
      input.setAttribute("aria-invalid", String(Boolean(message)));
      input.setAttribute("aria-describedby", "e-" + name);
    }
  };

  // Calendar
  const days = $(".days");
  const slotBox = $(".slots div");
  const locale = () => (i18n.lang === "bg" ? "bg-BG" : "en-GB");
  const longDate = (date) => new Date(date + "T12:00").toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
  const bookable = () => state.result?.lines && !state.result.custom && location()?.zone;
  const slotsFor = (date) => (bookable() ? booking.slots(date, state.result.duration, location().zone) : []);

  async function renderCalendar() {
    // Until the visitor browses, open on the first month that has a free date.
    if (!state.browsed && !state.date && bookable()) {
      const first = booking.earliest(state.result.duration, location().zone);
      if (first) { const [y, m] = first.date.split("-").map(Number); state.month = new Date(y, m - 1, 1); }
    }
    const year = state.month.getFullYear(), month = state.month.getMonth();
    const zone = bookable() ? location().zone : null;
    const list = await booking.availability.month(year, month, bookable() ? state.result.duration : 0, zone);
    if (year !== state.month.getFullYear() || month !== state.month.getMonth()) return;
    document.getElementById("month-title").textContent = state.month.toLocaleDateString(locale(), { month: "long", year: "numeric" });
    const focused = days.contains(document.activeElement) ? document.activeElement.dataset.date : null;
    const tabStop = list.find((d) => d.date === state.date && d.slots.length) || list.find((d) => d.slots.length) || list[0];
    days.replaceChildren(...list.map(({ date, slots }, i) => {
      const open = slots.length > 0;
      const b = make("button", { type: "button", textContent: String(i + 1), tabIndex: date === tabStop.date ? 0 : -1 });
      b.dataset.date = date;
      const holiday = booking.RULES.holidays.includes(date);
      b.classList.toggle("holiday", holiday);
      b.setAttribute("aria-label", `${longDate(date)}, ${open ? t("{n} start times", { n: slots.length }) : holiday ? t("public holiday") : t("unavailable")}`);
      b.setAttribute("aria-disabled", String(!open));
      b.setAttribute("aria-pressed", String(date === state.date));
      if (i === 0) b.style.gridColumnStart = ((new Date(year, month, 1).getDay() + 6) % 7) + 1;
      return b;
    }));
    if (focused) days.querySelector(`[data-date="${focused}"]`)?.focus();
    const now = booking.addDays(new Date(), booking.RULES.leadDays);
    const last = booking.addDays(new Date(), booking.RULES.horizonDays);
    $('[data-month="-1"]').disabled = year === now.getFullYear() && month === now.getMonth();
    $('[data-month="1"]').disabled = year === last.getFullYear() && month === last.getMonth();
    renderSlots();
    const where = location();
    document.getElementById("calendar-note").textContent =
      !state.result?.lines ? t("Complete the space details to see dates.") :
      state.result.custom ? t("This job is longer than one visit and needs a manual quote. Online dates are not offered.") :
      !where ? t("Choose your service area to see dates.") :
      !where.zone ? t("This location is outside the service area.") :
      t("{zone}: visit of about {time}, with {n} min travel buffer.", { zone: t(where.zone.label), time: quote.time(state.result.duration), n: where.zone.buffer }) +
        (state.result.recurring ? " " + t("Choose the first visit.") : "");
    $("[data-earliest]").disabled = !bookable();
  }
  function renderSlots() {
    const open = state.date ? slotsFor(state.date) : [];
    slotBox.replaceChildren(...(open.length
      ? open.map((start) => make("label", {},
        make("input", { type: "radio", name: "slot", value: start, checked: start === state.start }),
        make("span", { textContent: `${booking.clock(start)}–${booking.clock(start + state.result.duration)}` })))
      : [make("p", { textContent: t(state.date ? "No times on this date." : "Pick an available date first.") })]));
  }
  days.addEventListener("click", (event) => {
    const b = event.target.closest("button");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    state.date = b.dataset.date; state.start = null; setError("slot"); note("");
    days.querySelectorAll("button").forEach((x) => { x.setAttribute("aria-pressed", String(x === b)); x.tabIndex = x === b ? 0 : -1; });
    renderSlots(); renderSummary();
  });
  days.addEventListener("keydown", async (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!move) return;
    event.preventDefault();
    const [y, m, d] = event.target.dataset.date.split("-").map(Number);
    const target = new Date(y, m - 1, d + move);
    const date = booking.iso(target);
    if (!days.querySelector(`[data-date="${date}"]`)) {
      const button = $(`[data-month="${target < state.month ? -1 : 1}"]`);
      if (button.disabled) return;
      state.browsed = true;
      state.month = new Date(target.getFullYear(), target.getMonth(), 1);
      await renderCalendar();
    }
    const next = days.querySelector(`[data-date="${date}"]`);
    days.querySelectorAll("button").forEach((x) => { x.tabIndex = -1; });
    next.tabIndex = 0;
    next.focus();
  });
  $$("[data-month]").forEach((b) => b.addEventListener("click", () => {
    state.browsed = true;
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() + Number(b.dataset.month), 1);
    renderCalendar();
  }));

  const note = (text) => { document.getElementById("earliest-note").textContent = text; };
  $("[data-earliest]").addEventListener("click", async () => {
    const found = bookable() && booking.earliest(state.result.duration, location().zone);
    if (!found) return note(t("No available date in the next {n} days.", { n: booking.RULES.horizonDays }));
    const [y, m] = found.date.split("-").map(Number);
    state.month = new Date(y, m - 1, 1);
    state.date = found.date; state.start = found.start; setError("slot");
    await renderCalendar(); renderSummary();
    note(t("Earliest available: {date} at {time} (simulated).", { date: longDate(found.date), time: booking.clock(found.start) }));
  });

  // Estimate panel and summary
  const receipt = document.querySelector(".receipt");
  const lineItems = () => (state.result.lines || []).map((line) =>
    make("li", {}, make("span", { textContent: line.label }), make("b", { textContent: quote.money(line.cents) })));
  function renderReceipt() {
    const r = state.result;
    const total = receipt.querySelector(".total");
    const text = r.lines ? quote.money(r.total) : "—";
    if (total.textContent !== text) total.textContent = text;
    receipt.querySelector(".per").textContent = r.lines && r.recurring
      ? t("per visit · a one-time visit would be {price}", { price: quote.money(r.oneTime) }) : "";
    receipt.querySelector(".duration").textContent = !r.lines ? t("Fix the highlighted fields to see a price.") :
      r.custom ? t("Too large for one visit: manual quote needed.") :
      [t("About {time}, team of {n}", { time: quote.time(r.duration), n: r.cleaners }),
        location()?.zone ? "" : t("transport not yet included"), r.accessMinutes ? t("includes carrying time") : ""].filter(Boolean).join(" · ");
    receipt.querySelector("ul").replaceChildren(...lineItems());
  }
  // Each row: label, text, step to edit, field to focus.
  function summaryRows() {
    const v = values(), r = state.result, where = location();
    const district = window.SITE.coverage.districts.find((d) => d.name === v.district);
    const extras = [...v.extras.map((k) => t(P.extras[k].label)), ...(Number(v.windows) ? [t("{n} window(s)", { n: v.windows })] : [])];
    return [
      ["Service", r.lines ? `${t(P.services[v.service].label)}, ${t(P.frequency[v.frequency].label)}` : t("Incomplete"), 0, "service"],
      ["Space", [t(P.properties[v.property].label), t("{n} m²", { n: v.size }), t("{n} room(s)", { n: v.rooms }), t("{n} bathroom(s)", { n: v.bathrooms })].join(", "), 0, "size"],
      ["Extras", extras.join(", ") || t("None"), 0, "extras"],
      ["Address", [v.address, v.postcode, district ? coverage.districtName(district) : ""].filter(Boolean).join(", ") || t("Not given"), 1, "address"],
      ["Access", `${t("Floor {n}", { n: v.floor })}; ${t(v.elevator === "no" ? "no elevator" : v.equipmentFits === "yes" ? "elevator fits equipment" : "elevator too small for equipment")}`, 1, "floor"],
      ["Parking", `${t(window.SITE.access.parking[v.parking].label)}, ${t("{n} m to the entrance", { n: v.distance })}`, 1, "parking"],
      ["Access notes", v.accessNotes.trim() || t("None"), 1, "accessNotes"],
      ["Requested time", state.date && state.start !== null ? `${longDate(state.date)}, ${booking.clock(state.start)} (${t("simulated")})` : t("Not selected"), 2, "slot"],
      ["Estimate", r.lines ? `${quote.money(r.total)}${r.recurring ? " " + t("per visit") : ""}${where?.zone ? "" : " " + t("without transport")} (${t("demo")})` : t("Incomplete"), null, null],
    ].map(([label, text, step, name]) => [t(label), text, step, name]);
  }
  function renderSummary() {
    $(".summary").replaceChildren(...summaryRows().flatMap(([label, text, step, name]) => {
      const dd = make("dd", {}, make("span", { textContent: text }));
      if (step !== null) {
        const edit = make("button", { type: "button", textContent: t("Edit") });
        edit.setAttribute("aria-label", t("Edit: {name}", { name: label }));
        edit.addEventListener("click", () => { if (go(step)) focusProblem(name); });
        dd.append(edit);
      }
      return [make("dt", { textContent: label }), dd];
    }));
    $("[data-print]").disabled = !state.result.lines;
  }

  // Printable quote: the browser's print dialog can save it as PDF.
  $("[data-print]").addEventListener("click", () => {
    const sheet = document.getElementById("print-sheet");
    const v = values(), r = state.result;
    const rows = summaryRows().map(([label, text]) => make("tr", {}, make("th", { textContent: label }), make("td", { textContent: text })));
    const contact = [v.name, v.phone, v.email].map((x) => x.trim()).filter(Boolean).join(" · ");
    sheet.replaceChildren(
      make("header", {}, make("h1", { textContent: window.SITE.name }),
        make("p", { textContent: `${window.SITE.phone} · ${window.SITE.email}` })),
      make("p", { className: "warning", textContent: t("Demo quote from a fictional company. Not an offer, invoice or booking.") }),
      make("h2", { textContent: t("Quote") }),
      make("p", { textContent: `${new Date().toLocaleDateString(locale())}${contact ? " · " + contact : ""}` }),
      make("table", {}, make("tbody", {}, ...rows)),
      make("h2", { textContent: t("Itemized price") }),
      make("ul", {}, ...lineItems()),
      make("p", { className: "sum", textContent: `${t("Total")}: ${quote.money(r.total)}${r.recurring ? " " + t("per visit") : ""}` }),
      make("p", { textContent: r.custom ? t("Too large for one visit: manual quote needed.") : t("About {time}, team of {n}", { time: quote.time(r.duration), n: r.cleaners }) }),
      make("p", { textContent: t("Availability is simulated. Prices are illustrative, in EUR.") }),
    );
    window.print();
  });

  function update() {
    $('[data-field="equipmentFits"]').hidden = values().elevator !== "yes";
    const where = location();
    state.result = quote.calculate(values(), where?.zone);
    const errors = state.result.errors;
    ["size", "rooms", "bathrooms", "windows", "floor", "distance", "service", "frequency"].forEach((name) => setError(name, errors[name]));
    // A new visit length or area invalidates the chosen time.
    const key = `${state.result.duration}|${where?.zone?.id}`;
    if (state.date && (key !== state.key || !slotsFor(state.date).includes(state.start))) {
      if (state.start !== null) setError("slot", t("The visit length or area changed. Please choose a time again."));
      state.date = null; state.start = null; note("");
    }
    state.key = key;
    renderReceipt(); renderCalendar(); renderSummary();
  }

  // Step validation
  function problems(step) {
    const v = values(), found = [];
    const need = (name, ok, message) => { setError(name, ok ? "" : message); if (!ok) found.push(name); };
    if (step === 0) {
      found.push(...["service", "size", "rooms", "bathrooms", "windows", "frequency"].filter((k) => form.querySelector("#e-" + k).textContent));
    } else if (step === 1) {
      need("address", v.address.trim().length >= 5, t("Enter the street address."));
      need("postcode", /^\d{4}$/.test(v.postcode.trim()), t("Enter a 4-digit postcode."));
      need("district", location()?.zone, t(v.district ? "This location is outside the service area." : "Choose a district."));
      // A listed postcode must belong to the chosen district.
      const owner = window.SITE.coverage.districts.find((d) => d.postcodes.includes(v.postcode.trim()));
      if (owner && !state.located && v.district !== owner.name) need("postcode", false, t("This postcode belongs to {name}.", { name: coverage.districtName(owner) }));
      found.push(...["floor", "distance"].filter((k) => form.querySelector("#e-" + k).textContent));
    } else if (step === 2) {
      need("slot", bookable() && state.date && state.start !== null, t("Choose an available date and start time."));
    } else if (step === 3) {
      need("name", v.name.trim().length >= 2, t("Enter your name."));
      need("phone", /^\+?[\d\s()-]{7,}$/.test(v.phone.trim()) && v.phone.replace(/\D/g, "").length >= 7, t("Enter a valid phone number."));
      need("email", v.email.trim() !== "" && field("email").validity.valid, t("Enter a valid email address."));
    }
    return found;
  }
  const focusProblem = (name) => {
    const input = field(name);
    if (input instanceof HTMLElement) input.focus();
    else (name === "slot" ? days.querySelector('[tabindex="0"]') : $(`[name="${name}"]`))?.focus();
  };
  function go(step) {
    // Moving forward requires every earlier step to be complete.
    for (let i = 0; i < step; i++) {
      const found = problems(i);
      if (found.length) { show(i); focusProblem(found[0]); return false; }
    }
    show(step);
    $(`[data-step="${step}"] h3`).focus({ preventScroll: true });
    form.scrollIntoView({ block: "start" });
    return true;
  }
  function show(step) {
    state.step = step;
    $$(".step").forEach((el) => { el.hidden = Number(el.dataset.step) !== step; });
    $$("[data-goto]").forEach((b) => b.toggleAttribute("aria-current", Number(b.dataset.goto) === step));
    $("[data-back]").hidden = step === 0;
    $("[data-next]").hidden = step === 3;
  }
  $$("[data-goto]").forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.goto))));
  $("[data-next]").addEventListener("click", () => go(state.step + 1));
  $("[data-back]").addEventListener("click", () => go(state.step - 1));

  form.addEventListener("input", (event) => {
    const name = event.target.name;
    if (name === "slot") { state.start = Number(event.target.value); setError("slot"); renderSummary(); return; }
    if (["address", "district", "postcode"].includes(name)) state.located = null;
    if (name === "accessNotes") { renderSummary(); return; }
    if (name === "postcode") {
      const hit = coverage.lookup(event.target.value);
      if (hit) field("district").value = hit.district.name;
    }
    if (["address", "postcode", "district", "name", "phone", "email"].includes(name)) setError(name);
    if (name === "district") {
      setError("postcode");
      const point = location();
      if (point) window.PureSpace.map?.show({ ...point, label: coverage.districtName(point.district) });
    }
    update();
  });
  form.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.tagName === "INPUT" && state.step < 3) { event.preventDefault(); go(state.step + 1); }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const status = document.getElementById("planner-status");
    status.textContent = "";
    update();
    for (let i = 0; i < 4; i++) {
      const found = problems(i);
      if (found.length) { show(i); focusProblem(found[0]); return; }
    }
    const v = values();
    const url = booking.requests.prepare({
      subject: `${t("Booking request (demo)")}: ${t(P.services[v.service].label)}, ${state.date}`,
      lines: [t("DEMO REQUEST - not a confirmed reservation"), "",
        ...summaryRows().map(([k, text]) => `${k}: ${text}`), "",
        `${t("Name")}: ${v.name.trim()}`, `${t("Phone")}: ${v.phone.trim()}`, `${t("Email")}: ${v.email.trim()}`,
        `${t("Instructions")}: ${v.notes.trim() || t("None")}`],
    });
    form.dataset.mailto = url;
    status.textContent = t("Draft prepared. Nothing is booked until a business replies, and this demo never will.");
    window.location.href = url;
  });

  document.querySelectorAll("[data-service]").forEach((link) => link.addEventListener("click", () => {
    const service = link.dataset.service;
    form.querySelector(`[name="service"][value="${service}"]`).checked = true;
    if (P.services[service].only) form.querySelector(`[name="property"][value="${P.services[service].only}"]`).checked = true;
    else if (field("property").value === "office") form.querySelector('[name="property"][value="apartment"]').checked = true;
    if (!P.services[service].recurring) form.querySelector('[name="frequency"][value="once"]').checked = true;
    show(0); update();
  }));

  // Called by the coverage map.
  window.PureSpace.planner = {
    useLocation(found, query) {
      state.located = found;
      field("district").value = found.zone ? found.district.name : "other";
      setError("postcode"); setError("district");
      const code = query.match(/\b\d{4}\b/)?.[0];
      if (code) field("postcode").value = code;
      if (!/^\d{4}$/.test(query.trim()) && query.trim()) field("address").value = query.trim().slice(0, 160);
      update(); show(state.step === 2 ? 2 : 0);
      document.getElementById("planner").scrollIntoView();
      $(`[data-step="${state.step}"] h3`).focus({ preventScroll: true });
    },
  };
  if (matchMedia("(max-width: 960px)").matches) document.querySelector(".receipt details").open = false;
  document.addEventListener("ps:lang", () => {
    const invalid = $$("[aria-invalid=true]").map((el) => el.name);
    document.getElementById("planner-status").textContent = ""; note("");
    update();
    if (invalid.length) [1, 3].forEach((step) => {
      const panel = $(`[data-step="${step}"]`);
      if (invalid.some((name) => panel.querySelector(`[name="${name}"]`))) problems(step);
    });
    if ($("#e-slot").textContent) setError("slot", t("Choose an available date and start time."));
  });
  receipt.querySelector("details").addEventListener("toggle", (event) => {
    if (matchMedia("(max-width: 960px)").matches && event.target.open) receipt.scrollIntoView({ block: "nearest" });
  });
  show(0); update();
})();
