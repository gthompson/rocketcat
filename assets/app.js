// Event catalog: filters on the index page, click-to-sort on every table.sortable.
(function () {
  function cellValue(td) {
    const v = td.dataset.v !== undefined ? td.dataset.v : td.textContent.trim();
    const n = parseFloat(v.replace(/[^0-9eE.+-]/g, ""));
    return v === "" ? null : (isNaN(n) || /[a-df-z]/i.test(v.replace(/e[+-]?\d/i, "")) ? v.toLowerCase() : n);
  }
  document.querySelectorAll("table.sortable").forEach(function (table) {
    table.querySelectorAll("th").forEach(function (th, col) {
      th.addEventListener("click", function () {
        const asc = !th.classList.contains("sorted-asc");
        table.querySelectorAll("th").forEach(function (h) { h.classList.remove("sorted-asc", "sorted-desc"); });
        th.classList.add(asc ? "sorted-asc" : "sorted-desc");
        const body = table.tBodies[0];
        const rows = Array.from(body.rows);
        rows.sort(function (a, b) {
          const x = cellValue(a.cells[col]), y = cellValue(b.cells[col]);
          if (x === null && y === null) return 0;
          if (x === null) return 1;          // blanks last either way
          if (y === null) return -1;
          const c = (typeof x === "number" && typeof y === "number") ? x - y : String(x).localeCompare(String(y));
          return asc ? c : -c;
        });
        rows.forEach(function (r) { body.appendChild(r); });
      });
    });
  });

  // --- pop-ups: "Show all metrics" tables and the "Metrics explained" page ---
  function closeOnBackdrop(d) {
    d.addEventListener("click", function (ev) { if (ev.target === d) d.close(); });
  }
  document.querySelectorAll("button.allm-open").forEach(function (b) {
    const d = document.getElementById(b.dataset.dialog);
    b.addEventListener("click", function () { d.showModal(); });
    closeOnBackdrop(d);
    d.querySelector(".allm-close").addEventListener("click", function () { d.close(); });
    d.querySelector(".allm-csv").addEventListener("click", function (ev) {
      const lines = Array.from(d.querySelectorAll("tr")).map(function (tr) {
        return Array.from(tr.cells).map(function (c) {
          const v = c.textContent.replace(/ [▲▼]$/, "").trim();
          return /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
        }).join(",");
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/csv" }));
      a.download = (document.title.split(" · ")[0] + " " + ev.target.dataset.name).replace(/[^\w.-]+/g, "_");
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
  });
  let help = null;
  document.querySelectorAll("a.explain").forEach(function (link) {
    link.addEventListener("click", function (ev) {
      ev.preventDefault();
      fetch(link.href.split("#")[0]).then(function (r) { if (!r.ok) throw r; return r.text(); }).then(function (html) {
        if (!help) {
          help = document.createElement("dialog"); help.className = "allm help";
          document.body.appendChild(help); closeOnBackdrop(help);
        }
        const main = new DOMParser().parseFromString(html, "text/html").querySelector("main");
        main.querySelectorAll("nav").forEach(function (n) { n.remove(); });
        help.innerHTML = "<div class='allm-head'><b>Metrics explained</b><span><a href='" + link.href +
                         "' target='_blank'>open as a page</a><button type='button' class='allm-close' aria-label='Close'>✕</button></span></div>";
        main.querySelector("h1").remove();
        help.appendChild(main);
        help.querySelector(".allm-close").addEventListener("click", function () { help.close(); });
        help.showModal(); help.scrollTop = 0;
      }).catch(function () { location.href = link.href; });     // file:// pages cannot fetch: open the page instead
    });
  });

  if (typeof ROWS === "undefined") return;
  const q = document.getElementById("q"), year = document.getElementById("f-year"),
        type = document.getElementById("f-type"), veh = document.getElementById("f-veh"), pad = document.getElementById("f-pad"),
        data = document.getElementById("f-data"), count = document.getElementById("count"),
        order = document.getElementById("order"), period = document.getElementById("c-period");
  const table = document.getElementById("catalog"), body = table.tBodies[0];
  const rows = Array.from(body.rows);
  const FIELDS = [["q", q], ["year", year], ["type", type], ["veh", veh], ["pad", pad], ["data", data], ["per", period]];
  const params = new URLSearchParams(location.hash.slice(1));
  FIELDS.forEach(function (p) { if (params.get(p[0])) p[1].value = params.get(p[0]); });
  let newest = params.get("order") !== "oldest";

  // --- chronological order (rows are written oldest first; data-i is that order) ---
  function sortByTime() {
    rows.slice().sort(function (a, b) { return newest ? b.dataset.i - a.dataset.i : a.dataset.i - b.dataset.i; })
        .forEach(function (r) { body.appendChild(r); });
    table.querySelectorAll("th").forEach(function (h) { h.classList.remove("sorted-asc", "sorted-desc"); });
    table.tHead.rows[0].cells[0].classList.add(newest ? "sorted-desc" : "sorted-asc");
    order.textContent = newest ? "Newest first ↓" : "Oldest first ↑";
    order.classList.remove("off");
  }
  order.addEventListener("click", function () {
    if (!order.classList.contains("off")) newest = !newest;     // after a column sort, first click restores time order
    sortByTime(); save();
  });
  table.querySelectorAll("th").forEach(function (th, col) {     // another column sorted: the button shows it is not in charge
    th.addEventListener("click", col ? function () { order.classList.add("off"); }
                                     : function () { newest = th.classList.contains("sorted-desc"); sortByTime(); save(); });
  });

  // --- filters ---
  function typeMatch(t) {                                       // a single type, or a group ("g:launch")
    const g = (typeof TYPE_GROUPS !== "undefined") && TYPE_GROUPS[type.value];
    return !type.value || (g ? g.types.indexOf(t) >= 0 : t === type.value);
  }
  function passes(r, tr, ignoreType) {
    const s = q.value.trim().toLowerCase();
    return (!year.value || r.year === year.value) && (ignoreType || typeMatch(r.type)) &&
           (!veh.value || r.veh === veh.value) && (!pad.value || r.pad === pad.value) && (!data.value || r[data.value]) &&
           (!s || tr.textContent.toLowerCase().includes(s) || tr.innerHTML.toLowerCase().includes(s));
  }
  function save() {
    const h = new URLSearchParams();
    FIELDS.forEach(function (p) { if (p[1].value && !(p[0] === "per" && p[1].value === "year")) h.set(p[0], p[1].value); });
    if (!newest) h.set("order", "oldest");
    history.replaceState(null, "", h.toString() ? "#" + h.toString() : location.pathname);
  }
  function apply() {
    let n = 0;
    rows.forEach(function (tr) { const ok = passes(ROWS[+tr.dataset.i], tr, false); tr.hidden = !ok; if (ok) n++; });
    count.textContent = n + " shown";
    drawChart(); save();
  }

  // --- chart: per period, all events counted vs those with data vs those recorded ---
  const chart = document.getElementById("chart"), chartTitle = document.getElementById("chart-title");
  const SVGNS = "http://www.w3.org/2000/svg";
  function el(name, attrs, parent) {
    const e = document.createElementNS(SVGNS, name);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e); return e;
  }
  function keyOf(t, per) {
    const y = t.slice(0, 4), m = +t.slice(5, 7);
    return per === "year" ? y : per === "quarter" ? y + " Q" + (Math.floor((m - 1) / 3) + 1) : t.slice(0, 7);
  }
  function allKeys(first, last, per) {       // every period between the first and last, so gaps show as gaps
    const out = []; let y = +first.slice(0, 4), m = per === "year" ? 1 : +first.slice(5, 7);
    if (per === "quarter") m = 3 * Math.floor((m - 1) / 3) + 1;
    const step = per === "year" ? 12 : per === "quarter" ? 3 : 1;
    for (let guard = 0; guard < 2000; guard++) {
      const k = keyOf(y + "-" + String(m).padStart(2, "0"), per);
      out.push(k); if (k === keyOf(last, per)) break;
      m += step; while (m > 12) { m -= 12; y++; }
    }
    return out;
  }
  function drawChart() {
    let per = period.value;
    if (per === "year" && year.value) per = "month";          // one year chosen: show its months
    const sel = ROWS.filter(function (r, i) {
      return passes(r, rows[i], true) && (type.value ? typeMatch(r.type) : LAUNCH_TYPES.indexOf(r.type) >= 0);
    });
    const g = (typeof TYPE_GROUPS !== "undefined") && TYPE_GROUPS[type.value];
    const what = g ? g.title : (type.value ? type.options[type.selectedIndex].text + " events" : "Launches");
    chartTitle.textContent = what + " per " + per + " (" + sel.length + ")";
    chart.textContent = "";
    if (!sel.length) { chart.textContent = "No events match the filters."; return; }
    const times = sel.map(function (r) { return r.t; }).sort();
    const keys = year.value && per === "month" ? allKeys(year.value + "-01", year.value + "-12", per)
                                              : allKeys(times[0], times[times.length - 1], per);
    const c = {}; keys.forEach(function (k) { c[k] = { n: 0, data: 0, rec: 0 }; });
    sel.forEach(function (r) { const b = c[keyOf(r.t, per)]; if (!b) return; b.n++; if (r.data) b.data++; if (r.rec) b.rec++; });
    const W = Math.max(340, Math.min(900, chart.clientWidth || 900)), H = W < 600 ? 260 : 230, L = 34, R = 8, T = 10, B = 34;
    const max = Math.max.apply(null, keys.map(function (k) { return c[k].n; })) || 1;
    const nice = max <= 5 ? 1 : max <= 12 ? 2 : max <= 30 ? 5 : max <= 60 ? 10 : max <= 150 ? 25 : 50;
    const top = Math.ceil(max / nice) * nice;
    const svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": chartTitle.textContent }, chart);
    const y = function (v) { return T + (H - T - B) * (1 - v / top); };
    for (let v = 0; v <= top; v += nice) {
      el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }, svg);
      el("text", { x: L - 5, y: y(v) + 4, class: "ax", "text-anchor": "end" }, svg).textContent = v;
    }
    const bw = (W - L - R) / keys.length, gap = Math.min(4, bw * 0.15);
    const every = Math.ceil(keys.length / (per === "month" && year.value ? 12 : Math.max(4, Math.floor(W / 45))));
    keys.forEach(function (k, i) {
      const b = c[k], x = L + i * bw + gap / 2, w = Math.max(1, bw - gap);
      const g = el("g", { class: "bar" + (per === "year" ? " link" : "") }, svg);
      el("rect", { x: x, y: y(b.n), width: w, height: y(0) - y(b.n), class: "b-all" }, g);
      el("rect", { x: x + w * 0.18, y: y(b.data), width: w * 0.64, height: y(0) - y(b.data), class: "b-data" }, g);
      el("rect", { x: x + w * 0.18, y: y(b.rec), width: w * 0.64, height: y(0) - y(b.rec), class: "b-rec" }, g);
      el("rect", { x: L + i * bw, y: T, width: bw, height: H - T - B, class: "hit" }, g);
      el("title", {}, g).textContent = k + ": " + b.n + " " + what.toLowerCase() + ", " + b.data + " with waveform data, " + b.rec + " recorded";
      if (per === "year") g.addEventListener("click", function () { year.value = k; apply(); });
      if (i % every === 0) {
        const lab = per === "month" && year.value ? ["J","F","M","A","M","J","J","A","S","O","N","D"][+k.slice(5) - 1] : k;
        el("text", { x: L + (i + 0.5) * bw, y: H - B + 15, class: "ax", "text-anchor": "middle" }, svg).textContent = lab;
      }
    });
    const lg = el("g", { class: "legend" }, svg);
    let x0 = L + 8;
    [["b-all", "all"], ["b-data", "with waveform data"], ["b-rec", "recorded"]].forEach(function (it) {
      el("rect", { x: x0, y: H - 13, width: 11, height: 11, class: it[0] }, lg);
      el("text", { x: x0 + 16, y: H - 3.5, class: "ax" }, lg).textContent = it[1];
      x0 += 16 + it[1].length * 6.2 + 18;
    });
  }

  [q, year, type, veh, pad, data, period].forEach(function (e) { e.addEventListener("input", apply); });
  let resizeTimer; window.addEventListener("resize", function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawChart, 150); });
  sortByTime();
  apply();
})();

