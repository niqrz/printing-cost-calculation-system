// Configure PDF.js worker
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// State
let rates = {
  bw: 0.20,
  color: 1.00
};

let uploadedFiles = [];
let selectedPaymentMethod = "qr";
let currentFilter = "all";
let currentActiveOrderId = null;
let qrCountdownInterval = null;

let orders = [
  {
    id: "PRT-101",
    student: "Hafiz Zulkifli (291044)",
    time: "10:15 AM",
    summary: "FYP_Chapter1-3.pdf (A4, Single)",
    bwPages: 24,
    colorPages: 2,
    totalPages: 26,
    paymentMethod: "DuitNow QR",
    totalAmount: 6.80,
    status: "Completed"
  },
  {
    id: "PRT-102",
    student: "Nurul Izzah (293512)",
    time: "10:32 AM",
    summary: "Lab_Report_4.pdf (A4, Double)",
    bwPages: 8,
    colorPages: 4,
    totalPages: 12,
    paymentMethod: "Bank Transfer",
    totalAmount: 5.60,
    status: "Printed - Ready"
  }
];

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  setupDropZone();
  renderStaffDashboard();
});

function switchView(view) {
  document.querySelectorAll(".view-section").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(el => el.classList.remove("active"));
  document.getElementById(`view-${view}`).classList.add("active");
  document.getElementById(`tab-${view}`).classList.add("active");
  if (view === "staff") renderStaffDashboard();
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3000);
}

// ==================== STUDENT FLOW ====================
function completeQrScan() {
  showToast("✅ QR Verified! Connected to Kiosk #01.");
  goToStudentStep(2);
}

function goToStudentStep(stepNum) {
  for (let i = 1; i <= 5; i++) {
    const ind = document.getElementById(`step-ind-${i}`);
    const panel = document.getElementById(`student-step-${i}`);
    ind.classList.remove("active", "done");
    panel.classList.remove("active");
    if (i < stepNum) ind.classList.add("done");
    if (i === stepNum) {
      ind.classList.add("active");
      panel.classList.add("active");
    }
  }

  if (stepNum === 3) renderConfigStep();
  if (stepNum === 4) preparePaymentStep();
}

function setupDropZone() {
  const dropZone = document.getElementById("drop-zone");
  const fileInput = document.getElementById("file-input");

  fileInput.addEventListener("change", e => handleFiles(e.target.files));

  dropZone.addEventListener("dragover", e => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });

  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));

  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    handleFiles(e.dataTransfer.files);
  });
}

async function handleFiles(fileList) {
  for (const file of fileList) {
    let pageCount = 1;
    if (file.type === "application/pdf" && window.pdfjsLib) {
      try {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        pageCount = pdf.numPages;
      } catch (err) {
        pageCount = 1;
      }
    } else if (file.name.endsWith(".txt")) {
      const text = await file.text();
      pageCount = Math.max(1, Math.ceil(text.length / 1800));
    }

    uploadedFiles.push({
      id: Date.now() + Math.random(),
      name: file.name,
      sizeKB: Math.max(1, Math.round(file.size / 1024)),
      pages: pageCount,
      colorMode: "bw",
      paperSize: "A4",
      duplex: "Single-Sided",
      copies: 1
    });
  }
  renderUploadedFiles();
}

function addSampleFile() {
  uploadedFiles.push({
    id: Date.now() + Math.random(),
    name: "Software_Engineering_Assignment.pdf",
    sizeKB: 1420,
    pages: 12,
    colorMode: "bw",
    paperSize: "A4",
    duplex: "Single-Sided",
    copies: 1
  });
  renderUploadedFiles();
  showToast("📄 Sample 12-page PDF loaded.");
}

function renderUploadedFiles() {
  const container = document.getElementById("uploaded-file-preview");
  const nextBtn = document.getElementById("btn-to-step-3");
  nextBtn.disabled = uploadedFiles.length === 0;

  if (uploadedFiles.length === 0) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = uploadedFiles
    .map(
      (f, idx) => `
    <div class="file-item">
      <div class="file-meta">
        <span>📄</span>
        <div>
          <strong>${f.name}</strong>
          <div class="muted">${f.sizeKB} KB</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:0.6rem;">
        <label style="font-size:0.8rem;color:#64748b;">Pages:</label>
        <input type="number" class="page-edit-input" min="1" value="${f.pages}"
          onchange="updateFilePages(${idx}, this.value)" />
        <button class="btn btn-outline btn-xs" onclick="removeFile(${idx})">✕</button>
      </div>
    </div>
  `
    )
    .join("");
}

