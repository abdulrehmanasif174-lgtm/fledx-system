/**
 * FLEDX DELIVERY SERVICE — 3-Stage Request & Approval Oil Change Workflow (Apps Script)
 * Stage 1: Rider submits Current KM -> PENDING_ADMIN_APPROVAL -> Admin ACCEPT/REJECT -> APPROVED_WAITING_MECHANIC / REJECTED
 * Stage 2: Oil Change Mechanic accepts -> MECHANIC_ACCEPTED -> starts -> SERVICE_IN_PROGRESS -> completes with invoice -> COMPLETED_PENDING_ADMIN_VERIFICATION
 * Stage 3: Admin Final Verification -> COMPLETED (updates Last Approved KM) / RETURNED_FOR_CORRECTION
 */

var ACTIVE_OIL_STATUSES_ = {
  PENDING_ADMIN_APPROVAL: true,
  APPROVED_WAITING_MECHANIC: true,
  MECHANIC_ACCEPTED: true,
  SERVICE_IN_PROGRESS: true,
  COMPLETED_PENDING_ADMIN_VERIFICATION: true,
  RETURNED_FOR_CORRECTION: true
};

function normalizePlate_(val) {
  return String(val || '').replace(/\s+/g, '').toUpperCase();
}

function mapLegacyOilStatus_(raw) {
  var s = String(raw || '').trim().toUpperCase();
  if (s === 'PENDING') return 'PENDING_ADMIN_APPROVAL';
  if (s === 'APPROVED') return 'COMPLETED';
  return s || 'PENDING_ADMIN_APPROVAL';
}

function findOilRowById_(reqId) {
  var rows = getAllRows_(FLEDX_SHEETS.OIL_CHANGE);
  var target = String(reqId || '').trim();
  for (var i = 0; i < rows.length; i++) {
    var id = String(rows[i].Request_ID || rows[i].RequestID || '').trim();
    if (id === target) return rows[i];
  }
  return null;
}

