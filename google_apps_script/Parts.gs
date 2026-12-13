/**
 * FLEDX DELIVERY SERVICE — Parts Catalogue, Rider Part/Repair Requests,
 * Mechanic Unlisted Part Requests, Itemized Invoices & Reports (Apps Script)
 */

function roundAed_(val) {
  var n = Number(val || 0);
  if (isNaN(n)) return 0;
  return Math.round(n * 100) / 100;
}

function anySession_(payload) {
  var tok = payload && payload.token;
  return getSession_(tok);
}

function normalizeBikeBrandKey_(raw) {
  var s = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s || s === 'all' || s === 'all bikes' || s === 'all_bikes' || s === 'universal') return 'ALL_BIKES';
  if (s === 'sanya' || s === 'saniya') return 'saniya';
  if (
    s === 'honda 150' ||
    s === 'honda150' ||
    s === 'honda 150 unicorn' ||
    s === 'honda unicorn 150' ||
    s === 'honda unicorn' ||
    s === 'unicorn 150'
  ) {
    return 'honda 150';
  }
  return s;
}

function formatCanonicalBikeBrand_(raw) {
  var s = String(raw || '').trim();
  var key = normalizeBikeBrandKey_(s);
  if (key === 'ALL_BIKES') return 'All Bikes';
  if (key === 'saniya') return 'Saniya';
  if (key === 'honda 150') return 'Honda 150';
  return s;
}

function doesPartMatchBikeBrand_(part, targetBrand, allowUniversal) {
  var targetKey = normalizeBikeBrandKey_(targetBrand);
  if (!targetBrand || targetKey === 'ALL_BIKES') return false;
  var partKey = normalizeBikeBrandKey_(part.Bike_Brand || part.BikeBrand || part.Compatibility || '');
  if (partKey === 'ALL_BIKES') return allowUniversal !== false;
  return partKey === targetKey;
}

function stripPartPricesForRider_(row) {
  var out = {};
  var blocked = {
    Unit_Price_AED: true,
    UnitPriceAED: true,
    Approved_Official_Price_AED: true,
    Approved_Price_AED: true,
    Proposed_Price_AED: true
  };
  for (var k in row) {
    if (Object.prototype.hasOwnProperty.call(row, k) && !blocked[k]) {
      out[k] = row[k];
    }
  }
  return out;
}

function handleGetPartsCatalogue_(payload) {
  var sess = anySession_(payload);
  if (!sess) return jsonErr_('UNAUTHORIZED: Please log in to view parts catalogue.');
  var parts = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PARTS);
  if (sess.type === 'ADMIN') {
    var history = getAllRows_(FLEDX_SHEETS.PARTS_PRICE_HISTORY);
    return jsonOk_('Official parts catalogue loaded.', {
      parts: parts.reverse(),
      priceHistory: history.reverse()
    });
  }
  var active = parts.filter(function (p) {
    return String(p.Active_Status || '').toUpperCase() === 'ACTIVE';
  });
  var assignedBikeBrand = '';
  if (sess.type === 'RIDER') {
    var riderBike = getActiveBikeForRider_(String(sess.subjectId));
    assignedBikeBrand = riderBike ? String(riderBike.BikeBrand || '').trim() : '';
    active = assignedBikeBrand
      ? active
          .filter(function (p) { return doesPartMatchBikeBrand_(p, assignedBikeBrand, false); })
          .map(stripPartPricesForRider_)
      : [];
  } else if (payload && payload.Bike_Brand) {
    var reqBrand = String(payload.Bike_Brand || '').trim();
    if (reqBrand && normalizeBikeBrandKey_(reqBrand) !== 'ALL_BIKES') {
      active = active.filter(function (p) { return doesPartMatchBikeBrand_(p, reqBrand, true); });
    }
  }
  return jsonOk_('Approved parts catalogue loaded.', {
    parts: active,
    priceHistory: [],
    assignedBikeBrand: assignedBikeBrand
  });
}

function handleGetPartsPriceHistory_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var partId = String(payload.Part_ID || payload.PartID || '').trim();
  var rows = getAllRows_(FLEDX_SHEETS.PARTS_PRICE_HISTORY).filter(function (h) {
    return !partId || String(h.Part_ID) === partId;
  });
  return jsonOk_('Parts price history loaded.', rows.reverse());
}

