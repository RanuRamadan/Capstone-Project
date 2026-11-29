const JAKBAR_BBOX = {
  west: 106.66,
  east: 106.82,
  south: -6.24,
  north: -6.07
};

const JAKBAR_CENTER = [-6.155, 106.74];

const GEO_COLOR = {
  pending_validation: "#F59E0B",
  verified: "#16A34A",
  failed: "#DC2626",
  processing: "#64748B"
};

const GEO_LABEL = {
  pending_validation: "Menunggu validasi",
  verified: "Terverifikasi",
  failed: "Gagal / tanpa titik",
  processing: "Sedang diproses",
};

const GEO_REASON = {
  no_location_hint: "Narasi tidak memuat petunjuk lokasi.",
  not_geocodable: "Hanya ada patokan relatif yang tidak bisa dicari di peta.",
  geocoding_no_result: "Geocoder tidak menemukan lokasi di Jakarta Barat.",
  geocoder_error: "Layanan geocoding bermasalah.",
  extraction_error: "LLM gagal mengekstrak lokasi.",
  internal_error: "Terjadi galat internal saat geoparsing.",
};

const state = {
  user: null,
  reports: [],
  petugas: [],
  activeNav: "dashboard",
  filters: {
    status: "Semua",
    prioritas: "Semua",
    search: ""
  },
};

const modalState = {
  report: null,
  map: null,
  layer: null,
  draft: null,
  placing: false,
  savingGeo: false,
};

const chartState = {
  statusChart: null,
  categoryChart: null,
  lastFingerprint: "",
};

const appShell = document.getElementById("appShell");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const sidebarToggleBtn = document.getElementById("sidebarToggleBtn");
const sidebarToggleIcon = document.getElementById("sidebarToggleIcon");

const dashboardView = document.getElementById("dashboardView");
const activeUserLabel = document.getElementById("activeUserLabel");
const logoutBtn = document.getElementById("logoutBtn");
const pageTitle = document.getElementById("pageTitle");
const sideNav = document.getElementById("sideNav");
const navPendingBadge = document.getElementById("navPendingBadge");

const summaryBlock = document.getElementById("summaryBlock");
const chartsSection = document.getElementById("chartsSection");
const gmSection = document.getElementById("gmSection");
const reportsSection = document.getElementById("reportsSection");
const petugasSection = document.getElementById("petugasSection");

const searchReportInput = document.getElementById("searchReportInput");
const filterStatus = document.getElementById("filterStatus");
const filterPrioritas = document.getElementById("filterPrioritas");
const reportsBody = document.getElementById("reportsBody");
const reportsEmpty = document.getElementById("reportsEmpty");

const statTotal = document.getElementById("statTotal");
const statMenunggu = document.getElementById("statMenunggu");
const statDiproses = document.getElementById("statDiproses");
const statSelesai = document.getElementById("statSelesai");
const statusMessage = document.getElementById("statusMessage");

const petugasBody = document.getElementById("petugasBody");
const addPetugasForm = document.getElementById("addPetugasForm");
const petugasFormMsg = document.getElementById("petugasFormMsg");

// Modal elements
const reportModal = document.getElementById("reportModal");
const modalCloseBtn = document.getElementById("modalCloseBtn");
const modalTitle = document.getElementById("modalTitle");
const modalBadges = document.getElementById("modalBadges");
const modalMsg = document.getElementById("modalMsg");
const modalInfo = document.getElementById("modalInfo");
const modalGeoBadge = document.getElementById("modalGeoBadge");
const modalGeoMeta = document.getElementById("modalGeoMeta");
const modalGeoActions = document.getElementById("modalGeoActions");
const modalActionPanel = document.getElementById("modalActionPanel");
const modalVerifyBox = document.getElementById("modalVerifyBox");
const modalVerifyPanel = document.getElementById("modalVerifyPanel");
const modalLogs = document.getElementById("modalLogs");

let statusTimeout;
let modalMsgTimeout;

/* ========================= UTILITIES ========================= */

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Mendukung koordinat number maupun string dari API.
function numericCoordinate(v) {
  if (typeof v !== "number" && typeof v !== "string") {
    return null;
  }

  if (typeof v === "string" && !v.trim()) {
    return null;
  }

  const n = Number(v);

  return Number.isFinite(n) ? n : null;
}

function coordinatePair(latValue, lngValue) {
  const lat = numericCoordinate(latValue);
  const lng = numericCoordinate(lngValue);

  if (
    lat === null ||
    lng === null ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null;
  }

  return { lat, lng };
}

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

function inBbox(p) {
  return (
    p &&
    p.lat >= JAKBAR_BBOX.south &&
    p.lat <= JAKBAR_BBOX.north &&
    p.lng >= JAKBAR_BBOX.west &&
    p.lng <= JAKBAR_BBOX.east
  );
}

function haversineM(a, b) {
  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;

  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.asin(Math.sqrt(x));
}

function setStatusMessage(text, type = "info") {
  statusMessage.textContent = text;
  statusMessage.className = `toast-status ${type}`;

  clearTimeout(statusTimeout);

  statusTimeout = setTimeout(() => {
    statusMessage.classList.add("hidden");
  }, 3200);
}

function setModalMessage(text, type = "info") {
  modalMsg.textContent = text;
  modalMsg.className = `modal-alert ${type}`;

  clearTimeout(modalMsgTimeout);

  modalMsgTimeout = setTimeout(() => {
    modalMsg.classList.add("hidden");
  }, 4500);
}

function formatDate(value) {
  const date = new Date(String(value || "").replace(" ", "T"));

  if (Number.isNaN(date.getTime())) {
    return value || "-";
  }

  const now = new Date();

  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const time = date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit"
  });

  if (isToday) {
    return `Hari ini, ${time}`;
  }

  return (
    date.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    }) + ` - ${time}`
  );
}

