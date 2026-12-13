import React, { useEffect, useRef, useState } from 'react';
import {
  Wrench,
  Bike,
  Bell,
  CheckCircle2,
  Clock,
  FileText,
  LogOut,
  ShieldAlert,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
  Plus,
  ArrowLeft,
  Camera,
  Play,
  CheckSquare,
  AlertCircle,
  Droplets,
  Upload,
  Eye,
  Paperclip,
  Package,
  RefreshCw,
  Search,
  Trash2,
  Globe,
} from 'lucide-react';
import {
  callFledxApi,
  fileToBase64,
  getMechanicToken,
  setMechanicToken,
} from '../services/fledxClient.ts';
import MulkiyaDocumentViewer from './MulkiyaDocumentViewer.tsx';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallBanner.tsx';
import { useActivePolling } from '../hooks/useActivePolling.ts';
import {
  getRingtoneStyle,
  initAudioUnlock,
  isRingtoneEnabled,
  playNotificationRingtone,
  type RingtoneStyle,
  setRingtoneEnabled,
  setRingtoneStyle,
} from '../utils/notificationSound.ts';
import {
  doesPartMatchBikeBrand,
  formatCanonicalBikeBrand,
  getPartBikeBrand,
  normalizeBikeBrandKey,
} from '../utils/bikeBrandParts.ts';
import {
  MECHANIC_LANG_OPTIONS,
  MECHANIC_TRANSLATIONS,
  type MechanicLang,
} from '../utils/mechanicTranslations.ts';

type MechTab = 'dashboard' | 'oil' | 'jobs' | 'parts' | 'attendance' | 'notifications' | 'profile';

interface MechanicPortalProps {
  defaultTab?: MechTab;
}

