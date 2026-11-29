
/* ==========================================
   SIGAP AI - CONFIGURATION
========================================== */

const API_BASE = window.location.origin;

const chatView = document.getElementById("chatView");
const chatStage = document.getElementById("chatStage");
const chatBody = document.getElementById("chatBody");

const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const newChatBtn = document.getElementById("newChatBtn");

const imageInput = document.getElementById("imageInput");
const previewContainer = document.getElementById("previewContainer");
const previewImage = document.getElementById("previewImage");
const removeImage = document.getElementById("removeImage");

const typing = document.getElementById("typing");

let selectedImage = null;
let previewUrl = null;

let chatHistory = [];

let historyLookupCard = null;
let historyRequest = null;

let isSending = false;
let pendingSubmissions = 0;

let scrollFrame = null;

const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
);


/* ==========================================
   UTILITIES
========================================== */

function escapeHtml(value = "") {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function scrollBottom(smooth = true) {

    if (scrollFrame !== null) {
        cancelAnimationFrame(scrollFrame);
    }

    scrollFrame = requestAnimationFrame(() => {

        chatBody.scrollTo({
            top: chatBody.scrollHeight,

            behavior:
                smooth && !reducedMotion.matches
                    ? "smooth"
                    : "instant"
        });

        scrollFrame = null;

    });

}

function isNearBottom() {

    const remaining =
        chatBody.scrollHeight -
        chatBody.scrollTop -
        chatBody.clientHeight;

    return remaining < 100;

}

function syncControls() {

    sendBtn.disabled = isSending;

    newChatBtn.disabled =
        isSending || pendingSubmissions > 0;

    sendBtn.setAttribute(
        "aria-busy",
        String(isSending)
    );

}


/* ==========================================
   CONVERSATION STATE
========================================== */

function enterConversation() {

    if (!chatView.classList.contains("is-welcome")) {
        return;
    }

    chatView.classList.remove("is-welcome");

    scrollBottom();

}

function restoreWelcome() {

    const messages = chatBody.querySelectorAll(
        ".message:not(.typing):not(.history-lookup)"
    );

    if (
        messages.length === 0 &&
        !isSending &&
        !historyLookupCard
    ) {

        chatView.classList.add("is-welcome");

        chatBody.scrollTop = 0;
        chatStage.scrollTop = 0;

    }

}


/* ==========================================
   SMOOTH LAYOUT TRANSITION
========================================== */

chatStage.addEventListener(
    "transitionend",
    event => {

        if (
            event.target === chatStage &&
            event.propertyName === "grid-template-rows" &&
            !chatView.classList.contains("is-welcome")
        ) {

            scrollBottom();

        }

    }
);


/* ==========================================
   TYPING INDICATOR
========================================== */

function showTyping() {

    chatBody.appendChild(typing);

    typing.classList.remove("hidden");

    scrollBottom();

}

function hideTyping() {

    typing.classList.add("hidden");

}


/* ==========================================
   CREATE MESSAGE
========================================== */

function createMessage(text, type = "ai") {

    enterConversation();

    const wrapper = document.createElement("div");

    wrapper.className =
        `message ${type} message-enter`;

    const bubble = document.createElement("div");

    bubble.className = "bubble";

    bubble.innerHTML = escapeHtml(text)
        .replace(/\n/g, "<br>");

    wrapper.appendChild(bubble);

    chatBody.appendChild(wrapper);

    scrollBottom();

    return wrapper;

}


/* ==========================================
   REPORT ANALYSIS CARD
========================================== */

function createAnalysisCard(data) {

    enterConversation();

    const wrapper = document.createElement("div");

    wrapper.className =
        "message ai message-enter";

    wrapper.innerHTML = `

        <div class="bubble analysis-card">

            <h3>Ringkasan Laporan</h3>

            <hr>

            <p>
                <b>Kategori</b><br>
                ${escapeHtml(data.kategori || "-")}
            </p>

            <p>
                <b>Prioritas</b><br>
                ${escapeHtml(data.prioritas || "-")}
            </p>

            <p>
                <b>Instansi</b><br>
                ${escapeHtml(data.instansi || "-")}
            </p>

            <p>
                <b>Lokasi</b><br>
                ${escapeHtml(data.lokasi || "-")}
            </p>

            <p>
                <b>Ringkasan</b><br>
                ${escapeHtml(data.ringkasan || "-")}
            </p>

            <p>
                <b>Alasan</b><br>
                ${escapeHtml(data.alasan || "-")}
            </p>

            <p>
                <b>Saran</b><br>
                ${escapeHtml(data.saran || "-")}
            </p>

            <button
                class="submit-report"
                type="button"
            >

                <span class="material-symbols-outlined">
                    send
                </span>

                Kirim Laporan

            </button>

        </div>

    `;

    chatBody.appendChild(wrapper);

    scrollBottom();

    const submitBtn = wrapper.querySelector(
        ".submit-report"
    );

    submitBtn.addEventListener("click", async () => {

        if (submitBtn.disabled) return;

        submitBtn.disabled = true;

        pendingSubmissions++;
        syncControls();

        submitBtn.textContent = "Mengirim laporan...";

        try {

            const res = await fetch(
                `${API_BASE}/api/progress`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({

                        nomor_hp: data.nomor_hp || "",

                        kategori: data.kategori,
                        prioritas: data.prioritas,
                        instansi: data.instansi,
                        ringkasan: data.ringkasan,
                        alasan: data.alasan,
                        saran: data.saran,

                        lokasi: data.lokasi || ""

                    })

                }
            );

            const result = await res.json();

            if (!res.ok) {

                throw new Error(
                    result.error ||
                    "Gagal menyimpan laporan."
                );

            }

            submitBtn.classList.add("is-success");

            submitBtn.innerHTML = `

                <span class="material-symbols-outlined">
                    check_circle
                </span>

                Laporan Terkirim

            `;

            createMessage(

                "Terima kasih! Laporan Anda telah diterima. Anda dapat memantau perkembangan laporan melalui menu Riwayat laporan.",

                "ai"

            );

        } catch (err) {

            console.error(err);

            submitBtn.disabled = false;

            submitBtn.innerHTML = `

                <span class="material-symbols-outlined">
                    send
                </span>

                Kirim Laporan

            `;

            createMessage(

                "Laporan belum berhasil dikirim. Silakan coba kembali.",

                "ai"

            );

        } finally {

            pendingSubmissions--;

            syncControls();

            scrollBottom();

        }

    });

}