function badgeClass(status) {
  const map = {
    Menunggu: "badge-menunggu",
    Tervalidasi: "badge-tervalidasi",
    Ditugaskan: "badge-ditugaskan",
    Diproses: "badge-diproses",
    "Menunggu Verifikasi": "badge-verifikasi",
    Selesai: "badge-selesai",
    Ditolak: "badge-ditolak",
  };

  return map[status] || "badge-menunggu";
}

function priorityClass(prioritas) {
  const value = (prioritas || "").toLowerCase();

  if (value.includes("tinggi") || value.includes("darurat")) {
    return "badge-prioritas-tinggi";
  }

  if (value.includes("sedang") || value.includes("medium")) {
    return "badge-prioritas-sedang";
  }

  return "badge-prioritas-rendah";
}

function notifyReportsUpdated() {
  window.dispatchEvent(new CustomEvent("sigap:reports-updated"));
}

/* ========================= SIDEBAR TOGGLE ========================= */

function isMobileViewport() {
  return window.innerWidth <= 900;
}

function syncSidebarIcon() {
  if (isMobileViewport()) {
    const open = appShell.classList.contains("sidebar-mobile-open");

    sidebarToggleIcon.textContent = open ? "close" : "menu";
  } else {
    const collapsed = appShell.classList.contains("sidebar-collapsed");

    sidebarToggleIcon.textContent = collapsed
      ? "menu"
      : "menu_open";
  }
}

function closeMobileSidebar() {
  appShell.classList.remove("sidebar-mobile-open");
  sidebarBackdrop.classList.remove("active");

  syncSidebarIcon();
}

function toggleSidebar() {
  if (isMobileViewport()) {
    const willOpen = !appShell.classList.contains(
      "sidebar-mobile-open"
    );

    appShell.classList.toggle(
      "sidebar-mobile-open",
      willOpen
    );

    sidebarBackdrop.classList.toggle(
      "active",
      willOpen
    );
  } else {
    appShell.classList.toggle("sidebar-collapsed");

    setTimeout(() => {
      if (typeof window.sigapAdminMapInvalidate === "function") {
        window.sigapAdminMapInvalidate();
      }
    }, 280);
  }

  syncSidebarIcon();
}

sidebarToggleBtn.addEventListener("click", toggleSidebar);

sidebarBackdrop.addEventListener(
  "click",
  closeMobileSidebar
);

window.addEventListener("resize", () => {
  if (!isMobileViewport()) {
    sidebarBackdrop.classList.remove("active");
    appShell.classList.remove("sidebar-mobile-open");
  }

  syncSidebarIcon();
});

/* ========================= NAVIGASI ========================= */

function setActiveNav(nav) {
  state.activeNav = nav;

  sideNav.querySelectorAll("a[data-nav]").forEach((a) => {
    a.classList.toggle("active", a.dataset.nav === nav);
  });

  const titles = {
    dashboard: "Dashboard Admin",
    laporan: "Kelola & Validasi Laporan",
    petugas: "Team & Petugas Lapangan",
  };

  pageTitle.textContent = titles[nav] || "Dashboard Admin";

  summaryBlock.classList.toggle(
    "hidden",
    nav !== "dashboard"
  );

  chartsSection.classList.toggle(
    "hidden",
    nav !== "dashboard"
  );

  gmSection.classList.toggle(
    "hidden",
    nav !== "dashboard"
  );

  reportsSection.classList.toggle(
    "hidden",
    nav !== "laporan"
  );

  petugasSection.classList.toggle(
    "hidden",
    nav !== "petugas"
  );

  if (
    nav === "dashboard" &&
    typeof window.sigapAdminMapInvalidate === "function"
  ) {
    window.sigapAdminMapInvalidate();
  }

  if (nav === "petugas") {
    loadPetugas();
  }

  if (isMobileViewport()) {
    closeMobileSidebar();
  }
}

/* ========================= STATISTIK & DIAGRAM ========================= */

function renderCharts(statusMap, categoryMap) {
  if (typeof Chart === "undefined") return;

  const fingerprint = JSON.stringify({
    statusMap,
    categoryMap
  });

  if (fingerprint === chartState.lastFingerprint) return;

  chartState.lastFingerprint = fingerprint;

  const statusLabels = Object.keys(statusMap);
  const statusValues = Object.values(statusMap);

  const statusColors = [
    "#F59E0B",
    "#0284C7",
    "#7C3AED",
    "#2563EB",
    "#D97706",
    "#16A34A",
    "#DC2626",
  ];

  const statusCtx = document.getElementById(
    "statusChartCanvas"
  );

  if (statusCtx) {
    if (chartState.statusChart) {
      chartState.statusChart.destroy();
    }

    chartState.statusChart = new Chart(statusCtx, {
      type: "doughnut",

      data: {
        labels: statusLabels,

        datasets: [
          {
            data: statusValues,
            backgroundColor: statusColors,
            borderWidth: 2,
            borderColor: "#ffffff",
          },
        ],
      },

      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "60%",

        plugins: {
          legend: {
            position: "right",

            labels: {
              boxWidth: 12,
              font: { size: 12 }
            },
          },
        },
      },
    });
  }

  const sortedCategories = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1]);

  const topCategories = sortedCategories.slice(0, 6);

  const restCount = sortedCategories
    .slice(6)
    .reduce((sum, [, v]) => sum + v, 0);

  if (restCount > 0) {
    topCategories.push(["Lainnya", restCount]);
  }

  const catLabels = topCategories.map(([k]) =>
    k.length > 26 ? k.slice(0, 24) + "..." : k
  );

  const catValues = topCategories.map(([, v]) => v);

  const catCtx = document.getElementById(
    "categoryChartCanvas"
  );

  if (catCtx) {
    if (chartState.categoryChart) {
      chartState.categoryChart.destroy();
    }

    chartState.categoryChart = new Chart(catCtx, {
      type: "bar",

      data: {
        labels: catLabels,

        datasets: [
          {
            label: "Jumlah Laporan",
            data: catValues,
            backgroundColor: "#2563EB",
            borderRadius: 6,
            barThickness: 22,
          },
        ],
      },

      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,

        plugins: {
          legend: {
            display: false
          },
        },

        scales: {
          x: {
            beginAtZero: true,

            ticks: {
              precision: 0
            },

            grid: {
              color: "#f1f5f9"
            },
          },

          y: {
            grid: {
              display: false
            },

            ticks: {
              font: {
                size: 11
              }
            },
          },
        },
      },
    });
  }
}

