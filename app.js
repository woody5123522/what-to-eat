/**
 * ============================================================================
 * What to Eat（今天吃什麼）— 前端核心邏輯 (app.js)
 * ============================================================================
 * - 分類架構：
 *     * 地區（region）：竹北 / 三峽
 *     * 用餐時段（mealTime）：早餐 / 午晚餐
 *     * 餐點種類（foodType）：麵食 / 飯食 / 炸物（精簡大類，亦可自訂）
 *     * 價格分類（priceTier）：$150 以下 / $150 – $300
 * - Firestore 相容編碼：
 *     * 將「地區|時段|種類」（如 `竹北|午晚餐|飯食`）存於原有 `category` 欄位，
 *       無需修改 Firebase Console 既有的 `firestore.rules` 即可立即生效。
 *     * 偵測到雲端有舊格式餐廳時，會先依店名／舊分類／菜單關鍵字自動對應顯示，
 *       並在站主登入狀態下自動將舊資料同步更新為新分類寫回 Firestore。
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
// 1. 常數、分類定義與範例資料
// ============================================================================
const REGIONS = ["竹北", "三峽"];
const MEAL_TIMES = ["早餐", "午晚餐"];
const DEFAULT_CATEGORIES = ["麵食", "飯食", "炸物"];

const LEGACY_CATEGORY_NAMES = new Set([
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
  "泰式",
  "泰式料理",
  "西式",
  "西式麵食",
  "義大利麵",
  "義式",
  "日式",
  "韓式",
  "中式",
  "港式",
  "美式",
  "越式",
  "早午餐",
  "早餐",
  "午晚餐",
  "便當",
  "小吃",
  "速食",
]);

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
    region: "竹北",
    mealTime: "午晚餐",
    foodType: "飯食",
    category: "竹北|午晚餐|飯食",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%AB%B9%E5%8C%97%20%E6%8E%92%E9%AA%A8%E4%BE%BF%E7%95%B6",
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
    region: "三峽",
    mealTime: "午晚餐",
    foodType: "麵食",
    category: "三峽|午晚餐|麵食",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E4%B8%89%E5%B3%BD%20%E7%89%9B%E8%82%89%E9%BA%B5",
    menuItems: [
      { item: "紅燒半筋半肉麵", price: "210" },
      { item: "清燉牛肉麵", price: "180" },
      { item: "高麗菜鮮肉水餃（10 顆）", price: "85" },
    ],
    note: "免費加湯加酸菜，麵條可選寬麵或拉麵。",
  },
  {
    id: "demo-3",
    name: "晨光手作蛋餅吐司",
    region: "三峽",
    mealTime: "早餐",
    foodType: "麵食",
    category: "三峽|早餐|麵食",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E4%B8%89%E5%B3%BD%20%E6%97%A9%E9%A4%90%E5%BA%97",
    menuItems: [
      { item: "酥皮起司蛋餅", price: "60" },
      { item: "黑胡椒鐵板麵加蛋", price: "75" },
      { item: "鮮奶茶（大）", price: "45" },
    ],
    note: "營業到下午 1 點，蛋餅現煎外酥內軟。",
  },
  {
    id: "demo-4",
    name: "竹北手作紫米飯糰",
    region: "竹北",
    mealTime: "早餐",
    foodType: "飯食",
    category: "竹北|早餐|飯食",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%AB%B9%E5%8C%97%20%E9%A3%AF%E7%B3%B0",
    menuItems: [
      { item: "招牌滷蛋肉鬆紫米飯糰", price: "55" },
      { item: "鮪魚起司飯糰", price: "65" },
      { item: "無糖豆漿（大）", price: "25" },
    ],
    note: "份量紮實，吃一顆撐到中午。",
  },
  {
    id: "demo-5",
    name: "金脆現炸厚切雞排",
    region: "三峽",
    mealTime: "午晚餐",
    foodType: "炸物",
    category: "三峽|午晚餐|炸物",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E4%B8%89%E5%B3%BD%20%E9%9B%9E%E6%8E%92",
    menuItems: [
      { item: "招牌厚切雞排", price: "90" },
      { item: "無骨鹽酥雞", price: "65" },
      { item: "手工甜不辣", price: "40" },
    ],
    note: "現點現炸，可選梅粉或蒜味胡椒。",
  },
  {
    id: "demo-6",
    name: "匠心豚骨拉麵屋",
    region: "竹北",
    mealTime: "午晚餐",
    foodType: "麵食",
    category: "竹北|午晚餐|麵食",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%AB%B9%E5%8C%97%20%E6%8B%89%E9%BA%B5",
    menuItems: [
      { item: "濃厚豚骨叉燒拉麵", price: "240" },
      { item: "黑蒜油豚骨拉麵", price: "260" },
      { item: "溏心蛋", price: "35" },
    ],
    note: "內用可免費加半球麵，湯頭濃淡可客製。",
  },
  {
    id: "demo-7",
    name: "北大泰式打拋豬飯",
    region: "三峽",
    mealTime: "午晚餐",
    foodType: "飯食",
    category: "三峽|午晚餐|飯食",
    priceTier: "under150",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E4%B8%89%E5%B3%BD%20%E6%89%93%E6%8B%8B%E8%B1%AC",
    menuItems: [
      { item: "泰式打拋豬飯（附荷包蛋）", price: "120" },
      { item: "綠咖哩雞肉飯", price: "145" },
      { item: "泰式奶茶", price: "50" },
    ],
    note: "辣度可調整，非常下飯。",
  },
  {
    id: "demo-8",
    name: "竹北酥脆美式炸雞",
    region: "竹北",
    mealTime: "午晚餐",
    foodType: "炸物",
    category: "竹北|午晚餐|炸物",
    priceTier: "150to300",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%E7%AB%B9%E5%8C%97%20%E7%82%B8%E9%9B%9E",
    menuItems: [
      { item: "無骨炸雞腿餐（附薯條＋飲料）", price: "195" },
      { item: "洋蔥圈", price: "65" },
      { item: "蜂蜜芥末雞塊（8塊）", price: "110" },
    ],
    note: "剛炸起來皮脆多汁，適合想吃炸物解饞。",
  },
];

// ============================================================================
// 2. 新版分類編碼與舊資料智慧對應引擎（地區 × 時段 × 麵食/飯食/炸物）
// ============================================================================
function encodeStructuredCategory(region, mealTime, foodType) {
  const safeRegion = REGIONS.includes(region) ? region : "竹北";
  const safeTime = MEAL_TIMES.includes(mealTime) ? mealTime : "午晚餐";
  const safeFood = String(foodType || "飯食").replace(/\|/g, "").trim().slice(0, 12) || "飯食";
  return `${safeRegion}|${safeTime}|${safeFood}`;
}

function detectRegionFromText(text) {
  const t = String(text || "");
  if (/三峽|北大|學勤|大德|國慶|三樹|恩主公|台北大學|臺北大學|大義路|復興路/.test(t)) {
    return { region: "三峽", guessed: false };
  }
  if (/竹北|新竹|光明|文興|博愛|自強|勝利|縣政|嘉豐|六家|竹科/.test(t)) {
    return { region: "竹北", guessed: false };
  }
  // 預設先歸在三峽（使用者可直接在卡片上一鍵切換成竹北）
  return { region: "三峽", guessed: true };
}

function detectMealTimeFromText(oldCategory, fullText) {
  if (oldCategory === "早餐" || oldCategory === "早午餐輕食" || oldCategory === "早午餐") {
    return "早餐";
  }
  if (
    /早餐|早午餐|蛋餅|吐司|三明治|豆漿|燒餅|油條|飯糰|美而美|麥味登|拉亞|弘爺|晨間|早安|永和豆漿|蘿蔔糕/.test(
      fullText
    )
  ) {
    return "早餐";
  }
  return "午晚餐";
}

function matchFoodTypeKeyword(text) {
  const t = String(text || "");
  if (
    /炸物|炸雞|鹹酥雞|鹽酥雞|雞排|麥當勞|肯德基|kfc|摩斯|漢堡王|胖老爹|頂呱呱|派克|繼光|唐揚|天婦羅|薯條|薯餅|雞塊|可樂餅|甜不辣|酥炸|卡拉雞/i.test(
      t
    )
  ) {
    return "炸物";
  }
  if (
    /麵|拉麵|義大利麵|義麵|烏龍|米粉|冬粉|河粉|粄條|意麵|陽春麵|牛肉麵|乾麵|涼麵|拌麵|湯麵|鍋燒|水餃|煎餃|鍋貼|炒麵|鐵板麵|蛋餅|吐司|漢堡|三明治|蔥油餅|燒餅|包子|饅頭|披薩|pasta/i.test(
      t
    )
  ) {
    return "麵食";
  }
  if (
    /飯|便當|丼|咖哩|燉飯|炒飯|滷肉|魯肉|雞肉飯|排骨|雞腿|控肉|燴飯|拌飯|打拋|泰式|燒臘|壽司|粥|飯糰|鍋|牛排|簡餐/.test(
      t
    )
  ) {
    return "飯食";
  }
  return "";
}

function classifyRestaurantRecord(raw) {
  const rawCat = String(raw.category || "").trim();
  const menuText = (raw.menuItems || []).map((m) => `${m.item || ""}`).join(" ");
  const fullText = `${raw.name || ""} ${rawCat} ${menuText} ${raw.note || ""}`;

  // 已符合新格式「地區|時段|種類」
  const parts = rawCat.split("|").map((s) => s.trim());
  if (parts.length === 3 && REGIONS.includes(parts[0]) && MEAL_TIMES.includes(parts[1]) && parts[2]) {
    return {
      region: parts[0],
      mealTime: parts[1],
      foodType: parts[2],
      encodedCategory: encodeStructuredCategory(parts[0], parts[1], parts[2]),
      needsMigration: false,
      regionGuessed: false,
    };
  }

  // 2段格式（時段|種類）或其他舊格式 → 自動智慧對應
  let regionInfo = detectRegionFromText(`${raw.name || ""} ${raw.note || ""} ${raw.mapUrl || ""}`);
  let mealTime = detectMealTimeFromText(rawCat, fullText);
  let foodType = "";

  if (parts.length === 2 && MEAL_TIMES.includes(parts[0]) && parts[1]) {
    mealTime = parts[0];
    foodType = DEFAULT_CATEGORIES.includes(parts[1])
      ? parts[1]
      : matchFoodTypeKeyword(parts[1]) || parts[1];
  } else if (DEFAULT_CATEGORIES.includes(rawCat)) {
    foodType = rawCat;
  } else {
    // 優先序：1. 店名關鍵字 → 2. 舊分類對應 → 3. 菜單與備註關鍵字 → 4. 預設值
    foodType = matchFoodTypeKeyword(raw.name || "");
    if (!foodType) {
      if (rawCat === "速食炸物") foodType = "炸物";
      else if (rawCat === "麵食水餃") foodType = "麵食";
      else if (rawCat === "便當快餐") foodType = "飯食";
    }
    if (!foodType) {
      foodType = matchFoodTypeKeyword(`${menuText} ${raw.note || ""}`);
    }
    if (!foodType) {
      foodType = mealTime === "早餐" ? "麵食" : "飯食";
    }
  }

  return {
    region: regionInfo.region,
    mealTime,
    foodType,
    encodedCategory: encodeStructuredCategory(regionInfo.region, mealTime, foodType),
    needsMigration: true,
    regionGuessed: regionInfo.guessed,
  };
}

// ============================================================================
// 3. 應用程式全域狀態
// ============================================================================
const state = {
  fb: null,
  db: null,
  auth: null,
  user: null,
  syncMode: "loading", // "loading" | "live" | "demo"
  migrationAttempted: false,

  restaurants: [],
  categories: [...DEFAULT_CATEGORIES], // 大類：麵食、飯食、炸物 (+ 自訂)
  cloudCategoryDocs: new Map(), // categoryName -> docId
  legacyCategoryDocIds: [], // 需清理的舊版細分種類文件 ID

  // 抽籤篩選設定
  drawMode: "restaurant", // "restaurant" | "category"
  machineType: "wheel", // "wheel" | "slot"
  selectedRegion: "all", // "all" | "竹北" | "三峽"
  selectedMealTime: "all", // "all" | "早餐" | "午晚餐"
  selectedPrice: "all", // "all" | "under150" | "150to300"
  selectedCategories: new Set(),
  excludeLast: true,
  soundEnabled: true,

  // 轉盤／拉霸狀態
  isSpinning: false,
  wheelAngle: 0,
  lastDrawnKey: null,
  lastResult: null,

  // 清單篩選
  listSearch: "",
  listRegion: "all",
  listMealTime: "all",
  listCategory: "all",
  listPrice: "all",
};

// ============================================================================
// 4. 安全工具函式（XSS 防護與 URL 協定白名單）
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
  const q = encodeURIComponent(`${restaurant?.region || ""} ${restaurant?.name || ""}`.trim());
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

function getRegionBadgeHtml(region) {
  const cls = region === "竹北" ? "badge-region-zhubei" : "badge-region-sanxia";
  return `<span class="badge ${cls}">📍 ${escapeHtml(region)}</span>`;
}

function getMealTimeBadgeHtml(mealTime) {
  const isBreakfast = mealTime === "早餐";
  const cls = isBreakfast ? "badge-time-breakfast" : "badge-time-lunch-dinner";
  const icon = isBreakfast ? "☀️" : "🌙";
  return `<span class="badge ${cls}">${icon} ${escapeHtml(mealTime)}</span>`;
}

function getFoodTypeLabel(foodType) {
  if (foodType === "麵食") return "🍜 麵食";
  if (foodType === "飯食") return "🍚 飯食";
  if (foodType === "炸物") return "🍗 炸物";
  return foodType;
}

// ============================================================================
// 5. Web Audio 輕量合成音效引擎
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
  const notes = [523.25, 659.25, 783.99, 1046.5];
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
// 6. 輕量慶祝彩紙特效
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
// 7. DOM 參考與 Toast / Banner 工具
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
  slotSubRegion: document.getElementById("slot-sub-region"),
  slotSubTime: document.getElementById("slot-sub-time"),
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
  listFilterRegion: document.getElementById("list-filter-region"),
  listFilterTime: document.getElementById("list-filter-time"),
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
  }, 3600);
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
// 8. Firebase 初始化、雲端讀取與舊資料自動遷移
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
      if (state.user && state.syncMode === "live" && !state.migrationAttempted) {
        autoMigrateLegacyDataIfOwner();
      }
    });

    await loadCloudData();
  } catch (err) {
    console.error("Firebase 初始化失敗：", err);
    enableDemoFallback("無法連線至 Cloud Firestore，已切換為範例預覽模式，你仍可先試玩轉盤與拉霸！");
  }
}

function enableDemoFallback(reasonText) {
  setSyncBadge("demo", "範例預覽模式");
  state.restaurants = DEMO_RESTAURANTS.map((r) => ({ ...r, needsMigration: false }));
  state.categories = [...DEFAULT_CATEGORIES];
  state.selectedCategories = new Set();
  showStatusBanner("目前為範例預覽模式", reasonText, [
    {
      label: "重新嘗試連線雲端",
      className: "btn btn-soft btn-sm",
      onClick: () => loadCloudData(),
    },
  ]);
  refreshAllViews();
}

async function loadCloudData(preserveBanner = false) {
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
      const base = {
        id: docSnap.id,
        name: String(d.name || "未命名餐廳"),
        category: String(d.category || ""),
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
      };
      const classified = classifyRestaurantRecord(base);
      loadedRestaurants.push({
        ...base,
        region: classified.region,
        mealTime: classified.mealTime,
        foodType: classified.foodType,
        encodedCategory: classified.encodedCategory,
        needsMigration: classified.needsMigration,
        regionGuessed: classified.regionGuessed,
      });
    });

    const catMap = new Map();
    const legacyDocIds = [];
    const catSet = new Set(DEFAULT_CATEGORIES);

    catSnap.forEach((docSnap) => {
      const name = String(docSnap.data()?.name || "").trim();
      if (!name) return;
      if (LEGACY_CATEGORY_NAMES.has(name) || name.includes("|")) {
        legacyDocIds.push(docSnap.id);
      } else {
        catMap.set(name, docSnap.id);
        catSet.add(name);
      }
    });

    loadedRestaurants.forEach((r) => {
      if (r.foodType && !LEGACY_CATEGORY_NAMES.has(r.foodType)) {
        catSet.add(r.foodType);
      }
    });

    state.restaurants = loadedRestaurants;
    state.cloudCategoryDocs = catMap;
    state.legacyCategoryDocIds = legacyDocIds;
    state.categories = Array.from(catSet);

    setSyncBadge("live", "☁️ 雲端同步中");
    if (!preserveBanner) {
      hideStatusBanner();
    }
    updateSeedButtonVisibility();
    refreshAllViews();

    // 若站主已登入且資料庫有舊分類餐廳，自動遷移寫回雲端
    const hasLegacy =
      loadedRestaurants.some((r) => r.needsMigration) || legacyDocIds.length > 0;
    if (hasLegacy) {
      if (state.user && !state.migrationAttempted) {
        await autoMigrateLegacyDataIfOwner();
      } else if (!state.user) {
        const count = loadedRestaurants.filter((r) => r.needsMigration).length;
        if (count > 0) {
          showStatusBanner(
            `偵測到 ${count} 家舊分類餐廳（畫面已自動套用新分類預覽）`,
            "點右上角「站主登入」後，系統會自動把雲端資料庫內的舊分類同步更新為新格式（竹北/三峽 × 早餐/午晚餐 × 麵食/飯食/炸物）。"
          );
        }
      }
    }
  } catch (err) {
    console.warn("讀取 Cloud Firestore 失敗：", err);
    if (err?.code === "permission-denied") {
      enableDemoFallback(
        "請確認 Firebase Console 的 firestore.rules 已貼上並發佈，即可啟用雲端同步。"
      );
    } else {
      enableDemoFallback("讀取雲端資料庫時發生錯誤，已先載入範例餐廳讓你體驗轉盤與拉霸機。");
    }
  }
}

async function autoMigrateLegacyDataIfOwner() {
  if (!state.user || state.syncMode !== "live" || !state.fb) return;
  const legacyList = state.restaurants.filter((r) => r.needsMigration);
  const legacyCatIds = [...state.legacyCategoryDocIds];

  if (legacyList.length === 0 && legacyCatIds.length === 0) return;

  state.migrationAttempted = true;
  const { fsMod } = state.fb;
  const migratedSummaries = [];
  let hadGuessedRegion = false;

  try {
    for (const r of legacyList) {
      const ref = fsMod.doc(state.db, COLLECTIONS.RESTAURANTS, r.id);
      await fsMod.setDoc(ref, {
        name: r.name,
        category: r.encodedCategory,
        priceTier: r.priceTier,
        mapUrl: r.mapUrl,
        menuItems: r.menuItems,
        note: r.note,
        createdAt: r.createdAt || fsMod.serverTimestamp(),
        updatedAt: fsMod.serverTimestamp(),
      });
      migratedSummaries.push(`${r.name}（${r.region}・${r.mealTime}・${r.foodType}）`);
      if (r.regionGuessed) hadGuessedRegion = true;
    }

    for (const docId of legacyCatIds) {
      await fsMod.deleteDoc(fsMod.doc(state.db, COLLECTIONS.CATEGORIES, docId));
    }

    if (migratedSummaries.length > 0) {
      const regionHint = hadGuessedRegion
        ? "（原本未寫地址的店家先預設歸在「三峽」，可直接在卡片上點「切換地區」一秒改為竹北）"
        : "";
      showStatusBanner(
        `✅ 已自動將雲端 ${migratedSummaries.length} 家舊餐廳轉換為新分類！`,
        `${migratedSummaries.join("、")}${regionHint}`,
        [
          {
            label: "知道了，關閉提示",
            className: "btn btn-soft btn-sm",
            onClick: () => hideStatusBanner(),
          },
        ]
      );
      showToast(`已自動更新雲端 ${migratedSummaries.length} 家餐廳為新分類！`, "success");
    }

    await loadCloudData(true);
  } catch (err) {
    state.migrationAttempted = false;
    handleFirestoreWriteError(err, "自動遷移舊分類資料");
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

async function ensureCategoryInCloud(foodTypeName) {
  const clean = String(foodTypeName || "").replace(/\|/g, "").trim().slice(0, 12);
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
  await ensureCategoryInCloud(payload.foodType);

  const encodedCategory = encodeStructuredCategory(
    payload.region,
    payload.mealTime,
    payload.foodType
  );

  if (editingId) {
    const ref = fsMod.doc(state.db, COLLECTIONS.RESTAURANTS, editingId);
    const existing = state.restaurants.find((r) => r.id === editingId);
    await fsMod.setDoc(ref, {
      name: payload.name,
      category: encodedCategory,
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
      category: encodedCategory,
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

async function quickToggleRestaurantRegion(restaurant) {
  if (!requireOwnerForWrite()) return;
  const nextRegion = restaurant.region === "竹北" ? "三峽" : "竹北";
  try {
    await saveRestaurantToCloud(
      {
        name: restaurant.name,
        region: nextRegion,
        mealTime: restaurant.mealTime,
        foodType: restaurant.foodType,
        priceTier: restaurant.priceTier,
        mapUrl: restaurant.mapUrl,
        menuItems: restaurant.menuItems,
        note: restaurant.note,
      },
      restaurant.id
    );
    showToast(`已將「${restaurant.name}」地區改為「${nextRegion}」！`, "success");
  } catch (err) {
    handleFirestoreWriteError(err, "切換地區");
  }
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
    showToast("已成功匯入 8 家範例餐廳到雲端（含竹北＆三峽、早餐＆午晚餐）！", "success");
    await loadCloudData();
  } catch (err) {
    handleFirestoreWriteError(err, "匯入範例餐廳");
  } finally {
    dom.btnSeedDemo.disabled = false;
    dom.btnSeedDemo.textContent = "✨ 匯入範例餐廳到雲端";
  }
}

// ============================================================================
// 9. 候選名單計算（地區 × 時段 × 價格 × 餐點種類）
// ============================================================================
function matchesBaseFilters(restaurant, { includePrice = true } = {}) {
  const matchRegion =
    state.selectedRegion === "all" || restaurant.region === state.selectedRegion;
  const matchTime =
    state.selectedMealTime === "all" || restaurant.mealTime === state.selectedMealTime;
  const matchPrice =
    !includePrice || state.selectedPrice === "all" || restaurant.priceTier === state.selectedPrice;
  return matchRegion && matchTime && matchPrice;
}

function getRestaurantCountByFoodType(foodType) {
  return state.restaurants.filter(
    (r) =>
      r.foodType === foodType &&
      matchesBaseFilters(r, { includePrice: state.drawMode === "restaurant" })
  ).length;
}

function getDrawCandidates() {
  if (state.drawMode === "category") {
    const activeCats =
      state.selectedCategories.size > 0
        ? state.categories.filter((c) => state.selectedCategories.has(c))
        : [...state.categories];
    return activeCats.map((foodType) => ({
      key: `cat:${foodType}`,
      label: getFoodTypeLabel(foodType),
      category: foodType,
      count: getRestaurantCountByFoodType(foodType),
    }));
  }

  return state.restaurants
    .filter((r) => {
      if (!matchesBaseFilters(r, { includePrice: true })) return false;
      return state.selectedCategories.size === 0 || state.selectedCategories.has(r.foodType);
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
// 10. 幸運大轉盤繪製與精準物理旋轉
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

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(startAngle + sliceAngle / 2);

    const fontSize = count <= 4 ? 40 : count <= 8 ? 32 : count <= 14 ? 26 : 21;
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
// 11. 趣味拉霸機（四格副滾軸：地區・時段・種類・價位 ＋ 主滾軸）
// ============================================================================
const SLOT_ITEM_HEIGHT = 74;

function renderSlotIdle(candidates = getDrawCandidates()) {
  if (state.drawMode === "category") {
    dom.slotMarqueeTitle.textContent = "CATEGORY SLOT · 抽種類";
    dom.slotSubReels.hidden = true;
  } else {
    dom.slotMarqueeTitle.textContent = "LUCKY MEAL SLOT · 抽餐廳";
    dom.slotSubReels.hidden = false;
    dom.slotSubRegion.textContent =
      state.selectedRegion === "all" ? "竹北/三峽" : state.selectedRegion;
    dom.slotSubTime.textContent =
      state.selectedMealTime === "all" ? "早/午晚" : state.selectedMealTime;
    dom.slotSubCategory.textContent =
      state.selectedCategories.size === 0
        ? "全部種類"
        : state.selectedCategories.size === 1
          ? Array.from(state.selectedCategories)[0]
          : `已選 ${state.selectedCategories.size} 種`;
    dom.slotSubPrice.textContent =
      state.selectedPrice === "all" ? "全部價格" : getPriceMeta(state.selectedPrice).shortLabel;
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

  playLeverSound();
  dom.btnSlotLever.classList.add("is-pulled");
  dom.slotCabinet.classList.add("is-spinning");
  setTimeout(() => {
    dom.btnSlotLever.classList.remove("is-pulled");
  }, 380);

  const winnerIndex = pickWinnerIndex(candidates);
  const winner = candidates[winnerIndex];

  const TOTAL_STEPS = 34;
  const stripLabels = [];
  for (let i = 0; i < TOTAL_STEPS; i += 1) {
    const randItem = candidates[Math.floor(Math.random() * candidates.length)];
    stripLabels.push(randItem.label);
  }
  stripLabels.push(winner.label);
  const trailingItem = candidates[(winnerIndex + 1) % candidates.length];
  stripLabels.push(trailingItem.label);

  dom.slotReelTrack.style.transform = "translateY(0px)";
  dom.slotReelTrack.innerHTML = stripLabels
    .map((lbl) => `<div class="slot-reel-item">${escapeHtml(lbl)}</div>`)
    .join("");

  const targetOffset = (TOTAL_STEPS - 1) * SLOT_ITEM_HEIGHT;
  const duration = 3400;
  const startTime = performance.now();

  let lastStep = 0;
  let lockedRegion = false;
  let lockedTime = false;
  let lockedCat = false;
  let lockedPrice = false;
  let lastSubShuffle = 0;

  const uniqueCats = Array.from(
    new Set(candidates.map((c) => c.restaurant?.foodType || c.category))
  );
  const priceLabels = ["$150以下", "$150–300"];

  function animate(now) {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / duration, 1);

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

    if (state.drawMode === "restaurant" && winner.restaurant) {
      if (now - lastSubShuffle > 75) {
        lastSubShuffle = now;
        if (!lockedRegion) {
          dom.slotSubRegion.textContent = REGIONS[Math.floor(Math.random() * REGIONS.length)];
        }
        if (!lockedTime) {
          dom.slotSubTime.textContent = MEAL_TIMES[Math.floor(Math.random() * MEAL_TIMES.length)];
        }
        if (!lockedCat) {
          dom.slotSubCategory.textContent =
            uniqueCats[Math.floor(Math.random() * uniqueCats.length)] || winner.restaurant.foodType;
        }
        if (!lockedPrice) {
          dom.slotSubPrice.textContent =
            priceLabels[Math.floor(Math.random() * priceLabels.length)];
        }
      }

      if (t >= 0.45 && !lockedRegion) {
        lockedRegion = true;
        dom.slotSubRegion.textContent = winner.restaurant.region;
        playLockSound(660);
      }
      if (t >= 0.6 && !lockedTime) {
        lockedTime = true;
        dom.slotSubTime.textContent = winner.restaurant.mealTime;
        playLockSound(740);
      }
      if (t >= 0.74 && !lockedCat) {
        lockedCat = true;
        dom.slotSubCategory.textContent = winner.restaurant.foodType;
        playLockSound(880);
      }
      if (t >= 0.86 && !lockedPrice) {
        lockedPrice = true;
        dom.slotSubPrice.textContent = getPriceMeta(winner.restaurant.priceTier).shortLabel;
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
// 12. 抽中結果揭曉視窗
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
    dom.lastResultMeta.textContent = `${r.region} · ${r.mealTime} · ${r.foodType} · ${priceMeta.label}`;
    dom.lastResultMapLink.href = getSafeMapLink(r);
    dom.lastResultMapLink.hidden = false;
    dom.btnReopenResult.textContent = "查看菜單與詳情";
  } else {
    const c = state.lastResult.data;
    const count = getRestaurantCountByFoodType(c.category);
    dom.lastResultName.textContent = getFoodTypeLabel(c.category);
    dom.lastResultMeta.textContent = `餐點種類（符合目前條件共 ${count} 家）`;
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
      ${getRegionBadgeHtml(r.region)}
      ${getMealTimeBadgeHtml(r.mealTime)}
      <span class="badge badge-category">${escapeHtml(getFoodTypeLabel(r.foodType))}</span>
      <span class="badge ${priceMeta.badgeClass}">${escapeHtml(priceMeta.label)}</span>
    `;
    dom.resultModalEyebrow.textContent = "🎉 今天就吃這家！";
    dom.resultModalTitle.textContent = r.name;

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
    const catName = result.data.category;
    const matchedCount = state.restaurants.filter(
      (r) => r.foodType === catName && matchesBaseFilters(r, { includePrice: false })
    ).length;

    const filterContext = [
      state.selectedRegion !== "all" ? state.selectedRegion : "",
      state.selectedMealTime !== "all" ? state.selectedMealTime : "",
    ]
      .filter(Boolean)
      .join("・");

    dom.resultModalBadges.innerHTML = `
      ${state.selectedRegion !== "all" ? getRegionBadgeHtml(state.selectedRegion) : ""}
      ${state.selectedMealTime !== "all" ? getMealTimeBadgeHtml(state.selectedMealTime) : ""}
      <span class="badge badge-category">餐點種類抽籤結果</span>
    `;
    dom.resultModalEyebrow.textContent = "🎲 這一餐就吃這個種類！";
    dom.resultModalTitle.textContent = getFoodTypeLabel(catName);

    dom.resultMenuSection.hidden = true;
    dom.resultCategoryDesc.hidden = false;
    dom.resultCategoryDesc.textContent =
      matchedCount > 0
        ? `口袋名單中符合條件${filterContext ? `（${filterContext}）` : ""}的「${catName}」共有 ${matchedCount} 家，可以直接從裡面抽一家！`
        : `目前口袋名單裡還沒有符合條件的「${catName}」餐廳，可以直接搜尋附近店家！`;

    if (matchedCount > 0) {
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
      const q = encodeURIComponent(`${state.selectedRegion !== "all" ? state.selectedRegion : ""} ${catName}`.trim());
      const mapSearchBtn = document.createElement("a");
      mapSearchBtn.href = `https://www.google.com/maps/search/?api=1&query=${q}`;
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
// 13. 畫面渲染（篩選控制、機台、口袋名單卡片）
// ============================================================================
function renderModeAndMachineTabs() {
  const isRest = state.drawMode === "restaurant";
  dom.tabModeRestaurant.classList.toggle("is-active", isRest);
  dom.tabModeRestaurant.setAttribute("aria-selected", String(isRest));
  dom.tabModeCategory.classList.toggle("is-active", !isRest);
  dom.tabModeCategory.setAttribute("aria-selected", String(!isRest));

  dom.priceFilterGroup.hidden = !isRest;
  dom.categoryFilterHeading.textContent = isRest
    ? "🍜 餐點種類（不選代表全部，可複選）"
    : "🎲 要納入抽籤的餐點種類（不選代表全部）";

  document.querySelectorAll(".region-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.region === state.selectedRegion);
  });

  document.querySelectorAll(".meal-time-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.mealTime === state.selectedMealTime);
  });

  document.querySelectorAll(".price-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.price === state.selectedPrice);
  });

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
    const count = getRestaurantCountByFoodType(cat);
    const isSelected = state.selectedCategories.has(cat);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `chip-btn ${isSelected ? "is-selected" : ""}`;
    btn.setAttribute("aria-pressed", String(isSelected));
    btn.innerHTML = `<span>${escapeHtml(getFoodTypeLabel(cat))}</span><span class="chip-count">${count}</span>`;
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
    opt.textContent = getFoodTypeLabel(cat);
    dom.listFilterCategory.appendChild(opt);
  });
  dom.listFilterCategory.value = state.categories.includes(prevVal) ? prevVal : "all";
  state.listCategory = dom.listFilterCategory.value;
}

function renderRestaurantList() {
  dom.restaurantTotalBadge.textContent = `${state.restaurants.length} 家`;

  const keyword = state.listSearch.trim().toLowerCase();
  const filtered = state.restaurants.filter((r) => {
    const matchRegion = state.listRegion === "all" || r.region === state.listRegion;
    const matchTime = state.listMealTime === "all" || r.mealTime === state.listMealTime;
    const matchCat = state.listCategory === "all" || r.foodType === state.listCategory;
    const matchPrice = state.listPrice === "all" || r.priceTier === state.listPrice;
    if (!matchRegion || !matchTime || !matchCat || !matchPrice) return false;
    if (!keyword) return true;

    const menuStr = (r.menuItems || []).map((m) => `${m.item} ${m.price}`).join(" ");
    const haystack = `${r.name} ${r.region} ${r.mealTime} ${r.foodType} ${menuStr} ${r.note || ""}`.toLowerCase();
    return haystack.includes(keyword);
  });

  dom.restaurantGrid.innerHTML = "";
  dom.listEmptyState.hidden = filtered.length > 0;

  const canManage = Boolean(state.user) && state.syncMode === "live";

  filtered.forEach((r) => {
    const priceMeta = getPriceMeta(r.priceTier);
    const mapHref = getSafeMapLink(r);
    const hasCustomMap = Boolean(sanitizeHttpUrl(r.mapUrl));
    const otherRegion = r.region === "竹北" ? "三峽" : "竹北";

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
        ${getRegionBadgeHtml(r.region)}
        ${getMealTimeBadgeHtml(r.mealTime)}
        <span class="badge badge-category">${escapeHtml(getFoodTypeLabel(r.foodType))}</span>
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
          <button type="button" class="btn btn-soft btn-sm" data-action="flip-region">
            🔄 改為「${escapeHtml(otherRegion)}」
          </button>
          <div class="card-owner-actions">
            <button type="button" class="btn btn-outline btn-sm" data-action="edit">✏️ 編輯</button>
            <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete">🗑️ 刪除</button>
          </div>`
            : ""
        }
      </div>
    `;

    if (canManage) {
      card.querySelector('[data-action="flip-region"]')?.addEventListener("click", () => {
        quickToggleRestaurantRegion(r);
      });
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
// 14. 新增／編輯餐廳表單與餐點種類管理
// ============================================================================
function addMenuRowEditor(item = "", price = "") {
  const row = document.createElement("div");
  row.className = "menu-row-editor";
  row.innerHTML = `
    <input
      type="text"
      class="input-large menu-item-name"
      placeholder="品項名稱（例：招牌牛肉麵）"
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
    opt.textContent = getFoodTypeLabel(cat);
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
    dom.formCategory.value = editingRestaurant.foodType;
    dom.formMapUrl.value = editingRestaurant.mapUrl || "";
    dom.formNote.value = editingRestaurant.note || "";

    const regionRadio = dom.restaurantForm.querySelector(
      `input[name="region"][value="${editingRestaurant.region}"]`
    );
    if (regionRadio) regionRadio.checked = true;

    const timeRadio = dom.restaurantForm.querySelector(
      `input[name="mealTime"][value="${editingRestaurant.mealTime}"]`
    );
    if (timeRadio) timeRadio.checked = true;

    const priceRadio = dom.restaurantForm.querySelector(
      `input[name="priceTier"][value="${editingRestaurant.priceTier}"]`
    );
    if (priceRadio) priceRadio.checked = true;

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

    const defaultRegion = state.selectedRegion !== "all" ? state.selectedRegion : "竹北";
    const regionRadio = dom.restaurantForm.querySelector(
      `input[name="region"][value="${defaultRegion}"]`
    );
    if (regionRadio) regionRadio.checked = true;

    const defaultTime = state.selectedMealTime !== "all" ? state.selectedMealTime : "午晚餐";
    const timeRadio = dom.restaurantForm.querySelector(
      `input[name="mealTime"][value="${defaultTime}"]`
    );
    if (timeRadio) timeRadio.checked = true;

    const defaultPrice = dom.restaurantForm.querySelector('input[name="priceTier"][value="under150"]');
    if (defaultPrice) defaultPrice.checked = true;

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
  const region = dom.restaurantForm.querySelector('input[name="region"]:checked')?.value || "竹北";
  const mealTime =
    dom.restaurantForm.querySelector('input[name="mealTime"]:checked')?.value || "午晚餐";
  const customCat = dom.formNewCategory.value.replace(/\|/g, "").trim();
  const foodType = (customCat || dom.formCategory.value || "").trim();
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
  if (!foodType) {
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
        region: REGIONS.includes(region) ? region : "竹北",
        mealTime: MEAL_TIMES.includes(mealTime) ? mealTime : "午晚餐",
        foodType: foodType.slice(0, 12),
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
    const count = state.restaurants.filter((r) => r.foodType === cat).length;
    const isCloudCustom = state.cloudCategoryDocs.has(cat);

    const li = document.createElement("li");
    li.className = "category-manage-item";
    li.innerHTML = `
      <div>
        <span class="category-manage-name">${escapeHtml(getFoodTypeLabel(cat))}</span>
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
  const newCat = dom.inputNewCategoryName.value.replace(/\|/g, "").trim().slice(0, 12);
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
// 15. 事件監聽綁定與啟動
// ============================================================================
function bindEvents() {
  dom.btnSoundToggle.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    dom.btnSoundToggle.setAttribute("aria-pressed", String(state.soundEnabled));
    dom.soundToggleLabel.textContent = state.soundEnabled ? "音效開" : "已靜音";
    dom.btnSoundToggle.firstElementChild.textContent = state.soundEnabled ? "🔊" : "🔇";
    if (state.soundEnabled) playTickSound(820);
  });

  dom.btnAuthAction.addEventListener("click", handleAuthClick);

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

  // 地區篩選（竹北 / 三峽）
  document.querySelectorAll(".region-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isSpinning) return;
      state.selectedRegion = btn.dataset.region;
      state.lastDrawnKey = null;
      refreshDrawArea();
    });
  });

  // 用餐時段篩選（早餐 / 午晚餐）
  document.querySelectorAll(".meal-time-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isSpinning) return;
      state.selectedMealTime = btn.dataset.mealTime;
      state.lastDrawnKey = null;
      refreshDrawArea();
    });
  });

  // 價格分類篩選
  document.querySelectorAll(".price-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isSpinning) return;
      state.selectedPrice = btn.dataset.price;
      state.lastDrawnKey = null;
      refreshDrawArea();
    });
  });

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

  dom.chkExcludeLast.addEventListener("change", () => {
    state.excludeLast = dom.chkExcludeLast.checked;
  });

  [dom.btnMachineWheel, dom.btnMachineSlot].forEach((pill) => {
    pill.addEventListener("click", () => {
      if (state.isSpinning) return;
      state.machineType = pill.dataset.machine;
      refreshDrawArea();
    });
  });

  dom.btnSpinWheel.addEventListener("click", spinWheel);
  dom.btnWheelCenter.addEventListener("click", spinWheel);
  dom.btnSpinSlot.addEventListener("click", spinSlotMachine);
  dom.btnSlotLever.addEventListener("click", spinSlotMachine);

  dom.btnReopenResult.addEventListener("click", () => {
    if (state.lastResult) showResultModal(state.lastResult);
  });

  dom.btnAddRestaurant.addEventListener("click", () => openRestaurantModal(null));
  dom.btnManageCategories.addEventListener("click", openCategoryModal);
  dom.btnSeedDemo.addEventListener("click", seedDemoRestaurantsToCloud);

  // 清單搜尋與四重篩選
  dom.listSearchInput.addEventListener("input", () => {
    state.listSearch = dom.listSearchInput.value;
    renderRestaurantList();
  });
  dom.listFilterRegion.addEventListener("change", () => {
    state.listRegion = dom.listFilterRegion.value;
    renderRestaurantList();
  });
  dom.listFilterTime.addEventListener("change", () => {
    state.listMealTime = dom.listFilterTime.value;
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

  dom.btnAddMenuRow.addEventListener("click", () => addMenuRowEditor());
  dom.restaurantForm.addEventListener("submit", handleRestaurantFormSubmit);
  dom.categoryAddForm.addEventListener("submit", handleCategoryAddSubmit);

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
