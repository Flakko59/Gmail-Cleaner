const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { google } = require("googleapis");

const CREDENTIALS_PATH = path.join(__dirname, "credentials.json");
const TOKEN_PATH = path.join(__dirname, "token.json");
const SCOPES = ["https://www.googleapis.com/auth/gmail.modify"];

const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
const { client_id, client_secret, redirect_uris } = credentials.installed || credentials.web;
const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

const authUrl = oAuth2Client.generateAuthUrl({ access_type: "offline", scope: SCOPES });
console.log("\n1. Open this URL in your browser:\n", authUrl);
console.log("\n2. Sign in, click Continue/Allow, and copy the 'code=' value from the browser URL bar (even if the page says localhost refused to connect).");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question("\n3. Paste the code here: ", async (code) => {
  rl.close();
  const { tokens } = await oAuth2Client.getToken(decodeURIComponent(code.trim()));
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
  console.log("Saved token.json!");
});
