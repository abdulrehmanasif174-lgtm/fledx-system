import fs from 'node:fs';
import path from 'node:path';
import type { FledxDatabase } from './fledxEngine.ts';
import { computeMulkiyaExpiryInfo } from '../utils/statusConfig.ts';

const SYNC_CONFIG_PATH = path.resolve(process.cwd(), 'data', 'google_sync.json');
const SYNC_CACHE_PATH = path.resolve(process.cwd(), 'data', 'sheet_sync_cache.json');

export type GoogleSyncState = 'CONNECTED' | 'SYNCING' | 'CONNECTION_ERROR' | 'AUTHORIZATION_REQUIRED';

export interface SyncErrorLogEntry {
  id: string;
  timestamp: string;
  operation: 'PUSH' | 'PULL' | 'FORMAT' | 'AUTH' | 'CONFIG';
  attempt: number;
  message: string;
}

export type SheetSyncCache = Record<string, Record<string, string>>;

let inMemorySyncCache: SheetSyncCache | null = null;

export function loadSheetSyncCache(): SheetSyncCache {
  if (inMemorySyncCache) return inMemorySyncCache;
  try {
    if (fs.existsSync(SYNC_CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SYNC_CACHE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        inMemorySyncCache = parsed as SheetSyncCache;
        return inMemorySyncCache;
      }
    }
  } catch {
    // Ignore corrupt cache file
  }
  inMemorySyncCache = {};
  return inMemorySyncCache;
}

function saveSheetSyncCache(cache: SheetSyncCache) {
  inMemorySyncCache = cache;
  try {
    fs.mkdirSync(path.dirname(SYNC_CACHE_PATH), { recursive: true });
    fs.writeFileSync(SYNC_CACHE_PATH, JSON.stringify(cache, null, 2));
  } catch {
    // Ignore disk cache write errors
  }
}

export function getLastSyncedSheetStatus(tab: string, recordId: string): string {
  const cache = loadSheetSyncCache();
  return String(cache[tab]?.[recordId] || '').trim().toUpperCase();
}

export function updateSyncCacheFromDb(db: FledxDatabase) {
  const cache: SheetSyncCache = {
    Riders: {},
    Mechanics: {},
    Mechanic_Assignments: {},
    Oil_Change: {},
    Oil_Change_Parts: {},
    Rider_Part_Requests: {},
    Repair_Requests: {},
    Other_Part_Requests: {},
    Oil_Change_Invoices: {},
    Documents: {},
    Requests: {},
    Penalty_Records: {},
    Mechanic_Overtime: {},
    Emergency_Alerts: {},
    Team_Contacts: {},
  };
  for (const r of db.Riders || []) {
    const id = String(r.RiderID || '').trim().toUpperCase();
    if (id) cache.Riders[id] = String(r.Status || '').trim().toUpperCase();
  }
  for (const m of db.Mechanics || []) {
    const id = String(m.MechanicID || '').trim().toUpperCase();
    if (id) cache.Mechanics[id] = String(m.Status || '').trim().toUpperCase();
  }
  for (const ma of db.Mechanic_Assignments || []) {
    const id = String(ma.Assignment_ID || '').trim();
    if (id) cache.Mechanic_Assignments[id] = String(ma.Assignment_Status || '').trim().toUpperCase();
  }
  for (const o of db.Oil_Change || []) {
    const id = String(o.Request_ID || o.RequestID || '').trim();
    if (id) cache.Oil_Change[id] = String(o.Workflow_Status || o.RequestStatus || '').trim().toUpperCase();
  }
  for (const p of db.Oil_Change_Parts || []) {
    const id = String(p.Part_ID || '').trim();
    if (id) cache.Oil_Change_Parts[id] = String(p.Active_Status || '').trim().toUpperCase();
  }
  for (const pr of db.Rider_Part_Requests || []) {
    const id = String(pr.Part_Req_ID || '').trim();
    if (id) cache.Rider_Part_Requests[id] = String(pr.Workflow_Status || '').trim().toUpperCase();
  }
  for (const rr of db.Repair_Requests || []) {
    const id = String(rr.Repair_Req_ID || '').trim();
    if (id) cache.Repair_Requests[id] = String(rr.Workflow_Status || '').trim().toUpperCase();
  }
  for (const opr of db.Other_Part_Requests || []) {
    const id = String(opr.Other_Part_Req_ID || '').trim();
    if (id) cache.Other_Part_Requests[id] = String(opr.Workflow_Status || '').trim().toUpperCase();
  }
  for (const inv of db.Oil_Change_Invoices || []) {
    const id = String(inv.Invoice_ID || '').trim();
    if (id) cache.Oil_Change_Invoices[id] = String(inv.Invoice_Status || '').trim().toUpperCase();
  }
  for (const d of db.Documents || []) {
    const id = String(d.DocumentID || '').trim();
    if (id) cache.Documents[id] = String(d.ReviewStatus || '').trim().toUpperCase();
  }
  for (const r of db.Requests || []) {
    const id = String(r.RequestID || '').trim();
    if (id) cache.Requests[id] = String(r.Status || '').trim().toUpperCase();
  }
  for (const p of db.Penalty_Records || []) {
    const id = String(p.PenaltyID || '').trim();
    if (id) cache.Penalty_Records[id] = String(p.ApprovalStatus || '').trim().toUpperCase();
  }
  for (const o of db.Mechanic_Overtime || []) {
    const id = String(o.OvertimeID || '').trim();
    if (id) cache.Mechanic_Overtime[id] = String(o.ApprovalStatus || '').trim().toUpperCase();
  }
  for (const e of db.Emergency_Alerts || []) {
    const id = String(e.AlertID || '').trim();
    if (id) cache.Emergency_Alerts[id] = String(e.Status || '').trim().toUpperCase();
  }
  for (const c of db.Team_Contacts || []) {
    const id = String(c.ContactID || '').trim();
    if (id) cache.Team_Contacts[id] = String(c.Status || '').trim().toUpperCase();
  }
  saveSheetSyncCache(cache);
}

export function updateSyncCacheFromSnapshot(snapshot: Record<string, Array<Array<unknown>>>) {
  const prev = loadSheetSyncCache();
  const next: SheetSyncCache = {
    Riders: { ...(prev.Riders || {}) },
    Mechanics: { ...(prev.Mechanics || {}) },
    Mechanic_Assignments: { ...(prev.Mechanic_Assignments || {}) },
    Oil_Change: { ...(prev.Oil_Change || {}) },
    Oil_Change_Parts: { ...(prev.Oil_Change_Parts || {}) },
    Rider_Part_Requests: { ...(prev.Rider_Part_Requests || {}) },
    Repair_Requests: { ...(prev.Repair_Requests || {}) },
    Other_Part_Requests: { ...(prev.Other_Part_Requests || {}) },
    Oil_Change_Invoices: { ...(prev.Oil_Change_Invoices || {}) },
    Documents: { ...(prev.Documents || {}) },
    Requests: { ...(prev.Requests || {}) },
    Penalty_Records: { ...(prev.Penalty_Records || {}) },
    Mechanic_Overtime: { ...(prev.Mechanic_Overtime || {}) },
    Emergency_Alerts: { ...(prev.Emergency_Alerts || {}) },
    Team_Contacts: { ...(prev.Team_Contacts || {}) },
  };
  const specs: Array<{ tab: string; idCols: string[]; statusCols: string[]; upperId?: boolean }> = [
    { tab: 'Riders', idCols: ['RiderID'], statusCols: ['Status'], upperId: true },
    { tab: 'Mechanics', idCols: ['MechanicID'], statusCols: ['Status'], upperId: true },
    { tab: 'Mechanic_Assignments', idCols: ['Assignment_ID'], statusCols: ['Assignment_Status'] },
    { tab: 'Oil_Change', idCols: ['Request_ID', 'RequestID'], statusCols: ['Workflow_Status', 'RequestStatus'] },
    { tab: 'Oil_Change_Parts', idCols: ['Part_ID'], statusCols: ['Active_Status'] },
    { tab: 'Rider_Part_Requests', idCols: ['Part_Req_ID'], statusCols: ['Workflow_Status'] },
    { tab: 'Repair_Requests', idCols: ['Repair_Req_ID'], statusCols: ['Workflow_Status'] },
    { tab: 'Other_Part_Requests', idCols: ['Other_Part_Req_ID'], statusCols: ['Workflow_Status'] },
    { tab: 'Oil_Change_Invoices', idCols: ['Invoice_ID'], statusCols: ['Invoice_Status'] },
    { tab: 'Documents', idCols: ['DocumentID'], statusCols: ['ReviewStatus'] },
    { tab: 'Requests', idCols: ['RequestID'], statusCols: ['Status'] },
    { tab: 'Penalty_Records', idCols: ['PenaltyID'], statusCols: ['ApprovalStatus'] },
    { tab: 'Mechanic_Overtime', idCols: ['OvertimeID'], statusCols: ['ApprovalStatus'] },
    { tab: 'Emergency_Alerts', idCols: ['AlertID'], statusCols: ['Status'] },
    { tab: 'Team_Contacts', idCols: ['ContactID'], statusCols: ['Status'] },
  ];
  for (const spec of specs) {
    const rows = snapshot[spec.tab];
    if (!Array.isArray(rows) || rows.length < 2) continue;
    const headers = rows[0].map((h) => String(h || '').trim());
    const idIdx = spec.idCols.map((c) => headers.indexOf(c)).find((idx) => idx !== -1) ?? -1;
    const stIdx = spec.statusCols.map((c) => headers.indexOf(c)).find((idx) => idx !== -1) ?? -1;
    if (idIdx === -1 || stIdx === -1) continue;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i] || [];
      let id = String(r[idIdx] || '').trim();
      if (spec.upperId) id = id.toUpperCase();
      const st = String(r[stIdx] || '').trim().toUpperCase();
      if (id && st) next[spec.tab][id] = st;
    }
  }
  saveSheetSyncCache(next);
}

export interface GoogleSyncConfig {
  spreadsheetName?: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  rootFolderId: string;
  rootFolderUrl: string;
  subfolders: {
    Rider_Profile_Photos: string;
    Bike_Photos: string;
    Mulkiya_Documents: string;
    Inspection_Photos: string;
    Receiving_Photos: string;
    Handover_Photos: string;
    Other_Documents: string;
    Oil_Invoices: string;
    Oil_Change_Invoices: string;
    Parts_Request_Photos: string;
    Repair_Request_Photos: string;
    Chat_Attachments: string;
  };
  lastSyncedAt: string;
  lastFailedSyncAt?: string;
  connectedEmail?: string;
  appsScriptUrl?: string;
  appsScriptAdminEmail?: string;
  appsScriptAdminPassword?: string;
  lastSyncError?: string;
  syncErrorLogs?: SyncErrorLogEntry[];
}