function enrichOilChangeRow_(raw) {
  var riders = getAllRows_(FLEDX_SHEETS.RIDERS);
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
  var mechs = getAllRows_(FLEDX_SHEETS.MECHANICS);

  var reqId = String(raw.Request_ID || raw.RequestID || '').trim();
  var riderId = String(raw.Rider_ID || raw.RiderID || '').trim();
  var bikeId = String(raw.Bike_ID || raw.BikeID || '').trim();
  var wf = mapLegacyOilStatus_(raw.Workflow_Status || raw.RequestStatus);
  var mechId = String(raw.Mechanic_ID || '').trim().toUpperCase();

  var rider = riders.filter(function (r) { return String(r.RiderID).toUpperCase() === riderId.toUpperCase(); })[0] || {};
  var bike = bikes.filter(function (b) { return String(b.BikeID).toUpperCase() === bikeId.toUpperCase(); })[0] || {};
  var mech = mechId ? (mechs.filter(function (m) { return String(m.MechanicID).toUpperCase() === mechId; })[0] || {}) : {};

  var submittedKm = Number(raw.Submitted_Current_KM !== undefined && raw.Submitted_Current_KM !== '' ? raw.Submitted_Current_KM : (raw.SubmittedKM || 0));
  var lastApprovedKm = Number(raw.Last_Approved_Service_KM !== undefined && raw.Last_Approved_Service_KM !== '' ? raw.Last_Approved_Service_KM : (raw.PreviousServiceKM || 0));
  var diffKm = Number(raw.KM_Difference !== undefined && raw.KM_Difference !== '' ? raw.KM_Difference : Math.max(0, submittedKm - lastApprovedKm));
  var invoiceFileId = String(raw.Invoice_Drive_File_ID || raw.InvoiceDriveFileID || '');

  return {
    Request_ID: reqId,
    RequestID: reqId,
    Rider_ID: riderId,
    RiderID: riderId,
    Rider_Name: String(raw.Rider_Name || raw.RiderName || rider.FullName || riderId),
    RiderName: String(raw.Rider_Name || raw.RiderName || rider.FullName || riderId),
    Bike_ID: bikeId,
    BikeID: bikeId,
    Registration_Number: String(raw.Registration_Number || raw.RegistrationNumber || bike.RegistrationNumber || ''),
    RegistrationNumber: String(raw.Registration_Number || raw.RegistrationNumber || bike.RegistrationNumber || ''),
    Submitted_Current_KM: submittedKm,
    SubmittedKM: submittedKm,
    Last_Approved_Service_KM: lastApprovedKm,
    PreviousServiceKM: lastApprovedKm,
    KM_Difference: diffKm,
    DrivenKM: diffKm,
    Request_Date: String(raw.Request_Date || ''),
    Request_Time: String(raw.Request_Time || ''),
    RequestDate: String(raw.Request_Date ? (raw.Request_Date + ' ' + (raw.Request_Time || '')) : (raw.RequestDate || '')),
    Admin_Status: String(raw.Admin_Status || (wf === 'PENDING_ADMIN_APPROVAL' ? 'PENDING' : (wf === 'REJECTED' ? 'REJECTED' : 'APPROVED'))),
    Admin_ID: String(raw.Admin_ID || raw.ApprovedBy || ''),
    Admin_Approval_Date: String(raw.Admin_Approval_Date || raw.ApprovalDate || ''),
    Rejection_Reason: String(raw.Rejection_Reason || ''),
    Mechanic_ID: mechId,
    Mechanic_Name: String(raw.Mechanic_Name || mech.FullName || ''),
    Mechanic_Assigned_Date: String(raw.Mechanic_Assigned_Date || ''),
    Service_Start_Time: String(raw.Service_Start_Time || ''),
    Actual_Service_KM: raw.Actual_Service_KM !== undefined && raw.Actual_Service_KM !== '' ? Number(raw.Actual_Service_KM) : '',
    Service_Completion_Date: String(raw.Service_Completion_Date || ''),
    Oil_Type: String(raw.Oil_Type || ''),
    Oil_Quantity: String(raw.Oil_Quantity || ''),
    Service_Remarks: String(raw.Service_Remarks || ''),
    Invoice_Drive_File_ID: invoiceFileId,
    InvoiceDriveFileID: invoiceFileId,
    Final_Admin_Status: String(raw.Final_Admin_Status || (wf === 'COMPLETED' ? 'APPROVED' : (wf === 'RETURNED_FOR_CORRECTION' ? 'REJECTED' : 'PENDING'))),
    Final_Admin_ID: String(raw.Final_Admin_ID || ''),
    Final_Approval_Date: String(raw.Final_Approval_Date || ''),
    Final_Rejection_Reason: String(raw.Final_Rejection_Reason || ''),
    Updated_At: String(raw.Updated_At || ''),
    Workflow_Status: wf,
    RequestStatus: wf,
    InvoiceNumber: String(raw.Invoice_Number || raw.InvoiceNumber || ''),
    Invoice_Number: String(raw.Invoice_Number || raw.InvoiceNumber || ''),
    Invoice_ID: String(raw.Invoice_ID || ''),
    Parts_Total_AED: Number(raw.Parts_Total_AED || 0),
    Labour_Charge_AED: Number(raw.Labour_Charge_AED || 0),
    Additional_Charges_AED: Number(raw.Additional_Charges_AED || 0),
    Discount_AED: Number(raw.Discount_AED || 0),
    Grand_Total_AED: Number(raw.Grand_Total_AED || 0),
    PartUsage: getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PART_USAGE).filter(function (u) {
      return String(u.Request_ID || '').trim() === reqId;
    }),
    InvoiceRecord: getAllRows_(FLEDX_SHEETS.OIL_CHANGE_INVOICES).filter(function (inv) {
      return String(inv.Request_ID || '').trim() === reqId;
    })[0] || null,
    OtherPartRequests: getAllRows_(FLEDX_SHEETS.OTHER_PART_REQUESTS).filter(function (op) {
      return String(op.Request_ID || '').trim() === reqId;
    }),
    RiderFullName: rider.FullName || raw.Rider_Name || riderId,
    RiderMobile: rider.Mobile || '',
    RiderProject: rider.Project || '',
    RiderLocation: rider.WorkLocation || '',
    RiderPhotoFileID: rider.ProfilePhotoFileID || '',
    BikeBrand: bike.BikeBrand || '',
    BikeModel: bike.BikeModel || '',
    BikeOwner: bike.BikeOwner || '',
    BikeLocation: bike.WorkLocation || '',
    BikeRegistration: bike.RegistrationNumber || raw.Registration_Number || '',
    MechanicName: mech.FullName || raw.Mechanic_Name || '',
    MechanicMobile: mech.Mobile || '',
    MechanicWorkshop: mech.Workshop || ''
  };
}