function handleAdminSavePart_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var partId = String(payload.Part_ID || payload.PartID || '').trim();
    var partName = String(payload.Part_Name || payload.PartName || '').trim();
    var partCode = String(payload.Part_Code || payload.PartCode || '').trim().toUpperCase();
    var category = String(payload.Category || 'General').trim();
    var bikeBrand = formatCanonicalBikeBrand_(payload.Bike_Brand || payload.BikeBrand || payload.Compatibility || 'All Bikes');
    var description = String(payload.Description || '').trim();
    var rawPrice = payload.Unit_Price_AED !== undefined ? payload.Unit_Price_AED : payload.UnitPriceAED;
    var unitPrice = roundAed_(rawPrice);
    var activeStatus = String(payload.Active_Status || 'ACTIVE').trim().toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    var reason = String(payload.Reason || payload.PriceChangeReason || '').trim();

    if (!partName) return jsonErr_('Part Name is required.');
    if (rawPrice === undefined || rawPrice === null || rawPrice === '' || isNaN(Number(rawPrice)) || unitPrice < 0) {
      return jsonErr_('Valid official price in AED (>= 0) is required.');
    }

    var adminId = String(ctx.admin.AdminEmail || ctx.admin.AdminID);
    var ts = nowDubai_();

    if (partId) {
      var existing = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, 'Part_ID', partId);
      if (!existing) return jsonErr_('Part ' + partId + ' not found.');
      var prevPrice = roundAed_(existing.Unit_Price_AED);
      updateRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, existing._rowIndex, {
        Part_Name: partName,
        Part_Code: partCode,
        Category: category,
        Bike_Brand: bikeBrand,
        Description: description,
        Unit_Price_AED: unitPrice,
        Active_Status: activeStatus,
        Updated_By: adminId,
        Updated_At: ts
      });
      if (prevPrice !== unitPrice) {
        appendRowObj_(FLEDX_SHEETS.PARTS_PRICE_HISTORY, {
          History_ID: generateId_('PPH'),
          Part_ID: partId,
          Part_Name: partName,
          Previous_Price_AED: prevPrice,
          New_Price_AED: unitPrice,
          Reason: reason || 'Admin official price update',
          Changed_By: adminId,
          Changed_At: ts
        });
      }
      logActivity_('ADMIN', ctx.admin.AdminID, 'UPDATE_PART', 'Updated part ' + partId + ' (' + partName + ' · ' + bikeBrand + ' · ' + unitPrice + ' AED)');
      return jsonOk_('Part ' + partName + ' updated (' + unitPrice + ' AED). Historical invoices remain unchanged.', findRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, 'Part_ID', partId));
    }

    var newId = generateId_('PRT');
    var rec = {
      Part_ID: newId,
      Part_Name: partName,
      Part_Code: partCode,
      Category: category,
      Bike_Brand: bikeBrand,
      Description: description,
      Unit_Price_AED: unitPrice,
      Active_Status: activeStatus,
      Created_By: adminId,
      Created_At: ts,
      Updated_By: adminId,
      Updated_At: ts
    };
    appendRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, rec);
    appendRowObj_(FLEDX_SHEETS.PARTS_PRICE_HISTORY, {
      History_ID: generateId_('PPH'),
      Part_ID: newId,
      Part_Name: partName,
      Previous_Price_AED: 0,
      New_Price_AED: unitPrice,
      Reason: reason || 'Initial official catalogue price',
      Changed_By: adminId,
      Changed_At: ts
    });
    logActivity_('ADMIN', ctx.admin.AdminID, 'CREATE_PART', 'Added official part ' + newId + ' (' + partName + ' · ' + bikeBrand + ' · ' + unitPrice + ' AED)');
    return jsonOk_('Official part "' + partName + '" added at ' + unitPrice + ' AED.', rec);
  });
}

function handleAdminTogglePartStatus_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var partId = String(payload.Part_ID || payload.PartID || '').trim();
    var part = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, 'Part_ID', partId);
    if (!part) return jsonErr_('Part not found.');
    var nextStatus = payload.Active_Status !== undefined
      ? (String(payload.Active_Status).toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE')
      : (String(part.Active_Status).toUpperCase() === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
    updateRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, part._rowIndex, {
      Active_Status: nextStatus,
      Updated_By: String(ctx.admin.AdminEmail || ctx.admin.AdminID),
      Updated_At: nowDubai_()
    });
    logActivity_('ADMIN', ctx.admin.AdminID, 'TOGGLE_PART_STATUS', 'Part ' + partId + ' -> ' + nextStatus);
    return jsonOk_('Part "' + part.Part_Name + '" is now ' + nextStatus + '.', findRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, 'Part_ID', partId));
  });
}

