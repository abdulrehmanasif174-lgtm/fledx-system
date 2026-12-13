# FLEDX Operations System — Testing & Acceptance Checklist

Execute every suite before releasing changes to production.

---

## Suite 1 — Rider & Bike Lifecycle
- [ ] Register a new rider via Rider App (`Status = PENDING`, profile photo uploaded privately).
- [ ] Admin approves rider in `/admin/` (`Status = ACTIVE`).
- [ ] Admin/Staff registers a new bike in `/forms/` (`Add New Bike`) without auto-assigning it.
- [ ] Verify duplicate `RegistrationNumber` is rejected.
- [ ] Perform **Handover** in `/forms/` assigning the bike to the approved rider.
- [ ] Verify newly assigned bike and private Mulkiya appear inside Rider App (`My Bike`).
- [ ] Attempt a **second Handover** to the same rider → blocked with `RIDER ALREADY HAS A BIKE`.
- [ ] Attempt handing over the **same bike** to another rider → blocked (bike already assigned).
- [ ] Perform **Receiving** in `/forms/`.
- [ ] Verify the bike disappears from the previous rider's `My Bike` view and `getBikeMulkiya` denies access to that rider.

---

## Suite 2 — Forms App Validation & Dropdowns
- [ ] Submit Handover, Receiving, Add Bike, and Inspection forms with **optional fields left blank** → valid transaction saves cleanly.
- [ ] Verify Project dropdown exposes exact options: `NOON FOOD`, `KEETA`, `CAREEM`, `AMAZON`, `CAREFOUR`, `TALABAT`, `NOON MINUTES`, `LULU`.
- [ ] In Receiving, select `NextBikeStatus = PARKING` → Parking Location selector is visible & mandatory (`HALA CARS`, `ABU DHABI`, `MADINA ZAYED`, `DUBAI`, `AL AIN`); invalid/empty parking location blocked on backend.
- [ ] Select `NextBikeStatus = AVAILABLE` or `MAINTENANCE` → Parking Location field is hidden.
- [ ] Mark a bike `MAINTENANCE` via Inspection → verify it is excluded from Handover's available-bike list until inspected back to `AVAILABLE`.

---

## Suite 3 — Official Parts Catalogue, Rider Part Proposals & Price Snapshots
- [ ] Admin adds a new part (`adminSavePart`) in AED → appears in Mechanic App (`Oil_Change_Parts`).
- [ ] Verify Mechanic and Rider interfaces have no price-editing capability; verify backend rejects price tampering payloads.
- [ ] Rider submits a `NEW_PART_PROPOSAL` in Rider App → saved as `PENDING_ADMIN_APPROVAL` and **excluded** from active official catalogue.
- [ ] Admin rejects a part request without a reason → blocked; with reason → status becomes `REJECTED` and rider is notified.
- [ ] Admin approves another `NEW_PART_PROPOSAL` and assigns an official `Official_Price_AED` → enters `Oil_Change_Parts` (`ACTIVE`), logs `Parts_Price_History`, and becomes selectable in Rider App and Oil Mechanic App.
- [ ] Mechanic completes an oil service using official parts + labour; spoofed client unit price in API payload is ignored in favor of server catalogue price.
- [ ] Admin updates the official part price in `Oil_Change_Parts` → `Parts_Price_History` logs previous vs. new AED price, **while previously generated `Oil_Change_Part_Usage` and `Oil_Change_Invoices` retain the original price snapshot**.

---

## Suite 4 — 10-Step Oil Change Workflow & Itemized Billing
- [ ] Rider submits Oil Change request with numeric `Current_KM >= Last_Approved_Service_KM` → status `PENDING_ADMIN_APPROVAL`.
- [ ] Lower-than-last-approved KM or cross-rider bike submission → rejected on server.
- [ ] Admin approves request and assigns an active `OIL_CHANGE_MECHANIC` → `APPROVED_WAITING_MECHANIC`.
- [ ] Unassigned mechanic cannot view, accept, start, or complete the job.
- [ ] Assigned mechanic accepts (`MECHANIC_ACCEPTED`) and starts (`SERVICE_IN_PROGRESS`).
- [ ] Mechanic submits unlisted part request (`Other_Part_Requests`) → pending Admin approval & pricing.
- [ ] Mechanic completes service with parts, labour, additional charges, discount, and invoice upload → status becomes `COMPLETED_PENDING_ADMIN_VERIFICATION`.
- [ ] Verify `Last_Approved_Service_KM` has **not** changed yet.
- [ ] Admin rejects completion without reason → blocked; with reason → returned as `RETURNED_FOR_CORRECTION` and old KM preserved.
- [ ] Admin approves completion → status becomes `COMPLETED`, `Last_Approved_Service_KM` updates to `Actual_Service_KM`, `Oil_Change_Invoices` moves to `APPROVED`, and Rider can open & export the itemized AED invoice.

---

## Suite 5 — Security, RBAC & Private Storage
- [ ] Rider A cannot view Rider B's profile, bike, Mulkiya, chat messages, oil requests, or invoices.
- [ ] Oil Mechanic cannot approve rider registrations, assign bikes, approve penalties, alter parts prices, or verify their own service completion.
- [ ] Read-only `VIEWER` admin cannot mutate records.
- [ ] Direct unauthenticated `GET /api/files/:fileId` returns HTTP `401` and unauthorized cross-rider file requests return `403`/`null`.
- [ ] Verify `/rider/`, `/admin/`, `/forms/`, `/oil-mechanic/`, `/mechanic/`, and their respective `manifest.webmanifest` & `sw.js` files return HTTP `200` on top-level load.

---

## Suite 6 — Permanent Google Sync, Drive Links, Document Viewer & Mulkiya Indicators
- [ ] Admin Panel shows live sync status (`CONNECTED` / `SYNCING` / `CONNECTION_ERROR`) + working **Sync Now** without nagging hourly Google OAuth popups.
- [ ] Every file upload across Rider, Admin, Forms, and Mechanic records a verified entry in `Drive_Files` with all 12 metadata columns (`File_ID`, `File_Name`, `Drive_File_ID`, `Drive_View_Link`, `Drive_Download_Link`, `File_Type`, `Related_Record_ID`, `Related_Rider_ID`, `Related_Bike_ID`, `Uploaded_By`, `Uploaded_At`, `Document_Status`).
- [ ] Verify `Mulkiya_Status` indicators match Dubai dates: `VALID` (>30d GREEN), `EXPIRING_SOON` (8–30d YELLOW), `URGENT` (0–7d ORANGE), `EXPIRED` (<0d RED), `NOT_UPLOADED` (missing file or date GREY).
- [ ] Running `runMulkiyaExpiryCheck` creates alerts for `ADMIN` and assigned active riders without duplicate same-day alerts.
- [ ] Admin **Replace Document** preserves old record (`IsReplaced = TRUE`, `Document_Status = REPLACED`), adds new `ACTIVE` document, and updates bike `MulkiyaFileID` & `MulkiyaExpiry`.
- [ ] Open multi-page PDF and image Mulkiya documents in `<MulkiyaDocumentViewer />` across Desktop & Mobile: verify full-screen fit, 50%–300% zoom, rotate 90°, multi-page scroll/Next/Prev, Back button, and authorized Download (`?download=1`).
