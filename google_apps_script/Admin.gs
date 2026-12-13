/**
 * FLEDX DELIVERY SERVICE — Admin Panel & Forms App Backend Actions
 */

function normalizePlate_(val) {
  return String(val || '').replace(/\s+/g, '').toUpperCase();
}

function handleGetAdminDashboard_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var riders = getAllRows_(FLEDX_SHEETS.RIDERS);
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
  var handovers = getAllRows_(FLEDX_SHEETS.HANDOVER);
  var receivings = getAllRows_(FLEDX_SHEETS.RECEIVING);
  var penalties = getAllRows_(FLEDX_SHEETS.PENALTY_RECORDS);
  var inspections = getAllRows_(FLEDX_SHEETS.BIKE_INSPECTIONS);
  var maintenance = getAllRows_(FLEDX_SHEETS.MAINTENANCE_HISTORY);
  var assignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
    return a.AssignmentStatus === 'ACTIVE';
  });

  var activeRiderMap = {};
  for (var x = 0; x < assignments.length; x++) {
    activeRiderMap[assignments[x].RiderID] = true;
  }

  var countBy = function (arr, field, val) {
    return arr.filter(function (x) { return x[field] === val; }).length;
  };
  var groupBy = function (arr, field) {
    var map = {};
    for (var i = 0; i < arr.length; i++) {
      var k = arr[i][field] || 'Unspecified';
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  };

  return jsonOk_('Admin dashboard loaded.', {
    riderStats: {
      total: riders.length,
      approved: countBy(riders, 'Status', 'APPROVED'),
      pending: countBy(riders, 'Status', 'PENDING'),
      rejected: countBy(riders, 'Status', 'REJECTED'),
      suspended: countBy(riders, 'Status', 'SUSPENDED'),
      active: Object.keys(activeRiderMap).length
    },
    bikeStats: {
      total: bikes.length,
      assigned: countBy(bikes, 'BikeStatus', 'ASSIGNED'),
      available: countBy(bikes, 'BikeStatus', 'AVAILABLE'),
      parking: countBy(bikes, 'BikeStatus', 'PARKING'),
      maintenance: countBy(bikes, 'BikeStatus', 'MAINTENANCE')
    },
    operationsStats: {
      totalHandovers: handovers.length,
      totalReceivings: receivings.length,
      pendingPenalties: countBy(penalties, 'ApprovalStatus', 'PENDING'),
      openMaintenance: countBy(maintenance, 'Status', 'OPEN'),
      totalInspections: inspections.length,
      pendingOilRequests: getAllRows_(FLEDX_SHEETS.OIL_CHANGE).filter(function (o) {
        var st = String(o.Workflow_Status || o.RequestStatus || '').toUpperCase();
        return st === 'PENDING_ADMIN_APPROVAL' || st === 'COMPLETED_PENDING_ADMIN_VERIFICATION';
      }).length,
      pendingPartsRequests:
        getAllRows_(FLEDX_SHEETS.RIDER_PART_REQUESTS).filter(function (r) { return String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL'; }).length +
        getAllRows_(FLEDX_SHEETS.OTHER_PART_REQUESTS).filter(function (r) { return String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL'; }).length +
        getAllRows_(FLEDX_SHEETS.REPAIR_REQUESTS).filter(function (r) { return String(r.Workflow_Status) === 'PENDING_ADMIN_APPROVAL'; }).length
    },
    reports: {
      ridersByProject: groupBy(riders, 'Project'),
      bikesByBrand: groupBy(bikes, 'BikeBrand'),
      ridersByLocation: groupBy(riders, 'WorkLocation'),
      activeAssignmentsCount: assignments.length
    },
    currentAssignments: assignments
  });
}

function handleSearchRiders_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var q = String(payload.query || '').trim().toLowerCase();
  var riders = getAllRows_(FLEDX_SHEETS.RIDERS);
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
  var activeList = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
    return a.AssignmentStatus === 'ACTIVE';
  });

  var out = [];
  for (var i = 0; i < riders.length; i++) {
    var r = sanitizeRider_(riders[i]);
    var asn = null;
    for (var j = 0; j < activeList.length; j++) {
      if (activeList[j].RiderID === r.RiderID) {
        asn = activeList[j];
        break;
      }
    }
    var bike = null;
    if (asn) {
      for (var k = 0; k < bikes.length; k++) {
        if (bikes[k].BikeID === asn.BikeID) {
          bike = bikes[k];
          break;
        }
      }
    }
    r.AssignmentStatus = asn ? 'ASSIGNED' : 'UNASSIGNED';
    r.AssignedBike = bike ? {
      AssignmentID: asn.AssignmentID,
      BikeID: bike.BikeID,
      RegistrationNumber: bike.RegistrationNumber,
      BikeBrand: bike.BikeBrand,
      BikeModel: bike.BikeModel,
      BikeOwner: bike.BikeOwner,
      WorkLocation: bike.WorkLocation,
      AssignedDate: asn.AssignedDate
    } : null;

    if (!q) {
      out.push(r);
    } else {
      var plate = r.AssignedBike ? String(r.AssignedBike.RegistrationNumber || '').toLowerCase() : '';
      if (
        String(r.RiderID || '').toLowerCase().indexOf(q) !== -1 ||
        String(r.FullName || '').toLowerCase().indexOf(q) !== -1 ||
        String(r.Mobile || '').toLowerCase().indexOf(q) !== -1 ||
        plate.indexOf(q) !== -1
      ) {
        out.push(r);
      }
    }
  }
  return jsonOk_('Riders search results loaded.', out);
}

function handleGetAvailableBikes_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES).filter(function (b) {
    return String(b.BikeStatus || '').toUpperCase() === 'AVAILABLE';
  });
  return jsonOk_('Available bikes loaded.', bikes);
}

function handleSearchBikes_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var q = String(payload.query || '').trim().toLowerCase();
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
  var activeList = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
    return a.AssignmentStatus === 'ACTIVE';
  });
  var out = [];
  for (var i = 0; i < bikes.length; i++) {
    var b = bikes[i];
    if (
      !q ||
      String(b.BikeID || '').toLowerCase().indexOf(q) !== -1 ||
      String(b.RegistrationNumber || '').toLowerCase().indexOf(q) !== -1 ||
      String(b.BikeBrand || '').toLowerCase().indexOf(q) !== -1
    ) {
      var asn = null;
      for (var j = 0; j < activeList.length; j++) {
        if (activeList[j].BikeID === b.BikeID) {
          asn = activeList[j];
          break;
        }
      }
      b.CurrentAssignment = asn;
      out.push(b);
    }
  }
  return jsonOk_('Bikes search results loaded.', out);
}

function handleGetAllRiders_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var riders = getAllRows_(FLEDX_SHEETS.RIDERS).map(sanitizeRider_);
  return jsonOk_('Riders loaded.', riders);
}

function handleApproveRider_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var riderId = String(payload.RiderID || '').trim();
  var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', riderId);
  if (!rider) return jsonErr_('Rider not found.');
  var now = nowDubai_();
  updateRowObj_(FLEDX_SHEETS.RIDERS, rider._rowIndex, {
    Status: 'APPROVED',
    ApprovedBy: ctx.admin.AdminEmail,
    ApprovalDate: now,
    RejectionReason: '',
    UpdatedAt: now
  });
  createNotification_(riderId, 'Registration Approved', 'Welcome to FLEDX! Your rider account is now approved.', 'REGISTRATION_APPROVED');
  logActivity_('ADMIN', ctx.admin.AdminID, 'APPROVE_RIDER', 'Approved rider ' + riderId);
  return jsonOk_('Rider approved.', null);
}

function handleRejectRider_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var riderId = String(payload.RiderID || '').trim();
  var reason = String(payload.RejectionReason || 'Does not meet requirements').trim();
  var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', riderId);
  if (!rider) return jsonErr_('Rider not found.');
  updateRowObj_(FLEDX_SHEETS.RIDERS, rider._rowIndex, {
    Status: 'REJECTED',
    RejectionReason: reason,
    UpdatedAt: nowDubai_()
  });
  logActivity_('ADMIN', ctx.admin.AdminID, 'REJECT_RIDER', 'Rejected rider ' + riderId + ': ' + reason);
  return jsonOk_('Rider rejected.', null);
}

function handleSuspendRider_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var riderId = String(payload.RiderID || '').trim();
  var nextStatus = String(payload.Status || 'SUSPENDED').trim();
  if (['SUSPENDED', 'APPROVED'].indexOf(nextStatus) === -1) return jsonErr_('Invalid status.');
  var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', riderId);
  if (!rider) return jsonErr_('Rider not found.');
  updateRowObj_(FLEDX_SHEETS.RIDERS, rider._rowIndex, { Status: nextStatus, UpdatedAt: nowDubai_() });
  logActivity_('ADMIN', ctx.admin.AdminID, nextStatus === 'SUSPENDED' ? 'SUSPEND_RIDER' : 'REACTIVATE_RIDER', 'Set ' + riderId + ' to ' + nextStatus);
  return jsonOk_('Rider status updated to ' + nextStatus + '.', null);
}

function handleAdminUpdateRider_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', payload.RiderID);
  if (!rider) return jsonErr_('Rider not found.');
  var updates = { UpdatedAt: nowDubai_() };
  var cols = ['FullName', 'Mobile', 'Email', 'Project', 'BikeBrand', 'BikeOwner', 'WorkLocation'];
  for (var i = 0; i < cols.length; i++) {
    var k = cols[i];
    if (payload[k] !== undefined) updates[k] = String(payload[k]).trim();
  }
  updateRowObj_(FLEDX_SHEETS.RIDERS, rider._rowIndex, updates);
  logActivity_('ADMIN', ctx.admin.AdminID, 'UPDATE_RIDER', 'Updated rider ' + rider.RiderID);
  return jsonOk_('Rider updated.', sanitizeRider_(findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', rider.RiderID)));
}

function handleGetAllBikes_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Bikes loaded.', getAllRows_(FLEDX_SHEETS.BIKES));
}

function handleAddBike_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var bikeId = String(payload.BikeID || generateId_('BIKE')).trim().toUpperCase();
    var regNo = String(payload.RegistrationNumber || '').trim().toUpperCase();
    if (findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId)) {
      return jsonErr_('Bike ID "' + bikeId + '" already exists.');
    }
    var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
    if (regNo) {
      for (var i = 0; i < bikes.length; i++) {
        if (normalizePlate_(bikes[i].RegistrationNumber) === normalizePlate_(regNo)) {
          return jsonErr_('Registration Number "' + regNo + '" already exists.');
        }
      }
    }

    var rawStatus = String(payload.BikeStatus || 'AVAILABLE').trim().toUpperCase();
    var bikeStatus = ['AVAILABLE', 'PARKING', 'MAINTENANCE'].indexOf(rawStatus) !== -1 ? rawStatus : 'AVAILABLE';
    var now = nowDubai_();

    var docId = generateId_('DOC');
    var mulkiyaFileId = '';
    var mulkiyaViewLink = '';
    if (payload.MulkiyaBase64 && payload.MulkiyaMimeType) {
      var cleanB64 = String(payload.MulkiyaBase64);
      if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
      var uploaded = savePrivateDriveFileWithMeta_(
        PROP_KEYS.MULKIYA_FOLDER_ID,
        bikeId,
        bikeId + '_MULKIYA_' + (payload.MulkiyaFileName || 'mulkiya.jpg'),
        payload.MulkiyaMimeType,
        cleanB64,
        {
          fileType: 'MULKIYA',
          relatedRecordId: docId,
          relatedBikeId: bikeId,
          uploadedBy: ctx.admin.AdminEmail,
          documentStatus: 'ACTIVE'
        }
      );
      mulkiyaFileId = uploaded.fileId;
      mulkiyaViewLink = uploaded.driveViewLink;
      appendRowObj_(FLEDX_SHEETS.DOCUMENTS, {
        DocumentID: docId,
        RiderID: '',
        BikeID: bikeId,
        DocumentType: 'MULKIYA',
        DriveFileID: mulkiyaFileId,
        File_ID: mulkiyaFileId,
        Drive_View_Link: uploaded.driveViewLink,
        Drive_Download_Link: uploaded.driveDownloadLink,
        FileName: payload.MulkiyaFileName || 'mulkiya.jpg',
        UploadDate: now,
        ExpiryDate: payload.MulkiyaExpiry || '',
        ReviewStatus: 'APPROVED',
        Document_Status: 'ACTIVE',
        IsReplaced: 'FALSE',
        PreviousDocumentID: '',
        ReplacedByDocID: '',
        ReplacedBy: '',
        ReplacedAt: '',
        AdminRemarks: 'Uploaded during bike registration',
        ReviewedBy: ctx.admin.AdminEmail,
        ReviewedAt: now
      });
    }

    var mInfo = computeMulkiyaInfo_(String(payload.MulkiyaExpiry || '').trim(), mulkiyaFileId);
    var newBike = {
      BikeID: bikeId,
      BikeBrand: String(payload.BikeBrand || '').trim(),
      BikeModel: String(payload.BikeModel || '').trim(),
      RegistrationNumber: regNo,
      ChassisNumber: String(payload.ChassisNumber || '').trim(),
      EngineNumber: String(payload.EngineNumber || '').trim(),
      CurrentKM: Number(payload.CurrentKM || 0),
      BikeStatus: bikeStatus,
      BikeOwner: String(payload.BikeOwner || '').trim(),
      WorkLocation: String(payload.WorkLocation || '').trim(),
      ParkingLocation: bikeStatus === 'PARKING' ? String(payload.WorkLocation || '').trim() : '',
      MulkiyaFileID: mulkiyaFileId,
      MulkiyaExpiry: String(payload.MulkiyaExpiry || '').trim(),
      Mulkiya_Expiry_Date: mInfo.Mulkiya_Expiry_Date,
      Mulkiya_Status: mInfo.Mulkiya_Status,
      Days_To_Expiry: mInfo.Days_To_Expiry === null ? '' : mInfo.Days_To_Expiry,
      Mulkiya_Drive_File_ID: mulkiyaFileId,
      Mulkiya_View_Link: mulkiyaViewLink,
      CreatedAt: now,
      UpdatedAt: now,
      Last_Updated_At: now
    };
    appendRowObj_(FLEDX_SHEETS.BIKES, newBike);
    if (bikeStatus === 'MAINTENANCE') {
      appendRowObj_(FLEDX_SHEETS.MAINTENANCE_HISTORY, {
        MaintenanceID: generateId_('MNT'),
        BikeID: bikeId,
        RegistrationNumber: regNo,
        InspectionID: '',
        IssueSummary: 'Registered directly into MAINTENANCE status',
        Status: 'OPEN',
        ReportedBy: ctx.admin.AdminEmail,
        ResolvedBy: '',
        ResolvedAt: '',
        ResolutionNotes: '',
        CreatedAt: now
      });
    }
    logActivity_('ADMIN', ctx.admin.AdminID, 'ADD_BIKE', 'Added bike ' + bikeId + ' (' + (regNo || 'No Plate') + ') [' + bikeStatus + ']');
    return jsonOk_('Bike saved successfully.', newBike);
  });
}

