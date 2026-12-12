# What to Eat｜今天吃什麼

淺色系、大字體、大按鈕的每日吃飯決策網站！結合 **幸運大轉盤** 與 **趣味拉霸機** 雙重互動抽籤體驗，搭配 **GitHub Pages × Google Cloud Firestore**，手機與電腦跨裝置同步你的口袋餐廳清單。

- **線上網址**：`https://woody5123522.github.io/what-to-eat/`

---

## 核心功能

1. **雙抽籤模式**
   - **抽具體餐廳**：依「餐點種類」（可複選）與「價格分類」（`$150 以下` / `$150 – $300`）篩選後開抽。
   - **只抽餐點種類**：完全沒靈感時先抽餐點種類，抽中後一鍵直接從該種類再抽一家餐廳。
2. **雙互動抽獎機一鍵切換**
   - **🎡 幸運大轉盤**：流暢減速旋轉、指針回彈撥片音效與彩紙慶祝。
   - **🎰 趣味拉霸機**：可下拉的互動拉桿、暖燈跑馬燈與「種類 → 價位 → 餐廳」三段揭曉感。
3. **完整菜單與一鍵地圖導航**
   - 每家餐廳支援結構化「菜單品項＋價格」、備註說明，與 Google Maps 網址一鍵跳轉（未填網址亦自動提供地圖搜尋連結）。
4. **模式 A 安全雲端同步（沿用 `webset-594b3` Firebase 專案）**
   - **公開唯讀**：免登入即可瀏覽清單、看菜單價格、玩轉盤＆拉霸。
   - **站主登入編輯**：僅限站主本人透過 Google 登入才可新增／編輯／刪除餐廳與種類，所有寫入皆由伺服端 `firestore.rules` 強制驗證。
   - 獨立使用 `meal_restaurants` 與 `meal_categories` 集合，**完全不影響**原有 `keypulse-hub` 的 `keyboard_news` 集合。

---

## 一次性 Firebase Console 設定步驟（沿用 `webset-594b3`）

### 步驟 1：發佈合併版 Firestore Security Rules
1. 前往 [Firebase Console](https://console.firebase.google.com/) → 選擇專案 **`webset-594b3`** → **Firestore Database** → **Rules（規則）**。
2. 複製本專案的 [`firestore.rules`](./firestore.rules) 完整內容並貼上。
3. 將規則中 `isOwner()` 裡的 `"REPLACE_WITH_YOUR_GMAIL@gmail.com"` 改成你用來管理餐廳的 **Google 帳號 Email（全小寫）**。
4. 點擊 **發佈（Publish）**。（已完整保留原本 `keyboard_news` 唯讀規則，不會影響鍵盤資訊網站。）

### 步驟 2：開啟 Google 登入並授權 GitHub Pages 網域
1. 在 Firebase Console 左側選單進入 **Authentication（驗證）** → **Sign-in method（登入方式）**。
2. 點選 **Google** → 開啟啟用開關 → 選擇支援電子郵件 → **儲存**。
3. 切換到 **Settings（設定）** → **Authorized domains（已授權的網域）** → 點 **Add domain** 新增：
   - `woody5123522.github.io`

### 步驟 3：Google Cloud Console API Key 權限確認
1. 前往 Google Cloud Console → **API 和服務** → **憑證** → 點選你的 Web API Key。
2. 確認 **應用程式限制（HTTP 參照網址）** 包含 `https://woody5123522.github.io/*`。
3. 確認 **API 限制** 同時勾選：
   - **Cloud Firestore API**
   - **Firebase App Check API**
   - **Identity Toolkit API**（Google 登入必要）
   - **Token Service API**（登入 Token 續期必要）

完成後重新整理 `https://woody5123522.github.io/what-to-eat/`，點右上角「站主登入」即可開始新增自己的餐廳（也可以按「匯入範例餐廳到雲端」一鍵匯入 8 家範例店測試）！