function handleRiderSubmitPartRequest_(payload) {
  var ctx = requireRiderSession_(payload);
  return withLock_(function () {
    var riderId = String(ctx.rider.RiderID);
    var bike = getActiveBikeForRider_(riderId);
    if (!bike) return jsonErr_('No active bike assigned to your account. Only riders with an assigned bike can submit part requests.');

    var requestType = String(payload.Request_Type || 'CATALOGUE_PART').trim().toUpperCase() === 'NEW_PART_PROPOSAL'
      ? 'NEW_PART_PROPOSAL'
      : 'CATALOGUE_PART';
    var problemDescription = String(payload.Problem_Description || payload.Description || '').trim();
    if (!problemDescription) return jsonErr_('Problem description is required.');

    var bikeBrand = formatCanonicalBikeBrand_(bike.BikeBrand || '');
    var requestedItems = [];

    if (requestType === 'CATALOGUE_PART') {
      var rawMulti = payload.Selected_Parts && payload.Selected_Parts.length ? payload.Selected_Parts : [];
      var idList = [];
      var i;
      if (rawMulti.length > 0) {
        for (i = 0; i < rawMulti.length; i++) {
          var item = rawMulti[i] || {};
          var pId = String(item.Part_ID || item.PartID || '').trim();
          if (pId) idList.push({ partId: pId, qty: Math.max(1, Math.min(50, Math.round(Number(item.Quantity || 1)))) });
        }
      } else {
        var singleId = String(payload.Catalogue_Part_ID || payload.Part_ID || '').trim();
        if (singleId) idList.push({ partId: singleId, qty: Math.max(1, Math.min(50, Math.round(Number(payload.Quantity || 1)))) });
      }
      if (idList.length === 0) return jsonErr_('Please select or add at least one part from your bike parts list.');

      for (i = 0; i < idList.length; i++) {
        var catPart = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, 'Part_ID', idList[i].partId);
        if (!catPart || String(catPart.Active_Status || '').toUpperCase() !== 'ACTIVE') {
          return jsonErr_('Please select active parts from your bike catalogue.');
        }
        if (bike.BikeBrand && !doesPartMatchBikeBrand_(catPart, bike.BikeBrand, false)) {
          return jsonErr_('Selected part "' + catPart.Part_Name + '" is not compatible with your assigned bike (' + bike.BikeBrand + ').');
        }
        requestedItems.push({
          cataloguePartId: idList[i].partId,
          proposedPartName: String(catPart.Part_Name),
          proposedCategory: String(catPart.Category || 'General'),
          quantity: idList[i].qty
        });
      }
    } else {
      var proposedPartName = String(payload.Proposed_Part_Name || '').trim();
      var proposedCategory = String(payload.Proposed_Category || payload.Category || 'General').trim();
      if (!proposedPartName) return jsonErr_('Proposed part name is required for a new part request.');
      requestedItems.push({
        cataloguePartId: '',
        proposedPartName: proposedPartName,
        proposedCategory: proposedCategory,
        quantity: Math.max(1, Math.min(50, Math.round(Number(payload.Quantity || 1))))
      });
    }

    var photoFileId = '';
    if (payload.PhotoBase64 && payload.PhotoMimeType) {
      var cleanB64 = String(payload.PhotoBase64);
      if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
      photoFileId = savePrivateDriveFile_(
        PROP_KEYS.PARTS_REQUEST_PHOTOS_FOLDER_ID,
        riderId,
        riderId + '_PART_' + (payload.PhotoFileName || 'part_request.jpg'),
        String(payload.PhotoMimeType),
        cleanB64
      );
    }

    var ts = nowDubai_();
    var createdRecords = [];
    var names = [];
    for (var idx = 0; idx < requestedItems.length; idx++) {
      var reqItem = requestedItems[idx];
      var partReqId = generateId_('PREQ');
      var descWithQty = reqItem.quantity > 1 ? '[Qty: ' + reqItem.quantity + '] ' + problemDescription : problemDescription;
      var rec = {
        Part_Req_ID: partReqId,
        Rider_ID: riderId,
        Rider_Name: String(ctx.rider.FullName || riderId),
        Bike_ID: String(bike.BikeID),
        Bike_Brand: bikeBrand,
        Registration_Number: String(bike.RegistrationNumber),
        Request_Type: requestType,
        Catalogue_Part_ID: reqItem.cataloguePartId,
        Proposed_Part_Name: reqItem.proposedPartName,
        Proposed_Category: reqItem.proposedCategory,
        Quantity: reqItem.quantity,
        Problem_Description: descWithQty,
        Photo_File_ID: photoFileId,
        Workflow_Status: 'PENDING_ADMIN_APPROVAL',
        Admin_ID: '',
        Admin_Decision_Date: '',
        Approved_Part_ID: '',
        Approved_Official_Price_AED: '',
        Rejection_Reason: '',
        Created_At: ts,
        Updated_At: ts
      };
      appendRowObj_(FLEDX_SHEETS.RIDER_PART_REQUESTS, rec);

      appendRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, {
        Repair_Req_ID: generateId_('RPR'),
        Rider_ID: riderId,
        Rider_Name: String(ctx.rider.FullName || riderId),
        Bike_ID: String(bike.BikeID),
        Bike_Brand: bikeBrand,
        Registration_Number: String(bike.RegistrationNumber),
        Category: reqItem.proposedCategory,
        Issue_Summary: requestType === 'NEW_PART_PROPOSAL'
          ? 'New Part Proposal: ' + reqItem.proposedPartName
          : 'Part Change (' + reqItem.quantity + 'x): ' + reqItem.proposedPartName,
        Description: descWithQty,
        Photo_File_ID: photoFileId,
        Part_Req_ID: partReqId,
        Workflow_Status: 'PENDING_ADMIN_APPROVAL',
        Admin_ID: '',
        Admin_Notes: '',
        Assigned_Mechanic_ID: '',
        Created_At: ts,
        Updated_At: ts
      });
      createdRecords.push(stripPartPricesForRider_(rec));
      names.push(reqItem.quantity > 1 ? reqItem.proposedPartName + ' x' + reqItem.quantity : reqItem.proposedPartName);
    }

    createNotification_('ADMIN', requestType === 'NEW_PART_PROPOSAL' ? 'New Part Proposal Pending Approval' : 'New Rider Part Request (' + requestedItems.length + ')', ctx.rider.FullName + ' (' + riderId + ') · ' + bike.RegistrationNumber + ' (' + bikeBrand + ') requested: ' + names.join(', ') + '.', 'PART_REQUEST_SUBMITTED');
    logActivity_('RIDER', riderId, 'SUBMIT_PART_REQUEST', requestType + ': ' + names.join(', '));
    return jsonOk_(
      requestType === 'NEW_PART_PROPOSAL'
        ? 'New part added and sent for Admin approval.'
        : requestedItems.length + ' part request(s) submitted for Admin approval.',
      createdRecords.length === 1 ? createdRecords[0] : createdRecords
    );
  });
}

