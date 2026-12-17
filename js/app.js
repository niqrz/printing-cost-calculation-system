// Configure PDF.js Worker
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

// =========================================================================
// STATE MANAGEMENT & LOCALSTORAGE PERSISTENCE
// =========================================================================
const STORAGE_KEY_ORDERS     = 'printhub_my_orders_v1';
const STORAGE_KEY_RATES      = 'printhub_my_rates_v1';
const STORAGE_KEY_CASH_CODES = 'printhub_my_cash_codes_v1';

let rates = JSON.parse(localStorage.getItem(STORAGE_KEY_RATES)) || {
  bw: 0.20,
  colorLow: 0.50,   // 1% - 14.9% color ink coverage
  colorMed: 0.80,   // 15% - 40% color ink coverage
  colorHigh: 1.20   // > 40% color ink coverage
};
// Migrate older saved rates if missing ink tiers
if (typeof rates.colorLow !== 'number') rates.colorLow = 0.50;
if (typeof rates.colorMed !== 'number') rates.colorMed = 0.80;
if (typeof rates.colorHigh !== 'number') rates.colorHigh = 1.20;

// Pre-seeded demo code + dynamically generated codes by staff
let cashCodes = JSON.parse(localStorage.getItem(STORAGE_KEY_CASH_CODES)) || [
  {
    code: 'CSH-8888',
    amount: 0, // 0 means flexible/any amount for quick testing
    note: 'Demo Counter Code',
    status: 'UNUSED', // UNUSED | USED
    createdAt: '09:00 AM',
    usedByOrder: null
  }
];

const defaultSampleOrders = [
  {
    id: 'PRT-101',
    studentName: 'Nurul Izzah (284109)',
    files: [{ name: 'FYP_Chapter_1_to_3.pdf', pages: 24, copies: 1, colorMode: 'BW', paperSize: 'A4', sides: 'DOUBLE' }],
    totalPages: 24,
    bwPages: 24,
    colorPages: 0,
    amount: 4.80,
    paymentMethod: 'DuitNow QR',
    status: 'COMPLETED', // PRINTING | PRINTED_READY | COMPLETED
    timestamp: '10:15 AM'
  },
  {
    id: 'PRT-102',
    studentName: 'Tan Wei Ming (291044)',
    files: [{ name: 'Marketing_Poster_Final.pdf', pages: 2, copies: 2, colorMode: 'COLOR', paperSize: 'A3', sides: 'SINGLE' }],
    totalPages: 4,
    bwPages: 0,
    colorPages: 4,
    amount: 8.00,
    paymentMethod: 'Bank Transfer',
    status: 'PRINTED_READY',
    timestamp: '11:42 AM'
  },
  {
    id: 'PRT-103',
    studentName: 'Siti Aisyah (287731)',
    files: [
      { name: 'Lab_Report_4.docx', pages: 6, copies: 1, colorMode: 'BW', paperSize: 'A4', sides: 'SINGLE' },
      { name: 'Circuit_Diagram.png', pages: 1, copies: 1, colorMode: 'COLOR', paperSize: 'A4', sides: 'SINGLE' }
    ],
    totalPages: 7,
    bwPages: 6,
    colorPages: 1,
    amount: 2.20,
    paymentMethod: 'DuitNow QR',
    status: 'PRINTING',
    timestamp: '12:30 PM'
  }
];

let orders = JSON.parse(localStorage.getItem(STORAGE_KEY_ORDERS)) || defaultSampleOrders;
let currentFilter = 'ALL';

// Student Session State
let studentSession = {
  step: 1,
  studentName: '',
  studentId: '',
  files: [], // { id, name, sizeLabel, pages, copies, colorMode: 'BW'|'COLOR', paperSize: 'A4'|'A3', sides: 'SINGLE'|'DOUBLE', isAutoDetected }
  paymentMethod: 'QR', // 'QR' | 'BANK'
  activeOrderId: null
};

let qrTimerInterval = null;
let printSimInterval = null;

function saveState() {
  localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders));
  localStorage.setItem(STORAGE_KEY_RATES, JSON.stringify(rates));
  localStorage.setItem(STORAGE_KEY_CASH_CODES, JSON.stringify(cashCodes));
  updateRatePreviews();
  renderStaffDashboard();
}

// =========================================================================
// REAL QR CODE GENERATION & MOBILE DEEP-LINK HANDLING
// =========================================================================
let currentKioskSessionCode = 'KSK-MY-' + Math.floor(1000 + Math.random() * 9000);
let currentKioskScanUrl = '';

function buildKioskScanUrl(sessionCode) {
  const baseUrl = window.location.href.split('?')[0].split('#')[0];
  return `${baseUrl}?kiosk=01&session=${encodeURIComponent(sessionCode)}&scan=1`;
}

function generateKioskQrCode() {
  const container = document.getElementById('kiosk-real-qrcode');
  const labelEl = document.getElementById('kiosk-session-code-label');
  const fileHintEl = document.getElementById('kiosk-local-file-hint');
  if (!container) return;

  currentKioskScanUrl = buildKioskScanUrl(currentKioskSessionCode);
  if (labelEl) {
    labelEl.textContent = `SESSION_ID: ${currentKioskSessionCode}`;
  }

  if (fileHintEl && window.location.protocol === 'file:') {
    fileHintEl.classList.remove('hidden');
  }

  container.innerHTML = '';
  if (window.QRCode) {
    new QRCode(container, {
      text: currentKioskScanUrl,
      width: 180,
      height: 180,
      colorDark: '#0f172a',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }
}

function regenerateKioskQr() {
  currentKioskSessionCode = 'KSK-MY-' + Math.floor(1000 + Math.random() * 9000);
  generateKioskQrCode();
  showToast(`New Kiosk QR generated (${currentKioskSessionCode})`, 'info');
}

function copyKioskScanLink() {
  const tempInput = document.createElement('input');
  tempInput.value = currentKioskScanUrl;
  document.body.appendChild(tempInput);
  tempInput.select();
  document.execCommand('copy');
  document.body.removeChild(tempInput);
  showToast('Mobile upload link copied! Open it on your phone browser.', 'success');
}

function checkIncomingQrScanUrl() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('scan') === '1') {
    const scannedSession = params.get('session') || 'KSK-MOBILE';
    currentKioskSessionCode = scannedSession;
    studentSession.studentName = 'Mobile User';
    studentSession.studentId = scannedSession;
    studentSession.step = 2;

    document.getElementById('display-student-label').textContent = `Mobile Upload (${scannedSession})`;
    document.getElementById('student-step-1').classList.add('hidden');
    document.getElementById('student-step-2-3').classList.remove('hidden');
    document.getElementById('student-step-2-3').classList.add('grid');
    updateStepperUI(2);
    showToast(`Connected via QR Scan (${scannedSession})! Select files from your phone.`, 'success');
  }
}