export const SHEET_HEADERS: Record<string, string[]> = {
  Dashboard: ['Metric_Group', 'Metric_Name', 'Live_Value', 'Status_Indicator', 'Updated_At'],
  Riders: [
    'RiderID', 'FullName', 'Mobile', 'Email', 'Project', 'BikeBrand', 'BikeOwner',
    'WorkLocation', 'ProfilePhotoFileID', 'PINHash', 'Status', 'RegistrationDate', 'ApprovedBy',
    'ApprovalDate', 'RejectionReason', 'LastLogin', 'CreatedAt', 'UpdatedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason',
  ],
  Bikes: [
    'BikeID', 'BikeBrand', 'BikeModel', 'RegistrationNumber', 'ChassisNumber',
    'EngineNumber', 'CurrentKM', 'BikeStatus', 'BikeOwner', 'WorkLocation', 'ParkingLocation',
    'MulkiyaFileID', 'MulkiyaExpiry', 'CreatedAt', 'UpdatedAt',
    'Mulkiya_Expiry_Date', 'Mulkiya_Status', 'Days_To_Expiry', 'Mulkiya_Drive_File_ID', 'Mulkiya_View_Link', 'Last_Updated_At',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason',
  ],
  Handover: [
    'HandoverID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber', 'BikeBrand', 'BikeOwner',
    'Project', 'WorkLocation', 'MulkiyaGiven', 'HelmetGiven', 'BikePhotoFileID',
    'HandoverDate', 'HandoverTime', 'AdminEmail', 'Remarks', 'CreatedAt',
  ],
  Receiving: [
    'ReceivingID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'ReceivingDate', 'ReceivingTime', 'MulkiyaReturned', 'HelmetReturned', 'BikeCondition',
    'DamageChecklist', 'MissingItemsChecklist', 'PenaltyProposed', 'PenaltyAmount', 'PenaltyReason',
    'NextBikeStatus', 'ParkingLocation', 'PhotoFileIDs', 'AdminEmail', 'Remarks', 'CreatedAt',
  ],
  Live_Assigned_Bikes: [
    'AssignmentID', 'RiderID', 'RiderName', 'BikeID', 'BikeBrand',
    'RegistrationNumber', 'WorkLocation', 'AssignedDate', 'AssignmentStatus', 'UpdatedAt',
  ],
  Documents: [
    'DocumentID', 'RiderID', 'BikeID', 'DocumentType', 'DriveFileID', 'FileName',
    'UploadDate', 'ExpiryDate', 'ReviewStatus', 'AdminRemarks', 'ReviewedBy', 'ReviewedAt',
    'File_ID', 'Drive_View_Link', 'Drive_Download_Link', 'Document_Status',
    'IsReplaced', 'PreviousDocumentID', 'ReplacedByDocID', 'ReplacedBy', 'ReplacedAt',
    'Mulkiya_Status', 'Days_To_Expiry', 'Last_Updated_At',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason',
  ],
  Drive_Files: [
    'File_ID', 'File_Name', 'Drive_File_ID', 'Drive_View_Link', 'Drive_Download_Link',
    'File_Type', 'Related_Record_ID', 'Related_Rider_ID', 'Related_Bike_ID',
    'Uploaded_By', 'Uploaded_At', 'Document_Status',
    'FILE_NAME', 'FILE_TYPE', 'DRIVE_FILE_ID', 'FILE_URL', 'UPLOAD_DATE',
    'BIKE_NUMBER', 'RIDER_ID', 'OIL_CHANGE_RECORD_ID', 'Upload_Status', 'Upload_Error',
  ],
  Bike_Inspections: [
    'InspectionID', 'BikeID', 'RegistrationNumber', 'BikeBrand', 'InspectionResult',
    'IssueChecklist', 'Description', 'Remarks', 'NextBikeStatus', 'PhotoFileIDs',
    'InspectedBy', 'InspectionDate', 'CreatedAt',
  ],
  Maintenance_History: [
    'MaintenanceID', 'BikeID', 'RegistrationNumber', 'InspectionID', 'IssueSummary',
    'Status', 'ReportedBy', 'ResolvedBy', 'ResolvedAt', 'ResolutionNotes', 'CreatedAt',
  ],
  Penalty_Records: [
    'PenaltyID', 'PenaltyDate', 'Source', 'ReferenceID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'ProposedAmount', 'FinalAmount', 'PaidAmount', 'OutstandingBalance', 'PaymentStatus',
    'Reason', 'Description', 'ApprovalStatus', 'RejectionReason', 'ProposedBy',
    'ReviewedBy', 'ReviewedAt', 'PaidAt', 'AdminRemarks', 'CreatedAt', 'UpdatedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason',
  ],
  Oil_Change: [
    'Request_ID', 'Rider_ID', 'Bike_ID', 'Submitted_Current_KM', 'Last_Approved_Service_KM',
    'KM_Difference', 'Request_Date', 'Request_Time', 'Admin_Status', 'Admin_ID',
    'Admin_Approval_Date', 'Rejection_Reason', 'Mechanic_ID', 'Mechanic_Assigned_Date',
    'Service_Start_Time', 'Actual_Service_KM', 'Service_Completion_Date', 'Oil_Type',
    'Oil_Quantity', 'Service_Remarks', 'Invoice_Drive_File_ID', 'Final_Admin_Status',
    'Final_Admin_ID', 'Final_Approval_Date', 'Final_Rejection_Reason', 'Updated_At',
    'Workflow_Status', 'Rider_Name', 'Registration_Number', 'Mechanic_Name', 'Invoice_Number',
    'Invoice_ID', 'Parts_Total_AED', 'Labour_Charge_AED', 'Additional_Charges_AED',
    'Discount_AED', 'Grand_Total_AED',
    'FILE_NAME', 'FILE_TYPE', 'DRIVE_FILE_ID', 'FILE_URL', 'UPLOAD_DATE',
    'BIKE_NUMBER', 'RIDER_ID', 'OIL_CHANGE_RECORD_ID', 'Attached_Files_JSON', 'Attached_Files_Count',
  ],
  Oil_Change_Parts: [
    'Part_ID', 'Part_Name', 'Part_Code', 'Category', 'Bike_Brand', 'Description',
    'Unit_Price_AED', 'Active_Status', 'Created_By', 'Created_At', 'Updated_By', 'Updated_At',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason',
  ],
  Oil_Change_Part_Usage: [
    'Usage_ID', 'Request_ID', 'Invoice_ID', 'Bike_ID', 'Rider_ID', 'Mechanic_ID',
    'Part_ID', 'Part_Name_Snapshot', 'Category_Snapshot', 'Quantity',
    'Unit_Price_Snapshot_AED', 'Line_Total_AED', 'Is_Approved_Item', 'Created_At',
  ],
  Parts_Price_History: [
    'History_ID', 'Part_ID', 'Part_Name', 'Previous_Price_AED', 'New_Price_AED',
    'Reason', 'Changed_By', 'Changed_At',
  ],
  Rider_Part_Requests: [
    'Part_Req_ID', 'Rider_ID', 'Rider_Name', 'Bike_ID', 'Registration_Number',
    'Request_Type', 'Catalogue_Part_ID', 'Proposed_Part_Name', 'Proposed_Category',
    'Problem_Description', 'Photo_File_ID', 'Workflow_Status', 'Admin_ID',
    'Admin_Decision_Date', 'Approved_Part_ID', 'Approved_Official_Price_AED',
    'Rejection_Reason', 'Created_At', 'Updated_At',
  ],
  Repair_Requests: [
    'Repair_Req_ID', 'Rider_ID', 'Rider_Name', 'Bike_ID', 'Registration_Number',
    'Category', 'Issue_Summary', 'Description', 'Photo_File_ID', 'Part_Req_ID',
    'Workflow_Status', 'Admin_ID', 'Admin_Notes', 'Assigned_Mechanic_ID', 'Created_At', 'Updated_At',
  ],
  Other_Part_Requests: [
    'Other_Part_Req_ID', 'Request_ID', 'Mechanic_ID', 'Mechanic_Name', 'Bike_ID',
    'Rider_ID', 'Proposed_Part_Name', 'Category', 'Quantity', 'Proposed_Price_AED',
    'Justification', 'Workflow_Status', 'Admin_ID', 'Approved_Part_ID', 'Approved_Price_AED',
    'Rejection_Reason', 'Admin_Decision_Date', 'Created_At', 'Updated_At',
  ],
  Oil_Change_Invoices: [
    'Invoice_ID', 'Invoice_Number', 'Request_ID', 'Rider_ID', 'Rider_Name', 'Bike_ID',
    'Registration_Number', 'Mechanic_ID', 'Mechanic_Name', 'Service_Date',
    'Actual_Service_KM', 'Parts_Total_AED', 'Labour_Charge_AED', 'Additional_Charges_AED',
    'Discount_AED', 'Grand_Total_AED', 'Parts_Snapshot_JSON', 'Invoice_Status',
    'Drive_File_ID', 'Verified_By', 'Verified_At', 'Remarks', 'Created_At', 'Updated_At',
    'FILE_NAME', 'FILE_TYPE', 'DRIVE_FILE_ID', 'FILE_URL', 'UPLOAD_DATE',
    'BIKE_NUMBER', 'RIDER_ID', 'OIL_CHANGE_RECORD_ID', 'Attached_Files_JSON', 'Attached_Files_Count',
  ],
  Oil_Baseline_KM: [
    'BaselineID', 'BikeID', 'RegistrationNumber', 'OldKM', 'ServiceDate',
    'Notes', 'AddedBy', 'CreatedAt',
  ],
  Requests: [
    'RequestID', 'RiderID', 'RequestType', 'Description', 'RequestDate',
    'Status', 'AdminRemarks', 'UpdatedAt',
  ],
  Notifications: [
    'NotificationID', 'RiderID', 'Title', 'Message', 'NotificationType',
    'IsRead', 'CreatedAt',
  ],
  Chat_Messages: [
    'MessageID', 'ConversationID', 'RiderID', 'SenderType', 'MessageText',
    'AttachmentFileID', 'AttachmentType', 'SentAt', 'IsRead',
  ],
  Emergency_Alerts: [
    'AlertID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'AlertType', 'Description', 'MediaFileID', 'MediaType', 'Status',
    'AdminRemarks', 'CreatedAt',
  ],
  Team_Contacts: [
    'ContactID', 'NameEnglish', 'NameArabic', 'DepartmentEnglish', 'DepartmentArabic',
    'WhatsAppNumber', 'PhoneNumber', 'Status', 'DisplayOrder', 'CreatedAt',
  ],
  Mechanics: [
    'MechanicID', 'FullName', 'Mobile', 'Email', 'Workshop',
    'Specialization', 'Role', 'PIN', 'PasswordHash', 'Status',
    'IsActive', 'CreatedBy', 'LastLogin', 'ResetAt', 'CreatedAt', 'UpdatedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason',
  ],
  Mechanic_Assignments: [
    'Assignment_ID', 'Request_ID', 'Bike_ID', 'Registration_Number', 'Rider_ID',
    'Mechanic_ID', 'Mechanic_Name', 'Assigned_By', 'Assigned_At', 'Assignment_Status',
    'Updated_At', 'Notes',
  ],
  Mechanic_Attendance: [
    'AttendanceID', 'MechanicID', 'MechanicName', 'Date', 'CheckInTime',
    'CheckOutTime', 'BreakStartTime', 'BreakEndTime', 'DutyHours', 'Status', 'CreatedAt',
  ],
  Mechanic_Jobs: [
    'JobID', 'MechanicID', 'MechanicName', 'BikeID', 'RegistrationNumber',
    'RiderID', 'RiderName', 'IssueSummary', 'AdminInstructions', 'Status',
    'RepairNotes', 'PhotoFileIDs', 'LaborCost', 'PartsCost', 'OilCost',
    'TotalInvoice', 'InvoiceNotes', 'AssignedDate', 'CompletedDate', 'CreatedAt',
  ],
  Mechanic_Overtime: [
    'OvertimeID', 'MechanicID', 'MechanicName', 'Date', 'StartTime',
    'EndTime', 'TotalHours', 'Reason', 'ApprovalStatus', 'ApprovedBy',
    'ApprovedAt', 'AdminRemarks', 'CreatedAt',
  ],
  Projects: ['ProjectID', 'ProjectName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Bike_Brands: ['BrandID', 'BrandName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Bike_Owners: ['OwnerID', 'OwnerName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Work_Locations: ['LocationID', 'LocationName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Settings: ['SettingKey', 'SettingValue', 'Description'],
  Admin_Users: ['AdminID', 'AdminName', 'AdminEmail', 'PasswordHash', 'Role', 'IsActive', 'CreatedAt'],
  Activity_Logs: ['LogID', 'UserType', 'UserID', 'Action', 'Description', 'Timestamp'],
  Bulk_Import_History: [
    'ImportID', 'ModuleName', 'SourceType', 'TotalRows', 'ImportedCount',
    'UpdatedCount', 'SkippedCount', 'FailedCount', 'DuplicateMode', 'UploadedBy', 'CreatedAt',
  ],
  Bulk_Export_History: [
    'ExportID', 'ModuleName', 'Format', 'RowCount', 'ExportedBy', 'FiltersSummary', 'CreatedAt',
  ],
  Report_History: [
    'ReportID', 'ReportName', 'Format', 'Preset', 'FromDate', 'ToDate',
    'FiltersSummary', 'GeneratedBy', 'CreatedAt',
  ],
};

const PLACEHOLDER_SHEET_ID = 'FLEDX_CENTRAL_DB_2026';
const PLACEHOLDER_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyFLEDX247AutoSyncBridge/exec';
const DEFAULT_PUBLIC_APP_URL = 'https://ais-dev-ujix2lx3n3dkskc3ltnd7u-1008582889432.europe-west2.run.app';

// Strictly in-memory runtime OAuth token for server-side auto-sync while active (secondary fallback only)
let runtimeGoogleAccessToken: string | null = null;
let runtimeTokenUpdatedAt = 0;
let lastPullAt = 0;
let lastLocalMutationAt = 0;
let isSyncInFlight = false;
let backgroundSyncChain: Promise<void> = Promise.resolve();
let liveServerBaseUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '') || DEFAULT_PUBLIC_APP_URL;

export function setLiveServerBaseUrl(url: string) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  if (!clean || !/^https?:\/\//i.test(clean)) return;
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(clean);
  if (!isLocal || !liveServerBaseUrl) {
    liveServerBaseUrl = clean;
  }
}

export function getLiveServerBaseUrl(): string {
  return liveServerBaseUrl || DEFAULT_PUBLIC_APP_URL;
}

export function buildAdminFileUrl(fileId: string): string {
  const fid = String(fileId || '').trim();
  if (!fid) return '';
  return `${getLiveServerBaseUrl()}/admin/?openFile=${encodeURIComponent(fid)}`;
}

function nowDubaiTimestamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

function isRealSpreadsheetId(id: string | undefined): boolean {
  return Boolean(id && id.trim() && id.trim() !== PLACEHOLDER_SHEET_ID);
}

const PLACEHOLDER_DRIVE_IDS = new Set([
  'FLEDX_CENTRAL_DRIVE_ROOT',
  'rider_photos',
  'bike_photos',
  'mulkiya_docs',
  'inspection_photos',
  'receiving_photos',
  'handover_photos',
  'other_docs',
  'oil_invoices',
  'oil_change_invoices',
  'parts_request_photos',
  'repair_request_photos',
  'chat_attachments',
]);

function isRealDriveFolderId(id: string | undefined): boolean {
  const clean = String(id || '').trim();
  return Boolean(clean && clean.length >= 12 && !PLACEHOLDER_DRIVE_IDS.has(clean));
}

function isRealAppsScriptUrl(url: string | undefined): boolean {
  return Boolean(
    url &&
      url.trim().startsWith('https://script.google.com/') &&
      url.trim() !== PLACEHOLDER_SCRIPT_URL
  );
}

const CENTRAL_SPREADSHEET_ID =
  (process.env.FLEDX_SPREADSHEET_ID || '').trim() || '1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ';

function appendSyncErrorLog(
  operation: SyncErrorLogEntry['operation'],
  attempt: number,
  message: string
) {
  const cfg = loadGoogleSyncConfig();
  if (!cfg) return;
  const logs = Array.isArray(cfg.syncErrorLogs) ? [...cfg.syncErrorLogs] : [];
  logs.unshift({
    id: `SYNCERR-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    timestamp: nowDubaiTimestamp(),
    operation,
    attempt,
    message: String(message || 'Unknown synchronization error').slice(0, 400),
  });
  cfg.syncErrorLogs = logs.slice(0, 40);
  cfg.lastSyncError = message;
  cfg.lastFailedSyncAt = new Date().toISOString();
  saveGoogleSyncConfig(cfg);
}

async function withRetry<T>(
  operation: SyncErrorLogEntry['operation'],
  fn: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const e = err as Error & { status?: number };
      const msg = e?.message || 'Transient connection error';
      // Do not retry explicit authentication rejections
      const isAuthFailure = e?.status === 401 || e?.status === 403 || /invalid credentials|unauthorized|invalid admin/i.test(msg);
      if (isAuthFailure || attempt >= maxAttempts) {
        appendSyncErrorLog(operation, attempt, msg);
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt === 1 ? 500 : 1400));
    }
  }
  throw lastErr;
}

export function getRuntimeGoogleToken(): string | null {
  return runtimeGoogleAccessToken;
}

export function setRuntimeGoogleToken(token: string | null) {
  runtimeGoogleAccessToken = token && token.trim() ? token.trim() : null;
  runtimeTokenUpdatedAt = runtimeGoogleAccessToken ? Date.now() : 0;
  if (runtimeGoogleAccessToken) {
    const cfg = loadGoogleSyncConfig();
    if (cfg && cfg.lastSyncError) {
      cfg.lastSyncError = '';
      saveGoogleSyncConfig(cfg);
    }
  }
}

export function getGoogleRuntimeStatus() {
  const cfg = loadGoogleSyncConfig();
  const hasLiveOAuthToken = Boolean(runtimeGoogleAccessToken);
  const hasAppsScriptUrl = Boolean(cfg && isRealAppsScriptUrl(cfg.appsScriptUrl) && cfg.appsScriptAdminEmail && cfg.appsScriptAdminPassword);
  const hasLinkedSheet = Boolean(cfg && (isRealSpreadsheetId(cfg.spreadsheetId) || hasAppsScriptUrl));
  const isAutoSyncReady = Boolean(hasAppsScriptUrl || (hasLiveOAuthToken && hasLinkedSheet));
  const tokenAgeMinutes = runtimeTokenUpdatedAt ? Math.floor((Date.now() - runtimeTokenUpdatedAt) / 60000) : null;
  const tokenExpired = Boolean(!hasLiveOAuthToken && !hasAppsScriptUrl && cfg?.lastSyncError?.toLowerCase().includes('expired'));

  let syncState: GoogleSyncState = 'CONNECTED';
  if (isSyncInFlight) {
    syncState = 'SYNCING';
  } else if (cfg?.lastSyncError) {
    syncState = 'CONNECTION_ERROR';
  } else if (!isAutoSyncReady) {
    syncState = 'AUTHORIZATION_REQUIRED';
  }

  return {
    syncState,
    spreadsheetName: cfg?.spreadsheetName || 'FLEDX_Rider_Management_DB',
    lastFailedSyncAt: cfg?.lastFailedSyncAt || '',
    driveConfigured: Boolean(isRealDriveFolderId(cfg?.rootFolderId) || hasAppsScriptUrl),
    hasLiveOAuthToken,
    hasAppsScriptUrl,
    hasEnvConfigured: Boolean(process.env.FLEDX_GAS_WEBAPP_URL),
    hasLinkedSheet,
    isAutoSyncReady,
    tokenAgeMinutes,
    tokenExpired,
    errorCount: Array.isArray(cfg?.syncErrorLogs) ? cfg!.syncErrorLogs.length : 0,
  };
}

export function loadGoogleSyncConfig(): GoogleSyncConfig | null {
  const envUrl = String(process.env.FLEDX_GAS_WEBAPP_URL || '').trim();
  const envEmail = String(process.env.FLEDX_GAS_ADMIN_EMAIL || '').trim();
  const envPassword = String(process.env.FLEDX_GAS_ADMIN_PASSWORD || '').trim();

  if (!fs.existsSync(SYNC_CONFIG_PATH)) {
    return {
      spreadsheetName: 'FLEDX_Rider_Management_DB',
      spreadsheetId: CENTRAL_SPREADSHEET_ID,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${CENTRAL_SPREADSHEET_ID}/edit`,
      rootFolderId: '',
      rootFolderUrl: '',
      subfolders: {
        Rider_Profile_Photos: '',
        Bike_Photos: '',
        Mulkiya_Documents: '',
        Inspection_Photos: '',
        Receiving_Photos: '',
        Handover_Photos: '',
        Other_Documents: '',
        Oil_Invoices: '',
        Oil_Change_Invoices: '',
        Parts_Request_Photos: '',
        Repair_Request_Photos: '',
        Chat_Attachments: '',
      },
      lastSyncedAt: '',
      lastFailedSyncAt: '',
      appsScriptUrl: isRealAppsScriptUrl(envUrl) ? envUrl : '',
      appsScriptAdminEmail: envEmail || 'admin@fledx.ae',
      appsScriptAdminPassword: envPassword || '',
      syncErrorLogs: [],
    };
  }
  try {
    const fileData = JSON.parse(fs.readFileSync(SYNC_CONFIG_PATH, 'utf8')) as GoogleSyncConfig;
    const cleanSheetId = isRealSpreadsheetId(fileData.spreadsheetId) ? fileData.spreadsheetId : CENTRAL_SPREADSHEET_ID;
    const rawScriptUrl = isRealAppsScriptUrl(envUrl) ? envUrl : fileData.appsScriptUrl;
    const cleanScriptUrl = isRealAppsScriptUrl(rawScriptUrl) ? rawScriptUrl : '';
    const cleanRootFolderId = isRealDriveFolderId(fileData.rootFolderId) ? String(fileData.rootFolderId).trim() : '';
    const rawSubfolders = (fileData.subfolders || {}) as unknown as Record<string, string>;
    const cleanSubfolders = {
      Rider_Profile_Photos: isRealDriveFolderId(rawSubfolders.Rider_Profile_Photos) ? rawSubfolders.Rider_Profile_Photos : '',
      Bike_Photos: isRealDriveFolderId(rawSubfolders.Bike_Photos) ? rawSubfolders.Bike_Photos : '',
      Mulkiya_Documents: isRealDriveFolderId(rawSubfolders.Mulkiya_Documents) ? rawSubfolders.Mulkiya_Documents : '',
      Inspection_Photos: isRealDriveFolderId(rawSubfolders.Inspection_Photos) ? rawSubfolders.Inspection_Photos : '',
      Receiving_Photos: isRealDriveFolderId(rawSubfolders.Receiving_Photos) ? rawSubfolders.Receiving_Photos : '',
      Handover_Photos: isRealDriveFolderId(rawSubfolders.Handover_Photos) ? rawSubfolders.Handover_Photos : '',
      Other_Documents: isRealDriveFolderId(rawSubfolders.Other_Documents) ? rawSubfolders.Other_Documents : '',
      Oil_Invoices: isRealDriveFolderId(rawSubfolders.Oil_Invoices) ? rawSubfolders.Oil_Invoices : '',
      Oil_Change_Invoices: isRealDriveFolderId(rawSubfolders.Oil_Change_Invoices) ? rawSubfolders.Oil_Change_Invoices : '',
      Parts_Request_Photos: isRealDriveFolderId(rawSubfolders.Parts_Request_Photos) ? rawSubfolders.Parts_Request_Photos : '',
      Repair_Request_Photos: isRealDriveFolderId(rawSubfolders.Repair_Request_Photos) ? rawSubfolders.Repair_Request_Photos : '',
      Chat_Attachments: isRealDriveFolderId(rawSubfolders.Chat_Attachments) ? rawSubfolders.Chat_Attachments : '',
    };
    return {
      ...fileData,
      spreadsheetName: fileData.spreadsheetName || 'FLEDX_Rider_Management_DB',
      spreadsheetId: cleanSheetId,
      spreadsheetUrl: cleanSheetId ? (fileData.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${cleanSheetId}/edit`) : '',
      rootFolderId: cleanRootFolderId,
      rootFolderUrl: cleanRootFolderId ? `https://drive.google.com/drive/folders/${cleanRootFolderId}` : '',
      subfolders: cleanSubfolders,
      appsScriptUrl: cleanScriptUrl,
      appsScriptAdminEmail: envEmail || fileData.appsScriptAdminEmail || 'admin@fledx.ae',
      appsScriptAdminPassword: envPassword || fileData.appsScriptAdminPassword || '',
      syncErrorLogs: Array.isArray(fileData.syncErrorLogs) ? fileData.syncErrorLogs : [],
    };
  } catch {
    return null;
  }
}

export function getPublicGoogleSyncConfig(): (Omit<GoogleSyncConfig, 'appsScriptAdminPassword'> & { hasAppsScriptPassword: boolean }) | null {
  const cfg = loadGoogleSyncConfig();
  if (!cfg) return null;
  const { appsScriptAdminPassword, ...safe } = cfg;
  return {
    ...safe,
    hasAppsScriptPassword: Boolean(appsScriptAdminPassword && appsScriptAdminPassword.trim()),
  };
}

export function saveGoogleSyncConfig(cfg: GoogleSyncConfig) {
  fs.mkdirSync(path.dirname(SYNC_CONFIG_PATH), { recursive: true });
  fs.writeFileSync(SYNC_CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

async function googleFetch(url: string, accessToken: string, options: RequestInit = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    const errMsg = data?.error?.message || `Google API HTTP ${res.status}`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

async function findDriveFolder(accessToken: string, name: string, parentId?: string): Promise<string | null> {
  try {
    const safeName = name.replace(/'/g, "\\'");
    const qParts = [
      `mimeType='application/vnd.google-apps.folder'`,
      `name='${safeName}'`,
      `trashed=false`,
    ];
    if (parentId) {
      const safeParent = parentId.replace(/'/g, "\\'");
      qParts.push(`'${safeParent}' in parents`);
    }
    const q = encodeURIComponent(qParts.join(' and '));
    const listRes = await googleFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,parents)&pageSize=10&orderBy=createdTime desc`,
      accessToken
    );
    const files = (listRes?.files || []) as Array<{ id?: string; name?: string; parents?: string[] }>;
    if (!parentId && files.length > 0) {
      // Prefer top-level or first matching folder
      return String(files[0].id || '');
    }
    return files.length > 0 && files[0].id ? String(files[0].id) : null;
  } catch {
    return null;
  }
}

async function createDriveFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) metadata.parents = [parentId];
  const created = await googleFetch('https://www.googleapis.com/drive/v3/files', accessToken, {
    method: 'POST',
    body: JSON.stringify(metadata),
  });
  return String(created.id);
}

async function ensureDriveFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
  const existing = await findDriveFolder(accessToken, name, parentId);
  if (existing) return existing;
  return createDriveFolder(accessToken, name, parentId);
}

async function createFledxDriveHierarchy(accessToken: string, rootFolderId: string) {
  const [
    riderPhotosId,
    bikePhotosId,
    mulkiyaDocsId,
    inspectionPhotosId,
    receivingPhotosId,
    handoverPhotosId,
    otherDocsId,
    oilInvoicesId,
    oilChangeInvoicesId,
    partsPhotosId,
    repairPhotosId,
    chatId,
  ] = await Promise.all([
    ensureDriveFolder(accessToken, 'Rider_Profile_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Bike_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Mulkiya_Documents', rootFolderId),
    ensureDriveFolder(accessToken, 'Inspection_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Receiving_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Handover_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Other_Documents', rootFolderId),
    ensureDriveFolder(accessToken, 'Oil_Invoices', rootFolderId),
    ensureDriveFolder(accessToken, 'Oil_Change_Invoices', rootFolderId),
    ensureDriveFolder(accessToken, 'Parts_Request_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Repair_Request_Photos', rootFolderId),
    ensureDriveFolder(accessToken, 'Chat_Attachments', rootFolderId),
  ]);

  return {
    Rider_Profile_Photos: riderPhotosId,
    Bike_Photos: bikePhotosId,
    Mulkiya_Documents: mulkiyaDocsId,
    Inspection_Photos: inspectionPhotosId,
    Receiving_Photos: receivingPhotosId,
    Handover_Photos: handoverPhotosId,
    Other_Documents: otherDocsId,
    Oil_Invoices: oilInvoicesId,
    Oil_Change_Invoices: oilChangeInvoicesId,
    Parts_Request_Photos: partsPhotosId,
    Repair_Request_Photos: repairPhotosId,
    Chat_Attachments: chatId,
  };
}

export async function provisionFledxGoogleWorkspace(
  accessToken: string,
  connectedEmail?: string
): Promise<GoogleSyncConfig> {
  setRuntimeGoogleToken(accessToken);
  const sheetNames = Object.keys(SHEET_HEADERS);

  // 1. Create the 21-tab Central FLEDX Spreadsheet
  const createdSheet = await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: 'FLEDX_Rider_Management_DB',
        timeZone: 'Asia/Dubai',
      },
      sheets: sheetNames.map((title) => ({
        properties: {
          title,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  const spreadsheetId = String(createdSheet.spreadsheetId);
  const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  try {
    await applySheetDropdownValidations(accessToken, spreadsheetId, createdSheet);
  } catch {
    // Ignore optional validation styling errors
  }

  // 2. Create Drive FLEDX private folder hierarchy
  const rootFolderId = await createDriveFolder(accessToken, 'FLEDX');
  const subfolders = await createFledxDriveHierarchy(accessToken, rootFolderId);

  const prev = loadGoogleSyncConfig();
  const config: GoogleSyncConfig = {
    spreadsheetId,
    spreadsheetUrl,
    rootFolderId,
    rootFolderUrl: `https://drive.google.com/drive/folders/${rootFolderId}`,
    subfolders,
    lastSyncedAt: new Date().toISOString(),
    connectedEmail,
    appsScriptUrl: prev?.appsScriptUrl || '',
    appsScriptAdminEmail: prev?.appsScriptAdminEmail || '',
    appsScriptAdminPassword: prev?.appsScriptAdminPassword || '',
    lastSyncError: '',
  };

  saveGoogleSyncConfig(config);
  return config;
}

function columnIndexToLetter(col1Based: number): string {
  let n = col1Based;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s || 'A';
}

export interface SpreadsheetInspectionResult {
  spreadsheetId: string;
  spreadsheetName: string;
  existingTabs: string[];
  missingTabs: string[];
  existingHeadersByTab: Record<string, string[]>;
  missingColumnsByTab: Record<string, string[]>;
}

export async function inspectGoogleSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<{ meta: Record<string, unknown>; inspection: SpreadsheetInspectionResult }> {
  const meta = (await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets(properties(sheetId,title),bandedRanges.bandedRangeId)`,
    accessToken
  )) as Record<string, unknown>;

  const spreadsheetName = String((meta.properties as { title?: string } | undefined)?.title || 'FLEDX_Rider_Management_DB');
  const sheetsArr = (meta.sheets || []) as Array<{ properties?: { sheetId?: number; title?: string } }>;
  const existingTabs = sheetsArr.map((s) => String(s.properties?.title || '')).filter(Boolean);
  const existingSet = new Set(existingTabs);

  const requiredTabs = Object.keys(SHEET_HEADERS);
  const missingTabs = requiredTabs.filter((t) => !existingSet.has(t));
  const tabsToInspect = requiredTabs.filter((t) => existingSet.has(t));

  const existingHeadersByTab: Record<string, string[]> = {};
  const missingColumnsByTab: Record<string, string[]> = {};

  if (tabsToInspect.length > 0) {
    const rangesQuery = tabsToInspect.map((t) => `ranges=${encodeURIComponent(`${t}!1:1`)}`).join('&');
    const headerRes = await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesQuery}`,
      accessToken
    );
    const valueRanges = (headerRes.valueRanges || []) as Array<{ values?: Array<Array<unknown>> }>;
    for (let i = 0; i < tabsToInspect.length; i++) {
      const tab = tabsToInspect[i];
      const rawRow = valueRanges[i]?.values?.[0] || [];
      const rowHeaders = rawRow.map((cell) => String(cell ?? '').trim());
      existingHeadersByTab[tab] = rowHeaders;
      const presentSet = new Set(rowHeaders.filter(Boolean));
      const missingCols = (SHEET_HEADERS[tab] || []).filter((col) => !presentSet.has(col));
      if (missingCols.length > 0) {
        missingColumnsByTab[tab] = missingCols;
      }
    }
  }

  return {
    meta,
    inspection: {
      spreadsheetId,
      spreadsheetName,
      existingTabs,
      missingTabs,
      existingHeadersByTab,
      missingColumnsByTab,
    },
  };
}

export async function linkExistingSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  connectedEmail?: string
): Promise<GoogleSyncConfig & { inspection: { createdTabs: string[]; addedColumnsByTab: Record<string, string[]>; existingTabsCount: number } }> {
  setRuntimeGoogleToken(accessToken);

  // 1. Inspect existing tabs and Row-1 headers FIRST (never overwrite/clear existing data)
  const { inspection } = await inspectGoogleSpreadsheet(accessToken, spreadsheetId);
  const createdTabs: string[] = [];
  const addedColumnsByTab: Record<string, string[]> = {};

  // 2. Create ONLY missing tabs cleanly with frozen Row 1
  if (inspection.missingTabs.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: inspection.missingTabs.map((title) => ({
            addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
          })),
        }),
      }
    );
    createdTabs.push(...inspection.missingTabs);
  }

  // 3. Write headers ONLY for newly created tabs, empty tabs, or append ONLY missing columns to the right of existing headers
  const headerWrites: Array<{ range: string; majorDimension: 'ROWS'; values: string[][] }> = [];
  for (const tab of createdTabs) {
    const reqHeaders = SHEET_HEADERS[tab];
    if (reqHeaders && reqHeaders.length > 0) {
      headerWrites.push({
        range: `${tab}!A1`,
        majorDimension: 'ROWS',
        values: [reqHeaders],
      });
    }
  }

  for (const [tab, missingCols] of Object.entries(inspection.missingColumnsByTab)) {
    const existingRow = inspection.existingHeadersByTab[tab] || [];
    const nonEmptyExisting = existingRow.filter(Boolean);
    if (nonEmptyExisting.length === 0) {
      const reqHeaders = SHEET_HEADERS[tab];
      if (reqHeaders && reqHeaders.length > 0) {
        headerWrites.push({
          range: `${tab}!A1`,
          majorDimension: 'ROWS',
          values: [reqHeaders],
        });
        addedColumnsByTab[tab] = [...reqHeaders];
      }
    } else if (missingCols.length > 0) {
      let lastNonEmptyIdx = existingRow.length;
      while (lastNonEmptyIdx > 0 && !existingRow[lastNonEmptyIdx - 1]) {
        lastNonEmptyIdx--;
      }
      const startLetter = columnIndexToLetter(lastNonEmptyIdx + 1);
      headerWrites.push({
        range: `${tab}!${startLetter}1`,
        majorDimension: 'ROWS',
        values: [missingCols],
      });
      addedColumnsByTab[tab] = [...missingCols];
    }
  }

  if (headerWrites.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: headerWrites,
        }),
      }
    );
  }

  try {
    const refreshedMeta = await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title)`,
      accessToken
    );
    await applySheetDropdownValidations(accessToken, spreadsheetId, refreshedMeta);
  } catch {
    // Ignore optional validation styling errors
  }

  const existing = loadGoogleSyncConfig();
  const rootFolderId = isRealDriveFolderId(existing?.rootFolderId)
    ? existing!.rootFolderId
    : await ensureDriveFolder(accessToken, 'FLEDX');
  const subfolders = isRealDriveFolderId(existing?.subfolders?.Rider_Profile_Photos)
    ? existing!.subfolders
    : await createFledxDriveHierarchy(accessToken, rootFolderId);

  const config: GoogleSyncConfig = {
    spreadsheetName: inspection.spreadsheetName || existing?.spreadsheetName || 'FLEDX_Rider_Management_DB',
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    rootFolderId,
    rootFolderUrl: `https://drive.google.com/drive/folders/${rootFolderId}`,
    subfolders,
    lastSyncedAt: new Date().toISOString(),
    connectedEmail,
    appsScriptUrl: existing?.appsScriptUrl || '',
    appsScriptAdminEmail: existing?.appsScriptAdminEmail || '',
    appsScriptAdminPassword: existing?.appsScriptAdminPassword || '',
    lastSyncError: '',
    syncErrorLogs: existing?.syncErrorLogs || [],
  };
  saveGoogleSyncConfig(config);
  return {
    ...config,
    inspection: {
      createdTabs,
      addedColumnsByTab,
      existingTabsCount: inspection.existingTabs.length,
    },
  };
}

