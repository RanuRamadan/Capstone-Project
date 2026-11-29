(function () {
  "use strict";

  const PT_CENTER = [-6.155, 106.74];

  const state = {
    user: null,
    tasks: [],
    activeNav: "tugas",
    filters: { status: "Semua", search: "" },
    activeTask: null,
    map: null,
    markerLayer: null,
    selectedFile: null,
  };

  const appShell = document.getElementById("appShell");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");
  const sidebarToggleBtn = document.getElementById("sidebarToggleBtn");
  const sidebarToggleIcon = document.getElementById("sidebarToggleIcon");

  const petugasView = document.getElementById("petugasView");
  const petugasIdentity = document.getElementById("petugasIdentity");
  const petugasNav = document.getElementById("petugasNav");
  const navTugasBadge = document.getElementById("navTugasBadge");
  const pageTitle = document.getElementById("pageTitle");
  const logoutBtn = document.getElementById("logoutBtn");

  const pStatTotal = document.getElementById("pStatTotal");
  const pStatBaru = document.getElementById("pStatBaru");
  const pStatProses = document.getElementById("pStatProses");
  const pStatSelesai = document.getElementById("pStatSelesai");

  const tugasSectionTitle = document.getElementById("tugasSectionTitle");
  const tugasSectionSub = document.getElementById("tugasSectionSub");
  const searchTugasInput = document.getElementById("searchTugasInput");
  const filterTugasStatus = document.getElementById("filterTugasStatus");
  const tugasBody = document.getElementById("tugasBody");
  const tugasEmpty = document.getElementById("tugasEmpty");
  const petugasToast = document.getElementById("petugasToast");

  // Modal elements
  const tugasModal = document.getElementById("tugasModal");
  const tModalClose = document.getElementById("tModalClose");
  const tModalTitle = document.getElementById("tModalTitle");
  const tModalBadges = document.getElementById("tModalBadges");
  const tModalMsg = document.getElementById("tModalMsg");
  const tModalInfo = document.getElementById("tModalInfo");
  const tModalGeoInfo = document.getElementById("tModalGeoInfo");
  const tModalActionPanel = document.getElementById("tModalActionPanel");
  const tModalLogs = document.getElementById("tModalLogs");

  let toastTimer;
  let modalMsgTimer;

  function esc(v = "") {
    return String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function isNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function showToast(text, type = "info") {
    petugasToast.textContent = text;
    petugasToast.className = `toast-status ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => petugasToast.classList.add("hidden"), 3200);
  }

  function showModalMsg(text, type = "info") {
    tModalMsg.textContent = text;
    tModalMsg.className = `modal-alert ${type}`;
    clearTimeout(modalMsgTimer);
    modalMsgTimer = setTimeout(() => tModalMsg.classList.add("hidden"), 4500);
  }

  function formatDate(value) {
    const date = new Date(String(value || "").replace(" ", "T"));
    if (Number.isNaN(date.getTime())) return value || "-";
    const now = new Date();
    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();
    const time = date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    if (isToday) return `Hari ini, ${time}`;
    return (
      date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) +
      ` - ${time}`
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
    return map[status] || "badge-diproses";
  }

  function priorityClass(prioritas) {
    const val = (prioritas || "").toLowerCase();
    if (val.includes("tinggi") || val.includes("darurat")) return "badge-prioritas-tinggi";
    if (val.includes("sedang") || val.includes("medium")) return "badge-prioritas-sedang";
    return "badge-prioritas-rendah";
  }

  /* ==================== SIDEBAR TOGGLE ==================== */

  function isMobile() {
    return window.innerWidth <= 900;
  }

  function syncSidebarIcon() {
    if (isMobile()) {
      const open = appShell.classList.contains("sidebar-mobile-open");
      sidebarToggleIcon.textContent = open ? "close" : "menu";
    } else {
      const collapsed = appShell.classList.contains("sidebar-collapsed");
      sidebarToggleIcon.textContent = collapsed ? "menu" : "menu_open";
    }
  }

  function closeMobileSidebar() {
    appShell.classList.remove("sidebar-mobile-open");
    sidebarBackdrop.classList.remove("active");
    syncSidebarIcon();
  }

  function toggleSidebar() {
    if (isMobile()) {
      const willOpen = !appShell.classList.contains("sidebar-mobile-open");
      appShell.classList.toggle("sidebar-mobile-open", willOpen);
      sidebarBackdrop.classList.toggle("active", willOpen);
    } else {
      appShell.classList.toggle("sidebar-collapsed");
      setTimeout(() => {
        if (state.map) state.map.invalidateSize();
      }, 280);
    }
    syncSidebarIcon();
  }

  sidebarToggleBtn.addEventListener("click", toggleSidebar);
  sidebarBackdrop.addEventListener("click", closeMobileSidebar);
  window.addEventListener("resize", () => {
    if (!isMobile()) {
      sidebarBackdrop.classList.remove("active");
      appShell.classList.remove("sidebar-mobile-open");
    }
    syncSidebarIcon();
  });

  /* ==================== NAVIGASI ==================== */

  function syncStatusFilterOptions(isHistory) {
    if (isHistory) {
      filterTugasStatus.innerHTML = `<option value="Selesai">Selesai</option>`;
      filterTugasStatus.value = "Selesai";
      filterTugasStatus.disabled = true;
      state.filters.status = "Selesai";
    } else {
      filterTugasStatus.innerHTML = `
        <option value="Semua">Semua Aktif</option>
        <option value="Ditugaskan">Ditugaskan</option>
        <option value="Diproses">Diproses</option>
        <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
      `;
      filterTugasStatus.value = "Semua";
      filterTugasStatus.disabled = false;
      state.filters.status = "Semua";
    }
  }

  function setActiveNav(nav) {
    state.activeNav = nav;
    petugasNav.querySelectorAll("a[data-nav]").forEach((a) => {
      a.classList.toggle("active", a.dataset.nav === nav);
    });

    if (nav === "riwayat") {
      pageTitle.textContent = "Riwayat Tugas Selesai";
      tugasSectionTitle.textContent = "Riwayat Penanganan Selesai";
      tugasSectionSub.textContent = "Daftar aduan yang sudah selesai diverifikasi oleh Admin.";
      syncStatusFilterOptions(true);
    } else {
      pageTitle.textContent = "Tugas Lapangan";
      tugasSectionTitle.textContent = "Daftar Tugas Penanganan";
      tugasSectionSub.textContent = "Klik tugas untuk melihat lokasi peta, mulai penanganan, atau unggah foto bukti.";
      syncStatusFilterOptions(false);
    }

    renderTasks();
    if (isMobile()) closeMobileSidebar();
  }

  /* ==================== STATISTIK & TABEL ==================== */

  function renderStats() {
    const total = state.tasks.length;
    const baru = state.tasks.filter((t) => t.status === "Ditugaskan").length;
    const proses = state.tasks.filter((t) => ["Diproses", "Menunggu Verifikasi"].includes(t.status)).length;
    const selesai = state.tasks.filter((t) => t.status === "Selesai").length;

    pStatTotal.textContent = total;
    pStatBaru.textContent = baru;
    pStatProses.textContent = proses;
    pStatSelesai.textContent = selesai;

    const activeCount = baru + proses;
    navTugasBadge.textContent = activeCount;
    navTugasBadge.classList.toggle("hidden", activeCount === 0);
  }

  function getFilteredTasks() {
    const q = state.filters.search.toLowerCase();
    return state.tasks.filter((item) => {
      if (state.activeNav === "riwayat") {
        if (item.status !== "Selesai") return false;
      } else {
        if (item.status === "Selesai") return false;
        if (state.filters.status !== "Semua" && item.status !== state.filters.status) {
          return false;
        }
      }

      const searchMatch =
        !q ||
        String(item.id).includes(q) ||
        (item.kategori || "").toLowerCase().includes(q) ||
        (item.ringkasan || "").toLowerCase().includes(q) ||
        (item.lokasi_teks || "").toLowerCase().includes(q);

      return searchMatch;
    });
  }

  function renderTasks() {
    renderStats();
    const list = getFilteredTasks();

    if (!list.length) {
      tugasEmpty.classList.remove("hidden");
      tugasBody.innerHTML = "";
      return;
    }

    tugasEmpty.classList.add("hidden");
    tugasBody.innerHTML = list
      .map((item) => {
        const ringkasan = item.ringkasan || item.alasan || "-";
        const hasCoord = isNum(item.lat) && isNum(item.lng);
        const btnLabel =
          item.status === "Ditugaskan"
            ? "Mulai / Buka"
            : item.status === "Diproses"
            ? "Unggah Bukti"
            : "Lihat Detail";
        const btnCls =
          item.status === "Ditugaskan"
            ? "btn-sm primary"
            : item.status === "Diproses"
            ? "btn-sm success"
            : "btn-sm";

        return `
          <tr class="report-row" data-task-id="${item.id}">
            <td>
              <strong>#${item.id}</strong><br>
              <small style="color:#64748b;">${esc(formatDate(item.created_at))}</small>
            </td>
            <td>
              <strong>${esc(item.kategori || "-")}</strong><br>
              <small style="color:#475569;">${esc(ringkasan.slice(0, 72))}${ringkasan.length > 72 ? "..." : ""}</small>
            </td>
            <td>
              <div>${esc(item.lokasi_teks || item.geo_matched_name || "Lihat detail lokasi")}</div>
              <small style="color:#64748b;">
                ${hasCoord ? `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}` : "Koordinat belum tersedia"}
              </small>
            </td>
            <td><span class="status-badge ${badgeClass(item.status)}">${esc(item.status)}</span></td>
            <td><span class="status-badge ${priorityClass(item.prioritas)}">${esc(item.prioritas || "-")}</span></td>
            <td>
              <button type="button" class="${btnCls}" data-open-task="${item.id}">${btnLabel}</button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  async function loadTasks(silent = false) {
    try {
      const res = await SigapAuth.authFetch("/api/progress/my-tasks");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat daftar tugas.");
      state.tasks = Array.isArray(json.data) ? json.data : [];
      renderTasks();
      if (!silent) showToast("Daftar tugas diperbarui.", "success");
    } catch (err) {
      if (!silent) showToast(err.message, "error");
    }
  }

  /* ==================== MODAL DETAIL & UNGGAH BUKTI ==================== */

  function destroyModalMap() {
    if (state.map) {
      state.map.remove();
      state.map = null;
      state.markerLayer = null;
    }
  }

  function closeModal() {
    tugasModal.classList.add("hidden");
    destroyModalMap();
    state.activeTask = null;
    state.selectedFile = null;
    tModalMsg.classList.add("hidden");
  }

  function initTaskMap(task) {
    destroyModalMap();
    const hasPos = isNum(task.lat) && isNum(task.lng);
    const center = hasPos ? [task.lat, task.lng] : PT_CENTER;

    state.map = L.map("tModalMap").setView(center, hasPos ? 16 : 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(state.map);

    state.markerLayer = L.layerGroup().addTo(state.map);
    if (hasPos) {
      L.marker([task.lat, task.lng])
        .bindPopup(`<strong>#${task.id} · ${esc(task.kategori || "Aduan")}</strong><br>${esc(task.lokasi_teks || "")}`)
        .addTo(state.markerLayer);
    }

    setTimeout(() => {
      if (state.map) state.map.invalidateSize();
    }, 150);
  }

  function renderModalContent() {
    const t = state.activeTask;
    if (!t) return;

    tModalTitle.textContent = `Tugas #${t.id} — ${t.kategori || "Aduan"}`;
    tModalBadges.innerHTML = `
      <span class="status-badge ${badgeClass(t.status)}">${esc(t.status)}</span>
      <span class="status-badge ${priorityClass(t.prioritas)}">${esc(t.prioritas || "-")}</span>
    `;

    tModalInfo.innerHTML = `
      <dl class="modal-kv">
        <dt>Ringkasan</dt><dd>${esc(t.ringkasan || "-")}</dd>
        <dt>Detail / Alasan</dt><dd>${esc(t.alasan || "-")}</dd>
        <dt>No. HP Pelapor</dt><dd>${esc(t.nomor_hp || "-")}</dd>
        <dt>Instruksi Admin</dt><dd>${esc(t.catatan_admin || "Tidak ada catatan khusus.")}</dd>
      </dl>
    `;

    const hasPos = isNum(t.lat) && isNum(t.lng);
    const gmapsUrl = hasPos ? `https://www.google.com/maps?q=${t.lat},${t.lng}` : "";
    tModalGeoInfo.innerHTML = `
      <dl class="modal-kv">
        <dt>Lokasi</dt><dd>${esc(t.lokasi_teks || t.geo_matched_name || "-")}</dd>
        <dt>Koordinat</dt>
        <dd>
          ${hasPos ? `${t.lat.toFixed(6)}, ${t.lng.toFixed(6)}` : "Belum ada titik koordinat"}
          ${gmapsUrl ? ` · <a href="${gmapsUrl}" target="_blank" rel="noopener" style="color:#007EA7;text-decoration:underline;">Buka Google Maps</a>` : ""}
        </dd>
      </dl>
    `;

    const existingProof = t.foto_bukti ? `${SigapAuth.API_BASE}${t.foto_bukti}` : "";

    if (t.status === "Ditugaskan") {
      tModalActionPanel.innerHTML = `
        <p style="font-size:13px;color:#475569;margin-bottom:12px;">
          Klik tombol di bawah untuk menandai bahwa Anda mulai turun dan menangani laporan ini di lapangan.
        </p>
        <button type="button" class="btn-sm primary" data-pt-act="start">Mulai Penanganan</button>
      `;
    } else if (t.status === "Diproses") {
      tModalActionPanel.innerHTML = `
        ${
          existingProof
            ? `<div style="margin-bottom:10px;"><small>Bukti sebelumnya:</small><br><a href="${esc(existingProof)}" target="_blank" rel="noopener"><img class="proof-img" src="${esc(existingProof)}" alt="Bukti penanganan" /></a></div>`
            : ""
        }
        <div class="modal-field">
          <label for="ptCatatan">Catatan Hasil Penanganan *</label>
          <textarea id="ptCatatan" placeholder="Jelaskan tindakan perbaikan yang sudah dilakukan di lokasi...">${esc(t.catatan_petugas || "")}</textarea>
        </div>
        <div class="modal-field">
          <label>Foto Bukti Penanganan * (JPG / PNG / WebP, maks. 5MB)</label>
          <div id="ptDropzone" class="dropzone">
            <span class="material-symbols-outlined">add_a_photo</span>
            <div id="ptDropText">Klik untuk pilih foto bukti penanganan</div>
          </div>
          <input id="ptFotoInput" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
          <img id="ptPreviewImg" class="proof-img hidden" alt="Pratinjau foto bukti" />
        </div>
        <div class="modal-actions-row">
          <button type="button" class="btn-sm success" data-pt-act="complete">Kirim Bukti &amp; Ajukan Verifikasi</button>
        </div>
      `;

      const dropzone = document.getElementById("ptDropzone");
      const fileInput = document.getElementById("ptFotoInput");
      const previewImg = document.getElementById("ptPreviewImg");
      const dropText = document.getElementById("ptDropText");

      dropzone.addEventListener("click", () => fileInput.click());
      fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        state.selectedFile = file;
        dropText.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
        const reader = new FileReader();
        reader.onload = (ev) => {
          previewImg.src = ev.target.result;
          previewImg.classList.remove("hidden");
        };
        reader.readAsDataURL(file);
      });
    } else {
      tModalActionPanel.innerHTML = `
        ${
          existingProof
            ? `<a href="${esc(existingProof)}" target="_blank" rel="noopener"><img class="proof-img" src="${esc(existingProof)}" alt="Foto bukti penanganan" /></a>`
            : ""
        }
        <p style="font-size:13px;margin:0 0 6px;"><strong>Catatan Petugas:</strong> ${esc(t.catatan_petugas || "-")}</p>
        <p style="font-size:12.5px;color:#64748b;margin:0;">
          Status saat ini: <strong>${esc(t.status)}</strong>${t.status === "Menunggu Verifikasi" ? " — menunggu persetujuan Admin." : ""}
        </p>
      `;
    }

    const logs = Array.isArray(t.logs) ? t.logs : [];
    tModalLogs.innerHTML = logs.length
      ? logs
          .slice()
          .reverse()
          .map(
            (l) => `
          <li class="log-item">
            <strong>${esc(l.aksi)}</strong>
            ${l.status_sesudah ? ` → <em>${esc(l.status_sesudah)}</em>` : ""}
            <div>${esc(l.catatan || "")}</div>
            <small>${esc(l.actor_name || "Sistem")} · ${esc(formatDate(l.created_at))}</small>
          </li>`
          )
          .join("")
      : `<li class="log-item">Belum ada riwayat aktivitas.</li>`;
  }

  async function openTaskModal(id) {
    tugasModal.classList.remove("hidden");
    tModalMsg.classList.add("hidden");
    state.selectedFile = null;
    tModalTitle.textContent = `Memuat Tugas #${id}...`;
    tModalBadges.innerHTML = "";
    tModalInfo.innerHTML = `<p style="font-size:13px;color:#64748b;">Mengambil data tugas...</p>`;
    tModalGeoInfo.innerHTML = "";
    tModalActionPanel.innerHTML = "";
    tModalLogs.innerHTML = "";

    try {
      const res = await SigapAuth.authFetch(`/api/progress/detail/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat detail tugas.");

      state.activeTask = json.data;
      renderModalContent();
      initTaskMap(json.data);
    } catch (err) {
      showModalMsg(err.message, "error");
    }
  }

  tModalActionPanel.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-pt-act]");
    if (!btn || !state.activeTask) return;

    const act = btn.dataset.ptAct;
    const taskId = state.activeTask.id;
    btn.disabled = true;

    try {
      if (act === "start") {
        const res = await SigapAuth.authFetch(`/api/progress/${taskId}/start`, {
          method: "PATCH",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Gagal memulai penanganan.");

        state.activeTask = json.laporan;
        renderModalContent();
        initTaskMap(json.laporan);
        await loadTasks(true);
        showModalMsg("Penanganan dimulai. Silakan kerjakan lalu unggah foto bukti.", "success");
      } else if (act === "complete") {
        const catatan = document.getElementById("ptCatatan")?.value.trim() || "";
        if (!catatan) {
          showModalMsg("Isi catatan hasil penanganan terlebih dahulu.", "error");
          btn.disabled = false;
          return;
        }
        if (!state.selectedFile) {
          showModalMsg("Pilih foto bukti penanganan terlebih dahulu.", "error");
          btn.disabled = false;
          return;
        }

        const formData = new FormData();
        formData.append("catatan_petugas", catatan);
        formData.append("foto_bukti", state.selectedFile);

        const res = await SigapAuth.authFetch(`/api/progress/${taskId}/complete`, {
          method: "PATCH",
          body: formData,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Gagal mengunggah bukti penanganan.");

        state.activeTask = json.laporan;
        state.selectedFile = null;
        renderModalContent();
        initTaskMap(json.laporan);
        await loadTasks(true);
        showModalMsg("Bukti berhasil dikirim dan menunggu verifikasi Admin.", "success");
      }
    } catch (err) {
      showModalMsg(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  tModalClose.addEventListener("click", closeModal);
  tugasModal.addEventListener("click", (e) => {
    if (e.target === tugasModal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !tugasModal.classList.contains("hidden")) {
      closeModal();
    }
  });

  /* ==================== EVENT LISTENERS ==================== */

  petugasNav.addEventListener("click", (e) => {
    const link = e.target.closest("a[data-nav]");
    if (!link) return;
    e.preventDefault();
    setActiveNav(link.dataset.nav);
  });

  logoutBtn.addEventListener("click", () => SigapAuth.logout());

  searchTugasInput.addEventListener("input", (e) => {
    state.filters.search = e.target.value.trim();
    renderTasks();
  });

  filterTugasStatus.addEventListener("change", (e) => {
    state.filters.status = e.target.value;
    renderTasks();
  });

  tugasBody.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-task]");
    if (btn) {
      openTaskModal(Number(btn.dataset.openTask));
      return;
    }
    const row = e.target.closest("[data-task-id]");
    if (row) openTaskModal(Number(row.dataset.taskId));
  });

  (async function initPetugasPage() {
    const user = await SigapAuth.guardPage(["petugas"]);
    if (!user) return;

    state.user = user;
    petugasIdentity.textContent = `${user.nama_lengkap} · ${user.wilayah_tugas || "Petugas Lapangan"}`;
    petugasView.classList.remove("hidden");
    syncSidebarIcon();
    setActiveNav("tugas");
    await loadTasks();

    setInterval(() => {
      if (SigapAuth.getToken()) loadTasks(true);
    }, 10000);
  })();
})();