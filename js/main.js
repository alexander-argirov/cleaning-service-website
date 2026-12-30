(() => {
  "use strict";
  const site = window.SITE;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const { i18n } = window.PureSpace;
  const { t } = i18n;

  // Business details from config.js
  $$("[data-text]").forEach((el) => { el.textContent = site[el.dataset.text]; });
  const links = { phone: "tel:" + site.phone.replace(/[^+\d]/g, ""), email: "mailto:" + site.email };
  $$("[data-href]").forEach((el) => { el.href = links[el.dataset.href]; });
  $('[data-list="areas"]').replaceChildren(
    ...site.coverage.districts.map((d) => Object.assign(document.createElement("li"), { textContent: d.name })),
  );

  // Floating navigation
  const button = $(".menu-button");
  const nav = $("#site-nav");
  const setMenu = (open) => {
    button.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("open", open);
    document.body.classList.toggle("menu-open", open);
  };
  button.addEventListener("click", () => setMenu(button.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("open")) { setMenu(false); button.focus(); }
  });
  matchMedia("(min-width: 901px)").addEventListener("change", () => setMenu(false));

  // The floating bar steps aside while the booking app is at the top of the screen.
  new IntersectionObserver(([entry]) => $(".nav-wrap").classList.toggle("away", entry.isIntersecting),
    { rootMargin: "0px 0px -85% 0px" }).observe($(".app"));

  // Hero carousel: pausable, stops on hover or focus, off for reduced motion.
  const hero = $(".hero");
  const slides = $$(".slide");
  const pause = $(".pause");
  let index = 0, timer = null, stopped = calm.matches, held = false;
  const show = (next) => {
    index = (next + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.classList.toggle("active", i === index);
      slide.toggleAttribute("aria-hidden", i !== index);
      if (Math.abs(i - index) <= 1) slide.querySelector("img").loading = "eager";
    });
    $(".slide-index").textContent = String(index + 1).padStart(2, "0");
    $(".slide-caption").textContent = t(slides[index].dataset.caption);
  };
  const schedule = () => {
    clearInterval(timer);
    const running = !stopped && !held;
    hero.classList.remove("playing");
    if (running) { void hero.offsetWidth; hero.classList.add("playing"); timer = setInterval(() => { show(index + 1); schedule(); }, 6000); }
    pause.textContent = stopped ? "▶" : "❚❚";
    pause.setAttribute("aria-label", t(stopped ? "Play slideshow" : "Pause slideshow"));
  };
  $$("[data-slide]").forEach((b) => b.addEventListener("click", () => { show(index + Number(b.dataset.slide)); schedule(); }));
  pause.addEventListener("click", () => { stopped = !stopped; held = false; schedule(); });
  const card = $(".hero-card");
  card.addEventListener("pointerenter", () => { held = true; schedule(); });
  card.addEventListener("pointerleave", () => { held = false; schedule(); });
  let touchX = null;
  hero.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  hero.addEventListener("touchend", (e) => {
    const moved = e.changedTouches[0].clientX - touchX;
    if (Math.abs(moved) > 60) { show(index + (moved < 0 ? 1 : -1)); schedule(); }
  });
  document.addEventListener("visibilitychange", () => { held = document.hidden; schedule(); });
  schedule();

  // Reveal on scroll and light parallax, only when motion is welcome.
  if (!calm.matches) {
    document.documentElement.classList.add("motion");
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("seen"); observer.unobserve(entry.target); }
    }), { threshold: 0.12 });
    $$(".reveal").forEach((el) => observer.observe(el));
    const layers = $$("[data-parallax]");
    let queued = false;
    const move = () => {
      queued = false;
      if (scrollY < innerHeight) $(".slides").style.transform = `translate3d(0, ${scrollY * 0.18}px, 0)`;
      layers.forEach((el) => {
        const box = el.parentElement.getBoundingClientRect();
        el.style.transform = `translate3d(0, ${(box.top + box.height / 2 - innerHeight / 2) * el.dataset.parallax}px, 0)`;
      });
    };
    addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(move); } }, { passive: true });
    move();
  }

  // Before / after
  const range = $("#compare-range");
  const compare = $(".compare-frame");
  const slide = () => compare.style.setProperty("--split", range.value + "%");
  range.addEventListener("input", slide);
  slide();

  // Before / after: one slider, three rooms.
  $$("[data-compare]").forEach((button) => button.addEventListener("click", () => {
    const name = button.dataset.compare;
    $$("[data-compare]").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    $$(".compare-frame img").forEach((img) => {
      const side = img.closest(".before") ? "before" : "after";
      img.srcset = `assets/img/compare-${name}-${side}-sm.webp 640w, assets/img/compare-${name}-${side}-lg.webp 1280w`;
      img.src = `assets/img/compare-${name}-${side}-lg.webp`;
    });
  }));

  // Language switch: translates in place, so form values are kept.
  const langButtons = $$(".lang");
  const applyLanguage = (lang) => {
    i18n.set(lang);
    langButtons.forEach((button) => {
      button.textContent = lang === "bg" ? "EN" : "БГ";
      button.setAttribute("aria-label", lang === "bg" ? "EN, switch to English" : "БГ, превключване на български");
    });
    show(index); schedule();
    $$("#quote-form [aria-invalid=true]").forEach(check);
    $("#form-status").textContent = "";
    document.dispatchEvent(new Event("ps:lang"));
  };
  langButtons.forEach((button) => button.addEventListener("click", () => applyLanguage(i18n.lang === "en" ? "bg" : "en")));

  // Short message form: validate, then open a prepared email
  const form = $("#quote-form");
  const messages = { name: "Please enter your name.", email: "Please enter a valid email address.", message: "Please write a message." };
  const check = (field) => {
    const valid = field.value.trim() !== "" && field.validity.valid;
    field.setAttribute("aria-invalid", String(!valid));
    document.getElementById("m-" + field.name).textContent = valid ? "" : t(messages[field.name]);
    return valid;
  };
  const required = [...form.querySelectorAll("[required]")];
  required.forEach((field) => field.addEventListener("input", () => {
    if (field.getAttribute("aria-invalid") === "true") check(field);
  }));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const invalid = required.filter((field) => !check(field));
    const status = $("#form-status");
    status.textContent = "";
    if (invalid.length) { invalid[0].focus(); return; }
    const data = new FormData(form);
    const url = window.PureSpace.booking.requests.prepare({
      subject: t("Message from the website"),
      lines: [`${t("Name")}: ${data.get("name").trim()}`, `${t("Email")}: ${data.get("email").trim()}`, "", data.get("message").trim()],
    });
    form.dataset.mailto = url;
    status.textContent = t("Opening your email app. If nothing happens, email us at {email}.", { email: site.email });
    window.location.href = url;
  });
  // Apply the remembered language once every script has built its content.
  addEventListener("DOMContentLoaded", () => { if (i18n.preferred() === "bg") applyLanguage("bg"); });
})();
