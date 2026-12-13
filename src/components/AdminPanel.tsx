import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bike,
  Check,
  CheckCircle2,
  ClipboardList,
  Code2,
  Copy,
  Database,
  Download,
  Droplets,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Gavel,
  History,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Navigation,
  Package,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  Smartphone,
  Tag,
  Trash2,
  Upload,
  UserCog,
  Users,
  Volume2,
  Wrench,
  X,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  callFledxApi,
  fileToBase64,
  getAdminToken,
  getSecureFileUrl,
  setAdminToken,
} from '../services/fledxClient.ts';
import DeploymentAndCodeHub from './DeploymentAndCodeHub.tsx';
import GoogleSheetsSyncPanel from './GoogleSheetsSyncPanel.tsx';
import MulkiyaDocumentViewer from './MulkiyaDocumentViewer.tsx';
import { OilInvoiceModal } from './OilInvoiceModal.tsx';
import { BulkDataImportModal, type BulkImportModule } from './BulkDataImportModal.tsx';
import { OfflineIndicator, PWAInstallButton, type FledxInstallAppId } from './PWAInstallBanner.tsx';
import { setSavedPollingSeconds, useActivePolling } from '../hooks/useActivePolling.ts';
import StatusBadge from './StatusBadge.tsx';
import { getGoogleAccessToken, isGoogleTokenValid } from '../services/googleAuth.ts';
import { formatDaysRemainingLabel } from '../utils/statusConfig.ts';
import { downloadCsvRows, downloadExcelWorkbook } from '../utils/excelExport.ts';
import { formatCanonicalBikeBrand, getPartBikeBrand, normalizeBikeBrandKey } from '../utils/bikeBrandParts.ts';

type AdminTab =
  | 'dashboard'
  | 'riders'
  | 'bikes'
  | 'inspections'
  | 'penalties'
  | 'documents'
  | 'oil'
  | 'parts_catalogue'
  | 'parts_requests'
  | 'requests'
  | 'chat'
  | 'reports'
  | 'dropdowns'
  | 'recycleBin'
  | 'admins'
  | 'settings'
  | 'logs'
  | 'sheets'
  | 'code'
  | 'downloads'
  | 'emergency'
  | 'team_contacts'
  | 'mechanics';

function StatusText({ value }: { value: string }) {
  return <StatusBadge status={value} size="xs" />;
}

