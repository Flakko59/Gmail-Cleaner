const fs = require("fs");
const path = require("path");
const http = require("http");
const { google } = require("googleapis");

const PORT = 3000;
const BATCH_LIMIT = 1000;
const SUMMARY_LIMIT = 25;
const CREDENTIALS_PATH = path.join(__dirname, "credentials.json");
const TOKEN_PATH = path.join(__dirname, "token.json");

const PROTECT_TERMS =
  '(is:starred OR is:important OR subject:(settlement OR "legal notice" OR court OR bank OR statement OR invoice OR receipt OR tax))';
const SAFE_EXCLUSIONS = `-${PROTECT_TERMS}`;

let lastScan = { query: "", baseQuery: "", ids: [] };

function getGmail() {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
  const { client_id, client_secret, redirect_uris } = credentials.installed || credentials.web;
  const auth = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
  auth.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8")));
  return google.gmail({ version: "v1", auth });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

function getHeader(headers, name) {
  const found = (headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase());
  return found ? found.value : "";
}

async function trashIds(gmail, ids) {
  const start = Date.now();
  for (let i = 0; i < ids.length; i += BATCH_LIMIT) {
    await gmail.users.messages.batchModify({
      userId: "me",
      requestBody: {
        ids: ids.slice(i, i + BATCH_LIMIT),
        addLabelIds: ["TRASH"],
        removeLabelIds: ["INBOX", "SPAM"],
      },
    });
  }
  return ((Date.now() - start) / 1000).toFixed(1);
}

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Gmail Cleaner</title>
  <style>
    :root {
      --bg: #0b0d10;
      --card: #14181f;
      --border: #242a35;
      --text: #f1f5f9;
      --muted: #8b95a5;
      --accent: #d4af37;
      --accent-hover: #e5c158;
      --danger: #ef4444;
      --danger-hover: #dc2626;
      --success: #22c55e;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      justify-content: center;
      padding: 40px 20px;
    }
    .wrap { width: 100%; max-width: 760px; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 28px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--border);
    }
    h1 { font-size: 1.5rem; letter-spacing: -0.02em; }
    .badge {
      font-size: 0.75rem;
      color: var(--accent);
      border: 1px solid rgba(212, 175, 55, 0.35);
      background: rgba(212, 175, 55, 0.08);
      padding: 4px 10px;
      border-radius: 999px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .preset {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
      text-align: left;
      color: var(--text);
      cursor: pointer;
      transition: border-color 0.15s, transform 0.1s;
    }
    .preset:hover { border-color: var(--accent); transform: translateY(-1px); }
    .preset.active { border-color: var(--accent); background: rgba(212, 175, 55, 0.08); }
    .preset-title { font-weight: 600; font-size: 0.95rem; margin-bottom: 4px; }
    .preset-sub { font-size: 0.78rem; color: var(--muted); font-family: monospace; word-break: break-all; }
    .panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
      margin-bottom: 18px;
    }
    label { display: block; font-size: 0.82rem; color: var(--muted); margin-bottom: 8px; }
    .row { display: flex; gap: 10px; }
    input[type="text"] {
      flex: 1;
      background: var(--bg);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 11px 14px;
      border-radius: 10px;
      font-family: monospace;
      font-size: 0.9rem;
      outline: none;
    }
    input[type="text"]:focus { border-color: var(--accent); }
    .toggle-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
      font-size: 0.84rem;
      color: var(--muted);
      cursor: pointer;
    }
    .toggle-row input, .kept-check, #selectAllKept {
      accent-color: var(--accent);
      cursor: pointer;
      width: 15px;
      height: 15px;
    }
    button.btn {
      padding: 11px 18px;
      border: none;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
      transition: background 0.15s, opacity 0.15s;
    }
    button.btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-primary { background: var(--accent); color: #0b0d10; }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); }
    .btn-secondary { background: #1f242d; color: var(--text); border: 1px solid var(--border); }
    .btn-secondary:hover:not(:disabled) { border-color: var(--accent); }
    .btn-danger { background: var(--danger); color: white; }
    .btn-danger:hover:not(:disabled) { background: var(--danger-hover); }
    .btn-sm { padding: 7px 13px; font-size: 0.82rem; }
    .result {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .count { font-size: 1.8rem; font-weight: 700; color: var(--accent); }
    .status { font-size: 0.9rem; color: var(--muted); margin-top: 4px; }
    .status.ok { color: var(--success); }
    .status.err { color: var(--danger); }
    .kept-panel { display: none; }
    .kept-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .kept-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 12px;
    }
    .kept-select-all {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.84rem;
      color: var(--muted);
      cursor: pointer;
      margin: 0;
    }
    .kept-title { font-size: 1rem; font-weight: 600; }
    .kept-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 420px;
      overflow-y: auto;
    }
    .kept-item {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      transition: border-color 0.15s;
    }
    .kept-item.selected { border-color: var(--danger); background: rgba(239, 68, 68, 0.06); }
    .kept-check { margin-top: 3px; flex-shrink: 0; }
    .kept-body { flex: 1; min-width: 0; }
    .kept-top {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 4px;
    }
    .kept-subject {
      font-weight: 600;
      font-size: 0.92rem;
      color: var(--accent);
      text-decoration: none;
    }
    .kept-subject:hover { text-decoration: underline; }
    .kept-date { font-size: 0.76rem; color: var(--muted); white-space: nowrap; }
    .kept-from { font-size: 0.8rem; color: var(--muted); margin-bottom: 6px; }
    .kept-snippet { font-size: 0.84rem; color: #cbd5e1; line-height: 1.4; }
    .load-more-btn {
      display: none;
      width: 100%;
      margin-top: 12px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Gmail Cleaner</h1>
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="badge">Localhost • Safe Trash (30d)</span>
        <button id="shutdownBtn" class="btn btn-secondary" style="padding:6px 12px;font-size:0.78rem;">Shut Down</button>
      </div>
    </header>

    <div class="grid" id="presets">
      <button class="preset active" data-q="in:spam OR (category:promotions older_than:30d)">
        <div class="preset-title">Spam + Old Promos</div>
        <div class="preset-sub">in:spam OR promotions &gt; 30d</div>
      </button>
      <button class="preset" data-q="category:promotions">
        <div class="preset-title">All Promotions</div>
        <div class="preset-sub">category:promotions</div>
      </button>
      <button class="preset" data-q="(category:social OR category:updates) older_than:30d">
        <div class="preset-title">Old Social &amp; Updates</div>
        <div class="preset-sub">social / updates &gt; 30d</div>
      </button>
      <button class="preset" data-q="category:promotions is:unread">
        <div class="preset-title">Unread Promotions</div>
        <div class="preset-sub">promotions + unread</div>
      </button>
      <button class="preset" data-q='from:.my.id OR ("Trusted Sender" ("storage is running out" OR "account suspended" OR "permanently deleted")) OR (to:me@aol.com "storage")'>
        <div class="preset-title">Phishing / Storage Scams</div>
        <div class="preset-sub">.my.id + fake storage alerts</div>
      </button>
    </div>

    <div class="panel">
      <label for="query">Gmail Search Query</label>
      <div class="row">
        <input id="query" type="text" value="in:spam OR (category:promotions older_than:30d)" />
        <button id="scanBtn" class="btn btn-primary">Scan</button>
      </div>
      <label class="toggle-row">
        <input id="protectToggle" type="checkbox" checked />
        <span>Protect Starred, Important, Legal/Settlement, Bank, Receipt &amp; Tax emails</span>
      </label>
    </div>

    <div class="panel result" id="resultPanel">
      <div>
        <div class="count" id="countText">0 emails</div>
        <div class="status" id="statusText">Ready</div>
      </div>
      <div class="actions">
        <button id="trashBtn" class="btn btn-danger" disabled>Move All to Trash</button>
      </div>
    </div>

    <div class="panel kept-panel" id="keptPanel">
      <div class="kept-header">
        <div class="kept-title" id="keptTitle">Protected / Left Behind Emails</div>
        <span class="badge" id="keptCount">0 shown</span>
      </div>
      <div class="kept-toolbar" id="keptToolbar" style="display:none;">
        <label class="kept-select-all">
          <input id="selectAllKept" type="checkbox" />
          <span>Select All</span>
        </label>
        <button id="trashSelectedBtn" class="btn btn-danger btn-sm" disabled>Trash Selected (0)</button>
      </div>
      <div class="status" id="keptStatus" style="margin-bottom:10px;display:none;"></div>
      <div class="kept-list" id="keptList"></div>
      <button id="loadMoreKeptBtn" class="btn btn-secondary btn-sm load-more-btn">Load More</button>
    </div>
  </div>

  <script>
    const queryInput = document.getElementById("query");
    const protectToggle = document.getElementById("protectToggle");
    const scanBtn = document.getElementById("scanBtn");
    const trashBtn = document.getElementById("trashBtn");
    const resultPanel = document.getElementById("resultPanel");
    const countText = document.getElementById("countText");
    const statusText = document.getElementById("statusText");
    const keptPanel = document.getElementById("keptPanel");
    const keptTitle = document.getElementById("keptTitle");
    const keptCount = document.getElementById("keptCount");
    const keptToolbar = document.getElementById("keptToolbar");
    const selectAllKept = document.getElementById("selectAllKept");
    const trashSelectedBtn = document.getElementById("trashSelectedBtn");
    const keptStatus = document.getElementById("keptStatus");
    const keptList = document.getElementById("keptList");
    const loadMoreKeptBtn = document.getElementById("loadMoreKeptBtn");

    let keptTotal = 0;
    let keptNextPageToken = null;
    let keptBaseQuery = "";

    function decodeHtml(str) {
      const txt = document.createElement("textarea");
      txt.innerHTML = String(str || "");
      return txt.value;
    }

    function escapeHtml(str) {
      return decodeHtml(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function renderKeptItem(item) {
      const link = "https://mail.google.com/mail/u/0/#all/" + encodeURIComponent(item.threadId);
      const id = escapeHtml(item.id);
      return (
        '<div class="kept-item" data-id="' + id + '">' +
          '<input type="checkbox" class="kept-check" data-id="' + id + '" />' +
          '<div class="kept-body">' +
            '<div class="kept-top">' +
              '<a class="kept-subject" href="' + link + '" target="_blank" rel="noopener">' + escapeHtml(item.subject || "(No subject)") + '</a>' +
              '<span class="kept-date">' + escapeHtml(item.date) + '</span>' +
            '</div>' +
            '<div class="kept-from">' + escapeHtml(item.from) + '</div>' +
            '<div class="kept-snippet">' + escapeHtml(item.snippet) + '</div>' +
          '</div>' +
        '</div>'
      );
    }

    function updateSelectedUI() {
      const checks = Array.from(document.querySelectorAll(".kept-check"));
      const checked = checks.filter((c) => c.checked);
      trashSelectedBtn.textContent = "Trash Selected (" + checked.length + ")";
      trashSelectedBtn.disabled = checked.length === 0;
      selectAllKept.checked = checks.length > 0 && checked.length === checks.length;
      checks.forEach((c) => {
        c.closest(".kept-item").classList.toggle("selected", c.checked);
      });
    }

    async function loadKeptSummaries(baseQuery, append = false) {
      if (!append) {
        keptBaseQuery = baseQuery;
        keptNextPageToken = null;
        keptPanel.style.display = "block";
        keptToolbar.style.display = "none";
        keptStatus.style.display = "none";
        loadMoreKeptBtn.style.display = "none";
        keptTitle.textContent = "Loading protected / left-behind emails...";
        keptCount.textContent = "...";
        keptList.innerHTML = "";
        selectAllKept.checked = false;
      } else {
        loadMoreKeptBtn.disabled = true;
        loadMoreKeptBtn.textContent = "Loading more...";
      }

      try {
        const res = await fetch("/api/kept-summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baseQuery: keptBaseQuery,
            pageToken: append ? keptNextPageToken : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load summaries");

        keptNextPageToken = data.nextPageToken || null;
        if (!append) {
          keptTotal = data.total;
          keptTitle.textContent = "Protected / Left Behind Emails";
        }

        if (!append && data.items.length === 0) {
          keptCount.textContent = "0 shown";
          keptList.innerHTML = '<div class="status">No protected or important emails were matched in this category.</div>';
          return;
        }

        keptToolbar.style.display = "flex";
        keptList.insertAdjacentHTML("beforeend", data.items.map(renderKeptItem).join(""));

        const shownCount = document.querySelectorAll(".kept-item").length;
        if (shownCount > keptTotal) keptTotal = shownCount;
        keptCount.textContent = shownCount + " of " + keptTotal.toLocaleString() + " shown";

        loadMoreKeptBtn.style.display = keptNextPageToken ? "block" : "none";
        loadMoreKeptBtn.disabled = false;
        loadMoreKeptBtn.textContent = "Load More";

        document.querySelectorAll(".kept-check").forEach((cb) => {
          cb.onchange = updateSelectedUI;
        });
        updateSelectedUI();
      } catch (err) {
        if (!append) {
          keptTitle.textContent = "Error loading summaries";
          keptList.innerHTML = '<div class="status err">' + escapeHtml(err.message) + "</div>";
        } else {
          keptStatus.style.display = "block";
          keptStatus.className = "status err";
          keptStatus.textContent = err.message;
          loadMoreKeptBtn.disabled = false;
          loadMoreKeptBtn.textContent = "Load More";
        }
      }
    }

    document.querySelectorAll(".preset").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".preset").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        queryInput.value = btn.dataset.q;
      });
    });

    selectAllKept.addEventListener("change", () => {
      document.querySelectorAll(".kept-check").forEach((cb) => {
        cb.checked = selectAllKept.checked;
      });
      updateSelectedUI();
    });

    loadMoreKeptBtn.addEventListener("click", () => {
      if (keptNextPageToken) loadKeptSummaries(keptBaseQuery, true);
    });

    scanBtn.addEventListener("click", async () => {
      const query = queryInput.value.trim();
      if (!query) return;

      scanBtn.disabled = true;
      trashBtn.disabled = true;
      resultPanel.style.display = "flex";
      keptPanel.style.display = "none";
      countText.textContent = "Scanning...";
      statusText.className = "status";
      statusText.textContent = "Checking your mailbox...";

      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, protect: protectToggle.checked }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Scan failed");

        countText.textContent = data.count.toLocaleString() + " emails";
        if (data.count === 0) {
          statusText.className = "status ok";
          statusText.textContent = "Inbox is already clean for this query.";
        } else {
          statusText.className = "status";
          statusText.textContent = protectToggle.checked
            ? "Dry run complete (important/legal/bank emails excluded). Nothing moved yet."
            : "Dry run complete. Nothing has been moved yet.";
          trashBtn.disabled = false;
        }

        if (protectToggle.checked) {
          await loadKeptSummaries(query, false);
        }
      } catch (err) {
        countText.textContent = "Error";
        statusText.className = "status err";
        statusText.textContent = err.message;
      } finally {
        scanBtn.disabled = false;
      }
    });

    trashSelectedBtn.addEventListener("click", async () => {
      const selected = Array.from(document.querySelectorAll(".kept-check:checked")).map((c) => c.dataset.id);
      if (selected.length === 0) return;
      if (!confirm("Move " + selected.length + " selected protected email(s) to Trash? (Recoverable for 30 days)")) return;

      trashSelectedBtn.disabled = true;
      keptStatus.style.display = "block";
      keptStatus.className = "status";
      keptStatus.textContent = "Moving selected emails to Trash...";

      try {
        const res = await fetch("/api/trash-selected", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: selected }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Trash failed");

        selected.forEach((id) => {
          const el = document.querySelector('.kept-item[data-id="' + id + '"]');
          if (el) el.remove();
        });

        const remaining = document.querySelectorAll(".kept-item").length;
        keptTotal = Math.max(remaining, keptTotal - data.trashed);
        keptCount.textContent = remaining + " of " + keptTotal.toLocaleString() + " shown";
        keptStatus.className = "status ok";
        keptStatus.textContent = "Moved " + data.trashed + " selected email(s) to Trash in " + data.seconds + "s.";

        if (remaining === 0 && !keptNextPageToken) {
          keptToolbar.style.display = "none";
          keptList.innerHTML = '<div class="status">All shown protected emails have been cleared.</div>';
        }
        updateSelectedUI();
      } catch (err) {
        keptStatus.className = "status err";
        keptStatus.textContent = err.message;
        updateSelectedUI();
      }
    });

    trashBtn.addEventListener("click", async () => {
      if (!confirm("Move all scanned emails to Trash? (Recoverable for 30 days)")) return;

      scanBtn.disabled = true;
      trashBtn.disabled = true;
      statusText.className = "status";
      statusText.textContent = "Moving emails to Trash in batches of 1,000...";

      try {
        const res = await fetch("/api/trash", { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Trash failed");

        countText.textContent = "0 emails";
        statusText.className = "status ok";
        statusText.textContent = "Moved " + data.trashed.toLocaleString() + " emails to Trash in " + data.seconds + "s.";
      } catch (err) {
        statusText.className = "status err";
        statusText.textContent = err.message;
      } finally {
        scanBtn.disabled = false;
      }
    });

    document.getElementById("shutdownBtn").addEventListener("click", async () => {
      if (!confirm("Shut down the local Gmail Cleaner server?")) return;
      try { await fetch("/api/shutdown", { method: "POST" }); } catch (_) {}
      document.body.innerHTML = '<div style="text-align:center;margin-top:80px;font-family:sans-serif;color:#f1f5f9;"><h2>Server Stopped</h2><p style="color:#8b95a5;margin-top:8px;">You can close this tab now.</p></div>';
    });
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(HTML);
  }

  if (req.method === "POST" && req.url === "/api/scan") {
    try {
      const { query, protect = true } = await readBody(req);
      const effectiveQuery = protect ? `(${query}) ${SAFE_EXCLUSIONS}` : query;
      const gmail = getGmail();
      const ids = [];
      let pageToken;
      do {
        const r = await gmail.users.messages.list({
          userId: "me",
          q: effectiveQuery,
          maxResults: 500,
          pageToken,
        });
        for (const m of r.data.messages || []) if (m.id) ids.push(m.id);
        pageToken = r.data.nextPageToken || undefined;
      } while (pageToken);

      lastScan = { query: effectiveQuery, baseQuery: query, ids };
      return sendJson(res, 200, { count: ids.length });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Scan failed" });
    }
  }

  if (req.method === "POST" && req.url === "/api/kept-summary") {
    try {
      const { baseQuery, pageToken } = await readBody(req);
      const keptQuery = baseQuery
        ? `(${baseQuery}) ${PROTECT_TERMS}`
        : `in:inbox ${PROTECT_TERMS}`;
      const gmail = getGmail();

      const listRes = await gmail.users.messages.list({
        userId: "me",
        q: keptQuery,
        maxResults: SUMMARY_LIMIT,
        pageToken: pageToken || undefined,
      });

      const messages = listRes.data.messages || [];
      const total = listRes.data.resultSizeEstimate || messages.length;
      const nextPageToken = listRes.data.nextPageToken || null;

      const items = await Promise.all(
        messages.map(async (m) => {
          const detail = await gmail.users.messages.get({
            userId: "me",
            id: m.id,
            format: "metadata",
            metadataHeaders: ["From", "Subject", "Date"],
          });
          const headers = detail.data.payload?.headers || [];
          const rawDate = getHeader(headers, "Date");
          const shortDate = rawDate ? rawDate.split(" ").slice(0, 4).join(" ") : "";
          return {
            id: m.id,
            threadId: detail.data.threadId || m.id,
            from: getHeader(headers, "From"),
            subject: getHeader(headers, "Subject"),
            date: shortDate,
            snippet: detail.data.snippet || "",
          };
        })
      );

      return sendJson(res, 200, { total, items, nextPageToken });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Summary failed" });
    }
  }

  if (req.method === "POST" && req.url === "/api/trash-selected") {
    try {
      const { ids } = await readBody(req);
      if (!Array.isArray(ids) || ids.length === 0) {
        return sendJson(res, 200, { trashed: 0, seconds: "0.0" });
      }
      const gmail = getGmail();
      const seconds = await trashIds(gmail, ids);
      return sendJson(res, 200, { trashed: ids.length, seconds });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Trash failed" });
    }
  }

  if (req.method === "POST" && req.url === "/api/trash") {
    try {
      const ids = lastScan.ids || [];
      if (ids.length === 0) return sendJson(res, 200, { trashed: 0, seconds: "0.0" });

      const gmail = getGmail();
      const seconds = await trashIds(gmail, ids);
      lastScan = { query: "", baseQuery: "", ids: [] };
      return sendJson(res, 200, { trashed: ids.length, seconds });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Trash failed" });
    }
  }

  if (req.method === "POST" && req.url === "/api/shutdown") {
    sendJson(res, 200, { status: "shutting_down" });
    setTimeout(() => process.exit(0), 200);
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Gmail Cleaner running at http://localhost:${PORT}`);
});