/* ==========================================
   AUTO RESIZE TEXTAREA
========================================== */

function resizeTextarea() {

    const shouldFollow = isNearBottom();

    messageInput.style.height = "auto";

    const maxHeight = parseFloat(

        window.getComputedStyle(
            messageInput
        ).maxHeight

    ) || 150;

    messageInput.style.height =

        Math.min(
            messageInput.scrollHeight,
            maxHeight
        ) + "px";

    if (shouldFollow) {
        scrollBottom(false);
    }

}

messageInput.addEventListener(
    "input",
    resizeTextarea
);

window.addEventListener(
    "resize",
    resizeTextarea
);


/* ==========================================
   SEND MESSAGE
========================================== */

async function sendMessage() {

    const message = messageInput.value.trim();

    if (isSending) return;

    if (!message) {

        if (selectedImage) {

            createMessage(

                "Mohon sertakan deskripsi laporan dalam bentuk teks.",

                "ai"

            );

        }

        return;

    }


    // Endpoint chatbot masih menggunakan laporan teks.

    if (selectedImage) {

        createMessage(

            "Pengiriman foto belum tersedia. Hapus foto terlebih dahulu untuk melanjutkan laporan teks.",

            "ai"

        );

        return;

    }


    isSending = true;

    syncControls();

    createMessage(message, "user");

    messageInput.value = "";

    resizeTextarea();

    showTyping();


    try {

        const response = await fetch(

            `${API_BASE}/api/chat`,

            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({

                    message,
                    history: chatHistory

                })

            }

        );

        const data = await response.json();

        if (!response.ok) {

            const error = new Error(

                data.error ||
                "Gagal memproses laporan."

            );

            error.status = response.status;

            throw error;

        }


        hideTyping();


        /* SAVE CONVERSATION HISTORY */

        chatHistory.push({

            role: "user",
            text: message

        });

        chatHistory.push({

            role: "model",
            text: data.reply || ""

        });


        /* GENERAL CONVERSATION */

        if (

            data.type === "chat" ||

            data.type === "question" ||

            data.type === "need_more_info"

        ) {

            createMessage(

                data.reply ||
                "Mohon lengkapi informasi laporan Anda.",

                "ai"

            );

            return;

        }


        /* COMPLAINT ANALYSIS */

        if (

            data.type === "complaint" ||

            data.type === "analysis"

        ) {

            if (data.reply) {

                createMessage(
                    data.reply,
                    "ai"
                );

            }

            createAnalysisCard(
                data.data || data
            );

            return;

        }


        /* FALLBACK RESPONSE */

        if (data.kategori) {

            createAnalysisCard(data);

        } else {

            createMessage(

                data.reply ||

                data.message ||

                "Maaf, saya belum memahami laporan Anda.",

                "ai"

            );

        }

    } catch (err) {

        console.error(err);

        hideTyping();

        if (
            err.status === 503 ||
            /\b503\b|UNAVAILABLE|high demand/i.test(
                err.message || ""
            )
        ) {

            createMessage(

                "Layanan SIGAP AI sedang sibuk. Silakan coba kirim pesan kembali beberapa saat lagi.",

                "ai"

            );

        } else if (err.status === 429) {

            createMessage(

                "Batas penggunaan layanan sementara telah tercapai. Silakan coba kembali nanti.",

                "ai"

            );

        } else {

            createMessage(

                "Terjadi kendala saat menghubungkan ke server. Silakan coba kembali.",

                "ai"

            );

        }

        // Kembalikan teks jika pengguna belum mengetik pesan baru.

        if (!messageInput.value.trim()) {

            messageInput.value = message;

            resizeTextarea();

        }

    } finally {

        hideTyping();

        isSending = false;

        syncControls();

        scrollBottom();

    }

}