function renderStats() {
  const total = state.reports.length;

  const waiting = state.reports.filter(
    (i) => i.status === "Menunggu"
  ).length;

  const needVerify = state.reports.filter(
    (i) => i.status === "Menunggu Verifikasi"
  ).length;

  const activeField = state.reports.filter((i) =>
    [
      "Tervalidasi",
      "Ditugaskan",
      "Diproses",
      "Menunggu Verifikasi"
    ].includes(i.status)
  ).length;

  const done = state.reports.filter(
    (i) => i.status === "Selesai"
  ).length;

  statTotal.textContent = total;
  statMenunggu.textContent = waiting;
  statDiproses.textContent = activeField;
  statSelesai.textContent = done;

  const pendingWork = waiting + needVerify;

  navPendingBadge.textContent = pendingWork;

  navPendingBadge.classList.toggle(
    "hidden",
    pendingWork === 0
  );

  const categoryMap = {};

  const statusMap = {
    Menunggu: 0,
    Tervalidasi: 0,
    Ditugaskan: 0,
    Diproses: 0,
    "Menunggu Verifikasi": 0,
    Selesai: 0,
    Ditolak: 0,
  };

  state.reports.forEach((item) => {
    const key = (item.kategori || "Lainnya").trim();

    categoryMap[key] = (categoryMap[key] || 0) + 1;

    if (statusMap[item.status] !== undefined) {
      statusMap[item.status]++;
    }
  });

  renderCharts(statusMap, categoryMap);
}

/* ========================= TABEL LAPORAN ========================= */

function getFilteredReports() {
  const q = state.filters.search.toLowerCase();

  return state.reports.filter((item) => {
    const statusMatch =
      state.filters.status === "Semua" ||
      item.status === state.filters.status;

    const prioritasMatch =
      state.filters.prioritas === "Semua" ||
      (item.prioritas || "").toLowerCase() ===
        state.filters.prioritas.toLowerCase();

    const searchMatch =
      !q ||
      String(item.id).includes(q) ||
      (item.kategori || "").toLowerCase().includes(q) ||
      (item.ringkasan || "").toLowerCase().includes(q) ||
      (item.lokasi_teks || "").toLowerCase().includes(q) ||
      (item.nomor_hp || "").toLowerCase().includes(q) ||
      (item.petugas_nama || "").toLowerCase().includes(q);

    return statusMatch && prioritasMatch && searchMatch;
  });
}