function handleUpdateBike_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', payload.BikeID);
  if (!bike) return jsonErr_('Bike not found.');

  var mulkiyaFileId = bike.MulkiyaFileID;
  var mulkiyaViewLink = bike.Mulkiya_View_Link || '';
  if (payload.MulkiyaBase64 && payload.MulkiyaMimeType) {
    var cleanB64 = String(payload.MulkiyaBase64);
    if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
    var newDocId = generateId_('DOC');
    var uploaded = savePrivateDriveFileWithMeta_(
      PROP_KEYS.MULKIYA_FOLDER_ID,
      bike.BikeID,
      bike.BikeID + '_MULKIYA_' + (payload.MulkiyaFileName || 'mulkiya.pdf'),
      payload.MulkiyaMimeType,
      cleanB64,
      {
        fileType: 'MULKIYA',
        relatedRecordId: newDocId,
        relatedBikeId: bike.BikeID,
        uploadedBy: ctx.admin.AdminEmail,
        documentStatus: 'ACTIVE'
      }
    );
    mulkiyaFileId = uploaded.fileId;
    mulkiyaViewLink = uploaded.driveViewLink;
    var allDocs = getAllRows_(FLEDX_SHEETS.DOCUMENTS);
    var prevDocId = '';
    for (var dIdx = 0; dIdx < allDocs.length; dIdx++) {
      var dRow = allDocs[dIdx];
      if (String(dRow.BikeID) === String(bike.BikeID) && String(dRow.DocumentType).toUpperCase() === 'MULKIYA' && String(dRow.IsReplaced || '').toUpperCase() !== 'TRUE') {
        prevDocId = dRow.DocumentID;
        updateRowObj_(FLEDX_SHEETS.DOCUMENTS, dRow._rowIndex, {
          IsReplaced: 'TRUE',
          Document_Status: 'REPLACED',
          ReplacedByDocID: newDocId,
          ReplacedBy: ctx.admin.AdminEmail,
          ReplacedAt: nowDubai_()
        });
      }
    }
    appendRowObj_(FLEDX_SHEETS.DOCUMENTS, {
      DocumentID: newDocId,
      RiderID: '',
      BikeID: bike.BikeID,
      DocumentType: 'MULKIYA',
      DriveFileID: mulkiyaFileId,
      File_ID: mulkiyaFileId,
      Drive_View_Link: uploaded.driveViewLink,
      Drive_Download_Link: uploaded.driveDownloadLink,
      FileName: payload.MulkiyaFileName || 'mulkiya.pdf',
      UploadDate: nowDubai_(),
      ExpiryDate: payload.MulkiyaExpiry || bike.MulkiyaExpiry || '',
      ReviewStatus: 'APPROVED',
      Document_Status: 'ACTIVE',
      IsReplaced: 'FALSE',
      PreviousDocumentID: prevDocId,
      ReplacedByDocID: '',
      ReplacedBy: '',
      ReplacedAt: '',
      AdminRemarks: prevDocId ? 'Replaced Mulkiya by Admin' : 'Uploaded by Admin',
      ReviewedBy: ctx.admin.AdminEmail,
      ReviewedAt: nowDubai_()
    });
  }

  var nextExpiryVal = payload.MulkiyaExpiry !== undefined ? payload.MulkiyaExpiry : bike.MulkiyaExpiry;
  var mInfo = computeMulkiyaInfo_(nextExpiryVal, mulkiyaFileId);
  var nowTs = nowDubai_();
  updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, {
    BikeBrand: payload.BikeBrand !== undefined ? payload.BikeBrand : bike.BikeBrand,
    BikeModel: payload.BikeModel !== undefined ? payload.BikeModel : bike.BikeModel,
    RegistrationNumber: payload.RegistrationNumber !== undefined ? payload.RegistrationNumber : bike.RegistrationNumber,
    ChassisNumber: payload.ChassisNumber !== undefined ? payload.ChassisNumber : bike.ChassisNumber,
    EngineNumber: payload.EngineNumber !== undefined ? payload.EngineNumber : bike.EngineNumber,
    CurrentKM: payload.CurrentKM !== undefined ? Number(payload.CurrentKM) : bike.CurrentKM,
    BikeStatus: payload.BikeStatus !== undefined ? payload.BikeStatus : bike.BikeStatus,
    BikeOwner: payload.BikeOwner !== undefined ? payload.BikeOwner : bike.BikeOwner,
    WorkLocation: payload.WorkLocation !== undefined ? payload.WorkLocation : bike.WorkLocation,
    ParkingLocation: payload.ParkingLocation !== undefined ? payload.ParkingLocation : bike.ParkingLocation,
    MulkiyaFileID: mulkiyaFileId,
    MulkiyaExpiry: nextExpiryVal,
    Mulkiya_Expiry_Date: mInfo.Mulkiya_Expiry_Date,
    Mulkiya_Status: mInfo.Mulkiya_Status,
    Days_To_Expiry: mInfo.Days_To_Expiry === null ? '' : mInfo.Days_To_Expiry,
    Mulkiya_Drive_File_ID: mulkiyaFileId,
    Mulkiya_View_Link: mulkiyaViewLink,
    UpdatedAt: nowTs,
    Last_Updated_At: nowTs
  });
  logActivity_('ADMIN', ctx.admin.AdminID, 'UPDATE_BIKE', 'Updated bike ' + bike.BikeID);
  return jsonOk_('Bike updated.', null);
}

function handleCreateHandover_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var riderId = String(payload.RiderID || '').trim().toUpperCase();
    var bikeId = String(payload.BikeID || '').trim().toUpperCase();
    if (!riderId) return jsonErr_('Please select an approved rider for handover.');
    if (!bikeId) return jsonErr_('Please select an AVAILABLE bike for handover.');

    var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', riderId);
    if (!rider || rider.Status !== 'APPROVED') return jsonErr_('Selected rider must be APPROVED.');

    var activeAssignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
      return a.AssignmentStatus === 'ACTIVE';
    });
    for (var i = 0; i < activeAssignments.length; i++) {
      if (activeAssignments[i].RiderID === rider.RiderID) return jsonErr_('RIDER ALREADY HAS A BIKE');
      if (activeAssignments[i].BikeID === bikeId) return jsonErr_('Bike already has an active assignment.');
    }

    var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId);
    if (!bike) return jsonErr_('Selected bike not found.');
    if (String(bike.BikeStatus || '').toUpperCase() !== 'AVAILABLE') {
      return jsonErr_('Selected bike is currently ' + bike.BikeStatus + '. Only AVAILABLE bikes can be handed over.');
    }

    var now = nowDubai_();
    var handoverDate = String(payload.HandoverDate || todayDubai_()).trim() || todayDubai_();
    var handoverTime = String(payload.HandoverTime || now.split(' ')[1].substring(0, 5)).trim();
    var projectVal = String(payload.Project || rider.Project || '').trim();
    var locationVal = String(payload.WorkLocation || rider.WorkLocation || bike.WorkLocation || '').trim();
    var brandVal = String(payload.BikeBrand || bike.BikeBrand || '').trim();
    var ownerVal = String(payload.BikeOwner || bike.BikeOwner || '').trim();

    var bikePhotoFileId = '';
    if (payload.BikePhotoBase64 && payload.BikePhotoMimeType) {
      var cleanB64 = String(payload.BikePhotoBase64);
      if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
      var folderKey = getProp_(PROP_KEYS.HANDOVER_FOLDER_ID) ? PROP_KEYS.HANDOVER_FOLDER_ID : PROP_KEYS.BIKE_PHOTOS_FOLDER_ID;
      bikePhotoFileId = savePrivateDriveFile_(
        folderKey,
        bike.BikeID,
        bike.BikeID + '_HANDOVER_' + (payload.BikePhotoFileName || 'handover.jpg'),
        payload.BikePhotoMimeType,
        cleanB64
      );
    }

    var hndRecord = {
      HandoverID: generateId_('HND'),
      RiderID: rider.RiderID,
      RiderName: rider.FullName,
      BikeID: bike.BikeID,
      RegistrationNumber: bike.RegistrationNumber,
      BikeBrand: brandVal,
      BikeOwner: ownerVal,
      Project: projectVal,
      WorkLocation: locationVal,
      MulkiyaGiven: String(payload.MulkiyaGiven || ''),
      HelmetGiven: String(payload.HelmetGiven || ''),
      BikePhotoFileID: bikePhotoFileId,
      HandoverDate: handoverDate,
      HandoverTime: handoverTime,
      AdminEmail: ctx.admin.AdminEmail,
      Remarks: payload.Remarks || '',
      CreatedAt: now
    };
    appendRowObj_(FLEDX_SHEETS.HANDOVER, hndRecord);

    appendRowObj_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES, {
      AssignmentID: generateId_('ASN'),
      RiderID: rider.RiderID,
      RiderName: rider.FullName,
      BikeID: bike.BikeID,
      BikeBrand: brandVal,
      RegistrationNumber: bike.RegistrationNumber,
      WorkLocation: locationVal,
      AssignedDate: handoverDate,
      AssignmentStatus: 'ACTIVE',
      UpdatedAt: now
    });

    updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, {
      BikeStatus: 'ASSIGNED',
      ParkingLocation: '',
      WorkLocation: locationVal || bike.WorkLocation,
      UpdatedAt: now
    });
    updateRowObj_(FLEDX_SHEETS.RIDERS, rider._rowIndex, {
      Project: projectVal || rider.Project,
      WorkLocation: locationVal || rider.WorkLocation,
      UpdatedAt: now
    });

    createNotification_(rider.RiderID, 'Bike Assigned', 'Bike ' + (brandVal || bike.BikeBrand) + ' (' + bike.RegistrationNumber + ') has been handed over to you.', 'BIKE_ASSIGNED');
    logActivity_('ADMIN', ctx.admin.AdminID, 'BIKE_HANDOVER', 'Handed over ' + bike.BikeID + ' to ' + rider.RiderID);
    return jsonOk_('Bike handover completed successfully.', hndRecord);
  });
}

