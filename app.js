/**
 * ============================================================================
 * What to Eat（今天吃什麼）— 前端核心邏輯 (app.js)
 * ============================================================================
 * - 架構：原生 ES Module + Firebase Web SDK v10.12.2（Firestore + Auth + App Check）
 * - 模式 A 權限：
 *     * 公開唯讀：免登入即可瀏覽口袋餐廳、看菜單價格、玩轉盤＆拉霸抽籤。
 *     * 站主寫入：點選「站主登入」（Google 登入）後可新增／編輯／刪除餐廳與種類，
 *       實際寫入安全性由 Cloud Firestore Security Rules 強制驗證單一擁有者。
 * - 資安合規（OWASP Top 10 & 隱私預設）：
 *     * 零訪客追蹤、零第三方字型 CDN、零非必要 Cookie / localStorage
 *     * 所有動態內容均經 escapeHtml 編碼，杜絕 XSS
 *     * 所有外部連結（Google Maps）皆經 http/https 協定白名單驗證並附 noopener noreferrer
 */

import {
  firebaseConfig,
  APP_CHECK_PROVIDER,
  RECAPTCHA_SITE_KEY,
  COLLECTIONS,
  isFirebaseConfigured,
  isAppCheckConfigured,
} from "./firebase-config.js";

const FIREBASE_SDK_VERSION = "10.12.2";
const FIREBASE_CDN_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;

// ============================================================================
// 1. 常數、價格分類與預設範例資料
// ============================================================================
const PRICE_TIERS = {
  under150: {
    id: "under150",
    label: "$150 以下",
    shortLabel: "$150以下",
    badgeClass: "badge-price-under150",
  },
  "150to300": {
    id: "150to300",
    label: "$150 – $300",
    shortLabel: "$150–300",
    badgeClass: "badge-price-150to300",
  },
};

const DEFAULT_CATEGORIES = [
  "台式小吃",
  "便當快餐",
  "麵食水餃",
  "日式料理",
  "韓式料理",
  "鍋物小火鍋",
  "早午餐輕食",
  "義式西餐",
  "速食炸物",
  "飲料甜點",
];

// 溫暖明亮的轉盤扇形配色（高對比、淺色系耐看）
const WHEEL_PALETTE = [
  "#FFCCB3",
  "#FFE3A3",
  "#C7E9D5",
  "#CBE3FA",
  "#F9D1D9",
  "#E5D4F7",
  "#FDE0B6",
  "#CFECE8",
  "#FFD8C2",
  "#DCE8B6",
];

const DEMO_RESTAURANTS = [
  {
    id: "demo-1",
    name: "阿明招牌排骨便當",
    category: "便當快餐",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E6%8E%92%E9%AA%A8%E4%BE%BF%E7%95%B6",
    menuItems: [
      { item: "古早味炸排骨飯", price: "115" },
      { item: "香酥雞腿飯", price: "125" },
      { item: "控肉飯（附三配菜）", price: "105" },
    ],
    note: "內用免費附例湯與無糖紅茶，中午 12 點容易排隊。",
  },
  {
    id: "demo-2",
    name: "巷口老張牛肉麵",
    category: "麵食水餃",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%89%9B%E8%82%89%E9%BA%B5",
    menuItems: [
      { item: "紅燒半筋半肉麵", price: "210" },
      { item: "清燉牛肉麵", price: "180" },
      { item: "高麗菜鮮肉水餃（10 顆）", price: "85" },
      { item: "綜合滷味拼盤", price: "90" },
    ],
    note: "免費加湯加酸菜，麵條可選寬麵或拉麵。",
  },
  {
    id: "demo-3",
    name: "金黃滷肉飯小吃攤",
    category: "台式小吃",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E6%BB%B7%E8%82%89%E9%A3%AF",
    menuItems: [
      { item: "招牌滷肉飯（大）", price: "50" },
      { item: "蒜泥白肉", price: "65" },
      { item: "燙青菜", price: "40" },
      { item: "貢丸蛋花湯", price: "45" },
    ],
    note: "百元出頭就能吃超飽，出餐速度快。",
  },
  {
    id: "demo-4",
    name: "匠心豚骨拉麵屋",
    category: "日式料理",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E8%B1%9A%E9%AA%A8%E6%8B%89%E9%BA%B5",
    menuItems: [
      { item: "濃厚豚骨叉燒拉麵", price: "240" },
      { item: "黑蒜油豚骨拉麵", price: "260" },
      { item: "炙燒叉燒飯", price: "95" },
      { item: "溏心蛋", price: "35" },
    ],
    note: "可客製湯頭濃淡與麵條硬度，內用可免費加半球麵。",
  },
  {
    id: "demo-5",
    name: "首爾街頭石鍋拌飯",
    category: "韓式料理",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%9F%B3%E9%8D%8B%E6%8B%8C%E9%A3%AF",
    menuItems: [
      { item: "牛肉石鍋拌飯", price: "190" },
      { item: "泡菜起司豆腐鍋", price: "210" },
      { item: "辣炒年糕", price: "120" },
    ],
    note: "附三樣韓式小菜可續一次，鍋巴香脆好吃。",
  },
  {
    id: "demo-6",
    name: "暖心平價個人小火鍋",
    category: "鍋物小火鍋",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E8%87%AD%E8%87%AD%E9%8D%8B",
    menuItems: [
      { item: "大腸臭臭鍋", price: "170" },
      { item: "牛奶起司豬肉鍋", price: "200" },
      { item: "麻辣鴨血鍋", price: "190" },
    ],
    note: "內用白飯、飲料、冰淇淋無限享用。",
  },
  {
    id: "demo-7",
    name: "晨光手作吐司早午餐",
    category: "早午餐輕食",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E6%97%A9%E5%8D%88%E9%A4%90",
    menuItems: [
      { item: "花生厚切豬排吐司", price: "85" },
      { item: "酥皮起司蛋餅", price: "60" },
      { item: "鮮奶茶（大）", price: "45" },
    ],
    note: "營業到下午 2 點，吐司現烤酥脆。",
  },
  {
    id: "demo-8",
    name: "義巷奶油義大利麵",
    category: "義式西餐",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%BE%A9%E5%A4%A7%E5%88%A9%E9%BA%B5",
    menuItems: [
      { item: "白醬培根野菇義大利麵", price: "195" },
      { item: "青醬嫩雞燉飯", price: "220" },
      { item: "升級套餐（濃湯＋麵包＋紅茶）", price: "65" },
    ],
    note: "醬汁濃郁份量足，適合想吃西餐的時候。",
  },
];

// ============================================================================
// 2. 應用程式全域狀態
// ============================================================================
const state = {
  // Firebase 實例與模組參考
  fb: null,
  db: null,
  auth: null,
  user: null,
  syncMode: "loading", // "loading" | "live" | "demo"

  // 資料
  restaurants: [],
  categories: [...DEFAULT_CATEGORIES], // 字串清單（合併雲端＋已使用種類）
  cloudCategoryDocs: new Map(), // categoryName -> docId

  // 抽籤互動設定
  drawMode: "restaurant", // "restaurant" | "category"
  machineType: "wheel", // "wheel" | "slot"
  selectedPrice: "all", // "all" | "under150" | "150to300"
  selectedCategories: new Set(), // 空集合在「抽餐廳」代表全部種類；「只抽種類」預設全選
  excludeLast: true,
  soundEnabled: true,

  // 轉盤／拉霸動畫狀態
  isSpinning: false,
  wheelAngle: 0,
  lastDrawnKey: null,
  lastResult: null, // { type: "restaurant" | "category", data: ... }

  // 清單檢索篩選
  listSearch: "",
  listCategory: "all",
  listPrice: "all",
};

// ============================================================================
// 3. 安全工具函式（XSS 防護與 URL 協定白名單）
// ============================================================================
function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}

function getSafeMapLink(restaurant) {
  const safe = sanitizeHttpUrl(restaurant?.mapUrl || "");
  if (safe) return safe;
  const q = encodeURIComponent(restaurant?.name || "");
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

function formatPriceText(rawPrice) {
  const cleaned = String(rawPrice ?? "").trim();
  if (!cleaned) return "";
  if (/^\$/.test(cleaned) || /^NT/i.test(cleaned)) return cleaned;
  if (/^\d+(\s*[-~–]\s*\d+)?$/.test(cleaned)) return `$${cleaned}`;
  return cleaned;
}

function getPriceMeta(tier) {
  return PRICE_TIERS[tier] || PRICE_TIERS.under150;
}

// ============================================================================
// 4. Web Audio 輕量合成音效引擎（零外連音檔）
// ============================================================================
let audioCtx = null;

function ensureAudioContext() {
  if (!state.soundEnabled) return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTickSound(pitch = 720) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(pitch, now);
  osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.032);
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.038);
}