function handleRiderSubmitRepairRequest_(payload) {
  var ctx = requireRiderSession_(payload);
  return withLock_(function () {
    var riderId = String(ctx.rider.RiderID);
    var bike = getActiveBikeForRider_(riderId);
    if (!bike) return jsonErr_('No active bike assigned to your account.');
    var category = String(payload.Category || 'General Repair').trim();
    var summary = String(payload.Issue_Summary || payload.IssueSummary || '').trim();
    var description = String(payload.Description || '').trim();
    if (!summary || !description) return jsonErr_('Issue summary and description are required.');

    var photoFileId = '';
    if (payload.PhotoBase64 && payload.PhotoMimeType) {
      var cleanB64 = String(payload.PhotoBase64);
      if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
      photoFileId = savePrivateDriveFile_(
        PROP_KEYS.REPAIR_REQUEST_PHOTOS_FOLDER_ID,
        riderId,
        riderId + '_REPAIR_' + (payload.PhotoFileName || 'repair.jpg'),
        String(payload.PhotoMimeType),
        cleanB64
      );
    }

    var ts = nowDubai_();
    var repairReqId = generateId_('RPR');
    var rec = {
      Repair_Req_ID: repairReqId,
      Rider_ID: riderId,
      Rider_Name: String(ctx.rider.FullName || riderId),
      Bike_ID: String(bike.BikeID),
      Registration_Number: String(bike.RegistrationNumber),
      Category: category,
      Issue_Summary: summary,
      Description: description,
      Photo_File_ID: photoFileId,
      Part_Req_ID: '',
      Workflow_Status: 'PENDING_ADMIN_APPROVAL',
      Admin_ID: '',
      Admin_Notes: '',
      Assigned_Mechanic_ID: '',
      Created_At: ts,
      Updated_At: ts
    };
    appendRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, rec);
    createNotification_('ADMIN', 'New Repair Request', ctx.rider.FullName + ' (' + riderId + ') · ' + bike.RegistrationNumber + ': ' + summary, 'REPAIR_REQUEST_SUBMITTED');
    logActivity_('RIDER', riderId, 'SUBMIT_REPAIR_REQUEST', repairReqId + ': ' + summary);
    return jsonOk_('Repair request submitted to Admin.', rec);
  });
}

function handleGetMyPartsAndRepairRequests_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderUpper = String(ctx.rider.RiderID).toUpperCase();
  var bike = getActiveBikeForRider_(String(ctx.rider.RiderID));
  var bikeBrand = bike ? String(bike.BikeBrand || '').trim() : '';
  var partRequests = getAllRows_(FLEDX_SHEETS.RIDER_PART_REQUESTS).filter(function (r) {
    return String(r.Rider_ID || '').toUpperCase() === riderUpper;
  }).reverse().map(stripPartPricesForRider_);
  var repairRequests = getAllRows_(FLEDX_SHEETS.REPAIR_REQUESTS).filter(function (r) {
    return String(r.Rider_ID || '').toUpperCase() === riderUpper;
  }).reverse();
  var activeParts = bikeBrand
    ? getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PARTS)
        .filter(function (p) {
          return String(p.Active_Status || '').toUpperCase() === 'ACTIVE' && doesPartMatchBikeBrand_(p, bikeBrand, false);
        })
        .map(stripPartPricesForRider_)
    : [];
  var approvedInvoices = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_INVOICES).filter(function (inv) {
    return String(inv.Rider_ID || '').toUpperCase() === riderUpper && String(inv.Invoice_Status || '').toUpperCase() === 'APPROVED';
  }).reverse();
  return jsonOk_('Parts and repair requests loaded.', {
    partRequests: partRequests,
    repairRequests: repairRequests,
    catalogue: activeParts,
    assignedBikeBrand: bikeBrand,
    approvedInvoices: approvedInvoices
  });
}

function handleAdminGetPartsAndRepairRequests_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  return jsonOk_('Admin parts and repair requests loaded.', {
    partRequests: getAllRows_(FLEDX_SHEETS.RIDER_PART_REQUESTS).reverse(),
    repairRequests: getAllRows_(FLEDX_SHEETS.REPAIR_REQUESTS).reverse(),
    otherPartRequests: getAllRows_(FLEDX_SHEETS.OTHER_PART_REQUESTS).reverse()
  });
}