function handleCreateReceiving_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var riderId = String(payload.RiderID || '').trim().toUpperCase();
    if (!riderId) return jsonErr_('Please select a rider.');

    var active = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
      return a.RiderID === riderId && a.AssignmentStatus === 'ACTIVE';
    })[0];
    if (!active) return jsonErr_('NO BIKE ASSIGNED');

    var rawNext = String(payload.NextBikeStatus || 'PARKING').trim().toUpperCase();
    var nextBikeStatus = ['PARKING', 'AVAILABLE', 'MAINTENANCE'].indexOf(rawNext) !== -1 ? rawNext : 'PARKING';
    var allowedParking = ['HALA CARS', 'ABU DHABI', 'MADINA ZAYED', 'DUBAI', 'AL AIN'];
    var parkingLocation = nextBikeStatus === 'PARKING' ? String(payload.ParkingLocation || '').trim().toUpperCase() : '';
    if (nextBikeStatus === 'PARKING' && allowedParking.indexOf(parkingLocation) === -1) {
      return jsonErr_('Valid Parking Location is required when Next Bike Status is Parking (HALA CARS, ABU DHABI, MADINA ZAYED, DUBAI, AL AIN).');
    }

    var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', active.BikeID);
    var now = nowDubai_();
    var rcvId = generateId_('RCV');

    var photoIds = [];
    var photoInputs = Array.isArray(payload.Photos) ? payload.Photos : [];
    if (!photoInputs.length && payload.PhotoBase64 && payload.PhotoMimeType) {
      photoInputs.push({ Base64Data: payload.PhotoBase64, MimeType: payload.PhotoMimeType, FileName: payload.PhotoFileName });
    }
    var folderKey = getProp_(PROP_KEYS.RECEIVING_FOLDER_ID) ? PROP_KEYS.RECEIVING_FOLDER_ID : PROP_KEYS.BIKE_PHOTOS_FOLDER_ID;
    for (var i = 0; i < photoInputs.length; i++) {
      var p = photoInputs[i];
      if (p && p.Base64Data && p.MimeType) {
        var cleanB64 = String(p.Base64Data);
        if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
        photoIds.push(savePrivateDriveFile_(folderKey, active.BikeID, active.BikeID + '_RCV_' + (i + 1) + '_' + (p.FileName || 'photo.jpg'), p.MimeType, cleanB64));
      }
    }

    var damageList = Array.isArray(payload.DamageChecklist) ? payload.DamageChecklist.join(', ') : String(payload.DamageChecklist || '');
    var missingList = Array.isArray(payload.MissingItemsChecklist) ? payload.MissingItemsChecklist.join(', ') : String(payload.MissingItemsChecklist || '');
    var penaltyProposed = String(payload.PenaltyProposed || '').toUpperCase() === 'TRUE' || payload.PenaltyProposed === true;
    var penaltyAmount = penaltyProposed ? Number(payload.PenaltyAmount || 0) : 0;
    var penaltyReason = penaltyProposed ? String(payload.PenaltyReason || '').trim() : '';

    var recDate = String(payload.ReceivingDate || todayDubai_()).trim() || todayDubai_();
    var recTime = String(payload.ReceivingTime || now.split(' ')[1].substring(0, 5)).trim();

    var rcvRecord = {
      ReceivingID: rcvId,
      RiderID: active.RiderID,
      RiderName: active.RiderName,
      BikeID: active.BikeID,
      RegistrationNumber: active.RegistrationNumber,
      ReceivingDate: recDate,
      ReceivingTime: recTime,
      MulkiyaReturned: String(payload.MulkiyaReturned || ''),
      HelmetReturned: String(payload.HelmetReturned || ''),
      BikeCondition: String(payload.BikeCondition || ''),
      DamageChecklist: damageList,
      MissingItemsChecklist: missingList,
      PenaltyProposed: penaltyProposed ? 'TRUE' : 'FALSE',
      PenaltyAmount: penaltyAmount,
      PenaltyReason: penaltyReason,
      NextBikeStatus: nextBikeStatus,
      ParkingLocation: parkingLocation,
      PhotoFileIDs: photoIds.join(','),
      AdminEmail: ctx.admin.AdminEmail,
      Remarks: String(payload.Remarks || ''),
      CreatedAt: now
    };
    appendRowObj_(FLEDX_SHEETS.RECEIVING, rcvRecord);

    updateRowObj_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES, active._rowIndex, {
      AssignmentStatus: 'INACTIVE',
      UpdatedAt: now
    });
    if (bike) {
      updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, {
        BikeStatus: nextBikeStatus,
        ParkingLocation: parkingLocation,
        WorkLocation: parkingLocation || bike.WorkLocation,
        UpdatedAt: now
      });
    }

    if (nextBikeStatus === 'MAINTENANCE') {
      appendRowObj_(FLEDX_SHEETS.MAINTENANCE_HISTORY, {
        MaintenanceID: generateId_('MNT'),
        BikeID: active.BikeID,
        RegistrationNumber: active.RegistrationNumber,
        InspectionID: '',
        IssueSummary: [payload.BikeCondition, damageList, missingList, payload.Remarks].filter(Boolean).join(' · ') || 'Moved to maintenance via Receiving',
        Status: 'OPEN',
        ReportedBy: ctx.admin.AdminEmail,
        ResolvedBy: '',
        ResolvedAt: '',
        ResolutionNotes: '',
        CreatedAt: now
      });
    }

    if (penaltyProposed && penaltyAmount > 0) {
      var penId = generateId_('PEN');
      var penReason = penaltyReason || 'Receiving damage/missing item proposal';
      appendRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, {
        PenaltyID: penId,
        PenaltyDate: recDate,
        Source: 'RECEIVING',
        ReferenceID: rcvId,
        RiderID: active.RiderID,
        RiderName: active.RiderName,
        BikeID: active.BikeID,
        RegistrationNumber: active.RegistrationNumber,
        ProposedAmount: penaltyAmount,
        FinalAmount: penaltyAmount,
        PaidAmount: 0,
        OutstandingBalance: 0,
        PaymentStatus: 'N/A',
        Reason: penReason,
        Description: [damageList, missingList, payload.Remarks].filter(Boolean).join(' · '),
        ApprovalStatus: 'PENDING',
        RejectionReason: '',
        ProposedBy: ctx.admin.AdminEmail,
        ReviewedBy: '',
        ReviewedAt: '',
        PaidAt: '',
        AdminRemarks: '',
        CreatedAt: now,
        UpdatedAt: now,
        Is_Deleted: 'FALSE'
      });
      createNotification_(
        active.RiderID,
        'New Penalty Proposed (Pending Admin Approval)',
        'Penalty ' + penId + ' for ' + penaltyAmount + ' AED (' + penReason + ') was proposed during bike receiving and awaits Admin approval.',
        'PENALTY_PROPOSED'
      );
    }

    createNotification_(active.RiderID, 'Bike Received', 'Bike ' + active.RegistrationNumber + ' has been received back by FLEDX.', 'BIKE_RECEIVED');
    logActivity_('ADMIN', ctx.admin.AdminID, 'BIKE_RECEIVING', 'Received ' + active.BikeID + ' from ' + active.RiderID + ' -> ' + nextBikeStatus);
    return jsonOk_('Bike received and rider bike access closed.', rcvRecord);
  });
}

function handleCreateBikeInspection_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var bikeId = String(payload.BikeID || '').trim().toUpperCase();
    if (!bikeId) return jsonErr_('Please select a bike to inspect.');
    var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId);
    if (!bike) return jsonErr_('Selected bike not found.');

    var now = nowDubai_();
    var inspId = generateId_('INS');
    var photoIds = [];
    var photoInputs = Array.isArray(payload.Photos) ? payload.Photos : [];
    var folderKey = getProp_(PROP_KEYS.INSPECTION_FOLDER_ID) ? PROP_KEYS.INSPECTION_FOLDER_ID : PROP_KEYS.BIKE_PHOTOS_FOLDER_ID;
    for (var i = 0; i < photoInputs.length; i++) {
      var p = photoInputs[i];
      if (p && p.Base64Data && p.MimeType) {
        var cleanB64 = String(p.Base64Data);
        if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
        photoIds.push(savePrivateDriveFile_(folderKey, bike.BikeID, bike.BikeID + '_INS_' + (i + 1) + '_' + (p.FileName || 'insp.jpg'), p.MimeType, cleanB64));
      }
    }

    var issues = Array.isArray(payload.IssueChecklist) ? payload.IssueChecklist.join(', ') : String(payload.IssueChecklist || '');
    var rawNext = String(payload.NextBikeStatus || '').trim().toUpperCase();
    var validNext = ['AVAILABLE', 'MAINTENANCE', 'PARKING'].indexOf(rawNext) !== -1 ? rawNext : '';

    var record = {
      InspectionID: inspId,
      BikeID: bike.BikeID,
      RegistrationNumber: bike.RegistrationNumber,
      BikeBrand: bike.BikeBrand,
      InspectionResult: String(payload.InspectionResult || ''),
      IssueChecklist: issues,
      Description: String(payload.Description || ''),
      Remarks: String(payload.Remarks || ''),
      NextBikeStatus: validNext || bike.BikeStatus,
      PhotoFileIDs: photoIds.join(','),
      InspectedBy: ctx.admin.AdminEmail,
      InspectionDate: todayDubai_(),
      CreatedAt: now
    };
    appendRowObj_(FLEDX_SHEETS.BIKE_INSPECTIONS, record);

    if (validNext) {
      updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, { BikeStatus: validNext, UpdatedAt: now });
    }
    if (validNext === 'MAINTENANCE' || String(payload.InspectionResult || '') === 'Maintenance Required') {
      appendRowObj_(FLEDX_SHEETS.MAINTENANCE_HISTORY, {
        MaintenanceID: generateId_('MNT'),
        BikeID: bike.BikeID,
        RegistrationNumber: bike.RegistrationNumber,
        InspectionID: inspId,
        IssueSummary: [payload.InspectionResult, issues, payload.Description, payload.Remarks].filter(Boolean).join(' · ') || 'Inspection flagged maintenance',
        Status: 'OPEN',
        ReportedBy: ctx.admin.AdminEmail,
        ResolvedBy: '',
        ResolvedAt: '',
        ResolutionNotes: '',
        CreatedAt: now
      });
    }
    logActivity_('ADMIN', ctx.admin.AdminID, 'BIKE_INSPECTION', 'Inspected ' + bike.BikeID + ' -> ' + record.NextBikeStatus);
    return jsonOk_('Bike inspection saved.', record);
  });
}

function handleGetBikeInspections_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Bike inspections loaded.', getAllRows_(FLEDX_SHEETS.BIKE_INSPECTIONS).reverse());
}

function handleGetMaintenanceHistory_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Maintenance history loaded.', getAllRows_(FLEDX_SHEETS.MAINTENANCE_HISTORY).reverse());
}

function handleResolveMaintenance_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var bikeId = String(payload.BikeID || '').trim().toUpperCase();
  var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId);
  if (!bike) return jsonErr_('Bike not found.');
  var now = nowDubai_();
  var nextStatus = String(payload.NextBikeStatus || 'AVAILABLE').toUpperCase();
  if (['AVAILABLE', 'PARKING'].indexOf(nextStatus) === -1) nextStatus = 'AVAILABLE';
  updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, { BikeStatus: nextStatus, UpdatedAt: now });
  var rows = getAllRows_(FLEDX_SHEETS.MAINTENANCE_HISTORY);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].BikeID).toUpperCase() === bikeId && rows[i].Status === 'OPEN') {
      updateRowObj_(FLEDX_SHEETS.MAINTENANCE_HISTORY, rows[i]._rowIndex, {
        Status: 'COMPLETED',
        ResolvedBy: ctx.admin.AdminEmail,
        ResolvedAt: now,
        ResolutionNotes: String(payload.ResolutionNotes || '')
      });
    }
  }
  logActivity_('ADMIN', ctx.admin.AdminID, 'RESOLVE_MAINTENANCE', 'Marked ' + bikeId + ' as ' + nextStatus);
  return jsonOk_('Bike ' + bikeId + ' marked ' + nextStatus + '.', null);
}

function handleGetPenaltyRecords_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var rows = getAllRows_(FLEDX_SHEETS.PENALTY_RECORDS)
    .filter(isPenaltyNotDeletedGas_)
    .map(normalizePenaltyRecordGas_)
    .reverse();
  return jsonOk_('Penalty records loaded.', rows);
}