// =========================================================================
// INITIALIZATION & NAVIGATION
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  updateRatePreviews();
  renderStaffDashboard();
  setupDragAndDrop();
  generateKioskQrCode();
  checkIncomingQrScanUrl();
});

function switchMode(mode) {
  const studentView = document.getElementById('view-student');
  const staffView = document.getElementById('view-staff');
  const tabStudent = document.getElementById('tab-student');
  const tabStaff = document.getElementById('tab-staff');

  if (mode === 'student') {
    studentView.classList.remove('hidden');
    staffView.classList.add('hidden');
    tabStudent.className = 'flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all bg-white text-brand-600 shadow-sm cursor-pointer';
    tabStaff.className = 'flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 cursor-pointer';
  } else {
    studentView.classList.add('hidden');
    staffView.classList.remove('hidden');
    tabStaff.className = 'flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all bg-white text-brand-600 shadow-sm cursor-pointer';
    tabStudent.className = 'flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 cursor-pointer';
    renderStaffDashboard();
  }
  lucide.createIcons();
}

function updateRatePreviews() {
  const bwEl = document.getElementById('rate-preview-bw');
  const lowEl = document.getElementById('rate-preview-color-low');
  const medEl = document.getElementById('rate-preview-color-med');
  const highEl = document.getElementById('rate-preview-color-high');
  if (bwEl) bwEl.textContent = `RM ${rates.bw.toFixed(2)}`;
  if (lowEl) lowEl.textContent = `RM ${rates.colorLow.toFixed(2)}`;
  if (medEl) medEl.textContent = `RM ${rates.colorMed.toFixed(2)}`;
  if (highEl) highEl.textContent = `RM ${rates.colorHigh.toFixed(2)}`;
}

function updateStepperUI(activeStep) {
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById(`stepper-${i}`);
    const circle = el.querySelector('.step-circle');
    if (i < activeStep) {
      el.classList.remove('opacity-50');
      circle.className = 'step-circle w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-emerald-500 text-white shrink-0';
      circle.innerHTML = '✓';
    } else if (i === activeStep) {
      el.classList.remove('opacity-50');
      circle.className = 'step-circle w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-brand-600 text-white shrink-0 ring-4 ring-brand-100';
      circle.textContent = i;
    } else {
      el.classList.add('opacity-50');
      circle.className = 'step-circle w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-slate-200 text-slate-600 shrink-0';
      circle.textContent = i;
    }
  }
}

// =========================================================================
// STEP 1: QR SCAN SESSION ENTRY
// =========================================================================
function startQrSession() {
  const nameInput = document.getElementById('input-student-name').value.trim();
  const idInput = document.getElementById('input-student-id').value.trim();

  studentSession.studentName = nameInput || 'Student Customer';
  studentSession.studentId = idInput;
  studentSession.step = 2;

  const label = idInput ? `${studentSession.studentName} (${idInput})` : studentSession.studentName;
  document.getElementById('display-student-label').textContent = label;

  document.getElementById('student-step-1').classList.add('hidden');
  document.getElementById('student-step-2-3').classList.remove('hidden');
  document.getElementById('student-step-2-3').classList.add('grid');

  updateStepperUI(2);
  showToast('Kiosk QR scanned! You can now upload files from your file manager.', 'success');
  lucide.createIcons();
}

function resetStudentFlow() {
  clearInterval(qrTimerInterval);
  clearInterval(printSimInterval);
  studentSession = {
    step: 1,
    studentName: '',
    studentId: '',
    files: [],
    paymentMethod: 'QR',
    activeOrderId: null
  };
  document.getElementById('file-input').value = '';
  document.getElementById('student-step-1').classList.remove('hidden');
  document.getElementById('student-step-2-3').classList.add('hidden');
  document.getElementById('student-step-2-3').classList.remove('grid');
  document.getElementById('student-step-4').classList.add('hidden');
  document.getElementById('student-step-5').classList.add('hidden');
  renderUploadedFiles();
  updateStepperUI(1);
}

// =========================================================================
// STEP 2 & 3: FILE UPLOAD, PDF PAGE COUNTING & PRINT SETTINGS
// =========================================================================
function setupDragAndDrop() {
  const dropzone = document.getElementById('dropzone');
  ['dragenter', 'dragover'].forEach(evt => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add('border-brand-600', 'bg-brand-50');
    });
  });
  ['dragleave', 'drop'].forEach(evt => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove('border-brand-600', 'bg-brand-50');
    });
  });
  dropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  });
}

function handleFileSelect(event) {
  if (event.target.files && event.target.files.length > 0) {
    processFiles(event.target.files);
    event.target.value = ''; // allow re-selecting same file
  }
}


function classifyInkCoverage(colorPct) {
  if (colorPct < 1.0) return 'BW';
  if (colorPct < 15.0) return 'LOW';
  if (colorPct <= 40.0) return 'MED';
  return 'HIGH';
}

function getTierRate(tier) {
  if (tier === 'LOW') return rates.colorLow;
  if (tier === 'MED') return rates.colorMed;
  if (tier === 'HIGH') return rates.colorHigh;
  return rates.bw;
}

function getTierLabel(tier) {
  if (tier === 'LOW') return 'Light Color';
  if (tier === 'MED') return 'Med Color';
  if (tier === 'HIGH') return 'Heavy Color';
  return 'B&W';
}

