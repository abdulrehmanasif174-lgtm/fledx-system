import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  FolderOpen,
  Link2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getAdminToken } from '../services/fledxClient.ts';
import {
  clearExpiredGoogleToken,
  getGoogleAccessToken,
  getGoogleUserEmail,
  getRemainingGoogleTokenMinutes,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  isGoogleTokenValid,
} from '../services/googleAuth.ts';
import StatusBadge from './StatusBadge.tsx';

interface SyncErrorLog {
  id: string;
  timestamp: string;
  operation: string;
  message: string;
  attemptCount?: number;
  attempt?: number;
}

interface SyncConfig {
  spreadsheetName?: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  rootFolderId: string;
  rootFolderUrl: string;
  lastSyncedAt: string;
  lastFailedSyncAt?: string;
  connectedEmail?: string;
  appsScriptUrl?: string;
  appsScriptAdminEmail?: string;
  hasAppsScriptPassword?: boolean;
  lastSyncError?: string;
  syncErrorLogs?: SyncErrorLog[];
}

interface RuntimeStatus {
  syncState: 'CONNECTED' | 'SYNCING' | 'CONNECTION_ERROR' | 'AUTHORIZATION_REQUIRED';
  spreadsheetName?: string;
  lastFailedSyncAt?: string;
  driveConfigured?: boolean;
  hasLiveOAuthToken: boolean;
  hasAppsScriptUrl: boolean;
  hasLinkedSheet: boolean;
  isAutoSyncReady: boolean;
  isPermanentBackendConnected?: boolean;
  tokenAgeMinutes: number | null;
  tokenExpired?: boolean;
  syncErrorLogs?: SyncErrorLog[];
}

interface ConnectionCheckItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

type PendingAction =
  | null
  | { type: 'provision' }
  | { type: 'provision-drive' }
  | { type: 'link'; spreadsheetId: string }
  | { type: 'push' }
  | { type: 'pull' }
  | { type: 'sync-now' };