function handleCreatePenalty_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var riderId = String(payload.RiderID || '').trim().toUpperCase();
    if (!riderId) return jsonErr_('Please select a Rider.');
    var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', riderId);
    if (!rider || String(rider.Is_Deleted || '').toUpperCase() === 'TRUE') {
      return jsonErr_('Rider "' + riderId + '" not found.');
    }
    var amount = roundAedGas_(payload.ProposedAmount !== undefined ? payload.ProposedAmount : (payload.Amount !== undefined ? payload.Amount : payload.FinalAmount));
    if (!isFinite(amount) || amount <= 0) return jsonErr_('Penalty amount must be greater than 0 AED.');
    var reason = String(payload.Reason || '').trim();
    if (!reason) return jsonErr_('Penalty reason is required.');

    var bikeId = String(payload.BikeID || '').trim().toUpperCase();
    var bike = bikeId ? findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId) : getActiveBikeForRider_(riderId);
    var now = nowDubai_();
    var penaltyDate = String(payload.PenaltyDate || todayDubai_()).trim().slice(0, 10) || todayDubai_();
    var penId = generateId_('PEN');

    var record = {
      PenaltyID: penId,
      PenaltyDate: penaltyDate,
      Source: String(payload.Source || 'ADMIN_MANUAL').trim().toUpperCase(),
      ReferenceID: String(payload.ReferenceID || '').trim(),
      RiderID: rider.RiderID,
      RiderName: rider.FullName || rider.RiderID,
      BikeID: bike ? String(bike.BikeID || '') : bikeId,
      RegistrationNumber: bike ? String(bike.RegistrationNumber || '') : String(payload.RegistrationNumber || ''),
      ProposedAmount: amount,
      FinalAmount: amount,
      PaidAmount: 0,
      OutstandingBalance: 0,
      PaymentStatus: 'N/A',
      Reason: reason,
      Description: String(payload.Description || '').trim(),
      ApprovalStatus: 'PENDING',
      RejectionReason: '',
      ProposedBy: ctx.admin.AdminEmail || ctx.admin.AdminID,
      ReviewedBy: '',
      ReviewedAt: '',
      PaidAt: '',
      AdminRemarks: String(payload.AdminRemarks || '').trim(),
      CreatedAt: now,
      UpdatedAt: now,
      Is_Deleted: 'FALSE'
    };
    appendRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, record);
    createNotification_(
      rider.RiderID,
      'New Penalty Proposed (Pending Admin Approval)',
      'Penalty ' + penId + ' for ' + amount + ' AED (' + reason + ') was proposed and is awaiting Admin approval.',
      'PENALTY_PROPOSED'
    );
    logActivity_('ADMIN', ctx.admin.AdminID, 'CREATE_PENALTY', 'Proposed ' + penId + ' for ' + rider.RiderID + ': ' + amount + ' AED');
    return jsonOk_('Penalty proposal created with status PENDING ADMIN APPROVAL.', normalizePenaltyRecordGas_(record));
  });
}

function handleReviewPenalty_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var pen = findRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, 'PenaltyID', payload.PenaltyID);
    if (!pen) return jsonErr_('Penalty record not found.');
    var status = String(payload.ApprovalStatus || '').trim().toUpperCase();
    if (['APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'].indexOf(status) === -1) {
      return jsonErr_('ApprovalStatus must be APPROVED, REJECTED, CANCELLED, or DISPUTED.');
    }
    var remarks = String(payload.AdminRemarks || '').trim();
    var rejReason = String(payload.RejectionReason || remarks || '').trim();
    if (status === 'REJECTED' && !rejReason) {
      return jsonErr_('Rejection reason is required when rejecting a penalty.');
    }
    var finalAmt = payload.FinalAmount !== undefined && payload.FinalAmount !== ''
      ? roundAedGas_(payload.FinalAmount)
      : roundAedGas_(pen.FinalAmount || pen.ProposedAmount || 0);
    if (!isFinite(finalAmt) || finalAmt < 0) return jsonErr_('Invalid FinalAmount.');

    var now = nowDubai_();
    var updates = {
      ApprovalStatus: status,
      FinalAmount: finalAmt,
      AdminRemarks: remarks || rejReason || String(pen.AdminRemarks || ''),
      ReviewedBy: ctx.admin.AdminEmail || ctx.admin.AdminID,
      ReviewedAt: now,
      UpdatedAt: now
    };
    if (status === 'REJECTED') {
      updates.RejectionReason = rejReason;
      updates.PaidAmount = 0;
      updates.OutstandingBalance = 0;
      updates.PaymentStatus = 'N/A';
    } else if (status === 'CANCELLED') {
      updates.PaidAmount = 0;
      updates.OutstandingBalance = 0;
      updates.PaymentStatus = 'CANCELLED';
    } else {
      updates.RejectionReason = '';
      var curPaid = Math.min(finalAmt, Math.max(0, roundAedGas_(pen.PaidAmount || 0)));
      updates.PaidAmount = curPaid;
      updates.OutstandingBalance = roundAedGas_(Math.max(0, finalAmt - curPaid));
      updates.PaymentStatus = finalAmt > 0 && curPaid >= finalAmt ? 'PAID' : (curPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
    }

    updateRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, pen._rowIndex, updates);
    if (pen.RiderID) {
      if (status === 'APPROVED') {
        createNotification_(pen.RiderID, 'Penalty Approved', 'Penalty ' + pen.PenaltyID + ' of ' + finalAmt + ' AED (' + pen.Reason + ') was approved by Admin.', 'PENALTY_APPROVED');
      } else if (status === 'REJECTED') {
        createNotification_(pen.RiderID, 'Penalty Rejected', 'Penalty ' + pen.PenaltyID + ' (' + pen.Reason + ') was rejected by Admin. Reason: ' + rejReason, 'PENALTY_REJECTED');
      } else if (status === 'CANCELLED') {
        createNotification_(pen.RiderID, 'Penalty Cancelled', 'Penalty ' + pen.PenaltyID + ' (' + pen.Reason + ') was cancelled by Admin.', 'PENALTY_CANCELLED');
      } else if (status === 'DISPUTED') {
        createNotification_(pen.RiderID, 'Penalty Marked Disputed', 'Penalty ' + pen.PenaltyID + ' (' + pen.Reason + ') status updated to DISPUTED by Admin.', 'PENALTY_UPDATED');
      }
    }
    logActivity_('ADMIN', ctx.admin.AdminID, 'REVIEW_PENALTY', pen.PenaltyID + ' -> ' + status);
    var updated = findRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, 'PenaltyID', pen.PenaltyID);
    return jsonOk_('Penalty ' + status.toLowerCase() + '.', normalizePenaltyRecordGas_(updated || pen));
  });
}

function handleRecordPenaltyPayment_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var pen = findRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, 'PenaltyID', payload.PenaltyID);
    if (!pen) return jsonErr_('Penalty record not found.');
    var appStatus = String(pen.ApprovalStatus || 'PENDING').trim().toUpperCase();
    if (['APPROVED', 'DISPUTED'].indexOf(appStatus) === -1) {
      return jsonErr_('Cannot record payment when penalty status is ' + appStatus + '. Approve the penalty first.');
    }
    var finalAmt = roundAedGas_(pen.FinalAmount || pen.ProposedAmount || 0);
    var markFull = payload.MarkFullPaid === true || String(payload.MarkFullPaid || '').toUpperCase() === 'TRUE';
    var newPaid = markFull
      ? finalAmt
      : (payload.PaymentDelta !== undefined
          ? roundAedGas_(Number(pen.PaidAmount || 0) + Number(payload.PaymentDelta || 0))
          : roundAedGas_(payload.PaidAmount || 0));
    if (!isFinite(newPaid) || newPaid < 0) return jsonErr_('Paid amount cannot be negative.');
    if (newPaid > finalAmt) newPaid = finalAmt;
    var outstanding = roundAedGas_(Math.max(0, finalAmt - newPaid));
    var payStatus = finalAmt > 0 && newPaid >= finalAmt ? 'PAID' : (newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
    var now = nowDubai_();

    var updates = {
      PaidAmount: newPaid,
      OutstandingBalance: outstanding,
      PaymentStatus: payStatus,
      PaidAt: (payStatus === 'PAID' || payStatus === 'PARTIALLY_PAID') ? String(payload.PaidAt || now).trim() : '',
      UpdatedAt: now
    };
    if (payload.AdminRemarks !== undefined) {
      updates.AdminRemarks = String(payload.AdminRemarks).trim();
    }
    updateRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, pen._rowIndex, updates);

    if (pen.RiderID) {
      createNotification_(
        pen.RiderID,
        payStatus === 'PAID' ? 'Penalty Marked Paid' : 'Penalty Payment Updated',
        payStatus === 'PAID'
          ? 'Penalty ' + pen.PenaltyID + ' (' + finalAmt + ' AED · ' + pen.Reason + ') has been marked PAID.'
          : 'Payment recorded on Penalty ' + pen.PenaltyID + ': ' + newPaid + ' AED paid, ' + outstanding + ' AED outstanding.',
        payStatus === 'PAID' ? 'PENALTY_PAID' : 'PENALTY_UPDATED'
      );
    }
    logActivity_('ADMIN', ctx.admin.AdminID, 'PENALTY_PAYMENT', pen.PenaltyID + ' -> ' + payStatus + ' (' + newPaid + '/' + finalAmt + ' AED)');
    var updated = findRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, 'PenaltyID', pen.PenaltyID);
    return jsonOk_('Penalty payment updated.', normalizePenaltyRecordGas_(updated || pen));
  });
}

function handleUpdatePenaltyRecord_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var pen = findRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, 'PenaltyID', payload.PenaltyID);
    if (!pen) return jsonErr_('Penalty record not found.');
    var now = nowDubai_();
    var updates = { UpdatedAt: now };
    if (payload.Reason !== undefined && String(payload.Reason).trim()) updates.Reason = String(payload.Reason).trim();
    if (payload.Description !== undefined) updates.Description = String(payload.Description).trim();
    if (payload.PenaltyDate !== undefined && String(payload.PenaltyDate).trim()) updates.PenaltyDate = String(payload.PenaltyDate).trim().slice(0, 10);
    if (payload.FinalAmount !== undefined && payload.FinalAmount !== '') {
      var amt = roundAedGas_(payload.FinalAmount);
      if (!isFinite(amt) || amt < 0) return jsonErr_('Invalid amount.');
      updates.FinalAmount = amt;
    }
    if (payload.AdminRemarks !== undefined) updates.AdminRemarks = String(payload.AdminRemarks).trim();
    if (payload.ApprovalStatus !== undefined && String(payload.ApprovalStatus).trim()) {
      var nextStatus = String(payload.ApprovalStatus).trim().toUpperCase();
      if (['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'].indexOf(nextStatus) === -1) {
        return jsonErr_('Invalid penalty status.');
      }
      if (nextStatus === 'REJECTED' && !String(payload.RejectionReason || payload.AdminRemarks || pen.AdminRemarks || '').trim()) {
        return jsonErr_('Rejection reason is required when rejecting a penalty.');
      }
      updates.ApprovalStatus = nextStatus;
      if (nextStatus === 'REJECTED') {
        updates.RejectionReason = String(payload.RejectionReason || payload.AdminRemarks || pen.AdminRemarks || '').trim();
      }
    }
    var merged = {};
    for (var k in pen) merged[k] = pen[k];
    for (var uk in updates) merged[uk] = updates[uk];
    var normalized = normalizePenaltyRecordGas_(merged);
    updates.PaidAmount = normalized.PaidAmount;
    updates.OutstandingBalance = normalized.OutstandingBalance;
    updates.PaymentStatus = normalized.PaymentStatus;
    updateRowObj_(FLEDX_SHEETS.PENALTY_RECORDS, pen._rowIndex, updates);

    if (pen.RiderID) {
      var st = String(merged.ApprovalStatus || '');
      createNotification_(
        pen.RiderID,
        st === 'CANCELLED' ? 'Penalty Cancelled' : 'Penalty Record Updated',
        'Penalty ' + pen.PenaltyID + ' (' + normalized.Reason + ') was updated by Admin. Status: ' + normalized.DisplayStatus + ', Amount: ' + normalized.FinalAmount + ' AED.',
        st === 'CANCELLED' ? 'PENALTY_CANCELLED' : 'PENALTY_UPDATED'
      );
    }
    logActivity_('ADMIN', ctx.admin.AdminID, 'UPDATE_PENALTY', 'Updated ' + pen.PenaltyID);
    return jsonOk_('Penalty record updated.', normalized);
  });
}

function handleGetLiveAssignments_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var active = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
    return a.AssignmentStatus === 'ACTIVE';
  });
  return jsonOk_('Live assignments loaded.', {
    active: active,
    handovers: getAllRows_(FLEDX_SHEETS.HANDOVER).reverse(),
    receivings: getAllRows_(FLEDX_SHEETS.RECEIVING).reverse()
  });
}

function handleGetAllDocuments_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Documents loaded.', getAllRows_(FLEDX_SHEETS.DOCUMENTS).reverse());
}

function handleGetDriveFilesRegistry_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Drive file registry loaded.', getAllRows_(FLEDX_SHEETS.DRIVE_FILES).reverse());
}

function handleRunMulkiyaExpiryCheck_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var res = checkMulkiyaExpiryDaily_();
  logActivity_('ADMIN', ctx.admin.AdminID, 'MULKIYA_EXPIRY_CHECK', 'Checked ' + res.checkedBikes + ' bikes (' + res.notificationsCreated + ' alerts).');
  return jsonOk_('Mulkiya expiry check complete.', res);
}