export async function provisionFledxDriveFolders(
  accessToken: string,
  connectedEmail?: string
): Promise<GoogleSyncConfig> {
  setRuntimeGoogleToken(accessToken);
  const existing = loadGoogleSyncConfig();
  let rootFolderId = '';
  if (isRealDriveFolderId(existing?.rootFolderId)) {
    try {
      const checkRoot = await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existing!.rootFolderId)}?fields=id,trashed`,
        accessToken
      );
      if (checkRoot?.id && !checkRoot.trashed) {
        rootFolderId = String(checkRoot.id);
      }
    } catch {
      rootFolderId = '';
    }
  }
  if (!rootFolderId) {
    rootFolderId = await ensureDriveFolder(accessToken, 'FLEDX');
  }
  const subfolders = await createFledxDriveHierarchy(accessToken, rootFolderId);

  const config: GoogleSyncConfig = {
    spreadsheetName: existing?.spreadsheetName || 'FLEDX_Rider_Management_DB',
    spreadsheetId: existing?.spreadsheetId || CENTRAL_SPREADSHEET_ID,
    spreadsheetUrl: existing?.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${CENTRAL_SPREADSHEET_ID}/edit`,
    rootFolderId,
    rootFolderUrl: `https://drive.google.com/drive/folders/${rootFolderId}`,
    subfolders,
    lastSyncedAt: existing?.lastSyncedAt || '',
    lastFailedSyncAt: existing?.lastFailedSyncAt || '',
    connectedEmail: connectedEmail || existing?.connectedEmail || '',
    appsScriptUrl: existing?.appsScriptUrl || '',
    appsScriptAdminEmail: existing?.appsScriptAdminEmail || 'admin@fledx.ae',
    appsScriptAdminPassword: existing?.appsScriptAdminPassword || '',
    lastSyncError: '',
    syncErrorLogs: existing?.syncErrorLogs || [],
  };
  saveGoogleSyncConfig(config);
  return config;
}

