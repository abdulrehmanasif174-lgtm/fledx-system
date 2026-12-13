# FLEDX Admin Panel — Windows Desktop Application

This directory contains the desktop application source code and packaging configuration for running the FLEDX Admin Panel as a native Windows desktop program (`FLEDX_Admin_Panel_Setup.exe`).

---

## 1. Direct Download
You can download the ready-to-use installer directly from the FLEDX Admin Panel:
- **Installer:** `FLEDX_Admin_Panel_Setup.exe`
- **Download URL:** `/api/downloads/FLEDX_Admin_Panel_Setup.exe`
- **Application Name:** `FLEDX Admin Panel`
- **Version:** `3.2.0`

---

## 2. Running Locally with Electron on Windows

To run the desktop application from source on any Windows machine:

1. Clone or extract this repository onto your Windows computer.
2. Install dependencies:
   ```cmd
   npm install --save-dev electron electron-builder
   ```
3. Run the desktop application:
   ```cmd
   npx electron electron/main.cjs
   ```
   Or specify a custom server URL:
   ```cmd
   set FLEDX_ADMIN_URL=https://ais-pre-ymgwtsbpjnsbjoccz72gxk-1008582889432.europe-west2.run.app/admin/
   npx electron electron/main.cjs
   ```

---

## 3. Building the Windows Installer (`.exe`)

To compile the standalone Windows `.exe` installer:
```cmd
npx electron-builder --win nsis --x64
```
The installer will be produced at:
`dist/FLEDX_Admin_Panel_Setup.exe`

Features included:
- Desktop window controls: minimize, maximize, restore, close.
- Professional left sidebar adapted for wide screens.
- Persistent login session.
- Automatic routing to default browser for Google Maps and WhatsApp.
- Desktop application icon (`public/icons/admin-192.png`).