function playLeverSound() {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(210, now);
  osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.11);
}

function playLockSound(freq = 880) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}

function playWinSound() {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
  const base = ctx.currentTime;
  notes.forEach((freq, idx) => {
    const start = base + idx * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.16, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.38);
  });
}

// ============================================================================
// 5. 輕量慶祝彩紙特效
// ============================================================================
function launchConfetti() {
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = ["#E25B2D", "#F4B942", "#227A56", "#3B82F6", "#EC4899", "#F97316"];
  const pieces = Array.from({ length: 72 }, () => ({
    x: w * 0.5 + (Math.random() - 0.5) * 160,
    y: h * 0.38 + (Math.random() - 0.5) * 60,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 11 - 4,
    size: Math.random() * 8 + 6,
    rotation: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.25,
    color: colors[Math.floor(Math.random() * colors.length)],
    life: 1,
  }));

  let frameId = 0;
  function step() {
    ctx.clearRect(0, 0, w, h);
    let alive = 0;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.36;
      p.vx *= 0.99;
      p.rotation += p.vRot;
      p.life -= 0.014;
      if (p.life > 0 && p.y < h + 40) {
        alive += 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
    }
    if (alive > 0) {
      frameId = requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, w, h);
      cancelAnimationFrame(frameId);
    }
  }
  requestAnimationFrame(step);
}

// ============================================================================
// 6. DOM 參考與 Toast / Banner 工具
// ============================================================================
const dom = {
  syncBadge: document.getElementById("sync-badge"),
  btnSoundToggle: document.getElementById("btn-sound-toggle"),
  soundToggleLabel: document.getElementById("sound-toggle-label"),
  btnAuthAction: document.getElementById("btn-auth-action"),
  authBtnLabel: document.getElementById("auth-btn-label"),

  statusBanner: document.getElementById("status-banner"),
  statusBannerTitle: document.getElementById("status-banner-title"),
  statusBannerText: document.getElementById("status-banner-text"),
  statusBannerActions: document.getElementById("status-banner-actions"),

  tabModeRestaurant: document.getElementById("tab-mode-restaurant"),
  tabModeCategory: document.getElementById("tab-mode-category"),
  priceFilterGroup: document.getElementById("price-filter-group"),
  categoryFilterHeading: document.getElementById("category-filter-heading"),
  drawCategoryChips: document.getElementById("draw-category-chips"),
  btnCatSelectAll: document.getElementById("btn-cat-select-all"),
  btnCatClear: document.getElementById("btn-cat-clear"),
  candidateCounter: document.getElementById("candidate-counter"),
  chkExcludeLast: document.getElementById("chk-exclude-last"),

  btnMachineWheel: document.getElementById("btn-machine-wheel"),
  btnMachineSlot: document.getElementById("btn-machine-slot"),
  wheelStage: document.getElementById("wheel-stage"),
  wheelCanvas: document.getElementById("wheel-canvas"),
  wheelPointer: document.getElementById("wheel-pointer"),
  btnWheelCenter: document.getElementById("btn-wheel-center"),
  btnSpinWheel: document.getElementById("btn-spin-wheel"),

  slotStage: document.getElementById("slot-stage"),
  slotCabinet: document.getElementById("slot-cabinet"),
  slotMarqueeTitle: document.getElementById("slot-marquee-title"),
  slotSubReels: document.getElementById("slot-sub-reels"),
  slotSubCategory: document.getElementById("slot-sub-category"),
  slotSubPrice: document.getElementById("slot-sub-price"),
  slotReelTrack: document.getElementById("slot-reel-track"),
  btnSlotLever: document.getElementById("btn-slot-lever"),
  btnSpinSlot: document.getElementById("btn-spin-slot"),
  machineEmptyHint: document.getElementById("machine-empty-hint"),

  lastResultBar: document.getElementById("last-result-bar"),
  lastResultName: document.getElementById("last-result-name"),
  lastResultMeta: document.getElementById("last-result-meta"),
  btnReopenResult: document.getElementById("btn-reopen-result"),
  lastResultMapLink: document.getElementById("last-result-map-link"),

  restaurantTotalBadge: document.getElementById("restaurant-total-badge"),
  listModeNote: document.getElementById("list-mode-note"),
  btnSeedDemo: document.getElementById("btn-seed-demo"),
  btnManageCategories: document.getElementById("btn-manage-categories"),
  btnAddRestaurant: document.getElementById("btn-add-restaurant"),
  listSearchInput: document.getElementById("list-search-input"),
  listFilterCategory: document.getElementById("list-filter-category"),
  listFilterPrice: document.getElementById("list-filter-price"),
  restaurantGrid: document.getElementById("restaurant-grid"),
  listEmptyState: document.getElementById("list-empty-state"),

  // Modals
  resultModal: document.getElementById("result-modal"),
  resultModalBadges: document.getElementById("result-modal-badges"),
  resultModalEyebrow: document.getElementById("result-modal-eyebrow"),
  resultModalTitle: document.getElementById("result-modal-title"),
  resultMenuSection: document.getElementById("result-menu-section"),
  resultMenuList: document.getElementById("result-menu-list"),
  resultNoteBox: document.getElementById("result-note-box"),
  resultCategoryDesc: document.getElementById("result-category-desc"),
  resultModalActions: document.getElementById("result-modal-actions"),

  restaurantModal: document.getElementById("restaurant-modal"),
  restaurantModalTitle: document.getElementById("restaurant-modal-title"),
  restaurantForm: document.getElementById("restaurant-form"),
  formRestaurantId: document.getElementById("form-restaurant-id"),
  formName: document.getElementById("form-name"),
  formCategory: document.getElementById("form-category"),
  formNewCategory: document.getElementById("form-new-category"),
  formMapUrl: document.getElementById("form-map-url"),
  menuRowsContainer: document.getElementById("menu-rows-container"),
  btnAddMenuRow: document.getElementById("btn-add-menu-row"),
  formNote: document.getElementById("form-note"),
  formErrorBox: document.getElementById("form-error-box"),
  btnSubmitRestaurant: document.getElementById("btn-submit-restaurant"),

  categoryModal: document.getElementById("category-modal"),
  categoryAddForm: document.getElementById("category-add-form"),
  inputNewCategoryName: document.getElementById("input-new-category-name"),
  categoryManageList: document.getElementById("category-manage-list"),

  toastContainer: document.getElementById("toast-container"),
};

