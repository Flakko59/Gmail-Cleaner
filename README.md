# Gmail Cleaner

Local browser-based dashboard for scanning and bulk-trashing Gmail messages using the Gmail API (batchModify). Moved emails go to Trash and remain recoverable for 30 days.

## Setup
1. Place your Google Cloud OAuth Desktop credentials.json in this folder.
2. Install dependencies:
       npm install
3. Authenticate your Gmail account (generates token.json):
       node auth.js
4. Start the local dashboard:
       node server.js
5. Open http://localhost:3000 in your browser.

## Notes
- Never share token.json — it grants access to your personal inbox.
- If your Google Cloud OAuth app is in Testing mode, token.json expires every 7 days. Re-run node auth.js to refresh it.