/* ==========================================
   MESSAGE EVENTS
========================================== */

sendBtn.addEventListener(
    "click",
    sendMessage
);

messageInput.addEventListener(
    "keydown",
    event => {

        const isMobile = window.matchMedia(

            "(max-width: 600px)"

        ).matches;

        if (

            event.key === "Enter" &&

            !event.shiftKey &&

            !event.isComposing &&

            !isMobile

        ) {

            event.preventDefault();

            sendMessage();

        }

    }
);


/* ==========================================
   QUICK ACTIONS
========================================== */

document.querySelectorAll(
    "[data-prompt]"
).forEach(button => {

    button.addEventListener("click", () => {

        messageInput.value =
            button.dataset.prompt;

        resizeTextarea();

        messageInput.focus({
            preventScroll: true
        });

    });

});



/* ==========================================
   IMAGE ATTACHMENT & CAMERA
========================================== */

const attachmentBtn =
    document.getElementById("attachmentBtn");

const attachmentMenu =
    document.getElementById("attachmentMenu");

const galleryBtn =
    document.getElementById("galleryBtn");

const cameraBtn =
    document.getElementById("cameraBtn");

const cameraInput =
    document.getElementById("cameraInput");

const cameraDialog =
    document.getElementById("cameraDialog");

const cameraVideo =
    document.getElementById("cameraVideo");

const closeCameraBtn =
    document.getElementById("closeCameraBtn");

const captureBtn =
    document.getElementById("captureBtn");

const cameraStatus =
    document.getElementById("cameraStatus");

let cameraStream = null;
let cameraSession = 0;


/* ==========================================
   ATTACHMENT MENU
========================================== */

function openAttachmentMenu() {

    attachmentMenu.hidden = false;

    attachmentBtn.classList.add("is-open");

    attachmentBtn.setAttribute(
        "aria-expanded",
        "true"
    );

}

function closeAttachmentMenu() {

    attachmentMenu.hidden = true;

    attachmentBtn.classList.remove("is-open");

    attachmentBtn.setAttribute(
        "aria-expanded",
        "false"
    );

}

attachmentBtn.addEventListener(
    "click",
    event => {

        event.stopPropagation();

        if (attachmentMenu.hidden) {

            openAttachmentMenu();

        } else {

            closeAttachmentMenu();

        }

    }
);


/* CLOSE WHEN CLICKING OUTSIDE */

