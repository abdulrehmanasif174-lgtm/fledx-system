import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Bike,
  Camera,
  CheckCircle2,
  ClipboardList,
  Droplets,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Gavel,
  Globe,
  Home,
  Image as ImageIcon,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Navigation,
  ExternalLink,
  Package,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Upload,
  User,
  Video,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Download,
  Smartphone,
} from 'lucide-react';
import { getCurrentGpsLocation, type LocationData } from '../utils/location.ts';
import { doesPartMatchBikeBrand, getPartBikeBrand } from '../utils/bikeBrandParts.ts';
import {
  callFledxApi,
  fileToBase64,
  getRiderToken,
  getSecureFileUrl,
  setRiderToken,
} from '../services/fledxClient.ts';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallBanner.tsx';
import { useActivePolling } from '../hooks/useActivePolling.ts';
import { OilInvoiceModal } from './OilInvoiceModal.tsx';
import MulkiyaDocumentViewer from './MulkiyaDocumentViewer.tsx';
import StatusBadge from './StatusBadge.tsx';
import { formatDaysRemainingLabel } from '../utils/statusConfig.ts';
import {
  getRingtoneStyle,
  initAudioUnlock,
  isRingtoneEnabled,
  playNotificationRingtone,
  type RingtoneStyle,
  setRingtoneEnabled,
  setRingtoneStyle,
} from '../utils/notificationSound.ts';

type Lang = 'en' | 'ar';
type AuthScreen = 'splash' | 'login' | 'register' | 'pending' | 'main';
type MainTab = 'home' | 'bike' | 'oil' | 'profile';
type OverlayScreen =
  | null
  | 'documents'
  | 'mulkiya'
  | 'oilHistory'
  | 'parts'
  | 'penalties'
  | 'requests'
  | 'notifications'
  | 'chat'
  | 'teamContacts'
  | 'settings';

const TRANSLATIONS: Record<Lang, Record<string, string>> = {
  en: {
    brand: 'FLEDX',
    subtitle: 'Rider Portal',
    home: 'Home',
    myBike: 'My Bike',
    oilChange: 'Oil Change',
    myProfile: 'My Profile',
    myDocuments: 'My Documents',
    mulkiya: 'Mulkiya',
    partsAndRepairs: 'Bike Parts & Repairs',
    myPenalties: 'My Penalties',
    myRequests: 'My Requests',
    notifications: 'Notifications',
    liveChat: 'Live Chat / Support',
    language: 'Language',
    logout: 'Logout',
    welcome: 'Welcome',
    noBike: 'No bike currently assigned. Please contact Admin.',
    loginTitle: 'Rider Sign In',
    riderId: 'Rider ID',
    pin: 'PIN',
    loginBtn: 'Sign In',
    registerLink: 'New Rider? Register Here',
    forgotPin: 'Forgot PIN / Contact Admin',
    submitReg: 'Submit Registration',
    backToLogin: 'Already have an account? Login',
    saveChanges: 'Save Changes',
    submitOil: 'Submit Oil Change Request',
    teamContacts: 'FLEDX Team Contacts',
    whatsapp: 'WhatsApp',
    call: 'Call',
  },
  ar: {
    brand: 'فليدكس',
    subtitle: 'بوابة السائق',
    home: 'الرئيسية',
    myBike: 'دراجتي',
    oilChange: 'تغيير الزيت',
    myProfile: 'ملفي',
    myDocuments: 'مستنداتي',
    mulkiya: 'الملكية',
    partsAndRepairs: 'قطع غيار الدراجة',
    myPenalties: 'المخالفات والغرامات',
    myRequests: 'طلباتي',
    notifications: 'الإشعارات',
    liveChat: 'الدعم المباشر',
    language: 'اللغة',
    logout: 'تسجيل الخروج',
    welcome: 'مرحباً',
    noBike: 'لا توجد دراجة مخصصة حالياً. يرجى التواصل مع الإدارة.',
    loginTitle: 'تسجيل دخول السائق',
    riderId: 'رقم السائق',
    pin: 'الرمز السري',
    loginBtn: 'دخول',
    registerLink: 'سائق جديد؟ سجل هنا',
    forgotPin: 'نسيت الرمز؟ تواصل مع الإدارة',
    submitReg: 'إرسال طلب التسجيل',
    backToLogin: 'لديك حساب بالفعل؟ تسجيل الدخول',
    saveChanges: 'حفظ التغييرات',
    submitOil: 'إرسال طلب تغيير الزيت',
    teamContacts: 'جهات اتصال فريق فليدكس',
    whatsapp: 'واتساب',
    call: 'اتصال',
  },
};

function StatusLabel({ status }: { status: string }) {
  return <StatusBadge status={status} size="xs" />;
}