function renderReports() {
  const filtered = getFilteredReports();

  renderStats();

  if (!filtered.length) {
    reportsEmpty.classList.remove("hidden");
    reportsBody.innerHTML = "";
    return;
  }

  reportsEmpty.classList.add("hidden");

  reportsBody.innerHTML = filtered
    .map((item) => {
      const ringkasan =
        item.ringkasan || item.alasan || "-";

      const geoDotColor =
        GEO_COLOR[item.geo_status] || GEO_COLOR.failed;

      const geoLabel =
        GEO_LABEL[item.geo_status] || "Belum dicek";

      const petugasLabel = item.petugas_nama
        ? `
          <strong>${escapeHtml(item.petugas_nama)}</strong>
          <br>
          <small style="color:#6b7280;">
            ${escapeHtml(item.petugas_wilayah || "")}
          </small>
        `
        : `
          <small style="color:#9ca3af;">
            Belum ditugaskan
          </small>
        `;

      const actionLabel =
        item.status === "Menunggu"
          ? "Validasi"
          : item.status === "Menunggu Verifikasi"
          ? "Cek Bukti"
          : "Proses";

      return `
        <tr
          class="report-row"
          data-id="${item.id}"
          style="cursor:pointer;"
          title="Klik untuk membuka popup proses & validasi titik"
        >
          <td>
            ${escapeHtml(formatDate(item.created_at))}
          </td>

          <td>
            ${escapeHtml(item.nomor_hp || "-")}
          </td>

          <td>
            <strong>
              #${item.id} · ${escapeHtml(item.kategori || "-")}
            </strong>

            <br>

            <small style="color:#6b7280;">
              ${escapeHtml(ringkasan.substring(0, 65))}
              ${ringkasan.length > 65 ? "..." : ""}
            </small>

            <br>

            <small style="color:#475569;">
              <span style="
                display:inline-block;
                width:8px;
                height:8px;
                border-radius:50%;
                background:${geoDotColor};
                margin-right:4px;
              "></span>

              Titik: ${escapeHtml(geoLabel)}
            </small>
          </td>

          <td>
            ${petugasLabel}
          </td>

          <td>
            <span class="status-badge ${badgeClass(item.status)}">
              ${escapeHtml(item.status || "Menunggu")}
            </span>
          </td>

          <td>
            <span class="status-badge ${priorityClass(item.prioritas)}">
              ${escapeHtml(item.prioritas || "-")}
            </span>
          </td>

          <td>
            <span
              class="text-link"
              style="
                display:flex;
                align-items:center;
                gap:4px;
                color:#2563eb;
                font-weight:500;
              "
            >
              <span
                class="material-symbols-outlined"
                style="font-size:18px;"
              >
                tune
              </span>

              ${actionLabel}
            </span>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function loadReports(isSilent = false) {
  try {
    const response = await SigapAuth.authFetch(
      "/api/progress"
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || "Gagal mengambil data aduan."
      );
    }

    state.reports = Array.isArray(result.data)
      ? result.data
      : [];

    renderReports();

    // FIX: Sinkronkan modal dengan hasil geoparsing terbaru.
    syncModalGeoparsing();

    if (!isSilent) {
      setStatusMessage(
        "Data aduan berhasil dimuat.",
        "success"
      );
    }
  } catch (error) {
    console.error(error);

    if (!isSilent) {
      setStatusMessage(
        error.message || "Tidak bisa terhubung ke server.",
        "error"
      );
    }
  }
}

/* ========================= TEAM & PETUGAS ========================= */

function renderPetugas() {
  if (!state.petugas.length) {
    petugasBody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;color:#6b7280;">
          Belum ada akun petugas lapangan.
        </td>
      </tr>
    `;

    return;
  }

  petugasBody.innerHTML = state.petugas
    .map(
      (p) => `
        <tr>
          <td>
            <strong>
              ${escapeHtml(p.nama_lengkap)}
            </strong>

            <br>

            <small style="color:#6b7280;">
              @${escapeHtml(p.username)}
              ${p.no_hp ? " · " + escapeHtml(p.no_hp) : ""}
            </small>
          </td>

          <td>
            ${escapeHtml(p.wilayah_tugas || "-")}
          </td>

          <td>
            <strong>${p.tugas_aktif}</strong>
          </td>

          <td>
            ${p.tugas_selesai}
          </td>

          <td>
            <span class="status-badge ${
              p.is_active ? "badge-selesai" : "badge-ditolak"
            }">
              ${p.is_active ? "Aktif" : "Nonaktif"}
            </span>
          </td>

          <td>
            <button
              type="button"
              class="btn-sm ${p.is_active ? "danger" : "success"}"
              data-toggle-petugas="${p.id}"
              data-next-active="${p.is_active ? "0" : "1"}"
            >
              ${p.is_active ? "Nonaktifkan" : "Aktifkan"}
            </button>
          </td>
        </tr>
      `
    )
    .join("");
}

async function loadPetugas() {
  try {
    const res = await SigapAuth.authFetch(
      "/api/auth/petugas"
    );

    const json = await res.json();

    if (!res.ok) {
      throw new Error(
        json.error || "Gagal memuat daftar petugas."
      );
    }

    state.petugas = Array.isArray(json.data)
      ? json.data
      : [];

    renderPetugas();
  } catch (err) {
    setStatusMessage(err.message, "error");
  }
}

/* =================== POPUP MODAL & VALIDASI TITIK =================== */

function modalSavedPos(r) {
  return r ? coordinatePair(r.lat, r.lng) : null;
}

function modalAutoPos(r) {
  return r
    ? coordinatePair(r.lat_auto, r.lng_auto)
    : null;
}

// FIX: Sinkronisasi hasil geoparsing pada modal.
// Form admin dan draft koreksi tidak dirender ulang.
function syncModalGeoparsing() {
  const current = modalState.report;

  if (
    !current ||
    !modalState.map ||
    reportModal.classList.contains("hidden") ||
    modalState.savingGeo ||
    current.geo_status !== "processing"
  ) {
    return;
  }

  const latest = state.reports.find(
    (r) => String(r.id) === String(current.id)
  );

  if (
    !latest ||
    ![
      "pending_validation",
      "verified",
      "failed"
    ].includes(latest.geo_status)
  ) {
    return;
  }

  const geoFields = [
    "geo_status",
    "lat",
    "lng",
    "lat_auto",
    "lng_auto",
    "geo_precision",
    "geo_confidence",
    "needs_pin_check",
    "geo_matched_name",
    "geo_reason",
    "geo_extraction"
  ];

  const next = { ...current };

  for (const key of geoFields) {
    if (Object.prototype.hasOwnProperty.call(latest, key)) {
      next[key] = latest[key];
    }
  }

  const previousPos = modalSavedPos(current);
  const newPos = modalSavedPos(next);

  modalState.report = next;

  // Otomatis arahkan peta ke titik yang ditemukan,
  // kecuali admin sedang mengoreksi titik secara manual.
  if (!modalState.draft && !previousPos && newPos) {
    modalState.placing = false;

    modalState.map.setView(
      [newPos.lat, newPos.lng],
      16
    );
  }

  renderModalGeo();
}

function modalCurrentPos(r) {
  return modalState.draft
    ? modalState.draft
    : modalSavedPos(r);
}

function destroyModalMap() {
  if (modalState.map) {
    modalState.map.remove();

    modalState.map = null;
    modalState.layer = null;
  }
}

function closeReportModal() {
  reportModal.classList.add("hidden");

  destroyModalMap();

  modalState.report = null;
  modalState.draft = null;
  modalState.placing = false;

  modalMsg.classList.add("hidden");
}

function initModalMap(report) {
  destroyModalMap();

  const pos = modalCurrentPos(report);

  modalState.map = L.map("modalMap").setView(
    pos ? [pos.lat, pos.lng] : JAKBAR_CENTER,
    pos ? 16 : 12
  );

  L.tileLayer(
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }
  ).addTo(modalState.map);

  L.rectangle(
    [
      [JAKBAR_BBOX.south, JAKBAR_BBOX.west],
      [JAKBAR_BBOX.north, JAKBAR_BBOX.east]
    ],
    {
      color: "#0F766E",
      weight: 1,
      dashArray: "4 6",
      fill: false,
      interactive: false
    }
  ).addTo(modalState.map);

  modalState.layer = L.layerGroup().addTo(
    modalState.map
  );

  modalState.map.on("click", (e) => {
    if (!modalState.placing) return;

    modalState.draft = {
      lat: round6(e.latlng.lat),
      lng: round6(e.latlng.lng)
    };

    modalState.placing = false;

    renderModalGeo();
  });

  setTimeout(() => {
    if (modalState.map) {
      modalState.map.invalidateSize();
    }
  }, 150);
}