function updateFilePages(idx, val) {
  uploadedFiles[idx].pages = Math.max(1, parseInt(val, 10) || 1);
}

function removeFile(idx) {
  uploadedFiles.splice(idx, 1);
  renderUploadedFiles();
}

function renderConfigStep() {
  document.getElementById("display-bw-rate").textContent = `RM ${rates.bw.toFixed(2)}`;
  document.getElementById("display-color-rate").textContent = `RM ${rates.color.toFixed(2)}`;

  const container = document.getElementById("config-items-container");
  container.innerHTML = uploadedFiles
    .map(
      (f, idx) => `
    <div class="config-card">
      <div class="config-card-top">
        <span>📄 ${f.name} (${f.pages} pages)</span>
        <span id="item-cost-${idx}" style="color:#2563eb;">RM 0.00</span>
      </div>
      <div class="config-controls">
        <div class="ctrl-group">
          <label>Color Mode</label>
          <select onchange="updateFileConfig(${idx}, 'colorMode', this.value)">
            <option value="bw" ${f.colorMode === "bw" ? "selected" : ""}>Black & White (RM ${rates.bw.toFixed(2)}/pg)</option>
            <option value="color" ${f.colorMode === "color" ? "selected" : ""}>Full Color (RM ${rates.color.toFixed(2)}/pg)</option>
          </select>
        </div>
        <div class="ctrl-group">
          <label>Paper Size</label>
          <select onchange="updateFileConfig(${idx}, 'paperSize', this.value)">
            <option value="A4" ${f.paperSize === "A4" ? "selected" : ""}>A4 Standard</option>
            <option value="A3" ${f.paperSize === "A3" ? "selected" : ""}>A3 Large (2x rate)</option>
          </select>
        </div>
        <div class="ctrl-group">
          <label>Sides</label>
          <select onchange="updateFileConfig(${idx}, 'duplex', this.value)">
            <option value="Single-Sided" ${f.duplex === "Single-Sided" ? "selected" : ""}>Single-Sided</option>
            <option value="Double-Sided" ${f.duplex === "Double-Sided" ? "selected" : ""}>Double-Sided</option>
          </select>
        </div>
        <div class="ctrl-group">
          <label>Copies</label>
          <input type="number" min="1" max="100" value="${f.copies}"
            onchange="updateFileConfig(${idx}, 'copies', this.value)" />
        </div>
      </div>
    </div>
  `
    )
    .join("");

  recalculateTotals();
}

function updateFileConfig(idx, key, val) {
  if (key === "copies") val = Math.max(1, parseInt(val, 10) || 1);
  uploadedFiles[idx][key] = val;
  recalculateTotals();
}

function getCalculationSummary() {
  let basePages = 0;
  let bwSheets = 0;
  let colorSheets = 0;
  let totalAmount = 0;

  uploadedFiles.forEach((f, idx) => {
    basePages += f.pages;
    const sheets = f.pages * f.copies;
    const sizeMultiplier = f.paperSize === "A3" ? 2 : 1;
    const unitRate = (f.colorMode === "color" ? rates.color : rates.bw) * sizeMultiplier;
    const itemTotal = sheets * unitRate;

    if (f.colorMode === "color") colorSheets += sheets;
    else bwSheets += sheets;

    totalAmount += itemTotal;
    const itemCostEl = document.getElementById(`item-cost-${idx}`);
    if (itemCostEl) itemCostEl.textContent = `RM ${itemTotal.toFixed(2)}`;
  });

  return {
    basePages,
    bwSheets,
    colorSheets,
    totalSheets: bwSheets + colorSheets,
    totalAmount
  };
}

function recalculateTotals() {
  const summary = getCalculationSummary();
  document.getElementById("calc-base-pages").textContent = `${summary.basePages} pages`;
  document.getElementById("calc-total-sheets").textContent = `${summary.totalSheets} pages`;
  document.getElementById("calc-breakdown").textContent = `${summary.bwSheets} B&W + ${summary.colorSheets} Color`;
  document.getElementById("calc-total-price").textContent = `RM ${summary.totalAmount.toFixed(2)}`;
}