function handleReplaceDocument_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var targetDocId = String(payload.DocumentID || '').trim();
    var fileName = String(payload.FileName || 'replacement.pdf').trim();
    var mimeType = String(payload.MimeType || '').trim();
    var base64Data = String(payload.Base64Data || '').trim();
    var expiryDate = String(payload.ExpiryDate || '').trim();
    var adminRemarks = String(payload.AdminRemarks || 'Replaced by Admin').trim();
    if (!base64Data || !mimeType) return jsonErr_('Replacement file data and MIME type are required.');

    var oldDoc = targetDocId ? findRowObj_(FLEDX_SHEETS.DOCUMENTS, 'DocumentID', targetDocId) : null;
    var docType = String((oldDoc && oldDoc.DocumentType) || payload.DocumentType || 'MULKIYA').trim().toUpperCase();
    var bikeId = String((oldDoc && oldDoc.BikeID) || payload.BikeID || '').trim().toUpperCase();
    var riderId = String((oldDoc && oldDoc.RiderID) || payload.RiderID || '').trim().toUpperCase();
    if (!oldDoc && !bikeId && !riderId) return jsonErr_('Document, Bike ID, or Rider ID is required.');

    var now = nowDubai_();
    var newDocId = generateId_('DOC');
    var rootProp = docType === 'MULKIYA' ? PROP_KEYS.MULKIYA_FOLDER_ID : PROP_KEYS.DOCS_FOLDER_ID;
    var subFolder = bikeId || riderId || 'GENERAL';
    var uploaded = savePrivateDriveFileWithMeta_(
      rootProp,
      subFolder,
      subFolder + '_' + docType + '_' + fileName,
      mimeType,
      base64Data,
      {
        fileType: docType,
        relatedRecordId: newDocId,
        relatedRiderId: riderId,
        relatedBikeId: bikeId,
        uploadedBy: ctx.admin.AdminEmail,
        documentStatus: 'ACTIVE'
      }
    );

    var allDocs = getAllRows_(FLEDX_SHEETS.DOCUMENTS);
    var prevId = '';
    for (var i = 0; i < allDocs.length; i++) {
      var d = allDocs[i];
      var match = (oldDoc && d.DocumentID === oldDoc.DocumentID) || (docType === 'MULKIYA' && bikeId && String(d.BikeID).toUpperCase() === bikeId && String(d.DocumentType).toUpperCase() === 'MULKIYA' && String(d.IsReplaced || '').toUpperCase() !== 'TRUE');
      if (match) {
        if (!prevId) prevId = d.DocumentID;
        updateRowObj_(FLEDX_SHEETS.DOCUMENTS, d._rowIndex, {
          IsReplaced: 'TRUE',
          Document_Status: 'REPLACED',
          ReplacedAt: now,
          ReplacedBy: ctx.admin.AdminEmail,
          ReplacedByDocID: newDocId
        });
      }
    }

    var nextExpiry = expiryDate || (oldDoc && oldDoc.ExpiryDate) || '';
    var newDoc = {
      DocumentID: newDocId,
      RiderID: riderId,
      BikeID: bikeId,
      DocumentType: docType,
      DriveFileID: uploaded.fileId,
      File_ID: uploaded.fileId,
      Drive_View_Link: uploaded.driveViewLink,
      Drive_Download_Link: uploaded.driveDownloadLink,
      FileName: fileName,
      UploadDate: now,
      ExpiryDate: nextExpiry,
      ReviewStatus: 'APPROVED',
      Document_Status: 'ACTIVE',
      IsReplaced: 'FALSE',
      PreviousDocumentID: prevId || targetDocId || '',
      ReplacedByDocID: '',
      ReplacedBy: '',
      ReplacedAt: '',
      AdminRemarks: adminRemarks,
      ReviewedBy: ctx.admin.AdminEmail,
      ReviewedAt: now
    };
    appendRowObj_(FLEDX_SHEETS.DOCUMENTS, newDoc);

    if (docType === 'MULKIYA' && bikeId) {
      var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId);
      if (bike) {
        var mInfo = computeMulkiyaInfo_(nextExpiry, uploaded.fileId);
        updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, {
          MulkiyaFileID: uploaded.fileId,
          MulkiyaExpiry: nextExpiry,
          Mulkiya_Expiry_Date: mInfo.Mulkiya_Expiry_Date,
          Mulkiya_Status: mInfo.Mulkiya_Status,
          Days_To_Expiry: mInfo.Days_To_Expiry === null ? '' : mInfo.Days_To_Expiry,
          Mulkiya_Drive_File_ID: uploaded.fileId,
          Mulkiya_View_Link: uploaded.driveViewLink,
          UpdatedAt: now,
          Last_Updated_At: now
        });
      }
    }

    logActivity_('ADMIN', ctx.admin.AdminID, 'REPLACE_DOCUMENT', 'Replaced ' + docType + ' -> ' + newDocId);
    return jsonOk_('Document replaced successfully and previous version preserved in history.', newDoc);
  });
}

function handleReviewDocument_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var doc = findRowObj_(FLEDX_SHEETS.DOCUMENTS, 'DocumentID', payload.DocumentID);
  if (!doc) return jsonErr_('Document not found.');
  var status = String(payload.ReviewStatus || '').trim();
  if (['APPROVED', 'REJECTED', 'EXPIRED'].indexOf(status) === -1) return jsonErr_('Invalid review status.');
  updateRowObj_(FLEDX_SHEETS.DOCUMENTS, doc._rowIndex, {
    ReviewStatus: status,
    Document_Status: status === 'APPROVED' ? 'ACTIVE' : status,
    AdminRemarks: payload.AdminRemarks || '',
    ReviewedBy: ctx.admin.AdminEmail,
    ReviewedAt: nowDubai_()
  });
  if (doc.RiderID) {
    createNotification_(doc.RiderID, 'Document ' + status, 'Your ' + doc.DocumentType + ' was marked ' + status + '.', 'DOCUMENT_' + status);
  }
  logActivity_('ADMIN', ctx.admin.AdminID, 'REVIEW_DOCUMENT', doc.DocumentID + ' -> ' + status);
  return jsonOk_('Document review saved.', null);
}

function handleGetAllRequests_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Requests loaded.', getAllRows_(FLEDX_SHEETS.REQUESTS).reverse());
}

function handleReviewRequest_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var reqRow = findRowObj_(FLEDX_SHEETS.REQUESTS, 'RequestID', payload.RequestID);
  if (!reqRow) return jsonErr_('Request not found.');
  var status = String(payload.Status || 'APPROVED').trim();
  updateRowObj_(FLEDX_SHEETS.REQUESTS, reqRow._rowIndex, {
    Status: status,
    AdminRemarks: String(payload.AdminRemarks || ''),
    UpdatedAt: nowDubai_()
  });
  createNotification_(reqRow.RiderID, 'Request ' + status, 'Your ' + reqRow.RequestType + ' request is now ' + status + '.', 'REQUEST_UPDATE');
  logActivity_('ADMIN', ctx.admin.AdminID, 'REVIEW_REQUEST', reqRow.RequestID + ' -> ' + status);
  return jsonOk_('Request updated.', null);
}

function handleGetOilBaselines_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Oil baseline entries loaded.', getAllRows_(FLEDX_SHEETS.OIL_BASELINE_KM).reverse());
}

function handleAddOilBaseline_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var rawPlate = String(payload.RegistrationNumber || '').trim().toUpperCase();
    var rawBikeId = String(payload.BikeID || '').trim().toUpperCase();
    var oldKm = Number(payload.OldKM);
    var serviceDate = String(payload.ServiceDate || todayDubai_()).slice(0, 10);
    if (!rawPlate && !rawBikeId) return jsonErr_('Bike Number (Registration Number) is required.');
    if (isNaN(oldKm) || oldKm < 0) return jsonErr_('Enter a valid numeric Old KM.');

    var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
    var matchedBike = bikes.filter(function (b) {
      return (rawBikeId && String(b.BikeID).toUpperCase() === rawBikeId) || (rawPlate && normalizePlate_(b.RegistrationNumber) === normalizePlate_(rawPlate));
    })[0];

    var now = nowDubai_();
    var entry = {
      BaselineID: generateId_('BASE'),
      BikeID: matchedBike ? matchedBike.BikeID : rawBikeId,
      RegistrationNumber: matchedBike ? matchedBike.RegistrationNumber : rawPlate,
      OldKM: oldKm,
      ServiceDate: serviceDate,
      Notes: String(payload.Notes || 'Admin added Old KM entry'),
      AddedBy: ctx.admin.AdminEmail,
      CreatedAt: now
    };
    appendRowObj_(FLEDX_SHEETS.OIL_BASELINE_KM, entry);
    if (matchedBike && oldKm > Number(matchedBike.CurrentKM || 0)) {
      updateRowObj_(FLEDX_SHEETS.BIKES, matchedBike._rowIndex, { CurrentKM: oldKm, UpdatedAt: now });
    }
    logActivity_('ADMIN', ctx.admin.AdminID, 'ADD_OIL_BASELINE', 'Added Old KM ' + oldKm + ' for ' + entry.RegistrationNumber);
    return jsonOk_('Old KM entry added.', entry);
  });
}

function handleDeleteOilBaseline_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var row = findRowObj_(FLEDX_SHEETS.OIL_BASELINE_KM, 'BaselineID', payload.BaselineID);
  if (!row) return jsonErr_('Baseline entry not found.');
  getSpreadsheet_().getSheetByName(FLEDX_SHEETS.OIL_BASELINE_KM).deleteRow(row._rowIndex);
  logActivity_('ADMIN', ctx.admin.AdminID, 'DELETE_OIL_BASELINE', 'Deleted baseline ' + payload.BaselineID);
  return jsonOk_('Baseline entry deleted.', null);
}

function handleGetOilChangeRequests_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Oil change requests loaded.', getAllRows_(FLEDX_SHEETS.OIL_CHANGE).map(enrichOilChangeRow_).reverse());
}

function handleGetMechanicAssignments_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Mechanic assignments loaded.', getAllRows_(FLEDX_SHEETS.MECHANIC_ASSIGNMENTS).reverse());
}

function handleAdminAssignOilMechanic_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change request not found.');
    var mechId = String(payload.Mechanic_ID || payload.MechanicID || '').trim().toUpperCase();
    if (!mechId) return jsonErr_('Please select an active Oil Change Mechanic.');

    var wf = mapLegacyOilStatus_(oilRow.Workflow_Status || oilRow.RequestStatus);
    if (['APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'RETURNED_FOR_CORRECTION'].indexOf(wf) === -1) {
      return jsonErr_('Cannot assign mechanic when request is in status ' + wf + '.');
    }
    var mech = findMechanicById_(mechId);
    if (!mech) return jsonErr_('Mechanic "' + mechId + '" not found.');
    if (String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
      return jsonErr_('Mechanic "' + mechId + '" is not active.');
    }
    if (String(mech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
      return jsonErr_('Mechanic "' + mechId + '" does not have the OIL_CHANGE_MECHANIC role.');
    }

    var now = nowDubai_();
    var adminId = ctx.admin.AdminEmail || ctx.admin.AdminID;
    var reqId = oilRow.Request_ID || oilRow.RequestID;
    updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
      Mechanic_ID: mechId,
      Mechanic_Name: mech.FullName || mechId,
      Mechanic_Assigned_Date: now,
      Updated_At: now
    });
    var assignment = upsertOilMechanicAssignment_({
      requestId: reqId,
      bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
      registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
      riderId: oilRow.Rider_ID || oilRow.RiderID || '',
      mechId: mechId,
      mechName: mech.FullName || mechId,
      assignedBy: adminId,
      assignmentStatus: 'ASSIGNED',
      notes: String(payload.Notes || '').trim()
    });
    createNotification_(mechId, 'New Oil Change Job Assigned', 'Bike ' + (oilRow.Registration_Number || oilRow.Bike_ID) + ' · Request ' + reqId + ' assigned to you.', 'OIL_JOB_ASSIGNED');
    createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Oil Change Mechanic Assigned', 'Mechanic ' + mech.FullName + ' (' + mechId + ') was assigned to your oil change request (' + reqId + ').', 'OIL_MECHANIC_ASSIGNED');
    logActivity_('ADMIN', ctx.admin.AdminID, 'OIL_ASSIGN_MECHANIC', 'Assigned ' + reqId + ' to ' + mechId);
    return jsonOk_('Assigned request ' + reqId + ' to ' + mech.FullName + ' (' + mechId + ').', {
      oilRow: enrichOilChangeRow_(findOilRowById_(reqId)),
      assignment: assignment
    });
  });
}