export default function RiderMobileApp() {
  const [lang, setLang] = useState<Lang>('en');
  const [authScreen, setAuthScreen] = useState<AuthScreen>('splash');
  const [tab, setTab] = useState<MainTab>('home');
  const [overlay, setOverlay] = useState<OverlayScreen>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [rider, setRider] = useState<Record<string, unknown> | null>(null);
  const [assignedBike, setAssignedBike] = useState<Record<string, unknown> | null>(null);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [unreadChat, setUnreadChat] = useState(0);

  const [dropdowns, setDropdowns] = useState<{
    projects: string[];
    bikeBrands: string[];
    bikeOwners: string[];
    workLocations: string[];
  }>({ projects: [], bikeBrands: [], bikeOwners: [], workLocations: [] });

  // Login state
  const [loginId, setLoginId] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  // Registration state
  const [regForm, setRegForm] = useState({
    FullName: '',
    RiderID: '',
    Mobile: '',
    Email: '',
    Project: '',
    BikeBrand: '',
    BikeOwner: '',
    WorkLocation: '',
    BikeNumber: '',
    PIN: '',
    ConfirmPIN: '',
  });
  const [regPhoto, setRegPhoto] = useState<{ base64: string; mimeType: string; fileName: string; previewUrl: string } | null>(null);
  const [regMsg, setRegMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Profile edit state
  const [profileForm, setProfileForm] = useState({
    FullName: '',
    Mobile: '',
    Email: '',
    Project: '',
    BikeBrand: '',
    BikeOwner: '',
    WorkLocation: '',
  });
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Documents state
  const [myDocs, setMyDocs] = useState<Array<Record<string, unknown>>>([]);
  const [docUploadType, setDocUploadType] = useState<'EMIRATES_ID' | 'DRIVING_LICENCE' | null>(null);
  const [docExpiry, setDocExpiry] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string>('');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<{
    fileId: string;
    title: string;
    subtitle?: string;
    expiryDate?: string;
    expiryStatus?: string;
    daysRemaining?: number | null;
  } | null>(null);

  // Mulkiya state
  const [mulkiyaData, setMulkiyaData] = useState<{
    ok: boolean;
    message?: string;
    BikeID?: string;
    RegistrationNumber?: string;
    MulkiyaExpiry?: string;
    Mulkiya_Expiry_Date?: string;
    MulkiyaFileID?: string;
    HasMulkiya?: boolean;
    Mulkiya_Status?: string;
    Days_To_Expiry?: number | null;
  } | null>(null);

  // Oil change state
  const [oilStatus, setOilStatus] = useState<Record<string, unknown> | null>(null);
  const [oilKmInput, setOilKmInput] = useState('');
  const [oilAttachedFiles, setOilAttachedFiles] = useState<
    Array<{ base64: string; fileName: string; mimeType: string; preview: string }>
  >([]);
  const [attachingOilId, setAttachingOilId] = useState<string | null>(null);
  const [submittingOil, setSubmittingOil] = useState(false);
  const [oilHistory, setOilHistory] = useState<Array<Record<string, unknown>>>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<Record<string, unknown> | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [syncInfo, setSyncInfo] = useState<{ syncState: string; lastSyncedAt?: string; lastSyncError?: string }>({
    syncState: 'CONNECTED',
  });

  // Requests state
  const [requests, setRequests] = useState<Array<Record<string, unknown>>>([]);
  const [reqType, setReqType] = useState('Bike Maintenance');
  const [reqDesc, setReqDesc] = useState('');

  // Penalties state
  const [myPenalties, setMyPenalties] = useState<Array<Record<string, unknown>>>([]);
  const [penaltySummary, setPenaltySummary] = useState<{
    totalCount: number;
    pendingCount: number;
    pendingAmountAED: number;
    approvedCount: number;
    approvedAmountAED: number;
    unpaidBalanceAED: number;
    paidAmountAED: number;
    rejectedCount: number;
    cancelledCount: number;
    disputedCount: number;
    paidCount: number;
    unpaidCount: number;
    partiallyPaidCount: number;
  }>({
    totalCount: 0,
    pendingCount: 0,
    pendingAmountAED: 0,
    approvedCount: 0,
    approvedAmountAED: 0,
    unpaidBalanceAED: 0,
    paidAmountAED: 0,
    rejectedCount: 0,
    cancelledCount: 0,
    disputedCount: 0,
    paidCount: 0,
    unpaidCount: 0,
    partiallyPaidCount: 0,
  });
  const [penaltyStatusFilter, setPenaltyStatusFilter] = useState('ALL');
  const [penaltySearch, setPenaltySearch] = useState('');
  const [penaltyFromDate, setPenaltyFromDate] = useState('');
  const [penaltyToDate, setPenaltyToDate] = useState('');
  const [loadingPenalties, setLoadingPenalties] = useState(false);

  // Parts Catalogue, Part Requests & Repair Requests state
  const [partsCatalogue, setPartsCatalogue] = useState<Array<Record<string, unknown>>>([]);
  const bikeFilteredParts = assignedBike?.BikeBrand
    ? partsCatalogue.filter((p) => doesPartMatchBikeBrand(p, assignedBike.BikeBrand, { allowUniversal: false }))
    : [];
  const [myPartRequests, setMyPartRequests] = useState<Array<Record<string, unknown>>>([]);
  const [myRepairRequests, setMyRepairRequests] = useState<Array<Record<string, unknown>>>([]);
  const [partsSubTab, setPartsSubTab] = useState<'catalogue' | 'submit' | 'myRequests'>('catalogue');
  const [partsSearch, setPartsSearch] = useState('');
  const [partsCategoryFilter, setPartsCategoryFilter] = useState('ALL');
  const [partSubmitMode, setPartSubmitMode] = useState<'CATALOGUE_PART' | 'GENERAL_REPAIR'>('CATALOGUE_PART');
  const [selectedCataloguePartId, setSelectedCataloguePartId] = useState('');
  const [selectedRequestParts, setSelectedRequestParts] = useState<
    Array<{ Part_ID: string; Part_Name: string; Category: string; Quantity: number }>
  >([]);
  const [requestPartSearch, setRequestPartSearch] = useState('');
  const [proposedPartCategory, setProposedPartCategory] = useState('Brakes');
  const [repairSummary, setRepairSummary] = useState('');
  const [partProblemDesc, setPartProblemDesc] = useState('');
  const [partReqPhoto, setPartReqPhoto] = useState<{
    base64: string;
    mimeType: string;
    fileName: string;
    previewUrl: string;
  } | null>(null);
  const [submittingPartReq, setSubmittingPartReq] = useState(false);

  // Notifications & Ringtone state
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isRingtoneEnabled());
  const [ringStyle, setRingStyle] = useState<RingtoneStyle>(() => getRingtoneStyle());
  const [liveAlertBanner, setLiveAlertBanner] = useState<{
    id: string;
    title: string;
    message: string;
    type: string;
  } | null>(null);
  const pollInitializedRef = useRef(false);
  const prevNotifCountRef = useRef(0);
  const prevChatCountRef = useRef(0);
  const lastAlertIdRef = useRef('');

  // Chat state
  const [chatMessages, setChatMessages] = useState<Array<Record<string, unknown>>>([]);
  const [chatText, setChatText] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Team contacts state
  const [teamContacts, setTeamContacts] = useState<Array<Record<string, unknown>>>([]);

  const loadTeamContacts = async () => {
    const res = await callFledxApi<Array<Record<string, unknown>>>('getTeamContacts', {}, 'rider');
    if (res.success && Array.isArray(res.data)) setTeamContacts(res.data);
  };

  // Emergency state
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyType, setEmergencyType] = useState('Bike Breakdown');
  const [emergencyDesc, setEmergencyDesc] = useState('');
  const [emergencyFile, setEmergencyFile] = useState<{ base64: string; mimeType: string; fileName: string; previewUrl: string } | null>(null);
  const [submittingEmergency, setSubmittingEmergency] = useState(false);
  const [emergencyLocation, setEmergencyLocation] = useState<LocationData | null>(null);
  const [gettingEmergencyLocation, setGettingEmergencyLocation] = useState(false);
  const [emergencyLocationError, setEmergencyLocationError] = useState<string | null>(null);

  // Chat location state
  const [chatLocationModalOpen, setChatLocationModalOpen] = useState(false);
  const [chatPendingLocation, setChatPendingLocation] = useState<LocationData | null>(null);
  const [gettingChatLocation, setGettingChatLocation] = useState(false);

  const handleGetEmergencyLocation = async () => {
    setGettingEmergencyLocation(true);
    setEmergencyLocationError(null);
    const res = await getCurrentGpsLocation();
    setGettingEmergencyLocation(false);
    if (res.ok && res.data) {
      setEmergencyLocation(res.data);
      showToast(true, 'Current GPS location attached to emergency SOS.');
    } else {
      setEmergencyLocationError(res.error || 'Could not retrieve GPS coordinates.');
      showToast(false, res.error || 'Could not retrieve GPS location.');
    }
  };

  const handleOpenChatLocation = async () => {
    setGettingChatLocation(true);
    const res = await getCurrentGpsLocation();
    setGettingChatLocation(false);
    if (res.ok && res.data) {
      setChatPendingLocation(res.data);
      setChatLocationModalOpen(true);
    } else {
      showToast(false, res.error || 'Could not retrieve GPS coordinates.');
    }
  };

  const handleConfirmSendChatLocation = async () => {
    if (!chatPendingLocation) return;
    setChatSending(true);
    const res = await callFledxApi<{ message?: string }>(
      'sendChatMessage',
      {
        MessageType: 'LOCATION',
        MessageText: `📍 Shared Location: ${chatPendingLocation.address || `${chatPendingLocation.latitude}, ${chatPendingLocation.longitude}`}`,
        Latitude: chatPendingLocation.latitude,
        Longitude: chatPendingLocation.longitude,
        Address: chatPendingLocation.address,
        GoogleMapsUrl: chatPendingLocation.googleMapsUrl,
      },
      'rider'
    );
    setChatSending(false);
    setChatLocationModalOpen(false);
    setChatPendingLocation(null);
    if (res.success) {
      loadChat();
      showToast(true, 'Location sent to FLEDX support.');
    } else {
      showToast(false, res.message || 'Failed to send location.');
    }
  };

  const handleEmergencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emergencyDesc && !emergencyFile) {
      showToast(false, 'Please enter a description or capture live photo/video.');
      return;
    }
    setSubmittingEmergency(true);
    const res = await callFledxApi<{ message?: string }>(
      'submitEmergencyAlert',
      {
        AlertType: emergencyType,
        Description: emergencyDesc,
        Base64Data: emergencyFile?.base64 || '',
        MimeType: emergencyFile?.mimeType || '',
        FileName: emergencyFile?.fileName || '',
        Latitude: emergencyLocation?.latitude ?? null,
        Longitude: emergencyLocation?.longitude ?? null,
        Accuracy: emergencyLocation?.accuracy ?? null,
        Address: emergencyLocation?.address ?? '',
        LocationTimestamp: emergencyLocation?.timestamp ?? '',
        GoogleMapsUrl: emergencyLocation?.googleMapsUrl ?? '',
      },
      'rider'
    );
    setSubmittingEmergency(false);
    if (res.success) {
      showToast(true, res.message || 'Emergency alert sent successfully!');
      setEmergencyModalOpen(false);
      setEmergencyDesc('');
      setEmergencyFile(null);
      setEmergencyLocation(null);
      setEmergencyLocationError(null);
    } else {
      showToast(false, res.message || 'Failed to send emergency alert.');
    }
  };

  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ar';

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    (async () => {
      const dd = await callFledxApi<typeof dropdowns>('getDropdownData');
      if (dd.success && dd.data) {
        setDropdowns(dd.data);
      }
      const token = getRiderToken();
      if (token) {
        const res = await callFledxApi<{ rider: Record<string, unknown> }>('validateSession', {}, 'rider');
        if (res.success && res.data?.rider) {
          setRider(res.data.rider);
          setAuthScreen('main');
          return;
        }
        setRiderToken('');
      }
      setAuthScreen('login');
    })();
  }, []);

  useEffect(() => {
    const cleanup = initAudioUnlock();
    return cleanup;
  }, []);

  const refreshDashboard = async () => {
    const res = await callFledxApi<{
      rider: Record<string, unknown>;
      assignedBike: Record<string, unknown> | null;
      unreadNotifications: number;
      latestNotification?: Record<string, unknown> | null;
      unreadChatCount: number;
      penaltySummary?: typeof penaltySummary;
    }>('getRiderDashboard', {}, 'rider');
    if (res.success && res.data) {
      setRider(res.data.rider);
      setAssignedBike(res.data.assignedBike);
      if (res.data.penaltySummary) {
        setPenaltySummary(res.data.penaltySummary);
      }
      const newNotifCount = Number(res.data.unreadNotifications || 0);
      const newChatCount = Number(res.data.unreadChatCount || 0);
      const latest = res.data.latestNotification;
      const latestId = latest ? String(latest.NotificationID || '') : '';

      if (pollInitializedRef.current) {
        const hasNewNotif = newNotifCount > prevNotifCountRef.current || (latestId && latestId !== lastAlertIdRef.current);
        const hasNewChat = newChatCount > prevChatCountRef.current;

        if (hasNewNotif && latest) {
          const nType = String(latest.NotificationType || '');
          const isUrgent = nType.includes('URGENT') || nType.includes('EMERGENCY');
          playNotificationRingtone(isUrgent ? 'urgent' : undefined);
          setLiveAlertBanner({
            id: latestId,
            title: String(latest.Title || 'FLEDX Alert'),
            message: String(latest.Message || ''),
            type: nType,
          });
        } else if (hasNewChat) {
          playNotificationRingtone('chime');
        }
      } else {
        pollInitializedRef.current = true;
      }

      prevNotifCountRef.current = newNotifCount;
      prevChatCountRef.current = newChatCount;
      if (latestId) lastAlertIdRef.current = latestId;

      setUnreadNotifs(newNotifCount);
      setUnreadChat(newChatCount);
      setProfileForm({
        FullName: String(res.data.rider.FullName || ''),
        Mobile: String(res.data.rider.Mobile || ''),
        Email: String(res.data.rider.Email || ''),
        Project: String(res.data.rider.Project || ''),
        BikeBrand: String(res.data.rider.BikeBrand || ''),
        BikeOwner: String(res.data.rider.BikeOwner || ''),
        WorkLocation: String(res.data.rider.WorkLocation || ''),
      });
    }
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

  useEffect(() => {
    if (authScreen !== 'main') {
      pollInitializedRef.current = false;
      return;
    }
    refreshDashboard();
    loadDocuments();
    loadMyPenalties();
  }, [authScreen]);

  const dashPolling = useActivePolling(() => {
    refreshDashboard();
    if (overlay === 'penalties') loadMyPenalties();
  }, authScreen === 'main');
  useActivePolling(() => loadChat(), authScreen === 'main' && overlay === 'chat', 10);

  useEffect(() => {
    if (authScreen !== 'main') return;
    if (tab === 'oil') {
      loadOilStatus();
      loadOilHistory();
    }
    if (overlay === 'documents') loadDocuments();
    if (overlay === 'mulkiya') loadMulkiya();
    if (overlay === 'oilHistory') loadOilHistory();
    if (overlay === 'parts') loadPartsAndRepairs();
    if (overlay === 'penalties') loadMyPenalties();
    if (overlay === 'requests') loadRequests();
    if (overlay === 'notifications') loadNotifications();
    if (overlay === 'teamContacts') loadTeamContacts();
    if (overlay === 'chat') {
      loadChat();
    }
  }, [authScreen, tab, overlay]);

  const loadDocuments = async () => {
    const res = await callFledxApi<Array<Record<string, unknown>>>('getMyDocuments', {}, 'rider');
    if (res.success && Array.isArray(res.data)) setMyDocs(res.data);
  };

  const loadMulkiya = async () => {
    const res = await callFledxApi<{
      BikeID: string;
      RegistrationNumber: string;
      MulkiyaExpiry: string;
      Mulkiya_Expiry_Date?: string;
      MulkiyaFileID: string;
      HasMulkiya?: boolean;
      Mulkiya_Status?: string;
      Days_To_Expiry?: number | null;
    }>('getBikeMulkiya', {}, 'rider');
    if (res.success && res.data) {
      setMulkiyaData({ ok: true, ...res.data });
    } else {
      setMulkiyaData({ ok: false, message: res.message });
    }
  };

  const loadOilStatus = async () => {
    const res = await callFledxApi<Record<string, unknown>>('getOilChangeStatus', {}, 'rider');
    if (res.success && res.data) setOilStatus(res.data);
  };

  const loadOilHistory = async () => {
    const res = await callFledxApi<Array<Record<string, unknown>>>('getMyOilChangeRequests', {}, 'rider');
    if (res.success && Array.isArray(res.data)) setOilHistory(res.data);
  };

  const loadPartsAndRepairs = async () => {
    const res = await callFledxApi<{
      partRequests?: Array<Record<string, unknown>>;
      repairRequests?: Array<Record<string, unknown>>;
      catalogue?: Array<Record<string, unknown>>;
    }>('getMyPartsAndRepairRequests', {}, 'rider');
    if (res.success && res.data) {
      if (Array.isArray(res.data.catalogue)) setPartsCatalogue(res.data.catalogue);
      if (Array.isArray(res.data.partRequests)) setMyPartRequests(res.data.partRequests);
      if (Array.isArray(res.data.repairRequests)) setMyRepairRequests(res.data.repairRequests);
    }
  };

  const loadMyPenalties = async () => {
    setLoadingPenalties(true);
    const res = await callFledxApi<{
      riderId: string;
      penalties: Array<Record<string, unknown>>;
      summary: typeof penaltySummary;
    }>('getMyPenalties', {}, 'rider');
    setLoadingPenalties(false);
    if (res.success && res.data) {
      if (Array.isArray(res.data.penalties)) setMyPenalties(res.data.penalties);
      if (res.data.summary) setPenaltySummary(res.data.summary);
    }
  };

  const loadRequests = async () => {
    const res = await callFledxApi<Array<Record<string, unknown>>>('getMyRequests', {}, 'rider');
    if (res.success && Array.isArray(res.data)) setRequests(res.data);
  };

  const loadNotifications = async () => {
    const res = await callFledxApi<Array<Record<string, unknown>>>('getMyNotifications', {}, 'rider');
    if (res.success && Array.isArray(res.data)) setNotifications(res.data);
  };

  const loadChat = async () => {
    const res = await callFledxApi<Array<Record<string, unknown>>>('getMyConversation', {}, 'rider');
    if (res.success && Array.isArray(res.data)) {
      setChatMessages(res.data);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    const res = await callFledxApi<{
      token?: string;
      rider?: Record<string, unknown>;
      status?: string;
    }>('loginRider', { RiderID: loginId, PIN: loginPin });
    setAuthLoading(false);

    if (res.success && res.data?.token) {
      setRiderToken(res.data.token);
      setRider(res.data.rider || null);
      setAuthScreen('main');
      setTab('home');
      setOverlay(null);
    } else if (res.data?.status === 'PENDING') {
      setAuthScreen('pending');
    } else {
      setAuthError(res.message);
    }
  };

  const handleSelectRegPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const enc = await fileToBase64(file);
      setRegPhoto({
        base64: enc.base64,
        mimeType: enc.mimeType,
        fileName: enc.fileName,
        previewUrl: URL.createObjectURL(file),
      });
    } catch (err) {
      setRegMsg({ ok: false, text: err instanceof Error ? err.message : 'Unable to read photo' });
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegMsg(null);
    setAuthLoading(true);
    const payload: Record<string, unknown> = { ...regForm };
    if (regPhoto) {
      payload.PhotoBase64 = regPhoto.base64;
      payload.PhotoMimeType = regPhoto.mimeType;
      payload.PhotoFileName = regPhoto.fileName;
    }
    const res = await callFledxApi('registerRider', payload);
    setAuthLoading(false);
    setRegMsg({ ok: res.success, text: res.message });
    if (res.success) {
      setRegForm({
        FullName: '',
        RiderID: '',
        Mobile: '',
        Email: '',
        Project: '',
        BikeBrand: '',
        BikeOwner: '',
        WorkLocation: '',
        BikeNumber: '',
        PIN: '',
        ConfirmPIN: '',
      });
      setRegPhoto(null);
    }
  };

  const handleLogout = async () => {
    await callFledxApi('logoutRider', {}, 'rider');
    setRiderToken('');
    setRider(null);
    setAssignedBike(null);
    setDrawerOpen(false);
    setOverlay(null);
    setAuthScreen('login');
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await callFledxApi<Record<string, unknown>>('updateRiderProfile', profileForm, 'rider');
    showToast(res.success, res.message);
    if (res.success && res.data) setRider(res.data);
  };

  const handleSelectDocFile = (file: File | undefined) => {
    if (!file) return;
    setDocFile(file);
    if (file.type.startsWith('image/')) {
      setDocPreviewUrl(URL.createObjectURL(file));
    } else {
      setDocPreviewUrl('');
    }
  };

  const handleConfirmDocUpload = async () => {
    if (!docFile || !docUploadType) return;
    setUploadingDoc(true);
    try {
      const encoded = await fileToBase64(docFile);
      const res = await callFledxApi(
        'uploadDocument',
        {
          DocumentType: docUploadType,
          FileName: encoded.fileName,
          MimeType: encoded.mimeType,
          Base64Data: encoded.base64,
          ExpiryDate: docExpiry,
        },
        'rider'
      );
      showToast(res.success, res.message);
      if (res.success) {
        setDocUploadType(null);
        setDocFile(null);
        setDocPreviewUrl('');
        setDocExpiry('');
        loadDocuments();
      }
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmitOilChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingOil) return;
    const bikeObj = (oilStatus?.bike as Record<string, unknown> | undefined) || undefined;
    setSubmittingOil(true);
    try {
      const res = await callFledxApi(
        'submitOilChangeRequest',
        {
          Submitted_Current_KM: Number(oilKmInput),
          BikeID: bikeObj?.BikeID ? String(bikeObj.BikeID) : undefined,
          ...(oilAttachedFiles.length > 0
            ? {
                AttachedFiles: oilAttachedFiles.map((f) => ({
                  Base64Data: f.base64,
                  MimeType: f.mimeType,
                  FileName: f.fileName,
                  FileType: 'OIL_ODOMETER_PHOTO',
                })),
              }
            : {}),
        },
        'rider'
      );
      showToast(res.success, res.message);
      if (res.success) {
        setOilKmInput('');
        setOilAttachedFiles([]);
        await Promise.all([loadOilStatus(), loadOilHistory()]);
      }
    } finally {
      setSubmittingOil(false);
    }
  };

  const renderOilRequestCard = (item: Record<string, unknown>) => {
    const reqId = String(item.Request_ID || item.RequestID || '');
    const wf = String(item.Workflow_Status || item.RequestStatus || 'PENDING_ADMIN_APPROVAL').toUpperCase();
    const submittedKm = Number(item.Submitted_Current_KM ?? item.SubmittedKM ?? 0);
    const lastApprovedKm = Number(item.Last_Approved_Service_KM ?? item.PreviousServiceKM ?? 0);
    const diffKm = Number(item.KM_Difference ?? item.DrivenKM ?? Math.max(0, submittedKm - lastApprovedKm));
    const invoiceFileId = String(item.Invoice_Drive_File_ID || item.InvoiceDriveFileID || '');

    const stageOrder: Record<string, number> = {
      PENDING_ADMIN_APPROVAL: 1,
      REJECTED: 1,
      APPROVED_WAITING_MECHANIC: 2,
      MECHANIC_ACCEPTED: 3,
      SERVICE_IN_PROGRESS: 4,
      COMPLETED_PENDING_ADMIN_VERIFICATION: 5,
      RETURNED_FOR_CORRECTION: 5,
      COMPLETED: 6,
    };
    const currentStep = stageOrder[wf] || 1;
    const timelineSteps = [
      { key: 1, label: 'Submitted' },
      { key: 2, label: wf === 'REJECTED' ? 'Rejected' : 'Admin Approved' },
      { key: 3, label: 'Mech Accepted' },
      { key: 4, label: 'In Service' },
      { key: 5, label: wf === 'RETURNED_FOR_CORRECTION' ? 'Returned' : 'Final Review' },
      { key: 6, label: 'Completed' },
    ];

    return (
      <div key={reqId} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono-num text-xs font-bold text-[#102139]">{reqId}</span>
            <div className="font-mono-num text-[11px] text-slate-400">
              {String(item.Request_Date || String(item.RequestDate || '').slice(0, 10))}{' '}
              {String(item.Request_Time || '')}
            </div>
          </div>
          <StatusLabel status={wf} />
        </div>

        {/* Rider & Bike Identity */}
        <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
          <span>
            <strong className="text-[#102139]">{String(item.RiderFullName || item.Rider_Name || '')}</strong> (
            <span className="font-mono-num">{String(item.Rider_ID || item.RiderID || '')}</span>)
          </span>
          <span>
            {String(item.BikeBrand || 'Bike')} {String(item.BikeModel || '')} ·{' '}
            <strong className="font-mono-num text-[#102139]">
              {String(item.BikeRegistration || item.Registration_Number || item.Bike_ID || '')}
            </strong>
          </span>
        </div>

        {/* KM Metrics */}
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[10px] text-slate-500">Submitted KM</div>
            <div className="font-mono-num font-bold text-[#102139]">{submittedKm.toLocaleString()}</div>
          </div>
          <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[10px] text-slate-500">Last Approved</div>
            <div className="font-mono-num font-bold text-[#102139]">{lastApprovedKm.toLocaleString()}</div>
          </div>
          <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[10px] text-slate-500">Difference</div>
            <div className="font-mono-num font-bold text-[#0F766E]">+{diffKm.toLocaleString()}</div>
          </div>
        </div>

        {/* Stage 1 & 2 & 3 Details */}
        <div className="text-xs space-y-1 text-slate-600 border-t border-slate-100 pt-2">
          <div className="flex flex-wrap justify-between gap-1">
            <span>Admin Approval:</span>
            <span className="font-mono-num font-semibold text-[#102139]">
              {String(item.Admin_Status || 'PENDING')}
              {item.Admin_Approval_Date ? ` · ${String(item.Admin_Approval_Date)}` : ''}
            </span>
          </div>
          {Boolean(item.Rejection_Reason) && (
            <div className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium">
              Rejection Reason: {String(item.Rejection_Reason)}
            </div>
          )}
          {Boolean(item.Mechanic_ID || item.MechanicName) && (
            <div className="flex flex-wrap justify-between gap-1">
              <span>Mechanic:</span>
              <span className="font-semibold text-[#102139]">
                {String(item.MechanicName || item.Mechanic_Name || item.Mechanic_ID)}{' '}
                {item.Mechanic_ID ? `(${String(item.Mechanic_ID)})` : ''}
              </span>
            </div>
          )}
          {Boolean(item.Actual_Service_KM) && (
            <div className="flex flex-wrap justify-between gap-1">
              <span>Actual Service KM:</span>
              <span className="font-mono-num font-bold text-emerald-700">
                {Number(item.Actual_Service_KM).toLocaleString()} KM ({String(item.Service_Completion_Date || '')})
              </span>
            </div>
          )}
          {Boolean(item.Oil_Type) && (
            <div className="flex flex-wrap justify-between gap-1">
              <span>Oil Details:</span>
              <span className="font-semibold text-[#102139]">
                {String(item.Oil_Type)}
                {item.Oil_Quantity ? ` · ${String(item.Oil_Quantity)}` : ''}
              </span>
            </div>
          )}
          {Boolean(item.Service_Remarks) && (
            <div className="text-[11px] text-slate-500">Remarks: {String(item.Service_Remarks)}</div>
          )}
          {(wf === 'COMPLETED_PENDING_ADMIN_VERIFICATION' || wf === 'COMPLETED' || wf === 'RETURNED_FOR_CORRECTION') && (
            <div className="flex flex-wrap justify-between gap-1">
              <span>Final Admin Verification:</span>
              <span className="font-mono-num font-semibold text-[#102139]">
                {String(item.Final_Admin_Status || 'PENDING')}
                {item.Final_Approval_Date ? ` · ${String(item.Final_Approval_Date)}` : ''}
              </span>
            </div>
          )}
          {Boolean(item.Final_Rejection_Reason) && wf === 'RETURNED_FOR_CORRECTION' && (
            <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
              Returned for Correction: {String(item.Final_Rejection_Reason)}
            </div>
          )}
        </div>

        {/* Status Timeline */}
        <div className="pt-1">
          <div className="grid grid-cols-6 gap-1 items-start">
            {timelineSteps.map((st) => {
              const isErrorStep =
                (wf === 'REJECTED' && st.key === 2) ||
                (wf === 'RETURNED_FOR_CORRECTION' && st.key === 5);
              const isDone =
                wf === 'COMPLETED' ||
                (!isErrorStep && currentStep > st.key) ||
                (currentStep === st.key && !isErrorStep && st.key !== 6);
              const isCurrent = currentStep === st.key;
              return (
                <div key={st.key} className="flex flex-col items-center text-center gap-1">
                  <div
                    className={`w-full h-1.5 rounded-full ${
                      isErrorStep
                        ? 'bg-red-500'
                        : isDone || (wf === 'COMPLETED' && st.key === 6)
                        ? 'bg-[#16C5AC]'
                        : isCurrent
                        ? 'bg-amber-400'
                        : 'bg-slate-200'
                    }`}
                  />
                  <span
                    className={`text-[9px] leading-tight font-semibold ${
                      isErrorStep
                        ? 'text-red-700'
                        : isDone || isCurrent
                        ? 'text-[#102139]'
                        : 'text-slate-400'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Rider-submitted attachments (visible immediately) + verified service files (when COMPLETED) */}
        {(() => {
          const riderIdStr = String(rider?.RiderID || '');
          const rawAtts = Array.isArray(item.AttachedFiles)
            ? (item.AttachedFiles as Array<Record<string, unknown>>)
            : [];
          const visibleAtts = rawAtts.filter((a) => {
            if (wf === 'COMPLETED') return true;
            const by = String(a.Uploaded_By || '');
            const ft = String(a.FILE_TYPE || a.File_Type || '');
            return by === riderIdStr || ft === 'OIL_ODOMETER_PHOTO' || ft === 'OIL_ATTACHMENT';
          });
          if (wf !== 'COMPLETED' && visibleAtts.length === 0 && ['REJECTED'].includes(wf)) return null;
          return (
            <div className="space-y-2 pt-1">
              {wf === 'COMPLETED' && Number(item.Grand_Total_AED || 0) > 0 && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                  <span className="font-semibold text-emerald-900">Verified Invoice Total</span>
                  <span className="font-mono-num font-extrabold text-emerald-800">
                    {Number(item.Grand_Total_AED || 0).toFixed(2)} AED
                  </span>
                </div>
              )}

              {wf === 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => setSelectedInvoice(item)}
                  className="w-full min-h-10 px-3 rounded-xl bg-[#102139] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-[#16C5AC]" />
                  <span>Verified Invoice Summary</span>
                </button>
              )}

              {(visibleAtts.length > 0 || (wf === 'COMPLETED' && Boolean(invoiceFileId))) && (
                <div className="flex flex-wrap gap-1.5">
                  {(visibleAtts.length > 0
                    ? visibleAtts
                    : [{ File_ID: invoiceFileId, FILE_NAME: 'View Receipt' }]
                  ).map((att, idx) => {
                    const fid = String(att.File_ID || '');
                    const fname = String(att.FILE_NAME || att.File_Name || `Attachment #${idx + 1}`);
                    return (
                      <button
                        key={fid || idx}
                        type="button"
                        onClick={() =>
                          setViewerDoc({
                            fileId: fid,
                            title: fname,
                            subtitle: `${reqId} · ${String(item.BikeRegistration || item.Bike_ID || '')}`,
                          })
                        }
                        className="min-h-9 px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#102139] text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#16C5AC] shrink-0" />
                        <span className="truncate max-w-[160px]">{fname}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {wf !== 'REJECTED' && (
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#102139] text-[11px] font-semibold cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5 text-[#16C5AC]" />
                  <span>{attachingOilId === reqId ? 'Uploading...' : '+ Add Photo / PDF'}</span>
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
                              FileType: 'OIL_ODOMETER_PHOTO',
                            };
                          })
                        );
                        const res = await callFledxApi(
                          'attachOilChangeFiles',
                          { Request_ID: reqId, Files: encoded },
                          'rider'
                        );
                        showToast(res.success, res.message);
                        if (res.success) await loadOilHistory();
                      } finally {
                        setAttachingOilId(null);
                      }
                    }}
                  />
                </label>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  const handleUploadProfilePhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const enc = await fileToBase64(file);
      const res = await callFledxApi<{ rider?: Record<string, unknown> }>(
        'uploadProfilePhoto',
        { FileName: enc.fileName, MimeType: enc.mimeType, Base64Data: enc.base64 },
        'rider'
      );
      showToast(res.success, res.message);
      if (res.success && res.data?.rider) {
        setRider(res.data.rider);
      }
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Photo upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await callFledxApi('submitRequest', { RequestType: reqType, Description: reqDesc }, 'rider');
    showToast(res.success, res.message);
    if (res.success) {
      setReqDesc('');
      loadRequests();
    }
  };

  const handleSubmitPartOrRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPartReq) return;
    setSubmittingPartReq(true);
    try {
      if (partSubmitMode === 'GENERAL_REPAIR') {
        const res = await callFledxApi(
          'riderSubmitRepairRequest',
          {
            Category: proposedPartCategory || 'General Repair',
            Issue_Summary: repairSummary.trim(),
            Description: partProblemDesc.trim(),
            ...(partReqPhoto
              ? {
                  PhotoBase64: partReqPhoto.base64,
                  PhotoMimeType: partReqPhoto.mimeType,
                  PhotoFileName: partReqPhoto.fileName,
                }
              : {}),
          },
          'rider'
        );
        showToast(res.success, res.message);
        if (res.success) {
          setRepairSummary('');
          setPartProblemDesc('');
          setPartReqPhoto(null);
          await loadPartsAndRepairs();
          setPartsSubTab('myRequests');
        }
      } else {
        const partsToSend =
          selectedRequestParts.length > 0
            ? selectedRequestParts.map((sp) => ({ Part_ID: sp.Part_ID, Quantity: sp.Quantity }))
            : selectedCataloguePartId
              ? [{ Part_ID: selectedCataloguePartId, Quantity: 1 }]
              : [];
        if (partsToSend.length === 0) {
          showToast(false, 'Please add at least one part from your bike parts list.');
          return;
        }
        const res = await callFledxApi(
          'riderSubmitPartRequest',
          {
            Request_Type: 'CATALOGUE_PART',
            Selected_Parts: partsToSend,
            Catalogue_Part_ID: partsToSend[0]?.Part_ID || selectedCataloguePartId,
            Proposed_Part_Name: '',
            Proposed_Category: proposedPartCategory,
            Problem_Description: partProblemDesc.trim(),
            ...(partReqPhoto
              ? {
                  PhotoBase64: partReqPhoto.base64,
                  PhotoMimeType: partReqPhoto.mimeType,
                  PhotoFileName: partReqPhoto.fileName,
                }
              : {}),
          },
          'rider'
        );
        showToast(res.success, res.message);
        if (res.success) {
          setPartProblemDesc('');
          setSelectedCataloguePartId('');
          setSelectedRequestParts([]);
          setRequestPartSearch('');
          setPartReqPhoto(null);
          await loadPartsAndRepairs();
          setPartsSubTab('myRequests');
        }
      }
    } finally {
      setSubmittingPartReq(false);
    }
  };

  const handleSendChat = async (attachmentFile?: File) => {
    if (!chatText.trim() && !attachmentFile) return;
    setChatSending(true);
    try {
      const payload: Record<string, unknown> = { MessageText: chatText.trim() };
      if (attachmentFile) {
        const enc = await fileToBase64(attachmentFile);
        payload.Base64Data = enc.base64;
        payload.MimeType = enc.mimeType;
        payload.FileName = enc.fileName;
      }
      const res = await callFledxApi('sendChatMessage', payload, 'rider');
      if (res.success) {
        setChatText('');
        loadChat();
      } else {
        showToast(false, res.message);
      }
    } finally {
      setChatSending(false);
    }
  };

  // Responsive full-screen on mobile/installed PWA, phone frame on desktop preview
  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-[100dvh] bg-[#F5F7FA] p-0 lg:py-4 lg:px-4 flex items-center justify-center">
      <OfflineIndicator />
      <div className="w-full lg:max-w-[440px] mx-auto flex justify-center">
        <div className="w-full lg:max-w-[440px] h-[100dvh] lg:h-[min(840px,92dvh)] bg-[#F5F7FA] lg:border lg:border-slate-300 lg:rounded-[28px] overflow-hidden flex flex-col lg:shadow-sm relative">
            {/* Toast Feedback */}
            {toast && (
              <div
                className={`absolute top-16 left-4 right-4 z-50 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2 shadow-md ${
                  toast.ok ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'
                }`}
              >
                {toast.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{toast.text}</span>
              </div>
            )}

            {/* SPLASH */}
            {authScreen === 'splash' && (
              <div className="flex-1 bg-[#102139] flex flex-col items-center justify-center p-8 text-center">
                <div className="w-16 h-16 rounded-2xl bg-[#16C5AC]/15 flex items-center justify-center mb-4">
                  <Bike className="w-9 h-9 text-[#16C5AC]" />
                </div>
                <h2 className="font-display text-3xl font-extrabold tracking-wider text-[#16C5AC]">FLEDX</h2>
                <p className="text-slate-300 text-xs tracking-widest mt-1">DELIVERY SERVICE</p>
                <div className="mt-8 w-6 h-6 border-2 border-[#16C5AC] border-t-transparent rounded-full animate-spin" />
              </div>
            )}

            {/* LOGIN */}
            {authScreen === 'login' && (
              <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-between bg-[#F5F7FA]">
                <div>
                  <div className="bg-[#102139] rounded-2xl p-6 text-white mb-6">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-2xl font-extrabold tracking-wider text-[#16C5AC]">{t.brand}</span>
                      <button
                        type="button"
                        onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
                        className="text-xs font-medium text-slate-200 hover:text-white underline"
                      >
                        {lang === 'en' ? 'العربية' : 'English'}
                      </button>
                    </div>
                    <h2 className="font-display text-lg font-semibold mt-3">{t.loginTitle}</h2>
                    <p className="text-xs text-slate-300 mt-1">Abu Dhabi · Dubai · Sharjah · Al Ain</p>
                  </div>

                  {authError && (
                    <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#102139] mb-1.5">{t.riderId}</label>
                      <input
                        type="text"
                        required
                        value={loginId}
                        onChange={(e) => setLoginId(e.target.value)}
                        placeholder="FLD-1001"
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#102139] mb-1.5">{t.pin}</label>
                      <div className="relative">
                        <input
                          type={showPin ? 'text' : 'password'}
                          required
                          value={loginPin}
                          onChange={(e) => setLoginPin(e.target.value)}
                          placeholder="••••"
                          className="w-full h-11 px-3.5 pr-11 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin(!showPin)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-500"
                          aria-label="Toggle PIN visibility"
                        >
                          {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full h-12 rounded-xl bg-[#102139] text-white font-semibold text-sm hover:bg-[#193256] transition-colors disabled:opacity-50"
                    >
                      {authLoading ? 'Authenticating...' : t.loginBtn}
                    </button>
                  </form>

                  <div className="mt-5 flex flex-col gap-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setRegMsg(null);
                        setAuthScreen('register');
                      }}
                      className="text-sm font-semibold text-[#102139] hover:text-[#16C5AC]"
                    >
                      {t.registerLink}
                    </button>
                    <button
                      type="button"
                      onClick={() => setForgotOpen(!forgotOpen)}
                      className="text-xs text-slate-500 hover:text-slate-700"
                    >
                      {t.forgotPin}
                    </button>
                    {forgotOpen && (
                      <div className="mt-1 p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 text-left">
                        Contact FLEDX Fleet Admin Operations at <span className="font-mono-num font-semibold">admin@fledx.ae</span> to reset your rider PIN.
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-4 space-y-3 border-t border-slate-200 text-xs text-slate-500 text-center">
                  <PWAInstallButton appId="rider" appName="FLEDX Rider App" label="Install Rider App on Phone (1-Tap)" />
                  <div>
                    Demo Rider Account: <span className="font-mono-num font-semibold text-[#102139]">FLD-1001</span> · PIN <span className="font-mono-num font-semibold text-[#102139]">1234</span>
                  </div>
                </div>
              </div>
            )}

            {/* REGISTRATION */}
            {authScreen === 'register' && (
              <div className="flex-1 flex flex-col bg-[#F5F7FA] overflow-hidden">
                <div className="bg-[#102139] text-white px-5 py-4 flex items-center gap-3">
                  <button type="button" onClick={() => setAuthScreen('login')} className="p-1.5 rounded-lg hover:bg-white/10">
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <h2 className="font-display font-semibold text-base">Rider Registration</h2>
                </div>
                <form onSubmit={handleRegister} className="flex-1 overflow-y-auto p-5 space-y-3.5">
                  {regMsg && (
                    <div
                      className={`p-3 rounded-xl text-xs font-medium border ${
                        regMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {regMsg.text}
                    </div>
                  )}
                  {/* Profile Photo Camera & Gallery Upload */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-slate-100 border-2 border-[#16C5AC]/50 overflow-hidden flex items-center justify-center shrink-0">
                      {regPhoto ? (
                        <img src={regPhoto.previewUrl} alt="Rider profile preview" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-7 h-7 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <div className="text-xs font-semibold text-[#102139]">Profile Photo (Optional)</div>
                      <div className="flex flex-wrap gap-2">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256]">
                          <Camera className="w-3.5 h-3.5 text-[#16C5AC]" />
                          <span>Camera</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="user"
                            className="hidden"
                            onChange={(e) => handleSelectRegPhoto(e.target.files?.[0])}
                          />
                        </label>
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-[#102139] text-xs font-semibold hover:bg-slate-100">
                          <ImageIcon className="w-3.5 h-3.5 text-[#16C5AC]" />
                          <span>Gallery</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleSelectRegPhoto(e.target.files?.[0])}
                          />
                        </label>
                        {regPhoto && (
                          <button
                            type="button"
                            onClick={() => setRegPhoto(null)}
                            className="px-2 py-1 text-xs text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {[
                    { key: 'FullName', label: 'Full Name', type: 'text', placeholder: 'e.g. Tariq Mahmood', required: true },
                    { key: 'RiderID', label: 'Rider ID', type: 'text', placeholder: 'e.g. FLD-1050', required: true },
                    { key: 'Mobile', label: 'Mobile Number', type: 'tel', placeholder: '+97150...', required: true },
                    { key: 'Email', label: 'Email Address (Optional)', type: 'email', placeholder: 'rider@fledx.ae', required: false },
                    { key: 'BikeNumber', label: 'Bike Plate Number / ID (Auto-Assign)', type: 'text', placeholder: 'e.g. AD 12345 or BIKE-1002', required: false },
                  ].map((f) => (
                    <div key={f.key}>
                      <label className="block text-xs font-semibold text-[#102139] mb-1">{f.label}</label>
                      <input
                        type={f.type}
                        required={f.required}
                        placeholder={f.placeholder}
                        value={regForm[f.key as keyof typeof regForm]}
                        onChange={(e) => setRegForm({ ...regForm, [f.key]: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-sm"
                      />
                    </div>
                  ))}
                  {[
                    { key: 'Project', label: 'Project (Optional)', options: dropdowns.projects },
                    { key: 'BikeBrand', label: 'Bike Brand (Optional)', options: dropdowns.bikeBrands },
                    { key: 'BikeOwner', label: 'Bike Owner (Optional)', options: dropdowns.bikeOwners },
                    { key: 'WorkLocation', label: 'Work Location (Optional)', options: dropdowns.workLocations },
                  ].map((d) => (
                    <div key={d.key}>
                      <label className="block text-xs font-semibold text-[#102139] mb-1">{d.label}</label>
                      <select
                        value={regForm[d.key as keyof typeof regForm]}
                        onChange={(e) => setRegForm({ ...regForm, [d.key]: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-sm"
                      >
                        <option value="">Select {d.label}</option>
                        {d.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                  <div>
                    <label className="block text-xs font-semibold text-[#102139] mb-1">PIN (min 4 digits)</label>
                    <input
                      type={showPin ? 'text' : 'password'}
                      required
                      value={regForm.PIN}
                      onChange={(e) => setRegForm({ ...regForm, PIN: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102139] mb-1">Confirm PIN</label>
                    <input
                      type={showPin ? 'text' : 'password'}
                      required
                      value={regForm.ConfirmPIN}
                      onChange={(e) => setRegForm({ ...regForm, ConfirmPIN: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full h-11 rounded-xl bg-[#102139] text-white font-semibold text-sm hover:bg-[#193256]"
                  >
                    {authLoading ? 'Submitting...' : t.submitReg}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthScreen('login')}
                    className="w-full py-2 text-xs font-semibold text-slate-600"
                  >
                    {t.backToLogin}
                  </button>
                </form>
              </div>
            )}

            {/* PENDING APPROVAL */}
            {authScreen === 'pending' && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mb-4">
                  <ShieldAlert className="w-8 h-8" />
                </div>
                <h2 className="font-display text-xl font-bold text-[#102139]">Waiting for Admin Approval</h2>
                <p className="text-sm text-slate-600 mt-2">
                  Your registration is currently PENDING review. Login is enabled once FLEDX Admin approves your Rider ID.
                </p>
                <button
                  type="button"
                  onClick={() => setAuthScreen('login')}
                  className="mt-6 px-6 h-11 rounded-xl bg-[#102139] text-white text-sm font-semibold"
                >
                  Back to Login
                </button>
              </div>
            )}

            {/* MAIN AUTHENTICATED APP */}
            {authScreen === 'main' && rider && (
              <>
                {/* Top App Bar */}
                <header className="bg-[#102139] text-white px-2.5 sm:px-4 h-14 flex items-center justify-between gap-1.5 shrink-0">
                  <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
                    {overlay ? (
                      <button
                        type="button"
                        onClick={() => setOverlay(null)}
                        className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 shrink-0"
                        aria-label="Back"
                      >
                        <ArrowLeft className="w-5 h-5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDrawerOpen(true)}
                        className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 shrink-0"
                        aria-label="Open menu"
                      >
                        <Menu className="w-5 h-5" />
                      </button>
                    )}
                    <span className="font-display font-bold text-sm sm:text-base tracking-wide truncate">
                      {overlay === 'documents'
                        ? t.myDocuments
                        : overlay === 'mulkiya'
                        ? t.mulkiya
                        : overlay === 'oilHistory'
                        ? 'Oil Change History'
                        : overlay === 'parts'
                        ? t.partsAndRepairs
                        : overlay === 'penalties'
                        ? t.myPenalties
                        : overlay === 'requests'
                        ? t.myRequests
                        : overlay === 'notifications'
                        ? t.notifications
                        : overlay === 'chat'
                        ? t.liveChat
                        : overlay === 'teamContacts'
                        ? t.teamContacts
                        : overlay === 'settings'
                        ? 'Settings'
                        : 'FLEDX'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => dashPolling.refreshNow()}
                      disabled={dashPolling.isRefreshing}
                      className={`h-8 px-2 rounded-lg flex items-center gap-1 text-[10px] font-mono-num ${
                        syncInfo.lastSyncError ? 'bg-red-500/25 text-red-200' : 'hover:bg-white/10 text-slate-200'
                      }`}
                      title={
                        syncInfo.lastSyncError
                          ? `Sync error: ${syncInfo.lastSyncError}`
                          : dashPolling.lastRefreshAt
                          ? `Synced ${dashPolling.lastRefreshAt} (${dashPolling.intervalSeconds}s auto-sync)`
                          : 'Sync Now'
                      }
                      aria-label="Sync Data"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          syncInfo.lastSyncError ? 'text-red-300' : 'text-[#16C5AC]'
                        } ${dashPolling.isRefreshing ? 'animate-spin' : ''}`}
                      />
                      <span className="hidden min-[380px]:inline">
                        {dashPolling.isRefreshing
                          ? 'Syncing'
                          : syncInfo.lastSyncError
                          ? 'Error'
                          : syncInfo.syncState === 'SYNCING'
                          ? 'Syncing'
                          : dashPolling.lastRefreshAt
                          ? 'Synced'
                          : 'Connected'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmergencyModalOpen(true)}
                      className="px-2 sm:px-2.5 h-8 rounded-lg bg-red-600 text-white font-bold text-[11px] sm:text-xs flex items-center gap-1 animate-pulse shadow hover:bg-red-700"
                      aria-label="Emergency SOS"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      <span>SOS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !soundEnabled;
                        setSoundEnabled(next);
                        setRingtoneEnabled(next);
                        if (next) playNotificationRingtone(undefined, true);
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/10"
                      aria-label={soundEnabled ? 'Mute Ringtone' : 'Unmute Ringtone'}
                      title={soundEnabled ? 'Notification Ringtone ON' : 'Notification Ringtone Muted'}
                    >
                      {soundEnabled ? (
                        <Volume2 className="w-4 h-4 text-[#16C5AC]" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverlay('notifications')}
                      className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center hover:bg-white/10"
                      aria-label="Notifications"
                    >
                      <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
                      {unreadNotifs > 0 && (
                        <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#16C5AC] text-[#102139] font-mono-num text-[10px] font-bold flex items-center justify-center">
                          {unreadNotifs}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOverlay(null);
                        setTab('profile');
                      }}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden border border-[#16C5AC] shrink-0"
                      aria-label="Profile"
                    >
                      <img
                        src={
                          rider.ProfilePhotoFileID
                            ? getSecureFileUrl(String(rider.ProfilePhotoFileID), 'rider')
                            : '/assets/images/rider_avatar_default_1794775314769.jpg'
                        }
                        alt={String(rider.FullName)}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  </div>
                </header>

                {/* Live Incoming Admin Alert Banner */}
                {liveAlertBanner && (
                  <div
                    className={`px-4 py-3 text-white flex items-start justify-between gap-2 shadow-lg z-30 ${
                      liveAlertBanner.type.includes('URGENT')
                        ? 'bg-red-600'
                        : liveAlertBanner.type.includes('WARNING')
                        ? 'bg-amber-600'
                        : 'bg-[#102139] border-b border-[#16C5AC]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Bell className="w-3.5 h-3.5 shrink-0 animate-bounce" />
                        <span className="truncate">{liveAlertBanner.title}</span>
                      </div>
                      <p className="text-[11px] opacity-95 line-clamp-2">{liveAlertBanner.message}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setOverlay(liveAlertBanner.type.startsWith('PENALTY_') ? 'penalties' : 'notifications');
                          setLiveAlertBanner(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/20 text-[11px] font-bold hover:bg-white/30"
                      >
                        {lang === 'ar' ? 'عرض' : 'View'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLiveAlertBanner(null)}
                        className="p-1 rounded-lg hover:bg-white/20"
                        aria-label="Dismiss alert"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Scrollable Body — flex-1 min-h-0 guarantees bottom nav never overlaps content or form inputs */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-4 pb-6">
                  {/* OVERLAY SCREENS */}
                  {overlay === 'documents' && (
                    <div className="space-y-4">
                      {docUploadType ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="font-display font-bold text-[#102139]">Upload {docUploadType.replace('_', ' ')}</h3>
                            <button type="button" onClick={() => setDocUploadType(null)} className="text-slate-500">
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <label className="cursor-pointer border border-slate-200 rounded-xl p-2.5 text-center text-xs font-medium hover:bg-slate-50 flex flex-col items-center gap-1">
                              <Camera className="w-4 h-4 text-[#16C5AC]" />
                              <span>Camera</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={(e) => handleSelectDocFile(e.target.files?.[0])}
                              />
                            </label>
                            <label className="cursor-pointer border border-slate-200 rounded-xl p-2.5 text-center text-xs font-medium hover:bg-slate-50 flex flex-col items-center gap-1">
                              <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
                              <span>Gallery</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleSelectDocFile(e.target.files?.[0])}
                              />
                            </label>
                            <label className="cursor-pointer border border-slate-200 rounded-xl p-2.5 text-center text-xs font-medium hover:bg-slate-50 flex flex-col items-center gap-1">
                              <Upload className="w-4 h-4 text-[#16C5AC]" />
                              <span>File</span>
                              <input
                                type="file"
                                accept="image/*,.pdf"
                                className="hidden"
                                onChange={(e) => handleSelectDocFile(e.target.files?.[0])}
                              />
                            </label>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#102139] mb-1">Expiry Date</label>
                            <input
                              type="date"
                              value={docExpiry}
                              onChange={(e) => setDocExpiry(e.target.value)}
                              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                            />
                          </div>
                          {docFile && (
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <p className="text-xs font-medium text-[#102139] mb-2">Preview: {docFile.name}</p>
                              {docPreviewUrl && <img src={docPreviewUrl} alt="Preview" className="max-h-40 rounded-lg mx-auto" />}
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={!docFile || uploadingDoc}
                            onClick={handleConfirmDocUpload}
                            className="w-full h-11 rounded-xl bg-[#102139] text-white font-semibold text-sm disabled:opacity-50"
                          >
                            {uploadingDoc ? 'Uploading to Private Storage...' : 'Confirm Upload'}
                          </button>
                        </div>
                      ) : (
                        <>
                          {(['EMIRATES_ID', 'DRIVING_LICENCE'] as const).map((type) => {
                            const match = myDocs.find((d) => d.DocumentType === type);
                            return (
                              <div key={type} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                                <div className="flex items-center justify-between">
                                  <h3 className="font-display font-bold text-[#102139]">
                                    {type === 'EMIRATES_ID' ? 'Emirates ID' : 'Driving Licence'}
                                  </h3>
                                  <StatusLabel status={String(match?.ReviewStatus || 'NOT UPLOADED')} />
                                </div>
                                {match ? (
                                  <div className="text-xs text-slate-600 space-y-1">
                                    <div>Uploaded: <span className="font-mono-num">{String(match.UploadDate)}</span></div>
                                    <div>Expiry: <span className="font-mono-num">{String(match.ExpiryDate || 'Not set')}</span></div>
                                    {Boolean(match.AdminRemarks) && <div>Remarks: {String(match.AdminRemarks)}</div>}
                                  </div>
                                ) : (
                                  <p className="text-xs text-slate-500">No file uploaded yet.</p>
                                )}
                                <div className="flex gap-2 pt-2">
                                  {match && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewerDoc({
                                          fileId: String(match.DriveFileID),
                                          title: type === 'EMIRATES_ID' ? 'Emirates ID' : 'Driving Licence',
                                          subtitle: `Uploaded ${String(match.UploadDate || '')}`,
                                          expiryDate: String(match.ExpiryDate || ''),
                                          expiryStatus: String(match.Expiry_Status || match.ReviewStatus || ''),
                                          daysRemaining:
                                            typeof match.Days_To_Expiry === 'number' ? match.Days_To_Expiry : null,
                                        })
                                      }
                                      className="flex-1 h-9 rounded-xl border border-slate-200 text-xs font-semibold text-[#102139] inline-flex items-center justify-center gap-1"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>View Document</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDocUploadType(type)}
                                    className="flex-1 h-9 rounded-xl bg-[#102139] text-white text-xs font-semibold"
                                  >
                                    {match ? 'Replace Document' : 'Upload Document'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </>
                      )}
                    </div>
                  )}

                  {overlay === 'mulkiya' && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                      {!mulkiyaData ? (
                        <p className="text-sm text-slate-500">Loading Mulkiya...</p>
                      ) : !mulkiyaData.ok ? (
                        <div className="py-6 text-center space-y-2">
                          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
                          <p className="text-sm font-medium text-[#102139]">{mulkiyaData.message}</p>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-display font-bold text-[#102139]">Assigned Bike Mulkiya</h3>
                              <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                                {mulkiyaData.BikeID} · Plate {mulkiyaData.RegistrationNumber}
                              </p>
                            </div>
                            <StatusBadge status={String(mulkiyaData.Mulkiya_Status || 'NOT_UPLOADED')} size="sm" />
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3">
                            <div>
                              <span className="text-slate-500 block">Expiry Date</span>
                              <span className="font-mono-num font-bold text-[#102139]">
                                {mulkiyaData.Mulkiya_Expiry_Date || mulkiyaData.MulkiyaExpiry || 'Not Set'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Time Remaining</span>
                              <span className="font-mono-num font-bold text-[#102139]">
                                {formatDaysRemainingLabel(
                                  typeof mulkiyaData.Days_To_Expiry === 'number' ? mulkiyaData.Days_To_Expiry : null
                                )}
                              </span>
                            </div>
                          </div>

                          {mulkiyaData.MulkiyaFileID ? (
                            <div className="space-y-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setViewerDoc({
                                    fileId: String(mulkiyaData.MulkiyaFileID),
                                    title: `Mulkiya · ${String(mulkiyaData.RegistrationNumber || mulkiyaData.BikeID)}`,
                                    subtitle: `Bike ${String(mulkiyaData.BikeID || '')}`,
                                    expiryDate: String(mulkiyaData.Mulkiya_Expiry_Date || mulkiyaData.MulkiyaExpiry || ''),
                                    expiryStatus: String(mulkiyaData.Mulkiya_Status || 'NOT_UPLOADED'),
                                    daysRemaining:
                                      typeof mulkiyaData.Days_To_Expiry === 'number' ? mulkiyaData.Days_To_Expiry : null,
                                  })
                                }
                                className="w-full h-11 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm flex items-center justify-center gap-2"
                              >
                                <Eye className="w-4 h-4" />
                                <span>Open Full-Screen Mulkiya Viewer</span>
                              </button>
                              <a
                                href={getSecureFileUrl(String(mulkiyaData.MulkiyaFileID), 'rider', { download: true })}
                                download={`Mulkiya_${String(mulkiyaData.RegistrationNumber || mulkiyaData.BikeID)}`}
                                className="w-full h-10 rounded-xl border border-slate-200 text-[#102139] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-slate-50"
                              >
                                <Download className="w-4 h-4" />
                                <span>Download Mulkiya File</span>
                              </a>
                            </div>
                          ) : (
                            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                              Mulkiya file has not been uploaded for this motorcycle yet. Please notify Admin.
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {overlay === 'oilHistory' && (
                    <div className="space-y-3">
                      {oilHistory.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                          No oil change requests found.
                        </div>
                      ) : (
                        oilHistory.map((item) => renderOilRequestCard(item))
                      )}
                    </div>
                  )}

                  {overlay === 'parts' && (() => {
                    const partCategories = Array.from(
                      new Set(bikeFilteredParts.map((p) => String(p.Category || 'General')))
                    );
                    const qParts = partsSearch.trim().toLowerCase();
                    const visibleParts = bikeFilteredParts.filter((p) => {
                      const matchesQ =
                        !qParts ||
                        String(p.Part_Name || '').toLowerCase().includes(qParts) ||
                        String(p.Part_Code || '').toLowerCase().includes(qParts) ||
                        String(p.Category || '').toLowerCase().includes(qParts) ||
                        String(p.Description || '').toLowerCase().includes(qParts);
                      const matchesCat =
                        partsCategoryFilter === 'ALL' || String(p.Category || 'General') === partsCategoryFilter;
                      return matchesQ && matchesCat;
                    });
                    const totalSelectedQty = selectedRequestParts.reduce((acc, item) => acc + item.Quantity, 0);

                    return (
                    <div className="space-y-3 pb-6">
                      {/* Compact Assigned Bike Strip (Separate from Oil Change) */}
                      <div className="bg-[#102139] text-white rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        {assignedBike ? (
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display font-bold text-sm truncate">
                                {String(assignedBike.BikeBrand)} {String(assignedBike.BikeModel || '')}
                              </span>
                              <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/10 text-[#16C5AC] shrink-0">
                                {String(assignedBike.RegistrationNumber)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 mt-0.5">
                              {bikeFilteredParts.length} bike parts · Separate from Oil Change
                            </div>
                          </div>
                        ) : (
                          <div className="text-amber-300 font-medium">
                            {t.noBike} Bike parts appear once a bike is assigned to your ID.
                          </div>
                        )}
                      </div>

                      {/* Mobile Segmented Tab Switcher */}
                      <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-2xl border border-slate-200 shadow-2xs">
                        {[
                          { id: 'catalogue' as const, label: `Parts (${bikeFilteredParts.length})` },
                          {
                            id: 'submit' as const,
                            label:
                              selectedRequestParts.length > 0
                                ? `Request (${selectedRequestParts.length})`
                                : 'Submit',
                          },
                          { id: 'myRequests' as const, label: `My Req (${myPartRequests.length + myRepairRequests.length})` },
                        ].map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setPartsSubTab(st.id)}
                            className={`h-9 px-2 rounded-xl text-[11px] font-bold transition-colors ${
                              partsSubTab === st.id ? 'bg-[#102139] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      {partsSubTab === 'catalogue' && (
                        <div className="space-y-2.5">
                          {/* Sticky Search & Horizontal Category Chips */}
                          <div className="sticky top-0 z-10 bg-[#F5F7FA]/95 backdrop-blur-xs pt-0.5 pb-1.5 space-y-2">
                            <div className="relative">
                              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={partsSearch}
                                onChange={(e) => setPartsSearch(e.target.value)}
                                placeholder="Search part name or code..."
                                className="w-full h-11 pl-10 pr-10 rounded-xl bg-white border border-slate-200 text-sm shadow-2xs focus:outline-none focus:border-[#102139]"
                              />
                              {partsSearch && (
                                <button
                                  type="button"
                                  onClick={() => setPartsSearch('')}
                                  aria-label="Clear search"
                                  className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            {partCategories.length > 0 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                                <button
                                  type="button"
                                  onClick={() => setPartsCategoryFilter('ALL')}
                                  className={`h-8 px-3 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 border transition-colors ${
                                    partsCategoryFilter === 'ALL'
                                      ? 'bg-[#102139] text-white border-[#102139]'
                                      : 'bg-white text-slate-600 border-slate-200'
                                  }`}
                                >
                                  All ({bikeFilteredParts.length})
                                </button>
                                {partCategories.map((cat) => {
                                  const catCount = bikeFilteredParts.filter(
                                    (p) => String(p.Category || 'General') === cat
                                  ).length;
                                  const active = partsCategoryFilter === cat;
                                  return (
                                    <button
                                      key={cat}
                                      type="button"
                                      onClick={() => setPartsCategoryFilter(active ? 'ALL' : cat)}
                                      className={`h-8 px-3 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                                        active
                                          ? 'bg-[#102139] text-white border-[#102139]'
                                          : 'bg-white text-slate-600 border-slate-200'
                                      }`}
                                    >
                                      {cat} ({catCount})
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {(partsSearch.trim() || partsCategoryFilter !== 'ALL') && bikeFilteredParts.length > 0 && (
                              <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
                                <span>
                                  Showing <strong className="text-[#102139]">{visibleParts.length}</strong> of{' '}
                                  {bikeFilteredParts.length} parts
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPartsSearch('');
                                    setPartsCategoryFilter('ALL');
                                  }}
                                  className="font-bold text-[#0F766E] hover:underline"
                                >
                                  Reset
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Parts List Container */}
                          {!assignedBike && (
                            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900">
                              No active bike is assigned to your Rider ID yet. Please contact dispatch to assign your bike so compatible parts appear.
                            </div>
                          )}

                          {assignedBike && bikeFilteredParts.length === 0 && (
                            <div className="bg-white border border-slate-200 rounded-2xl p-5 text-center text-xs text-slate-600">
                              No spare parts are currently listed for <strong>{String(assignedBike.BikeBrand)}</strong>. Use the{' '}
                              <strong>Bike Repair</strong> option in the Submit tab if you need to report an issue.
                            </div>
                          )}

                          {assignedBike && bikeFilteredParts.length > 0 && visibleParts.length === 0 && (
                            <div className="bg-white border border-slate-200 rounded-2xl p-5 text-center space-y-2.5">
                              <p className="text-xs text-slate-600">No parts match your current search or category filter.</p>
                              <button
                                type="button"
                                onClick={() => {
                                  setPartsSearch('');
                                  setPartsCategoryFilter('ALL');
                                }}
                                className="h-9 px-4 rounded-xl bg-[#102139] text-white text-xs font-bold"
                              >
                                Show All Parts
                              </button>
                            </div>
                          )}

                          {visibleParts.length > 0 && (
                            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
                              {visibleParts.map((p) => {
                                const pid = String(p.Part_ID);
                                const addedEntry = selectedRequestParts.find((sp) => sp.Part_ID === pid);
                                return (
                                  <div
                                    key={pid}
                                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                                      addedEntry ? 'bg-emerald-50/60' : 'bg-white'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="font-display font-bold text-[13px] text-[#102139] leading-snug">
                                        {String(p.Part_Name)}
                                      </div>
                                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                                        <span className="font-mono-num text-slate-400">{String(p.Part_Code || pid)}</span>
                                        <span>·</span>
                                        <span className="truncate">{String(p.Category || 'General')}</span>
                                      </div>
                                    </div>

                                    {addedEntry ? (
                                      <div className="inline-flex items-center bg-white border border-emerald-300 rounded-xl p-0.5 shrink-0 shadow-2xs">
                                        <button
                                          type="button"
                                          aria-label="Decrease quantity"
                                          onClick={() =>
                                            setSelectedRequestParts((prev) =>
                                              prev
                                                .map((sp) =>
                                                  sp.Part_ID === pid ? { ...sp, Quantity: sp.Quantity - 1 } : sp
                                                )
                                                .filter((sp) => sp.Quantity > 0)
                                            )
                                          }
                                          className="w-8 h-8 rounded-lg text-[#102139] font-bold text-sm hover:bg-slate-100 active:scale-95 flex items-center justify-center"
                                        >
                                          −
                                        </button>
                                        <span className="font-mono-num text-xs font-bold w-6 text-center text-emerald-800">
                                          {addedEntry.Quantity}
                                        </span>
                                        <button
                                          type="button"
                                          aria-label="Increase quantity"
                                          onClick={() => {
                                            setSelectedRequestParts((prev) =>
                                              prev.map((sp) =>
                                                sp.Part_ID === pid ? { ...sp, Quantity: sp.Quantity + 1 } : sp
                                              )
                                            );
                                            setSelectedCataloguePartId(pid);
                                            setProposedPartCategory(String(p.Category || 'General'));
                                          }}
                                          className="w-8 h-8 rounded-lg bg-[#102139] text-white font-bold text-sm active:scale-95 flex items-center justify-center"
                                        >
                                          +
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={!assignedBike}
                                        onClick={() => {
                                          setSelectedRequestParts((prev) => [
                                            ...prev,
                                            {
                                              Part_ID: pid,
                                              Part_Name: String(p.Part_Name || pid),
                                              Category: String(p.Category || 'General'),
                                              Quantity: 1,
                                            },
                                          ]);
                                          setSelectedCataloguePartId(pid);
                                          setProposedPartCategory(String(p.Category || 'General'));
                                        }}
                                        className="h-9 px-3 rounded-xl bg-[#102139] text-white text-xs font-bold hover:bg-[#193256] active:scale-95 transition-transform disabled:opacity-40 inline-flex items-center gap-1 shrink-0"
                                      >
                                        <Plus className="w-3.5 h-3.5 text-[#16C5AC]" />
                                        <span>Add</span>
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Sticky Bottom Bar when Parts Selected */}
                          {selectedRequestParts.length > 0 && (
                            <div className="sticky bottom-2 z-20 bg-[#102139] text-white rounded-2xl p-3 flex items-center justify-between gap-3 shadow-lg border border-white/10">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white">
                                  <span className="text-[#16C5AC]">{selectedRequestParts.length}</span>{' '}
                                  part{selectedRequestParts.length > 1 ? 's' : ''} selected
                                </div>
                                <div className="text-[11px] text-slate-300">
                                  Total qty: {totalSelectedQty}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setPartSubmitMode('CATALOGUE_PART');
                                  setPartsSubTab('submit');
                                }}
                                className="h-10 px-4 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-extrabold active:scale-95 transition-transform shrink-0"
                              >
                                Continue →
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {partsSubTab === 'submit' && (
                        <form onSubmit={handleSubmitPartOrRepair} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            {[
                              { id: 'CATALOGUE_PART' as const, label: 'Selected Parts' },
                              { id: 'GENERAL_REPAIR' as const, label: 'Bike Repair' },
                            ].map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setPartSubmitMode(m.id)}
                                className={`h-10 px-2 rounded-xl border text-xs font-bold transition-colors ${
                                  partSubmitMode === m.id
                                    ? 'bg-[#16C5AC]/15 border-[#16C5AC] text-[#102139]'
                                    : 'border-slate-200 text-slate-600'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>

                          {partSubmitMode === 'CATALOGUE_PART' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="block text-xs font-bold text-[#102139]">
                                  Parts for {assignedBike ? String(assignedBike.BikeBrand) : 'Your Bike'} *
                                </label>
                                {selectedRequestParts.length > 0 && (
                                  <span className="text-[11px] font-bold text-[#0F766E]">
                                    {selectedRequestParts.length} added
                                  </span>
                                )}
                              </div>

                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={requestPartSearch}
                                  onChange={(e) => setRequestPartSearch(e.target.value)}
                                  placeholder="Filter parts to add..."
                                  className="w-full h-10 pl-8 pr-8 rounded-xl border border-slate-200 text-xs"
                                />
                                {requestPartSearch && (
                                  <button
                                    type="button"
                                    onClick={() => setRequestPartSearch('')}
                                    aria-label="Clear filter"
                                    className="text-slate-400 hover:text-slate-700 absolute right-2.5 top-1/2 -translate-y-1/2"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="flex gap-2">
                                <select
                                  value={selectedCataloguePartId}
                                  onChange={(e) => setSelectedCataloguePartId(e.target.value)}
                                  className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs bg-white"
                                >
                                  <option value="">-- Choose Bike Part --</option>
                                  {bikeFilteredParts
                                    .filter((p) => {
                                      const rq = requestPartSearch.trim().toLowerCase();
                                      if (!rq) return true;
                                      return (
                                        String(p.Part_Name || '').toLowerCase().includes(rq) ||
                                        String(p.Part_Code || '').toLowerCase().includes(rq) ||
                                        String(p.Category || '').toLowerCase().includes(rq)
                                      );
                                    })
                                    .map((p) => (
                                      <option key={String(p.Part_ID)} value={String(p.Part_ID)}>
                                        {String(p.Part_Name)} ({String(p.Category || 'General')})
                                      </option>
                                    ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!selectedCataloguePartId}
                                  onClick={() => {
                                    const part = bikeFilteredParts.find(
                                      (p) => String(p.Part_ID) === selectedCataloguePartId
                                    );
                                    if (!part) return;
                                    const pid = String(part.Part_ID);
                                    setSelectedRequestParts((prev) => {
                                      const exists = prev.find((sp) => sp.Part_ID === pid);
                                      if (exists) {
                                        return prev.map((sp) =>
                                          sp.Part_ID === pid ? { ...sp, Quantity: sp.Quantity + 1 } : sp
                                        );
                                      }
                                      return [
                                        ...prev,
                                        {
                                          Part_ID: pid,
                                          Part_Name: String(part.Part_Name || pid),
                                          Category: String(part.Category || 'General'),
                                          Quantity: 1,
                                        },
                                      ];
                                    });
                                    setSelectedCataloguePartId('');
                                  }}
                                  className="h-10 px-3.5 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold shrink-0 disabled:opacity-40"
                                >
                                  + Add
                                </button>
                              </div>

                              {selectedRequestParts.length > 0 ? (
                                <div className="space-y-1.5 pt-1">
                                  {selectedRequestParts.map((sp) => (
                                    <div
                                      key={sp.Part_ID}
                                      className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-bold text-[#102139] truncate">{sp.Part_Name}</div>
                                        <div className="text-[10px] text-slate-500">{sp.Category}</div>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedRequestParts((prev) =>
                                              prev
                                                .map((x) =>
                                                  x.Part_ID === sp.Part_ID ? { ...x, Quantity: x.Quantity - 1 } : x
                                                )
                                                .filter((x) => x.Quantity > 0)
                                            )
                                          }
                                          className="w-7 h-7 rounded-lg bg-white border border-slate-300 font-bold text-[#102139]"
                                        >
                                          −
                                        </button>
                                        <span className="font-mono-num font-bold w-5 text-center">{sp.Quantity}</span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedRequestParts((prev) =>
                                              prev.map((x) =>
                                                x.Part_ID === sp.Part_ID ? { ...x, Quantity: x.Quantity + 1 } : x
                                              )
                                            )
                                          }
                                          className="w-7 h-7 rounded-lg bg-white border border-slate-300 font-bold text-[#102139]"
                                        >
                                          +
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedRequestParts((prev) =>
                                              prev.filter((x) => x.Part_ID !== sp.Part_ID)
                                            )
                                          }
                                          className="ml-1 text-red-600 font-bold px-1.5 py-0.5"
                                          aria-label="Remove part"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPartsSubTab('catalogue')}
                                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-[#0F766E] hover:bg-slate-50"
                                >
                                  Browse Bike Parts List to Tap &amp; Add →
                                </button>
                              )}
                            </div>
                          )}

                          {partSubmitMode === 'GENERAL_REPAIR' && (
                            <>
                              <div>
                                <label className="block text-xs font-bold text-[#102139] mb-1">Repair Category</label>
                                <input
                                  type="text"
                                  value={proposedPartCategory}
                                  onChange={(e) => setProposedPartCategory(e.target.value)}
                                  placeholder="Brakes / Electrical / Tyre / Body"
                                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-[#102139] mb-1">Issue Summary *</label>
                                <input
                                  required
                                  type="text"
                                  value={repairSummary}
                                  onChange={(e) => setRepairSummary(e.target.value)}
                                  placeholder="Short summary of the repair needed"
                                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                                />
                              </div>
                            </>
                          )}

                          <div>
                            <label className="block text-xs font-bold text-[#102139] mb-1">Problem / Issue Details *</label>
                            <textarea
                              required
                              rows={3}
                              value={partProblemDesc}
                              onChange={(e) => setPartProblemDesc(e.target.value)}
                              placeholder="Describe the worn part or repair issue..."
                              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                            />
                          </div>

                          <div className="space-y-2">
                            <label className="block text-xs font-bold text-[#102139]">Photo Evidence (Optional)</label>
                            <div className="grid grid-cols-2 gap-2">
                              <label className="cursor-pointer h-10 rounded-xl bg-[#102139] text-white text-xs font-semibold flex items-center justify-center gap-1.5">
                                <Camera className="w-4 h-4 text-[#16C5AC]" />
                                <span>Camera</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const enc = await fileToBase64(file);
                                    setPartReqPhoto({
                                      base64: enc.base64,
                                      mimeType: enc.mimeType,
                                      fileName: enc.fileName,
                                      previewUrl: URL.createObjectURL(file),
                                    });
                                  }}
                                />
                              </label>
                              <label className="cursor-pointer h-10 rounded-xl border border-slate-200 bg-slate-50 text-[#102139] text-xs font-semibold flex items-center justify-center gap-1.5">
                                <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
                                <span>Gallery</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const enc = await fileToBase64(file);
                                    setPartReqPhoto({
                                      base64: enc.base64,
                                      mimeType: enc.mimeType,
                                      fileName: enc.fileName,
                                      previewUrl: URL.createObjectURL(file),
                                    });
                                  }}
                                />
                              </label>
                            </div>
                            {partReqPhoto && (
                              <div className="relative rounded-xl overflow-hidden border border-slate-200 h-28 bg-slate-100">
                                <img src={partReqPhoto.previewUrl} alt="Part issue preview" className="w-full h-full object-cover" />
                                <button
                                  type="button"
                                  onClick={() => setPartReqPhoto(null)}
                                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="submit"
                            disabled={!assignedBike || submittingPartReq}
                            className="w-full h-11 rounded-xl bg-[#102139] text-white text-sm font-bold disabled:opacity-50"
                          >
                            {submittingPartReq ? 'Submitting...' : 'Submit for Admin Approval'}
                          </button>
                        </form>
                      )}

                      {partsSubTab === 'myRequests' && (
                        <div className="space-y-3">
                          {myPartRequests.length === 0 && myRepairRequests.length === 0 ? (
                            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                              No part or repair requests submitted yet.
                            </div>
                          ) : (
                            <>
                              {myPartRequests.map((pr) => (
                                <div key={String(pr.Part_Req_ID)} className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-1.5 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono-num font-bold text-[#102139]">{String(pr.Part_Req_ID)}</span>
                                    <StatusLabel status={String(pr.Workflow_Status)} />
                                  </div>
                                  <div className="font-bold text-sm text-[#102139]">
                                    {String(pr.Proposed_Part_Name)}{' '}
                                    <span className="text-[10px] font-normal text-slate-500">
                                      ({String(pr.Request_Type)})
                                    </span>
                                  </div>
                                  <p className="text-slate-600">{String(pr.Problem_Description)}</p>
                                  {Boolean(pr.Rejection_Reason) && (
                                    <p className="text-red-700 font-medium">Reason: {String(pr.Rejection_Reason)}</p>
                                  )}
                                  {Boolean(pr.Photo_File_ID) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewerDoc({
                                          fileId: String(pr.Photo_File_ID),
                                          title: `Part Request Photo · ${String(pr.Part_Req_ID)}`,
                                        })
                                      }
                                      className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                                    >
                                      View Attached Photo
                                    </button>
                                  )}
                                </div>
                              ))}
                              {myRepairRequests
                                .filter((rr) => !rr.Part_Req_ID)
                                .map((rr) => (
                                  <div key={String(rr.Repair_Req_ID)} className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-1.5 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono-num font-bold text-[#102139]">{String(rr.Repair_Req_ID)}</span>
                                      <StatusLabel status={String(rr.Workflow_Status)} />
                                    </div>
                                    <div className="font-bold text-sm text-[#102139]">{String(rr.Issue_Summary)}</div>
                                    <p className="text-slate-600">{String(rr.Description)}</p>
                                    {Boolean(rr.Admin_Notes) && (
                                      <p className="text-[#102139] font-medium">Admin Note: {String(rr.Admin_Notes)}</p>
                                    )}
                                    {Boolean(rr.Photo_File_ID) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewerDoc({
                                            fileId: String(rr.Photo_File_ID),
                                            title: `Repair Photo · ${String(rr.Repair_Req_ID)}`,
                                          })
                                        }
                                        className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                                      >
                                        View Attached Photo
                                      </button>
                                    )}
                                  </div>
                                ))}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })()}

                  {overlay === 'penalties' && (() => {
                    const q = penaltySearch.trim().toLowerCase();
                    const filteredPenalties = myPenalties.filter((p) => {
                      const appStatus = String(p.ApprovalStatus || 'PENDING').trim().toUpperCase();
                      const payStatus = String(p.PaymentStatus || 'N/A').trim().toUpperCase();
                      if (penaltyStatusFilter !== 'ALL') {
                        if (['PAID', 'UNPAID', 'PARTIALLY_PAID'].includes(penaltyStatusFilter)) {
                          if (!['APPROVED', 'DISPUTED'].includes(appStatus) || payStatus !== penaltyStatusFilter) {
                            return false;
                          }
                        } else if (appStatus !== penaltyStatusFilter) {
                          return false;
                        }
                      }
                      const pDate = String(p.PenaltyDate || String(p.CreatedAt || '').slice(0, 10));
                      if (penaltyFromDate && pDate && pDate < penaltyFromDate) return false;
                      if (penaltyToDate && pDate && pDate > penaltyToDate) return false;
                      if (!q) return true;
                      return (
                        String(p.PenaltyID || '').toLowerCase().includes(q) ||
                        String(p.Reason || '').toLowerCase().includes(q) ||
                        String(p.Description || '').toLowerCase().includes(q) ||
                        String(p.BikeID || '').toLowerCase().includes(q) ||
                        String(p.RegistrationNumber || '').toLowerCase().includes(q) ||
                        String(p.ReferenceID || '').toLowerCase().includes(q) ||
                        String(p.AdminRemarks || '').toLowerCase().includes(q) ||
                        String(p.RejectionReason || '').toLowerCase().includes(q)
                      );
                    });

                    return (
                      <div className="space-y-4">
                        {/* Header Banner */}
                        <div className="bg-[#102139] text-white rounded-2xl p-4 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-[11px] uppercase tracking-wider text-[#16C5AC] font-bold">
                              {lang === 'ar' ? 'سجل الغرامات الكامل' : 'Complete Penalty History'}
                            </div>
                            <h2 className="font-display text-lg font-bold mt-0.5">{t.myPenalties}</h2>
                            <p className="text-[11px] text-slate-300 mt-0.5">
                              {lang === 'ar'
                                ? 'يتم عرض جميع الغرامات المعلقة والمعتمدة والمرفوضة والمدفوعة والملغاة.'
                                : 'Shows every penalty linked to your Rider ID across all statuses. Pending & Rejected records are not payable.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={loadMyPenalties}
                            disabled={loadingPenalties}
                            className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center hover:bg-white/20 shrink-0"
                            aria-label="Refresh Penalties"
                          >
                            <RefreshCw className={`w-4 h-4 text-[#16C5AC] ${loadingPenalties ? 'animate-spin' : ''}`} />
                          </button>
                        </div>

                        {/* Top 6 Summary Cards */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="bg-white rounded-2xl border border-slate-200 p-3">
                            <div className="text-[11px] font-semibold text-slate-500">Total Penalties</div>
                            <div className="font-mono-num text-lg font-extrabold text-[#102139] mt-0.5">
                              {penaltySummary.totalCount}
                            </div>
                            <div className="text-[10px] text-slate-400">All recorded statuses</div>
                          </div>
                          <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-3">
                            <div className="text-[11px] font-semibold text-amber-800">Total Pending</div>
                            <div className="font-mono-num text-lg font-extrabold text-amber-800 mt-0.5">
                              {penaltySummary.pendingAmountAED.toFixed(2)} AED
                            </div>
                            <div className="text-[10px] text-amber-700">
                              {penaltySummary.pendingCount} awaiting Admin approval
                            </div>
                          </div>
                          <div className="bg-white rounded-2xl border border-slate-200 p-3">
                            <div className="text-[11px] font-semibold text-slate-500">Total Approved</div>
                            <div className="font-mono-num text-lg font-extrabold text-[#102139] mt-0.5">
                              {penaltySummary.approvedAmountAED.toFixed(2)} AED
                            </div>
                            <div className="text-[10px] text-slate-400">{penaltySummary.approvedCount} approved</div>
                          </div>
                          <div className="bg-red-50/70 rounded-2xl border border-red-200 p-3">
                            <div className="text-[11px] font-semibold text-red-700">Unpaid Balance</div>
                            <div className="font-mono-num text-lg font-extrabold text-red-700 mt-0.5">
                              {penaltySummary.unpaidBalanceAED.toFixed(2)} AED
                            </div>
                            <div className="text-[10px] text-red-600">Payable balance remaining</div>
                          </div>
                          <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-3">
                            <div className="text-[11px] font-semibold text-emerald-700">Total Paid</div>
                            <div className="font-mono-num text-lg font-extrabold text-emerald-700 mt-0.5">
                              {penaltySummary.paidAmountAED.toFixed(2)} AED
                            </div>
                            <div className="text-[10px] text-emerald-600">{penaltySummary.paidCount} fully paid</div>
                          </div>
                          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3">
                            <div className="text-[11px] font-semibold text-slate-600">Rejected / Cancelled</div>
                            <div className="font-mono-num text-lg font-extrabold text-slate-700 mt-0.5">
                              {penaltySummary.rejectedCount}
                              {penaltySummary.cancelledCount > 0 ? ` / ${penaltySummary.cancelledCount}` : ''}
                            </div>
                            <div className="text-[10px] text-slate-500">Not included in balance</div>
                          </div>
                        </div>

                        {/* Search, Date & Status Filters */}
                        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
                          <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={penaltySearch}
                              onChange={(e) => setPenaltySearch(e.target.value)}
                              placeholder="Search Penalty ID, reason, plate, remarks..."
                              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#16C5AC]"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">From Date</label>
                              <input
                                type="date"
                                value={penaltyFromDate}
                                onChange={(e) => setPenaltyFromDate(e.target.value)}
                                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">To Date</label>
                              <input
                                type="date"
                                value={penaltyToDate}
                                onChange={(e) => setPenaltyToDate(e.target.value)}
                                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-mono-num"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { id: 'ALL', label: 'All' },
                              { id: 'PENDING', label: 'Pending' },
                              { id: 'APPROVED', label: 'Approved' },
                              { id: 'REJECTED', label: 'Rejected' },
                              { id: 'PAID', label: 'Paid' },
                              { id: 'UNPAID', label: 'Unpaid' },
                              { id: 'PARTIALLY_PAID', label: 'Partially Paid' },
                              { id: 'DISPUTED', label: 'Disputed' },
                              { id: 'CANCELLED', label: 'Cancelled' },
                            ].map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => setPenaltyStatusFilter(f.id)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                                  penaltyStatusFilter === f.id
                                    ? 'bg-[#102139] text-white border-[#102139]'
                                    : 'bg-slate-50 text-slate-700 border-slate-200'
                                }`}
                              >
                                {f.label}
                              </button>
                            ))}
                            {(penaltyStatusFilter !== 'ALL' || penaltySearch || penaltyFromDate || penaltyToDate) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPenaltyStatusFilter('ALL');
                                  setPenaltySearch('');
                                  setPenaltyFromDate('');
                                  setPenaltyToDate('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-red-600 hover:bg-red-50"
                              >
                                Clear Filters
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Complete Read-Only Penalty List */}
                        {filteredPenalties.length === 0 ? (
                          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                            <Gavel className="w-8 h-8 text-slate-300 mx-auto" />
                            <p className="text-sm font-semibold text-[#102139]">
                              {myPenalties.length === 0
                                ? 'No penalty records found for your account.'
                                : 'No penalties match the selected filter criteria.'}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {filteredPenalties.map((p) => {
                              const appStatus = String(p.ApprovalStatus || 'PENDING').toUpperCase();
                              const payStatus = String(p.PaymentStatus || 'N/A').toUpperCase();
                              const isPayable = appStatus === 'APPROVED' || appStatus === 'DISPUTED';
                              const finalAmt = Number(p.FinalAmount ?? p.ProposedAmount ?? 0);
                              const proposedAmt = Number(p.ProposedAmount ?? finalAmt);
                              const paidAmt = Number(p.PaidAmount ?? 0);
                              const outBal = Number(p.OutstandingBalance ?? 0);
                              const penaltyDate = String(p.PenaltyDate || String(p.CreatedAt || '').slice(0, 10) || '—');

                              return (
                                <div
                                  key={String(p.PenaltyID)}
                                  className={`bg-white rounded-2xl border p-4 space-y-3 ${
                                    appStatus === 'PENDING'
                                      ? 'border-amber-300'
                                      : appStatus === 'REJECTED' || appStatus === 'CANCELLED'
                                      ? 'border-slate-200'
                                      : payStatus === 'PAID'
                                      ? 'border-emerald-200'
                                      : 'border-red-200'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-mono-num text-xs font-bold text-[#102139]">
                                        {String(p.PenaltyID)}
                                      </div>
                                      <div className="text-[11px] font-mono-num text-slate-500 mt-0.5">
                                        Penalty Date: {penaltyDate}
                                      </div>
                                    </div>
                                    <div className="flex flex-wrap justify-end gap-1 shrink-0">
                                      <StatusLabel status={String(p.DisplayApprovalStatus || appStatus)} />
                                      {isPayable && <StatusLabel status={payStatus} />}
                                    </div>
                                  </div>

                                  {appStatus === 'PENDING' && (
                                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                                      Proposed penalty awaiting Admin approval — not treated as a confirmed payable deduction yet.
                                    </div>
                                  )}

                                  <div className="flex items-baseline justify-between gap-2 bg-slate-50 rounded-xl p-3 border border-slate-100">
                                    <div>
                                      <div className="text-[10px] font-bold uppercase text-slate-500">
                                        {appStatus === 'PENDING' ? 'Proposed Amount' : 'Penalty Amount'}
                                      </div>
                                      <div className="font-mono-num text-lg font-extrabold text-[#102139]">
                                        {finalAmt.toFixed(2)} AED
                                      </div>
                                      {proposedAmt !== finalAmt && (
                                        <div className="text-[10px] text-slate-500 font-mono-num">
                                          Originally Proposed: {proposedAmt.toFixed(2)} AED
                                        </div>
                                      )}
                                    </div>
                                    {isPayable && (
                                      <div className="text-right font-mono-num text-xs space-y-0.5">
                                        <div className="text-emerald-700 font-semibold">
                                          Paid: {paidAmt.toFixed(2)} AED
                                        </div>
                                        <div className="text-red-700 font-bold">
                                          Outstanding: {outBal.toFixed(2)} AED
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="space-y-1.5 text-xs">
                                    <div>
                                      <span className="font-bold text-[#102139]">Reason: </span>
                                      <span className="text-slate-800 font-medium">{String(p.Reason || '—')}</span>
                                    </div>
                                    {Boolean(p.Description) && (
                                      <div>
                                        <span className="font-bold text-[#102139]">Description: </span>
                                        <span className="text-slate-600">{String(p.Description)}</span>
                                      </div>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50/70 rounded-xl p-2.5 border border-slate-100">
                                    <div>
                                      <span className="text-slate-500 block">Related Bike</span>
                                      <span className="font-mono-num font-semibold text-[#102139]">
                                        {p.RegistrationNumber || p.BikeID
                                          ? `${String(p.RegistrationNumber || '—')}${p.BikeID ? ` (${String(p.BikeID)})` : ''}`
                                          : '—'}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-slate-500 block">Source / Reference</span>
                                      <span className="font-mono-num font-semibold text-[#102139]">
                                        {String(p.Source || 'ADMIN_MANUAL')}
                                        {p.ReferenceID ? ` · ${String(p.ReferenceID)}` : ''}
                                      </span>
                                    </div>
                                  </div>

                                  {Boolean(p.RejectionReason) && (
                                    <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                                      <span className="font-bold">Rejection Reason: </span>
                                      {String(p.RejectionReason)}
                                    </div>
                                  )}

                                  {Boolean(p.AdminRemarks) && (
                                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                                      <span className="font-bold text-[#102139]">Admin Remarks: </span>
                                      {String(p.AdminRemarks)}
                                    </div>
                                  )}

                                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] font-mono-num text-slate-500">
                                    <div>Created: {String(p.CreatedAt || '—')}</div>
                                    <div>Updated: {String(p.UpdatedAt || p.CreatedAt || '—')}</div>
                                    {Boolean(p.ReviewedAt) && (
                                      <div>
                                        {appStatus === 'REJECTED' ? 'Rejected' : 'Reviewed'}: {String(p.ReviewedAt)}
                                        {p.ReviewedBy ? ` (${String(p.ReviewedBy)})` : ''}
                                      </div>
                                    )}
                                    {Boolean(p.PaidAt) && <div>Paid At: {String(p.PaidAt)}</div>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {overlay === 'requests' && (
                    <div className="space-y-4">
                      <form onSubmit={handleSubmitRequest} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                        <h3 className="font-display font-bold text-sm text-[#102139]">New Request</h3>
                        <select
                          value={reqType}
                          onChange={(e) => setReqType(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                        >
                          <option value="Bike Maintenance">Bike Maintenance</option>
                          <option value="Leave Request">Leave Request</option>
                          <option value="Document Issue">Document Issue</option>
                          <option value="Other">Other</option>
                        </select>
                        <textarea
                          required
                          rows={3}
                          value={reqDesc}
                          onChange={(e) => setReqDesc(e.target.value)}
                          placeholder="Describe your request..."
                          className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                        />
                        <button type="submit" className="w-full h-10 rounded-xl bg-[#102139] text-white text-sm font-semibold">
                          Submit Request
                        </button>
                      </form>
                      {requests.map((r) => (
                        <div key={String(r.RequestID)} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#102139]">{String(r.RequestType)}</span>
                            <StatusLabel status={String(r.Status)} />
                          </div>
                          <p className="text-xs text-slate-600">{String(r.Description)}</p>
                          <p className="text-[11px] font-mono-num text-slate-400">{String(r.RequestID)} · {String(r.RequestDate)}</p>
                          {Boolean(r.AdminRemarks) && <p className="text-xs text-[#102139] font-medium">Admin: {String(r.AdminRemarks)}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {overlay === 'notifications' && (
                    <div className="space-y-2.5">
                      {notifications.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                          {lang === 'ar' ? 'لا توجد إشعارات حتى الآن.' : 'No notifications yet.'}
                        </div>
                      ) : (
                        notifications.map((n) => {
                          const isRead = String(n.IsRead).toUpperCase() === 'TRUE';
                          const nType = String(n.NotificationType || '');
                          const isUrgent = nType.includes('URGENT');
                          const isWarn = nType.includes('WARNING');
                          return (
                            <div
                              key={String(n.NotificationID)}
                              className={`rounded-2xl border p-4 space-y-1.5 ${
                                isUrgent && !isRead
                                  ? 'bg-red-50 border-red-300 shadow-sm'
                                  : isWarn && !isRead
                                  ? 'bg-amber-50 border-amber-300'
                                  : isRead
                                  ? 'bg-white border-slate-200'
                                  : 'bg-[#16C5AC]/10 border-[#16C5AC]/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {isUrgent && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                                      URGENT
                                    </span>
                                  )}
                                  {isWarn && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold">
                                      ALERT
                                    </span>
                                  )}
                                  <span className="text-sm font-bold text-[#102139] truncate">{String(n.Title)}</span>
                                </div>
                                {!isRead && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await callFledxApi('markNotificationRead', { NotificationID: n.NotificationID }, 'rider');
                                      loadNotifications();
                                      refreshDashboard();
                                    }}
                                    className="text-xs font-semibold text-[#102139] underline shrink-0"
                                  >
                                    {lang === 'ar' ? 'تحديد كمقروء' : 'Mark read'}
                                  </button>
                                )}
                              </div>
                              <p className="text-xs text-slate-700 leading-relaxed">{String(n.Message)}</p>
                              <p className="text-[11px] font-mono-num text-slate-400">{String(n.CreatedAt)}</p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {overlay === 'chat' && (
                    <div className="flex flex-col h-[calc(100dvh-10.5rem)] lg:h-[580px] min-h-[280px] max-h-[600px] bg-white rounded-2xl border border-slate-200 overflow-hidden">
                      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 bg-[#F5F7FA]">
                        {chatMessages.map((m) => {
                          const isRider = m.SenderType === 'RIDER';
                          const isLocation = m.MessageType === 'LOCATION' || Boolean(m.Latitude && m.Longitude);
                          return (
                            <div key={String(m.MessageID)} className={`flex ${isRider ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 ${
                                  isRider ? 'bg-[#102139] text-white' : 'bg-white border border-slate-200 text-[#102139]'
                                }`}
                              >
                                {isLocation ? (
                                  <div className="space-y-2">
                                    <div className="flex items-center gap-1.5 font-bold text-xs text-[#16C5AC]">
                                      <MapPin className="w-4 h-4 text-red-400 shrink-0 animate-bounce" />
                                      <span>Shared GPS Location</span>
                                    </div>
                                    {Boolean(m.Address) && (
                                      <p className="text-xs font-medium leading-snug">{String(m.Address)}</p>
                                    )}
                                    <div className="font-mono-num text-[10px] opacity-75">
                                      {Number(m.Latitude).toFixed(5)}, {Number(m.Longitude).toFixed(5)}
                                    </div>
                                    <a
                                      href={String(m.GoogleMapsUrl || `https://www.google.com/maps?q=${m.Latitude},${m.Longitude}`)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] shadow-sm transition-colors"
                                    >
                                      <Navigation className="w-3.5 h-3.5" />
                                      <span>Open in Google Maps</span>
                                      <ExternalLink className="w-3 h-3 opacity-80" />
                                    </a>
                                  </div>
                                ) : (
                                  <>
                                    {Boolean(m.AttachmentFileID) && (
                                      <img
                                        src={getSecureFileUrl(String(m.AttachmentFileID), 'rider')}
                                        alt="Attachment"
                                        className="max-h-40 rounded-lg mb-1"
                                      />
                                    )}
                                    {Boolean(m.MessageText) && <p>{String(m.MessageText)}</p>}
                                  </>
                                )}
                                <div className="text-[10px] opacity-65 font-mono-num">{String(m.SentAt)}</div>
                              </div>
                            </div>
                          );
                        })}
                        <div ref={chatEndRef} />
                      </div>
                      <div className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-1.5 shrink-0">
                        <label className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-50 shrink-0" title="Attach photo">
                          <Paperclip className="w-4 h-4 text-slate-600" />
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleSendChat(f);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={gettingChatLocation || chatSending}
                          onClick={handleOpenChatLocation}
                          title="Share Current Location"
                          className="h-9 px-2 sm:px-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 flex items-center gap-1 text-[11px] font-bold text-red-600 shrink-0 transition-colors"
                        >
                          <MapPin className={`w-3.5 h-3.5 ${gettingChatLocation ? 'animate-spin' : ''}`} />
                          <span className="hidden sm:inline">Share Location</span>
                        </button>
                        <input
                          type="text"
                          value={chatText}
                          onChange={(e) => setChatText(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                          placeholder="Message FLEDX Support..."
                          className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#16C5AC]"
                        />
                        <button
                          type="button"
                          disabled={chatSending}
                          onClick={() => handleSendChat()}
                          className="w-9 h-9 rounded-xl bg-[#16C5AC] text-[#102139] flex items-center justify-center shrink-0 shadow-xs"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {overlay === 'teamContacts' && (
                    <div className="space-y-4">
                      <div className="bg-gradient-to-r from-[#102139] to-[#1e3a60] text-white p-5 rounded-2xl shadow-lg">
                        <h2 className="font-display font-bold text-lg mb-1">{t.teamContacts}</h2>
                        <p className="text-xs text-slate-300">
                          {lang === 'ar' ? 'تواصل مباشرة مع فرق عمل فليدكس عبر واتساب أو الاتصال الهاتفي' : 'Connect directly with FLEDX teams via WhatsApp or phone call.'}
                        </p>
                      </div>
                      <div className="space-y-3">
                        {teamContacts.map((c) => {
                          const name = lang === 'ar' ? String(c.NameArabic || c.NameEnglish) : String(c.NameEnglish);
                          const dept = lang === 'ar' ? String(c.DepartmentArabic || c.DepartmentEnglish) : String(c.DepartmentEnglish);
                          const wa = String(c.WhatsAppNumber || '');
                          const phone = String(c.PhoneNumber || '');
                          return (
                            <div key={String(c.ContactID)} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col gap-3">
                              <div className="flex flex-wrap items-start justify-between gap-1.5">
                                <div className="min-w-0">
                                  <h3 className="font-display font-bold text-sm text-[#102139] truncate">{name}</h3>
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold inline-block mt-0.5">{dept}</span>
                                </div>
                                <span className="font-mono-num text-xs text-slate-500 break-all">{wa}</span>
                              </div>
                              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                                {wa && (
                                  <a
                                    href={`https://wa.me/${wa.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(lang === 'ar' ? 'مرحباً، أحتاج إلى مساعدة من فريق فليدكس.' : 'Hello, I need assistance from FLEDX team.')}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 text-white font-semibold text-xs flex items-center justify-center gap-2 hover:bg-emerald-700 transition-colors shadow"
                                  >
                                    <MessageSquare className="w-4 h-4" />
                                    <span>{t.whatsapp}</span>
                                  </a>
                                )}
                                {phone && (
                                  <a
                                    href={`tel:${phone}`}
                                    className="py-2 px-4 rounded-xl bg-[#102139] text-white font-semibold text-xs flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors shadow"
                                  >
                                    <span>{t.call}</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {teamContacts.length === 0 && (
                          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200">
                            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                            <p className="text-xs text-slate-500">{lang === 'ar' ? 'لا توجد جهات اتصال متاحة حالياً.' : 'No team contacts available.'}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {overlay === 'settings' && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                      <h3 className="font-display font-bold text-[#102139]">
                        {lang === 'ar' ? 'اللغة والتخطيط' : 'Language & Layout'}
                      </h3>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setLang('en')}
                          className={`h-11 rounded-xl text-sm font-semibold border ${
                            lang === 'en' ? 'bg-[#102139] text-white border-[#102139]' : 'bg-white text-[#102139] border-slate-200'
                          }`}
                        >
                          English (LTR)
                        </button>
                        <button
                          type="button"
                          onClick={() => setLang('ar')}
                          className={`h-11 rounded-xl text-sm font-semibold border ${
                            lang === 'ar' ? 'bg-[#102139] text-white border-[#102139]' : 'bg-white text-[#102139] border-slate-200'
                          }`}
                        >
                          العربية (RTL)
                        </button>
                      </div>

                      {/* Ringtone & Notification Sound Settings */}
                      <div className="pt-3 border-t border-slate-100 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="text-xs font-bold text-[#102139]">
                              {lang === 'ar' ? 'نغمة تنبيه الإشعارات' : 'Notification Ringtone'}
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              {lang === 'ar' ? 'تشغيل رنين عند وصول تنبيه من الإدارة' : 'Play ringtone when Admin sends an alert or message'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !soundEnabled;
                              setSoundEnabled(next);
                              setRingtoneEnabled(next);
                              if (next) playNotificationRingtone(ringStyle, true);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                              soundEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {soundEnabled ? (lang === 'ar' ? 'مفعل' : 'ON') : (lang === 'ar' ? 'صامت' : 'MUTED')}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'classic', label: lang === 'ar' ? 'رنين كلاسيكي' : 'Classic Ring' },
                              { id: 'chime', label: lang === 'ar' ? 'نغمة هادئة' : 'Soft Chime' },
                              { id: 'urgent', label: lang === 'ar' ? 'إنذار عاجل' : 'Urgent Alert' },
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
                              className={`py-2 px-2 rounded-xl text-xs font-semibold border ${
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
                          className="w-full h-10 rounded-xl border border-[#102139] text-[#102139] text-xs font-bold flex items-center justify-center gap-2 hover:bg-slate-50"
                        >
                          <Volume2 className="w-4 h-4 text-[#16C5AC]" />
                          <span>{lang === 'ar' ? 'اختبار نغمة التنبيه' : 'Test Notification Ringtone'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* MAIN 4 TABS */}
                  {!overlay && tab === 'home' && (
                    <>
                      {/* Welcome Card with Prominent Profile Photo */}
                      <div className="bg-[#102139] text-white rounded-2xl p-5 flex items-center gap-4">
                        <img
                          src={
                            rider.ProfilePhotoFileID
                              ? getSecureFileUrl(String(rider.ProfilePhotoFileID), 'rider')
                              : '/assets/images/rider_avatar_default_1794775314769.jpg'
                          }
                          alt={String(rider.FullName)}
                          className="w-16 h-16 rounded-2xl object-cover border-2 border-[#16C5AC] shrink-0 bg-white"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-[#16C5AC] font-semibold">
                            {String(rider.RiderID)} · {String(rider.Status)}
                          </p>
                          <h2 className="font-display text-lg font-bold mt-0.5 truncate">
                            {t.welcome}, {String(rider.FullName)}
                          </h2>
                          <p className="text-xs text-slate-300 mt-0.5 truncate">
                            {String(rider.Project || 'No Project')} · {String(rider.WorkLocation || 'UAE')}
                          </p>
                        </div>
                      </div>

                      {/* Assigned Bike Card */}
                      {assignedBike ? (
                        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                          <img
                            src={
                              assignedBike.BikePhotoFileID
                                ? getSecureFileUrl(String(assignedBike.BikePhotoFileID), 'rider')
                                : '/assets/images/fledx_delivery_bike_1794775315282.jpg'
                            }
                            alt={String(assignedBike.BikeBrand)}
                            className="w-full h-36 object-cover bg-slate-100"
                            referrerPolicy="no-referrer"
                          />
                          <div className="p-4 space-y-2">
                            <div className="flex items-center justify-between">
                              <h3 className="font-display font-bold text-[#102139]">
                                {String(assignedBike.BikeBrand)} {String(assignedBike.BikeModel)}
                              </h3>
                              <StatusLabel status={String(assignedBike.AssignmentStatus)} />
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                              <div>
                                Plate: <span className="font-mono-num font-semibold text-[#102139]">{String(assignedBike.RegistrationNumber)}</span>
                              </div>
                              <div>
                                Location: <span className="font-semibold text-[#102139]">{String(assignedBike.WorkLocation)}</span>
                              </div>
                              <div>
                                Odometer: <span className="font-mono-num font-semibold text-[#102139]">{String(assignedBike.CurrentKM)} KM</span>
                              </div>
                              <div>
                                Status: <span className="font-semibold text-[#102139]">{String(assignedBike.BikeStatus)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                          <Bike className="w-8 h-8 text-slate-400 mx-auto" />
                          <p className="text-sm font-medium text-[#102139]">{t.noBike}</p>
                        </div>
                      )}

                      {/* Mulkiya & Document Expiry Summary Card */}
                      {(() => {
                        const emDoc = myDocs.find((d) => String(d.DocumentType || '').toUpperCase() === 'EMIRATES_ID');
                        const bikeHasFile = Boolean(assignedBike?.MulkiyaFileID);
                        const mulkiyaStatus = assignedBike
                          ? String(assignedBike.Mulkiya_Status || 'NOT_UPLOADED')
                          : 'NOT_UPLOADED';
                        const mulkiyaExpText = assignedBike
                          ? String(assignedBike.Mulkiya_Expiry_Date || assignedBike.MulkiyaExpiry || 'Expiry Not Set')
                          : 'No Bike Assigned';
                        const daysRem =
                          assignedBike && typeof assignedBike.Days_To_Expiry === 'number'
                            ? assignedBike.Days_To_Expiry
                            : null;
                        return (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <h3 className="font-display font-bold text-sm text-[#102139]">Mulkiya &amp; Document Expiry</h3>
                              <button
                                type="button"
                                onClick={() => setOverlay('documents')}
                                className="text-xs font-semibold text-[#0F766E] hover:underline"
                              >
                                Manage All
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 space-y-1.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-bold text-slate-700">Mulkiya Expiry</span>
                                  <StatusBadge status={mulkiyaStatus} size="xs" />
                                </div>
                                <div className="text-xs text-[#102139] font-mono-num font-semibold">
                                  {mulkiyaExpText}
                                  {daysRem !== null && (
                                    <span className="block text-[11px] text-slate-500 font-normal">
                                      {formatDaysRemainingLabel(daysRem)}
                                    </span>
                                  )}
                                </div>
                                {assignedBike && bikeHasFile ? (
                                  <div className="pt-1 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewerDoc({
                                          fileId: String(assignedBike.MulkiyaFileID),
                                          title: `Mulkiya · ${String(assignedBike.RegistrationNumber)}`,
                                          subtitle: `${String(assignedBike.BikeBrand)} ${String(assignedBike.BikeModel)} (${String(assignedBike.BikeID)})`,
                                          expiryDate: String(assignedBike.MulkiyaExpiry || ''),
                                          expiryStatus: mulkiyaStatus,
                                          daysRemaining: daysRem,
                                        })
                                      }
                                      className="text-[11px] font-bold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>View Mulkiya</span>
                                    </button>
                                    <a
                                      href={getSecureFileUrl(String(assignedBike.MulkiyaFileID), 'rider', { download: true })}
                                      download={`Mulkiya_${String(assignedBike.RegistrationNumber || assignedBike.BikeID)}`}
                                      className="text-[11px] font-semibold text-slate-600 hover:underline inline-flex items-center gap-1"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>Download</span>
                                    </a>
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-slate-500 pt-0.5">
                                    {assignedBike
                                      ? 'Mulkiya file not uploaded yet.'
                                      : 'Only visible while a bike is assigned to you.'}
                                  </div>
                                )}
                              </div>

                              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 space-y-1.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-bold text-slate-700">Emirates ID</span>
                                  <StatusBadge
                                    status={
                                      emDoc
                                        ? String(emDoc.Expiry_Status || emDoc.ReviewStatus || 'PENDING')
                                        : 'NOT_UPLOADED'
                                    }
                                    size="xs"
                                  />
                                </div>
                                <div className="text-xs text-[#102139] font-mono-num font-semibold">
                                  {emDoc ? `Exp: ${String(emDoc.ExpiryDate || 'Not Set')}` : 'Not Uploaded'}
                                </div>
                                <div className="pt-1 flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setOverlay('documents')}
                                    className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                                  >
                                    {emDoc ? 'View / Replace' : 'Upload Emirates ID'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Quick Penalty Balance & Status Summary Card (when rider has any penalties) */}
                      {penaltySummary.totalCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setOverlay('penalties')}
                          className="w-full text-left bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3 hover:border-[#16C5AC] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#102139] text-[#16C5AC] flex items-center justify-center shrink-0">
                              <Gavel className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#102139]">
                                {t.myPenalties} ({penaltySummary.totalCount})
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                Unpaid: <span className="font-mono-num font-bold text-red-700">{penaltySummary.unpaidBalanceAED.toFixed(2)} AED</span>
                                {penaltySummary.pendingCount > 0
                                  ? ` · ${penaltySummary.pendingCount} Pending (${penaltySummary.pendingAmountAED.toFixed(2)} AED)`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-[#0F766E] shrink-0">View All →</span>
                        </button>
                      )}

                      {/* Quick Action Cards */}
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { label: t.myDocuments, icon: FileCheck2, onClick: () => setOverlay('documents') },
                          { label: t.myBike, icon: Bike, onClick: () => setTab('bike') },
                          { label: t.oilChange, icon: Droplets, onClick: () => setTab('oil') },
                          { label: t.partsAndRepairs, icon: Wrench, onClick: () => setOverlay('parts') },
                          {
                            label:
                              penaltySummary.totalCount > 0
                                ? `${t.myPenalties} (${penaltySummary.totalCount})`
                                : t.myPenalties,
                            icon: Gavel,
                            onClick: () => setOverlay('penalties'),
                          },
                          {
                            label: unreadChat > 0 ? `${t.liveChat} (${unreadChat})` : t.liveChat,
                            icon: MessageSquare,
                            onClick: () => setOverlay('chat'),
                          },
                          { label: t.teamContacts, icon: Package, onClick: () => setOverlay('teamContacts') },
                        ].map((qa) => (
                          <button
                            key={qa.label}
                            type="button"
                            onClick={qa.onClick}
                            className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col items-center justify-center gap-2 hover:border-[#16C5AC] transition-colors min-h-[90px]"
                          >
                            <qa.icon className="w-6 h-6 text-[#16C5AC]" />
                            <span className="text-xs font-semibold text-[#102139] text-center">{qa.label}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {!overlay && tab === 'bike' && (
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                      {!assignedBike ? (
                        <div className="p-5 py-8 text-center space-y-2">
                          <Bike className="w-9 h-9 text-slate-400 mx-auto" />
                          <p className="text-sm text-slate-600">{t.noBike}</p>
                        </div>
                      ) : (
                        <>
                          <img
                            src={
                              assignedBike.BikePhotoFileID
                                ? getSecureFileUrl(String(assignedBike.BikePhotoFileID), 'rider')
                                : '/assets/images/fledx_delivery_bike_1794775315282.jpg'
                            }
                            alt={String(assignedBike.BikeBrand)}
                            className="w-full h-44 object-cover bg-slate-100"
                            referrerPolicy="no-referrer"
                          />
                          <div className="p-5 space-y-3">
                            <div className="flex items-center justify-between">
                              <h3 className="font-display text-lg font-bold text-[#102139]">
                                {String(assignedBike.BikeBrand)} {String(assignedBike.BikeModel)}
                              </h3>
                              <StatusLabel status={String(assignedBike.BikeStatus)} />
                            </div>
                            <div className="divide-y divide-slate-100 text-sm">
                              {[
                                ['Bike ID', assignedBike.BikeID],
                                ['Registration Number', assignedBike.RegistrationNumber],
                                ['Bike Owner', assignedBike.BikeOwner],
                                ['Work Location', assignedBike.WorkLocation],
                                ['Current KM', `${assignedBike.CurrentKM} KM`],
                                ['Assigned Date', assignedBike.AssignedDate],
                                ['Mulkiya Expiry', assignedBike.MulkiyaExpiry || 'Not Set'],
                              ].map(([k, v]) => (
                                <div key={String(k)} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-slate-500">{String(k)}</span>
                                  <span className="font-mono-num font-semibold text-[#102139] break-all">{String(v)}</span>
                                </div>
                              ))}
                              <div className="py-2.5 flex items-center justify-between gap-2">
                                <span className="text-slate-500">Mulkiya Status</span>
                                <StatusBadge status={String(assignedBike.Mulkiya_Status || 'NOT_UPLOADED')} size="xs" />
                              </div>
                            </div>
                            {assignedBike.MulkiyaFileID ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setViewerDoc({
                                    fileId: String(assignedBike.MulkiyaFileID),
                                    title: `Mulkiya · ${String(assignedBike.RegistrationNumber)}`,
                                    subtitle: `${String(assignedBike.BikeBrand)} ${String(assignedBike.BikeModel)} (${String(assignedBike.BikeID)})`,
                                    expiryDate: String(assignedBike.MulkiyaExpiry || ''),
                                    expiryStatus: String(assignedBike.Mulkiya_Status || 'NOT_UPLOADED'),
                                    daysRemaining:
                                      typeof assignedBike.Days_To_Expiry === 'number' ? assignedBike.Days_To_Expiry : null,
                                  })
                                }
                                className="w-full h-11 rounded-xl bg-[#102139] text-white font-semibold text-sm flex items-center justify-center gap-2"
                              >
                                <FileText className="w-4 h-4 text-[#16C5AC]" />
                                View Bike Mulkiya
                              </button>
                            ) : (
                              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                                Mulkiya file not uploaded yet for this bike.
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {!overlay && tab === 'oil' && (
                    <div className="space-y-4">
                      {/* Rider Information Card */}
                      <div className="bg-[#102139] text-white rounded-2xl p-4 flex items-center gap-3.5">
                        <img
                          src={
                            rider.ProfilePhotoFileID
                              ? getSecureFileUrl(String(rider.ProfilePhotoFileID), 'rider')
                              : '/assets/images/rider_avatar_default_1794775314769.jpg'
                          }
                          alt={String(rider.FullName)}
                          className="w-16 h-16 rounded-2xl object-cover border-2 border-[#16C5AC] shrink-0 bg-white"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                          <div className="text-[10px] font-bold tracking-wider text-[#16C5AC] uppercase">Rider Information</div>
                          <div className="font-display font-bold text-base truncate">{String(rider.FullName)}</div>
                          <div className="font-mono-num text-slate-300">
                            {String(rider.RiderID)} · {String(rider.Mobile)}
                          </div>
                          <div className="text-slate-300 truncate">
                            {String(rider.Project)} · {String(rider.WorkLocation)}
                          </div>
                        </div>
                      </div>

                      {!oilStatus?.hasBike ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
                          {t.noBike}
                        </div>
                      ) : (
                        (() => {
                          const rules = oilStatus.rules as Record<string, unknown>;
                          const bikeObj = oilStatus.bike as Record<string, unknown>;
                          const lastApprovedKm = Number(rules.lastApprovedKm || 0);
                          const hasActive = Boolean(rules.hasActiveRequest);
                          const allowDuplicate = Boolean(rules.allowDuplicateRequests);
                          const isBlockedByActive = hasActive && !allowDuplicate;
                          const activeReq = (rules.activeRequest as Record<string, unknown> | null) || null;
                          const enteredKm = Number(oilKmInput);
                          const hasInput = oilKmInput.trim() !== '' && Number.isFinite(enteredKm) && enteredKm >= 0;
                          const isBelowLast = hasInput && enteredKm < lastApprovedKm;
                          const diffKm = hasInput && !isBelowLast ? enteredKm - lastApprovedKm : 0;

                          return (
                            <>
                              {/* Bike Information & Oil Change Request Form */}
                              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="text-[10px] font-bold uppercase text-slate-400">Bike Information</div>
                                    <h3 className="font-display font-bold text-[#102139] text-base">
                                      {String(bikeObj.BikeBrand)} {String(bikeObj.BikeModel || '')}
                                    </h3>
                                    <p className="text-xs text-slate-600 font-mono-num">
                                      Bike No: {String(bikeObj.BikeID)} · Reg: {String(bikeObj.RegistrationNumber)}
                                    </p>
                                  </div>
                                  <Droplets className="w-6 h-6 text-[#16C5AC] shrink-0" />
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                    <div className="text-slate-500">Last Approved Oil Change KM</div>
                                    <div className="font-mono-num text-base font-bold text-[#102139] mt-0.5">
                                      {lastApprovedKm.toLocaleString()} KM
                                    </div>
                                    <div className="font-mono-num text-[10px] text-slate-400">
                                      {String(rules.lastApprovedDate || 'Verified baseline')}
                                    </div>
                                  </div>
                                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                    <div className="text-slate-500">Bike Model &amp; Location</div>
                                    <div className="font-semibold text-sm text-[#102139] mt-0.5 truncate">
                                      {String(bikeObj.BikeModel || bikeObj.BikeBrand)}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate">
                                      {String(bikeObj.WorkLocation || rider.WorkLocation)}
                                    </div>
                                  </div>
                                </div>

                                {isBlockedByActive && activeReq && (
                                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                                    <div className="font-bold">
                                      Active Request in Progress ({String(activeReq.Request_ID || activeReq.RequestID)})
                                    </div>
                                    <div>
                                      Status:{' '}
                                      <strong className="font-mono-num">
                                        {String(activeReq.Workflow_Status || activeReq.RequestStatus)}
                                      </strong>
                                      . You can submit a new request once the current request is completed or rejected.
                                    </div>
                                  </div>
                                )}

                                <form onSubmit={handleSubmitOilChange} className="space-y-3 pt-1">
                                  <div>
                                    <label className="block text-xs font-bold text-[#102139] mb-1">
                                      Enter Current KM
                                    </label>
                                    <input
                                      type="number"
                                      required
                                      min={lastApprovedKm}
                                      disabled={isBlockedByActive}
                                      value={oilKmInput}
                                      onChange={(e) => setOilKmInput(e.target.value)}
                                      placeholder={`Enter Current KM (min ${lastApprovedKm.toLocaleString()})`}
                                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-[#16C5AC] disabled:bg-slate-100"
                                    />
                                  </div>

                                  {hasInput && (
                                    <div
                                      className={`p-3 rounded-xl border text-xs ${
                                        isBelowLast
                                          ? 'bg-red-50 border-red-200 text-red-700'
                                          : 'bg-teal-50 border-teal-200 text-[#102139]'
                                      }`}
                                    >
                                      {isBelowLast ? (
                                        <span className="font-semibold">
                                          Current KM cannot be lower than Last Approved Service KM ({lastApprovedKm.toLocaleString()} KM).
                                        </span>
                                      ) : (
                                        <div className="flex items-center justify-between gap-2 font-semibold">
                                          <span>KM Difference since last approved service:</span>
                                          <span className="font-mono-num font-bold text-[#0F766E]">
                                            +{diffKm.toLocaleString()} KM
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  <div className="space-y-2">
                                    <label className="block text-xs font-bold text-[#102139]">
                                      Odometer / Receipt Photos or PDFs (Optional, Multiple Allowed)
                                    </label>
                                    <div className="grid grid-cols-2 gap-2">
                                      <label className="h-10 px-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
                                        <Camera className="w-3.5 h-3.5 text-[#16C5AC]" />
                                        <span>Take Photo</span>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          capture="environment"
                                          disabled={isBlockedByActive}
                                          className="hidden"
                                          onChange={async (e) => {
                                            const f = e.target.files?.[0];
                                            e.target.value = '';
                                            if (!f) return;
                                            const enc = await fileToBase64(f);
                                            setOilAttachedFiles((prev) => [
                                              ...prev,
                                              {
                                                base64: enc.base64,
                                                fileName: enc.fileName,
                                                mimeType: enc.mimeType,
                                                preview: URL.createObjectURL(f),
                                              },
                                            ]);
                                          }}
                                        />
                                      </label>
                                      <label className="h-10 px-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
                                        <Upload className="w-3.5 h-3.5 text-[#16C5AC]" />
                                        <span>Upload Photo/PDF</span>
                                        <input
                                          type="file"
                                          multiple
                                          accept="image/*,application/pdf"
                                          disabled={isBlockedByActive}
                                          className="hidden"
                                          onChange={async (e) => {
                                            const files = Array.from(e.target.files || []);
                                            e.target.value = '';
                                            if (files.length === 0) return;
                                            const added = await Promise.all(
                                              files.map(async (f) => {
                                                const enc = await fileToBase64(f);
                                                return {
                                                  base64: enc.base64,
                                                  fileName: enc.fileName,
                                                  mimeType: enc.mimeType,
                                                  preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : '',
                                                };
                                              })
                                            );
                                            setOilAttachedFiles((prev) => [...prev, ...added]);
                                          }}
                                        />
                                      </label>
                                    </div>
                                    {oilAttachedFiles.length > 0 && (
                                      <div className="space-y-1.5">
                                        {oilAttachedFiles.map((f, idx) => (
                                          <div
                                            key={`${f.fileName}-${idx}`}
                                            className="p-2 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between gap-2 text-xs"
                                          >
                                            <div className="flex items-center gap-2 min-w-0">
                                              {f.preview ? (
                                                <img src={f.preview} alt="" className="w-8 h-8 rounded-lg object-cover shrink-0" />
                                              ) : (
                                                <FileText className="w-4 h-4 text-[#0F766E] shrink-0" />
                                              )}
                                              <span className="truncate font-medium text-[#102139]">{f.fileName}</span>
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setOilAttachedFiles((prev) => prev.filter((_, i) => i !== idx))
                                              }
                                              className="p-1 text-slate-500 hover:text-red-600"
                                              aria-label="Remove attachment"
                                            >
                                              <X className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    type="submit"
                                    disabled={submittingOil || isBlockedByActive || isBelowLast}
                                    className="w-full h-11 rounded-xl bg-[#102139] text-white font-semibold text-sm hover:bg-[#193256] disabled:opacity-50"
                                  >
                                    {submittingOil
                                      ? 'Sending Request...'
                                      : isBlockedByActive
                                      ? 'Active Request Already Open'
                                      : 'Send Approval Request'}
                                  </button>
                                </form>
                              </div>

                              {/* My Oil Change Requests & Timeline */}
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between px-1">
                                  <h4 className="font-display font-bold text-xs uppercase text-slate-500">
                                    My Oil Change Requests ({oilHistory.length})
                                  </h4>
                                  <button
                                    type="button"
                                    onClick={() => setOverlay('oilHistory')}
                                    className="text-xs font-semibold text-[#16C5AC] hover:underline"
                                  >
                                    Full History
                                  </button>
                                </div>
                                {oilHistory.length === 0 ? (
                                  <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-xs text-slate-500">
                                    No oil change requests submitted yet.
                                  </div>
                                ) : (
                                  oilHistory.slice(0, 5).map((item) => renderOilRequestCard(item))
                                )}
                              </div>
                            </>
                          );
                        })()
                      )}
                    </div>
                  )}

                  {!overlay && tab === 'profile' && (
                    <form onSubmit={handleUpdateProfile} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                      <div className="flex items-center gap-3.5 pb-3 border-b border-slate-100">
                        <img
                          src={
                            rider.ProfilePhotoFileID
                              ? getSecureFileUrl(String(rider.ProfilePhotoFileID), 'rider')
                              : '/assets/images/rider_avatar_default_1794775314769.jpg'
                          }
                          alt={String(rider.FullName)}
                          className="w-16 h-16 rounded-2xl object-cover border border-[#16C5AC] shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="flex-1">
                          <div className="font-mono-num text-xs text-slate-500">Rider ID (Read-Only)</div>
                          <div className="font-mono-num font-bold text-[#102139]">{String(rider.RiderID)}</div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold cursor-pointer">
                              <Camera className="w-3.5 h-3.5 text-[#16C5AC]" />
                              <span>{uploadingPhoto ? 'Uploading...' : 'Click Photo'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="user"
                                className="hidden"
                                onChange={(e) => handleUploadProfilePhoto(e.target.files?.[0])}
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[#102139] text-xs font-semibold cursor-pointer">
                              <ImageIcon className="w-3.5 h-3.5 text-[#16C5AC]" />
                              <span>Upload Photo</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleUploadProfilePhoto(e.target.files?.[0])}
                              />
                            </label>
                          </div>
                        </div>
                        <StatusLabel status={String(rider.Status)} />
                      </div>
                      {[
                        { key: 'FullName', label: 'Full Name' },
                        { key: 'Mobile', label: 'Mobile' },
                        { key: 'Email', label: 'Email (Optional)' },
                      ].map((f) => (
                        <div key={f.key}>
                          <label className="block text-xs font-semibold text-[#102139] mb-1">{f.label}</label>
                          <input
                            type="text"
                            value={profileForm[f.key as keyof typeof profileForm]}
                            onChange={(e) => setProfileForm({ ...profileForm, [f.key]: e.target.value })}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                          />
                        </div>
                      ))}
                      {[
                        { key: 'Project', label: 'Project', opts: dropdowns.projects },
                        { key: 'BikeBrand', label: 'Bike Brand', opts: dropdowns.bikeBrands },
                        { key: 'BikeOwner', label: 'Bike Owner', opts: dropdowns.bikeOwners },
                        { key: 'WorkLocation', label: 'Work Location', opts: dropdowns.workLocations },
                      ].map((d) => (
                        <div key={d.key}>
                          <label className="block text-xs font-semibold text-[#102139] mb-1">{d.label}</label>
                          <select
                            value={profileForm[d.key as keyof typeof profileForm]}
                            onChange={(e) => setProfileForm({ ...profileForm, [d.key]: e.target.value })}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                          >
                            {d.opts.map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                      <button type="submit" className="w-full h-11 rounded-xl bg-[#102139] text-white font-semibold text-sm">
                        {t.saveChanges}
                      </button>
                    </form>
                  )}
                </div>

                {/* Flex-Locked Bottom Navigation (Never covers content or keyboard) */}
                <nav className="shrink-0 w-full min-h-16 bg-[#102139] border-t border-slate-700 grid grid-cols-4 z-30 shadow-2xl safe-bottom">
                  {(
                    [
                      { id: 'home', label: t.home, icon: Home },
                      { id: 'bike', label: t.myBike, icon: Bike },
                      { id: 'oil', label: t.oilChange, icon: Droplets },
                      { id: 'profile', label: t.myProfile, icon: User },
                    ] as const
                  ).map((item) => {
                    const active = !overlay && tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setOverlay(null);
                          setTab(item.id);
                        }}
                        className={`flex flex-col items-center justify-center gap-1 px-1 text-[10px] sm:text-[11px] font-semibold ${
                          active ? 'text-[#16C5AC]' : 'text-slate-300'
                        }`}
                      >
                        <item.icon className={`w-5 h-5 ${active ? 'text-[#16C5AC]' : 'text-slate-300'}`} />
                        <span className={`truncate max-w-full ${active ? 'text-[#16C5AC]' : 'text-slate-300'}`}>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>

                {/* Hamburger Drawer (All 10 Items) */}
                {drawerOpen && (
                  <div className="absolute inset-0 z-40 flex">
                    <div className="w-[min(18rem,85vw)] bg-white h-full shadow-xl flex flex-col">
                      <div className="bg-[#102139] text-white p-5">
                        <div className="flex items-center justify-between">
                          <span className="font-display font-extrabold text-xl text-[#16C5AC]">FLEDX</span>
                          <button type="button" onClick={() => setDrawerOpen(false)} className="text-slate-300">
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                        <p className="font-semibold text-sm mt-3">{String(rider.FullName)}</p>
                        <p className="font-mono-num text-xs text-slate-300">{String(rider.RiderID)}</p>
                      </div>
                      <div className="flex-1 overflow-y-auto py-2">
                        {[
                          { label: t.myProfile, icon: User, action: () => { setOverlay(null); setTab('profile'); } },
                          { label: t.myBike, icon: Bike, action: () => { setOverlay(null); setTab('bike'); } },
                          { label: t.myDocuments, icon: FileCheck2, action: () => setOverlay('documents') },
                          { label: t.mulkiya, icon: FileText, action: () => setOverlay('mulkiya') },
                          { label: t.oilChange, icon: Droplets, action: () => { setOverlay(null); setTab('oil'); } },
                          { label: t.partsAndRepairs, icon: Wrench, action: () => setOverlay('parts') },
                          { label: t.myPenalties, icon: Gavel, action: () => setOverlay('penalties') },
                          { label: t.myRequests, icon: ClipboardList, action: () => setOverlay('requests') },
                          { label: t.notifications, icon: Bell, action: () => setOverlay('notifications') },
                          { label: t.liveChat, icon: MessageSquare, action: () => setOverlay('chat') },
                          { label: t.teamContacts, icon: MessageSquare, action: () => setOverlay('teamContacts') },
                          { label: t.language, icon: Globe, action: () => setOverlay('settings') },
                        ].map((m) => (
                          <button
                            key={m.label}
                            type="button"
                            onClick={() => {
                              setDrawerOpen(false);
                              m.action();
                            }}
                            className="w-full px-5 py-3 flex items-center gap-3 text-sm font-medium text-[#102139] hover:bg-slate-50 text-left"
                          >
                            <m.icon className="w-4 h-4 text-[#16C5AC]" />
                            <span>{m.label}</span>
                          </button>
                        ))}
                        <div className="border-t border-slate-100 mt-2 pt-2">
                          <button
                            type="button"
                            onClick={handleLogout}
                            className="w-full px-5 py-3 flex items-center gap-3 text-sm font-semibold text-red-600 hover:bg-red-50 text-left"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>{t.logout}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="flex-1 bg-black/40" onClick={() => setDrawerOpen(false)} />
                  </div>
                )}

                {/* Full-Screen Secure Document & Mulkiya Viewer */}
                {viewerDoc && (
                  <MulkiyaDocumentViewer
                    fileId={viewerDoc.fileId}
                    scope="rider"
                    title={viewerDoc.title}
                    subtitle={viewerDoc.subtitle}
                    expiryDate={viewerDoc.expiryDate}
                    expiryStatus={viewerDoc.expiryStatus}
                    daysRemaining={viewerDoc.daysRemaining}
                    allowDownload={true}
                    onClose={() => setViewerDoc(null)}
                  />
                )}

                {emergencyModalOpen && (
                  <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl">
                      <div className="bg-red-600 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6 animate-pulse shrink-0" />
                          <span className="font-display font-bold text-sm sm:text-base truncate">Emergency / Breakdown SOS</span>
                        </div>
                        <button type="button" onClick={() => setEmergencyModalOpen(false)} className="shrink-0">
                          <X className="w-6 h-6" />
                        </button>
                      </div>
                      <form onSubmit={handleEmergencySubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                        <div>
                          <label className="block text-xs font-bold text-[#102139] mb-1.5">Emergency Type</label>
                          <select
                            value={emergencyType}
                            onChange={(e) => setEmergencyType(e.target.value)}
                            className="w-full h-11 px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold focus:outline-none focus:border-red-600"
                          >
                            <option value="Bike Breakdown">Bike Breakdown</option>
                            <option value="Engine Issue">Engine Issue</option>
                            <option value="Tyre Puncture">Tyre Puncture</option>
                            <option value="Accident / Collision">Accident / Collision</option>
                            <option value="Urgent Medical / Assistance">Urgent Medical / Assistance</option>
                            <option value="Other Emergency">Other Emergency</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-[#102139] mb-1.5">Description / Issue Details</label>
                          <textarea
                            required
                            rows={3}
                            value={emergencyDesc}
                            onChange={(e) => setEmergencyDesc(e.target.value)}
                            placeholder="Explain what happened, location, or bike issue..."
                            className="w-full p-3 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-red-600"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-[#102139] mb-1.5">Live Camera Only (Gallery Disabled)</label>
                          <div className="grid grid-cols-2 gap-2.5">
                            <label className="h-12 rounded-xl bg-red-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md hover:bg-red-700 px-2 text-center">
                              <Camera className="w-4 h-4 shrink-0" />
                              <span>Take Live Photo</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  const enc = await fileToBase64(file);
                                  setEmergencyFile({
                                    base64: enc.base64,
                                    mimeType: file.type || 'image/jpeg',
                                    fileName: file.name || `emergency_${Date.now()}.jpg`,
                                    previewUrl: URL.createObjectURL(file),
                                  });
                                }}
                              />
                            </label>
                            <label className="h-12 rounded-xl bg-[#102139] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md hover:bg-[#193256] px-2 text-center">
                              <Video className="w-4 h-4 text-[#16C5AC] shrink-0" />
                              <span>Record Live Video</span>
                              <input
                                type="file"
                                accept="video/*"
                                capture="environment"
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  const enc = await fileToBase64(file);
                                  setEmergencyFile({
                                    base64: enc.base64,
                                    mimeType: file.type || 'video/mp4',
                                    fileName: file.name || `emergency_${Date.now()}.mp4`,
                                    previewUrl: URL.createObjectURL(file),
                                  });
                                }}
                              />
                            </label>
                          </div>
                          {emergencyFile && (
                            <div className="relative mt-3 w-full h-32 bg-slate-100 rounded-xl overflow-hidden border border-slate-200">
                              {emergencyFile.mimeType.startsWith('video/') ? (
                                <video src={emergencyFile.previewUrl} controls className="w-full h-full object-cover" />
                              ) : (
                                <img src={emergencyFile.previewUrl} alt="Capture" className="w-full h-full object-cover" />
                              )}
                              <button
                                type="button"
                                onClick={() => setEmergencyFile(null)}
                                className="absolute top-2 right-2 bg-black/60 text-white p-1 rounded-full"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* CURRENT GPS LOCATION SECTION */}
                        <div className="space-y-2 pt-1 border-t border-slate-100">
                          <label className="block text-xs font-bold text-[#102139]">
                            GPS Location (Optional — Recommended for Fast Rescue)
                          </label>

                          {!emergencyLocation ? (
                            <button
                              type="button"
                              onClick={handleGetEmergencyLocation}
                              disabled={gettingEmergencyLocation}
                              className="w-full h-11 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs"
                            >
                              <MapPin className={`w-4 h-4 text-red-600 ${gettingEmergencyLocation ? 'animate-spin' : 'animate-bounce'}`} />
                              <span>{gettingEmergencyLocation ? 'Capturing GPS Location...' : 'Share Current Location'}</span>
                            </button>
                          ) : (
                            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                                  <MapPin className="w-4 h-4 text-emerald-600" />
                                  <span>Location Attached</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setEmergencyLocation(null)}
                                  className="text-[11px] font-bold text-red-600 hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                              <p className="text-xs text-slate-700 font-medium leading-snug">{emergencyLocation.address}</p>
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono-num text-slate-500">
                                <span>{emergencyLocation.latitude.toFixed(5)}, {emergencyLocation.longitude.toFixed(5)} (±{emergencyLocation.accuracy}m)</span>
                                <span>{emergencyLocation.timestamp}</span>
                              </div>
                              <a
                                href={emergencyLocation.googleMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Preview Location on Google Maps</span>
                              </a>
                            </div>
                          )}

                          {emergencyLocationError && (
                            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5">
                              <span>⚠️ {emergencyLocationError} — You can still dispatch your emergency SOS without GPS.</span>
                            </div>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={submittingEmergency}
                          className="w-full h-12 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 transition-colors shadow-lg disabled:opacity-50"
                        >
                          {submittingEmergency ? 'Dispatching Emergency Alert...' : 'Dispatch Emergency SOS to Operations'}
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                {chatLocationModalOpen && chatPendingLocation && (
                  <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
                    <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden flex flex-col shadow-2xl">
                      <div className="bg-[#102139] text-white px-4 py-3.5 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-red-400 animate-bounce" />
                          <span className="font-display font-bold text-sm">Share Location with Support</span>
                        </div>
                        <button type="button" onClick={() => setChatLocationModalOpen(false)}>
                          <X className="w-5 h-5" />
                        </button>
                      </div>
                      <div className="p-4 space-y-3">
                        <p className="text-xs text-slate-600">
                          Confirm sending your current GPS location to the operations team:
                        </p>
                        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                          <div className="text-xs font-bold text-[#102139]">{chatPendingLocation.address}</div>
                          <div className="font-mono-num text-[11px] text-slate-500">
                            Lat: {chatPendingLocation.latitude.toFixed(5)}, Long: {chatPendingLocation.longitude.toFixed(5)}
                          </div>
                          <div className="text-[10px] text-slate-400">{chatPendingLocation.timestamp}</div>
                        </div>
                        <div className="flex items-center gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setChatLocationModalOpen(false)}
                            className="flex-1 h-10 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={chatSending}
                            onClick={handleConfirmSendChatLocation}
                            className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{chatSending ? 'Sending...' : 'Send Location'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {selectedInvoice && (
                  <OilInvoiceModal
                    invoiceData={selectedInvoice}
                    tokenScope="rider"
                    onClose={() => setSelectedInvoice(null)}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>
  );
}