function showToast(message, variant = "default") {
  const el = document.createElement("div");
  el.className = `toast ${variant === "error" ? "toast-error" : variant === "success" ? "toast-success" : ""}`;
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

function setSyncBadge(mode, text) {
  state.syncMode = mode;
  dom.syncBadge.className = `sync-badge ${
    mode === "live" ? "sync-badge-live" : mode === "demo" ? "sync-badge-demo" : "sync-badge-loading"
  }`;
  dom.syncBadge.textContent = text;
}

function showStatusBanner(title, text, actionButtons = []) {
  dom.statusBannerTitle.textContent = title;
  dom.statusBannerText.textContent = text;
  dom.statusBannerActions.innerHTML = "";
  actionButtons.forEach(({ label, onClick, className = "btn btn-outline btn-sm" }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    dom.statusBannerActions.appendChild(btn);
  });
  dom.statusBanner.hidden = false;
}

function hideStatusBanner() {
  dom.statusBanner.hidden = true;
}

function openModal(modalEl) {
  modalEl.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal(modalEl) {
  modalEl.hidden = true;
  const anyOpen = [dom.resultModal, dom.restaurantModal, dom.categoryModal].some((m) => !m.hidden);
  if (!anyOpen) {
    document.body.style.overflow = "";
  }
}

// ============================================================================
// 7. Firebase 初始化與 Cloud Firestore 資料讀寫
// ============================================================================
async function initFirebase() {
  if (!isFirebaseConfigured()) {
    enableDemoFallback("尚未設定 Firebase 連線資訊，目前以範例餐廳模式展示。");
    return;
  }

  try {
    const [appMod, fsMod, authMod] = await Promise.all([
      import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
      import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`),
      import(`${FIREBASE_CDN_BASE}/firebase-auth.js`),
    ]);

    const app = appMod.initializeApp(firebaseConfig);

    // 啟用 Firebase App Check（與 keypulse-hub 相同設定，防機器人刷讀）
    if (isAppCheckConfigured()) {
      try {
        const appCheckMod = await import(`${FIREBASE_CDN_BASE}/firebase-app-check.js`);
        const provider =
          APP_CHECK_PROVIDER === "recaptcha_enterprise"
            ? new appCheckMod.ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY)
            : new appCheckMod.ReCaptchaV3Provider(RECAPTCHA_SITE_KEY);
        appCheckMod.initializeAppCheck(app, {
          provider,
          isTokenAutoRefreshEnabled: true,
        });
      } catch (err) {
        console.warn("App Check 初始化略過：", err?.message || err);
      }
    }

    state.fb = { appMod, fsMod, authMod };
    state.db = fsMod.getFirestore(app);
    state.auth = authMod.getAuth(app);

    authMod.onAuthStateChanged(state.auth, (user) => {
      state.user = user || null;
      renderAuthUi();
      renderRestaurantList();
      updateSeedButtonVisibility();
    });

    await loadCloudData();
  } catch (err) {
    console.error("Firebase 初始化失敗：", err);
    enableDemoFallback("無法連線至 Cloud Firestore，已切換為範例預覽模式，你仍可先試玩轉盤與拉霸！");
  }
}

function enableDemoFallback(reasonText) {
  setSyncBadge("demo", "範例預覽模式");
  state.restaurants = DEMO_RESTAURANTS.map((r) => ({ ...r }));
  state.categories = [...DEFAULT_CATEGORIES];
  state.selectedCategories = new Set();
  showStatusBanner(
    "目前為範例預覽模式（尚未完成 Firestore 規則發佈）",
    reasonText,
    [
      {
        label: "重新嘗試連線雲端",
        className: "btn btn-soft btn-sm",
        onClick: () => loadCloudData(),
      },
    ]
  );
  refreshAllViews();
}

async function loadCloudData() {
  if (!state.db || !state.fb) return;
  const { fsMod } = state.fb;
  setSyncBadge("loading", "同步雲端中…");

  try {
    const restQuery = fsMod.query(
      fsMod.collection(state.db, COLLECTIONS.RESTAURANTS),
      fsMod.orderBy("createdAt", "desc"),
      fsMod.limit(300)
    );
    const catQuery = fsMod.query(
      fsMod.collection(state.db, COLLECTIONS.CATEGORIES),
      fsMod.limit(100)
    );

    const [restSnap, catSnap] = await Promise.all([
      fsMod.getDocs(restQuery),
      fsMod.getDocs(catQuery),
    ]);

    const loadedRestaurants = [];
    restSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      loadedRestaurants.push({
        id: docSnap.id,
        name: String(d.name || "未命名餐廳"),
        category: String(d.category || "台式小吃"),
        priceTier: PRICE_TIERS[d.priceTier] ? d.priceTier : "under150",
        mapUrl: sanitizeHttpUrl(d.mapUrl || ""),
        menuItems: Array.isArray(d.menuItems)
          ? d.menuItems
              .filter((m) => m && typeof m.item === "string" && m.item.trim())
              .map((m) => ({
                item: String(m.item).trim().slice(0, 60),
                price: String(m.price ?? "").trim().slice(0, 20),
              }))
          : [],
        note: String(d.note || "").slice(0, 500),
        createdAt: d.createdAt || null,
      });
    });

    const catMap = new Map();
    const catSet = new Set(DEFAULT_CATEGORIES);
    catSnap.forEach((docSnap) => {
      const name = String(docSnap.data()?.name || "").trim();
      if (name) {
        catMap.set(name, docSnap.id);
        catSet.add(name);
      }
    });
    loadedRestaurants.forEach((r) => {
      if (r.category) catSet.add(r.category);
    });

    state.restaurants = loadedRestaurants;
    state.cloudCategoryDocs = catMap;
    state.categories = Array.from(catSet);

    setSyncBadge("live", "☁️ 雲端同步中");
    hideStatusBanner();
    updateSeedButtonVisibility();
    refreshAllViews();
  } catch (err) {
    console.warn("讀取 Cloud Firestore 失敗：", err);
    if (err?.code === "permission-denied") {
      enableDemoFallback(
        "請將專案根目錄的 firestore.rules（填入你的 Gmail）貼到 Firebase Console → Firestore Database → Rules 發佈，即可開始雲端儲存餐廳！"
      );
    } else {
      enableDemoFallback("讀取雲端資料庫時發生錯誤，已先載入範例餐廳讓你體驗轉盤與拉霸機。");
    }
  }
}

function updateSeedButtonVisibility() {
  const showSeed = state.syncMode === "live" && Boolean(state.user) && state.restaurants.length === 0;
  dom.btnSeedDemo.hidden = !showSeed;
}

// 站主 Google 登入 / 登出
async function handleAuthClick() {
  if (!state.auth || !state.fb) {
    showToast("Firebase 尚未連線，無法進行站主登入。", "error");
    return;
  }
  const { authMod } = state.fb;
  if (state.user) {
    try {
      await authMod.signOut(state.auth);
      showToast("已登出站主帳號，目前為公開瀏覽抽籤模式。");
    } catch (err) {
      console.error(err);
      showToast("登出失敗，請稍後再試。", "error");
    }
    return;
  }

  try {
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await authMod.signInWithPopup(state.auth, provider);
    showToast("站主登入成功！現在可以新增與編輯雲端餐廳清單。", "success");
  } catch (err) {
    console.error("Google 登入失敗：", err);
    if (err?.code === "auth/unauthorized-domain") {
      showStatusBanner(
        "尚需授權網域才能登入",
        "請至 Firebase Console → Authentication → Settings → Authorized domains 新增 woody5123522.github.io 後再點登入。"
      );
      showToast("請先在 Firebase Console 新增授權網域 woody5123522.github.io", "error");
    } else if (err?.code === "auth/popup-closed-by-user") {
      showToast("已取消登入視窗。");
    } else {
      showToast(`登入失敗：${err?.code || "請確認已開啟 Google 登入提供者"}`, "error");
    }
  }
}

function renderAuthUi() {
  if (state.user) {
    const display = state.user.displayName || state.user.email || "站主";
    dom.authBtnLabel.textContent = `${display}（登出）`;
    dom.btnAuthAction.className = "btn btn-soft btn-header";
    dom.listModeNote.textContent = `已登入站主帳號（${state.user.email || ""}），所有新增與修改將即時同步至 Cloud Firestore。`;
  } else {
    dom.authBtnLabel.textContent = "站主登入";
    dom.btnAuthAction.className = "btn btn-outline btn-header";
    dom.listModeNote.textContent = "免登入即可瀏覽清單、看菜單價格與直接抽籤；管理餐廳請點右上角「站主登入」。";
  }
}

function requireOwnerForWrite() {
  if (state.syncMode !== "live") {
    showToast("目前為範例預覽模式，請先發佈 firestore.rules 啟用雲端資料庫。", "error");
    return false;
  }
  if (!state.user) {
    showToast("新增或編輯餐廳需要站主 Google 登入，請點右上角「站主登入」。");
    handleAuthClick();
    return false;
  }
  return true;
}

function handleFirestoreWriteError(err, actionLabel) {
  console.error(`${actionLabel}失敗：`, err);
  if (err?.code === "permission-denied") {
    const email = state.user?.email || "";
    const uid = state.user?.uid || "";
    const verified = state.user?.emailVerified;
    const lowerEmail = email.toLowerCase();

    showStatusBanner(
      "雲端寫入權限被拒（Firestore Rules 尚未放行此帳號）",
      `目前登入 Email：${email || "(無)"}（verified: ${verified}）｜UID：${uid}。請確認 Firebase Console 的 firestore.rules 中 isOwner() 已設為全小寫「${lowerEmail}」並按下「發佈」。`,
      email
        ? [
            {
              label: `複製小寫 Email（${lowerEmail}）`,
              className: "btn btn-primary btn-sm",
              onClick: async () => {
                try {
                  await navigator.clipboard.writeText(lowerEmail);
                  showToast("已複製小寫 Email！請貼入 firestore.rules 並按發佈。", "success");
                } catch {
                  showToast(`你的 Email：${lowerEmail}`);
                }
              },
            },
          ]
        : []
    );

    if (dom.formErrorBox && !dom.restaurantModal.hidden) {
      dom.formErrorBox.innerHTML = `
        <strong>⚠️ Firestore 拒絕寫入（permission-denied）</strong>
        <div>目前登入 Email：<code>${escapeHtml(lowerEmail || "(無)")}</code>（已驗證：<code>${escapeHtml(String(verified))}</code>）</div>
        <div>帳號 UID：<code>${escapeHtml(uid || "(無)")}</code></div>
        <div>請檢查 Firebase Console → Firestore Database → Rules 的 <code>isOwner()</code> 是否已填入完全一致的<strong>全小寫 Email</strong> 並點擊右上角「發佈」。</div>
      `;
      dom.formErrorBox.hidden = false;
    }

    showToast("權限不足：請確認 firestore.rules 已填入你的全小寫 Email 並按下發佈。", "error");
  } else {
    if (dom.formErrorBox && !dom.restaurantModal.hidden) {
      dom.formErrorBox.textContent = `${actionLabel}失敗（${err?.code || "unknown"}）：${err?.message || "請稍後再試"}`;
      dom.formErrorBox.hidden = false;
    }
    showToast(`${actionLabel}失敗，請稍後再試。`, "error");
  }
}

async function ensureCategoryInCloud(categoryName) {
  const clean = categoryName.trim().slice(0, 30);
  if (!clean) return;
  if (!state.categories.includes(clean)) {
    state.categories.push(clean);
  }
  if (DEFAULT_CATEGORIES.includes(clean)) {
    return;
  }
  if (state.syncMode === "live" && state.user && !state.cloudCategoryDocs.has(clean)) {
    const { fsMod } = state.fb;
    const docRef = await fsMod.addDoc(fsMod.collection(state.db, COLLECTIONS.CATEGORIES), {
      name: clean,
      createdAt: fsMod.serverTimestamp(),
    });
    state.cloudCategoryDocs.set(clean, docRef.id);
  }
}

async function saveRestaurantToCloud(payload, editingId) {
  const { fsMod } = state.fb;
  await ensureCategoryInCloud(payload.category);

  if (editingId) {
    const ref = fsMod.doc(state.db, COLLECTIONS.RESTAURANTS, editingId);
    const existing = state.restaurants.find((r) => r.id === editingId);
    await fsMod.setDoc(ref, {
      name: payload.name,
      category: payload.category,
      priceTier: payload.priceTier,
      mapUrl: payload.mapUrl,
      menuItems: payload.menuItems,
      note: payload.note,
      createdAt: existing?.createdAt || fsMod.serverTimestamp(),
      updatedAt: fsMod.serverTimestamp(),
    });
  } else {
    await fsMod.addDoc(fsMod.collection(state.db, COLLECTIONS.RESTAURANTS), {
      name: payload.name,
      category: payload.category,
      priceTier: payload.priceTier,
      mapUrl: payload.mapUrl,
      menuItems: payload.menuItems,
      note: payload.note,
      createdAt: fsMod.serverTimestamp(),
      updatedAt: fsMod.serverTimestamp(),
    });
  }

  await loadCloudData();
}

async function deleteRestaurantFromCloud(restaurant) {
  if (!requireOwnerForWrite()) return;
  const ok = window.confirm(`確定要從口袋名單刪除「${restaurant.name}」嗎？`);
  if (!ok) return;

  try {
    const { fsMod } = state.fb;
    await fsMod.deleteDoc(fsMod.doc(state.db, COLLECTIONS.RESTAURANTS, restaurant.id));
    showToast(`已刪除「${restaurant.name}」`, "success");
    await loadCloudData();
  } catch (err) {
    handleFirestoreWriteError(err, "刪除餐廳");
  }
}

async function seedDemoRestaurantsToCloud() {
  if (!requireOwnerForWrite()) return;
  dom.btnSeedDemo.disabled = true;
  dom.btnSeedDemo.textContent = "正在匯入範例餐廳…";
  try {
    const { fsMod } = state.fb;
    for (const demo of DEMO_RESTAURANTS) {
      await fsMod.addDoc(fsMod.collection(state.db, COLLECTIONS.RESTAURANTS), {
        name: demo.name,
        category: demo.category,
        priceTier: demo.priceTier,
        mapUrl: demo.mapUrl,
        menuItems: demo.menuItems,
        note: demo.note,
        createdAt: fsMod.serverTimestamp(),
        updatedAt: fsMod.serverTimestamp(),
      });
    }
    showToast("已成功匯入 8 家範例餐廳到雲端！隨時可編輯或刪除。", "success");
    await loadCloudData();
  } catch (err) {
    handleFirestoreWriteError(err, "匯入範例餐廳");
  } finally {
    dom.btnSeedDemo.disabled = false;
    dom.btnSeedDemo.textContent = "✨ 匯入範例餐廳到雲端";
  }
}

// ============================================================================
// 8. 候選名單計算邏輯（雙模式：抽餐廳 vs 只抽餐點種類）
// ============================================================================
function getRestaurantCountByCategory(catName) {
  return state.restaurants.filter((r) => {
    const matchCat = r.category === catName;
    const matchPrice = state.selectedPrice === "all" || r.priceTier === state.selectedPrice;
    return matchCat && matchPrice;
  }).length;
}

function getDrawCandidates() {
  if (state.drawMode === "category") {
    const activeCats =
      state.selectedCategories.size > 0
        ? state.categories.filter((c) => state.selectedCategories.has(c))
        : [...state.categories];
    return activeCats.map((catName) => ({
      key: `cat:${catName}`,
      label: catName,
      category: catName,
      count: state.restaurants.filter((r) => r.category === catName).length,
    }));
  }

  return state.restaurants
    .filter((r) => {
      const matchPrice = state.selectedPrice === "all" || r.priceTier === state.selectedPrice;
      const matchCat =
        state.selectedCategories.size === 0 || state.selectedCategories.has(r.category);
      return matchPrice && matchCat;
    })
    .map((r) => ({
      key: `rest:${r.id}`,
      label: r.name,
      restaurant: r,
    }));
}

function pickWinnerIndex(candidates) {
  if (candidates.length === 0) return -1;
  if (candidates.length === 1) return 0;

  if (state.excludeLast && state.lastDrawnKey) {
    const eligibleIndices = [];
    candidates.forEach((c, idx) => {
      if (c.key !== state.lastDrawnKey) eligibleIndices.push(idx);
    });
    if (eligibleIndices.length > 0) {
      return eligibleIndices[Math.floor(Math.random() * eligibleIndices.length)];
    }
  }
  return Math.floor(Math.random() * candidates.length);
}

// ============================================================================
// 9. 幸運大轉盤繪製與精準物理旋轉
// ============================================================================
function drawWheel(candidates = getDrawCandidates()) {
  const canvas = dom.wheelCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const size = canvas.width;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 14;

  ctx.clearRect(0, 0, size, size);

  if (candidates.length === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#F4ECE0";
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#E1D2BE";
    ctx.stroke();

    ctx.fillStyle = "#7D6F63";
    ctx.font = "700 34px PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("目前沒有符合的選項", cx, cy - 10);
    ctx.font = "600 24px PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif";
    ctx.fillText("請調整上方篩選條件", cx, cy + 36);
    return;
  }

  const count = candidates.length;
  const sliceAngle = (Math.PI * 2) / count;

  for (let i = 0; i < count; i += 1) {
    const startAngle = state.wheelAngle + i * sliceAngle;
    const endAngle = startAngle + sliceAngle;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.closePath();

    ctx.fillStyle = WHEEL_PALETTE[i % WHEEL_PALETTE.length];
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();

    // 繪製扇形文字（自動依數量微調字級，確保清晰大字）
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(startAngle + sliceAngle / 2);

    const fontSize = count <= 6 ? 34 : count <= 10 ? 29 : count <= 16 ? 24 : 20;
    ctx.font = `800 ${fontSize}px PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif`;
    ctx.fillStyle = "#241D18";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    let text = candidates[i].label;
    const maxChars = count <= 6 ? 10 : count <= 12 ? 9 : 7;
    if (text.length > maxChars) {
      text = `${text.slice(0, maxChars - 1)}…`;
    }
    ctx.fillText(text, radius - 34, 0);
    ctx.restore();
  }

  // 外圈裝飾圓點
  const pegCount = Math.max(count, 12);
  for (let p = 0; p < pegCount; p += 1) {
    const angle = state.wheelAngle + (p * Math.PI * 2) / pegCount;
    const px = cx + Math.cos(angle) * (radius - 10);
    const py = cy + Math.sin(angle) * (radius - 10);
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fill();
  }
}

function getSliceIndexAtPointer(angle, count) {
  const twoPi = Math.PI * 2;
  const rel = (((-Math.PI / 2 - angle) % twoPi) + twoPi) % twoPi;
  return Math.floor(rel / (twoPi / count)) % count;
}

function triggerPointerTick() {
  dom.wheelPointer.classList.remove("is-tick");
  void dom.wheelPointer.offsetWidth;
  dom.wheelPointer.classList.add("is-tick");
}

function spinWheel() {
  if (state.isSpinning) return;
  const candidates = getDrawCandidates();
  if (candidates.length === 0) {
    showToast("目前沒有符合條件的選項，請調整篩選條件！", "error");
    return;
  }

  ensureAudioContext();
  state.isSpinning = true;
  setMachineControlsDisabled(true);

  const count = candidates.length;
  const winnerIndex = pickWinnerIndex(candidates);
  const twoPi = Math.PI * 2;
  const sliceAngle = twoPi / count;

  // 讓指針穩穩停在目標扇形中段（遠離邊界線）
  const innerOffset = (0.2 + Math.random() * 0.6) * sliceAngle;
  const targetRel = winnerIndex * sliceAngle + innerOffset;
  const desiredMod = (((-Math.PI / 2 - targetRel) % twoPi) + twoPi) % twoPi;
  const currentMod = ((state.wheelAngle % twoPi) + twoPi) % twoPi;
  const deltaMod = (desiredMod - currentMod + twoPi) % twoPi;

  const extraTurns = (6 + Math.floor(Math.random() * 3)) * twoPi;
  const startAngle = state.wheelAngle;
  const totalDelta = extraTurns + deltaMod;
  const duration = 4200;
  const startTime = performance.now();

  let lastSliceIdx = getSliceIndexAtPointer(startAngle, count);

  function animate(now) {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - t, 4.6);

    state.wheelAngle = startAngle + totalDelta * eased;
    drawWheel(candidates);

    const curSliceIdx = getSliceIndexAtPointer(state.wheelAngle, count);
    if (curSliceIdx !== lastSliceIdx) {
      lastSliceIdx = curSliceIdx;
      triggerPointerTick();
      playTickSound(660 + (1 - t) * 260);
    }

    if (t < 1) {
      requestAnimationFrame(animate);
    } else {
      state.wheelAngle = state.wheelAngle % twoPi;
      drawWheel(candidates);
      state.isSpinning = false;
      setMachineControlsDisabled(false);
      onDrawComplete(candidates[winnerIndex]);
    }
  }

  requestAnimationFrame(animate);
}

// ============================================================================
// 10. 趣味拉霸機渲染與三段式拉桿動畫
// ============================================================================
const SLOT_ITEM_HEIGHT = 74;

function renderSlotIdle(candidates = getDrawCandidates()) {
  if (state.drawMode === "category") {
    dom.slotMarqueeTitle.textContent = "CATEGORY SLOT · 抽種類";
    dom.slotSubReels.hidden = true;
  } else {
    dom.slotMarqueeTitle.textContent = "LUCKY MEAL SLOT · 抽餐廳";
    dom.slotSubReels.hidden = false;
    dom.slotSubCategory.textContent =
      state.selectedCategories.size === 0
        ? "全部種類"
        : state.selectedCategories.size === 1
          ? Array.from(state.selectedCategories)[0]
          : `已選 ${state.selectedCategories.size} 種`;
    dom.slotSubPrice.textContent =
      state.selectedPrice === "all" ? "全部價格" : getPriceMeta(state.selectedPrice).label;
  }

  if (candidates.length === 0) {
    dom.slotReelTrack.style.transform = "translateY(0px)";
    dom.slotReelTrack.innerHTML = `
      <div class="slot-reel-item"></div>
      <div class="slot-reel-item">沒有符合的選項</div>
      <div class="slot-reel-item"></div>
    `;
    return;
  }

  const prevLabel = candidates.length > 1 ? candidates[candidates.length - 1].label : "";
  const centerLabel = candidates[0].label;
  const nextLabel = candidates.length > 1 ? candidates[1 % candidates.length].label : "";

  dom.slotReelTrack.style.transform = "translateY(0px)";
  dom.slotReelTrack.innerHTML = `
    <div class="slot-reel-item">${escapeHtml(prevLabel)}</div>
    <div class="slot-reel-item">${escapeHtml(centerLabel)}</div>
    <div class="slot-reel-item">${escapeHtml(nextLabel)}</div>
  `;
}

function spinSlotMachine() {
  if (state.isSpinning) return;
  const candidates = getDrawCandidates();
  if (candidates.length === 0) {
    showToast("目前沒有符合條件的選項，請調整篩選條件！", "error");
    return;
  }

  ensureAudioContext();
  state.isSpinning = true;
  setMachineControlsDisabled(true);

  // 拉桿下拉動畫＋機械音效
  playLeverSound();
  dom.btnSlotLever.classList.add("is-pulled");
  dom.slotCabinet.classList.add("is-spinning");
  setTimeout(() => {
    dom.btnSlotLever.classList.remove("is-pulled");
  }, 380);

  const winnerIndex = pickWinnerIndex(candidates);
  const winner = candidates[winnerIndex];

  // 建立長捲軸軌道（第 34 格為中獎目標，正中央顯示）
  const TOTAL_STEPS = 34;
  const stripLabels = [];
  for (let i = 0; i < TOTAL_STEPS; i += 1) {
    const randItem = candidates[Math.floor(Math.random() * candidates.length)];
    stripLabels.push(randItem.label);
  }
  stripLabels.push(winner.label); // index = TOTAL_STEPS (停在中央)
  const trailingItem = candidates[(winnerIndex + 1) % candidates.length];
  stripLabels.push(trailingItem.label); // 底部緩衝格

  dom.slotReelTrack.style.transform = "translateY(0px)";
  dom.slotReelTrack.innerHTML = stripLabels
    .map((lbl) => `<div class="slot-reel-item">${escapeHtml(lbl)}</div>`)
    .join("");

  const targetOffset = (TOTAL_STEPS - 1) * SLOT_ITEM_HEIGHT;
  const duration = 3400;
  const startTime = performance.now();

  let lastStep = 0;
  let lockedSubCat = false;
  let lockedSubPrice = false;
  let lastSubShuffle = 0;

  const uniqueCats = Array.from(new Set(candidates.map((c) => c.restaurant?.category || c.category)));
  const priceLabels = ["$150 以下", "$150 – $300"];

  function animate(now) {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / duration, 1);

    // 帶有細微彈跳煞車感的減速曲線
    let eased;
    if (t < 0.92) {
      const nt = t / 0.92;
      eased = (1 - Math.pow(1 - nt, 3.8)) * 1.012;
    } else {
      const bt = (t - 0.92) / 0.08;
      eased = 1.012 - 0.012 * Math.sin((bt * Math.PI) / 2);
    }

    const curY = targetOffset * eased;
    dom.slotReelTrack.style.transform = `translateY(${-curY}px)`;

    const curStep = Math.floor(curY / SLOT_ITEM_HEIGHT);
    if (curStep > lastStep && curStep <= TOTAL_STEPS) {
      lastStep = curStep;
      playTickSound(540 + (1 - t) * 280);
    }

    // 餐廳模式下，上方「餐點種類」與「價格分類」副視窗依序揭曉！
    if (state.drawMode === "restaurant" && winner.restaurant) {
      if (now - lastSubShuffle > 75) {
        lastSubShuffle = now;
        if (!lockedSubCat) {
          dom.slotSubCategory.textContent =
            uniqueCats[Math.floor(Math.random() * uniqueCats.length)] || winner.restaurant.category;
        }
        if (!lockedSubPrice) {
          dom.slotSubPrice.textContent = priceLabels[Math.floor(Math.random() * priceLabels.length)];
        }
      }

      if (t >= 0.62 && !lockedSubCat) {
        lockedSubCat = true;
        dom.slotSubCategory.textContent = winner.restaurant.category;
        playLockSound(784);
      }
      if (t >= 0.8 && !lockedSubPrice) {
        lockedSubPrice = true;
        dom.slotSubPrice.textContent = getPriceMeta(winner.restaurant.priceTier).label;
        playLockSound(988);
      }
    }

    if (t < 1) {
      requestAnimationFrame(animate);
    } else {
      dom.slotReelTrack.style.transform = `translateY(${-targetOffset}px)`;
      dom.slotCabinet.classList.remove("is-spinning");
      state.isSpinning = false;
      setMachineControlsDisabled(false);
      onDrawComplete(winner);
    }
  }

  requestAnimationFrame(animate);
}

function setMachineControlsDisabled(disabled) {
  dom.btnSpinWheel.disabled = disabled;
  dom.btnWheelCenter.disabled = disabled;
  dom.btnSpinSlot.disabled = disabled;
  dom.btnSlotLever.disabled = disabled;
}

// ============================================================================
// 11. 抽中結果揭曉（餐廳詳情卡片 / 餐點種類卡片）
// ============================================================================
function onDrawComplete(winner) {
  state.lastDrawnKey = winner.key;
  playWinSound();
  launchConfetti();

  if (state.drawMode === "restaurant" && winner.restaurant) {
    state.lastResult = { type: "restaurant", data: winner.restaurant };
  } else {
    state.lastResult = { type: "category", data: winner };
  }

  renderLastResultBar();
  showResultModal(state.lastResult);
}

function renderLastResultBar() {
  if (!state.lastResult) {
    dom.lastResultBar.hidden = true;
    return;
  }

  dom.lastResultBar.hidden = false;
  if (state.lastResult.type === "restaurant") {
    const r = state.lastResult.data;
    const priceMeta = getPriceMeta(r.priceTier);
    dom.lastResultName.textContent = r.name;
    dom.lastResultMeta.textContent = `${r.category} · ${priceMeta.label}`;
    dom.lastResultMapLink.href = getSafeMapLink(r);
    dom.lastResultMapLink.hidden = false;
    dom.btnReopenResult.textContent = "查看菜單與詳情";
  } else {
    const c = state.lastResult.data;
    dom.lastResultName.textContent = c.category;
    dom.lastResultMeta.textContent = `餐點種類（共收錄 ${c.count} 家餐廳）`;
    dom.lastResultMapLink.hidden = true;
    dom.btnReopenResult.textContent = "開啟結果操作";
  }
}

function showResultModal(result) {
  dom.resultModalBadges.innerHTML = "";
  dom.resultModalActions.innerHTML = "";

  if (result.type === "restaurant") {
    const r = result.data;
    const priceMeta = getPriceMeta(r.priceTier);
    const mapHref = getSafeMapLink(r);
    const hasCustomMap = Boolean(sanitizeHttpUrl(r.mapUrl));

    dom.resultModalBadges.innerHTML = `
      <span class="badge badge-category">${escapeHtml(r.category)}</span>
      <span class="badge ${priceMeta.badgeClass}">${escapeHtml(priceMeta.label)}</span>
    `;
    dom.resultModalEyebrow.textContent = "🎉 今天就吃這家！";
    dom.resultModalTitle.textContent = r.name;

    // 菜單與價格
    dom.resultCategoryDesc.hidden = true;
    dom.resultMenuSection.hidden = false;

    if (r.menuItems && r.menuItems.length > 0) {
      dom.resultMenuList.innerHTML = r.menuItems
        .map(
          (m) => `
          <li>
            <span>${escapeHtml(m.item)}</span>
            <span class="result-menu-price">${escapeHtml(formatPriceText(m.price) || "依店內標價")}</span>
          </li>`
        )
        .join("");
    } else {
      dom.resultMenuList.innerHTML = `<li><span>尚未填寫細項菜單</span><span class="result-menu-price">${escapeHtml(priceMeta.label)}</span></li>`;
    }

    if (r.note) {
      dom.resultNoteBox.textContent = `📝 備註：${r.note}`;
      dom.resultNoteBox.hidden = false;
    } else {
      dom.resultNoteBox.hidden = true;
    }

    // 超大操作按鈕
    const mapBtn = document.createElement("a");
    mapBtn.href = mapHref;
    mapBtn.target = "_blank";
    mapBtn.rel = "noopener noreferrer";
    mapBtn.className = "btn btn-map";
    mapBtn.textContent = hasCustomMap ? "📍 開啟 Google 地圖導航" : "📍 在 Google 地圖搜尋這家店";
    dom.resultModalActions.appendChild(mapBtn);

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn-primary";
    retryBtn.textContent = "🔄 不想吃這家，再抽一次";
    retryBtn.addEventListener("click", () => {
      closeModal(dom.resultModal);
      setTimeout(() => triggerActiveMachineSpin(), 150);
    });
    dom.resultModalActions.appendChild(retryBtn);

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "btn btn-soft";
    doneBtn.textContent = "太棒了，關閉視窗";
    doneBtn.addEventListener("click", () => closeModal(dom.resultModal));
    dom.resultModalActions.appendChild(doneBtn);
  } else {
    // 只抽餐點種類結果
    const catName = result.data.category;
    const count = state.restaurants.filter((r) => r.category === catName).length;

    dom.resultModalBadges.innerHTML = `<span class="badge badge-category">餐點種類抽籤結果</span>`;
    dom.resultModalEyebrow.textContent = "🎲 這一餐就吃這個種類！";
    dom.resultModalTitle.textContent = catName;

    dom.resultMenuSection.hidden = true;
    dom.resultCategoryDesc.hidden = false;
    dom.resultCategoryDesc.textContent =
      count > 0
        ? `你的口袋名單中共有 ${count} 家「${catName}」餐廳，可以直接幫你從裡面抽一家！`
        : `目前口袋名單裡還沒有「${catName}」的餐廳，你可以直接搜尋附近店家或新增一家！`;

    if (count > 0) {
      const drawFromCatBtn = document.createElement("button");
      drawFromCatBtn.type = "button";
      drawFromCatBtn.className = "btn btn-primary";
      drawFromCatBtn.textContent = `🍽️ 馬上從「${catName}」抽一家餐廳！`;
      drawFromCatBtn.addEventListener("click", () => {
        closeModal(dom.resultModal);
        state.drawMode = "restaurant";
        state.selectedPrice = "all";
        state.selectedCategories = new Set([catName]);
        state.lastDrawnKey = null;
        refreshAllViews();
        setTimeout(() => triggerActiveMachineSpin(), 250);
      });
      dom.resultModalActions.appendChild(drawFromCatBtn);
    } else {
      const mapSearchBtn = document.createElement("a");
      mapSearchBtn.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(catName)}`;
      mapSearchBtn.target = "_blank";
      mapSearchBtn.rel = "noopener noreferrer";
      mapSearchBtn.className = "btn btn-map";
      mapSearchBtn.textContent = `📍 在 Google 地圖找附近的「${catName}」`;
      dom.resultModalActions.appendChild(mapSearchBtn);
    }

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn-soft";
    retryBtn.textContent = "🔄 再抽一次餐點種類";
    retryBtn.addEventListener("click", () => {
      closeModal(dom.resultModal);
      setTimeout(() => triggerActiveMachineSpin(), 150);
    });
    dom.resultModalActions.appendChild(retryBtn);
  }

  openModal(dom.resultModal);
}

function triggerActiveMachineSpin() {
  if (state.machineType === "slot") {
    spinSlotMachine();
  } else {
    spinWheel();
  }
}

// ============================================================================
// 12. 畫面渲染（篩選按鈕、機台狀態、餐廳卡片清單）
// ============================================================================
function renderModeAndMachineTabs() {
  const isRest = state.drawMode === "restaurant";
  dom.tabModeRestaurant.classList.toggle("is-active", isRest);
  dom.tabModeRestaurant.setAttribute("aria-selected", String(isRest));
  dom.tabModeCategory.classList.toggle("is-active", !isRest);
  dom.tabModeCategory.setAttribute("aria-selected", String(!isRest));

  dom.priceFilterGroup.hidden = !isRest;
  dom.categoryFilterHeading.textContent = isRest
    ? "🍜 挑選餐點種類（不選代表全部種類，可複選）"
    : "🎲 選擇要納入抽籤的餐點種類（不選代表全部種類）";

  // 價格按鈕狀態
  document.querySelectorAll(".price-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.price === state.selectedPrice);
  });

  // 轉盤 / 拉霸機切換
  const isWheel = state.machineType === "wheel";
  dom.btnMachineWheel.classList.toggle("is-active", isWheel);
  dom.btnMachineWheel.setAttribute("aria-selected", String(isWheel));
  dom.btnMachineSlot.classList.toggle("is-active", !isWheel);
  dom.btnMachineSlot.setAttribute("aria-selected", String(!isWheel));

  dom.wheelStage.hidden = !isWheel;
  dom.slotStage.hidden = isWheel;
}

function renderDrawCategoryChips() {
  dom.drawCategoryChips.innerHTML = "";
  state.categories.forEach((cat) => {
    const count =
      state.drawMode === "restaurant"
        ? getRestaurantCountByCategory(cat)
        : state.restaurants.filter((r) => r.category === cat).length;
    const isSelected = state.selectedCategories.has(cat);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `chip-btn ${isSelected ? "is-selected" : ""}`;
    btn.setAttribute("aria-pressed", String(isSelected));
    btn.innerHTML = `<span>${escapeHtml(cat)}</span><span class="chip-count">${count}</span>`;
    btn.addEventListener("click", () => {
      if (state.isSpinning) return;
      if (state.selectedCategories.has(cat)) {
        state.selectedCategories.delete(cat);
      } else {
        state.selectedCategories.add(cat);
      }
      refreshDrawArea();
    });
    dom.drawCategoryChips.appendChild(btn);
  });
}

function refreshDrawArea() {
  renderModeAndMachineTabs();
  renderDrawCategoryChips();

  const candidates = getDrawCandidates();
  const unit = state.drawMode === "restaurant" ? "家餐廳" : "個餐點種類";
  dom.candidateCounter.innerHTML = `目前候選：<strong>${candidates.length}</strong> ${unit}`;

  const isEmpty = candidates.length === 0;
  dom.machineEmptyHint.hidden = !isEmpty;
  if (!state.isSpinning) {
    setMachineControlsDisabled(isEmpty);
    drawWheel(candidates);
    renderSlotIdle(candidates);
  }
}

function renderListCategorySelect() {
  const prevVal = dom.listFilterCategory.value || "all";
  dom.listFilterCategory.innerHTML = `<option value="all">全部餐點種類</option>`;
  state.categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    dom.listFilterCategory.appendChild(opt);
  });
  dom.listFilterCategory.value = state.categories.includes(prevVal) ? prevVal : "all";
  state.listCategory = dom.listFilterCategory.value;
}

