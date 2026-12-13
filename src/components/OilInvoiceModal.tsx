import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, FileText, Image as ImageIcon, Paperclip, X } from 'lucide-react';
import { fetchSecureFileBlobUrl, getSecureFileUrl } from '../services/fledxClient.ts';
import MulkiyaDocumentViewer from './MulkiyaDocumentViewer.tsx';

interface OilInvoiceModalProps {
  invoiceData: Record<string, unknown>;
  tokenScope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic';
  onClose: () => void;
}

interface ParsedPartLine {
  Part_ID: string;
  Part_Name_Snapshot: string;
  Category_Snapshot: string;
  Quantity: number;
  Unit_Price_Snapshot_AED: number;
  Line_Total_AED: number;
}

const DEFAULT_AVATAR = '/assets/images/rider_avatar_default_1794775314769.jpg';

const fmtAed = (n: number) => `${Number.isFinite(n) ? n.toFixed(2) : '0.00'} AED`;

export const OilInvoiceModal: React.FC<OilInvoiceModalProps> = ({
  invoiceData,
  tokenScope,
  onClose,
}) => {
  const [savingPng, setSavingPng] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [oilMechPhotoUrl, setOilMechPhotoUrl] = useState('');
  const [activeViewerFile, setActiveViewerFile] = useState<{
    fileId: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  const reqId = String(invoiceData.Request_ID || invoiceData.RequestID || '');
  const invRec =
    invoiceData.InvoiceRecord && typeof invoiceData.InvoiceRecord === 'object'
      ? (invoiceData.InvoiceRecord as Record<string, unknown>)
      : null;
  const invoiceNo = String(
    invoiceData.Invoice_Number ||
      invoiceData.InvoiceNumber ||
      invRec?.Invoice_Number ||
      reqId
  );
  const wfStatus = String(invoiceData.Workflow_Status || invoiceData.RequestStatus || 'COMPLETED').toUpperCase();
  const prevKm = Number(invoiceData.Last_Approved_Service_KM ?? invoiceData.PreviousServiceKM ?? 0);
  const submittedKm = Number(invoiceData.Submitted_Current_KM ?? invoiceData.SubmittedKM ?? 0);
  const actualKm = Number(invoiceData.Actual_Service_KM || invRec?.Actual_Service_KM || submittedKm);
  const kmDiff = Number(invoiceData.KM_Difference ?? invoiceData.DrivenKM ?? Math.max(0, submittedKm - prevKm));
  const serviceDate = String(
    invoiceData.Service_Completion_Date ||
      invRec?.Service_Date ||
      invoiceData.Final_Approval_Date ||
      invoiceData.ApprovalDate ||
      invoiceData.Request_Date ||
      ''
  );
  const oilType = String(invoiceData.Oil_Type || 'Standard Engine Oil');
  const oilQty = String(invoiceData.Oil_Quantity || '-');
  const remarks = String(invoiceData.Service_Remarks || '-');
  const mechName = String(
    invoiceData.MechanicName ||
      invoiceData.Mechanic_Name ||
      invRec?.Mechanic_Name ||
      invoiceData.Mechanic_ID ||
      '-'
  );
  const mechId = String(invoiceData.Mechanic_ID || invRec?.Mechanic_ID || '');
  const finalAdmin = String(
    invoiceData.Final_Admin_ID ||
      invRec?.Verified_By ||
      invoiceData.Admin_ID ||
      invoiceData.ApprovedBy ||
      'FLEDX Admin'
  );
  const invoiceFileId = String(
    invoiceData.Invoice_Drive_File_ID ||
      invoiceData.InvoiceDriveFileID ||
      invRec?.Receipt_Drive_File_ID ||
      ''
  );
  const photoFileId = String(invoiceData.RiderPhotoFileID || '');

  const attachedFiles = useMemo(() => {
    const out: Array<{ fileId: string; fileName: string; fileType: string; driveFileId: string }> = [];
    const seen = new Set<string>();
    const rawArr = Array.isArray(invoiceData.AttachedFiles)
      ? (invoiceData.AttachedFiles as Array<Record<string, unknown>>)
      : [];
    for (const item of rawArr) {
      const fid = String(item.File_ID || item.fileId || item.Drive_File_ID || '').trim();
      if (!fid || seen.has(fid)) continue;
      seen.add(fid);
      out.push({
        fileId: fid,
        fileName: String(item.FILE_NAME || item.File_Name || fid),
        fileType: String(item.FILE_TYPE || item.File_Type || ''),
        driveFileId: String(item.DRIVE_FILE_ID || item.Drive_File_ID || ''),
      });
    }
    if (invoiceFileId && !seen.has(invoiceFileId)) {
      seen.add(invoiceFileId);
      out.push({
        fileId: invoiceFileId,
        fileName: `Receipt (${invoiceNo})`,
        fileType: 'OIL_INVOICE',
        driveFileId: String(invoiceData.DRIVE_FILE_ID || ''),
      });
    }
    return out;
  }, [invoiceData, invoiceFileId, invoiceNo]);

  // Extract itemized parts snapshot & AED billing totals
  const partLines = useMemo<ParsedPartLine[]>(() => {
    const directUsage = Array.isArray(invoiceData.PartUsage)
      ? (invoiceData.PartUsage as Array<Record<string, unknown>>)
      : null;
    if (directUsage && directUsage.length > 0) {
      return directUsage.map((u) => ({
        Part_ID: String(u.Part_ID || ''),
        Part_Name_Snapshot: String(u.Part_Name_Snapshot || u.Part_Name || u.Part_ID || 'Part'),
        Category_Snapshot: String(u.Category_Snapshot || u.Category || 'General'),
        Quantity: Number(u.Quantity || 0),
        Unit_Price_Snapshot_AED: Number(u.Unit_Price_Snapshot_AED || 0),
        Line_Total_AED: Number(u.Line_Total_AED || 0),
      }));
    }
    const rawJson = String(invRec?.Parts_Snapshot_JSON || invoiceData.Parts_Snapshot_JSON || '').trim();
    if (!rawJson) return [];
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        return parsed.map((u: Record<string, unknown>) => ({
          Part_ID: String(u.Part_ID || ''),
          Part_Name_Snapshot: String(u.Part_Name_Snapshot || u.Part_Name || u.Part_ID || 'Part'),
          Category_Snapshot: String(u.Category_Snapshot || u.Category || 'General'),
          Quantity: Number(u.Quantity || 0),
          Unit_Price_Snapshot_AED: Number(u.Unit_Price_Snapshot_AED || 0),
          Line_Total_AED: Number(u.Line_Total_AED || 0),
        }));
      }
    } catch {
      return [];
    }
    return [];
  }, [invoiceData, invRec]);

  const partsTotalAed = Number(
    invoiceData.Parts_Total_AED ??
      invRec?.Parts_Total_AED ??
      partLines.reduce((s, p) => s + Number(p.Line_Total_AED || 0), 0)
  );
  const labourChargeAed = Number(invoiceData.Labour_Charge_AED ?? invRec?.Labour_Charge_AED ?? 0);
  const additionalChargesAed = Number(
    invoiceData.Additional_Charges_AED ?? invRec?.Additional_Charges_AED ?? 0
  );
  const discountAed = Number(invoiceData.Discount_AED ?? invRec?.Discount_AED ?? 0);
  const grandTotalAed = Number(
    invoiceData.Grand_Total_AED ??
      invRec?.Grand_Total_AED ??
      Math.max(0, partsTotalAed + labourChargeAed + additionalChargesAed - discountAed)
  );

  useEffect(() => {
    let active = true;
    let createdUrl = '';
    if (tokenScope !== 'oil-mechanic' || !photoFileId) {
      setOilMechPhotoUrl('');
      return;
    }
    fetchSecureFileBlobUrl(photoFileId, 'oil-mechanic')
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setOilMechPhotoUrl(url);
      })
      .catch(() => {
        if (active) setOilMechPhotoUrl('');
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [tokenScope, photoFileId]);

  const riderPhotoSrc =
    tokenScope === 'oil-mechanic'
      ? oilMechPhotoUrl || DEFAULT_AVATAR
      : photoFileId
      ? getSecureFileUrl(photoFileId, tokenScope)
      : DEFAULT_AVATAR;

  const primaryAttachment = attachedFiles[0] || null;

  const statusBadgeClass =
    wfStatus === 'COMPLETED'
      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
      : wfStatus === 'REJECTED' || wfStatus === 'RETURNED_FOR_CORRECTION'
      ? 'bg-red-50 border-red-300 text-red-700'
      : 'bg-amber-50 border-amber-300 text-amber-800';

  const handleSaveToGallery = async () => {
    setSavingPng(true);
    setSavedNotice('');
    try {
      const partsRowsHeight = partLines.length > 0 ? 110 + partLines.length * 46 : 75;
      const billingBoxHeight = 250;
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1480 + partsRowsHeight + billingBoxHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.fillStyle = '#F5F7FA';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#102139';
      ctx.fillRect(0, 0, canvas.width, 210);

      ctx.fillStyle = '#16C5AC';
      ctx.font = 'bold 44px sans-serif';
      ctx.fillText('FLEDX DELIVERY SERVICE', 54, 78);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 24px sans-serif';
      ctx.fillText('VERIFIED OIL CHANGE & PARTS INVOICE', 54, 122);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '21px monospace';
      ctx.fillText(`Invoice: ${invoiceNo} · Req: ${reqId}`, 54, 168);

      ctx.fillStyle = wfStatus === 'COMPLETED' ? '#DCFCE7' : '#FEF3C7';
      ctx.fillRect(54, 240, 972, 86);
      ctx.fillStyle = wfStatus === 'COMPLETED' ? '#15803D' : '#B45309';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(`STATUS: ${wfStatus.replace(/_/g, ' ')}`, 84, 294);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(54, 354, 972, 230);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.strokeRect(54, 354, 972, 230);

      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(84, 384, 170, 170, 20);
          ctx.clip();
          ctx.drawImage(img, 84, 384, 170, 170);
          ctx.restore();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = riderPhotoSrc;
      });

      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('RIDER DETAILS', 288, 398);
      ctx.fillStyle = '#102139';
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText(String(invoiceData.RiderFullName || invoiceData.Rider_Name || invoiceData.Rider_ID || ''), 288, 444);
      ctx.font = '24px monospace';
      ctx.fillStyle = '#334155';
      ctx.fillText(`Rider ID: ${String(invoiceData.Rider_ID || invoiceData.RiderID || '')}`, 288, 486);
      ctx.fillText(`Mobile:   ${String(invoiceData.RiderMobile || '-')}`, 288, 522);
      ctx.fillText(
        `Project:  ${String(invoiceData.RiderProject || '-')} · ${String(invoiceData.RiderLocation || '-')}`,
        288,
        558
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(54, 610, 972, 180);
      ctx.strokeRect(54, 610, 972, 180);
      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('BIKE DETAILS', 84, 654);
      ctx.fillStyle = '#102139';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(
        `${String(invoiceData.BikeBrand || 'Bike')} ${String(invoiceData.BikeModel || '')} — Plate: ${String(
          invoiceData.BikeRegistration || invoiceData.Registration_Number || ''
        )}`,
        84,
        700
      );
      ctx.font = '24px monospace';
      ctx.fillStyle = '#334155';
      ctx.fillText(`Bike ID: ${String(invoiceData.Bike_ID || invoiceData.BikeID || '')}`, 84, 748);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(54, 816, 972, 540);
      ctx.strokeRect(54, 816, 972, 540);
      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('VERIFIED OIL SERVICE SUMMARY', 84, 862);

      const lines: Array<[string, string, string?]> = [
        ['Last Approved Service KM', `${prevKm.toLocaleString()} KM`],
        ['Rider Submitted Current KM', `${submittedKm.toLocaleString()} KM`],
        ['KM Difference', `${kmDiff.toLocaleString()} KM`],
        ['Verified Actual Service KM', `${actualKm.toLocaleString()} KM`, '#15803D'],
        ['Service Completion Date', serviceDate || '-'],
        ['Oil Type / Quantity', `${oilType} (${oilQty})`],
        ['Mechanic', `${mechName}${mechId ? ` (${mechId})` : ''}`],
        ['Service Remarks', remarks.slice(0, 38)],
      ];

      let y = 918;
      for (const [label, val, accent] of lines) {
        ctx.fillStyle = '#475569';
        ctx.font = '22px sans-serif';
        ctx.fillText(label, 84, y);
        ctx.fillStyle = accent || '#102139';
        ctx.font = 'bold 23px monospace';
        ctx.fillText(val, 520, y);
        ctx.strokeStyle = '#F1F5F9';
        ctx.beginPath();
        ctx.moveTo(84, y + 16);
        ctx.lineTo(996, y + 16);
        ctx.stroke();
        y += 54;
      }

      // Parts breakdown card
      let cursorY = 1380;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(54, cursorY, 972, partsRowsHeight);
      ctx.strokeStyle = '#E2E8F0';
      ctx.strokeRect(54, cursorY, 972, partsRowsHeight);
      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('PARTS USED (OFFICIAL CATALOGUE SNAPSHOT)', 84, cursorY + 42);

      if (partLines.length === 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = '21px sans-serif';
        ctx.fillText('No additional replacement parts billed.', 84, cursorY + 80);
      } else {
        let py = cursorY + 86;
        for (const p of partLines) {
          ctx.fillStyle = '#102139';
          ctx.font = 'bold 21px sans-serif';
          ctx.fillText(`${p.Part_Name_Snapshot.slice(0, 30)} (${p.Category_Snapshot})`, 84, py);
          ctx.font = '21px monospace';
          ctx.fillStyle = '#475569';
          ctx.fillText(`x${p.Quantity} @ ${p.Unit_Price_Snapshot_AED.toFixed(2)}`, 570, py);
          ctx.fillStyle = '#102139';
          ctx.font = 'bold 21px monospace';
          ctx.fillText(fmtAed(p.Line_Total_AED), 835, py);
          py += 44;
        }
      }

      // Billing summary card
      cursorY += partsRowsHeight + 24;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(54, cursorY, 972, billingBoxHeight);
      ctx.strokeStyle = '#E2E8F0';
      ctx.strokeRect(54, cursorY, 972, billingBoxHeight);
      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('BILLING SUMMARY (AED)', 84, cursorY + 42);

      const billLines: Array<[string, string, boolean?]> = [
        ['Parts Total', fmtAed(partsTotalAed)],
        ['Labour Charge', fmtAed(labourChargeAed)],
        ['Additional Charges', fmtAed(additionalChargesAed)],
        ['Discount', `- ${fmtAed(discountAed)}`],
        ['GRAND TOTAL (AED)', fmtAed(grandTotalAed), true],
      ];
      let by = cursorY + 84;
      for (const [label, val, bold] of billLines) {
        ctx.fillStyle = bold ? '#0F766E' : '#475569';
        ctx.font = bold ? 'bold 25px sans-serif' : '22px sans-serif';
        ctx.fillText(label, 84, by);
        ctx.fillStyle = bold ? '#102139' : '#334155';
        ctx.font = bold ? 'bold 27px monospace' : '22px monospace';
        ctx.fillText(val, 760, by);
        by += bold ? 42 : 34;
      }

      ctx.fillStyle = '#64748B';
      ctx.font = '20px sans-serif';
      ctx.fillText(`Verified By: ${finalAdmin} · FLEDX Central Sheets Database`, 54, canvas.height - 28);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Failed to generate PNG');

      const fileName = `FLEDX-Oil-Service-${invoiceNo || reqId}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      let shared = false;
      if (typeof navigator !== 'undefined' && 'canShare' in navigator && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `FLEDX Oil Service ${invoiceNo}`,
          });
          shared = true;
          setSavedNotice('Service record shared / saved!');
        } catch {
          shared = false;
        }
      }

      if (!shared) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setSavedNotice('Service summary PNG downloaded!');
      }
    } catch (e) {
      setSavedNotice(e instanceof Error ? e.message : 'Failed to export PNG');
    } finally {
      setSavingPng(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md max-h-[92dvh] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-[#102139] text-white p-3.5 sm:p-4 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-[#16C5AC]">FLEDX VERIFIED OIL SERVICE</p>
            <h3 className="font-mono-num text-sm sm:text-base font-bold mt-0.5 break-all">{invoiceNo}</h3>
            <p className="text-[11px] text-slate-300 font-mono-num">
              Request: {reqId} · {serviceDate || String(invoiceData.Request_Date || '')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 shrink-0"
            aria-label="Close invoice"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
          {/* Status Banner */}
          <div className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-1.5 ${statusBadgeClass}`}>
            <span className="font-display text-xs font-extrabold tracking-wide">
              {wfStatus.replace(/_/g, ' ')}
            </span>
            <span className="font-mono-num text-xs font-bold">
              Verified KM: {actualKm.toLocaleString()} KM
            </span>
          </div>

          {/* Rider Details */}
          <div className="rounded-xl border border-slate-200 p-3 flex items-center gap-3 bg-slate-50">
            <img
              src={riderPhotoSrc}
              alt={String(invoiceData.RiderFullName || invoiceData.Rider_ID || '')}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-[#16C5AC] shrink-0 bg-white"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0 flex-1 text-xs space-y-0.5">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Rider Details</div>
              <div className="font-display font-bold text-sm text-[#102139] truncate">
                {String(invoiceData.RiderFullName || invoiceData.Rider_Name || invoiceData.Rider_ID || '')}
              </div>
              <div className="font-mono-num text-slate-600 break-all">
                {String(invoiceData.Rider_ID || invoiceData.RiderID || '')} · {String(invoiceData.RiderMobile || '-')}
              </div>
              <div className="text-slate-600 truncate">
                {String(invoiceData.RiderProject || '-')} · {String(invoiceData.RiderLocation || '-')}
              </div>
            </div>
          </div>

          {/* Bike Details */}
          <div className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
            <div className="text-[10px] font-bold text-slate-400 uppercase">Bike Details</div>
            <div className="font-display font-bold text-sm text-[#102139] break-words">
              {String(invoiceData.BikeBrand || 'Bike')} {String(invoiceData.BikeModel || '')} ·{' '}
              <span className="font-mono-num text-[#16C5AC]">
                {String(invoiceData.BikeRegistration || invoiceData.Registration_Number || '')}
              </span>
            </div>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1 text-slate-600">
              <div>
                Bike ID: <span className="font-mono-num font-semibold text-[#102139]">{String(invoiceData.Bike_ID || invoiceData.BikeID || '')}</span>
              </div>
              <div>
                Owner: <span className="font-semibold text-[#102139]">{String(invoiceData.BikeOwner || 'FLEDX')}</span>
              </div>
            </div>
          </div>

          {/* Verified Service Details */}
          <div className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
            <div className="text-[10px] font-bold text-slate-400 uppercase">Service &amp; Verification Breakdown</div>
            <div className="divide-y divide-slate-100">
              <div className="py-1.5 flex flex-wrap justify-between gap-1">
                <span className="text-slate-500">Last Approved Service KM</span>
                <span className="font-mono-num font-semibold text-[#102139]">{prevKm.toLocaleString()} KM</span>
              </div>
              <div className="py-1.5 flex flex-wrap justify-between gap-1">
                <span className="text-slate-500">Submitted Current KM</span>
                <span className="font-mono-num font-semibold text-[#102139]">{submittedKm.toLocaleString()} KM</span>
              </div>
              <div className="py-1.5 flex flex-wrap justify-between gap-1">
                <span className="text-slate-500">KM Difference</span>
                <span className="font-mono-num font-semibold text-[#102139]">+{kmDiff.toLocaleString()} KM</span>
              </div>
              <div className="py-1.5 flex flex-wrap justify-between gap-1 bg-emerald-50/70 px-2 rounded-lg">
                <span className="font-bold text-emerald-900">Actual Verified Service KM</span>
                <span className="font-mono-num font-extrabold text-emerald-800">{actualKm.toLocaleString()} KM</span>
              </div>
              <div className="py-1.5 flex flex-wrap justify-between gap-1">
                <span className="text-slate-500">Service Completion Date</span>
                <span className="font-mono-num font-semibold text-[#102139]">{serviceDate || '-'}</span>
              </div>
              <div className="py-1.5 flex flex-wrap justify-between gap-1">
                <span className="text-slate-500">Oil Type / Quantity</span>
                <span className="font-semibold text-[#102139]">
                  {oilType} {oilQty !== '-' ? `· ${oilQty}` : ''}
                </span>
              </div>
              <div className="py-1.5 flex flex-wrap justify-between gap-1">
                <span className="text-slate-500">Mechanic</span>
                <span className="font-semibold text-[#102139]">
                  {mechName} {mechId ? `(${mechId})` : ''}
                </span>
              </div>
              <div className="py-1.5 space-y-0.5">
                <span className="text-slate-500 block">Service Remarks</span>
                <p className="text-[#102139] font-medium">{remarks}</p>
              </div>
            </div>
            <div className="pt-1 text-[11px] text-slate-500">
              Final Verified By: <span className="font-semibold text-[#102139]">{finalAdmin}</span>
            </div>
          </div>

          {/* Itemized Parts Used & AED Billing */}
          <div className="rounded-xl border border-slate-200 p-3 text-xs space-y-2.5 bg-slate-50/60">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-bold text-slate-500 uppercase">Parts Used &amp; Billing (AED)</div>
              <span className="text-[10px] font-semibold text-[#0F766E]">Immutable Price Snapshot</span>
            </div>

            {partLines.length > 0 ? (
              <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-100 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-1.5 px-2">Part</th>
                      <th className="py-1.5 px-2 text-center">Qty</th>
                      <th className="py-1.5 px-2 text-right">Unit AED</th>
                      <th className="py-1.5 px-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {partLines.map((pl, idx) => (
                      <tr key={`${pl.Part_ID}-${idx}`}>
                        <td className="py-1.5 px-2">
                          <div className="font-semibold text-[#102139]">{pl.Part_Name_Snapshot}</div>
                          <div className="text-[10px] text-slate-400">{pl.Category_Snapshot}</div>
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono-num font-bold text-[#102139]">
                          {pl.Quantity}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num text-slate-600">
                          {pl.Unit_Price_Snapshot_AED.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num font-bold text-[#102139]">
                          {pl.Line_Total_AED.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 italic">
                No catalogue spare parts added to this oil service.
              </div>
            )}

            <div className="space-y-1 border-t border-slate-200 pt-2">
              <div className="flex justify-between text-slate-600">
                <span>Parts Total</span>
                <span className="font-mono-num font-semibold text-[#102139]">{fmtAed(partsTotalAed)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Labour Charge</span>
                <span className="font-mono-num font-semibold text-[#102139]">{fmtAed(labourChargeAed)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Additional Charges</span>
                <span className="font-mono-num font-semibold text-[#102139]">{fmtAed(additionalChargesAed)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono-num font-semibold text-rose-700">- {fmtAed(discountAed)}</span>
              </div>
              <div className="flex justify-between items-center pt-1.5 mt-1 border-t border-slate-300">
                <span className="font-display font-extrabold text-sm text-[#102139]">Grand Total (AED)</span>
                <span className="font-mono-num font-extrabold text-base text-[#0F766E]">
                  {fmtAed(grandTotalAed)}
                </span>
              </div>
            </div>
          </div>

          {attachedFiles.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-3 text-xs space-y-2 bg-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-500 uppercase inline-flex items-center gap-1">
                  <Paperclip className="w-3 h-3 text-[#16C5AC]" />
                  Attached Files ({attachedFiles.length})
                </span>
                <span className="text-[10px] text-slate-400">Private · Authorized Only</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {attachedFiles.map((att, idx) => (
                  <button
                    key={att.fileId}
                    type="button"
                    onClick={() =>
                      setActiveViewerFile({
                        fileId: att.fileId,
                        title: att.fileName || `Attachment #${idx + 1}`,
                        subtitle: `${invoiceNo} · ${att.fileType || 'Oil Record File'}`,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-[#16C5AC]/10 hover:border-[#16C5AC] text-[#102139] text-[11px] font-semibold inline-flex items-center gap-1.5 max-w-full"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#16C5AC] shrink-0" />
                    <span className="truncate max-w-[180px]">{att.fileName || att.fileId}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {savedNotice && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-slate-50 grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            disabled={savingPng}
            onClick={handleSaveToGallery}
            className="h-11 rounded-xl bg-[#102139] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#193256] disabled:opacity-50"
          >
            <ImageIcon className="w-4 h-4 text-[#16C5AC]" />
            <span>{savingPng ? 'Saving...' : 'Save Summary PNG'}</span>
          </button>
          {primaryAttachment ? (
            <button
              type="button"
              onClick={() =>
                setActiveViewerFile({
                  fileId: primaryAttachment.fileId,
                  title: primaryAttachment.fileName || `Invoice ${invoiceNo}`,
                  subtitle: `${invoiceNo} · ${reqId}`,
                })
              }
              className="h-11 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-100"
            >
              <Eye className="w-4 h-4 text-[#16C5AC]" />
              <span>
                {attachedFiles.length > 1
                  ? `View Files (${attachedFiles.length})`
                  : 'View Invoice / Receipt'}
              </span>
            </button>
          ) : (
            <div className="h-11 rounded-xl border border-slate-200 bg-slate-100 text-slate-400 text-xs font-semibold flex items-center justify-center gap-1.5">
              <FileText className="w-4 h-4" />
              <span>No Receipt Attached</span>
            </div>
          )}
        </div>
      </div>

      {activeViewerFile && (
        <MulkiyaDocumentViewer
          fileId={activeViewerFile.fileId}
          scope={tokenScope}
          title={activeViewerFile.title}
          subtitle={activeViewerFile.subtitle}
          allowDownload={true}
          onClose={() => setActiveViewerFile(null)}
        />
      )}
    </div>
  );
};