function resolveLatestBaseline_(bikeId, registrationNumber, currentBikeKm) {
  var targetPlate = normalizePlate_(registrationNumber);
  var candidates = [];

  var baselineRows = getAllRows_(FLEDX_SHEETS.OIL_BASELINE_KM);
  for (var i = 0; i < baselineRows.length; i++) {
    var entry = baselineRows[i];
    var matches = (targetPlate && normalizePlate_(entry.RegistrationNumber) === targetPlate) || (bikeId && entry.BikeID === bikeId);
    if (!matches) continue;
    var dStr = String(entry.ServiceDate || entry.CreatedAt || todayDubai_()).slice(0, 10);
    candidates.push({
      km: Number(entry.OldKM || 0),
      dateOnly: dStr,
      timestamp: String(entry.CreatedAt || dStr + ' 00:00:00'),
      source: 'BASELINE_SHEET',
      notes: String(entry.Notes || '')
    });
  }

  var oilRows = getAllRows_(FLEDX_SHEETS.OIL_CHANGE);
  for (var j = 0; j < oilRows.length; j++) {
    var row = oilRows[j];
    var wf = mapLegacyOilStatus_(row.Workflow_Status || row.RequestStatus);
    if (wf !== 'COMPLETED') continue; // Strictly ONLY final-verified COMPLETED records
    var rowPlate = normalizePlate_(row.Registration_Number || row.RegistrationNumber);
    var matchesOil = (targetPlate && rowPlate === targetPlate) || (bikeId && String(row.Bike_ID || row.BikeID) === bikeId);
    if (!matchesOil) continue;
    var verifiedKm = Number(row.Actual_Service_KM || row.Submitted_Current_KM || row.SubmittedKM || 0);
    var tsStr = String(row.Final_Approval_Date || row.Service_Completion_Date || row.ApprovalDate || nowDubai_());
    candidates.push({
      km: verifiedKm,
      dateOnly: tsStr.slice(0, 10),
      timestamp: tsStr,
      source: 'APPROVED_OIL',
      notes: 'Verified service ' + (row.Request_ID || row.RequestID)
    });
  }

  if (candidates.length === 0) {
    return { km: Number(currentBikeKm || 0), date: todayDubai_(), source: 'BIKE_DEFAULT', notes: 'Bike default odometer' };
  }

  candidates.sort(function (a, b) {
    if (a.dateOnly !== b.dateOnly) return b.dateOnly.localeCompare(a.dateOnly);
    if (a.timestamp !== b.timestamp) return b.timestamp.localeCompare(a.timestamp);
    return b.km - a.km;
  });

  var latest = candidates[0];
  return { km: latest.km, date: latest.dateOnly, source: latest.source, notes: latest.notes };
}