function renderRestaurantList() {
  dom.restaurantTotalBadge.textContent = `${state.restaurants.length} 家`;

  const keyword = state.listSearch.trim().toLowerCase();
  const filtered = state.restaurants.filter((r) => {
    const matchCat = state.listCategory === "all" || r.category === state.listCategory;
    const matchPrice = state.listPrice === "all" || r.priceTier === state.listPrice;
    if (!matchCat || !matchPrice) return false;
    if (!keyword) return true;

    const menuStr = (r.menuItems || []).map((m) => `${m.item} ${m.price}`).join(" ");
    const haystack = `${r.name} ${r.category} ${menuStr} ${r.note || ""}`.toLowerCase();
    return haystack.includes(keyword);
  });

  dom.restaurantGrid.innerHTML = "";
  dom.listEmptyState.hidden = filtered.length > 0;

  const canManage = Boolean(state.user) && state.syncMode === "live";

  filtered.forEach((r) => {
    const priceMeta = getPriceMeta(r.priceTier);
    const mapHref = getSafeMapLink(r);
    const hasCustomMap = Boolean(sanitizeHttpUrl(r.mapUrl));

    const card = document.createElement("article");
    card.className = "restaurant-card";

    const menuHtml =
      r.menuItems && r.menuItems.length > 0
        ? `
          <div class="card-menu-box">
            <p class="card-menu-title">📋 菜單與價格</p>
            <ul class="card-menu-list">
              ${r.menuItems
                .map(
                  (m) => `
                  <li class="card-menu-row">
                    <span>${escapeHtml(m.item)}</span>
                    <span class="card-menu-price">${escapeHtml(formatPriceText(m.price) || "時價")}</span>
                  </li>`
                )
                .join("")}
            </ul>
          </div>`
        : "";

    const noteHtml = r.note ? `<p class="card-note">📝 ${escapeHtml(r.note)}</p>` : "";

    card.innerHTML = `
      <div class="card-badges">
        <span class="badge badge-category">${escapeHtml(r.category)}</span>
        <span class="badge ${priceMeta.badgeClass}">${escapeHtml(priceMeta.label)}</span>
      </div>
      <h3 class="card-title">${escapeHtml(r.name)}</h3>
      ${menuHtml}
      ${noteHtml}
      <div class="card-actions">
        <a
          href="${escapeHtml(mapHref)}"
          target="_blank"
          rel="noopener noreferrer"
          class="btn btn-map"
        >
          📍 ${hasCustomMap ? "開啟 Google 地圖" : "Google 地圖搜尋"}
        </a>
        ${
          canManage
            ? `
          <div class="card-owner-actions">
            <button type="button" class="btn btn-outline btn-sm" data-action="edit">✏️ 編輯</button>
            <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete">🗑️ 刪除</button>
          </div>`
            : ""
        }
      </div>
    `;

    if (canManage) {
      card.querySelector('[data-action="edit"]')?.addEventListener("click", () => {
        openRestaurantModal(r);
      });
      card.querySelector('[data-action="delete"]')?.addEventListener("click", () => {
        deleteRestaurantFromCloud(r);
      });
    }

    dom.restaurantGrid.appendChild(card);
  });
}