document.addEventListener(
    "click",
    event => {

        if (
            !event.target.closest(
                ".attachment-wrapper"
            )
        ) {

            closeAttachmentMenu();

        }

    }
);


/* ESCAPE KEY */

document.addEventListener(
    "keydown",
    event => {

        if (
            event.key === "Escape" &&
            !attachmentMenu.hidden
        ) {

            closeAttachmentMenu();

            attachmentBtn.focus();

        }

    }
);


/* ==========================================
   IMAGE PREVIEW
========================================== */

function setSelectedImage(file) {

    if (!file) return;

    if (!file.type.startsWith("image/")) {

        alert(
            "Silakan pilih file gambar."
        );

        return;

    }

    const maxSize =
        10 * 1024 * 1024;

    if (file.size > maxSize) {

        alert(
            "Ukuran foto maksimal 10 MB."
        );

        return;

    }


    /* REMOVE PREVIOUS PREVIEW */

    if (previewUrl) {

        URL.revokeObjectURL(
            previewUrl
        );

    }


    /* STORE SELECTED IMAGE */

    selectedImage = file;

    previewUrl =
        URL.createObjectURL(file);

    previewImage.src =
        previewUrl;

    previewContainer.classList.remove(
        "hidden"
    );

    closeAttachmentMenu();

    scrollBottom();

}


/* ==========================================
   GALLERY
========================================== */

galleryBtn.addEventListener(
    "click",
    () => {

        closeAttachmentMenu();

        imageInput.click();

    }
);

imageInput.addEventListener(
    "change",
    event => {

        const file =
            event.target.files[0];

        if (file) {

            setSelectedImage(file);

        }

        event.target.value = "";

    }
);


/* ==========================================
   NATIVE MOBILE CAMERA
========================================== */

cameraInput.addEventListener(
    "change",
    event => {

        const file =
            event.target.files[0];

        if (file) {

            setSelectedImage(file);

        }

        event.target.value = "";

    }
);


/* ==========================================
   OPEN CAMERA
========================================== */

async function openCamera() {

    closeAttachmentMenu();

    const isMobile =
        /Android|iPhone|iPad|iPod/i.test(
            navigator.userAgent
        ) ||

        (
            navigator.platform === "MacIntel" &&
            navigator.maxTouchPoints > 1
        );


    /* USE NATIVE CAMERA ON SMARTPHONE */

    if (isMobile) {

        cameraInput.click();

        return;

    }


    /* CHECK DESKTOP CAMERA SUPPORT */

    if (
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
    ) {

        alert(
            "Kamera membutuhkan HTTPS atau localhost dan browser yang mendukung akses kamera."
        );

        return;

    }


    /* OPEN CAMERA DIALOG */

    const session = ++cameraSession;

    cameraStatus.textContent =
        "Membuka kamera...";

    captureBtn.disabled = true;

    if (!cameraDialog.open) {

        cameraDialog.showModal();

    }


    try {

        const stream =
            await navigator.mediaDevices.getUserMedia({

                video: {
                    facingMode: {
                        ideal: "environment"
                    },

                    width: {
                        ideal: 1280
                    },

                    height: {
                        ideal: 720
                    }
                },

                audio: false

            });


        /* PREVENT CAMERA RUNNING AFTER CLOSE */

        if (
            session !== cameraSession ||
            !cameraDialog.open
        ) {

            stream.getTracks().forEach(
                track => track.stop()
            );

            return;

        }

        cameraStream = stream;

        cameraVideo.srcObject =
            cameraStream;

        await cameraVideo.play();

        if (
            session !== cameraSession ||
            !cameraDialog.open
        ) {

            return;

        }

        cameraStatus.textContent =
            "Posisikan objek laporan di dalam kamera.";

        captureBtn.disabled = false;

    } catch (error) {

        if (session !== cameraSession) {

            return;

        }

        console.error(
            "Camera error:",
            error
        );

        stopCamera();

        cameraStatus.textContent =
            "Kamera tidak dapat dibuka. Periksa izin kamera pada browser.";

        captureBtn.disabled = true;

    }

}

cameraBtn.addEventListener(
    "click",
    openCamera
);


/* ==========================================
   CAPTURE PHOTO
========================================== */

