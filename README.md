@'
# Gmail Cleaner

A fast, private, localhost-only web app for cleaning up your Gmail inbox. Nothing is permanently deleted—everything goes to **Trash** (recoverable for 30 days).

## Features
- **One-Click Presets:** Spam + Old Promos, All Promotions, Old Social & Updates, Unread Promotions, and Phishing / Storage Scams (`.my.id` & fake storage alerts).
- **Auto-Protection (On by Default):** Excludes Starred, Important, Legal/Settlement, Bank, Statement, Invoice, Receipt, and Tax emails from bulk sweeps.
- **Left-Behind Review Panel:** Auto-loads protected emails after every scan so you can preview snippets, open threads in Gmail, page through more with **Load More**, or selectively check and trash individual items.
- **100% Local & Private:** Runs on `http://localhost:3000`. Your Gmail credentials and tokens never leave your machine.

---

## Super Easy Setup (Windows)

1. **Install Node.js (LTS)** from [nodejs.org](https://nodejs.org/) (if you don't already have it).
2. **Download this folder:** Click the green **Code** button on GitHub -> **Download ZIP**, then extract it (or run `git clone https://github.com/Flakko59/Gmail-Cleaner.git`).
3. **Add `credentials.json`:** Drop the `credentials.json` file into the extracted folder.
4. **Double-click `Start-Gmail-Cleaner.bat`** — it automatically installs dependencies, walks you through signing into Gmail the first time, and opens **Gmail Cleaner** in your browser.

When you're done, click **Shut Down** in the top-right corner of the page.
'@ | Set-Content -Path .\README.md -Encoding UTF8
