const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");

// ---- CONFIG ----
const QUERY = "in:spam OR (category:promotions older_than:30d)";
const DRY_RUN = false;
const MAX_EMAILS = 1000;
// ----------------

const CREDENTIALS_PATH = path.join(__dirname, "credentials.json");
const TOKEN_PATH = path.join(__dirname, "token.json");

function loadAuth() {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
  const { client_id, client_secret, redirect_uris } =
    credentials.installed || credentials.web;

  const oauth2Client = new google.auth.OAuth2(
    client_id,
    client_secret,
    redirect_uris[0]
  );

  const token = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8"));
  oauth2Client.setCredentials(token);
  return oauth2Client;
}

async function run() {
  const auth = loadAuth();
  const gmail = google.gmail({ version: "v1", auth });

  const messageIds = [];
  let pageToken;

  do {
    const res = await gmail.users.messages.list({
      userId: "me",
      q: QUERY,
      maxResults: Math.min(500, MAX_EMAILS - messageIds.length),
      pageToken,
    });

    const messages = res.data.messages || [];
    for (const msg of messages) {
      if (msg.id) messageIds.push(msg.id);
    }

    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken && messageIds.length < MAX_EMAILS);

  console.log(`Found ${messageIds.length} emails matching: "${QUERY}"`);

  if (messageIds.length === 0) return;

  if (DRY_RUN) {
    console.log("DRY_RUN is true — nothing was trashed.");
    return;
  }

  await gmail.users.messages.batchModify({
    userId: "me",
    requestBody: {
      ids: messageIds,
      addLabelIds: ["TRASH"],
      removeLabelIds: ["INBOX", "SPAM"],
    },
  });

  console.log(`Done. Moved ${messageIds.length} emails to Trash (recoverable for 30 days).`);
}

run().catch((err) => {
  console.error("Error:", err.message || err);
  process.exit(1);
});