captureBtn.addEventListener(
    "click",
    () => {

        if (
            !cameraStream ||
            !cameraVideo.videoWidth
        ) {

            return;

        }

        captureBtn.disabled = true;

        const session = cameraSession;

        const canvas =
            document.createElement("canvas");

        canvas.width =
            cameraVideo.videoWidth;

        canvas.height =
            cameraVideo.videoHeight;

        const context =
            canvas.getContext("2d");

        context.drawImage(

            cameraVideo,

            0,

            0,

            canvas.width,

            canvas.height

        );

        canvas.toBlob(

            blob => {

                if (
                    session !== cameraSession ||
                    !cameraDialog.open
                ) {

                    return;

                }

                if (!blob) {

                    captureBtn.disabled = false;

                    cameraStatus.textContent =
                        "Foto gagal diambil. Silakan coba kembali.";

                    return;

                }

                const file = new File(

                    [blob],

                    `sigap-photo-${Date.now()}.jpg`,

                    {
                        type: "image/jpeg"
                    }

                );

                setSelectedImage(file);

                closeCamera();

            },

            "image/jpeg",

            0.85

        );

    }
);


/* ==========================================
   STOP CAMERA
========================================== */

function stopCamera() {

    cameraSession++;

    if (cameraStream) {

        cameraStream.getTracks().forEach(

            track => track.stop()

        );

        cameraStream = null;

    }

    cameraVideo.srcObject = null;

    captureBtn.disabled = true;

}

function closeCamera() {

    stopCamera();

    if (cameraDialog.open) {

        cameraDialog.close();

    }

}

closeCameraBtn.addEventListener(
    "click",
    closeCamera
);


/* CLOSE USING ESCAPE */

cameraDialog.addEventListener(
    "cancel",
    event => {

        event.preventDefault();

        closeCamera();

    }
);

cameraDialog.addEventListener(
    "close",
    stopCamera
);

window.addEventListener(
    "pagehide",
    stopCamera
);


/* ==========================================
   REMOVE SELECTED IMAGE
========================================== */

function clearSelectedImage() {

    selectedImage = null;

    imageInput.value = "";

    cameraInput.value = "";

    previewContainer.classList.add(
        "hidden"
    );

    previewImage.removeAttribute(
        "src"
    );

    if (previewUrl) {

        URL.revokeObjectURL(
            previewUrl
        );

        previewUrl = null;

    }

    closeAttachmentMenu();

    closeCamera();

}

removeImage.addEventListener(

    "click",

    clearSelectedImage

);



/* ==========================================
   DATE FORMATTING
========================================== */

function formatTanggal(isoString) {

    const date = new Date(

        String(isoString || "")
            .replace(" ", "T")

    );

    if (isNaN(date.getTime())) {

        return isoString || "-";

    }

    return date.toLocaleDateString(
        "id-ID",
        {

            day: "numeric",
            month: "short",
            year: "numeric",

            hour: "2-digit",
            minute: "2-digit"

        }
    );

}


/* ==========================================
   REPORT STATUS
========================================== */

function statusClass(status) {

    const map = {

        "Menunggu":
            "badge-status-menunggu",

        "Tervalidasi":
            "badge-status-diproses",

        "Ditugaskan":
            "badge-status-diproses",

        "Diproses":
            "badge-status-diproses",

        "Menunggu Verifikasi":
            "badge-status-menunggu",

        "Selesai":
            "badge-status-selesai",

        "Ditolak":
            "badge-prioritas-tinggi"

    };

    return map[status] ||
        "badge-status-menunggu";

}

function prioritasClass(prioritas) {

    const value = String(

        prioritas || ""

    ).toLowerCase();

    if (

        value.includes("tinggi") ||

        value.includes("urgent") ||

        value.includes("darurat")

    ) {

        return "badge-prioritas-tinggi";

    }

    if (

        value.includes("sedang") ||

        value.includes("medium")

    ) {

        return "badge-prioritas-sedang";

    }

    return "badge-prioritas-rendah";

}


/* ==========================================
   RENDER REPORT HISTORY
========================================== */