function handleAdminReviewOilRequest_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change request not found.');
    var wf = mapLegacyOilStatus_(oilRow.Workflow_Status || oilRow.RequestStatus);
    if (wf !== 'PENDING_ADMIN_APPROVAL') return jsonErr_('Request is already in status ' + wf + '.');

    var decision = String(payload.Decision || '').trim().toUpperCase();
    var now = nowDubai_();
    var adminId = ctx.admin.AdminEmail || ctx.admin.AdminID;
    var reqId = oilRow.Request_ID || oilRow.RequestID;

    if (decision === 'ACCEPT') {
      var requestedMechId = String(payload.Mechanic_ID || payload.MechanicID || '').trim().toUpperCase();
      var assignedMech = null;
      if (requestedMechId) {
        assignedMech = findMechanicById_(requestedMechId);
        if (!assignedMech) return jsonErr_('Assigned mechanic "' + requestedMechId + '" not found.');
        if (String(assignedMech.Status || '').toUpperCase() !== 'APPROVED' || String(assignedMech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
          return jsonErr_('Mechanic "' + requestedMechId + '" is not active.');
        }
        if (String(assignedMech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
          return jsonErr_('Mechanic "' + requestedMechId + '" does not have the OIL_CHANGE_MECHANIC role.');
        }
      }

      var upd = {
        Admin_Status: 'APPROVED',
        Admin_ID: adminId,
        Admin_Approval_Date: now,
        Rejection_Reason: '',
        Workflow_Status: 'APPROVED_WAITING_MECHANIC',
        Updated_At: now
      };
      if (assignedMech) {
        upd.Mechanic_ID = String(assignedMech.MechanicID).toUpperCase();
        upd.Mechanic_Name = assignedMech.FullName || upd.Mechanic_ID;
        upd.Mechanic_Assigned_Date = now;
      }
      updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, upd);

      if (assignedMech) {
        var mId = String(assignedMech.MechanicID).toUpperCase();
        upsertOilMechanicAssignment_({
          requestId: reqId,
          bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
          registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
          riderId: oilRow.Rider_ID || oilRow.RiderID || '',
          mechId: mId,
          mechName: assignedMech.FullName || mId,
          assignedBy: adminId,
          assignmentStatus: 'ASSIGNED',
          notes: 'Assigned on Stage 1 approval'
        });
        createNotification_(mId, 'New Oil Change Job Assigned', 'Bike ' + (oilRow.Registration_Number || oilRow.Bike_ID) + ' · Request ' + reqId + ' assigned to you.', 'OIL_JOB_ASSIGNED');
      }

      createNotification_(
        String(oilRow.Rider_ID || oilRow.RiderID),
        'Oil Change Request Approved',
        assignedMech
          ? 'Your oil change request (' + reqId + ') was approved and assigned to Oil Mechanic ' + assignedMech.FullName + '.'
          : 'Your oil change request (' + reqId + ') was approved by Admin and is awaiting mechanic assignment.',
        'OIL_APPROVED_WAITING_MECHANIC'
      );
      logActivity_('ADMIN', ctx.admin.AdminID, 'OIL_STAGE1_ACCEPT', 'Accepted ' + reqId + ' -> APPROVED_WAITING_MECHANIC');
      return jsonOk_(
        assignedMech ? ('Oil change request approved and assigned to ' + assignedMech.FullName + '.') : 'Oil change request approved. Select an active Oil Change Mechanic to assign.',
        enrichOilChangeRow_(findOilRowById_(reqId))
      );
    }

    if (decision === 'REJECT') {
      var reason = String(payload.Rejection_Reason || payload.RejectionReason || payload.AdminRemarks || '').trim();
      if (!reason) return jsonErr_('Rejection reason is required.');
      updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
        Admin_Status: 'REJECTED',
        Admin_ID: adminId,
        Admin_Approval_Date: now,
        Rejection_Reason: reason,
        Workflow_Status: 'REJECTED',
        Updated_At: now
      });
      createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Oil Change Request Rejected', 'Your oil change request (' + reqId + ') was rejected: ' + reason, 'OIL_REJECTED');
      logActivity_('ADMIN', ctx.admin.AdminID, 'OIL_STAGE1_REJECT', 'Rejected ' + reqId + ': ' + reason);
      return jsonOk_('Oil change request rejected.', enrichOilChangeRow_(findOilRowById_(reqId)));
    }

    return jsonErr_('Decision must be ACCEPT or REJECT.');
  });
}

function handleAdminVerifyOilCompletion_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change request not found.');
    var wf = mapLegacyOilStatus_(oilRow.Workflow_Status || oilRow.RequestStatus);
    if (wf !== 'COMPLETED_PENDING_ADMIN_VERIFICATION') {
      return jsonErr_('Cannot verify completion from status ' + wf + '.');
    }

    var decision = String(payload.Decision || '').trim().toUpperCase();
    var now = nowDubai_();
    var adminId = ctx.admin.AdminEmail || ctx.admin.AdminID;
    var reqId = oilRow.Request_ID || oilRow.RequestID;

    if (decision === 'APPROVE') {
      var actualKm = Number(oilRow.Actual_Service_KM || oilRow.Submitted_Current_KM || oilRow.SubmittedKM || 0);
      var serviceDate = String(oilRow.Service_Completion_Date || todayDubai_()).slice(0, 10);
      var invoiceNo = String(oilRow.Invoice_Number || oilRow.InvoiceNumber || ('INV-' + Utilities.formatDate(new Date(), 'Asia/Dubai', 'yyyyMMdd') + '-' + Math.floor(1000 + Math.random() * 9000)));
      updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
        Final_Admin_Status: 'APPROVED',
        Final_Admin_ID: adminId,
        Final_Approval_Date: now,
        Final_Rejection_Reason: '',
        Workflow_Status: 'COMPLETED',
        Invoice_Number: invoiceNo,
        Updated_At: now
      });
      var invRec = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, 'Request_ID', reqId);
      if (invRec) {
        updateRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, invRec._rowIndex, {
          Invoice_Status: 'APPROVED',
          Verified_By: adminId,
          Verified_At: now,
          Updated_At: now
        });
      }
      var usageRows = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PART_USAGE);
      for (var ui = 0; ui < usageRows.length; ui++) {
        if (String(usageRows[ui].Request_ID || '').trim() === String(reqId)) {
          updateRowObj_(FLEDX_SHEETS.OIL_CHANGE_PART_USAGE, usageRows[ui]._rowIndex, { Is_Approved_Item: 'TRUE' });
        }
      }
      if (oilRow.Mechanic_ID) {
        upsertOilMechanicAssignment_({
          requestId: reqId,
          bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
          registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
          riderId: oilRow.Rider_ID || oilRow.RiderID || '',
          mechId: String(oilRow.Mechanic_ID).toUpperCase(),
          mechName: oilRow.Mechanic_Name || oilRow.Mechanic_ID,
          assignedBy: adminId,
          assignmentStatus: 'COMPLETED'
        });
      }
      var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', oilRow.Bike_ID || oilRow.BikeID);
      if (bike) {
        if (actualKm > Number(bike.CurrentKM || 0)) {
          updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, { CurrentKM: actualKm, UpdatedAt: now });
        }
        appendRowObj_(FLEDX_SHEETS.OIL_BASELINE_KM, {
          BaselineID: generateId_('BASE'),
          BikeID: bike.BikeID,
          RegistrationNumber: bike.RegistrationNumber,
          OldKM: actualKm,
          ServiceDate: serviceDate,
          Notes: 'Final verified oil change (' + reqId + ' · ' + (oilRow.Oil_Type || 'Oil Service') + ')',
          AddedBy: adminId,
          CreatedAt: now
        });
      }
      createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Oil Change Completed & Verified', 'Final Admin verification completed for ' + reqId + '. Last Approved Service KM updated to ' + actualKm + ' KM.', 'OIL_COMPLETED');
      if (oilRow.Mechanic_ID) {
        createNotification_(String(oilRow.Mechanic_ID).toUpperCase(), 'Oil Service Verified', 'Admin verified your completed oil service (' + reqId + ') at ' + actualKm + ' KM.', 'OIL_COMPLETED');
      }
      logActivity_('ADMIN', ctx.admin.AdminID, 'OIL_FINAL_APPROVE', 'Verified ' + reqId + ' at ' + actualKm + ' KM');
      return jsonOk_('Service completion verified. Last Approved KM updated to ' + actualKm + ' KM.', { oilRow: enrichOilChangeRow_(findOilRowById_(reqId)) });
    }

    if (decision === 'REJECT') {
      var reason = String(payload.Final_Rejection_Reason || payload.FinalRejectionReason || payload.RejectionReason || '').trim();
      if (!reason) return jsonErr_('Rejection reason is required.');
      updateRowObj_(FLEDX_SHEETS.OIL_CHANGE, oilRow._rowIndex, {
        Final_Admin_Status: 'REJECTED',
        Final_Admin_ID: adminId,
        Final_Approval_Date: now,
        Final_Rejection_Reason: reason,
        Workflow_Status: 'RETURNED_FOR_CORRECTION',
        Updated_At: now
      });
      var rejInv = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, 'Request_ID', reqId);
      if (rejInv) {
        updateRowObj_(FLEDX_SHEETS.OIL_CHANGE_INVOICES, rejInv._rowIndex, {
          Invoice_Status: 'RETURNED_FOR_CORRECTION',
          Remarks: reason,
          Updated_At: now
        });
      }
      if (oilRow.Mechanic_ID) {
        upsertOilMechanicAssignment_({
          requestId: reqId,
          bikeId: oilRow.Bike_ID || oilRow.BikeID || '',
          registrationNumber: oilRow.Registration_Number || oilRow.RegistrationNumber || '',
          riderId: oilRow.Rider_ID || oilRow.RiderID || '',
          mechId: String(oilRow.Mechanic_ID).toUpperCase(),
          mechName: oilRow.Mechanic_Name || oilRow.Mechanic_ID,
          assignedBy: adminId,
          assignmentStatus: 'RETURNED',
          notes: reason
        });
        createNotification_(String(oilRow.Mechanic_ID).toUpperCase(), 'Oil Service Returned for Correction', 'Request ' + reqId + ' returned by Admin: ' + reason, 'OIL_RETURNED_FOR_CORRECTION');
      }
      createNotification_(String(oilRow.Rider_ID || oilRow.RiderID), 'Oil Service Under Correction', 'Your oil change (' + reqId + ') was returned to workshop for correction: ' + reason, 'OIL_RETURNED_FOR_CORRECTION');
      logActivity_('ADMIN', ctx.admin.AdminID, 'OIL_FINAL_REJECT', 'Returned ' + reqId + ': ' + reason);
      return jsonOk_('Oil service returned to mechanic for correction.', { oilRow: enrichOilChangeRow_(findOilRowById_(reqId)) });
    }

    return jsonErr_('Decision must be APPROVE or REJECT.');
  });
}

function handleApproveOilChange_(payload) {
  payload.Decision = 'ACCEPT';
  return handleAdminReviewOilRequest_(payload);
}

function handleRejectOilChange_(payload) {
  payload.Decision = 'REJECT';
  payload.Rejection_Reason = payload.Rejection_Reason || payload.RejectionReason || payload.AdminRemarks || 'Rejected by Admin';
  return handleAdminReviewOilRequest_(payload);
}

function handleGetAllConversations_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var msgs = getAllRows_(FLEDX_SHEETS.CHAT_MESSAGES);
  var riders = getAllRows_(FLEDX_SHEETS.RIDERS);
  var riderMap = {};
  for (var i = 0; i < riders.length; i++) riderMap[riders[i].RiderID] = riders[i].FullName;

  var convs = {};
  for (var j = 0; j < msgs.length; j++) {
    var m = msgs[j];
    if (!convs[m.RiderID]) {
      convs[m.RiderID] = {
        RiderID: m.RiderID,
        RiderName: riderMap[m.RiderID] || m.RiderID,
        unreadCount: 0,
        messages: []
      };
    }
    convs[m.RiderID].messages.push(m);
    if (m.SenderType === 'RIDER' && String(m.IsRead).toUpperCase() !== 'TRUE') {
      convs[m.RiderID].unreadCount++;
    }
  }
  return jsonOk_('Conversations loaded.', Object.keys(convs).map(function (k) { return convs[k]; }));
}

function handleSendAdminMessage_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var riderId = String(payload.RiderID || '').trim();
  var text = String(payload.MessageText || '').trim();
  var fileId = '';
  var attachType = '';

  if (payload.Base64Data && payload.MimeType) {
    var cleanB64 = String(payload.Base64Data);
    if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
    fileId = savePrivateDriveFile_(
      PROP_KEYS.CHAT_FOLDER_ID,
      riderId,
      riderId + '_ADMIN_' + (payload.FileName || 'photo.jpg'),
      payload.MimeType,
      cleanB64
    );
    attachType = payload.MimeType;
  }
  if (!text && !fileId) return jsonErr_('Message text or attachment required.');

  var now = nowDubai_();
  appendRowObj_(FLEDX_SHEETS.CHAT_MESSAGES, {
    MessageID: generateId_('MSG'),
    ConversationID: 'CONV-' + riderId,
    RiderID: riderId,
    SenderType: 'ADMIN',
    MessageText: text,
    AttachmentFileID: fileId,
    AttachmentType: attachType,
    SentAt: now,
    IsRead: 'FALSE'
  });
  createNotification_(riderId, 'New Support Message', text || 'Admin sent an attachment.', 'ADMIN_CHAT');
  return jsonOk_('Reply sent.', null);
}

function handleGetActivityLogs_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Activity logs loaded.', getAllRows_(FLEDX_SHEETS.ACTIVITY_LOGS).slice(-200).reverse());
}

