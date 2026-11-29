// Frontend/js/admin-map.js
// Peta sebaran laporan untuk Dashboard Admin (mode pantau + buka modal proses).
(function () {
  "use strict";

  const BBOX = { west: 106.66, east: 106.82, south: -6.24, north: -6.07 };
  const CENTER = [-6.155, 106.74];
  const COLOR = {
    pending_validation: "#F59E0B",
    verified: "#16A34A",
    failed: "#DC2626",
    processing: "#64748B",
  };
  const LABEL = {
    pending_validation: "Menunggu validasi titik",
    verified: "Terverifikasi",
    failed: "Gagal / tanpa titik",
    processing: "Sedang diproses",
  };

  const $ = (id) => document.getElementById(id);
  const esc = (v = "") =>
    String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);

  let map, markerLayer, reports = [];

  async function load() {
    try {
      const res = await SigapAuth.authFetch("/api/progress");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat peta laporan.");
      reports = (Array.isArray(json.data) ? json.data : []).map((r) => ({
        ...r,
        geo_status: r.geo_status || "failed",
      }));
      render();
    } catch (e) {
      console.error("Map load error:", e);
    }
  }

  function pinIcon(color) {
    return L.divIcon({
      className: "gm-pin",
      html: `<span style="background:${color}"></span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
  }

  function renderCounts() {
    const c = { verified: 0, pending_validation: 0, failed: 0, processing: 0 };
    reports.forEach((r) => {
      if (c[r.geo_status] !== undefined) c[r.geo_status]++;
    });

    const el = $("gmCounts");
    if (!el) return;
    el.innerHTML = Object.keys(c)
      .map((k) => {
        const clickable = k === "failed" || k === "pending_validation";
        return `
          <button
            type="button"
            class="gm-chip${clickable ? " gm-chip-btn" : ""}"
            ${clickable ? `data-jump-geo="${k}" title="Klik untuk kelola di tab Laporan"` : "disabled"}
          >
            <i style="background:${COLOR[k]}"></i>
            ${LABEL[k]}: <b>${c[k]}</b>
          </button>`;
      })
      .join("");
  }

  function renderMarkers() {
    if (!markerLayer) return;
    markerLayer.clearLayers();

    const filter = $("gmFilterStatus")?.value || "semua";

    reports.forEach((r) => {
      if (!isNum(r.lat) || !isNum(r.lng)) return;
      if (filter !== "semua" && r.geo_status !== filter) return;

      const color = COLOR[r.geo_status] || COLOR.failed;
      const m = L.marker([r.lat, r.lng], { icon: pinIcon(color) }).addTo(markerLayer);

      const ringkasan = (r.ringkasan || r.alasan || "-").slice(0, 110);
      const popupHtml = `
        <div class="map-popup-card">
          <div class="map-popup-head">
            <strong>#${r.id} · ${esc(r.kategori || "Aduan")}</strong>
            <span class="map-popup-dot" style="background:${color}">${esc(LABEL[r.geo_status] || r.geo_status)}</span>
          </div>
          <p class="map-popup-desc">${esc(ringkasan)}${(r.ringkasan || "").length > 110 ? "..." : ""}</p>
          <div class="map-popup-meta">
            <span>Status: <b>${esc(r.status || "Menunggu")}</b></span>
            <span>Petugas: <b>${esc(r.petugas_nama || "Belum ada")}</b></span>
          </div>
          <button type="button" class="map-popup-btn" data-open-report="${r.id}">
            Proses / Validasi Laporan
          </button>
        </div>
      `;

      m.bindTooltip(`#${r.id} · ${r.kategori || "Aduan"} (${r.status || "Menunggu"})`);
      m.bindPopup(popupHtml, { maxWidth: 290 });
    });
  }

  function render() {
    renderCounts();
    renderMarkers();
  }

  function init() {
    map = L.map("gmMap").setView(CENTER, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    L.rectangle(
      [[BBOX.south, BBOX.west], [BBOX.north, BBOX.east]],
      { color: "#0F766E", weight: 1, dashArray: "4 6", fill: false, interactive: false }
    ).addTo(map);

    markerLayer = L.layerGroup().addTo(map);

    // Klik tombol "Proses / Validasi Laporan" dari dalam Leaflet popup
    map.getContainer().addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open-report]");
      if (!btn) return;
      const id = Number(btn.dataset.openReport);
      map.closePopup();
      if (typeof window.sigapOpenReportModal === "function") {
        window.sigapOpenReportModal(id);
      }
    });

    $("gmFilterStatus")?.addEventListener("change", renderMarkers);

    $("gmCounts")?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-jump-geo]");
      if (!chip) return;
      if (typeof window.sigapJumpToLaporan === "function") {
        window.sigapJumpToLaporan({ qtab: "cek_titik", geo: chip.dataset.jumpGeo });
      }
    });

    $("gmJumpGeoBtn")?.addEventListener("click", () => {
      if (typeof window.sigapJumpToLaporan === "function") {
        window.sigapJumpToLaporan({ qtab: "cek_titik", geo: "needs_action" });
      }
    });

    window.sigapAdminMapInvalidate = () => {
      if (map) setTimeout(() => map.invalidateSize(), 160);
    };
    window.addEventListener("sigap:reports-updated", () => load());

    setTimeout(() => map.invalidateSize(), 200);
    load();
    setInterval(() => {
      if (window.SigapAuth && SigapAuth.getToken()) load();
    }, 15000);
  }

  const timer = setInterval(() => {
    const el = $("gmMap");
    if (el && el.offsetParent !== null && typeof L !== "undefined" && window.SigapAuth && SigapAuth.getToken()) {
      clearInterval(timer);
      init();
    }
  }, 400);
})();