function refreshAllViews() {
  renderListCategorySelect();
  refreshDrawArea();
  renderRestaurantList();
  renderLastResultBar();
  updateSeedButtonVisibility();
}

// ============================================================================
// 13. 新增／編輯餐廳表單與餐點種類管理 Modal
// ============================================================================
function addMenuRowEditor(item = "", price = "") {
  const row = document.createElement("div");
  row.className = "menu-row-editor";
  row.innerHTML = `
    <input
      type="text"
      class="input-large menu-item-name"
      placeholder="品項名稱（例：招牌排骨飯）"
      maxlength="60"
      value="${escapeHtml(item)}"
    />
    <input
      type="text"
      class="input-large menu-item-price"
      placeholder="價格（例：120）"
      maxlength="20"
      value="${escapeHtml(price)}"
    />
    <button type="button" class="btn btn-danger-soft btn-sm" aria-label="刪除此品項">✕</button>
  `;
  row.querySelector("button").addEventListener("click", () => {
    if (dom.menuRowsContainer.children.length <= 1) {
      row.querySelector(".menu-item-name").value = "";
      row.querySelector(".menu-item-price").value = "";
      return;
    }
    row.remove();
  });
  dom.menuRowsContainer.appendChild(row);
}

function openRestaurantModal(editingRestaurant = null) {
  if (!requireOwnerForWrite()) return;

  dom.formCategory.innerHTML = "";
  state.categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    dom.formCategory.appendChild(opt);
  });

  dom.formNewCategory.value = "";
  dom.menuRowsContainer.innerHTML = "";
  if (dom.formErrorBox) {
    dom.formErrorBox.hidden = true;
    dom.formErrorBox.textContent = "";
  }

  if (editingRestaurant) {
    dom.restaurantModalTitle.textContent = "編輯口袋餐廳";
    dom.formRestaurantId.value = editingRestaurant.id;
    dom.formName.value = editingRestaurant.name;
    dom.formCategory.value = editingRestaurant.category;
    dom.formMapUrl.value = editingRestaurant.mapUrl || "";
    dom.formNote.value = editingRestaurant.note || "";

    const radio = dom.restaurantForm.querySelector(
      `input[name="priceTier"][value="${editingRestaurant.priceTier}"]`
    );
    if (radio) radio.checked = true;

    if (editingRestaurant.menuItems && editingRestaurant.menuItems.length > 0) {
      editingRestaurant.menuItems.forEach((m) => addMenuRowEditor(m.item, m.price));
    } else {
      addMenuRowEditor();
    }
  } else {
    dom.restaurantModalTitle.textContent = "新增口袋餐廳";
    dom.formRestaurantId.value = "";
    dom.formName.value = "";
    dom.formMapUrl.value = "";
    dom.formNote.value = "";
    const defaultRadio = dom.restaurantForm.querySelector('input[name="priceTier"][value="under150"]');
    if (defaultRadio) defaultRadio.checked = true;
    addMenuRowEditor();
    addMenuRowEditor();
  }

  openModal(dom.restaurantModal);
  setTimeout(() => dom.formName.focus(), 60);
}