// ==================== PAYMENT STEP ====================
function preparePaymentStep() {
  const summary = getCalculationSummary();
  const formatted = `RM ${summary.totalAmount.toFixed(2)}`;
  document.getElementById("pay-amount-header").textContent = formatted;
  document.getElementById("qr-exact-amount").textContent = formatted;
  document.getElementById("bank-exact-amount").textContent = formatted;
  document.getElementById("payment-ref-code").textContent = `PRT-${100 + orders.length + 1}`;
  startQrTimer();
}

function selectPaymentMethod(method) {
  selectedPaymentMethod = method;
  document.getElementById("opt-qr").classList.toggle("selected", method === "qr");
  document.getElementById("opt-bank").classList.toggle("selected", method === "bank");
  document.getElementById("pay-panel-qr").classList.toggle("hidden", method !== "qr");
  document.getElementById("pay-panel-bank").classList.toggle("hidden", method !== "bank");
}

function startQrTimer() {
  clearInterval(qrCountdownInterval);
  let seconds = 299;
  qrCountdownInterval = setInterval(() => {
    seconds--;
    if (seconds <= 0) clearInterval(qrCountdownInterval);
    const m = String(Math.floor(seconds / 60)).padStart(2, "0");
    const s = String(seconds % 60).padStart(2, "0");
    const el = document.getElementById("qr-timer");
    if (el) el.textContent = `${m}:${s}`;
  }, 1000);
}

function copyAccountNumber() {
  navigator.clipboard?.writeText("551288904321");
  showToast("📋 Account number copied!");
}

function confirmPaymentAndPrint() {
  clearInterval(qrCountdownInterval);
  const summary = getCalculationSummary();
  const studentInput = document.getElementById("student-name").value.trim();
  const studentName = studentInput || "Walk-in Student";
  const orderId = `PRT-${100 + orders.length + 1}`;
  const payLabel = selectedPaymentMethod === "qr" ? "DuitNow QR" : "Bank Transfer";

  const fileSummary = uploadedFiles
    .map(f => `${f.name} (${f.paperSize}, ${f.copies}x)`)
    .join(", ");

  const newOrder = {
    id: orderId,
    student: studentName,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    summary: fileSummary,
    bwPages: summary.bwSheets,
    colorPages: summary.colorSheets,
    totalPages: summary.totalSheets,
    paymentMethod: payLabel,
    totalAmount: summary.totalAmount,
    status: "Printing"
  };

  orders.unshift(newOrder);
  currentActiveOrderId = orderId;
  renderStaffDashboard();

  // Populate Ticket
  document.getElementById("ticket-order-id").textContent = `#${orderId}`;
  document.getElementById("ticket-student").textContent = studentName;
  document.getElementById("ticket-pages").textContent = `${summary.totalSheets} pages (${summary.bwSheets} B&W, ${summary.colorSheets} Color)`;
  document.getElementById("ticket-payment").textContent = `${payLabel} (PAID)`;
  document.getElementById("ticket-amount").textContent = `RM ${summary.totalAmount.toFixed(2)}`;
  updateTicketStatusBadge("Printing");

  goToStudentStep(5);
  simulatePrintingProgress();
}

function simulatePrintingProgress() {
  const bar = document.getElementById("print-progress-bar");
  const pct = document.getElementById("print-progress-pct");
  const text = document.getElementById("print-progress-text");
  const title = document.getElementById("print-status-title");

  let progress = 0;
  bar.style.width = "0%";
  title.textContent = "Printing Your Pages...";

  const interval = setInterval(() => {
    progress += 20;
    bar.style.width = `${progress}%`;
    pct.textContent = `${progress}%`;

    if (progress === 20) text.textContent = "Spooling pages to Printer #01...";
    if (progress === 60) text.textContent = "Printing sheets...";
    if (progress >= 100) {
      clearInterval(interval);
      text.textContent = "Print job finished! Awaiting staff verification.";
      title.textContent = "Printing Complete — Collect at Counter";
      showToast("✅ Printing finished! Staff notified to verify & hand over.");
    }
  }, 600);
}