function renderList(laporanList, card) {

    if (!card || !card.isConnected) return;

    const resultsContainer =
        card.querySelector(".history-results");

    if (

        !Array.isArray(laporanList) ||

        laporanList.length === 0

    ) {

        resultsContainer.innerHTML = `

            <div class="history-empty">

                <span class="material-symbols-outlined">
                    inbox
                </span>

                <p>
                    Belum ada laporan yang tercatat
                    untuk nomor HP ini.
                </p>

            </div>

        `;

        scrollBottom();

        return;

    }

    const cards = laporanList.map(
        (item, index) => `

            <div
                class="laporan-card"
                style="animation-delay:${Math.min(index, 6) * 45}ms"
            >

                <div class="laporan-card-top">

                    <div class="laporan-kategori">

                        ${escapeHtml(
                            item.kategori ||
                            "Tanpa kategori"
                        )}

                    </div>

                    <div class="laporan-tanggal">

                        ${escapeHtml(
                            formatTanggal(
                                item.created_at
                            )
                        )}

                    </div>

                </div>

                <div class="laporan-ringkasan">

                    ${escapeHtml(
                        item.ringkasan || "-"
                    )}

                </div>

                <div class="badge-row">

                    <span class="badge ${
                        statusClass(item.status)
                    }">

                        ${escapeHtml(
                            item.status || "Menunggu"
                        )}

                    </span>

                    <span class="badge ${
                        prioritasClass(item.prioritas)
                    }">

                        Prioritas ${escapeHtml(
                            item.prioritas || "-"
                        )}

                    </span>

                </div>

            </div>

        `
    ).join("");

    resultsContainer.innerHTML = `

        <div class="laporan-list">

            ${cards}

        </div>

    `;

    scrollBottom();

}


/* ==========================================
   HISTORY MESSAGE
========================================== */

function renderHistoryMessage(

    text,

    type = "info",

    card = historyLookupCard

) {

    if (!card || !card.isConnected) return;

    card.querySelector(
        ".history-results"
    ).innerHTML = `

        <p class="history-message ${type}">

            ${escapeHtml(text)}

        </p>

    `;

    scrollBottom();

}


/* ==========================================
   FETCH REPORT HISTORY
========================================== */

async function cekRiwayat() {

    const card = historyLookupCard;

    if (!card) return;

    const nomorHpInput = card.querySelector(
        ".history-phone"
    );

    const cekBtn = card.querySelector(
        ".history-submit"
    );

    const nomorHp =
        nomorHpInput.value.trim();

    if (!nomorHp) {

        renderHistoryMessage(

            "Masukkan nomor HP terlebih dahulu.",

            "error",

            card

        );

        nomorHpInput.focus();

        return;

    }


    if (historyRequest) {

        historyRequest.abort();

    }


    const controller = new AbortController();

    historyRequest = controller;

    cekBtn.disabled = true;

    renderHistoryMessage(

        "Memuat riwayat laporan...",

        "info",

        card

    );


    try {

        const response = await fetch(

            `${API_BASE}/api/progress/${encodeURIComponent(nomorHp)}`,

            {
                signal: controller.signal
            }

        );

        const result = await response.json();

        if (!response.ok) {

            throw new Error(

                result.error ||
                "Gagal mengambil data."

            );

        }

        if (
            historyRequest !== controller ||
            !card.isConnected
        ) {

            return;

        }

        renderList(

            Array.isArray(result)
                ? result
                : result.data || [],

            card

        );

    } catch (err) {

        if (
            err.name === "AbortError" ||
            historyRequest !== controller
        ) {

            return;

        }

        console.error(err);

        renderHistoryMessage(

            "Riwayat laporan belum berhasil dimuat. Silakan coba kembali.",

            "error",

            card

        );

    } finally {

        if (historyRequest === controller) {

            historyRequest = null;

            if (card.isConnected) {

                cekBtn.disabled = false;

            }

        }

    }

}


/* ==========================================
   CLOSE REPORT HISTORY
========================================== */

function closeHistoryLookup() {

    if (!historyLookupCard) return;

    if (historyRequest) {

        historyRequest.abort();

        historyRequest = null;

    }

    historyLookupCard.remove();

    historyLookupCard = null;

    restoreWelcome();

    const historyButton =
        document.querySelector(
            "[data-action='history']"
        );

    if (historyButton) {

        historyButton.focus({
            preventScroll: true
        });

    }

}