async function handleRestaurantFormSubmit(e) {
  e.preventDefault();
  if (!requireOwnerForWrite()) return;

  const name = dom.formName.value.trim();
  const customCat = dom.formNewCategory.value.trim();
  const category = (customCat || dom.formCategory.value || "").trim();
  const priceTier =
    dom.restaurantForm.querySelector('input[name="priceTier"]:checked')?.value || "under150";
  const rawMapUrl = dom.formMapUrl.value.trim();
  const note = dom.formNote.value.trim().slice(0, 500);
  const editingId = dom.formRestaurantId.value.trim();

  if (!name) {
    showToast("請填寫餐廳名稱！", "error");
    dom.formName.focus();
    return;
  }
  if (!category) {
    showToast("請選擇或輸入餐點種類！", "error");
    return;
  }

  let mapUrl = "";
  if (rawMapUrl) {
    mapUrl = sanitizeHttpUrl(rawMapUrl);
    if (!mapUrl) {
      showToast("Google Maps 網址格式不正確，請以 https:// 或 http:// 開頭。", "error");
      dom.formMapUrl.focus();
      return;
    }
  }

  const menuItems = [];
  dom.menuRowsContainer.querySelectorAll(".menu-row-editor").forEach((row) => {
    const item = row.querySelector(".menu-item-name")?.value.trim() || "";
    const price = row.querySelector(".menu-item-price")?.value.trim() || "";
    if (item) {
      menuItems.push({ item: item.slice(0, 60), price: price.slice(0, 20) });
    }
  });

  if (menuItems.length > 50) {
    showToast("單家餐廳最多可收錄 50 項菜單品項。", "error");
    return;
  }

  if (dom.formErrorBox) {
    dom.formErrorBox.hidden = true;
    dom.formErrorBox.textContent = "";
  }

  dom.btnSubmitRestaurant.disabled = true;
  dom.btnSubmitRestaurant.textContent = "儲存中…";

  try {
    await saveRestaurantToCloud(
      {
        name: name.slice(0, 80),
        category: category.slice(0, 30),
        priceTier: PRICE_TIERS[priceTier] ? priceTier : "under150",
        mapUrl: mapUrl.slice(0, 500),
        menuItems,
        note,
      },
      editingId || null
    );
    closeModal(dom.restaurantModal);
    showToast(editingId ? `已更新「${name}」！` : `已新增「${name}」到雲端清單！`, "success");
  } catch (err) {
    handleFirestoreWriteError(err, "儲存餐廳");
  } finally {
    dom.btnSubmitRestaurant.disabled = false;
    dom.btnSubmitRestaurant.textContent = "💾 儲存餐廳";
  }
}