function computeOilThresholds_(bikeId, registrationNumber, currentBikeKm) {
  var settings = getSettingsMap_();
  var allowDuplicate = String(settings.ALLOW_DUPLICATE_OIL_REQUESTS || 'FALSE').toUpperCase() === 'TRUE';
  var baseline = resolveLatestBaseline_(bikeId, registrationNumber, currentBikeKm);
  var targetPlate = normalizePlate_(registrationNumber);

  var oilRows = getAllRows_(FLEDX_SHEETS.OIL_CHANGE).filter(function (r) {
    var rBikeId = String(r.Bike_ID || r.BikeID || '');
    var rPlate = normalizePlate_(r.Registration_Number || r.RegistrationNumber);
    return rBikeId === bikeId || (targetPlate && rPlate === targetPlate);
  });

  var activeRow = null;
  for (var i = oilRows.length - 1; i >= 0; i--) {
    var wf = mapLegacyOilStatus_(oilRows[i].Workflow_Status || oilRows[i].RequestStatus);
    if (ACTIVE_OIL_STATUSES_[wf]) {
      activeRow = oilRows[i];
      break;
    }
  }

  return {
    lastApprovedKm: baseline.km,
    lastApprovedDate: baseline.date,
    baselineSource: baseline.source,
    baselineNotes: baseline.notes,
    allowDuplicateRequests: allowDuplicate,
    hasActiveRequest: Boolean(activeRow),
    hasPendingRequest: Boolean(activeRow),
    activeRequest: activeRow ? enrichOilChangeRow_(activeRow) : null,
    currency: settings.CURRENCY || 'AED'
  };
}

function handleGetOilChangeStatus_(payload) {
  var ctx = requireRiderSession_(payload);
  var bike = getActiveBikeForRider_(ctx.rider.RiderID);
  if (!bike) {
    return jsonOk_('No active bike assigned.', { hasBike: false, rider: sanitizeRider_(ctx.rider) });
  }
  var rules = computeOilThresholds_(bike.BikeID, bike.RegistrationNumber, bike.CurrentKM);
  return jsonOk_('Oil change status loaded.', {
    hasBike: true,
    rider: sanitizeRider_(ctx.rider),
    bike: bike,
    rules: rules
  });
}

function handleSubmitOilChangeRequest_(payload) {
  var ctx = requireRiderSession_(payload);
  var rawKm = payload.Submitted_Current_KM !== undefined ? payload.Submitted_Current_KM : payload.SubmittedKM;
  var submittedKm = Number(rawKm);
  if (rawKm === '' || rawKm === undefined || rawKm === null || isNaN(submittedKm) || submittedKm < 0) {
    return jsonErr_('Please enter a valid numeric current KM.');
  }

  return withLock_(function () {
    var bike = getActiveBikeForRider_(ctx.rider.RiderID);
    if (!bike) {
      return jsonErr_('No active bike assigned to your account.');
    }
    if (payload.BikeID && String(payload.BikeID).trim().toUpperCase() !== String(bike.BikeID).toUpperCase()) {
      return jsonErr_('FORBIDDEN: You can only request an oil change for your currently assigned bike.');
    }
    var rules = computeOilThresholds_(bike.BikeID, bike.RegistrationNumber, bike.CurrentKM);
    if (rules.hasActiveRequest && !rules.allowDuplicateRequests) {
      return jsonErr_('An active oil change request already exists for this bike.');
    }
    if (submittedKm < rules.lastApprovedKm) {
      return jsonErr_('Current KM (' + submittedKm + ') cannot be lower than Last Approved Oil Change KM (' + rules.lastApprovedKm + ').');
    }

    var delta = submittedKm - rules.lastApprovedKm;
    var now = nowDubai_();
    var reqDate = now.slice(0, 10);
    var reqTime = now.slice(11, 19);
    var reqId = generateId_('OIL');

    appendRowObj_(FLEDX_SHEETS.OIL_CHANGE, {
      Request_ID: reqId,
      Rider_ID: ctx.rider.RiderID,
      Bike_ID: bike.BikeID,
      Submitted_Current_KM: submittedKm,
      Last_Approved_Service_KM: rules.lastApprovedKm,
      KM_Difference: delta,
      Request_Date: reqDate,
      Request_Time: reqTime,
      Admin_Status: 'PENDING',
      Admin_ID: '',
      Admin_Approval_Date: '',
      Rejection_Reason: '',
      Mechanic_ID: '',
      Mechanic_Assigned_Date: '',
      Service_Start_Time: '',
      Actual_Service_KM: '',
      Service_Completion_Date: '',
      Oil_Type: '',
      Oil_Quantity: '',
      Service_Remarks: '',
      Invoice_Drive_File_ID: '',
      Final_Admin_Status: 'PENDING',
      Final_Admin_ID: '',
      Final_Approval_Date: '',
      Final_Rejection_Reason: '',
      Updated_At: now,
      Workflow_Status: 'PENDING_ADMIN_APPROVAL',
      Rider_Name: ctx.rider.FullName,
      Registration_Number: bike.RegistrationNumber,
      Mechanic_Name: '',
      Invoice_Number: ''
    });

    createNotification_('ADMIN', 'New Oil Change Request', ctx.rider.FullName + ' (' + ctx.rider.RiderID + ') requested oil change for ' + bike.RegistrationNumber + ' at ' + submittedKm + ' KM.', 'ADMIN_OIL_REQUEST');
    logActivity_('RIDER', ctx.rider.RiderID, 'OIL_CHANGE_REQUEST', 'Submitted ' + reqId + ' at ' + submittedKm + ' KM (PENDING_ADMIN_APPROVAL).');
    return jsonOk_('Oil change approval request sent to Admin.', {
      Request_ID: reqId,
      Workflow_Status: 'PENDING_ADMIN_APPROVAL'
    });
  });
}

