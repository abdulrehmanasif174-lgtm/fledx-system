import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Image as ImageIcon,
  LogOut,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  callFledxApi,
  fileToBase64,
  getAdminToken,
  getSecureFileUrl,
  setAdminToken,
} from '../services/fledxClient.ts';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallBanner.tsx';
import { useActivePolling } from '../hooks/useActivePolling.ts';
import StatusBadge from './StatusBadge.tsx';
import { formatDaysRemainingLabel } from '../utils/statusConfig.ts';

type Lang = 'en' | 'ar';
type FormTab = 'handover' | 'receiving' | 'addBike' | 'inspection';

interface EncodedPhoto {
  FileName: string;
  MimeType: string;
  Base64Data: string;
  previewUrl: string;
}

const HANDOVER_PROJECTS = [
  'NOON FOOD',
  'KEETA',
  'CAREEM',
  'AMAZON',
  'CAREFOUR',
  'TALABAT',
  'NOON MINUTES',
  'LULU',
];

const PARKING_LOCATIONS = [
  'HALA CARS',
  'ABU DHABI',
  'MADINA ZAYED',
  'DUBAI',
  'AL AIN',
];

const DAMAGE_ITEMS = [
  'Front Body',
  'Rear Body',
  'Headlight',
  'Indicator',
  'Mirror',
  'Seat',
  'Tyre',
  'Other',
];

const MISSING_ITEMS = [
  'Helmet',
  'Bike Key',
  'Mulkiya',
  'Side Mirror',
  'Tool Kit',
  'Other',
];

const INSPECTION_RESULTS = [
  'Good',
  'Minor Damage',
  'Major Damage',
  'Maintenance Required',
];

const INSPECTION_ISSUES = [
  'Engine Issue',
  'Tyre Issue',
  'Brake Issue',
  'Headlight / Indicator',
  'Mirror Damage',
  'Body Damage',
  'Battery Issue',
  'Other',
];

function uaeTodayDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function uaeNowTime(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

const LABELS: Record<Lang, Record<string, string>> = {
  en: {
    appTitle: 'FLEDX Forms App',
    appSub: 'Fleet Handover, Receiving, Registration & Inspection',
    signInTitle: 'Operator Sign In',
    signInHint: 'Use your FLEDX Operations or Admin account to submit connected forms.',
    email: 'Operator Email',
    password: 'Password',
    signInBtn: 'Sign In to FLEDX Forms',
    signOut: 'Sign Out',
    tabHandover: 'Handover',
    tabReceiving: 'Receiving',
    tabAddBike: 'Add New Bike',
    tabInspection: 'Bike Inspection / Maintenance',
    optionalNote: 'All ordinary form fields are optional. System checks enforce active-bike & duplicate-record rules.',
    riderSearchLabel: 'Search Rider (ID, Name, Mobile, or Bike Plate)',
    riderSearchPlaceholder: 'Type Rider ID, Name, Mobile, or Plate...',
    alreadyHasBike: 'RIDER ALREADY HAS A BIKE',
    noBikeAssigned: 'NO BIKE ASSIGNED',
    selectAvailableBike: 'Select Available Bike (AVAILABLE only)',
    searchAvailableBike: 'Filter available bikes by ID, Plate, or Brand...',
    handoverSubmit: 'Submit Handover',
    receivingSubmit: 'Submit Receiving',
    addBikeSubmit: 'Save New Bike',
    inspectionSubmit: 'Save Inspection',
    clickPhoto: 'Click Photo (Camera)',
    uploadPhoto: 'Upload Photo (Gallery)',
    yes: 'Yes',
    no: 'No',
    refresh: 'Refresh Data',
  },
  ar: {
    appTitle: 'تطبيق نماذج فليدكس',
    appSub: 'تسليم واستلام وتسجيل وفحص الدراجات',
    signInTitle: 'تسجيل دخول المشرف',
    signInHint: 'استخدم حساب العمليات أو الإدارة لإرسال النماذج المتصلة بقاعدة البيانات.',
    email: 'البريد الإلكتروني للمشرف',
    password: 'كلمة المرور',
    signInBtn: 'دخول إلى نماذج فليدكس',
    signOut: 'تسجيل الخروج',
    tabHandover: 'تسليم دراجة',
    tabReceiving: 'استلام دراجة',
    tabAddBike: 'إضافة دراجة جديدة',
    tabInspection: 'فحص / صيانة الدراجة',
    optionalNote: 'جميع الحقول العادية اختيارية. يتحقق النظام تلقائياً من حالة الدراجة ومنع التكرار.',
    riderSearchLabel: 'البحث عن السائق (الرقم، الاسم، الجوال، أو لوحة الدراجة)',
    riderSearchPlaceholder: 'اكتب رقم السائق أو الاسم أو الجوال أو اللوحة...',
    alreadyHasBike: 'السائق لديه دراجة مخصصة بالفعل (RIDER ALREADY HAS A BIKE)',
    noBikeAssigned: 'لا توجد دراجة مخصصة لهذا السائق (NO BIKE ASSIGNED)',
    selectAvailableBike: 'اختر دراجة متاحة (AVAILABLE فقط)',
    searchAvailableBike: 'تصفية الدراجات المتاحة بالرقم أو اللوحة أو النوع...',
    handoverSubmit: 'تأكيد تسليم الدراجة',
    receivingSubmit: 'تأكيد استلام الدراجة',
    addBikeSubmit: 'حفظ الدراجة الجديدة',
    inspectionSubmit: 'حفظ الفحص',
    clickPhoto: 'التقاط صورة (كاميرا)',
    uploadPhoto: 'رفع صورة (المعرض)',
    yes: 'نعم',
    no: 'لا',
    refresh: 'تحديث البيانات',
  },
};

export default function FormsApp() {
  const [lang, setLang] = useState<Lang>('en');
  const isRtl = lang === 'ar';
  const t = LABELS[lang];

  const [operator, setOperator] = useState<Record<string, unknown> | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState('');

  const [activeTab, setActiveTab] = useState<FormTab>('handover');
  const [loadingData, setLoadingData] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Shared live records from central DB
  const [ridersList, setRidersList] = useState<Array<Record<string, unknown>>>([]);
  const [availableBikes, setAvailableBikes] = useState<Array<Record<string, unknown>>>([]);
  const [allBikes, setAllBikes] = useState<Array<Record<string, unknown>>>([]);
  const [dropdowns, setDropdowns] = useState<{
    projects: string[];
    bikeBrands: string[];
    bikeOwners: string[];
    workLocations: string[];
  }>({ projects: HANDOVER_PROJECTS, bikeBrands: [], bikeOwners: [], workLocations: [] });

  // 1. Handover state
  const [hRiderQuery, setHRiderQuery] = useState('');
  const [hSelectedRiderId, setHSelectedRiderId] = useState('');
  const [hBikeQuery, setHBikeQuery] = useState('');
  const [hForm, setHForm] = useState({
    Project: '',
    WorkLocation: '',
    BikeID: '',
    BikeBrand: '',
    BikeOwner: '',
    MulkiyaGiven: 'Yes',
    HelmetGiven: 'Yes',
    HandoverDate: uaeTodayDate(),
    HandoverTime: uaeNowTime(),
    Remarks: '',
  });
  const [hPhoto, setHPhoto] = useState<EncodedPhoto | null>(null);

  // 2. Receiving state
  const [rRiderQuery, setRRiderQuery] = useState('');
  const [rSelectedRiderId, setRSelectedRiderId] = useState('');
  const [rForm, setRForm] = useState({
    ReceivingDate: uaeTodayDate(),
    ReceivingTime: uaeNowTime(),
    MulkiyaReturned: 'Yes',
    HelmetReturned: 'Yes',
    BikeCondition: 'Good',
    DamageChecklist: [] as string[],
    MissingItemsChecklist: [] as string[],
    PenaltyProposed: false,
    PenaltyAmount: '',
    PenaltyReason: '',
    NextBikeStatus: 'PARKING',
    ParkingLocation: 'HALA CARS',
    Remarks: '',
  });
  const [rPhotos, setRPhotos] = useState<EncodedPhoto[]>([]);

  // 3. Add New Bike state
  const makeSuggestedBikeId = () => `BIKE-${Math.floor(1000 + Math.random() * 8999)}`;
  const [bForm, setBForm] = useState({
    BikeID: makeSuggestedBikeId(),
    BikeBrand: '',
    BikeModel: '',
    RegistrationNumber: '',
    ChassisNumber: '',
    EngineNumber: '',
    CurrentKM: '',
    BikeOwner: '',
    WorkLocation: '',
    BikeStatus: 'AVAILABLE',
    MulkiyaExpiry: '',
  });
  const [bMulkiya, setBMulkiya] = useState<EncodedPhoto | null>(null);

  // 4. Bike Inspection / Maintenance state
  const [iBikeQuery, setIBikeQuery] = useState('');
  const [iSelectedBikeId, setISelectedBikeId] = useState('');
  const [iForm, setIForm] = useState({
    InspectionResult: 'Good',
    IssueChecklist: [] as string[],
    Description: '',
    Remarks: '',
    NextBikeStatus: 'AVAILABLE',
  });
  const [iPhotos, setIPhotos] = useState<EncodedPhoto[]>([]);

  const showBanner = (ok: boolean, text: string) => {
    setBanner({ ok, text });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    (async () => {
      const token = getAdminToken();
      if (token) {
        const res = await callFledxApi<{ admin: Record<string, unknown> }>('validateAdminSession', {}, 'admin');
        if (res.success && res.data?.admin) {
          setOperator(res.data.admin);
        } else {
          setAdminToken('');
        }
      }
      setCheckingAuth(false);
    })();
  }, []);

  const loadFormsData = async () => {
    if (!operator) return;
    setLoadingData(true);
    try {
      const [ridersRes, availRes, bikesRes, ddRes] = await Promise.all([
        callFledxApi<Array<Record<string, unknown>>>('searchRiders', { query: '' }, 'admin'),
        callFledxApi<Array<Record<string, unknown>>>('getAvailableBikes', {}, 'admin'),
        callFledxApi<Array<Record<string, unknown>>>('searchBikes', { query: '' }, 'admin'),
        callFledxApi<typeof dropdowns>('getDropdownData'),
      ]);
      if (ridersRes.success && Array.isArray(ridersRes.data)) setRidersList(ridersRes.data);
      if (availRes.success && Array.isArray(availRes.data)) setAvailableBikes(availRes.data);
      if (bikesRes.success && Array.isArray(bikesRes.data)) setAllBikes(bikesRes.data);
      if (ddRes.success && ddRes.data) setDropdowns(ddRes.data);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (operator) loadFormsData();
  }, [operator]);

  const formsPolling = useActivePolling(loadFormsData, Boolean(operator));

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    const res = await callFledxApi<{ token?: string; admin?: Record<string, unknown> }>('adminLogin', {
      AdminEmail: email,
      Password: password,
    });
    if (res.success && res.data?.token && res.data.admin) {
      setAdminToken(res.data.token);
      setOperator(res.data.admin);
      setPassword('');
    } else {
      setLoginErr(res.message);
    }
  };

  const handleSignOut = () => {
    setAdminToken('');
    setOperator(null);
  };

  const filterRiders = (query: string) => {
    const q = query.trim().toLowerCase();
    return ridersList.filter((r) => {
      if (!q) return true;
      const ab = r.AssignedBike as Record<string, unknown> | null;
      const plate = String(ab?.RegistrationNumber || '').toLowerCase();
      return (
        String(r.RiderID || '').toLowerCase().includes(q) ||
        String(r.FullName || '').toLowerCase().includes(q) ||
        String(r.Mobile || '').toLowerCase().includes(q) ||
        plate.includes(q)
      );
    });
  };

  const hFilteredRiders = useMemo(() => filterRiders(hRiderQuery), [ridersList, hRiderQuery]);
  const rFilteredRiders = useMemo(() => filterRiders(rRiderQuery), [ridersList, rRiderQuery]);

  const hSelectedRider = useMemo(
    () => ridersList.find((r) => String(r.RiderID) === hSelectedRiderId) || null,
    [ridersList, hSelectedRiderId]
  );
  const rSelectedRider = useMemo(
    () => ridersList.find((r) => String(r.RiderID) === rSelectedRiderId) || null,
    [ridersList, rSelectedRiderId]
  );

  const filteredAvailableBikes = useMemo(() => {
    const q = hBikeQuery.trim().toLowerCase();
    return availableBikes.filter((b) => {
      if (!q) return true;
      return (
        String(b.BikeID || '').toLowerCase().includes(q) ||
        String(b.RegistrationNumber || '').toLowerCase().includes(q) ||
        String(b.BikeBrand || '').toLowerCase().includes(q)
      );
    });
  }, [availableBikes, hBikeQuery]);

  const filteredAllBikes = useMemo(() => {
    const q = iBikeQuery.trim().toLowerCase();
    return allBikes.filter((b) => {
      if (!q) return true;
      return (
        String(b.BikeID || '').toLowerCase().includes(q) ||
        String(b.RegistrationNumber || '').toLowerCase().includes(q) ||
        String(b.BikeBrand || '').toLowerCase().includes(q)
      );
    });
  }, [allBikes, iBikeQuery]);

  const iSelectedBike = useMemo(
    () => allBikes.find((b) => String(b.BikeID) === iSelectedBikeId) || null,
    [allBikes, iSelectedBikeId]
  );

  const encodeSingleFile = async (file: File | undefined, onDone: (p: EncodedPhoto) => void) => {
    if (!file) return;
    try {
      const enc = await fileToBase64(file);
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
      onDone({
        FileName: enc.fileName,
        MimeType: enc.mimeType,
        Base64Data: enc.base64,
        previewUrl,
      });
    } catch (e) {
      showBanner(false, e instanceof Error ? e.message : 'File encoding failed.');
    }
  };

  const encodeMultipleFiles = async (files: FileList | null, onDone: (items: EncodedPhoto[]) => void) => {
    if (!files || files.length === 0) return;
    const out: EncodedPhoto[] = [];
    for (const f of Array.from(files)) {
      const enc = await fileToBase64(f);
      out.push({
        FileName: enc.fileName,
        MimeType: enc.mimeType,
        Base64Data: enc.base64,
        previewUrl: f.type.startsWith('image/') ? URL.createObjectURL(f) : '',
      });
    }
    onDone(out);
  };

  const toggleMulti = (arr: string[], item: string) =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  const handleSelectHandoverRider = (rider: Record<string, unknown>) => {
    setHSelectedRiderId(String(rider.RiderID));
    setHRiderQuery(`${String(rider.FullName)} (${String(rider.RiderID)})`);
    setHForm((prev) => ({
      ...prev,
      Project: String(rider.Project || prev.Project || ''),
      WorkLocation: String(rider.WorkLocation || prev.WorkLocation || ''),
    }));
  };

  const handleSelectHandoverBike = (bikeId: string) => {
    const bike = availableBikes.find((b) => String(b.BikeID) === bikeId);
    setHForm((prev) => ({
      ...prev,
      BikeID: bikeId,
      BikeBrand: bike ? String(bike.BikeBrand || '') : prev.BikeBrand,
      BikeOwner: bike ? String(bike.BikeOwner || '') : prev.BikeOwner,
    }));
  };

  const submitHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!hSelectedRider) {
      showBanner(false, 'Please search and select a Rider first.');
      return;
    }
    if (hSelectedRider.AssignmentStatus === 'ASSIGNED') {
      showBanner(false, 'RIDER ALREADY HAS A BIKE');
      return;
    }
    if (!hForm.BikeID) {
      showBanner(false, 'Please select an AVAILABLE bike.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await callFledxApi(
        'createHandover',
        {
          RiderID: hSelectedRider.RiderID,
          BikeID: hForm.BikeID,
          Project: hForm.Project,
          WorkLocation: hForm.WorkLocation,
          BikeBrand: hForm.BikeBrand,
          BikeOwner: hForm.BikeOwner,
          MulkiyaGiven: hForm.MulkiyaGiven,
          HelmetGiven: hForm.HelmetGiven,
          HandoverDate: hForm.HandoverDate,
          HandoverTime: hForm.HandoverTime,
          Remarks: hForm.Remarks,
          BikePhotoBase64: hPhoto?.Base64Data || '',
          BikePhotoMimeType: hPhoto?.MimeType || '',
          BikePhotoFileName: hPhoto?.FileName || '',
        },
        'admin'
      );
      showBanner(res.success, res.message);
      if (res.success) {
        setHSelectedRiderId('');
        setHRiderQuery('');
        setHBikeQuery('');
        setHPhoto(null);
        setHForm({
          Project: '',
          WorkLocation: '',
          BikeID: '',
          BikeBrand: '',
          BikeOwner: '',
          MulkiyaGiven: 'Yes',
          HelmetGiven: 'Yes',
          HandoverDate: uaeTodayDate(),
          HandoverTime: uaeNowTime(),
          Remarks: '',
        });
        await loadFormsData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitReceiving = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!rSelectedRider) {
      showBanner(false, 'Please search and select a Rider first.');
      return;
    }
    if (!rSelectedRider.AssignedBike) {
      showBanner(false, 'NO BIKE ASSIGNED');
      return;
    }
    setSubmitting(true);
    try {
      const res = await callFledxApi(
        'createReceiving',
        {
          RiderID: rSelectedRider.RiderID,
          ReceivingDate: rForm.ReceivingDate,
          ReceivingTime: rForm.ReceivingTime,
          MulkiyaReturned: rForm.MulkiyaReturned,
          HelmetReturned: rForm.HelmetReturned,
          BikeCondition: rForm.BikeCondition,
          DamageChecklist: rForm.DamageChecklist,
          MissingItemsChecklist: rForm.MissingItemsChecklist,
          PenaltyProposed: rForm.PenaltyProposed,
          PenaltyAmount: rForm.PenaltyProposed ? Number(rForm.PenaltyAmount || 0) : 0,
          PenaltyReason: rForm.PenaltyProposed ? rForm.PenaltyReason : '',
          NextBikeStatus: rForm.NextBikeStatus,
          ParkingLocation: rForm.NextBikeStatus === 'PARKING' ? rForm.ParkingLocation : '',
          Photos: rPhotos.map((p) => ({
            Base64Data: p.Base64Data,
            MimeType: p.MimeType,
            FileName: p.FileName,
          })),
          Remarks: rForm.Remarks,
        },
        'admin'
      );
      showBanner(res.success, res.message);
      if (res.success) {
        setRSelectedRiderId('');
        setRRiderQuery('');
        setRPhotos([]);
        setRForm({
          ReceivingDate: uaeTodayDate(),
          ReceivingTime: uaeNowTime(),
          MulkiyaReturned: 'Yes',
          HelmetReturned: 'Yes',
          BikeCondition: 'Good',
          DamageChecklist: [],
          MissingItemsChecklist: [],
          PenaltyProposed: false,
          PenaltyAmount: '',
          PenaltyReason: '',
          NextBikeStatus: 'PARKING',
          ParkingLocation: 'HALA CARS',
          Remarks: '',
        });
        await loadFormsData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitAddBike = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    try {
      const res = await callFledxApi(
        'addBike',
        {
          ...bForm,
          CurrentKM: bForm.CurrentKM ? Number(bForm.CurrentKM) : 0,
          MulkiyaBase64: bMulkiya?.Base64Data || '',
          MulkiyaMimeType: bMulkiya?.MimeType || '',
          MulkiyaFileName: bMulkiya?.FileName || '',
        },
        'admin'
      );
      showBanner(res.success, res.message);
      if (res.success) {
        setBForm({
          BikeID: makeSuggestedBikeId(),
          BikeBrand: '',
          BikeModel: '',
          RegistrationNumber: '',
          ChassisNumber: '',
          EngineNumber: '',
          CurrentKM: '',
          BikeOwner: '',
          WorkLocation: '',
          BikeStatus: 'AVAILABLE',
          MulkiyaExpiry: '',
        });
        setBMulkiya(null);
        await loadFormsData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!iSelectedBike) {
      showBanner(false, 'Please search and select a Bike first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await callFledxApi(
        'createBikeInspection',
        {
          BikeID: iSelectedBike.BikeID,
          InspectionResult: iForm.InspectionResult,
          IssueChecklist: iForm.IssueChecklist,
          Description: iForm.Description,
          Remarks: iForm.Remarks,
          NextBikeStatus: iForm.NextBikeStatus,
          Photos: iPhotos.map((p) => ({
            Base64Data: p.Base64Data,
            MimeType: p.MimeType,
            FileName: p.FileName,
          })),
        },
        'admin'
      );
      showBanner(res.success, res.message);
      if (res.success) {
        setISelectedBikeId('');
        setIBikeQuery('');
        setIPhotos([]);
        setIForm({
          InspectionResult: 'Good',
          IssueChecklist: [],
          Description: '',
          Remarks: '',
          NextBikeStatus: 'AVAILABLE',
        });
        await loadFormsData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#102139] text-white flex items-center justify-center p-8 text-sm">
        Loading FLEDX Forms App...
      </div>
    );
  }

  if (!operator) {
    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#102139] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2.5">
                <img src="/icons/forms-192.png" alt="FLEDX Forms" className="w-9 h-9 rounded-xl shadow-xs border border-slate-200" />
                <span className="font-display font-extrabold text-sm tracking-wider text-[#102139]">
                  {t.appTitle}
                </span>
              </div>
              <h1 className="font-display text-2xl font-bold text-[#102139] mt-2">{t.signInTitle}</h1>
              <p className="text-xs text-slate-500 mt-1">{t.signInHint}</p>
            </div>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
              className="px-3 h-9 rounded-lg border border-slate-200 text-xs font-bold text-[#102139]"
            >
              {lang === 'en' ? 'العربية' : 'EN'}
            </button>
          </div>

          {loginErr && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {loginErr}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#102139] mb-1.5">{t.email}</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ops@fledx.ae"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#102139] mb-1.5">{t.password}</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
              />
            </div>
            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-[#102139] text-white font-semibold text-sm hover:bg-[#193256]"
            >
              {t.signInBtn}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100">
            <PWAInstallButton appId="forms" appName="FLEDX Fleet Forms" label="Install FLEDX Forms App" />
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F5F7FA] text-[#102139]">
      <OfflineIndicator />
      {/* Top FLEDX Navy Header */}
      <header className="bg-[#102139] text-white sticky top-0 z-30 border-b border-white/10">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img src="/icons/forms-192.png" alt="FLEDX Forms" className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl shadow-xs border border-white/20 shrink-0" />
            <div className="min-w-0">
              <div className="font-display font-extrabold text-sm sm:text-base tracking-wide flex items-center gap-2 truncate">
                <span className="truncate">{t.appTitle}</span>
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t.appSub}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <span
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono-num text-slate-300"
              title="Auto-polling pauses when tab is inactive and resumes immediately on focus"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${formsPolling.isRefreshing ? 'bg-amber-400 animate-pulse' : 'bg-[#16C5AC]'}`} />
              <span>
                {formsPolling.isRefreshing
                  ? 'Syncing...'
                  : formsPolling.lastRefreshAt
                  ? `Synced ${formsPolling.lastRefreshAt}`
                  : `Auto ${formsPolling.intervalSeconds}s`}
              </span>
            </span>

            <button
              type="button"
              onClick={() => formsPolling.refreshNow()}
              disabled={loadingData || formsPolling.isRefreshing}
              className="h-9 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#16C5AC] ${loadingData || formsPolling.isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t.refresh}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
              className="h-9 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
            >
              {lang === 'en' ? 'العربية' : 'EN'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 px-2.5 sm:px-3 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.signOut}</span>
            </button>
          </div>
        </div>

        {/* 4 Large Mobile-First Tabs */}
        <div className="max-w-5xl mx-auto px-3 sm:px-4 pb-3 grid grid-cols-2 md:grid-cols-4 gap-2">
          {(
            [
              { id: 'handover', label: t.tabHandover, icon: UserCheck },
              { id: 'receiving', label: t.tabReceiving, icon: ClipboardCheck },
              { id: 'addBike', label: t.tabAddBike, icon: PlusCircle },
              { id: 'inspection', label: t.tabInspection, icon: Wrench },
            ] as const
          ).map((tabItem) => {
            const active = activeTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => {
                  setActiveTab(tabItem.id);
                  setBanner(null);
                }}
                className={`min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-bold transition-colors ${
                  active
                    ? 'bg-[#16C5AC] text-[#102139]'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                <tabItem.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tabItem.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-3 sm:p-6 space-y-5">
        <div className="text-xs text-slate-500 bg-white border border-slate-200 rounded-xl px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span>{t.optionalNote}</span>
          <span className="font-mono-num text-[11px] text-[#102139] font-semibold break-all">
            {String(operator.AdminEmail)}
          </span>
        </div>

        {banner && (
          <div
            className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-between gap-3 ${
              banner.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {banner.ok ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" />
              )}
              <span>{banner.text}</span>
            </div>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ==================== 1. HANDOVER FORM ==================== */}
        {activeTab === 'handover' && (
          <form onSubmit={submitHandover} noValidate className="space-y-5">
            {/* Section A: Rider Search */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-display font-bold text-base text-[#102139]">1. Rider Search</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={hRiderQuery}
                  onChange={(e) => {
                    setHRiderQuery(e.target.value);
                    if (hSelectedRiderId) setHSelectedRiderId('');
                  }}
                  placeholder={t.riderSearchPlaceholder}
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                />
              </div>

              {!hSelectedRider && (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {hFilteredRiders.map((r) => {
                    const ab = r.AssignedBike as Record<string, unknown> | null;
                    return (
                      <button
                        key={String(r.RiderID)}
                        type="button"
                        onClick={() => handleSelectHandoverRider(r)}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={
                              r.ProfilePhotoFileID
                                ? getSecureFileUrl(String(r.ProfilePhotoFileID), 'admin')
                                : '/assets/images/rider_avatar_default_1794775314769.jpg'
                            }
                            alt={String(r.FullName)}
                            className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-[#102139] truncate">{String(r.FullName)}</div>
                            <div className="text-xs text-slate-500 font-mono-num">
                              {String(r.RiderID)} · {String(r.Mobile)} {ab ? `· Bike: ${String(ab.RegistrationNumber)}` : ''}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-mono-num font-bold shrink-0 ${
                            r.AssignmentStatus === 'ASSIGNED' ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {String(r.AssignmentStatus)}
                        </span>
                      </button>
                    );
                  })}
                  {hFilteredRiders.length === 0 && (
                    <div className="p-4 text-center text-xs text-slate-400">No matching riders found.</div>
                  )}
                </div>
              )}

              {hSelectedRider && (
                <div className="rounded-xl bg-[#102139] text-white p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={
                          hSelectedRider.ProfilePhotoFileID
                            ? getSecureFileUrl(String(hSelectedRider.ProfilePhotoFileID), 'admin')
                            : '/assets/images/rider_avatar_default_1794775314769.jpg'
                        }
                        alt={String(hSelectedRider.FullName)}
                        className="w-14 h-14 rounded-xl object-cover border-2 border-[#16C5AC] bg-white shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div>
                        <div className="font-display font-bold text-base">{String(hSelectedRider.FullName)}</div>
                        <div className="text-xs font-mono-num text-[#16C5AC]">
                          {String(hSelectedRider.RiderID)} · {String(hSelectedRider.Mobile)}
                        </div>
                        <div className="text-xs text-slate-300 mt-0.5">
                          Status: {String(hSelectedRider.Status)} · Assignment: {String(hSelectedRider.AssignmentStatus)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHSelectedRiderId('');
                        setHRiderQuery('');
                      }}
                      className="text-xs text-slate-300 underline"
                    >
                      Change
                    </button>
                  </div>

                  {(() => {
                    const ab = hSelectedRider.AssignedBike as Record<string, unknown> | null;
                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10 text-xs">
                        <div>
                          <span className="text-slate-400 block">Project</span>
                          <b>{String(hSelectedRider.Project || '-')}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Work Location</span>
                          <b>{String(hSelectedRider.WorkLocation || '-')}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Current Bike</span>
                          <b className="font-mono-num">{ab ? `${ab.BikeID} · ${ab.RegistrationNumber}` : 'None'}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Bike Brand</span>
                          <b>{String(ab?.BikeBrand || hSelectedRider.BikeBrand || '-')}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Bike Owner</span>
                          <b>{String(ab?.BikeOwner || hSelectedRider.BikeOwner || '-')}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Assignment Status</span>
                          <b>{String(hSelectedRider.AssignmentStatus)}</b>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {hSelectedRider?.AssignmentStatus === 'ASSIGNED' && (
                <div className="p-4 rounded-xl bg-red-600 text-white font-display font-bold text-sm flex items-center gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>{t.alreadyHasBike}</span>
                </div>
              )}
            </section>

            {/* Section B: Bike & Assignment Details */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-display font-bold text-base text-[#102139]">2. Bike &amp; Handover Details</h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Project</label>
                  <select
                    value={hForm.Project}
                    onChange={(e) => setHForm({ ...hForm, Project: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Select Project --</option>
                    {HANDOVER_PROJECTS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Work Location</label>
                  <select
                    value={hForm.WorkLocation}
                    onChange={(e) => setHForm({ ...hForm, WorkLocation: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Select Work Location --</option>
                    {dropdowns.workLocations.map((loc) => (
                      <option key={loc} value={loc}>{loc}</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    {t.selectAvailableBike} ({availableBikes.length})
                  </label>
                  <input
                    type="text"
                    value={hBikeQuery}
                    onChange={(e) => setHBikeQuery(e.target.value)}
                    placeholder={t.searchAvailableBike}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                  <select
                    value={hForm.BikeID}
                    onChange={(e) => handleSelectHandoverBike(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white font-medium"
                  >
                    <option value="">-- Choose Available Bike --</option>
                    {filteredAvailableBikes.map((b) => (
                      <option key={String(b.BikeID)} value={String(b.BikeID)}>
                        {String(b.RegistrationNumber || 'No Plate')} · {String(b.BikeBrand)} ({String(b.BikeID)}) — {String(b.BikeOwner)}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    const selBike = availableBikes.find((b) => String(b.BikeID) === hForm.BikeID);
                    if (!selBike) return null;
                    const mStatus = String(selBike.Mulkiya_Status || 'NOT_UPLOADED');
                    return (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-600">Selected Bike Mulkiya:</span>
                          <StatusBadge status={mStatus} size="xs" />
                        </div>
                        <div className="font-mono-num text-slate-600">
                          Exp: <strong>{String(selBike.MulkiyaExpiry || 'Not Set')}</strong>
                          {typeof selBike.Days_To_Expiry === 'number' && (
                            <span className="ml-1.5">({formatDaysRemainingLabel(selBike.Days_To_Expiry)})</span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Bike Brand</label>
                  <select
                    value={hForm.BikeBrand}
                    onChange={(e) => setHForm({ ...hForm, BikeBrand: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Select Brand --</option>
                    {dropdowns.bikeBrands.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Bike Owner</label>
                  <select
                    value={hForm.BikeOwner}
                    onChange={(e) => setHForm({ ...hForm, BikeOwner: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Select Owner --</option>
                    {dropdowns.bikeOwners.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Mulkiya Given</label>
                  <div className="grid grid-cols-2 gap-2">
                    {['Yes', 'No'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setHForm({ ...hForm, MulkiyaGiven: opt })}
                        className={`h-11 rounded-xl text-sm font-bold border ${
                          hForm.MulkiyaGiven === opt
                            ? 'bg-[#102139] text-white border-[#102139]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {opt === 'Yes' ? t.yes : t.no}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Helmet Given</label>
                  <div className="grid grid-cols-2 gap-2">
                    {['Yes', 'No'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setHForm({ ...hForm, HelmetGiven: opt })}
                        className={`h-11 rounded-xl text-sm font-bold border ${
                          hForm.HelmetGiven === opt
                            ? 'bg-[#102139] text-white border-[#102139]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {opt === 'Yes' ? t.yes : t.no}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Handover Date (UAE)</label>
                  <input
                    type="date"
                    value={hForm.HandoverDate}
                    onChange={(e) => setHForm({ ...hForm, HandoverDate: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Handover Time (UAE)</label>
                  <input
                    type="time"
                    value={hForm.HandoverTime}
                    onChange={(e) => setHForm({ ...hForm, HandoverTime: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>

                <div className="md:col-span-2 space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">Bike Photo</label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                      <Camera className="w-4 h-4 text-[#16C5AC]" />
                      <span>{t.clickPhoto}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => encodeSingleFile(e.target.files?.[0], setHPhoto)}
                      />
                    </label>
                    <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                      <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
                      <span>{t.uploadPhoto}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => encodeSingleFile(e.target.files?.[0], setHPhoto)}
                      />
                    </label>
                  </div>
                  {hPhoto && (
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      {hPhoto.previewUrl && <img src={hPhoto.previewUrl} alt="Handover" className="w-14 h-14 rounded-lg object-cover" />}
                      <span className="text-xs font-mono-num flex-1 truncate">{hPhoto.FileName}</span>
                      <button type="button" onClick={() => setHPhoto(null)} className="text-red-600 p-1">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks</label>
                  <textarea
                    rows={2}
                    value={hForm.Remarks}
                    onChange={(e) => setHForm({ ...hForm, Remarks: e.target.value })}
                    placeholder="Optional handover remarks..."
                    className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || hSelectedRider?.AssignmentStatus === 'ASSIGNED'}
                className="w-full h-12 rounded-xl bg-[#102139] text-white font-display font-bold text-sm hover:bg-[#193256] disabled:opacity-50"
              >
                {submitting ? 'Submitting Handover...' : t.handoverSubmit}
              </button>
            </section>
          </form>
        )}

        {/* ==================== 2. RECEIVING FORM ==================== */}
        {activeTab === 'receiving' && (
          <form onSubmit={submitReceiving} noValidate className="space-y-5">
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-display font-bold text-base text-[#102139]">1. Rider Search</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rRiderQuery}
                  onChange={(e) => {
                    setRRiderQuery(e.target.value);
                    if (rSelectedRiderId) setRSelectedRiderId('');
                  }}
                  placeholder={t.riderSearchPlaceholder}
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                />
              </div>

              {!rSelectedRider && (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {rFilteredRiders.map((r) => {
                    const ab = r.AssignedBike as Record<string, unknown> | null;
                    return (
                      <button
                        key={String(r.RiderID)}
                        type="button"
                        onClick={() => {
                          setRSelectedRiderId(String(r.RiderID));
                          setRRiderQuery(`${String(r.FullName)} (${String(r.RiderID)})`);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={
                              r.ProfilePhotoFileID
                                ? getSecureFileUrl(String(r.ProfilePhotoFileID), 'admin')
                                : '/assets/images/rider_avatar_default_1794775314769.jpg'
                            }
                            alt={String(r.FullName)}
                            className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-[#102139] truncate">{String(r.FullName)}</div>
                            <div className="text-xs text-slate-500 font-mono-num">
                              {String(r.RiderID)} · {ab ? `Bike ${String(ab.RegistrationNumber)}` : 'No active bike'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-mono-num font-bold shrink-0 ${
                            ab ? 'text-[#16C5AC]' : 'text-slate-400'
                          }`}
                        >
                          {ab ? String(ab.RegistrationNumber) : 'NONE'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {rSelectedRider && (
                <div className="rounded-xl bg-[#102139] text-white p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={
                          rSelectedRider.ProfilePhotoFileID
                            ? getSecureFileUrl(String(rSelectedRider.ProfilePhotoFileID), 'admin')
                            : '/assets/images/rider_avatar_default_1794775314769.jpg'
                        }
                        alt={String(rSelectedRider.FullName)}
                        className="w-14 h-14 rounded-xl object-cover border-2 border-[#16C5AC] bg-white shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div>
                        <div className="font-display font-bold text-base">{String(rSelectedRider.FullName)}</div>
                        <div className="text-xs font-mono-num text-[#16C5AC]">
                          {String(rSelectedRider.RiderID)} · {String(rSelectedRider.Mobile)}
                        </div>
                        <div className="text-xs text-slate-300">
                          {String(rSelectedRider.Project || '-')} · {String(rSelectedRider.WorkLocation || '-')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRSelectedRiderId('');
                        setRRiderQuery('');
                      }}
                      className="text-xs text-slate-300 underline"
                    >
                      Change
                    </button>
                  </div>

                  {(() => {
                    const ab = rSelectedRider.AssignedBike as Record<string, unknown> | null;
                    if (!ab) return null;
                    return (
                      <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2 pt-2 border-t border-white/10 text-xs">
                        <div>
                          <span className="text-slate-400 block">Assigned Bike No.</span>
                          <b className="font-mono-num text-[#16C5AC]">{String(ab.RegistrationNumber)} ({String(ab.BikeID)})</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Bike Brand</span>
                          <b>{String(ab.BikeBrand || '-')}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Bike Owner</span>
                          <b>{String(ab.BikeOwner || '-')}</b>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {rSelectedRider && !rSelectedRider.AssignedBike && (
                <div className="p-4 rounded-xl bg-red-600 text-white font-display font-bold text-sm flex items-center gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>{t.noBikeAssigned}</span>
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
              <h2 className="font-display font-bold text-base text-[#102139]">2. Return Checklist &amp; Condition</h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Receiving Date</label>
                  <input
                    type="date"
                    value={rForm.ReceivingDate}
                    onChange={(e) => setRForm({ ...rForm, ReceivingDate: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Receiving Time</label>
                  <input
                    type="time"
                    value={rForm.ReceivingTime}
                    onChange={(e) => setRForm({ ...rForm, ReceivingTime: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Mulkiya Returned</label>
                  <div className="grid grid-cols-2 gap-2">
                    {['Yes', 'No'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setRForm({ ...rForm, MulkiyaReturned: opt })}
                        className={`h-11 rounded-xl text-sm font-bold border ${
                          rForm.MulkiyaReturned === opt
                            ? 'bg-[#102139] text-white border-[#102139]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {opt === 'Yes' ? t.yes : t.no}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Helmet Returned</label>
                  <div className="grid grid-cols-2 gap-2">
                    {['Yes', 'No'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setRForm({ ...rForm, HelmetReturned: opt })}
                        className={`h-11 rounded-xl text-sm font-bold border ${
                          rForm.HelmetReturned === opt
                            ? 'bg-[#102139] text-white border-[#102139]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {opt === 'Yes' ? t.yes : t.no}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Bike Condition</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {['Good', 'Minor Damage', 'Major Damage', 'Not Working'].map((cond) => (
                    <button
                      key={cond}
                      type="button"
                      onClick={() => setRForm({ ...rForm, BikeCondition: cond })}
                      className={`h-11 px-2 rounded-xl text-xs font-bold border ${
                        rForm.BikeCondition === cond
                          ? 'bg-[#102139] text-white border-[#102139]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {cond}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Damage Checklist</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {DAMAGE_ITEMS.map((item) => {
                    const checked = rForm.DamageChecklist.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() =>
                          setRForm({ ...rForm, DamageChecklist: toggleMulti(rForm.DamageChecklist, item) })
                        }
                        className={`h-10 px-3 rounded-xl text-xs font-semibold border text-left flex items-center justify-between ${
                          checked ? 'bg-amber-50 border-amber-400 text-amber-900' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <span>{item}</span>
                        <span>{checked ? '✓' : ''}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Missing Items Checklist</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {MISSING_ITEMS.map((item) => {
                    const checked = rForm.MissingItemsChecklist.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() =>
                          setRForm({
                            ...rForm,
                            MissingItemsChecklist: toggleMulti(rForm.MissingItemsChecklist, item),
                          })
                        }
                        className={`h-10 px-3 rounded-xl text-xs font-semibold border text-left flex items-center justify-between ${
                          checked ? 'bg-red-50 border-red-300 text-red-900' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <span>{item}</span>
                        <span>{checked ? '✓' : ''}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Penalty Proposal */}
              <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#102139]">Optional Penalty Proposal</div>
                    <div className="text-xs text-slate-500">
                      Proposal only — Admin must approve in Penalty Management before deduction.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRForm({ ...rForm, PenaltyProposed: !rForm.PenaltyProposed })}
                    className={`px-4 h-10 rounded-xl text-xs font-bold shrink-0 ${
                      rForm.PenaltyProposed ? 'bg-red-600 text-white' : 'bg-white border border-slate-300 text-slate-700'
                    }`}
                  >
                    {rForm.PenaltyProposed ? 'Penalty ON' : 'Penalty OFF'}
                  </button>
                </div>
                {rForm.PenaltyProposed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Penalty Amount (AED)</label>
                      <input
                        type="number"
                        min={0}
                        value={rForm.PenaltyAmount}
                        onChange={(e) => setRForm({ ...rForm, PenaltyAmount: e.target.value })}
                        placeholder="e.g. 150"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Penalty Reason</label>
                      <input
                        type="text"
                        value={rForm.PenaltyReason}
                        onChange={(e) => setRForm({ ...rForm, PenaltyReason: e.target.value })}
                        placeholder="e.g. Missing helmet & broken mirror"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Next Bike Status + Conditional Parking Location */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Next Bike Status</label>
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
                    {[
                      { val: 'PARKING', label: 'Parking' },
                      { val: 'AVAILABLE', label: 'Available' },
                      { val: 'MAINTENANCE', label: 'Maintenance' },
                    ].map((st) => (
                      <button
                        key={st.val}
                        type="button"
                        onClick={() => setRForm({ ...rForm, NextBikeStatus: st.val })}
                        className={`h-11 rounded-xl text-xs font-bold border ${
                          rForm.NextBikeStatus === st.val
                            ? 'bg-[#102139] text-white border-[#102139]'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {rForm.NextBikeStatus === 'PARKING' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Parking Location</label>
                    <select
                      value={rForm.ParkingLocation}
                      onChange={(e) => setRForm({ ...rForm, ParkingLocation: e.target.value })}
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {PARKING_LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>{loc}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Receiving Photos */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-600">Bike Photos</label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                    <Camera className="w-4 h-4 text-[#16C5AC]" />
                    <span>{t.clickPhoto}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => encodeMultipleFiles(e.target.files, (items) => setRPhotos((p) => [...p, ...items]))}
                    />
                  </label>
                  <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
                    <span>{t.uploadPhoto}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => encodeMultipleFiles(e.target.files, (items) => setRPhotos((p) => [...p, ...items]))}
                    />
                  </label>
                </div>
                {rPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {rPhotos.map((p, idx) => (
                      <div key={idx} className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200">
                        {p.previewUrl && <img src={p.previewUrl} alt="Receiving" className="w-full h-full object-cover" />}
                        <button
                          type="button"
                          onClick={() => setRPhotos(rPhotos.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center text-xs"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks</label>
                <textarea
                  rows={2}
                  value={rForm.Remarks}
                  onChange={(e) => setRForm({ ...rForm, Remarks: e.target.value })}
                  placeholder="Optional receiving remarks..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || (rSelectedRider !== null && !rSelectedRider.AssignedBike)}
                className="w-full h-12 rounded-xl bg-[#102139] text-white font-display font-bold text-sm hover:bg-[#193256] disabled:opacity-50"
              >
                {submitting ? 'Submitting Receiving...' : t.receivingSubmit}
              </button>
            </section>
          </form>
        )}

        {/* ==================== 3. ADD NEW BIKE FORM ==================== */}
        {activeTab === 'addBike' && (
          <form onSubmit={submitAddBike} noValidate className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-[#102139]">Register New Fleet Bike</h2>
              <span className="text-xs font-mono-num text-[#16C5AC] font-bold">Never auto-assigns to riders</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Bike ID (Auto-generated)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={bForm.BikeID}
                    onChange={(e) => setBForm({ ...bForm, BikeID: e.target.value.toUpperCase() })}
                    className="flex-1 h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => setBForm({ ...bForm, BikeID: makeSuggestedBikeId() })}
                    className="px-3 h-11 rounded-xl border border-slate-200 text-xs font-bold"
                  >
                    New ID
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Registration Number (Plate)</label>
                <input
                  type="text"
                  value={bForm.RegistrationNumber}
                  onChange={(e) => setBForm({ ...bForm, RegistrationNumber: e.target.value.toUpperCase() })}
                  placeholder="e.g. DXB 99412"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Bike Brand</label>
                <select
                  value={bForm.BikeBrand}
                  onChange={(e) => setBForm({ ...bForm, BikeBrand: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">-- Select Bike Brand --</option>
                  {dropdowns.bikeBrands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Bike Model</label>
                <input
                  type="text"
                  value={bForm.BikeModel}
                  onChange={(e) => setBForm({ ...bForm, BikeModel: e.target.value })}
                  placeholder="e.g. CG150"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Chassis Number</label>
                <input
                  type="text"
                  value={bForm.ChassisNumber}
                  onChange={(e) => setBForm({ ...bForm, ChassisNumber: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Engine Number</label>
                <input
                  type="text"
                  value={bForm.EngineNumber}
                  onChange={(e) => setBForm({ ...bForm, EngineNumber: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Current KM</label>
                <input
                  type="number"
                  min={0}
                  value={bForm.CurrentKM}
                  onChange={(e) => setBForm({ ...bForm, CurrentKM: e.target.value })}
                  placeholder="0"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Bike Owner</label>
                <select
                  value={bForm.BikeOwner}
                  onChange={(e) => setBForm({ ...bForm, BikeOwner: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">-- Select Bike Owner --</option>
                  {dropdowns.bikeOwners.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Current Location</label>
                <select
                  value={bForm.WorkLocation}
                  onChange={(e) => setBForm({ ...bForm, WorkLocation: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">-- Select Location --</option>
                  {dropdowns.workLocations.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Initial Bike Status</label>
                <select
                  value={bForm.BikeStatus}
                  onChange={(e) => setBForm({ ...bForm, BikeStatus: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
                >
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="PARKING">PARKING</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Mulkiya Expiry Date</label>
                <input
                  type="date"
                  value={bForm.MulkiyaExpiry}
                  onChange={(e) => setBForm({ ...bForm, MulkiyaExpiry: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="block text-xs font-semibold text-slate-600">
                  Mulkiya Document Upload (Stored privately in Google Drive)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                    <Camera className="w-4 h-4 text-[#16C5AC]" />
                    <span>Camera Option</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => encodeSingleFile(e.target.files?.[0], setBMulkiya)}
                    />
                  </label>
                  <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
                    <span>Gallery / File Option</span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => encodeSingleFile(e.target.files?.[0], setBMulkiya)}
                    />
                  </label>
                </div>
                {bMulkiya && (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    {bMulkiya.previewUrl && <img src={bMulkiya.previewUrl} alt="Mulkiya" className="w-14 h-14 rounded-lg object-cover" />}
                    <span className="text-xs font-mono-num flex-1 truncate">{bMulkiya.FileName}</span>
                    <button type="button" onClick={() => setBMulkiya(null)} className="text-red-600 p-1">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 rounded-xl bg-[#102139] text-white font-display font-bold text-sm hover:bg-[#193256] disabled:opacity-50"
            >
              {submitting ? 'Saving Bike...' : t.addBikeSubmit}
            </button>
          </form>
        )}

        {/* ==================== 4. BIKE INSPECTION / MAINTENANCE FORM ==================== */}
        {activeTab === 'inspection' && (
          <form onSubmit={submitInspection} noValidate className="space-y-5">
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-display font-bold text-base text-[#102139]">1. Search Bike</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={iBikeQuery}
                  onChange={(e) => {
                    setIBikeQuery(e.target.value);
                    if (iSelectedBikeId) setISelectedBikeId('');
                  }}
                  placeholder="Search by Bike ID or Registration Number..."
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                />
              </div>

              {!iSelectedBike && (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {filteredAllBikes.map((b) => (
                    <button
                      key={String(b.BikeID)}
                      type="button"
                      onClick={() => {
                        setISelectedBikeId(String(b.BikeID));
                        setIBikeQuery(`${String(b.RegistrationNumber || b.BikeID)} (${String(b.BikeID)})`);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <Bike className="w-5 h-5 text-[#16C5AC] shrink-0" />
                        <div>
                          <div className="font-mono-num font-bold text-sm text-[#102139]">
                            {String(b.RegistrationNumber || 'No Plate')} · {String(b.BikeID)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {String(b.BikeBrand)} {String(b.BikeModel)} · {String(b.WorkLocation)}
                          </div>
                        </div>
                      </div>
                      <StatusBadge status={String(b.BikeStatus)} size="xs" />
                    </button>
                  ))}
                </div>
              )}

              {iSelectedBike && (
                <div className="rounded-xl bg-[#102139] text-white p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-display font-bold text-base">
                        {String(iSelectedBike.BikeBrand)} {String(iSelectedBike.BikeModel)}
                      </div>
                      <div className="font-mono-num text-xs text-[#16C5AC]">
                        {String(iSelectedBike.BikeID)} · {String(iSelectedBike.RegistrationNumber)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setISelectedBikeId('');
                        setIBikeQuery('');
                      }}
                      className="text-xs text-slate-300 underline"
                    >
                      Change
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10 text-xs">
                    <div><span className="text-slate-400 block mb-0.5">Bike Status</span><StatusBadge status={String(iSelectedBike.BikeStatus)} size="xs" /></div>
                    <div><span className="text-slate-400 block mb-0.5">Mulkiya</span><StatusBadge status={String(iSelectedBike.Mulkiya_Status || 'NOT_UPLOADED')} size="xs" /></div>
                    <div><span className="text-slate-400 block">Owner</span><b>{String(iSelectedBike.BikeOwner || '-')}</b></div>
                    <div><span className="text-slate-400 block">Current KM</span><b className="font-mono-num">{String(iSelectedBike.CurrentKM || 0)}</b></div>
                  </div>
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
              <h2 className="font-display font-bold text-base text-[#102139]">2. Inspection &amp; Maintenance Details</h2>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Inspection Result</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {INSPECTION_RESULTS.map((resOpt) => (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() =>
                        setIForm({
                          ...iForm,
                          InspectionResult: resOpt,
                          NextBikeStatus: resOpt === 'Maintenance Required' || resOpt === 'Major Damage' ? 'MAINTENANCE' : iForm.NextBikeStatus,
                        })
                      }
                      className={`h-11 px-2 rounded-xl text-xs font-bold border ${
                        iForm.InspectionResult === resOpt
                          ? 'bg-[#102139] text-white border-[#102139]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {resOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Issue Checklist</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {INSPECTION_ISSUES.map((issue) => {
                    const checked = iForm.IssueChecklist.includes(issue);
                    return (
                      <button
                        key={issue}
                        type="button"
                        onClick={() => setIForm({ ...iForm, IssueChecklist: toggleMulti(iForm.IssueChecklist, issue) })}
                        className={`h-10 px-3 rounded-xl text-xs font-semibold border text-left flex items-center justify-between ${
                          checked ? 'bg-red-50 border-red-300 text-red-900' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <span>{issue}</span>
                        <span>{checked ? '✓' : ''}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={iForm.Description}
                  onChange={(e) => setIForm({ ...iForm, Description: e.target.value })}
                  placeholder="Describe mechanical or body findings..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks</label>
                <input
                  type="text"
                  value={iForm.Remarks}
                  onChange={(e) => setIForm({ ...iForm, Remarks: e.target.value })}
                  placeholder="Optional inspection remarks..."
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-600">Inspection Photos</label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                    <Camera className="w-4 h-4 text-[#16C5AC]" />
                    <span>{t.clickPhoto}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => encodeMultipleFiles(e.target.files, (items) => setIPhotos((p) => [...p, ...items]))}
                    />
                  </label>
                  <label className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
                    <span>{t.uploadPhoto}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => encodeMultipleFiles(e.target.files, (items) => setIPhotos((p) => [...p, ...items]))}
                    />
                  </label>
                </div>
                {iPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {iPhotos.map((p, idx) => (
                      <div key={idx} className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200">
                        {p.previewUrl && <img src={p.previewUrl} alt="Inspection" className="w-full h-full object-cover" />}
                        <button
                          type="button"
                          onClick={() => setIPhotos(iPhotos.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center text-xs"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Next Bike Status</label>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
                  {(['AVAILABLE', 'MAINTENANCE', 'PARKING'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setIForm({ ...iForm, NextBikeStatus: st })}
                      className={`h-11 rounded-xl text-xs font-bold border ${
                        iForm.NextBikeStatus === st
                          ? 'bg-[#102139] text-white border-[#102139]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                {iForm.NextBikeStatus === 'MAINTENANCE' && (
                  <p className="text-xs text-amber-700 mt-1.5">
                    Maintenance bikes are hidden from Handover until an Admin marks them AVAILABLE after maintenance.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-[#102139] text-white font-display font-bold text-sm hover:bg-[#193256] disabled:opacity-50"
              >
                {submitting ? 'Saving Inspection...' : t.inspectionSubmit}
              </button>
            </section>
          </form>
        )}
      </main>
    </div>
  );
}