function renderCategoryManageList() {
  dom.categoryManageList.innerHTML = "";
  state.categories.forEach((cat) => {
    const count = state.restaurants.filter((r) => r.category === cat).length;
    const isCloudCustom = state.cloudCategoryDocs.has(cat);

    const li = document.createElement("li");
    li.className = "category-manage-item";
    li.innerHTML = `
      <div>
        <span class="category-manage-name">${escapeHtml(cat)}</span>
        <span class="category-manage-count">${count} 家餐廳</span>
      </div>
      ${
        isCloudCustom
          ? `<button type="button" class="btn btn-danger-soft btn-sm">刪除自訂</button>`
          : `<span class="count-pill">預設分類</span>`
      }
    `;

    if (isCloudCustom) {
      li.querySelector("button").addEventListener("click", async () => {
        if (!requireOwnerForWrite()) return;
        const docId = state.cloudCategoryDocs.get(cat);
        if (!docId) return;
        try {
          const { fsMod } = state.fb;
          await fsMod.deleteDoc(fsMod.doc(state.db, COLLECTIONS.CATEGORIES, docId));
          showToast(`已刪除自訂種類「${cat}」`, "success");
          await loadCloudData();
          renderCategoryManageList();
        } catch (err) {
          handleFirestoreWriteError(err, "刪除種類");
        }
      });
    }

    dom.categoryManageList.appendChild(li);
  });
}

