# FLEDX Operations System — Setup & Deployment Guide

## 1. Environment & Configuration Template (`.env.example`)
Create your runtime environment variables (never commit secrets or embed private keys in frontend code):

```env
APP_URL="https://<your-deployed-domain>"
FLEDX_SESSION_SECRET="<random-64-char-secret>"
FLEDX_SPREADSHEET_ID="1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ"
FLEDX_GAS_WEBAPP_URL="https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec"
FLEDX_GAS_ADMIN_EMAIL="admin@fledx.ae"
FLEDX_GAS_ADMIN_PASSWORD="<admin-password-stored-in-server-env-only>"
PORT=3000
```

> **Note**: Permanent central synchronization runs server-to-Apps-Script (`execute as Me`) so operators are never prompted to re-authenticate Google hourly. Never embed passwords, tokens, or Google credentials in frontend bundles.

---

## 2. Google Sheets & Google Drive Setup (`google_apps_script/`)
1. Open [script.google.com](https://script.google.com) under the owner Google account and create a standalone Apps Script project named `FLEDX Operations Backend`.
2. Copy all **13 files** from `google_apps_script/` into the project:
   - `Config.gs`, `Utils.gs`, `Auth.gs`, `Setup.gs`, `Documents.gs`, `Rider.gs`, `Bike.gs`, `OilChange.gs`, `Parts.gs`, `Mechanic.gs`, `Admin.gs`, `Chat.gs`, `Code.gs`.
3. Verify `Config.gs` points to the ONE central Google Spreadsheet ID (`1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ`).
4. In the Apps Script editor, select **`setupFledxSystem`** and click **Run**:
   - Provisions only missing tabs/columns including `Dashboard`, `Drive_Files`, and formatted headers inside spreadsheet `1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ` without overwriting existing rows.
   - Applies clean navy `#102139` bold headers, `Inter` typography, frozen header rows, filter views, alternating row banding, Dubai date/time & `AED` currency formats, conditional status coloring, and live formula KPIs on `Dashboard`.
   - Creates the private `FLEDX/` Drive root folder and all 13 restricted subfolders (`Rider_Profile_Photos`, `Bike_Photos`, `Mulkiya_Documents`, `Inspection_Photos`, `Receiving_Photos`, `Handover_Photos`, `Other_Documents`, `Chat_Attachments`, `Oil_Invoices`, `Oil_Change_Invoices`, `Parts_Request_Photos`, `Repair_Request_Photos`, `Emergency_Alerts`).
   - Idempotently schedules a daily 6:00 AM (`Asia/Dubai`) trigger (`checkMulkiyaExpiryDaily_`) to generate deduplicated Mulkiya expiry alerts.
   - Seeds canonical `Projects`, `Bike_Brands`, `Bike_Owners`, `Work_Locations`, `Settings` (`Asia/Dubai`, `AED`), initial `Admin_Users`, and official `Oil_Change_Parts`.
5. Click **Deploy → New deployment → Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
   - Copy the resulting `/exec` Web App URL and save it via `FLEDX_GAS_WEBAPP_URL` or in **Admin Panel → Google Sheets Sync**.
6. Whenever you modify `.gs` files later, re-deploy a **New version** under **Deploy → Manage deployments**.

---

## 3. Web Applications Deployment (Node.js / Cloud Run / Hosting)
1. Install dependencies & build:
   ```bash
   npm install
   npm run build
   ```
2. Start the production server on port `3000`:
   ```bash
   npm start
   ```
3. Verify each isolated PWA loads at top level with HTTP `200`, valid manifest (`manifest.webmanifest`), and scoped Service Worker (`sw.js`):
   - Rider App: `https://<host>/rider/`
   - Admin Panel: `https://<host>/admin/`
   - Forms App: `https://<host>/forms/`
   - Oil Change Mechanic App: `https://<host>/oil-mechanic/`
   - Workshop Mechanic App: `https://<host>/mechanic/`
4. To connect the live Admin Panel / client tools directly to your Apps Script `/exec` URL, open **Admin Panel → System Architecture & Code Hub → API Endpoint Switcher** and save the `/exec` URL.

---

## 4. Android & iOS PWA Installation (Zero APK Workflow)
- **Android (Chrome)**: Open `/rider/`, `/forms/`, `/oil-mechanic/`, or `/admin/` directly in a top-level Chrome tab (not inside an iframe) and tap **Install App** (`beforeinstallprompt`) to install the standalone home-screen app with its dedicated FLEDX icon.
- **iOS (Safari)**: Open the app URL in Safari, tap **Share → Add to Home Screen** to launch in standalone mode with `apple-touch-icon`.

---

## 5. Native Flutter Rider App Build Instructions (`flutter_rider_app/`)
1. Install Flutter SDK (`>= 3.22.0`).
2. Configure your Apps Script Web App URL cleanly via build flag (do not commit credentials):
   ```bash
   cd flutter_rider_app
   flutter pub get
   ```
3. **Android APK / AAB**:
   ```bash
   flutter build apk --release --dart-define=FLEDX_API_URL=https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec
   # Or for Google Play Store:
   flutter build appbundle --release --dart-define=FLEDX_API_URL=https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec
   ```
4. **iOS Archive (macOS + Xcode)**:
   ```bash
   flutter build ipa --release --dart-define=FLEDX_API_URL=https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec
   ```
   Open `ios/Runner.xcworkspace` in Xcode, assign your Apple Developer Team & Bundle Identifier, and archive/distribute via TestFlight or App Store Connect.
