/**
 * FLEDX DELIVERY SERVICE — Bike Assignment, Mulkiya Access & History
 */

function getActiveBikeForRider_(riderId) {
  var assignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES);
  var active = null;
  for (var i = 0; i < assignments.length; i++) {
    if (assignments[i].RiderID === riderId && assignments[i].AssignmentStatus === 'ACTIVE') {
      active = assignments[i];
      break;
    }
  }
  if (!active) return null;
  var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', active.BikeID);
  if (!bike) return null;
  var info = computeMulkiyaInfo_(bike.MulkiyaExpiry || bike.Mulkiya_Expiry_Date, bike.MulkiyaFileID);
  return {
    AssignmentID: active.AssignmentID,
    AssignedDate: active.AssignedDate,
    AssignmentStatus: active.AssignmentStatus,
    BikeID: bike.BikeID,
    BikeBrand: bike.BikeBrand,
    BikeModel: bike.BikeModel,
    RegistrationNumber: bike.RegistrationNumber,
    BikeOwner: bike.BikeOwner,
    WorkLocation: bike.WorkLocation,
    CurrentKM: Number(bike.CurrentKM || 0),
    BikeStatus: bike.BikeStatus,
    HasMulkiya: Boolean(bike.MulkiyaFileID),
    MulkiyaExpiry: bike.MulkiyaExpiry || '',
    Mulkiya_Expiry_Date: info.Mulkiya_Expiry_Date,
    Mulkiya_Status: info.Mulkiya_Status,
    Days_To_Expiry: info.Days_To_Expiry,
    Indicator_Color: info.Indicator_Color
  };
}

function handleGetCurrentAssignedBike_(payload) {
  var ctx = requireRiderSession_(payload);
  var bike = getActiveBikeForRider_(ctx.rider.RiderID);
  return jsonOk_('Assigned bike loaded.', bike);
}

function handleGetBikeMulkiya_(payload) {
  var ctx = requireRiderSession_(payload);
  var activeBike = getActiveBikeForRider_(ctx.rider.RiderID);
  if (!activeBike) {
    return jsonErr_('No active bike assigned. Mulkiya access is restricted.');
  }
  var bike = findRowObj_(FLEDX_SHEETS.BIKES, 'BikeID', activeBike.BikeID);
  if (!bike || !bike.MulkiyaFileID) {
    return jsonErr_('Mulkiya has not been uploaded for this bike yet.');
  }
  var info = computeMulkiyaInfo_(bike.MulkiyaExpiry || bike.Mulkiya_Expiry_Date, bike.MulkiyaFileID);
  var file = DriveApp.getFileById(bike.MulkiyaFileID);
  var blob = file.getBlob();
  return jsonOk_('Mulkiya loaded securely.', {
    BikeID: bike.BikeID,
    RegistrationNumber: bike.RegistrationNumber,
    MulkiyaExpiry: bike.MulkiyaExpiry,
    Mulkiya_Expiry_Date: info.Mulkiya_Expiry_Date,
    Mulkiya_Status: info.Mulkiya_Status,
    Days_To_Expiry: info.Days_To_Expiry,
    Indicator_Color: info.Indicator_Color,
    FileName: file.getName(),
    MimeType: blob.getContentType(),
    Base64Data: Utilities.base64Encode(blob.getBytes())
  });
}

function handleGetBikeHistory_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderId = ctx.rider.RiderID;
  var handovers = getAllRows_(FLEDX_SHEETS.HANDOVER).filter(function (h) {
    return h.RiderID === riderId;
  });
  var receivings = getAllRows_(FLEDX_SHEETS.RECEIVING).filter(function (r) {
    return r.RiderID === riderId;
  });
  return jsonOk_('Bike history loaded.', {
    handovers: handovers.reverse(),
    receivings: receivings.reverse()
  });
}
