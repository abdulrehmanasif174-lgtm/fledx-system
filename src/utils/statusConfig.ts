export type MulkiyaStatusCode = 'VALID' | 'EXPIRING_SOON' | 'URGENT' | 'EXPIRED' | 'NOT_UPLOADED';
export type MulkiyaIndicatorColor = 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED' | 'GREY';

export interface MulkiyaExpiryInfo {
  Mulkiya_Expiry_Date: string;
  Mulkiya_Status: MulkiyaStatusCode;
  Days_To_Expiry: number | null;
  Indicator_Color: MulkiyaIndicatorColor;
  Has_File: boolean;
}

/**
 * Returns YYYY-MM-DD in Asia/Dubai timezone.
 */
export function getTodayDubaiDateStr(refDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(refDate);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function normalizeExpiryDateStr(raw: unknown): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/**
 * Computes exact Mulkiya expiry status relative to Asia/Dubai calendar date:
 * - Missing file OR missing expiry date -> NOT_UPLOADED (GREY)
 * - days < 0 -> EXPIRED (RED)
 * - 0 <= days <= 7 -> URGENT (ORANGE)
 * - 8 <= days <= 30 -> EXPIRING_SOON (YELLOW)
 * - days > 30 -> VALID (GREEN)
 */
export function computeMulkiyaExpiryInfo(
  expiryDateRaw: unknown,
  fileIdRaw: unknown,
  refDate: Date = new Date()
): MulkiyaExpiryInfo {
  const hasFile = Boolean(String(fileIdRaw || '').trim());
  const cleanDate = normalizeExpiryDateStr(expiryDateRaw);

  if (!hasFile || !cleanDate) {
    return {
      Mulkiya_Expiry_Date: cleanDate,
      Mulkiya_Status: 'NOT_UPLOADED',
      Days_To_Expiry: null,
      Indicator_Color: 'GREY',
      Has_File: hasFile,
    };
  }

  const todayStr = getTodayDubaiDateStr(refDate);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ey, em, ed] = cleanDate.split('-').map(Number);

  const todayMs = Date.UTC(ty, tm - 1, td);
  const expiryMs = Date.UTC(ey, em - 1, ed);
  const daysToExpiry = Math.round((expiryMs - todayMs) / 86400000);

  let status: MulkiyaStatusCode = 'VALID';
  let color: MulkiyaIndicatorColor = 'GREEN';

  if (daysToExpiry < 0) {
    status = 'EXPIRED';
    color = 'RED';
  } else if (daysToExpiry <= 7) {
    status = 'URGENT';
    color = 'ORANGE';
  } else if (daysToExpiry <= 30) {
    status = 'EXPIRING_SOON';
    color = 'YELLOW';
  }

  return {
    Mulkiya_Expiry_Date: cleanDate,
    Mulkiya_Status: status,
    Days_To_Expiry: daysToExpiry,
    Indicator_Color: color,
    Has_File: true,
  };
}

export function formatDaysRemainingLabel(days: number | null | undefined): string {
  if (days === null || days === undefined || Number.isNaN(Number(days))) return 'Not uploaded';
  const n = Number(days);
  if (n < 0) return `Expired ${Math.abs(n)}d ago`;
  if (n === 0) return 'Expires today';
  if (n === 1) return '1 day left';
  return `${n} days left`;
}

export interface StatusMeta {
  label: string;
  tone: 'green' | 'yellow' | 'orange' | 'red' | 'blue' | 'teal' | 'grey';
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
}

const TONE_CLASSES: Record<StatusMeta['tone'], Omit<StatusMeta, 'label' | 'tone'>> = {
  green: {
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-300',
    dotClass: 'bg-emerald-600',
  },
  yellow: {
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-300',
    dotClass: 'bg-amber-500',
  },
  orange: {
    bgClass: 'bg-orange-50',
    textClass: 'text-orange-800',
    borderClass: 'border-orange-300',
    dotClass: 'bg-orange-600',
  },
  red: {
    bgClass: 'bg-red-50',
    textClass: 'text-red-800',
    borderClass: 'border-red-300',
    dotClass: 'bg-red-600',
  },
  blue: {
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-800',
    borderClass: 'border-sky-300',
    dotClass: 'bg-sky-600',
  },
  teal: {
    bgClass: 'bg-teal-50',
    textClass: 'text-teal-800',
    borderClass: 'border-teal-300',
    dotClass: 'bg-teal-600',
  },
  grey: {
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-300',
    dotClass: 'bg-slate-500',
  },
};

export function getStatusMeta(rawStatus: unknown, customLabel?: string): StatusMeta {
  const s = String(rawStatus || 'UNKNOWN').trim().toUpperCase();

  let tone: StatusMeta['tone'] = 'grey';
  let label = customLabel || s.replace(/_/g, ' ');

  switch (s) {
    // Mulkiya & Document
    case 'VALID':
      tone = 'green';
      label = customLabel || 'VALID';
      break;
    case 'EXPIRING_SOON':
      tone = 'yellow';
      label = customLabel || 'EXPIRING SOON';
      break;
    case 'URGENT':
      tone = 'orange';
      label = customLabel || 'URGENT';
      break;
    case 'EXPIRED':
      tone = 'red';
      label = customLabel || 'EXPIRED';
      break;
    case 'NOT_UPLOADED':
      tone = 'grey';
      label = customLabel || 'NOT UPLOADED';
      break;
    case 'REPLACED':
      tone = 'grey';
      label = customLabel || 'REPLACED';
      break;

    // Rider & Account & General Approval
    case 'APPROVED':
    case 'ACTIVE':
    case 'AVAILABLE':
    case 'COMPLETED':
    case 'CONNECTED':
    case 'RESOLVED':
    case 'PAID':
    case 'TRUE':
      tone = 'green';
      break;

    case 'ASSIGNED':
    case 'MECHANIC_ACCEPTED':
      tone = 'blue';
      break;

    case 'APPROVED_WAITING_MECHANIC':
    case 'SERVICE_IN_PROGRESS':
    case 'IN_PROGRESS':
    case 'SYNCING':
    case 'ON_DUTY':
      tone = 'teal';
      break;

    case 'PENDING':
    case 'PENDING_ADMIN_APPROVAL':
    case 'PENDING ADMIN APPROVAL':
    case 'COMPLETED_PENDING_ADMIN_VERIFICATION':
    case 'PENDING_ADMIN_VERIFICATION':
    case 'PARTIALLY_PAID':
    case 'PARTIALLY PAID':
    case 'PARKING':
    case 'OPEN':
      tone = 'yellow';
      break;

    case 'MAINTENANCE':
    case 'RETURNED_FOR_CORRECTION':
    case 'RETURNED':
    case 'ON_BREAK':
    case 'UNPAID':
    case 'DISPUTED':
    case 'AUTHORIZATION_REQUIRED':
      tone = 'orange';
      break;

    case 'REJECTED':
    case 'SUSPENDED':
    case 'CONNECTION_ERROR':
      tone = 'red';
      break;

    case 'CANCELLED':
    case 'INACTIVE':
    case 'REASSIGNED':
    case 'OFF_DUTY':
    case 'N/A':
    default:
      tone = 'grey';
      break;
  }

  return {
    label,
    tone,
    ...TONE_CLASSES[tone],
  };
}