function handleGetMyOilChangeRequests_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderUpper = String(ctx.rider.RiderID).toUpperCase();
  var rows = getAllRows_(FLEDX_SHEETS.OIL_CHANGE)
    .filter(function (r) {
      return String(r.Rider_ID || r.RiderID || '').toUpperCase() === riderUpper;
    })
    .map(enrichOilChangeRow_)
    .reverse();
  return jsonOk_('Oil change requests loaded.', rows);
}

function handleGetMechanicOilRequests_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  var rows = getAllRows_(FLEDX_SHEETS.OIL_CHANGE)
    .filter(function (r) {
      var wf = mapLegacyOilStatus_(r.Workflow_Status || r.RequestStatus);
      if (wf === 'PENDING_ADMIN_APPROVAL' || wf === 'REJECTED') return false;
      return String(r.Mechanic_ID || '').trim().toUpperCase() === mechId;
    })
    .map(function (r) {
      return sanitizeOilChangeForMechanic_(enrichOilChangeRow_(r));
    })
    .reverse();
  return jsonOk_('Assigned oil change jobs loaded.', rows);
}

function handleMechanicAcceptOilJob_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change request not found.');
    var wf = mapLegacyOilStatus_(oilRow.Workflow_Status || oilRow.RequestStatus);
    if (wf !== 'APPROVED_WAITING_MECHANIC') {
      return jsonErr_('Job cannot be accepted in status ' + wf + '.');
    }
    var existingMech = String(oilRow.Mechanic_ID || '').trim().toUpperCase();
    if (existingMech !== mechId) {
      return jsonErr_('FORBIDDEN: Only the assigned mechanic can accept this oil change job.');
    }
    var now = nowDubai_();
    var reqId = oilRow.Request_ID || oilRow.RequestID;
    updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
      Mechanic_ID: mechId,
      Mechanic_Name: ctx.mechanic.FullName || mechId,
      Mechanic_Assigned_Date: String(oilRow.Mechanic_Assigned_Date || now),
      Workflow_Status: 'MECHANIC_ACCEPTED',
      Updated_At: now
    });
    upsertOilMechanicAssignment_({
      requestId: reqId,
      bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
      registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
      riderId: oilRow.Rider_ID || oilRow.RiderID || '',
      mechId: mechId,
      mechName: ctx.mechanic.FullName || mechId,
      assignedBy: oilRow.Admin_ID || 'ADMIN',
      assignmentStatus: 'ACCEPTED'
    });
    createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Mechanic Accepted Oil Service', 'Mechanic ' + ctx.mechanic.FullName + ' accepted your oil change request (' + reqId + ').', 'OIL_MECHANIC_ACCEPTED');
    logActivity_(ctx.session.type, mechId, 'OIL_ACCEPT_JOB', 'Accepted oil job ' + reqId);
    return jsonOk_('Oil change job accepted.', sanitizeOilChangeForMechanic_(enrichOilChangeRow_(findOilRowById_(reqId))));
  });
}

