# 買不買審核

跟朋友一起審核「這個東西需不需要買」的小網站。

- 每個人用姓名建立帳號（姓名不可重複）
- 自己建立小組，或用朋友給的 6 碼代碼加入小組（沒有公開大廳）
- 在小組裡新增案件：名稱、價格、商品連結、想買的理由
- 成員投「買」或「不買」，可以選填理由，理由會顯示在名字旁邊
- 可以留言勸敗或勸退；提案人最後蓋章結案（買了／不買了／先擱置）
- 案件可依小組、待審／已結案篩選

網站是純 HTML/CSS/JS（無需建置），放在 GitHub Pages；資料存在免費的 Supabase。

## 第一步：建立 Supabase 專案（免費）

1. 到 [supabase.com](https://supabase.com) 註冊／登入。
2. 點 **New project**，取個名字（例如 `buy-review`），設定資料庫密碼（自己記好），Region 選離你近的（例如 Northeast Asia (Tokyo) 或 Southeast Asia (Singapore)）。
3. 等專案建立完成（約一兩分鐘）。

## 第二步：建立資料表

1. 在 Supabase 左側選單點 **SQL Editor**。
2. 把本專案 `supabase-schema.sql` 的內容整份複製貼上。
3. 按 **Run**。看到 Success 就完成了。

## 第三步：填入 config.js

1. 在 Supabase 左側選單點 **Settings → API**。
2. 複製 **Project URL** 和 **anon public** key。
3. 打開本專案的 `config.js`，把兩個佔位字串換掉：

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://你的專案.supabase.co",
  SUPABASE_ANON_KEY: "你的 anon key",
};
```

注意：anon key 是設計給前端公開使用的，可以放進來；
**絕對不要**把 `service_role` key 放進任何前端檔案或 GitHub。

## 第四步：放上 GitHub Pages

1. 在 GitHub 建立一個新的 repository（例如 `buy-review`）。
2. 把這個資料夾的所有檔案上傳／推送到該 repository 的 `main` 分支
   （`index.html` 要在 repository 的最上層）。
3. 到 repository 的 **Settings → Pages**。
4. **Source** 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 **Save**。
5. 等一兩分鐘，頁面上會出現網站網址，形式像
   `https://你的帳號.github.io/buy-review/`。
6. 把網址分享給朋友；你先建立小組，把小組卡片上的 6 碼代碼給朋友，他們輸入代碼就能加入。

## 本機測試

在這個資料夾執行：

```bash
python3 -m http.server 8000
```

然後打開 `http://localhost:8000`。（直接用瀏覽器開 `index.html` 檔案也可以，但建議用上面的方式。）

## 安全說明

這個版本為了簡單，資料庫的存取政策（RLS）是放寬的：
任何打開網站的人理論上都能讀寫資料。帳號身分靠存在瀏覽器
localStorage 的密鑰辨識，換裝置或清除瀏覽器資料後，原帳號就找不回來，
需要用新姓名重新建立。

這適合朋友之間的小型使用；不要存放敏感資料。
若要正式公開，請改用 Supabase Auth 登入並收緊 RLS policy。
