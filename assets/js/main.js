/* Architect Kunal Mohan — main.js (no dependencies) */
(function () {
  "use strict";
  var S = window.SITE || {};
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  document.documentElement.classList.add("js");

  /* ---------- WhatsApp helper ---------- */
  function waLink(text) {
    return "https://wa.me/" + (S.whatsapp || "") + "?text=" + encodeURIComponent(text || "");
  }
  function openWA(text) { window.open(waLink(text), "_blank", "noopener"); }
  $$("[data-wa]").forEach(function (a) { a.href = waLink(a.getAttribute("data-wa")); });

  /* ---------- Contact details from config ---------- */
  $$("[data-tel]").forEach(function (a) { if (S.phoneTel) { a.href = "tel:" + S.phoneTel; a.textContent = S.phoneDisplay; } });
  if (S.email) {
    $$("[data-email]").forEach(function (a) { a.href = "mailto:" + S.email; a.textContent = S.email; });
    $$("[data-email-row]").forEach(function (r) { r.hidden = false; });
  }
  var c = S.consultation || {};
  $$("[data-fee]").forEach(function (e) { e.textContent = (c.fee && c.fee.indexOf("_") < 0) ? c.fee : "On request"; });
  $$("[data-duration]").forEach(function (e) { e.textContent = c.duration || "—"; });
  $$("[data-mode]").forEach(function (e) { e.textContent = c.mode || "—"; });
  $$("[data-pay]").forEach(function (a) {
    if (c.razorpayLink) { a.href = c.razorpayLink; }
    else { a.href = waLink("Hi Kunal, I'd like to book a paid design consultation. Please share the payment details and available slots."); }
    a.target = "_blank"; a.rel = "noopener";
  });
  var yr = $("#yr"); if (yr) yr.textContent = new Date().getFullYear();

  /* ---------- Social icons ---------- */
  var ICONS = {
    instagram: '<path d="M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3Zm0 7.8a3.1 3.1 0 1 1 3.1-3.1 3.1 3.1 0 0 1-3.1 3.1Zm6-8a1.1 1.1 0 1 1-1.1-1.1A1.1 1.1 0 0 1 18 7.1ZM21.1 8.2a5.4 5.4 0 0 0-1.5-3.8 5.5 5.5 0 0 0-3.8-1.5C14.3 2.8 9.7 2.8 8.2 2.9a5.5 5.5 0 0 0-3.8 1.5 5.4 5.4 0 0 0-1.5 3.8c-.1 1.5-.1 6.1 0 7.6a5.4 5.4 0 0 0 1.5 3.8 5.5 5.5 0 0 0 3.8 1.5c1.5.1 6.1.1 7.6 0a5.4 5.4 0 0 0 3.8-1.5 5.5 5.5 0 0 0 1.5-3.8c.1-1.5.1-6.1 0-7.6Zm-2 9.2a3.1 3.1 0 0 1-1.7 1.7c-1.2.5-4 .4-5.4.4s-4.2.1-5.4-.4a3.1 3.1 0 0 1-1.7-1.7c-.5-1.2-.4-4-.4-5.4s-.1-4.2.4-5.4a3.1 3.1 0 0 1 1.7-1.7c1.2-.5 4-.4 5.4-.4s4.2-.1 5.4.4a3.1 3.1 0 0 1 1.7 1.7c.5 1.2.4 4 .4 5.4s.1 4.2-.4 5.4Z"/>',
    facebook: '<path d="M14 8.5V6.8c0-.8.5-1 .9-1h2.4V2.1L14 2c-3.6 0-4.4 2.7-4.4 4.4v2.1H7.4v3.8h2.2V22H14v-9.7h3l.4-3.8Z"/>',
    linkedin: '<path d="M6.9 21H3.2V9h3.7ZM5 7.4a2.1 2.1 0 1 1 2.2-2.1A2.1 2.1 0 0 1 5 7.4ZM21 21h-3.7v-5.8c0-1.4 0-3.2-2-3.2s-2.2 1.5-2.2 3.1V21H9.4V9h3.5v1.6a3.9 3.9 0 0 1 3.5-1.9c3.7 0 4.4 2.4 4.4 5.6Z"/>',
    youtube: '<path d="M22.5 7.2a2.8 2.8 0 0 0-2-2C18.8 4.7 12 4.7 12 4.7s-6.8 0-8.5.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 1 12a29 29 0 0 0 .5 4.8 2.8 2.8 0 0 0 2 2c1.7.5 8.5.5 8.5.5s6.8 0 8.5-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 23 12a29 29 0 0 0-.5-4.8ZM9.8 15V9l5.7 3Z"/>'
  };
  var soc = $("#socials");
  if (soc && S.social) {
    Object.keys(ICONS).forEach(function (k) {
      if (!S.social[k]) return;
      var a = document.createElement("a");
      a.href = S.social[k]; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", k);
      a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + "</svg>";
      soc.appendChild(a);
    });
  }

  /* ---------- Nav ---------- */
  var nav = $("#nav"), burger = $("#burger"), menu = $("#menu");
  var solidAlways = document.body.classList.contains("light-top");
  function onScroll() { nav.classList.toggle("solid", solidAlways || window.scrollY > 40); }
  onScroll(); window.addEventListener("scroll", onScroll, { passive: true });
  if (burger) {
    burger.addEventListener("click", function () {
      var open = !menu.classList.contains("open");
      menu.classList.toggle("open", open); nav.classList.toggle("menu-open", open);
      burger.setAttribute("aria-expanded", open); document.body.style.overflow = open ? "hidden" : "";
    });
    $$("a", menu).forEach(function (a) { a.addEventListener("click", function () {
      menu.classList.remove("open"); nav.classList.remove("menu-open"); burger.setAttribute("aria-expanded", false); document.body.style.overflow = "";
    }); });
  }

  /* ---------- Reveal + counters ---------- */
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    $$(".reveal").forEach(function (el, i) { el.style.transitionDelay = (i % 4) * 80 + "ms"; io.observe(el); });
  } else { $$(".reveal").forEach(function (el) { el.classList.add("in"); }); }

  $$("[data-count]").forEach(function (el) {
    var end = +el.getAttribute("data-count");
    if (reduce) { el.textContent = end; return; }
    var t0 = null;
    function step(t) { if (!t0) t0 = t; var p = Math.min((t - t0) / 1600, 1); el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); }
    setTimeout(function () { requestAnimationFrame(step); }, 500);
  });

  /* ---------- 3D tilt cards ---------- */
  if (!reduce && window.matchMedia("(hover:hover)").matches) {
    $$(".tilt").forEach(function (card) {
      card.addEventListener("mousemove", function (e) {
        var r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        card.style.transform = "rotateY(" + x * 8 + "deg) rotateX(" + -y * 8 + "deg) translateY(-4px)";
      });
      card.addEventListener("mouseleave", function () { card.style.transform = ""; });
    });
  }

  /* ---------- Gallery filter ---------- */
  $$(".chip").forEach(function (chip) {
    chip.addEventListener("click", function () {
      $$(".chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      var f = chip.getAttribute("data-filter");
      $$(".g-item").forEach(function (it) { it.classList.toggle("hidden", f !== "all" && it.getAttribute("data-cat") !== f); });
    });
  });

  /* ---------- Kitchen planner wizard ---------- */
  var wiz = $("#wizard");
  if (wiz) {
    var steps = $$(".w-step", wiz), cur = 0, prev = $("#wprev"), next = $("#wnext"), bar = $("#wbar");
    function show(i) {
      steps.forEach(function (s, k) { s.classList.toggle("active", k === i); });
      cur = i; prev.disabled = i === 0;
      next.textContent = i === steps.length - 1 ? "Send on WhatsApp" : "Next";
      bar.style.width = ((i + 1) / steps.length * 100) + "%";
    }
    function valid(i) {
      var s = steps[i], radios = $$("input[type=radio]", s);
      if (radios.length) return radios.some(function (r) { return r.checked; });
      var ok = true;
      $$("input[required]", s).forEach(function (inp) { var bad = !inp.value.trim(); inp.classList.toggle("bad", bad); if (bad) ok = false; });
      return ok;
    }
    function shake(el) { if (el.animate) el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 300 }); }
    next.addEventListener("click", function () {
      if (!valid(cur)) { shake(steps[cur]); return; }
      if (cur < steps.length - 1) { show(cur + 1); return; }
      var d = new FormData(wiz);
      openWA("Hi Kunal, I used the Kitchen Planner on your website.\n\n" +
        "Layout: " + d.get("layout") + "\nHome: " + d.get("home") + "\nFinish: " + d.get("finish") +
        "\nScope: " + d.get("scope") + "\n\nName: " + d.get("name") + "\nCity/Area: " + d.get("city"));
    });
    prev.addEventListener("click", function () { if (cur > 0) show(cur - 1); });
    // auto-advance on radio choice
    $$("input[type=radio]", wiz).forEach(function (r) { r.addEventListener("change", function () { setTimeout(function () { if (cur < steps.length - 1) show(cur + 1); }, 260); }); });
    show(0);
  }

  /* ---------- Contact form → WhatsApp ---------- */
  var cf = $("#cform");
  if (cf) {
    cf.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = new FormData(cf), err = $("#cerr"), ok = true;
      ["name", "phone"].forEach(function (n) { var inp = cf.elements[n]; var bad = !inp.value.trim(); inp.classList.toggle("bad", bad); if (bad) ok = false; });
      var phone = String(d.get("phone")).replace(/[^\d+]/g, "");
      if (ok && phone.replace(/\D/g, "").length < 10) { cf.elements.phone.classList.add("bad"); ok = false; }
      if (!ok) { err.textContent = "Please add your name and a valid phone number."; return; }
      err.textContent = "";
      openWA("Hi Kunal, new enquiry from your website.\n\nName: " + d.get("name") + "\nPhone: " + d.get("phone") +
        "\nCity/Area: " + (d.get("city") || "-") + "\nRequirement: " + d.get("need") + "\n\n" + (d.get("msg") || ""));
    });
  }
})();
