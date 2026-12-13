# FLEDX Operations System — Architecture

## 1. Overview
The **FLEDX Operations System** is a unified fleet, rider, bike maintenance, oil-change, parts catalogue, and financial verification platform serving **FLEDX Delivery Service** (`Asia/Dubai` timezone, `AED` currency).

All applications operate strictly isolated from one another and synchronize through **one central backend** (`server.ts` + `src/server/fledxEngine.ts` + `google_apps_script/`) and **one central Google Spreadsheet** (`1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ`) paired with private Google Drive folders.

---

## 2. Four Strictly Isolated Applications (Plus Workshop Portal)

| Application | Route / Path | Target Users | Auth Scope | Manifest |
| --- | --- | --- | --- | --- |
| **FLEDX Rider App** | `/rider/` (`flutter_rider_app/` + React PWA) | Delivery Riders | `rider` (`RIDER`) | `/rider/manifest.webmanifest` |
| **FLEDX Admin Panel** | `/admin/` | Super Admin, Operations Admin, Viewer | `admin` (`ADMIN`) | `/admin/manifest.webmanifest` |
| **FLEDX Forms App** | `/forms/` | Fleet Dispatch / Receiving / Inspection Staff | `admin` / `forms` | `/forms/manifest.webmanifest` |
| **FLEDX Oil Change Mechanic App** | `/oil-mechanic/` | Oil Change Mechanics (`OIL_CHANGE_MECHANIC`) | `oil-mechanic` (`OIL_MECHANIC`) | `/oil-mechanic/manifest.webmanifest` |
| **FLEDX Workshop Mechanic App** | `/mechanic/` (auxiliary) | Workshop Mechanics (`WORKSHOP_MECHANIC`) | `mechanic` (`MECHANIC`) | `/mechanic/manifest.webmanifest` |

### Strict Separation Boundaries
- **Handover & Receiving**: Permitted **only** inside `/forms/` (FLEDX Forms App). Never exposed as operational forms inside `/admin/` or `/rider/`. `/admin/` displays read-only Handover/Receiving audit tables and reports.
- **Oil Change Mechanic App**: Completely standalone at `/oil-mechanic/` with its own authentication (`oilMechanicLogin`), in-memory session token (`Authorization: Bearer <token>`), and dedicated Service Worker (`/oil-mechanic/sw.js`). Mechanics only see jobs explicitly assigned to their `MechanicID`.
- **Official Parts & Pricing**: Controlled **only** by authorized Admin accounts (`SUPER_ADMIN`, `ADMIN`). Riders and mechanics cannot alter prices; mechanics cannot self-verify or approve completion.

---

## 3. Repository Structure

```text
FLEDX-Operations/
├── server.ts                        # Express server + PWA routes + OAuth + /api/fledx + ZIP exports
├── src/
│   ├── App.tsx                      # Route-isolated launcher (/rider/, /admin/, /forms/, /oil-mechanic/, /mechanic/)
│   ├── components/
│   │   ├── RiderMobileApp.tsx       # Rider PWA (Home, Profile, My Bike, Docs, Oil Change, Parts/Repair, Chat, EN/AR RTL)
│   │   ├── AdminPanel.tsx           # Admin Panel (Dashboard, Riders, Bikes, Parts Catalogue, Approvals, Reports + CSV)
│   │   ├── FormsApp.tsx             # Separate Forms App (Handover, Receiving, Add Bike, Inspection/Maintenance)
│   │   ├── OilChangeMechanicApp.tsx # Separate Oil Change Mechanic App (Assigned Queue, Catalogue, Billing, Invoices)
│   │   ├── OilInvoiceModal.tsx      # Itemized AED Invoice Viewer & PNG Receipt Export
│   │   ├── MechanicPortal.tsx       # Workshop Mechanic Portal
│   │   ├── GoogleSheetsSyncPanel.tsx# OAuth & live central Google Spreadsheet sync status
│   │   ├── DeploymentAndCodeHub.tsx # Built-in Apps Script & Flutter code explorer + endpoint switcher
│   │   └── PWAInstallBanner.tsx     # Top-level Chrome beforeinstallprompt & iOS Safari Add to Home Screen UI
│   ├── services/
│   │   ├── fledxClient.ts           # Scoped API client & protected media/invoice blob loader
│   │   └── googleAuth.ts            # Google Workspace client-side OAuth helper
│   └── server/
│       ├── fledxEngine.ts           # Authoritative business rules, RBAC, AED calculations, snapshots, file auth
│       └── googleSheetsSync.ts      # Bidirectional sync with central Google Spreadsheet 1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ
├── google_apps_script/              # Production Google Apps Script backend (13 .gs files)
│   ├── Config.gs                    # Canonical Spreadsheet ID, 35 sheet headers, Drive property keys
│   ├── Setup.gs                     # Idempotent setupFledxSystem() creating tabs, Drive folders & defaults
│   ├── Code.gs                      # HTTP doGet/doPost router + LockService concurrency control
│   ├── Auth.gs                      # HMAC session tokens, PBKDF2/SHA-256 salted hashes, role guards
│   ├── Rider.gs                     # Registration, login, profile & photo updates, dashboards
│   ├── Bike.gs                      # Fleet management, Handover, Receiving, Inspections, Maintenance
│   ├── OilChange.gs                 # 10-step oil change approval flow, mechanic queue, itemized invoice computation
│   ├── Parts.gs                     # Parts Catalogue CRUD, Price History, Rider Part/Repair & Mechanic Unlisted Part flows
│   ├── Admin.gs                     # Approvals, Penalties, Reports, Mechanic accounts, Dropdowns, Logs
│   ├── Documents.gs                 # Private Drive storage + authenticated file delivery
│   ├── Mechanic.gs                  # Mechanic authentication & workshop endpoints
│   ├── Chat.gs                      # Live support chat + GPS coordinates + team contacts
│   └── Utils.gs                     # Asia/Dubai timestamps, AED rounding, ID generation
├── flutter_rider_app/               # Optional native Android/iOS Flutter client
├── public/                          # PWA manifests, service workers, and app-specific 192/512/maskable icons
└── docs/                            # System documentation (Architecture, Schema, API, Setup/Deploy, Testing)
```

---

## 4. Security & Data Integrity Model
- **Session Isolation**: Distinct per-app session tokens (`rider`, `admin`, `forms`, `mechanic`, `oil-mechanic`) verified server-side on every request.
- **No Plaintext Secrets**: Passwords and PINs are salted & hashed (`scryptSync` on Node.js, salted SHA-256 in Apps Script). Never returned to clients.
- **Server-Authoritative AED Pricing**: When mechanics submit parts used during oil service, only `{ Part_ID, Quantity }` is trusted from the client. The server queries `Oil_Change_Parts` for the official `Unit_Price_AED`, rejects inactive parts, computes `Line_Total_AED`, `Parts_Total_AED`, and `Grand_Total_AED`, writes immutable price snapshots to `Oil_Change_Part_Usage` and `Oil_Change_Invoices`, and leaves historical invoices untouched by future catalogue price changes.
- **Private Storage**: Uploaded photos, Mulkiya PDFs, and itemized invoices live in private folders (Google Drive in GAS or `storage/` with server auth in Express). Downloads require a valid role-checked session token via `/api/file/:id` or `getDocumentSecurely` / `getBikeMulkiya`.