function analyzeCanvasInkCoverage(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const totalPixels = width * height;
  if (!totalPixels) return { colorPct: 0, tier: 'BW' };

  let coloredPixels = 0;
  for (let i = 0; i < imgData.length; i += 4) {
    const r = imgData[i];
    const g = imgData[i + 1];
    const b = imgData[i + 2];
    const a = imgData[i + 3];
    if (a < 20) continue;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const spread = max - min;
    if (spread > 22 && max > 40) {
      coloredPixels++;
    }
  }

  const colorPct = parseFloat(((coloredPixels / totalPixels) * 100).toFixed(1));
  return { colorPct, tier: classifyInkCoverage(colorPct) };
}

async function analyzeImageFileInk(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxDim = 220;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(analyzeCanvasInkCoverage(canvas));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ colorPct: 0, tier: 'BW' });
    };
    img.src = url;
  });
}

async function processFiles(fileList) {
  for (const file of fileList) {
    const ext = file.name.split('.').pop().toLowerCase();
    let detectedPages = 1;
    let isAutoDetected = false;
    let pageAnalysis = [];

    if (ext === 'pdf' && window.pdfjsLib) {
      try {
        showToast(`Analyzing ink coverage for ${file.name}...`, 'info');
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        detectedPages = pdf.numPages || 1;
        isAutoDetected = true;

        const maxAnalyze = Math.min(detectedPages, 30);
        for (let p = 1; p <= maxAnalyze; p++) {
          const page = await pdf.getPage(p);
          const viewport = page.getViewport({ scale: 0.35 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          const result = analyzeCanvasInkCoverage(canvas);
          pageAnalysis.push({ page: p, colorPct: result.colorPct, tier: result.tier });
        }
        for (let p = maxAnalyze + 1; p <= detectedPages; p++) {
          pageAnalysis.push({ page: p, colorPct: 0, tier: 'BW' });
        }
      } catch (err) {
        console.warn('PDF parse fallback:', err);
        detectedPages = Math.max(1, Math.round(file.size / 45000));
      }
    } else if (['jpg', 'jpeg', 'png'].includes(ext)) {
      detectedPages = 1;
      isAutoDetected = true;
      const result = await analyzeImageFileInk(file);
      pageAnalysis.push({ page: 1, colorPct: result.colorPct, tier: result.tier });
    } else {
      detectedPages = Math.max(1, Math.ceil(file.size / 18000));
    }

    const hasAnyColor = pageAnalysis.some(p => p.tier !== 'BW');

    studentSession.files.push({
      id: 'file-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      name: file.name,
      sizeLabel: formatBytes(file.size),
      pages: detectedPages,
      copies: 1,
      colorMode: hasAnyColor ? 'AUTO_INK' : 'BW',
      paperSize: 'A4',
      sides: 'SINGLE',
      isAutoDetected,
      pageAnalysis
    });
  }

  updateStepperUI(3);
  renderUploadedFiles();
  showToast(`${fileList.length} file(s) analyzed and added to print queue.`, 'success');
}

function addSampleDocument() {
  const sampleNames = [
    'Assignment_2_Database_Systems.pdf',
    'Lecture_Notes_Week_7.pdf',
    'Group_Project_Slides.pdf'
  ];
  const randomName = sampleNames[studentSession.files.length % sampleNames.length];
  const sampleAnalysis = [
    { page: 1, colorPct: 0.2, tier: 'BW' },
    { page: 2, colorPct: 0.0, tier: 'BW' },
    { page: 3, colorPct: 7.4, tier: 'LOW' },
    { page: 4, colorPct: 0.4, tier: 'BW' },
    { page: 5, colorPct: 24.8, tier: 'MED' },
    { page: 6, colorPct: 11.2, tier: 'LOW' },
    { page: 7, colorPct: 0.1, tier: 'BW' },
    { page: 8, colorPct: 58.6, tier: 'HIGH' }
  ];
  studentSession.files.push({
    id: 'file-' + Date.now(),
    name: randomName,
    sizeLabel: '1.4 MB',
    pages: 8,
    copies: 1,
    colorMode: 'AUTO_INK',
    paperSize: 'A4',
    sides: 'SINGLE',
    isAutoDetected: true,
    pageAnalysis: sampleAnalysis
  });
  updateStepperUI(3);
  renderUploadedFiles();
  showToast(`Added sample file: ${randomName} (4 B&W, 4 Ink-Tiered Color pgs)`, 'info');
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function updateFileConfig(fileId, field, value) {
  const item = studentSession.files.find(f => f.id === fileId);
  if (!item) return;

  if (field === 'pages' || field === 'copies') {
    item[field] = Math.max(1, parseInt(value, 10) || 1);
  } else {
    item[field] = value;
  }
  renderUploadedFiles();
}

function removeFile(fileId) {
  studentSession.files = studentSession.files.filter(f => f.id !== fileId);
  if (studentSession.files.length === 0) updateStepperUI(2);
  renderUploadedFiles();
}

function clearAllFiles() {
  studentSession.files = [];
  updateStepperUI(2);
  renderUploadedFiles();
}

function calculateTotals() {
  let uniquePages = 0;
  let totalPages = 0;
  let bwPages = 0;
  let colorPages = 0;
  let bwCost = 0;
  let colorCost = 0;
  let grandTotal = 0;

  const itemized = studentSession.files.map(file => {
    const docTotalPages = file.pages * file.copies;
    const sizeMultiplier = file.paperSize === 'A3' ? 2 : 1;

    let docBwPages = 0;
    let docColorPages = 0;
    let docBwCost = 0;
    let docColorCost = 0;
    let tierCounts = { BW: 0, LOW: 0, MED: 0, HIGH: 0 };

    if (file.colorMode === 'BW') {
      docBwPages = docTotalPages;
      docBwCost = docTotalPages * rates.bw * sizeMultiplier;
      tierCounts.BW = file.pages;
    } else if (file.pageAnalysis && file.pageAnalysis.length > 0) {
      for (let i = 0; i < file.pages; i++) {
        const analysis = file.pageAnalysis[i] || { tier: 'BW', colorPct: 0 };
        const tier = analysis.tier || 'BW';
        const pageRate = getTierRate(tier) * sizeMultiplier;
        tierCounts[tier] = (tierCounts[tier] || 0) + 1;

        if (tier === 'BW') {
          docBwPages += file.copies;
          docBwCost += pageRate * file.copies;
        } else {
          docColorPages += file.copies;
          docColorCost += pageRate * file.copies;
        }
      }
    } else {
      const fallbackRate = rates.colorLow * sizeMultiplier;
      docColorPages = docTotalPages;
      docColorCost = docTotalPages * fallbackRate;
      tierCounts.LOW = file.pages;
    }

    const subtotal = docBwCost + docColorCost;
    const effectiveRate = docTotalPages > 0 ? subtotal / docTotalPages : rates.bw * sizeMultiplier;

    uniquePages += file.pages;
    totalPages += docTotalPages;
    bwPages += docBwPages;
    colorPages += docColorPages;
    bwCost += docBwCost;
    colorCost += docColorCost;
    grandTotal += subtotal;

    return {
      ...file,
      docTotalPages,
      docBwPages,
      docColorPages,
      tierCounts,
      effectiveRate,
      subtotal
    };
  });

  return { uniquePages, totalPages, bwPages, colorPages, bwCost, colorCost, grandTotal, itemized };
}

function renderUploadedFiles() {
  const wrapper = document.getElementById('uploaded-files-wrapper');
  const container = document.getElementById('file-list-container');
  const countBadge = document.getElementById('file-count-badge');

  const summaryEmpty = document.getElementById('summary-empty');
  const summaryDetails = document.getElementById('summary-details');

  if (studentSession.files.length === 0) {
    wrapper.classList.add('hidden');
    summaryEmpty.classList.remove('hidden');
    summaryDetails.classList.add('hidden');
    return;
  }

  wrapper.classList.remove('hidden');
  summaryEmpty.classList.add('hidden');
  summaryDetails.classList.remove('hidden');
  countBadge.textContent = studentSession.files.length;

  const totals = calculateTotals();

  container.innerHTML = totals.itemized.map(file => `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3.5 transition-all hover:border-slate-300">
      <!-- File Top Row -->
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-xl ${file.colorMode === 'COLOR' ? 'bg-blue-50 text-brand-600' : 'bg-slate-100 text-slate-700'} flex items-center justify-center shrink-0">
            <i data-lucide="file-text" class="w-5 h-5"></i>
          </div>
          <div class="min-w-0">
            <p class="text-sm font-bold text-slate-900 truncate" title="${file.name}">${file.name}</p>
            <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span>${file.sizeLabel}</span>
              <span>•</span>
              <span class="inline-flex items-center gap-1 ${file.isAutoDetected ? 'text-emerald-600 font-medium' : 'text-amber-600'}">
                ${file.isAutoDetected ? '✓ Auto-detected' : 'Estimated pages'}
              </span>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="font-mono font-extrabold text-sm text-slate-900">RM ${file.subtotal.toFixed(2)}</span>
          <button onclick="removeFile('${file.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors" title="Remove file">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- Controls Grid -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
        <!-- Color Mode -->
        <div class="col-span-2 sm:col-span-2">
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Color Mode</label>
          <div class="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button type="button" onclick="updateFileConfig('${file.id}', 'colorMode', 'BW')" class="py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${file.colorMode === 'BW' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              B&W (RM ${rates.bw.toFixed(2)}/pg)
            </button>
            <button type="button" onclick="updateFileConfig('${file.id}', 'colorMode', 'AUTO_INK')" class="py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${file.colorMode !== 'BW' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              Auto Ink Color
            </button>
          </div>
        </div>

        <!-- Pages Count -->
        <div>
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Pages</label>
          <input type="number" min="1" value="${file.pages}" onchange="updateFileConfig('${file.id}', 'pages', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500" />
        </div>

        <!-- Copies -->
        <div>
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Copies</label>
          <input type="number" min="1" max="100" value="${file.copies}" onchange="updateFileConfig('${file.id}', 'copies', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500" />
        </div>

        <!-- Paper Size & Sides -->
        <div class="col-span-2">
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Paper Size</label>
          <select onchange="updateFileConfig('${file.id}', 'paperSize', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500">
            <option value="A4" ${file.paperSize === 'A4' ? 'selected' : ''}>A4 Standard (1x Rate)</option>
            <option value="A3" ${file.paperSize === 'A3' ? 'selected' : ''}>A3 Large (2x Rate)</option>
          </select>
        </div>

        <div class="col-span-2">
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Print Sides</label>
          <select onchange="updateFileConfig('${file.id}', 'sides', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500">
            <option value="SINGLE" ${file.sides === 'SINGLE' ? 'selected' : ''}>Single-Sided</option>
            <option value="DOUBLE" ${file.sides === 'DOUBLE' ? 'selected' : ''}>Double-Sided (Duplex)</option>
          </select>
        </div>
      </div>

      <!-- Per-Page Ink Coverage Breakdown -->
      ${file.colorMode !== 'BW' && file.pageAnalysis && file.pageAnalysis.length > 0 ? `
        <div class="pt-2 border-t border-slate-100 space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span class="font-bold text-slate-600">Ink Coverage Breakdown:</span>
            <span class="text-slate-500 font-medium">
              ${file.tierCounts.BW ? `${file.tierCounts.BW} B&W` : ''}
              ${file.tierCounts.LOW ? ` • <span class="text-sky-600 font-semibold">${file.tierCounts.LOW} Light</span>` : ''}
              ${file.tierCounts.MED ? ` • <span class="text-brand-600 font-semibold">${file.tierCounts.MED} Med</span>` : ''}
              ${file.tierCounts.HIGH ? ` • <span class="text-indigo-600 font-semibold">${file.tierCounts.HIGH} Heavy</span>` : ''}
            </span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${file.pageAnalysis.slice(0, 12).map(p => {
              const badgeStyle = p.tier === 'BW'
                ? 'bg-slate-100 text-slate-700'
                : p.tier === 'LOW'
                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                  : p.tier === 'MED'
                    ? 'bg-blue-50 text-brand-700 border border-blue-200'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200';
              const pRate = getTierRate(p.tier) * (file.paperSize === 'A3' ? 2 : 1);
              return `<span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold ${badgeStyle}" title="Page ${p.page}: ${p.colorPct}% color ink">P${p.page}: ${p.tier === 'BW' ? 'B&W' : `${p.colorPct}%`} (RM${pRate.toFixed(2)})</span>`;
            }).join('')}
            ${file.pageAnalysis.length > 12 ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-500">+${file.pageAnalysis.length - 12} more</span>` : ''}
          </div>
        </div>
      ` : ''}
    </div>
  `).join('');

  // Update Summary Card
  document.getElementById('calc-unique-pages').textContent = `${totals.uniquePages} page${totals.uniquePages > 1 ? 's' : ''}`;
  document.getElementById('calc-total-pages').textContent = `${totals.totalPages} page${totals.totalPages > 1 ? 's' : ''}`;
  document.getElementById('calc-bw-breakdown').textContent = `${totals.bwPages} pgs (RM ${totals.bwCost.toFixed(2)})`;
  document.getElementById('calc-color-breakdown').textContent = `${totals.colorPages} pgs (RM ${totals.colorCost.toFixed(2)})`;
  document.getElementById('calc-grand-total').textContent = `RM ${totals.grandTotal.toFixed(2)}`;

  document.getElementById('calc-itemized-list').innerHTML = totals.itemized.map(item => `
    <div class="flex items-center justify-between text-slate-600">
      <span class="truncate max-w-[65%]">${item.name} (${item.docTotalPages}p • avg RM${item.effectiveRate.toFixed(2)}/p)</span>
      <span class="font-mono font-semibold text-slate-800">RM ${item.subtotal.toFixed(2)}</span>
    </div>
  `).join('');

  lucide.createIcons();
}

// =========================================================================
// STEP 4: PAYMENT METHOD SELECTION (QR CODE, ACCOUNT NUMBER, OR CASH)
// =========================================================================
function proceedToPayment() {
  const totals = calculateTotals();
  if (totals.totalPages <= 0) return;

  document.getElementById('student-step-2-3').classList.add('hidden');
  document.getElementById('student-step-2-3').classList.remove('grid');
  document.getElementById('student-step-4').classList.remove('hidden');

  const formattedTotal = `RM ${totals.grandTotal.toFixed(2)}`;
  const refNum = Math.floor(100 + Math.random() * 900);
  document.getElementById('pay-amount-header').textContent = formattedTotal;
  document.getElementById('qr-exact-amount').textContent = formattedTotal;
  document.getElementById('cash-exact-amount').textContent = formattedTotal;
  document.getElementById('bank-ref-code').textContent = 'PRT-' + refNum;
  document.getElementById('cash-session-ref').textContent = 'REQ-' + refNum;
  document.getElementById('input-cash-tx-code').value = '';
  document.getElementById('cash-code-error').classList.add('hidden');

  const duitnowContainer = document.getElementById('duitnow-real-qrcode');
  if (duitnowContainer && window.QRCode) {
    duitnowContainer.innerHTML = '';
    const qrPayload = `DUITNOW|MERCHANT:COPY_CHILL_SOC|REF:PRT-${refNum}|AMOUNT:MYR_${totals.grandTotal.toFixed(2)}`;
    new QRCode(duitnowContainer, {
      text: qrPayload,
      width: 180,
      height: 180,
      colorDark: '#ED2C67',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  selectPaymentMethod('QR');
  startQrCountdown();
  updateStepperUI(4);
  lucide.createIcons();
}

function backToConfig() {
  clearInterval(qrTimerInterval);
  document.getElementById('student-step-4').classList.add('hidden');
  document.getElementById('student-step-2-3').classList.remove('hidden');
  document.getElementById('student-step-2-3').classList.add('grid');
  updateStepperUI(3);
}

function selectPaymentMethod(method) {
  studentSession.paymentMethod = method;
  const tabQr = document.getElementById('pay-tab-qr');
  const tabBank = document.getElementById('pay-tab-bank');
  const tabCash = document.getElementById('pay-tab-cash');

  const panelQr = document.getElementById('payment-panel-qr');
  const panelBank = document.getElementById('payment-panel-bank');
  const panelCash = document.getElementById('payment-panel-cash');
  const btnOnlineConfirm = document.getElementById('btn-confirm-online-payment');

  // Reset all tabs
  [tabQr, tabBank, tabCash].forEach(tab => {
    tab.className = 'p-4 rounded-2xl border-2 border-slate-200 hover:border-slate-300 bg-white text-left transition-all cursor-pointer';
    const radio = tab.querySelector('span:last-child');
    radio.innerHTML = '';
    radio.className = 'w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center';
  });

  panelQr.classList.add('hidden');
  panelBank.classList.add('hidden');
  panelCash.classList.add('hidden');

  if (method === 'QR') {
    tabQr.className = 'p-4 rounded-2xl border-2 border-duitnow-pink bg-pink-50/40 text-left transition-all cursor-pointer';
    tabQr.querySelector('span:last-child').innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-duitnow-pink"></span>';
    tabQr.querySelector('span:last-child').className = 'w-5 h-5 rounded-full border-2 border-duitnow-pink flex items-center justify-center';
    panelQr.classList.remove('hidden');
    btnOnlineConfirm.classList.remove('hidden');
  } else if (method === 'BANK') {
    tabBank.className = 'p-4 rounded-2xl border-2 border-brand-600 bg-brand-50/40 text-left transition-all cursor-pointer';
    tabBank.querySelector('span:last-child').innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-brand-600"></span>';
    tabBank.querySelector('span:last-child').className = 'w-5 h-5 rounded-full border-2 border-brand-600 flex items-center justify-center';
    panelBank.classList.remove('hidden');
    btnOnlineConfirm.classList.remove('hidden');
  } else if (method === 'CASH') {
    tabCash.className = 'p-4 rounded-2xl border-2 border-amber-500 bg-amber-50/40 text-left transition-all cursor-pointer';
    tabCash.querySelector('span:last-child').innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-amber-500"></span>';
    tabCash.querySelector('span:last-child').className = 'w-5 h-5 rounded-full border-2 border-amber-500 flex items-center justify-center';
    panelCash.classList.remove('hidden');
    btnOnlineConfirm.classList.add('hidden');
  }
}

function verifyCashCodeAndPrint() {
  const inputEl = document.getElementById('input-cash-tx-code');
  const errorEl = document.getElementById('cash-code-error');
  const enteredCode = inputEl.value.trim().toUpperCase();

  if (!enteredCode) {
    errorEl.textContent = 'Please enter the transaction code provided by counter staff.';
    errorEl.classList.remove('hidden');
    return;
  }

  const matched = cashCodes.find(c => c.code === enteredCode);
  if (!matched) {
    errorEl.textContent = 'Invalid transaction code. Please check with counter staff.';
    errorEl.classList.remove('hidden');
    showToast('Invalid cash transaction code.', 'error');
    return;
  }

  if (matched.status === 'USED') {
    errorEl.textContent = `This transaction code (${enteredCode}) has already been used.`;
    errorEl.classList.remove('hidden');
    showToast('Transaction code already redeemed.', 'error');
    return;
  }

  const totals = calculateTotals();
  if (matched.amount > 0 && Math.abs(matched.amount - totals.grandTotal) > 0.01) {
    errorEl.textContent = `Code amount (RM ${matched.amount.toFixed(2)}) does not match total due (RM ${totals.grandTotal.toFixed(2)}).`;
    errorEl.classList.remove('hidden');
    return;
  }

  errorEl.classList.add('hidden');
  confirmPaymentAndStartPrinting(matched.code);
}

function startQrCountdown() {
  clearInterval(qrTimerInterval);
  let secondsLeft = 299;
  const el = document.getElementById('qr-countdown');
  qrTimerInterval = setInterval(() => {
    secondsLeft = Math.max(0, secondsLeft - 1);
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const secs = String(secondsLeft % 60).padStart(2, '0');
    el.textContent = `${mins}:${secs}`;
  }, 1000);
}

function copyAccountNumber() {
  const accNum = '552098124410';
  const tempInput = document.createElement('input');
  tempInput.value = accNum;
  document.body.appendChild(tempInput);
  tempInput.select();
  document.execCommand('copy');
  document.body.removeChild(tempInput);
  showToast('Maybank Account Number (5520 9812 4410) copied!', 'success');
}

// =========================================================================
// STEP 5: PAYMENT CONFIRMATION -> LIVE PRINTING & STAFF DISPATCH
// =========================================================================
function confirmPaymentAndStartPrinting(verifiedCashCode = null) {
  clearInterval(qrTimerInterval);
  const totals = calculateTotals();
  const nextOrderNum = 101 + orders.length;
  const orderId = `PRT-${nextOrderNum}`;
  const studentDisplay = studentSession.studentId
    ? `${studentSession.studentName} (${studentSession.studentId})`
    : studentSession.studentName;

  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  let paymentLabel = 'DuitNow QR';
  if (studentSession.paymentMethod === 'BANK') {
    paymentLabel = 'Bank Transfer';
  } else if (studentSession.paymentMethod === 'CASH') {
    paymentLabel = `Cash (${verifiedCashCode})`;
    const codeObj = cashCodes.find(c => c.code === verifiedCashCode);
    if (codeObj) {
      codeObj.status = 'USED';
      codeObj.usedByOrder = orderId;
    }
  }

  const newOrder = {
    id: orderId,
    studentName: studentDisplay,
    files: studentSession.files.map(f => ({
      name: f.name,
      pages: f.pages,
      copies: f.copies,
      colorMode: f.colorMode,
      paperSize: f.paperSize,
      sides: f.sides
    })),
    totalPages: totals.totalPages,
    bwPages: totals.bwPages,
    colorPages: totals.colorPages,
    amount: parseFloat(totals.grandTotal.toFixed(2)),
    paymentMethod: paymentLabel,
    status: 'PRINTING',
    timestamp: timeStr
  };

  orders.unshift(newOrder);
  studentSession.activeOrderId = orderId;
  saveState();

  // Switch to Step 5 UI
  document.getElementById('student-step-4').classList.add('hidden');
  document.getElementById('student-step-5').classList.remove('hidden');
  updateStepperUI(5);

  document.getElementById('ticket-order-id').textContent = `#${orderId}`;
  document.getElementById('ticket-inline-ref').textContent = `#${orderId}`;
  document.getElementById('ticket-student-name').textContent = studentDisplay;
  document.getElementById('ticket-pages-info').textContent = `${totals.totalPages} pages (${totals.bwPages} B&W, ${totals.colorPages} Color)`;
  document.getElementById('ticket-payment-method').textContent = newOrder.paymentMethod;
  document.getElementById('ticket-paid-amount').textContent = `RM ${totals.grandTotal.toFixed(2)}`;

  showToast(`Payment verified! Order #${orderId} is now printing.`, 'success');
  runPrintingSimulation(orderId, totals.totalPages);
  lucide.createIcons();
}

function runPrintingSimulation(orderId, totalPages) {
  clearInterval(printSimInterval);
  let currentPage = 0;
  const bar = document.getElementById('printing-progress-bar');
  const pctLabel = document.getElementById('printing-progress-percent');
  const statusLabel = document.getElementById('printing-progress-label');
  const banner = document.getElementById('print-status-banner');
  const subtitle = document.getElementById('print-status-subtitle');

  banner.className = 'bg-brand-600 p-6 sm:p-8 text-white transition-colors duration-500';
  bar.className = 'h-full bg-brand-600 rounded-full transition-all duration-300';

  const stepMs = Math.max(350, Math.min(900, Math.floor(4500 / Math.max(1, totalPages))));

  printSimInterval = setInterval(() => {
    currentPage++;
    const pct = Math.min(100, Math.round((currentPage / totalPages) * 100));
    bar.style.width = `${pct}%`;
    pctLabel.textContent = `${pct}%`;
    statusLabel.textContent = `Printing page ${Math.min(currentPage, totalPages)} of ${totalPages}...`;
    subtitle.textContent = `Printer #01 is actively printing your pages...`;

    if (currentPage >= totalPages) {
      clearInterval(printSimInterval);
      statusLabel.textContent = `All ${totalPages} pages printed!`;
      pctLabel.textContent = '100%';
      bar.className = 'h-full bg-emerald-500 rounded-full transition-all duration-300';
      banner.className = 'bg-emerald-600 p-6 sm:p-8 text-white transition-colors duration-500';
      subtitle.textContent = 'Printing complete! Ready for staff verification & pickup.';

      // Automatically advance status from PRINTING -> PRINTED_READY so staff can confirm & hand over
      const orderObj = orders.find(o => o.id === orderId);
      if (orderObj && orderObj.status === 'PRINTING') {
        orderObj.status = 'PRINTED_READY';
        saveState();
      }
    }
  }, stepMs);
}

// =========================================================================
// MODE 2: STAFF MONITORING & SALES DASHBOARD
// =========================================================================
function setOrderFilter(filter) {
  currentFilter = filter;
  ['ALL', 'ACTIVE', 'COMPLETED'].forEach(f => {
    const btn = document.getElementById(`filter-${f}`);
    if (f === filter) {
      btn.className = 'px-3 py-1.5 rounded-lg font-semibold bg-slate-900 text-white cursor-pointer';
    } else {
      btn.className = 'px-3 py-1.5 rounded-lg font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer';
    }
  });
  renderStaffDashboard();
}

function renderStaffDashboard() {
  // Calculate Sales & Operational KPIs
  let totalRevenue = 0;
  let totalPages = 0;
  let totalBw = 0;
  let totalColor = 0;
  let activeCount = 0;
  let completedCount = 0;

  orders.forEach(o => {
    totalRevenue += o.amount;
    totalPages += o.totalPages;
    totalBw += o.bwPages;
    totalColor += o.colorPages;
    if (o.status === 'COMPLETED') {
      completedCount++;
    } else {
      activeCount++;
    }
  });

  document.getElementById('kpi-revenue').textContent = `RM ${totalRevenue.toFixed(2)}`;
  document.getElementById('kpi-total-pages').textContent = totalPages;
  document.getElementById('kpi-pages-split').textContent = `${totalBw} B&W • ${totalColor} Color`;
  document.getElementById('kpi-active-jobs').textContent = activeCount;
  document.getElementById('kpi-completed-jobs').textContent = completedCount;

  const badge = document.getElementById('staff-badge');
  badge.textContent = activeCount;
  badge.classList.toggle('hidden', activeCount === 0);

  // Filter orders
  const filteredOrders = orders.filter(o => {
    if (currentFilter === 'ACTIVE') return o.status !== 'COMPLETED';
    if (currentFilter === 'COMPLETED') return o.status === 'COMPLETED';
    return true;
  });

  const tbody = document.getElementById('staff-orders-tbody');
  if (filteredOrders.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="py-10 text-center text-slate-400 text-sm">
          No print orders match the current filter.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filteredOrders.map(order => {
    const fileSummary = order.files.map(f => `${f.name} (${f.pages * f.copies}p)`).join(', ');
    const colorBadge = order.colorPages > 0 && order.bwPages > 0
      ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">Mixed (${order.bwPages} B&W, ${order.colorPages} Col)</span>`
      : order.colorPages > 0
        ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-brand-700 border border-blue-200">Full Color (${order.colorPages}p)</span>`
        : `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">B&W (${order.bwPages}p)</span>`;

    let statusBadge = '';
    let actionBtn = '';

    if (order.status === 'PRINTING') {
      statusBadge = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-brand-700 border border-blue-200">
          <span class="w-2 h-2 rounded-full bg-brand-600 animate-ping"></span> Printing...
        </span>
      `;
      actionBtn = `
        <button onclick="advanceOrderStatus('${order.id}', 'PRINTED_READY')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs cursor-pointer">
          <i data-lucide="check" class="w-3.5 h-3.5"></i> Confirm Printed
        </button>
      `;
    } else if (order.status === 'PRINTED_READY') {
      statusBadge = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
          <span class="w-2 h-2 rounded-full bg-amber-500"></span> Ready for Pickup
        </span>
      `;
      actionBtn = `
        <button onclick="advanceOrderStatus('${order.id}', 'COMPLETED')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer">
          <i data-lucide="hand-helping" class="w-3.5 h-3.5"></i> Give to Student
        </button>
      `;
    } else {
      statusBadge = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Handed Over
        </span>
      `;
      actionBtn = `<span class="text-xs font-semibold text-slate-400">Verified ✓</span>`;
    }

    return `
      <tr class="hover:bg-slate-50/80 transition-colors">
        <td class="py-3.5 px-4 font-mono font-extrabold text-slate-900">#${order.id}</td>
        <td class="py-3.5 px-4">
          <p class="font-bold text-slate-800">${order.studentName}</p>
          <p class="text-[11px] text-slate-400">${order.timestamp}</p>
        </td>
        <td class="py-3.5 px-4 max-w-[220px]">
          <p class="text-xs font-medium text-slate-700 truncate" title="${fileSummary}">${fileSummary}</p>
          <p class="text-[11px] text-slate-500 font-semibold mt-0.5">Total: ${order.totalPages} pages</p>
        </td>
        <td class="py-3.5 px-4">${colorBadge}</td>
        <td class="py-3.5 px-4 font-mono font-extrabold text-slate-900">RM ${order.amount.toFixed(2)}</td>
        <td class="py-3.5 px-4">
          <span class="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
            <i data-lucide="${order.paymentMethod.includes('QR') ? 'qr-code' : order.paymentMethod.includes('Cash') ? 'banknote' : 'landmark'}" class="w-3.5 h-3.5 ${order.paymentMethod.includes('Cash') ? 'text-amber-500' : 'text-slate-400'}"></i>
            ${order.paymentMethod}
          </span>
        </td>
        <td class="py-3.5 px-4">${statusBadge}</td>
        <td class="py-3.5 px-4 text-right">${actionBtn}</td>
      </tr>
    `;
  }).join('');

  lucide.createIcons();
}

function advanceOrderStatus(orderId, nextStatus) {
  const order = orders.find(o => o.id === orderId);
  if (!order) return;
  order.status = nextStatus;
  saveState();

  if (nextStatus === 'PRINTED_READY') {
    showToast(`Order #${orderId} confirmed printed! Ready to hand to ${order.studentName}.`, 'info');
  } else if (nextStatus === 'COMPLETED') {
    showToast(`Order #${orderId} handed over to student & recorded in sales!`, 'success');
  }
}

// =========================================================================
// PRICING CONFIGURATION MODAL & UTILITIES
// =========================================================================
function openPricingModal() {
  document.getElementById('setting-bw-rate').value = rates.bw.toFixed(2);
  document.getElementById('setting-color-low-rate').value = rates.colorLow.toFixed(2);
  document.getElementById('setting-color-med-rate').value = rates.colorMed.toFixed(2);
  document.getElementById('setting-color-high-rate').value = rates.colorHigh.toFixed(2);
  const modal = document.getElementById('pricing-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closePricingModal() {
  const modal = document.getElementById('pricing-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function savePricingRates() {
  const newBw = parseFloat(document.getElementById('setting-bw-rate').value);
  const newLow = parseFloat(document.getElementById('setting-color-low-rate').value);
  const newMed = parseFloat(document.getElementById('setting-color-med-rate').value);
  const newHigh = parseFloat(document.getElementById('setting-color-high-rate').value);
  if ([newBw, newLow, newMed, newHigh].some(v => isNaN(v) || v <= 0)) {
    showToast('Please enter valid positive rates in RM.', 'error');
    return;
  }
  rates.bw = newBw;
  rates.colorLow = newLow;
  rates.colorMed = newMed;
  rates.colorHigh = newHigh;
  saveState();
  renderUploadedFiles();
  closePricingModal();
  showToast(`Rates updated: B&W RM ${rates.bw.toFixed(2)} | Color RM ${rates.colorLow.toFixed(2)} / ${rates.colorMed.toFixed(2)} / ${rates.colorHigh.toFixed(2)}`, 'success');
}

function resetDemoData() {
  orders = JSON.parse(JSON.stringify(defaultSampleOrders));
  saveState();
  showToast('Demo sales and print queue reset to defaults.', 'info');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');

  const styles = {
    success: 'bg-slate-900 text-white border-emerald-500/50',
    info: 'bg-slate-900 text-white border-brand-500/50',
    error: 'bg-rose-600 text-white border-rose-400'
  };
  const icons = {
    success: 'check-circle-2',
    info: 'info',
    error: 'alert-circle'
  };

  toast.className = `pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-xl text-xs sm:text-sm font-medium transition-all transform translate-y-2 opacity-0 ${styles[type] || styles.info}`;
  toast.innerHTML = `
    <i data-lucide="${icons[type] || 'info'}" class="w-4 h-4 shrink-0 text-emerald-400"></i>
    <span class="flex-1">${message}</span>
  `;
  container.appendChild(toast);
  lucide.createIcons();

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3400);
}
// =========================================================================
// STAFF CASH TRANSACTION CODE GENERATOR
// =========================================================================
function openCashCodeModal() {
  document.getElementById('staff-cash-amount').value = '';
  document.getElementById('staff-cash-note').value = '';
  document.getElementById('generated-code-box').classList.add('hidden');
  renderIssuedCashCodes();
  const modal = document.getElementById('cash-code-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lucide.createIcons();
}

function closeCashCodeModal() {
  const modal = document.getElementById('cash-code-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function generateNewCashCode() {
  const amountVal = parseFloat(document.getElementById('staff-cash-amount').value);
  const noteVal = document.getElementById('staff-cash-note').value.trim();

  if (isNaN(amountVal) || amountVal <= 0) {
    showToast('Please enter the exact cash amount collected in RM.', 'error');
    return;
  }

  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  const newCode = `CSH-${randomDigits}`;
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  cashCodes.unshift({
    code: newCode,
    amount: parseFloat(amountVal.toFixed(2)),
    note: noteVal || 'Counter Cash',
    status: 'UNUSED',
    createdAt: timeStr,
    usedByOrder: null
  });

  saveState();
  renderIssuedCashCodes();

  document.getElementById('display-generated-code').textContent = newCode;
  document.getElementById('generated-code-box').classList.remove('hidden');
  showToast(`Generated Cash Code ${newCode} for RM ${amountVal.toFixed(2)}`, 'success');
  lucide.createIcons();
}

function copyGeneratedCashCode() {
  const codeText = document.getElementById('display-generated-code').textContent;
  const tempInput = document.createElement('input');
  tempInput.value = codeText;
  document.body.appendChild(tempInput);
  tempInput.select();
  document.execCommand('copy');
  document.body.removeChild(tempInput);
  showToast(`Transaction code ${codeText} copied!`, 'success');
}

function renderIssuedCashCodes() {
  const container = document.getElementById('issued-cash-codes-list');
  if (cashCodes.length === 0) {
    container.innerHTML = '<p class="text-slate-400 text-center py-3">No cash codes generated yet.</p>';
    return;
  }

  container.innerHTML = cashCodes.map(item => `
    <div class="flex items-center justify-between p-2.5 rounded-xl border ${item.status === 'UNUSED' ? 'bg-amber-50/50 border-amber-200' : 'bg-slate-50 border-slate-200 opacity-70'}">
      <div>
        <div class="flex items-center gap-2">
          <span class="font-mono font-extrabold text-slate-900">${item.code}</span>
          <span class="font-mono font-bold text-slate-700">${item.amount > 0 ? 'RM ' + item.amount.toFixed(2) : 'Any RM'}</span>
        </div>
        <p class="text-[11px] text-slate-500">${item.note} • ${item.createdAt}</p>
      </div>
      <div>
        ${item.status === 'UNUSED'
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">Active</span>'
          : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">Used (${item.usedByOrder || 'Done'})</span>`
        }
      </div>
    </div>
  `).join('');
}
