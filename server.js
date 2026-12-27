const fs = require("fs");
const path = require("path");
const http = require("http");
const { google } = require("googleapis");

const PORT = 3000;
const BATCH_LIMIT = 1000;
const CREDENTIALS_PATH = path.join(__dirname, "credentials.json");
const TOKEN_PATH = path.join(__dirname, "token.json");

let lastScan = { query: "", ids: [] };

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
    .wrap { width: 100%; max-width: 720px; }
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
    .btn-danger { background: var(--danger); color: white; }
    .btn-danger:hover:not(:disabled) { background: var(--danger-hover); }
    .result {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .count { font-size: 1.8rem; font-weight: 700; color: var(--accent); }
    .status { font-size: 0.9rem; color: var(--muted); margin-top: 4px; }
    .status.ok { color: var(--success); }
    .status.err { color: var(--danger); }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Gmail Cleaner</h1>
      <div style="display:flex;align-items:center;gap:10px;"><span class="badge">Localhost • Safe Trash (30d)</span><button id="shutdownBtn" class="btn" style="padding:6px 12px;font-size:0.78rem;background:#1f242d;color:#f1f5f9;border:1px solid #242a35;">Shut Down</button></div>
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
    </div>

    <div class="panel">
      <label for="query">Gmail Search Query</label>
      <div class="row">
        <input id="query" type="text" value="in:spam OR (category:promotions older_than:30d)" />
        <button id="scanBtn" class="btn btn-primary">Scan</button>
      </div>
    </div>

    <div class="panel result" id="resultPanel">
      <div>
        <div class="count" id="countText">0 emails</div>
        <div class="status" id="statusText">Ready</div>
      </div>
      <button id="trashBtn" class="btn btn-danger" disabled>Move All to Trash</button>
    </div>
  </div>

  <script>
    const queryInput = document.getElementById("query");
    const scanBtn = document.getElementById("scanBtn");
    const trashBtn = document.getElementById("trashBtn");
    const resultPanel = document.getElementById("resultPanel");
    const countText = document.getElementById("countText");
    const statusText = document.getElementById("statusText");

    document.querySelectorAll(".preset").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".preset").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        queryInput.value = btn.dataset.q;
      });
    });

    scanBtn.addEventListener("click", async () => {
      const query = queryInput.value.trim();
      if (!query) return;

      scanBtn.disabled = true;
      trashBtn.disabled = true;
      resultPanel.style.display = "flex";
      countText.textContent = "Scanning...";
      statusText.className = "status";
      statusText.textContent = "Checking your mailbox...";

      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Scan failed");

        countText.textContent = data.count.toLocaleString() + " emails";
        if (data.count === 0) {
          statusText.className = "status ok";
          statusText.textContent = "Inbox is already clean for this query.";
        } else {
          statusText.className = "status";
          statusText.textContent = "Dry run complete. Nothing has been moved yet.";
          trashBtn.disabled = false;
        }
      } catch (err) {
        countText.textContent = "Error";
        statusText.className = "status err";
        statusText.textContent = err.message;
      } finally {
        scanBtn.disabled = false;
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
      const { query } = await readBody(req);
      const gmail = getGmail();
      const ids = [];
      let pageToken;
      do {
        const r = await gmail.users.messages.list({
          userId: "me",
          q: query,
          maxResults: 500,
          pageToken,
        });
        for (const m of r.data.messages || []) if (m.id) ids.push(m.id);
        pageToken = r.data.nextPageToken || undefined;
      } while (pageToken);

      lastScan = { query, ids };
      return sendJson(res, 200, { count: ids.length });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Scan failed" });
    }
  }

  if (req.method === "POST" && req.url === "/api/trash") {
    try {
      const ids = lastScan.ids || [];
      if (ids.length === 0) return sendJson(res, 200, { trashed: 0, seconds: "0.0" });

      const gmail = getGmail();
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
      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      lastScan = { query: "", ids: [] };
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