// Event page: station map (Leaflet, loaded only on pages with EVENT_MAP).
(function () {
  if (typeof EVENT_MAP === "undefined" || typeof L === "undefined") return;
  const el = document.getElementById("map"); if (!el) return;
  const map = L.map(el, { scrollWheelZoom: false });
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    { maxZoom: 18, attribution: "© OpenStreetMap contributors" });
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 18, attribution: "Imagery © Esri" });
  sat.addTo(map);
  L.control.layers({ "Satellite": sat, "Map": osm }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  const pts = [];
  EVENT_MAP.stations.forEach(function (s) {
    const color = s.p >= 3 ? "#2b6cb0" : (s.s >= 3 ? "#2f9e44" : "#adb5bd");
    const m = L.circleMarker([s.lat, s.lon], { radius: 6, color: "#222", weight: 1, fillColor: color, fillOpacity: 0.95 }).addTo(map);
    m.bindTooltip(s.name, { permanent: true, direction: "right", className: "sta", offset: [6, 0] });
    m.bindPopup("<b>" + (s.net ? s.net + "." : "") + s.name + "</b><br>" + s.km + " km from the pad<br>best SNR: pressure " +
                (s.p || "–") + ", seismic " + (s.s || "–") + "<br><a href='#sta-" + s.name + "'>waveforms ↓</a>");
    pts.push([s.lat, s.lon]);
  });
  if (EVENT_MAP.pad) {
    const p = EVENT_MAP.pad;
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "", html: "<div style='font-size:22px;color:#e8590c;text-shadow:0 0 3px #000'>★</div>", iconSize: [22, 22], iconAnchor: [11, 13] }) })
      .bindTooltip("Pad " + p.name, { direction: "top" }).addTo(map);
    pts.push([p.lat, p.lon]);
  }
  (EVENT_MAP.sites || []).forEach(function (w) {
    L.marker([w.lat, w.lon], { icon: L.divIcon({ className: "", html: "<div style='font-size:15px;color:#f8f9fa;text-shadow:0 0 3px #000'>◆</div>", iconSize: [15, 15], iconAnchor: [7, 8] }) })
      .bindTooltip(w.name, { direction: "top" }).addTo(map);
  });
  if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 }); else map.setView(pts[0], 12);
})();