function handleManageDropdowns_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var map = {
    projects: { sheet: FLEDX_SHEETS.PROJECTS, idCol: 'ProjectID', nameCol: 'ProjectName', prefix: 'PRJ-' },
    bikeBrands: { sheet: FLEDX_SHEETS.BIKE_BRANDS, idCol: 'BrandID', nameCol: 'BrandName', prefix: 'BRD-' },
    bikeOwners: { sheet: FLEDX_SHEETS.BIKE_OWNERS, idCol: 'OwnerID', nameCol: 'OwnerName', prefix: 'OWN-' },
    workLocations: { sheet: FLEDX_SHEETS.WORK_LOCATIONS, idCol: 'LocationID', nameCol: 'LocationName', prefix: 'LOC-' }
  };
  var meta = map[payload.Category];
  if (!meta) return jsonErr_('Invalid dropdown category.');

  if (payload.Operation === 'LIST') {
    return jsonOk_('Dropdown items loaded.', getAllRows_(meta.sheet));
  }
  if (payload.Operation === 'ADD') {
    var rowObj = {};
    rowObj[meta.idCol] = generateId_(meta.prefix.replace('-', ''));
    rowObj[meta.nameCol] = String(payload.Value || '').trim();
    rowObj.IsActive = 'TRUE';
    appendRowObj_(meta.sheet, rowObj);
    logActivity_('ADMIN', ctx.admin.AdminID, 'DROPDOWN_ADD', 'Added ' + payload.Value + ' to ' + payload.Category);
    return jsonOk_('Dropdown item added.', rowObj);
  }
  if (payload.Operation === 'TOGGLE' || payload.Operation === 'EDIT') {
    var item = findRowObj_(meta.sheet, meta.idCol, payload.ItemID);
    if (!item) return jsonErr_('Item not found.');
    var upd = {};
    if (payload.Value !== undefined) upd[meta.nameCol] = String(payload.Value).trim();
    if (payload.IsActive !== undefined) upd.IsActive = String(payload.IsActive).toUpperCase();
    updateRowObj_(meta.sheet, item._rowIndex, upd);
    return jsonOk_('Dropdown item updated.', null);
  }
  return jsonErr_('Unknown dropdown operation.');
}

function handleGetAdminUsers_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var users = getAllRows_(FLEDX_SHEETS.ADMIN_USERS).map(function (u) {
    var copy = {};
    var keys = Object.keys(u);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] !== 'PasswordHash' && keys[i] !== '_rowIndex') copy[keys[i]] = u[keys[i]];
    }
    return copy;
  });
  return jsonOk_('Admin users loaded.', users);
}

function handleManageAdminUser_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN']);
  var op = String(payload.Operation || 'ADD').toUpperCase();
  if (op === 'ADD') {
    var email = String(payload.AdminEmail || '').trim().toLowerCase();
    var name = String(payload.AdminName || '').trim();
    var password = String(payload.Password || '').trim();
    var role = String(payload.Role || 'ADMIN').toUpperCase();
    if (!email || !name || !password) return jsonErr_('Name, Email, and Password are required.');
    if (findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminEmail', email)) return jsonErr_('Admin email already exists.');
    var created = {
      AdminID: generateId_('ADM'),
      AdminName: name,
      AdminEmail: email,
      PasswordHash: hashSecret_(password),
      Role: role,
      IsActive: 'TRUE',
      CreatedAt: nowDubai_()
    };
    appendRowObj_(FLEDX_SHEETS.ADMIN_USERS, created);
    logActivity_('ADMIN', ctx.admin.AdminID, 'ADD_ADMIN_USER', 'Created ' + role + ' ' + email);
    return jsonOk_('Admin user created.', null);
  }
  if (op === 'TOGGLE') {
    var target = findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminID', payload.AdminID);
    if (!target) return jsonErr_('Admin user not found.');
    var next = String(target.IsActive).toUpperCase() === 'TRUE' ? 'FALSE' : 'TRUE';
    updateRowObj_(FLEDX_SHEETS.ADMIN_USERS, target._rowIndex, { IsActive: next });
    logActivity_('ADMIN', ctx.admin.AdminID, 'TOGGLE_ADMIN_USER', target.AdminEmail + ' -> ' + next);
    return jsonOk_('Admin status updated.', null);
  }
  return jsonErr_('Invalid admin operation.');
}

function handleGetSettings_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Settings loaded.', getAllRows_(FLEDX_SHEETS.SETTINGS));
}

function handleUpdateSettings_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var updates = Array.isArray(payload.settings) ? payload.settings : [{ SettingKey: payload.SettingKey, SettingValue: payload.SettingValue }];
  for (var i = 0; i < updates.length; i++) {
    var item = updates[i];
    if (!item || !item.SettingKey) continue;
    var row = findRowObj_(FLEDX_SHEETS.SETTINGS, 'SettingKey', item.SettingKey);
    if (row) updateRowObj_(FLEDX_SHEETS.SETTINGS, row._rowIndex, { SettingValue: String(item.SettingValue || '') });
  }
  logActivity_('ADMIN', ctx.admin.AdminID, 'UPDATE_SETTINGS', 'Updated system settings.');
  return jsonOk_('Settings saved.', getAllRows_(FLEDX_SHEETS.SETTINGS));
}

function handleSyncFromServer_(payload) {
  var email = String(payload.AdminEmail || '').trim().toLowerCase();
  var password = String(payload.Password || '').trim();
  if (!getProp_(PROP_KEYS.SPREADSHEET_ID)) {
    setupFledxSystem();
  }
  var admin = findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminEmail', email);
  if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE' || !verifySecret_(password, admin.PasswordHash)) {
    return jsonErr_('Invalid Apps Script Admin email or password.');
  }
  if (['SUPER_ADMIN', 'ADMIN'].indexOf(admin.Role) === -1) {
    return jsonErr_('Insufficient role permissions for sync.');
  }

  var snapshot = payload.snapshot;
  if (!snapshot || typeof snapshot !== 'object') {
    return jsonErr_('Missing snapshot payload.');
  }

  return withLock_(function () {
    var ss = getSpreadsheet_();
    var tabs = Object.keys(snapshot);
    var syncedTabs = 0;
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      var rows = snapshot[tab];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      var sheet = ss.getSheetByName(tab);
      if (!sheet) sheet = ss.insertSheet(tab);
      sheet.clearContents();
      var cols = rows[0].length;
      sheet.getRange(1, 1, rows.length, cols).setValues(rows);
      sheet.getRange(1, 1, 1, cols)
        .setFontWeight('bold')
        .setBackground('#102139')
        .setFontColor('#FFFFFF');
      sheet.setFrozenRows(1);
      syncedTabs++;
    }
    try {
      applyApprovalDropdowns_(ss);
      formatAllFledxSheets_(ss);
    } catch (e) {}
    return jsonOk_('All ' + syncedTabs + ' tabs synchronized to Google Sheets.', {
      spreadsheetUrl: ss.getUrl(),
      syncedTabs: syncedTabs
    });
  });
}

function handlePullAllToServer_(payload) {
  var email = String(payload.AdminEmail || '').trim().toLowerCase();
  var password = String(payload.Password || '').trim();
  if (!getProp_(PROP_KEYS.SPREADSHEET_ID)) {
    return jsonErr_('Spreadsheet is not provisioned yet.');
  }
  var admin = findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminEmail', email);
  if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE' || !verifySecret_(password, admin.PasswordHash)) {
    return jsonErr_('Invalid Apps Script Admin email or password.');
  }
  if (['SUPER_ADMIN', 'ADMIN'].indexOf(admin.Role) === -1) {
    return jsonErr_('Insufficient role permissions for pull.');
  }

  var ss = getSpreadsheet_();
  var approvalTabs = [
    FLEDX_SHEETS.RIDERS,
    FLEDX_SHEETS.BIKES,
    FLEDX_SHEETS.HANDOVER,
    FLEDX_SHEETS.RECEIVING,
    FLEDX_SHEETS.LIVE_ASSIGNED_BIKES,
    FLEDX_SHEETS.BIKE_INSPECTIONS,
    FLEDX_SHEETS.MAINTENANCE_HISTORY,
    FLEDX_SHEETS.MECHANICS,
    FLEDX_SHEETS.MECHANIC_ASSIGNMENTS,
    FLEDX_SHEETS.MECHANIC_ATTENDANCE,
    FLEDX_SHEETS.MECHANIC_JOBS,
    FLEDX_SHEETS.OIL_CHANGE,
    FLEDX_SHEETS.OIL_CHANGE_PARTS,
    FLEDX_SHEETS.OIL_CHANGE_PART_USAGE,
    FLEDX_SHEETS.OIL_BASELINE_KM,
    FLEDX_SHEETS.RIDER_PART_REQUESTS,
    FLEDX_SHEETS.REPAIR_REQUESTS,
    FLEDX_SHEETS.OTHER_PART_REQUESTS,
    FLEDX_SHEETS.OIL_CHANGE_INVOICES,
    FLEDX_SHEETS.DOCUMENTS,
    FLEDX_SHEETS.DRIVE_FILES,
    FLEDX_SHEETS.REQUESTS,
    FLEDX_SHEETS.PENALTY_RECORDS,
    FLEDX_SHEETS.MECHANIC_OVERTIME,
    FLEDX_SHEETS.EMERGENCY_ALERTS,
    FLEDX_SHEETS.TEAM_CONTACTS,
    FLEDX_SHEETS.PROJECTS,
    FLEDX_SHEETS.BIKE_BRANDS,
    FLEDX_SHEETS.BIKE_OWNERS,
    FLEDX_SHEETS.WORK_LOCATIONS,
    FLEDX_SHEETS.SETTINGS
  ];
  var snapshot = {};
  for (var i = 0; i < approvalTabs.length; i++) {
    var tab = approvalTabs[i];
    var sheet = ss.getSheetByName(tab);
    if (!sheet) continue;
    var values = sheet.getDataRange().getValues();
    if (values && values.length > 0) {
      snapshot[tab] = values.map(function (row) {
        return row.map(function (cell) {
          if (cell instanceof Date) {
            return Utilities.formatDate(cell, 'Asia/Dubai', 'yyyy-MM-dd HH:mm:ss');
          }
          return cell === null || cell === undefined ? '' : String(cell);
        });
      });
    }
  }
  return jsonOk_('Sheet snapshot pulled.', {
    spreadsheetUrl: ss.getUrl(),
    snapshot: snapshot
  });
}

function handleTestConnection_(payload) {
  var email = String(payload.AdminEmail || '').trim().toLowerCase();
  var password = String(payload.Password || '').trim();
  if (email && password) {
    var admin = findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminEmail', email);
    if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE' || !verifySecret_(password, admin.PasswordHash)) {
      return jsonErr_('Invalid Apps Script Admin email or password.');
    }
  } else {
    requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  }

  var ss = getSpreadsheet_();
  var requiredTabs = Array.isArray(payload.requiredTabs) && payload.requiredTabs.length > 0
    ? payload.requiredTabs
    : Object.keys(FLEDX_HEADERS);
  var missingTabs = [];
  var missingColumnsByTab = {};
  for (var i = 0; i < requiredTabs.length; i++) {
    var tabName = requiredTabs[i];
    var sh = ss.getSheetByName(tabName);
    if (!sh) {
      missingTabs.push(tabName);
      continue;
    }
    var reqHeaders = FLEDX_HEADERS[tabName] || [];
    if (reqHeaders.length > 0) {
      var lc = sh.getLastColumn();
      var row1 = lc > 0 ? sh.getRange(1, 1, 1, lc).getValues()[0].map(function (c) { return String(c || '').trim(); }) : [];
      var row1Set = {};
      for (var rIdx = 0; rIdx < row1.length; rIdx++) {
        if (row1[rIdx]) row1Set[row1[rIdx]] = true;
      }
      var missingCols = [];
      for (var cIdx = 0; cIdx < reqHeaders.length; cIdx++) {
        if (!row1Set[reqHeaders[cIdx]]) missingCols.push(reqHeaders[cIdx]);
      }
      if (missingCols.length > 0) {
        missingColumnsByTab[tabName] = missingCols;
      }
    }
  }

  var ridersSheet = ss.getSheetByName(FLEDX_SHEETS.RIDERS);
  var bikesSheet = ss.getSheetByName(FLEDX_SHEETS.BIKES);
  var settingsSheet = ss.getSheetByName(FLEDX_SHEETS.SETTINGS);
  var readOk = Boolean(settingsSheet || ridersSheet || bikesSheet);
  var ridersCount = ridersSheet ? Math.max(0, ridersSheet.getLastRow() - 1) : 0;
  var bikesCount = bikesSheet ? Math.max(0, bikesSheet.getLastRow() - 1) : 0;

  var writeOk = false;
  if (settingsSheet) {
    var now = nowDubai_();
    var existing = findRowObj_(FLEDX_SHEETS.SETTINGS, 'SettingKey', 'LAST_CONNECTION_TEST');
    if (existing) {
      updateRowObj_(FLEDX_SHEETS.SETTINGS, existing._rowIndex, { SettingValue: now });
    } else {
      appendRowObj_(FLEDX_SHEETS.SETTINGS, {
        SettingKey: 'LAST_CONNECTION_TEST',
        SettingValue: now,
        Description: 'Timestamp of last verified Google Sheets connection test'
      });
    }
    var readBack = findRowObj_(FLEDX_SHEETS.SETTINGS, 'SettingKey', 'LAST_CONNECTION_TEST');
    writeOk = Boolean(readBack && String(readBack.SettingValue || '') === now);
  }

  var rootFolderId = getProp_(PROP_KEYS.ROOT_FOLDER_ID) || '';
  var driveOk = false;
  if (rootFolderId) {
    try {
      var rf = DriveApp.getFolderById(rootFolderId);
      driveOk = !rf.isTrashed();
    } catch (e) {
      driveOk = false;
    }
  }

  return jsonOk_('Google Sheets & Drive connection test complete.', {
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    tabsCount: ss.getSheets().length,
    missingTabs: missingTabs,
    missingColumnsByTab: missingColumnsByTab,
    readOk: readOk,
    ridersCount: ridersCount,
    bikesCount: bikesCount,
    writeOk: writeOk,
    driveOk: driveOk,
    rootFolderId: rootFolderId
  });
}

