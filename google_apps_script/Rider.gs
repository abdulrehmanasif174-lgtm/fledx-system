/**
 * FLEDX DELIVERY SERVICE — Rider Dashboard, Profile, Requests & Notifications
 */

function handleGetDropdownData_() {
  var activeOnly = function (sheetName, nameCol) {
    return getAllRows_(sheetName).filter(function (r) {
      return String(r.IsActive).toUpperCase() === 'TRUE';
    }).map(function (r) {
      return r[nameCol];
    });
  };
  return jsonOk_('Dropdowns loaded.', {
    projects: activeOnly(FLEDX_SHEETS.PROJECTS, 'ProjectName'),
    bikeBrands: activeOnly(FLEDX_SHEETS.BIKE_BRANDS, 'BrandName'),
    bikeOwners: activeOnly(FLEDX_SHEETS.BIKE_OWNERS, 'OwnerName'),
    workLocations: activeOnly(FLEDX_SHEETS.WORK_LOCATIONS, 'LocationName')
  });
}

function roundAedGas_(v) {
  var n = Number(v || 0);
  if (!isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function isPenaltyNotDeletedGas_(row) {
  return String(row.Is_Deleted || '').trim().toUpperCase() !== 'TRUE';
}

function normalizePenaltyRecordGas_(rawRow) {
  var created = String(rawRow.CreatedAt || '');
  var penaltyDate = String(rawRow.PenaltyDate || created.slice(0, 10) || '');
  var rawApproval = String(rawRow.ApprovalStatus || 'PENDING').trim().toUpperCase();
  var approvalStatus = rawApproval === 'PENDING_ADMIN_APPROVAL' ? 'PENDING' : (rawApproval || 'PENDING');
  var proposedAmount = roundAedGas_(rawRow.ProposedAmount !== undefined && rawRow.ProposedAmount !== '' ? rawRow.ProposedAmount : rawRow.FinalAmount);
  var finalAmount = roundAedGas_(rawRow.FinalAmount !== undefined && rawRow.FinalAmount !== '' ? rawRow.FinalAmount : rawRow.ProposedAmount);
  var isPayableState = approvalStatus === 'APPROVED' || approvalStatus === 'DISPUTED';

  var rawPayStatus = String(rawRow.PaymentStatus || '').trim().toUpperCase();
  var paidAmount = 0;
  if (isPayableState) {
    if (rawRow.PaidAmount !== undefined && rawRow.PaidAmount !== '' && rawRow.PaidAmount !== null) {
      paidAmount = Math.min(finalAmount, Math.max(0, roundAedGas_(rawRow.PaidAmount)));
    } else if (rawPayStatus === 'PAID') {
      paidAmount = finalAmount;
    }
  }
  var outstandingBalance = isPayableState ? roundAedGas_(Math.max(0, finalAmount - paidAmount)) : 0;

  var paymentStatus = 'N/A';
  if (approvalStatus === 'CANCELLED') {
    paymentStatus = 'CANCELLED';
  } else if (isPayableState) {
    if (finalAmount > 0 && paidAmount >= finalAmount) paymentStatus = 'PAID';
    else if (paidAmount > 0) paymentStatus = 'PARTIALLY_PAID';
    else paymentStatus = 'UNPAID';
  }

  var displayApprovalStatus = approvalStatus === 'PENDING' ? 'PENDING ADMIN APPROVAL' : approvalStatus;
  var displayStatus = displayApprovalStatus;
  if (approvalStatus === 'APPROVED') {
    displayStatus = paymentStatus === 'PAID' ? 'PAID' : (paymentStatus === 'PARTIALLY_PAID' ? 'PARTIALLY PAID' : 'UNPAID');
  }
  var rejectionReason = String(rawRow.RejectionReason || '').trim() || (approvalStatus === 'REJECTED' ? String(rawRow.AdminRemarks || '').trim() : '');

  var copy = {};
  for (var k in rawRow) {
    if (Object.prototype.hasOwnProperty.call(rawRow, k)) copy[k] = rawRow[k];
  }
  copy.PenaltyID = String(rawRow.PenaltyID || '');
  copy.PenaltyDate = penaltyDate;
  copy.Source = String(rawRow.Source || 'ADMIN_MANUAL');
  copy.ReferenceID = String(rawRow.ReferenceID || '');
  copy.RiderID = String(rawRow.RiderID || '').trim().toUpperCase();
  copy.RiderName = String(rawRow.RiderName || rawRow.RiderID || '');
  copy.BikeID = String(rawRow.BikeID || '').trim().toUpperCase();
  copy.RegistrationNumber = String(rawRow.RegistrationNumber || '').trim().toUpperCase();
  copy.ProposedAmount = proposedAmount;
  copy.FinalAmount = finalAmount;
  copy.Amount = finalAmount;
  copy.PaidAmount = paidAmount;
  copy.OutstandingBalance = outstandingBalance;
  copy.PaymentStatus = paymentStatus;
  copy.Reason = String(rawRow.Reason || '');
  copy.Description = String(rawRow.Description || '');
  copy.ApprovalStatus = approvalStatus;
  copy.DisplayApprovalStatus = displayApprovalStatus;
  copy.DisplayStatus = displayStatus;
  copy.RejectionReason = rejectionReason;
  copy.AdminRemarks = String(rawRow.AdminRemarks || '');
  copy.ProposedBy = String(rawRow.ProposedBy || '');
  copy.ReviewedBy = String(rawRow.ReviewedBy || '');
  copy.ReviewedAt = String(rawRow.ReviewedAt || '');
  copy.PaidAt = String(rawRow.PaidAt || '');
  copy.CreatedAt = created;
  copy.UpdatedAt = String(rawRow.UpdatedAt || rawRow.ReviewedAt || created);
  return copy;
}

function computeRiderPenaltySummaryGas_(records) {
  var seen = {};
  var summary = {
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
    partiallyPaidCount: 0
  };
  for (var i = 0; i < records.length; i++) {
    var raw = records[i];
    if (!isPenaltyNotDeletedGas_(raw)) continue;
    var pen = normalizePenaltyRecordGas_(raw);
    if (pen.PenaltyID) {
      if (seen[pen.PenaltyID]) continue;
      seen[pen.PenaltyID] = true;
    }
    summary.totalCount += 1;
    var appStatus = pen.ApprovalStatus;
    var payStatus = pen.PaymentStatus;
    if (appStatus === 'PENDING') {
      summary.pendingCount += 1;
      summary.pendingAmountAED = roundAedGas_(summary.pendingAmountAED + Number(pen.ProposedAmount || pen.FinalAmount));
    } else if (appStatus === 'REJECTED') {
      summary.rejectedCount += 1;
    } else if (appStatus === 'CANCELLED') {
      summary.cancelledCount += 1;
    } else if (appStatus === 'APPROVED' || appStatus === 'DISPUTED') {
      if (appStatus === 'APPROVED') {
        summary.approvedCount += 1;
        summary.approvedAmountAED = roundAedGas_(summary.approvedAmountAED + Number(pen.FinalAmount || 0));
      } else {
        summary.disputedCount += 1;
      }
      summary.paidAmountAED = roundAedGas_(summary.paidAmountAED + Number(pen.PaidAmount || 0));
      summary.unpaidBalanceAED = roundAedGas_(summary.unpaidBalanceAED + Number(pen.OutstandingBalance || 0));
      if (payStatus === 'PAID') summary.paidCount += 1;
      else if (payStatus === 'PARTIALLY_PAID') summary.partiallyPaidCount += 1;
      else summary.unpaidCount += 1;
    }
  }
  return summary;
}

function handleGetRiderDashboard_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderId = ctx.rider.RiderID;
  var riderIdUpper = String(riderId || '').trim().toUpperCase();
  var assignedBike = getActiveBikeForRider_(riderId);
  var unreadNotifs = getAllRows_(FLEDX_SHEETS.NOTIFICATIONS).filter(function (n) {
    return n.RiderID === riderId && String(n.IsRead).toUpperCase() !== 'TRUE';
  }).length;
  var unreadChat = getAllRows_(FLEDX_SHEETS.CHAT_MESSAGES).filter(function (m) {
    return m.RiderID === riderId && m.SenderType === 'ADMIN' && String(m.IsRead).toUpperCase() !== 'TRUE';
  }).length;
  var riderPenalties = getAllRows_(FLEDX_SHEETS.PENALTY_RECORDS).filter(function (p) {
    return isPenaltyNotDeletedGas_(p) && String(p.RiderID || '').trim().toUpperCase() === riderIdUpper;
  });

  return jsonOk_('Dashboard loaded.', {
    rider: sanitizeRider_(ctx.rider),
    assignedBike: assignedBike,
    unreadNotifications: unreadNotifs,
    unreadChatCount: unreadChat,
    penaltySummary: computeRiderPenaltySummaryGas_(riderPenalties)
  });
}

function handleGetMyPenalties_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderIdUpper = String(ctx.rider.RiderID || '').trim().toUpperCase();
  var seen = {};
  var rows = getAllRows_(FLEDX_SHEETS.PENALTY_RECORDS)
    .filter(function (p) {
      return isPenaltyNotDeletedGas_(p) && String(p.RiderID || '').trim().toUpperCase() === riderIdUpper;
    })
    .map(normalizePenaltyRecordGas_)
    .filter(function (p) {
      if (!p.PenaltyID) return true;
      if (seen[p.PenaltyID]) return false;
      seen[p.PenaltyID] = true;
      return true;
    })
    .sort(function (a, b) {
      var da = String(a.PenaltyDate || a.CreatedAt || '');
      var db = String(b.PenaltyDate || b.CreatedAt || '');
      return db.localeCompare(da) || String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || ''));
    });

  return jsonOk_('Rider penalties loaded.', {
    riderId: riderIdUpper,
    penalties: rows,
    summary: computeRiderPenaltySummaryGas_(rows)
  });
}