function handleMechanicStartOilService_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change request not found.');
    if (String(oilRow.Mechanic_ID || '').trim().toUpperCase() !== mechId) {
      return jsonErr_('FORBIDDEN: Only the assigned mechanic can start this service.');
    }
    var wf = mapLegacyOilStatus_(oilRow.Workflow_Status || oilRow.RequestStatus);
    if (wf !== 'MECHANIC_ACCEPTED' && wf !== 'RETURNED_FOR_CORRECTION') {
      return jsonErr_('Service cannot be started from status ' + wf + '.');
    }
    var now = nowDubai_();
    var reqId = oilRow.Request_ID || oilRow.RequestID;
    updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
      Service_Start_Time: String(oilRow.Service_Start_Time || now),
      Workflow_Status: 'SERVICE_IN_PROGRESS',
      Updated_At: now
    });
    upsertOilMechanicAssignment_({
      requestId: reqId,
      bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
      registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
      riderId: oilRow.Rider_ID || oilRow.RiderID || '',
      mechId: mechId,
      mechName: ctx.mechanic.FullName || mechId,
      assignedBy: oilRow.Admin_ID || 'ADMIN',
      assignmentStatus: 'IN_PROGRESS'
    });
    createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Oil Change Service Started', 'Mechanic ' + ctx.mechanic.FullName + ' started oil service.', 'OIL_SERVICE_STARTED');
    logActivity_(ctx.session.type, mechId, 'OIL_START_SERVICE', 'Started oil service ' + reqId);
    return jsonOk_('Oil service started.', sanitizeOilChangeForMechanic_(enrichOilChangeRow_(findOilRowById_(reqId))));
  });
}

