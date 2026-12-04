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

// Event page: station map (Leaflet, loaded only on pages with EVENT_MAP), with tabs that swap the
// station markers on the same map: Stations | Peak pressure | PGA vertical | PGA horizontal.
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
  const staName = function (s) { return (s.net ? s.net + "." : "") + s.name; };
  const wfLink = function (s) { return "<br><a href='#sta-" + s.name + "'>waveforms ↓</a>"; };

  // Stations tab: the original map
  const stations = L.layerGroup();
  EVENT_MAP.stations.forEach(function (s) {
    const color = s.p >= 3 ? "#2b6cb0" : (s.s >= 3 ? "#2f9e44" : "#adb5bd");
    const m = L.circleMarker([s.lat, s.lon], { radius: 6, color: "#222", weight: 1, fillColor: color, fillOpacity: 0.95 }).addTo(stations);
    m.bindTooltip(s.name, { permanent: true, direction: "right", className: "sta", offset: [6, 0] });
    m.bindPopup("<b>" + staName(s) + "</b><br>" + s.km + " km from the pad<br>best SNR: pressure " +
                (s.p || "–") + ", seismic " + (s.s || "–") + wfLink(s));
    pts.push([s.lat, s.lon]);
  });

  // Value tabs: viridis on a fixed log scale (not per event), so colours compare between events
  const VIRIDIS = ["#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"];
  function lerp(a, b, t) {
    const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    const c = [16, 8, 0].map(function (k) { return Math.round(((x >> k) & 255) * (1 - t) + ((y >> k) & 255) * t); });
    return "rgb(" + c.join(",") + ")";
  }
  function colour(f) {                      // f in [0, 1]
    const u = Math.min(Math.max(f, 0), 1) * (VIRIDIS.length - 1), i = Math.min(Math.floor(u), VIRIDIS.length - 2);
    return lerp(VIRIDIS[i], VIRIDIS[i + 1], u - i);
  }
  const fmt = function (v) { return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toPrecision(2); };
  const TABS = [
    { key: "pp", label: "Peak pressure", lo: 10, hi: 1000, unit: "Pa", title: "Peak pressure (Pa)" },
    { key: "az", label: "PGA vertical", lo: 1, hi: 1000, unit: "mm/s²", g: true, title: "PGA vertical (mm/s²)" },
    { key: "ah", label: "PGA horizontal", lo: 1, hi: 1000, unit: "mm/s²", g: true, title: "PGA horizontal (mm/s²)" }
  ];
  TABS.forEach(function (t) {
    t.layer = L.layerGroup(); t.n = 0; t.ub = false;
    EVENT_MAP.stations.forEach(function (s) {
      const r = s[t.key]; if (!r) return;
      t.n++;
      let tip = "<b>" + staName(s) + "</b> · " + s.km + " km<br>", m;
      if (r.q === "bad" || r.v === null) {
        m = L.marker([s.lat, s.lon], { icon: L.divIcon({ className: "qc-x", html: "×", iconSize: [16, 16], iconAnchor: [8, 9] }) });
        tip += "no value: channel failed QC (spikes, dropout, railed or artefact)";
      } else {
        const f = (Math.log10(r.v) - Math.log10(t.lo)) / (Math.log10(t.hi) - Math.log10(t.lo));
        const c = colour(f);
        m = r.q === "low"
          ? L.circleMarker([s.lat, s.lon], { radius: 7, color: c, weight: 3, fill: false })
          : L.circleMarker([s.lat, s.lon], { radius: 8, color: "#111", weight: 1, fillColor: c, fillOpacity: 0.95 });
        let val = (r.q === "lb" ? "≥ " : "") + fmt(r.v) + " " + t.unit;
        if (t.g) val += " (" + (r.q === "lb" ? "≥ " : "") + (r.v / 9806.65).toPrecision(2) + " g)";
        tip += val;
        if (r.v > t.hi) tip += "<br>> " + t.hi + " " + t.unit + ": top of the colour scale";
        if (r.v < t.lo) tip += "<br>< " + t.lo + " " + t.unit + ": bottom of the colour scale";
        if (r.q === "lb") tip += "<br>lower bound (clipped)";
        if (r.q === "low") tip += "<br>SNR < 3";
        if (r.ub) { tip += "<br>upper bound: √(N² + E²) of the component peaks"; t.ub = true; }
      }
      m.bindTooltip(tip, { direction: "top", offset: [0, -6] });
      m.bindPopup(tip + wfLink(s));
      m.addTo(t.layer);
    });
  });

  // Legend: a colour bar with decade ticks, plus the QC symbols
  const legend = L.control({ position: "bottomright" });
  legend.onAdd = function () { this._div = L.DomUtil.create("div", "map-legend"); return this._div; };
  legend.show = function (t) {
    const stops = [];
    for (let i = 0; i <= 10; i++) stops.push(colour(i / 10) + " " + (i * 10) + "%");
    const ticks = [];
    for (let v = t.lo; v <= t.hi * 1.0001; v *= 10) ticks.push("<span>" + v + "</span>");
    this._div.innerHTML = "<div class='lg-title'>" + t.title + (t.key === "ah" && t.ub ? "<br><span class='muted'>some stations: upper bound</span>" : "") +
      "</div><div class='lg-bar' style='background:linear-gradient(90deg," + stops.join(",") + ")'></div>" +
      "<div class='lg-ticks'>" + ticks.join("") + "</div>" +
      "<div class='lg-keys'><span class='lg-ring'></span> SNR &lt; 3 &nbsp; <span class='lg-x'>×</span> failed QC</div>";
  };

  // Tabs: swap the marker layer on the same map, so zoom and extent stay as they are
  const tabs = [{ key: "st", label: "Stations", layer: stations, n: 1 }].concat(TABS.filter(function (t) { return t.n; }));
  let current = null;
  const bar = document.createElement("div"); bar.className = "maptabs"; bar.setAttribute("role", "tablist");
  function select(t) {
    if (current) map.removeLayer(current.layer);
    t.layer.addTo(map); current = t;
    Array.from(bar.children).forEach(function (b) { b.setAttribute("aria-selected", b.dataset.k === t.key ? "true" : "false"); });
    if (t.key === "st") map.removeControl(legend); else { legend.addTo(map); legend.show(t); }
    try { localStorage.setItem("rocketcat-map-tab", t.key); } catch (e) { /* storage blocked */ }
  }
  if (tabs.length > 1) {
    tabs.forEach(function (t) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = t.label; b.dataset.k = t.key;
      b.setAttribute("role", "tab"); b.addEventListener("click", function () { select(t); }); bar.appendChild(b);
    });
    el.parentNode.insertBefore(bar, el);
  }
  let saved = null;
  try { saved = localStorage.getItem("rocketcat-map-tab"); } catch (e) { /* storage blocked */ }
  select(tabs.find(function (t) { return t.key === saved; }) || tabs[0]);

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
