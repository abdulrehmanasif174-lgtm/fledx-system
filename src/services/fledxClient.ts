export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T;
}

const ENDPOINT_STORAGE_KEY = 'fledx_api_endpoint';
const RIDER_TOKEN_KEY = 'fledx_rider_session_token';
const ADMIN_TOKEN_KEY = 'fledx_admin_session_token';
const MECH_TOKEN_KEY = 'fledx_mech_token';

export function getApiEndpoint(): string {
  return localStorage.getItem(ENDPOINT_STORAGE_KEY) || '/api/fledx';
}

export function setApiEndpoint(url: string) {
  const clean = url.trim();
  if (!clean || clean === '/api/fledx') {
    localStorage.removeItem(ENDPOINT_STORAGE_KEY);
  } else {
    localStorage.setItem(ENDPOINT_STORAGE_KEY, clean);
  }
}

export function getRiderToken(): string {
  return localStorage.getItem(RIDER_TOKEN_KEY) || '';
}

export function setRiderToken(token: string) {
  if (token) localStorage.setItem(RIDER_TOKEN_KEY, token);
  else localStorage.removeItem(RIDER_TOKEN_KEY);
}

export function getAdminToken(): string {
  return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
}

export function setAdminToken(token: string) {
  if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
  else localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function getMechanicToken(): string {
  return localStorage.getItem(MECH_TOKEN_KEY) || '';
}

export function setMechanicToken(token: string) {
  if (token) localStorage.setItem(MECH_TOKEN_KEY, token);
  else localStorage.removeItem(MECH_TOKEN_KEY);
}

let oilMechanicMemoryToken = '';

export function getOilMechanicToken(): string {
  return oilMechanicMemoryToken;
}

export function setOilMechanicToken(token: string) {
  oilMechanicMemoryToken = token ? token.trim() : '';
}

export async function callFledxApi<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {},
  authScope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic' | 'none' = 'none'
): Promise<ApiResponse<T>> {
  const endpoint = getApiEndpoint();
  const token =
    authScope === 'rider'
      ? getRiderToken()
      : authScope === 'admin'
      ? getAdminToken()
      : authScope === 'mechanic'
      ? getMechanicToken()
      : authScope === 'oil-mechanic'
      ? getOilMechanicToken()
      : undefined;

  const isExternalGas = endpoint.startsWith('http');
  const sendTokenInBody = Boolean(token && (isExternalGas || authScope !== 'oil-mechanic'));
  const body = {
    action,
    ...(sendTokenInBody ? { token } : {}),
    ...payload,
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': isExternalGas ? 'text/plain;charset=utf-8' : 'application/json',
    };
    if (token && !isExternalGas) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: ApiResponse<T>;
    try {
      json = JSON.parse(text) as ApiResponse<T>;
    } catch {
      return {
        success: false,
        message: res.status === 404
          ? 'API endpoint not found (404). Please verify backend status.'
          : `Server returned invalid response (HTTP ${res.status}).`,
        data: null as T,
      };
    }
    if (!json.success && json.message && json.message.toUpperCase().includes('UNAUTHORIZED')) {
      if (authScope === 'admin') setAdminToken('');
      if (authScope === 'rider') setRiderToken('');
      if (authScope === 'mechanic') setMechanicToken('');
      if (authScope === 'oil-mechanic') setOilMechanicToken('');
    }
    return json;
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Network request failed',
      data: null as T,
    };
  }
}

export function getSecureFileUrl(
  fileId: string,
  scope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic',
  options?: { download?: boolean }
): string {
  const token =
    scope === 'rider'
      ? getRiderToken()
      : scope === 'mechanic'
      ? getMechanicToken()
      : scope === 'oil-mechanic'
      ? getOilMechanicToken()
      : getAdminToken();
  const dlParam = options?.download ? '&download=1' : '';
  return `/api/files/${encodeURIComponent(fileId)}?token=${encodeURIComponent(token)}${dlParam}`;
}

export async function fetchSecureFileBlobWithMeta(
  fileId: string,
  scope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic',
  options?: { download?: boolean }
): Promise<{ blobUrl: string; mimeType: string; fileName?: string }> {
  const token =
    scope === 'rider'
      ? getRiderToken()
      : scope === 'mechanic'
      ? getMechanicToken()
      : scope === 'oil-mechanic'
      ? getOilMechanicToken()
      : getAdminToken();
  const url = `/api/files/${encodeURIComponent(fileId)}${options?.download ? '?download=1' : ''}`;
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error('Unable to access protected document file. Check your session or assignment permissions.');
  }
  const blob = await res.blob();
  const contentType = res.headers.get('content-type') || blob.type || 'application/octet-stream';
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType: contentType.split(';')[0].trim(),
    fileName: match ? match[1] : undefined,
  };
}

export async function fetchSecureFileBlobUrl(
  fileId: string,
  scope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic'
): Promise<string> {
  const { blobUrl } = await fetchSecureFileBlobWithMeta(fileId, scope);
  return blobUrl;
}

export interface FileServerMeta {
  fileId: string;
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
  driveAccess: {
    checked: boolean;
    accessible: boolean;
    error?: string;
    mimeType?: string;
  };
}

export async function fetchFileServerMeta(
  fileId: string,
  scope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic'
): Promise<FileServerMeta | null> {
  const token =
    scope === 'rider'
      ? getRiderToken()
      : scope === 'mechanic'
      ? getMechanicToken()
      : scope === 'oil-mechanic'
      ? getOilMechanicToken()
      : getAdminToken();
  try {
    const res = await fetch(`/api/files/${encodeURIComponent(fileId)}/meta`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success && json.data ? (json.data as FileServerMeta) : null;
  } catch {
    return null;
  }
}

export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string; fileName: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve({ base64, mimeType: file.type || 'application/octet-stream', fileName: file.name });
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