function handleGetRiderProfile_(payload) {
  var ctx = requireRiderSession_(payload);
  return jsonOk_('Profile loaded.', sanitizeRider_(ctx.rider));
}

function handleUpdateRiderProfile_(payload) {
  var ctx = requireRiderSession_(payload);
  var rider = ctx.rider;
  // RiderID and Status cannot be edited by the rider
  var updates = {
    FullName: payload.FullName !== undefined ? String(payload.FullName).trim() : rider.FullName,
    Mobile: payload.Mobile !== undefined ? String(payload.Mobile).trim() : rider.Mobile,
    Email: payload.Email !== undefined ? String(payload.Email).trim() : (rider.Email || ''),
    Project: payload.Project !== undefined ? String(payload.Project).trim() : rider.Project,
    BikeBrand: payload.BikeBrand !== undefined ? String(payload.BikeBrand).trim() : rider.BikeBrand,
    BikeOwner: payload.BikeOwner !== undefined ? String(payload.BikeOwner).trim() : rider.BikeOwner,
    WorkLocation: payload.WorkLocation !== undefined ? String(payload.WorkLocation).trim() : rider.WorkLocation,
    UpdatedAt: nowDubai_()
  };
  updateRowObj_(FLEDX_SHEETS.RIDERS, rider._rowIndex, updates);
  logActivity_('RIDER', rider.RiderID, 'PROFILE_UPDATE', 'Rider updated profile fields.');
  var refreshed = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', rider.RiderID);
  return jsonOk_('Profile updated successfully.', sanitizeRider_(refreshed));
}