function updateTicketStatusBadge(status) {
  const el = document.getElementById("ticket-staff-status");
  if (!el) return;
  el.textContent = status;
  el.className = "status-pill";
  if (status === "Printing") el.classList.add("printing");
  else if (status === "Printed - Ready") el.classList.add("ready");
  else el.classList.add("completed");
}

function resetStudentFlow() {
  uploadedFiles = [];
  renderUploadedFiles();
  document.getElementById("student-name").value = "";
  goToStudentStep(1);
}

// ==================== STAFF DASHBOARD ====================
function renderStaffDashboard() {
  const totalSales = orders.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalBw = orders.reduce((sum, o) => sum + o.bwPages, 0);
  const totalColor = orders.reduce((sum, o) => sum + o.colorPages, 0);
  const activeJobs = orders.filter(o => o.status !== "Completed").length;
  const completedJobs = orders.filter(o => o.status === "Completed").length;

  document.getElementById("kpi-total-sales").textContent = `RM ${totalSales.toFixed(2)}`;
  document.getElementById("kpi-paid-orders").textContent = `${orders.length} paid transactions`;
  document.getElementById("kpi-total-pages").textContent = totalBw + totalColor;
  document.getElementById("kpi-page-split").textContent = `${totalBw} B&W · ${totalColor} Color`;
  document.getElementById("kpi-active-jobs").textContent = activeJobs;
  document.getElementById("kpi-completed-jobs").textContent = completedJobs;
  document.getElementById("badge-active-jobs").textContent = activeJobs;

  const filtered =
    currentFilter === "all" ? orders : orders.filter(o => o.status === currentFilter);

  const tbody = document.getElementById("staff-orders-tbody");
  tbody.innerHTML = filtered
    .map(o => {
      let badgeClass = "printing";
      if (o.status === "Printed - Ready") badgeClass = "ready";
      if (o.status === "Completed") badgeClass = "completed";

      let actionHtml = `<span class="muted">Handed Over ✓</span>`;
      if (o.status === "Printing") {
        actionHtml = `<button class="btn btn-primary btn-sm" onclick="advanceOrderStatus('${o.id}', 'Printed - Ready')">Confirm Printed</button>`;
      } else if (o.status === "Printed - Ready") {
        actionHtml = `<button class="btn btn-success btn-sm" onclick="advanceOrderStatus('${o.id}', 'Completed')">Give to Student</button>`;
      }

      return `
        <tr>
          <td><strong>#${o.id}</strong></td>
          <td>
            <div><strong>${o.student}</strong></div>
            <div class="muted" style="font-size:0.78rem;">${o.time}</div>
          </td>
          <td style="max-width:220px;">${o.summary}</td>
          <td><strong>${o.totalPages}</strong> <span class="muted">(${o.bwPages} B&W / ${o.colorPages} Col)</span></td>
          <td>${o.paymentMethod}</td>
          <td><strong>RM ${o.totalAmount.toFixed(2)}</strong></td>
          <td><span class="status-pill ${badgeClass}">${o.status}</span></td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function advanceOrderStatus(orderId, nextStatus) {
  const order = orders.find(o => o.id === orderId);
  if (!order) return;
  order.status = nextStatus;

  if (orderId === currentActiveOrderId) {
    updateTicketStatusBadge(nextStatus);
  }

  renderStaffDashboard();
  showToast(`Order #${orderId} updated to: ${nextStatus}`);
}

function filterStaffOrders(status, btn) {
  currentFilter = status;
  document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  renderStaffDashboard();
}

// Rate Configuration Modal
function openRateModal() {
  document.getElementById("input-bw-rate").value = rates.bw.toFixed(2);
  document.getElementById("input-color-rate").value = rates.color.toFixed(2);
  document.getElementById("rate-modal").classList.remove("hidden");
}

function closeRateModal() {
  document.getElementById("rate-modal").classList.add("hidden");
}

function saveRates() {
  const bw = parseFloat(document.getElementById("input-bw-rate").value);
  const color = parseFloat(document.getElementById("input-color-rate").value);
  if (bw > 0) rates.bw = bw;
  if (color > 0) rates.color = color;
  closeRateModal();
  if (uploadedFiles.length > 0) renderConfigStep();
  showToast("⚙️ Printing rates updated!");
}
