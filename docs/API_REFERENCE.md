# FLEDX Operations System — API Reference

All API calls target `POST /api/fledx` (Express proxy/runtime) or the deployed Google Apps Script Web App URL (`POST`) with JSON payload:

```json
{
  "action": "<actionName>",
  "token": "<sessionToken>",
  ...params
}
```

Standard response envelope:
```json
{
  "success": true,
  "message": "Human-readable status message",
  "data": {}
}
```

---

## 1. Authentication & Sessions
| Action | Role Scope | Description |
| --- | --- | --- |
| `registerRider` | Public | Registers rider (`Status: PENDING`) and optionally uploads private profile photo. |
| `loginRider` | Public | Authenticates approved active rider by Rider ID/Mobile + Password/PIN. |
| `validateRiderSession` | `RIDER` | Validates token and returns latest rider profile + bike status. |
| `adminLogin` | Public | Authenticates `Admin_Users` by Email + Password. |
| `validateAdminSession` | `ADMIN` | Validates admin token and returns role (`SUPER_ADMIN` / `ADMIN` / `VIEWER`). |
| `loginOilChangeMechanic` | Public | Authenticates `OIL_CHANGE_MECHANIC` by Mechanic ID + Password. |
| `validateOilMechanicSession` | `OIL_MECHANIC` | Validates oil mechanic token and active account flag. |
| `mechanicLogin` / `validateMechanicSession` | `MECHANIC` | Workshop mechanic login & session check. |

---

## 2. Rider App Endpoints (`RIDER` token required)
- `getRiderDashboard`: Returns profile, assigned bike (only if `AssignmentStatus === 'ACTIVE'`), pending request counts, unread notifications, and active oil summary.
- `updateRiderProfile` / `uploadRiderProfilePhoto`: Updates permitted profile fields or saves new profile photo to `Rider_Profile_Photos`.
- `getRiderDocuments` / `uploadRiderDocument`: Lists and uploads rider documents to `Other_Documents`.
- `getBikeMulkiya`: Returns Mulkiya file metadata **only** if the caller is currently assigned to that `BikeID`.
- `getOilChangeStatus` / `submitOilChangeRequest`: Enforces numeric `Submitted_Current_KM >= Last_Approved_Service_KM` and active bike ownership; sets `PENDING_ADMIN_APPROVAL`.
- `riderSubmitPartRequest`: Submits `CATALOGUE_PART` or `NEW_PART_PROPOSAL` (`Workflow_Status = PENDING_ADMIN_APPROVAL`) + optional photo (`Parts_Request_Photos`). Never sets price or inserts into `Oil_Change_Parts`.
- `riderSubmitRepairRequest`: Submits `Repair_Requests` + optional photo (`Repair_Request_Photos`).
- `getMyPartsAndRepairRequests`: Returns caller's part requests, repair requests, active official catalogue (`Oil_Change_Parts` where `ACTIVE`), and approved `Oil_Change_Invoices`.
- `getOilChangeInvoices`: Returns verified `APPROVED` invoices belonging to the logged-in rider.
- `getRiderNotifications` / `markNotificationRead`: Notification inbox & read flags.
- `getRiderChatMessages` / `sendRiderMessage`: Private support conversation + attachment + GPS location.

---

## 3. Forms App Endpoints (`ADMIN` / Forms Operator token)
> All ordinary fields are optional; critical state integrity rules are strictly enforced on the server.
- `getFormsInitialData`: Returns searchable riders, available/all bikes, active assignments, and canonical dropdown lists (`NOON FOOD`, `KEETA`, `CAREEM`, `AMAZON`, `CAREFOUR`, `TALABAT`, `NOON MINUTES`, `LULU`; parking: `HALA CARS`, `ABU DHABI`, `MADINA ZAYED`, `DUBAI`, `AL AIN`).
- `createHandover`: Blocks with `RIDER ALREADY HAS A BIKE` if rider holds an active bike; blocks if bike is already `ASSIGNED` or in `MAINTENANCE`. Creates append-only `Handover` row + `Live_Assigned_Bikes` row + updates bike status to `ASSIGNED`.
- `createReceiving`: Blocks with `NO BIKE ASSIGNED` if rider has no active assignment. If `NextBikeStatus === 'PARKING'`, requires valid `ParkingLocation`. Closes `Live_Assigned_Bikes` (`CLOSED`), sets bike status & clears rider Mulkiya visibility, creates pending penalty if toggled (`ApprovalStatus: PENDING`).
- `addBike`: Generates unique `BikeID`, blocks duplicate `RegistrationNumber`, stores Mulkiya privately, never auto-assigns to a rider.
- `createBikeInspection`: Appends `Bike_Inspections` + updates bike status (`AVAILABLE` / `MAINTENANCE` / `PARKING`) + records `Maintenance_History`.

---