function renderModalGeo() {
  const r = modalState.report;

  if (!r || !modalState.map) return;

  const geoStatus = r.geo_status || "failed";

  const color =
    GEO_COLOR[geoStatus] || GEO_COLOR.failed;

  const pos = modalCurrentPos(r);
  const auto = modalAutoPos(r);

  const moved =
    pos && auto ? haversineM(auto, pos) : null;

  modalGeoBadge.innerHTML = `
    <span
      class="gm-badge"
      style="
        background:${color};
        color:#fff;
        padding:2px 8px;
        border-radius:99px;
        font-size:11px;
      "
    >
      ${escapeHtml(GEO_LABEL[geoStatus] || geoStatus)}
    </span>
  `;

  modalState.layer.clearLayers();

  if (pos) {
    const icon = L.divIcon({
      className: "gm-pin gm-pin-sel",
      html: `<span style="background:${color}"></span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker(
      [pos.lat, pos.lng],
      {
        icon,
        draggable: true
      }
    ).addTo(modalState.layer);

    marker.bindTooltip(
      "Geser penanda untuk mengoreksi titik"
    );

    marker.on("dragend", (e) => {
      const ll = e.target.getLatLng();

      modalState.draft = {
        lat: round6(ll.lat),
        lng: round6(ll.lng)
      };

      modalState.placing = false;

      renderModalGeo();
    });

    if (auto && haversineM(auto, pos) > 1) {
      L.circleMarker(
        [auto.lat, auto.lng],
        {
          radius: 6,
          color: "#475569",
          weight: 2,
          fillColor: "#fff",
          fillOpacity: 1
        }
      )
        .bindTooltip("Titik awal hasil geoparsing")
        .addTo(modalState.layer);

      L.polyline(
        [
          [auto.lat, auto.lng],
          [pos.lat, pos.lng]
        ],
        {
          color: "#475569",
          weight: 2,
          dashArray: "5 6"
        }
      ).addTo(modalState.layer);
    }
  }

  modalState.map
    .getContainer()
    .classList.toggle(
      "gm-placing",
      modalState.placing
    );

  const warns = [];

  if (!pos) {
    warns.push(
      "Belum ada titik koordinat. Klik 'Taruh Titik di Peta' lalu klik lokasi pada peta."
    );
  }

  if (r.needs_pin_check) {
    warns.push(
      "Hasil geoparsing butuh pengecekan titik manual oleh Admin."
    );
  }

  if (pos && !inBbox(pos)) {
    warns.push(
      "Titik berada di luar batas perkiraan Jakarta Barat."
    );
  }

  modalGeoMeta.innerHTML = `
    <dl class="modal-kv">

      <dt>Lokasi warga</dt>
      <dd>${escapeHtml(r.lokasi_teks || "-")}</dd>

      ${
        r.geo_matched_name
          ? `
            <dt>Hasil geocoder</dt>
            <dd>${escapeHtml(r.geo_matched_name)}</dd>
          `
          : ""
      }

      ${
        r.geo_confidence != null
          ? `
            <dt>Confidence</dt>
            <dd>${Number(r.geo_confidence).toFixed(2)}</dd>
          `
          : ""
      }

      ${
        geoStatus === "failed" && r.geo_reason
          ? `
            <dt>Penyebab gagal</dt>
            <dd>
              ${escapeHtml(
                GEO_REASON[r.geo_reason] || r.geo_reason
              )}
            </dd>
          `
          : ""
      }

      <dt>Koordinat</dt>

      <dd>
        ${
          pos
            ? `${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}`
            : "-"
        }

        ${
          modalState.draft
            ? " <em>(belum disimpan)</em>"
            : ""
        }
      </dd>

      ${
        moved != null
          ? `
            <dt>Pergeseran</dt>
            <dd>
              ${Math.round(moved)} meter dari titik awal
            </dd>
          `
          : ""
      }

    </dl>

    ${warns
      .map(
        (w) => `
          <div class="geo-warn-box">
            ${escapeHtml(w)}
          </div>
        `
      )
      .join("")}
  `;

  const canReset = !!(
    modalState.draft ||
    (auto && pos && haversineM(auto, pos) > 1)
  );

  modalGeoActions.innerHTML = `
    <button
      type="button"
      class="btn-sm${modalState.placing ? " on" : ""}"
      data-geo-act="place"
    >
      ${
        modalState.placing
          ? "Klik lokasi pada peta..."
          : "Taruh Titik di Peta"
      }
    </button>

    <button
      type="button"
      class="btn-sm"
      data-geo-act="reset"
      ${!canReset ? "disabled" : ""}
    >
      Reset Titik Awal
    </button>

    <button
      type="button"
      class="btn-sm"
      data-geo-act="save"
      ${!pos || modalState.savingGeo ? "disabled" : ""}
    >
      Simpan Posisi
    </button>

    <button
      type="button"
      class="btn-sm success"
      data-geo-act="verify"
      ${!pos || modalState.savingGeo ? "disabled" : ""}
    >
      ${
        geoStatus === "verified"
          ? "Simpan & Tetap Terverifikasi"
          : "Verifikasi Titik (Peta Publik)"
      }
    </button>

  <button
  type="button"
  class="btn-sm"
  data-geo-act="gmaps"
  ${!pos ? "disabled" : ""}
  style="display:inline-flex;align-items:center;gap:6px;"
>
  <span class="material-symbols-outlined"
    style="font-size:18px;">
    open_in_new
  </span>
  Lihat di Google Maps
</button>
  `;
}

/* ========================= MODAL CONTENT ========================= */

function renderModalContent() {
  const r = modalState.report;

  if (!r) return;

  modalTitle.textContent =
    `Laporan #${r.id} — ${r.kategori || "Aduan"}`;

  modalBadges.innerHTML = `
    <span class="status-badge ${badgeClass(r.status)}">
      ${escapeHtml(r.status || "Menunggu")}
    </span>

    <span class="status-badge ${priorityClass(r.prioritas)}">
      ${escapeHtml(r.prioritas || "-")}
    </span>
  `;

  modalInfo.innerHTML = `
    <dl class="modal-kv">

      <dt>Waktu masuk</dt>
      <dd>${escapeHtml(formatDate(r.created_at))}</dd>

      <dt>Nomor HP</dt>
      <dd>${escapeHtml(r.nomor_hp || "-")}</dd>

      <dt>Instansi</dt>
      <dd>${escapeHtml(r.instansi || "-")}</dd>

      <dt>Ringkasan AI</dt>
      <dd>${escapeHtml(r.ringkasan || "-")}</dd>

      <dt>Detail / Alasan</dt>
      <dd>${escapeHtml(r.alasan || "-")}</dd>

      <dt>Saran AI</dt>
      <dd>${escapeHtml(r.saran || "-")}</dd>

      <dt>Petugas aktif</dt>

      <dd>
        ${
          r.petugas_nama
            ? `
              <strong>${escapeHtml(r.petugas_nama)}</strong>
              (${escapeHtml(r.petugas_wilayah || "-")})
            `
            : "Belum ditugaskan"
        }
      </dd>

    </dl>
  `;

  const activePetugas = state.petugas.filter(
    (p) => p.is_active
  );

  const petugasOptions = activePetugas
    .map(
      (p) => `
        <option
          value="${p.id}"
          ${
            Number(r.assigned_to) === Number(p.id)
              ? "selected"
              : ""
          }
        >
          ${escapeHtml(p.nama_lengkap)} —
          ${escapeHtml(p.wilayah_tugas || "Umum")}
          (${p.tugas_aktif} aktif)
        </option>
      `
    )
    .join("");

  const isClosed = [
    "Selesai",
    "Ditolak"
  ].includes(r.status);

  const isWaiting = r.status === "Menunggu";

  if (isClosed) {
    modalActionPanel.innerHTML = `
      <p style="font-size:13px;color:#475569;margin:0 0 8px;">
        Laporan ini sudah berstatus
        <strong>${escapeHtml(r.status)}</strong>.
      </p>

      ${
        r.alasan_tolak
          ? `
            <div
              class="geo-warn-box"
              style="
                background:#fef2f2;
                border-color:#fecaca;
                color:#b91c1c;
              "
            >
              <strong>Alasan Penolakan:</strong>
              ${escapeHtml(r.alasan_tolak)}
            </div>
          `
          : ""
      }

      ${
        r.catatan_admin
          ? `
            <p style="font-size:13px;margin:8px 0 0;">
              <strong>Catatan Admin:</strong>
              ${escapeHtml(r.catatan_admin)}
            </p>
          `
          : ""
      }
    `;
  } else {
    modalActionPanel.innerHTML = `
      <div class="modal-field">
        <label for="mPrioritas">
          Prioritas Penanganan
        </label>

        <select id="mPrioritas">
          <option
            value="Rendah"
            ${
              (r.prioritas || "").toLowerCase() === "rendah"
                ? "selected"
                : ""
            }
          >
            Rendah
          </option>

          <option
            value="Sedang"
            ${
              (r.prioritas || "").toLowerCase() === "sedang"
                ? "selected"
                : ""
            }
          >
            Sedang
          </option>

          <option
            value="Tinggi"
            ${
              (r.prioritas || "").toLowerCase().includes("tinggi")
                ? "selected"
                : ""
            }
          >
            Tinggi
          </option>
        </select>
      </div>

      <div class="modal-field">
        <label for="mPetugas">
          Tugaskan ke Petugas Lapangan
        </label>

        <select id="mPetugas">
          <option value="">
            -- Pilih Petugas Lapangan --
          </option>

          ${petugasOptions}
        </select>
      </div>

      <div class="modal-field">
        <label for="mCatatanAdmin">
          Catatan / Instruksi untuk Petugas
        </label>

        <textarea
          id="mCatatanAdmin"
          placeholder="Contoh: Cek lubang sedalam 20cm di sisi utara jalan..."
        >${escapeHtml(r.catatan_admin || "")}</textarea>
      </div>

      <div class="modal-actions-row">
        ${
          isWaiting
            ? `
              <button
                type="button"
                class="btn-sm primary"
                data-adm-act="approve"
              >
                Validasi &amp; Proses Laporan
              </button>
            `
            : `
              <button
                type="button"
                class="btn-sm primary"
                data-adm-act="assign"
              >
                Simpan / Ganti Petugas
              </button>
            `
        }
      </div>

      ${
        isWaiting
          ? `
            <hr style="
              border:none;
              border-top:1px solid #e2e8f0;
              margin:14px 0 12px;
            " />

            <div class="modal-field">
              <label for="mAlasanTolak">
                Alasan Penolakan
                (jika laporan tidak valid / duplikat)
              </label>

              <input
                id="mAlasanTolak"
                type="text"
                placeholder="Contoh: Laporan duplikat dengan tiket #10"
              />
            </div>

            <button
              type="button"
              class="btn-sm danger"
              data-adm-act="reject"
            >
              Tolak Laporan
            </button>
          `
          : ""
      }
    `;
  }

  const showVerify = !!(
    r.foto_bukti ||
    r.catatan_petugas ||
    r.status === "Menunggu Verifikasi"
  );

  modalVerifyBox.classList.toggle(
    "hidden",
    !showVerify
  );

  if (showVerify) {
    const imgUrl = r.foto_bukti
      ? `${SigapAuth.API_BASE}${r.foto_bukti}`
      : "";

    modalVerifyPanel.innerHTML = `
      ${
        imgUrl
          ? `
            <a
              href="${escapeHtml(imgUrl)}"
              target="_blank"
              rel="noopener"
            >
              <img
                class="proof-img"
                src="${escapeHtml(imgUrl)}"
                alt="Foto bukti perbaikan"
              />
            </a>
          `
          : `
            <p style="font-size:12px;color:#64748b;">
              Belum ada foto bukti terunggah.
            </p>
          `
      }

      <p style="font-size:13px;margin:0 0 10px;">
        <strong>Catatan Lapangan:</strong>

        ${escapeHtml(r.catatan_petugas || "-")}
      </p>

      ${
        r.status === "Menunggu Verifikasi"
          ? `
            <div class="modal-field">
              <label for="mCatatanVerif">
                Catatan Verifikasi Admin
              </label>

              <input
                id="mCatatanVerif"
                type="text"
                placeholder="Opsional: catatan persetujuan atau alasan revisi..."
              />
            </div>

            <div class="modal-actions-row">
              <button
                type="button"
                class="btn-sm success"
                data-adm-act="verify-pass"
              >
                Setujui &amp; Tandai Selesai
              </button>

              <button
                type="button"
                class="btn-sm danger"
                data-adm-act="verify-revise"
              >
                Minta Revisi Lapangan
              </button>
            </div>
          `
          : ""
      }
    `;
  }

  const logs = Array.isArray(r.logs) ? r.logs : [];

  modalLogs.innerHTML = logs.length
    ? logs
        .slice()
        .reverse()
        .map(
          (l) => `
            <li class="log-item">

              <strong>${escapeHtml(l.aksi)}</strong>

              ${
                l.status_sesudah
                  ? ` → <em>${escapeHtml(l.status_sesudah)}</em>`
                  : ""
              }

              <div>${escapeHtml(l.catatan || "")}</div>

              <small>
                ${escapeHtml(l.actor_name || "Sistem")}
                (${escapeHtml(l.actor_role || "system")})
                · ${escapeHtml(formatDate(l.created_at))}
              </small>
            </li>
          `
        )
        .join("")
    : `
      <li class="log-item">
        Belum ada riwayat aktivitas.
      </li>
    `;
}

/* ========================= OPEN MODAL ========================= */

async function openReportModal(id) {
  reportModal.classList.remove("hidden");

  modalMsg.classList.add("hidden");

  modalTitle.textContent =
    `Memuat Laporan #${id}...`;

  modalBadges.innerHTML = "";

  modalInfo.innerHTML = `
    <p style="font-size:13px;color:#64748b;">
      Mengambil detail laporan...
    </p>
  `;

  modalActionPanel.innerHTML = "";
  modalVerifyBox.classList.add("hidden");
  modalLogs.innerHTML = "";

  try {
    if (!state.petugas.length) {
      await loadPetugas();
    }

    const res = await SigapAuth.authFetch(
      `/api/progress/detail/${id}`
    );

    const json = await res.json();

    if (!res.ok) {
      throw new Error(
        json.error || "Gagal memuat detail laporan."
      );
    }

    modalState.report = json.data;
    modalState.draft = null;

    modalState.placing = !modalSavedPos(json.data);

    renderModalContent();

    initModalMap(json.data);

    renderModalGeo();

  } catch (err) {
    setModalMessage(
      err.message || "Gagal memuat detail laporan.",
      "error"
    );
  }
}

/* ========================= SAVE LOCATION ========================= */

async function saveModalLocation(verify) {
  const r = modalState.report;
  const pos = modalCurrentPos(r);

  if (!r || !pos || modalState.savingGeo) {
    return;
  }

  if (
    verify &&
    !inBbox(pos) &&
    !confirm(
      "Titik berada di luar batas perkiraan Jakarta Barat. Tetap verifikasi?"
    )
  ) {
    return;
  }

  modalState.savingGeo = true;

  renderModalGeo();

  try {
    const res = await SigapAuth.authFetch(
      `/api/progress/${r.id}/location`,
      {
        method: "PATCH",

        body: JSON.stringify({
          lat: pos.lat,
          lng: pos.lng,
          verify
        }),
      }
    );

    const json = await res.json();

    if (!res.ok) {
      throw new Error(
        json.error || "Gagal menyimpan lokasi."
      );
    }

    const detailRes = await SigapAuth.authFetch(
      `/api/progress/detail/${r.id}`
    );

    const detailJson = await detailRes.json();

    if (detailRes.ok) {
      modalState.report = detailJson.data;
    }

    modalState.draft = null;
    modalState.placing = false;

    renderModalContent();
    renderModalGeo();

    loadReports(true);

    notifyReportsUpdated();

    setModalMessage(
      verify
        ? `Titik laporan #${r.id} diverifikasi dan tampil di peta publik.`
        : `Posisi titik laporan #${r.id} disimpan.`,
      "success"
    );

  } catch (err) {
    setModalMessage(err.message, "error");

  } finally {
    modalState.savingGeo = false;

    renderModalGeo();
  }
}

/* ========================= GEO ACTIONS ========================= */

modalGeoActions.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-geo-act]");

  if (!btn || btn.disabled) return;

  const r = modalState.report;

  switch (btn.dataset.geoAct) {
    
    case "gmaps": {
  const pos = modalCurrentPos(r);

  if (!pos) return;

  const query = encodeURIComponent(
    `${pos.lat},${pos.lng}`
  );

  const url =
    `https://www.google.com/maps/search/?api=1&query=${query}`;

  window.open(url, "_blank", "noopener,noreferrer");

  break;
}
    case "place":

      modalState.placing = !modalState.placing;

      renderModalGeo();

      break;

    case "reset": {
      const a = modalAutoPos(r);

      modalState.draft = a
        ? {
            lat: a.lat,
            lng: a.lng
          }
        : null;

      modalState.placing = false;

      renderModalGeo();

      if (a && modalState.map) {
        modalState.map.panTo([a.lat, a.lng]);
      }

      break;
    }

    case "save":
      saveModalLocation(false);
      break;

    case "verify":
      saveModalLocation(true);
      break;
  }
});