function openCategoryModal() {
  if (!requireOwnerForWrite()) return;
  renderCategoryManageList();
  openModal(dom.categoryModal);
  setTimeout(() => dom.inputNewCategoryName.focus(), 60);
}

async function handleCategoryAddSubmit(e) {
  e.preventDefault();
  if (!requireOwnerForWrite()) return;
  const newCat = dom.inputNewCategoryName.value.trim().slice(0, 30);
  if (!newCat) return;
  if (state.categories.includes(newCat)) {
    showToast(`種類「${newCat}」已經存在囉！`);
    return;
  }

  try {
    await ensureCategoryInCloud(newCat);
    dom.inputNewCategoryName.value = "";
    showToast(`已新增種類「${newCat}」！`, "success");
    await loadCloudData();
    renderCategoryManageList();
  } catch (err) {
    handleFirestoreWriteError(err, "新增種類");
  }
}

// ============================================================================
// 14. 事件監聽綁定與啟動
// ============================================================================
function bindEvents() {
  // 音效開關
  dom.btnSoundToggle.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    dom.btnSoundToggle.setAttribute("aria-pressed", String(state.soundEnabled));
    dom.soundToggleLabel.textContent = state.soundEnabled ? "音效開" : "已靜音";
    dom.btnSoundToggle.firstElementChild.textContent = state.soundEnabled ? "🔊" : "🔇";
    if (state.soundEnabled) playTickSound(820);
  });

  // 站主 Google 登入 / 登出
  dom.btnAuthAction.addEventListener("click", handleAuthClick);

  // 抽籤模式切換（抽餐廳 vs 只抽種類）
  [dom.tabModeRestaurant, dom.tabModeCategory].forEach((tab) => {
    tab.addEventListener("click", () => {
      if (state.isSpinning) return;
      const nextMode = tab.dataset.mode;
      if (nextMode === state.drawMode) return;
      state.drawMode = nextMode;
      state.selectedCategories = new Set();
      state.lastDrawnKey = null;
      refreshDrawArea();
    });
  });

  // 價格分類篩選
  document.querySelectorAll(".price-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isSpinning) return;
      state.selectedPrice = btn.dataset.price;
      refreshDrawArea();
    });
  });

  // 餐點種類全選 / 重設
  dom.btnCatSelectAll.addEventListener("click", () => {
    if (state.isSpinning) return;
    state.selectedCategories = new Set(state.categories);
    refreshDrawArea();
  });

  dom.btnCatClear.addEventListener("click", () => {
    if (state.isSpinning) return;
    state.selectedCategories = new Set();
    refreshDrawArea();
  });

  // 避免重複抽到上一家
  dom.chkExcludeLast.addEventListener("change", () => {
    state.excludeLast = dom.chkExcludeLast.checked;
  });

  // 轉盤 / 拉霸機切換
  [dom.btnMachineWheel, dom.btnMachineSlot].forEach((pill) => {
    pill.addEventListener("click", () => {
      if (state.isSpinning) return;
      state.machineType = pill.dataset.machine;
      refreshDrawArea();
    });
  });

  // 啟動轉盤 / 拉霸
  dom.btnSpinWheel.addEventListener("click", spinWheel);
  dom.btnWheelCenter.addEventListener("click", spinWheel);
  dom.btnSpinSlot.addEventListener("click", spinSlotMachine);
  dom.btnSlotLever.addEventListener("click", spinSlotMachine);

  // 上次抽中快速查看
  dom.btnReopenResult.addEventListener("click", () => {
    if (state.lastResult) showResultModal(state.lastResult);
  });

  // 清單管理按鈕
  dom.btnAddRestaurant.addEventListener("click", () => openRestaurantModal(null));
  dom.btnManageCategories.addEventListener("click", openCategoryModal);
  dom.btnSeedDemo.addEventListener("click", seedDemoRestaurantsToCloud);

  // 清單搜尋與篩選
  dom.listSearchInput.addEventListener("input", () => {
    state.listSearch = dom.listSearchInput.value;
    renderRestaurantList();
  });
  dom.listFilterCategory.addEventListener("change", () => {
    state.listCategory = dom.listFilterCategory.value;
    renderRestaurantList();
  });
  dom.listFilterPrice.addEventListener("change", () => {
    state.listPrice = dom.listFilterPrice.value;
    renderRestaurantList();
  });

  // 餐廳表單與菜單列
  dom.btnAddMenuRow.addEventListener("click", () => addMenuRowEditor());
  dom.restaurantForm.addEventListener("submit", handleRestaurantFormSubmit);

  // 種類新增表單
  dom.categoryAddForm.addEventListener("submit", handleCategoryAddSubmit);

  // 通用關閉 Modal（按鈕、點背景、按 Escape）
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  [dom.resultModal, dom.restaurantModal, dom.categoryModal].forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      [dom.resultModal, dom.restaurantModal, dom.categoryModal].forEach((m) => {
        if (!m.hidden) closeModal(m);
      });
    }
  });
}

function boot() {
  bindEvents();
  refreshAllViews();
  initFirebase();
}

boot();