## 4. Oil Change Mechanic Endpoints (`OIL_MECHANIC` token)
- `getOilMechanicDashboard`: Returns **only** `Oil_Change` jobs assigned to caller's `Mechanic_ID`, active `Oil_Change_Parts` catalogue (read-only prices), and caller's `Other_Part_Requests`.
- `mechanicAcceptOilJob` (`Request_ID`): Moves `APPROVED_WAITING_MECHANIC` -> `MECHANIC_ACCEPTED`. Enforces `Mechanic_ID === caller`.
- `mechanicStartOilService` (`Request_ID`): Moves `MECHANIC_ACCEPTED` / `RETURNED_FOR_CORRECTION` -> `SERVICE_IN_PROGRESS`.
- `mechanicCompleteOilService`:
  - Inputs: `Request_ID`, `Actual_Service_KM`, `Service_Completion_Date`, `Oil_Type`, `Oil_Quantity`, `Parts_Used: [{ Part_ID, Quantity }]`, `Labour_Charge_AED`, `Additional_Charges_AED`, `Discount_AED`, `Service_Remarks`, optional receipt photo (`Oil_Change_Invoices`).
  - **Server Security**: Ignores any client-sent unit price; looks up official `Unit_Price_AED` from active `Oil_Change_Parts`; calculates `Line_Total_AED`, `Parts_Total_AED`, and `Grand_Total_AED = Parts_Total + Labour + Additional - Discount`; writes price snapshots to `Oil_Change_Part_Usage` and `Oil_Change_Invoices`; sets `Workflow_Status = COMPLETED_PENDING_ADMIN_VERIFICATION`. **Does NOT modify `Last_Approved_Service_KM`.**
- `mechanicSubmitOtherPartRequest`: Logs unlisted part justification to `Other_Part_Requests` (`PENDING_ADMIN_APPROVAL`).

---

## 5. Admin Panel Endpoints (`ADMIN` token; write ops require `SUPER_ADMIN` or `ADMIN`)
- `getAdminDashboard`, `getAllRiders`, `approveRider`, `rejectRider`, `toggleRiderStatus`
- `getAllBikes`, `updateBike`, `uploadBikeMulkiya`
- `getAllDocuments` / `getDriveFilesRegistry`: Returns enriched document rows (with `Expiry_Status`, `Days_To_Expiry`, replacement chain) and all verified Drive file records (`Drive_Files`).
- `replaceDocument`: Uploads replacement PDF/image, verifies storage/Drive save, preserves superseded row (`IsReplaced = TRUE`, `Document_Status = REPLACED`), inserts new `ACTIVE` document row, and updates assigned bike `MulkiyaFileID` / `MulkiyaExpiry` when `DocumentType === 'MULKIYA'`.
- `runMulkiyaExpiryCheck`: Runs Dubai (`Asia/Dubai`) Mulkiya expiry evaluation (`VALID`, `EXPIRING_SOON`, `URGENT`, `EXPIRED`, `NOT_UPLOADED`) and emits deduplicated daily notifications to `ADMIN` and actively assigned riders.
- `getPartsCatalogue` / `getPartsPriceHistory` / `adminSavePart` / `adminTogglePartStatus`: Official parts CRUD with automatic `Parts_Price_History` audit logging. Historical invoices remain untouched.
- `adminGetPartsAndRepairRequests`: Lists `Rider_Part_Requests`, `Other_Part_Requests`, and `Repair_Requests`.
- `adminReviewRiderPartRequest`: Approves/rejects rider requests; for `NEW_PART_PROPOSAL`, creates `Oil_Change_Parts` + `Parts_Price_History` only when Admin supplies an official name, category, and AED price.
- `adminReviewOtherPartRequest`: Approves/rejects mechanic unlisted part requests with official AED price and optional addition to `Oil_Change_Parts`.
- `adminReviewRepairRequest`: Updates repair workflow status (`APPROVED`, `IN_PROGRESS`, `COMPLETED`, `REJECTED`), notes, and mechanic assignment.
- `adminReviewOilRequest` / `adminAssignOilMechanic`: Stage 1 approval/rejection + mechanic assignment.
- `adminVerifyOilCompletion`: Final verification of completed service + itemized AED invoice. On `APPROVE`, sets `Workflow_Status = COMPLETED`, updates `Invoice_Status = APPROVED`, unlocks invoice for Rider, and updates bike/assignment `Last_Approved_Service_KM = Actual_Service_KM`. On `REJECT`, returns job to `RETURNED_FOR_CORRECTION` with mandatory reason and preserves old KM.
- `adminReviewPenalty`: Approves or rejects proposed penalties without automatic payroll deduction.
- `getAdminReports` (`fromDate`, `toDate`): Returns summary totals (`totalPartsSpendAED`, `totalServiceBillingAED`, `approvedPenaltiesAED`) plus all 14+ filtered operational datasets (`partsUsageSummary`, `partUsageLines`, `oilInvoices`, `oilChanges`, `repairRequests`, `riderPartRequests`, `penalties`, `inspections`, `maintenance`, `handovers`, `receivings`, `mechanicPerformance`, `projectReports`).

---

## 6. Protected File Access & Permanent Google Sync
- **Express File Proxy**: `GET /api/files/:fileId?token=<sessionToken>` (also supports `Authorization: Bearer <sessionToken>` and `?download=1` for `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`) validates session ownership/role (`ADMIN`, assigned `RIDER`, or assigned `MECHANIC`/`OIL_MECHANIC`) before streaming bytes from private storage.
- **Google Sync Control**: `GET /api/google/status`, `POST /api/google/sync-now` (`direction: 'push' | 'pull'`, requires `ADMIN` token), and `POST /api/google/apps-script` store/manage the permanent Apps Script Web App connection (`execute as owner`) with exponential-backoff retry and timestamped error logs (`CONNECTED`, `SYNCING`, `CONNECTION_ERROR`).
- **Apps Script**: `getDocumentSecurely` and `getBikeMulkiya` return base64 content only to authorized callers (`ADMIN`, assigned `RIDER`, or assigned `MECHANIC`/`OIL_MECHANIC`).