function handleUploadProfilePhoto_(payload) {
  var ctx = requireRiderSession_(payload);
  var mimeType = String(payload.MimeType || '');
  var base64Data = String(payload.Base64Data || '');
  if (!base64Data || mimeType.indexOf('image/') !== 0) {
    return jsonErr_('Please upload a valid image file.');
  }
  var cleanBase64 = base64Data.indexOf(',') !== -1 ? base64Data.split(',')[1] : base64Data;
  var folderKey = getProp_(PROP_KEYS.RIDER_PROFILE_FOLDER_ID) ? PROP_KEYS.RIDER_PROFILE_FOLDER_ID : PROP_KEYS.DOCS_FOLDER_ID;
  var fileId = savePrivateDriveFile_(
    folderKey,
    ctx.rider.RiderID,
    ctx.rider.RiderID + '_PROFILE_' + (payload.FileName || 'photo.jpg'),
    mimeType,
    cleanBase64
  );
  updateRowObj_(FLEDX_SHEETS.RIDERS, ctx.rider._rowIndex, {
    ProfilePhotoFileID: fileId,
    UpdatedAt: nowDubai_()
  });
  var refreshed = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', ctx.rider.RiderID);
  return jsonOk_('Profile photo uploaded.', { ProfilePhotoFileID: fileId, rider: sanitizeRider_(refreshed) });
}

function handleSubmitRequest_(payload) {
  var ctx = requireRiderSession_(payload);
  var reqType = String(payload.RequestType || '').trim();
  var desc = String(payload.Description || '').trim();
  if (!reqType || !desc) {
    return jsonErr_('Request Type and Description are required.');
  }
  var now = nowDubai_();
  var reqId = generateId_('REQ');
  appendRowObj_(FLEDX_SHEETS.REQUESTS, {
    RequestID: reqId,
    RiderID: ctx.rider.RiderID,
    RequestType: reqType,
    Description: desc,
    RequestDate: now,
    Status: 'PENDING',
    AdminRemarks: '',
    UpdatedAt: now
  });
  logActivity_('RIDER', ctx.rider.RiderID, 'SUBMIT_REQUEST', 'Submitted request ' + reqId + ' (' + reqType + ').');
  return jsonOk_('Request submitted successfully.', { RequestID: reqId });
}

function handleGetMyRequests_(payload) {
  var ctx = requireRiderSession_(payload);
  var rows = getAllRows_(FLEDX_SHEETS.REQUESTS).filter(function (r) {
    return r.RiderID === ctx.rider.RiderID;
  }).reverse();
  return jsonOk_('Requests loaded.', rows);
}

function handleGetMyNotifications_(payload) {
  var ctx = requireRiderSession_(payload);
  var rows = getAllRows_(FLEDX_SHEETS.NOTIFICATIONS).filter(function (n) {
    return n.RiderID === ctx.rider.RiderID;
  }).reverse();
  return jsonOk_('Notifications loaded.', rows);
}

function handleMarkNotificationRead_(payload) {
  var ctx = requireRiderSession_(payload);
  var notifId = String(payload.NotificationID || '').trim();
  var notif = findRowObj_(FLEDX_SHEETS.NOTIFICATIONS, 'NotificationID', notifId);
  if (!notif || notif.RiderID !== ctx.rider.RiderID) {
    return jsonErr_('Notification not found.');
  }
  updateRowObj_(FLEDX_SHEETS.NOTIFICATIONS, notif._rowIndex, { IsRead: 'TRUE' });
  return jsonOk_('Notification marked as read.', null);
}