/* ========================= ADMIN ACTIONS ========================= */

reportModal.addEventListener("click", async (e) => {
  if (e.target === reportModal) {
    closeReportModal();
    return;
  }

  const btn = e.target.closest("[data-adm-act]");

  if (!btn || !modalState.report) return;

  const r = modalState.report;
  const act = btn.dataset.admAct;

  btn.disabled = true;

  try {
    let res;

    if (act === "approve") {
      const assigned_to =
        document.getElementById("mPetugas")?.value ||
        null;

      const prioritas =
        document.getElementById("mPrioritas")?.value ||
        r.prioritas;

      const catatan_admin =
        document.getElementById("mCatatanAdmin")
          ?.value.trim() || "";

      res = await SigapAuth.authFetch(
        `/api/progress/${r.id}/validate`,
        {
          method: "PATCH",

          body: JSON.stringify({
            keputusan: "terima",
            assigned_to,
            prioritas,
            catatan_admin
          }),
        }
      );

    } else if (act === "reject") {
      const alasan_tolak =
        document.getElementById("mAlasanTolak")
          ?.value.trim() || "";

      const catatan_admin =
        document.getElementById("mCatatanAdmin")
          ?.value.trim() || "";

      if (!alasan_tolak) {
        setModalMessage(
          "Isi alasan penolakan terlebih dahulu.",
          "error"
        );

        btn.disabled = false;

        return;
      }

      res = await SigapAuth.authFetch(
        `/api/progress/${r.id}/validate`,
        {
          method: "PATCH",

          body: JSON.stringify({
            keputusan: "tolak",
            alasan_tolak,
            catatan_admin
          }),
        }
      );

    } else if (act === "assign") {
      const assigned_to =
        document.getElementById("mPetugas")?.value ||
        "";

      const catatan_admin =
        document.getElementById("mCatatanAdmin")
          ?.value.trim() || "";

      if (!assigned_to) {
        setModalMessage(
          "Pilih petugas lapangan terlebih dahulu.",
          "error"
        );

        btn.disabled = false;

        return;
      }

      res = await SigapAuth.authFetch(
        `/api/progress/${r.id}/assign`,
        {
          method: "PATCH",

          body: JSON.stringify({
            assigned_to,
            catatan_admin
          }),
        }
      );

    } else if (
      act === "verify-pass" ||
      act === "verify-revise"
    ) {
      const catatan_admin =
        document.getElementById("mCatatanVerif")
          ?.value.trim() || "";

      res = await SigapAuth.authFetch(
        `/api/progress/${r.id}/verify-completion`,
        {
          method: "PATCH",

          body: JSON.stringify({
            disetujui: act === "verify-pass",
            catatan_admin
          }),
        }
      );
    }

    const json = await res.json();

    if (!res.ok) {
      throw new Error(
        json.error || "Gagal memproses aksi."
      );
    }

    modalState.report = json.laporan;

    renderModalContent();

    loadReports(true);
    loadPetugas();

    notifyReportsUpdated();

    setModalMessage(
      `Laporan #${r.id} diperbarui menjadi status "${json.laporan.status}".`,
      "success"
    );

  } catch (err) {
    setModalMessage(err.message, "error");

  } finally {
    btn.disabled = false;
  }
});

