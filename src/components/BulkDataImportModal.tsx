import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  FileSpreadsheet,
  FileUp,
  Upload,
  X,
} from 'lucide-react';
import { callFledxApi } from '../services/fledxClient.ts';
import {
  downloadCsvRows,
  downloadExcelWorkbook,
  parseExcelFileToRows,
} from '../utils/excelExport.ts';

export type BulkImportModule =
  | 'Riders'
  | 'Bikes'
  | 'Mechanics'
  | 'Oil_Change_Parts'
  | 'Penalty_Records'
  | 'Projects'
  | 'Bike_Brands'
  | 'Bike_Owners'
  | 'Work_Locations';

interface BulkDataImportModalProps {
  moduleName: BulkImportModule | 'Documents';
  moduleLabel: string;
  token: string;
  onClose: () => void;
  onImportSuccess: () => void;
}

const MODULE_TEMPLATES: Record<
  BulkImportModule,
  {
    headers: string[];
    sampleRow: Record<string, string>;
    requiredKeys: string[];
    aliases: Record<string, string>;
  }
> = {
  Riders: {
    headers: ['RiderID', 'FullName', 'Mobile', 'Email', 'Project', 'BikeBrand', 'BikeOwner', 'WorkLocation', 'PIN', 'Status'],
    sampleRow: {
      RiderID: 'FLD-2001',
      FullName: 'Zain Malik',
      Mobile: '+971501234567',
      Email: 'zain@fledx.ae',
      Project: 'NOON FOOD',
      BikeBrand: 'Honda 150',
      BikeOwner: 'FLEDX Delivery Service',
      WorkLocation: 'ABU DHABI',
      PIN: '1234',
      Status: 'APPROVED',
    },
    requiredKeys: ['RiderID', 'FullName'],
    aliases: {
      riderid: 'RiderID',
      'rider id': 'RiderID',
      id: 'RiderID',
      fullname: 'FullName',
      'full name': 'FullName',
      name: 'FullName',
      mobile: 'Mobile',
      phone: 'Mobile',
      email: 'Email',
      project: 'Project',
      bikebrand: 'BikeBrand',
      'bike brand': 'BikeBrand',
      bikeowner: 'BikeOwner',
      'bike owner': 'BikeOwner',
      worklocation: 'WorkLocation',
      location: 'WorkLocation',
      pin: 'PIN',
      status: 'Status',
    },
  },
  Bikes: {
    headers: ['BikeID', 'RegistrationNumber', 'BikeBrand', 'BikeModel', 'ChassisNumber', 'EngineNumber', 'CurrentKM', 'BikeStatus', 'BikeOwner', 'WorkLocation', 'MulkiyaExpiry'],
    sampleRow: {
      BikeID: 'BIKE-2001',
      RegistrationNumber: 'AD 99881',
      BikeBrand: 'Honda 150',
      BikeModel: 'CG150',
      ChassisNumber: 'CHS-2001',
      EngineNumber: 'ENG-2001',
      CurrentKM: '12500',
      BikeStatus: 'AVAILABLE',
      BikeOwner: 'FLEDX Delivery Service',
      WorkLocation: 'ABU DHABI',
      MulkiyaExpiry: '2027-06-30',
    },
    requiredKeys: ['RegistrationNumber'],
    aliases: {
      bikeid: 'BikeID',
      'bike id': 'BikeID',
      registrationnumber: 'RegistrationNumber',
      plate: 'RegistrationNumber',
      'plate no': 'RegistrationNumber',
      'registration number': 'RegistrationNumber',
      bikebrand: 'BikeBrand',
      brand: 'BikeBrand',
      bikemodel: 'BikeModel',
      model: 'BikeModel',
      chassisnumber: 'ChassisNumber',
      chassis: 'ChassisNumber',
      enginenumber: 'EngineNumber',
      engine: 'EngineNumber',
      currentkm: 'CurrentKM',
      km: 'CurrentKM',
      odometer: 'CurrentKM',
      bikestatus: 'BikeStatus',
      status: 'BikeStatus',
      bikeowner: 'BikeOwner',
      owner: 'BikeOwner',
      worklocation: 'WorkLocation',
      location: 'WorkLocation',
      mulkiyaexpiry: 'MulkiyaExpiry',
      'mulkiya expiry': 'MulkiyaExpiry',
    },
  },
  Mechanics: {
    headers: ['MechanicID', 'FullName', 'Mobile', 'Email', 'Workshop', 'Specialization', 'Role', 'PIN'],
    sampleRow: {
      MechanicID: 'MECH-201',
      FullName: 'Tariq Hassan',
      Mobile: '+971509876543',
      Email: 'tariq@fledx.ae',
      Workshop: 'Abu Dhabi Main Bay',
      Specialization: 'Engine Oil & Brakes',
      Role: 'OIL_CHANGE_MECHANIC',
      PIN: '123456',
    },
    requiredKeys: ['FullName'],
    aliases: {
      mechanicid: 'MechanicID',
      'mechanic id': 'MechanicID',
      fullname: 'FullName',
      name: 'FullName',
      mobile: 'Mobile',
      phone: 'Mobile',
      email: 'Email',
      workshop: 'Workshop',
      specialization: 'Specialization',
      role: 'Role',
      pin: 'PIN',
      password: 'PIN',
    },
  },
  Oil_Change_Parts: {
    headers: ['Part_Name', 'Part_Code', 'Category', 'Bike_Brand', 'Description', 'Unit_Price_AED', 'Active_Status'],
    sampleRow: {
      Part_Name: 'Engine Oil 10W-40 Full Synthetic (1L)',
      Part_Code: 'OIL-10W40-1L',
      Category: 'Engine Oil',
      Bike_Brand: 'Saniya',
      Description: 'Approved synthetic motorcycle oil',
      Unit_Price_AED: '35',
      Active_Status: 'ACTIVE',
    },
    requiredKeys: ['Part_Name', 'Unit_Price_AED'],
    aliases: {
      part_name: 'Part_Name',
      partname: 'Part_Name',
      name: 'Part_Name',
      part_code: 'Part_Code',
      partcode: 'Part_Code',
      code: 'Part_Code',
      category: 'Category',
      bike_brand: 'Bike_Brand',
      bikebrand: 'Bike_Brand',
      brand: 'Bike_Brand',
      compatibility: 'Bike_Brand',
      bike: 'Bike_Brand',
      description: 'Description',
      unit_price_aed: 'Unit_Price_AED',
      price: 'Unit_Price_AED',
      'unit price': 'Unit_Price_AED',
      active_status: 'Active_Status',
      status: 'Active_Status',
    },
  },
  Penalty_Records: {
    headers: ['RiderID', 'RiderName', 'BikeID', 'RegistrationNumber', 'ProposedAmount', 'Reason', 'Source'],
    sampleRow: {
      RiderID: 'FLD-1001',
      RiderName: 'Ahmed Khan',
      BikeID: 'BIKE-1001',
      RegistrationNumber: 'AD 12345',
      ProposedAmount: '150',
      Reason: 'Traffic Speeding Fine',
      Source: 'BULK_IMPORT',
    },
    requiredKeys: ['RiderID', 'ProposedAmount', 'Reason'],
    aliases: {
      riderid: 'RiderID',
      'rider id': 'RiderID',
      ridername: 'RiderName',
      bikeid: 'BikeID',
      registrationnumber: 'RegistrationNumber',
      plate: 'RegistrationNumber',
      proposedamount: 'ProposedAmount',
      amount: 'ProposedAmount',
      finalamount: 'ProposedAmount',
      reason: 'Reason',
      source: 'Source',
    },
  },
  Projects: {
    headers: ['ProjectName', 'IsActive'],
    sampleRow: { ProjectName: 'CAREEM FOOD', IsActive: 'TRUE' },
    requiredKeys: ['ProjectName'],
    aliases: { projectname: 'ProjectName', name: 'ProjectName', project: 'ProjectName', isactive: 'IsActive' },
  },
  Bike_Brands: {
    headers: ['BrandName', 'IsActive'],
    sampleRow: { BrandName: 'Yamaha 150', IsActive: 'TRUE' },
    requiredKeys: ['BrandName'],
    aliases: { brandname: 'BrandName', name: 'BrandName', brand: 'BrandName', isactive: 'IsActive' },
  },
  Bike_Owners: {
    headers: ['OwnerName', 'IsActive'],
    sampleRow: { OwnerName: 'FLEDX Fleet Leasing', IsActive: 'TRUE' },
    requiredKeys: ['OwnerName'],
    aliases: { ownername: 'OwnerName', name: 'OwnerName', owner: 'OwnerName', isactive: 'IsActive' },
  },
  Work_Locations: {
    headers: ['LocationName', 'IsActive'],
    sampleRow: { LocationName: 'MUSSAFAH M-24', IsActive: 'TRUE' },
    requiredKeys: ['LocationName'],
    aliases: { locationname: 'LocationName', name: 'LocationName', location: 'LocationName', isactive: 'IsActive' },
  },
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      resolve(raw.includes(',') ? raw.split(',')[1] : raw);
    };
    reader.onerror = () => reject(new Error(`Failed to read file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const BulkDataImportModal: React.FC<BulkDataImportModalProps> = ({
  moduleName,
  moduleLabel,
  token,
  onClose,
  onImportSuccess,
}) => {
  const isDocsMode = moduleName === 'Documents';
  const templateMeta = !isDocsMode ? MODULE_TEMPLATES[moduleName] : null;

  const [pastedData, setPastedData] = useState('');
  const [sourceType, setSourceType] = useState<'XLSX' | 'CSV' | 'GOOGLE_SHEETS_PASTE'>('CSV');
  const [duplicateMode, setDuplicateMode] = useState<'SKIP' | 'UPDATE'>('SKIP');
  const [previewRows, setPreviewRows] = useState<Array<Record<string, string>>>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<Array<{ rowNumber: number; error: string }>>([]);

  // Bulk document upload states
  const [docType, setDocType] = useState('MULKIYA');
  const [docExpiry, setDocExpiry] = useState('');
  const [docFiles, setDocFiles] = useState<File[]>([]);

  const normalizeRowsWithAliases = (rawHeaders: string[], rawRows: Array<Record<string, string>>) => {
    if (!templateMeta) return { hdrs: rawHeaders, rows: rawRows };
    const mappedHeaders = rawHeaders.map((h) => {
      const key = h.trim().toLowerCase();
      return templateMeta.aliases[key] || h.trim();
    });
    const normalizedRows = rawRows.map((row) => {
      const out: Record<string, string> = {};
      rawHeaders.forEach((origHeader, idx) => {
        out[mappedHeaders[idx]] = row[origHeader] ?? '';
      });
      return out;
    });
    return { hdrs: Array.from(new Set(mappedHeaders)), rows: normalizedRows };
  };

  const validationStats = useMemo(() => {
    if (!templateMeta || previewRows.length === 0) {
      return { valid: 0, invalid: 0, rowErrors: [] as Array<{ rowNumber: number; error: string }> };
    }
    let valid = 0;
    let invalid = 0;
    const rowErrors: Array<{ rowNumber: number; error: string }> = [];
    previewRows.forEach((r, idx) => {
      const missing = templateMeta.requiredKeys.filter((k) => !String(r[k] || '').trim());
      if (missing.length > 0) {
        invalid++;
        rowErrors.push({ rowNumber: idx + 1, error: `Missing: ${missing.join(', ')}` });
      } else {
        valid++;
      }
    });
    return { valid, invalid, rowErrors };
  }, [previewRows, templateMeta]);

  const handleSpreadsheetFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setImportErrors([]);

    if (file.name.toLowerCase().endsWith('.xlsx')) {
      try {
        setSourceType('XLSX');
        const parsed = await parseExcelFileToRows(file);
        const norm = normalizeRowsWithAliases(parsed.headers, parsed.rows);
        setHeaders(norm.hdrs);
        setPreviewRows(norm.rows);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to parse Excel (.xlsx) workbook.');
      }
      return;
    }

    setSourceType('CSV');
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = String(event.target?.result || '');
      setPastedData(text);
      parseCsvText(text, 'CSV');
    };
    reader.readAsText(file);
  };

  const parseCsvText = (text: string, src: 'CSV' | 'GOOGLE_SHEETS_PASTE' = 'GOOGLE_SHEETS_PASTE') => {
    setErrorMsg(null);
    setImportErrors([]);
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      setErrorMsg('File or pasted text must contain a header row and at least one data row.');
      setPreviewRows([]);
      setHeaders([]);
      return;
    }

    const firstLine = lines[0];
    const sep = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
    const rawHeaders = firstLine.split(sep).map((h) => h.trim().replace(/^["']|["']$/g, ''));

    const parsed: Array<Record<string, string>> = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].split(sep).map((v) => v.trim().replace(/^["']|["']$/g, ''));
      const rowObj: Record<string, string> = {};
      for (let c = 0; c < rawHeaders.length; c++) {
        rowObj[rawHeaders[c]] = vals[c] || '';
      }
      parsed.push(rowObj);
    }

    const norm = normalizeRowsWithAliases(rawHeaders, parsed);
    setSourceType(firstLine.includes('\t') ? 'GOOGLE_SHEETS_PASTE' : src);
    setHeaders(norm.hdrs);
    setPreviewRows(norm.rows);
  };

  const handleConfirmImport = async () => {
    if (importing) return;
    if (isDocsMode) {
      if (docFiles.length === 0) return;
      setImporting(true);
      setErrorMsg(null);
      try {
        const filesPayload = await Promise.all(
          docFiles.map(async (f) => ({
            FileName: f.name,
            MimeType: f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
            Base64Data: await readFileAsBase64(f),
            DocumentType: docType,
            ExpiryDate: docExpiry,
          }))
        );
        const res = await callFledxApi<{ uploadedCount: number }>(
          'bulkUploadDocuments',
          { token, files: filesPayload },
          'admin'
        );
        if (res.success) {
          setSuccessMsg(res.message || `Uploaded ${filesPayload.length} document(s).`);
          setTimeout(() => {
            onImportSuccess();
            onClose();
          }, 1100);
        } else {
          setErrorMsg(res.message || 'Bulk document upload failed.');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Bulk document upload failed.');
      } finally {
        setImporting(false);
      }
      return;
    }

    if (previewRows.length === 0) return;
    setImporting(true);
    setErrorMsg(null);
    setImportErrors([]);
    try {
      const res = await callFledxApi<{
        importedCount: number;
        updatedCount?: number;
        skippedCount?: number;
        failedCount?: number;
        errors?: Array<{ rowNumber: number; error: string }>;
      }>(
        'bulkImportData',
        {
          token,
          targetModule: moduleName,
          duplicateMode,
          sourceType,
          rows: previewRows,
        },
        'admin'
      );
      if (res.success) {
        if (res.data?.errors?.length) setImportErrors(res.data.errors);
        setSuccessMsg(res.message || `Successfully imported into ${moduleLabel}!`);
        setTimeout(() => {
          onImportSuccess();
          if (!res.data?.errors?.length) onClose();
        }, 1200);
      } else {
        setErrorMsg(res.message || 'Bulk import failed on backend.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network request failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-5 text-[#102139]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#16C5AC]/15 text-[#0F9B87] flex items-center justify-center font-bold">
              {isDocsMode ? <FileUp className="w-5 h-5" /> : <FileSpreadsheet className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-display text-lg font-bold">
                {isDocsMode ? 'Bulk Document Upload (Private Storage)' : `Bulk Import ${moduleLabel} (Excel .xlsx / CSV / Google Sheets)`}
              </h3>
              <p className="text-xs text-slate-500">
                {isDocsMode
                  ? 'Upload multiple Mulkiya, Emirates ID, License or Passport PDFs/images named with RiderID or Bike Plate (e.g. FLD-1001_ID.pdf or AD12345_Mulkiya.pdf).'
                  : 'Download a template, upload .xlsx/.csv, or paste rows directly from Google Sheets / Excel.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-semibold">
            <Check className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {isDocsMode ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Document Category</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="MULKIYA">Mulkiya (Auto-links to Bike)</option>
                  <option value="EMIRATES_ID">Emirates ID</option>
                  <option value="DRIVING_LICENSE">Driving License</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="OTHER">Other Document</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Optional Shared Expiry Date</label>
                <input
                  type="date"
                  value={docExpiry}
                  onChange={(e) => setDocExpiry(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Select Multiple Files (PDF / JPG / PNG / WebP, max 5MB each)</label>
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setDocFiles(Array.from(e.target.files || []))}
                className="block w-full text-xs text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#102139] file:text-white hover:file:bg-[#193256] cursor-pointer"
              />
            </div>

            {docFiles.length > 0 && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 max-h-40 overflow-y-auto space-y-1 text-xs">
                {docFiles.map((f, i) => (
                  <div key={i} className="flex items-center justify-between font-mono-num">
                    <span className="truncate">{f.name}</span>
                    <span className="text-slate-500">{Math.round(f.size / 1024)} KB</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {templateMeta && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-600">
                  <b>Expected Columns:</b>{' '}
                  <span className="font-mono-num text-[11px]">{templateMeta.headers.join(', ')}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadExcelWorkbook(
                        [{ name: moduleName, headers: templateMeta.headers, rows: [templateMeta.sampleRow] }],
                        `FLEDX_${moduleName}_Template.xlsx`
                      )
                    }
                    className="px-3 h-8 rounded-lg bg-[#102139] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-[#16C5AC]" />
                    Excel Template (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvRows(templateMeta.headers, [templateMeta.sampleRow], `FLEDX_${moduleName}_Template.csv`)
                    }
                    className="px-3 h-8 rounded-lg border border-slate-300 bg-white text-[#102139] text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV Template
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">1. Upload Excel (.xlsx) or CSV File</label>
                <input
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  onChange={handleSpreadsheetFileUpload}
                  className="block w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#102139] file:text-white hover:file:bg-[#193256] cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Duplicate Handling Mode</label>
                <select
                  value={duplicateMode}
                  onChange={(e) => setDuplicateMode(e.target.value === 'UPDATE' ? 'UPDATE' : 'SKIP')}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="SKIP">Skip Existing Duplicates (Safe Default)</option>
                  <option value="UPDATE">Update Existing Matching Records</option>
                </select>
              </div>
            </div>

            <div className="relative flex py-0.5 items-center">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="flex-shrink mx-4 text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
                Or Paste Rows Directly from Excel / Google Sheets
              </span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            <div>
              <textarea
                rows={4}
                value={pastedData}
                onChange={(e) => {
                  setPastedData(e.target.value);
                  parseCsvText(e.target.value, 'GOOGLE_SHEETS_PASTE');
                }}
                placeholder="Paste header row + data rows from Google Sheets or Excel..."
                className="w-full rounded-2xl border border-slate-300 p-3 text-xs font-mono-num focus:border-[#16C5AC] focus:outline-none"
              />
            </div>

            {previewRows.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs font-bold">
                    <span className="text-[#102139]">Parsed: {previewRows.length}</span>
                    <span className="text-emerald-700">Valid: {validationStats.valid}</span>
                    {validationStats.invalid > 0 && <span className="text-red-600">Invalid: {validationStats.invalid}</span>}
                  </div>
                  {(validationStats.rowErrors.length > 0 || importErrors.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        const combined = importErrors.length > 0 ? importErrors : validationStats.rowErrors;
                        downloadCsvRows(['rowNumber', 'error'], combined, `FLEDX_${moduleName}_Import_Errors.csv`);
                      }}
                      className="px-3 h-7 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      Download Error Report CSV
                    </button>
                  )}
                </div>

                <div className="max-h-44 overflow-auto rounded-2xl border border-slate-200 bg-slate-50 p-2">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        {headers.map((h) => (
                          <th key={h} className="p-1.5 font-bold whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.slice(0, 10).map((row, idx) => (
                        <tr key={idx} className="border-b border-slate-100/60">
                          {headers.map((h) => (
                            <td key={h} className="p-1.5 font-mono-num truncate max-w-[140px]">
                              {row[h] || ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {previewRows.length > 10 && (
                    <p className="text-[10px] text-slate-400 text-center mt-2 italic">
                      + {previewRows.length - 10} more rows...
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-5 h-11 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || (isDocsMode ? docFiles.length === 0 : previewRows.length === 0)}
            onClick={handleConfirmImport}
            className="px-6 h-11 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-extrabold flex items-center gap-2 hover:bg-[#13b099] disabled:opacity-50 shadow-sm"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>
              {importing
                ? 'Saving to Central Database...'
                : isDocsMode
                ? `Upload ${docFiles.length} Document(s)`
                : `Import ${previewRows.length} Records`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