function handleAdminReviewRiderPartRequest_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var reqId = String(payload.Part_Req_ID || payload.PartReqID || '').trim();
    var decision = String(payload.Decision || '').trim().toUpperCase();
    if (['APPROVE', 'REJECT'].indexOf(decision) === -1) return jsonErr_('Decision must be APPROVE or REJECT.');

    var reqRow = findRowObj_(FLEDX_SHEETS.RIDER_PART_REQUESTS, 'Part_Req_ID', reqId);
    if (!reqRow) return jsonErr_('Rider part request not found.');
    if (String(reqRow.Workflow_Status) !== 'PENDING_ADMIN_APPROVAL') {
      return jsonErr_('Part request is already ' + reqRow.Workflow_Status + '.');
    }

    var ts = nowDubai_();
    var adminId = String(ctx.admin.AdminEmail || ctx.admin.AdminID);
    var linkedRepair = findRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, 'Part_Req_ID', reqId);

    if (decision === 'REJECT') {
      var reason = String(payload.Rejection_Reason || payload.RejectionReason || '').trim();
      if (!reason) return jsonErr_('Rejection reason is required.');
      updateRowObj_(FLEDX_SHEETS.RIDER_PART_REQUESTS, reqRow._rowIndex, {
        Workflow_Status: 'REJECTED',
        Admin_ID: adminId,
        Admin_Decision_Date: ts,
        Rejection_Reason: reason,
        Updated_At: ts
      });
      if (linkedRepair) {
        updateRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, linkedRepair._rowIndex, {
          Workflow_Status: 'REJECTED',
          Admin_ID: adminId,
          Admin_Notes: reason,
          Updated_At: ts
        });
      }
      createNotification_(String(reqRow.Rider_ID), 'Part Request Rejected', 'Your request for "' + reqRow.Proposed_Part_Name + '" (' + reqId + ') was rejected: ' + reason, 'PART_REQUEST_REJECTED');
      logActivity_('ADMIN', ctx.admin.AdminID, 'REJECT_PART_REQUEST', reqId + ': ' + reason);
      return jsonOk_('Part request rejected.', findRowObj_(FLEDX_SHEETS.RIDER_PART_REQUESTS, 'Part_Req_ID', reqId));
    }

    var approvedPartId = String(reqRow.Catalogue_Part_ID || '');
    var approvedPrice = 0;
    var officialName = String(payload.Official_Part_Name || reqRow.Proposed_Part_Name || '').trim();
    var officialCat = String(payload.Official_Category || reqRow.Proposed_Category || 'General').trim();

    if (String(reqRow.Request_Type) === 'NEW_PART_PROPOSAL') {
      var officialCode = String(payload.Part_Code || '').trim().toUpperCase();
      var rawPrice = payload.Official_Price_AED !== undefined ? payload.Official_Price_AED : payload.Unit_Price_AED;
      approvedPrice = roundAed_(rawPrice);
      if (!officialName) return jsonErr_('Official part name is required.');
      if (rawPrice === undefined || rawPrice === null || rawPrice === '' || isNaN(Number(rawPrice)) || approvedPrice < 0) {
        return jsonErr_('Admin must set an official price in AED (>= 0) when approving a new part proposal.');
      }
      approvedPartId = generateId_('PRT');
      var reqBike = reqRow.Bike_ID ? findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', String(reqRow.Bike_ID)) : null;
      var partBikeBrand = formatCanonicalBikeBrand_(payload.Bike_Brand || payload.BikeBrand || (reqBike && reqBike.BikeBrand) || 'All Bikes');
      appendRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, {
        Part_ID: approvedPartId,
        Part_Name: officialName,
        Part_Code: officialCode,
        Category: officialCat,
        Bike_Brand: partBikeBrand,
        Description: String(payload.Description || reqRow.Problem_Description || '').trim(),
        Unit_Price_AED: approvedPrice,
        Active_Status: 'ACTIVE',
        Created_By: adminId,
        Created_At: ts,
        Updated_By: adminId,
        Updated_At: ts
      });
      appendRowObj_(FLEDX_SHEETS.PARTS_PRICE_HISTORY, {
        History_ID: generateId_('PPH'),
        Part_ID: approvedPartId,
        Part_Name: officialName,
        Previous_Price_AED: 0,
        New_Price_AED: approvedPrice,
        Reason: 'Approved from rider new part proposal (' + reqId + ')',
        Changed_By: adminId,
        Changed_At: ts
      });
    } else {
      var catPart = findRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, 'Part_ID', approvedPartId);
      approvedPrice = catPart ? roundAed_(catPart.Unit_Price_AED) : 0;
    }

    updateRowObj_(FLEDX_SHEETS.RIDER_PART_REQUESTS, reqRow._rowIndex, {
      Proposed_Part_Name: officialName,
      Proposed_Category: officialCat,
      Workflow_Status: 'APPROVED',
      Admin_ID: adminId,
      Admin_Decision_Date: ts,
      Approved_Part_ID: approvedPartId,
      Approved_Official_Price_AED: approvedPrice,
      Rejection_Reason: '',
      Updated_At: ts
    });
    if (linkedRepair) {
      updateRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, linkedRepair._rowIndex, {
        Workflow_Status: 'APPROVED',
        Admin_ID: adminId,
        Admin_Notes: String(payload.Admin_Notes || ('Approved (' + approvedPartId + ' · ' + approvedPrice + ' AED)')).trim(),
        Updated_At: ts
      });
    }

    createNotification_(
      String(reqRow.Rider_ID),
      'Part Request Approved',
      String(reqRow.Request_Type) === 'NEW_PART_PROPOSAL'
        ? ('Your proposed part "' + officialName + '" was approved and added to the official catalogue.')
        : ('Your part replacement request (' + reqId + ') for "' + officialName + '" was approved by Admin.'),
      'PART_REQUEST_APPROVED'
    );
    logActivity_('ADMIN', ctx.admin.AdminID, 'APPROVE_PART_REQUEST', 'Approved ' + reqId + ' (' + approvedPartId + ' · ' + approvedPrice + ' AED)');
    return jsonOk_('Part request approved.', findRowObj_(FLEDX_SHEETS.RIDER_PART_REQUESTS, 'Part_Req_ID', reqId));
  });
}