modalCloseBtn.addEventListener(
  "click",
  closeReportModal
);

document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !reportModal.classList.contains("hidden")
  ) {
    closeReportModal();
  }
});

/* ========================= EVENT LISTENERS ========================= */

sideNav.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-nav]");

  if (!link) return;

  event.preventDefault();

  setActiveNav(link.dataset.nav);
});

logoutBtn.addEventListener(
  "click",
  () => SigapAuth.logout()
);

searchReportInput.addEventListener("input", (event) => {
  state.filters.search = event.target.value.trim();

  renderReports();
});

filterStatus.addEventListener("change", (event) => {
  state.filters.status = event.target.value;

  renderReports();
});

filterPrioritas.addEventListener("change", (event) => {
  state.filters.prioritas = event.target.value;

  renderReports();
});

reportsBody.addEventListener("click", (event) => {
  const row = event.target.closest(".report-row");

  if (!row) return;

  openReportModal(Number(row.dataset.id));
});

/* ========================= TAMBAH PETUGAS ========================= */

addPetugasForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  petugasFormMsg.className = "form-message info";

  petugasFormMsg.textContent =
    "Menyimpan akun petugas...";

  try {
    const res = await SigapAuth.authFetch(
      "/api/auth/petugas",
      {
        method: "POST",

        body: JSON.stringify({
          nama_lengkap: document
            .getElementById("pNama").value.trim(),

          username: document
            .getElementById("pUsername").value.trim(),

          password: document
            .getElementById("pPassword").value,

          wilayah_tugas: document
            .getElementById("pWilayah").value.trim(),

          no_hp: document
            .getElementById("pHp").value.trim(),
        }),
      }
    );

    const json = await res.json();

    if (!res.ok) {
      throw new Error(
        json.error || "Gagal menambah petugas."
      );
    }

    addPetugasForm.reset();

    petugasFormMsg.className =
      "form-message success";

    petugasFormMsg.textContent =
      `Akun petugas @${json.data.username} berhasil dibuat.`;

    loadPetugas();

  } catch (err) {
    petugasFormMsg.className =
      "form-message error";

    petugasFormMsg.textContent = err.message;
  }
});