/* ==========================================
   OPEN REPORT HISTORY
========================================== */

function openHistoryLookup() {

    enterConversation();

    if (historyLookupCard) {

        historyLookupCard.scrollIntoView({

            behavior: reducedMotion.matches
                ? "auto"
                : "smooth",

            block: "nearest"

        });

        return;

    }

    historyLookupCard =
        document.createElement("div");

    historyLookupCard.className =

        "message ai history-lookup message-enter";

    historyLookupCard.innerHTML = `

        <div class="bubble history-lookup-bubble">

            <button
                type="button"
                class="history-close"
                aria-label="Tutup riwayat laporan"
                title="Tutup riwayat"
            >

                <span class="material-symbols-outlined">
                    close
                </span>

            </button>


            <div class="history-lookup-heading">

                <span class="material-symbols-outlined">
                    history
                </span>

                <div>

                    <h3>Riwayat laporan</h3>

                    <p>
                        Masukkan nomor HP yang digunakan
                        saat membuat laporan.
                    </p>

                </div>

            </div>


            <form class="history-search">

                <label
                    class="sr-only"
                    for="historyPhoneInput"
                >

                    Nomor HP pelapor

                </label>

                <input
                    class="history-phone"
                    id="historyPhoneInput"
                    type="tel"
                    placeholder="Contoh: 081234567890"
                    autocomplete="tel"
                >

                <button
                    class="history-submit"
                    type="submit"
                >

                    <span class="material-symbols-outlined">
                        search
                    </span>

                    Cari laporan

                </button>

            </form>


            <div
                class="history-results"
                aria-live="polite"
            >

                <p class="history-message">

                    Riwayat laporan Anda akan
                    muncul di sini.

                </p>

            </div>

        </div>

    `;

    chatBody.appendChild(
        historyLookupCard
    );


    /* SEARCH EVENT */

    historyLookupCard.querySelector(

        ".history-search"

    ).addEventListener(
        "submit",
        event => {

            event.preventDefault();

            cekRiwayat();

        }
    );


    /* CLOSE EVENT */

    historyLookupCard.querySelector(

        ".history-close"

    ).addEventListener(

        "click",

        closeHistoryLookup

    );


    /* KEYBOARD ACCESSIBILITY */

    historyLookupCard.addEventListener(
        "keydown",
        event => {

            if (event.key === "Escape") {

                closeHistoryLookup();

            }

        }
    );

    scrollBottom();

}


/* ==========================================
   HISTORY BUTTON EVENTS
========================================== */

document.querySelectorAll(

    "[data-action='history']"

).forEach(button => {

    button.addEventListener(

        "click",

        openHistoryLookup

    );

});


/* ==========================================
   NEW CHAT
========================================== */

function startNewChat() {

    if (
        isSending ||
        pendingSubmissions > 0
    ) {

        return;

    }

    const hasConversation =
        chatBody.querySelector(
            ".message:not(.typing)"
        );

    const hasDraft =
        messageInput.value.trim() ||
        selectedImage;

    if (hasConversation || hasDraft) {

        const confirmed = window.confirm(

            "Mulai percakapan baru? Percakapan dan draf saat ini akan dihapus. Laporan yang sudah dikirim tetap tersimpan."

        );

        if (!confirmed) return;

    }


    /* ABORT ACTIVE HISTORY REQUEST */

    if (historyRequest) {

        historyRequest.abort();

        historyRequest = null;

    }

    historyLookupCard = null;


    /* CLEAR LOCAL CONVERSATION */

    chatHistory = [];

    chatBody.querySelectorAll(

        ".message:not(.typing)"

    ).forEach(message => {

        message.remove();

    });

    hideTyping();


    /* RESET COMPOSER */

    messageInput.value = "";

    clearSelectedImage();

    chatView.classList.add(
        "is-welcome"
    );

    chatBody.scrollTop = 0;

    chatStage.scrollTop = 0;

    resizeTextarea();

    syncControls();

    messageInput.focus({
        preventScroll: true
    });

}

newChatBtn.addEventListener(

    "click",

    startNewChat

);


/* ==========================================
   INITIALIZATION
========================================== */

function initChat() {

    resizeTextarea();

    syncControls();

}

initChat();