const GoogleSignInButton: React.FC<{ onClick: () => void; disabled?: boolean }> = ({ onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="gsi-material-button shrink-0"
  >
    <div className="gsi-material-button-state" />
    <div className="gsi-material-button-content-wrapper">
      <div className="gsi-material-button-icon">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          style={{ display: 'block' }}
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      </div>
      <span className="gsi-material-button-contents">Sign in with Google</span>
      <span style={{ display: 'none' }}>Sign in with Google</span>
    </div>
  </button>
);

export default function GoogleSheetsSyncPanel({ onSyncStateChange }: { onSyncStateChange?: (state: string) => void }) {
  const [googleUserEmail, setGoogleUserEmail] = useState<string>(() => getGoogleUserEmail());
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState(() => !isGoogleTokenValid());
  const [remainingMinutes, setRemainingMinutes] = useState<number>(() => getRemainingGoogleTokenMinutes());
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(null);
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [existingSheetId, setExistingSheetId] = useState('1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ');
  const [appsScriptUrl, setAppsScriptUrl] = useState('');
  const [appsScriptAdminEmail, setAppsScriptAdminEmail] = useState('admin@fledx.ae');
  const [appsScriptAdminPassword, setAppsScriptAdminPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [testChecks, setTestChecks] = useState<ConnectionCheckItem[] | null>(null);
  const [lastTestedAt, setLastTestedAt] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingAction>(null);
  const [showWorkspaceTools, setShowWorkspaceTools] = useState(false);
  const [showErrorLogs, setShowErrorLogs] = useState(false);

  const applyServerState = (data: unknown) => {
    if (!data || typeof data !== 'object') return;
    const obj = data as { config?: SyncConfig | null; runtime?: RuntimeStatus | null } & Partial<SyncConfig>;
    if ('config' in obj || 'runtime' in obj) {
      if (obj.config !== undefined) {
        setSyncConfig(obj.config || null);
        if (obj.config?.appsScriptUrl) setAppsScriptUrl(obj.config.appsScriptUrl);
        if (obj.config?.appsScriptAdminEmail) setAppsScriptAdminEmail(obj.config.appsScriptAdminEmail);
        if (obj.config?.spreadsheetId) setExistingSheetId(obj.config.spreadsheetId);
        if (obj.config?.connectedEmail && !googleUserEmail) {
          setGoogleUserEmail(obj.config.connectedEmail);
        }
      }
      if (obj.runtime !== undefined) {
        setRuntime(obj.runtime || null);
        if (obj.runtime?.syncState && onSyncStateChange) {
          onSyncStateChange(obj.runtime.syncState);
        }
        if (obj.runtime?.tokenExpired) {
          clearExpiredGoogleToken();
          setNeedsGoogleAuth(true);
          setRemainingMinutes(0);
        }
      }
    } else if (obj.spreadsheetId) {
      setSyncConfig(obj as SyncConfig);
    }
  };

  const loadSyncStatus = async () => {
    try {
      const res = await fetch('/api/google/status', {
        headers: { 'x-fledx-admin-token': getAdminToken() },
      });
      const json = await res.json();
      if (json.success && json.data) {
        applyServerState(json.data);
      }
    } catch {
      // Ignore transient status poll failure
    }
  };

  const registerTokenWithServer = async (token: string) => {
    try {
      const res = await fetch('/api/google/register-token', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-fledx-admin-token': getAdminToken(),
        },
      });
      const json = await res.json();
      if (json.success && json.data) {
        applyServerState(json.data);
      }
    } catch {
      // Ignore background token registration error
    }
  };

  useEffect(() => {
    loadSyncStatus();
    const existingToken = isGoogleTokenValid() ? getGoogleAccessToken() : null;
    if (existingToken) {
      registerTokenWithServer(existingToken);
      setNeedsGoogleAuth(false);
      setRemainingMinutes(getRemainingGoogleTokenMinutes());
      const currentEmail = getGoogleUserEmail();
      if (currentEmail) setGoogleUserEmail(currentEmail);
    } else {
      setNeedsGoogleAuth(true);
      setRemainingMinutes(0);
    }
    const unsub = initGoogleAuth(
      (user, token) => {
        const email = user.email || getGoogleUserEmail();
        if (email) setGoogleUserEmail(email);
        setNeedsGoogleAuth(false);
        setRemainingMinutes(getRemainingGoogleTokenMinutes());
        if (token) registerTokenWithServer(token);
      },
      () => {
        if (!isGoogleTokenValid()) {
          setNeedsGoogleAuth(true);
          setRemainingMinutes(0);
        }
      }
    );
    const expiryTimer = setInterval(() => {
      const mins = getRemainingGoogleTokenMinutes();
      setRemainingMinutes(mins);
      loadSyncStatus();
    }, 30000);
    return () => {
      unsub();
      clearInterval(expiryTimer);
    };
  }, []);

  const handleTestConnection = async (tokenOverride?: string) => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const token = tokenOverride || (isGoogleTokenValid() ? getGoogleAccessToken() : '') || '';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-fledx-admin-token': getAdminToken(),
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/google/test-connection', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (json.data) {
        applyServerState(json.data);
        if (Array.isArray(json.data.checks)) setTestChecks(json.data.checks);
        if (json.data.testedAt) setLastTestedAt(String(json.data.testedAt));
      }
      setStatusMsg({
        ok: Boolean(json.success),
        text: json.message || (json.success ? 'All connection checks passed.' : 'Connection test reported issues.'),
      });
    } catch (e) {
      setStatusMsg({ ok: false, text: e instanceof Error ? e.message : 'Test connection request failed' });
    } finally {
      setTesting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setSigningInGoogle(true);
    setStatusMsg(null);
    try {
      const res = await googleSignIn();
      setGoogleUserEmail(res.user.email || '');
      setNeedsGoogleAuth(false);
      setRemainingMinutes(getRemainingGoogleTokenMinutes());
      await registerTokenWithServer(res.accessToken);
      await handleTestConnection(res.accessToken);
    } catch (e) {
      setStatusMsg({ ok: false, text: e instanceof Error ? e.message : 'Google Sign-In failed' });
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleSaveAppsScriptBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/google/apps-script-bridge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-fledx-admin-token': getAdminToken(),
        },
        body: JSON.stringify({
          appsScriptUrl: appsScriptUrl.trim(),
          adminEmail: appsScriptAdminEmail.trim(),
          adminPassword: appsScriptAdminPassword,
        }),
      });
      const json = await res.json();
      setStatusMsg({ ok: Boolean(json.success), text: json.message || 'Done' });
      if (json.success && json.data) {
        applyServerState(json.data);
        setAppsScriptAdminPassword('');
        await handleTestConnection();
      }
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to connect Apps Script URL' });
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedAction = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;

    const token = getGoogleAccessToken();
    const hasAnyOAuth = Boolean(token || runtime?.hasLiveOAuthToken);
    const requiresBrowserToken =
      action.type === 'provision' || action.type === 'link' || action.type === 'provision-drive';
    if (requiresBrowserToken && !hasAnyOAuth) {
      setNeedsGoogleAuth(true);
      setShowWorkspaceTools(true);
      setStatusMsg({ ok: false, text: 'Click "Sign in with Google" above first to perform this Google Workspace action.' });
      return;
    }
    if ((action.type === 'push' || action.type === 'pull' || action.type === 'sync-now') && !hasAnyOAuth && !syncConfig?.appsScriptUrl) {
      setStatusMsg({ ok: false, text: 'Sign in with Google or configure your Apps Script Web App URL first.' });
      return;
    }

    setBusy(true);
    setStatusMsg(null);
    if (action.type === 'sync-now' && runtime) {
      setRuntime({ ...runtime, syncState: 'SYNCING' });
    }

    try {
      let url = '/api/google/push';
      let body: Record<string, unknown> = { email: googleUserEmail };
      if (action.type === 'provision') {
        url = '/api/google/provision';
      } else if (action.type === 'provision-drive') {
        url = '/api/google/provision-drive';
      } else if (action.type === 'link') {
        url = '/api/google/link-existing';
        body = { spreadsheetId: action.spreadsheetId, email: googleUserEmail };
      } else if (action.type === 'pull') {
        url = '/api/google/pull';
      } else if (action.type === 'sync-now') {
        url = '/api/google/sync-now';
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-fledx-admin-token': getAdminToken(),
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const json = await res.json();
      setStatusMsg({ ok: Boolean(json.success), text: json.message || 'Done' });
      if (json.data) applyServerState(json.data);
      if (json.success && (action.type === 'link' || action.type === 'provision' || action.type === 'provision-drive')) {
        await handleTestConnection(token || undefined);
      }
    } catch (e) {
      setStatusMsg({ ok: false, text: e instanceof Error ? e.message : 'Google Sheets request failed' });
      await loadSyncStatus();
    } finally {
      setBusy(false);
    }
  };

  const extractSpreadsheetId = (input: string) => {
    const trimmed = input.trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : trimmed;
  };

  const syncState: RuntimeStatus['syncState'] =
    busy || testing
      ? 'SYNCING'
      : runtime?.syncState || (runtime?.isAutoSyncReady ? 'CONNECTED' : 'AUTHORIZATION_REQUIRED');

  const hasGoogleAuth = !needsGoogleAuth || Boolean(runtime?.hasLiveOAuthToken);
  const errorLogs = syncConfig?.syncErrorLogs || runtime?.syncErrorLogs || [];
  const spreadsheetName = syncConfig?.spreadsheetName || runtime?.spreadsheetName || 'FLEDX_Rider_Management_DB';
  const lastFailed = syncConfig?.lastFailedSyncAt || runtime?.lastFailedSyncAt || '';

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#102139]">
              GOOGLE SHEETS CONNECTION
            </h1>
            <StatusBadge status={syncState} size="md" />
          </div>
          <p className="text-sm text-slate-600 mt-1">
            All 4 apps (Rider, Admin Panel, Forms, Unified Mechanic) read and write through the shared backend into the same central Google Spreadsheet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {needsGoogleAuth && !runtime?.hasLiveOAuthToken && (
            <GoogleSignInButton onClick={handleGoogleLogin} disabled={signingInGoogle || busy || testing} />
          )}
          <button
            type="button"
            disabled={busy || testing}
            onClick={() => handleTestConnection()}
            className="px-4 h-10 rounded-xl border border-[#102139] bg-white text-[#102139] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 hover:bg-slate-50 disabled:opacity-50"
          >
            <Activity className={`w-4 h-4 text-[#0F9B87] ${testing ? 'animate-pulse' : ''}`} />
            <span>{testing ? 'Testing...' : 'Test Connection'}</span>
          </button>
          <button
            type="button"
            disabled={busy || testing}
            onClick={() => setConfirmAction({ type: 'sync-now' })}
            className="px-5 h-10 rounded-xl bg-[#102139] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#193256] disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-[#16C5AC] ${busy || syncState === 'SYNCING' ? 'animate-spin' : ''}`} />
            <span>Manual Sync Now</span>
          </button>
        </div>
      </div>

      {/* Live Connection Status Banner */}
      <div
        className={`p-4 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
          syncState === 'CONNECTED'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : syncState === 'SYNCING'
            ? 'bg-teal-50 border-teal-200 text-teal-900'
            : syncState === 'AUTHORIZATION_REQUIRED'
            ? 'bg-amber-50 border-amber-200 text-amber-900'
            : 'bg-red-50 border-red-200 text-red-900'
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5 font-medium max-w-3xl">
          {syncState === 'CONNECTED' ? (
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 sm:mt-0" />
          )}
          <div className="space-y-1">
            <p>
              {runtime?.hasAppsScriptUrl
                ? 'Permanent Apps Script Web App connection active — runs under the script owner account with automatic retry.'
                : runtime?.hasLiveOAuthToken
                ? `Google Workspace connected (${googleUserEmail || syncConfig?.connectedEmail || 'Signed in'}${remainingMinutes > 0 ? ` • ${remainingMinutes}m session` : ''}). Optional: save your Apps Script /exec URL below for unattended 24/7 sync.`
                : 'Authorization Required: Sign in with Google to connect your live Spreadsheet & Drive folders right now, or save a Permanent Apps Script Web App /exec URL below.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px] font-semibold">
          {!needsGoogleAuth && (
            <button
              type="button"
              onClick={async () => {
                await googleSignOut();
                setNeedsGoogleAuth(true);
                setRemainingMinutes(0);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/80 border border-slate-300 text-slate-700 hover:bg-white font-sans font-semibold"
            >
              Sign out Google
            </button>
          )}
          <span>Last Successful Sync: {syncConfig?.lastSyncedAt || 'Never'}</span>
          {lastFailed && <span className="text-red-700">Last Failed: {lastFailed}</span>}
        </div>
      </div>

      {syncConfig?.lastSyncError && (
        <div className="p-4 rounded-xl border bg-red-50 border-red-200 text-red-800 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Last Error: {syncConfig.lastSyncError}</span>
        </div>
      )}

      {statusMsg && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium flex flex-wrap items-center justify-between gap-3 ${
            statusMsg.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {statusMsg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
            <span className="break-words">{statusMsg.text}</span>
          </div>
          {!statusMsg.ok && hasGoogleAuth && testChecks && (
            <div className="flex flex-wrap gap-2 shrink-0">
              {testChecks.some((c) => c.key === 'required_tabs' && !c.passed) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction({ type: 'link', spreadsheetId: extractSpreadsheetId(existingSheetId) })}
                  className="px-3 h-8 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256] disabled:opacity-50"
                >
                  Fix Missing Tabs &amp; Drive Folders
                </button>
              )}
              {!testChecks.some((c) => c.key === 'required_tabs' && !c.passed) &&
                testChecks.some((c) => c.key === 'drive_folders' && !c.passed) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmAction({ type: 'provision-drive' })}
                    className="px-3 h-8 rounded-lg bg-[#16C5AC] text-[#102139] text-xs font-bold hover:bg-[#13b099] disabled:opacity-50"
                  >
                    Setup Drive Folders Now
                  </button>
                )}
            </div>
          )}
        </div>
      )}

      {/* Detailed 7-Point Real Connection Verification Results */}
      {testChecks && testChecks.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm sm:text-base text-[#102139]">
              Live Connection Diagnostic Results ({testChecks.filter((c) => c.passed).length}/{testChecks.length} Passed)
            </h2>
            {lastTestedAt && <span className="font-mono-num text-[11px] text-slate-500">Tested: {lastTestedAt}</span>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {testChecks.map((chk) => (
              <div
                key={chk.key}
                className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                  chk.passed ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950' : 'bg-red-50/70 border-red-200 text-red-950'
                }`}
              >
                {chk.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{chk.label}</div>
                  <div className="text-[11px] opacity-85 break-words mt-0.5">{chk.detail}</div>
                  {!chk.passed && chk.key === 'drive_folders' && (!needsGoogleAuth || runtime?.hasLiveOAuthToken) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmAction({ type: 'provision-drive' })}
                      className="mt-2 px-3 h-7 rounded-lg bg-[#16C5AC] text-[#102139] text-[11px] font-bold hover:bg-[#13b099] disabled:opacity-50"
                    >
                      Setup Drive Folders Now
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {(!needsGoogleAuth || runtime?.hasLiveOAuthToken) &&
            testChecks.some((c) => !c.passed && (c.key === 'required_tabs' || c.key === 'drive_folders')) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {testChecks.some((c) => c.key === 'required_tabs' && !c.passed) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmAction({ type: 'link', spreadsheetId: extractSpreadsheetId(existingSheetId) })}
                    className="px-4 h-9 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256] disabled:opacity-50"
                  >
                    Inspect &amp; Add Missing Tabs/Columns
                  </button>
                )}
                {testChecks.some((c) => c.key === 'drive_folders' && !c.passed) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmAction({ type: 'provision-drive' })}
                    className="px-4 h-9 rounded-lg bg-[#16C5AC] text-[#102139] text-xs font-bold hover:bg-[#13b099] disabled:opacity-50"
                  >
                    Setup Drive Folders
                  </button>
                )}
              </div>
            )}
        </div>
      )}

      {/* Linked Spreadsheet & Metadata Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-bold text-base text-[#102139]">Central Database &amp; Apps Script Details</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || (!syncConfig?.appsScriptUrl && !hasGoogleAuth)}
              onClick={() => setConfirmAction({ type: 'pull' })}
              className="px-3.5 h-9 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Pull Sheet Approvals</span>
            </button>
            <button
              type="button"
              disabled={busy || (!syncConfig?.appsScriptUrl && !hasGoogleAuth)}
              onClick={() => setConfirmAction({ type: 'push' })}
              className="px-3.5 h-9 rounded-lg bg-[#102139] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5 text-[#16C5AC]" />
              <span>Push Full Formatted Snapshot</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Spreadsheet Name</div>
            <div className="text-xs font-bold text-[#102139]">{spreadsheetName}</div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Central Spreadsheet ID</div>
            <div className="font-mono-num text-xs font-semibold text-[#102139] break-all">
              {syncConfig?.spreadsheetId || existingSheetId}
            </div>
            {(syncConfig?.spreadsheetUrl || existingSheetId) && (
              <a
                href={syncConfig?.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${existingSheetId}/edit`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F9B87] hover:underline pt-0.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Spreadsheet URL
              </a>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Apps Script Web App URL</div>
            <div className="font-mono-num text-[11px] font-semibold text-[#102139] break-all">
              {syncConfig?.appsScriptUrl ||
                (runtime?.hasLiveOAuthToken
                  ? 'Optional (Live Google OAuth session active)'
                  : 'Not configured yet')}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Private Google Drive Storage</div>
            <div className="font-mono-num text-xs font-semibold text-[#102139] break-all">
              {syncConfig?.rootFolderId
                ? `Folder ID: ${syncConfig.rootFolderId}`
                : runtime?.hasAppsScriptUrl
                ? 'Configured in Apps Script Properties'
                : 'Not created yet — sign in with Google & setup folders'}
            </div>
            {syncConfig?.rootFolderUrl ? (
              <a
                href={syncConfig.rootFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F9B87] hover:underline pt-0.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Open Private Drive Root
              </a>
            ) : (
              hasGoogleAuth && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction({ type: 'provision-drive' })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F9B87] hover:underline pt-0.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Setup Drive Folders
                </button>
              )
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Last Successful Sync</div>
            <div className="font-mono-num text-xs font-semibold text-emerald-700">
              {syncConfig?.lastSyncedAt || 'Not synced yet'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Last Failed Sync</div>
            <div className={`font-mono-num text-xs font-semibold ${lastFailed ? 'text-red-700' : 'text-slate-600'}`}>
              {lastFailed || 'None'}
            </div>
          </div>
        </div>
      </div>

      {/* Permanent 24/7 Apps Script Configuration */}
      <form onSubmit={handleSaveAppsScriptBridge} className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-5 h-5 text-[#16C5AC]" />
            <h3 className="font-display font-bold text-base text-[#102139]">
              Permanent Backend Apps Script Web App Connection (Optional 24/7 Bridge)
            </h3>
          </div>
          {syncConfig?.hasAppsScriptPassword && <StatusBadge status="ACTIVE" label="CREDENTIALS SAVED ON SERVER" size="xs" />}
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          For unattended 24/7 server-side sync without signing in from the browser, deploy <code className="font-mono-num">google_apps_script</code> with <b>Execute as: Me (owner account)</b>, run <code className="font-mono-num">setupFledxSystem()</code> once, and paste your Web App <code className="font-mono-num">/exec</code> URL below.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="url"
            required
            value={appsScriptUrl}
            onChange={(e) => setAppsScriptUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="md:col-span-3 h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono-num"
          />
          <input
            type="email"
            required
            value={appsScriptAdminEmail}
            onChange={(e) => setAppsScriptAdminEmail(e.target.value)}
            placeholder="Apps Script Admin Email"
            className="h-10 px-3 rounded-xl border border-slate-200 text-xs"
          />
          <input
            type="password"
            required={!syncConfig?.hasAppsScriptPassword}
            value={appsScriptAdminPassword}
            onChange={(e) => setAppsScriptAdminPassword(e.target.value)}
            placeholder={
              syncConfig?.hasAppsScriptPassword
                ? 'Password stored on server (enter to update)'
                : 'Apps Script Admin Password'
            }
            className="h-10 px-3 rounded-xl border border-slate-200 text-xs"
          />
          <button
            type="submit"
            disabled={busy || !appsScriptUrl.trim()}
            className="h-10 rounded-xl bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256] disabled:opacity-50"
          >
            {busy ? 'Connecting & Syncing...' : 'Save Permanent Connection & Sync'}
          </button>
        </div>
      </form>

      {/* Synchronization Error Logs (Timestamped) */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowErrorLogs((v) => !v)}
          className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between text-left hover:bg-slate-50"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className={`w-4 h-4 ${errorLogs.length > 0 ? 'text-red-600' : 'text-slate-400'}`} />
            <span className="font-display font-bold text-sm text-[#102139]">
              Synchronization Error Logs ({errorLogs.length})
            </span>
          </div>
          {showErrorLogs ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
        </button>

        {showErrorLogs && (
          <div className="border-t border-slate-200 p-4 sm:px-6">
            {errorLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No synchronization errors recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Operation</th>
                      <th className="py-2 pr-3">Attempts</th>
                      <th className="py-2">Error Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {errorLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 font-mono-num whitespace-nowrap text-slate-700">{log.timestamp}</td>
                        <td className="py-2 pr-3 font-mono-num font-semibold text-[#102139]">{log.operation}</td>
                        <td className="py-2 pr-3 font-mono-num">{log.attemptCount ?? log.attempt ?? 1}</td>
                        <td className="py-2 text-red-700">{log.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Spreadsheet & Drive Provisioning Tools */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowWorkspaceTools((v) => !v)}
          className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between text-left hover:bg-slate-50"
        >
          <span className="font-display font-bold text-sm text-[#102139]">
            Spreadsheet &amp; Private Drive Folder Provisioning Tools
          </span>
          {showWorkspaceTools ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
        </button>

        {showWorkspaceTools && (
          <div className="border-t border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600 max-w-2xl">
                Use your signed-in Google Workspace account to create or format tabs on your central spreadsheet and initialize private Google Drive folders.
              </p>
              {!hasGoogleAuth ? (
                <GoogleSignInButton onClick={handleGoogleLogin} disabled={signingInGoogle || busy} />
              ) : (
                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-emerald-700">
                    Connected: <b className="font-mono-num">{googleUserEmail || syncConfig?.connectedEmail || 'Google Account'}</b>{remainingMinutes > 0 ? ` (${remainingMinutes}m)` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await googleSignOut();
                      setNeedsGoogleAuth(true);
                      setRemainingMinutes(0);
                    }}
                    className="px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="font-display font-bold text-sm text-[#102139]">Create Brand-New Spreadsheet</div>
                <p className="text-xs text-slate-600">
                  Creates <code className="font-mono-num">FLEDX_Rider_Management_DB</code> with formatted tabs and private Drive hierarchy.
                </p>
                <button
                  type="button"
                  disabled={busy || !hasGoogleAuth}
                  onClick={() => setConfirmAction({ type: 'provision' })}
                  className="px-4 h-9 rounded-lg bg-[#16C5AC] text-[#102139] font-semibold text-xs disabled:opacity-50"
                >
                  Create &amp; Format Sheet
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="font-display font-bold text-sm text-[#102139]">Link Existing Sheet ID</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={existingSheetId}
                    onChange={(e) => setExistingSheetId(e.target.value)}
                    placeholder="Spreadsheet URL or ID..."
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono-num bg-white"
                  />
                  <button
                    type="button"
                    disabled={busy || !hasGoogleAuth || !existingSheetId.trim()}
                    onClick={() => setConfirmAction({ type: 'link', spreadsheetId: extractSpreadsheetId(existingSheetId) })}
                    className="px-4 h-9 rounded-lg bg-[#102139] text-white text-xs font-semibold disabled:opacity-50 shrink-0"
                  >
                    Inspect &amp; Link Safely
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal Before Any Mutating Google Workspace Operation */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-[#102139]">Confirm Google Workspace Action</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {confirmAction.type === 'provision' &&
                'Creates a new formatted FLEDX spreadsheet in Google Sheets and creates private FLEDX folders in your Google Drive.'}
              {confirmAction.type === 'provision-drive' &&
                'Creates the private "FLEDX" root folder and 12 document subfolders in your Google Drive account.'}
              {confirmAction.type === 'link' &&
                `Safely inspects Spreadsheet ID "${confirmAction.spreadsheetId}", adds ONLY missing tabs and missing column headers while preserving all existing records and formatting, and pulls existing sheet records.`}
              {confirmAction.type === 'push' &&
                `Overwrites and updates all FLEDX tabs in Google Spreadsheet "${syncConfig?.spreadsheetId || existingSheetId}" with the current database snapshot.`}
              {confirmAction.type === 'pull' &&
                `Reads Google Spreadsheet "${syncConfig?.spreadsheetId || existingSheetId}" and imports/merges records & approval updates into your FLEDX database.`}
              {confirmAction.type === 'sync-now' &&
                `First pulls existing records and latest approvals from Google Spreadsheet "${syncConfig?.spreadsheetId || existingSheetId}", then synchronizes all tabs cleanly.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                className="px-5 h-10 rounded-xl bg-[#102139] text-white text-xs font-semibold"
              >
                Confirm &amp; Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