/* ========================= TOGGLE PETUGAS ========================= */

petugasBody.addEventListener("click", async (event) => {
  const btn = event.target.closest(
    "[data-toggle-petugas]"
  );

  if (!btn) return;

  const id = btn.dataset.togglePetugas;

  const nextActive =
    btn.dataset.nextActive === "1";

  try {
    const res = await SigapAuth.authFetch(
      `/api/auth/petugas/${id}`,
      {
        method: "PATCH",

        body: JSON.stringify({
          is_active: nextActive
        }),
      }
    );

    const json = await res.json();

    if (!res.ok) {
      throw new Error(
        json.error || "Gagal memperbarui status petugas."
      );
    }

    setStatusMessage(
      `Akun petugas berhasil ${
        nextActive ? "diaktifkan" : "dinonaktifkan"
      }.`,
      "success"
    );

    loadPetugas();

  } catch (err) {
    setStatusMessage(err.message, "error");
  }
});

/* ========================= INITIALIZATION ========================= */

(async function initAdminPage() {
  const user = await SigapAuth.guardPage(["admin"]);

  if (!user) return;

  state.user = user;

  activeUserLabel.textContent =
    `${user.nama_lengkap} (Admin)`;

  dashboardView.classList.remove("hidden");

  syncSidebarIcon();

  setActiveNav("dashboard");

  loadReports();
  loadPetugas();

  window.addEventListener("focus", () => {
    if (SigapAuth.getToken()) {
      loadReports(true);
    }
  });

  // Auto-refresh setiap 10 detik.
  // loadReports() juga menyinkronkan hasil geoparsing
  // ke modal laporan yang sedang terbuka.
  setInterval(() => {
    if (SigapAuth.getToken()) {
      loadReports(true);
    }
  }, 10000);
})();