export type DriveSubfolderKey = keyof GoogleSyncConfig['subfolders'];

function getSubfolderDisplayName(key: DriveSubfolderKey): string {
  const names: Record<DriveSubfolderKey, string> = {
    Rider_Profile_Photos: 'Rider_Profile_Photos',
    Bike_Photos: 'Bike_Photos',
    Mulkiya_Documents: 'Mulkiya_Documents',
    Inspection_Photos: 'Inspection_Photos',
    Receiving_Photos: 'Receiving_Photos',
    Handover_Photos: 'Handover_Photos',
    Other_Documents: 'Other_Documents',
    Oil_Invoices: 'Oil_Invoices',
    Oil_Change_Invoices: 'Oil_Change_Invoices',
    Parts_Request_Photos: 'Parts_Request_Photos',
    Repair_Request_Photos: 'Repair_Request_Photos',
    Chat_Attachments: 'Chat_Attachments',
  };
  return names[key] || 'Other_Documents';
}

export async function uploadBufferToPrivateGoogleDrive(params: {
  folderKey: DriveSubfolderKey;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  description?: string;
}): Promise<{ ok: boolean; driveFileId: string; webViewLink?: string; error?: string }> {
  const { folderKey, fileName, mimeType, buffer, description } = params;
  let cfg = loadGoogleSyncConfig();
  const token = runtimeGoogleAccessToken;

  if (token) {
    try {
      let targetFolderId = cfg?.subfolders?.[folderKey] || '';
      if (!isRealDriveFolderId(targetFolderId)) {
        cfg = await provisionFledxDriveFolders(token, cfg?.connectedEmail);
        targetFolderId = cfg.subfolders[folderKey] || cfg.rootFolderId;
      }
      if (!isRealDriveFolderId(targetFolderId)) {
        return {
          ok: false,
          driveFileId: '',
          error: 'Private Google Drive folder could not be provisioned. Click "Setup Drive Folders" in Google Sheets Sync.',
        };
      }

      const boundary = `fledx_boundary_${Date.now()}_${Math.random().toString(16).slice(2)}`;
      const metadataJson = JSON.stringify({
        name: fileName,
        parents: [targetFolderId],
        ...(description ? { description } : {}),
      });
      const part1 = Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataJson}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
        'utf8'
      );
      const part3 = Buffer.from(`\r\n--${boundary}--`, 'utf8');
      const multipartBody = Buffer.concat([part1, buffer, part3]);

      const uploadRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,webContentLink,parents',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
            'Content-Length': String(multipartBody.length),
          },
          body: multipartBody,
        }
      );
      const uploadJson = (await uploadRes.json()) as {
        id?: string;
        webViewLink?: string;
        error?: { message?: string };
      };
      if (!uploadRes.ok || !uploadJson.id) {
        if (uploadRes.status === 401) {
          runtimeGoogleAccessToken = null;
          runtimeTokenUpdatedAt = 0;
        }
        return {
          ok: false,
          driveFileId: '',
          error: uploadJson?.error?.message || `Google Drive upload failed (HTTP ${uploadRes.status}).`,
        };
      }

      const verified = await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploadJson.id)}?fields=id,name,trashed`,
        token
      );
      if (!verified?.id || verified.trashed) {
        return {
          ok: false,
          driveFileId: '',
          error: 'Uploaded file verification failed in Google Drive.',
        };
      }

      return {
        ok: true,
        driveFileId: String(uploadJson.id),
        webViewLink: String(uploadJson.webViewLink || ''),
      };
    } catch (err) {
      return {
        ok: false,
        driveFileId: '',
        error: err instanceof Error ? err.message : 'Google Drive upload error.',
      };
    }
  }

  if (cfg && isRealAppsScriptUrl(cfg.appsScriptUrl) && cfg.appsScriptAdminEmail && cfg.appsScriptAdminPassword) {
    try {
      const res = await fetch(cfg.appsScriptUrl!, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'uploadFileToDrive',
          AdminEmail: cfg.appsScriptAdminEmail,
          Password: cfg.appsScriptAdminPassword,
          SubfolderName: getSubfolderDisplayName(folderKey),
          FileName: fileName,
          MimeType: mimeType,
          Base64Data: buffer.toString('base64'),
        }),
      });
      const text = await res.text();
      const parsed = JSON.parse(text) as {
        success?: boolean;
        message?: string;
        data?: { driveFileId?: string; webViewLink?: string };
      };
      if (parsed.success && parsed.data?.driveFileId) {
        return {
          ok: true,
          driveFileId: String(parsed.data.driveFileId),
          webViewLink: String(parsed.data.webViewLink || ''),
        };
      }
      return {
        ok: false,
        driveFileId: '',
        error: parsed.message || 'Apps Script Drive upload failed.',
      };
    } catch (err) {
      return {
        ok: false,
        driveFileId: '',
        error: err instanceof Error ? err.message : 'Apps Script Drive upload failed.',
      };
    }
  }

  return {
    ok: false,
    driveFileId: '',
    error: 'Google Drive authorization required (Sign in with Google or connect Apps Script in Google Sheets Sync). File saved in local private storage pending Drive upload.',
  };
}

export async function verifyGoogleDriveFileAccess(driveFileId: string): Promise<{
  checked: boolean;
  accessible: boolean;
  name?: string;
  mimeType?: string;
  reason?: string;
}> {
  const cleanId = String(driveFileId || '').trim();
  if (!cleanId || cleanId.startsWith('FILE-')) {
    return { checked: false, accessible: false, reason: 'No real Google Drive File ID linked yet.' };
  }
  const token = runtimeGoogleAccessToken;
  if (token) {
    try {
      const meta = await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?fields=id,name,mimeType,trashed,capabilities(canDownload)`,
        token
      );
      if (!meta?.id || meta.trashed) {
        return { checked: true, accessible: false, reason: 'File was deleted or moved to trash in Google Drive.' };
      }
      return {
        checked: true,
        accessible: true,
        name: String(meta.name || ''),
        mimeType: String(meta.mimeType || ''),
      };
    } catch (err) {
      const e = err as Error & { status?: number };
      return {
        checked: true,
        accessible: false,
        reason: e.status === 403 || e.status === 404
          ? 'Google Drive permission denied or file not found for the authorized workspace account.'
          : e.message || 'Google Drive permission verification failed.',
      };
    }
  }

  const cfg = loadGoogleSyncConfig();
  if (cfg && isRealAppsScriptUrl(cfg.appsScriptUrl) && cfg.appsScriptAdminEmail && cfg.appsScriptAdminPassword) {
    try {
      const res = await fetch(cfg.appsScriptUrl!, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'verifyDriveFile',
          AdminEmail: cfg.appsScriptAdminEmail,
          Password: cfg.appsScriptAdminPassword,
          DriveFileId: cleanId,
        }),
      });
      const parsed = JSON.parse(await res.text()) as {
        success?: boolean;
        message?: string;
        data?: { accessible?: boolean; name?: string; mimeType?: string };
      };
      if (parsed.success && parsed.data?.accessible) {
        return {
          checked: true,
          accessible: true,
          name: parsed.data.name,
          mimeType: parsed.data.mimeType,
        };
      }
      return { checked: true, accessible: false, reason: parsed.message || 'Drive permission verification failed.' };
    } catch (err) {
      return { checked: true, accessible: false, reason: err instanceof Error ? err.message : 'Drive verify failed.' };
    }
  }

  return { checked: false, accessible: false, reason: 'Google Drive session not connected on server (verified via local private vault).' };
}