function getSoftDeleteModuleMeta_(moduleName) {
  var map = {
    Riders: { sheet: FLEDX_SHEETS.RIDERS, idCol: 'RiderID', labelCol: 'FullName' },
    Bikes: { sheet: FLEDX_SHEETS.BIKES, idCol: 'BikeID', labelCol: 'RegistrationNumber' },
    Mechanics: { sheet: FLEDX_SHEETS.MECHANICS, idCol: 'MechanicID', labelCol: 'FullName' },
    Oil_Change_Parts: { sheet: FLEDX_SHEETS.OIL_CHANGE_PARTS, idCol: 'Part_ID', labelCol: 'Part_Name' },
    Penalty_Records: { sheet: FLEDX_SHEETS.PENALTY_RECORDS, idCol: 'PenaltyID', labelCol: 'Reason' },
    Documents: { sheet: FLEDX_SHEETS.DOCUMENTS, idCol: 'DocumentID', labelCol: 'FileName' },
    Projects: { sheet: FLEDX_SHEETS.PROJECTS, idCol: 'ProjectID', labelCol: 'ProjectName' },
    Bike_Brands: { sheet: FLEDX_SHEETS.BIKE_BRANDS, idCol: 'BrandID', labelCol: 'BrandName' },
    Bike_Owners: { sheet: FLEDX_SHEETS.BIKE_OWNERS, idCol: 'OwnerID', labelCol: 'OwnerName' },
    Work_Locations: { sheet: FLEDX_SHEETS.WORK_LOCATIONS, idCol: 'LocationID', labelCol: 'LocationName' }
  };
  return map[moduleName] || null;
}

function handleSoftDeleteRecord_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var moduleName = String(payload.moduleName || '').trim();
    var meta = getSoftDeleteModuleMeta_(moduleName);
    if (!meta) return jsonErr_('Soft delete not supported for module "' + moduleName + '".');
    var reason = String(payload.reason || 'Archived by Admin').trim();
    var ids = Array.isArray(payload.recordIds) ? payload.recordIds : (payload.recordId ? [payload.recordId] : []);
    if (ids.length === 0) return jsonErr_('At least one record ID is required.');

    var rows = getAllRows_(meta.sheet);
    var activeAssignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
      return a.AssignmentStatus === 'ACTIVE';
    });
    var now = nowDubai_();
    var archivedCount = 0;
    var blocked = [];

    for (var i = 0; i < ids.length; i++) {
      var recId = String(ids[i] || '').trim().toUpperCase();
      var found = null;
      for (var r = 0; r < rows.length; r++) {
        if (String(rows[r][meta.idCol] || '').trim().toUpperCase() === recId) {
          found = rows[r];
          break;
        }
      }
      if (!found) continue;

      if (moduleName === 'Riders' && activeAssignments.some(function (a) { return String(a.RiderID || '').toUpperCase() === recId; })) {
        blocked.push(recId + ': Rider has an active assigned bike. Complete Receiving first.');
        continue;
      }
      if (moduleName === 'Bikes' && (String(found.BikeStatus || '').toUpperCase() === 'ASSIGNED' || activeAssignments.some(function (a) { return String(a.BikeID || '').toUpperCase() === recId; }))) {
        blocked.push(recId + ': Bike is currently assigned to a rider. Complete Receiving first.');
        continue;
      }

      updateRowObj_(meta.sheet, found._rowIndex, {
        Is_Deleted: 'TRUE',
        Deleted_At: now,
        Deleted_By: ctx.admin.AdminEmail,
        Delete_Reason: reason
      });
      archivedCount++;
    }

    if (archivedCount === 0 && blocked.length > 0) return jsonErr_(blocked[0]);
    logActivity_('ADMIN', ctx.admin.AdminID, 'SOFT_DELETE', 'Archived ' + archivedCount + ' in ' + moduleName);
    return jsonOk_('Moved ' + archivedCount + ' record(s) to Recycle Bin.', { archivedCount: archivedCount, blocked: blocked });
  });
}

function handleGetRecycleBin_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var modules = ['Riders', 'Bikes', 'Mechanics', 'Oil_Change_Parts', 'Penalty_Records', 'Documents', 'Projects', 'Bike_Brands', 'Bike_Owners', 'Work_Locations'];
  var out = [];
  for (var m = 0; m < modules.length; m++) {
    var modName = modules[m];
    var meta = getSoftDeleteModuleMeta_(modName);
    if (!meta) continue;
    var rows = getAllRows_(meta.sheet);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].Is_Deleted || '').toUpperCase() === 'TRUE') {
        out.push({
          ModuleName: modName,
          RecordID: String(rows[i][meta.idCol] || ''),
          DisplayTitle: String(rows[i][meta.labelCol] || rows[i][meta.idCol] || ''),
          Deleted_At: String(rows[i].Deleted_At || ''),
          Deleted_By: String(rows[i].Deleted_By || ''),
          Delete_Reason: String(rows[i].Delete_Reason || '')
        });
      }
    }
  }
  return jsonOk_('Recycle bin loaded.', out.reverse());
}

function handleRestoreRecord_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var moduleName = String(payload.moduleName || '').trim();
    var recordId = String(payload.recordId || '').trim().toUpperCase();
    var meta = getSoftDeleteModuleMeta_(moduleName);
    if (!meta) return jsonErr_('Invalid module.');
    var row = findRowObj_(meta.sheet, meta.idCol, recordId);
    if (!row) return jsonErr_('Record not found.');
    updateRowObj_(meta.sheet, row._rowIndex, {
      Is_Deleted: 'FALSE',
      Deleted_At: '',
      Deleted_By: '',
      Delete_Reason: ''
    });
    logActivity_('ADMIN', ctx.admin.AdminID, 'RESTORE_RECORD', 'Restored ' + moduleName + ':' + recordId);
    return jsonOk_('Record restored cleanly.', null);
  });
}

function handlePermanentDeleteRecord_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN']);
  return withLock_(function () {
    var moduleName = String(payload.moduleName || '').trim();
    var recordId = String(payload.recordId || '').trim().toUpperCase();
    var meta = getSoftDeleteModuleMeta_(moduleName);
    if (!meta) return jsonErr_('Invalid module.');
    var activeAssignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
      return a.AssignmentStatus === 'ACTIVE';
    });
    if (moduleName === 'Riders' && activeAssignments.some(function (a) { return String(a.RiderID || '').toUpperCase() === recordId; })) {
      return jsonErr_('Cannot permanently delete a Rider with an active bike assignment.');
    }
    if (moduleName === 'Bikes' && activeAssignments.some(function (a) { return String(a.BikeID || '').toUpperCase() === recordId; })) {
      return jsonErr_('Cannot permanently delete an assigned Bike.');
    }
    var row = findRowObj_(meta.sheet, meta.idCol, recordId);
    if (!row) return jsonErr_('Record not found.');
    getSpreadsheet_().getSheetByName(meta.sheet).deleteRow(row._rowIndex);
    logActivity_('ADMIN', ctx.admin.AdminID, 'PERMANENT_DELETE', 'Permanently deleted ' + moduleName + ':' + recordId);
    return jsonOk_('Permanently deleted record ' + recordId + '.', null);
  });
}

function handleBulkImportData_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var targetModule = String(payload.targetModule || '').trim();
    var duplicateMode = String(payload.duplicateMode || 'SKIP').toUpperCase();
    var sourceType = String(payload.sourceType || 'CSV').toUpperCase();
    var rows = Array.isArray(payload.rows) ? payload.rows : [];
    if (!targetModule || rows.length === 0) return jsonErr_('Target module and rows array are required.');

    var now = nowDubai_();
    var importedCount = 0;
    var updatedCount = 0;
    var skippedCount = 0;
    var failedCount = 0;
    var errors = [];

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      if (targetModule === 'Riders') {
        var riderId = String(r.RiderID || '').trim().toUpperCase();
        var fullName = String(r.FullName || '').trim();
        if (!riderId || !fullName) {
          failedCount++;
          errors.push({ rowNumber: i + 1, error: 'Missing RiderID or FullName' });
          continue;
        }
        var existingR = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', riderId);
        if (existingR) {
          if (duplicateMode === 'UPDATE') {
            updateRowObj_(FLEDX_SHEETS.RIDERS, existingR._rowIndex, {
              FullName: fullName,
              Mobile: r.Mobile || existingR.Mobile,
              Project: r.Project || existingR.Project,
              WorkLocation: r.WorkLocation || existingR.WorkLocation,
              Is_Deleted: 'FALSE',
              UpdatedAt: now
            });
            updatedCount++;
          } else {
            skippedCount++;
          }
          continue;
        }
        appendRowObj_(FLEDX_SHEETS.RIDERS, {
          RiderID: riderId,
          FullName: fullName,
          Mobile: String(r.Mobile || '+971500000000'),
          Email: String(r.Email || ''),
          Project: String(r.Project || 'NOON FOOD'),
          BikeBrand: String(r.BikeBrand || 'Honda 150'),
          BikeOwner: String(r.BikeOwner || 'FLEDX Delivery Service'),
          WorkLocation: String(r.WorkLocation || 'ABU DHABI'),
          ProfilePhotoFileID: '',
          PINHash: hashSecret_(String(r.PIN || '1234')),
          Status: String(r.Status || 'APPROVED').toUpperCase(),
          RegistrationDate: now,
          ApprovedBy: ctx.admin.AdminEmail,
          ApprovalDate: now,
          CreatedAt: now,
          UpdatedAt: now,
          Is_Deleted: 'FALSE'
        });
        importedCount++;
      } else if (targetModule === 'Bikes') {
        var bikeId = String(r.BikeID || generateId_('BIKE')).trim().toUpperCase();
        var regNo = String(r.RegistrationNumber || '').trim().toUpperCase();
        if (!regNo) {
          failedCount++;
          errors.push({ rowNumber: i + 1, error: 'Missing RegistrationNumber' });
          continue;
        }
        var existingB = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', bikeId);
        if (existingB) {
          if (duplicateMode === 'UPDATE') {
            updateRowObj_(FLEDX_SHEETS.BIKES, existingB._rowIndex, {
              BikeBrand: r.BikeBrand || existingB.BikeBrand,
              CurrentKM: r.CurrentKM ? Number(r.CurrentKM) : existingB.CurrentKM,
              Is_Deleted: 'FALSE',
              UpdatedAt: now
            });
            updatedCount++;
          } else {
            skippedCount++;
          }
          continue;
        }
        appendRowObj_(FLEDX_SHEETS.BIKES, {
          BikeID: bikeId,
          BikeBrand: String(r.BikeBrand || 'Honda 150'),
          BikeModel: String(r.BikeModel || ''),
          RegistrationNumber: regNo,
          ChassisNumber: String(r.ChassisNumber || ''),
          EngineNumber: String(r.EngineNumber || ''),
          CurrentKM: Number(r.CurrentKM || 0),
          BikeStatus: String(r.BikeStatus || 'AVAILABLE').toUpperCase(),
          BikeOwner: String(r.BikeOwner || 'FLEDX Delivery Service'),
          WorkLocation: String(r.WorkLocation || 'ABU DHABI'),
          ParkingLocation: String(r.ParkingLocation || ''),
          MulkiyaExpiry: String(r.MulkiyaExpiry || ''),
          CreatedAt: now,
          UpdatedAt: now,
          Is_Deleted: 'FALSE'
        });
        importedCount++;
      }
    }

    appendRowObj_(FLEDX_SHEETS.BULK_IMPORT_HISTORY, {
      ImportID: generateId_('IMP'),
      TargetModule: targetModule,
      SourceType: sourceType,
      DuplicateMode: duplicateMode,
      TotalRows: rows.length,
      ImportedCount: importedCount,
      UpdatedCount: updatedCount,
      SkippedCount: skippedCount,
      FailedCount: failedCount,
      ImportedBy: ctx.admin.AdminEmail,
      CreatedAt: now
    });

    return jsonOk_('Bulk import complete.', {
      importedCount: importedCount,
      updatedCount: updatedCount,
      skippedCount: skippedCount,
      failedCount: failedCount,
      errors: errors
    });
  });
}