function handleAdminReviewRepairRequest_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var repairReqId = String(payload.Repair_Req_ID || payload.RepairReqID || '').trim();
    var nextStatus = String(payload.Workflow_Status || payload.Status || '').trim().toUpperCase();
    if (['APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].indexOf(nextStatus) === -1) {
      return jsonErr_('Invalid repair request status.');
    }
    var rec = findRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, 'Repair_Req_ID', repairReqId);
    if (!rec) return jsonErr_('Repair request not found.');
    var notes = String(payload.Admin_Notes || payload.AdminNotes || '').trim();
    if (nextStatus === 'REJECTED' && !notes) return jsonErr_('Rejection reason/notes are required.');

    var upd = {
      Workflow_Status: nextStatus,
      Admin_ID: String(ctx.admin.AdminEmail || ctx.admin.AdminID),
      Updated_At: nowDubai_()
    };
    if (notes) upd.Admin_Notes = notes;
    if (payload.Assigned_Mechanic_ID !== undefined) {
      upd.Assigned_Mechanic_ID = String(payload.Assigned_Mechanic_ID || '').trim().toUpperCase();
    }
    updateRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, rec._rowIndex, upd);
    createNotification_(
      String(rec.Rider_ID),
      'Repair Request ' + nextStatus.replace(/_/g, ' '),
      'Your repair request (' + repairReqId + ': ' + rec.Issue_Summary + ') status is now ' + nextStatus + (notes ? (' — ' + notes) : '.'),
      'REPAIR_' + nextStatus
    );
    logActivity_('ADMIN', ctx.admin.AdminID, 'REVIEW_REPAIR_REQUEST', repairReqId + ' -> ' + nextStatus);
    return jsonOk_('Repair request updated to ' + nextStatus + '.', findRowObj_(FLEDX_SHEETS.REPAIR_REQUESTS, 'Repair_Req_ID', repairReqId));
  });
}

function handleMechanicSubmitOtherPartRequest_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  return withLock_(function () {
    var oilRow = findOilRowById_(payload.Request_ID || payload.RequestID);
    if (!oilRow) return jsonErr_('Oil change job not found.');
    if (String(oilRow.Mechanic_ID || '').trim().toUpperCase() !== mechId) {
      return jsonErr_('FORBIDDEN: Only the assigned mechanic can request unlisted parts for this job.');
    }
    var proposedName = String(payload.Proposed_Part_Name || '').trim();
    var category = String(payload.Category || 'General').trim();
    var qty = Number(payload.Quantity !== undefined ? payload.Quantity : 1);
    var proposedPrice = payload.Proposed_Price_AED !== undefined && payload.Proposed_Price_AED !== ''
      ? roundAed_(payload.Proposed_Price_AED)
      : '';
    var justification = String(payload.Justification || '').trim();
    if (!proposedName) return jsonErr_('Proposed part name is required.');
    if (isNaN(qty) || qty <= 0) return jsonErr_('Quantity must be greater than 0.');
    if (!justification) return jsonErr_('Justification explaining why this unlisted part is needed is required.');

    var ts = nowDubai_();
    var opId = generateId_('OPR');
    var rec = {
      Other_Part_Req_ID: opId,
      Request_ID: String(oilRow.Request_ID || oilRow.RequestID),
      Mechanic_ID: mechId,
      Mechanic_Name: String(ctx.mechanic.FullName || mechId),
      Bike_ID: String(oilRow.Bike_ID || oilRow.BikeID),
      Rider_ID: String(oilRow.Rider_ID || oilRow.RiderID),
      Proposed_Part_Name: proposedName,
      Category: category,
      Quantity: qty,
      Proposed_Price_AED: proposedPrice,
      Justification: justification,
      Workflow_Status: 'PENDING_ADMIN_APPROVAL',
      Admin_ID: '',
      Approved_Part_ID: '',
      Approved_Price_AED: '',
      Rejection_Reason: '',
      Admin_Decision_Date: '',
      Created_At: ts,
      Updated_At: ts
    };
    appendRowObj_(FLEDX_SHEETS.OTHER_PART_REQUESTS, rec);
    createNotification_('ADMIN', 'Mechanic Unlisted Part Request', 'Mechanic ' + ctx.mechanic.FullName + ' (' + mechId + ') requested unlisted part "' + proposedName + '" (qty ' + qty + ') for ' + rec.Request_ID + '.', 'OTHER_PART_REQUEST');
    logActivity_(ctx.session.type, mechId, 'SUBMIT_OTHER_PART_REQUEST', opId + ' for ' + rec.Request_ID + ': ' + proposedName);
    return jsonOk_('Unlisted part request submitted for Admin approval.', rec);
  });
}