function handleMechanicCompleteOilService_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change request not found.');
    if (String(oilRow.Mechanic_ID || '').trim().toUpperCase() !== mechId) {
      return jsonErr_('FORBIDDEN: Only the assigned mechanic can complete this service.');
    }
    var wf = mapLegacyOilStatus_(oilRow.Workflow_Status || oilRow.RequestStatus);
    if (wf !== 'SERVICE_IN_PROGRESS' && wf !== 'RETURNED_FOR_CORRECTION') {
      return jsonErr_('Service must be started before completion (current: ' + wf + ').');
    }

    var rawActual = payload.Actual_Service_KM !== undefined ? payload.Actual_Service_KM : payload.ActualServiceKM;
    var actualKm = Number(rawActual);
    var lastApprovedKm = Number(oilRow.Last_Approved_Service_KM || oilRow.PreviousServiceKM || 0);
    if (rawActual === '' || rawActual === undefined || isNaN(actualKm) || actualKm <= 0) {
      return jsonErr_('Actual Service KM is required.');
    }
    if (actualKm < lastApprovedKm) {
      return jsonErr_('Actual Service KM (' + actualKm + ') cannot be lower than Last Approved Service KM (' + lastApprovedKm + ').');
    }

    var completionDate = String(payload.Service_Completion_Date || payload.ServiceCompletionDate || todayDubai_()).slice(0, 10);
    var oilType = String(payload.Oil_Type || payload.OilType || '').trim();
    var oilQty = String(payload.Oil_Quantity || payload.OilQuantity || '').trim();
    var remarks = String(payload.Service_Remarks || payload.ServiceRemarks || '').trim();
    if (!oilType) return jsonErr_('Oil type/grade is required.');
    if (!remarks) return jsonErr_('Service remarks are required.');

    var rawPartsUsed = Array.isArray(payload.PartsUsed)
      ? payload.PartsUsed
      : (Array.isArray(payload.Parts_Used) ? payload.Parts_Used : []);
    var labourCharge = Math.max(0, roundAed_(payload.Labour_Charge_AED !== undefined ? payload.Labour_Charge_AED : payload.LabourChargeAED));
    var additionalCharges = Math.max(0, roundAed_(payload.Additional_Charges_AED !== undefined ? payload.Additional_Charges_AED : payload.AdditionalChargesAED));
    var discountAmount = Math.max(0, roundAed_(payload.Discount_AED !== undefined ? payload.Discount_AED : payload.DiscountAED));

    var reqId = String(oilRow.Request_ID || oilRow.RequestID);
    var allParts = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PARTS);
    var existingUsage = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PART_USAGE).filter(function (u) {
      return String(u.Request_ID || '').trim() === reqId;
    });

    var newUsageRows = [];
    var partsTotalAed = 0;
    for (var pi = 0; pi < rawPartsUsed.length; pi++) {
      var item = rawPartsUsed[pi] || {};
      var pId = String(item.Part_ID || item.PartID || '').trim();
      var qty = Number(item.Quantity !== undefined ? item.Quantity : 0);
      if (!pId || isNaN(qty) || qty <= 0) continue;

      var catPart = null;
      for (var ci = 0; ci < allParts.length; ci++) {
        if (String(allParts[ci].Part_ID).trim() === pId) {
          catPart = allParts[ci];
          break;
        }
      }
      if (!catPart) return jsonErr_('Invalid part selected (' + pId + '). Only Admin-approved official parts may be billed.');
      var wasSnapshotted = existingUsage.some(function (u) { return String(u.Part_ID) === pId; });
      if (String(catPart.Active_Status || '').toUpperCase() !== 'ACTIVE' && !wasSnapshotted) {
        return jsonErr_('Part "' + catPart.Part_Name + '" (' + pId + ') is inactive in the official catalogue.');
      }
      var unitPrice = roundAed_(catPart.Unit_Price_AED);
      var lineTotal = roundAed_(qty * unitPrice);
      partsTotalAed = roundAed_(partsTotalAed + lineTotal);

      newUsageRows.push({
        Usage_ID: generateId_('USG'),
        Request_ID: reqId,
        Invoice_ID: '',
        Bike_ID: String(oilRow.Bike_ID || oilRow.BikeID),
        Rider_ID: String(oilRow.Rider_ID || oilRow.RiderID),
        Mechanic_ID: mechId,
        Part_ID: String(catPart.Part_ID),
        Part_Name_Snapshot: String(catPart.Part_Name),
        Category_Snapshot: String(catPart.Category || 'General'),
        Quantity: qty,
        Unit_Price_Snapshot_AED: unitPrice,
        Line_Total_AED: lineTotal,
        Is_Approved_Item: 'PENDING',
        Created_At: nowDubai_()
      });
    }

    var grandTotalAed = roundAed_(Math.max(0, partsTotalAed + labourCharge + additionalCharges - discountAmount));

    var invoiceFileId = String(oilRow.Invoice_Drive_File_ID || oilRow.InvoiceDriveFileID || '');
    if (payload.InvoiceBase64 && payload.InvoiceMimeType) {
      var cleanB64 = String(payload.InvoiceBase64);
      if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
      invoiceFileId = savePrivateDriveFile_(
        PROP_KEYS.OIL_CHANGE_INVOICES_FOLDER_ID || PROP_KEYS.INVOICES_FOLDER_ID,
        String(oilRow.Bike_ID || oilRow.BikeID || 'BIKE'),
        reqId + '_INVOICE_' + (payload.InvoiceFileName || 'receipt.jpg'),
        String(payload.InvoiceMimeType),
        cleanB64
      );
    }
    if (!invoiceFileId) {
      return jsonErr_('Invoice or receipt upload is required.');
    }

    var now = nowDubai_();
    var invoiceNo = String(oilRow.Invoice_Number || oilRow.InvoiceNumber || ('INV-' + Utilities.formatDate(new Date(), 'Asia/Dubai', 'yyyyMMdd') + '-' + Math.floor(1000 + Math.random() * 9000)));
    var existingInv = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, 'Request_ID', reqId);
    var invoiceId = String((existingInv && existingInv.Invoice_ID) || oilRow.Invoice_ID || generateId_('INV'));

    var snapshotArr = newUsageRows.map(function (u) {
      u.Invoice_ID = invoiceId;
      appendRowObj_(FLEDX_SHEETS.OIL_CHANGE_PART_USAGE, u);
      return {
        Part_ID: u.Part_ID,
        Part_Name_Snapshot: u.Part_Name_Snapshot,
        Category_Snapshot: u.Category_Snapshot,
        Quantity: u.Quantity,
        Unit_Price_Snapshot_AED: u.Unit_Price_Snapshot_AED,
        Line_Total_AED: u.Line_Total_AED
      };
    });

    if (existingInv) {
      updateRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, existingInv._rowIndex, {
        Invoice_Number: invoiceNo,
        Mechanic_ID: mechId,
        Mechanic_Name: ctx.mechanic.FullName || mechId,
        Service_Date: completionDate,
        Actual_Service_KM: actualKm,
        Parts_Total_AED: partsTotalAed,
        Labour_Charge_AED: labourCharge,
        Additional_Charges_AED: additionalCharges,
        Discount_AED: discountAmount,
        Grand_Total_AED: grandTotalAed,
        Parts_Snapshot_JSON: JSON.stringify(snapshotArr),
        Invoice_Status: 'PENDING_ADMIN_VERIFICATION',
        Drive_File_ID: invoiceFileId,
        Remarks: remarks,
        Updated_At: now
      });
    } else {
      appendRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, {
        Invoice_ID: invoiceId,
        Invoice_Number: invoiceNo,
        Request_ID: reqId,
        Rider_ID: String(oilRow.Rider_ID || oilRow.RiderID),
        Rider_Name: String(oilRow.Rider_Name || oilRow.RiderID),
        Bike_ID: String(oilRow.Bike_ID || oilRow.BikeID),
        Registration_Number: String(oilRow.Registration_Number || oilRow.RegistrationNumber || ''),
        Mechanic_ID: mechId,
        Mechanic_Name: ctx.mechanic.FullName || mechId,
        Service_Date: completionDate,
        Actual_Service_KM: actualKm,
        Parts_Total_AED: partsTotalAed,
        Labour_Charge_AED: labourCharge,
        Additional_Charges_AED: additionalCharges,
        Discount_AED: discountAmount,
        Grand_Total_AED: grandTotalAed,
        Parts_Snapshot_JSON: JSON.stringify(snapshotArr),
        Invoice_Status: 'PENDING_ADMIN_VERIFICATION',
        Drive_File_ID: invoiceFileId,
        Verified_By: '',
        Verified_At: '',
        Remarks: remarks,
        Created_At: now,
        Updated_At: now
      });
    }

    updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
      Actual_Service_KM: actualKm,
      Service_Completion_Date: completionDate,
      Oil_Type: oilType,
      Oil_Quantity: oilQty,
      Service_Remarks: remarks,
      Invoice_Drive_File_ID: invoiceFileId,
      Invoice_ID: invoiceId,
      Invoice_Number: invoiceNo,
      Parts_Total_AED: partsTotalAed,
      Labour_Charge_AED: labourCharge,
      Additional_Charges_AED: additionalCharges,
      Discount_AED: discountAmount,
      Grand_Total_AED: grandTotalAed,
      Final_Admin_Status: 'PENDING',
      Final_Rejection_Reason: '',
      Workflow_Status: 'COMPLETED_PENDING_ADMIN_VERIFICATION',
      Updated_At: now
    });
    upsertOilMechanicAssignment_({
      requestId: reqId,
      bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
      registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
      riderId: oilRow.Rider_ID || oilRow.RiderID || '',
      mechId: mechId,
      mechName: ctx.mechanic.FullName || mechId,
      assignedBy: oilRow.Admin_ID || 'ADMIN',
      assignmentStatus: 'PENDING_VERIFICATION'
    });

    createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Oil Service Completed — Pending Admin Verification', 'Mechanic ' + ctx.mechanic.FullName + ' completed service at ' + actualKm + ' KM (Total: ' + grandTotalAed + ' AED). Waiting for final Admin verification.', 'OIL_PENDING_FINAL_VERIFICATION');
    logActivity_(ctx.session.type, mechId, 'OIL_COMPLETE_SERVICE', 'Completed service ' + reqId + ' at ' + actualKm + ' KM · Grand Total ' + grandTotalAed + ' AED.');
    return jsonOk_('Service completion and itemized invoice (' + grandTotalAed + ' AED) sent for Final Admin Verification.', sanitizeOilChangeForMechanic_(enrichOilChangeRow_(findOilRowById_(reqId))));
  });
}