export default function AdminPanel() {
  const [admin, setAdmin] = useState<Record<string, unknown> | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dashboard, setDashboard] = useState<Record<string, unknown> | null>(null);
  const [riders, setRiders] = useState<Array<Record<string, unknown>>>([]);
  const [bikes, setBikes] = useState<Array<Record<string, unknown>>>([]);
  const [assignmentsData, setAssignmentsData] = useState<{
    active: Array<Record<string, unknown>>;
    handovers: Array<Record<string, unknown>>;
    receivings: Array<Record<string, unknown>>;
  }>({ active: [], handovers: [], receivings: [] });
  const [documents, setDocuments] = useState<Array<Record<string, unknown>>>([]);
  const [driveFiles, setDriveFiles] = useState<Array<Record<string, unknown>>>([]);
  const [googleSyncStatus, setGoogleSyncStatus] = useState<{
    syncState: string;
    lastSyncedAt?: string;
    lastSyncError?: string;
    isPermanentBackendConnected?: boolean;
  }>({ syncState: 'CONNECTED' });
  const [syncingNow, setSyncingNow] = useState(false);
  const [syncingDriveFiles, setSyncingDriveFiles] = useState(false);
  const [uploadingOilFilesId, setUploadingOilFilesId] = useState<string | null>(null);
  const pendingOpenFileRef = useRef<string>(
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('openFile')?.trim() || ''
      : ''
  );
  const [inspections, setInspections] = useState<Array<Record<string, unknown>>>([]);
  const [maintenanceHistory, setMaintenanceHistory] = useState<Array<Record<string, unknown>>>([]);
  const [penalties, setPenalties] = useState<Array<Record<string, unknown>>>([]);
  const [adminUsers, setAdminUsers] = useState<Array<Record<string, unknown>>>([]);
  const [settingsList, setSettingsList] = useState<Array<Record<string, unknown>>>([]);
  const [oilRequests, setOilRequests] = useState<Array<Record<string, unknown>>>([]);
  const [oilBaselines, setOilBaselines] = useState<Array<Record<string, unknown>>>([]);
  const [oilInvoicesList, setOilInvoicesList] = useState<Array<Record<string, unknown>>>([]);
  const [partsCatalogue, setPartsCatalogue] = useState<Array<Record<string, unknown>>>([]);
  const [partsPriceHistory, setPartsPriceHistory] = useState<Array<Record<string, unknown>>>([]);
  const [riderPartRequests, setRiderPartRequests] = useState<Array<Record<string, unknown>>>([]);
  const [repairRequests, setRepairRequests] = useState<Array<Record<string, unknown>>>([]);
  const [otherPartRequests, setOtherPartRequests] = useState<Array<Record<string, unknown>>>([]);
  const [requests, setRequests] = useState<Array<Record<string, unknown>>>([]);
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [emergencyAlerts, setEmergencyAlerts] = useState<Array<Record<string, unknown>>>([]);
  const [previewMedia, setPreviewMedia] = useState<{ url: string; mimeType: string } | null>(null);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [dropdowns, setDropdowns] = useState<{
    projects: string[];
    bikeBrands: string[];
    bikeOwners: string[];
    workLocations: string[];
  }>({ projects: [], bikeBrands: [], bikeOwners: [], workLocations: [] });

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);
  const [overtimeReviewModal, setOvertimeReviewModal] = useState<{
    OvertimeID: string;
    Decision: 'APPROVED' | 'REJECTED';
    MechanicLabel: string;
    Hours: string;
  } | null>(null);
  const [overtimeRemarks, setOvertimeRemarks] = useState('');
  const [confirmDeleteContact, setConfirmDeleteContact] = useState<{
    ContactID: string;
    NameEnglish: string;
  } | null>(null);
  const [appDownloads, setAppDownloads] = useState<Array<Record<string, unknown>>>([]);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [editingAppDownload, setEditingAppDownload] = useState<Record<string, string> | null>(null);

  const copyDownloadLink = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
  };

  const toAbsoluteUrl = (pathOrUrl: string) => {
    if (!pathOrUrl) return '';
    if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
    return `${window.location.origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  };

  // Team contacts state
  const [teamContacts, setTeamContacts] = useState<Array<Record<string, unknown>>>([]);
  const [teamContactForm, setTeamContactForm] = useState({
    ContactID: '',
    NameEnglish: '',
    NameArabic: '',
    DepartmentEnglish: '',
    DepartmentArabic: '',
    WhatsAppNumber: '',
    PhoneNumber: '',
    Status: 'ACTIVE',
    DisplayOrder: '10',
  });
  const [showTeamContactModal, setShowTeamContactModal] = useState(false);

  const handleSaveTeamContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await callFledxApi(
      'adminSaveTeamContact',
      {
        ...teamContactForm,
        DisplayOrder: Number(teamContactForm.DisplayOrder || 10),
      },
      'admin'
    );
    if (res.success) {
      notify(true, 'Team contact saved successfully.');
      setShowTeamContactModal(false);
      loadAllAdminData();
    } else {
      notify(false, res.message || 'Failed to save team contact.');
    }
  };

  const executeDeleteTeamContact = async (contactId: string) => {
    const lockKey = `contact-${contactId}`;
    if (processingApprovalId) return;
    setProcessingApprovalId(lockKey);
    try {
      const res = await callFledxApi('adminDeleteTeamContact', { ContactID: contactId }, 'admin');
      if (res.success) {
        notify(true, 'Team contact deleted.');
        setConfirmDeleteContact(null);
        await loadAllAdminData();
      } else {
        notify(false, res.message || 'Failed to delete contact.');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  // Mechanic management state
  const [mechanicsList, setMechanicsList] = useState<Array<Record<string, unknown>>>([]);
  const [mechanicJobsList, setMechanicJobsList] = useState<Array<Record<string, unknown>>>([]);
  const [mechanicAttList, setMechanicAttList] = useState<Array<Record<string, unknown>>>([]);
  const [mechanicOtList, setMechanicOtList] = useState<Array<Record<string, unknown>>>([]);
  const [showAssignJobModal, setShowAssignJobModal] = useState(false);
  const [assignJobForm, setAssignJobForm] = useState({
    MechanicID: '',
    BikeID: '',
    IssueSummary: '',
    AdminInstructions: '',
    LaborCost: '80',
    PartsCost: '50',
    OilCost: '45',
  });

  const handleAssignJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignJobForm.MechanicID || !assignJobForm.BikeID) {
      notify(false, 'Please select both a Mechanic and a Bike.');
      return;
    }
    const res = await callFledxApi('adminAssignMechanicJob', assignJobForm, 'admin');
    if (res.success) {
      notify(true, 'Maintenance job successfully assigned to mechanic!');
      setShowAssignJobModal(false);
      setAssignJobForm({
        MechanicID: '',
        BikeID: '',
        IssueSummary: '',
        AdminInstructions: '',
        LaborCost: '80',
        PartsCost: '50',
        OilCost: '45',
      });
      loadAllAdminData();
    } else {
      notify(false, res.message || 'Failed to assign job.');
    }
  };

  const handleApproveMechanic = async (mechanicId: string, status: string) => {
    const lockKey = `mech-${mechanicId}`;
    if (processingApprovalId) return;
    setProcessingApprovalId(lockKey);
    try {
      const res = await callFledxApi('adminApproveMechanic', { MechanicID: mechanicId, Status: status }, 'admin');
      if (res.success) {
        notify(true, `Mechanic status updated to ${status}.`);
        await loadAllAdminData();
      } else {
        notify(false, res.message || 'Failed to update mechanic status.');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  // Oil Change Mechanic management & assignment state
  const [oilMechanicAssignments, setOilMechanicAssignments] = useState<Record<string, string>>({});
  const [showCreateMechanicModal, setShowCreateMechanicModal] = useState(false);
  const [createMechanicForm, setCreateMechanicForm] = useState({
    MechanicID: '',
    FullName: '',
    Mobile: '',
    Email: '',
    Workshop: 'Oil Change Bay',
    Specialization: 'Engine Oil Service',
    Role: 'OIL_CHANGE_MECHANIC',
    Password: '',
  });
  const [resetMechPasswordModal, setResetMechPasswordModal] = useState<{
    MechanicID: string;
    FullName: string;
  } | null>(null);
  const [resetMechNewPassword, setResetMechNewPassword] = useState('');

  const handleCreateMechanic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (processingApprovalId) return;
    if (!createMechanicForm.FullName.trim() || !createMechanicForm.Mobile.trim()) {
      notify(false, 'Full Name and Mobile are required.');
      return;
    }
    if (createMechanicForm.Password.length < 6) {
      notify(false, 'Password must be at least 6 characters.');
      return;
    }
    setProcessingApprovalId('create-mech');
    try {
      const res = await callFledxApi('adminCreateMechanic', createMechanicForm, 'admin');
      if (res.success) {
        notify(true, res.message || 'Mechanic account created.');
        setShowCreateMechanicModal(false);
        setCreateMechanicForm({
          MechanicID: '',
          FullName: '',
          Mobile: '',
          Email: '',
          Workshop: 'Oil Change Bay',
          Specialization: 'Engine Oil Service',
          Role: 'OIL_CHANGE_MECHANIC',
          Password: '',
        });
        await loadAllAdminData();
      } else {
        notify(false, res.message || 'Failed to create mechanic account.');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const handleToggleMechanicStatus = async (mechanicId: string, nextActive: boolean) => {
    const lockKey = `mech-${mechanicId}`;
    if (processingApprovalId) return;
    setProcessingApprovalId(lockKey);
    try {
      const res = await callFledxApi(
        'adminToggleMechanicStatus',
        { MechanicID: mechanicId, IsActive: nextActive ? 'TRUE' : 'FALSE' },
        'admin'
      );
      if (res.success) {
        notify(true, res.message || `Mechanic ${mechanicId} ${nextActive ? 'activated' : 'deactivated'}.`);
        await loadAllAdminData();
      } else {
        notify(false, res.message || 'Failed to update mechanic status.');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const handleResetMechanicPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetMechPasswordModal || processingApprovalId) return;
    if (resetMechNewPassword.length < 6) {
      notify(false, 'New password must be at least 6 characters.');
      return;
    }
    const lockKey = `reset-mech-${resetMechPasswordModal.MechanicID}`;
    setProcessingApprovalId(lockKey);
    try {
      const res = await callFledxApi(
        'adminResetMechanicPassword',
        {
          MechanicID: resetMechPasswordModal.MechanicID,
          NewPassword: resetMechNewPassword,
        },
        'admin'
      );
      if (res.success) {
        notify(true, res.message || 'Mechanic password reset successfully.');
        setResetMechPasswordModal(null);
        setResetMechNewPassword('');
        await loadAllAdminData();
      } else {
        notify(false, res.message || 'Failed to reset mechanic password.');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const handleAssignOilMechanic = async (reqId: string, mechId: string) => {
    if (!mechId) {
      notify(false, 'Please select an active Oil Change Mechanic first.');
      return;
    }
    const lockKey = `oil-${reqId}`;
    if (processingApprovalId) return;
    setProcessingApprovalId(lockKey);
    try {
      const res = await callFledxApi(
        'adminAssignOilMechanic',
        { Request_ID: reqId, Mechanic_ID: mechId },
        'admin'
      );
      notify(res.success, res.message);
      if (res.success) {
        await loadAllAdminData();
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const submitOvertimeReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overtimeReviewModal || processingApprovalId) return;
    const lockKey = `ot-${overtimeReviewModal.OvertimeID}`;
    setProcessingApprovalId(lockKey);
    try {
      const res = await callFledxApi(
        'adminReviewMechanicOvertime',
        {
          OvertimeID: overtimeReviewModal.OvertimeID,
          Decision: overtimeReviewModal.Decision,
          AdminRemarks: overtimeRemarks.trim(),
        },
        'admin'
      );
      if (res.success) {
        notify(true, `Overtime request ${overtimeReviewModal.Decision.toLowerCase()}.`);
        setOvertimeReviewModal(null);
        setOvertimeRemarks('');
        await loadAllAdminData();
      } else {
        notify(false, res.message || 'Failed to review overtime request.');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  // Admin Broadcast / Alert Notification state
  const [sentAlertsList, setSentAlertsList] = useState<Array<Record<string, unknown>>>([]);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [alertForm, setAlertForm] = useState({
    TargetGroup: 'ALL_RIDERS',
    TargetID: '',
    Priority: 'URGENT',
    Title: '',
    Message: '',
  });

  const handleSendAdminAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertForm.Title.trim() || !alertForm.Message.trim()) {
      notify(false, 'Please enter both alert title and message.');
      return;
    }
    if ((alertForm.TargetGroup === 'SINGLE_RIDER' || alertForm.TargetGroup === 'SINGLE_MECHANIC') && !alertForm.TargetID) {
      notify(false, 'Please select a recipient.');
      return;
    }
    setSendingAlert(true);
    const res = await callFledxApi('adminSendAlertNotification', alertForm, 'admin');
    setSendingAlert(false);
    if (res.success) {
      notify(true, res.message || 'Alert sent with notification ringtone!');
      setAlertForm({
        ...alertForm,
        Title: '',
        Message: '',
      });
      loadAllAdminData();
    } else {
      notify(false, res.message || 'Failed to send alert.');
    }
  };

  // Filters & Modals
  const [riderSearch, setRiderSearch] = useState('');
  const [riderStatusFilter, setRiderStatusFilter] = useState('ALL');
  const [riderProjectFilter, setRiderProjectFilter] = useState('ALL');
  const [riderLocationFilter, setRiderLocationFilter] = useState('ALL');
  const [selectedRiderDetail, setSelectedRiderDetail] = useState<Record<string, unknown> | null>(null);
  const [editingRiderForm, setEditingRiderForm] = useState<Record<string, string> | null>(null);

  const [bikeSearch, setBikeSearch] = useState('');
  const [bikeStatusFilter, setBikeStatusFilter] = useState('ALL');
  const [showAddBike, setShowAddBike] = useState(false);
  const [newBike, setNewBike] = useState({
    BikeID: '',
    BikeBrand: 'Honda 150',
    BikeModel: '',
    RegistrationNumber: '',
    ChassisNumber: '',
    EngineNumber: '',
    CurrentKM: '0',
    BikeStatus: 'AVAILABLE',
    BikeOwner: 'FLEDX Delivery Service',
    WorkLocation: 'Abu Dhabi',
    MulkiyaExpiry: '',
  });
  const [editingBike, setEditingBike] = useState<Record<string, unknown> | null>(null);
  const [mulkiyaFile, setMulkiyaFile] = useState<File | null>(null);

  // Penalty filter, search & lifecycle modals
  const [penaltyFilter, setPenaltyFilter] = useState('ALL');
  const [penaltySearch, setPenaltySearch] = useState('');
  const [showCreatePenaltyModal, setShowCreatePenaltyModal] = useState(false);
  const [createPenaltyForm, setCreatePenaltyForm] = useState({
    RiderID: '',
    BikeID: '',
    PenaltyDate: new Date().toISOString().slice(0, 10),
    ProposedAmount: '',
    Source: 'ADMIN_MANUAL',
    ReferenceID: '',
    Reason: '',
    Description: '',
    AdminRemarks: '',
  });
  const [penaltyReviewModal, setPenaltyReviewModal] = useState<{
    mode: 'APPROVE' | 'REJECT' | 'CANCEL' | 'DISPUTE' | 'EDIT';
    row: Record<string, unknown>;
  } | null>(null);
  const [penaltyReviewForm, setPenaltyReviewForm] = useState({
    FinalAmount: '',
    RejectionReason: '',
    AdminRemarks: '',
    Reason: '',
    Description: '',
    PenaltyDate: '',
  });
  const [penaltyPaymentModal, setPenaltyPaymentModal] = useState<Record<string, unknown> | null>(null);
  const [penaltyPaymentForm, setPenaltyPaymentForm] = useState({
    mode: 'FULL' as 'FULL' | 'PARTIAL',
    PaidAmount: '',
    AdminRemarks: '',
  });

  // New Admin user form
  const [newAdminForm, setNewAdminForm] = useState({
    AdminName: '',
    AdminEmail: '',
    Password: '',
    Role: 'ADMIN',
  });

  // Document filter, viewer & replacement
  const [docStatusFilter, setDocStatusFilter] = useState('ALL');
  const [docTypeFilter, setDocTypeFilter] = useState('ALL');
  const [docSearch, setDocSearch] = useState('');
  const [showReplacedDocs, setShowReplacedDocs] = useState(false);
  const [docsViewMode, setDocsViewMode] = useState<'documents' | 'drive_registry'>('documents');
  const [viewerDoc, setViewerDoc] = useState<{
    fileId: string;
    title: string;
    subtitle?: string;
    expiryDate?: string;
    expiryStatus?: string;
    daysRemaining?: number | null;
  } | null>(null);
  const [replaceDocModal, setReplaceDocModal] = useState<Record<string, unknown> | null>(null);
  const [replaceDocFile, setReplaceDocFile] = useState<File | null>(null);
  const [replaceDocExpiry, setReplaceDocExpiry] = useState('');
  const [replaceDocRemarks, setReplaceDocRemarks] = useState('');
  const [newBikeMulkiyaFile, setNewBikeMulkiyaFile] = useState<File | null>(null);
  const [oilFilter, setOilFilter] = useState<
    | 'PENDING_ADMIN_APPROVAL'
    | 'WORKSHOP_ACTIVE'
    | 'COMPLETED_PENDING_ADMIN_VERIFICATION'
    | 'COMPLETED'
    | 'REJECTED'
  >('PENDING_ADMIN_APPROVAL');
  const [adminInvoiceModal, setAdminInvoiceModal] = useState<Record<string, unknown> | null>(null);
  const [oilRejectModal, setOilRejectModal] = useState<{
    stage: 'STAGE1' | 'FINAL';
    Request_ID: string;
    RiderLabel: string;
    BikeLabel: string;
  } | null>(null);
  const [oilRejectReason, setOilRejectReason] = useState('');
  const [baselineForm, setBaselineForm] = useState({
    BikeID: '',
    RegistrationNumber: '',
    OldKM: '',
    ServiceDate: new Date().toISOString().slice(0, 10),
    Notes: '',
  });

  // Chat state
  const [chatSearch, setChatSearch] = useState('');
  const [selectedChatRiderId, setSelectedChatRiderId] = useState<string>('');
  const [adminReplyText, setAdminReplyText] = useState('');

  // Dropdown management
  const [ddCategory, setDdCategory] = useState<'projects' | 'bikeBrands' | 'bikeOwners' | 'workLocations'>('projects');
  const [ddItems, setDdItems] = useState<Array<Record<string, unknown>>>([]);
  const [ddNewValue, setDdNewValue] = useState('');

  // Parts Catalogue, Part/Repair Approvals & Reports state
  const [partSearch, setPartSearch] = useState('');
  const [partCategoryFilter, setPartCategoryFilter] = useState('ALL');
  const [partBrandFilter, setPartBrandFilter] = useState('ALL');
  const [editingPartModal, setEditingPartModal] = useState<{
    Part_ID: string;
    Part_Name: string;
    Part_Code: string;
    Category: string;
    Bike_Brand: string;
    Description: string;
    Unit_Price_AED: string;
    Active_Status: string;
    Reason: string;
  } | null>(null);
  const [partsReqSubTab, setPartsReqSubTab] = useState<'rider_parts' | 'other_parts' | 'repairs'>('rider_parts');
  const [riderPartReviewModal, setRiderPartReviewModal] = useState<{
    mode: 'APPROVE' | 'REJECT';
    row: Record<string, unknown>;
  } | null>(null);
  const [riderPartReviewForm, setRiderPartReviewForm] = useState({
    Official_Part_Name: '',
    Official_Category: 'General',
    Bike_Brand: 'All Bikes',
    Part_Code: '',
    Official_Price_AED: '',
    Description: '',
    Rejection_Reason: '',
  });
  const [otherPartReviewModal, setOtherPartReviewModal] = useState<{
    mode: 'APPROVE' | 'REJECT';
    row: Record<string, unknown>;
  } | null>(null);
  const [otherPartReviewForm, setOtherPartReviewForm] = useState({
    Official_Part_Name: '',
    Official_Category: 'General',
    Bike_Brand: 'All Bikes',
    Part_Code: '',
    Approved_Price_AED: '',
    AddToCatalogue: true,
    Rejection_Reason: '',
  });
  const [repairReviewModal, setRepairReviewModal] = useState<Record<string, unknown> | null>(null);
  const [repairReviewForm, setRepairReviewForm] = useState({
    Workflow_Status: 'APPROVED',
    Assigned_Mechanic_ID: '',
    Admin_Notes: '',
  });
  const [reportPreset, setReportPreset] = useState<'weekly' | 'monthly' | 'yearly' | 'custom'>('custom');
  const [reportFromDate, setReportFromDate] = useState('');
  const [reportToDate, setReportToDate] = useState('');
  const [reportProject, setReportProject] = useState('');
  const [reportLocation, setReportLocation] = useState('');
  const [reportMechanicId, setReportMechanicId] = useState('');
  const [reportRiderId, setReportRiderId] = useState('');
  const [reportBikeId, setReportBikeId] = useState('');
  const [reportStatus, setReportStatus] = useState('');
  const [reportJobType, setReportJobType] = useState<'ALL' | 'OIL_CHANGE' | 'REPAIR'>('ALL');
  const [activeReportKey, setActiveReportKey] = useState<string>('partsUsageSummary');
  const [liveReportsData, setLiveReportsData] = useState<Record<string, unknown> | null>(null);
  const [loadingReports, setLoadingReports] = useState(false);

  const [bulkImportModule, setBulkImportModule] = useState<{
    name: BulkImportModule | 'Documents';
    label: string;
  } | null>(null);

  // Soft Delete, Bulk Multi-Select & Recycle Bin State
  const [recycleBinItems, setRecycleBinItems] = useState<Array<Record<string, unknown>>>([]);
  const [recycleModuleFilter, setRecycleModuleFilter] = useState<string>('ALL');
  const [selectedIdsByModule, setSelectedIdsByModule] = useState<Record<string, string[]>>({});
  const [archiveModal, setArchiveModal] = useState<{
    mode: 'ARCHIVE' | 'PERMANENT_DELETE';
    moduleName: string;
    recordIds: string[];
    label: string;
  } | null>(null);
  const [archiveReason, setArchiveReason] = useState('Archived by Operations Admin');

  const isReadOnly = admin?.Role === 'VIEWER';
  const isSuperAdmin = admin?.Role === 'SUPER_ADMIN';

  const toggleSelectRow = (moduleName: string, recordId: string) => {
    setSelectedIdsByModule((prev) => {
      const curr = prev[moduleName] || [];
      const next = curr.includes(recordId) ? curr.filter((x) => x !== recordId) : [...curr, recordId];
      return { ...prev, [moduleName]: next };
    });
  };

  const setModuleSelection = (moduleName: string, ids: string[]) => {
    setSelectedIdsByModule((prev) => ({ ...prev, [moduleName]: ids }));
  };

  const handleConfirmArchiveOrDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveModal) return;
    if (archiveModal.mode === 'PERMANENT_DELETE') {
      const res = await callFledxApi(
        'permanentDeleteRecord',
        { moduleName: archiveModal.moduleName, recordId: archiveModal.recordIds[0] },
        'admin'
      );
      notify(res.success, res.message);
      if (res.success) {
        setArchiveModal(null);
        await loadAllAdminData();
      }
      return;
    }

    const action = archiveModal.recordIds.length > 1 ? 'bulkSoftDeleteRecords' : 'softDeleteRecord';
    const res = await callFledxApi(
      action,
      {
        moduleName: archiveModal.moduleName,
        recordIds: archiveModal.recordIds,
        recordId: archiveModal.recordIds[0],
        reason: archiveReason.trim() || 'Archived by Operations Admin',
      },
      'admin'
    );
    notify(res.success, res.message);
    if (res.success) {
      setModuleSelection(archiveModal.moduleName, []);
      setArchiveModal(null);
      await loadAllAdminData();
    }
  };

  const handleRestoreRecord = async (moduleName: string, recordId: string) => {
    const res = await callFledxApi('restoreRecord', { moduleName, recordId }, 'admin');
    notify(res.success, res.message);
    if (res.success) await loadAllAdminData();
  };

  const exportModuleRows = async (
    moduleName: string,
    rows: Array<Record<string, unknown>>,
    format: 'XLSX' | 'CSV',
    opts?: { isReport?: boolean; reportName?: string; filtersSummary?: string }
  ) => {
    if (!rows || rows.length === 0) {
      notify(false, `No rows available to export for ${moduleName}.`);
      return;
    }
    const hidden = new Set(['PasswordHash', 'PinHash', 'ResetOTP', 'Token', 'Parts_Snapshot_JSON', 'Base64Data']);
    const headers = Object.keys(rows[0]).filter((k) => !hidden.has(k));
    const dateTag = new Date().toISOString().slice(0, 10);
    const filename = `fledx_${moduleName.toLowerCase()}_${dateTag}`;

    if (format === 'XLSX') {
      await downloadExcelWorkbook([{ name: moduleName.slice(0, 30), headers, rows }], `${filename}.xlsx`);
    } else {
      downloadCsvRows(headers, rows, `${filename}.csv`);
    }

    await callFledxApi(
      'logBulkExport',
      {
        moduleName,
        format,
        rowCount: rows.length,
        isReport: Boolean(opts?.isReport),
        reportName: opts?.reportName || moduleName,
        preset: reportPreset,
        fromDate: reportFromDate,
        toDate: reportToDate,
        filtersSummary: opts?.filtersSummary || '',
      },
      'admin'
    );
    notify(true, `Exported ${rows.length} ${moduleName} row(s) to ${format}.`);
  };

  const notify = (ok: boolean, text: string) => {
    setFeedback({ ok, text });
    setTimeout(() => setFeedback(null), 3800);
  };

  useEffect(() => {
    (async () => {
      const token = getAdminToken();
      if (token) {
        const res = await callFledxApi<{ admin: Record<string, unknown> }>('validateAdminSession', {}, 'admin');
        if (res.success && res.data?.admin) {
          setAdmin(res.data.admin);
        } else {
          setAdminToken('');
        }
      }
      setCheckingAuth(false);
    })();
  }, []);

  const loadAllAdminData = async () => {
    if (!admin) return;
    const [
      dashRes,
      ridersRes,
      bikesRes,
      asnRes,
      docsRes,
      inspRes,
      maintRes,
      penRes,
      oilRes,
      baseRes,
      reqRes,
      convRes,
      emRes,
      logRes,
      ddRes,
      admUsersRes,
      setRes,
      tcRes,
      mechRes,
      mechJobsRes,
      mechAttRes,
      mechOtRes,
      sentAlertsRes,
      downloadsRes,
      partsCatRes,
      partsReqRes,
      oilInvRes,
      driveFilesRes,
      recycleRes,
    ] = await Promise.all([
      callFledxApi<Record<string, unknown>>('getAdminDashboard', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getAllRiders', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getAllBikes', {}, 'admin'),
      callFledxApi<typeof assignmentsData>('getLiveAssignments', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getAllDocuments', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getBikeInspections', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getMaintenanceHistory', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getPenaltyRecords', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getOilChangeRequests', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getOilBaselines', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getAllRequests', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getAllConversations', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getEmergencyAlerts', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getActivityLogs', {}, 'admin'),
      callFledxApi<typeof dropdowns>('getDropdownData'),
      callFledxApi<Array<Record<string, unknown>>>('getAdminUsers', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getSettings', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('adminGetTeamContacts', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('adminGetAllMechanics', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('adminGetMechanicJobs', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('adminGetMechanicAttendance', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('adminGetMechanicOvertime', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('adminGetSentAlerts', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getAppDownloads', {}, 'admin'),
      callFledxApi<{ parts?: Array<Record<string, unknown>>; priceHistory?: Array<Record<string, unknown>> }>(
        'getPartsCatalogue',
        {},
        'admin'
      ),
      callFledxApi<{
        partRequests?: Array<Record<string, unknown>>;
        repairRequests?: Array<Record<string, unknown>>;
        otherPartRequests?: Array<Record<string, unknown>>;
      }>('adminGetPartsAndRepairRequests', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getOilChangeInvoices', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getDriveFilesRegistry', {}, 'admin'),
      callFledxApi<Array<Record<string, unknown>>>('getRecycleBin', {}, 'admin'),
    ]);
    if (dashRes.success && dashRes.data) setDashboard(dashRes.data);
    if (ridersRes.success && Array.isArray(ridersRes.data)) setRiders(ridersRes.data);
    if (bikesRes.success && Array.isArray(bikesRes.data)) setBikes(bikesRes.data);
    if (asnRes.success && asnRes.data) setAssignmentsData(asnRes.data);
    if (docsRes.success && Array.isArray(docsRes.data)) setDocuments(docsRes.data);
    if (inspRes.success && Array.isArray(inspRes.data)) setInspections(inspRes.data);
    if (maintRes.success && Array.isArray(maintRes.data)) setMaintenanceHistory(maintRes.data);
    if (penRes.success && Array.isArray(penRes.data)) setPenalties(penRes.data);
    if (oilRes.success && Array.isArray(oilRes.data)) setOilRequests(oilRes.data);
    if (baseRes.success && Array.isArray(baseRes.data)) setOilBaselines(baseRes.data);
    if (reqRes.success && Array.isArray(reqRes.data)) setRequests(reqRes.data);
    if (convRes.success && Array.isArray(convRes.data)) setConversations(convRes.data);
    if (emRes && emRes.success && Array.isArray(emRes.data)) setEmergencyAlerts(emRes.data);
    if (logRes.success && Array.isArray(logRes.data)) setLogs(logRes.data);
    if (ddRes.success && ddRes.data) setDropdowns(ddRes.data);
    if (admUsersRes.success && Array.isArray(admUsersRes.data)) setAdminUsers(admUsersRes.data);
    if (setRes.success && Array.isArray(setRes.data)) setSettingsList(setRes.data);
    if (tcRes && tcRes.success && Array.isArray(tcRes.data)) setTeamContacts(tcRes.data);
    if (mechRes && mechRes.success && Array.isArray(mechRes.data)) setMechanicsList(mechRes.data);
    if (mechJobsRes && mechJobsRes.success && Array.isArray(mechJobsRes.data)) setMechanicJobsList(mechJobsRes.data);
    if (mechAttRes && mechAttRes.success && Array.isArray(mechAttRes.data)) setMechanicAttList(mechAttRes.data);
    if (mechOtRes && mechOtRes.success && Array.isArray(mechOtRes.data)) setMechanicOtList(mechOtRes.data);
    if (sentAlertsRes && sentAlertsRes.success && Array.isArray(sentAlertsRes.data)) setSentAlertsList(sentAlertsRes.data);
    if (downloadsRes && downloadsRes.success && Array.isArray(downloadsRes.data)) setAppDownloads(downloadsRes.data);
    if (partsCatRes && partsCatRes.success && partsCatRes.data) {
      if (Array.isArray(partsCatRes.data.parts)) setPartsCatalogue(partsCatRes.data.parts);
      if (Array.isArray(partsCatRes.data.priceHistory)) setPartsPriceHistory(partsCatRes.data.priceHistory);
    }
    if (partsReqRes && partsReqRes.success && partsReqRes.data) {
      if (Array.isArray(partsReqRes.data.partRequests)) setRiderPartRequests(partsReqRes.data.partRequests);
      if (Array.isArray(partsReqRes.data.repairRequests)) setRepairRequests(partsReqRes.data.repairRequests);
      if (Array.isArray(partsReqRes.data.otherPartRequests)) setOtherPartRequests(partsReqRes.data.otherPartRequests);
    }
    if (oilInvRes && oilInvRes.success && Array.isArray(oilInvRes.data)) {
      setOilInvoicesList(oilInvRes.data);
    }
    if (driveFilesRes && driveFilesRes.success && Array.isArray(driveFilesRes.data)) {
      setDriveFiles(driveFilesRes.data);
    }
    if (recycleRes && recycleRes.success && Array.isArray(recycleRes.data)) {
      setRecycleBinItems(recycleRes.data);
    }
    if (pendingOpenFileRef.current) {
      const targetId = pendingOpenFileRef.current;
      pendingOpenFileRef.current = '';
      const matchedDrive = (driveFilesRes?.data || []).find(
        (f) => String(f.File_ID || '') === targetId || String(f.DRIVE_FILE_ID || f.Drive_File_ID || '') === targetId
      );
      const matchedDoc = (docsRes?.data || []).find(
        (d) => String(d.File_ID || '') === targetId || String(d.DriveFileID || '') === targetId
      );
      setViewerDoc({
        fileId: targetId,
        title: String(matchedDrive?.FILE_NAME || matchedDrive?.File_Name || matchedDoc?.FileName || targetId),
        subtitle: matchedDrive
          ? `${String(matchedDrive.FILE_TYPE || matchedDrive.File_Type || 'File')} · Record ${String(
              matchedDrive.OIL_CHANGE_RECORD_ID || matchedDrive.Related_Record_ID || '-'
            )}`
          : 'Private FLEDX Drive / Vault File',
      });
      if (typeof window !== 'undefined') {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('openFile');
        window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
      }
    }
    try {
      const gsRes = await fetch('/api/google/status', {
        headers: { 'x-fledx-admin-token': getAdminToken() },
      });
      const gsJson = await gsRes.json();
      if (gsJson.success && gsJson.data?.runtime) {
        setGoogleSyncStatus({
          syncState: String(gsJson.data.runtime.syncState || 'CONNECTED'),
          lastSyncedAt: String(gsJson.data.config?.lastSyncedAt || ''),
          lastSyncError: String(gsJson.data.config?.lastSyncError || ''),
          isPermanentBackendConnected: Boolean(gsJson.data.runtime.isPermanentBackendConnected),
        });
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  const handleQuickSyncNow = async () => {
    if (syncingNow) return;
    setSyncingNow(true);
    setGoogleSyncStatus((prev) => ({ ...prev, syncState: 'SYNCING' }));
    try {
      const res = await fetch('/api/google/sync-now', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-fledx-admin-token': getAdminToken(),
        },
        body: JSON.stringify({ direction: 'push' }),
      });
      const json = await res.json();
      notify(Boolean(json.success), String(json.message || 'Sync complete.'));
      await loadAllAdminData();
    } catch {
      notify(false, 'Manual sync request failed.');
    } finally {
      setSyncingNow(false);
    }
  };

  const loadAdminReports = async (
    from = reportFromDate,
    to = reportToDate,
    presetOverride?: 'weekly' | 'monthly' | 'yearly' | 'custom'
  ) => {
    if (!admin) return;
    setLoadingReports(true);
    const res = await callFledxApi<Record<string, unknown>>(
      'getAdminReports',
      {
        preset: presetOverride || reportPreset,
        fromDate: from,
        toDate: to,
        project: reportProject,
        location: reportLocation,
        mechanicId: reportMechanicId,
        riderId: reportRiderId,
        bikeId: reportBikeId,
        status: reportStatus,
        jobType: reportJobType,
      },
      'admin'
    );
    setLoadingReports(false);
    if (res.success && res.data) {
      setLiveReportsData(res.data);
    } else {
      notify(false, res.message || 'Failed to load reports.');
    }
  };

  const submitOilReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oilRejectModal || processingApprovalId) return;
    const reason = oilRejectReason.trim();
    if (!reason) {
      notify(false, 'Please enter a rejection reason.');
      return;
    }
    const lockKey = `oil-${oilRejectModal.Request_ID}`;
    setProcessingApprovalId(lockKey);
    try {
      const action = oilRejectModal.stage === 'STAGE1' ? 'adminReviewOilRequest' : 'adminVerifyOilCompletion';
      const payload =
        oilRejectModal.stage === 'STAGE1'
          ? { Request_ID: oilRejectModal.Request_ID, Decision: 'REJECT', Rejection_Reason: reason }
          : { Request_ID: oilRejectModal.Request_ID, Decision: 'REJECT', Final_Rejection_Reason: reason };
      const res = await callFledxApi(action, payload, 'admin');
      notify(res.success, res.message);
      if (res.success) {
        setOilRejectModal(null);
        setOilRejectReason('');
        await loadAllAdminData();
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  useEffect(() => {
    if (!admin) return;
    if (isGoogleTokenValid()) {
      const tok = getGoogleAccessToken();
      if (tok) {
        fetch('/api/google/register-token', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tok}`,
            'x-fledx-admin-token': getAdminToken(),
          },
        }).catch(() => {});
      }
    }
    loadAllAdminData();
  }, [admin]);

  const adminPolling = useActivePolling(loadAllAdminData, Boolean(admin));

  const loadDropdownCategory = async (cat: typeof ddCategory) => {
    const res = await callFledxApi<Array<Record<string, unknown>>>(
      'manageDropdowns',
      { Category: cat, Operation: 'LIST' },
      'admin'
    );
    if (res.success && Array.isArray(res.data)) setDdItems(res.data);
  };

  useEffect(() => {
    if (admin && activeTab === 'dropdowns') loadDropdownCategory(ddCategory);
    if (admin && activeTab === 'reports' && !liveReportsData) loadAdminReports();
  }, [admin, activeTab, ddCategory]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    const res = await callFledxApi<{ token?: string; admin?: Record<string, unknown> }>('adminLogin', {
      AdminEmail: email,
      Password: password,
    });
    if (res.success && res.data?.token && res.data.admin) {
      setAdminToken(res.data.token);
      setAdmin(res.data.admin);
      setPassword('');
    } else {
      setLoginErr(res.message);
    }
  };

  const handleAdminLogout = () => {
    setAdminToken('');
    setAdmin(null);
  };

  if (checkingAuth) {
    return <div className="p-12 text-center text-sm text-slate-500">Verifying Admin Session...</div>;
  }

  if (!admin) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 sm:p-8 space-y-5 sm:space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <img src="/icons/admin-192.png" alt="FLEDX Admin" className="w-10 h-10 rounded-xl shadow-xs border border-slate-200" />
              <div>
                <span className="font-display font-bold text-sm tracking-wide text-[#102139]">FLEDX ADMIN &amp; DESKTOP PANEL</span>
                <p className="text-[11px] text-[#16C5AC] font-semibold">Mobile &amp; Desktop Installable App</p>
              </div>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#102139]">Operations Sign In</h1>
            <p className="text-xs text-slate-500">
              Server-side role verification (SUPER_ADMIN, ADMIN, VIEWER). Credentials are never embedded in client code.
            </p>
          </div>

          {loginErr && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{loginErr}</div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#102139] mb-1.5">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@fledx.ae"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#102139] mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16C5AC]"
              />
            </div>
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#102139] text-white font-semibold text-sm hover:bg-[#193256]"
            >
              Sign In to Admin Panel
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <PWAInstallButton appId="admin" appName="FLEDX Admin Panel" label="Install FLEDX Admin App" />
            <p className="text-xs text-slate-500">
              For local evaluation, check the Deployment &amp; Code Hub for initial seeded role accounts or configure <code className="font-mono-num">FLEDX_ADMIN_PASSWORD</code> in <code className="font-mono-num">.env</code>.
            </p>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const oilStage1PendingCount = oilRequests.filter(
    (o) => String(o.Workflow_Status || o.RequestStatus || '') === 'PENDING_ADMIN_APPROVAL'
  ).length;
  const oilWorkshopActiveCount = oilRequests.filter((o) =>
    ['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'SERVICE_IN_PROGRESS', 'RETURNED_FOR_CORRECTION'].includes(
      String(o.Workflow_Status || o.RequestStatus || '')
    )
  ).length;
  const oilFinalPendingCount = oilRequests.filter(
    (o) => String(o.Workflow_Status || o.RequestStatus || '') === 'COMPLETED_PENDING_ADMIN_VERIFICATION'
  ).length;
  const oilCompletedCount = oilRequests.filter(
    (o) => String(o.Workflow_Status || o.RequestStatus || '') === 'COMPLETED'
  ).length;
  const oilRejectedCount = oilRequests.filter(
    (o) => String(o.Workflow_Status || o.RequestStatus || '') === 'REJECTED'
  ).length;
  const oilPendingActionCount = oilStage1PendingCount + oilFinalPendingCount;
  const activeOilMechanics = mechanicsList.filter(
    (m) =>
      String(m.Status || '').toUpperCase() === 'APPROVED' &&
      String(m.IsActive || 'TRUE').toUpperCase() !== 'FALSE'
  );

  const partsPendingCount =
    riderPartRequests.filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length +
    otherPartRequests.filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length +
    repairRequests.filter((r) => !r.Part_Req_ID && String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length;

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'riders', label: 'Riders & Profiles', icon: Users },
    { id: 'bikes', label: 'Bikes & Search', icon: Bike },
    { id: 'inspections', label: 'Inspections & Maint.', icon: Wrench },
    { id: 'penalties', label: 'Penalty Approvals', icon: Gavel },
    { id: 'documents', label: 'Documents', icon: FileCheck2 },
    { id: 'oil', label: oilPendingActionCount > 0 ? `Oil Change (${oilPendingActionCount})` : 'Oil Change', icon: Droplets },
    { id: 'parts_catalogue', label: `Parts Catalogue (${partsCatalogue.length})`, icon: Package },
    {
      id: 'parts_requests',
      label: partsPendingCount > 0 ? `Parts & Repairs (${partsPendingCount})` : 'Parts & Repairs',
      icon: Tag,
    },
    { id: 'requests', label: 'Requests', icon: ClipboardList },
    { id: 'chat', label: 'Live Chat', icon: MessageSquare },
    { id: 'emergency', label: 'Alerts & Emergency', icon: ShieldAlert },
    { id: 'team_contacts', label: 'Team Contacts / WhatsApp', icon: MessageSquare },
    { id: 'mechanics', label: 'Mechanics & Jobs', icon: Wrench },
    { id: 'reports', label: 'Reports & History', icon: BarChart3 },
    { id: 'dropdowns', label: 'Project & Dropdowns', icon: ListChecks },
    {
      id: 'recycleBin',
      label: recycleBinItems.length > 0 ? `Recycle Bin (${recycleBinItems.length})` : 'Recycle Bin',
      icon: Trash2,
    },
    { id: 'admins', label: 'Admin Users', icon: UserCog },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'logs', label: 'Activity Logs', icon: Activity },
    { id: 'sheets', label: 'Google Sheets Sync', icon: Database },
    { id: 'downloads', label: 'Web Apps & Install', icon: Smartphone },
    { id: 'code', label: 'Apps Script & Hub', icon: Code2 },
  ];

  const filteredRiders = riders
    .filter((r) => {
      const q = riderSearch.trim().toLowerCase();
      const matchesQ =
        !q ||
        String(r.RiderID).toLowerCase().includes(q) ||
        String(r.FullName).toLowerCase().includes(q) ||
        String(r.Mobile || '').toLowerCase().includes(q) ||
        String(r.Email || '').toLowerCase().includes(q);
      const matchesStatus = riderStatusFilter === 'ALL' || r.Status === riderStatusFilter;
      const matchesProj = riderProjectFilter === 'ALL' || r.Project === riderProjectFilter;
      const matchesLoc = riderLocationFilter === 'ALL' || r.WorkLocation === riderLocationFilter;
      return matchesQ && matchesStatus && matchesProj && matchesLoc;
    })
    .sort((a, b) => {
      if (a.Status === 'PENDING' && b.Status !== 'PENDING') return -1;
      if (b.Status === 'PENDING' && a.Status !== 'PENDING') return 1;
      return String(b.RegistrationDate || b.CreatedAt || '').localeCompare(
        String(a.RegistrationDate || a.CreatedAt || '')
      );
    });

  const filteredBikes = bikes.filter((b) => {
    const q = bikeSearch.trim().toLowerCase();
    const matchesQ =
      !q ||
      String(b.RegistrationNumber).toLowerCase().includes(q) ||
      String(b.BikeID).toLowerCase().includes(q) ||
      String(b.BikeBrand).toLowerCase().includes(q);
    const matchesStatus = bikeStatusFilter === 'ALL' || b.BikeStatus === bikeStatusFilter;
    return matchesQ && matchesStatus;
  });

  const selectedConversation = conversations.find((c) => c.RiderID === selectedChatRiderId);

  const activeNavLabel = navItems.find((item) => item.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col lg:flex-row">
      {/* Mobile & Tablet Top Bar */}
      <header className="flex lg:hidden bg-[#102139] text-white px-3.5 py-2.5 items-center justify-between gap-2 sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="p-2 -ml-1 rounded-xl hover:bg-white/10 shrink-0"
            aria-label="Open admin menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img src="/icons/admin-192.png" alt="FLEDX Admin" className="w-8 h-8 rounded-lg border border-white/15 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-[#16C5AC] leading-tight truncate">{String(admin.Role)}</div>
            <div className="font-display font-bold text-sm leading-tight truncate">{activeNavLabel}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleAdminLogout}
          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-red-200 flex items-center gap-1 shrink-0"
          title="Sign Out"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden min-[380px]:inline">Sign Out</span>
        </button>
      </header>

      {/* Mobile Slide-out Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-[min(18rem,85vw)] bg-[#102139] text-white h-full flex flex-col shadow-2xl">
            <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <img src="/icons/admin-192.png" alt="FLEDX Admin" className="w-9 h-9 rounded-xl border border-white/15 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-[#16C5AC] truncate">{String(admin.Role)}</div>
                  <div className="font-display font-bold text-sm truncate">{String(admin.AdminName)}</div>
                  <div className="text-[11px] text-slate-300 truncate">{String(admin.AdminEmail)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 shrink-0"
                aria-label="Close admin menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 flex flex-col gap-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-left transition-colors ${
                      active ? 'bg-[#16C5AC] text-[#102139] font-semibold' : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/10 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  handleAdminLogout();
                }}
                className="w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-red-300 hover:bg-white/10"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 lg:sticky lg:top-0 lg:h-screen bg-[#102139] text-white shrink-0 flex-col">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <img src="/icons/admin-192.png" alt="FLEDX Admin" className="w-10 h-10 rounded-xl border border-white/15 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#16C5AC]">{String(admin.Role)}</div>
            <div className="font-display font-bold text-base truncate">{String(admin.AdminName)}</div>
            <div className="text-xs text-slate-300 truncate">{String(admin.AdminEmail)}</div>
          </div>
        </div>
        <nav className="flex-1 p-3 flex flex-col gap-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'bg-[#16C5AC] text-[#102139] font-semibold' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={handleAdminLogout}
            className="w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-red-300 hover:bg-white/10"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-3.5 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 overflow-x-clip">
        <OfflineIndicator />
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl text-sm font-medium border ${
              feedback.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* A. DASHBOARD */}
        {activeTab === 'dashboard' && dashboard && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#102139]">Fleet Operations Dashboard</h1>
                <span className="text-xs text-slate-500">Live Google Sheets / Server Data · Asia/Dubai</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={
                    syncingNow || adminPolling.isRefreshing
                      ? 'SYNCING'
                      : googleSyncStatus.lastSyncError
                      ? 'ERROR'
                      : googleSyncStatus.syncState || 'CONNECTED'
                  }
                  size="sm"
                />
                {googleSyncStatus.lastSyncedAt && (
                  <span className="text-[11px] font-mono-num text-slate-500">
                    Synced: {googleSyncStatus.lastSyncedAt}
                  </span>
                )}
                {googleSyncStatus.lastSyncError && (
                  <span
                    className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg max-w-[260px] truncate"
                    title={googleSyncStatus.lastSyncError}
                  >
                    {googleSyncStatus.lastSyncError}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleQuickSyncNow}
                  disabled={syncingNow}
                  className="px-3 h-8 rounded-lg bg-[#102139] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#193256] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#16C5AC] ${syncingNow ? 'animate-spin' : ''}`} />
                  <span>{syncingNow ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('sheets')}
                  className="px-3 h-8 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#102139] hover:bg-slate-50"
                >
                  Sync Settings
                </button>
              </div>
            </div>

            {(() => {
              const rs = dashboard.riderStats as Record<string, number>;
              const bs = dashboard.bikeStats as Record<string, number>;
              const ms = (dashboard.mulkiyaStats || {}) as Record<string, number>;
              const mulkiyaAlerts = (dashboard.mulkiyaAlerts || []) as Array<Record<string, unknown>>;
              const ops = (dashboard.operationsStats || {}) as Record<string, number>;
              const reports = dashboard.reports as {
                ridersByProject: Record<string, number>;
                bikesByBrand: Record<string, number>;
                ridersByLocation: Record<string, number>;
              };
              const currAsn = (dashboard.currentAssignments || []) as Array<Record<string, unknown>>;

              return (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {[
                      { label: 'Total Riders', val: rs.total },
                      { label: 'Approved Riders', val: rs.approved },
                      { label: 'Pending Riders', val: rs.pending },
                      { label: 'Active Riders (Assigned)', val: rs.active ?? currAsn.length },
                      { label: 'Total Handovers', val: ops.totalHandovers ?? assignmentsData.handovers.length },
                      { label: 'Total Receivings', val: ops.totalReceivings ?? assignmentsData.receivings.length },
                    ].map((s) => (
                      <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4">
                        <div className="text-xs text-slate-500">{s.label}</div>
                        <div className="font-mono-num text-2xl font-bold text-[#102139] mt-1">{s.val}</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-8 gap-3">
                    {[
                      { label: 'Total Bikes', val: bs.total },
                      { label: 'Available Bikes', val: bs.available },
                      { label: 'Assigned Bikes', val: bs.assigned },
                      { label: 'Parking Bikes', val: bs.parking },
                      { label: 'Maintenance Bikes', val: bs.maintenance },
                      { label: 'Pending Penalties', val: ops.pendingPenalties ?? 0 },
                      { label: 'Pending Oil Reqs', val: ops.pendingOilRequests ?? oilPendingActionCount },
                      { label: 'Pending Parts/Repair', val: ops.pendingPartsRequests ?? partsPendingCount },
                    ].map((s) => (
                      <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4">
                        <div className="text-xs text-slate-500">{s.label}</div>
                        <div className="font-mono-num text-2xl font-bold text-[#102139] mt-1">{s.val}</div>
                      </div>
                    ))}
                  </div>

                  {/* Mulkiya Expiry Smart Indicators & Alerts */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display font-bold text-base text-[#102139] flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          <span>Mulkiya Compliance &amp; Expiry Watch</span>
                        </h3>
                        <p className="text-xs text-slate-500">
                          Automated Dubai daily expiry status indicators across all fleet motorcycles
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await callFledxApi('runMulkiyaExpiryCheck', {}, 'admin');
                              notify(res.success, res.message);
                              loadAllAdminData();
                            }}
                            className="px-3 h-9 rounded-lg bg-[#16C5AC] text-[#102139] text-xs font-bold hover:opacity-90"
                          >
                            Run Daily Expiry Check
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDocTypeFilter('MULKIYA');
                            setDocStatusFilter('ALL');
                            setActiveTab('documents');
                          }}
                          className="px-3 h-9 rounded-lg border border-slate-200 text-xs font-semibold text-[#102139] hover:bg-slate-50"
                        >
                          Manage Mulkiyas
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      {[
                        { label: 'Valid (>30d)', val: ms.valid ?? 0, status: 'VALID' },
                        { label: 'Expiring (8–30d)', val: ms.expiringSoon ?? 0, status: 'EXPIRING_SOON' },
                        { label: 'Urgent (0–7d)', val: ms.urgent ?? 0, status: 'URGENT' },
                        { label: 'Expired (<0d)', val: ms.expired ?? 0, status: 'EXPIRED' },
                        { label: 'Not Uploaded', val: ms.notUploaded ?? 0, status: 'NOT_UPLOADED' },
                      ].map((item) => (
                        <div key={item.status} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                          <StatusBadge status={item.status} size="xs" />
                          <div className="font-mono-num text-xl font-bold text-[#102139]">{item.val}</div>
                          <div className="text-[11px] text-slate-500">{item.label}</div>
                        </div>
                      ))}
                    </div>

                    {mulkiyaAlerts.length > 0 && (
                      <div className="border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="py-2.5 px-3">Bike</th>
                              <th className="py-2.5 px-3">Assigned Rider</th>
                              <th className="py-2.5 px-3">Expiry Date</th>
                              <th className="py-2.5 px-3">Indicator</th>
                              <th className="py-2.5 px-3 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {mulkiyaAlerts.slice(0, 12).map((al) => {
                              const bikeObj = bikes.find((b) => String(b.BikeID) === String(al.BikeID));
                              const fid = String(bikeObj?.MulkiyaFileID || '');
                              return (
                                <tr key={String(al.BikeID)} className="hover:bg-slate-50">
                                  <td className="py-2 px-3 font-mono-num font-semibold">
                                    {String(al.BikeID)} · {String(al.RegistrationNumber)}
                                  </td>
                                  <td className="py-2 px-3">{String(al.RiderID || 'Unassigned')}</td>
                                  <td className="py-2 px-3 font-mono-num">
                                    {String(al.ExpiryDate || 'Missing')}
                                    {typeof al.DaysRemaining === 'number' && (
                                      <span className="ml-1.5 text-slate-500">
                                        ({formatDaysRemainingLabel(al.DaysRemaining)})
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3">
                                    <StatusBadge status={String(al.Status)} size="xs" />
                                  </td>
                                  <td className="py-2 px-3 text-right space-x-2">
                                    {fid ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewerDoc({
                                            fileId: fid,
                                            title: `Mulkiya · ${String(al.RegistrationNumber)}`,
                                            subtitle: `Bike ${String(al.BikeID)}`,
                                            expiryDate: String(al.ExpiryDate || ''),
                                            expiryStatus: String(al.Status || ''),
                                            daysRemaining: typeof al.DaysRemaining === 'number' ? al.DaysRemaining : null,
                                          })
                                        }
                                        className="font-semibold text-[#0F766E] hover:underline"
                                      >
                                        View
                                      </button>
                                    ) : null}
                                    {!isReadOnly && bikeObj && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingBike({ ...bikeObj });
                                          setMulkiyaFile(null);
                                          setActiveTab('bikes');
                                        }}
                                        className="font-semibold text-[#102139] hover:underline"
                                      >
                                        Update Mulkiya
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Bike Status Distribution Chart (Recharts) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display font-bold text-base text-[#102139]">
                          Fleet Bike Distribution by Status
                        </h3>
                        <p className="text-xs text-slate-500">
                          Live fleet breakdown across Available, Maintenance, Assigned, and Parking
                        </p>
                      </div>
                      <span className="font-mono-num text-xs font-semibold text-[#102139] bg-slate-100 px-3 py-1 rounded-lg">
                        Total Fleet: {Number(bs.total || 0)}
                      </span>
                    </div>
                    <div className="w-full h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={[
                            { status: 'Available', count: Number(bs.available || 0), fill: '#10B981' },
                            { status: 'Maintenance', count: Number(bs.maintenance || 0), fill: '#EF4444' },
                            { status: 'Assigned', count: Number(bs.assigned || 0), fill: '#16C5AC' },
                            { status: 'Parking', count: Number(bs.parking || 0), fill: '#F59E0B' },
                          ]}
                          margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="status" tick={{ fill: '#334155', fontSize: 12, fontWeight: 600 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                          <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                          <Tooltip
                            cursor={{ fill: 'rgba(22, 197, 172, 0.08)' }}
                            contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                          />
                          <Bar dataKey="count" name="Bikes" radius={[8, 8, 0, 0]} maxBarSize={68}>
                            {[
                              '#10B981',
                              '#EF4444',
                              '#16C5AC',
                              '#F59E0B',
                            ].map((color, idx) => (
                              <Cell key={idx} fill={color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[
                      { title: 'Riders by Project', map: reports.ridersByProject },
                      { title: 'Bikes by Brand', map: reports.bikesByBrand },
                      { title: 'Riders by Work Location', map: reports.ridersByLocation },
                    ].map((rep) => (
                      <div key={rep.title} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                        <h3 className="font-display font-bold text-sm text-[#102139]">{rep.title}</h3>
                        <div className="divide-y divide-slate-100 text-sm">
                          {Object.entries(rep.map || {}).map(([k, v]) => (
                            <div key={k} className="py-2 flex justify-between">
                              <span className="text-slate-600">{k}</span>
                              <span className="font-mono-num font-semibold text-[#102139]">{v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center">
                      <h3 className="font-display font-bold text-base text-[#102139]">Current Active Assignments</h3>
                      <span className="font-mono-num text-xs text-slate-500">{currAsn.length} ACTIVE</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="py-3 px-4">Assignment ID</th>
                            <th className="py-3 px-4">Rider</th>
                            <th className="py-3 px-4">Bike</th>
                            <th className="py-3 px-4">Plate</th>
                            <th className="py-3 px-4">Location</th>
                            <th className="py-3 px-4">Assigned Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {currAsn.map((a) => (
                            <tr key={String(a.AssignmentID)} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-mono-num text-xs">{String(a.AssignmentID)}</td>
                              <td className="py-3 px-4 font-medium">{String(a.RiderName)} ({String(a.RiderID)})</td>
                              <td className="py-3 px-4">{String(a.BikeBrand)} · {String(a.BikeID)}</td>
                              <td className="py-3 px-4 font-mono-num font-semibold">{String(a.RegistrationNumber)}</td>
                              <td className="py-3 px-4">{String(a.WorkLocation)}</td>
                              <td className="py-3 px-4 font-mono-num text-xs">{String(a.AssignedDate)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* B. RIDER MANAGEMENT */}
        {activeTab === 'riders' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h1 className="font-display text-2xl font-bold text-[#102139]">Rider Management</h1>
                <span className="text-[11px] font-mono-num text-slate-500">
                  {adminPolling.isRefreshing ? 'Syncing...' : adminPolling.lastRefreshAt ? `Synced ${adminPolling.lastRefreshAt}` : `${adminPolling.intervalSeconds}s`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportModuleRows('Riders', filteredRiders, 'XLSX')}
                  className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 shadow-xs"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportModuleRows('Riders', filteredRiders, 'CSV')}
                  className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 shadow-xs"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  <span>CSV</span>
                </button>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setBulkImportModule({ name: 'Riders', label: 'Riders' })}
                    className="px-4 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-2 hover:bg-slate-50 shadow-xs"
                  >
                    <Upload className="w-4 h-4 text-[#16C5AC]" />
                    <span>Bulk Import Excel / CSV</span>
                  </button>
                )}
              </div>
            </div>
            {(selectedIdsByModule.Riders || []).length > 0 && !isReadOnly && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900">
                  {(selectedIdsByModule.Riders || []).length} rider(s) selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModuleSelection('Riders', [])}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveReason('Bulk archived by Operations Admin');
                      setArchiveModal({
                        mode: 'ARCHIVE',
                        moduleName: 'Riders',
                        recordIds: selectedIdsByModule.Riders || [],
                        label: `${(selectedIdsByModule.Riders || []).length} selected Rider(s)`,
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Archive Selected</span>
                  </button>
                </div>
              </div>
            )}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={riderSearch}
                  onChange={(e) => setRiderSearch(e.target.value)}
                  placeholder="Search Rider ID or Name..."
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <select
                value={riderStatusFilter}
                onChange={(e) => setRiderStatusFilter(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
              <select
                value={riderProjectFilter}
                onChange={(e) => setRiderProjectFilter(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
              >
                <option value="ALL">All Projects</option>
                {dropdowns.projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <select
                value={riderLocationFilter}
                onChange={(e) => setRiderLocationFilter(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
              >
                <option value="ALL">All Locations</option>
                {dropdowns.workLocations.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    {!isReadOnly && (
                      <th className="py-3 px-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all filtered riders"
                          checked={
                            filteredRiders.length > 0 &&
                            filteredRiders.every((x) => (selectedIdsByModule.Riders || []).includes(String(x.RiderID)))
                          }
                          onChange={(e) =>
                            setModuleSelection(
                              'Riders',
                              e.target.checked ? filteredRiders.map((x) => String(x.RiderID)) : []
                            )
                          }
                        />
                      </th>
                    )}
                    <th className="py-3 px-4">Rider ID</th>
                    <th className="py-3 px-4">Full Name</th>
                    <th className="py-3 px-4">Mobile</th>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Registered</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRiders.map((r) => (
                    <tr key={String(r.RiderID)} className="hover:bg-slate-50">
                      {!isReadOnly && (
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${String(r.RiderID)}`}
                            checked={(selectedIdsByModule.Riders || []).includes(String(r.RiderID))}
                            onChange={() => toggleSelectRow('Riders', String(r.RiderID))}
                          />
                        </td>
                      )}
                      <td className="py-3 px-4 font-mono-num font-semibold">{String(r.RiderID)}</td>
                      <td className="py-3 px-4 font-medium">{String(r.FullName)}</td>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(r.Mobile)}</td>
                      <td className="py-3 px-4">{String(r.Project)}</td>
                      <td className="py-3 px-4">{String(r.WorkLocation)}</td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-500">
                        {String(r.RegistrationDate || r.CreatedAt || '-').slice(0, 16)}
                      </td>
                      <td className="py-3 px-4"><StatusText value={String(r.Status)} /></td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedRiderDetail(r)}
                          className="text-xs font-semibold text-[#102139] hover:underline"
                        >
                          Details
                        </button>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              setAlertForm({
                                TargetGroup: 'SINGLE_RIDER',
                                TargetID: String(r.RiderID),
                                Priority: 'URGENT',
                                Title: '',
                                Message: '',
                              });
                              setActiveTab('emergency');
                            }}
                            className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-semibold hover:bg-amber-200 inline-flex items-center gap-1"
                            title="Send Alert Message to this Rider"
                          >
                            <Bell className="w-3 h-3" />
                            <span>Alert</span>
                          </button>
                        )}
                        {!isReadOnly && (r.Status === 'PENDING' || r.Status === 'REJECTED') && (
                          <button
                            type="button"
                            disabled={processingApprovalId === `rider-${r.RiderID}`}
                            onClick={async () => {
                              const lockKey = `rider-${r.RiderID}`;
                              if (processingApprovalId) return;
                              setProcessingApprovalId(lockKey);
                              try {
                                const res = await callFledxApi('approveRider', { RiderID: r.RiderID }, 'admin');
                                notify(res.success, res.message);
                                if (res.success) {
                                  setSelectedRiderDetail((prev) =>
                                    prev && String(prev.RiderID) === String(r.RiderID)
                                      ? { ...prev, Status: 'APPROVED' }
                                      : prev
                                  );
                                }
                                await loadAllAdminData();
                              } finally {
                                setProcessingApprovalId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            {processingApprovalId === `rider-${r.RiderID}` ? 'Saving...' : 'Approve'}
                          </button>
                        )}
                        {!isReadOnly && r.Status === 'PENDING' && (
                          <button
                            type="button"
                            disabled={processingApprovalId === `rider-${r.RiderID}`}
                            onClick={async () => {
                              const lockKey = `rider-${r.RiderID}`;
                              if (processingApprovalId) return;
                              setProcessingApprovalId(lockKey);
                              try {
                                const res = await callFledxApi(
                                  'rejectRider',
                                  { RiderID: r.RiderID, RejectionReason: 'Incomplete profile' },
                                  'admin'
                                );
                                notify(res.success, res.message);
                                if (res.success) {
                                  setSelectedRiderDetail((prev) =>
                                    prev && String(prev.RiderID) === String(r.RiderID)
                                      ? { ...prev, Status: 'REJECTED' }
                                      : prev
                                  );
                                }
                                await loadAllAdminData();
                              } finally {
                                setProcessingApprovalId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            Reject
                          </button>
                        )}
                        {!isReadOnly && r.Status === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={processingApprovalId === `rider-${r.RiderID}`}
                            onClick={async () => {
                              const lockKey = `rider-${r.RiderID}`;
                              if (processingApprovalId) return;
                              setProcessingApprovalId(lockKey);
                              try {
                                const res = await callFledxApi(
                                  'suspendRider',
                                  { RiderID: r.RiderID, Status: 'SUSPENDED' },
                                  'admin'
                                );
                                notify(res.success, res.message);
                                if (res.success) {
                                  setSelectedRiderDetail((prev) =>
                                    prev && String(prev.RiderID) === String(r.RiderID)
                                      ? { ...prev, Status: 'SUSPENDED' }
                                      : prev
                                  );
                                }
                                await loadAllAdminData();
                              } finally {
                                setProcessingApprovalId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 text-xs font-semibold disabled:opacity-50"
                          >
                            {processingApprovalId === `rider-${r.RiderID}` ? 'Saving...' : 'Suspend'}
                          </button>
                        )}
                        {!isReadOnly && r.Status === 'SUSPENDED' && (
                          <button
                            type="button"
                            disabled={processingApprovalId === `rider-${r.RiderID}`}
                            onClick={async () => {
                              const lockKey = `rider-${r.RiderID}`;
                              if (processingApprovalId) return;
                              setProcessingApprovalId(lockKey);
                              try {
                                const res = await callFledxApi(
                                  'suspendRider',
                                  { RiderID: r.RiderID, Status: 'APPROVED' },
                                  'admin'
                                );
                                notify(res.success, res.message);
                                if (res.success) {
                                  setSelectedRiderDetail((prev) =>
                                    prev && String(prev.RiderID) === String(r.RiderID)
                                      ? { ...prev, Status: 'APPROVED' }
                                      : prev
                                  );
                                }
                                await loadAllAdminData();
                              } finally {
                                setProcessingApprovalId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-semibold disabled:opacity-50"
                          >
                            {processingApprovalId === `rider-${r.RiderID}` ? 'Saving...' : 'Reactivate'}
                          </button>
                        )}
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              setArchiveReason('Archived from Rider directory');
                              setArchiveModal({
                                mode: 'ARCHIVE',
                                moduleName: 'Riders',
                                recordIds: [String(r.RiderID)],
                                label: `${String(r.FullName)} (${String(r.RiderID)})`,
                              });
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                            title="Move to Recycle Bin"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Archive</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedRiderDetail && (() => {
              const rid = String(selectedRiderDetail.RiderID);
              const riderAsn = assignmentsData.active.find((a) => String(a.RiderID) === rid);
              const riderBike = riderAsn ? bikes.find((b) => String(b.BikeID) === String(riderAsn.BikeID)) : null;
              const riderHandovers = assignmentsData.handovers.filter((h) => String(h.RiderID) === rid);
              const riderReceivings = assignmentsData.receivings.filter((r) => String(r.RiderID) === rid);
              const riderDocs = documents.filter((d) => String(d.RiderID) === rid);
              const riderReqs = requests.filter((rq) => String(rq.RiderID) === rid);
              const riderPens = penalties.filter((p) => String(p.RiderID) === rid);

              return (
                <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <img
                        src={
                          selectedRiderDetail.ProfilePhotoFileID
                            ? getSecureFileUrl(String(selectedRiderDetail.ProfilePhotoFileID), 'admin')
                            : '/assets/images/rider_avatar_default_1794775314769.jpg'
                        }
                        alt={String(selectedRiderDetail.FullName)}
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-[#16C5AC] bg-slate-100 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-lg sm:text-xl text-[#102139] break-words">
                          {String(selectedRiderDetail.FullName)}
                        </h3>
                        <div className="font-mono-num text-xs text-slate-500 mt-0.5 break-all">
                          {rid} · {String(selectedRiderDetail.Mobile)} {selectedRiderDetail.Email ? `· ${String(selectedRiderDetail.Email)}` : ''}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:gap-3">
                          <StatusText value={String(selectedRiderDetail.Status)} />
                          <span className="text-xs text-slate-500">
                            {String(selectedRiderDetail.Project)} · {String(selectedRiderDetail.WorkLocation)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!isReadOnly && (selectedRiderDetail.Status === 'PENDING' || selectedRiderDetail.Status === 'REJECTED') && (
                        <button
                          type="button"
                          disabled={processingApprovalId === `rider-${rid}`}
                          onClick={async () => {
                            if (processingApprovalId) return;
                            setProcessingApprovalId(`rider-${rid}`);
                            try {
                              const res = await callFledxApi('approveRider', { RiderID: rid }, 'admin');
                              notify(res.success, res.message);
                              if (res.success) setSelectedRiderDetail({ ...selectedRiderDetail, Status: 'APPROVED' });
                              await loadAllAdminData();
                            } finally {
                              setProcessingApprovalId(null);
                            }
                          }}
                          className="px-3.5 h-9 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          {processingApprovalId === `rider-${rid}` ? 'Saving...' : 'Approve Rider'}
                        </button>
                      )}
                      {!isReadOnly && selectedRiderDetail.Status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={processingApprovalId === `rider-${rid}`}
                          onClick={async () => {
                            if (processingApprovalId) return;
                            setProcessingApprovalId(`rider-${rid}`);
                            try {
                              const res = await callFledxApi(
                                'rejectRider',
                                { RiderID: rid, RejectionReason: 'Incomplete profile' },
                                'admin'
                              );
                              notify(res.success, res.message);
                              if (res.success) setSelectedRiderDetail({ ...selectedRiderDetail, Status: 'REJECTED' });
                              await loadAllAdminData();
                            } finally {
                              setProcessingApprovalId(null);
                            }
                          }}
                          className="px-3.5 h-9 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Reject
                        </button>
                      )}
                      {!isReadOnly && selectedRiderDetail.Status === 'APPROVED' && (
                        <button
                          type="button"
                          disabled={processingApprovalId === `rider-${rid}`}
                          onClick={async () => {
                            if (processingApprovalId) return;
                            setProcessingApprovalId(`rider-${rid}`);
                            try {
                              const res = await callFledxApi(
                                'suspendRider',
                                { RiderID: rid, Status: 'SUSPENDED' },
                                'admin'
                              );
                              notify(res.success, res.message);
                              if (res.success) setSelectedRiderDetail({ ...selectedRiderDetail, Status: 'SUSPENDED' });
                              await loadAllAdminData();
                            } finally {
                              setProcessingApprovalId(null);
                            }
                          }}
                          className="px-3.5 h-9 rounded-lg border border-red-200 text-red-700 text-xs font-semibold disabled:opacity-50"
                        >
                          Suspend
                        </button>
                      )}
                      {!isReadOnly && selectedRiderDetail.Status === 'SUSPENDED' && (
                        <button
                          type="button"
                          disabled={processingApprovalId === `rider-${rid}`}
                          onClick={async () => {
                            if (processingApprovalId) return;
                            setProcessingApprovalId(`rider-${rid}`);
                            try {
                              const res = await callFledxApi(
                                'suspendRider',
                                { RiderID: rid, Status: 'APPROVED' },
                                'admin'
                              );
                              notify(res.success, res.message);
                              if (res.success) setSelectedRiderDetail({ ...selectedRiderDetail, Status: 'APPROVED' });
                              await loadAllAdminData();
                            } finally {
                              setProcessingApprovalId(null);
                            }
                          }}
                          className="px-3.5 h-9 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-semibold disabled:opacity-50"
                        >
                          Reactivate
                        </button>
                      )}
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingRiderForm(
                              editingRiderForm
                                ? null
                                : {
                                    FullName: String(selectedRiderDetail.FullName || ''),
                                    Mobile: String(selectedRiderDetail.Mobile || ''),
                                    Email: String(selectedRiderDetail.Email || ''),
                                    Project: String(selectedRiderDetail.Project || ''),
                                    BikeBrand: String(selectedRiderDetail.BikeBrand || ''),
                                    BikeOwner: String(selectedRiderDetail.BikeOwner || ''),
                                    WorkLocation: String(selectedRiderDetail.WorkLocation || ''),
                                  }
                            )
                          }
                          className="px-3.5 h-9 rounded-lg border border-slate-200 text-xs font-semibold text-[#102139] hover:bg-slate-50"
                        >
                          {editingRiderForm ? 'Cancel Edit' : 'Edit Rider Info'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedChatRiderId(rid);
                          setActiveTab('chat');
                        }}
                        className="px-3.5 h-9 rounded-lg bg-[#102139] text-white text-xs font-semibold"
                      >
                        Open Rider Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRiderDetail(null);
                          setEditingRiderForm(null);
                        }}
                        className="p-1.5 text-slate-400 hover:text-[#102139]"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {editingRiderForm && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await callFledxApi<Record<string, unknown>>(
                          'adminUpdateRider',
                          { RiderID: rid, ...editingRiderForm },
                          'admin'
                        );
                        notify(res.success, res.message);
                        if (res.success && res.data) {
                          setSelectedRiderDetail(res.data);
                          setEditingRiderForm(null);
                          loadAllAdminData();
                        }
                      }}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3"
                    >
                      <input
                        placeholder="Full Name"
                        value={editingRiderForm.FullName}
                        onChange={(e) => setEditingRiderForm({ ...editingRiderForm, FullName: e.target.value })}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        placeholder="Mobile"
                        value={editingRiderForm.Mobile}
                        onChange={(e) => setEditingRiderForm({ ...editingRiderForm, Mobile: e.target.value })}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        placeholder="Email"
                        value={editingRiderForm.Email}
                        onChange={(e) => setEditingRiderForm({ ...editingRiderForm, Email: e.target.value })}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <select
                        value={editingRiderForm.Project}
                        onChange={(e) => setEditingRiderForm({ ...editingRiderForm, Project: e.target.value })}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        <option value="">Select Project</option>
                        {dropdowns.projects.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                      <select
                        value={editingRiderForm.WorkLocation}
                        onChange={(e) => setEditingRiderForm({ ...editingRiderForm, WorkLocation: e.target.value })}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        <option value="">Select Location</option>
                        {dropdowns.workLocations.map((l) => (
                          <option key={l} value={l}>{l}</option>
                        ))}
                      </select>
                      <button type="submit" className="h-9 rounded-lg bg-[#16C5AC] text-[#102139] font-bold text-xs">
                        Save Rider Updates
                      </button>
                    </form>
                  )}

                  {/* Assigned Bike + Profile Info */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-display font-bold text-sm text-[#102139]">Assigned Bike Details</div>
                        {riderBike && (
                          <StatusBadge status={String(riderBike.Mulkiya_Status || 'NOT_UPLOADED')} size="xs" />
                        )}
                      </div>
                      {riderAsn && riderBike ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <div><span className="text-slate-500 block">Bike ID</span><b className="font-mono-num">{String(riderBike.BikeID)}</b></div>
                            <div><span className="text-slate-500 block">Plate No.</span><b className="font-mono-num text-[#16C5AC]">{String(riderBike.RegistrationNumber)}</b></div>
                            <div><span className="text-slate-500 block">Brand / Model</span><b>{String(riderBike.BikeBrand)} {String(riderBike.BikeModel)}</b></div>
                            <div><span className="text-slate-500 block">Owner</span><b>{String(riderBike.BikeOwner)}</b></div>
                            <div><span className="text-slate-500 block">Current KM</span><b className="font-mono-num">{String(riderBike.CurrentKM)} KM</b></div>
                            <div><span className="text-slate-500 block">Assigned Date</span><b className="font-mono-num">{String(riderAsn.AssignedDate)}</b></div>
                            <div><span className="text-slate-500 block">Mulkiya Expiry</span><b className="font-mono-num">{String(riderBike.MulkiyaExpiry || 'Not Set')}</b></div>
                            <div>
                              <span className="text-slate-500 block">Remaining</span>
                              <b className="font-mono-num">
                                {formatDaysRemainingLabel(
                                  typeof riderBike.Days_To_Expiry === 'number' ? riderBike.Days_To_Expiry : null
                                )}
                              </b>
                            </div>
                          </div>
                          {riderBike.MulkiyaFileID ? (
                            <button
                              type="button"
                              onClick={() =>
                                setViewerDoc({
                                  fileId: String(riderBike.MulkiyaFileID),
                                  title: `Mulkiya · ${String(riderBike.RegistrationNumber)}`,
                                  subtitle: `${String(riderBike.BikeBrand)} ${String(riderBike.BikeModel)} (${String(riderBike.BikeID)})`,
                                  expiryDate: String(riderBike.MulkiyaExpiry || ''),
                                  expiryStatus: String(riderBike.Mulkiya_Status || 'NOT_UPLOADED'),
                                  daysRemaining:
                                    typeof riderBike.Days_To_Expiry === 'number' ? riderBike.Days_To_Expiry : null,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#193256]"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#16C5AC]" />
                              <span>View Mulkiya</span>
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <div className="text-slate-500">No active bike assigned to this rider.</div>
                      )}
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="font-display font-bold text-sm text-[#102139]">Documents, Requests &amp; Penalties</div>
                      <div className="grid grid-cols-3 gap-2">
                        <div><span className="text-slate-500 block">Documents</span><b>{riderDocs.length}</b></div>
                        <div><span className="text-slate-500 block">Requests</span><b>{riderReqs.length}</b></div>
                        <div><span className="text-slate-500 block">Penalties</span><b>{riderPens.length}</b></div>
                      </div>
                      {riderDocs.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {riderDocs.map((d) => (
                            <button
                              key={String(d.DocumentID)}
                              type="button"
                              onClick={() =>
                                setViewerDoc({
                                  fileId: String(d.DriveFileID),
                                  title: `${String(d.DocumentType)} · ${String(d.DocumentID)}`,
                                  subtitle: `Rider ${String(d.RiderID || '')}`,
                                  expiryDate: String(d.ExpiryDate || ''),
                                  expiryStatus: String(d.Expiry_Status || d.ReviewStatus || ''),
                                  daysRemaining: typeof d.Days_To_Expiry === 'number' ? d.Days_To_Expiry : null,
                                })
                              }
                              className="text-[11px] font-semibold text-[#102139] underline"
                            >
                              {String(d.DocumentType)} ({String(d.ReviewStatus)})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Read-Only Handover & Receiving History for this Rider */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="font-display font-bold text-[#102139]">Handover History (Read-Only)</div>
                      {riderHandovers.length === 0 ? (
                        <div className="text-slate-400">No handover records.</div>
                      ) : (
                        riderHandovers.map((h) => (
                          <div key={String(h.HandoverID)} className="py-1.5 border-t border-slate-100 flex flex-wrap justify-between gap-1">
                            <span className="font-mono-num">{String(h.BikeID)} ({String(h.RegistrationNumber)})</span>
                            <span className="font-mono-num text-slate-500">{String(h.HandoverDate)} {String(h.HandoverTime)}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="font-display font-bold text-[#102139]">Receiving History (Read-Only)</div>
                      {riderReceivings.length === 0 ? (
                        <div className="text-slate-400">No receiving records.</div>
                      ) : (
                        riderReceivings.map((rv) => (
                          <div key={String(rv.ReceivingID)} className="py-1.5 border-t border-slate-100 flex flex-wrap justify-between gap-1">
                            <span className="font-mono-num">{String(rv.BikeID)} → {String(rv.NextBikeStatus)}</span>
                            <span className="font-mono-num text-slate-500">{String(rv.ReceivingDate)} {String(rv.ReceivingTime)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* C. BIKE MANAGEMENT */}
        {activeTab === 'bikes' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-bold text-[#102139]">Bike Management</h1>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportModuleRows('Bikes', filteredBikes, 'XLSX')}
                  className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 shadow-xs"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportModuleRows('Bikes', filteredBikes, 'CSV')}
                  className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 shadow-xs"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  <span>CSV</span>
                </button>
                {!isReadOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => setBulkImportModule({ name: 'Bikes', label: 'Bikes Fleet' })}
                      className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 shadow-xs"
                    >
                      <Upload className="w-4 h-4 text-[#16C5AC]" />
                      <span>Bulk Import Excel / CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddBike(!showAddBike)}
                      className="px-4 h-10 rounded-xl bg-[#102139] text-white text-sm font-semibold flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4 text-[#16C5AC]" />
                      <span>Add Bike</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            {(selectedIdsByModule.Bikes || []).length > 0 && !isReadOnly && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900">
                  {(selectedIdsByModule.Bikes || []).length} bike(s) selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModuleSelection('Bikes', [])}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveReason('Bulk archived bikes by Operations Admin');
                      setArchiveModal({
                        mode: 'ARCHIVE',
                        moduleName: 'Bikes',
                        recordIds: selectedIdsByModule.Bikes || [],
                        label: `${(selectedIdsByModule.Bikes || []).length} selected Bike(s)`,
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Archive Selected</span>
                  </button>
                </div>
              </div>
            )}

            {showAddBike && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const payload: Record<string, unknown> = { ...newBike };
                  if (newBikeMulkiyaFile) {
                    const enc = await fileToBase64(newBikeMulkiyaFile);
                    payload.MulkiyaBase64 = enc.base64;
                    payload.MulkiyaMimeType = enc.mimeType;
                    payload.MulkiyaFileName = enc.fileName;
                  }
                  const res = await callFledxApi('addBike', payload, 'admin');
                  notify(res.success, res.message);
                  if (res.success) {
                    setShowAddBike(false);
                    setNewBikeMulkiyaFile(null);
                    loadAllAdminData();
                  }
                }}
                className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-3 gap-3"
              >
                <input
                  placeholder="Bike ID (optional auto)"
                  value={newBike.BikeID}
                  onChange={(e) => setNewBike({ ...newBike, BikeID: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <select
                  value={newBike.BikeBrand}
                  onChange={(e) => setNewBike({ ...newBike, BikeBrand: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                >
                  {dropdowns.bikeBrands.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <input
                  placeholder="Bike Model"
                  value={newBike.BikeModel}
                  onChange={(e) => setNewBike({ ...newBike, BikeModel: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <input
                  required
                  placeholder="Registration Number (e.g. DXB 99123)"
                  value={newBike.RegistrationNumber}
                  onChange={(e) => setNewBike({ ...newBike, RegistrationNumber: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <input
                  type="number"
                  placeholder="Current KM"
                  value={newBike.CurrentKM}
                  onChange={(e) => setNewBike({ ...newBike, CurrentKM: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <select
                  value={newBike.WorkLocation}
                  onChange={(e) => setNewBike({ ...newBike, WorkLocation: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                >
                  {dropdowns.workLocations.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Mulkiya Expiry Date</label>
                  <input
                    type="date"
                    value={newBike.MulkiyaExpiry}
                    onChange={(e) => setNewBike({ ...newBike, MulkiyaExpiry: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Mulkiya Document (PDF / Image)</label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setNewBikeMulkiyaFile(e.target.files?.[0] || null)}
                    className="w-full text-xs pt-2"
                  />
                </div>
                <div className="flex items-end">
                  <button type="submit" className="w-full h-10 rounded-lg bg-[#16C5AC] text-[#102139] font-semibold text-sm">
                    Save New Bike
                  </button>
                </div>
              </form>
            )}

            <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
              <input
                type="text"
                value={bikeSearch}
                onChange={(e) => setBikeSearch(e.target.value)}
                placeholder="Search by Registration Number, Bike ID, or Brand..."
                className="w-full md:w-96 h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
              <select
                value={bikeStatusFilter}
                onChange={(e) => setBikeStatusFilter(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
              >
                <option value="ALL">All Bike Statuses</option>
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="ASSIGNED">ASSIGNED</option>
                <option value="PARKING">PARKING</option>
                <option value="MAINTENANCE">MAINTENANCE</option>
              </select>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    {!isReadOnly && (
                      <th className="py-3 px-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all filtered bikes"
                          checked={
                            filteredBikes.length > 0 &&
                            filteredBikes.every((x) => (selectedIdsByModule.Bikes || []).includes(String(x.BikeID)))
                          }
                          onChange={(e) =>
                            setModuleSelection(
                              'Bikes',
                              e.target.checked ? filteredBikes.map((x) => String(x.BikeID)) : []
                            )
                          }
                        />
                      </th>
                    )}
                    <th className="py-3 px-4">Bike ID</th>
                    <th className="py-3 px-4">Brand / Model</th>
                    <th className="py-3 px-4">Reg. Number</th>
                    <th className="py-3 px-4">Current KM</th>
                    <th className="py-3 px-4">Location / Parking</th>
                    <th className="py-3 px-4">Mulkiya Status &amp; Expiry</th>
                    <th className="py-3 px-4">Bike Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBikes.map((b) => (
                    <tr key={String(b.BikeID)} className="hover:bg-slate-50">
                      {!isReadOnly && (
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${String(b.BikeID)}`}
                            checked={(selectedIdsByModule.Bikes || []).includes(String(b.BikeID))}
                            onChange={() => toggleSelectRow('Bikes', String(b.BikeID))}
                          />
                        </td>
                      )}
                      <td className="py-3 px-4 font-mono-num font-semibold">{String(b.BikeID)}</td>
                      <td className="py-3 px-4">{String(b.BikeBrand)} {String(b.BikeModel)}</td>
                      <td className="py-3 px-4 font-mono-num font-bold">{String(b.RegistrationNumber)}</td>
                      <td className="py-3 px-4 font-mono-num">{String(b.CurrentKM)} KM</td>
                      <td className="py-3 px-4">
                        {String(b.WorkLocation)}
                        {b.ParkingLocation ? <span className="block text-[11px] text-slate-500">Parking: {String(b.ParkingLocation)}</span> : null}
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <StatusBadge status={String(b.Mulkiya_Status || 'NOT_UPLOADED')} size="xs" />
                        <div className="font-mono-num text-[11px] text-slate-600">
                          {String(b.MulkiyaExpiry || 'No Date')}
                          {typeof b.Days_To_Expiry === 'number' && (
                            <span className="ml-1 text-slate-500">({formatDaysRemainingLabel(b.Days_To_Expiry)})</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4"><StatusText value={String(b.BikeStatus)} /></td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {b.MulkiyaFileID ? (
                          <button
                            type="button"
                            onClick={() =>
                              setViewerDoc({
                                fileId: String(b.MulkiyaFileID),
                                title: `Mulkiya · ${String(b.RegistrationNumber)}`,
                                subtitle: `${String(b.BikeBrand)} ${String(b.BikeModel)} (${String(b.BikeID)})`,
                                expiryDate: String(b.MulkiyaExpiry || ''),
                                expiryStatus: String(b.Mulkiya_Status || 'NOT_UPLOADED'),
                                daysRemaining: typeof b.Days_To_Expiry === 'number' ? b.Days_To_Expiry : null,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#102139] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Mulkiya</span>
                          </button>
                        ) : null}
                        {!isReadOnly && b.BikeStatus === 'MAINTENANCE' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await callFledxApi('resolveMaintenance', { BikeID: b.BikeID, NextBikeStatus: 'AVAILABLE' }, 'admin');
                              notify(res.success, res.message);
                              loadAllAdminData();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            Mark Available
                          </button>
                        )}
                        {!isReadOnly && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBike({ ...b });
                                setMulkiyaFile(null);
                              }}
                              className="text-xs font-semibold text-[#102139] hover:underline"
                            >
                              Edit / Mulkiya
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveReason('Archived from Bikes fleet');
                                setArchiveModal({
                                  mode: 'ARCHIVE',
                                  moduleName: 'Bikes',
                                  recordIds: [String(b.BikeID)],
                                  label: `${String(b.RegistrationNumber)} (${String(b.BikeID)})`,
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                              title="Move to Recycle Bin"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Archive</span>
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingBike && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const payload: Record<string, unknown> = { ...editingBike };
                  if (mulkiyaFile) {
                    const enc = await fileToBase64(mulkiyaFile);
                    payload.MulkiyaBase64 = enc.base64;
                    payload.MulkiyaMimeType = enc.mimeType;
                    payload.MulkiyaFileName = enc.fileName;
                  }
                  const res = await callFledxApi('updateBike', payload, 'admin');
                  notify(res.success, res.message);
                  if (res.success) {
                    setEditingBike(null);
                    loadAllAdminData();
                  }
                }}
                className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
              >
                <div className="flex justify-between items-center">
                  <h3 className="font-display font-bold text-[#102139]">Edit Bike &amp; Upload Mulkiya ({String(editingBike.BikeID)})</h3>
                  <button type="button" onClick={() => setEditingBike(null)}><X className="w-5 h-5" /></button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Bike Status</label>
                    <select
                      value={String(editingBike.BikeStatus)}
                      onChange={(e) => setEditingBike({ ...editingBike, BikeStatus: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="ASSIGNED">ASSIGNED</option>
                      <option value="PARKING">PARKING</option>
                      <option value="MAINTENANCE">MAINTENANCE</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Mulkiya Expiry</label>
                    <input
                      type="date"
                      value={String(editingBike.MulkiyaExpiry || '')}
                      onChange={(e) => setEditingBike({ ...editingBike, MulkiyaExpiry: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Upload Mulkiya (Image or PDF)</label>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setMulkiyaFile(e.target.files?.[0] || null)}
                      className="w-full text-xs pt-2"
                    />
                  </div>
                </div>
                <button type="submit" className="px-5 h-10 rounded-lg bg-[#102139] text-white text-sm font-semibold">
                  Save Bike Changes
                </button>
              </form>
            )}
          </div>
        )}

        {/* D. BIKE INSPECTIONS & MAINTENANCE MANAGEMENT */}
        {activeTab === 'inspections' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#102139]">Bike Inspection History &amp; Maintenance</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Bikes flagged into MAINTENANCE cannot be handed over in the Forms App until an Admin marks them AVAILABLE here.
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display font-bold text-sm text-[#102139]">
                Maintenance Queue &amp; History ({maintenanceHistory.length})
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Bike</th>
                    <th className="py-3 px-4">Issue Summary</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reported</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {maintenanceHistory.map((m) => (
                    <tr key={String(m.MaintenanceID)}>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(m.MaintenanceID)}</td>
                      <td className="py-3 px-4 font-mono-num font-semibold">{String(m.BikeID)} · {String(m.RegistrationNumber)}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{String(m.IssueSummary)}</td>
                      <td className="py-3 px-4"><StatusText value={String(m.Status)} /></td>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(m.CreatedAt)}</td>
                      <td className="py-3 px-4 text-right">
                        {!isReadOnly && m.Status === 'OPEN' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await callFledxApi('resolveMaintenance', { BikeID: m.BikeID, NextBikeStatus: 'AVAILABLE' }, 'admin');
                              notify(res.success, res.message);
                              loadAllAdminData();
                            }}
                            className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            Mark Bike AVAILABLE
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {maintenanceHistory.length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-xs text-slate-400">No maintenance records logged yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display font-bold text-sm text-[#102139]">
                All Bike Inspections ({inspections.length})
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Bike</th>
                    <th className="py-3 px-4">Result</th>
                    <th className="py-3 px-4">Issues</th>
                    <th className="py-3 px-4">Next Status</th>
                    <th className="py-3 px-4">Inspector</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inspections.map((ins) => (
                    <tr key={String(ins.InspectionID)}>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(ins.InspectionDate)}</td>
                      <td className="py-3 px-4 font-mono-num font-semibold">{String(ins.BikeID)} · {String(ins.RegistrationNumber)}</td>
                      <td className="py-3 px-4 font-semibold">{String(ins.InspectionResult)}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{String(ins.IssueChecklist || ins.Description || '-')}</td>
                      <td className="py-3 px-4"><StatusText value={String(ins.NextBikeStatus)} /></td>
                      <td className="py-3 px-4 text-xs">{String(ins.InspectedBy)}</td>
                    </tr>
                  ))}
                  {inspections.length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-xs text-slate-400">No inspections recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* E. PENALTY APPROVALS & LIFECYCLE MANAGEMENT */}
        {activeTab === 'penalties' && (() => {
          const qPen = penaltySearch.trim().toLowerCase();
          const filteredPenalties = penalties.filter((p) => {
            const appSt = String(p.ApprovalStatus || 'PENDING').toUpperCase();
            const paySt = String(p.PaymentStatus || 'N/A').toUpperCase();
            if (penaltyFilter !== 'ALL') {
              if (['PAID', 'UNPAID', 'PARTIALLY_PAID'].includes(penaltyFilter)) {
                if (!['APPROVED', 'DISPUTED'].includes(appSt) || paySt !== penaltyFilter) return false;
              } else if (appSt !== penaltyFilter) {
                return false;
              }
            }
            if (!qPen) return true;
            return (
              String(p.PenaltyID || '').toLowerCase().includes(qPen) ||
              String(p.RiderID || '').toLowerCase().includes(qPen) ||
              String(p.RiderName || '').toLowerCase().includes(qPen) ||
              String(p.RegistrationNumber || '').toLowerCase().includes(qPen) ||
              String(p.BikeID || '').toLowerCase().includes(qPen) ||
              String(p.Reason || '').toLowerCase().includes(qPen) ||
              String(p.Description || '').toLowerCase().includes(qPen) ||
              String(p.ReferenceID || '').toLowerCase().includes(qPen)
            );
          });

          const totalPendingAmt = penalties
            .filter((p) => String(p.ApprovalStatus || '').toUpperCase() === 'PENDING')
            .reduce((s, p) => s + Number(p.ProposedAmount || p.FinalAmount || 0), 0);
          const totalApprovedAmt = penalties
            .filter((p) => String(p.ApprovalStatus || '').toUpperCase() === 'APPROVED')
            .reduce((s, p) => s + Number(p.FinalAmount || 0), 0);
          const totalUnpaidAmt = penalties
            .filter((p) => ['APPROVED', 'DISPUTED'].includes(String(p.ApprovalStatus || '').toUpperCase()))
            .reduce((s, p) => s + Number(p.OutstandingBalance ?? (String(p.PaymentStatus) === 'PAID' ? 0 : (p.FinalAmount || 0))), 0);
          const totalPaidAmt = penalties
            .filter((p) => ['APPROVED', 'DISPUTED'].includes(String(p.ApprovalStatus || '').toUpperCase()))
            .reduce((s, p) => s + Number(p.PaidAmount || 0), 0);
          const totalRejectedCnt = penalties.filter((p) => String(p.ApprovalStatus || '').toUpperCase() === 'REJECTED').length;

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#102139]">Penalty Approvals &amp; Tracking</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Proposed penalties stay PENDING ADMIN APPROVAL until explicitly reviewed. Approved penalties support Full/Partial payment tracking and rider alerts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePenaltyForm({
                          RiderID: '',
                          BikeID: '',
                          PenaltyDate: new Date().toISOString().slice(0, 10),
                          ProposedAmount: '',
                          Source: 'ADMIN_MANUAL',
                          ReferenceID: '',
                          Reason: '',
                          Description: '',
                          AdminRemarks: '',
                        });
                        setShowCreatePenaltyModal(true);
                      }}
                      className="px-3.5 h-9 rounded-xl bg-[#102139] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#193256]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#16C5AC]" />
                      <span>Propose Penalty</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => exportModuleRows('Penalty_Records', filteredPenalties, 'XLSX')}
                    className="px-3 h-9 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportModuleRows('Penalty_Records', filteredPenalties, 'CSV')}
                    className="px-3 h-9 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600" />
                    <span>CSV</span>
                  </button>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setBulkImportModule({ name: 'Penalty_Records', label: 'Penalty Records' })}
                      className="px-3 h-9 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#16C5AC]" />
                      <span>Bulk Import</span>
                    </button>
                  )}
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                {[
                  { label: 'Total Records', val: String(penalties.length), cls: 'text-[#102139]' },
                  { label: 'Pending Approval', val: `${totalPendingAmt.toFixed(2)} AED`, cls: 'text-amber-700' },
                  { label: 'Approved Total', val: `${totalApprovedAmt.toFixed(2)} AED`, cls: 'text-[#102139]' },
                  { label: 'Unpaid Balance', val: `${totalUnpaidAmt.toFixed(2)} AED`, cls: 'text-red-700' },
                  { label: 'Total Paid', val: `${totalPaidAmt.toFixed(2)} AED`, cls: 'text-emerald-700' },
                  { label: 'Rejected Count', val: String(totalRejectedCnt), cls: 'text-slate-600' },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-3">
                    <div className="text-[11px] font-semibold text-slate-500">{kpi.label}</div>
                    <div className={`font-mono-num text-sm font-bold mt-1 ${kpi.cls}`}>{kpi.val}</div>
                  </div>
                ))}
              </div>

              {/* Filter Tabs + Search */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-slate-200 max-w-full">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'PENDING', label: 'Pending' },
                    { id: 'APPROVED', label: 'Approved' },
                    { id: 'UNPAID', label: 'Unpaid' },
                    { id: 'PARTIALLY_PAID', label: 'Partially Paid' },
                    { id: 'PAID', label: 'Paid' },
                    { id: 'REJECTED', label: 'Rejected' },
                    { id: 'DISPUTED', label: 'Disputed' },
                    { id: 'CANCELLED', label: 'Cancelled' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPenaltyFilter(st.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                        penaltyFilter === st.id ? 'bg-[#102139] text-white' : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={penaltySearch}
                    onChange={(e) => setPenaltySearch(e.target.value)}
                    placeholder="Search Penalty ID, Rider, Plate, Reason..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#16C5AC]"
                  />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Penalty / Date</th>
                      <th className="py-3 px-4">Rider</th>
                      <th className="py-3 px-4">Bike</th>
                      <th className="py-3 px-4">Amount &amp; Balance</th>
                      <th className="py-3 px-4">Reason &amp; Remarks</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPenalties.map((p) => {
                      const appStatus = String(p.ApprovalStatus || 'PENDING').toUpperCase();
                      const payStatus = String(p.PaymentStatus || 'N/A').toUpperCase();
                      const finalAmt = Number(p.FinalAmount ?? p.ProposedAmount ?? 0);
                      const paidAmt = Number(p.PaidAmount ?? 0);
                      const outBal = Number(p.OutstandingBalance ?? 0);
                      const canPay = appStatus === 'APPROVED' || appStatus === 'DISPUTED';
                      return (
                        <tr key={String(p.PenaltyID)} className="align-top">
                          <td className="py-3 px-4">
                            <div className="font-mono-num text-xs font-bold text-[#102139]">{String(p.PenaltyID)}</div>
                            <div className="font-mono-num text-[11px] text-slate-500 mt-0.5">{String(p.PenaltyDate || String(p.CreatedAt || '').slice(0, 10))}</div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {String(p.Source || 'ADMIN_MANUAL')}{p.ReferenceID ? ` · ${String(p.ReferenceID)}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#102139] text-xs">{String(p.RiderName || p.RiderID)}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">{String(p.RiderID)}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono-num text-xs font-semibold text-[#102139]">{String(p.RegistrationNumber || '—')}</div>
                            {p.BikeID ? <div className="font-mono-num text-[10px] text-slate-400">{String(p.BikeID)}</div> : null}
                          </td>
                          <td className="py-3 px-4 font-mono-num">
                            <div className="text-xs font-bold text-red-700">{finalAmt.toFixed(2)} AED</div>
                            {Number(p.ProposedAmount || 0) !== finalAmt && (
                              <div className="text-[10px] text-slate-400">Proposed: {Number(p.ProposedAmount || 0).toFixed(2)} AED</div>
                            )}
                            {canPay && (
                              <div className="text-[10px] text-slate-600 mt-1 space-y-0.5">
                                <div className="text-emerald-700">Paid: {paidAmt.toFixed(2)} AED</div>
                                <div className="font-semibold text-[#102139]">Bal: {outBal.toFixed(2)} AED</div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <div className="text-xs font-semibold text-[#102139]">{String(p.Reason || '')}</div>
                            {p.Description ? <div className="text-[11px] text-slate-500 mt-0.5">{String(p.Description)}</div> : null}
                            {p.RejectionReason ? (
                              <div className="text-[11px] text-red-700 bg-red-50 border border-red-100 rounded px-2 py-1 mt-1">
                                Rejection Reason: {String(p.RejectionReason)}
                              </div>
                            ) : p.AdminRemarks ? (
                              <div className="text-[11px] text-slate-600 mt-1">Remarks: {String(p.AdminRemarks)}</div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 space-y-1">
                            <StatusText value={String(p.DisplayApprovalStatus || appStatus)} />
                            {canPay && (
                              <div>
                                <StatusText value={payStatus} />
                              </div>
                            )}
                            {p.ReviewedAt ? (
                              <div className="text-[10px] text-slate-400">Rev: {String(p.ReviewedAt)}</div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-y-1.5">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {!isReadOnly && appStatus === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPenaltyReviewForm({
                                        FinalAmount: String(finalAmt),
                                        RejectionReason: '',
                                        AdminRemarks: String(p.AdminRemarks || ''),
                                        Reason: String(p.Reason || ''),
                                        Description: String(p.Description || ''),
                                        PenaltyDate: String(p.PenaltyDate || ''),
                                      });
                                      setPenaltyReviewModal({ mode: 'APPROVE', row: p });
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPenaltyReviewForm({
                                        FinalAmount: String(finalAmt),
                                        RejectionReason: '',
                                        AdminRemarks: '',
                                        Reason: String(p.Reason || ''),
                                        Description: String(p.Description || ''),
                                        PenaltyDate: String(p.PenaltyDate || ''),
                                      });
                                      setPenaltyReviewModal({ mode: 'REJECT', row: p });
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {!isReadOnly && canPay && payStatus !== 'PAID' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPenaltyPaymentForm({
                                      mode: 'FULL',
                                      PaidAmount: String(finalAmt),
                                      AdminRemarks: String(p.AdminRemarks || ''),
                                    });
                                    setPenaltyPaymentModal(p);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256]"
                                >
                                  Record Payment
                                </button>
                              )}
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPenaltyReviewForm({
                                      FinalAmount: String(finalAmt),
                                      RejectionReason: String(p.RejectionReason || ''),
                                      AdminRemarks: String(p.AdminRemarks || ''),
                                      Reason: String(p.Reason || ''),
                                      Description: String(p.Description || ''),
                                      PenaltyDate: String(p.PenaltyDate || ''),
                                    });
                                    setPenaltyReviewModal({ mode: 'EDIT', row: p });
                                  }}
                                  className="px-2 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                              {!isReadOnly && appStatus !== 'CANCELLED' && appStatus !== 'REJECTED' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPenaltyReviewForm({
                                      FinalAmount: String(finalAmt),
                                      RejectionReason: '',
                                      AdminRemarks: String(p.AdminRemarks || ''),
                                      Reason: String(p.Reason || ''),
                                      Description: String(p.Description || ''),
                                      PenaltyDate: String(p.PenaltyDate || ''),
                                    });
                                    setPenaltyReviewModal({ mode: 'CANCEL', row: p });
                                  }}
                                  className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                                >
                                  Cancel Penalty
                                </button>
                              )}
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArchiveReason('Archived penalty record');
                                    setArchiveModal({
                                      mode: 'ARCHIVE',
                                      moduleName: 'Penalty_Records',
                                      recordIds: [String(p.PenaltyID)],
                                      label: `${String(p.PenaltyID)} (${String(p.RiderName || p.RiderID)})`,
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Archive</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredPenalties.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                          No penalty records match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* F. DOCUMENTS & GOOGLE DRIVE FILES REGISTRY */}
        {activeTab === 'documents' && (() => {
          const qDoc = docSearch.trim().toLowerCase();
          const filteredDocs = documents.filter((d) => {
            const isRep = String(d.IsReplaced || '').toUpperCase() === 'TRUE' || String(d.Document_Status || '') === 'REPLACED';
            if (!showReplacedDocs && docStatusFilter !== 'REPLACED' && isRep) return false;
            if (docTypeFilter !== 'ALL' && String(d.DocumentType || '').toUpperCase() !== docTypeFilter) return false;
            const revStatus = String(d.ReviewStatus || '').toUpperCase();
            const expStatus = String(d.Expiry_Status || '').toUpperCase();
            const docStatus = String(d.Document_Status || '').toUpperCase();
            if (docStatusFilter !== 'ALL') {
              if (docStatusFilter === 'REPLACED') {
                if (!isRep) return false;
              } else if (['EXPIRED', 'URGENT', 'EXPIRING_SOON', 'VALID'].includes(docStatusFilter)) {
                if (expStatus !== docStatusFilter) return false;
              } else if (revStatus !== docStatusFilter && docStatus !== docStatusFilter) {
                return false;
              }
            }
            if (!qDoc) return true;
            return (
              String(d.DocumentID || '').toLowerCase().includes(qDoc) ||
              String(d.RiderID || '').toLowerCase().includes(qDoc) ||
              String(d.BikeID || '').toLowerCase().includes(qDoc) ||
              String(d.RegistrationNumber || '').toLowerCase().includes(qDoc) ||
              String(d.FileName || '').toLowerCase().includes(qDoc) ||
              String(d.DriveFileID || '').toLowerCase().includes(qDoc)
            );
          });

          const filteredRegistry = driveFiles.filter((f) => {
            if (!qDoc) return true;
            return (
              String(f.File_ID || '').toLowerCase().includes(qDoc) ||
              String(f.File_Name || '').toLowerCase().includes(qDoc) ||
              String(f.File_Type || '').toLowerCase().includes(qDoc) ||
              String(f.Related_Record_ID || '').toLowerCase().includes(qDoc) ||
              String(f.Related_Rider_ID || '').toLowerCase().includes(qDoc) ||
              String(f.Related_Bike_ID || '').toLowerCase().includes(qDoc) ||
              String(f.Uploaded_By || '').toLowerCase().includes(qDoc)
            );
          });

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#102139]">Document Management</h1>
                  <p className="text-xs text-slate-500">
                    Authorized full-screen PDF/Image viewer, versioned document replacement, and Drive_Files audit registry
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportModuleRows('Documents', filteredDocs, 'XLSX')}
                    className="px-3 h-9 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportModuleRows('Documents', filteredDocs, 'CSV')}
                    className="px-3 h-9 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600" />
                    <span>CSV</span>
                  </button>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setBulkImportModule({ name: 'Documents', label: 'Documents & Mulkiya Files' })}
                      className="px-3.5 h-9 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Bulk Upload Documents</span>
                    </button>
                  )}
                  {!isReadOnly && docsViewMode === 'drive_registry' && (
                    <button
                      type="button"
                      disabled={syncingDriveFiles}
                      onClick={async () => {
                        setSyncingDriveFiles(true);
                        try {
                          const res = await callFledxApi('syncPendingDriveFiles', {}, 'admin');
                          notify(res.success, res.message || 'Drive sync check finished.');
                          await loadAllAdminData();
                        } finally {
                          setSyncingDriveFiles(false);
                        }
                      }}
                      className="px-3.5 h-9 rounded-xl bg-[#102139] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#193256] disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#16C5AC] ${syncingDriveFiles ? 'animate-spin' : ''}`} />
                      <span>{syncingDriveFiles ? 'Syncing to Drive...' : 'Sync Pending Files to Drive'}</span>
                    </button>
                  )}
                  <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setDocsViewMode('documents')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        docsViewMode === 'documents' ? 'bg-[#102139] text-white' : 'text-slate-600'
                      }`}
                    >
                      Documents ({documents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocsViewMode('drive_registry')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        docsViewMode === 'drive_registry' ? 'bg-[#102139] text-white' : 'text-slate-600'
                      }`}
                    >
                      Drive_Files Registry ({driveFiles.length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={docSearch}
                      onChange={(e) => setDocSearch(e.target.value)}
                      placeholder="Search Rider ID, Bike ID, Plate, File ID, File Name..."
                      className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                  <select
                    value={docTypeFilter}
                    onChange={(e) => setDocTypeFilter(e.target.value)}
                    className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                  >
                    <option value="ALL">All Document Types</option>
                    <option value="MULKIYA">MULKIYA</option>
                    <option value="EMIRATES_ID">EMIRATES_ID</option>
                    <option value="DRIVING_LICENCE">DRIVING_LICENCE</option>
                    <option value="PASSPORT">PASSPORT</option>
                  </select>
                  <select
                    value={docStatusFilter}
                    onChange={(e) => setDocStatusFilter(e.target.value)}
                    className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PENDING">PENDING</option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="REJECTED">REJECTED</option>
                    <option value="EXPIRED">EXPIRED (Date Passed)</option>
                    <option value="URGENT">URGENT (0–7 Days)</option>
                    <option value="EXPIRING_SOON">EXPIRING_SOON (8–30 Days)</option>
                    <option value="VALID">VALID (&gt;30 Days)</option>
                    <option value="REPLACED">REPLACED (Superseded History)</option>
                  </select>
                </div>
                {docsViewMode === 'documents' && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showReplacedDocs}
                      onChange={(e) => setShowReplacedDocs(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <History className="w-3.5 h-3.5 text-slate-500" />
                    <span>Show Superseded / Replaced Document Version History</span>
                  </label>
                )}
              </div>

              {docsViewMode === 'documents' ? (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Doc ID &amp; File</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Rider / Bike</th>
                        <th className="py-3 px-4">Uploaded</th>
                        <th className="py-3 px-4">Expiry &amp; Health</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDocs.map((d) => {
                        const fid = String(d.DriveFileID || d.File_ID || '');
                        const isRep =
                          String(d.IsReplaced || '').toUpperCase() === 'TRUE' ||
                          String(d.Document_Status || '') === 'REPLACED';
                        const expStatus = String(d.Expiry_Status || '');
                        const docTitle = `${String(d.DocumentType || 'DOCUMENT')} · ${String(
                          d.RegistrationNumber || d.BikeID || d.RiderID || d.DocumentID
                        )}`;
                        return (
                          <tr key={String(d.DocumentID)} className={isRep ? 'bg-slate-50/70 opacity-80' : 'hover:bg-slate-50'}>
                            <td className="py-3 px-4">
                              <div className="font-mono-num text-xs font-bold text-[#102139]">{String(d.DocumentID)}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[200px]" title={String(d.FileName || '')}>
                                {String(d.FileName || fid)}
                              </div>
                              <div className="font-mono-num text-[10px] text-slate-400">Drive ID: {fid}</div>
                              {d.PreviousDocumentID ? (
                                <div className="text-[10px] text-[#0F766E] font-mono-num">
                                  Replaces: {String(d.PreviousDocumentID)}
                                </div>
                              ) : null}
                            </td>
                            <td className="py-3 px-4 font-semibold text-xs">{String(d.DocumentType)}</td>
                            <td className="py-3 px-4 font-mono-num text-xs">
                              {d.RiderID ? <div>Rider: {String(d.RiderID)}</div> : null}
                              {d.BikeID ? <div>Bike: {String(d.BikeID)} {d.RegistrationNumber ? `(${String(d.RegistrationNumber)})` : ''}</div> : null}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs text-slate-600">{String(d.UploadDate || '-')}</td>
                            <td className="py-3 px-4 space-y-1">
                              <div className="font-mono-num text-xs">{String(d.ExpiryDate || '-')}</div>
                              {expStatus ? <StatusBadge status={expStatus} size="xs" /> : null}
                            </td>
                            <td className="py-3 px-4 space-y-1">
                              <StatusBadge status={isRep ? 'REPLACED' : String(d.ReviewStatus)} size="xs" />
                              {d.ReplacedAt ? (
                                <div className="text-[10px] text-slate-500 font-mono-num">
                                  Replaced: {String(d.ReplacedAt)}
                                </div>
                              ) : null}
                            </td>
                            <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setViewerDoc({
                                    fileId: fid,
                                    title: docTitle,
                                    subtitle: `${String(d.FileName || fid)} · Uploaded ${String(d.UploadDate || '')}`,
                                    expiryDate: String(d.ExpiryDate || ''),
                                    expiryStatus: expStatus || String(d.ReviewStatus || ''),
                                    daysRemaining: typeof d.Days_To_Expiry === 'number' ? d.Days_To_Expiry : null,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-[#102139] text-white text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#193256]"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#16C5AC]" />
                                <span>View</span>
                              </button>
                              <a
                                href={getSecureFileUrl(fid, 'admin', { download: true })}
                                download={String(d.FileName || `${fid}`)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[#102139] text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </a>
                              {!isReadOnly && !isRep && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplaceDocModal(d);
                                    setReplaceDocFile(null);
                                    setReplaceDocExpiry(String(d.ExpiryDate || ''));
                                    setReplaceDocRemarks('');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 hover:bg-amber-100"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Replace</span>
                                </button>
                              )}
                              {!isReadOnly && !isRep && d.ReviewStatus === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={processingApprovalId === `doc-${d.DocumentID}`}
                                    onClick={async () => {
                                      const lockKey = `doc-${d.DocumentID}`;
                                      if (processingApprovalId) return;
                                      setProcessingApprovalId(lockKey);
                                      try {
                                        const res = await callFledxApi(
                                          'reviewDocument',
                                          { DocumentID: d.DocumentID, ReviewStatus: 'APPROVED', AdminRemarks: 'Verified' },
                                          'admin'
                                        );
                                        notify(res.success, res.message);
                                        await loadAllAdminData();
                                      } finally {
                                        setProcessingApprovalId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    {processingApprovalId === `doc-${d.DocumentID}` ? 'Saving...' : 'Approve'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={processingApprovalId === `doc-${d.DocumentID}`}
                                    onClick={async () => {
                                      const lockKey = `doc-${d.DocumentID}`;
                                      if (processingApprovalId) return;
                                      setProcessingApprovalId(lockKey);
                                      try {
                                        const res = await callFledxApi(
                                          'reviewDocument',
                                          { DocumentID: d.DocumentID, ReviewStatus: 'REJECTED', AdminRemarks: 'Blurry or invalid' },
                                          'admin'
                                        );
                                        notify(res.success, res.message);
                                        await loadAllAdminData();
                                      } finally {
                                        setProcessingApprovalId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArchiveReason('Archived document record');
                                    setArchiveModal({
                                      mode: 'ARCHIVE',
                                      moduleName: 'Documents',
                                      recordIds: [String(d.DocumentID)],
                                      label: `${String(d.DocumentType)} (${String(d.DocumentID)})`,
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Archive</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredDocs.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                            No documents match your current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-3">FILE_NAME &amp; TYPE</th>
                        <th className="py-3 px-3">DRIVE_FILE_ID</th>
                        <th className="py-3 px-3">OIL_CHANGE_RECORD_ID</th>
                        <th className="py-3 px-3">RIDER_ID / BIKE_NUMBER</th>
                        <th className="py-3 px-3">UPLOAD_DATE &amp; BY</th>
                        <th className="py-3 px-3">Drive Sync</th>
                        <th className="py-3 px-3 text-right">FILE_URL / Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRegistry.map((f) => {
                        const fid = String(f.File_ID || f.Drive_File_ID || '');
                        const fileName = String(f.FILE_NAME || f.File_Name || fid);
                        const fileType = String(f.FILE_TYPE || f.File_Type || '-');
                        const realDriveId = String(f.DRIVE_FILE_ID || '').trim();
                        const fileUrl = String(f.FILE_URL || f.Private_URL || '').trim();
                        const uploadDate = String(f.UPLOAD_DATE || f.Uploaded_At || '');
                        const riderCol = String(f.RIDER_ID || f.Related_Rider_ID || '');
                        const bikeNumCol = String(f.BIKE_NUMBER || f.Related_Bike_ID || '');
                        const oilRecCol = String(f.OIL_CHANGE_RECORD_ID || f.Related_Record_ID || '-');
                        const uploadStatus = String(f.Upload_Status || (realDriveId ? 'SYNCED' : 'LOCAL_ONLY'));
                        const uploadError = String(f.Upload_Error || '');
                        return (
                          <tr key={fid} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#102139] max-w-[180px] truncate" title={fileName}>
                                {fileName}
                              </div>
                              <div className="font-mono-num text-[10px] text-slate-500">
                                {fileType} · {fid}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-[11px]">
                              {realDriveId ? (
                                <span className="text-emerald-700 font-semibold">{realDriveId}</span>
                              ) : (
                                <span className="text-amber-700">Pending Drive sync</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num">{oilRecCol}</td>
                            <td className="py-2.5 px-3 font-mono-num">
                              <div>{riderCol || '-'}</div>
                              <div className="text-[11px] text-slate-500">{bikeNumCol || '-'}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-mono-num text-[11px] text-[#102139]">{uploadDate || '-'}</div>
                              <div className="text-[11px] text-slate-400">{String(f.Uploaded_By || '')}</div>
                            </td>
                            <td className="py-2.5 px-3 space-y-1">
                              <StatusBadge status={uploadStatus === 'SYNCED' ? 'VALID' : uploadStatus} size="xs" />
                              {uploadError && (
                                <div className="text-[10px] text-red-600 max-w-[160px] truncate" title={uploadError}>
                                  {uploadError}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setViewerDoc({
                                    fileId: fid,
                                    title: fileName,
                                    subtitle: `${fileType} · Record ${oilRecCol}`,
                                  })
                                }
                                className="font-semibold text-[#0F766E] hover:underline"
                              >
                                Open File
                              </button>
                              {fileUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(fileUrl).catch(() => {});
                                    notify(true, 'Copied protected Sheet FILE_URL to clipboard.');
                                  }}
                                  className="font-semibold text-slate-600 hover:underline"
                                  title={fileUrl}
                                >
                                  Copy URL
                                </button>
                              )}
                              <a
                                href={getSecureFileUrl(fid, 'admin', { download: true })}
                                download={fileName}
                                className="font-semibold text-[#102139] hover:underline"
                              >
                                Download
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredRegistry.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                            No Drive files match your search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

        {/* G. OIL CHANGE */}
        {activeTab === 'oil' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#102139]">Oil Change Approval &amp; Verification</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  3-Stage Workflow: Rider Request &rarr; Admin Stage 1 Approval &rarr; Oil Change Mechanic Service &rarr; Admin Final Verification (updates Last Approved KM).
                </p>
              </div>
              <div className="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-slate-200 max-w-full">
                {[
                  { id: 'PENDING_ADMIN_APPROVAL' as const, label: `Stage 1 Approval (${oilStage1PendingCount})` },
                  { id: 'WORKSHOP_ACTIVE' as const, label: `At Workshop (${oilWorkshopActiveCount})` },
                  { id: 'COMPLETED_PENDING_ADMIN_VERIFICATION' as const, label: `Final Verification (${oilFinalPendingCount})` },
                  { id: 'COMPLETED' as const, label: `Completed (${oilCompletedCount})` },
                  { id: 'REJECTED' as const, label: `Rejected (${oilRejectedCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOilFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      oilFilter === tab.id ? 'bg-[#102139] text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredOil = oilRequests.filter((o) => {
                const st = String(o.Workflow_Status || o.RequestStatus || '');
                if (oilFilter === 'WORKSHOP_ACTIVE') {
                  return [
                    'APPROVED_WAITING_MECHANIC',
                    'MECHANIC_ACCEPTED',
                    'SERVICE_IN_PROGRESS',
                    'RETURNED_FOR_CORRECTION',
                  ].includes(st);
                }
                return st === oilFilter;
              });

              return (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Request ID &amp; Date</th>
                        <th className="py-3 px-4">Rider &amp; Project</th>
                        <th className="py-3 px-4">Bike Details</th>
                        <th className="py-3 px-4">KM Summary</th>
                        <th className="py-3 px-4">Workshop / Service Details</th>
                        <th className="py-3 px-4">Status &amp; Audit</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOil.map((o) => {
                        const reqId = String(o.Request_ID || o.RequestID || '');
                        const wfStatus = String(o.Workflow_Status || o.RequestStatus || '');
                        const lastApproved = Number(o.Last_Approved_Service_KM ?? o.PreviousServiceKM ?? 0);
                        const submittedKm = Number(o.Submitted_Current_KM ?? o.SubmittedKM ?? 0);
                        const kmDiff = Number(o.KM_Difference ?? Math.max(0, submittedKm - lastApproved));
                        const actualKm = Number(o.Actual_Service_KM || 0);
                        const riderName = String(o.RiderFullName || o.Rider_Name || o.Rider_ID || '');
                        const plate = String(o.BikeRegistration || o.Registration_Number || o.Bike_ID || '');
                        const lockKey = `oil-${reqId}`;

                        return (
                          <tr key={reqId} className="align-top">
                            <td className="py-3 px-4">
                              <div className="font-mono-num font-bold text-xs text-[#102139]">{reqId}</div>
                              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                                {String(o.Request_Date || '-')} · {String(o.Request_Time || '-')}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#102139]">{riderName}</div>
                              <div className="text-xs text-slate-500 font-mono-num">
                                {String(o.Rider_ID || o.RiderID || '')}
                                {o.RiderMobile ? ` · ${String(o.RiderMobile)}` : ''}
                              </div>
                              {Boolean(o.RiderProject) && (
                                <div className="text-[11px] text-[#0F766E] font-medium mt-0.5">
                                  {String(o.RiderProject)}
                                  {o.RiderLocation ? ` · ${String(o.RiderLocation)}` : ''}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-mono-num font-bold text-[#102139]">{plate}</div>
                              <div className="text-xs text-slate-600">
                                {[o.BikeBrand, o.BikeModel].filter(Boolean).join(' ') || String(o.Bike_ID || '-')}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono-num">{String(o.Bike_ID || '')}</div>
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs space-y-0.5">
                              <div className="text-slate-500">
                                Last Approved: <strong className="text-[#102139]">{lastApproved.toLocaleString()} KM</strong>
                              </div>
                              <div className="text-slate-600">
                                Submitted: <strong className="text-[#102139]">{submittedKm.toLocaleString()} KM</strong>
                              </div>
                              <div className="text-[#0F766E] font-semibold">
                                Diff: +{kmDiff.toLocaleString()} KM
                              </div>
                              {actualKm > 0 && (
                                <div className="text-emerald-700 font-bold pt-0.5">
                                  Actual Service: {actualKm.toLocaleString()} KM
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs space-y-1">
                              {Boolean(o.Mechanic_ID) ? (
                                <div>
                                  <span className="font-semibold text-[#102139]">
                                    {String(o.MechanicName || o.Mechanic_ID)}
                                  </span>
                                  <span className="text-slate-400 font-mono-num ml-1">({String(o.Mechanic_ID)})</span>
                                </div>
                              ) : (
                                <span className="text-slate-400">Not yet assigned to mechanic</span>
                              )}
                              {Boolean(o.Service_Completion_Date) && (
                                <div className="text-slate-600 font-mono-num">
                                  Service Date: {String(o.Service_Completion_Date)}
                                </div>
                              )}
                              {Boolean(o.Oil_Type) && (
                                <div className="text-[#102139]">
                                  Oil: <strong>{String(o.Oil_Type)}</strong>
                                  {o.Oil_Quantity ? ` (${String(o.Oil_Quantity)})` : ''}
                                </div>
                              )}
                              {Boolean(o.Service_Remarks) && (
                                <div className="text-slate-500 max-w-xs break-words">
                                  Remarks: {String(o.Service_Remarks)}
                                </div>
                              )}
                              {(Number(o.Grand_Total_AED || 0) > 0 || Number(o.Parts_Total_AED || 0) > 0) && (
                                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono-num text-[11px] space-y-0.5">
                                  <div className="text-slate-600">
                                    Parts: {Number(o.Parts_Total_AED || 0).toFixed(2)} · Labour:{' '}
                                    {Number(o.Labour_Charge_AED || 0).toFixed(2)} AED
                                  </div>
                                  <div className="font-bold text-[#0F766E]">
                                    Total Invoice: {Number(o.Grand_Total_AED || 0).toFixed(2)} AED
                                  </div>
                                </div>
                              )}
                              {(() => {
                                const atts = Array.isArray(o.AttachedFiles)
                                  ? (o.AttachedFiles as Array<Record<string, unknown>>)
                                  : o.Invoice_Drive_File_ID
                                  ? [
                                      {
                                        File_ID: String(o.Invoice_Drive_File_ID),
                                        FILE_NAME: String(o.FILE_NAME || 'Receipt / Invoice'),
                                        FILE_TYPE: String(o.FILE_TYPE || 'OIL_INVOICE'),
                                        DRIVE_FILE_ID: String(o.DRIVE_FILE_ID || ''),
                                      },
                                    ]
                                  : [];
                                return (
                                  <div className="space-y-1.5 pt-1">
                                    {atts.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {atts.map((att, idx) => {
                                          const fid = String(att.File_ID || '');
                                          const fname = String(att.FILE_NAME || att.File_Name || `File #${idx + 1}`);
                                          const driveId = String(att.DRIVE_FILE_ID || att.Drive_File_ID || '');
                                          return (
                                            <button
                                              key={fid || idx}
                                              type="button"
                                              onClick={() =>
                                                setViewerDoc({
                                                  fileId: fid,
                                                  title: fname,
                                                  subtitle: `${reqId} · ${plate}${driveId ? ` · Drive ${driveId.slice(0, 10)}` : ''}`,
                                                })
                                              }
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 border border-teal-200 text-xs font-semibold text-[#0F766E] hover:bg-teal-100"
                                            >
                                              <Eye className="w-3.5 h-3.5 shrink-0" />
                                              <span className="max-w-[140px] truncate">{fname}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                    {!isReadOnly && (
                                      <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-[11px] font-semibold text-[#102139] cursor-pointer hover:bg-slate-100">
                                        <Paperclip className="w-3 h-3 text-[#16C5AC]" />
                                        <span>
                                          {uploadingOilFilesId === reqId ? 'Uploading...' : '+ Attach Photo/PDF'}
                                        </span>
                                        <input
                                          type="file"
                                          multiple
                                          accept="image/*,application/pdf"
                                          disabled={uploadingOilFilesId === reqId}
                                          className="hidden"
                                          onChange={async (e) => {
                                            const files = Array.from(e.target.files || []);
                                            e.target.value = '';
                                            if (files.length === 0) return;
                                            setUploadingOilFilesId(reqId);
                                            try {
                                              const encoded = await Promise.all(
                                                files.map(async (file) => {
                                                  const enc = await fileToBase64(file);
                                                  return {
                                                    Base64Data: enc.base64,
                                                    MimeType: enc.mimeType,
                                                    FileName: enc.fileName,
                                                    FileType: 'OIL_ATTACHMENT',
                                                  };
                                                })
                                              );
                                              const res = await callFledxApi(
                                                'attachOilChangeFiles',
                                                { Request_ID: reqId, Files: encoded },
                                                'admin'
                                              );
                                              notify(res.success, res.message);
                                              if (res.success) await loadAllAdminData();
                                            } finally {
                                              setUploadingOilFilesId(null);
                                            }
                                          }}
                                        />
                                      </label>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-4 text-xs space-y-1">
                              <StatusText value={wfStatus} />
                              {Boolean(o.Admin_ID) && (
                                <div className="text-[11px] text-slate-500">
                                  Stage 1: {String(o.Admin_ID)}
                                  {o.Admin_Approval_Date ? ` · ${String(o.Admin_Approval_Date)}` : ''}
                                </div>
                              )}
                              {Boolean(o.Rejection_Reason) && (
                                <div className="text-[11px] text-red-700 font-medium max-w-xs break-words">
                                  Rejected: {String(o.Rejection_Reason)}
                                </div>
                              )}
                              {Boolean(o.Final_Admin_ID) && (
                                <div className="text-[11px] text-slate-500">
                                  Final Review: {String(o.Final_Admin_ID)}
                                  {o.Final_Approval_Date ? ` · ${String(o.Final_Approval_Date)}` : ''}
                                </div>
                              )}
                              {Boolean(o.Final_Rejection_Reason) && (
                                <div className="text-[11px] text-red-700 font-medium max-w-xs break-words">
                                  Correction Note: {String(o.Final_Rejection_Reason)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {!isReadOnly && wfStatus === 'PENDING_ADMIN_APPROVAL' && (
                                <div className="inline-flex flex-col items-end gap-2">
                                  <select
                                    aria-label={`Select Oil Mechanic for ${reqId}`}
                                    value={oilMechanicAssignments[reqId] ?? ''}
                                    onChange={(e) =>
                                      setOilMechanicAssignments((prev) => ({ ...prev, [reqId]: e.target.value }))
                                    }
                                    className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs text-[#102139] max-w-[200px]"
                                  >
                                    <option value="">-- Assign Mechanic (Optional) --</option>
                                    {activeOilMechanics.map((m) => (
                                      <option key={String(m.MechanicID)} value={String(m.MechanicID)}>
                                        {String(m.FullName)} ({String(m.MechanicID)})
                                      </option>
                                    ))}
                                  </select>
                                  <div className="inline-flex flex-wrap justify-end gap-2">
                                    <button
                                      type="button"
                                      disabled={processingApprovalId === lockKey}
                                      onClick={async () => {
                                        if (processingApprovalId) return;
                                        setProcessingApprovalId(lockKey);
                                        try {
                                          const selectedMech = oilMechanicAssignments[reqId] || '';
                                          const res = await callFledxApi(
                                            'adminReviewOilRequest',
                                            {
                                              Request_ID: reqId,
                                              Decision: 'ACCEPT',
                                              ...(selectedMech ? { Mechanic_ID: selectedMech } : {}),
                                            },
                                            'admin'
                                          );
                                          notify(res.success, res.message);
                                          await loadAllAdminData();
                                        } finally {
                                          setProcessingApprovalId(null);
                                        }
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                                    >
                                      {processingApprovalId === lockKey ? 'Accepting...' : 'ACCEPT'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={processingApprovalId === lockKey}
                                      onClick={() => {
                                        setOilRejectReason('');
                                        setOilRejectModal({
                                          stage: 'STAGE1',
                                          Request_ID: reqId,
                                          RiderLabel: `${riderName} (${String(o.Rider_ID || '')})`,
                                          BikeLabel: plate,
                                        });
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
                                    >
                                      REJECT
                                    </button>
                                  </div>
                                </div>
                              )}

                              {!isReadOnly && wfStatus === 'COMPLETED_PENDING_ADMIN_VERIFICATION' && (
                                <div className="inline-flex flex-wrap justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setAdminInvoiceModal(o)}
                                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[#102139] text-xs font-semibold hover:bg-slate-50"
                                  >
                                    Preview Invoice
                                  </button>
                                  <button
                                    type="button"
                                    disabled={processingApprovalId === lockKey}
                                    onClick={async () => {
                                      if (processingApprovalId) return;
                                      setProcessingApprovalId(lockKey);
                                      try {
                                        const res = await callFledxApi<{ oilRow?: Record<string, unknown> }>(
                                          'adminVerifyOilCompletion',
                                          { Request_ID: reqId, Decision: 'APPROVE' },
                                          'admin'
                                        );
                                        notify(res.success, res.message);
                                        if (res.success && res.data?.oilRow) {
                                          setAdminInvoiceModal(res.data.oilRow);
                                        }
                                        await loadAllAdminData();
                                      } finally {
                                        setProcessingApprovalId(null);
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    {processingApprovalId === lockKey ? 'Verifying...' : 'Approve Completion'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={processingApprovalId === lockKey}
                                    onClick={() => {
                                      setOilRejectReason('');
                                      setOilRejectModal({
                                        stage: 'FINAL',
                                        Request_ID: reqId,
                                        RiderLabel: `${riderName} (${String(o.Rider_ID || '')})`,
                                        BikeLabel: plate,
                                      });
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    Reject Completion
                                  </button>
                                </div>
                              )}

                              {wfStatus === 'COMPLETED' && (
                                <button
                                  type="button"
                                  onClick={() => setAdminInvoiceModal(o)}
                                  className="px-3 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256]"
                                >
                                  View Itemized Invoice
                                </button>
                              )}

                              {['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'RETURNED_FOR_CORRECTION'].includes(
                                wfStatus
                              ) && !isReadOnly && (
                                <div className="inline-flex flex-col items-end gap-1.5">
                                  <div className="inline-flex items-center gap-1.5">
                                    <select
                                      aria-label={`Assign Oil Mechanic for ${reqId}`}
                                      value={oilMechanicAssignments[reqId] ?? String(o.Mechanic_ID || '')}
                                      onChange={(e) =>
                                        setOilMechanicAssignments((prev) => ({ ...prev, [reqId]: e.target.value }))
                                      }
                                      className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs text-[#102139] max-w-[180px]"
                                    >
                                      <option value="">-- Select Oil Mechanic --</option>
                                      {activeOilMechanics.map((m) => (
                                        <option key={String(m.MechanicID)} value={String(m.MechanicID)}>
                                          {String(m.FullName)} ({String(m.MechanicID)})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={
                                        processingApprovalId === lockKey ||
                                        !(oilMechanicAssignments[reqId] ?? String(o.Mechanic_ID || ''))
                                      }
                                      onClick={() =>
                                        handleAssignOilMechanic(
                                          reqId,
                                          oilMechanicAssignments[reqId] ?? String(o.Mechanic_ID || '')
                                        )
                                      }
                                      className="px-2.5 h-8 rounded-lg bg-[#102139] hover:bg-[#193256] text-white text-xs font-semibold disabled:opacity-50"
                                    >
                                      {processingApprovalId === lockKey
                                        ? 'Saving...'
                                        : Boolean(o.Mechanic_ID)
                                        ? 'Reassign'
                                        : 'Assign'}
                                    </button>
                                  </div>
                                  {activeOilMechanics.length === 0 && (
                                    <span className="text-[11px] text-amber-700">
                                      Create an active OIL_CHANGE_MECHANIC in Mechanics tab
                                    </span>
                                  )}
                                </div>
                              )}

                              {(wfStatus === 'SERVICE_IN_PROGRESS' ||
                                (['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'RETURNED_FOR_CORRECTION'].includes(
                                  wfStatus
                                ) &&
                                  isReadOnly)) && (
                                <span className="text-[11px] font-semibold text-slate-400">
                                  With Oil Mechanic
                                </span>
                              )}

                              {wfStatus === 'REJECTED' && (
                                <span className="text-[11px] font-semibold text-red-600">
                                  Closed (Rejected)
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredOil.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                            No oil change requests in this stage.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {/* Dedicated Google Sheet Tab: Oil_Baseline_KM (Manual Old KM Entries) */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#102139]">
                    Manual Old KM Tab (<span className="font-mono-num text-[#16C5AC]">Oil_Baseline_KM</span>)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Add Old KM by Bike Number &amp; Date. System matches Bike Plate Number and automatically picks the latest Date&apos;s Old KM. Synced as the 18th Google Sheet tab.
                  </p>
                </div>
              </div>

              {!isReadOnly && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await callFledxApi(
                      'addOilBaseline',
                      {
                        BikeID: baselineForm.BikeID,
                        RegistrationNumber: baselineForm.RegistrationNumber,
                        OldKM: Number(baselineForm.OldKM),
                        ServiceDate: baselineForm.ServiceDate,
                        Notes: baselineForm.Notes,
                      },
                      'admin'
                    );
                    notify(res.success, res.message);
                    if (res.success) {
                      setBaselineForm((prev) => ({ ...prev, OldKM: '', Notes: '' }));
                      loadAllAdminData();
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200"
                >
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500">Select Bike (auto-fills Plate)</label>
                    <select
                      value={baselineForm.BikeID}
                      onChange={(e) => {
                        const b = bikes.find((bk) => String(bk.BikeID) === e.target.value);
                        setBaselineForm((prev) => ({
                          ...prev,
                          BikeID: e.target.value,
                          RegistrationNumber: b ? String(b.RegistrationNumber) : prev.RegistrationNumber,
                        }));
                      }}
                      className="mt-1 w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="">-- Choose Bike or type Plate --</option>
                      {bikes.map((b) => (
                        <option key={String(b.BikeID)} value={String(b.BikeID)}>
                          {String(b.RegistrationNumber)} · {String(b.BikeBrand)} ({String(b.BikeID)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">Bike Number (Plate) *</label>
                    <input
                      type="text"
                      required
                      placeholder="AD 12345"
                      value={baselineForm.RegistrationNumber}
                      onChange={(e) => setBaselineForm((prev) => ({ ...prev, RegistrationNumber: e.target.value.toUpperCase() }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">Old KM *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      placeholder="20000"
                      value={baselineForm.OldKM}
                      onChange={(e) => setBaselineForm((prev) => ({ ...prev, OldKM: e.target.value }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">Last Oil Date *</label>
                    <input
                      type="date"
                      required
                      value={baselineForm.ServiceDate}
                      onChange={(e) => setBaselineForm((prev) => ({ ...prev, ServiceDate: e.target.value }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      type="submit"
                      className="w-full h-9 rounded-lg bg-[#102139] text-white text-xs font-bold hover:bg-[#193256]"
                    >
                      + Add Old KM
                    </button>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-6">
                    <input
                      type="text"
                      placeholder="Optional Notes (e.g. Manual entry from workshop bill)"
                      value={baselineForm.Notes}
                      onChange={(e) => setBaselineForm((prev) => ({ ...prev, Notes: e.target.value }))}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                  </div>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Service Date</th>
                      <th className="py-2.5 px-3">Bike Number</th>
                      <th className="py-2.5 px-3">Bike ID</th>
                      <th className="py-2.5 px-3">Old KM</th>
                      <th className="py-2.5 px-3">Notes</th>
                      <th className="py-2.5 px-3">Added By</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {oilBaselines.map((b) => (
                      <tr key={String(b.BaselineID)}>
                        <td className="py-2.5 px-3 font-mono-num font-semibold text-[#102139]">{String(b.ServiceDate)}</td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-[#16C5AC]">{String(b.RegistrationNumber)}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">{String(b.BikeID || '-')}</td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-[#102139]">{Number(b.OldKM || 0).toLocaleString()} KM</td>
                        <td className="py-2.5 px-3 text-slate-600">{String(b.Notes || '-')}</td>
                        <td className="py-2.5 px-3 text-slate-500">{String(b.AddedBy || '-')}</td>
                        <td className="py-2.5 px-3 text-right">
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await callFledxApi('deleteOilBaseline', { BaselineID: b.BaselineID }, 'admin');
                                notify(res.success, res.message);
                                loadAllAdminData();
                              }}
                              className="inline-flex items-center gap-1 text-red-600 hover:underline font-semibold"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {oilBaselines.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          No manual Old KM entries yet. Add a bike&apos;s last oil service KM above.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* G2. OFFICIAL PARTS CATALOGUE & PRICE HISTORY */}
        {activeTab === 'parts_catalogue' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#102139]">
                  Official Parts Catalogue &amp; Pricing (AED)
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Admin-controlled master parts pricing. Mechanics and Riders cannot edit prices; historical invoices preserve locked price snapshots.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportModuleRows('Oil_Change_Parts', partsCatalogue, 'XLSX')}
                  className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportModuleRows('Oil_Change_Parts', partsCatalogue, 'CSV')}
                  className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  <span>CSV</span>
                </button>
                {!isReadOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => setBulkImportModule({ name: 'Oil_Change_Parts', label: 'Parts Catalogue' })}
                      className="px-3.5 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-4 h-4 text-[#16C5AC]" />
                      <span>Bulk Import</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPartModal({
                          Part_ID: '',
                          Part_Name: '',
                          Part_Code: '',
                          Category: 'Engine Oil & Filters',
                          Bike_Brand: partBrandFilter !== 'ALL' ? partBrandFilter : 'All Bikes',
                          Description: '',
                          Unit_Price_AED: '',
                          Active_Status: 'ACTIVE',
                          Reason: 'Initial official catalogue entry',
                        })
                      }
                      className="px-4 h-10 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Official Part</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={partSearch}
                  onChange={(e) => setPartSearch(e.target.value)}
                  placeholder="Search part ID, code, name, brand, or description..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <select
                value={partBrandFilter}
                onChange={(e) => setPartBrandFilter(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
              >
                <option value="ALL">All Bike Brands ({partsCatalogue.length})</option>
                {Array.from(
                  new Map(
                    [
                      'All Bikes',
                      ...dropdowns.bikeBrands,
                      ...partsCatalogue.map((p) => getPartBikeBrand(p)),
                    ]
                      .filter(Boolean)
                      .map((b) => [normalizeBikeBrandKey(b), formatCanonicalBikeBrand(b)])
                  ).values()
                ).map((brand) => (
                  <option key={brand} value={brand}>
                    {brand} (
                    {
                      partsCatalogue.filter(
                        (p) => normalizeBikeBrandKey(getPartBikeBrand(p)) === normalizeBikeBrandKey(brand)
                      ).length
                    }
                    )
                  </option>
                ))}
              </select>
              <select
                value={partCategoryFilter}
                onChange={(e) => setPartCategoryFilter(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
              >
                <option value="ALL">All Categories ({partsCatalogue.length})</option>
                {Array.from(new Set(partsCatalogue.map((p) => String(p.Category || 'General')))).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Part ID / Code</th>
                    <th className="py-3 px-4">Official Part Name</th>
                    <th className="py-3 px-4">Bike Brand</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Official Price</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Updated</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {partsCatalogue
                    .filter((p) => {
                      if (
                        partBrandFilter !== 'ALL' &&
                        normalizeBikeBrandKey(getPartBikeBrand(p)) !== normalizeBikeBrandKey(partBrandFilter)
                      ) {
                        return false;
                      }
                      if (partCategoryFilter !== 'ALL' && String(p.Category || 'General') !== partCategoryFilter) {
                        return false;
                      }
                      const q = partSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${p.Part_ID} ${p.Part_Code} ${p.Part_Name} ${getPartBikeBrand(p)} ${p.Category} ${p.Description}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .map((p) => {
                      const pid = String(p.Part_ID || '');
                      const partBrand = getPartBikeBrand(p);
                      const isActive = String(p.Active_Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
                      return (
                        <tr key={pid} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono-num text-xs">
                            <div className="font-bold text-[#102139]">{pid}</div>
                            {Boolean(p.Part_Code) && <div className="text-slate-500">{String(p.Part_Code)}</div>}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#102139]">{String(p.Part_Name || '')}</div>
                            {Boolean(p.Description) && (
                              <div className="text-xs text-slate-500 max-w-xs truncate">{String(p.Description)}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span
                              className={`inline-block px-2 py-0.5 rounded font-semibold ${
                                normalizeBikeBrandKey(partBrand) === 'ALL_BIKES'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-[#16C5AC]/15 text-[#0F766E]'
                              }`}
                            >
                              {partBrand}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-700">{String(p.Category || 'General')}</td>
                          <td className="py-3 px-4 font-mono-num font-bold text-[#0F766E]">
                            {Number(p.Unit_Price_AED || 0).toFixed(2)} AED
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={isActive ? 'ACTIVE' : 'INACTIVE'} />
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            <div>{String(p.Updated_By || p.Created_By || '-')}</div>
                            <div className="font-mono-num text-[11px]">{String(p.Updated_At || p.Created_At || '-')}</div>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {!isReadOnly && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingPartModal({
                                      Part_ID: pid,
                                      Part_Name: String(p.Part_Name || ''),
                                      Part_Code: String(p.Part_Code || ''),
                                      Category: String(p.Category || 'General'),
                                      Bike_Brand: partBrand,
                                      Description: String(p.Description || ''),
                                      Unit_Price_AED: String(p.Unit_Price_AED ?? ''),
                                      Active_Status: isActive ? 'ACTIVE' : 'INACTIVE',
                                      Reason: '',
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256]"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={processingApprovalId === `part-toggle-${pid}`}
                                  onClick={async () => {
                                    const lockKey = `part-toggle-${pid}`;
                                    if (processingApprovalId) return;
                                    setProcessingApprovalId(lockKey);
                                    try {
                                      const res = await callFledxApi('adminTogglePartStatus', { Part_ID: pid }, 'admin');
                                      notify(res.success, res.message);
                                      if (res.success) await loadAllAdminData();
                                    } finally {
                                      setProcessingApprovalId(null);
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold disabled:opacity-50 ${
                                    isActive
                                      ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                      : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                  }`}
                                >
                                  {isActive ? 'Deactivate' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArchiveReason('Archived spare part from catalogue');
                                    setArchiveModal({
                                      mode: 'ARCHIVE',
                                      moduleName: 'Oil_Change_Parts',
                                      recordIds: [pid],
                                      label: `${String(p.Part_Name || pid)} (${pid})`,
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Archive</span>
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  {partsCatalogue.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-slate-400">
                        No parts in catalogue yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display font-bold text-sm text-[#102139]">
                  Parts Price Change Audit History ({partsPriceHistory.length})
                </h2>
                <span className="text-[11px] text-slate-500">Tab: Parts_Price_History</span>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">History ID</th>
                    <th className="py-2.5 px-4">Part</th>
                    <th className="py-2.5 px-4">Previous AED</th>
                    <th className="py-2.5 px-4">New AED</th>
                    <th className="py-2.5 px-4">Reason</th>
                    <th className="py-2.5 px-4">Changed By / Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {partsPriceHistory.slice(0, 40).map((h) => (
                    <tr key={String(h.History_ID)}>
                      <td className="py-2.5 px-4 font-mono-num">{String(h.History_ID)}</td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-[#102139]">{String(h.Part_Name || '')}</span>
                        <span className="block font-mono-num text-[11px] text-slate-500">{String(h.Part_ID || '')}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-600">
                        {Number(h.Previous_Price_AED || 0).toFixed(2)} AED
                      </td>
                      <td className="py-2.5 px-4 font-mono-num font-bold text-[#0F766E]">
                        {Number(h.New_Price_AED || 0).toFixed(2)} AED
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{String(h.Reason || '-')}</td>
                      <td className="py-2.5 px-4 text-slate-500">
                        <div>{String(h.Changed_By || '-')}</div>
                        <div className="font-mono-num text-[11px]">{String(h.Changed_At || '-')}</div>
                      </td>
                    </tr>
                  ))}
                  {partsPriceHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No price changes logged yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* G3. PARTS & REPAIR APPROVALS */}
        {activeTab === 'parts_requests' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#102139]">
                Parts &amp; Repair Approvals
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Approve or reject Rider part requests, new part proposals (sets official AED price), Mechanic unlisted part requests, and Bike repair requests.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPartsReqSubTab('rider_parts')}
                className={`px-4 h-10 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  partsReqSubTab === 'rider_parts'
                    ? 'bg-[#102139] text-white'
                    : 'bg-white border border-slate-200 text-[#102139]'
                }`}
              >
                <span>Rider Part Requests</span>
                <span className="font-mono-num px-1.5 py-0.5 rounded bg-black/15 text-[11px]">
                  {riderPartRequests.filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPartsReqSubTab('other_parts')}
                className={`px-4 h-10 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  partsReqSubTab === 'other_parts'
                    ? 'bg-[#102139] text-white'
                    : 'bg-white border border-slate-200 text-[#102139]'
                }`}
              >
                <span>Mechanic Unlisted Parts</span>
                <span className="font-mono-num px-1.5 py-0.5 rounded bg-black/15 text-[11px]">
                  {otherPartRequests.filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPartsReqSubTab('repairs')}
                className={`px-4 h-10 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  partsReqSubTab === 'repairs'
                    ? 'bg-[#102139] text-white'
                    : 'bg-white border border-slate-200 text-[#102139]'
                }`}
              >
                <span>General Repair Requests</span>
                <span className="font-mono-num px-1.5 py-0.5 rounded bg-black/15 text-[11px]">
                  {repairRequests.filter((r) => String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL').length}
                </span>
              </button>
            </div>

            {partsReqSubTab === 'rider_parts' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Req ID / Date</th>
                      <th className="py-3 px-4">Rider &amp; Bike</th>
                      <th className="py-3 px-4">Type / Part</th>
                      <th className="py-3 px-4">Description / Photo</th>
                      <th className="py-3 px-4">Status / Price</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {riderPartRequests.map((r) => {
                      const id = String(r.Part_Req_ID || '');
                      const status = String(r.Workflow_Status || '');
                      return (
                        <tr key={id}>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-mono-num font-bold text-[#102139]">{id}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">{String(r.Created_At || '')}</div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-semibold text-[#102139]">{String(r.Rider_Name || '')}</div>
                            <div className="font-mono-num text-slate-500">
                              {String(r.Rider_ID || '')} · {String(r.Registration_Number || r.Bike_ID || '')}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 font-mono-num text-[10px] font-bold text-[#102139] mb-1">
                              {String(r.Request_Type || '')}
                            </span>
                            <div className="font-semibold text-[#102139]">{String(r.Proposed_Part_Name || '')}</div>
                            <div className="text-slate-500">{String(r.Proposed_Category || '')}</div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                            <p>{String(r.Problem_Description || '')}</p>
                            {Boolean(r.Photo_File_ID) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setViewerDoc({
                                    fileId: String(r.Photo_File_ID),
                                    title: `Part Request Photo · ${String(r.Part_Req_ID || '')}`,
                                    subtitle: `${String(r.Rider_Name || '')} (${String(r.Rider_ID || '')})`,
                                  })
                                }
                                className="mt-1 inline-flex items-center gap-1 text-[#0F766E] font-semibold hover:underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> View Private Photo
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <StatusText value={status} />
                            {r.Approved_Official_Price_AED !== '' && r.Approved_Official_Price_AED !== undefined && (
                              <div className="font-mono-num font-bold text-[#0F766E] mt-0.5">
                                {Number(r.Approved_Official_Price_AED).toFixed(2)} AED
                              </div>
                            )}
                            {Boolean(r.Rejection_Reason) && (
                              <div className="text-red-600 text-[11px] mt-0.5">{String(r.Rejection_Reason)}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {!isReadOnly && status === 'PENDING_ADMIN_APPROVAL' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRiderPartReviewForm({
                                      Official_Part_Name: String(r.Proposed_Part_Name || ''),
                                      Official_Category: String(r.Proposed_Category || 'General'),
                                      Bike_Brand: String(r.Bike_Brand || r.BikeBrand || 'All Bikes'),
                                      Part_Code: '',
                                      Official_Price_AED: '',
                                      Description: String(r.Problem_Description || ''),
                                      Rejection_Reason: '',
                                    });
                                    setRiderPartReviewModal({ mode: 'APPROVE', row: r });
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRiderPartReviewForm({
                                      Official_Part_Name: String(r.Proposed_Part_Name || ''),
                                      Official_Category: String(r.Proposed_Category || 'General'),
                                      Bike_Brand: String(r.Bike_Brand || r.BikeBrand || 'All Bikes'),
                                      Part_Code: '',
                                      Official_Price_AED: '',
                                      Description: '',
                                      Rejection_Reason: '',
                                    });
                                    setRiderPartReviewModal({ mode: 'REJECT', row: r });
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {riderPartRequests.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                          No rider part requests found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {partsReqSubTab === 'other_parts' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Req ID / Oil Job</th>
                      <th className="py-3 px-4">Mechanic</th>
                      <th className="py-3 px-4">Unlisted Part &amp; Qty</th>
                      <th className="py-3 px-4">Justification / Proposed AED</th>
                      <th className="py-3 px-4">Status / Approved AED</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {otherPartRequests.map((r) => {
                      const id = String(r.Other_Part_Req_ID || '');
                      const status = String(r.Workflow_Status || '');
                      return (
                        <tr key={id}>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-mono-num font-bold text-[#102139]">{id}</div>
                            <div className="font-mono-num text-[#0F766E]">Job: {String(r.Request_ID || '')}</div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-semibold text-[#102139]">{String(r.Mechanic_Name || '')}</div>
                            <div className="font-mono-num text-slate-500">{String(r.Mechanic_ID || '')}</div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-semibold text-[#102139]">{String(r.Proposed_Part_Name || '')}</div>
                            <div className="text-slate-500">
                              {String(r.Category || 'General')} · Qty: {String(r.Quantity || 1)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                            <p>{String(r.Justification || '')}</p>
                            {r.Proposed_Price_AED !== '' && r.Proposed_Price_AED !== undefined && (
                              <div className="font-mono-num text-[11px] text-slate-500 mt-0.5">
                                Proposed: {Number(r.Proposed_Price_AED).toFixed(2)} AED
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <StatusText value={status} />
                            {r.Approved_Price_AED !== '' && r.Approved_Price_AED !== undefined && (
                              <div className="font-mono-num font-bold text-[#0F766E] mt-0.5">
                                {Number(r.Approved_Price_AED).toFixed(2)} AED
                              </div>
                            )}
                            {Boolean(r.Rejection_Reason) && (
                              <div className="text-red-600 text-[11px] mt-0.5">{String(r.Rejection_Reason)}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {!isReadOnly && status === 'PENDING_ADMIN_APPROVAL' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOtherPartReviewForm({
                                      Official_Part_Name: String(r.Proposed_Part_Name || ''),
                                      Official_Category: String(r.Category || 'General'),
                                      Bike_Brand: String(r.Bike_Brand || r.BikeBrand || 'All Bikes'),
                                      Part_Code: '',
                                      Approved_Price_AED:
                                        r.Proposed_Price_AED !== '' && r.Proposed_Price_AED !== undefined
                                          ? String(r.Proposed_Price_AED)
                                          : '',
                                      AddToCatalogue: true,
                                      Rejection_Reason: '',
                                    });
                                    setOtherPartReviewModal({ mode: 'APPROVE', row: r });
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                                >
                                  Approve &amp; Price
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOtherPartReviewForm({
                                      Official_Part_Name: String(r.Proposed_Part_Name || ''),
                                      Official_Category: String(r.Category || 'General'),
                                      Bike_Brand: String(r.Bike_Brand || r.BikeBrand || 'All Bikes'),
                                      Part_Code: '',
                                      Approved_Price_AED: '',
                                      AddToCatalogue: false,
                                      Rejection_Reason: '',
                                    });
                                    setOtherPartReviewModal({ mode: 'REJECT', row: r });
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {otherPartRequests.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                          No mechanic unlisted part requests found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {partsReqSubTab === 'repairs' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Repair ID / Date</th>
                      <th className="py-3 px-4">Rider &amp; Bike</th>
                      <th className="py-3 px-4">Category &amp; Issue</th>
                      <th className="py-3 px-4">Photo / Linked Part</th>
                      <th className="py-3 px-4">Status &amp; Mechanic</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {repairRequests.map((r) => {
                      const id = String(r.Repair_Req_ID || '');
                      return (
                        <tr key={id}>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-mono-num font-bold text-[#102139]">{id}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">{String(r.Created_At || '')}</div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-semibold text-[#102139]">{String(r.Rider_Name || '')}</div>
                            <div className="font-mono-num text-slate-500">
                              {String(r.Rider_ID || '')} · {String(r.Registration_Number || r.Bike_ID || '')}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs max-w-xs">
                            <div className="font-semibold text-[#102139]">{String(r.Issue_Summary || '')}</div>
                            <div className="text-slate-500">{String(r.Category || 'General')}</div>
                            <p className="text-slate-600 mt-0.5">{String(r.Description || '')}</p>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {Boolean(r.Part_Req_ID) && (
                              <div className="font-mono-num text-[#102139]">Part Req: {String(r.Part_Req_ID)}</div>
                            )}
                            {Boolean(r.Photo_File_ID) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setViewerDoc({
                                    fileId: String(r.Photo_File_ID),
                                    title: `Repair Request Photo · ${String(r.Repair_Req_ID || '')}`,
                                    subtitle: `${String(r.Rider_Name || '')} (${String(r.Rider_ID || '')})`,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[#0F766E] font-semibold hover:underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> View Private Photo
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <StatusText value={String(r.Workflow_Status || '')} />
                            {Boolean(r.Assigned_Mechanic_ID) && (
                              <div className="font-mono-num text-slate-600 mt-0.5">
                                Mech: {String(r.Assigned_Mechanic_ID)}
                              </div>
                            )}
                            {Boolean(r.Admin_Notes) && (
                              <div className="text-slate-500 text-[11px] mt-0.5">{String(r.Admin_Notes)}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRepairReviewForm({
                                    Workflow_Status:
                                      String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL'
                                        ? 'APPROVED'
                                        : String(r.Workflow_Status || 'APPROVED'),
                                    Assigned_Mechanic_ID: String(r.Assigned_Mechanic_ID || ''),
                                    Admin_Notes: String(r.Admin_Notes || ''),
                                  });
                                  setRepairReviewModal(r);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256]"
                              >
                                Update / Assign
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {repairRequests.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                          No repair requests found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* H. REQUESTS */}
        {activeTab === 'requests' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#102139]">Rider Requests</h1>
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Rider</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((r) => (
                    <tr key={String(r.RequestID)}>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(r.RequestID)}</td>
                      <td className="py-3 px-4 font-mono-num">{String(r.RiderID)}</td>
                      <td className="py-3 px-4 font-semibold">{String(r.RequestType)}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{String(r.Description)}</td>
                      <td className="py-3 px-4"><StatusText value={String(r.Status)} /></td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {!isReadOnly && r.Status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              disabled={processingApprovalId === `req-${r.RequestID}`}
                              onClick={async () => {
                                const lockKey = `req-${r.RequestID}`;
                                if (processingApprovalId) return;
                                setProcessingApprovalId(lockKey);
                                try {
                                  const res = await callFledxApi(
                                    'reviewRequest',
                                    { RequestID: r.RequestID, Status: 'APPROVED', AdminRemarks: 'Handled by Admin' },
                                    'admin'
                                  );
                                  notify(res.success, res.message);
                                  await loadAllAdminData();
                                } finally {
                                  setProcessingApprovalId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                              {processingApprovalId === `req-${r.RequestID}` ? 'Saving...' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={processingApprovalId === `req-${r.RequestID}`}
                              onClick={async () => {
                                const lockKey = `req-${r.RequestID}`;
                                if (processingApprovalId) return;
                                setProcessingApprovalId(lockKey);
                                try {
                                  const res = await callFledxApi(
                                    'reviewRequest',
                                    { RequestID: r.RequestID, Status: 'REJECTED', AdminRemarks: 'Declined' },
                                    'admin'
                                  );
                                  notify(res.success, res.message);
                                  await loadAllAdminData();
                                } finally {
                                  setProcessingApprovalId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* I. LIVE CHAT MANAGEMENT */}
        {activeTab === 'chat' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[640px]">
            <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden h-64 lg:h-auto">
              <div className="p-3 border-b border-slate-200">
                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search Rider ID or Name..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {conversations
                  .filter((c) => {
                    const q = chatSearch.trim().toLowerCase();
                    return !q || String(c.RiderID).toLowerCase().includes(q) || String(c.RiderName).toLowerCase().includes(q);
                  })
                  .map((c) => (
                    <button
                      key={String(c.RiderID)}
                      type="button"
                      onClick={async () => {
                        setSelectedChatRiderId(String(c.RiderID));
                        if (!isReadOnly) {
                          await callFledxApi('markAdminConversationRead', { RiderID: c.RiderID }, 'admin');
                          loadAllAdminData();
                        }
                      }}
                      className={`w-full p-3.5 sm:p-4 text-left hover:bg-slate-50 flex items-center justify-between gap-2 ${
                        selectedChatRiderId === c.RiderID ? 'bg-slate-100' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#102139] truncate">{String(c.RiderName)}</div>
                        <div className="font-mono-num text-xs text-slate-500 truncate">{String(c.RiderID)}</div>
                      </div>
                      {Number(c.unreadCount || 0) > 0 && (
                        <span className="font-mono-num text-xs font-bold text-[#16C5AC] shrink-0">
                          {String(c.unreadCount)} new
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            </div>

            <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden h-[460px] lg:h-auto">
              {!selectedConversation ? (
                <div className="flex-1 flex items-center justify-center p-4 text-center text-sm text-slate-500">
                  Select a rider conversation to view messages.
                </div>
              ) : (
                <>
                  <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-bold text-sm text-[#102139] truncate">
                    {String(selectedConversation.RiderName)} ({String(selectedConversation.RiderID)})
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-[#F5F7FA]">
                    {((selectedConversation.messages || []) as Array<Record<string, unknown>>).map((m) => {
                      const isAdmin = m.SenderType === 'ADMIN';
                      const hasLoc =
                        m.MessageType === 'LOCATION' ||
                        (m.Latitude !== null && m.Latitude !== undefined && m.Latitude !== '' && m.Longitude !== null && m.Longitude !== undefined && m.Longitude !== '');
                      const lat = Number(m.Latitude);
                      const lng = Number(m.Longitude);
                      const mapsUrl =
                        String(m.GoogleMapsUrl || '') ||
                        (Number.isFinite(lat) && Number.isFinite(lng) ? `https://www.google.com/maps?q=${lat},${lng}` : '');
                      return (
                        <div key={String(m.MessageID)} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm space-y-2 break-words ${
                              isAdmin ? 'bg-[#102139] text-white' : 'bg-white border border-slate-200 text-[#102139]'
                            }`}
                          >
                            {Boolean(m.AttachmentFileID) && (
                              <img
                                src={getSecureFileUrl(String(m.AttachmentFileID), 'admin')}
                                alt="Attachment"
                                className="max-h-48 max-w-full rounded-lg mb-1"
                              />
                            )}
                            {hasLoc && Number.isFinite(lat) && Number.isFinite(lng) && (
                              <div className={`rounded-xl border p-2.5 space-y-2 ${isAdmin ? 'bg-white/10 border-white/20' : 'bg-emerald-50/70 border-emerald-200'}`}>
                                <div className="flex items-center gap-1.5 text-xs font-bold">
                                  <MapPin className="w-4 h-4 text-[#16C5AC] shrink-0" />
                                  <span>Shared Rider Location</span>
                                </div>
                                {Boolean(m.Address) && (
                                  <p className="text-xs opacity-90 leading-snug">{String(m.Address)}</p>
                                )}
                                <div className="text-[11px] font-mono-num opacity-80">
                                  {lat.toFixed(6)}, {lng.toFixed(6)}
                                </div>
                                <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-100 h-36">
                                  <iframe
                                    title={`Rider location ${String(m.MessageID)}`}
                                    src={`https://maps.google.com/maps?q=${lat},${lng}&z=15&output=embed`}
                                    className="w-full h-full border-0"
                                    loading="lazy"
                                  />
                                </div>
                                {mapsUrl && (
                                  <div className="flex flex-wrap gap-2">
                                    <a
                                      href={mapsUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16C5AC] text-[#102139] text-xs font-bold hover:opacity-90"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>Open on Map</span>
                                    </a>
                                    <a
                                      href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:opacity-90"
                                    >
                                      <Navigation className="w-3.5 h-3.5" />
                                      <span>Directions</span>
                                    </a>
                                  </div>
                                )}
                              </div>
                            )}
                            {Boolean(m.MessageText) && <p className="whitespace-pre-wrap">{String(m.MessageText)}</p>}
                            <div className="text-[10px] opacity-65 font-mono-num">{String(m.SentAt)}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {!isReadOnly && (
                    <div className="p-2.5 sm:p-3 border-t border-slate-200 flex items-center gap-1.5 sm:gap-2">
                      <label className="w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-50 shrink-0">
                        <Paperclip className="w-4 h-4 text-slate-600" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const enc = await fileToBase64(f);
                            await callFledxApi(
                              'sendAdminMessage',
                              {
                                RiderID: selectedConversation.RiderID,
                                MessageText: adminReplyText,
                                Base64Data: enc.base64,
                                MimeType: enc.mimeType,
                                FileName: enc.fileName,
                              },
                              'admin'
                            );
                            setAdminReplyText('');
                            loadAllAdminData();
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        value={adminReplyText}
                        onChange={(e) => setAdminReplyText(e.target.value)}
                        placeholder="Write reply to rider..."
                        className="min-w-0 flex-1 h-10 px-3 rounded-xl border border-slate-200 text-sm"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!adminReplyText.trim()) return;
                          const res = await callFledxApi(
                            'sendAdminMessage',
                            { RiderID: selectedConversation.RiderID, MessageText: adminReplyText },
                            'admin'
                          );
                          if (res.success) {
                            setAdminReplyText('');
                            loadAllAdminData();
                          }
                        }}
                        className="px-3 sm:px-4 h-10 rounded-xl bg-[#16C5AC] text-[#102139] font-semibold text-sm flex items-center gap-1.5 shrink-0"
                      >
                        <Send className="w-4 h-4" />
                        <span className="hidden min-[380px]:inline">Reply</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* J. OPERATIONS ANALYTICS, PARTS USAGE & CSV REPORTS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#102139]">
                  Operations Reports, Billing Analytics &amp; Excel / CSV / PDF Export
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Filter by period preset, project, location, rider, bike, mechanic, status or job type across all live Google Sheets datasets.
                </p>
              </div>
              <div className="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-slate-200">
                {(
                  [
                    { id: 'weekly', label: 'Weekly' },
                    { id: 'monthly', label: 'Monthly' },
                    { id: 'yearly', label: 'Yearly' },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setReportPreset(p.id);
                      loadAdminReports(reportFromDate, reportToDate, p.id);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      reportPreset === p.id ? 'bg-[#102139] text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    aria-label="Report from date"
                    value={reportFromDate}
                    onChange={(e) => {
                      setReportPreset('custom');
                      setReportFromDate(e.target.value);
                    }}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono-num"
                  />
                  <span className="text-xs text-slate-400">to</span>
                  <input
                    type="date"
                    aria-label="Report to date"
                    value={reportToDate}
                    onChange={(e) => {
                      setReportPreset('custom');
                      setReportToDate(e.target.value);
                    }}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono-num"
                  />
                </div>
                <select
                  value={reportProject}
                  onChange={(e) => setReportProject(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="">All Projects</option>
                  {dropdowns.projects.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={reportLocation}
                  onChange={(e) => setReportLocation(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="">All Work Locations</option>
                  {dropdowns.workLocations.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
                <select
                  value={reportMechanicId}
                  onChange={(e) => setReportMechanicId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="">All Mechanics</option>
                  {mechanicsList.map((m) => (
                    <option key={String(m.MechanicID)} value={String(m.MechanicID)}>
                      {String(m.FullName)} ({String(m.MechanicID)})
                    </option>
                  ))}
                </select>
                <select
                  value={reportRiderId}
                  onChange={(e) => setReportRiderId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="">All Riders</option>
                  {riders.map((r) => (
                    <option key={String(r.RiderID)} value={String(r.RiderID)}>
                      {String(r.FullName)} ({String(r.RiderID)})
                    </option>
                  ))}
                </select>
                <select
                  value={reportBikeId}
                  onChange={(e) => setReportBikeId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="">All Bikes</option>
                  {bikes.map((b) => (
                    <option key={String(b.BikeID)} value={String(b.BikeID)}>
                      {String(b.RegistrationNumber)} ({String(b.BikeID)})
                    </option>
                  ))}
                </select>
                <select
                  value={reportJobType}
                  onChange={(e) => setReportJobType(e.target.value as 'ALL' | 'OIL_CHANGE' | 'REPAIR')}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="ALL">All Job Types</option>
                  <option value="OIL_CHANGE">Oil Change Only</option>
                  <option value="REPAIR">Repair &amp; Maintenance Only</option>
                </select>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Status (e.g. COMPLETED)"
                    value={reportStatus}
                    onChange={(e) => setReportStatus(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                  <button
                    type="button"
                    disabled={loadingReports}
                    onClick={() => loadAdminReports(reportFromDate, reportToDate)}
                    className="px-3.5 h-9 rounded-xl bg-[#102139] text-white text-xs font-bold hover:bg-[#193256] disabled:opacity-50 shrink-0"
                  >
                    {loadingReports ? 'Loading...' : 'Apply'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportPreset('custom');
                      setReportFromDate('');
                      setReportToDate('');
                      setReportProject('');
                      setReportLocation('');
                      setReportMechanicId('');
                      setReportRiderId('');
                      setReportBikeId('');
                      setReportStatus('');
                      setReportJobType('ALL');
                      setTimeout(() => loadAdminReports('', '', 'custom'), 0);
                    }}
                    className="px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 shrink-0"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {(() => {
              const rData = (liveReportsData || {}) as Record<string, unknown>;
              const summary = (rData.summary || {}) as Record<string, number>;
              const reportCatalog: Array<{
                key: string;
                label: string;
                rows: Array<Record<string, unknown>>;
              }> = [
                {
                  key: 'partsUsageSummary',
                  label: 'Parts Usage Summary',
                  rows: Array.isArray(rData.partsUsageSummary)
                    ? (rData.partsUsageSummary as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'partUsageLines',
                  label: 'Parts Usage Line Items',
                  rows: Array.isArray(rData.partUsageLines)
                    ? (rData.partUsageLines as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'oilInvoices',
                  label: 'Oil Invoices (AED)',
                  rows: Array.isArray(rData.oilInvoices)
                    ? (rData.oilInvoices as Array<Record<string, unknown>>)
                    : oilInvoicesList,
                },
                {
                  key: 'oilChanges',
                  label: 'Oil Changes',
                  rows: Array.isArray(rData.oilChanges)
                    ? (rData.oilChanges as Array<Record<string, unknown>>)
                    : oilRequests,
                },
                {
                  key: 'repairRequests',
                  label: 'Repair Requests',
                  rows: Array.isArray(rData.repairRequests)
                    ? (rData.repairRequests as Array<Record<string, unknown>>)
                    : repairRequests,
                },
                {
                  key: 'riderPartRequests',
                  label: 'Rider Part Requests',
                  rows: Array.isArray(rData.riderPartRequests)
                    ? (rData.riderPartRequests as Array<Record<string, unknown>>)
                    : riderPartRequests,
                },
                {
                  key: 'handovers',
                  label: 'Handovers',
                  rows: Array.isArray(rData.handovers)
                    ? (rData.handovers as Array<Record<string, unknown>>)
                    : assignmentsData.handovers,
                },
                {
                  key: 'receivings',
                  label: 'Receivings',
                  rows: Array.isArray(rData.receivings)
                    ? (rData.receivings as Array<Record<string, unknown>>)
                    : assignmentsData.receivings,
                },
                {
                  key: 'activeAssignments',
                  label: 'Active Assignments',
                  rows: assignmentsData.active,
                },
                {
                  key: 'mulkiyaExpiryReport',
                  label: 'Mulkiya Expiry Audit',
                  rows: Array.isArray(rData.mulkiyaExpiryReport)
                    ? (rData.mulkiyaExpiryReport as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'bikes',
                  label: 'Bikes Fleet',
                  rows: bikes,
                },
                {
                  key: 'riders',
                  label: 'Riders Directory',
                  rows: riders,
                },
                {
                  key: 'inspections',
                  label: 'Inspections',
                  rows: Array.isArray(rData.inspections)
                    ? (rData.inspections as Array<Record<string, unknown>>)
                    : inspections,
                },
                {
                  key: 'maintenance',
                  label: 'Maintenance',
                  rows: Array.isArray(rData.maintenance)
                    ? (rData.maintenance as Array<Record<string, unknown>>)
                    : maintenanceHistory,
                },
                {
                  key: 'penalties',
                  label: 'Penalties',
                  rows: Array.isArray(rData.penalties)
                    ? (rData.penalties as Array<Record<string, unknown>>)
                    : penalties,
                },
                {
                  key: 'mechanicPerformance',
                  label: 'Mechanic Performance',
                  rows: Array.isArray(rData.mechanicPerformance)
                    ? (rData.mechanicPerformance as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'projectReports',
                  label: 'Project Summary',
                  rows: Array.isArray(rData.projectReports)
                    ? (rData.projectReports as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'bulkImportHistory',
                  label: 'Import History',
                  rows: Array.isArray(rData.bulkImportHistory)
                    ? (rData.bulkImportHistory as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'bulkExportHistory',
                  label: 'Export History',
                  rows: Array.isArray(rData.bulkExportHistory)
                    ? (rData.bulkExportHistory as Array<Record<string, unknown>>)
                    : [],
                },
                {
                  key: 'reportHistory',
                  label: 'Report History',
                  rows: Array.isArray(rData.reportHistory)
                    ? (rData.reportHistory as Array<Record<string, unknown>>)
                    : [],
                },
              ];

              const currentReport =
                reportCatalog.find((rc) => rc.key === activeReportKey) || reportCatalog[0];
              const hiddenKeys = new Set([
                'Parts_Snapshot_JSON',
                'PasswordHash',
                'PinHash',
                'ResetOTP',
                'Token',
              ]);
              const columns =
                currentReport.rows.length > 0
                  ? Object.keys(currentReport.rows[0]).filter((k) => !hiddenKeys.has(k)).slice(0, 12)
                  : [];

              const filtersDesc = [
                reportPreset !== 'custom' ? `preset=${reportPreset}` : '',
                reportFromDate ? `from=${reportFromDate}` : '',
                reportToDate ? `to=${reportToDate}` : '',
                reportProject ? `project=${reportProject}` : '',
                reportLocation ? `loc=${reportLocation}` : '',
                reportMechanicId ? `mech=${reportMechanicId}` : '',
                reportRiderId ? `rider=${reportRiderId}` : '',
                reportBikeId ? `bike=${reportBikeId}` : '',
              ]
                .filter(Boolean)
                .join(', ');

              const exportAllSheetsWorkbook = async () => {
                const validSheets = reportCatalog
                  .filter((rc) => rc.rows.length > 0)
                  .map((rc) => ({
                    name: rc.label,
                    headers: Object.keys(rc.rows[0]).filter((k) => !hiddenKeys.has(k)),
                    rows: rc.rows,
                  }));
                if (validSheets.length === 0) {
                  notify(false, 'No report datasets currently contain rows.');
                  return;
                }
                await downloadExcelWorkbook(
                  validSheets,
                  `fledx_full_operations_report_${new Date().toISOString().slice(0, 10)}.xlsx`
                );
                await callFledxApi(
                  'logBulkExport',
                  {
                    moduleName: 'FullOperationsWorkbook',
                    format: 'XLSX',
                    rowCount: validSheets.reduce((s, sh) => s + sh.rows.length, 0),
                    isReport: true,
                    reportName: 'Full Multi-Sheet Operations Workbook',
                    preset: reportPreset,
                    fromDate: reportFromDate,
                    toDate: reportToDate,
                    filtersSummary: filtersDesc,
                  },
                  'admin'
                );
                notify(true, `Exported ${validSheets.length}-sheet Excel workbook.`);
              };

              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">Approved Parts Spend (AED)</div>
                      <div className="font-mono-num text-2xl font-bold text-[#102139] mt-1">
                        {Number(summary.totalPartsSpendAED || 0).toFixed(2)} AED
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">Verified Oil Service Billing (AED)</div>
                      <div className="font-mono-num text-2xl font-bold text-[#0F766E] mt-1">
                        {Number(summary.totalServiceBillingAED || 0).toFixed(2)} AED
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">Approved Penalties (AED)</div>
                      <div className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
                        {Number(summary.approvedPenaltiesAED || 0).toFixed(2)} AED
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {reportCatalog.map((rc) => (
                        <button
                          key={rc.key}
                          type="button"
                          onClick={() => setActiveReportKey(rc.key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                            activeReportKey === rc.key
                              ? 'bg-[#102139] text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {rc.label} ({rc.rows.length})
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          exportModuleRows(currentReport.key, currentReport.rows, 'XLSX', {
                            isReport: true,
                            reportName: currentReport.label,
                            filtersSummary: filtersDesc,
                          })
                        }
                        className="px-3.5 h-9 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-700"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>Active Excel</span>
                      </button>
                      <button
                        type="button"
                        onClick={exportAllSheetsWorkbook}
                        className="px-3.5 h-9 rounded-xl bg-[#102139] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#193256]"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-[#16C5AC]" />
                        <span>Full Workbook (.xlsx)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportModuleRows(currentReport.key, currentReport.rows, 'CSV', {
                            isReport: true,
                            reportName: currentReport.label,
                            filtersSummary: filtersDesc,
                          })
                        }
                        className="px-3.5 h-9 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90"
                      >
                        <Download className="w-4 h-4" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-3.5 h-9 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-50"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Print / PDF</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                      <div className="font-display font-bold text-sm text-[#102139]">
                        {currentReport.label} ({currentReport.rows.length} rows)
                      </div>
                      <span className="text-[11px] text-slate-400">
                        Handover &amp; Receiving mutations occur in FLEDX Forms App
                      </span>
                    </div>
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <tr>
                          {columns.map((col) => (
                            <th key={col} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                              {col.replace(/_/g, ' ')}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {currentReport.rows.slice(0, 150).map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/70">
                            {columns.map((col) => {
                              const val = row[col];
                              const str =
                                val === null || val === undefined || val === ''
                                  ? '-'
                                  : typeof val === 'object'
                                  ? JSON.stringify(val)
                                  : String(val);
                              return (
                                <td key={col} className="py-2.5 px-3 max-w-[220px] truncate" title={str}>
                                  {col.includes('Status') ? <StatusText value={str} /> : str}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        {currentReport.rows.length === 0 && (
                          <tr>
                            <td colSpan={Math.max(columns.length, 1)} className="py-8 text-center text-slate-400">
                              No records in this report for the selected filters.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* J2. DROPDOWN MANAGEMENT */}
        {activeTab === 'dropdowns' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-bold text-[#102139]">Project &amp; Dropdown Management</h1>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    const mapMod: Record<typeof ddCategory, BulkImportModule> = {
                      projects: 'Projects',
                      bikeBrands: 'Bike_Brands',
                      bikeOwners: 'Bike_Owners',
                      workLocations: 'Work_Locations',
                    };
                    setBulkImportModule({ name: mapMod[ddCategory], label: ddCategory });
                  }}
                  className="px-4 h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-2 hover:bg-slate-50 shadow-xs"
                >
                  <Upload className="w-4 h-4 text-[#16C5AC]" />
                  <span>Bulk Import Excel / CSV</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'projects', label: 'Projects' },
                  { id: 'bikeBrands', label: 'Bike Brands' },
                  { id: 'bikeOwners', label: 'Bike Owners' },
                  { id: 'workLocations', label: 'Work Locations' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setDdCategory(c.id)}
                  className={`px-4 h-10 rounded-xl text-sm font-semibold ${
                    ddCategory === c.id ? 'bg-[#102139] text-white' : 'bg-white border border-slate-200 text-[#102139]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {!isReadOnly && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await callFledxApi(
                    'manageDropdowns',
                    { Category: ddCategory, Operation: 'ADD', Value: ddNewValue },
                    'admin'
                  );
                  notify(res.success, res.message);
                  if (res.success) {
                    setDdNewValue('');
                    loadDropdownCategory(ddCategory);
                    loadAllAdminData();
                  }
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  required
                  value={ddNewValue}
                  onChange={(e) => setDdNewValue(e.target.value)}
                  placeholder="Add new dropdown value..."
                  className="w-full sm:w-80 h-10 px-3 rounded-xl bg-white border border-slate-200 text-sm"
                />
                <button type="submit" className="px-5 h-10 rounded-xl bg-[#16C5AC] text-[#102139] font-semibold text-sm shrink-0">
                  Add Value
                </button>
              </form>
            )}

            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {ddItems.map((item) => {
                const idKey = Object.keys(item).find((k) => k.endsWith('ID')) || '';
                const nameKey = Object.keys(item).find((k) => k.endsWith('Name')) || '';
                const active = String(item.IsActive).toUpperCase() === 'TRUE';
                const mapMod: Record<typeof ddCategory, string> = {
                  projects: 'Projects',
                  bikeBrands: 'Bike_Brands',
                  bikeOwners: 'Bike_Owners',
                  workLocations: 'Work_Locations',
                };
                return (
                  <div key={String(item[idKey])} className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm text-[#102139]">{String(item[nameKey])}</span>
                      <span className="ml-3 font-mono-num text-xs text-slate-400">{String(item[idKey])}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusText value={active ? 'ACTIVE' : 'INACTIVE'} />
                      {!isReadOnly && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await callFledxApi(
                                'manageDropdowns',
                                {
                                  Category: ddCategory,
                                  Operation: 'TOGGLE',
                                  ItemID: item[idKey],
                                  IsActive: active ? 'FALSE' : 'TRUE',
                                },
                                'admin'
                              );
                              loadDropdownCategory(ddCategory);
                              loadAllAdminData();
                            }}
                            className="text-xs font-semibold text-[#102139] hover:underline"
                          >
                            {active ? 'Deactivate' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setArchiveReason('Archived dropdown item');
                              setArchiveModal({
                                mode: 'ARCHIVE',
                                moduleName: mapMod[ddCategory],
                                recordIds: [String(item[idKey])],
                                label: String(item[nameKey] || item[idKey]),
                              });
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Archive</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* J3. RECYCLE BIN & SOFT-DELETED RECORDS RESTORE */}
        {activeTab === 'recycleBin' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#102139]">Recycle Bin &amp; Archived Records</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Soft-deleted records remain safely preserved in Google Sheets. Admins can restore any record; Permanent Delete is restricted to SUPER_ADMIN only.
                </p>
              </div>
              <select
                value={recycleModuleFilter}
                onChange={(e) => setRecycleModuleFilter(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
              >
                <option value="ALL">All Modules ({recycleBinItems.length})</option>
                {Array.from(new Set(recycleBinItems.map((x) => String(x.ModuleName)))).map((mod) => (
                  <option key={mod} value={mod}>{mod}</option>
                ))}
              </select>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Record ID</th>
                    <th className="py-3 px-4">Display Name / Plate</th>
                    <th className="py-3 px-4">Deleted By</th>
                    <th className="py-3 px-4">Deleted At</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recycleBinItems
                    .filter((item) => recycleModuleFilter === 'ALL' || String(item.ModuleName) === recycleModuleFilter)
                    .map((item) => {
                      const mod = String(item.ModuleName || '');
                      const recId = String(item.RecordID || '');
                      return (
                        <tr key={`${mod}-${recId}`} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono-num font-bold text-[#102139]">{mod}</td>
                          <td className="py-3 px-4 font-mono-num font-semibold text-[#0F766E]">{recId}</td>
                          <td className="py-3 px-4 font-semibold">{String(item.DisplayTitle || recId)}</td>
                          <td className="py-3 px-4 font-mono-num text-slate-600">{String(item.Deleted_By || '-')}</td>
                          <td className="py-3 px-4 font-mono-num text-slate-500">{String(item.Deleted_At || '-')}</td>
                          <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{String(item.Delete_Reason || '-')}</td>
                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => handleRestoreRecord(mod, recId)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-emerald-700"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Restore</span>
                              </button>
                            )}
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setArchiveModal({
                                    mode: 'PERMANENT_DELETE',
                                    moduleName: mod,
                                    recordIds: [recId],
                                    label: `${mod} · ${String(item.DisplayTitle || recId)}`,
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete Forever</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  {recycleBinItems.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Recycle Bin is empty. Archived records appear here and can be restored anytime.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* K. ADMIN USERS */}
        {activeTab === 'admins' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#102139]">Admin Users &amp; Roles</h1>
            {admin.Role === 'SUPER_ADMIN' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await callFledxApi('manageAdminUser', { Operation: 'ADD', ...newAdminForm }, 'admin');
                  notify(res.success, res.message);
                  if (res.success) {
                    setNewAdminForm({ AdminName: '', AdminEmail: '', Password: '', Role: 'ADMIN' });
                    loadAllAdminData();
                  }
                }}
                className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-5 gap-3"
              >
                <input
                  required
                  placeholder="Admin Name"
                  value={newAdminForm.AdminName}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, AdminName: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <input
                  required
                  type="email"
                  placeholder="Email"
                  value={newAdminForm.AdminEmail}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, AdminEmail: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <input
                  required
                  type="password"
                  placeholder="Password"
                  value={newAdminForm.Password}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, Password: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
                <select
                  value={newAdminForm.Role}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, Role: e.target.value })}
                  className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="VIEWER">VIEWER</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
                <button type="submit" className="h-10 rounded-lg bg-[#102139] text-white font-semibold text-sm">
                  + Add Operator
                </button>
              </form>
            )}
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Active</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adminUsers.map((au) => (
                    <tr key={String(au.AdminID)}>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(au.AdminID)}</td>
                      <td className="py-3 px-4 font-semibold">{String(au.AdminName)}</td>
                      <td className="py-3 px-4 font-mono-num text-xs">{String(au.AdminEmail)}</td>
                      <td className="py-3 px-4 font-mono-num text-xs font-bold">{String(au.Role)}</td>
                      <td className="py-3 px-4"><StatusText value={String(au.IsActive)} /></td>
                      <td className="py-3 px-4 text-right">
                        {admin.Role === 'SUPER_ADMIN' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await callFledxApi('manageAdminUser', { Operation: 'TOGGLE', AdminID: au.AdminID }, 'admin');
                              notify(res.success, res.message);
                              loadAllAdminData();
                            }}
                            className="text-xs font-semibold text-[#102139] hover:underline"
                          >
                            Toggle Active
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* L0. SETTINGS */}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#102139]">System Settings</h1>
            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {settingsList.map((st, idx) => (
                <div key={String(st.SettingKey)} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-4">
                    <div className="font-mono-num text-xs font-bold text-[#102139]">{String(st.SettingKey)}</div>
                    <div className="text-xs text-slate-500">{String(st.Description)}</div>
                  </div>
                  <div className="md:col-span-6">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={String(st.SettingValue ?? '')}
                      onChange={(e) => {
                        const copy = [...settingsList];
                        copy[idx] = { ...copy[idx], SettingValue: e.target.value };
                        setSettingsList(copy);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono-num"
                    />
                  </div>
                  <div className="md:col-span-2 text-right">
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await callFledxApi(
                            'updateSettings',
                            { SettingKey: st.SettingKey, SettingValue: st.SettingValue },
                            'admin'
                          );
                          if (res.success && String(st.SettingKey) === 'POLLING_INTERVAL_SECONDS') {
                            setSavedPollingSeconds(Number(st.SettingValue || 30));
                          }
                          notify(res.success, res.message);
                          loadAllAdminData();
                        }}
                        className="px-3.5 h-9 rounded-lg bg-[#102139] text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* K2. ACTIVITY LOGS */}
        {activeTab === 'logs' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#102139]">Activity Logs</h1>
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={String(l.LogID)}>
                      <td className="py-2.5 px-4 font-mono-num text-xs whitespace-nowrap">{String(l.Timestamp)}</td>
                      <td className="py-2.5 px-4 font-mono-num text-xs">{String(l.UserType)} · {String(l.UserID)}</td>
                      <td className="py-2.5 px-4 font-mono-num text-xs font-semibold text-[#102139]">{String(l.Action)}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{String(l.Description)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* EMERGENCY ALERTS & ADMIN BROADCAST TAB */}
        {activeTab === 'emergency' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#102139]">Rider &amp; Mechanic Alert Broadcasts + Emergency SOS</h1>
                <p className="text-xs text-slate-500">
                  Send instant alert messages with notification ringtones to Riders or Mechanics, and review SOS breakdowns.
                </p>
              </div>
              <button
                type="button"
                onClick={loadAllAdminData}
                className="self-start sm:self-auto px-4 py-2 bg-[#102139] text-white text-xs font-semibold rounded-xl flex items-center gap-2 shrink-0"
              >
                Refresh Alerts
              </button>
            </div>

            {/* ADMIN SEND ALERT COMPOSER */}
            {!isReadOnly && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Volume2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display font-bold text-base text-[#102139]">
                        Send Alert Message (Plays Notification Ringtone)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Alerts appear immediately in the Rider App / Mechanic App and trigger the notification ringtone.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      {
                        label: 'Return to Hub',
                        title: 'Urgent: Return to Hub',
                        msg: 'Please return to your assigned FLEDX hub immediately for fleet check.',
                        priority: 'URGENT',
                      },
                      {
                        label: 'Oil Service Due',
                        title: 'Oil Change Reminder',
                        msg: 'Your bike oil service is due. Please submit an oil change request in the app today.',
                        priority: 'WARNING',
                      },
                      {
                        label: 'Safety Check',
                        title: 'Safety & Helmet Compliance',
                        msg: 'Ensure full safety gear, helmet, and FLEDX uniform during all active deliveries.',
                        priority: 'INFO',
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setAlertForm((prev) => ({
                            ...prev,
                            Title: preset.title,
                            Message: preset.msg,
                            Priority: preset.priority,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#102139]"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSendAdminAlert} className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-4 space-y-1">
                    <label className="block text-xs font-bold text-[#102139]">Send To</label>
                    <select
                      value={alertForm.TargetGroup}
                      onChange={(e) => setAlertForm({ ...alertForm, TargetGroup: e.target.value, TargetID: '' })}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-slate-50 font-semibold"
                    >
                      <option value="ALL_RIDERS">All Approved Riders (Broadcast)</option>
                      <option value="SINGLE_RIDER">Specific Rider</option>
                      <option value="ALL_MECHANICS">All Approved Mechanics</option>
                      <option value="SINGLE_MECHANIC">Specific Mechanic</option>
                    </select>
                  </div>

                  {alertForm.TargetGroup === 'SINGLE_RIDER' && (
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-xs font-bold text-[#102139]">Select Rider</label>
                      <select
                        required
                        value={alertForm.TargetID}
                        onChange={(e) => setAlertForm({ ...alertForm, TargetID: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-slate-50"
                      >
                        <option value="">-- Choose Rider --</option>
                        {riders.map((r) => (
                          <option key={String(r.RiderID)} value={String(r.RiderID)}>
                            {String(r.RiderID)} — {String(r.FullName)} ({String(r.Status)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {alertForm.TargetGroup === 'SINGLE_MECHANIC' && (
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-xs font-bold text-[#102139]">Select Mechanic</label>
                      <select
                        required
                        value={alertForm.TargetID}
                        onChange={(e) => setAlertForm({ ...alertForm, TargetID: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-slate-50"
                      >
                        <option value="">-- Choose Mechanic --</option>
                        {mechanicsList.map((m) => (
                          <option key={String(m.MechanicID)} value={String(m.MechanicID)}>
                            {String(m.MechanicID)} — {String(m.FullName)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="md:col-span-4 space-y-1">
                    <label className="block text-xs font-bold text-[#102139]">Alert Priority / Ringtone</label>
                    <select
                      value={alertForm.Priority}
                      onChange={(e) => setAlertForm({ ...alertForm, Priority: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-slate-50 font-semibold"
                    >
                      <option value="URGENT">URGENT — High-Priority Ringtone 🚨</option>
                      <option value="WARNING">WARNING — Standard Ringtone ⚠️</option>
                      <option value="INFO">INFO — Notification Chime 📢</option>
                    </select>
                  </div>

                  <div className="md:col-span-12 space-y-1">
                    <label className="block text-xs font-bold text-[#102139]">Alert Title</label>
                    <input
                      type="text"
                      required
                      value={alertForm.Title}
                      onChange={(e) => setAlertForm({ ...alertForm, Title: e.target.value })}
                      placeholder="e.g. Urgent Shift Notice / Bike Inspection Required"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>

                  <div className="md:col-span-12 space-y-1">
                    <label className="block text-xs font-bold text-[#102139]">Alert Message</label>
                    <textarea
                      rows={2}
                      required
                      value={alertForm.Message}
                      onChange={(e) => setAlertForm({ ...alertForm, Message: e.target.value })}
                      placeholder="Write the exact alert instructions in English or Arabic..."
                      className="w-full p-3 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>

                  <div className="md:col-span-12 flex justify-end">
                    <button
                      type="submit"
                      disabled={sendingAlert}
                      className="px-6 h-11 rounded-xl bg-[#102139] text-white text-xs font-bold flex items-center gap-2 hover:bg-[#1a345a] disabled:opacity-60"
                    >
                      <Send className="w-4 h-4 text-[#16C5AC]" />
                      <span>{sendingAlert ? 'Sending Alert...' : 'Send Alert Message Now'}</span>
                    </button>
                  </div>
                </form>

                {sentAlertsList.length > 0 && (
                  <div className="pt-3 border-t border-slate-100">
                    <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                      Recently Sent Admin Alerts ({sentAlertsList.length})
                    </h3>
                    <div className="max-h-48 overflow-y-auto space-y-1.5">
                      {sentAlertsList.slice(0, 15).map((al) => (
                        <div
                          key={String(al.NotificationID)}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                String(al.NotificationType).includes('URGENT')
                                  ? 'bg-red-100 text-red-700'
                                  : String(al.NotificationType).includes('WARNING')
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-teal-100 text-teal-800'
                              }`}
                            >
                              {String(al.NotificationType).replace('ADMIN_ALERT_', '')}
                            </span>
                            <span className="font-mono-num font-bold text-[#102139]">{String(al.RiderID)}</span>
                            <span className="font-semibold text-[#102139] truncate">{String(al.Title)}</span>
                            <span className="text-slate-500 truncate">— {String(al.Message)}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono-num text-slate-400">
                            <span>{String(al.IsRead).toUpperCase() === 'TRUE' ? 'Read' : 'Unread'}</span>
                            <span>· {String(al.CreatedAt).slice(0, 16)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <h2 className="font-display text-lg font-bold text-[#102139]">Incoming Rider SOS &amp; Breakdown Reports</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {emergencyAlerts.length === 0 ? (
                <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 text-center text-slate-500">
                  No emergency reports submitted by riders.
                </div>
              ) : (
                emergencyAlerts.map((em) => (
                  <div key={String(em.AlertID)} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {em.RiderPhotoFileID ? (
                          <img
                            src={getSecureFileUrl(String(em.RiderPhotoFileID), 'admin')}
                            alt="Rider"
                            className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 font-bold shrink-0">
                            {String(em.RiderID).slice(-3)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3 className="font-display font-bold text-[#102139] truncate">{String(em.RiderFullName)}</h3>
                          <p className="text-xs text-slate-500 font-mono-num break-words">
                            {String(em.RiderID)} · {String(em.RiderMobile)} · {String(em.WorkLocation)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs px-2.5 py-1 rounded-full font-bold shrink-0 ${
                          String(em.Status) === 'OPEN' ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {String(em.Status)}
                      </span>
                    </div>

                    <div className="bg-red-50 border border-red-100 rounded-xl p-3.5 space-y-1">
                      <div className="text-xs font-bold text-red-700 flex flex-wrap items-center gap-1.5">
                        <span>🚨 {String(em.AlertType)}</span>
                        <span className="text-slate-400 font-normal">({String(em.CreatedAt)})</span>
                      </div>
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">{String(em.Description || 'No description provided.')}</p>
                      <div className="text-xs text-slate-600 font-semibold pt-1">
                        Bike Plate: <span className="font-mono-num text-[#102139]">{String(em.RegistrationNumber)}</span> · Project:{' '}
                        {String(em.Project)}
                      </div>
                    </div>

                    {em.MediaFileID ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <div className="text-xs font-medium text-slate-700 truncate">
                          Attached Media: {String(em.MediaType || 'Photo/Video')}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewMedia({
                              url: getSecureFileUrl(String(em.MediaFileID), 'admin'),
                              mimeType: String(em.MediaType || 'image/jpeg'),
                            })
                          }
                          className="px-3 py-1.5 bg-[#102139] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                        >
                          View / Play Media
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic">No media attached to this emergency.</div>
                    )}

                    {(em.HasLocation || (em.Latitude !== null && em.Latitude !== undefined && em.Latitude !== '' && em.Longitude !== null && em.Longitude !== undefined && em.Longitude !== '')) ? (
                      (() => {
                        const lat = Number(em.Latitude);
                        const lng = Number(em.Longitude);
                        const mapsUrl =
                          String(em.GoogleMapsUrl || '') ||
                          `https://www.google.com/maps?q=${lat},${lng}`;
                        return (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-[#102139]">
                                <MapPin className="w-4 h-4 text-[#16C5AC] shrink-0" />
                                <span>Live SOS GPS Location</span>
                              </div>
                              {em.Accuracy ? (
                                <span className="text-[11px] font-mono-num text-slate-600">
                                  ±{Math.round(Number(em.Accuracy))}m accuracy
                                </span>
                              ) : null}
                            </div>
                            {em.Address ? (
                              <div className="text-xs text-slate-700 leading-snug">{String(em.Address)}</div>
                            ) : null}
                            <div className="text-[11px] font-mono-num text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                              <span>Coords: {lat.toFixed(6)}, {lng.toFixed(6)}</span>
                              {em.LocationTimestamp ? <span>Captured: {String(em.LocationTimestamp)}</span> : null}
                            </div>
                            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-44">
                              <iframe
                                title={`SOS map ${String(em.AlertID)}`}
                                src={`https://maps.google.com/maps?q=${lat},${lng}&z=15&output=embed`}
                                className="w-full h-full border-0"
                                loading="lazy"
                              />
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16C5AC] text-[#102139] text-xs font-bold hover:opacity-90"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Open Location in Maps</span>
                              </a>
                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold hover:opacity-90"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>Get Directions</span>
                              </a>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>GPS Location not attached by rider.</span>
                      </div>
                    )}

                    {String(em.Status) === 'OPEN' && !isReadOnly && (
                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await callFledxApi('resolveEmergencyAlert', { AlertID: em.AlertID, AdminRemarks: 'Resolved by Admin' }, 'admin');
                            if (res.success) {
                              notify(true, 'Emergency alert marked resolved.');
                              loadAllAdminData();
                            } else {
                              notify(false, res.message);
                            }
                          }}
                          className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-xl hover:bg-emerald-700"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {previewMedia && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <span className="font-bold text-[#102139]">Emergency Media Viewer</span>
                <button type="button" onClick={() => setPreviewMedia(null)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-slate-900">
                {previewMedia.mimeType.startsWith('video/') ? (
                  <video src={previewMedia.url} controls autoPlay className="max-h-[75vh] max-w-full rounded-xl" />
                ) : (
                  <img src={previewMedia.url} alt="Emergency Media" className="max-h-[75vh] max-w-full object-contain rounded-xl" />
                )}
              </div>
            </div>
          </div>
        )}

        {/* J. TEAM CONTACTS / WHATSAPP MANAGEMENT */}
        {activeTab === 'team_contacts' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#102139]">FLEDX Team WhatsApp Contacts</h2>
                <p className="text-xs text-slate-500">
                  Official team directory synced directly with the central Google Sheet tab (Team_Contacts) and shown in Rider App.
                </p>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setTeamContactForm({
                      ContactID: '',
                      NameEnglish: '',
                      NameArabic: '',
                      DepartmentEnglish: '',
                      DepartmentArabic: '',
                      WhatsAppNumber: '+97150',
                      PhoneNumber: '+97150',
                      Status: 'ACTIVE',
                      DisplayOrder: '1',
                    });
                    setShowTeamContactModal(true);
                  }}
                  className="self-start sm:self-auto px-4 py-2 bg-[#16C5AC] text-[#102139] text-xs font-bold rounded-xl flex items-center gap-1.5 shadow shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Team Contact</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {teamContacts.map((c) => (
                <div key={String(c.ContactID)} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono-num font-bold text-slate-400">Order #{String(c.DisplayOrder)}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      c.Status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {String(c.Status)}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-base text-[#102139]">{String(c.NameEnglish)}</h3>
                    <p className="text-xs text-slate-500 font-arabic">{String(c.NameArabic || '—')}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 text-xs space-y-1 border border-slate-100">
                    <div className="text-[#102139] font-semibold">{String(c.DepartmentEnglish)}</div>
                    <div className="text-slate-500 font-arabic">{String(c.DepartmentArabic || '—')}</div>
                    <div className="text-xs font-mono-num text-emerald-700 font-bold pt-1">
                      WA: {String(c.WhatsAppNumber)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <a
                      href={`https://wa.me/${String(c.WhatsAppNumber || '').replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 py-1.5 px-3 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Test WhatsApp</span>
                    </a>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteContact({
                            ContactID: String(c.ContactID),
                            NameEnglish: String(c.NameEnglish || c.ContactID),
                          })
                        }
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                        title="Delete Contact"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {teamContacts.length === 0 && (
                <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-slate-200">
                  <p className="text-sm text-slate-500">No team contacts added yet.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* K. UNIFIED MECHANICS & WORKSHOP MANAGEMENT */}
        {activeTab === 'mechanics' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#102139]">Mechanics, Jobs &amp; Overtime</h2>
                <p className="text-xs text-slate-500">
                  All mechanic registrations, job assignments, daily duty attendance, and overtime approvals saved in Google Sheets tabs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => exportModuleRows('Mechanics', mechanicsList, 'XLSX')}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportModuleRows('Mechanics', mechanicsList, 'CSV')}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  <span>CSV</span>
                </button>
                {!isReadOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => setBulkImportModule({ name: 'Mechanics', label: 'Mechanics' })}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center gap-1.5"
                    >
                      <Upload className="w-4 h-4 text-[#16C5AC]" />
                      <span>Bulk Import</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateMechanicModal(true)}
                      className="px-4 py-2 bg-[#16C5AC] text-[#102139] text-xs font-bold rounded-xl flex items-center gap-1.5 shadow hover:opacity-90"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Oil Change Mechanic</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAssignJobModal(true)}
                      className="px-4 py-2 bg-[#102139] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow hover:bg-slate-800"
                    >
                      <Plus className="w-4 h-4 text-[#16C5AC]" />
                      <span>Assign Job to Mechanic</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              {[
                { label: 'Total Mechanics', val: mechanicsList.length, color: 'text-indigo-600' },
                { label: 'Active Jobs', val: mechanicJobsList.filter((j) => j.Status !== 'COMPLETED').length, color: 'text-amber-600' },
                { label: 'Pending Overtime', val: mechanicOtList.filter((o) => o.ApprovalStatus === 'PENDING').length, color: 'text-red-600' },
                { label: 'Completed Repairs', val: mechanicJobsList.filter((j) => j.Status === 'COMPLETED').length, color: 'text-emerald-600' },
              ].map((s) => (
                <div key={s.label} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
                  <div className="text-xs text-slate-500">{s.label}</div>
                  <div className={`font-mono-num text-2xl sm:text-3xl font-extrabold ${s.color} mt-1`}>{s.val}</div>
                </div>
              ))}
            </div>

            {/* Section 1: Mechanics Roster */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-[#102139]">Mechanics Roster &amp; Role Access</h3>
                <span className="text-[11px] text-slate-500 font-mono-num">
                  Active Oil Mechanics: {activeOilMechanics.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">Mechanic ID</th>
                      <th className="p-3">Full Name</th>
                      <th className="p-3">Role</th>
                      <th className="p-3">Mobile</th>
                      <th className="p-3">Workshop &amp; Spec.</th>
                      <th className="p-3">Status &amp; Last Login</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {mechanicsList.map((m) => {
                      const mechId = String(m.MechanicID || '');
                      const role = String(m.Role || 'WORKSHOP_MECHANIC').toUpperCase();
                      const isActive =
                        String(m.Status || '').toUpperCase() === 'APPROVED' &&
                        String(m.IsActive || 'TRUE').toUpperCase() !== 'FALSE';
                      const isOilRole = role === 'OIL_CHANGE_MECHANIC';
                      const isBusy =
                        processingApprovalId === `mech-${mechId}` ||
                        processingApprovalId === `reset-mech-${mechId}`;

                      return (
                        <tr key={mechId}>
                          <td className="p-3 font-bold text-[#16C5AC]">{mechId}</td>
                          <td className="p-3 font-sans font-semibold text-[#102139]">
                            <div>{String(m.FullName)}</div>
                            {Boolean(m.Email) && (
                              <div className="text-[11px] font-mono-num text-slate-400">{String(m.Email)}</div>
                            )}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                isOilRole ? 'bg-teal-100 text-teal-800' : 'bg-indigo-100 text-indigo-800'
                              }`}
                            >
                              {role}
                            </span>
                          </td>
                          <td className="p-3">{String(m.Mobile)}</td>
                          <td className="p-3 font-sans">
                            <div className="text-[#102139]">{String(m.Workshop || 'Main Workshop')}</div>
                            <div className="text-[11px] text-slate-500">{String(m.Specialization || 'General')}</div>
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded font-bold ${
                                isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {isActive ? 'ACTIVE' : String(m.Status || 'INACTIVE')}
                            </span>
                            {Boolean(m.LastLogin) && (
                              <div className="text-[10px] text-slate-400 mt-1">Last: {String(m.LastLogin)}</div>
                            )}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            {!isReadOnly && (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={Boolean(processingApprovalId)}
                                  onClick={() => handleToggleMechanicStatus(mechId, !isActive)}
                                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg disabled:opacity-50 ${
                                    isActive
                                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  }`}
                                >
                                  {processingApprovalId === `mech-${mechId}`
                                    ? 'Saving...'
                                    : isActive
                                    ? 'Deactivate'
                                    : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(processingApprovalId) || isBusy}
                                  onClick={() => {
                                    setResetMechNewPassword('');
                                    setResetMechPasswordModal({
                                      MechanicID: mechId,
                                      FullName: String(m.FullName || mechId),
                                    });
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-slate-200 bg-white text-[#102139] hover:bg-slate-50 inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  <span>Reset Password</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArchiveReason('Archived mechanic profile');
                                    setArchiveModal({
                                      mode: 'ARCHIVE',
                                      moduleName: 'Mechanics',
                                      recordIds: [mechId],
                                      label: `${String(m.FullName || mechId)} (${mechId})`,
                                    });
                                  }}
                                  className="px-2 py-1 text-[11px] font-bold rounded-lg bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700 inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Archive</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 2: Overtime Approvals Panel */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-[#102139]">Pending &amp; Reviewed Overtime Requests</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">Date</th>
                      <th className="p-3">Mechanic</th>
                      <th className="p-3">Time Range</th>
                      <th className="p-3">Hours</th>
                      <th className="p-3">Reason</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {mechanicOtList.length === 0 ? (
                      <tr><td colSpan={7} className="p-4 text-center text-slate-400">No overtime records.</td></tr>
                    ) : (
                      mechanicOtList.map((ot) => (
                        <tr key={String(ot.OvertimeID)}>
                          <td className="p-3 font-semibold">{String(ot.Date)}</td>
                          <td className="p-3 font-sans font-bold text-[#102139]">{String(ot.MechanicName || ot.MechanicID)}</td>
                          <td className="p-3">{String(ot.StartTime)} - {String(ot.EndTime)}</td>
                          <td className="p-3 font-bold text-indigo-700">{String(ot.TotalHours)} hrs</td>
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
                          <td className="p-3 text-right">
                            {ot.ApprovalStatus === 'PENDING' && !isReadOnly ? (
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={processingApprovalId === `ot-${ot.OvertimeID}`}
                                  onClick={() => {
                                    setOvertimeRemarks('');
                                    setOvertimeReviewModal({
                                      OvertimeID: String(ot.OvertimeID),
                                      Decision: 'APPROVED',
                                      MechanicLabel: String(ot.MechanicName || ot.MechanicID),
                                      Hours: String(ot.TotalHours || 0),
                                    });
                                  }}
                                  className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={processingApprovalId === `ot-${ot.OvertimeID}`}
                                  onClick={() => {
                                    setOvertimeRemarks('');
                                    setOvertimeReviewModal({
                                      OvertimeID: String(ot.OvertimeID),
                                      Decision: 'REJECTED',
                                      MechanicLabel: String(ot.MechanicName || ot.MechanicID),
                                      Hours: String(ot.TotalHours || 0),
                                    });
                                  }}
                                  className="px-2.5 py-1 bg-red-600 text-white rounded-lg text-[11px] font-bold hover:bg-red-700 disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">{String(ot.AdminRemarks || 'Reviewed')}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 3: Job Orders & Repair Invoices */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-[#102139]">Maintenance Job Orders &amp; Invoices</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {mechanicJobsList.map((job) => (
                  <div key={String(job.JobID)} className="p-4 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num font-bold text-xs text-[#16C5AC]">{String(job.JobID)}</span>
                      <span className="text-xs px-2 py-0.5 rounded font-bold bg-slate-100 shrink-0">{String(job.Status)}</span>
                    </div>
                    <div className="font-bold text-sm text-[#102139]">{String(job.IssueSummary)}</div>
                    <div className="text-xs text-slate-500 font-mono-num break-words">
                      Bike: <strong>{String(job.RegistrationNumber)}</strong> · Assigned To: <strong>{String(job.MechanicName || job.MechanicID)}</strong>
                    </div>
                    <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100 flex flex-wrap justify-between gap-x-3 gap-y-1">
                      <span>Labour: {Number(job.LaborCost || 0)} AED</span>
                      <span>Parts: {Number(job.PartsCost || 0)} AED</span>
                      <span>Oil: {Number(job.OilCost || 0)} AED</span>
                      <span className="font-bold text-[#102139]">Total: {Number(job.TotalInvoice || 0)} AED</span>
                    </div>
                    {job.RepairNotes ? (
                      <p className="text-xs text-slate-600 italic break-words">Notes: {String(job.RepairNotes)}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {/* Section 4: Daily Attendance Logs */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-[#102139]">Mechanic Daily Shift Attendance Logs</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">Date</th>
                      <th className="p-3">Mechanic</th>
                      <th className="p-3">Check-In</th>
                      <th className="p-3">Check-Out</th>
                      <th className="p-3">Duty Hours</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {mechanicAttList.map((att) => (
                      <tr key={String(att.AttendanceID)}>
                        <td className="p-3 font-semibold">{String(att.Date)}</td>
                        <td className="p-3 font-sans font-bold">{String(att.MechanicName || att.MechanicID)}</td>
                        <td className="p-3">{String(att.CheckInTime || '—')}</td>
                        <td className="p-3">{String(att.CheckOutTime || 'Active')}</td>
                        <td className="p-3 font-bold">{String(att.DutyHours || '—')} hrs</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded font-bold bg-emerald-100 text-emerald-800">
                            {String(att.Status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Add Team Contact */}
        {showTeamContactModal && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl">
              <div className="bg-[#102139] text-white px-5 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between shrink-0">
                <h3 className="font-display font-bold text-base">Add Team Contact</h3>
                <button type="button" onClick={() => setShowTeamContactModal(false)} className="text-slate-300 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveTeamContact} className="p-4 sm:p-6 space-y-3.5 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Name (English)</label>
                  <input
                    type="text"
                    required
                    value={teamContactForm.NameEnglish}
                    onChange={(e) => setTeamContactForm({ ...teamContactForm, NameEnglish: e.target.value })}
                    placeholder="e.g. Ahmed Al-Suwaidi"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Name (Arabic)</label>
                  <input
                    type="text"
                    value={teamContactForm.NameArabic}
                    onChange={(e) => setTeamContactForm({ ...teamContactForm, NameArabic: e.target.value })}
                    placeholder="e.g. أحمد السويدي"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-arabic"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Department (English)</label>
                  <input
                    type="text"
                    required
                    value={teamContactForm.DepartmentEnglish}
                    onChange={(e) => setTeamContactForm({ ...teamContactForm, DepartmentEnglish: e.target.value })}
                    placeholder="e.g. Operations Team"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Department (Arabic)</label>
                  <input
                    type="text"
                    value={teamContactForm.DepartmentArabic}
                    onChange={(e) => setTeamContactForm({ ...teamContactForm, DepartmentArabic: e.target.value })}
                    placeholder="e.g. فريق العمليات"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-arabic"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">WhatsApp Number</label>
                  <input
                    type="text"
                    required
                    value={teamContactForm.WhatsAppNumber}
                    onChange={(e) => setTeamContactForm({ ...teamContactForm, WhatsAppNumber: e.target.value })}
                    placeholder="+97150..."
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Display Order</label>
                    <input
                      type="number"
                      value={teamContactForm.DisplayOrder}
                      onChange={(e) => setTeamContactForm({ ...teamContactForm, DisplayOrder: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Status</label>
                    <select
                      value={teamContactForm.Status}
                      onChange={(e) => setTeamContactForm({ ...teamContactForm, Status: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm shadow hover:bg-[#14b29b]"
                >
                  Save Team Member
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Assign Job to Mechanic */}
        {showAssignJobModal && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl">
              <div className="bg-[#102139] text-white px-5 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between shrink-0">
                <h3 className="font-display font-bold text-base">Assign Maintenance Job</h3>
                <button type="button" onClick={() => setShowAssignJobModal(false)} className="text-slate-300 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleAssignJob} className="p-4 sm:p-6 space-y-3.5 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Select Mechanic</label>
                  <select
                    required
                    value={assignJobForm.MechanicID}
                    onChange={(e) => setAssignJobForm({ ...assignJobForm, MechanicID: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                  >
                    <option value="">-- Choose Mechanic --</option>
                    {mechanicsList.map((m) => (
                      <option key={String(m.MechanicID)} value={String(m.MechanicID)}>
                        {String(m.FullName)} ({String(m.MechanicID)} - {String(m.Workshop)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Select Bike</label>
                  <select
                    required
                    value={assignJobForm.BikeID}
                    onChange={(e) => setAssignJobForm({ ...assignJobForm, BikeID: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                  >
                    <option value="">-- Choose Bike --</option>
                    {bikes.map((b) => (
                      <option key={String(b.BikeID)} value={String(b.BikeID)}>
                        {String(b.RegistrationNumber)} ({String(b.BikeBrand)} - {String(b.BikeID)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Issue / Problem Summary</label>
                  <input
                    type="text"
                    required
                    value={assignJobForm.IssueSummary}
                    onChange={(e) => setAssignJobForm({ ...assignJobForm, IssueSummary: e.target.value })}
                    placeholder="e.g. Front brake replacement and carburettor tune"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Admin Instructions for Mechanic</label>
                  <textarea
                    rows={2}
                    value={assignJobForm.AdminInstructions}
                    onChange={(e) => setAssignJobForm({ ...assignJobForm, AdminInstructions: e.target.value })}
                    placeholder="Inspect brake pads, check tire pressure..."
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-[#102139] text-white font-bold text-sm shadow hover:bg-slate-800"
                >
                  Create &amp; Assign Job
                </button>
              </form>
            </div>
          </div>
        )}

        {/* L. GOOGLE SHEETS SYNC */}
        {activeTab === 'sheets' && <GoogleSheetsSyncPanel />}

        {/* M. DEDICATED WEB APPS & PWA INSTALL LINKS */}
        {activeTab === 'downloads' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#102139]">FLEDX Web Apps &amp; Home Screen Installation</h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Official browser installation links for all standalone FLEDX Progressive Web Apps. Open any link in Chrome or Safari to install directly with its custom FLEDX logo.
                </p>
              </div>
              <span className="text-xs font-mono-num font-semibold text-slate-500 bg-white border border-slate-200 px-3 py-1.5 rounded-xl self-start sm:self-auto">
                {appDownloads.length || 4} Isolated PWAs
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {appDownloads.map((item) => {
                const rawId = String(item.AppID || '').toLowerCase();
                const id: FledxInstallAppId =
                  rawId === 'mechanic' ||
                  rawId === 'forms' ||
                  rawId === 'admin'
                    ? rawId
                    : 'rider';
                const iconSrc = `/${id}/icons/${id}-192.png`;
                const appDirectUrl = toAbsoluteUrl(String(item.AppUrl || `/${id}/`));
                const isAdminApp = id === 'admin';

                return (
                  <div
                    key={id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <img
                            src={iconSrc}
                            alt={String(item.AppName)}
                            className="w-14 h-14 rounded-2xl border border-slate-200 shadow-xs shrink-0"
                          />
                          <div className="min-w-0">
                            <h2 className="font-display text-lg font-bold text-[#102139] truncate">
                              {String(item.AppName)}
                            </h2>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500 font-mono-num">
                              <span>v{String(item.Version || '1.0.0')}</span>
                              <span>·</span>
                              <span className="truncate">{String(item.PackageName || '')}</span>
                            </div>
                          </div>
                        </div>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingAppDownload({
                                AppID: id,
                                AppName: String(item.AppName || ''),
                                Version: String(item.Version || ''),
                                AppUrl: String(item.AppUrl || `/${id}/`),
                                DownloadUrl: String(item.AppUrl || `/${id}/`),
                                Description: String(item.Description || ''),
                                ReleaseNotes: String(item.ReleaseNotes || ''),
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1 shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {String(item.Description || '')}
                      </p>

                      {item.ReleaseNotes ? (
                        <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-600">
                          <span className="font-semibold text-[#102139]">Release Notes:</span> {String(item.ReleaseNotes)}
                        </div>
                      ) : null}

                      <div className="grid grid-cols-2 gap-2 text-xs bg-[#F5F7FA] p-3 rounded-xl border border-slate-200/80">
                        <div>
                          <div className="text-slate-400 text-[11px]">Version</div>
                          <div className="font-mono-num font-bold text-[#102139]">v{String(item.Version || '1.0.0')}</div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[11px]">Install Mode</div>
                          <div className="font-mono-num font-bold text-[#102139] truncate">Standalone PWA</div>
                        </div>
                        <div className="col-span-2">
                          <div className="text-slate-400 text-[11px]">Official Web App URL</div>
                          <div className="font-mono-num text-[11px] text-[#102139] truncate">{appDirectUrl}</div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={appDirectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 min-w-[170px] h-11 px-4 rounded-xl bg-[#16C5AC] text-[#102139] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 hover:opacity-90"
                        >
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>
                            Open{' '}
                            {id === 'rider'
                              ? 'Rider'
                              : id === 'mechanic'
                              ? 'Mechanic'
                              : id === 'forms'
                              ? 'Forms'
                              : 'Admin Panel'}{' '}
                            in New Tab
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => copyDownloadLink(appDirectUrl, `url-${id}`)}
                          className="h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-[#102139] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 shrink-0"
                        >
                          {copiedKey === `url-${id}` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 text-xs text-slate-600 space-y-1.5">
              <div className="font-display font-bold text-sm text-[#102139] flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#16C5AC]" />
                <span>Android Chrome &amp; iPhone Safari Installation</span>
              </div>
              <p>
                Every user opens only their dedicated URL (<code className="font-mono-num">/rider/</code>, <code className="font-mono-num">/mechanic/</code>, <code className="font-mono-num">/forms/</code>, <code className="font-mono-num">/admin/</code>) with zero cross-app switching links inside user screens. Oil Change jobs are unified inside the Mechanic App (<code className="font-mono-num">/mechanic/</code>).
              </p>
              <p>
                On Android Chrome, tap <strong>Install App</strong> inside each web URL. On iPhone/iPad Safari, tap <strong>Share → Add to Home Screen</strong>. Each app installs with its own FLEDX logo and connects directly to the central Google Spreadsheet (<code className="font-mono-num">1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ</code>).
              </p>
            </div>
          </div>
        )}

        {/* Modal: Edit Web App Metadata / URL */}
        {editingAppDownload && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl">
              <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
                <h3 className="font-display font-bold text-base">Update {editingAppDownload.AppName}</h3>
                <button type="button" onClick={() => setEditingAppDownload(null)} className="text-slate-300 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await callFledxApi('updateAppDownload', editingAppDownload, 'admin');
                  if (res.success) {
                    notify(true, `${editingAppDownload.AppName} settings updated.`);
                    setEditingAppDownload(null);
                    loadAllAdminData();
                  } else {
                    notify(false, res.message || 'Failed to update app settings.');
                  }
                }}
                className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Version</label>
                    <input
                      type="text"
                      required
                      value={editingAppDownload.Version}
                      onChange={(e) => setEditingAppDownload({ ...editingAppDownload, Version: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Web App Path</label>
                    <input
                      type="text"
                      required
                      value={editingAppDownload.AppUrl || editingAppDownload.DownloadUrl}
                      onChange={(e) =>
                        setEditingAppDownload({
                          ...editingAppDownload,
                          AppUrl: e.target.value,
                          DownloadUrl: e.target.value,
                        })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono-num"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={editingAppDownload.Description}
                    onChange={(e) => setEditingAppDownload({ ...editingAppDownload, Description: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Release Notes</label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Added GPS emergency location sharing and isolated sessions."
                    value={editingAppDownload.ReleaseNotes}
                    onChange={(e) => setEditingAppDownload({ ...editingAppDownload, ReleaseNotes: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full h-11 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm hover:opacity-90"
                >
                  Save App Settings
                </button>
              </form>
            </div>
          </div>
        )}

        {/* N. APPS SCRIPT & FLUTTER CODE */}
        {activeTab === 'code' && <DeploymentAndCodeHub />}
      </main>

      {overtimeReviewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                {overtimeReviewModal.Decision === 'APPROVED' ? 'Approve' : 'Reject'} Overtime Request
              </h3>
              <button
                type="button"
                onClick={() => setOvertimeReviewModal(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitOvertimeReview} className="p-5 space-y-4">
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div>
                  Mechanic: <strong className="text-[#102139]">{overtimeReviewModal.MechanicLabel}</strong>
                </div>
                <div>
                  Overtime Hours: <strong className="font-mono-num text-[#102139]">{overtimeReviewModal.Hours} hrs</strong>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Admin Remarks (optional)</label>
                <textarea
                  rows={3}
                  value={overtimeRemarks}
                  onChange={(e) => setOvertimeRemarks(e.target.value)}
                  placeholder={`Enter remarks for ${overtimeReviewModal.Decision.toLowerCase()} overtime...`}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOvertimeReviewModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingApprovalId === `ot-${overtimeReviewModal.OvertimeID}`}
                  className={`px-4 h-10 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${
                    overtimeReviewModal.Decision === 'APPROVED'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {processingApprovalId === `ot-${overtimeReviewModal.OvertimeID}`
                    ? 'Saving...'
                    : overtimeReviewModal.Decision === 'APPROVED'
                    ? 'Confirm Approve'
                    : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {oilRejectModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                {oilRejectModal.stage === 'STAGE1'
                  ? 'Reject Oil Change Request'
                  : 'Reject Completion & Return for Correction'}
              </h3>
              <button
                type="button"
                onClick={() => setOilRejectModal(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitOilReject} className="p-5 space-y-4">
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div>
                  Request ID: <strong className="font-mono-num text-[#102139]">{oilRejectModal.Request_ID}</strong>
                </div>
                <div>
                  Rider: <strong className="text-[#102139]">{oilRejectModal.RiderLabel}</strong>
                </div>
                <div>
                  Bike Plate: <strong className="font-mono-num text-[#102139]">{oilRejectModal.BikeLabel}</strong>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">
                  {oilRejectModal.stage === 'STAGE1' ? 'Rejection Reason *' : 'Correction / Rejection Reason *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={oilRejectReason}
                  onChange={(e) => setOilRejectReason(e.target.value)}
                  placeholder={
                    oilRejectModal.stage === 'STAGE1'
                      ? 'Explain why this oil change request is rejected...'
                      : 'Explain what the mechanic needs to correct (Last Approved KM will remain unchanged)...'
                  }
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOilRejectModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingApprovalId === `oil-${oilRejectModal.Request_ID}`}
                  className="px-4 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {processingApprovalId === `oil-${oilRejectModal.Request_ID}`
                    ? 'Submitting...'
                    : oilRejectModal.stage === 'STAGE1'
                    ? 'Confirm Reject'
                    : 'Return to Mechanic'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreateMechanicModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl">
            <div className="bg-[#102139] text-white px-5 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between shrink-0">
              <h3 className="font-display font-bold text-base">Create Mechanic Account</h3>
              <button
                type="button"
                onClick={() => setShowCreateMechanicModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateMechanic} className="p-4 sm:p-6 space-y-3.5 overflow-y-auto flex-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Mechanic ID (Optional)</label>
                  <input
                    type="text"
                    value={createMechanicForm.MechanicID}
                    onChange={(e) =>
                      setCreateMechanicForm((prev) => ({ ...prev, MechanicID: e.target.value.toUpperCase() }))
                    }
                    placeholder="Auto e.g. OMECH-101"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Role *</label>
                  <select
                    value={createMechanicForm.Role}
                    onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, Role: e.target.value }))}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#102139]"
                  >
                    <option value="OIL_CHANGE_MECHANIC">OIL_CHANGE_MECHANIC</option>
                    <option value="WORKSHOP_MECHANIC">WORKSHOP_MECHANIC</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={createMechanicForm.FullName}
                  onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, FullName: e.target.value }))}
                  placeholder="e.g. Tariq Al-Mansoori"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Mobile *</label>
                  <input
                    type="text"
                    required
                    value={createMechanicForm.Mobile}
                    onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, Mobile: e.target.value }))}
                    placeholder="+971 50 000 0000"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Email</label>
                  <input
                    type="email"
                    value={createMechanicForm.Email}
                    onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, Email: e.target.value }))}
                    placeholder="mech@fledx.ae"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Workshop</label>
                  <input
                    type="text"
                    value={createMechanicForm.Workshop}
                    onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, Workshop: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Specialization</label>
                  <input
                    type="text"
                    value={createMechanicForm.Specialization}
                    onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, Specialization: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Initial Password (min 6 chars) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={createMechanicForm.Password}
                  onChange={(e) => setCreateMechanicForm((prev) => ({ ...prev, Password: e.target.value }))}
                  placeholder="Enter secure password"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateMechanicModal(false)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingApprovalId === 'create-mech'}
                  className="px-5 h-10 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {processingApprovalId === 'create-mech' ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetMechPasswordModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">Reset Mechanic Password</h3>
              <button
                type="button"
                onClick={() => setResetMechPasswordModal(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleResetMechanicPassword} className="p-5 space-y-4">
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div>
                  Mechanic ID: <strong className="font-mono-num text-[#102139]">{resetMechPasswordModal.MechanicID}</strong>
                </div>
                <div>
                  Name: <strong className="text-[#102139]">{resetMechPasswordModal.FullName}</strong>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">New Password (min 6 chars) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetMechNewPassword}
                  onChange={(e) => setResetMechNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetMechPasswordModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingApprovalId === `reset-mech-${resetMechPasswordModal.MechanicID}`}
                  className="px-4 h-10 rounded-xl bg-[#102139] hover:bg-[#193256] text-white text-xs font-bold disabled:opacity-50"
                >
                  {processingApprovalId === `reset-mech-${resetMechPasswordModal.MechanicID}`
                    ? 'Resetting...'
                    : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDeleteContact && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base text-[#102139]">Delete Team Contact?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Remove <strong>{confirmDeleteContact.NameEnglish}</strong> from the FLEDX Team WhatsApp directory?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteContact(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteContact(null)}
                className="px-4 h-9 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingApprovalId === `contact-${confirmDeleteContact.ContactID}`}
                onClick={() => executeDeleteTeamContact(confirmDeleteContact.ContactID)}
                className="px-4 h-9 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {processingApprovalId === `contact-${confirmDeleteContact.ContactID}` ? 'Deleting...' : 'Delete Contact'}
              </button>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-sm px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-2.5 text-xs sm:text-sm font-semibold ${
            feedback.ok
              ? 'bg-emerald-600 border-emerald-700 text-white'
              : 'bg-red-600 border-red-700 text-white'
          }`}
          role="status"
          aria-live="polite"
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 rounded-lg hover:bg-white/20 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {editingPartModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                {editingPartModal.Part_ID ? `Edit Part (${editingPartModal.Part_ID})` : 'Add Official Catalogue Part'}
              </h3>
              <button type="button" onClick={() => setEditingPartModal(null)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (processingApprovalId) return;
                setProcessingApprovalId('save-part');
                try {
                  const res = await callFledxApi(
                    'adminSavePart',
                    {
                      ...editingPartModal,
                      Unit_Price_AED: Number(editingPartModal.Unit_Price_AED),
                    },
                    'admin'
                  );
                  notify(res.success, res.message);
                  if (res.success) {
                    setEditingPartModal(null);
                    await loadAllAdminData();
                  }
                } finally {
                  setProcessingApprovalId(null);
                }
              }}
              className="p-5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Official Part Name *</label>
                  <input
                    type="text"
                    required
                    value={editingPartModal.Part_Name}
                    onChange={(e) => setEditingPartModal({ ...editingPartModal, Part_Name: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Part Code</label>
                  <input
                    type="text"
                    value={editingPartModal.Part_Code}
                    onChange={(e) => setEditingPartModal({ ...editingPartModal, Part_Code: e.target.value.toUpperCase() })}
                    placeholder="e.g. OIL-10W40"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Bike Brand *</label>
                  <select
                    required
                    value={editingPartModal.Bike_Brand}
                    onChange={(e) => setEditingPartModal({ ...editingPartModal, Bike_Brand: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  >
                    {Array.from(
                      new Map(
                        ['All Bikes', ...dropdowns.bikeBrands, editingPartModal.Bike_Brand]
                          .filter(Boolean)
                          .map((b) => [normalizeBikeBrandKey(b), formatCanonicalBikeBrand(b)])
                      ).values()
                    ).map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    value={editingPartModal.Category}
                    onChange={(e) => setEditingPartModal({ ...editingPartModal, Category: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Official Price (AED) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={editingPartModal.Unit_Price_AED}
                    onChange={(e) => setEditingPartModal({ ...editingPartModal, Unit_Price_AED: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Status</label>
                  <select
                    value={editingPartModal.Active_Status}
                    onChange={(e) => setEditingPartModal({ ...editingPartModal, Active_Status: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editingPartModal.Description}
                  onChange={(e) => setEditingPartModal({ ...editingPartModal, Description: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Price Update Reason / Audit Note</label>
                <input
                  type="text"
                  value={editingPartModal.Reason}
                  onChange={(e) => setEditingPartModal({ ...editingPartModal, Reason: e.target.value })}
                  placeholder="Optional reason logged in Parts_Price_History"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPartModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingApprovalId === 'save-part'}
                  className="px-5 h-10 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold disabled:opacity-50"
                >
                  {processingApprovalId === 'save-part' ? 'Saving...' : 'Save Official Part'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {riderPartReviewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                {riderPartReviewModal.mode === 'APPROVE' ? 'Approve Rider Part Request' : 'Reject Rider Part Request'}
              </h3>
              <button type="button" onClick={() => setRiderPartReviewModal(null)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (processingApprovalId) return;
                const reqId = String(riderPartReviewModal.row.Part_Req_ID || '');
                setProcessingApprovalId(`rider-part-${reqId}`);
                try {
                  const res = await callFledxApi(
                    'adminReviewRiderPartRequest',
                    {
                      Part_Req_ID: reqId,
                      Decision: riderPartReviewModal.mode,
                      ...riderPartReviewForm,
                      Official_Price_AED:
                        riderPartReviewForm.Official_Price_AED !== ''
                          ? Number(riderPartReviewForm.Official_Price_AED)
                          : undefined,
                    },
                    'admin'
                  );
                  notify(res.success, res.message);
                  if (res.success) {
                    setRiderPartReviewModal(null);
                    await loadAllAdminData();
                  }
                } finally {
                  setProcessingApprovalId(null);
                }
              }}
              className="p-5 space-y-3"
            >
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div>
                  Request: <strong className="font-mono-num">{String(riderPartReviewModal.row.Part_Req_ID)}</strong> (
                  {String(riderPartReviewModal.row.Request_Type)})
                </div>
                <div>
                  Rider: <strong>{String(riderPartReviewModal.row.Rider_Name)}</strong> ·{' '}
                  {String(riderPartReviewModal.row.Registration_Number)}
                </div>
                <div className="text-slate-600">{String(riderPartReviewModal.row.Problem_Description || '')}</div>
              </div>

              {riderPartReviewModal.mode === 'APPROVE' &&
                String(riderPartReviewModal.row.Request_Type) === 'NEW_PART_PROPOSAL' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#102139] mb-1">Official Part Name *</label>
                      <input
                        type="text"
                        required
                        value={riderPartReviewForm.Official_Part_Name}
                        onChange={(e) =>
                          setRiderPartReviewForm({ ...riderPartReviewForm, Official_Part_Name: e.target.value })
                        }
                        className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#102139] mb-1">Category *</label>
                        <input
                          type="text"
                          required
                          value={riderPartReviewForm.Official_Category}
                          onChange={(e) =>
                            setRiderPartReviewForm({ ...riderPartReviewForm, Official_Category: e.target.value })
                          }
                          className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#102139] mb-1">Official Price (AED) *</label>
                        <input
                          type="number"
                          required
                          min={0}
                          step="0.01"
                          value={riderPartReviewForm.Official_Price_AED}
                          onChange={(e) =>
                            setRiderPartReviewForm({ ...riderPartReviewForm, Official_Price_AED: e.target.value })
                          }
                          className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#102139] mb-1">Bike Brand *</label>
                        <select
                          required
                          value={riderPartReviewForm.Bike_Brand}
                          onChange={(e) =>
                            setRiderPartReviewForm({ ...riderPartReviewForm, Bike_Brand: e.target.value })
                          }
                          className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                        >
                          {Array.from(
                            new Map(
                              ['All Bikes', ...dropdowns.bikeBrands, riderPartReviewForm.Bike_Brand]
                                .filter(Boolean)
                                .map((b) => [normalizeBikeBrandKey(b), formatCanonicalBikeBrand(b)])
                            ).values()
                          ).map((brand) => (
                            <option key={brand} value={brand}>
                              {brand}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#102139] mb-1">Part Code</label>
                        <input
                          type="text"
                          value={riderPartReviewForm.Part_Code}
                          onChange={(e) =>
                            setRiderPartReviewForm({ ...riderPartReviewForm, Part_Code: e.target.value.toUpperCase() })
                          }
                          className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                        />
                      </div>
                    </div>
                  </>
                )}

              {riderPartReviewModal.mode === 'REJECT' && (
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Rejection Reason *</label>
                  <textarea
                    required
                    rows={3}
                    value={riderPartReviewForm.Rejection_Reason}
                    onChange={(e) =>
                      setRiderPartReviewForm({ ...riderPartReviewForm, Rejection_Reason: e.target.value })
                    }
                    placeholder="Explain why this part request was rejected..."
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRiderPartReviewModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 h-10 rounded-xl text-xs font-bold text-white ${
                    riderPartReviewModal.mode === 'APPROVE' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {riderPartReviewModal.mode === 'APPROVE' ? 'Confirm Approval' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {otherPartReviewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                {otherPartReviewModal.mode === 'APPROVE'
                  ? 'Approve Unlisted Mechanic Part'
                  : 'Reject Unlisted Mechanic Part'}
              </h3>
              <button type="button" onClick={() => setOtherPartReviewModal(null)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (processingApprovalId) return;
                const opId = String(otherPartReviewModal.row.Other_Part_Req_ID || '');
                setProcessingApprovalId(`other-part-${opId}`);
                try {
                  const res = await callFledxApi(
                    'adminReviewOtherPartRequest',
                    {
                      Other_Part_Req_ID: opId,
                      Decision: otherPartReviewModal.mode,
                      Official_Part_Name: otherPartReviewForm.Official_Part_Name,
                      Official_Category: otherPartReviewForm.Official_Category,
                      Bike_Brand: otherPartReviewForm.Bike_Brand,
                      Part_Code: otherPartReviewForm.Part_Code,
                      Approved_Price_AED:
                        otherPartReviewForm.Approved_Price_AED !== ''
                          ? Number(otherPartReviewForm.Approved_Price_AED)
                          : undefined,
                      AddToCatalogue: otherPartReviewForm.AddToCatalogue ? 'TRUE' : 'FALSE',
                      Rejection_Reason: otherPartReviewForm.Rejection_Reason,
                    },
                    'admin'
                  );
                  notify(res.success, res.message);
                  if (res.success) {
                    setOtherPartReviewModal(null);
                    await loadAllAdminData();
                  }
                } finally {
                  setProcessingApprovalId(null);
                }
              }}
              className="p-5 space-y-3"
            >
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div>
                  Req: <strong className="font-mono-num">{String(otherPartReviewModal.row.Other_Part_Req_ID)}</strong> · Job{' '}
                  <strong className="font-mono-num">{String(otherPartReviewModal.row.Request_ID)}</strong>
                </div>
                <div>
                  Mechanic: <strong>{String(otherPartReviewModal.row.Mechanic_Name)}</strong>
                </div>
                <div className="text-slate-600">{String(otherPartReviewModal.row.Justification || '')}</div>
              </div>

              {otherPartReviewModal.mode === 'APPROVE' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Official Part Name *</label>
                    <input
                      type="text"
                      required
                      value={otherPartReviewForm.Official_Part_Name}
                      onChange={(e) =>
                        setOtherPartReviewForm({ ...otherPartReviewForm, Official_Part_Name: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#102139] mb-1">Category *</label>
                      <input
                        type="text"
                        required
                        value={otherPartReviewForm.Official_Category}
                        onChange={(e) =>
                          setOtherPartReviewForm({ ...otherPartReviewForm, Official_Category: e.target.value })
                        }
                        className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#102139] mb-1">Approved Price (AED) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        step="0.01"
                        value={otherPartReviewForm.Approved_Price_AED}
                        onChange={(e) =>
                          setOtherPartReviewForm({ ...otherPartReviewForm, Approved_Price_AED: e.target.value })
                        }
                        className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Bike Brand *</label>
                    <select
                      required
                      value={otherPartReviewForm.Bike_Brand}
                      onChange={(e) =>
                        setOtherPartReviewForm({ ...otherPartReviewForm, Bike_Brand: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                    >
                      {Array.from(
                        new Map(
                          ['All Bikes', ...dropdowns.bikeBrands, otherPartReviewForm.Bike_Brand]
                            .filter(Boolean)
                            .map((b) => [normalizeBikeBrandKey(b), formatCanonicalBikeBrand(b)])
                        ).values()
                      ).map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#102139] pt-1">
                    <input
                      type="checkbox"
                      checked={otherPartReviewForm.AddToCatalogue}
                      onChange={(e) =>
                        setOtherPartReviewForm({ ...otherPartReviewForm, AddToCatalogue: e.target.checked })
                      }
                    />
                    <span>Add approved part directly into official Oil_Change_Parts catalogue</span>
                  </label>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Rejection Reason *</label>
                  <textarea
                    required
                    rows={3}
                    value={otherPartReviewForm.Rejection_Reason}
                    onChange={(e) =>
                      setOtherPartReviewForm({ ...otherPartReviewForm, Rejection_Reason: e.target.value })
                    }
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOtherPartReviewModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 h-10 rounded-xl text-xs font-bold text-white ${
                    otherPartReviewModal.mode === 'APPROVE'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {otherPartReviewModal.mode === 'APPROVE' ? 'Approve & Set Price' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {repairReviewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                Update Repair Request ({String(repairReviewModal.Repair_Req_ID)})
              </h3>
              <button type="button" onClick={() => setRepairReviewModal(null)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (processingApprovalId) return;
                const id = String(repairReviewModal.Repair_Req_ID || '');
                setProcessingApprovalId(`repair-${id}`);
                try {
                  const res = await callFledxApi(
                    'adminReviewRepairRequest',
                    {
                      Repair_Req_ID: id,
                      ...repairReviewForm,
                    },
                    'admin'
                  );
                  notify(res.success, res.message);
                  if (res.success) {
                    setRepairReviewModal(null);
                    await loadAllAdminData();
                  }
                } finally {
                  setProcessingApprovalId(null);
                }
              }}
              className="p-5 space-y-3"
            >
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div className="font-semibold text-[#102139]">{String(repairReviewModal.Issue_Summary || '')}</div>
                <div className="text-slate-500">
                  {String(repairReviewModal.Rider_Name)} · {String(repairReviewModal.Registration_Number)}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Status *</label>
                <select
                  value={repairReviewForm.Workflow_Status}
                  onChange={(e) => setRepairReviewForm({ ...repairReviewForm, Workflow_Status: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                >
                  <option value="APPROVED">APPROVED</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Assign Mechanic (Optional)</label>
                <select
                  value={repairReviewForm.Assigned_Mechanic_ID}
                  onChange={(e) => setRepairReviewForm({ ...repairReviewForm, Assigned_Mechanic_ID: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                >
                  <option value="">-- Unassigned --</option>
                  {mechanicsList
                    .filter(
                      (m) =>
                        String(m.Status || '').toUpperCase() === 'APPROVED' &&
                        String(m.IsActive || 'TRUE').toUpperCase() !== 'FALSE'
                    )
                    .map((m) => (
                      <option key={String(m.MechanicID)} value={String(m.MechanicID)}>
                        {String(m.FullName)} ({String(m.Role || 'MECHANIC')})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">
                  Admin Notes {repairReviewForm.Workflow_Status === 'REJECTED' ? '*' : ''}
                </label>
                <textarea
                  rows={3}
                  required={repairReviewForm.Workflow_Status === 'REJECTED'}
                  value={repairReviewForm.Admin_Notes}
                  onChange={(e) => setRepairReviewForm({ ...repairReviewForm, Admin_Notes: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRepairReviewModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button type="submit" className="px-5 h-10 rounded-xl bg-[#102139] text-white text-xs font-bold">
                  Save Decision
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {replaceDocModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#102139] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                Replace Document ({String(replaceDocModal.DocumentID)})
              </h3>
              <button
                type="button"
                onClick={() => setReplaceDocModal(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!replaceDocFile || processingApprovalId) return;
                setProcessingApprovalId(`replace-${replaceDocModal.DocumentID}`);
                try {
                  const enc = await fileToBase64(replaceDocFile);
                  const res = await callFledxApi(
                    'replaceDocument',
                    {
                      DocumentID: String(replaceDocModal.DocumentID),
                      DocumentType: String(replaceDocModal.DocumentType || 'MULKIYA'),
                      BikeID: String(replaceDocModal.BikeID || ''),
                      RiderID: String(replaceDocModal.RiderID || ''),
                      FileName: enc.fileName,
                      MimeType: enc.mimeType,
                      Base64Data: enc.base64,
                      ExpiryDate: replaceDocExpiry,
                      AdminRemarks: replaceDocRemarks || 'Replaced by Admin',
                    },
                    'admin'
                  );
                  notify(res.success, res.message);
                  if (res.success) {
                    setReplaceDocModal(null);
                    setReplaceDocFile(null);
                    await loadAllAdminData();
                  }
                } finally {
                  setProcessingApprovalId(null);
                }
              }}
              className="p-5 space-y-3"
            >
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <div>
                  Type: <strong>{String(replaceDocModal.DocumentType)}</strong> · Owner:{' '}
                  <strong className="font-mono-num">
                    {String(replaceDocModal.BikeID || replaceDocModal.RiderID || '-')}
                  </strong>
                </div>
                <div className="text-slate-500">
                  The previous document will be preserved in version history as REPLACED.
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">
                  New Document File (PDF or Image) *
                </label>
                <input
                  type="file"
                  required
                  accept="image/*,.pdf"
                  onChange={(e) => setReplaceDocFile(e.target.files?.[0] || null)}
                  className="w-full text-xs pt-1"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">
                  Updated Expiry Date
                </label>
                <input
                  type="date"
                  value={replaceDocExpiry}
                  onChange={(e) => setReplaceDocExpiry(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Remarks / Reason</label>
                <input
                  type="text"
                  value={replaceDocRemarks}
                  onChange={(e) => setReplaceDocRemarks(e.target.value)}
                  placeholder="e.g. Renewed Mulkiya 2027"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReplaceDocModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!replaceDocFile || processingApprovalId === `replace-${replaceDocModal.DocumentID}`}
                  className="px-5 h-10 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold disabled:opacity-50"
                >
                  {processingApprovalId === `replace-${replaceDocModal.DocumentID}` ? 'Uploading...' : 'Replace & Save History'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewerDoc && (
        <MulkiyaDocumentViewer
          fileId={viewerDoc.fileId}
          scope="admin"
          title={viewerDoc.title}
          subtitle={viewerDoc.subtitle}
          expiryDate={viewerDoc.expiryDate}
          expiryStatus={viewerDoc.expiryStatus}
          daysRemaining={viewerDoc.daysRemaining}
          allowDownload={true}
          onClose={() => setViewerDoc(null)}
        />
      )}

      {adminInvoiceModal && (
        <OilInvoiceModal
          invoiceData={adminInvoiceModal}
          tokenScope="admin"
          onClose={() => setAdminInvoiceModal(null)}
        />
      )}

      {bulkImportModule && (
        <BulkDataImportModal
          moduleName={bulkImportModule.name}
          moduleLabel={bulkImportModule.label}
          token={getAdminToken()}
          onClose={() => setBulkImportModule(null)}
          onImportSuccess={() => loadAllAdminData()}
        />
      )}

      {archiveModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmArchiveOrDelete}
            className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className={`px-5 py-4 text-white flex items-center justify-between ${archiveModal.mode === 'PERMANENT_DELETE' ? 'bg-red-700' : 'bg-[#102139]'}`}>
              <h3 className="font-display font-bold text-base">
                {archiveModal.mode === 'PERMANENT_DELETE' ? 'Confirm Permanent Delete (SUPER_ADMIN)' : 'Move Record(s) to Recycle Bin'}
              </h3>
              <button type="button" onClick={() => setArchiveModal(null)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-[#102139]">{archiveModal.label}</div>
                <div className="font-mono-num text-slate-500">
                  Module: {archiveModal.moduleName} · Count: {archiveModal.recordIds.length}
                </div>
              </div>
              {archiveModal.mode === 'PERMANENT_DELETE' ? (
                <p className="text-xs text-red-700 font-semibold">
                  This permanently removes the record from storage and cannot be undone. Assigned riders or bikes remain protected.
                </p>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Archive Reason</label>
                  <input
                    type="text"
                    required
                    value={archiveReason}
                    onChange={(e) => setArchiveReason(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setArchiveModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 h-10 rounded-xl text-white text-xs font-bold ${
                    archiveModal.mode === 'PERMANENT_DELETE' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#102139] hover:bg-[#193256]'
                  }`}
                >
                  {archiveModal.mode === 'PERMANENT_DELETE' ? 'Delete Permanently' : 'Move to Recycle Bin'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {showCreatePenaltyModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (processingApprovalId) return;
              setProcessingApprovalId('create-penalty');
              try {
                const res = await callFledxApi('createPenalty', createPenaltyForm, 'admin');
                notify(res.success, res.message);
                if (res.success) {
                  setShowCreatePenaltyModal(false);
                  await loadAllAdminData();
                }
              } finally {
                setProcessingApprovalId(null);
              }
            }}
            className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col"
          >
            <div className="px-5 py-4 bg-[#102139] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Gavel className="w-5 h-5 text-[#16C5AC]" />
                <h3 className="font-display font-bold text-base">Propose New Rider Penalty</h3>
              </div>
              <button type="button" onClick={() => setShowCreatePenaltyModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm overflow-y-auto">
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                New penalties always start as <strong>PENDING ADMIN APPROVAL</strong> and notify the rider immediately. They are not treated as payable deductions until approved.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Rider *</label>
                  <select
                    required
                    value={createPenaltyForm.RiderID}
                    onChange={(e) => {
                      const rid = e.target.value;
                      const activeAsn = assignmentsData.active.find(
                        (a) => String(a.RiderID || '').toUpperCase() === rid.toUpperCase()
                      );
                      setCreatePenaltyForm((prev) => ({
                        ...prev,
                        RiderID: rid,
                        BikeID: activeAsn ? String(activeAsn.BikeID || '') : prev.BikeID,
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  >
                    <option value="">Select Rider...</option>
                    {riders.map((r) => (
                      <option key={String(r.RiderID)} value={String(r.RiderID)}>
                        {String(r.FullName)} ({String(r.RiderID)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Related Bike (Optional)</label>
                  <select
                    value={createPenaltyForm.BikeID}
                    onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, BikeID: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  >
                    <option value="">Auto / None</option>
                    {bikes.map((b) => (
                      <option key={String(b.BikeID)} value={String(b.BikeID)}>
                        {String(b.RegistrationNumber)} ({String(b.BikeID)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Amount (AED) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={createPenaltyForm.ProposedAmount}
                    onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, ProposedAmount: e.target.value }))}
                    placeholder="e.g. 150"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Penalty Date *</label>
                  <input
                    type="date"
                    required
                    value={createPenaltyForm.PenaltyDate}
                    onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, PenaltyDate: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Source</label>
                  <select
                    value={createPenaltyForm.Source}
                    onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, Source: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  >
                    <option value="ADMIN_MANUAL">Manual Admin Proposal</option>
                    <option value="TRAFFIC_FINE">Traffic / RTA Fine</option>
                    <option value="BIKE_DAMAGE">Bike Damage</option>
                    <option value="MISSING_ITEM">Missing Item / Asset</option>
                    <option value="INCIDENT">Operational Incident</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Reference / Ticket ID</label>
                  <input
                    type="text"
                    value={createPenaltyForm.ReferenceID}
                    onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, ReferenceID: e.target.value }))}
                    placeholder="e.g. RCV-..., FINE-891"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Penalty Reason *</label>
                <input
                  type="text"
                  required
                  value={createPenaltyForm.Reason}
                  onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, Reason: e.target.value }))}
                  placeholder="Short reason shown to rider (e.g. Traffic speeding fine)"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Detailed Description</label>
                <textarea
                  rows={2}
                  value={createPenaltyForm.Description}
                  onChange={(e) => setCreatePenaltyForm((prev) => ({ ...prev, Description: e.target.value }))}
                  placeholder="Incident details, location, or damage notes..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePenaltyModal(false)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingApprovalId === 'create-penalty'}
                  className="px-5 h-10 rounded-xl bg-[#102139] text-white text-xs font-bold hover:bg-[#193256] disabled:opacity-50"
                >
                  {processingApprovalId === 'create-penalty' ? 'Submitting...' : 'Submit Proposal (Pending Approval)'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {penaltyReviewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const row = penaltyReviewModal.row;
              const lockKey = `penalty-${row.PenaltyID}`;
              if (processingApprovalId) return;
              setProcessingApprovalId(lockKey);
              try {
                let res;
                if (penaltyReviewModal.mode === 'EDIT') {
                  res = await callFledxApi(
                    'updatePenaltyRecord',
                    {
                      PenaltyID: row.PenaltyID,
                      FinalAmount: penaltyReviewForm.FinalAmount,
                      Reason: penaltyReviewForm.Reason,
                      Description: penaltyReviewForm.Description,
                      PenaltyDate: penaltyReviewForm.PenaltyDate,
                      AdminRemarks: penaltyReviewForm.AdminRemarks,
                    },
                    'admin'
                  );
                } else {
                  const targetStatus =
                    penaltyReviewModal.mode === 'APPROVE'
                      ? 'APPROVED'
                      : penaltyReviewModal.mode === 'REJECT'
                      ? 'REJECTED'
                      : penaltyReviewModal.mode === 'DISPUTE'
                      ? 'DISPUTED'
                      : 'CANCELLED';
                  res = await callFledxApi(
                    'reviewPenalty',
                    {
                      PenaltyID: row.PenaltyID,
                      ApprovalStatus: targetStatus,
                      FinalAmount: penaltyReviewForm.FinalAmount,
                      RejectionReason: penaltyReviewForm.RejectionReason,
                      AdminRemarks: penaltyReviewForm.AdminRemarks,
                    },
                    'admin'
                  );
                }
                notify(res.success, res.message);
                if (res.success) {
                  setPenaltyReviewModal(null);
                  await loadAllAdminData();
                }
              } finally {
                setProcessingApprovalId(null);
              }
            }}
            className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200"
          >
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                penaltyReviewModal.mode === 'REJECT'
                  ? 'bg-red-700'
                  : penaltyReviewModal.mode === 'APPROVE'
                  ? 'bg-emerald-700'
                  : 'bg-[#102139]'
              }`}
            >
              <h3 className="font-display font-bold text-base">
                {penaltyReviewModal.mode === 'APPROVE'
                  ? 'Approve Penalty'
                  : penaltyReviewModal.mode === 'REJECT'
                  ? 'Reject Penalty (Reason Required)'
                  : penaltyReviewModal.mode === 'CANCEL'
                  ? 'Cancel Penalty'
                  : penaltyReviewModal.mode === 'DISPUTE'
                  ? 'Mark Penalty Disputed'
                  : 'Edit Penalty Details'}
              </h3>
              <button type="button" onClick={() => setPenaltyReviewModal(null)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-[#102139]">
                  {String(penaltyReviewModal.row.PenaltyID)} · {String(penaltyReviewModal.row.RiderName || penaltyReviewModal.row.RiderID)}
                </div>
                <div className="text-slate-600">{String(penaltyReviewModal.row.Reason || '')}</div>
              </div>

              {(penaltyReviewModal.mode === 'APPROVE' || penaltyReviewModal.mode === 'EDIT') && (
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Final Amount (AED) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={penaltyReviewForm.FinalAmount}
                    onChange={(e) => setPenaltyReviewForm((prev) => ({ ...prev, FinalAmount: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              )}

              {penaltyReviewModal.mode === 'EDIT' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Penalty Date</label>
                    <input
                      type="date"
                      value={penaltyReviewForm.PenaltyDate}
                      onChange={(e) => setPenaltyReviewForm((prev) => ({ ...prev, PenaltyDate: e.target.value }))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Reason *</label>
                    <input
                      type="text"
                      required
                      value={penaltyReviewForm.Reason}
                      onChange={(e) => setPenaltyReviewForm((prev) => ({ ...prev, Reason: e.target.value }))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#102139] mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={penaltyReviewForm.Description}
                      onChange={(e) => setPenaltyReviewForm((prev) => ({ ...prev, Description: e.target.value }))}
                      className="w-full p-3 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </>
              )}

              {penaltyReviewModal.mode === 'REJECT' && (
                <div>
                  <label className="block text-xs font-bold text-red-700 mb-1">Rejection Reason *</label>
                  <textarea
                    required
                    rows={3}
                    value={penaltyReviewForm.RejectionReason}
                    onChange={(e) => setPenaltyReviewForm((prev) => ({ ...prev, RejectionReason: e.target.value }))}
                    placeholder="Explain clearly why this proposed penalty is rejected..."
                    className="w-full p-3 rounded-xl border border-red-200 text-xs focus:outline-none focus:border-red-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Admin Remarks</label>
                <input
                  type="text"
                  value={penaltyReviewForm.AdminRemarks}
                  onChange={(e) => setPenaltyReviewForm((prev) => ({ ...prev, AdminRemarks: e.target.value }))}
                  placeholder="Optional note visible to rider..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPenaltyReviewModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={Boolean(processingApprovalId)}
                  className={`px-4 h-10 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${
                    penaltyReviewModal.mode === 'REJECT'
                      ? 'bg-red-600 hover:bg-red-700'
                      : penaltyReviewModal.mode === 'APPROVE'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-[#102139] hover:bg-[#193256]'
                  }`}
                >
                  {processingApprovalId ? 'Saving...' : 'Confirm & Notify Rider'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {penaltyPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const lockKey = `pay-${penaltyPaymentModal.PenaltyID}`;
              if (processingApprovalId) return;
              setProcessingApprovalId(lockKey);
              try {
                const res = await callFledxApi(
                  'recordPenaltyPayment',
                  {
                    PenaltyID: penaltyPaymentModal.PenaltyID,
                    MarkFullPaid: penaltyPaymentForm.mode === 'FULL',
                    PaidAmount: penaltyPaymentForm.mode === 'PARTIAL' ? Number(penaltyPaymentForm.PaidAmount || 0) : undefined,
                    AdminRemarks: penaltyPaymentForm.AdminRemarks,
                  },
                  'admin'
                );
                notify(res.success, res.message);
                if (res.success) {
                  setPenaltyPaymentModal(null);
                  await loadAllAdminData();
                }
              } finally {
                setProcessingApprovalId(null);
              }
            }}
            className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-[#102139] text-white flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Record Penalty Payment</h3>
              <button type="button" onClick={() => setPenaltyPaymentModal(null)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-[#102139]">
                  {String(penaltyPaymentModal.PenaltyID)} · {String(penaltyPaymentModal.RiderName || penaltyPaymentModal.RiderID)}
                </div>
                <div className="font-mono-num text-slate-600">
                  Final Amount: {Number(penaltyPaymentModal.FinalAmount || 0).toFixed(2)} AED · Already Paid: {Number(penaltyPaymentModal.PaidAmount || 0).toFixed(2)} AED
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPenaltyPaymentForm((prev) => ({
                      ...prev,
                      mode: 'FULL',
                      PaidAmount: String(penaltyPaymentModal.FinalAmount || 0),
                    }))
                  }
                  className={`h-10 rounded-xl text-xs font-bold border ${
                    penaltyPaymentForm.mode === 'FULL'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Mark Full Paid
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPenaltyPaymentForm((prev) => ({
                      ...prev,
                      mode: 'PARTIAL',
                      PaidAmount: String(penaltyPaymentModal.PaidAmount || 0),
                    }))
                  }
                  className={`h-10 rounded-xl text-xs font-bold border ${
                    penaltyPaymentForm.mode === 'PARTIAL'
                      ? 'bg-[#102139] text-white border-[#102139]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Partial / Custom Paid
                </button>
              </div>
              {penaltyPaymentForm.mode === 'PARTIAL' && (
                <div>
                  <label className="block text-xs font-bold text-[#102139] mb-1">Total Paid Amount So Far (AED) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    max={Number(penaltyPaymentModal.FinalAmount || 0)}
                    step="0.01"
                    value={penaltyPaymentForm.PaidAmount}
                    onChange={(e) => setPenaltyPaymentForm((prev) => ({ ...prev, PaidAmount: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#102139] mb-1">Payment Remarks</label>
                <input
                  type="text"
                  value={penaltyPaymentForm.AdminRemarks}
                  onChange={(e) => setPenaltyPaymentForm((prev) => ({ ...prev, AdminRemarks: e.target.value }))}
                  placeholder="e.g. Deducted from November payroll / Cash receipt #12"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPenaltyPaymentModal(null)}
                  className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(processingApprovalId)}
                  className="px-4 h-10 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  Save Payment &amp; Notify Rider
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