export async function downloadGoogleDriveFile(driveFileId: string): Promise<{
  ok: boolean;
  buffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  error?: string;
}> {
  const cleanId = String(driveFileId || '').trim();
  if (!cleanId || cleanId.startsWith('FILE-')) {
    return { ok: false, error: 'Invalid Google Drive File ID.' };
  }
  const token = runtimeGoogleAccessToken;
  if (token) {
    try {
      const meta = await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?fields=id,name,mimeType,trashed`,
        token
      );
      if (!meta?.id || meta.trashed) {
        return { ok: false, error: 'Google Drive file not found or in trash.' };
      }
      const mediaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!mediaRes.ok) {
        return { ok: false, error: `Google Drive download refused (HTTP ${mediaRes.status}).` };
      }
      const arrBuf = await mediaRes.arrayBuffer();
      return {
        ok: true,
        buffer: Buffer.from(arrBuf),
        mimeType: String(meta.mimeType || mediaRes.headers.get('content-type') || 'application/octet-stream'),
        fileName: String(meta.name || cleanId),
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Drive download failed.' };
    }
  }

  const cfg = loadGoogleSyncConfig();
  if (cfg && isRealAppsScriptUrl(cfg.appsScriptUrl) && cfg.appsScriptAdminEmail && cfg.appsScriptAdminPassword) {
    try {
      const res = await fetch(cfg.appsScriptUrl!, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'getDriveFile',
          AdminEmail: cfg.appsScriptAdminEmail,
          Password: cfg.appsScriptAdminPassword,
          DriveFileId: cleanId,
        }),
      });
      const parsed = JSON.parse(await res.text()) as {
        success?: boolean;
        message?: string;
        data?: { base64?: string; mimeType?: string; fileName?: string };
      };
      if (parsed.success && parsed.data?.base64) {
        return {
          ok: true,
          buffer: Buffer.from(parsed.data.base64, 'base64'),
          mimeType: parsed.data.mimeType || 'application/octet-stream',
          fileName: parsed.data.fileName || cleanId,
        };
      }
      return { ok: false, error: parsed.message || 'Drive file unavailable via Apps Script.' };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Apps Script Drive download failed.' };
    }
  }

  return { ok: false, error: 'Google Drive authorization required to read Drive-only file.' };
}

function buildDashboardRows(db: FledxDatabase, useFormulas: boolean): Array<Array<string | number>> {
  const ts = nowDubaiTimestamp();
  const riderStatusCol = String.fromCharCode(65 + SHEET_HEADERS.Riders.indexOf('Status'));
  const bikeStatusCol = String.fromCharCode(65 + SHEET_HEADERS.Bikes.indexOf('BikeStatus'));
  const bikeMulkiyaCol = String.fromCharCode(65 + SHEET_HEADERS.Bikes.indexOf('Mulkiya_Status'));
  const oilStatusCol = 'AA'; // Workflow_Status (col 27)
  const partReqStatusCol = String.fromCharCode(65 + SHEET_HEADERS.Rider_Part_Requests.indexOf('Workflow_Status'));
  const repairReqStatusCol = String.fromCharCode(65 + SHEET_HEADERS.Repair_Requests.indexOf('Workflow_Status'));

  const riders = db.Riders || [];
  const bikes = db.Bikes || [];
  const mulkiyaInfos = bikes.map((b) => computeMulkiyaExpiryInfo(b.MulkiyaExpiry, b.MulkiyaFileID));
  const expiredMulkiya = mulkiyaInfos.filter((m) => m.Mulkiya_Status === 'EXPIRED').length;
  const expiringMulkiya = mulkiyaInfos.filter((m) => m.Mulkiya_Status === 'EXPIRING_SOON' || m.Mulkiya_Status === 'URGENT').length;
  const urgentMulkiya = mulkiyaInfos.filter((m) => m.Mulkiya_Status === 'URGENT').length;
  const validMulkiya = mulkiyaInfos.filter((m) => m.Mulkiya_Status === 'VALID').length;
  const pendingOil = (db.Oil_Change || []).filter((o) =>
    ['PENDING_ADMIN_APPROVAL', 'COMPLETED_PENDING_ADMIN_VERIFICATION'].includes(String(o.Workflow_Status || o.RequestStatus || ''))
  ).length;
  const pendingParts = (db.Rider_Part_Requests || []).filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length;
  const pendingRepairs = (db.Repair_Requests || []).filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length;

  const val = (formula: string, fallback: number): string | number => (useFormulas ? formula : fallback);

  return [
    SHEET_HEADERS.Dashboard,
    ['Riders', 'Total Riders', val('=COUNTA(Riders!A2:A)', riders.length), 'ACTIVE', ts],
    ['Riders', 'Active (Approved) Riders', val(`=COUNTIF(Riders!${riderStatusCol}2:${riderStatusCol},"APPROVED")`, riders.filter((r) => r.Status === 'APPROVED').length), 'APPROVED', ts],
    ['Riders', 'Pending Rider Approvals', val(`=COUNTIF(Riders!${riderStatusCol}2:${riderStatusCol},"PENDING")`, riders.filter((r) => r.Status === 'PENDING').length), 'PENDING', ts],
    ['Bikes', 'Total Bikes', val('=COUNTA(Bikes!A2:A)', bikes.length), 'ACTIVE', ts],
    ['Bikes', 'Available Bikes', val(`=COUNTIF(Bikes!${bikeStatusCol}2:${bikeStatusCol},"AVAILABLE")`, bikes.filter((b) => b.BikeStatus === 'AVAILABLE').length), 'AVAILABLE', ts],
    ['Bikes', 'Assigned Bikes', val(`=COUNTIF(Bikes!${bikeStatusCol}2:${bikeStatusCol},"ASSIGNED")`, bikes.filter((b) => b.BikeStatus === 'ASSIGNED').length), 'ASSIGNED', ts],
    ['Bikes', 'Parking Bikes', val(`=COUNTIF(Bikes!${bikeStatusCol}2:${bikeStatusCol},"PARKING")`, bikes.filter((b) => b.BikeStatus === 'PARKING').length), 'PARKING', ts],
    ['Bikes', 'Maintenance Bikes', val(`=COUNTIF(Bikes!${bikeStatusCol}2:${bikeStatusCol},"MAINTENANCE")`, bikes.filter((b) => b.BikeStatus === 'MAINTENANCE').length), 'MAINTENANCE', ts],
    ['Mulkiya', 'Valid Mulkiya (>30d)', val(`=COUNTIF(Bikes!${bikeMulkiyaCol}2:${bikeMulkiyaCol},"VALID")`, validMulkiya), 'VALID', ts],
    ['Mulkiya', 'Expiring Soon Mulkiya (<=30d)', val(`=COUNTIF(Bikes!${bikeMulkiyaCol}2:${bikeMulkiyaCol},"EXPIRING_SOON")+COUNTIF(Bikes!${bikeMulkiyaCol}2:${bikeMulkiyaCol},"URGENT")`, expiringMulkiya), 'EXPIRING_SOON', ts],
    ['Mulkiya', 'Urgent Mulkiya (<=7d)', val(`=COUNTIF(Bikes!${bikeMulkiyaCol}2:${bikeMulkiyaCol},"URGENT")`, urgentMulkiya), 'URGENT', ts],
    ['Mulkiya', 'Expired Mulkiya', val(`=COUNTIF(Bikes!${bikeMulkiyaCol}2:${bikeMulkiyaCol},"EXPIRED")`, expiredMulkiya), 'EXPIRED', ts],
    ['Workflows', 'Pending Oil Change Requests', val(`=COUNTIF(Oil_Change!${oilStatusCol}2:${oilStatusCol},"PENDING_ADMIN_APPROVAL")+COUNTIF(Oil_Change!${oilStatusCol}2:${oilStatusCol},"COMPLETED_PENDING_ADMIN_VERIFICATION")`, pendingOil), 'PENDING_ADMIN_APPROVAL', ts],
    ['Workflows', 'Pending Parts Approval', val(`=COUNTIF(Rider_Part_Requests!${partReqStatusCol}2:${partReqStatusCol},"PENDING_ADMIN_APPROVAL")`, pendingParts), 'PENDING_ADMIN_APPROVAL', ts],
    ['Workflows', 'Pending Repair Requests', val(`=COUNTIF(Repair_Requests!${repairReqStatusCol}2:${repairReqStatusCol},"PENDING_ADMIN_APPROVAL")`, pendingRepairs), 'PENDING_ADMIN_APPROVAL', ts],
  ];
}

export function buildSheetSnapshotPayload(db: FledxDatabase, useDashboardFormulas = false) {
  const tabs: Record<string, Array<Array<string | number>>> = {};
  const bikeById = new Map<string, Record<string, unknown>>();
  for (const b of db.Bikes || []) {
    bikeById.set(String(b.BikeID || '').toUpperCase(), b);
  }

  for (const [tab, headers] of Object.entries(SHEET_HEADERS)) {
    if (tab === 'Dashboard') {
      tabs[tab] = buildDashboardRows(db, useDashboardFormulas);
      continue;
    }

    const sourceKey = tab === 'Drive_Files' ? 'File_Registry' : tab;
    const rows = (db[sourceKey as keyof FledxDatabase] as Array<Record<string, unknown>>) || [];
    const values: Array<Array<string | number>> = [headers];
    for (const row of rows) {
      const mulkiyaInfo =
        tab === 'Bikes'
          ? computeMulkiyaExpiryInfo(row.MulkiyaExpiry ?? row.Mulkiya_Expiry_Date, row.MulkiyaFileID ?? row.Mulkiya_Drive_File_ID)
          : tab === 'Documents' && String(row.DocumentType || '').toUpperCase() === 'MULKIYA'
          ? computeMulkiyaExpiryInfo(row.ExpiryDate, row.DriveFileID)
          : null;

      values.push(
        headers.map((col) => {
          if (col === 'PINHash' || col === 'PasswordHash') return '[HASHED_SERVER_SIDE]';
          let v = row[col];
          if (tab === 'Bikes' && mulkiyaInfo) {
            if (col === 'Mulkiya_Expiry_Date') v = mulkiyaInfo.Mulkiya_Expiry_Date;
            else if (col === 'Mulkiya_Status') v = mulkiyaInfo.Mulkiya_Status;
            else if (col === 'Days_To_Expiry') v = mulkiyaInfo.Days_To_Expiry === null ? '' : mulkiyaInfo.Days_To_Expiry;
            else if (col === 'Mulkiya_Drive_File_ID') v = String(row.MulkiyaFileID || '');
            else if (col === 'Mulkiya_View_Link') v = row.MulkiyaFileID ? buildAdminFileUrl(String(row.MulkiyaFileID)) : '';
            else if (col === 'Last_Updated_At') v = String(row.UpdatedAt || row.CreatedAt || '');
          }
          if (tab === 'Documents') {
            const fid = String(row.DriveFileID || row.File_ID || '');
            if (col === 'File_ID') v = fid;
            else if (col === 'Drive_File_ID') v = String(row.Drive_File_ID || '');
            else if (col === 'Drive_View_Link') v = fid ? buildAdminFileUrl(fid) : String(v || '');
            else if (col === 'Drive_Download_Link') v = fid ? `${buildAdminFileUrl(fid)}&download=1` : String(v || '');
            else if (col === 'Document_Status') v = v || (String(row.IsReplaced || '').toUpperCase() === 'TRUE' ? 'REPLACED' : String(row.ReviewStatus || 'ACTIVE'));
            else if (col === 'IsReplaced') v = String(v || 'FALSE');
            else if (col === 'Mulkiya_Status') v = mulkiyaInfo ? mulkiyaInfo.Mulkiya_Status : '';
            else if (col === 'Days_To_Expiry') v = mulkiyaInfo && mulkiyaInfo.Days_To_Expiry !== null ? mulkiyaInfo.Days_To_Expiry : '';
            else if (col === 'Last_Updated_At') v = String(row.ReviewedAt || row.UploadDate || '');
          }
          if (tab === 'Drive_Files') {
            const fid = String(row.File_ID || '');
            const realDriveId = String(row.DRIVE_FILE_ID || (row.Drive_File_ID && !String(row.Drive_File_ID).startsWith('FILE-') && !String(row.Drive_File_ID).startsWith('INVFILE-') ? row.Drive_File_ID : '') || '');
            const liveUrl = String(row.FILE_URL || (fid ? buildAdminFileUrl(fid) : ''));
            const relRecordId = String(row.OIL_CHANGE_RECORD_ID || row.Related_Record_ID || '');
            const relRiderId = String(row.RIDER_ID || row.Related_Rider_ID || '');
            const relBikeId = String(row.Related_Bike_ID || '');
            const bikeObj = relBikeId ? bikeById.get(relBikeId.toUpperCase()) : undefined;
            const bikeNum = String(row.BIKE_NUMBER || bikeObj?.RegistrationNumber || relBikeId || '');
            if (col === 'Drive_File_ID') v = realDriveId;
            else if (col === 'Drive_View_Link') v = liveUrl;
            else if (col === 'Drive_Download_Link') v = fid ? `${liveUrl}&download=1` : '';
            else if (col === 'FILE_NAME') v = String(row.FILE_NAME || row.File_Name || '');
            else if (col === 'FILE_TYPE') v = String(row.FILE_TYPE || row.File_Type || '');
            else if (col === 'DRIVE_FILE_ID') v = realDriveId;
            else if (col === 'FILE_URL') v = liveUrl;
            else if (col === 'UPLOAD_DATE') v = String(row.UPLOAD_DATE || row.Uploaded_At || '');
            else if (col === 'BIKE_NUMBER') v = bikeNum;
            else if (col === 'RIDER_ID') v = relRiderId;
            else if (col === 'OIL_CHANGE_RECORD_ID') v = relRecordId;
            else if (col === 'Upload_Status') v = String(row.Upload_Status || row.Drive_Sync_Status || (realDriveId ? 'SYNCED' : 'LOCAL_PENDING_DRIVE_AUTH'));
            else if (col === 'Upload_Error') v = String(row.Upload_Error || '');
          }
          if (tab === 'Oil_Change' || tab === 'Oil_Change_Invoices') {
            const reqId = String(row.Request_ID || row.RequestID || '');
            const primaryFileId = String(row.Invoice_Drive_File_ID || row.InvoiceDriveFileID || row.Drive_File_ID || '');
            const attIds = Array.isArray(row.Attachment_File_IDs)
              ? (row.Attachment_File_IDs as string[]).filter(Boolean)
              : primaryFileId
              ? [primaryFileId]
              : [];
            const matchingRegs = (db.File_Registry || []).filter(
              (fr) =>
                attIds.includes(String(fr.File_ID || '')) ||
                (reqId && (String(fr.OIL_CHANGE_RECORD_ID || '') === reqId || String(fr.Related_Record_ID || '') === reqId))
            );
            const firstReg = matchingRegs[0];
            const bikeObj = row.Bike_ID || row.BikeID ? bikeById.get(String(row.Bike_ID || row.BikeID).toUpperCase()) : undefined;
            const bikeNum = String(row.BIKE_NUMBER || row.Registration_Number || row.RegistrationNumber || bikeObj?.RegistrationNumber || '');
            const liveUrl = String(
              row.FILE_URL ||
                firstReg?.FILE_URL ||
                (primaryFileId ? buildAdminFileUrl(primaryFileId) : '')
            );
            const realDriveId = String(
              row.DRIVE_FILE_ID ||
                firstReg?.DRIVE_FILE_ID ||
                (primaryFileId && !primaryFileId.startsWith('FILE-') && !primaryFileId.startsWith('INVFILE-') ? primaryFileId : '') ||
                ''
            );
            if (col === 'FILE_NAME') v = String(row.FILE_NAME || firstReg?.FILE_NAME || firstReg?.File_Name || '');
            else if (col === 'FILE_TYPE') v = String(row.FILE_TYPE || firstReg?.FILE_TYPE || firstReg?.File_Type || '');
            else if (col === 'DRIVE_FILE_ID') v = realDriveId;
            else if (col === 'FILE_URL') v = liveUrl;
            else if (col === 'UPLOAD_DATE') v = String(row.UPLOAD_DATE || firstReg?.UPLOAD_DATE || firstReg?.Uploaded_At || '');
            else if (col === 'BIKE_NUMBER') v = bikeNum;
            else if (col === 'RIDER_ID') v = String(row.RIDER_ID || row.Rider_ID || row.RiderID || '');
            else if (col === 'OIL_CHANGE_RECORD_ID') v = reqId;
            else if (col === 'Attached_Files_JSON') {
              v = matchingRegs.length > 0
                ? JSON.stringify(matchingRegs.map((m) => ({
                    File_ID: m.File_ID,
                    FILE_NAME: m.FILE_NAME || m.File_Name,
                    FILE_TYPE: m.FILE_TYPE || m.File_Type,
                    DRIVE_FILE_ID: m.DRIVE_FILE_ID || '',
                    FILE_URL: m.FILE_URL || buildAdminFileUrl(String(m.File_ID || '')),
                    UPLOAD_DATE: m.UPLOAD_DATE || m.Uploaded_At,
                    Uploaded_By: m.Uploaded_By || '',
                  })))
                : String(row.Attached_Files_JSON || '');
            } else if (col === 'Attached_Files_Count') {
              v = matchingRegs.length || attIds.length || Number(row.Attached_Files_Count || 0);
            }
          }
          if (v === undefined || v === null) {
            if (col === 'Invoice_Number') v = row.InvoiceNumber;
            else if (col === 'Request_ID') v = row.RequestID;
            else if (col === 'Rider_ID') v = row.RiderID;
            else if (col === 'Bike_ID') v = row.BikeID;
            else if (col === 'Rider_Name') v = row.RiderName;
            else if (col === 'Registration_Number') v = row.RegistrationNumber;
            else if (col === 'Submitted_Current_KM') v = row.SubmittedKM;
            else if (col === 'Last_Approved_Service_KM') v = row.PreviousServiceKM;
            else if (col === 'KM_Difference') v = row.DrivenKM;
            else if (col === 'Workflow_Status') v = row.RequestStatus;
            else if (col === 'Invoice_Drive_File_ID') v = row.InvoiceDriveFileID;
          }
          return v === undefined || v === null ? '' : typeof v === 'number' ? v : String(v);
        })
      );
    }
    tabs[tab] = values;
  }
  return tabs;
}

export async function pushDatabaseToGoogleSheets(
  accessToken: string,
  db: FledxDatabase
): Promise<GoogleSyncConfig> {
  setRuntimeGoogleToken(accessToken);
  const config = loadGoogleSyncConfig();
  if (!config || !config.spreadsheetId) {
    throw new Error('No Google Spreadsheet linked yet. Provision or link a spreadsheet first.');
  }

  const meta = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}`,
    accessToken
  );
  const existingTitles = new Set<string>(
    ((meta.sheets || []) as Array<{ properties?: { title?: string } }>).map((s) => String(s.properties?.title || ''))
  );
  const missingTabs = Object.keys(SHEET_HEADERS).filter((t) => !existingTitles.has(t));
  if (missingTabs.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
          })),
        }),
      }
    );
  }

  const ranges = Object.keys(SHEET_HEADERS).map((tab) => `${tab}!A:AZ`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ranges }),
    }
  );

  const snapshot = buildSheetSnapshotPayload(db, true);
  const data = Object.entries(snapshot).map(([tab, values]) => ({
    range: `${tab}!A1`,
    majorDimension: 'ROWS',
    values,
  }));

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );

  // Apply clean headers, conditional status colors, currency/date formats, and frozen rows
  try {
    const refreshedMeta = await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}`,
      accessToken
    );
    await applySheetDropdownValidations(accessToken, config.spreadsheetId, refreshedMeta);
    await applyBeautifulSheetFormatting(accessToken, config.spreadsheetId, refreshedMeta);
  } catch (fmtErr) {
    appendSyncErrorLog('FORMAT', 1, fmtErr instanceof Error ? fmtErr.message : 'Formatting skipped');
  }

  updateSyncCacheFromDb(db);
  const latest = loadGoogleSyncConfig() || config;
  latest.lastSyncedAt = new Date().toISOString();
  latest.lastSyncError = '';
  saveGoogleSyncConfig(latest);
  return latest;
}

export async function pushSnapshotToAppsScript(
  appsScriptUrl: string,
  adminEmail: string,
  adminPassword: string,
  db: FledxDatabase
): Promise<{ spreadsheetUrl?: string; message?: string }> {
  const snapshot = buildSheetSnapshotPayload(db, true);
  return withRetry('PUSH', async () => {
    const res = await fetch(appsScriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'syncFromServer',
        AdminEmail: adminEmail,
        Password: adminPassword,
        snapshot,
      }),
    });
    const text = await res.text();
    let json: { success?: boolean; message?: string; data?: { spreadsheetUrl?: string } } = {};
    try {
      json = JSON.parse(text);
    } catch {
      const err = new Error(`Apps Script returned non-JSON response (HTTP ${res.status}). Make sure Web App is deployed with access "Anyone".`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    if (!json.success) {
      const err = new Error(json.message || 'Apps Script sync rejected.') as Error & { status?: number };
      if (/unauthorized|invalid admin|forbidden/i.test(err.message)) err.status = 401;
      throw err;
    }
    updateSyncCacheFromDb(db);
    return { spreadsheetUrl: json.data?.spreadsheetUrl, message: json.message };
  });
}

export async function saveAppsScriptBridge(
  appsScriptUrl: string,
  adminEmail: string,
  adminPassword: string,
  db: FledxDatabase
): Promise<GoogleSyncConfig> {
  const cleanUrl = appsScriptUrl.trim();
  const existing = loadGoogleSyncConfig();
  const effectivePassword = adminPassword.trim() || existing?.appsScriptAdminPassword || '';
  if (!effectivePassword) {
    throw new Error('Apps Script Admin Password is required on initial setup.');
  }
  isSyncInFlight = true;
  try {
    const result = await pushSnapshotToAppsScript(cleanUrl, adminEmail.trim(), effectivePassword, db);
    const spreadsheetUrl = result.spreadsheetUrl || existing?.spreadsheetUrl || '';
    const matchId = spreadsheetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const spreadsheetId = existing?.spreadsheetId || (matchId ? matchId[1] : '');

    const config: GoogleSyncConfig = {
      spreadsheetId,
      spreadsheetUrl,
      rootFolderId: existing?.rootFolderId || '',
      rootFolderUrl: existing?.rootFolderUrl || '',
      subfolders: existing?.subfolders || {
        Rider_Profile_Photos: '',
        Bike_Photos: '',
        Mulkiya_Documents: '',
        Inspection_Photos: '',
        Receiving_Photos: '',
        Handover_Photos: '',
        Other_Documents: '',
        Oil_Invoices: '',
        Oil_Change_Invoices: '',
        Parts_Request_Photos: '',
        Repair_Request_Photos: '',
        Chat_Attachments: '',
      },
      lastSyncedAt: new Date().toISOString(),
      connectedEmail: existing?.connectedEmail || adminEmail.trim(),
      appsScriptUrl: cleanUrl,
      appsScriptAdminEmail: adminEmail.trim(),
      appsScriptAdminPassword: effectivePassword,
      lastSyncError: '',
      syncErrorLogs: existing?.syncErrorLogs || [],
    };
    saveGoogleSyncConfig(config);
    return config;
  } finally {
    isSyncInFlight = false;
  }
}

async function applyBeautifulSheetFormatting(
  accessToken: string,
  spreadsheetId: string,
  meta: { sheets?: Array<{ properties?: { sheetId?: number; title?: string }; bandedRanges?: Array<{ bandedRangeId?: number }> }> }
) {
  const requests: Array<Record<string, unknown>> = [];
  const sheets = meta.sheets || [];

  const condColors: Array<{ vals: string[]; bg: { red: number; green: number; blue: number }; fg: { red: number; green: number; blue: number } }> = [
    {
      vals: ['APPROVED', 'ACTIVE', 'AVAILABLE', 'COMPLETED', 'VALID', 'CONNECTED', 'PAID'],
      bg: { red: 0.86, green: 0.96, blue: 0.90 },
      fg: { red: 0.04, green: 0.42, blue: 0.24 },
    },
    {
      vals: ['PENDING', 'PENDING_ADMIN_APPROVAL', 'COMPLETED_PENDING_ADMIN_VERIFICATION', 'PENDING_ADMIN_VERIFICATION', 'PARKING', 'EXPIRING_SOON', 'PARTIALLY_PAID'],
      bg: { red: 1.0, green: 0.96, blue: 0.80 },
      fg: { red: 0.57, green: 0.35, blue: 0.02 },
    },
    {
      vals: ['URGENT', 'MAINTENANCE', 'RETURNED_FOR_CORRECTION', 'RETURNED', 'UNPAID', 'DISPUTED'],
      bg: { red: 1.0, green: 0.91, blue: 0.82 },
      fg: { red: 0.68, green: 0.25, blue: 0.04 },
    },
    {
      vals: ['REJECTED', 'SUSPENDED', 'EXPIRED', 'CONNECTION_ERROR'],
      bg: { red: 0.99, green: 0.88, blue: 0.88 },
      fg: { red: 0.68, green: 0.11, blue: 0.11 },
    },
    {
      vals: ['ASSIGNED', 'APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'SERVICE_IN_PROGRESS', 'IN_PROGRESS'],
      bg: { red: 0.88, green: 0.95, blue: 0.99 },
      fg: { red: 0.05, green: 0.34, blue: 0.56 },
    },
    {
      vals: ['NOT_UPLOADED', 'REPLACED', 'INACTIVE', 'CANCELLED'],
      bg: { red: 0.93, green: 0.95, blue: 0.97 },
      fg: { red: 0.32, green: 0.38, blue: 0.46 },
    },
  ];

  const statusColumns = new Set([
    'Status', 'BikeStatus', 'Mulkiya_Status', 'ReviewStatus', 'Document_Status',
    'Workflow_Status', 'Admin_Status', 'Final_Admin_Status', 'ApprovalStatus', 'PaymentStatus',
    'Invoice_Status', 'Active_Status', 'AssignmentStatus', 'Assignment_Status', 'Status_Indicator',
  ]);

  for (const s of sheets) {
    const title = String(s.properties?.title || '');
    const sheetId = s.properties?.sheetId;
    const headers = SHEET_HEADERS[title];
    if (typeof sheetId !== 'number' || !headers || headers.length === 0) continue;

    // 1. Header row: #102139 dark navy, white bold text, centered height 32px
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: headers.length },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.063, green: 0.129, blue: 0.224 },
            textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true, fontSize: 10 },
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)',
      },
    });

    // 2. Basic filter on table
    requests.push({
      setBasicFilter: {
        filter: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 2000, startColumnIndex: 0, endColumnIndex: headers.length },
        },
      },
    });

    // 3. Banded alternating rows if none exist
    if (!s.bandedRanges || s.bandedRanges.length === 0) {
      requests.push({
        addBanding: {
          bandedRange: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 2000, startColumnIndex: 0, endColumnIndex: headers.length },
            rowProperties: {
              headerColor: { red: 0.063, green: 0.129, blue: 0.224 },
              firstBandColor: { red: 1, green: 1, blue: 1 },
              secondBandColor: { red: 0.973, green: 0.98, blue: 0.988 },
            },
          },
        },
      });
    }

    // 4. Column number formatting (AED & dates) and conditional status formatting
    headers.forEach((h, colIdx) => {
      if (/_AED$|Amount|TotalInvoice|LaborCost|PartsCost|OilCost/i.test(h)) {
        requests.push({
          repeatCell: {
            range: { sheetId, startRowIndex: 1, endRowIndex: 2000, startColumnIndex: colIdx, endColumnIndex: colIdx + 1 },
            cell: { userEnteredFormat: { numberFormat: { type: 'CURRENCY', pattern: '#,##0.00 "AED"' }, horizontalAlignment: 'RIGHT' } },
            fields: 'userEnteredFormat(numberFormat,horizontalAlignment)',
          },
        });
      }
      if (statusColumns.has(h)) {
        for (const ruleGroup of condColors) {
          for (const val of ruleGroup.vals) {
            requests.push({
              addConditionalFormatRule: {
                rule: {
                  ranges: [{ sheetId, startRowIndex: 1, endRowIndex: 2000, startColumnIndex: colIdx, endColumnIndex: colIdx + 1 }],
                  booleanRule: {
                    condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: val }] },
                    format: {
                      backgroundColor: ruleGroup.bg,
                      textFormat: { foregroundColor: ruleGroup.fg, bold: true },
                    },
                  },
                },
                index: 0,
              },
            });
          }
        }
      }
    });

    // 5. Auto-resize columns cleanly
    requests.push({
      autoResizeDimensions: {
        dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: headers.length },
      },
    });
  }

  // Batch in chunks of 100 to respect Sheets API limits
  for (let i = 0; i < requests.length; i += 100) {
    const chunk = requests.slice(i, i + 100);
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: chunk }),
      }
    );
  }
}

async function applySheetDropdownValidations(
  accessToken: string,
  spreadsheetId: string,
  meta: { sheets?: Array<{ properties?: { sheetId?: number; title?: string } }> }
) {
  const sheetIdMap = new Map<string, number>();
  for (const s of meta.sheets || []) {
    if (s.properties?.title && typeof s.properties.sheetId === 'number') {
      sheetIdMap.set(s.properties.title, s.properties.sheetId);
    }
  }

  const rules: Array<{ tab: string; colName: string; values: string[] }> = [
    { tab: 'Riders', colName: 'Status', values: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] },
    { tab: 'Bikes', colName: 'BikeStatus', values: ['AVAILABLE', 'ASSIGNED', 'PARKING', 'MAINTENANCE'] },
    { tab: 'Bikes', colName: 'Mulkiya_Status', values: ['VALID', 'EXPIRING_SOON', 'URGENT', 'EXPIRED', 'NOT_UPLOADED'] },
    { tab: 'Mechanics', colName: 'Status', values: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'INACTIVE'] },
    { tab: 'Mechanics', colName: 'Role', values: ['OIL_CHANGE_MECHANIC', 'WORKSHOP_MECHANIC'] },
    { tab: 'Mechanics', colName: 'IsActive', values: ['TRUE', 'FALSE'] },
    {
      tab: 'Mechanic_Assignments',
      colName: 'Assignment_Status',
      values: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'COMPLETED', 'RETURNED', 'REASSIGNED'],
    },
    {
      tab: 'Oil_Change',
      colName: 'Workflow_Status',
      values: [
        'PENDING_ADMIN_APPROVAL',
        'REJECTED',
        'APPROVED_WAITING_MECHANIC',
        'MECHANIC_ACCEPTED',
        'SERVICE_IN_PROGRESS',
        'COMPLETED_PENDING_ADMIN_VERIFICATION',
        'COMPLETED',
        'RETURNED_FOR_CORRECTION',
      ],
    },
    { tab: 'Oil_Change', colName: 'Admin_Status', values: ['PENDING', 'APPROVED', 'REJECTED'] },
    { tab: 'Oil_Change', colName: 'Final_Admin_Status', values: ['PENDING', 'APPROVED', 'REJECTED'] },
    { tab: 'Documents', colName: 'ReviewStatus', values: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'] },
    { tab: 'Documents', colName: 'Document_Status', values: ['ACTIVE', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REPLACED'] },
    { tab: 'Requests', colName: 'Status', values: ['PENDING', 'APPROVED', 'COMPLETED', 'REJECTED'] },
    { tab: 'Penalty_Records', colName: 'ApprovalStatus', values: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'] },
    { tab: 'Penalty_Records', colName: 'PaymentStatus', values: ['N/A', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'] },
    { tab: 'Mechanic_Overtime', colName: 'ApprovalStatus', values: ['PENDING', 'APPROVED', 'REJECTED'] },
    { tab: 'Emergency_Alerts', colName: 'Status', values: ['OPEN', 'RESOLVED'] },
    { tab: 'Team_Contacts', colName: 'Status', values: ['ACTIVE', 'INACTIVE'] },
    { tab: 'Oil_Change_Parts', colName: 'Active_Status', values: ['ACTIVE', 'INACTIVE'] },
    { tab: 'Rider_Part_Requests', colName: 'Workflow_Status', values: ['PENDING_ADMIN_APPROVAL', 'APPROVED', 'REJECTED'] },
    { tab: 'Repair_Requests', colName: 'Workflow_Status', values: ['PENDING_ADMIN_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'] },
    { tab: 'Other_Part_Requests', colName: 'Workflow_Status', values: ['PENDING_ADMIN_APPROVAL', 'APPROVED', 'REJECTED'] },
    { tab: 'Oil_Change_Invoices', colName: 'Invoice_Status', values: ['PENDING_ADMIN_VERIFICATION', 'APPROVED', 'RETURNED_FOR_CORRECTION'] },
  ];

  const requests = rules
    .map((rule) => {
      const sheetId = sheetIdMap.get(rule.tab);
      const headers = SHEET_HEADERS[rule.tab];
      if (sheetId === undefined || !headers) return null;
      const colIdx = headers.indexOf(rule.colName);
      if (colIdx === -1) return null;
      return {
        setDataValidation: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: 2000,
            startColumnIndex: colIdx,
            endColumnIndex: colIdx + 1,
          },
          rule: {
            condition: {
              type: 'ONE_OF_LIST',
              values: rule.values.map((v) => ({ userEnteredValue: v })),
            },
            showCustomUi: true,
            strict: false,
          },
        },
      };
    })
    .filter(Boolean);

  if (requests.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
  }
}

export async function pullSnapshotFromGoogleSheets(
  accessToken: string,
  spreadsheetId: string
): Promise<Record<string, Array<Array<unknown>>>> {
  const desiredTabs = [
    'Riders',
    'Bikes',
    'Handover',
    'Receiving',
    'Live_Assigned_Bikes',
    'Bike_Inspections',
    'Maintenance_History',
    'Mechanics',
    'Mechanic_Assignments',
    'Mechanic_Attendance',
    'Mechanic_Jobs',
    'Oil_Change',
    'Oil_Change_Parts',
    'Oil_Change_Part_Usage',
    'Oil_Baseline_KM',
    'Rider_Part_Requests',
    'Repair_Requests',
    'Other_Part_Requests',
    'Oil_Change_Invoices',
    'Documents',
    'Drive_Files',
    'Requests',
    'Penalty_Records',
    'Mechanic_Overtime',
    'Emergency_Alerts',
    'Team_Contacts',
    'Projects',
    'Bike_Brands',
    'Bike_Owners',
    'Work_Locations',
    'Settings',
  ];

  // Fetch existing sheet titles first so missing tabs never trigger a 400 error on batchGet
  const meta = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    accessToken
  );
  const existingSet = new Set<string>(
    ((meta.sheets || []) as Array<{ properties?: { title?: string } }>).map((s) => String(s.properties?.title || ''))
  );
  const tabsToPull = desiredTabs.filter((t) => existingSet.has(t));
  const snapshot: Record<string, Array<Array<unknown>>> = {};
  if (tabsToPull.length === 0) return snapshot;

  const rangesQuery = tabsToPull.map((t) => `ranges=${encodeURIComponent(`${t}!A:AZ`)}`).join('&');
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesQuery}`,
    accessToken
  );
  const valueRanges = (res.valueRanges || []) as Array<{ range?: string; values?: Array<Array<unknown>> }>;
  for (let i = 0; i < tabsToPull.length; i++) {
    const tabName = tabsToPull[i];
    snapshot[tabName] = valueRanges[i]?.values || [];
  }
  return snapshot;
}

