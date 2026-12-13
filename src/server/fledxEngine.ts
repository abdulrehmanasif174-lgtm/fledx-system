import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import {
  buildAdminFileUrl,
  getLastSyncedSheetStatus,
  triggerBackgroundGoogleSync,
  uploadBufferToPrivateGoogleDrive,
  type DriveSubfolderKey,
} from './googleSheetsSync.ts';
import { computeMulkiyaExpiryInfo } from '../utils/statusConfig.ts';
import { SANIYA_PARTS_SEED } from './saniyaPartsSeed.ts';
import { HONDA_150_PARTS_SEED } from './honda150PartsSeed.ts';
import {
  doesPartMatchBikeBrand,
  formatCanonicalBikeBrand,
  normalizeBikeBrandKey,
  stripPartPricesForRider,
} from '../utils/bikeBrandParts.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'fledx_db.json');
const STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'FLEDX_DATA');
const FOLDERS = {
  RIDER_PROFILE_PHOTOS: path.join(STORAGE_ROOT, 'Rider_Profile_Photos'),
  BIKE_PHOTOS: path.join(STORAGE_ROOT, 'Bike_Photos'),
  MULKIYA_DOCUMENTS: path.join(STORAGE_ROOT, 'Mulkiya_Documents'),
  INSPECTION_PHOTOS: path.join(STORAGE_ROOT, 'Inspection_Photos'),
  RECEIVING_PHOTOS: path.join(STORAGE_ROOT, 'Receiving_Photos'),
  HANDOVER_PHOTOS: path.join(STORAGE_ROOT, 'Handover_Photos'),
  OTHER_DOCUMENTS: path.join(STORAGE_ROOT, 'Other_Documents'),
  RIDER_DOCS: path.join(STORAGE_ROOT, 'Other_Documents'),
  BIKE_MULKIYA: path.join(STORAGE_ROOT, 'Mulkiya_Documents'),
  CHAT_ATTACHMENTS: path.join(STORAGE_ROOT, 'Chat_Attachments'),
  OIL_INVOICES: path.join(STORAGE_ROOT, 'Oil_Invoices'),
  OIL_CHANGE_INVOICES: path.join(STORAGE_ROOT, 'Oil_Change_Invoices'),
  EMERGENCY_ALERTS: path.join(STORAGE_ROOT, 'Emergency_Alerts'),
  PARTS_REQUEST_PHOTOS: path.join(STORAGE_ROOT, 'Parts_Request_Photos'),
  REPAIR_REQUEST_PHOTOS: path.join(STORAGE_ROOT, 'Repair_Request_Photos'),
};

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
]);

export interface ApiResult {
  success: boolean;
  message: string;
  data: unknown;
  errorCode: string | null;
  requestId: string;
  serverTimestamp: string;
}

interface SessionRecord {
  token: string;
  type: 'RIDER' | 'ADMIN' | 'MECHANIC' | 'OIL_MECHANIC';
  subjectId: string;
  expiresAt: number;
}

export interface FledxDatabase {
  Riders: Array<Record<string, unknown>>;
  Bikes: Array<Record<string, unknown>>;
  Handover: Array<Record<string, unknown>>;
  Receiving: Array<Record<string, unknown>>;
  Live_Assigned_Bikes: Array<Record<string, unknown>>;
  Documents: Array<Record<string, unknown>>;
  Bike_Inspections: Array<Record<string, unknown>>;
  Maintenance_History: Array<Record<string, unknown>>;
  Penalty_Records: Array<Record<string, unknown>>;
  Oil_Change: Array<Record<string, unknown>>;
  Oil_Baseline_KM: Array<Record<string, unknown>>;
  Requests: Array<Record<string, unknown>>;
  Notifications: Array<Record<string, unknown>>;
  Chat_Messages: Array<Record<string, unknown>>;
  Emergency_Alerts: Array<Record<string, unknown>>;
  Mechanics: Array<Record<string, unknown>>;
  Mechanic_Assignments: Array<Record<string, unknown>>;
  Mechanic_Attendance: Array<Record<string, unknown>>;
  Mechanic_Jobs: Array<Record<string, unknown>>;
  Mechanic_Overtime: Array<Record<string, unknown>>;
  Oil_Change_Parts: Array<Record<string, unknown>>;
  Oil_Change_Part_Usage: Array<Record<string, unknown>>;
  Parts_Price_History: Array<Record<string, unknown>>;
  Rider_Part_Requests: Array<Record<string, unknown>>;
  Repair_Requests: Array<Record<string, unknown>>;
  Other_Part_Requests: Array<Record<string, unknown>>;
  Oil_Change_Invoices: Array<Record<string, unknown>>;
  Projects: Array<Record<string, unknown>>;
  Bike_Brands: Array<Record<string, unknown>>;
  Bike_Owners: Array<Record<string, unknown>>;
  Work_Locations: Array<Record<string, unknown>>;
  Settings: Array<Record<string, unknown>>;
  Admin_Users: Array<Record<string, unknown>>;
  Activity_Logs: Array<Record<string, unknown>>;
  Team_Contacts: Array<Record<string, unknown>>;
  App_Downloads?: Array<Record<string, unknown>>;
  File_Registry?: Array<Record<string, unknown>>;
  Bulk_Import_History?: Array<Record<string, unknown>>;
  Bulk_Export_History?: Array<Record<string, unknown>>;
  Report_History?: Array<Record<string, unknown>>;
  Files: Record<
    string,
    {
      filePath: string;
      fileName: string;
      mimeType: string;
      ownerType: string;
      ownerId: string;
      driveFileId?: string;
      driveSyncStatus?: string;
      driveUploadError?: string;
      uploadedAt?: string;
    }
  >;
  Sessions: Record<string, SessionRecord>;
}

function isNotDeleted(row: Record<string, unknown> | null | undefined): boolean {
  if (!row) return false;
  return String(row.Is_Deleted || '').toUpperCase() !== 'TRUE';
}

function roundAed(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function normalizePenaltyRecord(rawRow: Record<string, unknown>): Record<string, unknown> {
  const created = String(rawRow.CreatedAt || '');
  const penaltyDate = String(rawRow.PenaltyDate || created.slice(0, 10) || '');
  const rawApproval = String(rawRow.ApprovalStatus || 'PENDING').trim().toUpperCase();
  const approvalStatus = rawApproval === 'PENDING_ADMIN_APPROVAL' ? 'PENDING' : rawApproval || 'PENDING';
  const proposedAmount = roundAed(rawRow.ProposedAmount ?? rawRow.FinalAmount ?? 0);
  const finalAmount = roundAed(rawRow.FinalAmount ?? rawRow.ProposedAmount ?? 0);
  const isPayableState = approvalStatus === 'APPROVED' || approvalStatus === 'DISPUTED';

  const rawPaymentStatus = String(rawRow.PaymentStatus || '').trim().toUpperCase();
  let paidAmount = 0;
  if (isPayableState) {
    if (rawRow.PaidAmount !== undefined && rawRow.PaidAmount !== '' && rawRow.PaidAmount !== null) {
      paidAmount = Math.min(finalAmount, Math.max(0, roundAed(rawRow.PaidAmount)));
    } else if (rawPaymentStatus === 'PAID') {
      paidAmount = finalAmount;
    }
  }
  const outstandingBalance = isPayableState ? roundAed(Math.max(0, finalAmount - paidAmount)) : 0;

  let paymentStatus = 'N/A';
  if (approvalStatus === 'CANCELLED') {
    paymentStatus = 'CANCELLED';
  } else if (isPayableState) {
    if (finalAmount > 0 && paidAmount >= finalAmount) paymentStatus = 'PAID';
    else if (paidAmount > 0) paymentStatus = 'PARTIALLY_PAID';
    else paymentStatus = 'UNPAID';
  }

  const displayApprovalStatus =
    approvalStatus === 'PENDING' ? 'PENDING ADMIN APPROVAL' : approvalStatus;

  let displayStatus = displayApprovalStatus;
  if (approvalStatus === 'APPROVED') {
    displayStatus =
      paymentStatus === 'PAID'
        ? 'PAID'
        : paymentStatus === 'PARTIALLY_PAID'
        ? 'PARTIALLY PAID'
        : 'UNPAID';
  }

  const rejectionReason =
    String(rawRow.RejectionReason || '').trim() ||
    (approvalStatus === 'REJECTED' ? String(rawRow.AdminRemarks || '').trim() : '');

  return {
    ...rawRow,
    PenaltyID: String(rawRow.PenaltyID || ''),
    PenaltyDate: penaltyDate,
    Source: String(rawRow.Source || 'ADMIN_MANUAL'),
    ReferenceID: String(rawRow.ReferenceID || ''),
    RiderID: String(rawRow.RiderID || '').trim().toUpperCase(),
    RiderName: String(rawRow.RiderName || rawRow.RiderID || ''),
    BikeID: String(rawRow.BikeID || '').trim().toUpperCase(),
    RegistrationNumber: String(rawRow.RegistrationNumber || '').trim().toUpperCase(),
    ProposedAmount: proposedAmount,
    FinalAmount: finalAmount,
    Amount: finalAmount,
    PaidAmount: paidAmount,
    OutstandingBalance: outstandingBalance,
    PaymentStatus: paymentStatus,
    Reason: String(rawRow.Reason || ''),
    Description: String(rawRow.Description || ''),
    ApprovalStatus: approvalStatus,
    DisplayApprovalStatus: displayApprovalStatus,
    DisplayStatus: displayStatus,
    RejectionReason: rejectionReason,
    AdminRemarks: String(rawRow.AdminRemarks || ''),
    ProposedBy: String(rawRow.ProposedBy || ''),
    ReviewedBy: String(rawRow.ReviewedBy || ''),
    ReviewedAt: String(rawRow.ReviewedAt || ''),
    PaidAt: String(rawRow.PaidAt || ''),
    CreatedAt: created,
    UpdatedAt: String(rawRow.UpdatedAt || rawRow.ReviewedAt || created),
  };
}

export function computeRiderPenaltySummary(records: Array<Record<string, unknown>>) {
  const seen = new Set<string>();
  let totalCount = 0;
  let pendingCount = 0;
  let pendingAmountAED = 0;
  let approvedCount = 0;
  let approvedAmountAED = 0;
  let unpaidBalanceAED = 0;
  let paidAmountAED = 0;
  let rejectedCount = 0;
  let cancelledCount = 0;
  let disputedCount = 0;
  let paidCount = 0;
  let unpaidCount = 0;
  let partiallyPaidCount = 0;

  for (const raw of records) {
    if (!isNotDeleted(raw)) continue;
    const pen = normalizePenaltyRecord(raw);
    const id = String(pen.PenaltyID || '');
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }

    totalCount += 1;
    const appStatus = String(pen.ApprovalStatus || 'PENDING');
    const payStatus = String(pen.PaymentStatus || 'N/A');
    const finalAmt = Number(pen.FinalAmount || 0);
    const paidAmt = Number(pen.PaidAmount || 0);
    const outBal = Number(pen.OutstandingBalance || 0);

    if (appStatus === 'PENDING') {
      pendingCount += 1;
      pendingAmountAED = roundAed(pendingAmountAED + Number(pen.ProposedAmount || finalAmt));
    } else if (appStatus === 'REJECTED') {
      rejectedCount += 1;
    } else if (appStatus === 'CANCELLED') {
      cancelledCount += 1;
    } else if (appStatus === 'APPROVED' || appStatus === 'DISPUTED') {
      if (appStatus === 'APPROVED') {
        approvedCount += 1;
        approvedAmountAED = roundAed(approvedAmountAED + finalAmt);
      } else {
        disputedCount += 1;
      }
      paidAmountAED = roundAed(paidAmountAED + paidAmt);
      unpaidBalanceAED = roundAed(unpaidBalanceAED + outBal);
      if (payStatus === 'PAID') paidCount += 1;
      else if (payStatus === 'PARTIALLY_PAID') partiallyPaidCount += 1;
      else unpaidCount += 1;
    }
  }

  return {
    totalCount,
    pendingCount,
    pendingAmountAED,
    approvedCount,
    approvedAmountAED,
    unpaidBalanceAED,
    paidAmountAED,
    rejectedCount,
    cancelledCount,
    disputedCount,
    paidCount,
    unpaidCount,
    partiallyPaidCount,
  };
}

let lockQueue: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const next = lockQueue.then(() => fn(), () => fn());
  lockQueue = next.then(() => undefined, () => undefined);
  return next;
}

function nowDubai(): string {
  const d = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

function todayDubai(): string {
  return nowDubai().slice(0, 10);
}

function generateId(prefix: string): string {
  const stamp = nowDubai().replace(/[-:\s]/g, '');
  const rand = crypto.randomInt(1000, 9999);
  return `${prefix}-${stamp}-${rand}`;
}

function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(8).toString('hex');
  const digest = crypto.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
  return `${salt}$${digest}`;
}

function hashPasswordScrypt(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifySecret(plain: string, stored: unknown): boolean {
  if (typeof stored !== 'string' || !stored.includes('$')) return false;
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expected] = parts;
    const actual = crypto.scryptSync(plain, salt, 64).toString('hex');
    const aBuf = Buffer.from(actual, 'hex');
    const eBuf = Buffer.from(expected, 'hex');
    if (aBuf.length !== eBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, eBuf);
  }
  const [salt, expected] = stored.split('$');
  const actual = crypto.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
  const aBuf = Buffer.from(actual, 'hex');
  const eBuf = Buffer.from(expected, 'hex');
  if (aBuf.length !== eBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, eBuf);
}

function ensureStorageDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  Object.values(FOLDERS).forEach((dir) => fs.mkdirSync(dir, { recursive: true }));
}

function createDemoMulkiyaSvgPdf(filePath: string) {
  const doc = new PDFDocument({ size: 'A5', layout: 'landscape', margin: 28 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);
  doc.rect(0, 0, doc.page.width, 64).fill('#102139');
  doc.fillColor('#16C5AC').fontSize(18).text('FLEDX DELIVERY SERVICE — DEMO MULKIYA', 28, 22);
  doc.fillColor('#102139').fontSize(13).text('Vehicle Registration Card [DEMO TEST DOCUMENT]', 28, 86);
  doc.fontSize(11).fillColor('#334155');
  doc.text('Bike ID: BIKE-1001', 28, 120);
  doc.text('Plate / Registration: AD 12345', 28, 140);
  doc.text('Brand / Model: Honda 150 · [DEMO] CG150', 28, 160);
  doc.text('Owner: FLEDX Delivery Service', 28, 180);
  doc.text('Mulkiya Expiry: 2027-08-15', 28, 200);
  doc.fillColor('#64748B').fontSize(9).text('Protected company asset — visible only to currently assigned rider.', 28, 250);
  doc.end();
}

function seedDatabase(): FledxDatabase {
  ensureStorageDirs();
  const ts = nowDubai();
  const demoMulkiyaId = 'FILE-MULKIYA-DEMO-1001';
  const demoMulkiyaPath = path.join(FOLDERS.BIKE_MULKIYA, 'BIKE-1001_demo_mulkiya.pdf');
  if (!fs.existsSync(demoMulkiyaPath)) {
    createDemoMulkiyaSvgPdf(demoMulkiyaPath);
  }

  const db: FledxDatabase = {
    Riders: [],
    Bikes: [],
    Handover: [],
    Receiving: [],
    Live_Assigned_Bikes: [],
    Documents: [],
    Bike_Inspections: [],
    Maintenance_History: [],
    Penalty_Records: [],
    Oil_Change: [],
    Oil_Baseline_KM: [],
    Requests: [],
    Notifications: [],
    Chat_Messages: [],
    Emergency_Alerts: [],
    Mechanics: [
      {
        MechanicID: 'MECH-101',
        FullName: 'Rashid Ali',
        Mobile: '+971501112223',
        Email: 'rashid.mech@fledx.ae',
        Workshop: 'Main Workshop Abu Dhabi',
        Specialization: 'Engine & General Repair',
        Role: 'WORKSHOP_MECHANIC',
        PIN: '1234',
        PasswordHash: '',
        Status: 'APPROVED',
        IsActive: 'TRUE',
        CreatedBy: 'SYSTEM',
        LastLogin: '',
        ResetAt: '',
        CreatedAt: ts,
        UpdatedAt: ts,
      },
    ],
    Mechanic_Assignments: [],
    Mechanic_Attendance: [],
    Mechanic_Jobs: [],
    Mechanic_Overtime: [],
    Team_Contacts: [
      {
        ContactID: 'CNT-1001',
        NameEnglish: 'Ahmed Al-Suwaidi',
        NameArabic: 'أحمد السويدي',
        DepartmentEnglish: 'Operations Team',
        DepartmentArabic: 'فريق العمليات',
        WhatsAppNumber: '+971501112233',
        PhoneNumber: '+971501112233',
        Status: 'ACTIVE',
        DisplayOrder: 1,
        CreatedAt: ts,
      },
      {
        ContactID: 'CNT-1002',
        NameEnglish: 'Fatima Al-Mazrouei',
        NameArabic: 'فاطمة المزروعي',
        DepartmentEnglish: 'Rider Support',
        DepartmentArabic: 'دعم السائقين',
        WhatsAppNumber: '+971502223344',
        PhoneNumber: '+971502223344',
        Status: 'ACTIVE',
        DisplayOrder: 2,
        CreatedAt: ts,
      },
      {
        ContactID: 'CNT-1003',
        NameEnglish: 'Muhammad Tariq',
        NameArabic: 'محمد طارق',
        DepartmentEnglish: 'Maintenance Team',
        DepartmentArabic: 'فريق الصيانة',
        WhatsAppNumber: '+971503334455',
        PhoneNumber: '+971503334455',
        Status: 'ACTIVE',
        DisplayOrder: 3,
        CreatedAt: ts,
      },
      {
        ContactID: 'CNT-1004',
        NameEnglish: 'Ayesha Rahman',
        NameArabic: 'عائشة رحمن',
        DepartmentEnglish: 'Salary Department',
        DepartmentArabic: 'قسم الرواتب',
        WhatsAppNumber: '+971504445566',
        PhoneNumber: '+971504445566',
        Status: 'ACTIVE',
        DisplayOrder: 4,
        CreatedAt: ts,
      },
      {
        ContactID: 'CNT-1005',
        NameEnglish: 'Emergency Desk 24/7',
        NameArabic: 'طوارئ 24/7',
        DepartmentEnglish: 'Emergency Support',
        DepartmentArabic: 'دعم الطوارئ',
        WhatsAppNumber: '+971509998877',
        PhoneNumber: '+971509998877',
        Status: 'ACTIVE',
        DisplayOrder: 5,
        CreatedAt: ts,
      },
      {
        ContactID: 'CNT-1006',
        NameEnglish: 'FLEDX Admin Office',
        NameArabic: 'مكتب إدارة فليدكس',
        DepartmentEnglish: 'Admin Office',
        DepartmentArabic: 'مكتب الإدارة',
        WhatsAppNumber: '+971500000000',
        PhoneNumber: '+971500000000',
        Status: 'ACTIVE',
        DisplayOrder: 6,
        CreatedAt: ts,
      },
    ],
    Projects: [
      'NOON FOOD', 'KEETA', 'CAREEM', 'AMAZON', 'CAREFOUR', 'TALABAT', 'NOON MINUTES', 'LULU',
    ].map((name, i) => ({ ProjectID: `PRJ-00${i + 1}`, ProjectName: name, IsActive: 'TRUE' })),
    Bike_Brands: [
      'Saniya', 'Honda 150', 'Honda 160', 'Pulsar', 'Hunak',
    ].map((name, i) => ({ BrandID: `BRD-00${i + 1}`, BrandName: name, IsActive: 'TRUE' })),
    Bike_Owners: [
      'FLEDX Delivery Service', 'Easy Lease', 'Noon Food Contractor', 'Star Care', 'Other',
    ].map((name, i) => ({ OwnerID: `OWN-00${i + 1}`, OwnerName: name, IsActive: 'TRUE' })),
    Work_Locations: [
      'HALA CARS', 'ABU DHABI', 'MADINA ZAYED', 'DUBAI', 'AL AIN', 'Sharjah', 'Ajman',
    ].map((name, i) => ({ LocationID: `LOC-00${i + 1}`, LocationName: name, IsActive: 'TRUE' })),
    Settings: [
      { SettingKey: 'COMPANY_NAME', SettingValue: 'FLEDX Delivery Service', Description: 'Official company name' },
      { SettingKey: 'ALLOW_DUPLICATE_OIL_REQUESTS', SettingValue: 'FALSE', Description: 'Allow duplicate active oil requests on same bike (TRUE/FALSE)' },
      { SettingKey: 'OIL_SERVICE_INTERVAL', SettingValue: '1500', Description: 'Informational reference interval in KM' },
      { SettingKey: 'POLLING_INTERVAL_SECONDS', SettingValue: '30', Description: 'Active-tab polling interval in seconds (10-300)' },
      { SettingKey: 'CURRENCY', SettingValue: 'AED', Description: 'Currency code' },
      { SettingKey: 'ADMIN_EMAIL', SettingValue: 'admin@fledx.ae', Description: 'Primary admin email' },
      { SettingKey: 'TIMEZONE', SettingValue: 'Asia/Dubai', Description: 'Operational timezone' },
    ],
    Admin_Users: [
      {
        AdminID: 'ADM-001',
        AdminName: 'FLEDX Super Admin',
        AdminEmail: 'admin@fledx.ae',
        PasswordHash: hashSecret(process.env.FLEDX_ADMIN_PASSWORD || 'FledxAdmin@2026'),
        Role: 'SUPER_ADMIN',
        IsActive: 'TRUE',
        CreatedAt: ts,
      },
      {
        AdminID: 'ADM-002',
        AdminName: 'Fleet Operations Admin',
        AdminEmail: 'ops@fledx.ae',
        PasswordHash: hashSecret(process.env.FLEDX_OPS_PASSWORD || 'FledxOps@2026'),
        Role: 'ADMIN',
        IsActive: 'TRUE',
        CreatedAt: ts,
      },
      {
        AdminID: 'ADM-003',
        AdminName: 'Audit Viewer',
        AdminEmail: 'viewer@fledx.ae',
        PasswordHash: hashSecret(process.env.FLEDX_VIEWER_PASSWORD || 'FledxViewer@2026'),
        Role: 'VIEWER',
        IsActive: 'TRUE',
        CreatedAt: ts,
      },
    ],
    Activity_Logs: [
      {
        LogID: 'LOG-INIT-001',
        UserType: 'SYSTEM',
        UserID: 'SETUP',
        Action: 'INIT_SYSTEM',
        Description: 'Initialized 17 FLEDX database sheets and private storage directories with clearly marked demo records.',
        Timestamp: ts,
      },
    ],
    Oil_Change_Parts: [],
    Oil_Change_Part_Usage: [],
    Parts_Price_History: [],
    Rider_Part_Requests: [],
    Repair_Requests: [],
    Other_Part_Requests: [],
    Oil_Change_Invoices: [],
    Bulk_Import_History: [],
    Bulk_Export_History: [],
    Report_History: [],
    File_Registry: [
      {
        File_ID: demoMulkiyaId,
        File_Name: 'BIKE-1001_demo_mulkiya.pdf',
        Drive_File_ID: demoMulkiyaId,
        Drive_View_Link: `/api/files/${demoMulkiyaId}`,
        Drive_Download_Link: `/api/files/${demoMulkiyaId}?download=1`,
        File_Type: 'MULKIYA',
        Related_Record_ID: 'DOC-MULK-DEMO-1001',
        Related_Rider_ID: '',
        Related_Bike_ID: 'BIKE-1001',
        Uploaded_By: 'admin@fledx.ae',
        Uploaded_At: ts,
        Document_Status: 'ACTIVE',
      },
    ],
    Files: {
      [demoMulkiyaId]: {
        filePath: demoMulkiyaPath,
        fileName: 'BIKE-1001_demo_mulkiya.pdf',
        mimeType: 'application/pdf',
        ownerType: 'BIKE',
        ownerId: 'BIKE-1001',
      },
    },
    Sessions: {},
  };

  ensurePartsSchemaAndSeeds(db);
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  return db;
}

function ensurePartsSchemaAndSeeds(db: FledxDatabase): boolean {
  let changed = false;
  const ts = nowDubai();
  if (!Array.isArray(db.Oil_Change_Parts)) {
    db.Oil_Change_Parts = [
      {
        Part_ID: 'PRT-1001',
        Part_Name: 'Engine Oil 10W-40 Full Synthetic (1L)',
        Part_Code: 'OIL-10W40-1L',
        Category: 'Engine Oil',
        Bike_Brand: 'All Bikes',
        Description: 'Official FLEDX approved 10W-40 synthetic motorcycle oil.',
        Unit_Price_AED: 35,
        Active_Status: 'ACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
      {
        Part_ID: 'PRT-1002',
        Part_Name: 'Engine Oil Filter',
        Part_Code: 'FLT-ENG-01',
        Category: 'Filters',
        Bike_Brand: 'All Bikes',
        Description: 'Standard OEM oil filter cartridge for delivery bikes.',
        Unit_Price_AED: 18,
        Active_Status: 'ACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
      {
        Part_ID: 'PRT-1003',
        Part_Name: 'Air Filter Element',
        Part_Code: 'FLT-AIR-02',
        Category: 'Filters',
        Bike_Brand: 'All Bikes',
        Description: 'High-dust UAE delivery air filter assembly.',
        Unit_Price_AED: 25,
        Active_Status: 'INACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
      {
        Part_ID: 'PRT-1004',
        Part_Name: 'Spark Plug Standard',
        Part_Code: 'IGN-SPK-01',
        Category: 'Ignition',
        Bike_Brand: 'All Bikes',
        Description: 'Standard motorcycle spark plug.',
        Unit_Price_AED: 20,
        Active_Status: 'INACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
      {
        Part_ID: 'PRT-1005',
        Part_Name: 'Front Brake Pads Set',
        Part_Code: 'BRK-FRT-01',
        Category: 'Brakes',
        Bike_Brand: 'All Bikes',
        Description: 'Front disc brake pad pair.',
        Unit_Price_AED: 45,
        Active_Status: 'INACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
      {
        Part_ID: 'PRT-1006',
        Part_Name: 'Rear Brake Shoes / Pads',
        Part_Code: 'BRK-RR-02',
        Category: 'Brakes',
        Bike_Brand: 'All Bikes',
        Description: 'Rear brake lining/pad set.',
        Unit_Price_AED: 40,
        Active_Status: 'INACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
      {
        Part_ID: 'PRT-1007',
        Part_Name: 'Chain & Sprocket Kit',
        Part_Code: 'DRV-CHN-01',
        Category: 'Drivetrain',
        Bike_Brand: 'All Bikes',
        Description: 'Complete heavy-duty chain and sprocket set.',
        Unit_Price_AED: 110,
        Active_Status: 'INACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
      },
    ];
    changed = true;
  }

  for (const p of db.Oil_Change_Parts) {
    if (!p.Bike_Brand) {
      p.Bike_Brand = 'All Bikes';
      changed = true;
    }
  }

  if (!Array.isArray(db.Parts_Price_History)) {
    db.Parts_Price_History = db.Oil_Change_Parts.map((p, idx) => ({
      History_ID: `PPH-INIT-${1001 + idx}`,
      Part_ID: String(p.Part_ID),
      Part_Name: String(p.Part_Name),
      Previous_Price_AED: 0,
      New_Price_AED: roundAed(p.Unit_Price_AED),
      Reason: 'Initial official catalogue price',
      Changed_By: 'admin@fledx.ae',
      Changed_At: ts,
    }));
    changed = true;
  }

  const hasAnySaniyaSeed = db.Oil_Change_Parts.some((p) => String(p.Part_ID || '').startsWith('PRT-SNY-'));
  if (!hasAnySaniyaSeed) {
    // Deactivate overlapping generic demo starter parts (PRT-1003..1007) without deleting records
    for (const p of db.Oil_Change_Parts) {
      if (['PRT-1003', 'PRT-1004', 'PRT-1005', 'PRT-1006', 'PRT-1007'].includes(String(p.Part_ID || ''))) {
        if (String(p.Active_Status || '').toUpperCase() === 'ACTIVE') {
          p.Active_Status = 'INACTIVE';
          p.Updated_By = 'system-brand-catalogue';
          p.Updated_At = ts;
          changed = true;
        }
      }
    }
  }

  const existingIds = new Set(db.Oil_Change_Parts.map((p) => String(p.Part_ID || '')));
  const existingHistoryPartIds = new Set(db.Parts_Price_History.map((h) => String(h.Part_ID || '')));
  for (const sp of SANIYA_PARTS_SEED) {
    if (!existingIds.has(sp.partId)) {
      db.Oil_Change_Parts.push({
        Part_ID: sp.partId,
        Part_Name: sp.partName,
        Part_Code: sp.partCode,
        Category: sp.category,
        Bike_Brand: 'Saniya',
        Description: `Official Saniya motorcycle spare part (#${sp.num}).`,
        Unit_Price_AED: sp.unitPriceAed,
        Active_Status: 'ACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
        Is_Deleted: 'FALSE',
      });
      existingIds.add(sp.partId);
      changed = true;
    }
    if (!existingHistoryPartIds.has(sp.partId)) {
      db.Parts_Price_History.push({
        History_ID: `PPH-SNY-${String(sp.num).padStart(3, '0')}`,
        Part_ID: sp.partId,
        Part_Name: sp.partName,
        Previous_Price_AED: 0,
        New_Price_AED: sp.unitPriceAed,
        Reason: 'Official Saniya parts catalogue price list',
        Changed_By: 'admin@fledx.ae',
        Changed_At: ts,
      });
      existingHistoryPartIds.add(sp.partId);
      changed = true;
    }
  }

  for (const hp of HONDA_150_PARTS_SEED) {
    if (!existingIds.has(hp.partId)) {
      db.Oil_Change_Parts.push({
        Part_ID: hp.partId,
        Part_Name: hp.partName,
        Part_Code: hp.partCode,
        Category: hp.category,
        Bike_Brand: 'Honda 150',
        Description: hp.description,
        Unit_Price_AED: hp.unitPriceAed,
        Active_Status: 'ACTIVE',
        Created_By: 'admin@fledx.ae',
        Created_At: ts,
        Updated_By: 'admin@fledx.ae',
        Updated_At: ts,
        Is_Deleted: 'FALSE',
      });
      existingIds.add(hp.partId);
      changed = true;
    }
    if (!existingHistoryPartIds.has(hp.partId)) {
      db.Parts_Price_History.push({
        History_ID: `PPH-H150-${String(hp.num).padStart(3, '0')}`,
        Part_ID: hp.partId,
        Part_Name: hp.partName,
        Previous_Price_AED: 0,
        New_Price_AED: hp.unitPriceAed,
        Reason: 'Official Honda 150 Unicorn parts catalogue price list',
        Changed_By: 'admin@fledx.ae',
        Changed_At: ts,
      });
      existingHistoryPartIds.add(hp.partId);
      changed = true;
    }
  }

  if (!Array.isArray(db.Oil_Change_Part_Usage)) {
    db.Oil_Change_Part_Usage = [];
    changed = true;
  }
  if (!Array.isArray(db.Rider_Part_Requests)) {
    db.Rider_Part_Requests = [];
    changed = true;
  }
  if (!Array.isArray(db.Repair_Requests)) {
    db.Repair_Requests = [];
    changed = true;
  }
  if (!Array.isArray(db.Other_Part_Requests)) {
    db.Other_Part_Requests = [];
    changed = true;
  }
  if (!Array.isArray(db.Oil_Change_Invoices)) {
    db.Oil_Change_Invoices = [];
    changed = true;
  }
  return changed;
}

function loadDb(): FledxDatabase {
  ensureStorageDirs();
  if (!fs.existsSync(DB_PATH)) {
    return seedDatabase();
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const db = JSON.parse(raw) as FledxDatabase;
  let dirty = false;

  // Backward-compatible migrations for existing local DBs
  if (!Array.isArray(db.Oil_Baseline_KM)) {
    db.Oil_Baseline_KM = (db.Bikes || []).map((b) => ({
      BaselineID: generateId('BASE'),
      BikeID: String(b.BikeID || ''),
      RegistrationNumber: String(b.RegistrationNumber || ''),
      OldKM: Number(b.CurrentKM || 0),
      ServiceDate: todayDubai(),
      Notes: 'Migrated from bike current odometer',
      AddedBy: 'SYSTEM',
      CreatedAt: nowDubai(),
    }));
    dirty = true;
  }

  // Ensure ALLOW_DUPLICATE_OIL_REQUESTS setting exists and normalize Oil_Change schema
  if (!Array.isArray(db.Settings)) db.Settings = [];
  if (!db.Settings.some((s) => s.SettingKey === 'ALLOW_DUPLICATE_OIL_REQUESTS')) {
    db.Settings.push({
      SettingKey: 'ALLOW_DUPLICATE_OIL_REQUESTS',
      SettingValue: 'FALSE',
      Description: 'Allow duplicate active oil requests on same bike (TRUE/FALSE)',
    });
    dirty = true;
  }
  if (!db.Settings.some((s) => s.SettingKey === 'POLLING_INTERVAL_SECONDS')) {
    db.Settings.push({
      SettingKey: 'POLLING_INTERVAL_SECONDS',
      SettingValue: '30',
      Description: 'Active-tab polling interval in seconds (10-300)',
    });
    dirty = true;
  }
  if (!Array.isArray(db.Bulk_Import_History)) {
    db.Bulk_Import_History = [];
    dirty = true;
  }
  if (!Array.isArray(db.Bulk_Export_History)) {
    db.Bulk_Export_History = [];
    dirty = true;
  }
  if (!Array.isArray(db.Report_History)) {
    db.Report_History = [];
    dirty = true;
  }
  if (!Array.isArray(db.Oil_Change)) {
    db.Oil_Change = [];
    dirty = true;
  } else {
    for (const row of db.Oil_Change) {
      if (!row.Request_ID && row.RequestID) {
        normalizeOilChangeRow(db, row);
        dirty = true;
      }
    }
  }

  if (!Array.isArray(db.Bike_Inspections)) {
    db.Bike_Inspections = [];
    dirty = true;
  }
  if (!Array.isArray(db.Maintenance_History)) {
    db.Maintenance_History = [];
    dirty = true;
  }
  if (!Array.isArray(db.Penalty_Records)) {
    db.Penalty_Records = [];
    dirty = true;
  }
  if (!Array.isArray(db.Emergency_Alerts)) {
    db.Emergency_Alerts = [];
    dirty = true;
  }
  if (!Array.isArray(db.Mechanics)) {
    db.Mechanics = [];
    dirty = true;
  }
  const has1002 = db.Mechanics.some((m) => {
    const id = String(m.MechanicID || '').trim().toUpperCase();
    return id === '1002' || id === 'MECH-1002';
  });
  if (!has1002) {
    db.Mechanics.push({
      MechanicID: '1002',
      FullName: 'Oil Change Mechanic 1002',
      Mobile: '+971500001002',
      Email: 'mechanic1002@fledx.ae',
      Workshop: 'Main Workshop Abu Dhabi',
      Specialization: 'Engine Oil Service',
      Role: 'OIL_CHANGE_MECHANIC',
      PIN: '1234',
      PasswordHash: '',
      Status: 'APPROVED',
      IsActive: 'TRUE',
      CreatedBy: 'SYSTEM',
      LastLogin: '',
      ResetAt: '',
      CreatedAt: nowDubai(),
      UpdatedAt: nowDubai(),
    });
    dirty = true;
  }
  if (db.Mechanics.length === 0) {
    db.Mechanics.push({
      MechanicID: 'MECH-101',
      FullName: 'Rashid Ali',
      Mobile: '+971501112223',
      Email: 'rashid.mech@fledx.ae',
      Workshop: 'Main Workshop Abu Dhabi',
      Specialization: 'Engine & General Repair',
      Role: 'WORKSHOP_MECHANIC',
      PIN: '1234',
      PasswordHash: '',
      Status: 'APPROVED',
      IsActive: 'TRUE',
      CreatedBy: 'SYSTEM',
      LastLogin: '',
      ResetAt: '',
      CreatedAt: nowDubai(),
      UpdatedAt: nowDubai(),
    });
    dirty = true;
  } else {
    for (const m of db.Mechanics) {
      const mid = String(m.MechanicID || '').trim().toUpperCase();
      if (mid === '1002' || mid === 'MECH-1002') {
        if (String(m.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
          m.Role = 'OIL_CHANGE_MECHANIC';
          dirty = true;
        }
      }
      if (!m.Role) {
        m.Role = 'WORKSHOP_MECHANIC';
        dirty = true;
      }
      if (m.IsActive === undefined) {
        m.IsActive = String(m.Status || '').toUpperCase() === 'APPROVED' ? 'TRUE' : 'FALSE';
        dirty = true;
      }
      if (m.PasswordHash === undefined) {
        m.PasswordHash = '';
        dirty = true;
      }
      if (m.CreatedBy === undefined) {
        m.CreatedBy = 'SYSTEM';
        dirty = true;
      }
      if (m.LastLogin === undefined) {
        m.LastLogin = '';
        dirty = true;
      }
      if (m.ResetAt === undefined) {
        m.ResetAt = '';
        dirty = true;
      }
    }
  }
  if (!Array.isArray(db.Mechanic_Assignments)) {
    db.Mechanic_Assignments = [];
    dirty = true;
  }
  if (!Array.isArray(db.Mechanic_Attendance)) {
    db.Mechanic_Attendance = [
      {
        AttendanceID: 'ATT-DEMO-001',
        MechanicID: 'MECH-101',
        MechanicName: 'Rashid Ali',
        Date: todayDubai(),
        CheckInTime: '08:00:00',
        CheckOutTime: '',
        BreakStartTime: '',
        BreakEndTime: '',
        DutyHours: 0,
        Status: 'ON_DUTY',
        CreatedAt: nowDubai(),
      },
    ];
    dirty = true;
  }
  if (!Array.isArray(db.Mechanic_Jobs)) {
    db.Mechanic_Jobs = [
      {
        JobID: 'JOB-1001',
        MechanicID: 'MECH-101',
        MechanicName: 'Rashid Ali',
        BikeID: 'BIKE-1001',
        RegistrationNumber: 'AD 12345',
        RiderID: 'FLD-1001',
        RiderName: '[DEMO] Ahmed Khan',
        IssueSummary: 'Brake pad replacement and chain tuning',
        AdminInstructions: 'Inspect front disc and rear brake pads, adjust chain tension.',
        Status: 'ASSIGNED',
        RepairNotes: '',
        PhotoFileIDs: '',
        LaborCost: 50,
        PartsCost: 75,
        OilCost: 0,
        TotalInvoice: 125,
        InvoiceNotes: 'Routine brake service',
        AssignedDate: todayDubai(),
        CompletedDate: '',
        CreatedAt: nowDubai(),
      },
      {
        JobID: 'JOB-1002',
        MechanicID: 'MECH-101',
        MechanicName: 'Rashid Ali',
        BikeID: 'BIKE-1002',
        RegistrationNumber: 'DXB 88421',
        RiderID: 'FLD-1002',
        RiderName: '[DEMO] Bilal Raza',
        IssueSummary: 'Engine oil change and carburettor clean',
        AdminInstructions: 'Full oil drain, filter replacement, spark plug check.',
        Status: 'IN_PROGRESS',
        RepairNotes: 'Oil drained, spark plug cleaned and re-gapped.',
        PhotoFileIDs: '',
        LaborCost: 40,
        PartsCost: 35,
        OilCost: 45,
        TotalInvoice: 120,
        InvoiceNotes: 'Standard 4000 KM maintenance',
        AssignedDate: todayDubai(),
        CompletedDate: '',
        CreatedAt: nowDubai(),
      },
    ];
    dirty = true;
  }
  if (!Array.isArray(db.Mechanic_Overtime)) {
    db.Mechanic_Overtime = [
      {
        OvertimeID: 'OT-DEMO-001',
        MechanicID: 'MECH-101',
        MechanicName: 'Rashid Ali',
        Date: todayDubai(),
        StartTime: '18:00',
        EndTime: '20:30',
        TotalHours: 2.5,
        Reason: 'Emergency fleet overhaul for next-day peak delivery',
        ApprovalStatus: 'PENDING',
        ApprovedBy: '',
        ApprovedAt: '',
        AdminRemarks: '',
        CreatedAt: nowDubai(),
      },
    ];
    dirty = true;
  }
  if (!Array.isArray(db.Team_Contacts)) {
    db.Team_Contacts = [
      {
        ContactID: 'CNT-1001',
        NameEnglish: 'Ahmed Al-Suwaidi',
        NameArabic: 'أحمد السويدي',
        DepartmentEnglish: 'Operations Team',
        DepartmentArabic: 'فريق العمليات',
        WhatsAppNumber: '+971501112233',
        PhoneNumber: '+971501112233',
        Status: 'ACTIVE',
        DisplayOrder: 1,
        CreatedAt: nowDubai(),
      },
      {
        ContactID: 'CNT-1002',
        NameEnglish: 'Fatima Al-Mazrouei',
        NameArabic: 'فاطمة المزروعي',
        DepartmentEnglish: 'Rider Support',
        DepartmentArabic: 'دعم السائقين',
        WhatsAppNumber: '+971502223344',
        PhoneNumber: '+971502223344',
        Status: 'ACTIVE',
        DisplayOrder: 2,
        CreatedAt: nowDubai(),
      },
      {
        ContactID: 'CNT-1003',
        NameEnglish: 'Muhammad Tariq',
        NameArabic: 'محمد طارق',
        DepartmentEnglish: 'Maintenance Team',
        DepartmentArabic: 'فريق الصيانة',
        WhatsAppNumber: '+971503334455',
        PhoneNumber: '+971503334455',
        Status: 'ACTIVE',
        DisplayOrder: 3,
        CreatedAt: nowDubai(),
      },
      {
        ContactID: 'CNT-1004',
        NameEnglish: 'Ayesha Rahman',
        NameArabic: 'عائشة رحمن',
        DepartmentEnglish: 'Salary Department',
        DepartmentArabic: 'قسم الرواتب',
        WhatsAppNumber: '+971504445566',
        PhoneNumber: '+971504445566',
        Status: 'ACTIVE',
        DisplayOrder: 4,
        CreatedAt: nowDubai(),
      },
      {
        ContactID: 'CNT-1005',
        NameEnglish: 'Emergency Desk 24/7',
        NameArabic: 'طوارئ 24/7',
        DepartmentEnglish: 'Emergency Support',
        DepartmentArabic: 'دعم الطوارئ',
        WhatsAppNumber: '+971509998877',
        PhoneNumber: '+971509998877',
        Status: 'ACTIVE',
        DisplayOrder: 5,
        CreatedAt: nowDubai(),
      },
      {
        ContactID: 'CNT-1006',
        NameEnglish: 'FLEDX Admin Office',
        NameArabic: 'مكتب إدارة فليدكس',
        DepartmentEnglish: 'Admin Office',
        DepartmentArabic: 'مكتب الإدارة',
        WhatsAppNumber: '+971500000000',
        PhoneNumber: '+971500000000',
        Status: 'ACTIVE',
        DisplayOrder: 6,
        CreatedAt: nowDubai(),
      },
    ];
    dirty = true;
  }

  if (ensurePartsSchemaAndSeeds(db)) {
    dirty = true;
  }

  for (const r of db.Riders || []) {
    if (r.ProfilePhotoFileID === undefined) {
      r.ProfilePhotoFileID = '';
      dirty = true;
    }
    if (r.Email === undefined) {
      r.Email = '';
      dirty = true;
    }
  }
  for (const b of db.Bikes || []) {
    if (b.ParkingLocation === undefined) {
      b.ParkingLocation = '';
      dirty = true;
    }
  }

  // Ensure exact canonical projects list includes all 8 required options
  const canonicalProjects = ['NOON FOOD', 'KEETA', 'CAREEM', 'AMAZON', 'CAREFOUR', 'TALABAT', 'NOON MINUTES', 'LULU'];
  const existingProjNames = new Set((db.Projects || []).map((p) => String(p.ProjectName || '').toUpperCase()));
  for (const cp of canonicalProjects) {
    if (!existingProjNames.has(cp)) {
      db.Projects.push({ ProjectID: generateId('PRJ'), ProjectName: cp, IsActive: 'TRUE' });
      dirty = true;
    }
  }
  const canonicalPwaApps = [
    {
      AppID: 'rider',
      AppName: 'FLEDX Rider App',
      ShortName: 'FLEDX Rider',
      PackageName: 'com.fledx.rider.pwa',
      Version: '2.5.0',
      ReleaseDate: todayDubai(),
      ApkFileName: '',
      ApkFileSize: 'Web PWA',
      DownloadUrl: '/rider/',
      AppUrl: '/rider/',
      Description: 'Bilingual Rider App for mobile deliveries, live camera mulkiya, SOS with GPS location, and oil service.',
      ThemeColor: '#142B3C',
      Platform: 'Installable Web App (Android / iOS / Desktop)',
      TargetDevice: 'Android Mobile & iPhone (Bilingual AR/EN)',
      UpdatedAt: nowDubai(),
    },
    {
      AppID: 'mechanic',
      AppName: 'FLEDX Mechanic App',
      ShortName: 'FLEDX Mech',
      PackageName: 'com.fledx.mechanic.pwa',
      Version: '2.3.0',
      ReleaseDate: todayDubai(),
      ApkFileName: '',
      ApkFileSize: 'Web PWA',
      DownloadUrl: '/mechanic/',
      AppUrl: '/mechanic/',
      Description: 'Unified Mechanic App for Oil Change Services, Repair Jobs, Parts Catalogue, Attendance, Overtime & Invoices.',
      ThemeColor: '#1C1917',
      Platform: 'Installable Web App (Android / iOS / Desktop)',
      TargetDevice: 'Workshop & Oil Change Mechanics',
      UpdatedAt: nowDubai(),
    },
    {
      AppID: 'forms',
      AppName: 'FLEDX Fleet Forms App',
      ShortName: 'FLEDX Forms',
      PackageName: 'com.fledx.forms.pwa',
      Version: '1.9.0',
      ReleaseDate: todayDubai(),
      ApkFileName: '',
      ApkFileSize: 'Web PWA',
      DownloadUrl: '/forms/',
      AppUrl: '/forms/',
      Description: 'Operations Forms for Bike Handover, Receiving, Add Bike, Inspections & Rider Complaints.',
      ThemeColor: '#1E1B4B',
      Platform: 'Installable Web App (Android / iOS / Desktop)',
      TargetDevice: 'Mobile, Tablet & Desktop',
      UpdatedAt: nowDubai(),
    },
    {
      AppID: 'admin',
      AppName: 'FLEDX Admin Panel',
      ShortName: 'FLEDX Admin',
      PackageName: 'com.fledx.admin.pwa',
      Version: '3.3.0',
      ReleaseDate: todayDubai(),
      ApkFileName: '',
      ApkFileSize: 'Web PWA',
      DownloadUrl: '/admin/',
      WindowsExeFileName: '',
      WindowsExeFileSize: '',
      WindowsDownloadUrl: '',
      AppUrl: '/admin/',
      Description: 'Unified Fleet Operations Dashboard, Approvals, Emergency SOS Tracking, Google Sheets 2-way sync.',
      ThemeColor: '#102139',
      Platform: 'Installable Web App (Desktop & Mobile)',
      TargetDevice: 'Windows, Mac, Tablet & Mobile',
      UpdatedAt: nowDubai(),
    },
  ];

  if (!Array.isArray(db.App_Downloads) || db.App_Downloads.length === 0) {
    db.App_Downloads = canonicalPwaApps;
    dirty = true;
  } else {
    // Keep strictly the 4 official apps (Oil Change is inside Mechanic App)
    const beforeLen = db.App_Downloads.length;
    db.App_Downloads = db.App_Downloads.filter((a) => String(a.AppID || '').toLowerCase() !== 'oil-mechanic');
    if (db.App_Downloads.length !== beforeLen) dirty = true;

    for (const canonical of canonicalPwaApps) {
      if (!db.App_Downloads.some((a) => String(a.AppID || '').toLowerCase() === canonical.AppID)) {
        const adminIdx = db.App_Downloads.findIndex((a) => String(a.AppID || '').toLowerCase() === 'admin');
        if (adminIdx >= 0) {
          db.App_Downloads.splice(adminIdx, 0, canonical);
        } else {
          db.App_Downloads.push(canonical);
        }
        dirty = true;
      }
    }
    for (const item of db.App_Downloads) {
      const urlStr = String(item.DownloadUrl || '');
      const apkNameStr = String(item.ApkFileName || '');
      if (urlStr.includes('.apk') || urlStr.includes('/api/downloads/') || apkNameStr.endsWith('.apk') || item.WindowsDownloadUrl) {
        const match = canonicalPwaApps.find((c) => c.AppID === String(item.AppID || '').toLowerCase());
        if (match) {
          item.ApkFileName = '';
          item.ApkFileSize = 'Web PWA';
          item.DownloadUrl = match.AppUrl;
          item.AppUrl = match.AppUrl;
          item.Platform = match.Platform;
          item.WindowsExeFileName = '';
          item.WindowsExeFileSize = '';
          item.WindowsDownloadUrl = '';
          dirty = true;
        }
      }
    }
  }

  if (!Array.isArray(db.File_Registry)) {
    db.File_Registry = [];
    dirty = true;
  }
  const registeredFileIds = new Set(db.File_Registry.map((f) => String(f.File_ID || '')));
  for (const [fid, fmeta] of Object.entries(db.Files || {})) {
    const docMatch = (db.Documents || []).find((d) => String(d.DriveFileID || '') === fid);
    const oilMatch = (db.Oil_Change || []).find(
      (o) =>
        String(o.Invoice_Drive_File_ID || '') === fid ||
        (Array.isArray(o.Attachment_File_IDs) && (o.Attachment_File_IDs as unknown[]).map(String).includes(fid))
    );
    const realDriveId = String(fmeta.driveFileId || '').trim();
    const realUrl = buildAdminFileUrl(fid);
    const bikeId = String(docMatch?.BikeID || oilMatch?.Bike_ID || (fmeta.ownerType === 'BIKE' ? fmeta.ownerId : '') || '');
    const matchedBike = bikeId ? (db.Bikes || []).find((b) => String(b.BikeID || '').toUpperCase() === bikeId.toUpperCase()) : null;
    const riderId = String(docMatch?.RiderID || oilMatch?.Rider_ID || (fmeta.ownerType === 'RIDER' ? fmeta.ownerId : '') || '');
    const oilRecId = String(oilMatch?.Request_ID || oilMatch?.RequestID || '');
    const uploadedAt = String(fmeta.uploadedAt || docMatch?.UploadDate || nowDubai());
    if (!registeredFileIds.has(fid)) {
      db.File_Registry.push({
        File_ID: fid,
        File_Name: fmeta.fileName,
        Drive_File_ID: realDriveId,
        Drive_View_Link: realUrl,
        Drive_Download_Link: `/api/files/${fid}?download=1`,
        File_Type: String(docMatch?.DocumentType || fmeta.ownerType || 'OTHER_DOCUMENT'),
        Mime_Type: fmeta.mimeType || 'application/octet-stream',
        Related_Record_ID: String(docMatch?.DocumentID || oilRecId || fmeta.ownerId || ''),
        Related_Rider_ID: riderId,
        Related_Bike_ID: bikeId,
        Uploaded_By: String(docMatch?.ReviewedBy || 'SYSTEM'),
        Uploaded_At: uploadedAt,
        Document_Status: String(docMatch?.IsReplaced || '').toUpperCase() === 'TRUE' ? 'REPLACED' : 'ACTIVE',
        FILE_NAME: fmeta.fileName,
        FILE_TYPE: String(docMatch?.DocumentType || fmeta.mimeType || fmeta.ownerType || 'OTHER_DOCUMENT'),
        DRIVE_FILE_ID: realDriveId,
        FILE_URL: realUrl,
        UPLOAD_DATE: uploadedAt,
        BIKE_NUMBER: String(matchedBike?.RegistrationNumber || oilMatch?.Registration_Number || bikeId || ''),
        RIDER_ID: riderId,
        OIL_CHANGE_RECORD_ID: oilRecId,
        Upload_Status: realDriveId ? 'SYNCED' : String(fmeta.driveSyncStatus || 'PENDING_DRIVE_UPLOAD'),
        Upload_Error: String(fmeta.driveUploadError || ''),
      });
      registeredFileIds.add(fid);
      dirty = true;
    }
  }
  for (const reg of db.File_Registry) {
    const fid = String(reg.File_ID || '').trim();
    if (!fid) continue;
    if (String(reg.DRIVE_FILE_ID || '') === fid || String(reg.Drive_File_ID || '') === fid) {
      const fmeta = db.Files?.[fid];
      const cleanedDriveId = fmeta?.driveFileId ? String(fmeta.driveFileId).trim() : '';
      reg.DRIVE_FILE_ID = cleanedDriveId;
      reg.Drive_File_ID = cleanedDriveId;
      dirty = true;
    }
    if (!reg.FILE_URL || String(reg.FILE_URL).startsWith('/api/files/')) {
      reg.FILE_URL = buildAdminFileUrl(fid);
      dirty = true;
    }
    if (!reg.FILE_NAME && reg.File_Name) {
      reg.FILE_NAME = reg.File_Name;
      dirty = true;
    }
    if (!reg.UPLOAD_DATE && reg.Uploaded_At) {
      reg.UPLOAD_DATE = reg.Uploaded_At;
      dirty = true;
    }
    if (reg.RIDER_ID === undefined && reg.Related_Rider_ID !== undefined) {
      reg.RIDER_ID = reg.Related_Rider_ID;
      dirty = true;
    }
    if (!reg.Upload_Status) {
      reg.Upload_Status = reg.DRIVE_FILE_ID ? 'SYNCED' : 'PENDING_DRIVE_UPLOAD';
      dirty = true;
    }
  }

  if (dirty) {
    saveDb(db);
  }
  return db;
}

function saveDb(db: FledxDatabase) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

export function getDatabaseSnapshot(): FledxDatabase {
  return loadDb();
}

function parseSheetTable(rows: Array<Array<unknown>> | undefined): Array<Record<string, string>> {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h || '').trim());
  const out: Array<Record<string, string>> = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r.every((c) => String(c ?? '').trim() === '')) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) {
        obj[headers[c]] = String(r[c] ?? '').trim();
      }
    }
    out.push(obj);
  }
  return out;
}

function shouldApplySheetStatus(
  tab: string,
  recordId: string,
  sheetStatus: string,
  curStatus: string,
  allowed: string[]
): boolean {
  if (!sheetStatus || !allowed.includes(sheetStatus) || sheetStatus === curStatus) {
    return false;
  }
  const lastSynced = getLastSyncedSheetStatus(tab, recordId);
  // If Google Sheet still holds the previously synced value while local DB has moved on (e.g. Admin clicked Approve locally),
  // NEVER revert local Admin decision back to stale PENDING/OPEN.
  if (lastSynced && sheetStatus === lastSynced && curStatus !== lastSynced) {
    return false;
  }
  // Extra guard when cache hasn't warmed yet: never revert a processed local decision back to PENDING
  if (!lastSynced && (sheetStatus === 'PENDING' || sheetStatus === 'OPEN') && curStatus && curStatus !== 'PENDING' && curStatus !== 'OPEN') {
    return false;
  }
  return true;
}

export function mergeSheetApprovalsIntoDb(snapshot: Record<string, Array<Array<unknown>>>): {
  updatedCount: number;
  changes: string[];
} {
  if (!snapshot || typeof snapshot !== 'object') {
    return { updatedCount: 0, changes: [] };
  }
  const db = loadDb();
  const changes: string[] = [];
  const now = nowDubai();

  // 1. Riders imports, approvals & profile edits from Sheet
  for (const row of parseSheetTable(snapshot.Riders)) {
    const rid = String(row.RiderID || '').trim().toUpperCase();
    if (!rid) continue;
    const target = db.Riders.find((r) => String(r.RiderID).toUpperCase() === rid);
    if (!target) {
      const sheetPinHash = String(row.PINHash || '').trim();
      db.Riders.push({
        RiderID: rid,
        FullName: row.FullName || rid,
        Mobile: row.Mobile || '',
        Email: row.Email || '',
        Project: row.Project || 'NOON FOOD',
        BikeBrand: row.BikeBrand || 'Honda 150',
        BikeOwner: row.BikeOwner || 'FLEDX Delivery Service',
        WorkLocation: row.WorkLocation || 'ABU DHABI',
        ProfilePhotoFileID: row.ProfilePhotoFileID || '',
        PINHash: sheetPinHash && sheetPinHash.includes('$') ? sheetPinHash : hashSecret('1234'),
        Status: String(row.Status || 'PENDING').trim().toUpperCase(),
        RegistrationDate: row.RegistrationDate || row.CreatedAt || now,
        ApprovedBy: row.ApprovedBy || '',
        ApprovalDate: row.ApprovalDate || '',
        RejectionReason: row.RejectionReason || '',
        LastLogin: row.LastLogin || '',
        CreatedAt: row.CreatedAt || now,
        UpdatedAt: row.UpdatedAt || now,
        Is_Deleted: String(row.Is_Deleted || 'FALSE').toUpperCase(),
      });
      changes.push(`Rider ${rid} imported from Sheet`);
      continue;
    }

    const sheetStatus = String(row.Status || '').trim().toUpperCase();
    const curStatus = String(target.Status || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Riders', rid, sheetStatus, curStatus, ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'])) {
      target.Status = sheetStatus;
      target.UpdatedAt = now;
      if (sheetStatus === 'APPROVED') {
        target.ApprovedBy = row.ApprovedBy || 'Google Sheet';
        target.ApprovalDate = row.ApprovalDate || now;
        target.RejectionReason = '';
        addNotification(db, String(target.RiderID), 'Registration Approved', 'Your FLEDX Rider account has been approved! You can now log in.', 'REGISTRATION_APPROVED');
      } else if (sheetStatus === 'REJECTED') {
        target.RejectionReason = row.RejectionReason || 'Rejected via Google Sheet';
        addNotification(db, String(target.RiderID), 'Registration Rejected', `Reason: ${target.RejectionReason}`, 'REGISTRATION_REJECTED');
      }
      changes.push(`Rider ${rid}: ${curStatus} -> ${sheetStatus}`);
    }
    for (const col of ['FullName', 'Mobile', 'Email', 'Project', 'BikeBrand', 'BikeOwner', 'WorkLocation']) {
      if (row[col] !== undefined && row[col] !== '' && row[col] !== String(target[col] ?? '')) {
        target[col] = row[col];
        target.UpdatedAt = now;
        changes.push(`Rider ${rid} ${col} updated`);
      }
    }
  }

  // 1b. Bikes & Live_Assigned_Bikes & Handover & Receiving imports from Sheet
  for (const row of parseSheetTable(snapshot.Bikes)) {
    const bid = String(row.BikeID || '').trim().toUpperCase();
    if (!bid) continue;
    const target = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === bid);
    if (!target) {
      db.Bikes.push({
        BikeID: bid,
        BikeBrand: row.BikeBrand || 'Honda 150',
        BikeModel: row.BikeModel || '',
        RegistrationNumber: row.RegistrationNumber || '',
        ChassisNumber: row.ChassisNumber || '',
        EngineNumber: row.EngineNumber || '',
        CurrentKM: Number(row.CurrentKM || 0),
        BikeStatus: String(row.BikeStatus || 'AVAILABLE').trim().toUpperCase(),
        BikeOwner: row.BikeOwner || 'FLEDX Delivery Service',
        WorkLocation: row.WorkLocation || 'ABU DHABI',
        ParkingLocation: row.ParkingLocation || '',
        MulkiyaFileID: row.MulkiyaFileID || row.Mulkiya_Drive_File_ID || '',
        MulkiyaExpiry: row.MulkiyaExpiry || row.Mulkiya_Expiry_Date || '',
        CreatedAt: row.CreatedAt || now,
        UpdatedAt: row.UpdatedAt || row.Last_Updated_At || now,
        Is_Deleted: String(row.Is_Deleted || 'FALSE').toUpperCase(),
      });
      changes.push(`Bike ${bid} imported from Sheet`);
    }
  }

  for (const row of parseSheetTable(snapshot.Live_Assigned_Bikes)) {
    const aid = String(row.AssignmentID || '').trim();
    if (!aid) continue;
    const exists = db.Live_Assigned_Bikes.some((a) => String(a.AssignmentID || '') === aid);
    if (!exists) {
      db.Live_Assigned_Bikes.push({
        AssignmentID: aid,
        RiderID: String(row.RiderID || '').trim().toUpperCase(),
        RiderName: row.RiderName || '',
        BikeID: String(row.BikeID || '').trim().toUpperCase(),
        BikeBrand: row.BikeBrand || '',
        RegistrationNumber: row.RegistrationNumber || '',
        WorkLocation: row.WorkLocation || '',
        AssignedDate: row.AssignedDate || '',
        AssignmentStatus: String(row.AssignmentStatus || 'ACTIVE').trim().toUpperCase(),
        UpdatedAt: row.UpdatedAt || now,
      });
      changes.push(`Assignment ${aid} imported from Sheet`);
    }
  }

  for (const row of parseSheetTable(snapshot.Handover)) {
    const hid = String(row.HandoverID || '').trim();
    if (!hid) continue;
    if (!db.Handover.some((h) => String(h.HandoverID || '') === hid)) {
      db.Handover.push({ ...row, HandoverID: hid });
      changes.push(`Handover ${hid} imported from Sheet`);
    }
  }

  for (const row of parseSheetTable(snapshot.Receiving)) {
    const rcvId = String(row.ReceivingID || '').trim();
    if (!rcvId) continue;
    if (!db.Receiving.some((r) => String(r.ReceivingID || '') === rcvId)) {
      db.Receiving.push({ ...row, ReceivingID: rcvId, PenaltyAmount: Number(row.PenaltyAmount || 0) });
      changes.push(`Receiving ${rcvId} imported from Sheet`);
    }
  }

  // 2. Mechanics imports, approvals & manual edits from Sheet
  for (const row of parseSheetTable(snapshot.Mechanics)) {
    const mid = String(row.MechanicID || '').trim().toUpperCase();
    if (!mid) continue;
    const target = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === mid);
    if (!target) {
      if (!Array.isArray(db.Mechanics)) db.Mechanics = [];
      const sheetStatus = String(row.Status || 'PENDING').trim().toUpperCase();
      db.Mechanics.push({
        MechanicID: mid,
        FullName: row.FullName || mid,
        Mobile: row.Mobile || '',
        Email: row.Email || '',
        Workshop: row.Workshop || 'Main Workshop',
        Specialization: row.Specialization || 'General Repair',
        Role: String(row.Role || 'WORKSHOP_MECHANIC').trim().toUpperCase(),
        Status: sheetStatus,
        IsActive: String(row.IsActive || (sheetStatus === 'APPROVED' ? 'TRUE' : 'FALSE')).toUpperCase(),
        PasswordHash: row.PasswordHash && row.PasswordHash.includes('$') ? row.PasswordHash : hashSecret('1234'),
        CreatedAt: row.CreatedAt || now,
        UpdatedAt: row.UpdatedAt || now,
      });
      changes.push(`Mechanic ${mid} imported from Sheet`);
      continue;
    }
    const sheetStatus = String(row.Status || '').trim().toUpperCase();
    const curStatus = String(target.Status || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Mechanics', mid, sheetStatus, curStatus, ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'INACTIVE'])) {
      target.Status = sheetStatus;
      target.IsActive = sheetStatus === 'APPROVED' ? 'TRUE' : 'FALSE';
      target.UpdatedAt = now;
      if (sheetStatus === 'APPROVED') {
        addNotification(db, mid, 'Mechanic Account Approved', 'Your FLEDX Mechanic account was approved via Google Sheet.', 'MECHANIC_APPROVED');
      }
      changes.push(`Mechanic ${mid}: ${curStatus} -> ${sheetStatus}`);
    }
    for (const col of ['FullName', 'Mobile', 'Email', 'Workshop', 'Specialization', 'Role', 'IsActive']) {
      if (row[col] !== undefined && row[col] !== '' && row[col] !== String(target[col] ?? '')) {
        target[col] = row[col];
        target.UpdatedAt = now;
        changes.push(`Mechanic ${mid} ${col} updated`);
      }
    }
  }

  // 3. Oil_Change full two-way sync (manual rows inserted in Sheet + status & manual field edits)
  for (const row of parseSheetTable(snapshot.Oil_Change)) {
    const reqId = String(row.Request_ID || row.RequestID || row.OIL_CHANGE_RECORD_ID || '').trim();
    const sheetRiderId = String(row.Rider_ID || row.RIDER_ID || '').trim().toUpperCase();
    const sheetBikeRef = String(row.Bike_ID || '').trim().toUpperCase();
    const sheetPlateRef = normalizePlate(row.Registration_Number || row.BIKE_NUMBER || '');
    const matchedBike = db.Bikes.find(
      (b) =>
        (sheetBikeRef && String(b.BikeID || '').toUpperCase() === sheetBikeRef) ||
        (sheetPlateRef && normalizePlate(b.RegistrationNumber) === sheetPlateRef)
    );
    const resolvedBikeId = String(matchedBike?.BikeID || sheetBikeRef || '').toUpperCase();
    const resolvedPlate = String(matchedBike?.RegistrationNumber || row.Registration_Number || row.BIKE_NUMBER || '');

    if (!reqId) continue;
    const target = db.Oil_Change.find((o) => String(o.Request_ID || o.RequestID || '').trim() === reqId);
    if (!target) {
      if (!sheetRiderId && !resolvedBikeId) continue;
      const matchedRider = db.Riders.find((r) => String(r.RiderID || '').toUpperCase() === sheetRiderId);
      const validStatuses = [
        'PENDING_ADMIN_APPROVAL',
        'REJECTED',
        'APPROVED_WAITING_MECHANIC',
        'MECHANIC_ACCEPTED',
        'SERVICE_IN_PROGRESS',
        'COMPLETED_PENDING_ADMIN_VERIFICATION',
        'COMPLETED',
        'RETURNED_FOR_CORRECTION',
      ];
      const rawStatus = String(row.Workflow_Status || row.RequestStatus || 'PENDING_ADMIN_APPROVAL').trim().toUpperCase();
      const wfStatus = validStatuses.includes(rawStatus) ? rawStatus : 'PENDING_ADMIN_APPROVAL';
      const submittedKm = Number(row.Submitted_Current_KM || 0) || 0;
      const lastApprovedKm = Number(row.Last_Approved_Service_KM || 0) || 0;
      const actualKm = Number(row.Actual_Service_KM || 0) || '';
      const sheetDriveId = String(row.DRIVE_FILE_ID || '').trim();
      const sheetFileId = String(row.Invoice_Drive_File_ID || '').trim();
      const attachedIds: string[] = [];
      if (sheetFileId && !sheetFileId.startsWith('FILE-')) {
        // leave only real registered IDs below
      }
      if (sheetFileId && (db.Files?.[sheetFileId] || db.File_Registry?.some((f) => f.File_ID === sheetFileId))) {
        attachedIds.push(sheetFileId);
      }

      db.Oil_Change.push({
        Request_ID: reqId,
        RequestID: reqId,
        Rider_ID: sheetRiderId || 'MANUAL',
        RiderID: sheetRiderId || 'MANUAL',
        Rider_Name: String(row.Rider_Name || matchedRider?.FullName || sheetRiderId || ''),
        RiderName: String(row.Rider_Name || matchedRider?.FullName || sheetRiderId || ''),
        Bike_ID: resolvedBikeId,
        BikeID: resolvedBikeId,
        Registration_Number: resolvedPlate,
        RegistrationNumber: resolvedPlate,
        BIKE_NUMBER: resolvedPlate || resolvedBikeId,
        RIDER_ID: sheetRiderId || 'MANUAL',
        OIL_CHANGE_RECORD_ID: reqId,
        Submitted_Current_KM: submittedKm,
        SubmittedKM: submittedKm,
        Last_Approved_Service_KM: lastApprovedKm,
        PreviousServiceKM: lastApprovedKm,
        KM_Difference: Number(row.KM_Difference || Math.max(0, submittedKm - lastApprovedKm)) || 0,
        Request_Date: row.Request_Date || now.slice(0, 10),
        Request_Time: row.Request_Time || now.slice(11, 19),
        RequestDate: `${row.Request_Date || now.slice(0, 10)} ${row.Request_Time || '09:00:00'}`,
        Admin_Status: row.Admin_Status || (wfStatus === 'PENDING_ADMIN_APPROVAL' ? 'PENDING' : 'APPROVED'),
        Admin_ID: row.Admin_ID || (wfStatus === 'PENDING_ADMIN_APPROVAL' ? '' : 'Google Sheet'),
        Admin_Approval_Date: row.Admin_Approval_Date || '',
        Rejection_Reason: row.Rejection_Reason || '',
        Mechanic_ID: String(row.Mechanic_ID || '').trim().toUpperCase(),
        Mechanic_Name: row.Mechanic_Name || '',
        Mechanic_Assigned_Date: row.Mechanic_Assigned_Date || '',
        Service_Start_Time: row.Service_Start_Time || '',
        Actual_Service_KM: actualKm,
        Service_Completion_Date: row.Service_Completion_Date || '',
        Oil_Type: row.Oil_Type || '',
        Oil_Quantity: row.Oil_Quantity || '',
        Service_Remarks: row.Service_Remarks || '',
        Invoice_Drive_File_ID: sheetFileId,
        InvoiceDriveFileID: sheetFileId,
        Attachment_File_IDs: attachedIds,
        FILE_NAME: row.FILE_NAME || '',
        FILE_TYPE: row.FILE_TYPE || '',
        DRIVE_FILE_ID: sheetDriveId,
        FILE_URL: row.FILE_URL || (sheetFileId ? buildAdminFileUrl(sheetFileId) : ''),
        UPLOAD_DATE: row.UPLOAD_DATE || '',
        Final_Admin_Status: row.Final_Admin_Status || (wfStatus === 'COMPLETED' ? 'APPROVED' : 'PENDING'),
        Final_Admin_ID: row.Final_Admin_ID || '',
        Final_Approval_Date: row.Final_Approval_Date || '',
        Final_Rejection_Reason: row.Final_Rejection_Reason || '',
        Invoice_Number: row.Invoice_Number || '',
        InvoiceNumber: row.Invoice_Number || '',
        Invoice_ID: row.Invoice_ID || '',
        Parts_Total_AED: roundAed(row.Parts_Total_AED || 0),
        Labour_Charge_AED: roundAed(row.Labour_Charge_AED || 0),
        Additional_Charges_AED: roundAed(row.Additional_Charges_AED || 0),
        Discount_AED: roundAed(row.Discount_AED || 0),
        Grand_Total_AED: roundAed(row.Grand_Total_AED || 0),
        Workflow_Status: wfStatus,
        RequestStatus: wfStatus,
        Updated_At: row.Updated_At || now,
        CreatedAt: now,
      });

      if (wfStatus === 'COMPLETED' && matchedBike) {
        const verifiedKm = Number(actualKm || submittedKm || 0);
        if (verifiedKm > Number(matchedBike.CurrentKM || 0)) {
          matchedBike.CurrentKM = verifiedKm;
          matchedBike.UpdatedAt = now;
        }
      }
      changes.push(`Oil_Change ${reqId} imported from Sheet`);
      continue;
    }

    const sheetStatus = String(row.Workflow_Status || row.RequestStatus || '').trim().toUpperCase();
    const curStatus = String(target.Workflow_Status || target.RequestStatus || '').trim().toUpperCase();
    if (
      shouldApplySheetStatus('Oil_Change', reqId, sheetStatus, curStatus, [
        'PENDING_ADMIN_APPROVAL',
        'REJECTED',
        'APPROVED_WAITING_MECHANIC',
        'MECHANIC_ACCEPTED',
        'SERVICE_IN_PROGRESS',
        'COMPLETED_PENDING_ADMIN_VERIFICATION',
        'COMPLETED',
        'RETURNED_FOR_CORRECTION',
      ])
    ) {
      target.Workflow_Status = sheetStatus;
      target.RequestStatus = sheetStatus;
      if (row.Admin_Status) target.Admin_Status = row.Admin_Status;
      if (row.Admin_ID) target.Admin_ID = row.Admin_ID;
      if (row.Admin_Approval_Date) target.Admin_Approval_Date = row.Admin_Approval_Date;
      if (row.Rejection_Reason) target.Rejection_Reason = row.Rejection_Reason;
      if (row.Mechanic_ID) target.Mechanic_ID = row.Mechanic_ID;
      if (row.Mechanic_Assigned_Date) target.Mechanic_Assigned_Date = row.Mechanic_Assigned_Date;
      if (row.Service_Start_Time) target.Service_Start_Time = row.Service_Start_Time;
      if (row.Actual_Service_KM) target.Actual_Service_KM = Number(row.Actual_Service_KM) || 0;
      if (row.Service_Completion_Date) target.Service_Completion_Date = row.Service_Completion_Date;
      if (row.Oil_Type) target.Oil_Type = row.Oil_Type;
      if (row.Oil_Quantity) target.Oil_Quantity = row.Oil_Quantity;
      if (row.Service_Remarks) target.Service_Remarks = row.Service_Remarks;
      if (row.Final_Admin_Status) target.Final_Admin_Status = row.Final_Admin_Status;
      if (row.Final_Admin_ID) target.Final_Admin_ID = row.Final_Admin_ID;
      if (row.Final_Approval_Date) target.Final_Approval_Date = row.Final_Approval_Date;
      if (row.Final_Rejection_Reason) target.Final_Rejection_Reason = row.Final_Rejection_Reason;
      target.Updated_At = row.Updated_At || now;
      if (sheetStatus === 'COMPLETED') {
        const verifiedKm = Number(target.Actual_Service_KM || target.Submitted_Current_KM || 0);
        const bike = db.Bikes.find((b) => String(b.BikeID) === String(target.Bike_ID || target.BikeID));
        if (bike && verifiedKm > Number(bike.CurrentKM || 0)) {
          bike.CurrentKM = verifiedKm;
          bike.UpdatedAt = now;
        }
      }
      addNotification(
        db,
        String(target.Rider_ID || target.RiderID),
        'Oil Change Update',
        `Your oil change request (${reqId}) status updated to ${sheetStatus.replace(/_/g, ' ')}.`,
        `OIL_${sheetStatus}`
      );
      changes.push(`Oil_Change ${reqId}: ${curStatus} -> ${sheetStatus}`);
    }

    // Merge manual non-empty Sheet edits onto existing Oil_Change rows safely
    for (const col of ['Oil_Type', 'Oil_Quantity', 'Service_Remarks', 'Service_Completion_Date', 'Mechanic_ID', 'Rejection_Reason']) {
      if (row[col] !== undefined && row[col] !== '' && row[col] !== String(target[col] ?? '')) {
        if (col === 'Mechanic_ID') {
          target.Mechanic_ID = row[col].toUpperCase();
        } else {
          target[col] = row[col];
        }
        target.Updated_At = now;
        changes.push(`Oil_Change ${reqId} ${col} updated from Sheet`);
      }
    }
    if (row.Actual_Service_KM !== undefined && row.Actual_Service_KM !== '') {
      const sheetActualKm = Number(row.Actual_Service_KM);
      if (Number.isFinite(sheetActualKm) && sheetActualKm > 0 && sheetActualKm !== Number(target.Actual_Service_KM || 0)) {
        target.Actual_Service_KM = sheetActualKm;
        target.Updated_At = now;
        changes.push(`Oil_Change ${reqId} Actual_Service_KM updated from Sheet`);
      }
    }
    if (row.DRIVE_FILE_ID && !String(row.DRIVE_FILE_ID).startsWith('FILE-') && !target.DRIVE_FILE_ID) {
      target.DRIVE_FILE_ID = row.DRIVE_FILE_ID;
      target.Updated_At = now;
      changes.push(`Oil_Change ${reqId} DRIVE_FILE_ID synced from Sheet`);
    }
  }

  // 3b. Oil_Change_Invoices & Oil_Change_Parts & Oil_Baseline_KM & Drive_Files two-way sync
  for (const row of parseSheetTable(snapshot.Oil_Change_Invoices)) {
    const invId = String(row.Invoice_ID || '').trim();
    const reqId = String(row.Request_ID || '').trim();
    if (!invId || !reqId) continue;
    if (!Array.isArray(db.Oil_Change_Invoices)) db.Oil_Change_Invoices = [];
    const target = db.Oil_Change_Invoices.find((inv) => String(inv.Invoice_ID) === invId);
    if (!target) {
      db.Oil_Change_Invoices.push({
        ...row,
        Invoice_ID: invId,
        Request_ID: reqId,
        Actual_Service_KM: Number(row.Actual_Service_KM || 0),
        Parts_Total_AED: roundAed(row.Parts_Total_AED || 0),
        Labour_Charge_AED: roundAed(row.Labour_Charge_AED || 0),
        Additional_Charges_AED: roundAed(row.Additional_Charges_AED || 0),
        Discount_AED: roundAed(row.Discount_AED || 0),
        Grand_Total_AED: roundAed(row.Grand_Total_AED || 0),
        Created_At: row.Created_At || now,
        Updated_At: row.Updated_At || now,
      });
      changes.push(`Oil_Change_Invoice ${invId} imported from Sheet`);
    } else if (row.Remarks && row.Remarks !== String(target.Remarks || '')) {
      target.Remarks = row.Remarks;
      target.Updated_At = now;
      changes.push(`Oil_Change_Invoice ${invId} Remarks updated`);
    }
  }

  for (const row of parseSheetTable(snapshot.Oil_Change_Parts)) {
    const pid = String(row.Part_ID || '').trim();
    if (!pid || !row.Part_Name) continue;
    if (!Array.isArray(db.Oil_Change_Parts)) db.Oil_Change_Parts = [];
    const target = db.Oil_Change_Parts.find((p) => String(p.Part_ID) === pid);
    if (!target) {
      db.Oil_Change_Parts.push({
        Part_ID: pid,
        Part_Name: row.Part_Name,
        Part_Code: row.Part_Code || '',
        Category: row.Category || 'General',
        Bike_Brand: row.Bike_Brand || 'All Bikes',
        Description: row.Description || '',
        Unit_Price_AED: roundAed(row.Unit_Price_AED || 0),
        Active_Status: String(row.Active_Status || 'ACTIVE').toUpperCase(),
        Created_By: row.Created_By || 'Google Sheet',
        Created_At: row.Created_At || now,
        Updated_By: row.Updated_By || 'Google Sheet',
        Updated_At: row.Updated_At || now,
        Is_Deleted: String(row.Is_Deleted || 'FALSE').toUpperCase(),
      });
      changes.push(`Part ${pid} (${row.Part_Name}) imported from Sheet`);
    }
  }

  for (const row of parseSheetTable(snapshot.Oil_Baseline_KM)) {
    const baseId = String(row.BaselineID || '').trim();
    if (!baseId || (!row.BikeID && !row.RegistrationNumber)) continue;
    if (!Array.isArray(db.Oil_Baseline_KM)) db.Oil_Baseline_KM = [];
    if (!db.Oil_Baseline_KM.some((b) => String(b.BaselineID || '') === baseId)) {
      db.Oil_Baseline_KM.push({
        BaselineID: baseId,
        BikeID: String(row.BikeID || '').toUpperCase(),
        RegistrationNumber: row.RegistrationNumber || '',
        OldKM: Number(row.OldKM || 0),
        ServiceDate: row.ServiceDate || todayDubai(),
        Notes: row.Notes || 'Added via Google Sheet',
        AddedBy: row.AddedBy || 'Google Sheet',
        CreatedAt: row.CreatedAt || now,
      });
      changes.push(`Oil_Baseline_KM ${baseId} imported from Sheet`);
    }
  }

  for (const row of parseSheetTable(snapshot.Drive_Files)) {
    const fid = String(row.File_ID || '').trim();
    const sheetDriveId = String(row.DRIVE_FILE_ID || row.Drive_File_ID || '').trim();
    if (!fid) continue;
    if (!Array.isArray(db.File_Registry)) db.File_Registry = [];
    const target = db.File_Registry.find((f) => String(f.File_ID || '') === fid);
    if (target) {
      if (sheetDriveId && !sheetDriveId.startsWith('FILE-') && sheetDriveId !== String(target.DRIVE_FILE_ID || '')) {
        target.DRIVE_FILE_ID = sheetDriveId;
        target.Drive_File_ID = sheetDriveId;
        target.Upload_Status = 'SYNCED';
        target.Upload_Error = '';
        if (db.Files?.[fid]) {
          db.Files[fid].driveFileId = sheetDriveId;
          db.Files[fid].driveSyncStatus = 'SYNCED';
          db.Files[fid].driveUploadError = '';
        }
        changes.push(`Drive_Files ${fid} linked Drive ID ${sheetDriveId}`);
      }
    } else if (sheetDriveId && !sheetDriveId.startsWith('FILE-')) {
      db.File_Registry.push({
        File_ID: fid,
        File_Name: row.FILE_NAME || row.File_Name || fid,
        Drive_File_ID: sheetDriveId,
        Drive_View_Link: row.FILE_URL || row.Drive_View_Link || buildAdminFileUrl(fid),
        Drive_Download_Link: `/api/files/${fid}?download=1`,
        File_Type: row.FILE_TYPE || row.File_Type || 'OTHER_DOCUMENT',
        Related_Record_ID: row.OIL_CHANGE_RECORD_ID || row.Related_Record_ID || '',
        Related_Rider_ID: row.RIDER_ID || row.Related_Rider_ID || '',
        Related_Bike_ID: row.Related_Bike_ID || '',
        Uploaded_By: row.Uploaded_By || 'Google Sheet',
        Uploaded_At: row.UPLOAD_DATE || row.Uploaded_At || now,
        Document_Status: row.Document_Status || 'ACTIVE',
        FILE_NAME: row.FILE_NAME || row.File_Name || fid,
        FILE_TYPE: row.FILE_TYPE || row.File_Type || 'OTHER_DOCUMENT',
        DRIVE_FILE_ID: sheetDriveId,
        FILE_URL: row.FILE_URL || row.Drive_View_Link || buildAdminFileUrl(fid),
        UPLOAD_DATE: row.UPLOAD_DATE || row.Uploaded_At || now,
        BIKE_NUMBER: row.BIKE_NUMBER || row.Related_Bike_ID || '',
        RIDER_ID: row.RIDER_ID || row.Related_Rider_ID || '',
        OIL_CHANGE_RECORD_ID: row.OIL_CHANGE_RECORD_ID || row.Related_Record_ID || '',
        Upload_Status: row.Upload_Status || 'SYNCED',
        Upload_Error: row.Upload_Error || '',
      });
      changes.push(`Drive_Files ${fid} imported from Sheet`);
    }
  }

  // 4. Documents review approvals from Sheet
  for (const row of parseSheetTable(snapshot.Documents)) {
    const docId = String(row.DocumentID || '').trim();
    if (!docId) continue;
    const target = db.Documents.find((d) => String(d.DocumentID) === docId);
    if (!target) continue;
    const sheetStatus = String(row.ReviewStatus || '').trim().toUpperCase();
    const curStatus = String(target.ReviewStatus || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Documents', docId, sheetStatus, curStatus, ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'])) {
      target.ReviewStatus = sheetStatus;
      target.AdminRemarks = row.AdminRemarks || target.AdminRemarks || '';
      target.ReviewedBy = row.ReviewedBy || 'Google Sheet';
      target.ReviewedAt = row.ReviewedAt || now;
      addNotification(
        db,
        String(target.RiderID),
        `Document ${sheetStatus}`,
        `Your ${target.DocumentType} was marked ${sheetStatus}.`,
        `DOCUMENT_${sheetStatus}`
      );
      changes.push(`Document ${docId}: ${curStatus} -> ${sheetStatus}`);
    }
  }

  // 5. Requests approvals from Sheet
  for (const row of parseSheetTable(snapshot.Requests)) {
    const reqId = String(row.RequestID || '').trim();
    if (!reqId) continue;
    const target = db.Requests.find((r) => String(r.RequestID) === reqId);
    if (!target) continue;
    const sheetStatus = String(row.Status || '').trim().toUpperCase();
    const curStatus = String(target.Status || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Requests', reqId, sheetStatus, curStatus, ['PENDING', 'APPROVED', 'COMPLETED', 'REJECTED'])) {
      target.Status = sheetStatus;
      target.AdminRemarks = row.AdminRemarks || target.AdminRemarks || '';
      target.UpdatedAt = now;
      addNotification(
        db,
        String(target.RiderID),
        `Request ${sheetStatus}`,
        `Your ${target.RequestType} request is now ${sheetStatus}.`,
        'REQUEST_UPDATE'
      );
      changes.push(`Request ${reqId}: ${curStatus} -> ${sheetStatus}`);
    }
  }

  // 6. Penalty_Records imports, approvals & payment tracking from Sheet
  for (const row of parseSheetTable(snapshot.Penalty_Records)) {
    const penId = String(row.PenaltyID || '').trim();
    if (!penId) continue;
    const target = db.Penalty_Records.find((p) => String(p.PenaltyID) === penId);
    if (!target) {
      db.Penalty_Records.push(
        normalizePenaltyRecord({
          ...row,
          PenaltyID: penId,
          ProposedAmount: Number(row.ProposedAmount || row.FinalAmount || 0),
          FinalAmount: Number(row.FinalAmount || row.ProposedAmount || 0),
          PaidAmount: Number(row.PaidAmount || 0),
          OutstandingBalance: Number(row.OutstandingBalance || 0),
          CreatedAt: row.CreatedAt || now,
          UpdatedAt: row.UpdatedAt || now,
          Is_Deleted: String(row.Is_Deleted || 'FALSE').toUpperCase(),
        })
      );
      changes.push(`Penalty ${penId} imported from Sheet`);
      continue;
    }
    const sheetStatus = String(row.ApprovalStatus || '').trim().toUpperCase();
    const curStatus = String(target.ApprovalStatus || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Penalty_Records', penId, sheetStatus, curStatus, ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'])) {
      target.ApprovalStatus = sheetStatus;
      if (row.FinalAmount) target.FinalAmount = roundAed(row.FinalAmount) || roundAed(target.FinalAmount || 0);
      if (row.RejectionReason) target.RejectionReason = String(row.RejectionReason);
      target.AdminRemarks = row.AdminRemarks || target.AdminRemarks || '';
      target.ReviewedBy = row.ReviewedBy || 'Google Sheet';
      target.ReviewedAt = row.ReviewedAt || now;
      target.UpdatedAt = now;
      if (sheetStatus === 'APPROVED') {
        const finalAmt = roundAed(target.FinalAmount || target.ProposedAmount);
        const paidAmt = roundAed(row.PaidAmount ?? target.PaidAmount ?? 0);
        target.PaidAmount = Math.min(finalAmt, Math.max(0, paidAmt));
        target.OutstandingBalance = roundAed(Math.max(0, finalAmt - Number(target.PaidAmount)));
        target.PaymentStatus = Number(target.PaidAmount) >= finalAmt && finalAmt > 0 ? 'PAID' : Number(target.PaidAmount) > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
        if (target.RiderID) {
          addNotification(
            db,
            String(target.RiderID),
            'Penalty Approved',
            `Penalty ${penId} of ${finalAmt} AED (${target.Reason}) was approved.`,
            'PENALTY_APPROVED'
          );
        }
      } else if (sheetStatus === 'REJECTED') {
        target.PaidAmount = 0;
        target.OutstandingBalance = 0;
        target.PaymentStatus = 'N/A';
        if (target.RiderID) {
          addNotification(
            db,
            String(target.RiderID),
            'Penalty Rejected',
            `Penalty ${penId} (${target.Reason}) was rejected${target.RejectionReason ? `: ${target.RejectionReason}` : '.'}`,
            'PENALTY_REJECTED'
          );
        }
      } else if (sheetStatus === 'CANCELLED') {
        target.PaidAmount = 0;
        target.OutstandingBalance = 0;
        target.PaymentStatus = 'CANCELLED';
        if (target.RiderID) {
          addNotification(
            db,
            String(target.RiderID),
            'Penalty Cancelled',
            `Penalty ${penId} (${target.Reason}) was cancelled.`,
            'PENALTY_CANCELLED'
          );
        }
      }
      changes.push(`Penalty ${penId}: ${curStatus} -> ${sheetStatus}`);
    }
  }

  // 7. Mechanic_Overtime approvals from Sheet
  for (const row of parseSheetTable(snapshot.Mechanic_Overtime)) {
    const otId = String(row.OvertimeID || '').trim();
    if (!otId) continue;
    const target = (db.Mechanic_Overtime || []).find((o) => String(o.OvertimeID) === otId);
    if (!target) continue;
    const sheetStatus = String(row.ApprovalStatus || '').trim().toUpperCase();
    const curStatus = String(target.ApprovalStatus || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Mechanic_Overtime', otId, sheetStatus, curStatus, ['PENDING', 'APPROVED', 'REJECTED'])) {
      target.ApprovalStatus = sheetStatus;
      target.AdminRemarks = row.AdminRemarks || target.AdminRemarks || '';
      target.ApprovedBy = row.ApprovedBy || 'Google Sheet';
      target.ApprovedAt = row.ApprovedAt || now;
      addNotification(
        db,
        String(target.MechanicID).toUpperCase(),
        `Overtime ${sheetStatus}`,
        `Your overtime request (${target.TotalHours}h on ${target.Date}) was ${sheetStatus.toLowerCase()} via Google Sheet.`,
        `OVERTIME_${sheetStatus}`
      );
      changes.push(`Overtime ${otId}: ${curStatus} -> ${sheetStatus}`);
    }
  }

  // 8. Emergency_Alerts resolution from Sheet
  for (const row of parseSheetTable(snapshot.Emergency_Alerts)) {
    const alertId = String(row.AlertID || '').trim();
    if (!alertId) continue;
    const target = (db.Emergency_Alerts || []).find((a) => String(a.AlertID) === alertId);
    if (!target) continue;
    const sheetStatus = String(row.Status || '').trim().toUpperCase();
    const curStatus = String(target.Status || '').trim().toUpperCase();
    if (shouldApplySheetStatus('Emergency_Alerts', alertId, sheetStatus, curStatus, ['OPEN', 'RESOLVED'])) {
      target.Status = sheetStatus;
      target.AdminRemarks = row.AdminRemarks || 'Resolved via Google Sheet';
      if (sheetStatus === 'RESOLVED') {
        addNotification(db, String(target.RiderID), 'Emergency Resolved', `Your emergency report (${target.AlertType}) was resolved.`, 'EMERGENCY_RESOLVED');
      }
      changes.push(`Emergency ${alertId}: ${curStatus} -> ${sheetStatus}`);
    }
  }

  // 9. Team_Contacts additions/updates from Sheet
  for (const row of parseSheetTable(snapshot.Team_Contacts)) {
    const cid = String(row.ContactID || '').trim();
    if (!cid || !row.NameEnglish || !row.WhatsAppNumber) continue;
    const target = (db.Team_Contacts || []).find((c) => String(c.ContactID) === cid);
    if (target) {
      const nextStatus = String(row.Status || target.Status || 'ACTIVE').toUpperCase();
      if (
        row.NameEnglish !== String(target.NameEnglish || '') ||
        row.WhatsAppNumber !== String(target.WhatsAppNumber || '') ||
        nextStatus !== String(target.Status || '')
      ) {
        target.NameEnglish = row.NameEnglish;
        target.NameArabic = row.NameArabic || target.NameArabic || '';
        target.DepartmentEnglish = row.DepartmentEnglish || target.DepartmentEnglish || '';
        target.DepartmentArabic = row.DepartmentArabic || target.DepartmentArabic || '';
        target.WhatsAppNumber = row.WhatsAppNumber;
        target.PhoneNumber = row.PhoneNumber || '';
        target.Status = nextStatus;
        target.DisplayOrder = Number(row.DisplayOrder || target.DisplayOrder || 10);
        changes.push(`Team_Contact ${cid} updated`);
      }
    } else {
      if (!Array.isArray(db.Team_Contacts)) db.Team_Contacts = [];
      db.Team_Contacts.push({
        ContactID: cid,
        NameEnglish: row.NameEnglish,
        NameArabic: row.NameArabic || '',
        DepartmentEnglish: row.DepartmentEnglish || 'Operations Team',
        DepartmentArabic: row.DepartmentArabic || '',
        WhatsAppNumber: row.WhatsAppNumber,
        PhoneNumber: row.PhoneNumber || '',
        Status: String(row.Status || 'ACTIVE').toUpperCase(),
        DisplayOrder: Number(row.DisplayOrder || 10),
        CreatedAt: row.CreatedAt || now,
      });
      changes.push(`Team_Contact ${cid} imported`);
    }
  }

  if (changes.length > 0) {
    logActivity(db, 'SYSTEM', 'GOOGLE_SHEET', 'GOOGLE_SHEET_APPROVAL_SYNC', changes.join('; '));
    saveDb(db);
  }
  return { updatedCount: changes.length, changes };
}

function ok(message: string, data: unknown = null, errorCode: string | null = null): ApiResult {
  return {
    success: true,
    message,
    data,
    errorCode,
    requestId: 'req-' + Math.random().toString(36).slice(2, 11),
    serverTimestamp: nowDubai(),
  };
}

function err(message: string, data: unknown = null, errorCode: string = 'RECORD_NOT_FOUND'): ApiResult {
  return {
    success: false,
    message,
    data,
    errorCode,
    requestId: 'req-' + Math.random().toString(36).slice(2, 11),
    serverTimestamp: nowDubai(),
  };
}

function sanitizeRider(r: Record<string, unknown> | undefined) {
  if (!r) return null;
  const copy = { ...r };
  delete copy.PINHash;
  return copy;
}

function sanitizeMechanic(m: Record<string, unknown> | undefined) {
  if (!m) return null;
  const copy = { ...m };
  delete copy.PIN;
  delete copy.PasswordHash;
  return copy;
}

function sanitizeOilChangeForMechanic(enrichedRow: Record<string, unknown>) {
  // Do not expose private rider identity photos or email addresses to mechanics
  const copy = { ...enrichedRow };
  delete copy.RiderPhotoFileID;
  delete copy.Admin_ID;
  delete copy.Final_Admin_ID;
  return copy;
}

function upsertOilMechanicAssignment(
  db: FledxDatabase,
  params: {
    requestId: string;
    bikeId: string;
    registrationNumber: string;
    riderId: string;
    mechId: string;
    mechName: string;
    assignedBy: string;
    assignmentStatus: string;
    notes?: string;
  }
) {
  if (!Array.isArray(db.Mechanic_Assignments)) db.Mechanic_Assignments = [];
  const ts = nowDubai();
  const active = db.Mechanic_Assignments.find(
    (a) =>
      String(a.Request_ID) === params.requestId &&
      String(a.Mechanic_ID).toUpperCase() === params.mechId.toUpperCase() &&
      String(a.Assignment_Status) !== 'REASSIGNED'
  );
  if (active) {
    active.Assignment_Status = params.assignmentStatus;
    active.Updated_At = ts;
    if (params.notes !== undefined) active.Notes = params.notes;
    return active;
  }
  for (const existing of db.Mechanic_Assignments) {
    if (String(existing.Request_ID) === params.requestId && String(existing.Assignment_Status) !== 'REASSIGNED') {
      existing.Assignment_Status = 'REASSIGNED';
      existing.Updated_At = ts;
    }
  }
  const rec = {
    Assignment_ID: generateId('MAS'),
    Request_ID: params.requestId,
    Bike_ID: params.bikeId,
    Registration_Number: params.registrationNumber,
    Rider_ID: params.riderId,
    Mechanic_ID: params.mechId.toUpperCase(),
    Mechanic_Name: params.mechName,
    Assigned_By: params.assignedBy,
    Assigned_At: ts,
    Assignment_Status: params.assignmentStatus,
    Updated_At: ts,
    Notes: params.notes || '',
  };
  db.Mechanic_Assignments.push(rec);
  return rec;
}

function purgeSubjectSessions(db: FledxDatabase, subjectId: string) {
  const target = subjectId.trim().toUpperCase();
  for (const tok of Object.keys(db.Sessions || {})) {
    if (String(db.Sessions[tok]?.subjectId || '').toUpperCase() === target) {
      delete db.Sessions[tok];
    }
  }
}

function createSession(db: FledxDatabase, type: 'RIDER' | 'ADMIN' | 'MECHANIC' | 'OIL_MECHANIC', subjectId: string) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
  db.Sessions[token] = { token, type, subjectId, expiresAt };
  return { token, expiresAt };
}

export function validateSessionToken(token: string | undefined): SessionRecord | null {
  if (!token) return null;
  const db = loadDb();
  const sess = db.Sessions[token];
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    delete db.Sessions[token];
    saveDb(db);
    return null;
  }
  return sess;
}

function requireRider(db: FledxDatabase, token: unknown) {
  if (typeof token !== 'string' || !token) throw new Error('UNAUTHORIZED: Missing rider session.');
  const sess = db.Sessions[token];
  if (!sess || sess.type !== 'RIDER' || Date.now() > sess.expiresAt) {
    throw new Error('UNAUTHORIZED: Invalid or expired rider session.');
  }
  const rider = db.Riders.find((r) => r.RiderID === sess.subjectId);
  if (!rider || rider.Status !== 'APPROVED') {
    throw new Error('UNAUTHORIZED: Rider account is not approved.');
  }
  return { rider, session: sess };
}

function requireMechanic(db: FledxDatabase, token: unknown) {
  if (typeof token !== 'string' || !token) throw new Error('UNAUTHORIZED: Missing mechanic session.');
  const sess = db.Sessions[token];
  if (!sess || sess.type !== 'MECHANIC' || Date.now() > sess.expiresAt) {
    throw new Error('UNAUTHORIZED: Invalid or expired mechanic session.');
  }
  const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === String(sess.subjectId).toUpperCase());
  if (!mech || String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
    throw new Error('UNAUTHORIZED: Mechanic account is not approved or active.');
  }
  return { mechanic: mech, session: sess };
}

function requireOilMechanic(db: FledxDatabase, token: unknown) {
  if (typeof token !== 'string' || !token) throw new Error('UNAUTHORIZED: Missing oil mechanic session.');
  const sess = db.Sessions[token];
  if (!sess || sess.type !== 'OIL_MECHANIC' || Date.now() > sess.expiresAt) {
    throw new Error('UNAUTHORIZED: Invalid or expired oil change mechanic session.');
  }
  const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === String(sess.subjectId).toUpperCase());
  if (
    !mech ||
    String(mech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC' ||
    String(mech.Status || '').toUpperCase() !== 'APPROVED' ||
    String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE'
  ) {
    throw new Error('UNAUTHORIZED: Oil Change Mechanic account is inactive or unauthorized.');
  }
  return { mechanic: mech, session: sess };
}

function requireOilJobMechanic(db: FledxDatabase, token: unknown) {
  if (typeof token !== 'string' || !token) throw new Error('UNAUTHORIZED: Missing mechanic session.');
  const sess = db.Sessions[token];
  if (!sess || (sess.type !== 'OIL_MECHANIC' && sess.type !== 'MECHANIC') || Date.now() > sess.expiresAt) {
    throw new Error('UNAUTHORIZED: Invalid or expired mechanic session.');
  }
  const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === String(sess.subjectId).toUpperCase());
  if (!mech || String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
    throw new Error('UNAUTHORIZED: Mechanic account is inactive or unapproved.');
  }
  return { mechanic: mech, session: sess };
}

function requireAdmin(db: FledxDatabase, token: unknown, roles = ['SUPER_ADMIN', 'ADMIN', 'VIEWER']) {
  if (typeof token !== 'string' || !token) throw new Error('UNAUTHORIZED: Missing admin session.');
  const sess = db.Sessions[token];
  if (!sess || sess.type !== 'ADMIN' || Date.now() > sess.expiresAt) {
    throw new Error('UNAUTHORIZED: Invalid or expired admin session.');
  }
  const admin = db.Admin_Users.find((a) => a.AdminID === sess.subjectId);
  if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE') {
    throw new Error('UNAUTHORIZED: Admin account is inactive.');
  }
  if (!roles.includes(String(admin.Role))) {
    throw new Error('FORBIDDEN: Your role (' + admin.Role + ') does not permit this action.');
  }
  return { admin, session: sess };
}

function enrichBikeWithMulkiya(bike: Record<string, unknown>): Record<string, unknown> {
  const fileId = String(bike.MulkiyaFileID || '').trim();
  const info = computeMulkiyaExpiryInfo(bike.MulkiyaExpiry ?? bike.Mulkiya_Expiry_Date, fileId);
  return {
    ...bike,
    Mulkiya_Expiry_Date: info.Mulkiya_Expiry_Date,
    Mulkiya_Status: info.Mulkiya_Status,
    Days_To_Expiry: info.Days_To_Expiry,
    Indicator_Color: info.Indicator_Color,
    Mulkiya_Drive_File_ID: fileId,
    Mulkiya_View_Link: fileId ? `/api/files/${fileId}` : '',
    Last_Updated_At: String(bike.UpdatedAt || bike.CreatedAt || ''),
  };
}

function enrichDocumentRecord(db: FledxDatabase, doc: Record<string, unknown>): Record<string, unknown> {
  const fid = String(doc.DriveFileID || doc.File_ID || '').trim();
  const isReplaced = String(doc.IsReplaced || '').toUpperCase() === 'TRUE';
  const docType = String(doc.DocumentType || '').toUpperCase();
  const bike = doc.BikeID
    ? db.Bikes.find((b) => String(b.BikeID).toUpperCase() === String(doc.BikeID).toUpperCase())
    : undefined;
  const rider = doc.RiderID
    ? db.Riders.find((r) => String(r.RiderID).toUpperCase() === String(doc.RiderID).toUpperCase())
    : undefined;
  const effectiveExpiry = String(doc.ExpiryDate || (docType === 'MULKIYA' ? bike?.MulkiyaExpiry : '') || '').trim();
  const mulkiyaInfo = docType === 'MULKIYA' ? computeMulkiyaExpiryInfo(effectiveExpiry, fid) : null;
  const docStatus = isReplaced
    ? 'REPLACED'
    : mulkiyaInfo
    ? mulkiyaInfo.Mulkiya_Status
    : String(doc.Document_Status || doc.ReviewStatus || 'ACTIVE');

  return {
    ...doc,
    File_ID: fid,
    Drive_File_ID: fid,
    Drive_View_Link: String(doc.Drive_View_Link || (fid ? `/api/files/${fid}` : '')),
    Drive_Download_Link: String(doc.Drive_Download_Link || (fid ? `/api/files/${fid}?download=1` : '')),
    IsReplaced: isReplaced ? 'TRUE' : 'FALSE',
    Document_Status: docStatus,
    ExpiryDate: effectiveExpiry,
    Mulkiya_Status: mulkiyaInfo ? mulkiyaInfo.Mulkiya_Status : '',
    Days_To_Expiry: mulkiyaInfo ? mulkiyaInfo.Days_To_Expiry : null,
    Indicator_Color: mulkiyaInfo ? mulkiyaInfo.Indicator_Color : null,
    Last_Updated_At: String(doc.ReplacedAt || doc.ReviewedAt || doc.UploadDate || ''),
    RiderName: rider?.FullName || '',
    RegistrationNumber: bike?.RegistrationNumber || '',
    BikeBrand: bike?.BikeBrand || '',
  };
}

function getActiveBikeForRider(db: FledxDatabase, riderId: string) {
  const asn = db.Live_Assigned_Bikes.find(
    (a) => a.RiderID === riderId && a.AssignmentStatus === 'ACTIVE'
  );
  if (!asn) return null;
  const bike = db.Bikes.find((b) => b.BikeID === asn.BikeID);
  if (!bike) return null;
  const handover = [...db.Handover].reverse().find((h) => h.BikeID === bike.BikeID && h.BikePhotoFileID);
  const doc = db.Documents.find(
    (d) =>
      d.BikeID === bike.BikeID &&
      String(d.IsReplaced || '').toUpperCase() !== 'TRUE' &&
      (d.DocumentType === 'BIKE_PHOTO' || d.DocumentType === 'BIKE')
  );
  const bikePhotoFileID = handover?.BikePhotoFileID || doc?.DriveFileID || '';
  const mulkiyaInfo = computeMulkiyaExpiryInfo(bike.MulkiyaExpiry, bike.MulkiyaFileID);
  const mulkiyaFileId = String(bike.MulkiyaFileID || '').trim();

  return {
    AssignmentID: asn.AssignmentID,
    AssignedDate: asn.AssignedDate,
    AssignmentStatus: asn.AssignmentStatus,
    BikeID: bike.BikeID,
    BikeBrand: bike.BikeBrand,
    BikeModel: bike.BikeModel,
    RegistrationNumber: bike.RegistrationNumber,
    BikeOwner: bike.BikeOwner,
    WorkLocation: bike.WorkLocation,
    CurrentKM: Number(bike.CurrentKM || 0),
    BikeStatus: bike.BikeStatus,
    HasMulkiya: Boolean(mulkiyaFileId),
    MulkiyaFileID: mulkiyaFileId,
    MulkiyaExpiry: bike.MulkiyaExpiry || '',
    Mulkiya_Expiry_Date: mulkiyaInfo.Mulkiya_Expiry_Date,
    Mulkiya_Status: mulkiyaInfo.Mulkiya_Status,
    Days_To_Expiry: mulkiyaInfo.Days_To_Expiry,
    Indicator_Color: mulkiyaInfo.Indicator_Color,
    Mulkiya_Drive_File_ID: mulkiyaFileId,
    Mulkiya_View_Link: mulkiyaFileId ? `/api/files/${mulkiyaFileId}` : '',
    Last_Updated_At: String(bike.UpdatedAt || bike.CreatedAt || ''),
    BikePhotoFileID: bikePhotoFileID,
  };
}

function getSettingsMap(db: FledxDatabase): Record<string, string> {
  const map: Record<string, string> = {};
  for (const s of db.Settings) {
    map[String(s.SettingKey)] = String(s.SettingValue);
  }
  return map;
}

function normalizePlate(val: unknown): string {
  return String(val || '').replace(/\s+/g, '').toUpperCase();
}

const ACTIVE_OIL_STATUSES = new Set([
  'PENDING_ADMIN_APPROVAL',
  'APPROVED_WAITING_MECHANIC',
  'MECHANIC_ACCEPTED',
  'SERVICE_IN_PROGRESS',
  'COMPLETED_PENDING_ADMIN_VERIFICATION',
  'RETURNED_FOR_CORRECTION',
]);

function mapLegacyOilStatus(rawStatus: string): string {
  const s = String(rawStatus || '').trim().toUpperCase();
  if (s === 'PENDING') return 'PENDING_ADMIN_APPROVAL';
  if (s === 'APPROVED') return 'COMPLETED';
  return s || 'PENDING_ADMIN_APPROVAL';
}

function normalizeOilChangeRow(db: FledxDatabase, row: Record<string, unknown>) {
  const reqId = String(row.Request_ID || row.RequestID || '').trim();
  const riderId = String(row.Rider_ID || row.RiderID || '').trim();
  const bikeId = String(row.Bike_ID || row.BikeID || '').trim();
  const workflowStatus = mapLegacyOilStatus(String(row.Workflow_Status || row.RequestStatus || ''));
  const reqTs = String(row.RequestDate || row.CreatedAt || nowDubai());
  const reqDate = String(row.Request_Date || reqTs.slice(0, 10));
  const reqTime = String(row.Request_Time || (reqTs.includes(' ') ? reqTs.split(' ')[1] : '00:00:00'));
  const submittedKm = Number(row.Submitted_Current_KM ?? row.SubmittedKM ?? 0);
  const lastApprovedKm = Number(row.Last_Approved_Service_KM ?? row.PreviousServiceKM ?? 0);
  const kmDiff = Number(row.KM_Difference ?? row.DrivenKM ?? Math.max(0, submittedKm - lastApprovedKm));
  const invoiceFileId = String(row.Invoice_Drive_File_ID || row.InvoiceDriveFileID || '');

  const rider = db.Riders.find((r) => String(r.RiderID).toUpperCase() === riderId.toUpperCase());
  const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === bikeId.toUpperCase());
  const mechId = String(row.Mechanic_ID || '').trim().toUpperCase();
  const mech = mechId ? (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === mechId) : undefined;

  row.Request_ID = reqId;
  row.RequestID = reqId;
  row.Rider_ID = riderId;
  row.RiderID = riderId;
  row.Rider_Name = String(row.Rider_Name || row.RiderName || rider?.FullName || riderId);
  row.RiderName = row.Rider_Name;
  row.Bike_ID = bikeId;
  row.BikeID = bikeId;
  row.Registration_Number = String(row.Registration_Number || row.RegistrationNumber || bike?.RegistrationNumber || '');
  row.RegistrationNumber = row.Registration_Number;
  row.Submitted_Current_KM = submittedKm;
  row.SubmittedKM = submittedKm;
  row.Last_Approved_Service_KM = lastApprovedKm;
  row.PreviousServiceKM = lastApprovedKm;
  row.KM_Difference = kmDiff;
  row.DrivenKM = kmDiff;
  row.Request_Date = reqDate;
  row.Request_Time = reqTime;
  row.RequestDate = String(row.RequestDate || `${reqDate} ${reqTime}`);
  row.Workflow_Status = workflowStatus;
  row.RequestStatus = workflowStatus;

  row.Admin_Status = String(
    row.Admin_Status ||
      (workflowStatus === 'PENDING_ADMIN_APPROVAL'
        ? 'PENDING'
        : workflowStatus === 'REJECTED'
        ? 'REJECTED'
        : 'APPROVED')
  );
  row.Admin_ID = String(row.Admin_ID || row.ApprovedBy || '');
  row.Admin_Approval_Date = String(row.Admin_Approval_Date || row.ApprovalDate || '');
  row.Rejection_Reason = String(row.Rejection_Reason || (workflowStatus === 'REJECTED' ? row.AdminRemarks || '' : ''));

  row.Mechanic_ID = mechId;
  row.Mechanic_Name = String(row.Mechanic_Name || mech?.FullName || '');
  row.Mechanic_Assigned_Date = String(row.Mechanic_Assigned_Date || '');
  row.Service_Start_Time = String(row.Service_Start_Time || '');
  row.Actual_Service_KM =
    row.Actual_Service_KM !== undefined && row.Actual_Service_KM !== ''
      ? Number(row.Actual_Service_KM)
      : workflowStatus === 'COMPLETED'
      ? submittedKm
      : '';
  row.Service_Completion_Date = String(
    row.Service_Completion_Date || (workflowStatus === 'COMPLETED' ? String(row.Admin_Approval_Date || '').slice(0, 10) : '')
  );
  row.Oil_Type = String(row.Oil_Type || '');
  row.Oil_Quantity = String(row.Oil_Quantity || '');
  row.Service_Remarks = String(row.Service_Remarks || '');
  row.Invoice_Drive_File_ID = invoiceFileId;
  row.InvoiceDriveFileID = invoiceFileId;

  row.Final_Admin_Status = String(
    row.Final_Admin_Status ||
      (workflowStatus === 'COMPLETED'
        ? 'APPROVED'
        : workflowStatus === 'RETURNED_FOR_CORRECTION'
        ? 'REJECTED'
        : 'PENDING')
  );
  row.Final_Admin_ID = String(row.Final_Admin_ID || (workflowStatus === 'COMPLETED' ? row.ApprovedBy || '' : ''));
  row.Final_Approval_Date = String(row.Final_Approval_Date || (workflowStatus === 'COMPLETED' ? row.ApprovalDate || '' : ''));
  row.Final_Rejection_Reason = String(row.Final_Rejection_Reason || '');
  row.Updated_At = String(row.Updated_At || row.ApprovalDate || row.CreatedAt || nowDubai());
  return row;
}

function collectOilAttachmentIds(
  db: FledxDatabase,
  row: Record<string, unknown>,
  invoiceRecord: Record<string, unknown> | null
): string[] {
  const reqId = String(row.Request_ID || row.RequestID || '').trim();
  const invId = String(invoiceRecord?.Invoice_ID || row.Invoice_ID || '').trim();
  const ids: string[] = [];
  const pushId = (raw: unknown) => {
    const id = String(raw || '').trim();
    if (id && !ids.includes(id)) ids.push(id);
  };
  if (Array.isArray(row.Attachment_File_IDs)) {
    for (const id of row.Attachment_File_IDs) pushId(id);
  }
  pushId(row.Invoice_Drive_File_ID);
  pushId(row.InvoiceDriveFileID);
  pushId(invoiceRecord?.Drive_File_ID);
  for (const reg of db.File_Registry || []) {
    const matchesOil =
      (reqId && (String(reg.OIL_CHANGE_RECORD_ID || '') === reqId || String(reg.Related_Record_ID || '') === reqId)) ||
      (invId && String(reg.Related_Record_ID || '') === invId);
    if (matchesOil) pushId(reg.File_ID);
  }
  return ids;
}

function buildAttachmentDescriptor(
  db: FledxDatabase,
  fileId: string,
  fallbackMeta: { bikeNumber?: string; riderId?: string; oilRecordId?: string } = {}
): Record<string, unknown> {
  const fmeta = db.Files?.[fileId];
  const reg = (db.File_Registry || []).find((f) => String(f.File_ID || '') === fileId);
  const driveId = String(reg?.DRIVE_FILE_ID || fmeta?.driveFileId || '').trim();
  const fileName = String(reg?.FILE_NAME || reg?.File_Name || fmeta?.fileName || fileId);
  const fileType = String(reg?.FILE_TYPE || reg?.File_Type || fmeta?.mimeType || 'OTHER_DOCUMENT');
  const uploadDate = String(reg?.UPLOAD_DATE || reg?.Uploaded_At || fmeta?.uploadedAt || '');
  return {
    File_ID: fileId,
    FILE_NAME: fileName,
    FILE_TYPE: fileType,
    DRIVE_FILE_ID: driveId,
    FILE_URL: String(reg?.FILE_URL || buildAdminFileUrl(fileId)),
    UPLOAD_DATE: uploadDate,
    BIKE_NUMBER: String(reg?.BIKE_NUMBER || fallbackMeta.bikeNumber || ''),
    RIDER_ID: String(reg?.RIDER_ID || fallbackMeta.riderId || ''),
    OIL_CHANGE_RECORD_ID: String(reg?.OIL_CHANGE_RECORD_ID || fallbackMeta.oilRecordId || ''),
    Uploaded_By: String(reg?.Uploaded_By || ''),
    Upload_Status: String(reg?.Upload_Status || (driveId ? 'SYNCED' : fmeta?.driveSyncStatus || 'PENDING_DRIVE_UPLOAD')),
    Upload_Error: String(reg?.Upload_Error || fmeta?.driveUploadError || ''),
    Mime_Type: String(reg?.Mime_Type || fmeta?.mimeType || 'application/octet-stream'),
  };
}

function enrichOilChangeRow(db: FledxDatabase, rawRow: Record<string, unknown>): Record<string, unknown> {
  const row = normalizeOilChangeRow(db, { ...rawRow });
  const rider = db.Riders.find((r) => String(r.RiderID).toUpperCase() === String(row.Rider_ID).toUpperCase());
  const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === String(row.Bike_ID).toUpperCase());
  const mech = row.Mechanic_ID
    ? (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === String(row.Mechanic_ID).toUpperCase())
    : undefined;
  const reqId = String(row.Request_ID || row.RequestID || '').trim();
  const partUsage = (db.Oil_Change_Part_Usage || []).filter((u) => String(u.Request_ID || '').trim() === reqId);
  const invoiceRecord = (db.Oil_Change_Invoices || []).find((inv) => String(inv.Request_ID || '').trim() === reqId) || null;
  const otherPartRequests = (db.Other_Part_Requests || []).filter((op) => String(op.Request_ID || '').trim() === reqId);
  const plateNum = String(bike?.RegistrationNumber || row.Registration_Number || row.BIKE_NUMBER || row.Bike_ID || '');
  const attachmentIds = collectOilAttachmentIds(db, row, invoiceRecord);
  const attachedFiles = attachmentIds.map((fid) =>
    buildAttachmentDescriptor(db, fid, {
      bikeNumber: plateNum,
      riderId: String(row.Rider_ID || ''),
      oilRecordId: reqId,
    })
  );
  const primaryAtt = attachedFiles[0] || null;

  return {
    ...row,
    RiderFullName: rider?.FullName || row.Rider_Name || row.Rider_ID,
    RiderMobile: rider?.Mobile || '',
    RiderProject: rider?.Project || '',
    RiderLocation: rider?.WorkLocation || '',
    RiderPhotoFileID: rider?.ProfilePhotoFileID || '',
    BikeBrand: bike?.BikeBrand || '',
    BikeModel: bike?.BikeModel || '',
    BikeOwner: bike?.BikeOwner || '',
    BikeLocation: bike?.WorkLocation || '',
    BikeRegistration: plateNum,
    MechanicName: mech?.FullName || row.Mechanic_Name || '',
    MechanicMobile: mech?.Mobile || '',
    MechanicWorkshop: mech?.Workshop || '',
    Parts_Total_AED: roundAed(invoiceRecord?.Parts_Total_AED ?? row.Parts_Total_AED ?? 0),
    Labour_Charge_AED: roundAed(invoiceRecord?.Labour_Charge_AED ?? row.Labour_Charge_AED ?? 0),
    Additional_Charges_AED: roundAed(invoiceRecord?.Additional_Charges_AED ?? row.Additional_Charges_AED ?? 0),
    Discount_AED: roundAed(invoiceRecord?.Discount_AED ?? row.Discount_AED ?? 0),
    Grand_Total_AED: roundAed(invoiceRecord?.Grand_Total_AED ?? row.Grand_Total_AED ?? 0),
    Invoice_ID: String(invoiceRecord?.Invoice_ID || row.Invoice_ID || ''),
    PartUsage: partUsage,
    InvoiceRecord: invoiceRecord,
    OtherPartRequests: otherPartRequests,
    Attachment_File_IDs: attachmentIds,
    AttachedFiles: attachedFiles,
    Attached_Files_Count: attachedFiles.length,
    FILE_NAME: String(row.FILE_NAME || primaryAtt?.FILE_NAME || ''),
    FILE_TYPE: String(row.FILE_TYPE || primaryAtt?.FILE_TYPE || ''),
    DRIVE_FILE_ID: String(row.DRIVE_FILE_ID || primaryAtt?.DRIVE_FILE_ID || ''),
    FILE_URL: String(row.FILE_URL || primaryAtt?.FILE_URL || ''),
    UPLOAD_DATE: String(row.UPLOAD_DATE || primaryAtt?.UPLOAD_DATE || ''),
    BIKE_NUMBER: String(row.BIKE_NUMBER || plateNum),
    RIDER_ID: String(row.RIDER_ID || row.Rider_ID || ''),
    OIL_CHANGE_RECORD_ID: reqId,
  };
}

function resolveLatestBaseline(
  db: FledxDatabase,
  bikeId: string,
  registrationNumber: string,
  fallbackBikeKm: number
): { km: number; date: string; source: 'BASELINE_SHEET' | 'APPROVED_OIL' | 'BIKE_DEFAULT'; notes: string } {
  const targetPlate = normalizePlate(registrationNumber);
  const candidates: Array<{
    km: number;
    dateOnly: string;
    timestamp: string;
    source: 'BASELINE_SHEET' | 'APPROVED_OIL';
    notes: string;
  }> = [];

  for (const entry of db.Oil_Baseline_KM || []) {
    const entryPlate = normalizePlate(entry.RegistrationNumber);
    const matchesBike = (targetPlate && entryPlate === targetPlate) || (bikeId && String(entry.BikeID || '') === bikeId);
    if (!matchesBike) continue;
    const dStr = String(entry.ServiceDate || entry.CreatedAt || todayDubai()).slice(0, 10);
    const tsStr = String(entry.CreatedAt || `${dStr} 00:00:00`);
    candidates.push({
      km: Number(entry.OldKM || 0),
      dateOnly: dStr,
      timestamp: tsStr,
      source: 'BASELINE_SHEET',
      notes: String(entry.Notes || ''),
    });
  }

  for (const reqRow of db.Oil_Change || []) {
    const wfStatus = mapLegacyOilStatus(String(reqRow.Workflow_Status || reqRow.RequestStatus || ''));
    // STRICT: ONLY final verified COMPLETED oil changes count toward Last Approved Service KM
    if (wfStatus !== 'COMPLETED') continue;
    const reqPlate = normalizePlate(reqRow.Registration_Number || reqRow.RegistrationNumber);
    const matchesBike =
      (targetPlate && reqPlate === targetPlate) || (bikeId && String(reqRow.Bike_ID || reqRow.BikeID || '') === bikeId);
    if (!matchesBike) continue;
    const verifiedKm = Number(reqRow.Actual_Service_KM || reqRow.Submitted_Current_KM || reqRow.SubmittedKM || 0);
    const tsStr = String(reqRow.Final_Approval_Date || reqRow.Service_Completion_Date || reqRow.ApprovalDate || nowDubai());
    const dStr = tsStr.slice(0, 10);
    candidates.push({
      km: verifiedKm,
      dateOnly: dStr,
      timestamp: tsStr,
      source: 'APPROVED_OIL',
      notes: `Verified service ${reqRow.Request_ID || reqRow.RequestID}`,
    });
  }

  if (candidates.length === 0) {
    return {
      km: Number(fallbackBikeKm || 0),
      date: todayDubai(),
      source: 'BIKE_DEFAULT',
      notes: 'Bike default odometer',
    };
  }

  candidates.sort((a, b) => {
    if (a.dateOnly !== b.dateOnly) return b.dateOnly.localeCompare(a.dateOnly);
    if (a.timestamp !== b.timestamp) return b.timestamp.localeCompare(a.timestamp);
    return b.km - a.km;
  });

  const latest = candidates[0];
  return {
    km: latest.km,
    date: latest.dateOnly,
    source: latest.source,
    notes: latest.notes,
  };
}

function computeOilThresholds(db: FledxDatabase, bikeId: string, registrationNumber: string, currentBikeKm: number) {
  const settings = getSettingsMap(db);
  const allowDuplicateRequests = String(settings.ALLOW_DUPLICATE_OIL_REQUESTS || 'FALSE').toUpperCase() === 'TRUE';

  const baseline = resolveLatestBaseline(db, bikeId, registrationNumber, currentBikeKm);
  const lastApprovedKm = baseline.km;

  const targetPlate = normalizePlate(registrationNumber);
  const bikeRequests = (db.Oil_Change || []).filter((r) => {
    const rBikeId = String(r.Bike_ID || r.BikeID || '');
    const rPlate = normalizePlate(r.Registration_Number || r.RegistrationNumber);
    return rBikeId === bikeId || (targetPlate && rPlate === targetPlate);
  });
  const activeRequestRaw =
    [...bikeRequests].reverse().find((r) => ACTIVE_OIL_STATUSES.has(mapLegacyOilStatus(String(r.Workflow_Status || r.RequestStatus || '')))) ||
    null;

  return {
    lastApprovedKm,
    lastApprovedDate: baseline.date,
    baselineSource: baseline.source,
    baselineNotes: baseline.notes,
    allowDuplicateRequests,
    hasActiveRequest: Boolean(activeRequestRaw),
    hasPendingRequest: Boolean(activeRequestRaw),
    activeRequest: activeRequestRaw ? enrichOilChangeRow(db, activeRequestRaw) : null,
    currency: settings.CURRENCY || 'AED',
  };
}

interface FileRegistryMetaInput {
  fileType?: string;
  mimeType?: string;
  relatedRecordId?: string;
  relatedRiderId?: string;
  relatedBikeId?: string;
  bikeNumber?: string;
  oilChangeRecordId?: string;
  uploadedBy?: string;
  documentStatus?: string;
  driveFileId?: string;
  uploadStatus?: string;
  uploadError?: string;
}

function registerFileRecord(
  db: FledxDatabase,
  fileId: string,
  fileName: string,
  meta: FileRegistryMetaInput = {}
) {
  if (!Array.isArray(db.File_Registry)) db.File_Registry = [];
  const uploadedAt = nowDubai();
  const matchedBike = meta.relatedBikeId
    ? (db.Bikes || []).find((b) => String(b.BikeID || '').toUpperCase() === String(meta.relatedBikeId).toUpperCase())
    : null;
  const bikeNumber = String(meta.bikeNumber || matchedBike?.RegistrationNumber || meta.relatedBikeId || '');
  const realDriveId = String(meta.driveFileId || '').trim();
  const fileUrl = buildAdminFileUrl(fileId);
  const fileTypeLabel = meta.fileType || meta.mimeType || 'OTHER_DOCUMENT';
  const rec: Record<string, unknown> = {
    File_ID: fileId,
    File_Name: fileName,
    Drive_File_ID: realDriveId,
    Drive_View_Link: fileUrl,
    Drive_Download_Link: `/api/files/${fileId}?download=1`,
    File_Type: fileTypeLabel,
    Mime_Type: meta.mimeType || 'application/octet-stream',
    Related_Record_ID: meta.relatedRecordId || meta.oilChangeRecordId || '',
    Related_Rider_ID: meta.relatedRiderId || '',
    Related_Bike_ID: meta.relatedBikeId || '',
    Uploaded_By: meta.uploadedBy || 'SYSTEM',
    Uploaded_At: uploadedAt,
    Document_Status: meta.documentStatus || 'ACTIVE',
    FILE_NAME: fileName,
    FILE_TYPE: fileTypeLabel,
    DRIVE_FILE_ID: realDriveId,
    FILE_URL: fileUrl,
    UPLOAD_DATE: uploadedAt,
    BIKE_NUMBER: bikeNumber,
    RIDER_ID: meta.relatedRiderId || '',
    OIL_CHANGE_RECORD_ID: meta.oilChangeRecordId || '',
    Upload_Status: meta.uploadStatus || (realDriveId ? 'SYNCED' : 'PENDING_DRIVE_UPLOAD'),
    Upload_Error: meta.uploadError || '',
  };
  db.File_Registry.push(rec);
  return rec;
}

function savePrivateFile(
  db: FledxDatabase,
  folderPath: string,
  subFolder: string,
  fileName: string,
  mimeType: string,
  base64Data: string,
  ownerType: string,
  ownerId: string,
  regMeta?: FileRegistryMetaInput
): string {
  if (!ALLOWED_MIMES.has(mimeType)) {
    throw new Error('Invalid file type. Allowed: JPEG, PNG, WEBP, PDF.');
  }
  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file is empty or corrupted.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed size of 10 MB.');
  }
  const targetDir = path.join(folderPath, subFolder);
  fs.mkdirSync(targetDir, { recursive: true });
  const fileId = generateId('FILE');
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const diskPath = path.join(targetDir, `${fileId}_${safeName}`);
  fs.writeFileSync(diskPath, buffer);

  // Verify persistence before recording references in sheets/database
  if (!fs.existsSync(diskPath) || fs.statSync(diskPath).size !== buffer.length) {
    throw new Error('File verification failed after saving. Reference not recorded.');
  }

  db.Files[fileId] = {
    filePath: diskPath,
    fileName: safeName,
    mimeType,
    ownerType,
    ownerId,
    driveFileId: '',
    driveSyncStatus: 'PENDING_DRIVE_UPLOAD',
    driveUploadError: '',
    uploadedAt: nowDubai(),
  };
  registerFileRecord(db, fileId, safeName, {
    fileType: regMeta?.fileType || ownerType,
    mimeType,
    relatedRecordId: regMeta?.relatedRecordId || ownerId,
    relatedRiderId: regMeta?.relatedRiderId ?? (ownerType === 'RIDER' ? ownerId : ''),
    relatedBikeId: regMeta?.relatedBikeId ?? (ownerType === 'BIKE' ? ownerId : ''),
    bikeNumber: regMeta?.bikeNumber,
    oilChangeRecordId: regMeta?.oilChangeRecordId,
    uploadedBy: regMeta?.uploadedBy || ownerId || 'SYSTEM',
    documentStatus: regMeta?.documentStatus || 'ACTIVE',
  });
  return fileId;
}

function resolveDriveSubfolderKey(folderPath: string, fileType = ''): DriveSubfolderKey {
  const p = String(folderPath || '');
  const t = String(fileType || '').toUpperCase();
  if (p === FOLDERS.RIDER_PROFILE_PHOTOS || t.includes('PROFILE')) return 'Rider_Profile_Photos';
  if (p === FOLDERS.BIKE_PHOTOS || t.includes('BIKE_PHOTO')) return 'Bike_Photos';
  if (p === FOLDERS.MULKIYA_DOCUMENTS || p === FOLDERS.BIKE_MULKIYA || t.includes('MULKIYA')) return 'Mulkiya_Documents';
  if (p === FOLDERS.INSPECTION_PHOTOS || t.includes('INSPECTION')) return 'Inspection_Photos';
  if (p === FOLDERS.RECEIVING_PHOTOS || t.includes('RECEIVING')) return 'Receiving_Photos';
  if (p === FOLDERS.HANDOVER_PHOTOS || t.includes('HANDOVER')) return 'Handover_Photos';
  if (p === FOLDERS.OIL_INVOICES || p === FOLDERS.OIL_CHANGE_INVOICES || t.includes('OIL')) return 'Oil_Change_Invoices';
  if (p === FOLDERS.PARTS_REQUEST_PHOTOS || t.includes('PARTS')) return 'Parts_Request_Photos';
  if (p === FOLDERS.REPAIR_REQUEST_PHOTOS || t.includes('REPAIR')) return 'Repair_Request_Photos';
  return 'Other_Documents';
}

interface UploadedPrivateFileSummary {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileUrl: string;
  uploadDate: string;
  driveFileId: string;
  driveSyncStatus: string;
  uploadError: string;
}

async function savePrivateFileWithDriveSync(
  db: FledxDatabase,
  folderPath: string,
  subFolder: string,
  fileName: string,
  mimeType: string,
  base64Data: string,
  ownerType: string,
  ownerId: string,
  regMeta?: FileRegistryMetaInput
): Promise<UploadedPrivateFileSummary> {
  const fileId = savePrivateFile(db, folderPath, subFolder, fileName, mimeType, base64Data, ownerType, ownerId, regMeta);
  const fmeta = db.Files[fileId];
  const regRec = (db.File_Registry || []).find((f) => String(f.File_ID || '') === fileId);
  const fileUrl = buildAdminFileUrl(fileId);
  const uploadDate = String(regRec?.UPLOAD_DATE || fmeta?.uploadedAt || nowDubai());
  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buffer = Buffer.from(cleanBase64, 'base64');

  const folderKey = resolveDriveSubfolderKey(folderPath, regMeta?.fileType || ownerType);
  const driveResult = await uploadBufferToPrivateGoogleDrive({
    folderKey,
    fileName: fmeta.fileName,
    mimeType,
    buffer,
  });

  if (driveResult.ok && driveResult.driveFileId) {
    fmeta.driveFileId = driveResult.driveFileId;
    fmeta.driveSyncStatus = 'SYNCED';
    fmeta.driveUploadError = '';
    if (regRec) {
      regRec.DRIVE_FILE_ID = driveResult.driveFileId;
      regRec.Drive_File_ID = driveResult.driveFileId;
      regRec.Upload_Status = 'SYNCED';
      regRec.Upload_Error = '';
    }
    return {
      fileId,
      fileName: fmeta.fileName,
      mimeType,
      fileUrl,
      uploadDate,
      driveFileId: driveResult.driveFileId,
      driveSyncStatus: 'SYNCED',
      uploadError: '',
    };
  }

  const pendingStatus = driveResult.error ? 'PENDING_DRIVE_UPLOAD' : 'LOCAL_ONLY';
  fmeta.driveFileId = '';
  fmeta.driveSyncStatus = pendingStatus;
  fmeta.driveUploadError = driveResult.error || '';
  if (regRec) {
    regRec.DRIVE_FILE_ID = '';
    regRec.Drive_File_ID = '';
    regRec.Upload_Status = pendingStatus;
    regRec.Upload_Error = driveResult.error || '';
  }
  return {
    fileId,
    fileName: fmeta.fileName,
    mimeType,
    fileUrl,
    uploadDate,
    driveFileId: '',
    driveSyncStatus: pendingStatus,
    uploadError: driveResult.error || '',
  };
}

interface IncomingAttachmentItem {
  base64: string;
  mimeType: string;
  fileName: string;
}

function extractAttachedFilesPayload(payload: Record<string, unknown>): IncomingAttachmentItem[] {
  const rawList = Array.isArray(payload.AttachedFiles)
    ? payload.AttachedFiles
    : Array.isArray(payload.attachedFiles)
    ? payload.attachedFiles
    : Array.isArray(payload.Files)
    ? payload.Files
    : [];
  const items: IncomingAttachmentItem[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const base64 = String(obj.Base64Data || obj.base64 || '').trim();
    const mimeType = String(obj.MimeType || obj.mimeType || '').trim();
    const fileName = String(obj.FileName || obj.fileName || `attachment_${items.length + 1}`).trim();
    if (base64 && mimeType) items.push({ base64, mimeType, fileName });
  }
  if (items.length === 0 && payload.Base64Data && payload.MimeType) {
    items.push({
      base64: String(payload.Base64Data),
      mimeType: String(payload.MimeType),
      fileName: String(payload.FileName || 'attachment'),
    });
  }
  return items;
}

function appendFileToOilRecord(
  db: FledxDatabase,
  oilRow: Record<string, unknown>,
  fileId: string,
  uploadedMeta: UploadedPrivateFileSummary
) {
  const existingIds = Array.isArray(oilRow.Attachment_File_IDs)
    ? (oilRow.Attachment_File_IDs as unknown[]).map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  if (!existingIds.includes(fileId)) existingIds.push(fileId);
  oilRow.Attachment_File_IDs = existingIds;
  if (!oilRow.Invoice_Drive_File_ID) {
    oilRow.Invoice_Drive_File_ID = fileId;
    oilRow.InvoiceDriveFileID = fileId;
  }
  if (!oilRow.FILE_NAME) oilRow.FILE_NAME = uploadedMeta.fileName;
  if (!oilRow.FILE_TYPE) oilRow.FILE_TYPE = uploadedMeta.mimeType;
  if (uploadedMeta.driveFileId && !oilRow.DRIVE_FILE_ID) {
    oilRow.DRIVE_FILE_ID = uploadedMeta.driveFileId;
  }
  if (!oilRow.FILE_URL) oilRow.FILE_URL = uploadedMeta.fileUrl;
  if (!oilRow.UPLOAD_DATE) oilRow.UPLOAD_DATE = uploadedMeta.uploadDate;

  const reqId = String(oilRow.Request_ID || oilRow.RequestID || '').trim();
  const invRec = (db.Oil_Change_Invoices || []).find((inv) => String(inv.Request_ID || '').trim() === reqId);
  if (invRec) {
    const invIds = Array.isArray(invRec.Attachment_File_IDs)
      ? (invRec.Attachment_File_IDs as unknown[]).map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    if (!invIds.includes(fileId)) invIds.push(fileId);
    invRec.Attachment_File_IDs = invIds;
    if (!invRec.Drive_File_ID) invRec.Drive_File_ID = fileId;
    if (!invRec.FILE_NAME) invRec.FILE_NAME = uploadedMeta.fileName;
    if (!invRec.FILE_TYPE) invRec.FILE_TYPE = uploadedMeta.mimeType;
    if (uploadedMeta.driveFileId && !invRec.DRIVE_FILE_ID) invRec.DRIVE_FILE_ID = uploadedMeta.driveFileId;
    if (!invRec.FILE_URL) invRec.FILE_URL = uploadedMeta.fileUrl;
    if (!invRec.UPLOAD_DATE) invRec.UPLOAD_DATE = uploadedMeta.uploadDate;
  }
}

export async function syncPendingDriveFilesInternal(): Promise<{
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
  errors: string[];
}> {
  return await withLock(async () => {
    const db = loadDb();
    let syncedCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (const reg of db.File_Registry || []) {
      const fid = String(reg.File_ID || '').trim();
      if (!fid) continue;
      const existingDriveId = String(reg.DRIVE_FILE_ID || '').trim();
      if (existingDriveId && String(reg.Upload_Status || '') === 'SYNCED') continue;
      const fmeta = db.Files?.[fid];
      if (!fmeta || !fmeta.filePath || !fs.existsSync(fmeta.filePath)) continue;

      const buffer = fs.readFileSync(fmeta.filePath);
      const folderKey = resolveDriveSubfolderKey(path.dirname(path.dirname(fmeta.filePath)), String(reg.FILE_TYPE || fmeta.ownerType));
      const res = await uploadBufferToPrivateGoogleDrive({
        folderKey,
        fileName: fmeta.fileName,
        mimeType: fmeta.mimeType || 'application/octet-stream',
        buffer,
      });

      if (res.ok && res.driveFileId) {
        reg.DRIVE_FILE_ID = res.driveFileId;
        reg.Drive_File_ID = res.driveFileId;
        reg.Upload_Status = 'SYNCED';
        reg.Upload_Error = '';
        fmeta.driveFileId = res.driveFileId;
        fmeta.driveSyncStatus = 'SYNCED';
        fmeta.driveUploadError = '';

        // Propagate Drive File ID back to Oil_Change & Oil_Change_Invoices records
        for (const oilRow of db.Oil_Change || []) {
          const matchesPrimary = String(oilRow.Invoice_Drive_File_ID || '') === fid;
          const matchesList = Array.isArray(oilRow.Attachment_File_IDs) && (oilRow.Attachment_File_IDs as unknown[]).map(String).includes(fid);
          if (matchesPrimary || matchesList) {
            if (!oilRow.DRIVE_FILE_ID || String(oilRow.DRIVE_FILE_ID).startsWith('FILE-')) {
              oilRow.DRIVE_FILE_ID = res.driveFileId;
            }
          }
        }
        for (const inv of db.Oil_Change_Invoices || []) {
          const matchesPrimary = String(inv.Drive_File_ID || '') === fid;
          const matchesList = Array.isArray(inv.Attachment_File_IDs) && (inv.Attachment_File_IDs as unknown[]).map(String).includes(fid);
          if (matchesPrimary || matchesList) {
            if (!inv.DRIVE_FILE_ID || String(inv.DRIVE_FILE_ID).startsWith('FILE-')) {
              inv.DRIVE_FILE_ID = res.driveFileId;
            }
          }
        }
        syncedCount++;
      } else {
        reg.Upload_Status = 'PENDING_DRIVE_UPLOAD';
        reg.Upload_Error = res.error || '';
        fmeta.driveSyncStatus = 'PENDING_DRIVE_UPLOAD';
        fmeta.driveUploadError = res.error || '';
        failedCount++;
        if (res.error) errors.push(`${fmeta.fileName}: ${res.error}`);
      }
    }

    const remainingPending = (db.File_Registry || []).filter(
      (f) => !String(f.DRIVE_FILE_ID || '').trim() || String(f.Upload_Status || '') !== 'SYNCED'
    ).length;

    if (syncedCount > 0 || failedCount > 0) {
      if (syncedCount > 0) {
        logActivity(db, 'SYSTEM', 'GOOGLE_DRIVE', 'SYNC_PENDING_FILES', `Uploaded ${syncedCount} pending file(s) to private Google Drive.`);
      }
      saveDb(db);
    }
    return { syncedCount, failedCount, remainingPending, errors };
  });
}

async function generateOilInvoicePdf(
  db: FledxDatabase,
  oilRow: Record<string, unknown>,
  rider: Record<string, unknown>,
  bike: Record<string, unknown>,
  nextServiceKm: number
): Promise<{ invoiceNumber: string; fileId: string }> {
  const invoiceNumber = `INV-${todayDubai().replace(/-/g, '')}-${crypto.randomInt(1000, 9999)}`;
  const fileName = `${invoiceNumber}.pdf`;
  const diskPath = path.join(FOLDERS.OIL_INVOICES, fileName);
  const fileId = generateId('INVFILE');

  const oilStatus = String(oilRow.OilStatus || (Number(oilRow.PenaltyAmount || 0) > 0 ? 'PENALTY_30_AED' : 'NORMAL'));
  const statusColor =
    oilStatus === 'PENALTY_30_AED' ? '#DC2626' : oilStatus === 'WARNING' ? '#D97706' : '#16A34A';

  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const stream = fs.createWriteStream(diskPath);
    doc.pipe(stream);

    doc.rect(0, 0, doc.page.width, 102).fill('#102139');
    doc.fillColor('#FFFFFF').fontSize(22).text('FLEDX DELIVERY SERVICE', 40, 26);
    doc.fillColor('#16C5AC').fontSize(11).text('OFFICIAL OIL CHANGE SERVICE INVOICE', 40, 56);
    doc.fillColor('#FFFFFF').fontSize(10).text(`Invoice: ${invoiceNumber}`, 360, 30, { align: 'right', width: 195 });
    doc.text(`Issued: ${nowDubai()}`, 360, 48, { align: 'right', width: 195 });
    doc.fillColor('#16C5AC').text(`Status: ${oilStatus.replace(/_/g, ' ')}`, 360, 66, { align: 'right', width: 195 });

    // Optional Rider Photo on top-right below header
    const photoFileId = String(rider.ProfilePhotoFileID || '');
    const photoMeta = photoFileId ? db.Files[photoFileId] : null;
    if (photoMeta && fs.existsSync(photoMeta.filePath) && photoMeta.mimeType !== 'application/pdf') {
      try {
        doc.image(photoMeta.filePath, 470, 120, { fit: [84, 84] });
      } catch {
        // Skip unsupported image decode in PDFKit gracefully
      }
    }

    doc.fillColor('#102139').fontSize(13).text('Rider, Bike & Full KM Details', 40, 124);
    doc.moveTo(40, 144).lineTo(455, 144).stroke('#E2E8F0');

    const rows: Array<[string, string]> = [
      ['Rider Full Name', `${rider.FullName}`],
      ['Rider ID & Mobile', `${rider.RiderID} · ${rider.Mobile}`],
      ['Project & Work Location', `${rider.Project} · ${rider.WorkLocation}`],
      ['Bike ID & Plate Number', `${bike.BikeID} · ${bike.RegistrationNumber}`],
      ['Bike Brand, Model & Owner', `${bike.BikeBrand} ${bike.BikeModel || ''} · ${bike.BikeOwner}`],
      ['Old KM (Last Service Date)', `${oilRow.PreviousServiceKM} KM (${oilRow.PreviousServiceDate || 'Latest'})`],
      ['Current Submitted KM', `${oilRow.SubmittedKM} KM`],
      ['Total KM Driven', `${Number(oilRow.SubmittedKM) - Number(oilRow.PreviousServiceKM)} KM`],
      ['Normal Target (Old + 1,500)', `${Number(oilRow.PreviousServiceKM) + 1500} KM`],
      ['Next Oil Change KM (Current + 1,500)', `${nextServiceKm} KM`],
      ['Oil Change Status', oilStatus.replace(/_/g, ' ')],
      [
        'Penalty Amount',
        Number(oilRow.PenaltyAmount || 0) > 0
          ? `${oilRow.PenaltyAmount} AED (Late oil change >= +1,600 KM)`
          : '0 AED',
      ],
      ['Approved By Admin', String(oilRow.ApprovedBy || 'FLEDX Admin')],
    ];

    let y = 160;
    for (const [k, v] of rows) {
      doc.fillColor('#64748B').fontSize(10).text(k, 40, y);
      doc.fillColor(k === 'Oil Change Status' ? statusColor : '#102139').fontSize(11).text(v, 240, y);
      doc.moveTo(40, y + 20).lineTo(555, y + 20).stroke('#F1F5F9');
      y += 28;
    }

    doc.fillColor('#64748B').fontSize(9).text(
      'Generated privately by FLEDX Rider Management System (Asia/Dubai).',
      40,
      y + 24
    );
    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', (e) => reject(e));
  });

  db.Files[fileId] = {
    filePath: diskPath,
    fileName,
    mimeType: 'application/pdf',
    ownerType: 'RIDER',
    ownerId: String(rider.RiderID),
  };
  registerFileRecord(db, fileId, fileName, {
    fileType: 'OIL_CHANGE_INVOICE',
    relatedRecordId: String(oilRow.Request_ID || oilRow.RequestID || invoiceNumber),
    relatedRiderId: String(rider.RiderID),
    relatedBikeId: String(bike.BikeID || ''),
    uploadedBy: String(oilRow.ApprovedBy || 'SYSTEM'),
    documentStatus: 'ACTIVE',
  });
  return { invoiceNumber, fileId };
}

function logActivity(db: FledxDatabase, userType: string, userId: string, action: string, description: string) {
  db.Activity_Logs.push({
    LogID: generateId('LOG'),
    UserType: userType,
    UserID: userId,
    Action: action,
    Description: description,
    Timestamp: nowDubai(),
  });
}

function addNotification(
  db: FledxDatabase,
  riderId: string,
  title: string,
  message: string,
  type: string,
  dedupeKey?: string
) {
  db.Notifications.push({
    NotificationID: generateId('NTF'),
    RiderID: riderId,
    Title: title,
    Message: message,
    NotificationType: type,
    IsRead: 'FALSE',
    CreatedAt: nowDubai(),
    ...(dedupeKey ? { DedupeKey: dedupeKey } : {}),
  });
}

export function runDailyMulkiyaExpiryCheck(existingDb?: FledxDatabase): {
  checkedBikes: number;
  notificationsCreated: number;
  alerts: Array<Record<string, unknown>>;
} {
  const db = existingDb || loadDb();
  const today = todayDubai();
  const activeAssignments = (db.Live_Assigned_Bikes || []).filter((a) => a.AssignmentStatus === 'ACTIVE');
  const assignedRiderByBike = new Map<string, string>();
  for (const a of activeAssignments) {
    assignedRiderByBike.set(String(a.BikeID).toUpperCase(), String(a.RiderID));
  }

  let notificationsCreated = 0;
  const alerts: Array<Record<string, unknown>> = [];

  for (const bike of db.Bikes || []) {
    const bikeId = String(bike.BikeID || '').toUpperCase();
    const plate = String(bike.RegistrationNumber || bikeId);
    const info = computeMulkiyaExpiryInfo(bike.MulkiyaExpiry, bike.MulkiyaFileID);
    const assignedRiderId = assignedRiderByBike.get(bikeId) || '';

    if (info.Mulkiya_Status !== 'VALID') {
      alerts.push({
        BikeID: bike.BikeID,
        RegistrationNumber: plate,
        BikeBrand: bike.BikeBrand || '',
        AssignedRiderID: assignedRiderId,
        Mulkiya_Expiry_Date: info.Mulkiya_Expiry_Date,
        Mulkiya_Status: info.Mulkiya_Status,
        Days_To_Expiry: info.Days_To_Expiry,
        Indicator_Color: info.Indicator_Color,
        Mulkiya_Drive_File_ID: String(bike.MulkiyaFileID || ''),
      });
    }

    if (info.Days_To_Expiry === null) continue;
    const days = info.Days_To_Expiry;
    let milestone = '';
    let title = '';
    let message = '';

    if (days < 0) {
      milestone = `EXPIRED_${today}`;
      title = `Mulkiya EXPIRED: ${plate}`;
      message = `Bike ${bike.BikeID} (${plate}) Mulkiya expired ${Math.abs(days)} day(s) ago on ${info.Mulkiya_Expiry_Date}. Immediate renewal required.`;
    } else if (days === 0) {
      milestone = `EXPIRY_DAY_${info.Mulkiya_Expiry_Date}`;
      title = `URGENT: Mulkiya Expires TODAY (${plate})`;
      message = `Bike ${bike.BikeID} (${plate}) Mulkiya expires today (${info.Mulkiya_Expiry_Date}).`;
    } else if (days <= 7) {
      milestone = `URGENT_7D_${info.Mulkiya_Expiry_Date}`;
      title = `URGENT: Mulkiya Expires in ${days} Day${days === 1 ? '' : 's'} (${plate})`;
      message = `Bike ${bike.BikeID} (${plate}) Mulkiya expires on ${info.Mulkiya_Expiry_Date} (${days} day(s) left).`;
    } else if (days <= 30) {
      milestone = `EXPIRING_30D_${info.Mulkiya_Expiry_Date}`;
      title = `Mulkiya Expiring in ${days} Days (${plate})`;
      message = `Bike ${bike.BikeID} (${plate}) Mulkiya expires on ${info.Mulkiya_Expiry_Date} (${days} day(s) remaining).`;
    } else {
      continue;
    }

    const adminKey = `ADMIN|${bikeId}|${milestone}`;
    const alreadyAdmin = (db.Notifications || []).some((n) => String(n.DedupeKey || '') === adminKey);
    if (!alreadyAdmin) {
      addNotification(db, 'ADMIN', title, message, `MULKIYA_${info.Mulkiya_Status}`, adminKey);
      notificationsCreated++;
    }

    if (assignedRiderId) {
      const riderKey = `${assignedRiderId.toUpperCase()}|${bikeId}|${milestone}`;
      const alreadyRider = (db.Notifications || []).some((n) => String(n.DedupeKey || '') === riderKey);
      if (!alreadyRider) {
        addNotification(db, assignedRiderId, title, message, `MULKIYA_${info.Mulkiya_Status}`, riderKey);
        notificationsCreated++;
      }
    }
  }

  if (notificationsCreated > 0 && !existingDb) {
    saveDb(db);
  }
  return {
    checkedBikes: (db.Bikes || []).length,
    notificationsCreated,
    alerts,
  };
}

export interface AuthorizedFileRecord {
  fileId: string;
  filePath: string;
  fileName: string;
  mimeType: string;
  driveFileId: string;
  driveSyncStatus: string;
  uploadError: string;
  fileUrl: string;
  uploadDate: string;
  bikeNumber: string;
  riderId: string;
  oilChangeRecordId: string;
  hasLocalDiskFile: boolean;
}

export function getAuthorizedFileRecord(rawFileId: string, token: string): AuthorizedFileRecord | null {
  const db = loadDb();
  const sess = db.Sessions[token];
  if (!sess || Date.now() > sess.expiresAt) return null;

  const lookupId = String(rawFileId || '').trim();
  if (!lookupId) return null;

  // Match by File_ID OR real Google DRIVE_FILE_ID from Sheet links (?openFile=<DriveFileID>)
  let resolvedFileId = lookupId;
  let reg = (db.File_Registry || []).find(
    (f) => String(f.File_ID || '') === lookupId || String(f.DRIVE_FILE_ID || '') === lookupId
  );
  if (reg && String(reg.File_ID || '')) {
    resolvedFileId = String(reg.File_ID);
  }
  const meta = db.Files[resolvedFileId];
  if (!meta && (!reg || !reg.DRIVE_FILE_ID)) return null;

  const resolvedDiskPath = meta?.filePath ? path.resolve(meta.filePath) : '';
  const hasLocalDiskFile = Boolean(
    resolvedDiskPath && resolvedDiskPath.startsWith(STORAGE_ROOT + path.sep) && fs.existsSync(resolvedDiskPath)
  );
  if (!hasLocalDiskFile && !String(meta?.driveFileId || reg?.DRIVE_FILE_ID || '').trim()) {
    return null;
  }

  const ownerType = String(meta?.ownerType || reg?.File_Type || 'OTHER_DOCUMENT');
  const ownerId = String(meta?.ownerId || reg?.Related_Record_ID || '');
  const oilRecordId = String(reg?.OIL_CHANGE_RECORD_ID || (ownerType === 'OIL_INVOICE' ? ownerId : '') || '');
  const regRiderId = String(reg?.RIDER_ID || reg?.Related_Rider_ID || '');
  const regUploadedBy = String(reg?.Uploaded_By || '');

  const buildResult = (): AuthorizedFileRecord => ({
    fileId: resolvedFileId,
    filePath: hasLocalDiskFile ? resolvedDiskPath : '',
    fileName: String(meta?.fileName || reg?.FILE_NAME || reg?.File_Name || resolvedFileId),
    mimeType: String(meta?.mimeType || reg?.Mime_Type || 'application/octet-stream'),
    driveFileId: String(meta?.driveFileId || reg?.DRIVE_FILE_ID || '').trim(),
    driveSyncStatus: String(reg?.Upload_Status || meta?.driveSyncStatus || 'PENDING_DRIVE_UPLOAD'),
    uploadError: String(reg?.Upload_Error || meta?.driveUploadError || ''),
    fileUrl: String(reg?.FILE_URL || buildAdminFileUrl(resolvedFileId)),
    uploadDate: String(reg?.UPLOAD_DATE || reg?.Uploaded_At || meta?.uploadedAt || ''),
    bikeNumber: String(reg?.BIKE_NUMBER || ''),
    riderId: regRiderId,
    oilChangeRecordId: oilRecordId,
    hasLocalDiskFile,
  });

  if (sess.type === 'ADMIN') return buildResult();

  if (sess.type === 'RIDER') {
    const riderIdUpper = String(sess.subjectId).toUpperCase();
    if (ownerType === 'BIKE') {
      const active = getActiveBikeForRider(db, sess.subjectId);
      if (active && active.BikeID === ownerId) return buildResult();
      return null;
    }
    if (
      (ownerType === 'RIDER' || ownerType === 'PARTS_REQUEST_PHOTO' || ownerType === 'REPAIR_REQUEST_PHOTO') &&
      String(ownerId).toUpperCase() === riderIdUpper
    ) {
      return buildResult();
    }
    if (ownerType === 'OIL_INVOICE' || ownerType === 'OIL_CHANGE_ATTACHMENT' || oilRecordId) {
      const targetOilId = oilRecordId || ownerId;
      const matchesRiderOil = (db.Oil_Change || []).some((o) => {
        const isReqMatch =
          String(o.Request_ID || o.RequestID) === targetOilId ||
          String(o.Invoice_Drive_File_ID || '') === resolvedFileId ||
          (Array.isArray(o.Attachment_File_IDs) && (o.Attachment_File_IDs as unknown[]).map(String).includes(resolvedFileId));
        if (!isReqMatch || String(o.Rider_ID || o.RiderID).toUpperCase() !== riderIdUpper) return false;
        const isCompleted = mapLegacyOilStatus(String(o.Workflow_Status || o.RequestStatus || '')) === 'COMPLETED';
        const uploadedByThisRider = regUploadedBy.toUpperCase() === riderIdUpper;
        return isCompleted || uploadedByThisRider;
      });
      if (matchesRiderOil) return buildResult();
    }
  }

  if (sess.type === 'OIL_MECHANIC' || sess.type === 'MECHANIC') {
    const mechId = String(sess.subjectId).toUpperCase();
    const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === mechId);
    if (!mech || String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
      return null;
    }
    if (ownerType === 'OIL_INVOICE' || ownerType === 'OIL_CHANGE_ATTACHMENT' || oilRecordId) {
      const targetOilId = oilRecordId || ownerId;
      const ownsJob = (db.Oil_Change || []).some(
        (o) =>
          (String(o.Request_ID || o.RequestID) === targetOilId ||
            String(o.Invoice_Drive_File_ID || '') === resolvedFileId ||
            (Array.isArray(o.Attachment_File_IDs) && (o.Attachment_File_IDs as unknown[]).map(String).includes(resolvedFileId))) &&
          String(o.Mechanic_ID || '').toUpperCase() === mechId
      );
      if (ownsJob) return buildResult();
      return null;
    }
    // Strict isolation: OIL_CHANGE_MECHANIC only accesses OIL_INVOICE/OIL attachments of assigned requests
    if (sess.type === 'OIL_MECHANIC' || String(mech.Role || '').toUpperCase() === 'OIL_CHANGE_MECHANIC') {
      return null;
    }
    if (ownerType === 'MECHANIC' && String(ownerId).toUpperCase() === mechId) {
      return buildResult();
    }
    if (ownerType === 'BIKE') {
      const hasJob = (db.Mechanic_Jobs || []).some(
        (j) => String(j.MechanicID).toUpperCase() === mechId && j.BikeID === ownerId
      );
      if (hasJob) return buildResult();
    }
  }
  return null;
}

export function getAuthorizedFile(fileId: string, token: string): { filePath: string; fileName: string; mimeType: string } | null {
  const rec = getAuthorizedFileRecord(fileId, token);
  if (!rec || !rec.hasLocalDiskFile) return null;
  return { filePath: rec.filePath, fileName: rec.fileName, mimeType: rec.mimeType };
}

export async function dispatchFledxAction(payload: Record<string, unknown>): Promise<ApiResult> {
  const action = String(payload.action || '').trim();
  try {
    switch (action) {
      case 'getDropdownData': {
        const db = loadDb();
        return ok('Dropdowns loaded.', {
          projects: db.Projects.filter((p) => isNotDeleted(p) && String(p.IsActive).toUpperCase() === 'TRUE').map((p) => p.ProjectName),
          bikeBrands: db.Bike_Brands.filter((b) => isNotDeleted(b) && String(b.IsActive).toUpperCase() === 'TRUE').map((b) => b.BrandName),
          bikeOwners: db.Bike_Owners.filter((o) => isNotDeleted(o) && String(o.IsActive).toUpperCase() === 'TRUE').map((o) => o.OwnerName),
          workLocations: db.Work_Locations.filter((l) => isNotDeleted(l) && String(l.IsActive).toUpperCase() === 'TRUE').map((l) => l.LocationName),
        });
      }

      case 'getPublicAppConfig': {
        const db = loadDb();
        const pollRow = (db.Settings || []).find((s) => s.SettingKey === 'POLLING_INTERVAL_SECONDS');
        const pollingIntervalSeconds = Math.max(10, Math.min(300, Number(pollRow?.SettingValue || 30) || 30));
        return ok('Public config loaded.', { pollingIntervalSeconds, timezone: 'Asia/Dubai' });
      }

      case 'registerRider': {
        return await withLock(() => {
          const db = loadDb();
          const fullName = String(payload.FullName || '').trim();
          const riderId = String(payload.RiderID || '').replace(/\s+/g, '').toUpperCase();
          const mobile = String(payload.Mobile || '').trim();
          const email = String(payload.Email || '').trim();
          const project = String(payload.Project || '').trim();
          const bikeBrand = String(payload.BikeBrand || '').trim();
          const bikeOwner = String(payload.BikeOwner || '').trim();
          const workLocation = String(payload.WorkLocation || '').trim();
          const pin = String(payload.PIN || '').trim();
          const confirmPin = String(payload.ConfirmPIN || '').trim();

          if (!fullName || !riderId || !mobile || !pin) {
            return err('Full Name, Rider ID, Mobile Number, and PIN are required.');
          }
          if (pin.length < 4 || !/^\d+$/.test(pin)) return err('PIN must be at least 4 numeric digits.');
          if (pin !== confirmPin) return err('PIN and Confirm PIN do not match.');
          if (db.Riders.some((r) => String(r.RiderID).trim().toUpperCase() === riderId)) {
            return err(`Rider ID "${riderId}" is already registered.`);
          }

          let profilePhotoFileId = '';
          if (payload.PhotoBase64 && payload.PhotoMimeType) {
            const mime = String(payload.PhotoMimeType);
            if (!mime.startsWith('image/')) {
              return err('Profile photo must be an image file (JPEG, PNG, or WEBP).');
            }
            profilePhotoFileId = savePrivateFile(
              db,
              FOLDERS.RIDER_PROFILE_PHOTOS,
              riderId,
              `${riderId}_PROFILE_${String(payload.PhotoFileName || 'photo.jpg')}`,
              mime,
              String(payload.PhotoBase64),
              'RIDER',
              riderId,
              {
                fileType: 'RIDER_PROFILE_PHOTO',
                relatedRecordId: riderId,
                relatedRiderId: riderId,
                uploadedBy: riderId,
                documentStatus: 'ACTIVE',
              }
            );
          }

          const ts = nowDubai();
          const bikeNumber = String(payload.BikeNumber || '').trim().toUpperCase();
          if (bikeNumber) {
            const matchedBike = db.Bikes.find(
              (b) =>
                String(b.BikeID).toUpperCase() === bikeNumber ||
                String(b.RegistrationNumber).toUpperCase().replace(/\s+/g, '') === bikeNumber.replace(/\s+/g, '')
            );
            if (matchedBike) {
              matchedBike.BikeStatus = 'ASSIGNED';
              matchedBike.UpdatedAt = ts;
              db.Live_Assigned_Bikes.push({
                AssignmentID: generateId('ASN'),
                RiderID: riderId,
                RiderName: fullName,
                BikeID: matchedBike.BikeID,
                BikeBrand: matchedBike.BikeBrand || bikeBrand,
                RegistrationNumber: matchedBike.RegistrationNumber,
                WorkLocation: workLocation || matchedBike.WorkLocation,
                AssignedDate: ts,
                AssignmentStatus: 'ACTIVE',
                UpdatedAt: ts,
              });
            } else {
              const newBikeId = generateId('BIKE');
              db.Bikes.push({
                BikeID: newBikeId,
                BikeBrand: bikeBrand || 'Honda 150',
                BikeModel: '',
                RegistrationNumber: bikeNumber,
                ChassisNumber: '',
                EngineNumber: '',
                CurrentKM: '0',
                BikeStatus: 'ASSIGNED',
                BikeOwner: bikeOwner || 'FLEDX Delivery Service',
                WorkLocation: workLocation || 'Abu Dhabi',
                ParkingLocation: '',
                MulkiyaFileID: '',
                MulkiyaExpiry: '',
                CreatedAt: ts,
                UpdatedAt: ts,
              });
              db.Live_Assigned_Bikes.push({
                AssignmentID: generateId('ASN'),
                RiderID: riderId,
                RiderName: fullName,
                BikeID: newBikeId,
                BikeBrand: bikeBrand || 'Honda 150',
                RegistrationNumber: bikeNumber,
                WorkLocation: workLocation || 'Abu Dhabi',
                AssignedDate: ts,
                AssignmentStatus: 'ACTIVE',
                UpdatedAt: ts,
              });
            }
          }

          db.Riders.push({
            RiderID: riderId,
            FullName: fullName,
            Mobile: mobile,
            Email: email,
            Project: project,
            BikeBrand: bikeBrand,
            BikeOwner: bikeOwner,
            WorkLocation: workLocation,
            ProfilePhotoFileID: profilePhotoFileId,
            PINHash: hashSecret(pin),
            Status: 'PENDING',
            RegistrationDate: ts,
            ApprovedBy: '',
            ApprovalDate: '',
            RejectionReason: '',
            LastLogin: '',
            CreatedAt: ts,
            UpdatedAt: ts,
          });
          logActivity(db, 'RIDER', riderId, 'REGISTER', `New rider registered (pending Admin approval): ${fullName}.${bikeNumber ? ` Bike: ${bikeNumber}` : ''}`);
          saveDb(db);
          return ok('Registration submitted! Please wait for Admin approval before logging in.', {
            RiderID: riderId,
            Status: 'PENDING',
            ProfilePhotoFileID: profilePhotoFileId,
          });
        });
      }

      case 'loginRider': {
        const db = loadDb();
        const riderId = String(payload.RiderID || '').replace(/\s+/g, '').toUpperCase();
        const pin = String(payload.PIN || '').trim();
        if (!riderId || !pin) return err('Rider ID and PIN are required.');

        const rider = db.Riders.find((r) => String(r.RiderID).toUpperCase() === riderId);
        if (!rider || !verifySecret(pin, rider.PINHash)) return err('Invalid Rider ID or PIN.');

        const riderStatus = String(rider.Status || '').trim().toUpperCase();
        if (riderStatus === 'PENDING') {
          return err('Your registration is awaiting Admin approval.', { status: 'PENDING' });
        }
        if (riderStatus === 'REJECTED') {
          return err(`Registration rejected${rider.RejectionReason ? `: ${rider.RejectionReason}` : '.'}`, { status: 'REJECTED' });
        }
        if (riderStatus === 'SUSPENDED') {
          return err('Your account has been suspended. Please contact FLEDX Admin.', { status: 'SUSPENDED' });
        }
        if (riderStatus !== 'APPROVED') {
          return err('Account status does not permit login.');
        }

        const sess = createSession(db, 'RIDER', riderId);
        rider.LastLogin = nowDubai();
        rider.UpdatedAt = rider.LastLogin;
        logActivity(db, 'RIDER', riderId, 'LOGIN', 'Rider logged in.');
        saveDb(db);
        return ok('Login successful.', { token: sess.token, expiresAt: sess.expiresAt, rider: sanitizeRider(rider) });
      }

      case 'validateSession': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        return ok('Session valid.', { rider: sanitizeRider(rider) });
      }

      case 'logoutRider': {
        const db = loadDb();
        if (typeof payload.token === 'string' && db.Sessions[payload.token]) {
          delete db.Sessions[payload.token];
          saveDb(db);
        }
        return ok('Logged out.', null);
      }

      case 'adminLogin': {
        const db = loadDb();
        const email = String(payload.AdminEmail || '').trim().toLowerCase();
        const password = String(payload.Password || '').trim();
        const admin = db.Admin_Users.find((a) => String(a.AdminEmail).toLowerCase() === email);
        if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE' || !verifySecret(password, admin.PasswordHash)) {
          return err('Invalid Admin email or password.');
        }
        const sess = createSession(db, 'ADMIN', String(admin.AdminID));
        logActivity(db, 'ADMIN', String(admin.AdminID), 'ADMIN_LOGIN', `Admin ${admin.AdminEmail} logged in.`);
        saveDb(db);
        return ok('Admin login successful.', {
          token: sess.token,
          expiresAt: sess.expiresAt,
          admin: {
            AdminID: admin.AdminID,
            AdminName: admin.AdminName,
            AdminEmail: admin.AdminEmail,
            Role: admin.Role,
          },
        });
      }

      case 'validateAdminSession': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token);
        return ok('Admin session valid.', {
          admin: {
            AdminID: admin.AdminID,
            AdminName: admin.AdminName,
            AdminEmail: admin.AdminEmail,
            Role: admin.Role,
          },
        });
      }

      case 'getRiderDashboard': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const riderId = String(rider.RiderID);
        const riderIdUpper = riderId.trim().toUpperCase();
        const assignedBike = getActiveBikeForRider(db, riderId);
        const unreadNotifRows = db.Notifications.filter(
          (n) => n.RiderID === riderId && String(n.IsRead).toUpperCase() !== 'TRUE'
        );
        const unreadNotifications = unreadNotifRows.length;
        const latestNotification = unreadNotifRows.length > 0 ? unreadNotifRows[unreadNotifRows.length - 1] : null;
        const unreadChatCount = db.Chat_Messages.filter(
          (m) => m.RiderID === riderId && m.SenderType === 'ADMIN' && String(m.IsRead).toUpperCase() !== 'TRUE'
        ).length;
        const myPenaltyRows = (db.Penalty_Records || []).filter(
          (p) => isNotDeleted(p) && String(p.RiderID || '').trim().toUpperCase() === riderIdUpper
        );
        const penaltySummary = computeRiderPenaltySummary(myPenaltyRows);
        return ok('Dashboard loaded.', {
          rider: sanitizeRider(rider),
          assignedBike,
          unreadNotifications,
          latestNotification,
          unreadChatCount,
          penaltySummary,
        });
      }

      case 'getMyPenalties': {
        const db = loadDb();
        // Enforce strict rider ownership via verified session token (ignores any client-supplied RiderID)
        const { rider } = requireRider(db, payload.token);
        const riderIdUpper = String(rider.RiderID || '').trim().toUpperCase();
        const seenIds = new Set<string>();
        const riderPenalties = (db.Penalty_Records || [])
          .filter((p) => isNotDeleted(p) && String(p.RiderID || '').trim().toUpperCase() === riderIdUpper)
          .map((p) => normalizePenaltyRecord(p))
          .filter((p) => {
            const id = String(p.PenaltyID || '');
            if (!id) return true;
            if (seenIds.has(id)) return false;
            seenIds.add(id);
            return true;
          })
          .sort((a, b) => {
            const da = String(a.PenaltyDate || a.CreatedAt || '');
            const dbDate = String(b.PenaltyDate || b.CreatedAt || '');
            return dbDate.localeCompare(da) || String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || ''));
          });
        const summary = computeRiderPenaltySummary(riderPenalties);
        return ok('Rider penalties loaded.', {
          riderId: riderIdUpper,
          penalties: riderPenalties,
          summary,
        });
      }

      case 'getRiderProfile': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        return ok('Profile loaded.', sanitizeRider(rider));
      }

      case 'updateRiderProfile': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        if (payload.FullName !== undefined) rider.FullName = String(payload.FullName).trim();
        if (payload.Mobile !== undefined) rider.Mobile = String(payload.Mobile).trim();
        if (payload.Project !== undefined) rider.Project = String(payload.Project).trim();
        if (payload.BikeBrand !== undefined) rider.BikeBrand = String(payload.BikeBrand).trim();
        if (payload.BikeOwner !== undefined) rider.BikeOwner = String(payload.BikeOwner).trim();
        if (payload.WorkLocation !== undefined) rider.WorkLocation = String(payload.WorkLocation).trim();
        rider.UpdatedAt = nowDubai();
        logActivity(db, 'RIDER', String(rider.RiderID), 'PROFILE_UPDATE', 'Rider updated profile details.');
        saveDb(db);
        return ok('Profile updated successfully.', sanitizeRider(rider));
      }

      case 'uploadProfilePhoto': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const fileName = String(payload.FileName || 'profile.jpg');
        const mimeType = String(payload.MimeType || '');
        const base64Data = String(payload.Base64Data || '');
        if (!base64Data || !mimeType.startsWith('image/')) {
          return err('Please upload a valid JPEG/PNG/WEBP profile photo.');
        }
        const rid = String(rider.RiderID);
        const uploaded = await savePrivateFileWithDriveSync(
          db,
          FOLDERS.RIDER_PROFILE_PHOTOS,
          rid,
          `${rid}_PROFILE_${fileName}`,
          mimeType,
          base64Data,
          'RIDER',
          rid,
          {
            fileType: 'RIDER_PROFILE_PHOTO',
            mimeType,
            relatedRecordId: rid,
            relatedRiderId: rid,
            uploadedBy: rid,
            documentStatus: 'ACTIVE',
          }
        );
        rider.ProfilePhotoFileID = uploaded.fileId;
        rider.UpdatedAt = nowDubai();
        logActivity(db, 'RIDER', rid, 'PROFILE_PHOTO_UPDATE', `Updated profile photo (${uploaded.fileId}).`);
        saveDb(db);
        return ok('Profile photo uploaded successfully.', {
          ProfilePhotoFileID: uploaded.fileId,
          DRIVE_FILE_ID: uploaded.driveFileId,
          FILE_URL: uploaded.fileUrl,
          Upload_Status: uploaded.driveSyncStatus,
          Upload_Error: uploaded.uploadError,
          rider: sanitizeRider(rider),
        });
      }

      case 'getCurrentAssignedBike': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        return ok('Assigned bike loaded.', getActiveBikeForRider(db, String(rider.RiderID)));
      }

      case 'getBikeMulkiya': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const active = getActiveBikeForRider(db, String(rider.RiderID));
        if (!active) return err('No active bike assigned. Mulkiya access restricted.');
        const bike = db.Bikes.find((b) => b.BikeID === active.BikeID);
        if (!bike || !bike.MulkiyaFileID) return err('Mulkiya has not been uploaded for this bike yet.');
        const info = computeMulkiyaExpiryInfo(bike.MulkiyaExpiry, bike.MulkiyaFileID);
        const fid = String(bike.MulkiyaFileID);
        return ok('Mulkiya authorized.', {
          BikeID: bike.BikeID,
          RegistrationNumber: bike.RegistrationNumber,
          MulkiyaExpiry: bike.MulkiyaExpiry,
          MulkiyaFileID: fid,
          Mulkiya_Expiry_Date: info.Mulkiya_Expiry_Date,
          Mulkiya_Status: info.Mulkiya_Status,
          Days_To_Expiry: info.Days_To_Expiry,
          Indicator_Color: info.Indicator_Color,
          Mulkiya_Drive_File_ID: fid,
          Mulkiya_View_Link: `/api/files/${fid}`,
        });
      }

      case 'getBikeHistory': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const rid = String(rider.RiderID);
        return ok('Bike history loaded.', {
          handovers: db.Handover.filter((h) => h.RiderID === rid).reverse(),
          receivings: db.Receiving.filter((r) => r.RiderID === rid).reverse(),
        });
      }

      case 'uploadDocument': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const docType = String(payload.DocumentType || '').trim().toUpperCase();
        if (!['EMIRATES_ID', 'DRIVING_LICENCE'].includes(docType)) {
          return err('Riders can only upload EMIRATES_ID or DRIVING_LICENCE.');
        }
        const fileName = String(payload.FileName || 'document.jpg');
        const mimeType = String(payload.MimeType || '');
        const base64Data = String(payload.Base64Data || '');
        const expiryDate = String(payload.ExpiryDate || '').trim();
        if (!base64Data || !mimeType) return err('File data and MIME type are required.');

        const rid = String(rider.RiderID);
        const docId = generateId('DOC');
        const uploaded = await savePrivateFileWithDriveSync(
          db,
          FOLDERS.RIDER_DOCS,
          rid,
          `${rid}_${docType}_${fileName}`,
          mimeType,
          base64Data,
          'RIDER',
          rid,
          {
            fileType: docType,
            mimeType,
            relatedRecordId: docId,
            relatedRiderId: rid,
            uploadedBy: rid,
            documentStatus: 'PENDING',
          }
        );
        const fileId = uploaded.fileId;
        const ts = nowDubai();
        db.Documents.push({
          DocumentID: docId,
          RiderID: rid,
          BikeID: '',
          DocumentType: docType,
          DriveFileID: fileId,
          DRIVE_FILE_ID: uploaded.driveFileId,
          File_ID: fileId,
          Drive_View_Link: uploaded.fileUrl,
          Drive_Download_Link: `/api/files/${fileId}?download=1`,
          FileName: fileName,
          UploadDate: ts,
          ExpiryDate: expiryDate,
          ReviewStatus: 'PENDING',
          Document_Status: 'PENDING',
          IsReplaced: 'FALSE',
          AdminRemarks: '',
          ReviewedBy: '',
          ReviewedAt: '',
        });
        logActivity(db, 'RIDER', rid, 'DOCUMENT_UPLOAD', `Uploaded ${docType} (${docId}).`);
        saveDb(db);
        return ok(
          uploaded.driveSyncStatus === 'SYNCED'
            ? 'Document uploaded & synced to private Google Drive.'
            : 'Document saved in private vault (Google Drive sync pending admin connection).',
          {
            DocumentID: docId,
            File_ID: fileId,
            DRIVE_FILE_ID: uploaded.driveFileId,
            FILE_URL: uploaded.fileUrl,
            Upload_Status: uploaded.driveSyncStatus,
            Upload_Error: uploaded.uploadError,
            Drive_View_Link: `/api/files/${fileId}`,
            ReviewStatus: 'PENDING',
          }
        );
      }

      case 'getMyDocuments': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const docs = db.Documents.filter(
          (d) =>
            d.RiderID === rider.RiderID &&
            d.DocumentType !== 'MULKIYA' &&
            String(d.IsReplaced || '').toUpperCase() !== 'TRUE'
        )
          .map((d) => enrichDocumentRecord(db, d))
          .reverse();
        return ok('Documents loaded.', docs);
      }

      case 'getOilChangeStatus': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const bike = getActiveBikeForRider(db, String(rider.RiderID));
        if (!bike) return ok('No active bike assigned.', { hasBike: false, rider: sanitizeRider(rider) });
        return ok('Oil change status loaded.', {
          hasBike: true,
          rider: sanitizeRider(rider),
          bike,
          rules: computeOilThresholds(db, String(bike.BikeID), String(bike.RegistrationNumber), bike.CurrentKM),
        });
      }

      case 'submitOilChangeRequest': {
        return await withLock(async () => {
          const db = loadDb();
          const { rider } = requireRider(db, payload.token);
          const rawKm = payload.Submitted_Current_KM ?? payload.SubmittedKM;
          const submittedKm = Number(rawKm);
          if (rawKm === '' || rawKm === undefined || rawKm === null || !Number.isFinite(submittedKm) || submittedKm < 0) {
            return err('Enter a valid numeric current KM.');
          }
          const bike = getActiveBikeForRider(db, String(rider.RiderID));
          if (!bike) return err('No active bike assigned to your account.');

          // Security rule: never allow requesting for another rider's bike
          if (payload.BikeID && String(payload.BikeID).trim().toUpperCase() !== String(bike.BikeID).toUpperCase()) {
            return err('FORBIDDEN: You can only request an oil change for your currently assigned bike.');
          }

          const rules = computeOilThresholds(db, String(bike.BikeID), String(bike.RegistrationNumber), bike.CurrentKM);
          if (rules.hasActiveRequest && !rules.allowDuplicateRequests) {
            return err('An active oil change request already exists for this bike. Please wait until it is completed or rejected.');
          }
          if (submittedKm < rules.lastApprovedKm) {
            return err(
              `Current KM (${submittedKm.toLocaleString()}) cannot be lower than Last Approved Oil Change KM (${rules.lastApprovedKm.toLocaleString()}).`
            );
          }

          const diffKm = submittedKm - rules.lastApprovedKm;
          const reqId = generateId('OIL');
          const ts = nowDubai();
          const reqDate = ts.slice(0, 10);
          const reqTime = ts.slice(11, 19);

          const record: Record<string, unknown> = {
            Request_ID: reqId,
            RequestID: reqId,
            Rider_ID: rider.RiderID,
            RiderID: rider.RiderID,
            Rider_Name: rider.FullName,
            RiderName: rider.FullName,
            Bike_ID: bike.BikeID,
            BikeID: bike.BikeID,
            Registration_Number: bike.RegistrationNumber,
            RegistrationNumber: bike.RegistrationNumber,
            BIKE_NUMBER: String(bike.RegistrationNumber || bike.BikeID),
            RIDER_ID: String(rider.RiderID),
            OIL_CHANGE_RECORD_ID: reqId,
            Submitted_Current_KM: submittedKm,
            SubmittedKM: submittedKm,
            Last_Approved_Service_KM: rules.lastApprovedKm,
            PreviousServiceKM: rules.lastApprovedKm,
            PreviousServiceDate: rules.lastApprovedDate,
            KM_Difference: diffKm,
            DrivenKM: diffKm,
            Request_Date: reqDate,
            Request_Time: reqTime,
            RequestDate: ts,
            Workflow_Status: 'PENDING_ADMIN_APPROVAL',
            RequestStatus: 'PENDING_ADMIN_APPROVAL',
            Admin_Status: 'PENDING',
            Admin_ID: '',
            Admin_Approval_Date: '',
            Rejection_Reason: '',
            Mechanic_ID: '',
            Mechanic_Name: '',
            Mechanic_Assigned_Date: '',
            Service_Start_Time: '',
            Actual_Service_KM: '',
            Service_Completion_Date: '',
            Oil_Type: '',
            Oil_Quantity: '',
            Service_Remarks: '',
            Invoice_Drive_File_ID: '',
            InvoiceDriveFileID: '',
            Attachment_File_IDs: [],
            FILE_NAME: '',
            FILE_TYPE: '',
            DRIVE_FILE_ID: '',
            FILE_URL: '',
            UPLOAD_DATE: '',
            Final_Admin_Status: 'PENDING',
            Final_Admin_ID: '',
            Final_Approval_Date: '',
            Final_Rejection_Reason: '',
            InvoiceNumber: '',
            PenaltyAmount: 0,
            Updated_At: ts,
            CreatedAt: ts,
          };

          const attachments = extractAttachedFilesPayload(payload);
          const driveWarnings: string[] = [];
          for (const item of attachments) {
            const uploaded = await savePrivateFileWithDriveSync(
              db,
              FOLDERS.OIL_CHANGE_INVOICES,
              String(bike.BikeID || 'BIKE'),
              `${reqId}_RIDER_${item.fileName}`,
              item.mimeType,
              item.base64,
              'OIL_CHANGE_ATTACHMENT',
              reqId,
              {
                fileType: 'OIL_CHANGE_ATTACHMENT',
                mimeType: item.mimeType,
                relatedRecordId: reqId,
                relatedRiderId: String(rider.RiderID),
                relatedBikeId: String(bike.BikeID),
                bikeNumber: String(bike.RegistrationNumber || bike.BikeID),
                oilChangeRecordId: reqId,
                uploadedBy: String(rider.RiderID),
                documentStatus: 'ACTIVE',
              }
            );
            appendFileToOilRecord(db, record, uploaded.fileId, uploaded);
            if (uploaded.driveSyncStatus !== 'SYNCED' && uploaded.uploadError) {
              driveWarnings.push(`${uploaded.fileName}: ${uploaded.uploadError}`);
            }
          }

          db.Oil_Change.push(record);
          addNotification(
            db,
            'ADMIN',
            'New Oil Change Request',
            `${rider.FullName} (${rider.RiderID}) requested oil change for ${bike.RegistrationNumber} at ${submittedKm.toLocaleString()} KM.`,
            'ADMIN_OIL_REQUEST'
          );
          logActivity(
            db,
            'RIDER',
            String(rider.RiderID),
            'OIL_CHANGE_REQUEST',
            `Submitted ${reqId} for ${bike.BikeID} (${bike.RegistrationNumber}) at ${submittedKm} KM (PENDING_ADMIN_APPROVAL)${attachments.length > 0 ? ` with ${attachments.length} attachment(s)` : ''}.`
          );
          saveDb(db);
          return ok(
            driveWarnings.length > 0
              ? `Oil change request submitted. Files saved in private storage (Drive sync pending: ${driveWarnings[0]})`
              : 'Oil change approval request sent to Admin.',
            {
              Request_ID: reqId,
              Workflow_Status: 'PENDING_ADMIN_APPROVAL',
              driveSyncWarnings: driveWarnings,
              record: enrichOilChangeRow(db, record),
            }
          );
        });
      }

      case 'getMyOilChangeRequests': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const riderIdUpper = String(rider.RiderID).toUpperCase();
        const rows = db.Oil_Change.filter(
          (r) => String(r.Rider_ID || r.RiderID || '').toUpperCase() === riderIdUpper
        )
          .map((r) => enrichOilChangeRow(db, r))
          .reverse();
        return ok('Oil requests loaded.', rows);
      }

      case 'submitRequest': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const reqType = String(payload.RequestType || '').trim();
        const desc = String(payload.Description || '').trim();
        if (!reqType || !desc) return err('Request Type and Description are required.');
        const reqId = generateId('REQ');
        const ts = nowDubai();
        db.Requests.push({
          RequestID: reqId,
          RiderID: rider.RiderID,
          RequestType: reqType,
          Description: desc,
          RequestDate: ts,
          Status: 'PENDING',
          AdminRemarks: '',
          UpdatedAt: ts,
        });
        logActivity(db, 'RIDER', String(rider.RiderID), 'SUBMIT_REQUEST', `Submitted ${reqId} (${reqType}).`);
        saveDb(db);
        return ok('Request submitted.', { RequestID: reqId });
      }

      case 'getMyRequests': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        return ok('Requests loaded.', db.Requests.filter((r) => r.RiderID === rider.RiderID).reverse());
      }

      case 'getMyNotifications': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        return ok('Notifications loaded.', db.Notifications.filter((n) => n.RiderID === rider.RiderID).reverse());
      }

      case 'markNotificationRead': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const ntf = db.Notifications.find((n) => n.NotificationID === payload.NotificationID && n.RiderID === rider.RiderID);
        if (!ntf) return err('Notification not found.');
        ntf.IsRead = 'TRUE';
        saveDb(db);
        return ok('Marked as read.', null);
      }

      case 'getMyConversation': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const msgs = db.Chat_Messages.filter((m) => m.RiderID === rider.RiderID);
        let changed = false;
        for (const m of msgs) {
          if (m.SenderType === 'ADMIN' && String(m.IsRead).toUpperCase() !== 'TRUE') {
            m.IsRead = 'TRUE';
            changed = true;
          }
        }
        if (changed) saveDb(db);
        return ok('Conversation loaded.', msgs);
      }

      case 'sendChatMessage': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const rid = String(rider.RiderID);
        const text = String(payload.MessageText || '').trim();
        let fileId = '';
        let attachType = '';
        if (payload.Base64Data && payload.MimeType) {
          fileId = savePrivateFile(
            db,
            FOLDERS.CHAT_ATTACHMENTS,
            rid,
            `${rid}_CHAT_${String(payload.FileName || 'photo.jpg')}`,
            String(payload.MimeType),
            String(payload.Base64Data),
            'RIDER',
            rid,
            {
              fileType: 'CHAT_ATTACHMENT',
              relatedRecordId: `CONV-${rid}`,
              relatedRiderId: rid,
              uploadedBy: rid,
              documentStatus: 'ACTIVE',
            }
          );
          attachType = String(payload.MimeType);
        }
        const isLoc = payload.MessageType === 'LOCATION' || Boolean(payload.Latitude && payload.Longitude);
        const lat = payload.Latitude !== undefined && payload.Latitude !== null && payload.Latitude !== '' ? Number(payload.Latitude) : null;
        const lng = payload.Longitude !== undefined && payload.Longitude !== null && payload.Longitude !== '' ? Number(payload.Longitude) : null;
        const address = String(payload.Address || '').trim();
        const googleMapsUrl = String(payload.GoogleMapsUrl || (lat && lng ? `https://www.google.com/maps?q=${lat},${lng}` : ''));

        if (!text && !fileId && !isLoc) return err('Message, location, or attachment required.');
        const msgId = generateId('MSG');
        const ts = nowDubai();
        db.Chat_Messages.push({
          MessageID: msgId,
          ConversationID: `CONV-${rid}`,
          RiderID: rid,
          SenderType: 'RIDER',
          MessageType: isLoc ? 'LOCATION' : 'TEXT',
          MessageText: text || (isLoc ? `📍 Shared Location: ${address || `${lat}, ${lng}`}` : ''),
          AttachmentFileID: fileId,
          AttachmentType: attachType,
          Latitude: lat,
          Longitude: lng,
          Address: address,
          GoogleMapsUrl: googleMapsUrl,
          SentAt: ts,
          IsRead: 'FALSE',
        });
        saveDb(db);
        return ok('Message sent.', { MessageID: msgId, SentAt: ts });
      }

      case 'submitEmergencyAlert': {
        return await withLock(() => {
          const db = loadDb();
          const { rider } = requireRider(db, payload.token);
          const alertType = String(payload.AlertType || 'Bike Breakdown').trim();
          const description = String(payload.Description || '').trim();
          if (!description && !payload.Base64Data) {
            return err('Please provide a description or capture a live photo/video of the emergency.');
          }

          const activeBike = getActiveBikeForRider(db, String(rider.RiderID));
          const ts = nowDubai();
          const alertId = generateId('EMG');

          let fileId = '';
          let fileType = '';
          if (payload.Base64Data && payload.MimeType) {
            const mime = String(payload.MimeType);
            fileId = savePrivateFile(
              db,
              FOLDERS.EMERGENCY_ALERTS,
              String(rider.RiderID),
              `${String(rider.RiderID)}_EMERGENCY_${String(payload.FileName || 'media.jpg')}`,
              mime,
              String(payload.Base64Data),
              'RIDER',
              String(rider.RiderID),
              {
                fileType: 'EMERGENCY_ALERT_MEDIA',
                relatedRecordId: alertId,
                relatedRiderId: String(rider.RiderID),
                relatedBikeId: activeBike ? String(activeBike.BikeID) : '',
                uploadedBy: String(rider.RiderID),
                documentStatus: 'ACTIVE',
              }
            );
            fileType = mime;
          }

          const lat = payload.Latitude !== undefined && payload.Latitude !== null && payload.Latitude !== '' ? Number(payload.Latitude) : null;
          const lng = payload.Longitude !== undefined && payload.Longitude !== null && payload.Longitude !== '' ? Number(payload.Longitude) : null;
          const accuracy = payload.Accuracy ? Number(payload.Accuracy) : null;
          const address = String(payload.Address || '').trim();
          const locTs = String(payload.LocationTimestamp || '').trim();
          const gMapsUrl = String(payload.GoogleMapsUrl || (lat && lng ? `https://www.google.com/maps?q=${lat},${lng}` : ''));

          const alertRecord = {
            AlertID: alertId,
            RiderID: rider.RiderID,
            RiderName: rider.FullName,
            Mobile: rider.Mobile,
            Project: rider.Project,
            WorkLocation: rider.WorkLocation,
            BikeID: activeBike ? activeBike.BikeID : '',
            RegistrationNumber: activeBike ? activeBike.RegistrationNumber : 'No Bike',
            AlertType: alertType,
            Description: description,
            MediaFileID: fileId,
            MediaType: fileType,
            Latitude: lat,
            Longitude: lng,
            Accuracy: accuracy,
            Address: address,
            LocationTimestamp: locTs,
            GoogleMapsUrl: gMapsUrl,
            HasLocation: Boolean(lat && lng),
            Status: 'OPEN',
            AdminRemarks: '',
            ResolvedBy: '',
            ResolvedAt: '',
            CreatedAt: ts,
          };
          if (!Array.isArray(db.Emergency_Alerts)) db.Emergency_Alerts = [];
          db.Emergency_Alerts.push(alertRecord);

          addNotification(db, String(rider.RiderID), 'Emergency Alert Sent', `Your emergency report (${alertType}) was sent to FLEDX Ops.`, 'EMERGENCY_SENT');
          logActivity(db, 'RIDER', String(rider.RiderID), 'EMERGENCY_ALERT', `Reported emergency: ${alertType} - ${description}`);
          saveDb(db);
          return ok('Emergency alert successfully dispatched to FLEDX Fleet Operations!', alertRecord);
        });
      }

      case 'getUnreadMessageCount': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const count = db.Chat_Messages.filter(
          (m) => m.RiderID === rider.RiderID && m.SenderType === 'ADMIN' && String(m.IsRead).toUpperCase() !== 'TRUE'
        ).length;
        return ok('Unread count loaded.', { unreadCount: count });
      }

      // ======================== ADMIN & FORMS ACTIONS ========================
      case 'getAdminDashboard': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const groupBy = (arr: Array<Record<string, unknown>>, field: string) => {
          const out: Record<string, number> = {};
          for (const item of arr) {
            const k = String(item[field] || 'Unspecified');
            out[k] = (out[k] || 0) + 1;
          }
          return out;
        };
        const activeRiders = db.Riders.filter(isNotDeleted);
        const activeBikes = db.Bikes.filter(isNotDeleted);
        const assignments = db.Live_Assigned_Bikes.filter((a) => a.AssignmentStatus === 'ACTIVE');
        const activeRiderIds = new Set(assignments.map((a) => String(a.RiderID)));
        const enrichedBikes = activeBikes.map((b) => enrichBikeWithMulkiya(b));
        const mulkiyaCheck = runDailyMulkiyaExpiryCheck(db);
        saveDb(db);
        return ok('Admin dashboard loaded.', {
          riderStats: {
            total: activeRiders.length,
            approved: activeRiders.filter((r) => r.Status === 'APPROVED').length,
            pending: activeRiders.filter((r) => r.Status === 'PENDING').length,
            rejected: activeRiders.filter((r) => r.Status === 'REJECTED').length,
            suspended: activeRiders.filter((r) => r.Status === 'SUSPENDED').length,
            active: activeRiderIds.size,
          },
          bikeStats: {
            total: activeBikes.length,
            assigned: activeBikes.filter((b) => b.BikeStatus === 'ASSIGNED').length,
            available: activeBikes.filter((b) => b.BikeStatus === 'AVAILABLE').length,
            parking: activeBikes.filter((b) => b.BikeStatus === 'PARKING').length,
            maintenance: activeBikes.filter((b) => b.BikeStatus === 'MAINTENANCE').length,
          },
          mulkiyaStats: {
            valid: enrichedBikes.filter((b) => b.Mulkiya_Status === 'VALID').length,
            expiringSoon: enrichedBikes.filter((b) => b.Mulkiya_Status === 'EXPIRING_SOON').length,
            urgent: enrichedBikes.filter((b) => b.Mulkiya_Status === 'URGENT').length,
            expired: enrichedBikes.filter((b) => b.Mulkiya_Status === 'EXPIRED').length,
            notUploaded: enrichedBikes.filter((b) => b.Mulkiya_Status === 'NOT_UPLOADED').length,
          },
          mulkiyaAlerts: mulkiyaCheck.alerts,
          operationsStats: {
            totalHandovers: db.Handover.length,
            totalReceivings: db.Receiving.length,
            pendingPenalties: (db.Penalty_Records || []).filter((p) => isNotDeleted(p) && ['PENDING', 'PENDING_ADMIN_APPROVAL'].includes(String(p.ApprovalStatus || '').toUpperCase())).length,
            pendingOilRequests: (db.Oil_Change || []).filter((o) =>
              ['PENDING_ADMIN_APPROVAL', 'COMPLETED_PENDING_ADMIN_VERIFICATION'].includes(
                mapLegacyOilStatus(String(o.Workflow_Status || o.RequestStatus || ''))
              )
            ).length,
            pendingPartsRequests:
              (db.Rider_Part_Requests || []).filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length +
              (db.Other_Part_Requests || []).filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length +
              (db.Repair_Requests || []).filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length,
            openMaintenance: (db.Maintenance_History || []).filter((m) => m.Status === 'OPEN').length,
            totalInspections: (db.Bike_Inspections || []).length,
          },
          reports: {
            ridersByProject: groupBy(db.Riders, 'Project'),
            bikesByBrand: groupBy(db.Bikes, 'BikeBrand'),
            ridersByLocation: groupBy(db.Riders, 'WorkLocation'),
            activeAssignmentsCount: assignments.length,
          },
          currentAssignments: assignments,
        });
      }

      case 'searchRiders': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const q = String(payload.query || '').trim().toLowerCase();
        const activeList = db.Live_Assigned_Bikes.filter((a) => a.AssignmentStatus === 'ACTIVE');

        const enriched = db.Riders.filter(isNotDeleted).map((r) => {
          const rid = String(r.RiderID);
          const asn = activeList.find((a) => a.RiderID === rid);
          const bike = asn ? db.Bikes.find((b) => b.BikeID === asn.BikeID) : null;
          const safe = (sanitizeRider(r) || {}) as Record<string, unknown>;
          return {
            ...safe,
            AssignmentStatus: asn ? 'ASSIGNED' : 'UNASSIGNED',
            AssignedBike: bike
              ? {
                  AssignmentID: asn?.AssignmentID,
                  BikeID: bike.BikeID,
                  RegistrationNumber: bike.RegistrationNumber,
                  BikeBrand: bike.BikeBrand,
                  BikeModel: bike.BikeModel,
                  BikeOwner: bike.BikeOwner,
                  WorkLocation: bike.WorkLocation,
                  AssignedDate: asn?.AssignedDate,
                }
              : null,
          };
        }).filter((r: Record<string, unknown>) => {
          if (!q) return true;
          const assigned = r.AssignedBike as Record<string, unknown> | null;
          const plate = String(assigned?.RegistrationNumber || '').toLowerCase();
          return (
            String(r.RiderID || '').toLowerCase().includes(q) ||
            String(r.FullName || '').toLowerCase().includes(q) ||
            String(r.Mobile || '').toLowerCase().includes(q) ||
            plate.includes(q)
          );
        });
        return ok('Riders search results loaded.', enriched);
      }

      case 'getAvailableBikes': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const available = db.Bikes.filter((b) => isNotDeleted(b) && String(b.BikeStatus || '').toUpperCase() === 'AVAILABLE').map((b) =>
          enrichBikeWithMulkiya(b)
        );
        return ok('Available bikes loaded.', available);
      }

      case 'searchBikes': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const q = String(payload.query || '').trim().toLowerCase();
        const activeList = db.Live_Assigned_Bikes.filter((a) => a.AssignmentStatus === 'ACTIVE');
        const matched = db.Bikes.filter((b) => {
          if (!isNotDeleted(b)) return false;
          if (!q) return true;
          return (
            String(b.BikeID || '').toLowerCase().includes(q) ||
            String(b.RegistrationNumber || '').toLowerCase().includes(q) ||
            String(b.BikeBrand || '').toLowerCase().includes(q)
          );
        }).map((b) => {
          const asn = activeList.find((a) => a.BikeID === b.BikeID);
          return {
            ...enrichBikeWithMulkiya(b),
            CurrentAssignment: asn || null,
          };
        });
        return ok('Bikes search results loaded.', matched);
      }

      case 'getAllRiders': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Riders loaded.', db.Riders.filter(isNotDeleted).map(sanitizeRider));
      }

      case 'approveRider': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const targetId = String(payload.RiderID || '').trim().toUpperCase();
        const rider = db.Riders.find((r) => String(r.RiderID).trim().toUpperCase() === targetId);
        if (!rider) return err('Rider not found.');
        const ts = nowDubai();
        rider.Status = 'APPROVED';
        rider.ApprovedBy = admin.AdminEmail;
        rider.ApprovalDate = ts;
        rider.RejectionReason = '';
        rider.UpdatedAt = ts;
        addNotification(db, String(rider.RiderID), 'Registration Approved', 'Your FLEDX Rider account has been approved! You can now log in.', 'REGISTRATION_APPROVED');
        logActivity(db, 'ADMIN', String(admin.AdminID), 'APPROVE_RIDER', `Approved rider ${rider.RiderID}`);
        saveDb(db);
        return ok(`Rider ${rider.RiderID} approved.`, sanitizeRider(rider));
      }

      case 'rejectRider': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const targetId = String(payload.RiderID || '').trim().toUpperCase();
        const rider = db.Riders.find((r) => String(r.RiderID).trim().toUpperCase() === targetId);
        if (!rider) return err('Rider not found.');
        rider.Status = 'REJECTED';
        rider.RejectionReason = String(payload.RejectionReason || 'Rejected by Admin');
        rider.UpdatedAt = nowDubai();
        addNotification(db, String(rider.RiderID), 'Registration Rejected', `Reason: ${rider.RejectionReason}`, 'REGISTRATION_REJECTED');
        logActivity(db, 'ADMIN', String(admin.AdminID), 'REJECT_RIDER', `Rejected rider ${rider.RiderID}`);
        saveDb(db);
        return ok(`Rider ${rider.RiderID} rejected.`, sanitizeRider(rider));
      }

      case 'suspendRider': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const targetId = String(payload.RiderID || '').trim().toUpperCase();
        const rider = db.Riders.find((r) => String(r.RiderID).trim().toUpperCase() === targetId);
        if (!rider) return err('Rider not found.');
        const nextStatus = String(payload.Status || 'SUSPENDED').trim().toUpperCase();
        if (!['SUSPENDED', 'APPROVED'].includes(nextStatus)) return err('Invalid status.');
        rider.Status = nextStatus;
        if (nextStatus === 'APPROVED') {
          rider.ApprovedBy = admin.AdminEmail;
          rider.ApprovalDate = nowDubai();
          rider.RejectionReason = '';
        }
        rider.UpdatedAt = nowDubai();
        logActivity(db, 'ADMIN', String(admin.AdminID), nextStatus === 'SUSPENDED' ? 'SUSPEND_RIDER' : 'REACTIVATE_RIDER', `${rider.RiderID} -> ${nextStatus}`);
        saveDb(db);
        return ok(`Rider status updated to ${nextStatus}.`, sanitizeRider(rider));
      }

      case 'adminUpdateRider': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const rider = db.Riders.find((r) => r.RiderID === payload.RiderID);
        if (!rider) return err('Rider not found.');
        for (const k of ['FullName', 'Mobile', 'Email', 'Project', 'BikeBrand', 'BikeOwner', 'WorkLocation']) {
          if (payload[k] !== undefined) rider[k] = String(payload[k]).trim();
        }
        rider.UpdatedAt = nowDubai();
        logActivity(db, 'ADMIN', String(admin.AdminID), 'UPDATE_RIDER', `Admin updated rider ${rider.RiderID}`);
        saveDb(db);
        return ok('Rider updated.', sanitizeRider(rider));
      }

      case 'getAllBikes': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Bikes loaded.', db.Bikes.filter(isNotDeleted).map((b) => enrichBikeWithMulkiya(b)));
      }

      case 'addBike': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const bikeId = String(payload.BikeID || generateId('BIKE')).trim().toUpperCase();
          const regNo = String(payload.RegistrationNumber || '').trim().toUpperCase();
          if (db.Bikes.some((b) => String(b.BikeID).trim().toUpperCase() === bikeId)) {
            return err(`Bike ID "${bikeId}" already exists.`);
          }
          if (regNo && db.Bikes.some((b) => normalizePlate(b.RegistrationNumber) === normalizePlate(regNo))) {
            return err(`Registration Number "${regNo}" already exists.`);
          }

          const rawStatus = String(payload.BikeStatus || 'AVAILABLE').trim().toUpperCase();
          const bikeStatus = ['AVAILABLE', 'PARKING', 'MAINTENANCE'].includes(rawStatus) ? rawStatus : 'AVAILABLE';
          const ts = nowDubai();
          const docId = generateId('DOC');

          let mulkiyaFileId = '';
          if (payload.MulkiyaBase64 && payload.MulkiyaMimeType) {
            mulkiyaFileId = savePrivateFile(
              db,
              FOLDERS.MULKIYA_DOCUMENTS,
              bikeId,
              `${bikeId}_MULKIYA_${String(payload.MulkiyaFileName || 'mulkiya.jpg')}`,
              String(payload.MulkiyaMimeType),
              String(payload.MulkiyaBase64),
              'BIKE',
              bikeId,
              {
                fileType: 'MULKIYA',
                relatedRecordId: docId,
                relatedBikeId: bikeId,
                uploadedBy: String(admin.AdminEmail),
                documentStatus: 'ACTIVE',
              }
            );
            db.Documents.push({
              DocumentID: docId,
              RiderID: '',
              BikeID: bikeId,
              DocumentType: 'MULKIYA',
              DriveFileID: mulkiyaFileId,
              File_ID: mulkiyaFileId,
              Drive_View_Link: `/api/files/${mulkiyaFileId}`,
              Drive_Download_Link: `/api/files/${mulkiyaFileId}?download=1`,
              FileName: String(payload.MulkiyaFileName || 'mulkiya.jpg'),
              UploadDate: ts,
              ExpiryDate: String(payload.MulkiyaExpiry || '').trim(),
              ReviewStatus: 'APPROVED',
              Document_Status: 'ACTIVE',
              IsReplaced: 'FALSE',
              AdminRemarks: 'Uploaded during bike registration',
              ReviewedBy: admin.AdminEmail,
              ReviewedAt: ts,
            });
          }

          const newBike: Record<string, unknown> = {
            BikeID: bikeId,
            BikeBrand: String(payload.BikeBrand || '').trim(),
            BikeModel: String(payload.BikeModel || '').trim(),
            RegistrationNumber: regNo,
            ChassisNumber: String(payload.ChassisNumber || '').trim(),
            EngineNumber: String(payload.EngineNumber || '').trim(),
            CurrentKM: Number(payload.CurrentKM || 0),
            BikeStatus: bikeStatus,
            BikeOwner: String(payload.BikeOwner || '').trim(),
            WorkLocation: String(payload.WorkLocation || '').trim(),
            ParkingLocation: bikeStatus === 'PARKING' ? String(payload.WorkLocation || '').trim() : '',
            MulkiyaFileID: mulkiyaFileId,
            MulkiyaExpiry: String(payload.MulkiyaExpiry || '').trim(),
            CreatedAt: ts,
            UpdatedAt: ts,
          };
          db.Bikes.push(newBike);
          if (bikeStatus === 'MAINTENANCE') {
            db.Maintenance_History.push({
              MaintenanceID: generateId('MNT'),
              BikeID: bikeId,
              RegistrationNumber: regNo,
              IssueSummary: 'Registered directly into MAINTENANCE status',
              Status: 'OPEN',
              ReportedBy: admin.AdminEmail,
              ResolvedBy: '',
              ResolvedAt: '',
              CreatedAt: ts,
            });
          }
          logActivity(db, 'ADMIN', String(admin.AdminID), 'ADD_BIKE', `Added bike ${bikeId} (${regNo || 'No Plate'}) [${bikeStatus}]`);
          saveDb(db);
          return ok('Bike saved successfully.', enrichBikeWithMulkiya(newBike));
        });
      }

      case 'updateBike': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const bike = db.Bikes.find((b) => b.BikeID === payload.BikeID);
        if (!bike) return err('Bike not found.');

        if (payload.MulkiyaBase64 && payload.MulkiyaMimeType) {
          const ts = nowDubai();
          const newDocId = generateId('DOC');
          const fileId = savePrivateFile(
            db,
            FOLDERS.MULKIYA_DOCUMENTS,
            String(bike.BikeID),
            `${bike.BikeID}_MULKIYA_${String(payload.MulkiyaFileName || 'mulkiya.pdf')}`,
            String(payload.MulkiyaMimeType),
            String(payload.MulkiyaBase64),
            'BIKE',
            String(bike.BikeID),
            {
              fileType: 'MULKIYA',
              relatedRecordId: newDocId,
              relatedBikeId: String(bike.BikeID),
              uploadedBy: String(admin.AdminEmail),
              documentStatus: 'ACTIVE',
            }
          );
          let previousDocId = '';
          for (const existingDoc of db.Documents) {
            if (
              String(existingDoc.BikeID) === String(bike.BikeID) &&
              String(existingDoc.DocumentType).toUpperCase() === 'MULKIYA' &&
              String(existingDoc.IsReplaced || '').toUpperCase() !== 'TRUE'
            ) {
              existingDoc.IsReplaced = 'TRUE';
              existingDoc.Document_Status = 'REPLACED';
              existingDoc.ReplacedAt = ts;
              existingDoc.ReplacedBy = admin.AdminEmail;
              existingDoc.ReplacedByDocID = newDocId;
              previousDocId = String(existingDoc.DocumentID);
              const oldFid = String(existingDoc.DriveFileID || '');
              const oldReg = (db.File_Registry || []).find((f) => String(f.File_ID) === oldFid);
              if (oldReg) oldReg.Document_Status = 'REPLACED';
            }
          }
          bike.MulkiyaFileID = fileId;
          db.Documents.push({
            DocumentID: newDocId,
            RiderID: '',
            BikeID: bike.BikeID,
            DocumentType: 'MULKIYA',
            DriveFileID: fileId,
            File_ID: fileId,
            Drive_View_Link: `/api/files/${fileId}`,
            Drive_Download_Link: `/api/files/${fileId}?download=1`,
            FileName: String(payload.MulkiyaFileName || 'mulkiya.pdf'),
            UploadDate: ts,
            ExpiryDate: payload.MulkiyaExpiry || bike.MulkiyaExpiry || '',
            ReviewStatus: 'APPROVED',
            Document_Status: 'ACTIVE',
            IsReplaced: 'FALSE',
            PreviousDocumentID: previousDocId,
            AdminRemarks: previousDocId ? 'Replaced Mulkiya by Admin' : 'Uploaded by Admin',
            ReviewedBy: admin.AdminEmail,
            ReviewedAt: ts,
          });
        }

        const prevStatus = String(bike.BikeStatus || '');
        for (const k of ['BikeBrand', 'BikeModel', 'RegistrationNumber', 'BikeStatus', 'BikeOwner', 'WorkLocation', 'ParkingLocation', 'MulkiyaExpiry', 'ChassisNumber', 'EngineNumber']) {
          if (payload[k] !== undefined) bike[k] = payload[k];
        }
        if (payload.CurrentKM !== undefined) bike.CurrentKM = Number(payload.CurrentKM);
        bike.UpdatedAt = nowDubai();

        if (prevStatus === 'MAINTENANCE' && String(bike.BikeStatus) === 'AVAILABLE') {
          for (const m of db.Maintenance_History || []) {
            if (m.BikeID === bike.BikeID && m.Status === 'OPEN') {
              m.Status = 'COMPLETED';
              m.ResolvedBy = admin.AdminEmail;
              m.ResolvedAt = nowDubai();
            }
          }
        }

        logActivity(db, 'ADMIN', String(admin.AdminID), 'UPDATE_BIKE', `Updated bike ${bike.BikeID}`);
        saveDb(db);
        return ok('Bike updated.', enrichBikeWithMulkiya(bike));
      }

      case 'createHandover': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const riderId = String(payload.RiderID || '').trim().toUpperCase();
          const bikeId = String(payload.BikeID || '').trim().toUpperCase();
          if (!riderId) return err('Please select an approved rider for handover.');
          if (!bikeId) return err('Please select an AVAILABLE bike for handover.');

          const rider = db.Riders.find((r) => String(r.RiderID).toUpperCase() === riderId);
          if (!rider) return err('Selected rider does not exist.');
          if (rider.Status !== 'APPROVED') return err('Selected rider must be APPROVED for handover.');

          const active = db.Live_Assigned_Bikes.filter((a) => a.AssignmentStatus === 'ACTIVE');
          if (active.some((a) => String(a.RiderID).toUpperCase() === riderId)) {
            return err('RIDER ALREADY HAS A BIKE');
          }

          const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === bikeId);
          if (!bike) return err('Selected bike not found.');
          if (String(bike.BikeStatus || '').toUpperCase() !== 'AVAILABLE') {
            return err(`Selected bike is currently ${bike.BikeStatus}. Only AVAILABLE bikes can be handed over.`);
          }
          if (active.some((a) => String(a.BikeID).toUpperCase() === bikeId)) {
            return err('Selected bike already has an active assignment.');
          }

          const ts = nowDubai();
          const hDate = String(payload.HandoverDate || todayDubai()).trim() || todayDubai();
          const hTime = String(payload.HandoverTime || ts.slice(11, 16)).trim() || ts.slice(11, 16);
          const projectVal = String(payload.Project || rider.Project || '').trim();
          const locationVal = String(payload.WorkLocation || rider.WorkLocation || bike.WorkLocation || '').trim();
          const brandVal = String(payload.BikeBrand || bike.BikeBrand || '').trim();
          const ownerVal = String(payload.BikeOwner || bike.BikeOwner || '').trim();

          const handoverId = generateId('HND');
          let bikePhotoFileId = '';
          if (payload.BikePhotoBase64 && payload.BikePhotoMimeType) {
            bikePhotoFileId = savePrivateFile(
              db,
              FOLDERS.HANDOVER_PHOTOS,
              String(bike.BikeID),
              `${bike.BikeID}_HANDOVER_${String(payload.BikePhotoFileName || 'handover.jpg')}`,
              String(payload.BikePhotoMimeType),
              String(payload.BikePhotoBase64),
              'BIKE',
              String(bike.BikeID),
              {
                fileType: 'HANDOVER_PHOTO',
                relatedRecordId: handoverId,
                relatedRiderId: String(rider.RiderID),
                relatedBikeId: String(bike.BikeID),
                uploadedBy: String(admin.AdminEmail),
                documentStatus: 'ACTIVE',
              }
            );
          }

          const handoverRecord = {
            HandoverID: handoverId,
            RiderID: rider.RiderID,
            RiderName: rider.FullName,
            BikeID: bike.BikeID,
            RegistrationNumber: bike.RegistrationNumber,
            BikeBrand: brandVal,
            BikeOwner: ownerVal,
            Project: projectVal,
            WorkLocation: locationVal,
            MulkiyaGiven: String(payload.MulkiyaGiven || ''),
            HelmetGiven: String(payload.HelmetGiven || ''),
            BikePhotoFileID: bikePhotoFileId,
            HandoverDate: hDate,
            HandoverTime: hTime,
            AdminEmail: admin.AdminEmail,
            Remarks: String(payload.Remarks || ''),
            CreatedAt: ts,
          };
          db.Handover.push(handoverRecord);

          db.Live_Assigned_Bikes.push({
            AssignmentID: generateId('ASN'),
            RiderID: rider.RiderID,
            RiderName: rider.FullName,
            BikeID: bike.BikeID,
            BikeBrand: brandVal,
            RegistrationNumber: bike.RegistrationNumber,
            WorkLocation: locationVal,
            AssignedDate: hDate,
            AssignmentStatus: 'ACTIVE',
            UpdatedAt: ts,
          });

          bike.BikeStatus = 'ASSIGNED';
          bike.ParkingLocation = '';
          if (locationVal) bike.WorkLocation = locationVal;
          bike.UpdatedAt = ts;

          if (projectVal) rider.Project = projectVal;
          if (locationVal) rider.WorkLocation = locationVal;
          rider.UpdatedAt = ts;

          addNotification(db, String(rider.RiderID), 'Bike Assigned', `Bike ${brandVal || bike.BikeBrand} (${bike.RegistrationNumber}) handed over to you.`, 'BIKE_ASSIGNED');
          logActivity(db, 'ADMIN', String(admin.AdminID), 'BIKE_HANDOVER', `Handed over ${bike.BikeID} (${bike.RegistrationNumber}) to ${rider.RiderID}`);
          saveDb(db);
          return ok('Bike handover completed successfully.', handoverRecord);
        });
      }

      case 'createReceiving': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const riderId = String(payload.RiderID || '').trim().toUpperCase();
          if (!riderId) return err('Please select a rider.');

          const asn = db.Live_Assigned_Bikes.find((a) => String(a.RiderID).toUpperCase() === riderId && a.AssignmentStatus === 'ACTIVE');
          if (!asn) return err('NO BIKE ASSIGNED');

          const rawNext = String(payload.NextBikeStatus || 'PARKING').trim().toUpperCase();
          const nextBikeStatus = ['PARKING', 'AVAILABLE', 'MAINTENANCE'].includes(rawNext) ? rawNext : 'PARKING';
          const allowedParking = ['HALA CARS', 'ABU DHABI', 'MADINA ZAYED', 'DUBAI', 'AL AIN'];
          const parkingLocation = nextBikeStatus === 'PARKING' ? String(payload.ParkingLocation || '').trim().toUpperCase() : '';
          if (nextBikeStatus === 'PARKING' && !allowedParking.includes(parkingLocation)) {
            return err('Valid Parking Location is required when Next Bike Status is Parking (HALA CARS, ABU DHABI, MADINA ZAYED, DUBAI, AL AIN).');
          }

          const bike = db.Bikes.find((b) => b.BikeID === asn.BikeID);
          const ts = nowDubai();
          const rcvId = generateId('RCV');

          // Save single or multiple receiving photos privately
          const uploadedPhotoIds: string[] = [];
          const photoInputs: Array<{ Base64Data?: unknown; MimeType?: unknown; FileName?: unknown }> = [];
          if (Array.isArray(payload.Photos)) {
            for (const p of payload.Photos) {
              if (p && typeof p === 'object') photoInputs.push(p as Record<string, unknown>);
            }
          } else if (payload.PhotoBase64 && payload.PhotoMimeType) {
            photoInputs.push({
              Base64Data: payload.PhotoBase64,
              MimeType: payload.PhotoMimeType,
              FileName: payload.PhotoFileName,
            });
          }
          for (let i = 0; i < photoInputs.length; i++) {
            const p = photoInputs[i];
            if (p.Base64Data && p.MimeType) {
              const fid = savePrivateFile(
                db,
                FOLDERS.RECEIVING_PHOTOS,
                String(asn.BikeID),
                `${asn.BikeID}_RCV_${i + 1}_${String(p.FileName || 'photo.jpg')}`,
                String(p.MimeType),
                String(p.Base64Data),
                'BIKE',
                String(asn.BikeID),
                {
                  fileType: 'RECEIVING_PHOTO',
                  relatedRecordId: rcvId,
                  relatedRiderId: String(asn.RiderID),
                  relatedBikeId: String(asn.BikeID),
                  uploadedBy: String(admin.AdminEmail),
                  documentStatus: 'ACTIVE',
                }
              );
              uploadedPhotoIds.push(fid);
            }
          }

          const damageList = Array.isArray(payload.DamageChecklist)
            ? payload.DamageChecklist.join(', ')
            : String(payload.DamageChecklist || '');
          const missingList = Array.isArray(payload.MissingItemsChecklist)
            ? payload.MissingItemsChecklist.join(', ')
            : String(payload.MissingItemsChecklist || '');
          const penaltyProposed = String(payload.PenaltyProposed || '').toUpperCase() === 'TRUE' || payload.PenaltyProposed === true;
          const penaltyAmount = penaltyProposed ? Number(payload.PenaltyAmount || 0) : 0;
          const penaltyReason = penaltyProposed ? String(payload.PenaltyReason || '').trim() : '';

          const recDate = String(payload.ReceivingDate || todayDubai()).trim() || todayDubai();
          const recTime = String(payload.ReceivingTime || ts.slice(11, 16)).trim() || ts.slice(11, 16);

          const rcvRecord = {
            ReceivingID: rcvId,
            RiderID: asn.RiderID,
            RiderName: asn.RiderName,
            BikeID: asn.BikeID,
            RegistrationNumber: asn.RegistrationNumber,
            ReceivingDate: recDate,
            ReceivingTime: recTime,
            MulkiyaReturned: String(payload.MulkiyaReturned || ''),
            HelmetReturned: String(payload.HelmetReturned || ''),
            BikeCondition: String(payload.BikeCondition || ''),
            DamageChecklist: damageList,
            MissingItemsChecklist: missingList,
            PenaltyProposed: penaltyProposed ? 'TRUE' : 'FALSE',
            PenaltyAmount: penaltyAmount,
            PenaltyReason: penaltyReason,
            NextBikeStatus: nextBikeStatus,
            ParkingLocation: parkingLocation,
            PhotoFileIDs: uploadedPhotoIds.join(','),
            AdminEmail: admin.AdminEmail,
            Remarks: String(payload.Remarks || ''),
            CreatedAt: ts,
          };
          db.Receiving.push(rcvRecord);

          asn.AssignmentStatus = 'INACTIVE';
          asn.UpdatedAt = ts;

          if (bike) {
            bike.BikeStatus = nextBikeStatus;
            bike.ParkingLocation = parkingLocation;
            if (parkingLocation) bike.WorkLocation = parkingLocation;
            bike.UpdatedAt = ts;
          }

          if (nextBikeStatus === 'MAINTENANCE') {
            db.Maintenance_History.push({
              MaintenanceID: generateId('MNT'),
              BikeID: asn.BikeID,
              RegistrationNumber: asn.RegistrationNumber,
              IssueSummary: [payload.BikeCondition, damageList, missingList, payload.Remarks].filter(Boolean).join(' · ') || 'Moved to maintenance via Receiving',
              Status: 'OPEN',
              ReportedBy: admin.AdminEmail,
              ResolvedBy: '',
              ResolvedAt: '',
              CreatedAt: ts,
            });
          }

          if (penaltyProposed && penaltyAmount > 0) {
            if (!Array.isArray(db.Penalty_Records)) db.Penalty_Records = [];
            const penId = generateId('PEN');
            const reasonText = penaltyReason || 'Receiving damage/missing item proposal';
            db.Penalty_Records.push({
              PenaltyID: penId,
              PenaltyDate: recDate,
              Source: 'RECEIVING',
              ReferenceID: rcvId,
              RiderID: asn.RiderID,
              RiderName: asn.RiderName,
              BikeID: asn.BikeID,
              RegistrationNumber: asn.RegistrationNumber,
              ProposedAmount: roundAed(penaltyAmount),
              FinalAmount: roundAed(penaltyAmount),
              PaidAmount: 0,
              OutstandingBalance: 0,
              PaymentStatus: 'N/A',
              Reason: reasonText,
              Description: String(payload.Remarks || damageList || missingList || reasonText),
              ApprovalStatus: 'PENDING',
              RejectionReason: '',
              ProposedBy: admin.AdminEmail,
              ReviewedBy: '',
              ReviewedAt: '',
              PaidAt: '',
              AdminRemarks: '',
              CreatedAt: ts,
              UpdatedAt: ts,
              Is_Deleted: 'FALSE',
            });
            addNotification(
              db,
              String(asn.RiderID),
              'Penalty Proposed (Pending Admin Approval)',
              `A penalty proposal (${penId}) of ${roundAed(penaltyAmount)} AED for ${reasonText} is pending Admin approval.`,
              'PENALTY_PROPOSED'
            );
          }

          addNotification(db, String(asn.RiderID), 'Bike Received', `Bike ${asn.RegistrationNumber} was received back by FLEDX.`, 'BIKE_RECEIVED');
          logActivity(db, 'ADMIN', String(admin.AdminID), 'BIKE_RECEIVING', `Received ${asn.BikeID} from ${asn.RiderID} -> ${nextBikeStatus}${parkingLocation ? ` (${parkingLocation})` : ''}`);
          saveDb(db);
          return ok('Bike received and rider bike access closed.', rcvRecord);
        });
      }

      case 'createBikeInspection': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const bikeId = String(payload.BikeID || '').trim().toUpperCase();
          if (!bikeId) return err('Please select a bike to inspect.');
          const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === bikeId);
          if (!bike) return err('Selected bike not found.');

          const ts = nowDubai();
          const inspId = generateId('INS');
          const photoIds: string[] = [];
          const photoInputs: Array<{ Base64Data?: unknown; MimeType?: unknown; FileName?: unknown }> = [];
          if (Array.isArray(payload.Photos)) {
            for (const p of payload.Photos) {
              if (p && typeof p === 'object') photoInputs.push(p as Record<string, unknown>);
            }
          } else if (payload.PhotoBase64 && payload.PhotoMimeType) {
            photoInputs.push({
              Base64Data: payload.PhotoBase64,
              MimeType: payload.PhotoMimeType,
              FileName: payload.PhotoFileName,
            });
          }
          for (let i = 0; i < photoInputs.length; i++) {
            const p = photoInputs[i];
            if (p.Base64Data && p.MimeType) {
              const fid = savePrivateFile(
                db,
                FOLDERS.INSPECTION_PHOTOS,
                String(bike.BikeID),
                `${bike.BikeID}_INS_${i + 1}_${String(p.FileName || 'inspection.jpg')}`,
                String(p.MimeType),
                String(p.Base64Data),
                'BIKE',
                String(bike.BikeID),
                {
                  fileType: 'INSPECTION_PHOTO',
                  relatedRecordId: inspId,
                  relatedBikeId: String(bike.BikeID),
                  uploadedBy: String(admin.AdminEmail),
                  documentStatus: 'ACTIVE',
                }
              );
              photoIds.push(fid);
            }
          }

          const issues = Array.isArray(payload.IssueChecklist)
            ? payload.IssueChecklist.join(', ')
            : String(payload.IssueChecklist || '');
          const nextStatusRaw = String(payload.NextBikeStatus || '').trim().toUpperCase();
          const validNext = ['AVAILABLE', 'MAINTENANCE', 'PARKING'].includes(nextStatusRaw) ? nextStatusRaw : '';

          const record = {
            InspectionID: inspId,
            BikeID: bike.BikeID,
            RegistrationNumber: bike.RegistrationNumber,
            BikeBrand: bike.BikeBrand,
            InspectionResult: String(payload.InspectionResult || ''),
            IssueChecklist: issues,
            Description: String(payload.Description || ''),
            Remarks: String(payload.Remarks || ''),
            NextBikeStatus: validNext || String(bike.BikeStatus),
            PhotoFileIDs: photoIds.join(','),
            InspectedBy: admin.AdminEmail,
            InspectionDate: todayDubai(),
            CreatedAt: ts,
          };
          if (!Array.isArray(db.Bike_Inspections)) db.Bike_Inspections = [];
          db.Bike_Inspections.push(record);

          if (validNext) {
            // Do not blindly overwrite ASSIGNED if currently actively assigned unless explicitly moving to MAINTENANCE/PARKING/AVAILABLE
            const activeAsn = db.Live_Assigned_Bikes.find((a) => a.BikeID === bike.BikeID && a.AssignmentStatus === 'ACTIVE');
            if (!activeAsn || validNext === 'MAINTENANCE') {
              bike.BikeStatus = validNext;
              bike.UpdatedAt = ts;
            }
          }

          if (validNext === 'MAINTENANCE' || String(payload.InspectionResult || '') === 'Maintenance Required') {
            if (!Array.isArray(db.Maintenance_History)) db.Maintenance_History = [];
            db.Maintenance_History.push({
              MaintenanceID: generateId('MNT'),
              BikeID: bike.BikeID,
              RegistrationNumber: bike.RegistrationNumber,
              InspectionID: inspId,
              IssueSummary: [payload.InspectionResult, issues, payload.Description, payload.Remarks].filter(Boolean).join(' · ') || 'Inspection flagged maintenance',
              Status: 'OPEN',
              ReportedBy: admin.AdminEmail,
              ResolvedBy: '',
              ResolvedAt: '',
              CreatedAt: ts,
            });
          }

          logActivity(db, 'ADMIN', String(admin.AdminID), 'BIKE_INSPECTION', `Inspected ${bike.BikeID} (${bike.RegistrationNumber}): ${record.InspectionResult || 'Logged'} -> ${record.NextBikeStatus}`);
          saveDb(db);
          return ok('Bike inspection saved.', record);
        });
      }

      case 'getLiveAssignments': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Live assignments loaded.', {
          active: db.Live_Assigned_Bikes.filter((a) => a.AssignmentStatus === 'ACTIVE'),
          handovers: [...db.Handover].reverse(),
          receivings: [...db.Receiving].reverse(),
        });
      }

      case 'getAllDocuments': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const enrichedDocs = [...db.Documents].filter(isNotDeleted).map((d) => enrichDocumentRecord(db, d)).reverse();
        return ok('All documents loaded.', enrichedDocs);
      }

      case 'getDriveFilesRegistry': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Drive file registry loaded.', [...(db.File_Registry || [])].reverse());
      }

      case 'runMulkiyaExpiryCheck': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const res = runDailyMulkiyaExpiryCheck(db);
        logActivity(db, 'ADMIN', String(admin.AdminID), 'MULKIYA_EXPIRY_CHECK', `Checked ${res.checkedBikes} bikes (${res.notificationsCreated} alerts sent).`);
        saveDb(db);
        return ok(`Mulkiya expiry check complete (${res.notificationsCreated} new alerts).`, res);
      }

      case 'replaceDocument': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetDocId = String(payload.DocumentID || '').trim();
          const fileName = String(payload.FileName || 'replacement.pdf').trim();
          const mimeType = String(payload.MimeType || '').trim();
          const base64Data = String(payload.Base64Data || '').trim();
          const expiryDate = String(payload.ExpiryDate || '').trim();
          const adminRemarks = String(payload.AdminRemarks || 'Replaced by Admin').trim();

          if (!base64Data || !mimeType) {
            return err('Replacement file data and MIME type are required.');
          }

          const oldDoc = targetDocId
            ? db.Documents.find((d) => String(d.DocumentID).trim() === targetDocId)
            : null;
          const docType = String(oldDoc?.DocumentType || payload.DocumentType || 'MULKIYA').trim().toUpperCase();
          const bikeId = String(oldDoc?.BikeID || payload.BikeID || '').trim().toUpperCase();
          const riderId = String(oldDoc?.RiderID || payload.RiderID || '').trim().toUpperCase();

          if (!oldDoc && !bikeId && !riderId) {
            return err('Document, Bike ID, or Rider ID is required for replacement.');
          }

          const ts = nowDubai();
          const newDocId = generateId('DOC');
          const folder = docType === 'MULKIYA' ? FOLDERS.MULKIYA_DOCUMENTS : FOLDERS.RIDER_DOCS;
          const subFolder = bikeId || riderId || 'GENERAL';
          const ownerType = docType === 'MULKIYA' || bikeId ? 'BIKE' : 'RIDER';
          const ownerId = bikeId || riderId;

          const newFileId = savePrivateFile(
            db,
            folder,
            subFolder,
            `${subFolder}_${docType}_${fileName}`,
            mimeType,
            base64Data,
            ownerType,
            ownerId,
            {
              fileType: docType,
              relatedRecordId: newDocId,
              relatedRiderId: riderId,
              relatedBikeId: bikeId,
              uploadedBy: String(admin.AdminEmail),
              documentStatus: 'ACTIVE',
            }
          );

          // Preserve all previous active document(s) for audit history without deleting
          const replacedIds: string[] = [];
          for (const d of db.Documents) {
            const isTargetMatch =
              (oldDoc && String(d.DocumentID) === String(oldDoc.DocumentID)) ||
              (docType === 'MULKIYA' && bikeId && String(d.BikeID).toUpperCase() === bikeId && String(d.DocumentType).toUpperCase() === 'MULKIYA' && String(d.IsReplaced || '').toUpperCase() !== 'TRUE');
            if (isTargetMatch) {
              d.IsReplaced = 'TRUE';
              d.Document_Status = 'REPLACED';
              d.ReplacedAt = ts;
              d.ReplacedBy = admin.AdminEmail;
              d.ReplacedByDocID = newDocId;
              replacedIds.push(String(d.DocumentID));
              const oldFid = String(d.DriveFileID || '');
              const oldReg = (db.File_Registry || []).find((f) => String(f.File_ID) === oldFid);
              if (oldReg) oldReg.Document_Status = 'REPLACED';
            }
          }

          const nextExpiry = expiryDate || String(oldDoc?.ExpiryDate || '');
          const newDoc: Record<string, unknown> = {
            DocumentID: newDocId,
            RiderID: riderId,
            BikeID: bikeId,
            DocumentType: docType,
            DriveFileID: newFileId,
            File_ID: newFileId,
            Drive_View_Link: `/api/files/${newFileId}`,
            Drive_Download_Link: `/api/files/${newFileId}?download=1`,
            FileName: fileName,
            UploadDate: ts,
            ExpiryDate: nextExpiry,
            ReviewStatus: 'APPROVED',
            Document_Status: 'ACTIVE',
            IsReplaced: 'FALSE',
            PreviousDocumentID: replacedIds[0] || targetDocId || '',
            AdminRemarks: adminRemarks,
            ReviewedBy: admin.AdminEmail,
            ReviewedAt: ts,
          };
          db.Documents.push(newDoc);

          if (docType === 'MULKIYA' && bikeId) {
            const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === bikeId);
            if (bike) {
              bike.MulkiyaFileID = newFileId;
              if (nextExpiry) bike.MulkiyaExpiry = nextExpiry;
              bike.UpdatedAt = ts;
              const activeAsn = db.Live_Assigned_Bikes.find(
                (a) => String(a.BikeID).toUpperCase() === bikeId && a.AssignmentStatus === 'ACTIVE'
              );
              if (activeAsn?.RiderID) {
                addNotification(
                  db,
                  String(activeAsn.RiderID),
                  'Mulkiya Updated',
                  `Updated Mulkiya for bike ${bike.RegistrationNumber} is now available (Expiry: ${bike.MulkiyaExpiry || 'N/A'}).`,
                  'MULKIYA_UPDATED'
                );
              }
            }
          } else if (riderId) {
            addNotification(db, riderId, 'Document Replaced', `Admin updated your ${docType} document (${newDocId}).`, 'DOCUMENT_REPLACED');
          }

          logActivity(db, 'ADMIN', String(admin.AdminID), 'REPLACE_DOCUMENT', `Replaced ${docType} (${replacedIds.join(',') || 'NEW'}) -> ${newDocId}`);
          saveDb(db);
          return ok('Document replaced and previous version archived cleanly.', enrichDocumentRecord(db, newDoc));
        });
      }

      case 'reviewDocument': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const targetDocId = String(payload.DocumentID || '').trim();
        const doc = db.Documents.find((d) => String(d.DocumentID).trim() === targetDocId);
        if (!doc) return err('Document not found.');
        const status = String(payload.ReviewStatus || '').trim().toUpperCase();
        if (!['APPROVED', 'REJECTED', 'EXPIRED'].includes(status)) return err('Invalid ReviewStatus.');
        doc.ReviewStatus = status;
        if (String(doc.IsReplaced || '').toUpperCase() !== 'TRUE') {
          doc.Document_Status = status;
        }
        doc.AdminRemarks = String(payload.AdminRemarks || '');
        doc.ReviewedBy = admin.AdminEmail;
        doc.ReviewedAt = nowDubai();
        if (doc.RiderID) {
          addNotification(db, String(doc.RiderID), `Document ${status}`, `Your ${doc.DocumentType} was marked ${status}.`, `DOCUMENT_${status}`);
        }
        logActivity(db, 'ADMIN', String(admin.AdminID), 'REVIEW_DOCUMENT', `${doc.DocumentID} -> ${status}`);
        saveDb(db);
        return ok(`Document ${status.toLowerCase()}.`, enrichDocumentRecord(db, doc));
      }

      case 'getOilBaselines': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Oil baseline entries loaded.', [...(db.Oil_Baseline_KM || [])].reverse());
      }

      case 'addOilBaseline': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const rawPlate = String(payload.RegistrationNumber || '').trim().toUpperCase();
          const rawBikeId = String(payload.BikeID || '').trim().toUpperCase();
          const oldKm = Number(payload.OldKM);
          const serviceDate = String(payload.ServiceDate || todayDubai()).slice(0, 10);
          const notes = String(payload.Notes || '').trim();

          if (!rawPlate && !rawBikeId) return err('Bike Number (Registration Number) is required.');
          if (!Number.isFinite(oldKm) || oldKm < 0) return err('Enter a valid numeric Old KM.');

          const matchedBike = db.Bikes.find(
            (b) =>
              (rawBikeId && String(b.BikeID).toUpperCase() === rawBikeId) ||
              (rawPlate && normalizePlate(b.RegistrationNumber) === normalizePlate(rawPlate))
          );

          const ts = nowDubai();
          const entry = {
            BaselineID: generateId('BASE'),
            BikeID: matchedBike ? String(matchedBike.BikeID) : rawBikeId,
            RegistrationNumber: matchedBike ? String(matchedBike.RegistrationNumber) : rawPlate,
            OldKM: oldKm,
            ServiceDate: serviceDate,
            Notes: notes || 'Admin added Old KM entry',
            AddedBy: admin.AdminEmail,
            CreatedAt: ts,
          };
          if (!Array.isArray(db.Oil_Baseline_KM)) db.Oil_Baseline_KM = [];
          db.Oil_Baseline_KM.push(entry);

          if (matchedBike && oldKm > Number(matchedBike.CurrentKM || 0)) {
            matchedBike.CurrentKM = oldKm;
            matchedBike.UpdatedAt = ts;
          }

          logActivity(
            db,
            'ADMIN',
            String(admin.AdminID),
            'ADD_OIL_BASELINE',
            `Added Old KM ${oldKm} for ${entry.RegistrationNumber} (Date: ${serviceDate})`
          );
          saveDb(db);
          return ok('Old KM entry added to Oil_Baseline_KM tab.', entry);
        });
      }

      case 'deleteOilBaseline': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const before = (db.Oil_Baseline_KM || []).length;
        db.Oil_Baseline_KM = (db.Oil_Baseline_KM || []).filter((e) => e.BaselineID !== payload.BaselineID);
        if (db.Oil_Baseline_KM.length === before) return err('Baseline entry not found.');
        logActivity(db, 'ADMIN', String(admin.AdminID), 'DELETE_OIL_BASELINE', `Deleted baseline ${payload.BaselineID}`);
        saveDb(db);
        return ok('Old KM baseline entry deleted.', null);
      }

      case 'getOilChangeRequests': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const enriched = [...db.Oil_Change].map((o) => enrichOilChangeRow(db, o)).reverse();
        return ok('Oil change requests loaded.', enriched);
      }

      case 'getMechanicAssignments': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Mechanic_Assignments)) db.Mechanic_Assignments = [];
        return ok('Mechanic assignments loaded.', [...db.Mechanic_Assignments].reverse());
      }

      case 'adminAssignOilMechanic': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetReqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const mechId = String(payload.Mechanic_ID || payload.MechanicID || '').trim().toUpperCase();
          if (!targetReqId || !mechId) return err('Request ID and Mechanic ID are required.');

          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === targetReqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          const assignableStatuses = new Set(['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'RETURNED_FOR_CORRECTION']);
          if (!assignableStatuses.has(String(oilRow.Workflow_Status))) {
            return err(`Cannot assign mechanic when request is in status ${oilRow.Workflow_Status}.`);
          }

          const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === mechId);
          if (!mech) return err(`Mechanic "${mechId}" not found.`);
          if (String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
            return err(`Mechanic "${mechId}" is not active.`);
          }
          if (String(mech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
            return err(`Mechanic "${mechId}" does not have the OIL_CHANGE_MECHANIC role.`);
          }

          const ts = nowDubai();
          const adminId = String(admin.AdminEmail || admin.AdminID);
          oilRow.Mechanic_ID = mechId;
          oilRow.Mechanic_Name = String(mech.FullName || mechId);
          oilRow.Mechanic_Assigned_Date = ts;
          oilRow.Updated_At = ts;

          const assignment = upsertOilMechanicAssignment(db, {
            requestId: String(oilRow.Request_ID),
            bikeId: String(oilRow.Bike_ID),
            registrationNumber: String(oilRow.Registration_Number),
            riderId: String(oilRow.Rider_ID),
            mechId,
            mechName: String(mech.FullName || mechId),
            assignedBy: adminId,
            assignmentStatus: 'ASSIGNED',
            notes: String(payload.Notes || '').trim(),
          });

          addNotification(
            db,
            mechId,
            'New Oil Change Job Assigned',
            `Bike ${oilRow.Registration_Number} (${Number(oilRow.Submitted_Current_KM).toLocaleString()} KM) · Request ${oilRow.Request_ID} assigned to you.`,
            'OIL_JOB_ASSIGNED'
          );
          addNotification(
            db,
            String(oilRow.Rider_ID),
            'Oil Change Mechanic Assigned',
            `Mechanic ${oilRow.Mechanic_Name} (${mechId}) was assigned to your oil change request (${oilRow.Request_ID}).`,
            'OIL_MECHANIC_ASSIGNED'
          );
          logActivity(
            db,
            'ADMIN',
            String(admin.AdminID),
            'OIL_ASSIGN_MECHANIC',
            `Assigned ${oilRow.Request_ID} (${oilRow.Registration_Number}) to ${mechId} (${assignment.Assignment_ID})`
          );
          saveDb(db);
          return ok(`Assigned request ${oilRow.Request_ID} to ${oilRow.Mechanic_Name} (${mechId}).`, {
            oilRow: enrichOilChangeRow(db, oilRow),
            assignment,
          });
        });
      }

      case 'adminReviewOilRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetReqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const decision = String(payload.Decision || '').trim().toUpperCase();
          if (!['ACCEPT', 'REJECT'].includes(decision)) {
            return err('Decision must be ACCEPT or REJECT.');
          }
          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === targetReqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          if (oilRow.Workflow_Status !== 'PENDING_ADMIN_APPROVAL') {
            return err(`Request is already in status ${oilRow.Workflow_Status}.`);
          }

          const ts = nowDubai();
          const adminId = String(admin.AdminEmail || admin.AdminID);
          if (decision === 'ACCEPT') {
            const requestedMechId = String(payload.Mechanic_ID || payload.MechanicID || '').trim().toUpperCase();
            let assignedMech: Record<string, unknown> | undefined;
            if (requestedMechId) {
              assignedMech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === requestedMechId);
              if (!assignedMech) return err(`Assigned mechanic "${requestedMechId}" not found.`);
              if (
                String(assignedMech.Status || '').toUpperCase() !== 'APPROVED' ||
                String(assignedMech.IsActive || 'TRUE').toUpperCase() === 'FALSE'
              ) {
                return err(`Mechanic "${requestedMechId}" is not active.`);
              }
              if (String(assignedMech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
                return err(`Mechanic "${requestedMechId}" does not have the OIL_CHANGE_MECHANIC role.`);
              }
            }

            oilRow.Admin_Status = 'APPROVED';
            oilRow.Admin_ID = adminId;
            oilRow.ApprovedBy = adminId;
            oilRow.Admin_Approval_Date = ts;
            oilRow.ApprovalDate = ts;
            oilRow.Rejection_Reason = '';
            oilRow.Workflow_Status = 'APPROVED_WAITING_MECHANIC';
            oilRow.RequestStatus = 'APPROVED_WAITING_MECHANIC';
            oilRow.Updated_At = ts;

            if (assignedMech) {
              const mechId = String(assignedMech.MechanicID).toUpperCase();
              oilRow.Mechanic_ID = mechId;
              oilRow.Mechanic_Name = String(assignedMech.FullName || mechId);
              oilRow.Mechanic_Assigned_Date = ts;
              upsertOilMechanicAssignment(db, {
                requestId: String(oilRow.Request_ID),
                bikeId: String(oilRow.Bike_ID),
                registrationNumber: String(oilRow.Registration_Number),
                riderId: String(oilRow.Rider_ID),
                mechId,
                mechName: String(assignedMech.FullName || mechId),
                assignedBy: adminId,
                assignmentStatus: 'ASSIGNED',
                notes: 'Assigned on Stage 1 approval',
              });
              addNotification(
                db,
                mechId,
                'New Oil Change Job Assigned',
                `Bike ${oilRow.Registration_Number} (${Number(oilRow.Submitted_Current_KM).toLocaleString()} KM) · Request ${oilRow.Request_ID} assigned to you.`,
                'OIL_JOB_ASSIGNED'
              );
            }

            addNotification(
              db,
              String(oilRow.Rider_ID),
              'Oil Change Request Approved',
              assignedMech
                ? `Your oil change request (${oilRow.Request_ID}) was approved and assigned to Oil Mechanic ${assignedMech.FullName}.`
                : `Your oil change request (${oilRow.Request_ID}) was approved by Admin and is awaiting mechanic assignment.`,
              'OIL_APPROVED_WAITING_MECHANIC'
            );
            logActivity(
              db,
              'ADMIN',
              String(admin.AdminID),
              'OIL_STAGE1_ACCEPT',
              `Accepted ${oilRow.Request_ID} -> APPROVED_WAITING_MECHANIC${assignedMech ? ` (Assigned: ${assignedMech.MechanicID})` : ''}`
            );
            saveDb(db);
            return ok(
              assignedMech
                ? `Oil change request approved and assigned to ${assignedMech.FullName} (${assignedMech.MechanicID}).`
                : 'Oil change request approved. Select an active Oil Change Mechanic to assign.',
              enrichOilChangeRow(db, oilRow)
            );
          } else {
            const reason = String(payload.Rejection_Reason || payload.RejectionReason || payload.AdminRemarks || '').trim();
            if (!reason) return err('Rejection reason is required.');

            oilRow.Admin_Status = 'REJECTED';
            oilRow.Admin_ID = adminId;
            oilRow.ApprovedBy = adminId;
            oilRow.Admin_Approval_Date = ts;
            oilRow.ApprovalDate = ts;
            oilRow.Rejection_Reason = reason;
            oilRow.AdminRemarks = reason;
            oilRow.Workflow_Status = 'REJECTED';
            oilRow.RequestStatus = 'REJECTED';
            oilRow.Updated_At = ts;

            addNotification(
              db,
              String(oilRow.Rider_ID),
              'Oil Change Request Rejected',
              `Your oil change request (${oilRow.Request_ID}) was rejected: ${reason}`,
              'OIL_REJECTED'
            );
            logActivity(db, 'ADMIN', String(admin.AdminID), 'OIL_STAGE1_REJECT', `Rejected ${oilRow.Request_ID}: ${reason}`);
            saveDb(db);
            return ok('Oil change request rejected.', enrichOilChangeRow(db, oilRow));
          }
        });
      }

      case 'adminVerifyOilCompletion': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetReqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const decision = String(payload.Decision || '').trim().toUpperCase();
          if (!['APPROVE', 'REJECT'].includes(decision)) {
            return err('Decision must be APPROVE or REJECT.');
          }

          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === targetReqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          if (oilRow.Workflow_Status !== 'COMPLETED_PENDING_ADMIN_VERIFICATION') {
            return err(`Cannot verify completion from status ${oilRow.Workflow_Status}.`);
          }

          const ts = nowDubai();
          const adminId = String(admin.AdminEmail || admin.AdminID);
          const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === String(oilRow.Bike_ID).toUpperCase());

          if (decision === 'APPROVE') {
            const actualKm = Number(oilRow.Actual_Service_KM || oilRow.Submitted_Current_KM || 0);
            const serviceDate = String(oilRow.Service_Completion_Date || todayDubai()).slice(0, 10);
            const invoiceNo =
              String(oilRow.InvoiceNumber || '') ||
              `INV-${todayDubai().replace(/-/g, '')}-${crypto.randomInt(1000, 9999)}`;

            oilRow.Final_Admin_Status = 'APPROVED';
            oilRow.Final_Admin_ID = adminId;
            oilRow.Final_Approval_Date = ts;
            oilRow.Final_Rejection_Reason = '';
            oilRow.Workflow_Status = 'COMPLETED';
            oilRow.RequestStatus = 'COMPLETED';
            oilRow.InvoiceNumber = invoiceNo;
            oilRow.Invoice_Number = invoiceNo;
            oilRow.Updated_At = ts;

            if (!Array.isArray(db.Oil_Change_Invoices)) db.Oil_Change_Invoices = [];
            let invRec = db.Oil_Change_Invoices.find((inv) => String(inv.Request_ID || '').trim() === String(oilRow.Request_ID));
            if (invRec) {
              invRec.Invoice_Status = 'APPROVED';
              invRec.Verified_By = adminId;
              invRec.Verified_At = ts;
              invRec.Updated_At = ts;
            } else {
              const invId = String(oilRow.Invoice_ID || generateId('INV'));
              invRec = {
                Invoice_ID: invId,
                Invoice_Number: invoiceNo,
                Request_ID: String(oilRow.Request_ID),
                Rider_ID: String(oilRow.Rider_ID),
                Rider_Name: String(oilRow.Rider_Name || oilRow.Rider_ID),
                Bike_ID: String(oilRow.Bike_ID),
                Registration_Number: String(oilRow.Registration_Number || ''),
                Mechanic_ID: String(oilRow.Mechanic_ID || ''),
                Mechanic_Name: String(oilRow.Mechanic_Name || ''),
                Service_Date: serviceDate,
                Actual_Service_KM: actualKm,
                Parts_Total_AED: roundAed(oilRow.Parts_Total_AED),
                Labour_Charge_AED: roundAed(oilRow.Labour_Charge_AED),
                Additional_Charges_AED: roundAed(oilRow.Additional_Charges_AED),
                Discount_AED: roundAed(oilRow.Discount_AED),
                Grand_Total_AED: roundAed(oilRow.Grand_Total_AED),
                Parts_Snapshot_JSON: JSON.stringify((db.Oil_Change_Part_Usage || []).filter((u) => String(u.Request_ID) === String(oilRow.Request_ID))),
                Invoice_Status: 'APPROVED',
                Drive_File_ID: String(oilRow.Invoice_Drive_File_ID || ''),
                Verified_By: adminId,
                Verified_At: ts,
                Remarks: String(oilRow.Service_Remarks || ''),
                Created_At: ts,
                Updated_At: ts,
              };
              oilRow.Invoice_ID = invId;
              db.Oil_Change_Invoices.push(invRec);
            }
            for (const u of db.Oil_Change_Part_Usage || []) {
              if (String(u.Request_ID) === String(oilRow.Request_ID)) {
                u.Is_Approved_Item = 'TRUE';
              }
            }

            if (oilRow.Mechanic_ID) {
              upsertOilMechanicAssignment(db, {
                requestId: String(oilRow.Request_ID),
                bikeId: String(oilRow.Bike_ID),
                registrationNumber: String(oilRow.Registration_Number),
                riderId: String(oilRow.Rider_ID),
                mechId: String(oilRow.Mechanic_ID),
                mechName: String(oilRow.Mechanic_Name || oilRow.Mechanic_ID),
                assignedBy: adminId,
                assignmentStatus: 'COMPLETED',
              });
            }

            if (bike) {
              if (actualKm > Number(bike.CurrentKM || 0)) {
                bike.CurrentKM = actualKm;
              }
              bike.UpdatedAt = ts;
              if (!Array.isArray(db.Oil_Baseline_KM)) db.Oil_Baseline_KM = [];
              db.Oil_Baseline_KM.push({
                BaselineID: generateId('BASE'),
                BikeID: bike.BikeID,
                RegistrationNumber: bike.RegistrationNumber,
                OldKM: actualKm,
                ServiceDate: serviceDate,
                Notes: `Final verified oil change (${oilRow.Request_ID} · ${oilRow.Oil_Type || 'Oil Service'})`,
                AddedBy: adminId,
                CreatedAt: ts,
              });
            }

            addNotification(
              db,
              String(oilRow.Rider_ID),
              'Oil Change Completed & Verified',
              `Final Admin verification completed for ${oilRow.Request_ID}. Verified Service KM updated to ${actualKm.toLocaleString()} KM. Itemized invoice ${invoiceNo} is ready.`,
              'OIL_COMPLETED'
            );
            if (oilRow.Mechanic_ID) {
              addNotification(
                db,
                String(oilRow.Mechanic_ID).toUpperCase(),
                'Oil Service Verified',
                `Admin verified your completed oil service (${oilRow.Request_ID}) at ${actualKm.toLocaleString()} KM.`,
                'OIL_COMPLETED'
              );
            }
            logActivity(
              db,
              'ADMIN',
              String(admin.AdminID),
              'OIL_FINAL_APPROVE',
              `Verified completion of ${oilRow.Request_ID} · Last Approved KM updated to ${actualKm} · Invoice ${invoiceNo} (${invRec.Grand_Total_AED} AED)`
            );
            saveDb(db);
            return ok(
              `Service completion verified. Last Approved Oil Change KM updated to ${actualKm.toLocaleString()} KM.`,
              { oilRow: enrichOilChangeRow(db, oilRow) }
            );
          } else {
            const reason = String(payload.Final_Rejection_Reason || payload.FinalRejectionReason || payload.RejectionReason || '').trim();
            if (!reason) return err('Rejection reason is required when returning service for correction.');

            oilRow.Final_Admin_Status = 'REJECTED';
            oilRow.Final_Admin_ID = adminId;
            oilRow.Final_Approval_Date = ts;
            oilRow.Final_Rejection_Reason = reason;
            oilRow.Workflow_Status = 'RETURNED_FOR_CORRECTION';
            oilRow.RequestStatus = 'RETURNED_FOR_CORRECTION';
            oilRow.Updated_At = ts;

            const invRec = (db.Oil_Change_Invoices || []).find((inv) => String(inv.Request_ID || '').trim() === String(oilRow.Request_ID));
            if (invRec) {
              invRec.Invoice_Status = 'RETURNED_FOR_CORRECTION';
              invRec.Verified_By = adminId;
              invRec.Verified_At = ts;
              invRec.Updated_At = ts;
            }

            if (oilRow.Mechanic_ID) {
              upsertOilMechanicAssignment(db, {
                requestId: String(oilRow.Request_ID),
                bikeId: String(oilRow.Bike_ID),
                registrationNumber: String(oilRow.Registration_Number),
                riderId: String(oilRow.Rider_ID),
                mechId: String(oilRow.Mechanic_ID),
                mechName: String(oilRow.Mechanic_Name || oilRow.Mechanic_ID),
                assignedBy: adminId,
                assignmentStatus: 'RETURNED',
                notes: reason,
              });
              addNotification(
                db,
                String(oilRow.Mechanic_ID).toUpperCase(),
                'Oil Service Returned for Correction',
                `Request ${oilRow.Request_ID} (${oilRow.Registration_Number}) returned by Admin: ${reason}`,
                'OIL_RETURNED_FOR_CORRECTION'
              );
            }
            addNotification(
              db,
              String(oilRow.Rider_ID),
              'Oil Service Under Correction',
              `Your oil change (${oilRow.Request_ID}) was returned to workshop for correction: ${reason}`,
              'OIL_RETURNED_FOR_CORRECTION'
            );
            logActivity(
              db,
              'ADMIN',
              String(admin.AdminID),
              'OIL_FINAL_REJECT',
              `Returned ${oilRow.Request_ID} for correction: ${reason}`
            );
            saveDb(db);
            return ok('Oil service returned to mechanic for correction. Last Approved KM left unchanged.', {
              oilRow: enrichOilChangeRow(db, oilRow),
            });
          }
        });
      }

      case 'approveOilChange': {
        return await dispatchFledxAction({ ...payload, action: 'adminReviewOilRequest', Decision: 'ACCEPT' });
      }

      case 'rejectOilChange': {
        return await dispatchFledxAction({
          ...payload,
          action: 'adminReviewOilRequest',
          Decision: 'REJECT',
          Rejection_Reason: payload.Rejection_Reason || payload.RejectionReason || payload.AdminRemarks || 'Rejected by Admin',
        });
      }

      case 'getAllRequests': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Requests loaded.', [...db.Requests].reverse());
      }

      case 'reviewRequest': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const targetReqId = String(payload.RequestID || '').trim();
        const reqRow = db.Requests.find((r) => String(r.RequestID).trim() === targetReqId);
        if (!reqRow) return err('Request not found.');
        const status = String(payload.Status || 'APPROVED').trim().toUpperCase();
        if (!['APPROVED', 'COMPLETED', 'REJECTED'].includes(status)) return err('Invalid request status.');
        reqRow.Status = status;
        reqRow.AdminRemarks = String(payload.AdminRemarks || '');
        reqRow.UpdatedAt = nowDubai();
        addNotification(db, String(reqRow.RiderID), `Request ${reqRow.Status}`, `Your ${reqRow.RequestType} request is now ${reqRow.Status}.`, 'REQUEST_UPDATE');
        logActivity(db, 'ADMIN', String(admin.AdminID), 'REVIEW_REQUEST', `${reqRow.RequestID} -> ${reqRow.Status}`);
        saveDb(db);
        return ok(`Request ${status.toLowerCase()}.`, reqRow);
      }

      case 'getAllConversations': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const convMap: Record<string, { RiderID: string; RiderName: string; unreadCount: number; messages: Array<Record<string, unknown>> }> = {};
        for (const r of db.Riders) {
          convMap[String(r.RiderID)] = {
            RiderID: String(r.RiderID),
            RiderName: String(r.FullName),
            unreadCount: 0,
            messages: [],
          };
        }
        for (const m of db.Chat_Messages) {
          const rid = String(m.RiderID);
          if (!convMap[rid]) {
            convMap[rid] = { RiderID: rid, RiderName: rid, unreadCount: 0, messages: [] };
          }
          convMap[rid].messages.push(m);
          if (m.SenderType === 'RIDER' && String(m.IsRead).toUpperCase() !== 'TRUE') {
            convMap[rid].unreadCount++;
          }
        }
        return ok('Conversations loaded.', Object.values(convMap));
      }

      case 'markAdminConversationRead': {
        const db = loadDb();
        requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const rid = String(payload.RiderID || '');
        let changed = false;
        for (const m of db.Chat_Messages) {
          if (m.RiderID === rid && m.SenderType === 'RIDER' && String(m.IsRead).toUpperCase() !== 'TRUE') {
            m.IsRead = 'TRUE';
            changed = true;
          }
        }
        if (changed) saveDb(db);
        return ok('Marked read.', null);
      }

      case 'sendAdminMessage': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const rid = String(payload.RiderID || '').trim();
        const text = String(payload.MessageText || '').trim();
        let fileId = '';
        let attachType = '';
        if (payload.Base64Data && payload.MimeType) {
          fileId = savePrivateFile(
            db,
            FOLDERS.CHAT_ATTACHMENTS,
            rid,
            `${rid}_ADMIN_${String(payload.FileName || 'photo.jpg')}`,
            String(payload.MimeType),
            String(payload.Base64Data),
            'RIDER',
            rid,
            {
              fileType: 'CHAT_ATTACHMENT',
              relatedRecordId: `CONV-${rid}`,
              relatedRiderId: rid,
              uploadedBy: String(admin.AdminEmail),
              documentStatus: 'ACTIVE',
            }
          );
          attachType = String(payload.MimeType);
        }
        if (!text && !fileId) return err('Message text or attachment required.');
        const ts = nowDubai();
        db.Chat_Messages.push({
          MessageID: generateId('MSG'),
          ConversationID: `CONV-${rid}`,
          RiderID: rid,
          SenderType: 'ADMIN',
          MessageText: text,
          AttachmentFileID: fileId,
          AttachmentType: attachType,
          SentAt: ts,
          IsRead: 'FALSE',
        });
        addNotification(db, rid, 'Support Message from Admin', text || 'Admin sent a photo attachment.', 'ADMIN_CHAT');
        logActivity(db, 'ADMIN', String(admin.AdminID), 'ADMIN_CHAT', `Replied to ${rid}`);
        saveDb(db);
        return ok('Reply sent.', null);
      }

      case 'getActivityLogs': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Activity logs loaded.', [...db.Activity_Logs].slice(-200).reverse());
      }

      case 'manageDropdowns': {
        const db = loadDb();
        const op = String(payload.Operation || 'LIST');
        const requiredRoles = op === 'LIST' ? ['SUPER_ADMIN', 'ADMIN', 'VIEWER'] : ['SUPER_ADMIN', 'ADMIN'];
        const { admin } = requireAdmin(db, payload.token, requiredRoles);

        const map: Record<string, { key: keyof FledxDatabase; idCol: string; nameCol: string; prefix: string }> = {
          projects: { key: 'Projects', idCol: 'ProjectID', nameCol: 'ProjectName', prefix: 'PRJ' },
          bikeBrands: { key: 'Bike_Brands', idCol: 'BrandID', nameCol: 'BrandName', prefix: 'BRD' },
          bikeOwners: { key: 'Bike_Owners', idCol: 'OwnerID', nameCol: 'OwnerName', prefix: 'OWN' },
          workLocations: { key: 'Work_Locations', idCol: 'LocationID', nameCol: 'LocationName', prefix: 'LOC' },
        };
        const meta = map[String(payload.Category || '')];
        if (!meta) return err('Invalid dropdown category.');
        const arr = db[meta.key] as Array<Record<string, unknown>>;

        if (op === 'LIST') return ok('Dropdown items loaded.', arr);
        if (op === 'ADD') {
          const val = String(payload.Value || '').trim();
          if (!val) return err('Value is required.');
          const item: Record<string, unknown> = {
            [meta.idCol]: generateId(meta.prefix),
            [meta.nameCol]: val,
            IsActive: 'TRUE',
          };
          arr.push(item);
          logActivity(db, 'ADMIN', String(admin.AdminID), 'DROPDOWN_ADD', `Added "${val}" to ${payload.Category}`);
          saveDb(db);
          return ok('Added dropdown item.', item);
        }
        if (op === 'TOGGLE' || op === 'EDIT') {
          const item = arr.find((i) => i[meta.idCol] === payload.ItemID);
          if (!item) return err('Dropdown item not found.');
          if (payload.Value !== undefined) item[meta.nameCol] = String(payload.Value).trim();
          if (payload.IsActive !== undefined) item.IsActive = String(payload.IsActive).toUpperCase();
          logActivity(db, 'ADMIN', String(admin.AdminID), 'DROPDOWN_UPDATE', `Updated ${payload.ItemID} in ${payload.Category}`);
          saveDb(db);
          return ok('Updated dropdown item.', item);
        }
        return err('Invalid dropdown operation.');
      }

      case 'getBikeInspections': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Bike inspections loaded.', [...(db.Bike_Inspections || [])].reverse());
      }

      case 'getMaintenanceHistory': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Maintenance history loaded.', [...(db.Maintenance_History || [])].reverse());
      }

      case 'resolveMaintenance': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const bikeId = String(payload.BikeID || '').trim().toUpperCase();
        const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === bikeId);
        if (!bike) return err('Bike not found.');
        const ts = nowDubai();
        const nextStatus = String(payload.NextBikeStatus || 'AVAILABLE').toUpperCase();
        bike.BikeStatus = ['AVAILABLE', 'PARKING'].includes(nextStatus) ? nextStatus : 'AVAILABLE';
        bike.UpdatedAt = ts;
        for (const m of db.Maintenance_History || []) {
          if (String(m.BikeID).toUpperCase() === bikeId && m.Status === 'OPEN') {
            m.Status = 'COMPLETED';
            m.ResolvedBy = admin.AdminEmail;
            m.ResolvedAt = ts;
            if (payload.ResolutionNotes) m.ResolutionNotes = String(payload.ResolutionNotes);
          }
        }
        logActivity(db, 'ADMIN', String(admin.AdminID), 'RESOLVE_MAINTENANCE', `Marked ${bike.BikeID} as ${bike.BikeStatus}`);
        saveDb(db);
        return ok(`Bike ${bike.BikeID} marked ${bike.BikeStatus}.`, bike);
      }

      case 'getPenaltyRecords': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const rows = [...(db.Penalty_Records || [])]
          .filter(isNotDeleted)
          .map((p) => normalizePenaltyRecord(p))
          .reverse();
        return ok('Penalty records loaded.', rows);
      }

      case 'createPenalty': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const riderId = String(payload.RiderID || '').trim().toUpperCase();
          if (!riderId) return err('Please select a Rider.');
          const rider = db.Riders.find((r) => isNotDeleted(r) && String(r.RiderID || '').trim().toUpperCase() === riderId);
          if (!rider) return err(`Rider "${riderId}" not found.`);

          const amount = roundAed(payload.ProposedAmount ?? payload.Amount ?? payload.FinalAmount);
          if (!Number.isFinite(amount) || amount <= 0) {
            return err('Penalty amount must be greater than 0 AED.');
          }
          const reason = String(payload.Reason || '').trim();
          if (!reason) return err('Penalty reason is required.');

          const bikeId = String(payload.BikeID || '').trim().toUpperCase();
          const activeBike = bikeId
            ? db.Bikes.find((b) => String(b.BikeID || '').trim().toUpperCase() === bikeId)
            : getActiveBikeForRider(db, riderId);

          const ts = nowDubai();
          const penaltyDate = String(payload.PenaltyDate || todayDubai()).trim().slice(0, 10) || todayDubai();
          const penId = generateId('PEN');
          const record: Record<string, unknown> = {
            PenaltyID: penId,
            PenaltyDate: penaltyDate,
            Source: String(payload.Source || 'ADMIN_MANUAL').trim().toUpperCase(),
            ReferenceID: String(payload.ReferenceID || '').trim(),
            RiderID: String(rider.RiderID),
            RiderName: String(rider.FullName || rider.RiderID),
            BikeID: activeBike ? String(activeBike.BikeID || '') : bikeId,
            RegistrationNumber: activeBike ? String(activeBike.RegistrationNumber || '') : String(payload.RegistrationNumber || ''),
            ProposedAmount: amount,
            FinalAmount: amount,
            PaidAmount: 0,
            OutstandingBalance: 0,
            PaymentStatus: 'N/A',
            Reason: reason,
            Description: String(payload.Description || '').trim(),
            ApprovalStatus: 'PENDING',
            RejectionReason: '',
            ProposedBy: String(admin.AdminEmail || admin.AdminID),
            ReviewedBy: '',
            ReviewedAt: '',
            PaidAt: '',
            AdminRemarks: String(payload.AdminRemarks || '').trim(),
            CreatedAt: ts,
            UpdatedAt: ts,
            Is_Deleted: 'FALSE',
          };
          if (!Array.isArray(db.Penalty_Records)) db.Penalty_Records = [];
          db.Penalty_Records.push(record);

          addNotification(
            db,
            String(rider.RiderID),
            'New Penalty Proposed (Pending Admin Approval)',
            `Penalty ${penId} for ${amount} AED (${reason}) was proposed and is awaiting Admin approval.`,
            'PENALTY_PROPOSED'
          );
          logActivity(db, 'ADMIN', String(admin.AdminID), 'CREATE_PENALTY', `Proposed ${penId} for ${rider.RiderID}: ${amount} AED (${reason})`);
          saveDb(db);
          return ok('Penalty proposal created with status PENDING ADMIN APPROVAL.', normalizePenaltyRecord(record));
        });
      }

      case 'reviewPenalty': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetPenId = String(payload.PenaltyID || '').trim();
          const pen = (db.Penalty_Records || []).find((p) => String(p.PenaltyID).trim() === targetPenId);
          if (!pen) return err('Penalty record not found.');

          const status = String(payload.ApprovalStatus || '').trim().toUpperCase();
          if (!['APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'].includes(status)) {
            return err('ApprovalStatus must be APPROVED, REJECTED, CANCELLED, or DISPUTED.');
          }

          const remarks = String(payload.AdminRemarks || '').trim();
          const rejReason = String(payload.RejectionReason || remarks || '').trim();
          if (status === 'REJECTED' && !rejReason) {
            return err('Rejection reason is required when rejecting a penalty.');
          }

          const ts = nowDubai();
          if (payload.FinalAmount !== undefined && payload.FinalAmount !== '') {
            const nextAmt = roundAed(payload.FinalAmount);
            if (!Number.isFinite(nextAmt) || nextAmt < 0) return err('Invalid FinalAmount.');
            pen.FinalAmount = nextAmt;
          }
          const finalAmt = roundAed(pen.FinalAmount ?? pen.ProposedAmount);
          pen.ApprovalStatus = status;
          pen.AdminRemarks = remarks || rejReason || String(pen.AdminRemarks || '');
          if (status === 'REJECTED') {
            pen.RejectionReason = rejReason;
            pen.PaidAmount = 0;
            pen.OutstandingBalance = 0;
            pen.PaymentStatus = 'N/A';
          } else if (status === 'CANCELLED') {
            pen.PaidAmount = 0;
            pen.OutstandingBalance = 0;
            pen.PaymentStatus = 'CANCELLED';
          } else if (status === 'APPROVED' || status === 'DISPUTED') {
            pen.RejectionReason = '';
            const curPaid = Math.min(finalAmt, Math.max(0, roundAed(pen.PaidAmount || 0)));
            pen.PaidAmount = curPaid;
            pen.OutstandingBalance = roundAed(Math.max(0, finalAmt - curPaid));
            pen.PaymentStatus =
              finalAmt > 0 && curPaid >= finalAmt ? 'PAID' : curPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
          }

          pen.ReviewedBy = String(admin.AdminEmail || admin.AdminID);
          pen.ReviewedAt = ts;
          pen.UpdatedAt = ts;

          if (pen.RiderID) {
            if (status === 'APPROVED') {
              addNotification(
                db,
                String(pen.RiderID),
                'Penalty Approved',
                `Penalty ${pen.PenaltyID} of ${finalAmt} AED (${pen.Reason}) was approved by Admin.`,
                'PENALTY_APPROVED'
              );
            } else if (status === 'REJECTED') {
              addNotification(
                db,
                String(pen.RiderID),
                'Penalty Rejected',
                `Penalty ${pen.PenaltyID} (${pen.Reason}) was rejected by Admin. Reason: ${rejReason}`,
                'PENALTY_REJECTED'
              );
            } else if (status === 'CANCELLED') {
              addNotification(
                db,
                String(pen.RiderID),
                'Penalty Cancelled',
                `Penalty ${pen.PenaltyID} (${pen.Reason}) was cancelled by Admin.`,
                'PENALTY_CANCELLED'
              );
            } else if (status === 'DISPUTED') {
              addNotification(
                db,
                String(pen.RiderID),
                'Penalty Marked Disputed',
                `Penalty ${pen.PenaltyID} (${pen.Reason}) status updated to DISPUTED by Admin.`,
                'PENALTY_UPDATED'
              );
            }
          }

          logActivity(db, 'ADMIN', String(admin.AdminID), 'REVIEW_PENALTY', `${pen.PenaltyID} -> ${status} (${finalAmt} AED)`);
          saveDb(db);
          return ok(`Penalty ${status.toLowerCase()}.`, normalizePenaltyRecord(pen));
        });
      }

      case 'recordPenaltyPayment': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetPenId = String(payload.PenaltyID || '').trim();
          const pen = (db.Penalty_Records || []).find((p) => String(p.PenaltyID).trim() === targetPenId);
          if (!pen) return err('Penalty record not found.');

          const appStatus = String(pen.ApprovalStatus || 'PENDING').trim().toUpperCase();
          if (!['APPROVED', 'DISPUTED'].includes(appStatus)) {
            return err(`Cannot record payment when penalty status is ${appStatus}. Approve the penalty first.`);
          }

          const finalAmt = roundAed(pen.FinalAmount ?? pen.ProposedAmount);
          const markFullPaid = payload.MarkFullPaid === true || String(payload.MarkFullPaid || '').toUpperCase() === 'TRUE';
          let newPaid = markFullPaid
            ? finalAmt
            : payload.PaymentDelta !== undefined
            ? roundAed(Number(pen.PaidAmount || 0) + Number(payload.PaymentDelta || 0))
            : roundAed(payload.PaidAmount ?? 0);

          if (!Number.isFinite(newPaid) || newPaid < 0) return err('Paid amount cannot be negative.');
          if (newPaid > finalAmt) newPaid = finalAmt;

          const outstanding = roundAed(Math.max(0, finalAmt - newPaid));
          const payStatus =
            finalAmt > 0 && newPaid >= finalAmt ? 'PAID' : newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
          const ts = nowDubai();

          pen.PaidAmount = newPaid;
          pen.OutstandingBalance = outstanding;
          pen.PaymentStatus = payStatus;
          if (payStatus === 'PAID' || payStatus === 'PARTIALLY_PAID') {
            pen.PaidAt = String(payload.PaidAt || ts).trim();
          } else {
            pen.PaidAt = '';
          }
          if (payload.AdminRemarks !== undefined) {
            pen.AdminRemarks = String(payload.AdminRemarks).trim();
          }
          pen.UpdatedAt = ts;

          if (pen.RiderID) {
            addNotification(
              db,
              String(pen.RiderID),
              payStatus === 'PAID' ? 'Penalty Marked Paid' : 'Penalty Payment Updated',
              payStatus === 'PAID'
                ? `Penalty ${pen.PenaltyID} (${finalAmt} AED · ${pen.Reason}) has been marked PAID.`
                : `Payment recorded on Penalty ${pen.PenaltyID}: ${newPaid} AED paid, ${outstanding} AED outstanding (${payStatus.replace('_', ' ')}).`,
              payStatus === 'PAID' ? 'PENALTY_PAID' : 'PENALTY_UPDATED'
            );
          }

          logActivity(db, 'ADMIN', String(admin.AdminID), 'PENALTY_PAYMENT', `${pen.PenaltyID} -> ${payStatus} (Paid ${newPaid} / ${finalAmt} AED)`);
          saveDb(db);
          return ok(`Penalty payment updated (${payStatus.replace('_', ' ')}).`, normalizePenaltyRecord(pen));
        });
      }

      case 'updatePenaltyRecord': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetPenId = String(payload.PenaltyID || '').trim();
          const pen = (db.Penalty_Records || []).find((p) => String(p.PenaltyID).trim() === targetPenId);
          if (!pen) return err('Penalty record not found.');

          const ts = nowDubai();
          if (payload.Reason !== undefined && String(payload.Reason).trim()) {
            pen.Reason = String(payload.Reason).trim();
          }
          if (payload.Description !== undefined) {
            pen.Description = String(payload.Description).trim();
          }
          if (payload.PenaltyDate !== undefined && String(payload.PenaltyDate).trim()) {
            pen.PenaltyDate = String(payload.PenaltyDate).trim().slice(0, 10);
          }
          if (payload.FinalAmount !== undefined && payload.FinalAmount !== '') {
            const amt = roundAed(payload.FinalAmount);
            if (!Number.isFinite(amt) || amt < 0) return err('Invalid amount.');
            pen.FinalAmount = amt;
          }
          if (payload.AdminRemarks !== undefined) {
            pen.AdminRemarks = String(payload.AdminRemarks).trim();
          }
          if (payload.ApprovalStatus !== undefined && String(payload.ApprovalStatus).trim()) {
            const nextStatus = String(payload.ApprovalStatus).trim().toUpperCase();
            if (!['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'].includes(nextStatus)) {
              return err('Invalid penalty status.');
            }
            if (nextStatus === 'REJECTED' && !String(payload.RejectionReason || pen.AdminRemarks || '').trim()) {
              return err('Rejection reason is required when rejecting a penalty.');
            }
            pen.ApprovalStatus = nextStatus;
            if (nextStatus === 'REJECTED') {
              pen.RejectionReason = String(payload.RejectionReason || pen.AdminRemarks || '').trim();
            }
          }

          const normalized = normalizePenaltyRecord(pen);
          pen.PaidAmount = normalized.PaidAmount;
          pen.OutstandingBalance = normalized.OutstandingBalance;
          pen.PaymentStatus = normalized.PaymentStatus;
          pen.UpdatedAt = ts;

          if (pen.RiderID) {
            const st = String(pen.ApprovalStatus || '');
            addNotification(
              db,
              String(pen.RiderID),
              st === 'CANCELLED' ? 'Penalty Cancelled' : 'Penalty Record Updated',
              `Penalty ${pen.PenaltyID} (${pen.Reason}) was updated by Admin. Status: ${normalized.DisplayStatus}, Amount: ${normalized.FinalAmount} AED.`,
              st === 'CANCELLED' ? 'PENALTY_CANCELLED' : 'PENALTY_UPDATED'
            );
          }

          logActivity(db, 'ADMIN', String(admin.AdminID), 'UPDATE_PENALTY', `Updated ${pen.PenaltyID}`);
          saveDb(db);
          return ok('Penalty record updated.', normalizePenaltyRecord(pen));
        });
      }

      case 'getEmergencyAlerts': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Emergency_Alerts)) db.Emergency_Alerts = [];
        const enriched = [...db.Emergency_Alerts].map((a) => {
          const rider = db.Riders.find((r) => r.RiderID === a.RiderID);
          const bike = db.Bikes.find((b) => b.BikeID === a.BikeID);
          return {
            ...a,
            RiderFullName: rider?.FullName || a.RiderName || a.RiderID,
            RiderMobile: rider?.Mobile || a.Mobile,
            RiderProject: rider?.Project || a.Project,
            RiderLocation: rider?.WorkLocation || a.WorkLocation,
            RiderPhotoFileID: rider?.ProfilePhotoFileID || '',
            BikeBrand: bike?.BikeBrand || '',
            BikeRegistration: bike?.RegistrationNumber || a.RegistrationNumber,
          };
        }).reverse();
        return ok('Emergency alerts loaded.', enriched);
      }

      case 'resolveEmergencyAlert': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        if (!Array.isArray(db.Emergency_Alerts)) db.Emergency_Alerts = [];
        const alertRow = db.Emergency_Alerts.find((a) => a.AlertID === payload.AlertID);
        if (!alertRow) return err('Emergency alert not found.');
        alertRow.Status = 'RESOLVED';
        alertRow.AdminRemarks = String(payload.AdminRemarks || 'Resolved by Ops');
        alertRow.ResolvedBy = admin.AdminEmail;
        alertRow.ResolvedAt = nowDubai();
        addNotification(db, String(alertRow.RiderID), 'Emergency Resolved', `Your emergency report (${alertRow.AlertType}) was marked resolved by admin.`, 'EMERGENCY_RESOLVED');
        logActivity(db, 'ADMIN', String(admin.AdminID), 'RESOLVE_EMERGENCY', `Resolved emergency alert ${alertRow.AlertID}`);
        saveDb(db);
        return ok('Emergency alert marked resolved.', alertRow);
      }

      case 'getAdminUsers': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const safeAdmins = db.Admin_Users.map((a) => {
          const copy = { ...a };
          delete copy.PasswordHash;
          return copy;
        });
        return ok('Admin users loaded.', safeAdmins);
      }

      case 'manageAdminUser': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN']);
        const op = String(payload.Operation || 'ADD').toUpperCase();
        if (op === 'ADD') {
          const email = String(payload.AdminEmail || '').trim().toLowerCase();
          const name = String(payload.AdminName || '').trim();
          const password = String(payload.Password || '').trim();
          const role = String(payload.Role || 'ADMIN').toUpperCase();
          if (!email || !name || !password) return err('Name, Email, and Password are required.');
          if (!['SUPER_ADMIN', 'ADMIN', 'VIEWER'].includes(role)) return err('Invalid role.');
          if (db.Admin_Users.some((a) => String(a.AdminEmail).toLowerCase() === email)) {
            return err('Admin email already exists.');
          }
          const created = {
            AdminID: generateId('ADM'),
            AdminName: name,
            AdminEmail: email,
            PasswordHash: hashSecret(password),
            Role: role,
            IsActive: 'TRUE',
            CreatedAt: nowDubai(),
          };
          db.Admin_Users.push(created);
          logActivity(db, 'ADMIN', String(admin.AdminID), 'ADD_ADMIN_USER', `Created ${role} user ${email}`);
          saveDb(db);
          const { PasswordHash: _ph, ...safeCreated } = created;
          return ok('Admin user created.', safeCreated);
        }
        if (op === 'TOGGLE') {
          const target = db.Admin_Users.find((a) => a.AdminID === payload.AdminID);
          if (!target) return err('Admin user not found.');
          target.IsActive = String(target.IsActive).toUpperCase() === 'TRUE' ? 'FALSE' : 'TRUE';
          logActivity(db, 'ADMIN', String(admin.AdminID), 'TOGGLE_ADMIN_USER', `${target.AdminEmail} -> ${target.IsActive}`);
          saveDb(db);
          return ok('Admin status updated.', null);
        }
        return err('Invalid admin operation.');
      }

      case 'getSettings': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        return ok('Settings loaded.', db.Settings);
      }

      case 'updateSettings': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const updates = Array.isArray(payload.settings) ? payload.settings : [{ SettingKey: payload.SettingKey, SettingValue: payload.SettingValue }];
        for (const item of updates) {
          if (!item || !item.SettingKey) continue;
          const row = db.Settings.find((s) => s.SettingKey === item.SettingKey);
          if (row) {
            row.SettingValue = String(item.SettingValue ?? '');
          }
        }
        logActivity(db, 'ADMIN', String(admin.AdminID), 'UPDATE_SETTINGS', 'Updated system settings.');
        saveDb(db);
        return ok('Settings saved.', db.Settings);
      }

      case 'registerMechanic': {
        return await withLock(() => {
          const db = loadDb();
          const mechId = String(payload.MechanicID || '').trim().toUpperCase();
          const fullName = String(payload.FullName || '').trim();
          const mobile = String(payload.Mobile || '').trim();
          const pin = String(payload.PIN || '').trim();
          if (!mechId || !fullName || !mobile || !pin) {
            return err('Mechanic ID, Full Name, Mobile, and PIN are required.');
          }
          if (!Array.isArray(db.Mechanics)) db.Mechanics = [];
          if (db.Mechanics.some((m) => String(m.MechanicID).toUpperCase() === mechId)) {
            return err(`Mechanic ID "${mechId}" already exists.`);
          }
          const ts = nowDubai();
          const rec = {
            MechanicID: mechId,
            FullName: fullName,
            Mobile: mobile,
            Email: String(payload.Email || '').trim(),
            Workshop: String(payload.Workshop || 'Main Workshop').trim(),
            Specialization: String(payload.Specialization || 'General Repair').trim(),
            Role: 'WORKSHOP_MECHANIC',
            PIN: pin,
            PasswordHash: hashPasswordScrypt(pin),
            Status: 'PENDING',
            IsActive: 'FALSE',
            CreatedBy: 'SELF_REGISTER',
            LastLogin: '',
            ResetAt: '',
            CreatedAt: ts,
            UpdatedAt: ts,
          };
          db.Mechanics.push(rec);
          logActivity(db, 'MECHANIC', mechId, 'REGISTER', `Workshop mechanic registered (pending Admin approval): ${fullName}`);
          saveDb(db);
          return ok('Mechanic registered! Please wait for Admin approval before logging in.', { MechanicID: mechId, Status: 'PENDING' });
        });
      }

      case 'loginMechanic': {
        const db = loadDb();
        const mechId = String(payload.MechanicID || '').trim().toUpperCase();
        const pin = String(payload.PIN || '').trim();
        if (!mechId || !pin) return err('Mechanic ID and PIN are required.');
        if (!Array.isArray(db.Mechanics)) db.Mechanics = [];
        const mech = db.Mechanics.find(
          (m) =>
            String(m.MechanicID).toUpperCase() === mechId &&
            (verifySecret(pin, m.PasswordHash) || (m.PIN && String(m.PIN) === pin))
        );
        if (!mech) return err('Invalid Mechanic ID or PIN.');

        const mechStatus = String(mech.Status || '').trim().toUpperCase();
        if (mechStatus === 'PENDING') {
          return err('Your mechanic account is awaiting Admin approval.', { status: 'PENDING' });
        }
        if (mechStatus !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
          return err(`Mechanic account is ${mechStatus.toLowerCase()}. Please contact FLEDX Admin.`, { status: mechStatus });
        }

        mech.LastLogin = nowDubai();
        const sess = createSession(db, 'MECHANIC', String(mech.MechanicID));
        logActivity(db, 'MECHANIC', mechId, 'LOGIN', 'Workshop mechanic logged in.');
        saveDb(db);
        return ok('Mechanic login successful.', { token: sess.token, expiresAt: sess.expiresAt, mechanic: sanitizeMechanic(mech) });
      }

      case 'loginOilChangeMechanic': {
        const db = loadDb();
        const mechId = String(payload.MechanicID || '').trim().toUpperCase();
        const password = String(payload.Password || '');
        if (!mechId || !password) return err('Mechanic ID and Password are required.');
        if (!Array.isArray(db.Mechanics)) db.Mechanics = [];
        const mech = db.Mechanics.find((m) => String(m.MechanicID).toUpperCase() === mechId);
        if (!mech || !verifySecret(password, mech.PasswordHash)) {
          return err('Invalid Mechanic ID or Password.');
        }
        if (String(mech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
          return err('FORBIDDEN: This account is not an Oil Change Mechanic account.');
        }
        const mechStatus = String(mech.Status || '').trim().toUpperCase();
        if (mechStatus !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
          return err('Account is deactivated or inactive. Contact FLEDX Admin.', { status: mechStatus });
        }
        mech.LastLogin = nowDubai();
        const sess = createSession(db, 'OIL_MECHANIC', String(mech.MechanicID));
        logActivity(db, 'OIL_MECHANIC', mechId, 'OIL_MECHANIC_LOGIN', 'Oil Change Mechanic logged in.');
        saveDb(db);
        return ok('Oil Change Mechanic login successful.', {
          token: sess.token,
          expiresAt: sess.expiresAt,
          mechanic: sanitizeMechanic(mech),
        });
      }

      case 'validateOilMechanicSession': {
        const db = loadDb();
        const { mechanic } = requireOilMechanic(db, payload.token);
        return ok('Session valid.', { mechanic: sanitizeMechanic(mechanic) });
      }

      case 'logoutOilMechanic': {
        const db = loadDb();
        if (typeof payload.token === 'string' && payload.token && db.Sessions[payload.token]) {
          delete db.Sessions[payload.token];
          saveDb(db);
        }
        return ok('Logged out successfully.', null);
      }

      case 'getOilMechanicDashboard': {
        const db = loadDb();
        const { mechanic } = requireOilMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        const assignedJobs = (db.Oil_Change || [])
          .filter((o) => String(o.Mechanic_ID || '').trim().toUpperCase() === mechId)
          .map((o) => sanitizeOilChangeForMechanic(enrichOilChangeRow(db, o)))
          .reverse();

        const unreadNotifications = (db.Notifications || [])
          .filter((n) => String(n.RiderID).toUpperCase() === mechId && String(n.IsRead).toUpperCase() !== 'TRUE')
          .reverse();

        const activeParts = (db.Oil_Change_Parts || []).filter(
          (p) => String(p.Active_Status || '').toUpperCase() === 'ACTIVE'
        );
        const myOtherPartRequests = (db.Other_Part_Requests || [])
          .filter((op) => String(op.Mechanic_ID || '').toUpperCase() === mechId)
          .reverse();

        return ok('Oil Change Mechanic dashboard loaded.', {
          mechanic: sanitizeMechanic(mechanic),
          jobs: assignedJobs,
          partsCatalogue: activeParts,
          otherPartRequests: myOtherPartRequests,
          counts: {
            newAssigned: assignedJobs.filter((j) => j.Workflow_Status === 'APPROVED_WAITING_MECHANIC').length,
            accepted: assignedJobs.filter((j) => j.Workflow_Status === 'MECHANIC_ACCEPTED').length,
            inProgress: assignedJobs.filter((j) => j.Workflow_Status === 'SERVICE_IN_PROGRESS').length,
            returned: assignedJobs.filter((j) => j.Workflow_Status === 'RETURNED_FOR_CORRECTION').length,
            completed: assignedJobs.filter((j) =>
              j.Workflow_Status === 'COMPLETED_PENDING_ADMIN_VERIFICATION' || j.Workflow_Status === 'COMPLETED'
            ).length,
          },
          unreadNotifications: unreadNotifications.length,
          latestNotification: unreadNotifications[0] || null,
        });
      }

      case 'getMechanicDashboard': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Jobs)) db.Mechanic_Jobs = [];
        if (!Array.isArray(db.Mechanic_Attendance)) db.Mechanic_Attendance = [];
        if (!Array.isArray(db.Mechanic_Overtime)) db.Mechanic_Overtime = [];

        const myJobs = db.Mechanic_Jobs.filter((j) => String(j.MechanicID).toUpperCase() === mechId);
        const today = todayDubai();
        const todayAtt = db.Mechanic_Attendance.find((a) => String(a.MechanicID).toUpperCase() === mechId && a.Date === today);
        const myOvertimes = db.Mechanic_Overtime.filter((o) => String(o.MechanicID).toUpperCase() === mechId);

        const mechUnreadRows = (db.Notifications || []).filter(
          (n) => String(n.RiderID).toUpperCase() === mechId && String(n.IsRead).toUpperCase() !== 'TRUE'
        );
        const stats = {
          totalJobs: myJobs.length,
          assigned: myJobs.filter((j) => j.Status === 'ASSIGNED').length,
          accepted: myJobs.filter((j) => j.Status === 'ACCEPTED').length,
          inProgress: myJobs.filter((j) => j.Status === 'IN_PROGRESS').length,
          completed: myJobs.filter((j) => j.Status === 'COMPLETED').length,
          todayAttendance: todayAtt || null,
          totalOvertimeHours: myOvertimes.filter((o) => o.ApprovalStatus === 'APPROVED').reduce((sum, o) => sum + Number(o.TotalHours || 0), 0),
          pendingOvertimeHours: myOvertimes.filter((o) => o.ApprovalStatus === 'PENDING').reduce((sum, o) => sum + Number(o.TotalHours || 0), 0),
          unreadNotifications: mechUnreadRows.length,
          latestNotification: mechUnreadRows.length > 0 ? mechUnreadRows[mechUnreadRows.length - 1] : null,
        };
        return ok('Mechanic dashboard loaded.', stats);
      }

      case 'getMechanicOilRequests': {
        const db = loadDb();
        const { mechanic } = requireOilJobMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        // STRICT PRIVACY: Mechanics ONLY see Oil_Change jobs explicitly assigned to their own Mechanic_ID
        const rows = (db.Oil_Change || [])
          .filter((o) => {
            const wf = mapLegacyOilStatus(String(o.Workflow_Status || o.RequestStatus || ''));
            if (wf === 'PENDING_ADMIN_APPROVAL' || wf === 'REJECTED') return false;
            return String(o.Mechanic_ID || '').trim().toUpperCase() === mechId;
          })
          .map((o) => sanitizeOilChangeForMechanic(enrichOilChangeRow(db, o)))
          .reverse();
        return ok('Assigned oil change jobs loaded.', rows);
      }

      case 'mechanicAcceptOilJob': {
        return await withLock(() => {
          const db = loadDb();
          const { mechanic, session } = requireOilJobMechanic(db, payload.token);
          const mechId = String(mechanic.MechanicID).trim().toUpperCase();
          const targetReqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === targetReqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          if (oilRow.Workflow_Status !== 'APPROVED_WAITING_MECHANIC') {
            return err(`Job cannot be accepted in status ${oilRow.Workflow_Status}.`);
          }
          if (String(oilRow.Mechanic_ID || '').trim().toUpperCase() !== mechId) {
            throw new Error('FORBIDDEN: Only the assigned mechanic can accept this oil change job.');
          }

          const ts = nowDubai();
          oilRow.Mechanic_ID = mechId;
          oilRow.Mechanic_Name = String(mechanic.FullName || mechId);
          oilRow.Mechanic_Assigned_Date = String(oilRow.Mechanic_Assigned_Date || ts);
          oilRow.Workflow_Status = 'MECHANIC_ACCEPTED';
          oilRow.RequestStatus = 'MECHANIC_ACCEPTED';
          oilRow.Updated_At = ts;

          upsertOilMechanicAssignment(db, {
            requestId: String(oilRow.Request_ID),
            bikeId: String(oilRow.Bike_ID),
            registrationNumber: String(oilRow.Registration_Number),
            riderId: String(oilRow.Rider_ID),
            mechId,
            mechName: String(mechanic.FullName || mechId),
            assignedBy: String(oilRow.Admin_ID || 'ADMIN'),
            assignmentStatus: 'ACCEPTED',
          });

          addNotification(
            db,
            String(oilRow.Rider_ID),
            'Mechanic Accepted Oil Service',
            `Mechanic ${oilRow.Mechanic_Name} (${mechId}) accepted your oil change request (${oilRow.Request_ID}).`,
            'OIL_MECHANIC_ACCEPTED'
          );
          logActivity(db, session.type, mechId, 'OIL_ACCEPT_JOB', `Accepted oil change job ${oilRow.Request_ID}`);
          saveDb(db);
          return ok('Oil change job accepted.', sanitizeOilChangeForMechanic(enrichOilChangeRow(db, oilRow)));
        });
      }

      case 'mechanicStartOilService': {
        return await withLock(() => {
          const db = loadDb();
          const { mechanic, session } = requireOilJobMechanic(db, payload.token);
          const mechId = String(mechanic.MechanicID).trim().toUpperCase();
          const targetReqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === targetReqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          if (String(oilRow.Mechanic_ID || '').toUpperCase() !== mechId) {
            throw new Error('FORBIDDEN: Only the assigned mechanic can start this service.');
          }
          if (!['MECHANIC_ACCEPTED', 'RETURNED_FOR_CORRECTION'].includes(String(oilRow.Workflow_Status))) {
            return err(`Service cannot be started from status ${oilRow.Workflow_Status}.`);
          }

          const ts = nowDubai();
          oilRow.Service_Start_Time = String(oilRow.Service_Start_Time || ts);
          oilRow.Workflow_Status = 'SERVICE_IN_PROGRESS';
          oilRow.RequestStatus = 'SERVICE_IN_PROGRESS';
          oilRow.Updated_At = ts;

          upsertOilMechanicAssignment(db, {
            requestId: String(oilRow.Request_ID),
            bikeId: String(oilRow.Bike_ID),
            registrationNumber: String(oilRow.Registration_Number),
            riderId: String(oilRow.Rider_ID),
            mechId,
            mechName: String(mechanic.FullName || mechId),
            assignedBy: String(oilRow.Admin_ID || 'ADMIN'),
            assignmentStatus: 'IN_PROGRESS',
          });

          addNotification(
            db,
            String(oilRow.Rider_ID),
            'Oil Change Service Started',
            `Mechanic ${oilRow.Mechanic_Name} started oil service for ${oilRow.Registration_Number}.`,
            'OIL_SERVICE_STARTED'
          );
          logActivity(db, session.type, mechId, 'OIL_START_SERVICE', `Started service for ${oilRow.Request_ID}`);
          saveDb(db);
          return ok('Oil service started.', sanitizeOilChangeForMechanic(enrichOilChangeRow(db, oilRow)));
        });
      }

      case 'mechanicCompleteOilService': {
        return await withLock(async () => {
          const db = loadDb();
          const { mechanic, session } = requireOilJobMechanic(db, payload.token);
          const mechId = String(mechanic.MechanicID).trim().toUpperCase();
          const targetReqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === targetReqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          if (String(oilRow.Mechanic_ID || '').toUpperCase() !== mechId) {
            throw new Error('FORBIDDEN: Only the assigned mechanic can complete this service.');
          }
          if (!['SERVICE_IN_PROGRESS', 'RETURNED_FOR_CORRECTION'].includes(String(oilRow.Workflow_Status))) {
            return err(`Service must be started before completion (current status: ${oilRow.Workflow_Status}).`);
          }

          const rawActualKm = payload.Actual_Service_KM ?? payload.ActualServiceKM;
          const actualKm = Number(rawActualKm);
          const lastApprovedKm = Number(oilRow.Last_Approved_Service_KM || 0);
          if (rawActualKm === '' || rawActualKm === undefined || !Number.isFinite(actualKm) || actualKm <= 0) {
            return err('Actual Service KM is required.');
          }
          if (actualKm < lastApprovedKm) {
            return err(`Actual Service KM (${actualKm}) cannot be lower than Last Approved Service KM (${lastApprovedKm}).`);
          }

          const completionDate = String(payload.Service_Completion_Date || payload.ServiceCompletionDate || todayDubai()).trim().slice(0, 10);
          const oilType = String(payload.Oil_Type || payload.OilType || '').trim();
          const oilQty = String(payload.Oil_Quantity || payload.OilQuantity || '').trim();
          const remarks = String(payload.Service_Remarks || payload.ServiceRemarks || '').trim();

          if (!completionDate) return err('Service completion date is required.');
          if (!oilType) return err('Oil type/grade is required.');
          if (!remarks) return err('Service remarks are required.');

          // Authoritative server-side price lookup from Official Parts Catalogue (protects against price tampering)
          const rawPartsInput = Array.isArray(payload.PartsUsed)
            ? payload.PartsUsed
            : Array.isArray(payload.Parts_Used)
            ? payload.Parts_Used
            : [];
          const rawPartsUsed = rawPartsInput as Array<Record<string, unknown>>;
          const labourCharge = roundAed(payload.Labour_Charge_AED ?? payload.LabourCharge ?? 0);
          const additionalCharges = roundAed(payload.Additional_Charges_AED ?? payload.AdditionalCharges ?? 0);
          const discountAmount = roundAed(payload.Discount_AED ?? payload.Discount ?? 0);

          if (labourCharge < 0 || additionalCharges < 0 || discountAmount < 0) {
            return err('Labour charge, additional charges, and discount cannot be negative.');
          }

          const existingUsageRows = (db.Oil_Change_Part_Usage || []).filter(
            (u) => String(u.Request_ID || '').trim() === String(oilRow.Request_ID)
          );
          const newUsageRows: Array<Record<string, unknown>> = [];
          let partsTotalAed = 0;

          for (const item of rawPartsUsed) {
            const partId = String(item.Part_ID || item.PartID || '').trim();
            const qty = Number(item.Quantity ?? 0);
            if (!partId || !Number.isFinite(qty) || qty <= 0) continue;

            const cataloguePart = (db.Oil_Change_Parts || []).find(
              (p) => String(p.Part_ID).trim() === partId
            );
            if (!cataloguePart) {
              return err(`Invalid part selected (${partId}). Only Admin-approved official parts may be billed.`);
            }
            const alreadySnapshotted = existingUsageRows.some((u) => String(u.Part_ID) === partId);
            if (String(cataloguePart.Active_Status || '').toUpperCase() !== 'ACTIVE' && !alreadySnapshotted) {
              return err(`Part "${cataloguePart.Part_Name}" (${partId}) is inactive in the official catalogue.`);
            }
            const oilBike = db.Bikes.find((b) => String(b.BikeID) === String(oilRow.Bike_ID));
            if (oilBike?.BikeBrand && !alreadySnapshotted && !doesPartMatchBikeBrand(cataloguePart, oilBike.BikeBrand)) {
              return err(`Part "${cataloguePart.Part_Name}" (${cataloguePart.Bike_Brand || 'Other'}) does not match bike brand ${oilBike.BikeBrand}.`);
            }

            // Always use official Unit_Price_AED from catalogue; never trust client prices
            const unitPrice = roundAed(cataloguePart.Unit_Price_AED);
            const lineTotal = roundAed(qty * unitPrice);
            partsTotalAed = roundAed(partsTotalAed + lineTotal);

            newUsageRows.push({
              Usage_ID: generateId('USG'),
              Request_ID: String(oilRow.Request_ID),
              Invoice_ID: '',
              Bike_ID: String(oilRow.Bike_ID),
              Rider_ID: String(oilRow.Rider_ID),
              Mechanic_ID: mechId,
              Part_ID: String(cataloguePart.Part_ID),
              Part_Name_Snapshot: String(cataloguePart.Part_Name),
              Category_Snapshot: String(cataloguePart.Category || 'General'),
              Quantity: qty,
              Unit_Price_Snapshot_AED: unitPrice,
              Line_Total_AED: lineTotal,
              Is_Approved_Item: 'PENDING',
              Created_At: nowDubai(),
            });
          }

          const grandTotalAed = roundAed(Math.max(0, partsTotalAed + labourCharge + additionalCharges - discountAmount));

          // Support both multi-file AttachedFiles and legacy single InvoiceBase64
          const incomingFiles = extractAttachedFilesPayload(payload);
          if (payload.InvoiceBase64 && payload.InvoiceMimeType) {
            const firstBase64 = String(payload.InvoiceBase64);
            const alreadyIncluded = incomingFiles.some((f) => f.base64 === firstBase64);
            if (!alreadyIncluded) {
              incomingFiles.unshift({
                base64: firstBase64,
                mimeType: String(payload.InvoiceMimeType),
                fileName: String(payload.InvoiceFileName || 'receipt.jpg'),
              });
            }
          }

          const uploadedSummaries: UploadedPrivateFileSummary[] = [];
          const driveSyncWarnings: string[] = [];
          for (const item of incomingFiles) {
            const uploaded = await savePrivateFileWithDriveSync(
              db,
              FOLDERS.OIL_CHANGE_INVOICES,
              String(oilRow.Bike_ID || 'BIKE'),
              `${oilRow.Request_ID}_INVOICE_${item.fileName}`,
              item.mimeType,
              item.base64,
              'OIL_INVOICE',
              String(oilRow.Request_ID),
              {
                fileType: 'OIL_CHANGE_INVOICE',
                mimeType: item.mimeType,
                relatedRecordId: String(oilRow.Request_ID),
                relatedRiderId: String(oilRow.Rider_ID),
                relatedBikeId: String(oilRow.Bike_ID),
                bikeNumber: String(oilRow.Registration_Number || oilRow.Bike_ID || ''),
                oilChangeRecordId: String(oilRow.Request_ID),
                uploadedBy: mechId,
                documentStatus: 'ACTIVE',
              }
            );
            uploadedSummaries.push(uploaded);
            appendFileToOilRecord(db, oilRow, uploaded.fileId, uploaded);
            if (uploaded.driveSyncStatus !== 'SYNCED' && uploaded.uploadError) {
              driveSyncWarnings.push(`${uploaded.fileName}: ${uploaded.uploadError}`);
            }
          }

          const primaryFileId =
            uploadedSummaries[0]?.fileId ||
            String(oilRow.Invoice_Drive_File_ID || '') ||
            (Array.isArray(oilRow.Attachment_File_IDs) ? String((oilRow.Attachment_File_IDs as unknown[])[0] || '') : '');
          if (!primaryFileId) {
            return err('Invoice or receipt photo/PDF upload is required.');
          }
          const primarySummary = uploadedSummaries[0];

          const ts = nowDubai();
          const invoiceNumber =
            String(oilRow.Invoice_Number || oilRow.InvoiceNumber || '') ||
            `INV-${todayDubai().replace(/-/g, '')}-${crypto.randomInt(1000, 9999)}`;
          if (!Array.isArray(db.Oil_Change_Invoices)) db.Oil_Change_Invoices = [];
          const invRec = db.Oil_Change_Invoices.find((inv) => String(inv.Request_ID || '').trim() === String(oilRow.Request_ID));
          const invoiceId = String(invRec?.Invoice_ID || oilRow.Invoice_ID || generateId('INV'));

          for (const u of newUsageRows) {
            u.Invoice_ID = invoiceId;
          }
          if (!Array.isArray(db.Oil_Change_Part_Usage)) db.Oil_Change_Part_Usage = [];
          db.Oil_Change_Part_Usage = [
            ...db.Oil_Change_Part_Usage.filter((u) => String(u.Request_ID || '').trim() !== String(oilRow.Request_ID)),
            ...newUsageRows,
          ];

          const snapshotJson = JSON.stringify(
            newUsageRows.map((u) => ({
              Part_ID: u.Part_ID,
              Part_Name_Snapshot: u.Part_Name_Snapshot,
              Category_Snapshot: u.Category_Snapshot,
              Quantity: u.Quantity,
              Unit_Price_Snapshot_AED: u.Unit_Price_Snapshot_AED,
              Line_Total_AED: u.Line_Total_AED,
            }))
          );

          const allAttachmentIds = Array.isArray(oilRow.Attachment_File_IDs)
            ? (oilRow.Attachment_File_IDs as unknown[]).map(String)
            : [primaryFileId];

          if (invRec) {
            invRec.Invoice_Number = invoiceNumber;
            invRec.Mechanic_ID = mechId;
            invRec.Mechanic_Name = String(mechanic.FullName || mechId);
            invRec.Service_Date = completionDate;
            invRec.Actual_Service_KM = actualKm;
            invRec.Parts_Total_AED = partsTotalAed;
            invRec.Labour_Charge_AED = labourCharge;
            invRec.Additional_Charges_AED = additionalCharges;
            invRec.Discount_AED = discountAmount;
            invRec.Grand_Total_AED = grandTotalAed;
            invRec.Parts_Snapshot_JSON = snapshotJson;
            invRec.Invoice_Status = 'PENDING_ADMIN_VERIFICATION';
            invRec.Drive_File_ID = primaryFileId;
            invRec.Attachment_File_IDs = allAttachmentIds;
            if (primarySummary) {
              invRec.FILE_NAME = primarySummary.fileName;
              invRec.FILE_TYPE = primarySummary.mimeType;
              invRec.DRIVE_FILE_ID = primarySummary.driveFileId;
              invRec.FILE_URL = primarySummary.fileUrl;
              invRec.UPLOAD_DATE = primarySummary.uploadDate;
            }
            invRec.BIKE_NUMBER = String(oilRow.Registration_Number || oilRow.Bike_ID || '');
            invRec.RIDER_ID = String(oilRow.Rider_ID || '');
            invRec.OIL_CHANGE_RECORD_ID = String(oilRow.Request_ID);
            invRec.Remarks = remarks;
            invRec.Updated_At = ts;
          } else {
            db.Oil_Change_Invoices.push({
              Invoice_ID: invoiceId,
              Invoice_Number: invoiceNumber,
              Request_ID: String(oilRow.Request_ID),
              Rider_ID: String(oilRow.Rider_ID),
              Rider_Name: String(oilRow.Rider_Name || oilRow.Rider_ID),
              Bike_ID: String(oilRow.Bike_ID),
              Registration_Number: String(oilRow.Registration_Number || ''),
              Mechanic_ID: mechId,
              Mechanic_Name: String(mechanic.FullName || mechId),
              Service_Date: completionDate,
              Actual_Service_KM: actualKm,
              Parts_Total_AED: partsTotalAed,
              Labour_Charge_AED: labourCharge,
              Additional_Charges_AED: additionalCharges,
              Discount_AED: discountAmount,
              Grand_Total_AED: grandTotalAed,
              Parts_Snapshot_JSON: snapshotJson,
              Invoice_Status: 'PENDING_ADMIN_VERIFICATION',
              Drive_File_ID: primaryFileId,
              Attachment_File_IDs: allAttachmentIds,
              FILE_NAME: primarySummary?.fileName || String(oilRow.FILE_NAME || ''),
              FILE_TYPE: primarySummary?.mimeType || String(oilRow.FILE_TYPE || ''),
              DRIVE_FILE_ID: primarySummary?.driveFileId || String(oilRow.DRIVE_FILE_ID || ''),
              FILE_URL: primarySummary?.fileUrl || buildAdminFileUrl(primaryFileId),
              UPLOAD_DATE: primarySummary?.uploadDate || ts,
              BIKE_NUMBER: String(oilRow.Registration_Number || oilRow.Bike_ID || ''),
              RIDER_ID: String(oilRow.Rider_ID || ''),
              OIL_CHANGE_RECORD_ID: String(oilRow.Request_ID),
              Verified_By: '',
              Verified_At: '',
              Remarks: remarks,
              Created_At: ts,
              Updated_At: ts,
            });
          }

          oilRow.Actual_Service_KM = actualKm;
          oilRow.Service_Completion_Date = completionDate;
          oilRow.Oil_Type = oilType;
          oilRow.Oil_Quantity = oilQty;
          oilRow.Service_Remarks = remarks;
          oilRow.Invoice_Drive_File_ID = primaryFileId;
          oilRow.InvoiceDriveFileID = primaryFileId;
          oilRow.Attachment_File_IDs = allAttachmentIds;
          if (primarySummary) {
            oilRow.FILE_NAME = primarySummary.fileName;
            oilRow.FILE_TYPE = primarySummary.mimeType;
            if (primarySummary.driveFileId) oilRow.DRIVE_FILE_ID = primarySummary.driveFileId;
            oilRow.FILE_URL = primarySummary.fileUrl;
            oilRow.UPLOAD_DATE = primarySummary.uploadDate;
          }
          oilRow.BIKE_NUMBER = String(oilRow.Registration_Number || oilRow.Bike_ID || '');
          oilRow.RIDER_ID = String(oilRow.Rider_ID || '');
          oilRow.OIL_CHANGE_RECORD_ID = String(oilRow.Request_ID);
          oilRow.Invoice_ID = invoiceId;
          oilRow.Invoice_Number = invoiceNumber;
          oilRow.InvoiceNumber = invoiceNumber;
          oilRow.Parts_Total_AED = partsTotalAed;
          oilRow.Labour_Charge_AED = labourCharge;
          oilRow.Additional_Charges_AED = additionalCharges;
          oilRow.Discount_AED = discountAmount;
          oilRow.Grand_Total_AED = grandTotalAed;
          oilRow.Final_Admin_Status = 'PENDING';
          oilRow.Final_Rejection_Reason = '';
          oilRow.Workflow_Status = 'COMPLETED_PENDING_ADMIN_VERIFICATION';
          oilRow.RequestStatus = 'COMPLETED_PENDING_ADMIN_VERIFICATION';
          oilRow.Updated_At = ts;

          upsertOilMechanicAssignment(db, {
            requestId: String(oilRow.Request_ID),
            bikeId: String(oilRow.Bike_ID),
            registrationNumber: String(oilRow.Registration_Number),
            riderId: String(oilRow.Rider_ID),
            mechId,
            mechName: String(mechanic.FullName || mechId),
            assignedBy: String(oilRow.Admin_ID || 'ADMIN'),
            assignmentStatus: 'PENDING_VERIFICATION',
          });

          addNotification(
            db,
            String(oilRow.Rider_ID),
            'Oil Service Completed — Pending Admin Verification',
            `Mechanic ${oilRow.Mechanic_Name} completed oil service (${oilRow.Request_ID}) at ${actualKm.toLocaleString()} KM. Waiting for final Admin verification.`,
            'OIL_PENDING_FINAL_VERIFICATION'
          );
          logActivity(
            db,
            session.type,
            mechId,
            'OIL_COMPLETE_SERVICE',
            `Completed service ${oilRow.Request_ID} at ${actualKm} KM · Bill ${grandTotalAed} AED · ${uploadedSummaries.length || 1} file(s) attached (COMPLETED_PENDING_ADMIN_VERIFICATION).`
          );
          saveDb(db);
          const enriched = sanitizeOilChangeForMechanic(enrichOilChangeRow(db, oilRow));
          return ok(
            driveSyncWarnings.length > 0
              ? `Service saved in private storage (Drive sync warning: ${driveSyncWarnings[0]}).`
              : 'Service completion and itemized invoice saved for Final Admin Verification.',
            { ...enriched, driveSyncWarnings }
          );
        });
      }

      case 'getMechanicJobs': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Jobs)) db.Mechanic_Jobs = [];
        const jobs = db.Mechanic_Jobs
          .filter((j) => String(j.MechanicID).toUpperCase() === mechId)
          .map((j) => {
            const bike = db.Bikes.find((b) => String(b.BikeID) === String(j.BikeID || ''));
            return {
              ...j,
              BikeBrand: String(j.BikeBrand || bike?.BikeBrand || ''),
            };
          });
        return ok('Mechanic jobs loaded.', jobs);
      }

      case 'mechanicUpdateJob': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Jobs)) db.Mechanic_Jobs = [];
        const jobId = String(payload.JobID || '').trim();
        const job = db.Mechanic_Jobs.find((j) => j.JobID === jobId);
        if (!job) return err('Job order not found.');
        if (String(job.MechanicID).toUpperCase() !== mechId) {
          throw new Error('FORBIDDEN: This repair job is assigned to another mechanic.');
        }

        const nextStatus = payload.Status ? String(payload.Status).trim().toUpperCase() : '';
        if (nextStatus && ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'RETURNED'].includes(nextStatus)) {
          job.Status = nextStatus;
        }
        if (payload.RepairNotes !== undefined) job.RepairNotes = String(payload.RepairNotes).trim();
        if (payload.PhotoFileIDs !== undefined) job.PhotoFileIDs = String(payload.PhotoFileIDs).trim();

        // Enforce official server-side catalogue AED prices if line items provided
        const partsUsageInput = Array.isArray(payload.partsUsage) ? payload.partsUsage : [];
        if (partsUsageInput.length > 0) {
          const ts = nowDubai();
          let authoritativePartsTotal = 0;
          const snapshots: Array<Record<string, unknown>> = [];
          const jobBike = db.Bikes.find((b) => String(b.BikeID) === String(job.BikeID || ''));
          const jobBikeBrand = String(job.BikeBrand || jobBike?.BikeBrand || '').trim();
          if (!Array.isArray(db.Oil_Change_Part_Usage)) db.Oil_Change_Part_Usage = [];
          for (const item of partsUsageInput) {
            const pid = String((item as Record<string, unknown>)?.Part_ID || '').trim();
            const qty = Math.max(1, Math.round(Number((item as Record<string, unknown>)?.Quantity || 1)));
            const part = (db.Oil_Change_Parts || []).find(
              (p) => isNotDeleted(p) && String(p.Part_ID) === pid && String(p.Active_Status).toUpperCase() === 'ACTIVE'
            );
            if (!part) return err(`Official part "${pid}" is not found or inactive.`);
            if (jobBikeBrand && !doesPartMatchBikeBrand(part, jobBikeBrand)) {
              return err(`Part "${part.Part_Name}" (${part.Bike_Brand || 'Other'}) is not compatible with bike brand ${jobBikeBrand}.`);
            }
            const unitPrice = roundAed(part.Unit_Price_AED);
            const lineTotal = roundAed(unitPrice * qty);
            authoritativePartsTotal = roundAed(authoritativePartsTotal + lineTotal);
            snapshots.push({
              Part_ID: pid,
              Part_Name: part.Part_Name,
              Part_Code: part.Part_Code,
              Category: part.Category,
              Quantity: qty,
              Unit_Price_AED: unitPrice,
              Line_Total_AED: lineTotal,
            });
            db.Oil_Change_Part_Usage.push({
              Usage_ID: generateId('USG'),
              Request_ID: jobId,
              Invoice_ID: jobId,
              Bike_ID: String(job.BikeID || ''),
              Rider_ID: String(job.RiderID || ''),
              Mechanic_ID: mechId,
              Part_ID: pid,
              Part_Name_Snapshot: part.Part_Name,
              Category_Snapshot: part.Category,
              Quantity: qty,
              Unit_Price_Snapshot_AED: unitPrice,
              Line_Total_AED: lineTotal,
              Is_Approved_Item: 'TRUE',
              Created_At: ts,
            });
          }
          job.PartsCost = authoritativePartsTotal;
          job.PartsSnapshotJson = JSON.stringify(snapshots);
        } else if (payload.PartsCost !== undefined) {
          job.PartsCost = roundAed(payload.PartsCost);
        }

        if (payload.LaborCost !== undefined) job.LaborCost = roundAed(payload.LaborCost);
        if (payload.OilCost !== undefined) job.OilCost = roundAed(payload.OilCost);
        job.TotalInvoice = roundAed(Number(job.LaborCost || 0) + Number(job.PartsCost || 0) + Number(job.OilCost || 0));
        if (payload.InvoiceNotes !== undefined) job.InvoiceNotes = String(payload.InvoiceNotes).trim();
        if (job.Status === 'COMPLETED') {
          job.CompletedDate = nowDubai();
        }
        saveDb(db);
        logActivity(db, 'MECHANIC', mechId, 'UPDATE_JOB', `Updated job ${jobId} to status ${job.Status}`);
        return ok('Job updated successfully.', job);
      }

      case 'mechanicCheckIn': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        const mechName = String(mechanic.FullName || payload.MechanicName || 'Mechanic').trim();
        if (!Array.isArray(db.Mechanic_Attendance)) db.Mechanic_Attendance = [];
        const today = todayDubai();
        const existing = db.Mechanic_Attendance.find((a) => String(a.MechanicID).toUpperCase() === mechId && a.Date === today);
        if (existing) {
          return ok('Already checked in for today.', existing);
        }
        const nowTime = nowDubai().slice(11);
        const record = {
          AttendanceID: generateId('ATT'),
          MechanicID: mechId,
          MechanicName: mechName,
          Date: today,
          CheckInTime: nowTime,
          CheckOutTime: '',
          BreakStartTime: '',
          BreakEndTime: '',
          DutyHours: 0,
          Status: 'ON_DUTY',
          CreatedAt: nowDubai(),
        };
        db.Mechanic_Attendance.push(record);
        saveDb(db);
        logActivity(db, 'MECHANIC', mechId, 'CHECK_IN', `Mechanic checked in at ${nowTime}`);
        return ok('Checked in successfully.', record);
      }

      case 'mechanicCheckOut': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Attendance)) db.Mechanic_Attendance = [];
        const today = todayDubai();
        const existing = db.Mechanic_Attendance.find((a) => String(a.MechanicID).toUpperCase() === mechId && a.Date === today);
        if (!existing) return err('No check-in record found for today.');
        const nowTime = nowDubai().slice(11);
        existing.CheckOutTime = nowTime;
        existing.Status = 'COMPLETED';

        // Calculate duty hours
        try {
          const inParts = String(existing.CheckInTime).split(':').map(Number);
          const outParts = nowTime.split(':').map(Number);
          const inMinutes = inParts[0] * 60 + inParts[1];
          const outMinutes = outParts[0] * 60 + outParts[1];
          const diffMinutes = Math.max(0, outMinutes - inMinutes);
          existing.DutyHours = Number((diffMinutes / 60).toFixed(2));
        } catch {
          existing.DutyHours = 8.0;
        }

        saveDb(db);
        logActivity(db, 'MECHANIC', mechId, 'CHECK_OUT', `Mechanic checked out at ${nowTime}`);
        return ok('Checked out successfully.', existing);
      }

      case 'mechanicBreakToggle': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Attendance)) db.Mechanic_Attendance = [];
        const today = todayDubai();
        const existing = db.Mechanic_Attendance.find((a) => String(a.MechanicID).toUpperCase() === mechId && a.Date === today);
        if (!existing) return err('Must check in before taking a break.');
        const nowTime = nowDubai().slice(11);
        if (existing.Status === 'ON_DUTY') {
          existing.Status = 'ON_BREAK';
          existing.BreakStartTime = nowTime;
        } else if (existing.Status === 'ON_BREAK') {
          existing.Status = 'ON_DUTY';
          existing.BreakEndTime = nowTime;
        }
        saveDb(db);
        return ok('Break status updated.', existing);
      }

      case 'mechanicRequestOvertime': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        const mechName = String(mechanic.FullName || payload.MechanicName || 'Mechanic').trim();
        if (!Array.isArray(db.Mechanic_Overtime)) db.Mechanic_Overtime = [];
        const startTime = String(payload.StartTime || '').trim();
        const endTime = String(payload.EndTime || '').trim();
        const hours = Number(payload.TotalHours || 0);
        const reason = String(payload.Reason || '').trim();

        if (!startTime || !endTime) {
          return err('Start Time and End Time are required.');
        }

        const ot = {
          OvertimeID: generateId('OT'),
          MechanicID: mechId,
          MechanicName: mechName,
          Date: String(payload.Date || todayDubai()),
          StartTime: startTime,
          EndTime: endTime,
          TotalHours: hours > 0 ? hours : 2,
          Reason: reason,
          ApprovalStatus: 'PENDING',
          ApprovedBy: '',
          ApprovedAt: '',
          AdminRemarks: '',
          CreatedAt: nowDubai(),
        };
        db.Mechanic_Overtime.push(ot);
        saveDb(db);
        logActivity(db, 'MECHANIC', mechId, 'OVERTIME_REQUEST', `Submitted ${ot.TotalHours}h overtime request`);
        return ok('Overtime request submitted for admin approval.', ot);
      }

      case 'getMechanicAttendance': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Attendance)) db.Mechanic_Attendance = [];
        const att = db.Mechanic_Attendance.filter((a) => String(a.MechanicID).toUpperCase() === mechId);
        return ok('Attendance loaded.', att);
      }

      case 'getMechanicOvertime': {
        const db = loadDb();
        const { mechanic } = requireMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        if (!Array.isArray(db.Mechanic_Overtime)) db.Mechanic_Overtime = [];
        const ot = db.Mechanic_Overtime.filter((o) => String(o.MechanicID).toUpperCase() === mechId);
        return ok('Overtime records loaded.', ot);
      }

      // Admin Mechanic Management
      case 'adminGetAllMechanics': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Mechanics)) db.Mechanics = [];
        return ok(
          'Mechanics list loaded.',
          db.Mechanics.filter(isNotDeleted).map((m) => sanitizeMechanic(m))
        );
      }

      case 'adminCreateMechanic': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const rawId = String(payload.MechanicID || '').trim().toUpperCase().replace(/\s+/g, '-');
          const fullName = String(payload.FullName || '').trim();
          const mobile = String(payload.Mobile || '').trim();
          const password = String(payload.Password || '');
          const role = String(payload.Role || 'OIL_CHANGE_MECHANIC').trim().toUpperCase();

          if (!fullName || !mobile) return err('Full Name and Mobile are required.');
          if (password.length < 6) return err('Password must be at least 6 characters.');
          if (!['OIL_CHANGE_MECHANIC', 'WORKSHOP_MECHANIC'].includes(role)) {
            return err('Role must be OIL_CHANGE_MECHANIC or WORKSHOP_MECHANIC.');
          }
          if (!Array.isArray(db.Mechanics)) db.Mechanics = [];
          const mechId = rawId || `OMECH-${crypto.randomInt(100, 999)}`;
          if (db.Mechanics.some((m) => String(m.MechanicID).toUpperCase() === mechId)) {
            return err(`Mechanic ID "${mechId}" already exists.`);
          }

          const ts = nowDubai();
          const rec: Record<string, unknown> = {
            MechanicID: mechId,
            FullName: fullName,
            Mobile: mobile,
            Email: String(payload.Email || '').trim(),
            Workshop: String(payload.Workshop || 'Oil Change Bay').trim(),
            Specialization: String(payload.Specialization || (role === 'OIL_CHANGE_MECHANIC' ? 'Engine Oil Service' : 'General Repair')).trim(),
            Role: role,
            PIN: '',
            PasswordHash: hashPasswordScrypt(password),
            Status: 'APPROVED',
            IsActive: 'TRUE',
            CreatedBy: String(admin.AdminEmail || admin.AdminID),
            LastLogin: '',
            ResetAt: '',
            CreatedAt: ts,
            UpdatedAt: ts,
          };
          db.Mechanics.push(rec);
          logActivity(db, 'ADMIN', String(admin.AdminID), 'CREATE_MECHANIC', `Created ${role} account ${mechId} (${fullName})`);
          saveDb(db);
          return ok(`${role === 'OIL_CHANGE_MECHANIC' ? 'Oil Change Mechanic' : 'Mechanic'} account created (${mechId}).`, sanitizeMechanic(rec));
        });
      }

      case 'adminToggleMechanicStatus': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const mechId = String(payload.MechanicID || '').trim().toUpperCase();
          const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === mechId);
          if (!mech) return err('Mechanic not found.');

          const activate =
            payload.IsActive !== undefined
              ? String(payload.IsActive).toUpperCase() === 'TRUE'
              : String(mech.Status || '').toUpperCase() !== 'APPROVED';
          const nextStatus = activate ? 'APPROVED' : 'INACTIVE';
          mech.Status = nextStatus;
          mech.IsActive = activate ? 'TRUE' : 'FALSE';
          mech.UpdatedAt = nowDubai();

          if (!activate) {
            purgeSubjectSessions(db, mechId);
          }

          addNotification(
            db,
            mechId,
            `Account ${activate ? 'Activated' : 'Deactivated'}`,
            activate
              ? 'Your FLEDX Mechanic account is now active.'
              : 'Your FLEDX Mechanic account was deactivated by Admin.',
            `MECHANIC_${nextStatus}`
          );
          logActivity(db, 'ADMIN', String(admin.AdminID), 'TOGGLE_MECHANIC_STATUS', `${mechId} -> ${nextStatus}`);
          saveDb(db);
          return ok(`Mechanic ${mechId} ${activate ? 'activated' : 'deactivated'}.`, sanitizeMechanic(mech));
        });
      }

      case 'adminResetMechanicPassword': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const mechId = String(payload.MechanicID || '').trim().toUpperCase();
          const newPassword = String(payload.NewPassword || payload.Password || '');
          if (!mechId) return err('MechanicID is required.');
          if (newPassword.length < 6) return err('New password must be at least 6 characters.');

          const mech = (db.Mechanics || []).find((m) => String(m.MechanicID).toUpperCase() === mechId);
          if (!mech) return err('Mechanic not found.');

          const ts = nowDubai();
          mech.PasswordHash = hashPasswordScrypt(newPassword);
          mech.PIN = '';
          mech.ResetAt = ts;
          mech.UpdatedAt = ts;
          purgeSubjectSessions(db, mechId);

          addNotification(
            db,
            mechId,
            'Password Reset by Admin',
            'Your FLEDX Mechanic password was reset by Admin. Please sign in with your new password.',
            'MECHANIC_PASSWORD_RESET'
          );
          logActivity(db, 'ADMIN', String(admin.AdminID), 'RESET_MECHANIC_PASSWORD', `Reset password for ${mechId}`);
          saveDb(db);
          return ok(`Password reset for mechanic ${mechId}. Active sessions cleared.`, sanitizeMechanic(mech));
        });
      }

      case 'adminApproveMechanic': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const mechId = String(payload.MechanicID || '').trim().toUpperCase();
        const status = String(payload.Status || 'APPROVED').trim().toUpperCase();
        if (!['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'INACTIVE'].includes(status)) {
          return err('Invalid mechanic status.');
        }
        const mech = db.Mechanics.find((m) => String(m.MechanicID).toUpperCase() === mechId);
        if (!mech) return err('Mechanic not found.');
        mech.Status = status;
        mech.IsActive = status === 'APPROVED' ? 'TRUE' : 'FALSE';
        mech.UpdatedAt = nowDubai();
        if (status !== 'APPROVED') {
          purgeSubjectSessions(db, mechId);
        }
        addNotification(
          db,
          mechId,
          `Mechanic Account ${status}`,
          status === 'APPROVED'
            ? 'Your FLEDX Mechanic account has been approved by Admin. You can now log in.'
            : `Your FLEDX Mechanic account status was updated to ${status}.`,
          `MECHANIC_${status}`
        );
        logActivity(db, 'ADMIN', String(admin.AdminID), 'APPROVE_MECHANIC', `${mechId} -> ${status}`);
        saveDb(db);
        return ok(`Mechanic status updated to ${status}.`, sanitizeMechanic(mech));
      }

      case 'adminAssignMechanicJob': {
        const db = loadDb();
        requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        if (!Array.isArray(db.Mechanic_Jobs)) db.Mechanic_Jobs = [];
        const mechId = String(payload.MechanicID || '').trim().toUpperCase();
        const mech = db.Mechanics.find((m) => String(m.MechanicID).toUpperCase() === mechId);
        const bikeId = String(payload.BikeID || '').trim();
        const bike = db.Bikes.find((b) => b.BikeID === bikeId);

        const newJob = {
          JobID: generateId('JOB'),
          MechanicID: mechId,
          MechanicName: mech ? String(mech.FullName) : 'Assigned Mechanic',
          BikeID: bikeId,
          RegistrationNumber: bike ? String(bike.RegistrationNumber) : String(payload.RegistrationNumber || 'N/A'),
          RiderID: String(payload.RiderID || ''),
          RiderName: String(payload.RiderName || ''),
          IssueSummary: String(payload.IssueSummary || '').trim(),
          AdminInstructions: String(payload.AdminInstructions || '').trim(),
          Status: 'ASSIGNED',
          RepairNotes: '',
          PhotoFileIDs: '',
          LaborCost: Number(payload.LaborCost || 0),
          PartsCost: Number(payload.PartsCost || 0),
          OilCost: Number(payload.OilCost || 0),
          TotalInvoice: Number(payload.LaborCost || 0) + Number(payload.PartsCost || 0) + Number(payload.OilCost || 0),
          InvoiceNotes: '',
          AssignedDate: todayDubai(),
          CompletedDate: '',
          CreatedAt: nowDubai(),
        };
        db.Mechanic_Jobs.push(newJob);
        addNotification(
          db,
          mechId,
          'New Repair Job Assigned',
          `Bike ${newJob.RegistrationNumber}: ${newJob.IssueSummary || 'New repair order assigned by Admin.'}`,
          'MECHANIC_JOB_ASSIGNED'
        );
        saveDb(db);
        return ok('Job order assigned to mechanic successfully.', newJob);
      }

      case 'adminGetMechanicAttendance': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Mechanic_Attendance)) db.Mechanic_Attendance = [];
        return ok('Mechanic attendance loaded.', db.Mechanic_Attendance);
      }

      case 'adminGetMechanicOvertime': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Mechanic_Overtime)) db.Mechanic_Overtime = [];
        return ok('Mechanic overtime loaded.', db.Mechanic_Overtime);
      }

      case 'adminReviewMechanicOvertime': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        if (!Array.isArray(db.Mechanic_Overtime)) db.Mechanic_Overtime = [];
        const otId = String(payload.OvertimeID || '').trim();
        const decision = String(payload.Decision || 'APPROVED').trim().toUpperCase();
        if (!['APPROVED', 'REJECTED'].includes(decision)) return err('Decision must be APPROVED or REJECTED.');
        const ot = db.Mechanic_Overtime.find((o) => String(o.OvertimeID).trim() === otId);
        if (!ot) return err('Overtime record not found.');
        ot.ApprovalStatus = decision;
        ot.ApprovedBy = admin.AdminEmail;
        ot.ApprovedAt = nowDubai();
        ot.AdminRemarks = String(payload.AdminRemarks || '').trim();
        addNotification(
          db,
          String(ot.MechanicID).toUpperCase(),
          `Overtime ${decision}`,
          `Your overtime request (${ot.TotalHours}h on ${ot.Date}) was ${decision.toLowerCase()}.${ot.AdminRemarks ? ` Remarks: ${ot.AdminRemarks}` : ''}`,
          `OVERTIME_${decision}`
        );
        logActivity(db, 'ADMIN', String(admin.AdminID), 'REVIEW_OVERTIME', `${ot.OvertimeID} -> ${decision}`);
        saveDb(db);
        return ok(`Overtime request ${decision.toLowerCase()}.`, ot);
      }

      case 'adminGetMechanicJobs': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Mechanic_Jobs)) db.Mechanic_Jobs = [];
        return ok('All mechanic jobs loaded.', db.Mechanic_Jobs);
      }

      case 'getTeamContacts': {
        const db = loadDb();
        if (!Array.isArray(db.Team_Contacts)) db.Team_Contacts = [];
        const contacts = db.Team_Contacts
          .filter((c) => String(c.Status || '').toUpperCase() === 'ACTIVE')
          .sort((a, b) => Number(a.DisplayOrder || 0) - Number(b.DisplayOrder || 0));
        return ok('Team contacts loaded.', contacts);
      }

      case 'adminGetTeamContacts': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Team_Contacts)) db.Team_Contacts = [];
        const contacts = db.Team_Contacts.sort((a, b) => Number(a.DisplayOrder || 0) - Number(b.DisplayOrder || 0));
        return ok('Admin team contacts loaded.', contacts);
      }

      case 'adminSaveTeamContact': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Team_Contacts)) db.Team_Contacts = [];
        const contactId = String(payload.ContactID || '').trim();
        const nameEn = String(payload.NameEnglish || '').trim();
        const nameAr = String(payload.NameArabic || '').trim();
        const deptEn = String(payload.DepartmentEnglish || '').trim();
        const deptAr = String(payload.DepartmentArabic || '').trim();
        const waNum = String(payload.WhatsAppNumber || '').trim();
        const phoneNum = String(payload.PhoneNumber || '').trim();
        const status = String(payload.Status || 'ACTIVE').trim();
        const displayOrder = Number(payload.DisplayOrder || 10);

        if (!nameEn || !waNum || !deptEn) {
          return err('Name, Department, and WhatsApp Number are required.');
        }

        let contact = db.Team_Contacts.find((c) => c.ContactID === contactId);
        if (contact) {
          contact.NameEnglish = nameEn;
          contact.NameArabic = nameAr;
          contact.DepartmentEnglish = deptEn;
          contact.DepartmentArabic = deptAr;
          contact.WhatsAppNumber = waNum;
          contact.PhoneNumber = phoneNum;
          contact.Status = status;
          contact.DisplayOrder = displayOrder;
          contact.UpdatedAt = nowDubai();
        } else {
          contact = {
            ContactID: generateId('CNT'),
            NameEnglish: nameEn,
            NameArabic: nameAr,
            DepartmentEnglish: deptEn,
            DepartmentArabic: deptAr,
            WhatsAppNumber: waNum,
            PhoneNumber: phoneNum,
            Status: status,
            DisplayOrder: displayOrder,
            CreatedAt: nowDubai(),
          };
          db.Team_Contacts.push(contact);
        }
        saveDb(db);
        return ok('Team contact saved successfully.', contact);
      }

      case 'adminDeleteTeamContact': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.Team_Contacts)) db.Team_Contacts = [];
        const contactId = String(payload.ContactID || '').trim();
        const idx = db.Team_Contacts.findIndex((c) => c.ContactID === contactId);
        if (idx === -1) return err('Team contact not found.');
        db.Team_Contacts.splice(idx, 1);
        saveDb(db);
        return ok('Team contact deleted successfully.', { ContactID: contactId });
      }

      case 'adminSendAlertNotification': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const targetGroup = String(payload.TargetGroup || 'ALL_RIDERS').toUpperCase();
        const targetId = String(payload.TargetID || '').trim().toUpperCase();
        const title = String(payload.Title || '').trim();
        const message = String(payload.Message || '').trim();
        const priority = String(payload.Priority || 'URGENT').toUpperCase();

        if (!title || !message) {
          return err('Alert title and message are required.');
        }

        const notifType = priority === 'URGENT' ? 'ADMIN_ALERT_URGENT' : priority === 'WARNING' ? 'ADMIN_ALERT_WARNING' : 'ADMIN_ALERT_INFO';
        let recipientIds: string[] = [];

        if (targetGroup === 'ALL_RIDERS') {
          recipientIds = db.Riders
            .filter((r) => String(r.Status).toUpperCase() === 'APPROVED')
            .map((r) => String(r.RiderID));
        } else if (targetGroup === 'SINGLE_RIDER') {
          const r = db.Riders.find((x) => String(x.RiderID).toUpperCase() === targetId);
          if (!r) return err(`Rider "${targetId}" not found.`);
          recipientIds = [String(r.RiderID)];
        } else if (targetGroup === 'ALL_MECHANICS') {
          recipientIds = (db.Mechanics || [])
            .filter((m) => String(m.Status).toUpperCase() === 'APPROVED')
            .map((m) => String(m.MechanicID).toUpperCase());
        } else if (targetGroup === 'SINGLE_MECHANIC') {
          const m = (db.Mechanics || []).find((x) => String(x.MechanicID).toUpperCase() === targetId);
          if (!m) return err(`Mechanic "${targetId}" not found.`);
          recipientIds = [String(m.MechanicID).toUpperCase()];
        } else {
          return err('Invalid target group.');
        }

        if (recipientIds.length === 0) {
          return err('No active recipients found for the selected target.');
        }

        for (const rid of recipientIds) {
          addNotification(db, rid, title, message, notifType);
        }

        logActivity(
          db,
          'ADMIN',
          String(admin.AdminID),
          'SEND_ALERT_NOTIFICATION',
          `Sent ${priority} alert "${title}" to ${recipientIds.length} recipient(s) (${targetGroup}${targetId ? `: ${targetId}` : ''})`
        );
        saveDb(db);
        return ok(`Alert sent to ${recipientIds.length} recipient(s) with notification ringtone.`, {
          sentCount: recipientIds.length,
          targetGroup,
          priority,
        });
      }

      case 'adminGetSentAlerts': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const alerts = db.Notifications
          .filter((n) => String(n.NotificationType || '').startsWith('ADMIN_ALERT_'))
          .slice(-100)
          .reverse();
        return ok('Sent alerts loaded.', alerts);
      }

      case 'getMechanicNotifications': {
        const db = loadDb();
        const { mechanic } = requireOilJobMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        const rows = (db.Notifications || [])
          .filter((n) => String(n.RiderID).toUpperCase() === mechId)
          .reverse();
        return ok('Mechanic notifications loaded.', rows);
      }

      case 'markMechanicNotificationRead': {
        const db = loadDb();
        const { mechanic } = requireOilJobMechanic(db, payload.token);
        const mechId = String(mechanic.MechanicID).trim().toUpperCase();
        const notifId = String(payload.NotificationID || '').trim();
        if (notifId === 'ALL' && mechId) {
          for (const n of db.Notifications) {
            if (String(n.RiderID).toUpperCase() === mechId) {
              n.IsRead = 'TRUE';
            }
          }
          saveDb(db);
          return ok('All notifications marked as read.', null);
        }
        const ntf = db.Notifications.find(
          (n) => n.NotificationID === notifId && String(n.RiderID).toUpperCase() === mechId
        );
        if (!ntf) return err('Notification not found.');
        ntf.IsRead = 'TRUE';
        saveDb(db);
        return ok('Notification marked as read.', ntf);
      }

      case 'getAppDownloads': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        if (!Array.isArray(db.App_Downloads)) db.App_Downloads = [];
        return ok('App downloads loaded.', db.App_Downloads);
      }

      case 'updateAppDownload': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        const appId = String(payload.AppID || '').trim().toLowerCase();
        if (!Array.isArray(db.App_Downloads)) db.App_Downloads = [];
        const appItem = db.App_Downloads.find((a) => String(a.AppID).toLowerCase() === appId);
        if (!appItem) return err(`App record for '${appId}' not found.`);

        if (payload.Version !== undefined) appItem.Version = String(payload.Version).trim();
        if (payload.ApkFileName !== undefined) appItem.ApkFileName = String(payload.ApkFileName).trim();
        if (payload.ApkFileSize !== undefined) appItem.ApkFileSize = String(payload.ApkFileSize).trim();
        if (payload.DownloadUrl !== undefined) appItem.DownloadUrl = String(payload.DownloadUrl).trim();
        if (payload.WindowsExeFileName !== undefined) appItem.WindowsExeFileName = String(payload.WindowsExeFileName).trim();
        if (payload.WindowsExeFileSize !== undefined) appItem.WindowsExeFileSize = String(payload.WindowsExeFileSize).trim();
        if (payload.WindowsDownloadUrl !== undefined) appItem.WindowsDownloadUrl = String(payload.WindowsDownloadUrl).trim();
        if (payload.Description !== undefined) appItem.Description = String(payload.Description).trim();
        if (payload.ReleaseNotes !== undefined) appItem.ReleaseNotes = String(payload.ReleaseNotes).trim();
        appItem.UpdatedAt = nowDubai();

        logActivity(db, 'ADMIN', String(admin.AdminID), 'UPDATE_APP_DOWNLOAD', `Updated app download settings for ${appId} (v${appItem.Version})`);
        saveDb(db);
        return ok('App download configuration updated successfully.', appItem);
      }

      // ======================== PARTS CATALOGUE, PART/REPAIR REQUESTS & REPORTS ========================
      case 'getPartsCatalogue': {
        const db = loadDb();
        const sess = validateSessionToken(typeof payload.token === 'string' ? payload.token : undefined);
        if (!sess) {
          throw new Error('UNAUTHORIZED: Please log in to view parts catalogue.');
        }
        const activeList: Array<Record<string, unknown>> = (db.Oil_Change_Parts || [])
          .filter(isNotDeleted)
          .map((p: Record<string, unknown>) => ({
            ...p,
            Bike_Brand: formatCanonicalBikeBrand(p.Bike_Brand ?? p.BikeBrand ?? p.Compatibility ?? 'All Bikes'),
          }));
        if (sess.type === 'ADMIN') {
          return ok('Official parts catalogue loaded.', {
            parts: [...activeList].reverse(),
            priceHistory: [...(db.Parts_Price_History || [])].reverse(),
          });
        }
        let activeParts = activeList.filter(
          (p) => String(p.Active_Status || '').toUpperCase() === 'ACTIVE'
        );
        let assignedBikeBrand = '';
        if (sess.type === 'RIDER') {
          const bike = getActiveBikeForRider(db, String(sess.subjectId));
          assignedBikeBrand = String(bike?.BikeBrand || '').trim();
          activeParts = assignedBikeBrand
            ? activeParts
                .filter((p) => doesPartMatchBikeBrand(p, assignedBikeBrand, { allowUniversal: false }))
                .map((p) => stripPartPricesForRider(p))
            : [];
        } else if (payload.Bike_Brand) {
          const reqBrand = String(payload.Bike_Brand || '').trim();
          if (reqBrand && normalizeBikeBrandKey(reqBrand) !== 'ALL_BIKES') {
            activeParts = activeParts.filter((p) => doesPartMatchBikeBrand(p, reqBrand));
          }
        }
        return ok('Approved parts catalogue loaded.', {
          parts: activeParts,
          priceHistory: [],
          assignedBikeBrand,
        });
      }

      case 'getPartsPriceHistory': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const partId = String(payload.Part_ID || payload.PartID || '').trim();
        const rows = (db.Parts_Price_History || [])
          .filter((h) => !partId || String(h.Part_ID) === partId)
          .reverse();
        return ok('Parts price history loaded.', rows);
      }

      case 'adminSavePart': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const partId = String(payload.Part_ID || payload.PartID || '').trim();
          const partName = String(payload.Part_Name || payload.PartName || '').trim();
          const partCode = String(payload.Part_Code || payload.PartCode || '').trim().toUpperCase();
          const category = String(payload.Category || 'General').trim();
          const bikeBrand = formatCanonicalBikeBrand(
            payload.Bike_Brand || payload.BikeBrand || payload.Compatibility || 'All Bikes'
          );
          const description = String(payload.Description || '').trim();
          const rawPrice = payload.Unit_Price_AED ?? payload.UnitPriceAED;
          const unitPrice = roundAed(rawPrice);
          const activeStatus = String(payload.Active_Status || 'ACTIVE').trim().toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
          const reason = String(payload.Reason || payload.PriceChangeReason || '').trim();

          if (!partName) return err('Part Name is required.');
          if (rawPrice === undefined || rawPrice === null || rawPrice === '' || !Number.isFinite(Number(rawPrice)) || unitPrice < 0) {
            return err('Valid official price in AED (>= 0) is required.');
          }

          if (!Array.isArray(db.Oil_Change_Parts)) db.Oil_Change_Parts = [];
          if (!Array.isArray(db.Parts_Price_History)) db.Parts_Price_History = [];
          const adminId = String(admin.AdminEmail || admin.AdminID);
          const ts = nowDubai();

          if (partId) {
            const existing = db.Oil_Change_Parts.find((p) => String(p.Part_ID) === partId);
            if (!existing) return err(`Part ${partId} not found.`);
            const prevPrice = roundAed(existing.Unit_Price_AED);

            existing.Part_Name = partName;
            existing.Part_Code = partCode;
            existing.Category = category;
            existing.Bike_Brand = bikeBrand;
            existing.Description = description;
            existing.Unit_Price_AED = unitPrice;
            existing.Active_Status = activeStatus;
            existing.Updated_By = adminId;
            existing.Updated_At = ts;

            if (prevPrice !== unitPrice) {
              db.Parts_Price_History.push({
                History_ID: generateId('PPH'),
                Part_ID: partId,
                Part_Name: partName,
                Previous_Price_AED: prevPrice,
                New_Price_AED: unitPrice,
                Reason: reason || 'Admin official price update',
                Changed_By: adminId,
                Changed_At: ts,
              });
            }
            logActivity(db, 'ADMIN', String(admin.AdminID), 'UPDATE_PART', `Updated part ${partId} (${partName} · ${bikeBrand} · ${unitPrice} AED)`);
            saveDb(db);
            return ok(`Part ${partName} updated (${unitPrice} AED). Historical invoices remain unchanged.`, existing);
          } else {
            const newId = generateId('PRT');
            const rec: Record<string, unknown> = {
              Part_ID: newId,
              Part_Name: partName,
              Part_Code: partCode,
              Category: category,
              Bike_Brand: bikeBrand,
              Description: description,
              Unit_Price_AED: unitPrice,
              Active_Status: activeStatus,
              Created_By: adminId,
              Created_At: ts,
              Updated_By: adminId,
              Updated_At: ts,
            };
            db.Oil_Change_Parts.push(rec);
            db.Parts_Price_History.push({
              History_ID: generateId('PPH'),
              Part_ID: newId,
              Part_Name: partName,
              Previous_Price_AED: 0,
              New_Price_AED: unitPrice,
              Reason: reason || 'Initial official catalogue price',
              Changed_By: adminId,
              Changed_At: ts,
            });
            logActivity(db, 'ADMIN', String(admin.AdminID), 'CREATE_PART', `Added official part ${newId} (${partName} · ${bikeBrand} · ${unitPrice} AED)`);
            saveDb(db);
            return ok(`Official part "${partName}" added at ${unitPrice} AED.`, rec);
          }
        });
      }

      case 'adminTogglePartStatus': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const partId = String(payload.Part_ID || payload.PartID || '').trim();
          const part = (db.Oil_Change_Parts || []).find((p) => String(p.Part_ID) === partId);
          if (!part) return err('Part not found.');
          const nextStatus =
            payload.Active_Status !== undefined
              ? String(payload.Active_Status).toUpperCase() === 'ACTIVE'
                ? 'ACTIVE'
                : 'INACTIVE'
              : String(part.Active_Status).toUpperCase() === 'ACTIVE'
              ? 'INACTIVE'
              : 'ACTIVE';
          part.Active_Status = nextStatus;
          part.Updated_By = String(admin.AdminEmail || admin.AdminID);
          part.Updated_At = nowDubai();
          logActivity(db, 'ADMIN', String(admin.AdminID), 'TOGGLE_PART_STATUS', `Part ${partId} -> ${nextStatus}`);
          saveDb(db);
          return ok(`Part "${part.Part_Name}" is now ${nextStatus}.`, part);
        });
      }

      case 'riderSubmitPartRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { rider } = requireRider(db, payload.token);
          const riderId = String(rider.RiderID);
          const bike = getActiveBikeForRider(db, riderId);
          if (!bike) {
            return err('No active bike assigned to your account. Only riders with an assigned bike can submit part requests.');
          }
          const requestType =
            String(payload.Request_Type || 'CATALOGUE_PART').trim().toUpperCase() === 'NEW_PART_PROPOSAL'
              ? 'NEW_PART_PROPOSAL'
              : 'CATALOGUE_PART';
          const problemDescription = String(payload.Problem_Description || payload.Description || '').trim();
          if (!problemDescription) return err('Problem description is required.');

          const bikeBrand = formatCanonicalBikeBrand(bike.BikeBrand || '');
          const requestedItems: Array<{
            cataloguePartId: string;
            proposedPartName: string;
            proposedCategory: string;
            quantity: number;
          }> = [];

          if (requestType === 'CATALOGUE_PART') {
            const rawMulti = Array.isArray(payload.Selected_Parts) ? payload.Selected_Parts : [];
            const idList =
              rawMulti.length > 0
                ? rawMulti
                    .map((item: Record<string, unknown>) => ({
                      partId: String(item?.Part_ID || item?.PartID || '').trim(),
                      qty: Math.max(1, Math.min(50, Math.round(Number(item?.Quantity || 1)))),
                    }))
                    .filter((x) => x.partId)
                : [
                    {
                      partId: String(payload.Catalogue_Part_ID || payload.Part_ID || '').trim(),
                      qty: Math.max(1, Math.min(50, Math.round(Number(payload.Quantity || 1)))),
                    },
                  ].filter((x) => x.partId);

            if (idList.length === 0) {
              return err('Please select or add at least one part from your bike parts list.');
            }

            for (const entry of idList) {
              const catPart = (db.Oil_Change_Parts || []).find(
                (p) =>
                  isNotDeleted(p) &&
                  String(p.Part_ID) === entry.partId &&
                  String(p.Active_Status).toUpperCase() === 'ACTIVE'
              );
              if (!catPart) return err('Please select active parts from your bike catalogue.');
              if (bike.BikeBrand && !doesPartMatchBikeBrand(catPart, bike.BikeBrand, { allowUniversal: false })) {
                return err(`Selected part "${catPart.Part_Name}" is not compatible with your assigned bike (${bike.BikeBrand}).`);
              }
              requestedItems.push({
                cataloguePartId: entry.partId,
                proposedPartName: String(catPart.Part_Name),
                proposedCategory: String(catPart.Category || 'General'),
                quantity: entry.qty,
              });
            }
          } else {
            const proposedPartName = String(payload.Proposed_Part_Name || '').trim();
            const proposedCategory = String(payload.Proposed_Category || payload.Category || 'General').trim();
            if (!proposedPartName) return err('Proposed part name is required for a new part request.');
            requestedItems.push({
              cataloguePartId: '',
              proposedPartName,
              proposedCategory,
              quantity: Math.max(1, Math.min(50, Math.round(Number(payload.Quantity || 1)))),
            });
          }

          let photoFileId = '';
          const firstReqId = generateId('PREQ');
          if (payload.PhotoBase64 && payload.PhotoMimeType) {
            photoFileId = savePrivateFile(
              db,
              FOLDERS.PARTS_REQUEST_PHOTOS,
              riderId,
              String(payload.PhotoFileName || 'part_request.jpg'),
              String(payload.PhotoMimeType),
              String(payload.PhotoBase64),
              'PARTS_REQUEST_PHOTO',
              riderId,
              {
                fileType: 'PARTS_REQUEST_PHOTO',
                relatedRecordId: firstReqId,
                relatedRiderId: riderId,
                relatedBikeId: String(bike.BikeID),
                uploadedBy: riderId,
                documentStatus: 'ACTIVE',
              }
            );
          }

          const ts = nowDubai();
          if (!Array.isArray(db.Rider_Part_Requests)) db.Rider_Part_Requests = [];
          if (!Array.isArray(db.Repair_Requests)) db.Repair_Requests = [];

          const createdRecords: Array<Record<string, unknown>> = [];
          requestedItems.forEach((item, idx) => {
            const partReqId = idx === 0 ? firstReqId : generateId('PREQ');
            const descWithQty = item.quantity > 1 ? `[Qty: ${item.quantity}] ${problemDescription}` : problemDescription;
            const rec: Record<string, unknown> = {
              Part_Req_ID: partReqId,
              Rider_ID: riderId,
              Rider_Name: String(rider.FullName || riderId),
              Bike_ID: String(bike.BikeID),
              Bike_Brand: bikeBrand,
              Registration_Number: String(bike.RegistrationNumber),
              Request_Type: requestType,
              Catalogue_Part_ID: item.cataloguePartId,
              Proposed_Part_Name: item.proposedPartName,
              Proposed_Category: item.proposedCategory,
              Quantity: item.quantity,
              Problem_Description: descWithQty,
              Photo_File_ID: photoFileId,
              Workflow_Status: 'PENDING_ADMIN_APPROVAL',
              Admin_ID: '',
              Admin_Decision_Date: '',
              Approved_Part_ID: '',
              Approved_Official_Price_AED: '',
              Rejection_Reason: '',
              Created_At: ts,
              Updated_At: ts,
            };
            db.Rider_Part_Requests.push(rec);

            const repairReqId = generateId('RPR');
            db.Repair_Requests.push({
              Repair_Req_ID: repairReqId,
              Rider_ID: riderId,
              Rider_Name: String(rider.FullName || riderId),
              Bike_ID: String(bike.BikeID),
              Bike_Brand: bikeBrand,
              Registration_Number: String(bike.RegistrationNumber),
              Category: item.proposedCategory,
              Issue_Summary:
                requestType === 'NEW_PART_PROPOSAL'
                  ? `New Part Proposal: ${item.proposedPartName}`
                  : `Part Change (${item.quantity}x): ${item.proposedPartName}`,
              Description: descWithQty,
              Photo_File_ID: photoFileId,
              Part_Req_ID: partReqId,
              Workflow_Status: 'PENDING_ADMIN_APPROVAL',
              Admin_ID: '',
              Admin_Notes: '',
              Assigned_Mechanic_ID: '',
              Created_At: ts,
              Updated_At: ts,
            });
            createdRecords.push(stripPartPricesForRider(rec));
          });

          const summaryNames = requestedItems
            .map((i) => (i.quantity > 1 ? `${i.proposedPartName} x${i.quantity}` : i.proposedPartName))
            .join(', ');
          addNotification(
            db,
            'ADMIN',
            requestType === 'NEW_PART_PROPOSAL'
              ? 'New Part Proposal Pending Approval'
              : `New Rider Part Request (${requestedItems.length})`,
            `${rider.FullName} (${riderId}) · ${bike.RegistrationNumber} (${bikeBrand}) requested: ${summaryNames}.`,
            'PART_REQUEST_SUBMITTED'
          );
          logActivity(db, 'RIDER', riderId, 'SUBMIT_PART_REQUEST', `${firstReqId} (${requestType}): ${summaryNames}`);
          saveDb(db);
          return ok(
            requestType === 'NEW_PART_PROPOSAL'
              ? 'New part added and sent for Admin approval.'
              : `${requestedItems.length} part request${requestedItems.length > 1 ? 's' : ''} submitted for Admin approval.`,
            createdRecords.length === 1 ? createdRecords[0] : createdRecords
          );
        });
      }

      case 'riderSubmitRepairRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { rider } = requireRider(db, payload.token);
          const riderId = String(rider.RiderID);
          const bike = getActiveBikeForRider(db, riderId);
          if (!bike) return err('No active bike assigned to your account.');
          const category = String(payload.Category || 'General Repair').trim();
          const summary = String(payload.Issue_Summary || payload.IssueSummary || '').trim();
          const description = String(payload.Description || '').trim();
          if (!summary || !description) return err('Issue summary and description are required.');

          const repairReqId = generateId('RPR');
          let photoFileId = '';
          if (payload.PhotoBase64 && payload.PhotoMimeType) {
            photoFileId = savePrivateFile(
              db,
              FOLDERS.REPAIR_REQUEST_PHOTOS,
              riderId,
              String(payload.PhotoFileName || 'repair_request.jpg'),
              String(payload.PhotoMimeType),
              String(payload.PhotoBase64),
              'REPAIR_REQUEST_PHOTO',
              riderId,
              {
                fileType: 'REPAIR_REQUEST_PHOTO',
                relatedRecordId: repairReqId,
                relatedRiderId: riderId,
                relatedBikeId: String(bike.BikeID),
                uploadedBy: riderId,
                documentStatus: 'ACTIVE',
              }
            );
          }

          const ts = nowDubai();
          const rec: Record<string, unknown> = {
            Repair_Req_ID: repairReqId,
            Rider_ID: riderId,
            Rider_Name: String(rider.FullName || riderId),
            Bike_ID: String(bike.BikeID),
            Registration_Number: String(bike.RegistrationNumber),
            Category: category,
            Issue_Summary: summary,
            Description: description,
            Photo_File_ID: photoFileId,
            Part_Req_ID: '',
            Workflow_Status: 'PENDING_ADMIN_APPROVAL',
            Admin_ID: '',
            Admin_Notes: '',
            Assigned_Mechanic_ID: '',
            Created_At: ts,
            Updated_At: ts,
          };
          if (!Array.isArray(db.Repair_Requests)) db.Repair_Requests = [];
          db.Repair_Requests.push(rec);

          addNotification(
            db,
            'ADMIN',
            'New Repair Request',
            `${rider.FullName} (${riderId}) · ${bike.RegistrationNumber}: ${summary}`,
            'REPAIR_REQUEST_SUBMITTED'
          );
          logActivity(db, 'RIDER', riderId, 'SUBMIT_REPAIR_REQUEST', `${repairReqId}: ${summary}`);
          saveDb(db);
          return ok('Repair request submitted to Admin.', rec);
        });
      }

      case 'getMyPartsAndRepairRequests': {
        const db = loadDb();
        const { rider } = requireRider(db, payload.token);
        const riderIdUpper = String(rider.RiderID).toUpperCase();
        const bike = getActiveBikeForRider(db, String(rider.RiderID));
        const bikeBrand = String(bike?.BikeBrand || '').trim();
        const partRequests = (db.Rider_Part_Requests || [])
          .filter((r) => String(r.Rider_ID || '').toUpperCase() === riderIdUpper)
          .reverse()
          .map((r) => stripPartPricesForRider(r));
        const repairRequests = (db.Repair_Requests || [])
          .filter((r) => String(r.Rider_ID || '').toUpperCase() === riderIdUpper)
          .reverse();
        const activeParts = bikeBrand
          ? (db.Oil_Change_Parts || [])
              .filter(
                (p) =>
                  isNotDeleted(p) &&
                  String(p.Active_Status || '').toUpperCase() === 'ACTIVE' &&
                  doesPartMatchBikeBrand(p, bikeBrand, { allowUniversal: false })
              )
              .map((p) =>
                stripPartPricesForRider({
                  ...p,
                  Bike_Brand: formatCanonicalBikeBrand(p.Bike_Brand ?? p.BikeBrand ?? p.Compatibility ?? 'All Bikes'),
                })
              )
          : [];
        const approvedInvoices = (db.Oil_Change_Invoices || [])
          .filter(
            (inv) =>
              String(inv.Rider_ID || '').toUpperCase() === riderIdUpper &&
              String(inv.Invoice_Status || '').toUpperCase() === 'APPROVED'
          )
          .reverse();
        return ok('Parts and repair requests loaded.', {
          partRequests,
          repairRequests,
          catalogue: activeParts,
          assignedBikeBrand: bikeBrand,
          approvedInvoices,
        });
      }

      case 'adminGetPartsAndRepairRequests': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const withBrand = (arr: Array<Record<string, unknown>>) =>
          [...arr].reverse().map((row) => {
            const bike = db.Bikes.find((b) => String(b.BikeID) === String(row.Bike_ID || ''));
            return {
              ...row,
              Bike_Brand: String(row.Bike_Brand || bike?.BikeBrand || ''),
            };
          });
        return ok('Admin parts and repair requests loaded.', {
          partRequests: withBrand(db.Rider_Part_Requests || []),
          repairRequests: withBrand(db.Repair_Requests || []),
          otherPartRequests: withBrand(db.Other_Part_Requests || []),
        });
      }

      case 'adminReviewRiderPartRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const reqId = String(payload.Part_Req_ID || payload.PartReqID || '').trim();
          const decision = String(payload.Decision || '').trim().toUpperCase();
          if (!['APPROVE', 'REJECT'].includes(decision)) return err('Decision must be APPROVE or REJECT.');

          const reqRow = (db.Rider_Part_Requests || []).find((r) => String(r.Part_Req_ID) === reqId);
          if (!reqRow) return err('Rider part request not found.');
          if (String(reqRow.Workflow_Status) !== 'PENDING_ADMIN_APPROVAL') {
            return err(`Part request is already ${reqRow.Workflow_Status}.`);
          }

          const ts = nowDubai();
          const adminId = String(admin.AdminEmail || admin.AdminID);
          const linkedRepair = (db.Repair_Requests || []).find((rr) => String(rr.Part_Req_ID) === reqId);

          if (decision === 'REJECT') {
            const reason = String(payload.Rejection_Reason || payload.RejectionReason || '').trim();
            if (!reason) return err('Rejection reason is required.');
            reqRow.Workflow_Status = 'REJECTED';
            reqRow.Admin_ID = adminId;
            reqRow.Admin_Decision_Date = ts;
            reqRow.Rejection_Reason = reason;
            reqRow.Updated_At = ts;
            if (linkedRepair) {
              linkedRepair.Workflow_Status = 'REJECTED';
              linkedRepair.Admin_ID = adminId;
              linkedRepair.Admin_Notes = reason;
              linkedRepair.Updated_At = ts;
            }
            addNotification(
              db,
              String(reqRow.Rider_ID),
              'Part Request Rejected',
              `Your request for "${reqRow.Proposed_Part_Name}" (${reqId}) was rejected: ${reason}`,
              'PART_REQUEST_REJECTED'
            );
            logActivity(db, 'ADMIN', String(admin.AdminID), 'REJECT_PART_REQUEST', `${reqId}: ${reason}`);
            saveDb(db);
            return ok('Part request rejected.', reqRow);
          }

          let approvedPartId = String(reqRow.Catalogue_Part_ID || '');
          let approvedPrice = 0;

          if (String(reqRow.Request_Type) === 'NEW_PART_PROPOSAL') {
            const officialName = String(payload.Official_Part_Name || reqRow.Proposed_Part_Name || '').trim();
            const officialCat = String(payload.Official_Category || reqRow.Proposed_Category || 'General').trim();
            const officialCode = String(payload.Part_Code || '').trim().toUpperCase();
            const rawPrice = payload.Official_Price_AED ?? payload.Unit_Price_AED;
            approvedPrice = roundAed(rawPrice);
            if (!officialName) return err('Official part name is required.');
            if (rawPrice === undefined || rawPrice === null || rawPrice === '' || !Number.isFinite(Number(rawPrice)) || approvedPrice < 0) {
              return err('Admin must set an official price in AED (>= 0) when approving a new part proposal.');
            }

            if (!Array.isArray(db.Oil_Change_Parts)) db.Oil_Change_Parts = [];
            if (!Array.isArray(db.Parts_Price_History)) db.Parts_Price_History = [];
            approvedPartId = generateId('PRT');
            const reqBike = db.Bikes.find((b) => String(b.BikeID) === String(reqRow.Bike_ID || ''));
            const partBikeBrand = formatCanonicalBikeBrand(
              payload.Bike_Brand || payload.BikeBrand || reqBike?.BikeBrand || 'All Bikes'
            );
            db.Oil_Change_Parts.push({
              Part_ID: approvedPartId,
              Part_Name: officialName,
              Part_Code: officialCode,
              Category: officialCat,
              Bike_Brand: partBikeBrand,
              Description: String(payload.Description || reqRow.Problem_Description || '').trim(),
              Unit_Price_AED: approvedPrice,
              Active_Status: 'ACTIVE',
              Created_By: adminId,
              Created_At: ts,
              Updated_By: adminId,
              Updated_At: ts,
            });
            db.Parts_Price_History.push({
              History_ID: generateId('PPH'),
              Part_ID: approvedPartId,
              Part_Name: officialName,
              Previous_Price_AED: 0,
              New_Price_AED: approvedPrice,
              Reason: `Approved from rider new part proposal (${reqId})`,
              Changed_By: adminId,
              Changed_At: ts,
            });
            reqRow.Proposed_Part_Name = officialName;
            reqRow.Proposed_Category = officialCat;
          } else {
            const catPart = (db.Oil_Change_Parts || []).find((p) => String(p.Part_ID) === approvedPartId);
            approvedPrice = catPart ? roundAed(catPart.Unit_Price_AED) : 0;
          }

          reqRow.Workflow_Status = 'APPROVED';
          reqRow.Admin_ID = adminId;
          reqRow.Admin_Decision_Date = ts;
          reqRow.Approved_Part_ID = approvedPartId;
          reqRow.Approved_Official_Price_AED = approvedPrice;
          reqRow.Rejection_Reason = '';
          reqRow.Updated_At = ts;

          if (linkedRepair) {
            linkedRepair.Workflow_Status = 'APPROVED';
            linkedRepair.Admin_ID = adminId;
            linkedRepair.Admin_Notes = String(payload.Admin_Notes || `Approved (${approvedPartId} · ${approvedPrice} AED)`).trim();
            linkedRepair.Updated_At = ts;
          }

          addNotification(
            db,
            String(reqRow.Rider_ID),
            'Part Request Approved',
            String(reqRow.Request_Type) === 'NEW_PART_PROPOSAL'
              ? `Your proposed part "${reqRow.Proposed_Part_Name}" was approved and added to the official catalogue.`
              : `Your part replacement request (${reqId}) for "${reqRow.Proposed_Part_Name}" was approved by Admin.`,
            'PART_REQUEST_APPROVED'
          );
          logActivity(db, 'ADMIN', String(admin.AdminID), 'APPROVE_PART_REQUEST', `Approved ${reqId} (${approvedPartId} · ${approvedPrice} AED)`);
          saveDb(db);
          return ok('Part request approved.', reqRow);
        });
      }

      case 'adminReviewRepairRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const repairReqId = String(payload.Repair_Req_ID || payload.RepairReqID || '').trim();
          const nextStatus = String(payload.Workflow_Status || payload.Status || '').trim().toUpperCase();
          if (!['APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].includes(nextStatus)) {
            return err('Invalid repair request status.');
          }
          const rec = (db.Repair_Requests || []).find((r) => String(r.Repair_Req_ID) === repairReqId);
          if (!rec) return err('Repair request not found.');

          const notes = String(payload.Admin_Notes || payload.AdminNotes || '').trim();
          if (nextStatus === 'REJECTED' && !notes) {
            return err('Rejection reason/notes are required.');
          }

          rec.Workflow_Status = nextStatus;
          rec.Admin_ID = String(admin.AdminEmail || admin.AdminID);
          if (notes) rec.Admin_Notes = notes;
          if (payload.Assigned_Mechanic_ID !== undefined) {
            rec.Assigned_Mechanic_ID = String(payload.Assigned_Mechanic_ID || '').trim().toUpperCase();
          }
          rec.Updated_At = nowDubai();

          addNotification(
            db,
            String(rec.Rider_ID),
            `Repair Request ${nextStatus.replace(/_/g, ' ')}`,
            `Your repair request (${repairReqId}: ${rec.Issue_Summary}) status is now ${nextStatus}${notes ? ` — ${notes}` : '.'}`,
            `REPAIR_${nextStatus}`
          );
          logActivity(db, 'ADMIN', String(admin.AdminID), 'REVIEW_REPAIR_REQUEST', `${repairReqId} -> ${nextStatus}`);
          saveDb(db);
          return ok(`Repair request updated to ${nextStatus}.`, rec);
        });
      }

      case 'mechanicSubmitOtherPartRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { mechanic, session } = requireOilJobMechanic(db, payload.token);
          const mechId = String(mechanic.MechanicID).trim().toUpperCase();
          const reqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID).trim() === reqId);
          if (!oilRow) return err('Oil change job not found.');
          normalizeOilChangeRow(db, oilRow);
          if (String(oilRow.Mechanic_ID || '').trim().toUpperCase() !== mechId) {
            throw new Error('FORBIDDEN: Only the assigned mechanic can request unlisted parts for this job.');
          }

          const proposedName = String(payload.Proposed_Part_Name || '').trim();
          const category = String(payload.Category || 'General').trim();
          const qty = Number(payload.Quantity ?? 1);
          const proposedPrice =
            payload.Proposed_Price_AED !== undefined && payload.Proposed_Price_AED !== ''
              ? roundAed(payload.Proposed_Price_AED)
              : '';
          const justification = String(payload.Justification || '').trim();

          if (!proposedName) return err('Proposed part name is required.');
          if (!Number.isFinite(qty) || qty <= 0) return err('Quantity must be greater than 0.');
          if (!justification) return err('Justification explaining why this unlisted part is needed is required.');

          const ts = nowDubai();
          const opId = generateId('OPR');
          const rec: Record<string, unknown> = {
            Other_Part_Req_ID: opId,
            Request_ID: String(oilRow.Request_ID),
            Mechanic_ID: mechId,
            Mechanic_Name: String(mechanic.FullName || mechId),
            Bike_ID: String(oilRow.Bike_ID),
            Rider_ID: String(oilRow.Rider_ID),
            Proposed_Part_Name: proposedName,
            Category: category,
            Quantity: qty,
            Proposed_Price_AED: proposedPrice,
            Justification: justification,
            Workflow_Status: 'PENDING_ADMIN_APPROVAL',
            Admin_ID: '',
            Approved_Part_ID: '',
            Approved_Price_AED: '',
            Rejection_Reason: '',
            Admin_Decision_Date: '',
            Created_At: ts,
            Updated_At: ts,
          };
          if (!Array.isArray(db.Other_Part_Requests)) db.Other_Part_Requests = [];
          db.Other_Part_Requests.push(rec);

          addNotification(
            db,
            'ADMIN',
            'Mechanic Unlisted Part Request',
            `Mechanic ${mechanic.FullName} (${mechId}) requested unlisted part "${proposedName}" (qty ${qty}) for ${oilRow.Request_ID}.`,
            'OTHER_PART_REQUEST'
          );
          logActivity(db, session.type, mechId, 'SUBMIT_OTHER_PART_REQUEST', `${opId} for ${oilRow.Request_ID}: ${proposedName}`);
          saveDb(db);
          return ok('Unlisted part request submitted for Admin approval.', rec);
        });
      }

      case 'adminReviewOtherPartRequest': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const opId = String(payload.Other_Part_Req_ID || '').trim();
          const decision = String(payload.Decision || '').trim().toUpperCase();
          if (!['APPROVE', 'REJECT'].includes(decision)) return err('Decision must be APPROVE or REJECT.');

          const row = (db.Other_Part_Requests || []).find((r) => String(r.Other_Part_Req_ID) === opId);
          if (!row) return err('Other part request not found.');
          if (String(row.Workflow_Status) !== 'PENDING_ADMIN_APPROVAL') {
            return err(`Request is already ${row.Workflow_Status}.`);
          }

          const ts = nowDubai();
          const adminId = String(admin.AdminEmail || admin.AdminID);
          if (decision === 'REJECT') {
            const reason = String(payload.Rejection_Reason || '').trim();
            if (!reason) return err('Rejection reason is required.');
            row.Workflow_Status = 'REJECTED';
            row.Admin_ID = adminId;
            row.Rejection_Reason = reason;
            row.Admin_Decision_Date = ts;
            row.Updated_At = ts;

            addNotification(
              db,
              String(row.Mechanic_ID).toUpperCase(),
              'Unlisted Part Request Rejected',
              `Request "${row.Proposed_Part_Name}" (${opId}) for ${row.Request_ID} was rejected: ${reason}`,
              'OTHER_PART_REJECTED'
            );
            logActivity(db, 'ADMIN', String(admin.AdminID), 'REJECT_OTHER_PART', `${opId}: ${reason}`);
            saveDb(db);
            return ok('Unlisted part request rejected.', row);
          }

          const rawPrice = payload.Approved_Price_AED ?? payload.Official_Price_AED;
          const approvedPrice = roundAed(rawPrice);
          if (rawPrice === undefined || rawPrice === null || rawPrice === '' || !Number.isFinite(Number(rawPrice)) || approvedPrice < 0) {
            return err('Approved official price in AED (>= 0) is required.');
          }
          const officialName = String(payload.Official_Part_Name || row.Proposed_Part_Name || '').trim();
          const officialCategory = String(payload.Official_Category || row.Category || 'General').trim();
          const addToCatalogue = String(payload.AddToCatalogue ?? 'TRUE').toUpperCase() !== 'FALSE';

          let approvedPartId = '';
          if (addToCatalogue) {
            if (!Array.isArray(db.Oil_Change_Parts)) db.Oil_Change_Parts = [];
            if (!Array.isArray(db.Parts_Price_History)) db.Parts_Price_History = [];
            approvedPartId = generateId('PRT');
            const opBike = db.Bikes.find((b) => String(b.BikeID) === String(row.Bike_ID || ''));
            const opBikeBrand = formatCanonicalBikeBrand(
              payload.Bike_Brand || payload.BikeBrand || opBike?.BikeBrand || 'All Bikes'
            );
            db.Oil_Change_Parts.push({
              Part_ID: approvedPartId,
              Part_Name: officialName,
              Part_Code: String(payload.Part_Code || '').trim().toUpperCase(),
              Category: officialCategory,
              Bike_Brand: opBikeBrand,
              Description: String(row.Justification || '').trim(),
              Unit_Price_AED: approvedPrice,
              Active_Status: 'ACTIVE',
              Created_By: adminId,
              Created_At: ts,
              Updated_By: adminId,
              Updated_At: ts,
            });
            db.Parts_Price_History.push({
              History_ID: generateId('PPH'),
              Part_ID: approvedPartId,
              Part_Name: officialName,
              Previous_Price_AED: 0,
              New_Price_AED: approvedPrice,
              Reason: `Approved from mechanic unlisted part request (${opId})`,
              Changed_By: adminId,
              Changed_At: ts,
            });
          }

          row.Workflow_Status = 'APPROVED';
          row.Admin_ID = adminId;
          row.Approved_Part_ID = approvedPartId;
          row.Approved_Price_AED = approvedPrice;
          row.Admin_Decision_Date = ts;
          row.Updated_At = ts;

          addNotification(
            db,
            String(row.Mechanic_ID).toUpperCase(),
            'Unlisted Part Approved',
            `"${officialName}" approved at ${approvedPrice} AED for ${row.Request_ID}.${addToCatalogue ? ' Now available in your official Parts Catalogue.' : ''}`,
            'OTHER_PART_APPROVED'
          );
          logActivity(db, 'ADMIN', String(admin.AdminID), 'APPROVE_OTHER_PART', `${opId} approved at ${approvedPrice} AED (${approvedPartId || 'one-off'})`);
          saveDb(db);
          return ok(`Unlisted part "${officialName}" approved at ${approvedPrice} AED.`, row);
        });
      }

      case 'getOilChangeInvoices': {
        const db = loadDb();
        const sess = validateSessionToken(typeof payload.token === 'string' ? payload.token : undefined);
        if (!sess) throw new Error('UNAUTHORIZED: Please log in.');
        if (sess.type === 'ADMIN') {
          return ok('Oil change invoices loaded.', [...(db.Oil_Change_Invoices || [])].reverse());
        }
        if (sess.type === 'RIDER') {
          const rid = String(sess.subjectId).toUpperCase();
          return ok(
            'Approved oil change invoices loaded.',
            (db.Oil_Change_Invoices || [])
              .filter(
                (inv) =>
                  String(inv.Rider_ID || '').toUpperCase() === rid &&
                  String(inv.Invoice_Status || '').toUpperCase() === 'APPROVED'
              )
              .reverse()
          );
        }
        if (sess.type === 'OIL_MECHANIC' || sess.type === 'MECHANIC') {
          const mid = String(sess.subjectId).toUpperCase();
          return ok(
            'Mechanic oil change invoices loaded.',
            (db.Oil_Change_Invoices || [])
              .filter((inv) => String(inv.Mechanic_ID || '').toUpperCase() === mid)
              .reverse()
          );
        }
        throw new Error('FORBIDDEN: Invalid session role.');
      }

      case 'getAdminReports': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const preset = String(payload.preset || 'custom').toLowerCase();
        let fromDate = String(payload.fromDate || '').trim();
        let toDate = String(payload.toDate || '').trim();
        const today = todayDubai();
        if (preset === 'weekly') {
          const d = new Date(`${today}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() - 7);
          fromDate = d.toISOString().slice(0, 10);
          toDate = today;
        } else if (preset === 'monthly') {
          fromDate = `${today.slice(0, 7)}-01`;
          toDate = today;
        } else if (preset === 'yearly') {
          fromDate = `${today.slice(0, 4)}-01-01`;
          toDate = today;
        }

        const filterProject = String(payload.project || '').trim().toUpperCase();
        const filterRiderId = String(payload.riderId || '').trim().toUpperCase();
        const filterBikeId = String(payload.bikeId || '').trim().toUpperCase();
        const filterMechanicId = String(payload.mechanicId || '').trim().toUpperCase();
        const filterLocation = String(payload.location || '').trim().toUpperCase();
        const filterStatus = String(payload.status || '').trim().toUpperCase();
        const filterPartId = String(payload.partId || '').trim().toUpperCase();
        const filterJobType = String(payload.jobType || 'ALL').trim().toUpperCase();

        const inDateRange = (val: unknown) => {
          const d = String(val || '').slice(0, 10);
          if (!d) return !fromDate && !toDate;
          if (fromDate && d < fromDate) return false;
          if (toDate && d > toDate) return false;
          return true;
        };

        const activeRiders = (db.Riders || []).filter(isNotDeleted);
        const activeBikes = (db.Bikes || []).filter(isNotDeleted);
        const riderMap = new Map<string, Record<string, unknown>>();
        for (const r of activeRiders) riderMap.set(String(r.RiderID || '').toUpperCase(), r);
        const bikeMap = new Map<string, Record<string, unknown>>();
        for (const b of activeBikes) bikeMap.set(String(b.BikeID || '').toUpperCase(), b);

        const matchesCommon = (row: Record<string, unknown>, extraStatusField?: string) => {
          const rid = String(row.Rider_ID || row.RiderID || '').toUpperCase();
          const bid = String(row.Bike_ID || row.BikeID || '').toUpperCase();
          const mid = String(row.Mechanic_ID || row.MechanicID || row.Assigned_Mechanic_ID || '').toUpperCase();
          const rObj = riderMap.get(rid);
          const bObj = bikeMap.get(bid);
          const proj = String(row.Project || rObj?.Project || '').toUpperCase();
          const loc = String(row.WorkLocation || rObj?.WorkLocation || bObj?.WorkLocation || '').toUpperCase();
          const st = String(
            (extraStatusField ? row[extraStatusField] : '') ||
              row.Workflow_Status ||
              row.Invoice_Status ||
              row.ApprovalStatus ||
              row.Status ||
              row.BikeStatus ||
              ''
          ).toUpperCase();
          if (filterRiderId && rid !== filterRiderId) return false;
          if (filterBikeId && bid !== filterBikeId) return false;
          if (filterMechanicId && mid !== filterMechanicId) return false;
          if (filterProject && proj !== filterProject) return false;
          if (filterLocation && loc !== filterLocation) return false;
          if (filterStatus && st !== filterStatus) return false;
          return true;
        };

        const oilInvoices = (db.Oil_Change_Invoices || []).filter(
          (i) => inDateRange(i.Service_Date || i.Created_At) && matchesCommon(i, 'Invoice_Status')
        );
        const partUsage = (db.Oil_Change_Part_Usage || []).filter(
          (u) =>
            inDateRange(u.Created_At) &&
            matchesCommon(u) &&
            (!filterPartId || String(u.Part_ID || '').toUpperCase() === filterPartId)
        );
        const repairReqs =
          filterJobType === 'OIL_CHANGE'
            ? []
            : (db.Repair_Requests || []).filter((r) => inDateRange(r.Created_At) && matchesCommon(r, 'Workflow_Status'));
        const riderPartReqs = (db.Rider_Part_Requests || []).filter(
          (r) =>
            inDateRange(r.Created_At) &&
            matchesCommon(r, 'Workflow_Status') &&
            (!filterPartId || String(r.Catalogue_Part_ID || r.Approved_Part_ID || '').toUpperCase() === filterPartId)
        );
        const penalties = (db.Penalty_Records || [])
          .filter(isNotDeleted)
          .filter((p) => inDateRange(p.CreatedAt) && matchesCommon(p, 'ApprovalStatus'));
        const inspections = (db.Bike_Inspections || []).filter(
          (i) => inDateRange(i.InspectionDate || i.CreatedAt) && matchesCommon(i, 'NextBikeStatus')
        );
        const maintenance = (db.Maintenance_History || []).filter(
          (m) => inDateRange(m.CreatedAt) && matchesCommon(m, 'Status')
        );
        const handovers = (db.Handover || []).filter((h) => inDateRange(h.HandoverDate || h.CreatedAt) && matchesCommon(h));
        const receivings = (db.Receiving || []).filter((rv) => inDateRange(rv.ReceivingDate || rv.CreatedAt) && matchesCommon(rv));
        const oilChanges =
          filterJobType === 'REPAIR'
            ? []
            : (db.Oil_Change || [])
                .filter((o) => inDateRange(o.Request_Date || o.Updated_At))
                .map((o) => enrichOilChangeRow(db, o))
                .filter((o) => matchesCommon(o, 'Workflow_Status'));

        const partsUsageByPart: Record<string, { Part_ID: string; Part_Name: string; Category: string; Total_Quantity: number; Total_Cost_AED: number }> = {};
        for (const u of partUsage) {
          const pid = String(u.Part_ID || '');
          if (!partsUsageByPart[pid]) {
            partsUsageByPart[pid] = {
              Part_ID: pid,
              Part_Name: String(u.Part_Name_Snapshot || pid),
              Category: String(u.Category_Snapshot || 'General'),
              Total_Quantity: 0,
              Total_Cost_AED: 0,
            };
          }
          partsUsageByPart[pid].Total_Quantity += Number(u.Quantity || 0);
          partsUsageByPart[pid].Total_Cost_AED = roundAed(
            partsUsageByPart[pid].Total_Cost_AED + Number(u.Line_Total_AED || 0)
          );
        }

        const mechPerfMap: Record<string, { MechanicID: string; FullName: string; Role: string; OilJobsAssigned: number; OilJobsCompleted: number; TotalOilRevenueAED: number; WorkshopJobsCompleted: number }> = {};
        for (const m of (db.Mechanics || []).filter(isNotDeleted)) {
          const mid = String(m.MechanicID || '').toUpperCase();
          if (filterMechanicId && mid !== filterMechanicId) continue;
          mechPerfMap[mid] = {
            MechanicID: mid,
            FullName: String(m.FullName || mid),
            Role: String(m.Role || 'WORKSHOP_MECHANIC'),
            OilJobsAssigned: 0,
            OilJobsCompleted: 0,
            TotalOilRevenueAED: 0,
            WorkshopJobsCompleted: (db.Mechanic_Jobs || []).filter(
              (j) => String(j.MechanicID).toUpperCase() === mid && String(j.Status) === 'COMPLETED' && inDateRange(j.CompletedDate || j.AssignedDate)
            ).length,
          };
        }
        for (const o of oilChanges) {
          const mid = String(o.Mechanic_ID || '').toUpperCase();
          if (mid && mechPerfMap[mid]) {
            mechPerfMap[mid].OilJobsAssigned += 1;
            if (o.Workflow_Status === 'COMPLETED') {
              mechPerfMap[mid].OilJobsCompleted += 1;
              mechPerfMap[mid].TotalOilRevenueAED = roundAed(
                mechPerfMap[mid].TotalOilRevenueAED + Number(o.Grand_Total_AED || 0)
              );
            }
          }
        }

        const projectSummaryMap: Record<string, { Project: string; Riders: number; ActiveBikes: number; OilRequests: number; RepairRequests: number; TotalApprovedOilCostAED: number }> = {};
        const activeAssignments = (db.Live_Assigned_Bikes || []).filter((a) => a.AssignmentStatus === 'ACTIVE');
        const riderProjectLookup = new Map<string, string>();
        for (const r of activeRiders) {
          const proj = String(r.Project || 'Unspecified');
          riderProjectLookup.set(String(r.RiderID).toUpperCase(), proj);
          if (filterProject && proj.toUpperCase() !== filterProject) continue;
          if (!projectSummaryMap[proj]) {
            projectSummaryMap[proj] = { Project: proj, Riders: 0, ActiveBikes: 0, OilRequests: 0, RepairRequests: 0, TotalApprovedOilCostAED: 0 };
          }
          projectSummaryMap[proj].Riders += 1;
        }
        for (const a of activeAssignments) {
          const proj = riderProjectLookup.get(String(a.RiderID).toUpperCase()) || 'Unspecified';
          if (projectSummaryMap[proj]) projectSummaryMap[proj].ActiveBikes += 1;
        }
        for (const o of oilChanges) {
          const proj = riderProjectLookup.get(String(o.Rider_ID).toUpperCase()) || 'Unspecified';
          if (!projectSummaryMap[proj]) {
            if (filterProject && proj.toUpperCase() !== filterProject) continue;
            projectSummaryMap[proj] = { Project: proj, Riders: 0, ActiveBikes: 0, OilRequests: 0, RepairRequests: 0, TotalApprovedOilCostAED: 0 };
          }
          projectSummaryMap[proj].OilRequests += 1;
          if (o.Workflow_Status === 'COMPLETED') {
            projectSummaryMap[proj].TotalApprovedOilCostAED = roundAed(
              projectSummaryMap[proj].TotalApprovedOilCostAED + Number(o.Grand_Total_AED || 0)
            );
          }
        }
        for (const rr of repairReqs) {
          const proj = riderProjectLookup.get(String(rr.Rider_ID).toUpperCase()) || 'Unspecified';
          if (projectSummaryMap[proj]) projectSummaryMap[proj].RepairRequests += 1;
        }

        const mulkiyaExpiryReport = activeBikes
          .map((b) => {
            const asn = activeAssignments.find((a) => String(a.BikeID) === String(b.BikeID));
            const enriched = enrichBikeWithMulkiya(b);
            return {
              BikeID: enriched.BikeID,
              RegistrationNumber: enriched.RegistrationNumber,
              BikeBrand: enriched.BikeBrand,
              BikeStatus: enriched.BikeStatus,
              WorkLocation: enriched.WorkLocation,
              AssignedRiderID: asn?.RiderID || '',
              AssignedRiderName: asn?.RiderName || '',
              Mulkiya_Expiry_Date: enriched.Mulkiya_Expiry_Date,
              Mulkiya_Status: enriched.Mulkiya_Status,
              Days_To_Expiry: enriched.Days_To_Expiry,
              Mulkiya_Drive_File_ID: enriched.Mulkiya_Drive_File_ID,
              Mulkiya_View_Link: enriched.Mulkiya_View_Link,
            };
          })
          .filter((b) => {
            if (filterBikeId && String(b.BikeID).toUpperCase() !== filterBikeId) return false;
            if (filterRiderId && String(b.AssignedRiderID).toUpperCase() !== filterRiderId) return false;
            if (filterLocation && String(b.WorkLocation || '').toUpperCase() !== filterLocation) return false;
            return true;
          });

        return ok('Admin reports generated.', {
          appliedRange: { preset, fromDate, toDate },
          summary: {
            totalPartsSpendAED: roundAed(oilInvoices.filter((i) => i.Invoice_Status === 'APPROVED').reduce((s, i) => s + Number(i.Parts_Total_AED || 0), 0)),
            totalServiceBillingAED: roundAed(oilInvoices.filter((i) => i.Invoice_Status === 'APPROVED').reduce((s, i) => s + Number(i.Grand_Total_AED || 0), 0)),
            approvedPenaltiesAED: roundAed(penalties.filter((p) => p.ApprovalStatus === 'APPROVED').reduce((s, p) => s + Number(p.FinalAmount || p.ProposedAmount || 0), 0)),
          },
          partsUsageSummary: Object.values(partsUsageByPart),
          partUsageLines: [...partUsage].reverse(),
          oilInvoices: [...oilInvoices].reverse(),
          oilChanges: [...oilChanges].reverse(),
          repairRequests: [...repairReqs].reverse(),
          riderPartRequests: [...riderPartReqs].reverse(),
          penalties: [...penalties].reverse(),
          inspections: [...inspections].reverse(),
          maintenance: [...maintenance].reverse(),
          handovers: [...handovers].reverse(),
          receivings: [...receivings].reverse(),
          mechanicPerformance: Object.values(mechPerfMap),
          projectReports: Object.values(projectSummaryMap),
          mulkiyaExpiryReport,
          driveFilesRegistry: [...(db.File_Registry || [])].reverse(),
          bulkImportHistory: [...(db.Bulk_Import_History || [])].reverse(),
          bulkExportHistory: [...(db.Bulk_Export_History || [])].reverse(),
          reportHistory: [...(db.Report_History || [])].reverse(),
        });
      }

      case 'softDeleteRecord':
      case 'bulkSoftDeleteRecords': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const moduleName = String(payload.moduleName || '').trim();
          const reason = String(payload.reason || 'Archived / Deleted by Admin').trim();
          const ids: string[] = Array.isArray(payload.recordIds)
            ? payload.recordIds.map((x) => String(x || '').trim()).filter(Boolean)
            : payload.recordId
            ? [String(payload.recordId).trim()]
            : [];
          if (!moduleName || ids.length === 0) return err('Module name and at least one record ID are required.');

          const idColByModule: Record<string, string> = {
            Riders: 'RiderID',
            Bikes: 'BikeID',
            Mechanics: 'MechanicID',
            Oil_Change_Parts: 'Part_ID',
            Penalty_Records: 'PenaltyID',
            Documents: 'DocumentID',
            Projects: 'ProjectID',
            Bike_Brands: 'BrandID',
            Bike_Owners: 'OwnerID',
            Work_Locations: 'LocationID',
          };
          const idCol = idColByModule[moduleName];
          const table = db[moduleName as keyof FledxDatabase];
          if (!idCol || !Array.isArray(table)) return err(`Soft delete not supported for module "${moduleName}".`);

          const activeAssignments = (db.Live_Assigned_Bikes || []).filter((a) => a.AssignmentStatus === 'ACTIVE');
          const ts = nowDubai();
          let archivedCount = 0;
          const blocked: string[] = [];

          for (const recId of ids) {
            const row = table.find((r) => String(r[idCol] || '').trim().toUpperCase() === recId.toUpperCase());
            if (!row) continue;

            if (moduleName === 'Riders') {
              const hasActiveBike = activeAssignments.some((a) => String(a.RiderID || '').toUpperCase() === recId.toUpperCase());
              if (hasActiveBike) {
                blocked.push(`${recId}: Rider has an active bike assignment. Complete Receiving first.`);
                continue;
              }
            }
            if (moduleName === 'Bikes') {
              const hasActiveRider = activeAssignments.some((a) => String(a.BikeID || '').toUpperCase() === recId.toUpperCase());
              if (hasActiveRider || String(row.BikeStatus || '').toUpperCase() === 'ASSIGNED') {
                blocked.push(`${recId}: Bike is currently assigned to a rider. Complete Receiving first.`);
                continue;
              }
            }

            row.Is_Deleted = 'TRUE';
            row.Deleted_At = ts;
            row.Deleted_By = String(admin.AdminEmail);
            row.Delete_Reason = reason;
            row.UpdatedAt = ts;
            archivedCount++;
          }

          if (archivedCount === 0 && blocked.length > 0) {
            return err(blocked[0]);
          }
          logActivity(db, 'ADMIN', String(admin.AdminID), 'SOFT_DELETE', `Archived ${archivedCount} record(s) in ${moduleName}: ${reason}`);
          saveDb(db);
          return ok(
            blocked.length > 0
              ? `Archived ${archivedCount} record(s); ${blocked.length} blocked (${blocked[0]}).`
              : `Moved ${archivedCount} record(s) to Recycle Bin.`,
            { archivedCount, blocked }
          );
        });
      }

      case 'getRecycleBin': {
        const db = loadDb();
        requireAdmin(db, payload.token);
        const modules: Array<{ module: keyof FledxDatabase; idField: string; labelField: string }> = [
          { module: 'Riders', idField: 'RiderID', labelField: 'FullName' },
          { module: 'Bikes', idField: 'BikeID', labelField: 'RegistrationNumber' },
          { module: 'Mechanics', idField: 'MechanicID', labelField: 'FullName' },
          { module: 'Oil_Change_Parts', idField: 'Part_ID', labelField: 'Part_Name' },
          { module: 'Penalty_Records', idField: 'PenaltyID', labelField: 'Reason' },
          { module: 'Documents', idField: 'DocumentID', labelField: 'FileName' },
          { module: 'Projects', idField: 'ProjectID', labelField: 'ProjectName' },
          { module: 'Bike_Brands', idField: 'BrandID', labelField: 'BrandName' },
          { module: 'Bike_Owners', idField: 'OwnerID', labelField: 'OwnerName' },
          { module: 'Work_Locations', idField: 'LocationID', labelField: 'LocationName' },
        ];
        const deletedItems: Array<Record<string, unknown>> = [];
        for (const m of modules) {
          const arr = db[m.module];
          if (!Array.isArray(arr)) continue;
          for (const row of arr) {
            if (String(row.Is_Deleted || '').toUpperCase() === 'TRUE') {
              deletedItems.push({
                ModuleName: String(m.module),
                RecordID: String(row[m.idField] || ''),
                DisplayTitle: String(row[m.labelField] || row[m.idField] || ''),
                Deleted_At: String(row.Deleted_At || ''),
                Deleted_By: String(row.Deleted_By || ''),
                Delete_Reason: String(row.Delete_Reason || ''),
                Preview: row,
              });
            }
          }
        }
        deletedItems.sort((a, b) => String(b.Deleted_At).localeCompare(String(a.Deleted_At)));
        return ok('Recycle bin loaded.', deletedItems);
      }

      case 'restoreRecord': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const moduleName = String(payload.moduleName || '').trim();
          const recordId = String(payload.recordId || '').trim();
          const idColByModule: Record<string, string> = {
            Riders: 'RiderID',
            Bikes: 'BikeID',
            Mechanics: 'MechanicID',
            Oil_Change_Parts: 'Part_ID',
            Penalty_Records: 'PenaltyID',
            Documents: 'DocumentID',
            Projects: 'ProjectID',
            Bike_Brands: 'BrandID',
            Bike_Owners: 'OwnerID',
            Work_Locations: 'LocationID',
          };
          const idCol = idColByModule[moduleName];
          const table = db[moduleName as keyof FledxDatabase];
          if (!idCol || !Array.isArray(table)) return err('Invalid module.');
          const row = table.find((r) => String(r[idCol] || '').trim().toUpperCase() === recordId.toUpperCase());
          if (!row) return err('Deleted record not found.');
          row.Is_Deleted = 'FALSE';
          row.Deleted_At = '';
          row.Deleted_By = '';
          row.Delete_Reason = '';
          row.UpdatedAt = nowDubai();
          logActivity(db, 'ADMIN', String(admin.AdminID), 'RESTORE_RECORD', `Restored ${moduleName}:${recordId}`);
          saveDb(db);
          return ok(`${moduleName} record ${recordId} restored cleanly.`, row);
        });
      }

      case 'permanentDeleteRecord': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN']);
          const moduleName = String(payload.moduleName || '').trim();
          const recordId = String(payload.recordId || '').trim();
          const idColByModule: Record<string, string> = {
            Riders: 'RiderID',
            Bikes: 'BikeID',
            Mechanics: 'MechanicID',
            Oil_Change_Parts: 'Part_ID',
            Penalty_Records: 'PenaltyID',
            Documents: 'DocumentID',
            Projects: 'ProjectID',
            Bike_Brands: 'BrandID',
            Bike_Owners: 'OwnerID',
            Work_Locations: 'LocationID',
          };
          const idCol = idColByModule[moduleName];
          const table = db[moduleName as keyof FledxDatabase];
          if (!idCol || !Array.isArray(table)) return err('Invalid module.');
          const activeAssignments = (db.Live_Assigned_Bikes || []).filter((a) => a.AssignmentStatus === 'ACTIVE');
          if (moduleName === 'Riders' && activeAssignments.some((a) => String(a.RiderID).toUpperCase() === recordId.toUpperCase())) {
            return err('Cannot permanently delete a Rider with an active bike assignment.');
          }
          if (moduleName === 'Bikes' && activeAssignments.some((a) => String(a.BikeID).toUpperCase() === recordId.toUpperCase())) {
            return err('Cannot permanently delete an assigned Bike. Complete Receiving first.');
          }
          const idx = table.findIndex((r) => String(r[idCol] || '').trim().toUpperCase() === recordId.toUpperCase());
          if (idx === -1) return err('Record not found.');
          table.splice(idx, 1);
          logActivity(db, 'ADMIN', String(admin.AdminID), 'PERMANENT_DELETE', `Permanently deleted ${moduleName}:${recordId}`);
          saveDb(db);
          return ok(`Permanently deleted ${recordId} from ${moduleName}.`, null);
        });
      }

      case 'bulkUploadDocuments': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const files = Array.isArray(payload.files) ? payload.files : [];
          if (files.length === 0) return err('No files provided for bulk document upload.');

          const ts = nowDubai();
          let uploadedCount = 0;
          const results: Array<{ FileName: string; matchedTo: string; status: string }> = [];

          for (const f of files) {
            const fileObj = f as Record<string, unknown>;
            const fileName = String(fileObj.FileName || 'document').trim();
            const mimeType = String(fileObj.MimeType || '').trim();
            const base64Data = String(fileObj.Base64Data || '').trim();
            const docType = String(fileObj.DocumentType || 'OTHER').trim().toUpperCase();
            const expiryDate = String(fileObj.ExpiryDate || '').trim();
            let targetRiderId = String(fileObj.RiderID || '').trim().toUpperCase();
            let targetBikeId = String(fileObj.BikeID || '').trim().toUpperCase();

            if (!base64Data || !ALLOWED_MIMES.has(mimeType)) {
              results.push({ FileName: fileName, matchedTo: '-', status: 'SKIPPED (Unsupported MIME)' });
              continue;
            }

            // Auto-match by filename prefix/token against Riders or Bikes if explicit ID absent
            const upperBase = fileName.replace(/\.[^.]+$/, '').toUpperCase();
            if (!targetRiderId && !targetBikeId) {
              const matchedRider = db.Riders.find((r) => {
                const rid = String(r.RiderID || '').toUpperCase();
                return rid && upperBase.includes(rid);
              });
              if (matchedRider) targetRiderId = String(matchedRider.RiderID).toUpperCase();

              const matchedBike = db.Bikes.find((b) => {
                const bid = String(b.BikeID || '').toUpperCase();
                const plate = normalizePlate(b.RegistrationNumber);
                return (bid && upperBase.includes(bid)) || (plate && upperBase.replace(/\s+/g, '').includes(plate));
              });
              if (matchedBike) targetBikeId = String(matchedBike.BikeID).toUpperCase();
            }

            const docId = generateId('DOC');
            const isMulkiya = docType === 'MULKIYA' || (targetBikeId && !targetRiderId);
            const ownerType = isMulkiya ? 'BIKE' : 'RIDER';
            const ownerId = isMulkiya ? targetBikeId || 'FLEET' : targetRiderId || 'GENERAL';
            const folder = isMulkiya ? FOLDERS.MULKIYA_DOCUMENTS : FOLDERS.OTHER_DOCUMENTS;

            const fileId = savePrivateFile(db, folder, ownerId, fileName, mimeType, base64Data, ownerType, ownerId, {
              fileType: isMulkiya ? 'MULKIYA' : docType,
              relatedRecordId: docId,
              relatedRiderId: targetRiderId,
              relatedBikeId: targetBikeId,
              uploadedBy: String(admin.AdminEmail),
              documentStatus: 'APPROVED',
            });

            const docRec = {
              DocumentID: docId,
              RiderID: targetRiderId,
              BikeID: targetBikeId,
              DocumentType: isMulkiya ? 'MULKIYA' : docType,
              DriveFileID: fileId,
              FileName: fileName,
              UploadDate: ts,
              ExpiryDate: expiryDate,
              ReviewStatus: 'APPROVED',
              AdminRemarks: 'Bulk Uploaded by Admin',
              ReviewedBy: admin.AdminEmail,
              ReviewedAt: ts,
              Is_Deleted: 'FALSE',
            };
            db.Documents.push(docRec);

            if (isMulkiya && targetBikeId) {
              const bike = db.Bikes.find((b) => String(b.BikeID).toUpperCase() === targetBikeId);
              if (bike) {
                bike.MulkiyaFileID = fileId;
                if (expiryDate) bike.MulkiyaExpiry = expiryDate;
                bike.UpdatedAt = ts;
              }
            }

            uploadedCount++;
            results.push({ FileName: fileName, matchedTo: ownerId, status: 'UPLOADED' });
          }

          logActivity(db, 'ADMIN', String(admin.AdminID), 'BULK_DOC_UPLOAD', `Uploaded ${uploadedCount}/${files.length} documents.`);
          saveDb(db);
          return ok(`Uploaded ${uploadedCount} document(s) to private storage.`, { uploadedCount, results });
        });
      }

      case 'logBulkExport': {
        const db = loadDb();
        const { admin } = requireAdmin(db, payload.token);
        if (!Array.isArray(db.Bulk_Export_History)) db.Bulk_Export_History = [];
        const entry = {
          ExportID: generateId('EXP'),
          ModuleName: String(payload.moduleName || 'Report'),
          Format: String(payload.format || 'XLSX').toUpperCase(),
          RowCount: Number(payload.rowCount || 0),
          ExportedBy: String(admin.AdminEmail),
          FiltersSummary: String(payload.filtersSummary || ''),
          CreatedAt: nowDubai(),
        };
        db.Bulk_Export_History.push(entry);
        if (payload.isReport) {
          if (!Array.isArray(db.Report_History)) db.Report_History = [];
          db.Report_History.push({
            ReportID: generateId('RPT'),
            ReportName: String(payload.reportName || entry.ModuleName),
            Format: entry.Format,
            Preset: String(payload.preset || 'custom'),
            FromDate: String(payload.fromDate || ''),
            ToDate: String(payload.toDate || ''),
            FiltersSummary: entry.FiltersSummary,
            GeneratedBy: String(admin.AdminEmail),
            CreatedAt: entry.CreatedAt,
          });
        }
        saveDb(db);
        return ok('Export logged.', entry);
      }

      case 'bulkImportData': {
        return await withLock(() => {
          const db = loadDb();
          const { admin } = requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
          const targetModule = String(payload.targetModule || '').trim();
          const duplicateMode = String(payload.duplicateMode || 'SKIP').toUpperCase();
          const sourceType = String(payload.sourceType || 'CSV').toUpperCase();
          const rows = Array.isArray(payload.rows) ? payload.rows : [];
          if (!targetModule || rows.length === 0) {
            return err('Target module and rows array are required.', null, 'VALIDATION_ERROR');
          }
          const supportedModules = new Set([
            'Riders',
            'Bikes',
            'Mechanics',
            'Oil_Change_Parts',
            'Penalty_Records',
            'Projects',
            'Bike_Brands',
            'Bike_Owners',
            'Work_Locations',
          ]);
          if (!supportedModules.has(targetModule)) {
            return err(`Invalid target module "${targetModule}".`, null, 'VALIDATION_ERROR');
          }
          const targetArray = db[targetModule as keyof FledxDatabase];
          if (!Array.isArray(targetArray)) {
            return err(`Module "${targetModule}" storage is unavailable.`);
          }

          let importedCount = 0;
          let updatedCount = 0;
          let skippedCount = 0;
          let failedCount = 0;
          const errors: Array<{ rowNumber: number; error: string }> = [];
          const ts = nowDubai();

          for (let i = 0; i < rows.length; i++) {
            const raw = rows[i];
            if (!raw || typeof raw !== 'object') {
              failedCount++;
              errors.push({ rowNumber: i + 1, error: 'Invalid empty row' });
              continue;
            }
            const r = raw as Record<string, unknown>;

            if (targetModule === 'Riders') {
              const riderId = String(r.RiderID || '').trim().toUpperCase();
              const fullName = String(r.FullName || '').trim();
              const mobile = String(r.Mobile || '').trim();
              if (!riderId || !fullName) {
                failedCount++;
                errors.push({ rowNumber: i + 1, error: 'Missing RiderID or FullName' });
                continue;
              }
              const existing = targetArray.find((x) => String(x.RiderID || '').trim().toUpperCase() === riderId);
              if (existing) {
                if (duplicateMode === 'UPDATE') {
                  existing.FullName = fullName;
                  if (mobile) existing.Mobile = mobile;
                  if (r.Email) existing.Email = String(r.Email).trim();
                  if (r.Project) existing.Project = String(r.Project).trim();
                  if (r.BikeBrand) existing.BikeBrand = String(r.BikeBrand).trim();
                  if (r.BikeOwner) existing.BikeOwner = String(r.BikeOwner).trim();
                  if (r.WorkLocation) existing.WorkLocation = String(r.WorkLocation).trim();
                  if (r.Status) existing.Status = String(r.Status).trim().toUpperCase();
                  existing.Is_Deleted = 'FALSE';
                  existing.UpdatedAt = ts;
                  updatedCount++;
                } else {
                  skippedCount++;
                }
                continue;
              }
              const pinPlain = String(r.PIN || '1234').trim();
              const st = ['APPROVED', 'PENDING', 'REJECTED', 'SUSPENDED'].includes(String(r.Status || '').toUpperCase())
                ? String(r.Status).toUpperCase()
                : 'APPROVED';
              targetArray.push({
                RiderID: riderId,
                FullName: fullName,
                Mobile: mobile || '+971500000000',
                Email: String(r.Email || '').trim(),
                Project: String(r.Project || 'NOON FOOD').trim(),
                BikeBrand: String(r.BikeBrand || 'Honda 150').trim(),
                BikeOwner: String(r.BikeOwner || 'FLEDX Delivery Service').trim(),
                WorkLocation: String(r.WorkLocation || 'Abu Dhabi').trim(),
                ProfilePhotoFileID: '',
                PINHash: hashSecret(pinPlain),
                Status: st,
                RegistrationDate: ts,
                ApprovedBy: String(admin.AdminEmail),
                ApprovalDate: st === 'APPROVED' ? ts : '',
                RejectionReason: '',
                LastLogin: '',
                CreatedAt: ts,
                UpdatedAt: ts,
                Is_Deleted: 'FALSE',
              });
              importedCount++;
            } else if (targetModule === 'Bikes') {
              const bikeId = String(r.BikeID || generateId('BIKE')).trim().toUpperCase();
              const regNo = String(r.RegistrationNumber || '').trim().toUpperCase();
              if (!regNo) {
                failedCount++;
                errors.push({ rowNumber: i + 1, error: 'Missing RegistrationNumber (plate)' });
                continue;
              }
              const existing = targetArray.find(
                (x) =>
                  String(x.BikeID || '').toUpperCase() === bikeId ||
                  normalizePlate(x.RegistrationNumber) === normalizePlate(regNo)
              );
              if (existing) {
                if (duplicateMode === 'UPDATE') {
                  if (r.BikeBrand) existing.BikeBrand = String(r.BikeBrand).trim();
                  if (r.BikeModel) existing.BikeModel = String(r.BikeModel).trim();
                  if (r.ChassisNumber) existing.ChassisNumber = String(r.ChassisNumber).trim();
                  if (r.EngineNumber) existing.EngineNumber = String(r.EngineNumber).trim();
                  if (r.CurrentKM !== undefined && r.CurrentKM !== '') existing.CurrentKM = Number(r.CurrentKM) || 0;
                  if (r.BikeOwner) existing.BikeOwner = String(r.BikeOwner).trim();
                  if (r.WorkLocation) existing.WorkLocation = String(r.WorkLocation).trim();
                  if (r.MulkiyaExpiry) existing.MulkiyaExpiry = String(r.MulkiyaExpiry).trim();
                  existing.Is_Deleted = 'FALSE';
                  existing.UpdatedAt = ts;
                  updatedCount++;
                } else {
                  skippedCount++;
                }
                continue;
              }
              const rawSt = String(r.BikeStatus || 'AVAILABLE').toUpperCase();
              const status = ['AVAILABLE', 'PARKING', 'MAINTENANCE'].includes(rawSt) ? rawSt : 'AVAILABLE';
              targetArray.push({
                BikeID: bikeId,
                BikeBrand: String(r.BikeBrand || 'Honda 150').trim(),
                BikeModel: String(r.BikeModel || '').trim(),
                RegistrationNumber: regNo,
                ChassisNumber: String(r.ChassisNumber || '').trim(),
                EngineNumber: String(r.EngineNumber || '').trim(),
                CurrentKM: Number(r.CurrentKM || 0) || 0,
                BikeStatus: status,
                BikeOwner: String(r.BikeOwner || 'FLEDX Delivery Service').trim(),
                WorkLocation: String(r.WorkLocation || 'ABU DHABI').trim(),
                ParkingLocation: String(r.ParkingLocation || '').trim(),
                MulkiyaFileID: '',
                MulkiyaExpiry: String(r.MulkiyaExpiry || '').trim(),
                CreatedAt: ts,
                UpdatedAt: ts,
                Is_Deleted: 'FALSE',
              });
              importedCount++;
            } else if (targetModule === 'Mechanics') {
              const mechId = String(r.MechanicID || `MECH-${crypto.randomInt(100, 999)}`).trim().toUpperCase();
              const fullName = String(r.FullName || '').trim();
              if (!fullName) {
                failedCount++;
                errors.push({ rowNumber: i + 1, error: 'Missing FullName' });
                continue;
              }
              const existing = targetArray.find((x) => String(x.MechanicID || '').toUpperCase() === mechId);
              if (existing) {
                if (duplicateMode === 'UPDATE') {
                  existing.FullName = fullName;
                  if (r.Mobile) existing.Mobile = String(r.Mobile).trim();
                  if (r.Workshop) existing.Workshop = String(r.Workshop).trim();
                  if (r.Specialization) existing.Specialization = String(r.Specialization).trim();
                  existing.Is_Deleted = 'FALSE';
                  existing.UpdatedAt = ts;
                  updatedCount++;
                } else {
                  skippedCount++;
                }
                continue;
              }
              const pin = String(r.PIN || r.Password || '1234').trim();
              targetArray.push({
                MechanicID: mechId,
                FullName: fullName,
                Mobile: String(r.Mobile || '+971500000000').trim(),
                Email: String(r.Email || '').trim(),
                Workshop: String(r.Workshop || 'Main Workshop').trim(),
                Specialization: String(r.Specialization || 'General Repair').trim(),
                Role: String(r.Role || 'WORKSHOP_MECHANIC').toUpperCase() === 'OIL_CHANGE_MECHANIC' ? 'OIL_CHANGE_MECHANIC' : 'WORKSHOP_MECHANIC',
                PIN: '',
                PasswordHash: hashPasswordScrypt(pin),
                Status: 'APPROVED',
                IsActive: 'TRUE',
                CreatedBy: String(admin.AdminEmail),
                LastLogin: '',
                ResetAt: '',
                CreatedAt: ts,
                UpdatedAt: ts,
                Is_Deleted: 'FALSE',
              });
              importedCount++;
            } else if (targetModule === 'Oil_Change_Parts') {
              const partName = String(r.Part_Name || '').trim();
              const partCode = String(r.Part_Code || `PRT-${crypto.randomInt(1000, 9999)}`).trim().toUpperCase();
              const bikeBrand = formatCanonicalBikeBrand(r.Bike_Brand || r.BikeBrand || r.Compatibility || 'All Bikes');
              const price = roundAed(r.Unit_Price_AED);
              if (!partName || price <= 0) {
                failedCount++;
                errors.push({ rowNumber: i + 1, error: 'Part_Name and positive Unit_Price_AED are required' });
                continue;
              }
              const existing = targetArray.find(
                (x) =>
                  (partCode && String(x.Part_Code || '').toUpperCase() === partCode) ||
                  (String(x.Part_Name || '').toLowerCase() === partName.toLowerCase() &&
                    normalizeBikeBrandKey(x.Bike_Brand ?? x.BikeBrand ?? 'All Bikes') === normalizeBikeBrandKey(bikeBrand))
              );
              if (existing) {
                if (duplicateMode === 'UPDATE') {
                  existing.Unit_Price_AED = price;
                  existing.Bike_Brand = bikeBrand;
                  if (r.Category) existing.Category = String(r.Category).trim();
                  if (r.Description) existing.Description = String(r.Description).trim();
                  existing.Is_Deleted = 'FALSE';
                  existing.Updated_By = String(admin.AdminEmail);
                  existing.Updated_At = ts;
                  updatedCount++;
                } else {
                  skippedCount++;
                }
                continue;
              }
              targetArray.push({
                Part_ID: generateId('PRT'),
                Part_Name: partName,
                Part_Code: partCode,
                Category: String(r.Category || 'General').trim(),
                Bike_Brand: bikeBrand,
                Description: String(r.Description || '').trim(),
                Unit_Price_AED: price,
                Active_Status: String(r.Active_Status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
                Created_By: String(admin.AdminEmail),
                Created_At: ts,
                Updated_By: String(admin.AdminEmail),
                Updated_At: ts,
                Is_Deleted: 'FALSE',
              });
              importedCount++;
            } else if (targetModule === 'Penalty_Records') {
              const riderId = String(r.RiderID || '').trim().toUpperCase();
              const amount = roundAed(r.ProposedAmount || r.FinalAmount);
              const reason = String(r.Reason || '').trim();
              if (!riderId || amount <= 0 || !reason) {
                failedCount++;
                errors.push({ rowNumber: i + 1, error: 'RiderID, positive ProposedAmount, and Reason are required' });
                continue;
              }
              const riderObj = db.Riders.find((x) => String(x.RiderID || '').toUpperCase() === riderId);
              targetArray.push({
                PenaltyID: generateId('PEN'),
                PenaltyDate: String(r.PenaltyDate || ts.slice(0, 10)).trim().slice(0, 10),
                Source: String(r.Source || 'BULK_IMPORT').trim(),
                ReferenceID: String(r.ReferenceID || '').trim(),
                RiderID: riderId,
                RiderName: String(r.RiderName || riderObj?.FullName || riderId).trim(),
                BikeID: String(r.BikeID || '').trim().toUpperCase(),
                RegistrationNumber: String(r.RegistrationNumber || '').trim().toUpperCase(),
                ProposedAmount: amount,
                FinalAmount: amount,
                PaidAmount: 0,
                OutstandingBalance: 0,
                PaymentStatus: 'N/A',
                Reason: reason,
                Description: String(r.Description || '').trim(),
                ApprovalStatus: 'PENDING',
                RejectionReason: '',
                ProposedBy: String(admin.AdminEmail),
                ReviewedBy: '',
                ReviewedAt: '',
                PaidAt: '',
                AdminRemarks: '',
                CreatedAt: ts,
                UpdatedAt: ts,
                Is_Deleted: 'FALSE',
              });
              importedCount++;
            } else {
              // Projects, Bike_Brands, Bike_Owners, Work_Locations
              const nameKeyMap: Record<string, { idKey: string; nameKey: string; prefix: string }> = {
                Projects: { idKey: 'ProjectID', nameKey: 'ProjectName', prefix: 'PRJ' },
                Bike_Brands: { idKey: 'BrandID', nameKey: 'BrandName', prefix: 'BRD' },
                Bike_Owners: { idKey: 'OwnerID', nameKey: 'OwnerName', prefix: 'OWN' },
                Work_Locations: { idKey: 'LocationID', nameKey: 'LocationName', prefix: 'LOC' },
              };
              const meta = nameKeyMap[targetModule];
              const nameVal = String(r[meta.nameKey] || r.Name || r.Value || '').trim();
              if (!nameVal) {
                failedCount++;
                errors.push({ rowNumber: i + 1, error: `Missing ${meta.nameKey}` });
                continue;
              }
              const existing = targetArray.find((x) => String(x[meta.nameKey] || '').trim().toLowerCase() === nameVal.toLowerCase());
              if (existing) {
                if (duplicateMode === 'UPDATE') {
                  existing.IsActive = 'TRUE';
                  existing.Is_Deleted = 'FALSE';
                  updatedCount++;
                } else {
                  skippedCount++;
                }
                continue;
              }
              targetArray.push({
                [meta.idKey]: generateId(meta.prefix),
                [meta.nameKey]: nameVal,
                IsActive: 'TRUE',
                Is_Deleted: 'FALSE',
              });
              importedCount++;
            }
          }

          if (!Array.isArray(db.Bulk_Import_History)) db.Bulk_Import_History = [];
          db.Bulk_Import_History.push({
            ImportID: generateId('IMP'),
            ModuleName: targetModule,
            SourceType: sourceType,
            TotalRows: rows.length,
            ImportedCount: importedCount,
            UpdatedCount: updatedCount,
            SkippedCount: skippedCount,
            FailedCount: failedCount,
            DuplicateMode: duplicateMode,
            UploadedBy: String(admin.AdminEmail),
            CreatedAt: ts,
          });

          logActivity(
            db,
            'ADMIN',
            String(admin.AdminEmail),
            'BULK_IMPORT',
            `Bulk import (${targetModule}): ${importedCount} inserted, ${updatedCount} updated, ${skippedCount} skipped, ${failedCount} failed.`
          );
          saveDb(db);
          triggerBackgroundGoogleSync(getDatabaseSnapshot, mergeSheetApprovalsIntoDb);
          return ok(
            `Bulk import completed: ${importedCount} added, ${updatedCount} updated, ${skippedCount} skipped, ${failedCount} failed.`,
            { importedCount, updatedCount, skippedCount, failedCount, errors }
          );
        });
      }

      case 'attachOilChangeFiles': {
        return await withLock(async () => {
          const db = loadDb();
          const token = String(payload.token || '').trim();
          const sess = db.Sessions[token];
          if (!sess || Date.now() > sess.expiresAt) {
            throw new Error('UNAUTHORIZED: Session invalid or expired.');
          }
          const reqId = String(payload.Request_ID || payload.RequestID || '').trim();
          const oilRow = db.Oil_Change.find((r) => String(r.Request_ID || r.RequestID || '').trim() === reqId);
          if (!oilRow) return err('Oil change request not found.');
          normalizeOilChangeRow(db, oilRow);

          let uploadedBy = String(sess.subjectId || 'SYSTEM');
          if (sess.type === 'ADMIN') {
            const { admin } = requireAdmin(db, token, ['SUPER_ADMIN', 'ADMIN']);
            uploadedBy = String(admin.AdminEmail || sess.subjectId);
          } else if (sess.type === 'RIDER') {
            const { rider } = requireRider(db, token);
            if (String(oilRow.Rider_ID || '').toUpperCase() !== String(rider.RiderID).toUpperCase()) {
              throw new Error('FORBIDDEN: You can only attach files to your own oil change request.');
            }
            uploadedBy = String(rider.RiderID);
          } else if (sess.type === 'MECHANIC' || sess.type === 'OIL_MECHANIC') {
            const { mechanic } = requireOilJobMechanic(db, token);
            if (String(oilRow.Mechanic_ID || '').toUpperCase() !== String(mechanic.MechanicID).toUpperCase()) {
              throw new Error('FORBIDDEN: Only the assigned mechanic can attach files to this oil change job.');
            }
            uploadedBy = String(mechanic.MechanicID);
          } else {
            throw new Error('FORBIDDEN: Unauthorized role for oil change attachment upload.');
          }

          const items = extractAttachedFilesPayload(payload);
          if (items.length === 0) {
            return err('Please attach at least one photo, PDF, invoice, or document.');
          }

          const uploadedFiles: Array<Record<string, unknown>> = [];
          const driveSyncWarnings: string[] = [];
          for (const item of items) {
            const uploaded = await savePrivateFileWithDriveSync(
              db,
              FOLDERS.OIL_CHANGE_INVOICES,
              String(oilRow.Bike_ID || 'BIKE'),
              `${reqId}_${item.fileName}`,
              item.mimeType,
              item.base64,
              'OIL_CHANGE_ATTACHMENT',
              reqId,
              {
                fileType: String(payload.FileType || 'OIL_CHANGE_ATTACHMENT'),
                mimeType: item.mimeType,
                relatedRecordId: reqId,
                relatedRiderId: String(oilRow.Rider_ID || ''),
                relatedBikeId: String(oilRow.Bike_ID || ''),
                bikeNumber: String(oilRow.Registration_Number || oilRow.Bike_ID || ''),
                oilChangeRecordId: reqId,
                uploadedBy,
                documentStatus: 'ACTIVE',
              }
            );
            appendFileToOilRecord(db, oilRow, uploaded.fileId, uploaded);
            uploadedFiles.push(buildAttachmentDescriptor(db, uploaded.fileId, {
              bikeNumber: String(oilRow.Registration_Number || oilRow.Bike_ID || ''),
              riderId: String(oilRow.Rider_ID || ''),
              oilRecordId: reqId,
            }));
            if (uploaded.driveSyncStatus !== 'SYNCED' && uploaded.uploadError) {
              driveSyncWarnings.push(`${uploaded.fileName}: ${uploaded.uploadError}`);
            }
          }

          oilRow.Updated_At = nowDubai();
          logActivity(
            db,
            sess.type,
            uploadedBy,
            'ATTACH_OIL_FILES',
            `Attached ${uploadedFiles.length} file(s) to ${reqId}.`
          );
          saveDb(db);
          const enriched =
            sess.type === 'MECHANIC' || sess.type === 'OIL_MECHANIC'
              ? sanitizeOilChangeForMechanic(enrichOilChangeRow(db, oilRow))
              : enrichOilChangeRow(db, oilRow);

          return ok(
            driveSyncWarnings.length > 0
              ? `Attached ${uploadedFiles.length} file(s) to vault (Drive sync pending: ${driveSyncWarnings[0]}).`
              : `Attached ${uploadedFiles.length} file(s) and synced to private Google Drive.`,
            {
              Request_ID: reqId,
              uploadedFiles,
              driveSyncWarnings,
              record: enriched,
            }
          );
        });
      }

      case 'syncPendingDriveFiles': {
        const db = loadDb();
        if (!payload._internalSystem) {
          requireAdmin(db, payload.token, ['SUPER_ADMIN', 'ADMIN']);
        }
        const summary = await syncPendingDriveFilesInternal();
        return ok(
          summary.syncedCount > 0
            ? `Uploaded ${summary.syncedCount} pending file(s) to private Google Drive.`
            : summary.remainingPending > 0
            ? `0 files synced (${summary.errors[0] || 'Google Drive authorization needed'}).`
            : 'All uploaded files are already synchronized to private Google Drive.',
          summary
        );
      }

      default:
        return err(`Unknown API action: ${action}`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Internal server error.';
    return err(msg);
  }
}