export default function MechanicPortal({ defaultTab = 'dashboard' }: MechanicPortalProps) {
  const [mechToken, setMechToken] = useState<string>(() => getMechanicToken());
  const [mechanic, setMechanic] = useState<Record<string, unknown> | null>(() => {
    try {
      if (!getMechanicToken()) return null;
      const saved = localStorage.getItem('fledx_mech_profile');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [lang, setLang] = useState<MechanicLang>(() => {
    try {
      const saved = localStorage.getItem('fledx_mech_lang');
      if (saved === 'en' || saved === 'ne_rom' || saved === 'hi') return saved;
    } catch {
      // ignore storage access errors
    }
    return 'en';
  });
  const t = MECHANIC_TRANSLATIONS[lang];
  const changeLang = (next: MechanicLang) => {
    setLang(next);
    try {
      localStorage.setItem('fledx_mech_lang', next);
    } catch {
      // ignore storage access errors
    }
  };

  const [tab, setTab] = useState<MechTab>(defaultTab);
  const [authScreen, setAuthScreen] = useState<'login' | 'register'>('login');

  // Auth state
  const [mechId, setMechId] = useState('');
  const [pin, setPin] = useState('');
  const [regForm, setRegForm] = useState({
    FullName: '',
    MechanicID: '',
    Mobile: '',
    Email: '',
    Workshop: 'Main Workshop Abu Dhabi',
    Specialization: 'Engine & General Repair',
    PIN: '',
  });
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Data state
  const [dashboardStats, setDashboardStats] = useState<Record<string, unknown> | null>(null);
  const [jobs, setJobs] = useState<Array<Record<string, unknown>>>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<Array<Record<string, unknown>>>([]);
  const [overtimeLogs, setOvertimeLogs] = useState<Array<Record<string, unknown>>>([]);
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isRingtoneEnabled());
  const [ringStyle, setRingStyle] = useState<RingtoneStyle>(() => getRingtoneStyle());
  const [liveAlertBanner, setLiveAlertBanner] = useState<{
    id: string;
    title: string;
    message: string;
    type: string;
  } | null>(null);

  const pollInitRef = useRef(false);
  const prevUnreadRef = useRef(0);
  const prevAssignedRef = useRef(0);
  const prevOilActionCountRef = useRef(0);
  const lastAlertIdRef = useRef('');

  // Oil Change Jobs state
  const [oilJobs, setOilJobs] = useState<Array<Record<string, unknown>>>([]);
  const [oilSubFilter, setOilSubFilter] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [oilProcessingId, setOilProcessingId] = useState<string | null>(null);
  const [completingOilJob, setCompletingOilJob] = useState<Record<string, unknown> | null>(null);
  const [oilCompleteForm, setOilCompleteForm] = useState({
    Actual_Service_KM: '',
    Service_Completion_Date: new Date().toISOString().slice(0, 10),
    Oil_Type: '10W-40 Semi-Synthetic',
    Oil_Quantity: '1.0 L',
    Service_Remarks: '',
  });
  const [oilInvoiceFiles, setOilInvoiceFiles] = useState<
    Array<{
      base64: string;
      fileName: string;
      mimeType: string;
      preview: string;
    }>
  >([]);
  const [viewerDoc, setViewerDoc] = useState<{
    fileId: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [attachingOilId, setAttachingOilId] = useState<string | null>(null);
  const [syncInfo, setSyncInfo] = useState<{
    syncState: string;
    lastSyncedAt?: string;
    lastSyncError?: string;
  }>({ syncState: 'CONNECTED' });

  // Parts Catalogue (Read-Only Official AED Prices) & Job Line-Items
  const [partsCatalogue, setPartsCatalogue] = useState<Array<Record<string, unknown>>>([]);
  const [partsSearch, setPartsSearch] = useState('');
  const [partsBrandFilter, setPartsBrandFilter] = useState('ALL');
  const [selectedJobParts, setSelectedJobParts] = useState<Array<{ Part_ID: string; Quantity: number }>>([]);
  const [pickerPartId, setPickerPartId] = useState('');
  const [pickerPartQty, setPickerPartQty] = useState('1');

  // Job Modal
  const [selectedJob, setSelectedJob] = useState<Record<string, unknown> | null>(null);
  const [jobStatusInput, setJobStatusInput] = useState('IN_PROGRESS');
  const [invoiceForm, setInvoiceForm] = useState({
    Labour: '80',
    OilCost: '45',
    PartsCost: '0',
    Notes: 'Completed standard maintenance and tuning.',
  });
  const [repairPhoto, setRepairPhoto] = useState<{ base64: string; fileName: string; mimeType: string; preview: string } | null>(null);

  // Overtime Modal
  const [showOvertimeModal, setShowOvertimeModal] = useState(false);
  const [otForm, setOtForm] = useState({
    Date: new Date().toISOString().slice(0, 10),
    StartTime: '18:00',
    EndTime: '20:30',
    TotalHours: '2.5',
    Reason: 'Urgent breakdown repair for food delivery peak shift',
  });

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const cleanup = initAudioUnlock();
    return cleanup;
  }, []);

  useEffect(() => {
    if (mechanic) {
      loadAllMechanicData();
    } else {
      pollInitRef.current = false;
    }
  }, [mechanic]);

  const loadAllMechanicData = async () => {
    if (!mechanic || !mechToken) return;
    const currentId = String(mechanic.MechanicID || '');
    const [dashRes, jobsRes, oilRes, attRes, otRes, ntfRes, partsRes] = await Promise.all([
      callFledxApi<Record<string, unknown>>('getMechanicDashboard', { MechanicID: currentId }, 'mechanic'),
      callFledxApi<Array<Record<string, unknown>>>('getMechanicJobs', { MechanicID: currentId }, 'mechanic'),
      callFledxApi<Array<Record<string, unknown>>>('getMechanicOilRequests', {}, 'mechanic'),
      callFledxApi<Array<Record<string, unknown>>>('getMechanicAttendance', { MechanicID: currentId }, 'mechanic'),
      callFledxApi<Array<Record<string, unknown>>>('getMechanicOvertime', { MechanicID: currentId }, 'mechanic'),
      callFledxApi<Array<Record<string, unknown>>>('getMechanicNotifications', { MechanicID: currentId }, 'mechanic'),
      callFledxApi<{ parts?: Array<Record<string, unknown>> }>('getPartsCatalogue', {}, 'mechanic'),
    ]);
    if (partsRes.success && Array.isArray(partsRes.data?.parts)) {
      setPartsCatalogue(partsRes.data.parts);
    }

    if (!dashRes.success && String(dashRes.message || '').includes('UNAUTHORIZED')) {
      handleLogout();
      setErrorMsg(t.sessionExpired);
      return;
    }

    const fetchedOilJobs = oilRes.success && Array.isArray(oilRes.data) ? oilRes.data : [];
    const actionableOilCount = fetchedOilJobs.filter((o) =>
      ['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'SERVICE_IN_PROGRESS', 'RETURNED_FOR_CORRECTION'].includes(
        String(o.Workflow_Status || o.RequestStatus || '').toUpperCase()
      )
    ).length;

    if (dashRes.success && dashRes.data) {
      setDashboardStats(dashRes.data);
      const newUnread = Number(dashRes.data.unreadNotifications || 0);
      const newAssigned = Number(dashRes.data.assigned || 0);
      const latest = dashRes.data.latestNotification as Record<string, unknown> | null | undefined;
      const latestId = latest ? String(latest.NotificationID || '') : '';

      if (pollInitRef.current) {
        const hasNewNotif = newUnread > prevUnreadRef.current || (latestId && latestId !== lastAlertIdRef.current);
        const hasNewJob = newAssigned > prevAssignedRef.current;
        const hasNewOil = actionableOilCount > prevOilActionCountRef.current;

        if (hasNewNotif && latest) {
          const nType = String(latest.NotificationType || '');
          const isUrgent = nType.includes('URGENT');
          playNotificationRingtone(isUrgent ? 'urgent' : undefined);
          setLiveAlertBanner({
            id: latestId,
            title: String(latest.Title || t.workshopAlertDefault),
            message: String(latest.Message || ''),
            type: nType,
          });
        } else if (hasNewOil) {
          playNotificationRingtone();
          setLiveAlertBanner({
            id: `OIL-${Date.now()}`,
            title: t.oilReadyAlertTitle,
            message: t.oilReadyAlertMsg,
            type: 'OIL_JOB_READY',
          });
        } else if (hasNewJob) {
          playNotificationRingtone();
          setLiveAlertBanner({
            id: `JOB-${Date.now()}`,
            title: t.newJobAlertTitle,
            message: t.newJobAlertMsg,
            type: 'MECHANIC_JOB_ASSIGNED',
          });
        }
      } else {
        pollInitRef.current = true;
      }

      prevUnreadRef.current = newUnread;
      prevAssignedRef.current = newAssigned;
      prevOilActionCountRef.current = actionableOilCount;
      if (latestId) lastAlertIdRef.current = latestId;
      setUnreadCount(newUnread);
    }
    if (jobsRes.success && Array.isArray(jobsRes.data)) setJobs(jobsRes.data);
    if (oilRes.success && Array.isArray(oilRes.data)) setOilJobs(oilRes.data);
    if (attRes.success && Array.isArray(attRes.data)) setAttendanceLogs(attRes.data);
    if (otRes.success && Array.isArray(otRes.data)) setOvertimeLogs(otRes.data);
    if (ntfRes.success && Array.isArray(ntfRes.data)) setNotifications(ntfRes.data);
    try {
      const siRes = await fetch('/api/google/public-sync-info');
      const siJson = await siRes.json();
      if (siJson?.success && siJson.data) {
        setSyncInfo({
          syncState: String(siJson.data.syncState || 'CONNECTED'),
          lastSyncedAt: String(siJson.data.lastSyncedAt || ''),
          lastSyncError: String(siJson.data.lastSyncError || ''),
        });
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    const res = await callFledxApi<{ mechanic: Record<string, unknown>; token?: string }>('loginMechanic', {
      MechanicID: mechId,
      PIN: pin,
    });
    setLoading(false);
    if (res.success && res.data?.mechanic && res.data?.token) {
      setMechanic(res.data.mechanic);
      const token = res.data.token;
      setMechToken(token);
      setMechanicToken(token);
      localStorage.setItem('fledx_mech_profile', JSON.stringify(res.data.mechanic));
      showToast(true, t.loginSuccess);
    } else {
      setErrorMsg(res.message || t.loginError);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    const res = await callFledxApi('registerMechanic', regForm);
    setLoading(false);
    if (res.success) {
      showToast(true, res.message || t.registerSuccess);
      setAuthScreen('login');
      setMechId(regForm.MechanicID);
    } else {
      setErrorMsg(res.message || t.registerError);
    }
  };

  const handleLogout = () => {
    setMechanic(null);
    setMechToken('');
    setMechanicToken('');
    localStorage.removeItem('fledx_mech_profile');
  };

  const handleCheckIn = async () => {
    if (!mechanic) return;
    const res = await callFledxApi('mechanicCheckIn', {
      MechanicID: mechanic.MechanicID,
      MechanicName: mechanic.FullName,
    }, 'mechanic');
    if (res.success) {
      showToast(true, t.clockInSuccess);
      loadAllMechanicData();
    } else {
      showToast(false, res.message);
    }
  };

  const handleCheckOut = async () => {
    if (!mechanic) return;
    const res = await callFledxApi('mechanicCheckOut', {
      MechanicID: mechanic.MechanicID,
    }, 'mechanic');
    if (res.success) {
      showToast(true, t.clockOutSuccess);
      loadAllMechanicData();
    } else {
      showToast(false, res.message);
    }
  };

  const handleBreakToggle = async () => {
    if (!mechanic) return;
    const res = await callFledxApi('mechanicBreakToggle', {
      MechanicID: mechanic.MechanicID,
    }, 'mechanic');
    if (res.success) {
      showToast(true, t.breakUpdated);
      loadAllMechanicData();
    } else {
      showToast(false, res.message);
    }
  };

  const handleOvertimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mechanic) return;
    const res = await callFledxApi('mechanicRequestOvertime', {
      MechanicID: mechanic.MechanicID,
      MechanicName: mechanic.FullName,
      Date: otForm.Date,
      StartTime: otForm.StartTime,
      EndTime: otForm.EndTime,
      TotalHours: Number(otForm.TotalHours || 0),
      Reason: otForm.Reason,
    }, 'mechanic');
    if (res.success) {
      showToast(true, t.overtimeSubmitted);
      setShowOvertimeModal(false);
      loadAllMechanicData();
    } else {
      showToast(false, res.message);
    }
  };

  const mechPolling = useActivePolling(loadAllMechanicData, Boolean(mechanic));

  const computedSelectedPartsCost = selectedJobParts.reduce((sum, item) => {
    const part = partsCatalogue.find((p) => String(p.Part_ID) === item.Part_ID);
    const price = Number(part?.Unit_Price_AED || 0);
    return sum + Math.round(price * item.Quantity * 100) / 100;
  }, 0);

  const openJobModal = (job: Record<string, unknown>) => {
    setSelectedJob(job);
    setJobStatusInput(String(job.Status || 'IN_PROGRESS'));
    let parsedParts: Array<{ Part_ID: string; Quantity: number }> = [];
    try {
      const raw = job.PartsSnapshotJson ? JSON.parse(String(job.PartsSnapshotJson)) : [];
      if (Array.isArray(raw)) {
        parsedParts = raw
          .filter((x: Record<string, unknown>) => x && x.Part_ID)
          .map((x: Record<string, unknown>) => ({
            Part_ID: String(x.Part_ID),
            Quantity: Math.max(1, Number(x.Quantity || 1)),
          }));
      }
    } catch {
      parsedParts = [];
    }
    setSelectedJobParts(parsedParts);
    setPickerPartId('');
    setPickerPartQty('1');
    setInvoiceForm({
      Labour: String(job.LaborCost ?? '80'),
      OilCost: String(job.OilCost ?? '45'),
      PartsCost: String(job.PartsCost ?? '0'),
      Notes: String(job.RepairNotes || job.InvoiceNotes || 'Completed maintenance.'),
    });
  };

  const handleSaveJob = async () => {
    if (!selectedJob) return;
    const effectivePartsCost =
      selectedJobParts.length > 0 ? computedSelectedPartsCost : Number(invoiceForm.PartsCost || 0);
    const res = await callFledxApi('mechanicUpdateJob', {
      JobID: selectedJob.JobID,
      Status: jobStatusInput,
      RepairNotes: invoiceForm.Notes,
      LaborCost: Number(invoiceForm.Labour || 0),
      PartsCost: effectivePartsCost,
      partsUsage: selectedJobParts,
      OilCost: Number(invoiceForm.OilCost || 0),
      PhotoFileIDs: repairPhoto ? repairPhoto.fileName : selectedJob.PhotoFileIDs || '',
    }, 'mechanic');
    if (res.success) {
      showToast(true, t.jobUpdatedToast);
      setSelectedJob(null);
      loadAllMechanicData();
    } else {
      showToast(false, res.message);
    }
  };

  const handleAcceptOilJob = async (reqId: string) => {
    if (oilProcessingId) return;
    setOilProcessingId(reqId);
    try {
      const res = await callFledxApi('mechanicAcceptOilJob', { Request_ID: reqId }, 'mechanic');
      showToast(res.success, res.message);
      if (res.success) await loadAllMechanicData();
    } finally {
      setOilProcessingId(null);
    }
  };

  const handleStartOilService = async (reqId: string) => {
    if (oilProcessingId) return;
    setOilProcessingId(reqId);
    try {
      const res = await callFledxApi('mechanicStartOilService', { Request_ID: reqId }, 'mechanic');
      showToast(res.success, res.message);
      if (res.success) await loadAllMechanicData();
    } finally {
      setOilProcessingId(null);
    }
  };

  const openCompleteOilModal = (oilJob: Record<string, unknown>) => {
    setCompletingOilJob(oilJob);
    setOilCompleteForm({
      Actual_Service_KM: String(
        oilJob.Actual_Service_KM || oilJob.Submitted_Current_KM || oilJob.SubmittedKM || ''
      ),
      Service_Completion_Date: String(
        oilJob.Service_Completion_Date || new Date().toISOString().slice(0, 10)
      ).slice(0, 10),
      Oil_Type: String(oilJob.Oil_Type || '10W-40 Semi-Synthetic'),
      Oil_Quantity: String(oilJob.Oil_Quantity || '1.0 L'),
      Service_Remarks: String(oilJob.Service_Remarks || ''),
    });
    setOilInvoiceFiles([]);
  };

  const handleCompleteOilSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingOilJob || oilProcessingId) return;
    const reqId = String(completingOilJob.Request_ID || completingOilJob.RequestID || '');
    const existingFileId = String(
      completingOilJob.Invoice_Drive_File_ID || completingOilJob.InvoiceDriveFileID || ''
    );
    const existingAttachedCount = Array.isArray(completingOilJob.AttachedFiles)
      ? completingOilJob.AttachedFiles.length
      : 0;
    if (oilInvoiceFiles.length === 0 && !existingFileId && existingAttachedCount === 0) {
      showToast(false, t.oilInvoiceRequired);
      return;
    }

    const firstFile = oilInvoiceFiles[0];
    setOilProcessingId(reqId);
    try {
      const res = await callFledxApi(
        'mechanicCompleteOilService',
        {
          Request_ID: reqId,
          Actual_Service_KM: Number(oilCompleteForm.Actual_Service_KM),
          Service_Completion_Date: oilCompleteForm.Service_Completion_Date,
          Oil_Type: oilCompleteForm.Oil_Type,
          Oil_Quantity: oilCompleteForm.Oil_Quantity,
          Service_Remarks: oilCompleteForm.Service_Remarks,
          ...(firstFile
            ? {
                InvoiceBase64: firstFile.base64,
                InvoiceMimeType: firstFile.mimeType,
                InvoiceFileName: firstFile.fileName,
              }
            : {}),
          ...(oilInvoiceFiles.length > 0
            ? {
                AttachedFiles: oilInvoiceFiles.map((f) => ({
                  Base64Data: f.base64,
                  MimeType: f.mimeType,
                  FileName: f.fileName,
                  FileType: 'OIL_INVOICE',
                })),
              }
            : {}),
        },
        'mechanic'
      );
      showToast(res.success, res.message);
      if (res.success) {
        setCompletingOilJob(null);
        setOilInvoiceFiles([]);
        await loadAllMechanicData();
      }
    } finally {
      setOilProcessingId(null);
    }
  };

  if (!mechanic) {
    return (
      <div className="min-h-screen bg-[#102139] flex items-center justify-center p-3 sm:p-4">
        <div className="w-full max-w-md bg-white rounded-3xl p-5 sm:p-8 shadow-2xl space-y-5 sm:space-y-6">
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
            {MECHANIC_LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => changeLang(opt.id)}
                className={`h-8 px-2 rounded-lg text-[11px] font-bold transition-colors ${
                  lang === opt.id ? 'bg-[#102139] text-white shadow-2xs' : 'text-slate-600 hover:text-[#102139]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="text-center space-y-2">
            <img src="/icons/mechanic-192.png" alt="FLEDX Mechanic" className="w-16 h-16 rounded-2xl mx-auto shadow-sm border border-slate-200" />
            <h1 className="font-display text-2xl font-bold text-[#102139]">{t.appTitle}</h1>
            <p className="text-xs text-slate-500">{t.appSubtitle}</p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
              {errorMsg}
            </div>
          )}

          {authScreen === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.mechId}</label>
                <input
                  type="text"
                  required
                  value={mechId}
                  onChange={(e) => setMechId(e.target.value)}
                  placeholder="e.g. MECH-101"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.pinCode}</label>
                <input
                  type="password"
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-[#102139] text-white font-bold text-sm hover:bg-[#193256] transition-colors"
              >
                {loading ? t.authenticating : t.signInBtn}
              </button>
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setAuthScreen('register')}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  {t.newMechRegister}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.fullName}</label>
                <input
                  type="text"
                  required
                  value={regForm.FullName}
                  onChange={(e) => setRegForm({ ...regForm, FullName: e.target.value })}
                  placeholder="e.g. Rashid Ali"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.mechId}</label>
                <input
                  type="text"
                  required
                  value={regForm.MechanicID}
                  onChange={(e) => setRegForm({ ...regForm, MechanicID: e.target.value })}
                  placeholder="e.g. MECH-102"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.mobileNumber}</label>
                <input
                  type="tel"
                  required
                  value={regForm.Mobile}
                  onChange={(e) => setRegForm({ ...regForm, Mobile: e.target.value })}
                  placeholder="+97150..."
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.createPin}</label>
                <input
                  type="password"
                  required
                  value={regForm.PIN}
                  onChange={(e) => setRegForm({ ...regForm, PIN: e.target.value })}
                  placeholder="••••"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm hover:bg-[#14b29b]"
              >
                {loading ? t.submitting : t.registerBtn}
              </button>
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setAuthScreen('login')}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  {t.alreadyRegistered}
                </button>
              </div>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100">
            <PWAInstallButton appId="mechanic" appName={t.appTitle} label={t.installAppBtn} />
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const todayAtt = (dashboardStats?.todayAttendance as Record<string, unknown> | null) || null;
  const activeOilJobs = oilJobs.filter((o) =>
    ['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'SERVICE_IN_PROGRESS', 'RETURNED_FOR_CORRECTION'].includes(
      String(o.Workflow_Status || o.RequestStatus || '').toUpperCase()
    )
  );
  const historyOilJobs = oilJobs.filter((o) =>
    ['COMPLETED_PENDING_ADMIN_VERIFICATION', 'COMPLETED'].includes(
      String(o.Workflow_Status || o.RequestStatus || '').toUpperCase()
    )
  );

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#102139] flex flex-col">
      {toast && (
        <div className="fixed top-5 right-5 z-50 bg-[#102139] text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-[#16C5AC]" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <header className="bg-[#102139] text-white px-3 sm:px-6 py-2.5 min-h-14 flex items-center justify-between gap-2 shadow-md">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <img src="/icons/mechanic-192.png" alt="Mechanic" className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-white/20 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-sm sm:text-base truncate">{t.appTitle}</h1>
            <p className="text-[11px] text-[#16C5AC] truncate">{t.workshop}: {String(mechanic.Workshop || 'Main Abu Dhabi')}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div className="relative flex items-center bg-white/10 hover:bg-white/20 rounded-xl px-2 py-1.5">
            <Globe className="w-3.5 h-3.5 text-[#16C5AC] mr-1 shrink-0" />
            <select
              aria-label={t.languageLabel}
              value={lang}
              onChange={(e) => changeLang(e.target.value as MechanicLang)}
              className="bg-transparent text-white text-[11px] font-bold focus:outline-none cursor-pointer pr-1"
            >
              {MECHANIC_LANG_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="text-[#102139] bg-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => mechPolling.refreshNow()}
            disabled={mechPolling.isRefreshing}
            className={`px-2.5 py-1.5 rounded-xl text-white text-[11px] font-mono-num flex items-center gap-1.5 ${
              syncInfo.lastSyncError ? 'bg-red-500/25 border border-red-400/40' : 'bg-white/10 hover:bg-white/20'
            }`}
            title={
              syncInfo.lastSyncError
                ? `Sync error: ${syncInfo.lastSyncError}`
                : mechPolling.lastRefreshAt
                ? `Synced ${mechPolling.lastRefreshAt} (${mechPolling.intervalSeconds}s auto-sync)`
                : t.syncNow
            }
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                syncInfo.lastSyncError ? 'text-red-300' : 'text-[#16C5AC]'
              } ${mechPolling.isRefreshing ? 'animate-spin' : ''}`}
            />
            <span className="hidden lg:inline">
              {mechPolling.isRefreshing
                ? t.syncing
                : syncInfo.lastSyncError
                ? 'Error'
                : syncInfo.syncState === 'SYNCING'
                ? t.syncing
                : mechPolling.lastRefreshAt
                ? `Synced ${mechPolling.lastRefreshAt}`
                : 'Connected'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              setRingtoneEnabled(next);
              if (next) playNotificationRingtone(ringStyle, true);
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
            title={soundEnabled ? t.ringtoneOn : t.ringtoneMuted}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-[#16C5AC]" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className="relative p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
            title={t.alertsTooltip}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#16C5AC] text-[#102139] font-mono-num text-[10px] font-bold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>
          <div className="text-right hidden md:block">
            <div className="text-xs font-bold">{String(mechanic.FullName)}</div>
            <div className="text-[10px] text-slate-300 font-mono-num">{String(mechanic.MechanicID)}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white"
            title={t.logout}
          >
            <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </header>

      {/* Live Incoming Alert Banner */}
      {liveAlertBanner && (
        <div
          className={`px-3 sm:px-6 py-3 text-white flex items-center justify-between gap-3 shadow-md ${
            liveAlertBanner.type.includes('URGENT')
              ? 'bg-red-600'
              : liveAlertBanner.type.includes('WARNING')
              ? 'bg-amber-600'
              : 'bg-[#102139] border-b border-[#16C5AC]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Bell className="w-5 h-5 shrink-0 animate-bounce text-[#16C5AC]" />
            <div className="min-w-0">
              <div className="text-xs font-bold">{liveAlertBanner.title}</div>
              <p className="text-xs opacity-90 truncate">{liveAlertBanner.message}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTab(
                  liveAlertBanner.type.includes('OIL')
                    ? 'oil'
                    : liveAlertBanner.type === 'MECHANIC_JOB_ASSIGNED'
                    ? 'jobs'
                    : 'notifications'
                );
                setLiveAlertBanner(null);
              }}
              className="px-3 py-1 rounded-lg bg-white/20 text-xs font-bold hover:bg-white/30"
            >
              {t.openBtn}
            </button>
            <button
              type="button"
              onClick={() => setLiveAlertBanner(null)}
              className="p-1 rounded-lg hover:bg-white/20"
              aria-label="Close alert banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-3 sm:p-6 space-y-5 sm:space-y-6">
        <div className="flex gap-2 border-b border-slate-200 pb-3 overflow-x-auto">
          {[
            { id: 'dashboard', label: t.tabDashboard, icon: Wrench },
            { id: 'oil', label: `${t.tabOil} (${activeOilJobs.length})`, icon: Droplets },
            { id: 'jobs', label: `${t.tabJobs} (${jobs.length})`, icon: Bike },
            { id: 'parts', label: `${t.tabParts} (${partsCatalogue.length})`, icon: Package },
            { id: 'attendance', label: t.tabAttendance, icon: Clock },
            { id: 'notifications', label: `${t.tabNotifications} (${unreadCount})`, icon: Bell },
            { id: 'profile', label: t.tabProfile, icon: User },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as MechTab)}
              className={`px-3.5 sm:px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id ? 'bg-[#102139] text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <item.icon className="w-4 h-4 text-[#16C5AC]" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-5 sm:space-y-6">
            {/* Quick Shift Bar */}
            <div className="bg-gradient-to-r from-[#102139] to-[#1d3557] rounded-3xl p-4 sm:p-6 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="text-xs text-[#16C5AC] font-bold uppercase tracking-wider">{t.shiftDutyStatus}</span>
                <h2 className="font-display text-lg sm:text-xl font-bold mt-1">
                  {todayAtt ? `${t.statusPrefix}: ${String(todayAtt.Status)} (${t.checkedInPrefix}: ${String(todayAtt.CheckInTime || '08:00')})` : t.notCheckedInToday}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  {todayAtt?.CheckOutTime ? `${t.completedDuty}: ${todayAtt.DutyHours} ${t.hoursUnit}` : t.clockShiftDesc}
                </p>
              </div>
              <div className="w-full sm:w-auto flex items-center gap-2 flex-wrap">
                {!todayAtt ? (
                  <button
                    type="button"
                    onClick={handleCheckIn}
                    className="px-4 sm:px-5 py-2.5 min-h-10 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-xs shadow hover:bg-[#14b29b]"
                  >
                    {t.checkInStartDuty}
                  </button>
                ) : !todayAtt.CheckOutTime ? (
                  <>
                    <button
                      type="button"
                      onClick={handleBreakToggle}
                      className="px-4 py-2.5 min-h-10 rounded-xl bg-amber-500 text-white font-bold text-xs shadow hover:bg-amber-600"
                    >
                      {todayAtt.Status === 'ON_BREAK' ? t.endBreak : t.startBreak}
                    </button>
                    <button
                      type="button"
                      onClick={handleCheckOut}
                      className="px-4 py-2.5 min-h-10 rounded-xl bg-red-600 text-white font-bold text-xs shadow hover:bg-red-700"
                    >
                      {t.checkOutEndDuty}
                    </button>
                  </>
                ) : (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-600/30 text-emerald-300 text-xs font-bold">
                    {t.dutyCompletedToday}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowOvertimeModal(true)}
                  className="px-4 py-2.5 min-h-10 rounded-xl bg-white/10 text-white font-bold text-xs border border-white/20 hover:bg-white/20"
                >
                  {t.requestOvertimeBtn}
                </button>
              </div>
            </div>

            {/* 4 Stat KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              {[
                { label: t.kpiOilReady, val: activeOilJobs.length, color: 'text-teal-600' },
                { label: t.kpiAssignedJobs, val: jobs.length, color: 'text-indigo-600' },
                { label: t.kpiInProgress, val: jobs.filter((j) => j.Status === 'IN_PROGRESS' || j.Status === 'ASSIGNED').length, color: 'text-amber-600' },
                { label: t.kpiOvertimeHours, val: `${dashboardStats?.totalOvertimeHours || 0}h`, color: 'text-emerald-600' },
              ].map((s) => (
                <div key={s.label} className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 shadow-xs min-w-0">
                  <div className="text-xs text-slate-500 truncate">{s.label}</div>
                  <div className={`font-mono-num text-2xl sm:text-3xl font-extrabold ${s.color} mt-1`}>{s.val}</div>
                </div>
              ))}
            </div>

            {/* Approved Oil Change Queue Summary */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-base text-[#102139]">{t.oilQueueTitle}</h2>
                  <p className="text-xs text-slate-500">{t.oilQueueDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('oil')}
                  className="text-xs font-bold text-[#0F766E] hover:underline"
                >
                  {t.openOilDashboard} ({activeOilJobs.length}) →
                </button>
              </div>
              {activeOilJobs.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">
                  {t.noOilWaiting}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeOilJobs.slice(0, 4).map((o) => {
                    const reqId = String(o.Request_ID || o.RequestID || '');
                    const wf = String(o.Workflow_Status || o.RequestStatus || '');
                    return (
                      <div key={reqId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-[#102139]">
                            {String(o.BikeBrand || 'Bike')} {String(o.BikeModel || '')} ·{' '}
                            <span className="font-mono-num text-[#0F766E]">{String(o.BikeRegistration || o.Registration_Number || '')}</span>
                          </div>
                          <div className="text-xs text-slate-500 font-mono-num">
                            {reqId} · {t.riderLabel}: {String(o.RiderFullName || o.Rider_Name)} ({String(o.Rider_ID || o.RiderID)}) · {t.submittedLabel}:{' '}
                            {Number(o.Submitted_Current_KM || 0).toLocaleString()} KM
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] px-2.5 py-1 rounded-full font-mono-num font-bold bg-teal-50 text-teal-800">
                            {wf}
                          </span>
                          <button
                            type="button"
                            onClick={() => setTab('oil')}
                            className="px-3 py-1.5 bg-[#102139] text-white text-xs font-bold rounded-lg"
                          >
                            {t.manageBtn}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Assigned Jobs List */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display font-bold text-base text-[#102139]">{t.activeRepairQueueTitle}</h2>
                <button
                  type="button"
                  onClick={() => setTab('jobs')}
                  className="text-xs font-bold text-[#0F766E] hover:underline"
                >
                  {t.viewAllJobs} →
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {jobs.length === 0 ? (
                  <div className="py-8 text-center text-slate-400 text-sm">{t.noJobsAssigned}</div>
                ) : (
                  jobs.slice(0, 5).map((job) => (
                    <div key={String(job.JobID)} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#102139] break-words">
                          {t.plateLabel}: <span className="font-mono-num">{String(job.RegistrationNumber)}</span> · {String(job.IssueSummary || t.generalRepair)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-num">
                          {t.jobIdLabel}: {String(job.JobID)} · {t.bikeIdLabel}: {String(job.BikeID)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                          job.Status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {String(job.Status)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openJobModal(job)}
                          className="px-3 py-1.5 bg-[#102139] text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                        >
                          {t.workInvoiceBtn}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 1B: OIL CHANGE MECHANIC DASHBOARD */}
        {tab === 'oil' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#102139]">{t.oilDashTitle}</h2>
                <p className="text-xs text-slate-500">
                  {t.oilDashDesc}
                </p>
              </div>
              <div className="flex gap-1 bg-white p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setOilSubFilter('ACTIVE')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                    oilSubFilter === 'ACTIVE' ? 'bg-[#102139] text-white' : 'text-slate-600'
                  }`}
                >
                  {t.oilActiveFilter} ({activeOilJobs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOilSubFilter('HISTORY')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                    oilSubFilter === 'HISTORY' ? 'bg-[#102139] text-white' : 'text-slate-600'
                  }`}
                >
                  {t.oilHistoryFilter} ({historyOilJobs.length})
                </button>
              </div>
            </div>

            {((oilSubFilter === 'ACTIVE' ? activeOilJobs : historyOilJobs).length === 0) ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                {oilSubFilter === 'ACTIVE' ? t.noOilWaiting : t.noCompletedOil}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(oilSubFilter === 'ACTIVE' ? activeOilJobs : historyOilJobs).map((o) => {
                  const reqId = String(o.Request_ID || o.RequestID || '');
                  const wf = String(o.Workflow_Status || o.RequestStatus || '').toUpperCase();
                  const submittedKm = Number(o.Submitted_Current_KM ?? o.SubmittedKM ?? 0);
                  const lastApprovedKm = Number(o.Last_Approved_Service_KM ?? o.PreviousServiceKM ?? 0);
                  const diffKm = Number(o.KM_Difference ?? o.DrivenKM ?? Math.max(0, submittedKm - lastApprovedKm));
                  const invoiceFileId = String(o.Invoice_Drive_File_ID || o.InvoiceDriveFileID || '');
                  const isBusy = oilProcessingId === reqId;

                  const badgeCls =
                    wf === 'COMPLETED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : wf === 'RETURNED_FOR_CORRECTION'
                      ? 'bg-red-100 text-red-800'
                      : wf === 'COMPLETED_PENDING_ADMIN_VERIFICATION'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-teal-100 text-teal-900';

                  return (
                    <div key={reqId} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono-num text-xs font-bold text-[#102139]">{reqId}</span>
                          <div className="font-mono-num text-[11px] text-slate-400">
                            {t.adminApprovedLabel}: {String(o.Admin_Approval_Date || o.ApprovalDate || '-')}
                          </div>
                        </div>
                        <span className={`font-mono-num text-[11px] px-2.5 py-1 rounded-full font-bold ${badgeCls}`}>
                          {wf}
                        </span>
                      </div>

                      {wf === 'RETURNED_FOR_CORRECTION' && Boolean(o.Final_Rejection_Reason) && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-0.5">
                          <div className="font-bold">{t.returnedCorrectionTitle}</div>
                          <div>{String(o.Final_Rejection_Reason)}</div>
                        </div>
                      )}

                      {/* Rider & Bike Details */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">{t.riderDetailsTitle}</div>
                          <div className="font-bold text-[#102139]">{String(o.RiderFullName || o.Rider_Name || o.Rider_ID)}</div>
                          <div className="font-mono-num text-slate-600">{String(o.Rider_ID || o.RiderID)} · {String(o.RiderMobile || '-')}</div>
                          <div className="text-slate-500">{String(o.RiderProject || '-')} · {String(o.RiderLocation || '-')}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">{t.bikeDetailsTitle}</div>
                          <div className="font-bold text-[#102139]">
                            {String(o.BikeBrand || 'Bike')} {String(o.BikeModel || '')}
                          </div>
                          <div className="font-mono-num font-bold text-[#0F766E]">
                            {String(o.BikeRegistration || o.Registration_Number || '')}
                          </div>
                          <div className="font-mono-num text-slate-500">{t.bikeIdLabel}: {String(o.Bike_ID || o.BikeID)}</div>
                        </div>
                      </div>

                      {/* KM Details */}
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="p-2 rounded-xl border border-slate-200">
                          <div className="text-[10px] text-slate-500">{t.submittedKm}</div>
                          <div className="font-mono-num font-bold text-[#102139]">{submittedKm.toLocaleString()}</div>
                        </div>
                        <div className="p-2 rounded-xl border border-slate-200">
                          <div className="text-[10px] text-slate-500">{t.lastApproved}</div>
                          <div className="font-mono-num font-bold text-[#102139]">{lastApprovedKm.toLocaleString()}</div>
                        </div>
                        <div className="p-2 rounded-xl border border-slate-200">
                          <div className="text-[10px] text-slate-500">{t.kmDifference}</div>
                          <div className="font-mono-num font-bold text-[#0F766E]">+{diffKm.toLocaleString()}</div>
                        </div>
                      </div>

                      {/* Completion Details if submitted */}
                      {Boolean(o.Actual_Service_KM) && (
                        <div className="text-xs text-slate-600 bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 space-y-1">
                          <div className="flex flex-wrap justify-between gap-1">
                            <span>{t.actualServiceKmLabel}</span>
                            <strong className="font-mono-num text-[#102139]">{Number(o.Actual_Service_KM).toLocaleString()} KM</strong>
                          </div>
                          <div className="flex flex-wrap justify-between gap-1">
                            <span>{t.oilTypeQtyLabel}</span>
                            <strong className="text-[#102139]">
                              {String(o.Oil_Type || '-')} {o.Oil_Quantity ? `· ${String(o.Oil_Quantity)}` : ''}
                            </strong>
                          </div>
                          <div className="flex flex-wrap justify-between gap-1">
                            <span>{t.completionDateLabel}</span>
                            <strong className="font-mono-num text-[#102139]">{String(o.Service_Completion_Date || '-')}</strong>
                          </div>
                          {Boolean(o.Service_Remarks) && (
                            <div className="text-[11px] text-slate-600">{t.remarksLabel} {String(o.Service_Remarks)}</div>
                          )}
                        </div>
                      )}

                      {/* Mechanic Actions */}
                      <div className="pt-1 flex flex-wrap gap-2">
                        {wf === 'APPROVED_WAITING_MECHANIC' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAcceptOilJob(reqId)}
                            className="flex-1 min-h-11 px-4 rounded-xl bg-[#102139] text-white text-xs font-bold hover:bg-[#193256] disabled:opacity-50"
                          >
                            {isBusy ? t.accepting : t.acceptJob}
                          </button>
                        )}
                        {wf === 'MECHANIC_ACCEPTED' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStartOilService(reqId)}
                            className="flex-1 min-h-11 px-4 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold hover:bg-[#13b099] disabled:opacity-50"
                          >
                            {isBusy ? t.starting : t.startService}
                          </button>
                        )}
                        {(wf === 'SERVICE_IN_PROGRESS' || wf === 'RETURNED_FOR_CORRECTION') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openCompleteOilModal(o)}
                            className="flex-1 min-h-11 px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {wf === 'RETURNED_FOR_CORRECTION' ? t.updateCompleteService : t.completeService}
                          </button>
                        )}
                        {(() => {
                          const rawAttached = Array.isArray(o.AttachedFiles)
                            ? (o.AttachedFiles as Array<Record<string, unknown>>)
                            : [];
                          const filesList =
                            rawAttached.length > 0
                              ? rawAttached
                              : invoiceFileId
                              ? [{ File_ID: invoiceFileId, FILE_NAME: t.receiptBtn }]
                              : [];
                          return (
                            <>
                              {filesList.map((att, idx) => {
                                const fid = String(att.File_ID || '');
                                const fname = String(att.FILE_NAME || att.File_Name || `${t.receiptBtn} #${idx + 1}`);
                                return (
                                  <button
                                    key={fid || idx}
                                    type="button"
                                    onClick={() =>
                                      setViewerDoc({
                                        fileId: fid,
                                        title: fname,
                                        subtitle: `${reqId} · ${String(o.BikeRegistration || o.Bike_ID || '')}`,
                                      })
                                    }
                                    className="min-h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#102139] text-xs font-bold flex items-center justify-center gap-1.5"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-[#16C5AC] shrink-0" />
                                    <span className="truncate max-w-[140px]">{fname}</span>
                                  </button>
                                );
                              })}
                              <label className="min-h-11 px-3.5 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-[#102139] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                                <Paperclip className="w-3.5 h-3.5 text-[#16C5AC] shrink-0" />
                                <span>{attachingOilId === reqId ? 'Uploading...' : '+ Photo / PDF'}</span>
                                <input
                                  type="file"
                                  multiple
                                  accept="image/*,application/pdf"
                                  disabled={attachingOilId === reqId}
                                  className="hidden"
                                  onChange={async (e) => {
                                    const files = Array.from(e.target.files || []);
                                    e.target.value = '';
                                    if (files.length === 0) return;
                                    setAttachingOilId(reqId);
                                    try {
                                      const encoded = await Promise.all(
                                        files.map(async (f) => {
                                          const enc = await fileToBase64(f);
                                          return {
                                            Base64Data: enc.base64,
                                            MimeType: enc.mimeType,
                                            FileName: enc.fileName,
                                            FileType: 'OIL_INVOICE',
                                          };
                                        })
                                      );
                                      const res = await callFledxApi(
                                        'attachOilChangeFiles',
                                        { Request_ID: reqId, Files: encoded },
                                        'mechanic'
                                      );
                                      showToast(res.success, res.message);
                                      if (res.success) await loadAllMechanicData();
                                    } finally {
                                      setAttachingOilId(null);
                                    }
                                  }}
                                />
                              </label>
                            </>
                          );
                        })()}
                      </div>
                      {wf === 'COMPLETED_PENDING_ADMIN_VERIFICATION' && (
                        <p className="text-[11px] font-semibold text-amber-700">
                          {t.waitingAdminVerification}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: JOBS */}
        {tab === 'jobs' && (
          <div className="space-y-4">
            <h2 className="font-display font-bold text-xl text-[#102139]">{t.repairJobsTitle}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {jobs.map((job) => (
                <div key={String(job.JobID)} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-xs font-bold text-[#0F766E]">{String(job.JobID)}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                      job.Status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {String(job.Status)}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-[#102139]">{String(job.IssueSummary || t.bikeMaintenanceDefault)}</h3>
                    <p className="text-xs text-slate-600 mt-1">{String(job.AdminInstructions || t.followProtocolDefault)}</p>
                  </div>
                  <div className="text-xs text-slate-500 font-mono-num pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                    <div><strong>{t.bikeIdLabel}:</strong> {String(job.BikeID)}</div>
                    <div><strong>{t.plateLabel}:</strong> {String(job.RegistrationNumber)}</div>
                    <div><strong>{t.brandLabel}:</strong> {String(job.BikeBrand || '-')}</div>
                    <div><strong>{t.assignedDateLabel}:</strong> {String(job.AssignedDate || t.todayLabel)}</div>
                    <div className="col-span-2"><strong>{t.totalInvoiceLabel}:</strong> {job.TotalInvoice ? `${job.TotalInvoice} AED` : t.pendingLabel}</div>
                  </div>
                  {job.RepairNotes ? (
                    <div className="p-2.5 rounded-xl bg-slate-50 text-xs text-slate-600 border border-slate-200">
                      <strong>{t.mechanicNotesLabel}:</strong> {String(job.RepairNotes)}
                    </div>
                  ) : null}
                  <div className="pt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openJobModal(job)}
                      className="flex-1 py-2 bg-[#102139] text-white text-xs font-bold rounded-xl hover:bg-[#193256] text-center"
                    >
                      {t.updateJobInvoiceBtn}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2B: OFFICIAL PARTS CATALOGUE (READ-ONLY AED PRICES) */}
        {tab === 'parts' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#102139]">{t.partsTitle}</h2>
                <p className="text-xs text-slate-500">
                  {t.partsDesc}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                <select
                  value={partsBrandFilter}
                  onChange={(e) => setPartsBrandFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                >
                  <option value="ALL">{t.allBikeBrands} ({partsCatalogue.length})</option>
                  {Array.from(
                    new Map(
                      partsCatalogue
                        .map((p) => getPartBikeBrand(p))
                        .map((b) => [normalizeBikeBrandKey(b), formatCanonicalBikeBrand(b)])
                    ).values()
                  ).map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={partsSearch}
                    onChange={(e) => setPartsSearch(e.target.value)}
                    placeholder={t.searchPartsPlaceholder}
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">{t.colPartCode}</th>
                    <th className="px-4 py-3">{t.colPartName}</th>
                    <th className="px-4 py-3">{t.colCategory}</th>
                    <th className="px-4 py-3">{t.colBikeBrand}</th>
                    <th className="px-4 py-3 text-right">{t.colOfficialPrice}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {partsCatalogue
                    .filter((p) => {
                      if (
                        partsBrandFilter !== 'ALL' &&
                        normalizeBikeBrandKey(getPartBikeBrand(p)) !== normalizeBikeBrandKey(partsBrandFilter)
                      ) {
                        return false;
                      }
                      const q = partsSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        String(p.Part_Code || '').toLowerCase().includes(q) ||
                        String(p.Part_Name || '').toLowerCase().includes(q) ||
                        String(p.Category || '').toLowerCase().includes(q) ||
                        getPartBikeBrand(p).toLowerCase().includes(q)
                      );
                    })
                    .map((p) => (
                      <tr key={String(p.Part_ID)} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono-num font-bold text-[#102139]">{String(p.Part_Code || p.Part_ID)}</td>
                        <td className="px-4 py-3 font-semibold text-[#102139]">{String(p.Part_Name || '')}</td>
                        <td className="px-4 py-3 text-slate-600">{String(p.Category || 'General')}</td>
                        <td className="px-4 py-3">
                          <span className="inline-block px-2 py-0.5 rounded bg-[#16C5AC]/15 text-[#0F766E] font-semibold">
                            {getPartBikeBrand(p)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-extrabold text-[#0F766E]">
                          {Number(p.Unit_Price_AED || 0).toFixed(2)} AED
                        </td>
                      </tr>
                    ))}
                  {partsCatalogue.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        {t.noPartsLoaded}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: ATTENDANCE & OVERTIME */}
        {tab === 'attendance' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-lg text-[#102139]">{t.attendanceTitle}</h2>
                  <p className="text-xs text-slate-500">{t.attendanceDesc}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCheckIn}
                    className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl"
                  >
                    {t.clockInBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckOut}
                    className="px-4 py-2 bg-[#102139] text-white font-bold text-xs rounded-xl"
                  >
                    {t.clockOutBtn}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">{t.colDate}</th>
                      <th className="p-3">{t.colCheckIn}</th>
                      <th className="p-3">{t.colCheckOut}</th>
                      <th className="p-3">{t.colTotalHours}</th>
                      <th className="p-3">{t.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {attendanceLogs.length === 0 ? (
                      <tr><td colSpan={5} className="p-4 text-center text-slate-400">{t.noAttendanceRecords}</td></tr>
                    ) : (
                      attendanceLogs.map((att) => (
                        <tr key={String(att.AttendanceID)}>
                          <td className="p-3 font-semibold">{String(att.Date)}</td>
                          <td className="p-3">{String(att.CheckInTime || '—')}</td>
                          <td className="p-3">{String(att.CheckOutTime || t.activeText)}</td>
                          <td className="p-3">{String(att.DutyHours || '—')} {t.hrsShort}</td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded font-bold bg-emerald-100 text-emerald-800">
                              {String(att.Status)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Overtime Logs */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-lg text-[#102139]">{t.overtimeTitle}</h2>
                  <p className="text-xs text-slate-500">{t.overtimeDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOvertimeModal(true)}
                  className="px-4 py-2 bg-[#16C5AC] text-[#102139] font-bold text-xs rounded-xl self-start sm:self-auto shrink-0"
                >
                  {t.newOvertimeBtn}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">{t.colDate}</th>
                      <th className="p-3">{t.colHours}</th>
                      <th className="p-3">{t.colReason}</th>
                      <th className="p-3">{t.colApprovalStatus}</th>
                      <th className="p-3">{t.colAdminRemarks}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {overtimeLogs.length === 0 ? (
                      <tr><td colSpan={5} className="p-4 text-center text-slate-400">{t.noOvertimeRecords}</td></tr>
                    ) : (
                      overtimeLogs.map((ot) => (
                        <tr key={String(ot.OvertimeID)}>
                          <td className="p-3 font-semibold">{String(ot.Date)}</td>
                          <td className="p-3">{String(ot.TotalHours)} {t.hrsShort} ({String(ot.StartTime)} - {String(ot.EndTime)})</td>
                          <td className="p-3 font-sans">{String(ot.Reason)}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded font-bold ${
                              ot.ApprovalStatus === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : ot.ApprovalStatus === 'REJECTED'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}>
                              {String(ot.ApprovalStatus)}
                            </span>
                          </td>
                          <td className="p-3 font-sans text-slate-500">{String(ot.AdminRemarks || '—')}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: NOTIFICATIONS & ALERTS */}
        {tab === 'notifications' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#102139]">{t.alertsTitle}</h2>
                <p className="text-xs text-slate-500">{t.alertsDesc}</p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await callFledxApi('markMechanicNotificationRead', {
                      MechanicID: mechanic.MechanicID,
                      NotificationID: 'ALL',
                    }, 'mechanic');
                    loadAllMechanicData();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#102139] text-white text-xs font-bold self-start sm:self-auto shrink-0"
                >
                  {t.markAllReadBtn}
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                {t.noAlertsYet}
              </div>
            ) : (
              <div className="space-y-2.5">
                {notifications.map((n) => {
                  const isRead = String(n.IsRead).toUpperCase() === 'TRUE';
                  const nType = String(n.NotificationType || '');
                  const isUrgent = nType.includes('URGENT');
                  return (
                    <div
                      key={String(n.NotificationID)}
                      className={`rounded-2xl border p-4 space-y-1.5 ${
                        isUrgent && !isRead
                          ? 'bg-red-50 border-red-300'
                          : isRead
                          ? 'bg-white border-slate-200'
                          : 'bg-[#16C5AC]/10 border-[#16C5AC]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isUrgent && (
                            <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                              {t.urgentBadge}
                            </span>
                          )}
                          <span className="font-bold text-sm text-[#102139]">{String(n.Title)}</span>
                        </div>
                        {!isRead && (
                          <button
                            type="button"
                            onClick={async () => {
                              await callFledxApi('markMechanicNotificationRead', {
                                MechanicID: mechanic.MechanicID,
                                NotificationID: n.NotificationID,
                              }, 'mechanic');
                              loadAllMechanicData();
                            }}
                            className="text-xs font-semibold text-[#102139] underline"
                          >
                            {t.markReadBtn}
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-700">{String(n.Message)}</p>
                      <p className="text-[11px] font-mono-num text-slate-400">{String(n.CreatedAt)}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: PROFILE & RINGTONE SETTINGS */}
        {tab === 'profile' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-xs">
              <h2 className="font-display font-bold text-lg text-[#102139]">{t.profileTitle}</h2>
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2 py-2 border-b border-slate-100">
                  <span className="text-slate-500">{t.fullName}</span>
                  <span className="font-bold text-[#102139]">{String(mechanic.FullName)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-2 border-b border-slate-100">
                  <span className="text-slate-500">{t.mechId}</span>
                  <span className="font-mono-num font-bold text-[#102139]">{String(mechanic.MechanicID)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-2 border-b border-slate-100">
                  <span className="text-slate-500">{t.mobileNumber}</span>
                  <span className="font-mono-num font-bold text-[#102139]">{String(mechanic.Mobile)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-2 border-b border-slate-100">
                  <span className="text-slate-500">{t.workshopLabel}</span>
                  <span className="font-bold text-[#102139]">{String(mechanic.Workshop || 'Main Workshop')}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-2 border-b border-slate-100">
                  <span className="text-slate-500">{t.specializationLabel}</span>
                  <span className="font-bold text-[#102139]">{String(mechanic.Specialization || 'General Repair')}</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-xs">
              <div>
                <h2 className="font-display font-bold text-lg text-[#102139]">{t.languageCardTitle}</h2>
                <p className="text-xs text-slate-500">{t.languageCardDesc}</p>
              </div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
                {MECHANIC_LANG_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => changeLang(opt.id)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                      lang === opt.id
                        ? 'bg-[#102139] border-[#102139] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-lg text-[#102139]">{t.ringtoneTitle}</h2>
                  <p className="text-xs text-slate-500">{t.ringtoneDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    setRingtoneEnabled(next);
                    if (next) playNotificationRingtone(ringStyle, true);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                    soundEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {soundEnabled ? t.soundOn : t.soundMuted}
                </button>
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'classic', label: t.toneClassic },
                    { id: 'chime', label: t.toneChime },
                    { id: 'urgent', label: t.toneUrgent },
                  ] as Array<{ id: RingtoneStyle; label: string }>
                ).map((tone) => (
                  <button
                    key={tone.id}
                    type="button"
                    onClick={() => {
                      setRingStyle(tone.id);
                      setRingtoneStyle(tone.id);
                      playNotificationRingtone(tone.id, true);
                    }}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                      ringStyle === tone.id
                        ? 'bg-[#16C5AC]/20 border-[#16C5AC] text-[#102139]'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {tone.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => playNotificationRingtone(ringStyle, true)}
                className="w-full h-11 rounded-xl bg-[#102139] text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#193256]"
              >
                <Volume2 className="w-4 h-4 text-[#16C5AC]" />
                <span>{t.testRingtoneBtn}</span>
              </button>
            </div>
          </div>
        )}
      </main>
      <OfflineIndicator />

      {/* Update Job & Invoice Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden flex flex-col shadow-2xl max-h-[90dvh]">
            <div className="bg-[#102139] text-white px-5 sm:px-6 py-4 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base truncate">{t.modalUpdateJobTitle}</h3>
                <p className="text-xs text-slate-300 truncate">
                  {t.bikePlatePrefix}: {String(selectedJob.RegistrationNumber)}
                  {selectedJob.BikeBrand ? ` · ${String(selectedJob.BikeBrand)}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedJob(null)} className="text-slate-300 hover:text-white shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.jobStatusLabel}</label>
                <select
                  value={jobStatusInput}
                  onChange={(e) => setJobStatusInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                >
                  <option value="ACCEPTED">{t.statusAccepted}</option>
                  <option value="IN_PROGRESS">{t.statusInProgress}</option>
                  <option value="COMPLETED">{t.statusCompleted}</option>
                  <option value="REJECTED">{t.statusRejected}</option>
                </select>
              </div>

              {/* Official Parts Line-Item Picker (Server-Authoritative AED Prices) */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#102139]">
                    {t.officialPartsUsed} ({selectedJob.BikeBrand ? `${t.filteredFor} ${String(selectedJob.BikeBrand)}` : 'AED'})
                  </span>
                  <span className="text-[11px] font-mono-num text-[#0F766E] font-bold">
                    {t.partsSubtotal}: {computedSelectedPartsCost.toFixed(2)} AED
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={pickerPartId}
                    onChange={(e) => setPickerPartId(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold"
                  >
                    <option value="">{t.selectOfficialPart}</option>
                    {(selectedJob.BikeBrand
                      ? partsCatalogue.filter((p) => doesPartMatchBikeBrand(p, selectedJob.BikeBrand))
                      : partsCatalogue
                    ).map((p) => (
                      <option key={String(p.Part_ID)} value={String(p.Part_ID)}>
                        {String(p.Part_Name)} ({Number(p.Unit_Price_AED || 0).toFixed(2)} AED)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={pickerPartQty}
                    onChange={(e) => setPickerPartQty(e.target.value)}
                    className="w-full sm:w-20 h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono-num font-bold"
                    aria-label="Quantity"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!pickerPartId) return;
                      const qty = Math.max(1, Math.round(Number(pickerPartQty || 1)));
                      setSelectedJobParts((prev) => {
                        const existing = prev.find((i) => i.Part_ID === pickerPartId);
                        if (existing) {
                          return prev.map((i) =>
                            i.Part_ID === pickerPartId ? { ...i, Quantity: i.Quantity + qty } : i
                          );
                        }
                        return [...prev, { Part_ID: pickerPartId, Quantity: qty }];
                      });
                      setPickerPartId('');
                      setPickerPartQty('1');
                    }}
                    className="h-10 px-3.5 rounded-xl bg-[#102139] text-white text-xs font-bold flex items-center justify-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.addBtn}</span>
                  </button>
                </div>

                {selectedJobParts.length > 0 && (
                  <div className="space-y-1.5">
                    {selectedJobParts.map((item) => {
                      const p = partsCatalogue.find((x) => String(x.Part_ID) === item.Part_ID);
                      const unit = Number(p?.Unit_Price_AED || 0);
                      return (
                        <div
                          key={item.Part_ID}
                          className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-[#102139]">{String(p?.Part_Name || item.Part_ID)}</span>
                            <span className="text-slate-500 font-mono-num ml-2">
                              {item.Quantity} × {unit.toFixed(2)} AED = {(unit * item.Quantity).toFixed(2)} AED
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedJobParts((prev) => prev.filter((x) => x.Part_ID !== item.Part_ID))}
                            className="p-1 text-red-500 hover:bg-red-50 rounded-lg shrink-0"
                            aria-label="Remove part"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.labourAed}</label>
                  <input
                    type="number"
                    value={invoiceForm.Labour}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, Labour: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">
                    {t.partsAed} {selectedJobParts.length > 0 ? `· ${t.autoBadge}` : ''}
                  </label>
                  <input
                    type="number"
                    readOnly={selectedJobParts.length > 0}
                    value={selectedJobParts.length > 0 ? computedSelectedPartsCost.toFixed(2) : invoiceForm.PartsCost}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, PartsCost: e.target.value })}
                    className={`w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num font-bold ${
                      selectedJobParts.length > 0 ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.oilAed}</label>
                  <input
                    type="number"
                    value={invoiceForm.OilCost}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, OilCost: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num font-bold"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-100 rounded-xl flex items-center justify-between text-xs font-bold">
                <span>{t.totalInvoiceLabel}:</span>
                <span className="font-mono-num text-base text-[#102139]">
                  {(
                    Number(invoiceForm.Labour || 0) +
                    (selectedJobParts.length > 0 ? computedSelectedPartsCost : Number(invoiceForm.PartsCost || 0)) +
                    Number(invoiceForm.OilCost || 0)
                  ).toFixed(2)}{' '}
                  AED
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.repairNotesLabel}</label>
                <textarea
                  rows={3}
                  value={invoiceForm.Notes}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, Notes: e.target.value })}
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  placeholder={t.repairNotesPlaceholder}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.liveCameraPhoto}</label>
                <label className="h-11 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center gap-2 text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100">
                  <Camera className="w-4 h-4 text-[#16C5AC]" />
                  <span>{repairPhoto ? repairPhoto.fileName : t.captureLiveRepairPhoto}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await fileToBase64(f);
                      setRepairPhoto({
                        base64: res.base64,
                        fileName: `repair_${Date.now()}.jpg`,
                        mimeType: res.mimeType,
                        preview: URL.createObjectURL(f),
                      });
                    }}
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleSaveJob}
                className="w-full h-12 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm shadow-md hover:bg-[#14b29b] transition-colors"
              >
                {t.saveInvoiceBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Overtime Modal */}
      {showOvertimeModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl">
            <div className="bg-[#102139] text-white px-5 sm:px-6 py-4 flex items-center justify-between shrink-0">
              <h3 className="font-display font-bold text-base">{t.modalOvertimeTitle}</h3>
              <button type="button" onClick={() => setShowOvertimeModal(false)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleOvertimeSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.colDate}</label>
                <input
                  type="date"
                  required
                  value={otForm.Date}
                  onChange={(e) => setOtForm({ ...otForm, Date: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.startTimeLabel}</label>
                  <input
                    type="time"
                    required
                    value={otForm.StartTime}
                    onChange={(e) => setOtForm({ ...otForm, StartTime: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.endTimeLabel}</label>
                  <input
                    type="time"
                    required
                    value={otForm.EndTime}
                    onChange={(e) => setOtForm({ ...otForm, EndTime: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.estimatedOtHours}</label>
                <input
                  type="number"
                  step="0.5"
                  required
                  value={otForm.TotalHours}
                  onChange={(e) => setOtForm({ ...otForm, TotalHours: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.reasonForOvertime}</label>
                <textarea
                  rows={3}
                  required
                  value={otForm.Reason}
                  onChange={(e) => setOtForm({ ...otForm, Reason: e.target.value })}
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  placeholder={t.overtimePlaceholder}
                />
              </div>
              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm shadow hover:bg-[#14b29b]"
              >
                {t.submitOvertimeBtn}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Oil Service Completion Modal */}
      {completingOilJob && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg max-h-[92dvh] overflow-hidden flex flex-col shadow-2xl">
            <div className="bg-[#102139] text-white px-5 sm:px-6 py-4 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base truncate">{t.modalCompleteOilTitle}</h3>
                <p className="text-xs text-slate-300 font-mono-num truncate">
                  {String(completingOilJob.Request_ID || completingOilJob.RequestID)} ·{' '}
                  {String(completingOilJob.BikeRegistration || completingOilJob.Registration_Number)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingOilJob(null)}
                className="text-slate-300 hover:text-white shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCompleteOilSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>{t.verificationRulePrefix}</strong> {t.verificationRuleText1}{' '}
                <span className="font-mono-num font-bold">COMPLETED_PENDING_ADMIN_VERIFICATION</span>. {t.verificationRuleText2}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.actualServiceKmField}</label>
                  <input
                    type="number"
                    required
                    min={Number(completingOilJob.Last_Approved_Service_KM ?? completingOilJob.PreviousServiceKM ?? 0)}
                    value={oilCompleteForm.Actual_Service_KM}
                    onChange={(e) => setOilCompleteForm({ ...oilCompleteForm, Actual_Service_KM: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.completionDateField}</label>
                  <input
                    type="date"
                    required
                    value={oilCompleteForm.Service_Completion_Date}
                    onChange={(e) => setOilCompleteForm({ ...oilCompleteForm, Service_Completion_Date: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.oilTypeGradeField}</label>
                  <input
                    type="text"
                    required
                    list="fledx-oil-grades"
                    value={oilCompleteForm.Oil_Type}
                    onChange={(e) => setOilCompleteForm({ ...oilCompleteForm, Oil_Type: e.target.value })}
                    placeholder="e.g. 10W-40 Semi-Synthetic"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                  <datalist id="fledx-oil-grades">
                    <option value="10W-40 Semi-Synthetic" />
                    <option value="10W-40 Full Synthetic" />
                    <option value="20W-50 Mineral" />
                    <option value="15W-40 Heavy Duty" />
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">{t.oilQtyOptionalField}</label>
                  <input
                    type="text"
                    value={oilCompleteForm.Oil_Quantity}
                    onChange={(e) => setOilCompleteForm({ ...oilCompleteForm, Oil_Quantity: e.target.value })}
                    placeholder="e.g. 1.0 L"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">{t.serviceRemarksField}</label>
                <textarea
                  rows={3}
                  required
                  value={oilCompleteForm.Service_Remarks}
                  onChange={(e) => setOilCompleteForm({ ...oilCompleteForm, Service_Remarks: e.target.value })}
                  placeholder={t.serviceRemarksPlaceholder}
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#102139]">
                  {t.invoicePhotoField}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="h-11 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center gap-2 text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100">
                    <Camera className="w-4 h-4 text-[#16C5AC]" />
                    <span>{t.capturePhotoBtn}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const res = await fileToBase64(f);
                        setOilInvoiceFiles((prev) => [
                          ...prev,
                          {
                            base64: res.base64,
                            fileName: res.fileName,
                            mimeType: res.mimeType,
                            preview: URL.createObjectURL(f),
                          },
                        ]);
                      }}
                    />
                  </label>
                  <label className="h-11 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center gap-2 text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100">
                    <Upload className="w-4 h-4 text-[#16C5AC]" />
                    <span>{t.uploadImagePdfBtn}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (files.length === 0) return;
                        const added = await Promise.all(
                          files.map(async (f) => {
                            const res = await fileToBase64(f);
                            return {
                              base64: res.base64,
                              fileName: res.fileName,
                              mimeType: res.mimeType,
                              preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : '',
                            };
                          })
                        );
                        setOilInvoiceFiles((prev) => [...prev, ...added]);
                      }}
                    />
                  </label>
                </div>
                {oilInvoiceFiles.length > 0 && (
                  <div className="space-y-1.5">
                    {oilInvoiceFiles.map((fileItem, idx) => (
                      <div
                        key={`${fileItem.fileName}-${idx}`}
                        className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {fileItem.preview ? (
                            <img
                              src={fileItem.preview}
                              alt="Invoice preview"
                              className="w-9 h-9 rounded-lg object-cover border border-emerald-300 shrink-0"
                            />
                          ) : (
                            <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                          )}
                          <span className="font-semibold text-emerald-800 truncate">{fileItem.fileName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOilInvoiceFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 rounded-lg text-slate-500 hover:text-red-600"
                          aria-label="Remove file"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {oilInvoiceFiles.length === 0 && Boolean(completingOilJob.Invoice_Drive_File_ID || completingOilJob.InvoiceDriveFileID) && (
                  <p className="text-[11px] text-slate-500">
                    {t.existingReceiptHint}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={Boolean(oilProcessingId)}
                className="w-full h-12 rounded-xl bg-[#102139] text-white font-bold text-sm hover:bg-[#193256] disabled:opacity-50"
              >
                {oilProcessingId ? t.submittingCompletion : t.submitCompletedServiceBtn}
              </button>
            </form>
          </div>
        </div>
      )}

      {viewerDoc && (
        <MulkiyaDocumentViewer
          fileId={viewerDoc.fileId}
          scope="mechanic"
          title={viewerDoc.title}
          subtitle={viewerDoc.subtitle}
          allowDownload={true}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </div>
  );
}
