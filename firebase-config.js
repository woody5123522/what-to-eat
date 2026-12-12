/**
 * ============================================================================
 * What to Eat（今天吃什麼）— Firebase 連線設定 (firebase-config.js)
 * ============================================================================
 *
 * 沿用專案：webset-594b3（與 keypulse-hub 共用同一個 Firebase 專案，
 * 但資料存放在完全獨立的 `meal_restaurants` 與 `meal_categories` 集合中，
 * 不會影響原有的 `keyboard_news` 集合。）
 *
 * 【資安說明（OWASP）】
 * - Firebase Web Client 設定值（apiKey / projectId / appId）為官方設計的公開前端識別碼。
 * - 實際資料庫寫入安全完全由伺服端 `firestore.rules` 強制把關：
 *     * 模式 A：公開唯讀（免登入可瀏覽與抽籤），僅限站主本人 Google 登入後才可新增／編輯／刪除。
 * - 請確認 Google Cloud Console → API 和服務 → 憑證 → Web API Key 已設定：
 *     1. HTTP 參照網址白名單：`https://woody5123522.github.io/*`
 *     2. API 限制：勾選「Cloud Firestore API」、「Firebase App Check API」、「Identity Toolkit API」
 */

export const firebaseConfig = {
  apiKey: "AIzaSyAXRC0ZMW_Q6WabpxIxG3zpRh0K44YKrxE",
  authDomain: "webset-594b3.firebaseapp.com",
  projectId: "webset-594b3",
  storageBucket: "webset-594b3.firebasestorage.app",
  messagingSenderId: "848756849788",
  appId: "1:848756849788:web:96ce59cf37ba4c469f1df9",
};

/**
 * Firebase App Check 防機器人設定（沿用 webset-594b3 的 reCAPTCHA Enterprise）
 */
export const APP_CHECK_PROVIDER = "recaptcha_enterprise"; // "recaptcha_v3" | "recaptcha_enterprise"
export const RECAPTCHA_SITE_KEY = "6LeB_z8uAAAAANHbSOZGZ4VKFJ8ba_A64tsswIwW";

/**
 * Firestore 集合名稱（獨立於 keypulse-hub 的 keyboard_news）
 */
export const COLLECTIONS = {
  RESTAURANTS: "meal_restaurants",
  CATEGORIES: "meal_categories",
};

export function isFirebaseConfigured() {
  const requiredFields = ["apiKey", "authDomain", "projectId", "appId"];
  return requiredFields.every((key) => {
    const val = firebaseConfig[key];
    return typeof val === "string" && val.trim().length > 0 && !val.includes("PASTE_");
  });
}

export function isAppCheckConfigured() {
  return (
    typeof RECAPTCHA_SITE_KEY === "string" &&
    RECAPTCHA_SITE_KEY.trim().length > 0 &&
    !RECAPTCHA_SITE_KEY.includes("PASTE_")
  );
}