function handleAdminReviewOtherPartRequest_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var opId = String(payload.Other_Part_Req_ID || '').trim();
    var decision = String(payload.Decision || '').trim().toUpperCase();
    if (['APPROVE', 'REJECT'].indexOf(decision) === -1) return jsonErr_('Decision must be APPROVE or REJECT.');

    var row = findRowObj_(FLEDX_SHEETS.OTHER_PART_REQUESTS, 'Other_Part_Req_ID', opId);
    if (!row) return jsonErr_('Other part request not found.');
    if (String(row.Workflow_Status) !== 'PENDING_ADMIN_APPROVAL') {
      return jsonErr_('Request is already ' + row.Workflow_Status + '.');
    }

    var ts = nowDubai_();
    var adminId = String(ctx.admin.AdminEmail || ctx.admin.AdminID);
    if (decision === 'REJECT') {
      var reason = String(payload.Rejection_Reason || '').trim();
      if (!reason) return jsonErr_('Rejection reason is required.');
      updateRowObj_(FLEDX_SHEETS.OTHER_PART_REQUESTS, row._rowIndex, {
        Workflow_Status: 'REJECTED',
        Admin_ID: adminId,
        Rejection_Reason: reason,
        Admin_Decision_Date: ts,
        Updated_At: ts
      });
      createNotification_(String(row.Mechanic_ID).toUpperCase(), 'Unlisted Part Request Rejected', 'Request "' + row.Proposed_Part_Name + '" (' + opId + ') for ' + row.Request_ID + ' was rejected: ' + reason, 'OTHER_PART_REJECTED');
      logActivity_('ADMIN', ctx.admin.AdminID, 'REJECT_OTHER_PART', opId + ': ' + reason);
      return jsonOk_('Unlisted part request rejected.', findRowObj_(FLEDX_SHEETS.OTHER_PART_REQUESTS, 'Other_Part_Req_ID', opId));
    }

    var rawPrice = payload.Approved_Price_AED !== undefined ? payload.Approved_Price_AED : payload.Official_Price_AED;
    var approvedPrice = roundAed_(rawPrice);
    if (rawPrice === undefined || rawPrice === null || rawPrice === '' || isNaN(Number(rawPrice)) || approvedPrice < 0) {
      return jsonErr_('Approved official price in AED (>= 0) is required.');
    }
    var officialName = String(payload.Official_Part_Name || row.Proposed_Part_Name || '').trim();
    var officialCategory = String(payload.Official_Category || row.Category || 'General').trim();
    var addToCatalogue = String(payload.AddToCatalogue !== undefined ? payload.AddToCatalogue : 'TRUE').toUpperCase() !== 'FALSE';

    var approvedPartId = '';
    if (addToCatalogue) {
      approvedPartId = generateId_('PRT');
      var opBike = row.Bike_ID ? findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', String(row.Bike_ID)) : null;
      var opBikeBrand = formatCanonicalBikeBrand_(payload.Bike_Brand || payload.BikeBrand || (opBike && opBike.BikeBrand) || 'All Bikes');
      appendRowObj_(FLEDX_SHEETS.OIL_CHANGE_PARTS, {
        Part_ID: approvedPartId,
        Part_Name: officialName,
        Part_Code: String(payload.Part_Code || '').trim().toUpperCase(),
        Category: officialCategory,
        Bike_Brand: opBikeBrand,
        Description: String(row.Justification || '').trim(),
        Unit_Price_AED: approvedPrice,
        Active_Status: 'ACTIVE',
        Created_By: adminId,
        Created_At: ts,
        Updated_By: adminId,
        Updated_At: ts
      });
      appendRowObj_(FLEDX_SHEETS.PARTS_PRICE_HISTORY, {
        History_ID: generateId_('PPH'),
        Part_ID: approvedPartId,
        Part_Name: officialName,
        Previous_Price_AED: 0,
        New_Price_AED: approvedPrice,
        Reason: 'Approved from mechanic unlisted part request (' + opId + ')',
        Changed_By: adminId,
        Changed_At: ts
      });
    }

    updateRowObj_(FLEDX_SHEETS.OTHER_PART_REQUESTS, row._rowIndex, {
      Workflow_Status: 'APPROVED',
      Admin_ID: adminId,
      Approved_Part_ID: approvedPartId,
      Approved_Price_AED: approvedPrice,
      Admin_Decision_Date: ts,
      Updated_At: ts
    });
    createNotification_(String(row.Mechanic_ID).toUpperCase(), 'Unlisted Part Approved', '"' + officialName + '" approved at ' + approvedPrice + ' AED for ' + row.Request_ID + '.' + (addToCatalogue ? ' Now available in your official Parts Catalogue.' : ''), 'OTHER_PART_APPROVED');
    logActivity_('ADMIN', ctx.admin.AdminID, 'APPROVE_OTHER_PART', opId + ' approved at ' + approvedPrice + ' AED (' + (approvedPartId || 'one-off') + ')');
    return jsonOk_('Unlisted part "' + officialName + '" approved at ' + approvedPrice + ' AED.', findRowObj_(FLEDX_SHEETS.OTHER_PART_REQUESTS, 'Other_Part_Req_ID', opId));
  });
}