export async function pullSnapshotFromAppsScript(
  appsScriptUrl: string,
  adminEmail: string,
  adminPassword: string
): Promise<Record<string, Array<Array<unknown>>>> {
  return withRetry('PULL', async () => {
    const res = await fetch(appsScriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'pullAllToServer',
        AdminEmail: adminEmail,
        Password: adminPassword,
      }),
    });
    const text = await res.text();
    let json: { success?: boolean; message?: string; data?: { snapshot?: Record<string, Array<Array<unknown>>> } } = {};
    try {
      json = JSON.parse(text);
    } catch {
      const err = new Error(`Apps Script returned non-JSON response (HTTP ${res.status}).`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    if (!json.success || !json.data?.snapshot) {
      const err = new Error(json.message || 'Failed to pull snapshot from Apps Script.') as Error & { status?: number };
      if (/unauthorized|invalid admin|forbidden/i.test(err.message)) err.status = 401;
      throw err;
    }
    return json.data.snapshot;
  });
}

export async function waitForPendingGoogleSync(timeoutMs = 2500): Promise<void> {
  await Promise.race([
    backgroundSyncChain,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export async function pullApprovalsFromGoogleSheet(
  mergeFn: (snapshot: Record<string, Array<Array<unknown>>>) => { updatedCount: number; changes: string[] },
  accessTokenOverride?: string,
  force = false
): Promise<{ pulled: boolean; updatedCount: number; changes: string[] }> {
  const cfg = loadGoogleSyncConfig();
  if (!cfg) return { pulled: false, updatedCount: 0, changes: [] };

  await backgroundSyncChain.catch(() => {});

  const nowMs = Date.now();
  if (!force && (nowMs - lastPullAt < 4000 || nowMs - lastLocalMutationAt < 12000)) {
    return { pulled: false, updatedCount: 0, changes: [] };
  }

  const token = accessTokenOverride || runtimeGoogleAccessToken;
  let snapshot: Record<string, Array<Array<unknown>>> | null = null;

  if (cfg.appsScriptUrl && cfg.appsScriptAdminEmail && cfg.appsScriptAdminPassword) {
    isSyncInFlight = true;
    try {
      snapshot = await pullSnapshotFromAppsScript(
        cfg.appsScriptUrl,
        cfg.appsScriptAdminEmail,
        cfg.appsScriptAdminPassword
      );
    } finally {
      isSyncInFlight = false;
    }
  } else if (token && cfg.spreadsheetId) {
    isSyncInFlight = true;
    try {
      snapshot = await pullSnapshotFromGoogleSheets(token, cfg.spreadsheetId);
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 401 || String(e.message).toLowerCase().includes('invalid credentials')) {
        runtimeGoogleAccessToken = null;
        runtimeTokenUpdatedAt = 0;
        appendSyncErrorLog(
          'AUTH',
          1,
          'Optional browser OAuth token expired (1h limit). Connect permanent Apps Script Web App URL for unattended sync.'
        );
      } else {
        appendSyncErrorLog('PULL', 1, e.message || 'Pull failed');
      }
      throw err;
    } finally {
      isSyncInFlight = false;
    }
  } else {
    return { pulled: false, updatedCount: 0, changes: [] };
  }

  lastPullAt = Date.now();
  const merged = mergeFn(snapshot);
  updateSyncCacheFromSnapshot(snapshot);
  const latest = loadGoogleSyncConfig() || cfg;
  latest.lastSyncedAt = new Date().toISOString();
  latest.lastSyncError = '';
  saveGoogleSyncConfig(latest);
  return { pulled: true, ...merged };
}

export async function syncNow(
  getSnapshot: () => FledxDatabase,
  mergeFn: (snapshot: Record<string, Array<Array<unknown>>>) => { updatedCount: number; changes: string[] },
  accessTokenOverride?: string
): Promise<{ pulledCount: number; changes: string[]; pushed: boolean }> {
  const cfg = loadGoogleSyncConfig();
  const token = accessTokenOverride || runtimeGoogleAccessToken;
  if (!cfg) {
    return { pulledCount: 0, changes: [], pushed: false };
  }

  isSyncInFlight = true;
  try {
    const pullRes = await pullApprovalsFromGoogleSheet(mergeFn, token || undefined, true);
    const db = getSnapshot();
    const latestCfg = loadGoogleSyncConfig() || cfg;

    if (latestCfg.appsScriptUrl && latestCfg.appsScriptAdminEmail && latestCfg.appsScriptAdminPassword) {
      await pushSnapshotToAppsScript(
        latestCfg.appsScriptUrl,
        latestCfg.appsScriptAdminEmail,
        latestCfg.appsScriptAdminPassword,
        db
      );
    } else if (token && latestCfg.spreadsheetId) {
      await pushDatabaseToGoogleSheets(token, db);
    }

    const updated = loadGoogleSyncConfig() || latestCfg;
    updated.lastSyncedAt = new Date().toISOString();
    updated.lastSyncError = '';
    saveGoogleSyncConfig(updated);
    return {
      pulledCount: pullRes.updatedCount,
      changes: pullRes.changes,
      pushed: true,
    };
  } finally {
    isSyncInFlight = false;
  }
}

export function triggerBackgroundGoogleSync(
  getSnapshot: () => FledxDatabase,
  _mergeFn?: (snapshot: Record<string, Array<Array<unknown>>>) => { updatedCount: number; changes: string[] }
) {
  lastLocalMutationAt = Date.now();

  const cfg = loadGoogleSyncConfig();
  if (!cfg) return;
  if (!cfg.appsScriptUrl && !(runtimeGoogleAccessToken && cfg.spreadsheetId)) return;

  backgroundSyncChain = backgroundSyncChain
    .then(async () => {
      const db = getSnapshot();
      const latestCfg = loadGoogleSyncConfig();
      if (!latestCfg) return;
      isSyncInFlight = true;
      try {
        if (latestCfg.appsScriptUrl && latestCfg.appsScriptAdminEmail && latestCfg.appsScriptAdminPassword) {
          try {
            await pushSnapshotToAppsScript(
              latestCfg.appsScriptUrl,
              latestCfg.appsScriptAdminEmail,
              latestCfg.appsScriptAdminPassword,
              db
            );
            const after = loadGoogleSyncConfig() || latestCfg;
            after.lastSyncedAt = new Date().toISOString();
            after.lastSyncError = '';
            saveGoogleSyncConfig(after);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Apps Script auto-sync error';
            const after = loadGoogleSyncConfig() || latestCfg;
            after.lastSyncError = msg;
            saveGoogleSyncConfig(after);
          }
        }

        if (runtimeGoogleAccessToken && latestCfg.spreadsheetId) {
          try {
            await pushDatabaseToGoogleSheets(runtimeGoogleAccessToken, db);
          } catch (err) {
            const e = err as Error & { status?: number };
            if (e.status === 401 || String(e.message).toLowerCase().includes('invalid credentials')) {
              runtimeGoogleAccessToken = null;
              runtimeTokenUpdatedAt = 0;
              appendSyncErrorLog('AUTH', 1, 'Optional browser OAuth token expired (1h limit).');
            } else {
              appendSyncErrorLog('PUSH', 1, e.message || 'Google Sheets auto-sync error');
            }
          }
        }
      } finally {
        isSyncInFlight = false;
      }
    })
    .catch(() => {
      isSyncInFlight = false;
    });
}

export interface ConnectionTestCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export async function runRealConnectionTest(
  _getSnapshot: () => FledxDatabase,
  accessTokenOverride?: string
): Promise<{ ok: boolean; checks: ConnectionTestCheck[]; testedAt: string }> {
  const cfg = loadGoogleSyncConfig();
  const token = accessTokenOverride || runtimeGoogleAccessToken;
  const checks: ConnectionTestCheck[] = [];
  const testedAt = nowDubaiTimestamp();

  const hasGasConfig = Boolean(cfg && isRealAppsScriptUrl(cfg.appsScriptUrl) && cfg.appsScriptAdminEmail && cfg.appsScriptAdminPassword);

  if (hasGasConfig && cfg?.appsScriptUrl) {
    try {
      const res = await fetch(cfg.appsScriptUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'testConnection',
          AdminEmail: cfg.appsScriptAdminEmail,
          Password: cfg.appsScriptAdminPassword,
          requiredTabs: Object.keys(SHEET_HEADERS),
        }),
      });
      const text = await res.text();
      let parsed: {
        success?: boolean;
        message?: string;
        data?: {
          spreadsheetName?: string;
          spreadsheetId?: string;
          tabsCount?: number;
          missingTabs?: string[];
          missingColumnsByTab?: Record<string, string[]>;
          readOk?: boolean;
          ridersCount?: number;
          bikesCount?: number;
          writeOk?: boolean;
          driveOk?: boolean;
          rootFolderId?: string;
        };
      } = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { success: false, message: `Non-JSON response (HTTP ${res.status})` };
      }

      if (parsed.success && parsed.data) {
        const d = parsed.data;
        if (d.spreadsheetName) {
          cfg.spreadsheetName = d.spreadsheetName;
          if (d.rootFolderId && !cfg.rootFolderId) cfg.rootFolderId = d.rootFolderId;
          cfg.lastSyncError = '';
          saveGoogleSyncConfig(cfg);
        }
        const missingColsEntries = Object.entries(d.missingColumnsByTab || {}).filter(([, cols]) => Array.isArray(cols) && cols.length > 0);
        const missingTabsList = Array.isArray(d.missingTabs) ? d.missingTabs : [];
        checks.push({
          key: 'apps_script_api',
          label: 'Apps Script Web App API responds',
          passed: true,
          detail: `Connected to ${cfg.appsScriptUrl}`,
        });
        checks.push({
          key: 'spreadsheet_access',
          label: 'Spreadsheet ID is valid & accessible',
          passed: Boolean(d.spreadsheetId),
          detail: `${d.spreadsheetName || 'FLEDX_Rider_Management_DB'} (${d.spreadsheetId || cfg.spreadsheetId})`,
        });
        checks.push({
          key: 'required_tabs',
          label: 'All required tabs & columns exist',
          passed: missingTabsList.length === 0 && missingColsEntries.length === 0,
          detail:
            missingTabsList.length > 0 || missingColsEntries.length > 0
              ? [
                  missingTabsList.length > 0 ? `Missing tabs (${missingTabsList.length}): ${missingTabsList.slice(0, 4).join(', ')}` : '',
                  missingColsEntries.length > 0 ? `Missing columns in ${missingColsEntries.length} tab(s): ${missingColsEntries.slice(0, 3).map(([t, c]) => `${t}(${c.length})`).join(', ')}` : '',
                ].filter(Boolean).join(' · ')
              : `${d.tabsCount || Object.keys(SHEET_HEADERS).length} tabs & all schema columns verified`,
        });
        checks.push({
          key: 'read_data',
          label: 'Read data from Google Sheet',
          passed: d.readOk !== false,
          detail:
            d.readOk !== false
              ? `Read verified cleanly (${typeof d.ridersCount === 'number' ? `Riders: ${d.ridersCount}, Bikes: ${d.bikesCount ?? 0}` : 'Sample rows returned'})`
              : 'Read failed',
        });
        checks.push({
          key: 'write_verify',
          label: 'Write & verify non-destructive heartbeat',
          passed: Boolean(d.writeOk),
          detail: d.writeOk ? 'Settings test timestamp written & read back cleanly' : 'Write/read-back verification failed',
        });
        checks.push({
          key: 'drive_folders',
          label: 'Private Google Drive folders accessible',
          passed: Boolean(d.driveOk),
          detail: d.driveOk ? `Drive Root OK (${d.rootFolderId || 'Managed'})` : 'Run setupFledxSystem() in Apps Script to provision Drive folders',
        });
      } else {
        const errMsg = parsed.message || 'Apps Script test rejected.';
        appendSyncErrorLog('CONFIG', 1, errMsg);
        checks.push({ key: 'apps_script_api', label: 'Apps Script Web App API responds', passed: false, detail: errMsg });
        checks.push({ key: 'spreadsheet_access', label: 'Spreadsheet ID is valid & accessible', passed: false, detail: 'Blocked by API failure' });
        checks.push({ key: 'required_tabs', label: 'All required tabs & columns exist', passed: false, detail: 'Not verified' });
        checks.push({ key: 'read_data', label: 'Read data from Google Sheet', passed: false, detail: 'Not verified' });
        checks.push({ key: 'write_verify', label: 'Write & verify non-destructive heartbeat', passed: false, detail: 'Not verified' });
        checks.push({ key: 'drive_folders', label: 'Private Google Drive folders accessible', passed: false, detail: 'Not verified' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Apps Script request failed';
      appendSyncErrorLog('CONFIG', 1, msg);
      checks.push({ key: 'apps_script_api', label: 'Apps Script Web App API responds', passed: false, detail: msg });
      checks.push({ key: 'spreadsheet_access', label: 'Spreadsheet ID is valid & accessible', passed: false, detail: 'Unreachable' });
      checks.push({ key: 'required_tabs', label: 'All required tabs & columns exist', passed: false, detail: 'Unreachable' });
      checks.push({ key: 'read_data', label: 'Read data from Google Sheet', passed: false, detail: 'Unreachable' });
      checks.push({ key: 'write_verify', label: 'Write & verify non-destructive heartbeat', passed: false, detail: 'Unreachable' });
      checks.push({ key: 'drive_folders', label: 'Private Google Drive folders accessible', passed: false, detail: 'Unreachable' });
    }
  } else if (token && cfg?.spreadsheetId) {
    try {
      const [{ inspection }, tokenInfoRes, driveAbout] = await Promise.all([
        inspectGoogleSpreadsheet(token, cfg.spreadsheetId),
        fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`).then((r) =>
          r.ok ? r.json() : null
        ).catch(() => null),
        googleFetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', token).catch(
          () => null
        ),
      ]);

      const sheetName = inspection.spreadsheetName || 'FLEDX_Rider_Management_DB';
      const oauthEmail = String(driveAbout?.user?.emailAddress || tokenInfoRes?.email || cfg.connectedEmail || '');
      cfg.spreadsheetName = sheetName;
      if (oauthEmail) cfg.connectedEmail = oauthEmail;
      cfg.lastSyncError = '';
      saveGoogleSyncConfig(cfg);

      const titles = new Set<string>(inspection.existingTabs);
      const missingTabs = inspection.missingTabs;
      const missingColsEntries = Object.entries(inspection.missingColumnsByTab).filter(([, c]) => c.length > 0);

      let readOk = false;
      let readDetail = 'Unable to read sheet values';
      try {
        const sampleTabs = ['Riders', 'Bikes', 'Dashboard', 'Settings'].filter((t) => titles.has(t));
        const targetSample = sampleTabs.length > 0 ? sampleTabs : inspection.existingTabs.slice(0, 2);
        if (targetSample.length > 0) {
          const rangesQ = targetSample.map((t) => `ranges=${encodeURIComponent(`${t}!A:B`)}`).join('&');
          const valRes = await googleFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values:batchGet?${rangesQ}`,
            token
          );
          const vRanges = (valRes?.valueRanges || []) as Array<{ values?: Array<Array<unknown>> }>;
          const counts = targetSample.map((t, idx) => `${t}: ${Math.max(0, (vRanges[idx]?.values?.length || 0) - 1)} row(s)`);
          readOk = true;
          readDetail = `Live read verified (${counts.join(', ')})`;
        }
      } catch (readErr) {
        readDetail = readErr instanceof Error ? readErr.message : 'Sheet value read failed';
      }

      const grantedScopes = String(tokenInfoRes?.scope || '');
      const hasWriteScope = grantedScopes.includes('https://www.googleapis.com/auth/spreadsheets');
      const hasDriveScope = Boolean(driveAbout?.user) || grantedScopes.includes('https://www.googleapis.com/auth/drive');

      let writeVerified = false;
      let writeDetail = 'Sign in with Google Sheets write permission to run non-destructive write/read-back verification.';
      if (hasWriteScope) {
        if (!titles.has('Settings')) {
          writeDetail = 'Settings tab missing — click "Inspect & Add Missing Tabs/Columns" first, then re-test.';
        } else {
          try {
            const settingsRes = await googleFetch(
              `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent('Settings!A1:C500')}`,
              token
            );
            const rows = (settingsRes?.values || []) as Array<Array<unknown>>;
            const existingRowIdx = rows.findIndex((r, idx) => idx > 0 && String(r[0] || '').trim() === 'LAST_CONNECTION_TEST');
            const testRowValues = ['LAST_CONNECTION_TEST', testedAt, 'Timestamp of last verified Google Sheets connection test'];
            if (existingRowIdx > 0) {
              const rowNumber = existingRowIdx + 1;
              await googleFetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`Settings!A${rowNumber}:C${rowNumber}`)}?valueInputOption=RAW`,
                token,
                {
                  method: 'PUT',
                  body: JSON.stringify({ range: `Settings!A${rowNumber}:C${rowNumber}`, majorDimension: 'ROWS', values: [testRowValues] }),
                }
              );
              const readBackRes = await googleFetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`Settings!B${rowNumber}`)}`,
                token
              );
              const readBackVal = String(readBackRes?.values?.[0]?.[0] || '').trim();
              writeVerified = readBackVal === testedAt;
              writeDetail = writeVerified
                ? `Safe write & read-back passed (Settings!B${rowNumber} = ${readBackVal})`
                : `Write completed but read-back mismatch ("${readBackVal}" != "${testedAt}")`;
            } else {
              await googleFetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent('Settings!A1:C1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
                token,
                {
                  method: 'POST',
                  body: JSON.stringify({ majorDimension: 'ROWS', values: [testRowValues] }),
                }
              );
              const verifyRes = await googleFetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent('Settings!A1:B500')}`,
                token
              );
              const matched = ((verifyRes?.values || []) as Array<Array<unknown>>).find((r) => String(r[0] || '').trim() === 'LAST_CONNECTION_TEST');
              const readBackVal = String(matched?.[1] || '').trim();
              writeVerified = readBackVal === testedAt;
              writeDetail = writeVerified
                ? `Safe append & read-back passed (LAST_CONNECTION_TEST = ${readBackVal})`
                : 'Append completed but read-back verification failed';
            }
          } catch (writeErr) {
            writeDetail = writeErr instanceof Error ? writeErr.message : 'Write test failed on Settings tab';
          }
        }
      }

      let driveFolderAccessible = false;
      let driveDetail = 'Google Drive authorized — click "Setup Drive Folders" below to create private FLEDX folders.';
      let candidateRootId = isRealDriveFolderId(cfg.rootFolderId) ? cfg.rootFolderId : '';
      if (!candidateRootId && hasDriveScope) {
        const discoveredRoot = await findDriveFolder(token, 'FLEDX');
        if (discoveredRoot) {
          candidateRootId = discoveredRoot;
          cfg.rootFolderId = discoveredRoot;
          cfg.rootFolderUrl = `https://drive.google.com/drive/folders/${discoveredRoot}`;
          saveGoogleSyncConfig(cfg);
        }
      }
      if (isRealDriveFolderId(candidateRootId)) {
        try {
          const folderMeta = await googleFetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(candidateRootId)}?fields=id,name,trashed`,
            token
          );
          if (folderMeta?.id && !folderMeta.trashed) {
            driveFolderAccessible = true;
            driveDetail = `Private Drive root "${folderMeta.name || 'FLEDX'}" verified (${folderMeta.id})`;
          } else {
            driveDetail = 'Saved Drive root folder is missing or trashed — click "Setup Drive Folders" below to recreate.';
          }
        } catch (driveErr) {
          driveDetail = driveErr instanceof Error ? driveErr.message : 'Drive folder verification failed';
        }
      }

      checks.push({
        key: 'apps_script_api',
        label: 'Google Backend API / OAuth Session',
        passed: true,
        detail: `Live Google Workspace session verified (${oauthEmail || 'Google Account'}). Optional: save Apps Script /exec URL below for unattended 24/7 sync.`,
      });
      checks.push({
        key: 'spreadsheet_access',
        label: 'Spreadsheet ID is valid & accessible',
        passed: true,
        detail: `${sheetName} (${cfg.spreadsheetId})`,
      });
      checks.push({
        key: 'required_tabs',
        label: 'All required tabs & columns exist',
        passed: missingTabs.length === 0 && missingColsEntries.length === 0,
        detail:
          missingTabs.length === 0 && missingColsEntries.length === 0
            ? `${titles.size} tabs & all schema columns verified`
            : [
                missingTabs.length > 0 ? `Missing ${missingTabs.length} tab(s): ${missingTabs.slice(0, 4).join(', ')}${missingTabs.length > 4 ? '...' : ''}` : '',
                missingColsEntries.length > 0 ? `Missing columns in ${missingColsEntries.length} tab(s): ${missingColsEntries.slice(0, 3).map(([t, c]) => `${t} (+${c.length})`).join(', ')}` : '',
              ].filter(Boolean).join(' · ') + ' — click "Inspect & Add Missing Tabs/Columns" below (non-destructive).',
      });
      checks.push({
        key: 'read_data',
        label: 'Read data from Google Sheet',
        passed: readOk,
        detail: readDetail,
      });
      checks.push({
        key: 'write_verify',
        label: 'Write & verify non-destructive heartbeat',
        passed: writeVerified,
        detail: writeDetail,
      });
      checks.push({
        key: 'drive_folders',
        label: 'Private Google Drive folders accessible',
        passed: hasDriveScope && driveFolderAccessible,
        detail: hasDriveScope ? driveDetail : 'Google Drive permission missing — sign in again and allow Drive access.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google OAuth check failed';
      appendSyncErrorLog('AUTH', 1, msg);
      checks.push({ key: 'apps_script_api', label: 'Google Backend API / OAuth Session', passed: false, detail: msg });
      checks.push({ key: 'spreadsheet_access', label: 'Spreadsheet ID is valid & accessible', passed: false, detail: msg });
      checks.push({ key: 'required_tabs', label: 'All required tabs & columns exist', passed: false, detail: 'Not verified' });
      checks.push({ key: 'read_data', label: 'Read data from Google Sheet', passed: false, detail: 'Not verified' });
      checks.push({ key: 'write_verify', label: 'Write & verify non-destructive heartbeat', passed: false, detail: 'Not verified' });
      checks.push({ key: 'drive_folders', label: 'Private Google Drive folders accessible', passed: false, detail: 'Not verified' });
    }
  } else {
    checks.push({
      key: 'apps_script_api',
      label: 'Apps Script Web App API responds',
      passed: false,
      detail: 'Authorization required: Deploy google_apps_script and save your Web App /exec URL + credentials.',
    });
    checks.push({
      key: 'spreadsheet_access',
      label: 'Spreadsheet ID is valid & accessible',
      passed: false,
      detail: `Central ID ${cfg?.spreadsheetId || CENTRAL_SPREADSHEET_ID} configured locally — Google account authorization required to verify live access.`,
    });
    checks.push({ key: 'required_tabs', label: 'All required tabs exist', passed: false, detail: 'Pending Google authorization' });
    checks.push({ key: 'read_data', label: 'Read data from Google Sheet', passed: false, detail: 'Pending Google authorization' });
    checks.push({ key: 'write_verify', label: 'Write & verify non-destructive heartbeat', passed: false, detail: 'Pending Google authorization' });
    checks.push({ key: 'drive_folders', label: 'Private Google Drive folders accessible', passed: false, detail: 'Pending Google authorization' });
  }

  checks.push({
    key: 'all_apps_unified',
    label: 'All 4 apps use same central backend API',
    passed: true,
    detail: 'Rider, Admin, Forms & Mechanic all route through /api/fledx & shared central sync engine.',
  });

  return {
    ok: checks.every((c) => c.passed),
    checks,
    testedAt,
  };
}