function handleGetOilChangeInvoices_(payload) {
  var sess = anySession_(payload);
  if (!sess) return jsonErr_('UNAUTHORIZED: Please log in.');
  var invoices = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_INVOICES);
  if (sess.type === 'ADMIN') {
    return jsonOk_('Oil change invoices loaded.', invoices.reverse());
  }
  if (sess.type === 'RIDER') {
    var rid = String(sess.subjectId).toUpperCase();
    return jsonOk_('Approved oil change invoices loaded.', invoices.filter(function (inv) {
      return String(inv.Rider_ID || '').toUpperCase() === rid && String(inv.Invoice_Status || '').toUpperCase() === 'APPROVED';
    }).reverse());
  }
  if (sess.type === 'OIL_MECHANIC' || sess.type === 'MECHANIC') {
    var mid = String(sess.subjectId).toUpperCase();
    return jsonOk_('Mechanic oil change invoices loaded.', invoices.filter(function (inv) {
      return String(inv.Mechanic_ID || '').toUpperCase() === mid;
    }).reverse());
  }
  return jsonErr_('FORBIDDEN');
}

function handleGetAdminReports_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var fromDate = String(payload.fromDate || '').trim();
  var toDate = String(payload.toDate || '').trim();
  var inRange = function (raw) {
    var d = String(raw || '').slice(0, 10);
    if (!d) return !fromDate && !toDate;
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  var riders = getAllRows_(FLEDX_SHEETS.RIDERS).map(sanitizeRider_);
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
  var handovers = getAllRows_(FLEDX_SHEETS.HANDOVER).filter(function (r) { return inRange(r.HandoverDate || r.CreatedAt); });
  var receivings = getAllRows_(FLEDX_SHEETS.RECEIVING).filter(function (r) { return inRange(r.ReceivingDate || r.CreatedAt); });
  var assignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES);
  var inspections = getAllRows_(FLEDX_SHEETS.BIKE_INSPECTIONS).filter(function (r) { return inRange(r.InspectionDate || r.CreatedAt); });
  var maintenance = getAllRows_(FLEDX_SHEETS.MAINTENANCE_HISTORY).filter(function (r) { return inRange(r.CreatedAt); });
  var penalties = getAllRows_(FLEDX_SHEETS.PENALTY_RECORDS).filter(function (r) { return inRange(r.CreatedAt); });
  var oilChanges = getAllRows_(FLEDX_SHEETS.OIL_CHANGE).filter(function (r) { return inRange(r.Request_Date || r.Updated_At); }).map(enrichOilChangeRow_);
  var oilInvoices = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_INVOICES).filter(function (r) { return inRange(r.Service_Date || r.Created_At); });
  var partUsage = getAllRows_(FLEDX_SHEETS.OIL_CHANGE_PART_USAGE).filter(function (r) { return inRange(r.Created_At); });
  var repairReqs = getAllRows_(FLEDX_SHEETS.REPAIR_REQUESTS).filter(function (r) { return inRange(r.Created_At); });
  var riderPartReqs = getAllRows_(FLEDX_SHEETS.RIDER_PART_REQUESTS).filter(function (r) { return inRange(r.Created_At); });
  var mechanics = getAllRows_(FLEDX_SHEETS.MECHANICS).map(sanitizeMechanic_);

  var approvedInvoices = oilInvoices.filter(function (i) { return String(i.Invoice_Status || '').toUpperCase() === 'APPROVED'; });
  var totalRevenue = approvedInvoices.reduce(function (s, i) { return roundAed_(s + Number(i.Grand_Total_AED || 0)); }, 0);
  var totalPartsCost = approvedInvoices.reduce(function (s, i) { return roundAed_(s + Number(i.Parts_Total_AED || 0)); }, 0);
  var totalLabourCost = approvedInvoices.reduce(function (s, i) { return roundAed_(s + Number(i.Labour_Charge_AED || 0)); }, 0);

  return jsonOk_('Admin operational reports generated.', {
    dateRange: { fromDate: fromDate || null, toDate: toDate || null },
    summary: {
      totalRiders: riders.length,
      totalBikes: bikes.length,
      totalHandovers: handovers.length,
      totalReceivings: receivings.length,
      totalOilChanges: oilChanges.length,
      completedOilChanges: oilChanges.filter(function (o) { return o.Workflow_Status === 'COMPLETED'; }).length,
      verifiedPartsCostAED: totalPartsCost,
      verifiedLabourCostAED: totalLabourCost,
      verifiedGrandTotalAED: totalRevenue,
      totalRepairRequests: repairReqs.length,
      totalPartRequests: riderPartReqs.length
    },
    reports: {
      riders: riders,
      bikes: bikes,
      handovers: handovers.reverse(),
      receivings: receivings.reverse(),
      assignments: assignments.reverse(),
      inspections: inspections.reverse(),
      maintenance: maintenance.reverse(),
      penalties: penalties.reverse(),
      oilChanges: oilChanges.reverse(),
      oilInvoices: oilInvoices.reverse(),
      partUsage: partUsage.reverse(),
      repairRequests: repairReqs.reverse(),
      riderPartRequests: riderPartReqs.reverse(),
      mechanicPerformance: mechanics
    }
  });
}
