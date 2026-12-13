/**
 * FLEDX DELIVERY SERVICE — Security, Hashing, Sessions, LockService & Sheet Utilities
 */

function nowDubai_() {
  return Utilities.formatDate(new Date(), 'Asia/Dubai', 'yyyy-MM-dd HH:mm:ss');
}

function todayDubai_() {
  return Utilities.formatDate(new Date(), 'Asia/Dubai', 'yyyy-MM-dd');
}

function generateId_(prefix) {
  var stamp = Utilities.formatDate(new Date(), 'Asia/Dubai', 'yyyyMMddHHmmss');
  var rand = Math.floor(1000 + Math.random() * 9000);
  return prefix + '-' + stamp + '-' + rand;
}

/**
 * Salted SHA-256 hash: salt$hexDigest
 */
function hashSecret_(plain) {
  var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + String(plain),
    Utilities.Charset.UTF_8
  );
  return salt + '$' + bytesToHex_(raw);
}

function verifySecret_(plain, storedHash) {
  if (!storedHash || String(storedHash).indexOf('$') === -1) return false;
  var parts = String(storedHash).split('$');
  var salt = parts[0];
  var expected = parts[1];
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + String(plain),
    Utilities.Charset.UTF_8
  );
  var actual = bytesToHex_(raw);
  // Constant-time-style comparison
  if (actual.length !== expected.length) return false;
  var diff = 0;
  for (var i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

/**
 * Unpredictable server-side session tokens stored in PropertiesService with 24h expiry.
 */
function createSession_(type, subjectId, extra) {
  var token = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()
    )
  ) + '.' + Utilities.getUuid().replace(/-/g, '');
  var expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  var sessionObj = {
    type: type,
    subjectId: subjectId,
    extra: extra || {},
    expiresAt: expiresAt
  };
  PropertiesService.getScriptProperties().setProperty('SESS_' + token, JSON.stringify(sessionObj));
  return { token: token, expiresAt: expiresAt };
}

function getSession_(token) {
  if (!token) return null;
  var raw = PropertiesService.getScriptProperties().getProperty('SESS_' + token);
  if (!raw) return null;
  try {
    var parsed = JSON.parse(raw);
    if (Date.now() > parsed.expiresAt) {
      PropertiesService.getScriptProperties().deleteProperty('SESS_' + token);
      return null;
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function revokeSession_(token) {
  if (token) {
    PropertiesService.getScriptProperties().deleteProperty('SESS_' + token);
  }
}

function purgeSubjectSessions_(subjectId) {
  var target = String(subjectId || '').trim().toUpperCase();
  if (!target) return;
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  var keys = Object.keys(all);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k.indexOf('SESS_') === 0) {
      try {
        var parsed = JSON.parse(all[k]);
        if (String(parsed.subjectId || '').toUpperCase() === target) {
          props.deleteProperty(k);
        }
      } catch (e) {}
    }
  }
}

function findMechanicById_(mechId) {
  var target = String(mechId || '').trim().toUpperCase();
  if (!target) return null;
  var rows = getAllRows_(FLEDX_SHEETS.MECHANICS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].MechanicID || '').trim().toUpperCase() === target) {
      return rows[i];
    }
  }
  return null;
}

function requireRiderSession_(payload) {
  var sess = getSession_(payload && payload.token);
  if (!sess || sess.type !== 'RIDER') {
    throw new Error('UNAUTHORIZED: Invalid or expired rider session.');
  }
  var rider = findRowObj_(FLEDX_SHEETS.RIDERS, 'RiderID', sess.subjectId);
  if (!rider || rider.Status !== 'APPROVED') {
    throw new Error('UNAUTHORIZED: Rider account is not approved.');
  }
  return { rider: rider, session: sess };
}

function requireAdminSession_(payload, allowedRoles) {
  var sess = getSession_(payload && payload.token);
  if (!sess || sess.type !== 'ADMIN') {
    throw new Error('UNAUTHORIZED: Invalid or expired admin session.');
  }
  var admin = findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminID', sess.subjectId);
  if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE') {
    throw new Error('UNAUTHORIZED: Admin account is inactive.');
  }
  if (allowedRoles && allowedRoles.indexOf(admin.Role) === -1) {
    throw new Error('FORBIDDEN: Insufficient role permissions.');
  }
  return { admin: admin, session: sess };
}

function requireMechanicSession_(payload) {
  var sess = getSession_(payload && payload.token);
  if (!sess || sess.type !== 'MECHANIC') {
    throw new Error('UNAUTHORIZED: Invalid or expired mechanic session.');
  }
  var mech = findMechanicById_(sess.subjectId);
  if (!mech || String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
    throw new Error('UNAUTHORIZED: Mechanic account is not approved or active.');
  }
  return { mechanic: sanitizeMechanic_(mech), session: sess };
}

function requireOilMechanicSession_(payload) {
  var sess = getSession_(payload && payload.token);
  if (!sess || sess.type !== 'OIL_MECHANIC') {
    throw new Error('UNAUTHORIZED: Invalid or expired oil change mechanic session.');
  }
  var mech = findMechanicById_(sess.subjectId);
  if (
    !mech ||
    String(mech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC' ||
    String(mech.Status || '').toUpperCase() !== 'APPROVED' ||
    String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE'
  ) {
    throw new Error('UNAUTHORIZED: Oil Change Mechanic account is inactive or unauthorized.');
  }
  return { mechanic: sanitizeMechanic_(mech), session: sess };
}

function requireOilJobMechanicSession_(payload) {
  var sess = getSession_(payload && payload.token);
  if (!sess || (sess.type !== 'OIL_MECHANIC' && sess.type !== 'MECHANIC')) {
    throw new Error('UNAUTHORIZED: Invalid or expired mechanic session.');
  }
  var mech = findMechanicById_(sess.subjectId);
  if (!mech || String(mech.Status || '').toUpperCase() !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
    throw new Error('UNAUTHORIZED: Mechanic account is inactive or unapproved.');
  }
  return { mechanic: sanitizeMechanic_(mech), session: sess };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function getAllRows_(sheetName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var result = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (row.join('') === '') continue;
    var obj = { _rowIndex: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    result.push(obj);
  }
  return result;
}

function findRowObj_(sheetName, keyCol, keyVal) {
  var rows = getAllRows_(sheetName);
  var target = String(keyVal || '').trim();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][keyCol] || '').trim() === target) {
      return rows[i];
    }
  }
  return null;
}

function appendRowObj_(sheetName, obj) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  var headers = FLEDX_HEADERS[sheetName];
  var row = headers.map(function (h) {
    return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
  });
  sheet.appendRow(row);
}

function updateRowObj_(sheetName, rowIndex, updates) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  var headers = FLEDX_HEADERS[sheetName];
  var range = sheet.getRange(rowIndex, 1, 1, headers.length);
  var current = range.getValues()[0];
  for (var c = 0; c < headers.length; c++) {
    var key = headers[c];
    if (updates[key] !== undefined) {
      current[c] = updates[key];
    }
  }
  range.setValues([current]);
}

function getSettingsMap_() {
  var rows = getAllRows_(FLEDX_SHEETS.SETTINGS);
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    map[rows[i].SettingKey] = rows[i].SettingValue;
  }
  return map;
}

function logActivity_(userType, userId, action, description) {
  appendRowObj_(FLEDX_SHEETS.ACTIVITY_LOGS, {
    LogID: generateId_('LOG'),
    UserType: userType,
    UserID: userId,
    Action: action,
    Description: description,
    Timestamp: nowDubai_()
  });
}

function createNotification_(riderId, title, message, type) {
  appendRowObj_(FLEDX_SHEETS.NOTIFICATIONS, {
    NotificationID: generateId_('NTF'),
    RiderID: riderId,
    Title: title,
    Message: message,
    NotificationType: type || 'INFO',
    IsRead: 'FALSE',
    CreatedAt: nowDubai_()
  });
}

function sanitizeRider_(r) {
  if (!r) return null;
  var copy = {};
  var keys = Object.keys(r);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k !== 'PINHash' && k !== '_rowIndex') {
      copy[k] = r[k];
    }
  }
  return copy;
}

function sanitizeMechanic_(m) {
  if (!m) return null;
  var copy = {};
  var keys = Object.keys(m);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k !== 'PIN' && k !== 'PasswordHash' && k !== '_rowIndex') {
      copy[k] = m[k];
    }
  }
  return copy;
}

function sanitizeOilChangeForMechanic_(row) {
  if (!row) return null;
  var copy = {};
  var keys = Object.keys(row);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k !== 'RiderPhotoFileID' && k !== 'Admin_ID' && k !== 'Final_Admin_ID' && k !== '_rowIndex') {
      copy[k] = row[k];
    }
  }
  return copy;
}

function upsertOilMechanicAssignment_(params) {
  var rows = getAllRows_(FLEDX_SHEETS.MECHANIC_ASSIGNMENTS);
  var ts = nowDubai_();
  var targetMech = String(params.mechId || '').trim().toUpperCase();
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (String(row.Request_ID) === String(params.requestId) && String(row.Mechanic_ID).toUpperCase() === targetMech && String(row.Assignment_Status) !== 'REASSIGNED') {
      var upd = { Assignment_Status: params.assignmentStatus, Updated_At: ts };
      if (params.notes !== undefined) upd.Notes = params.notes;
      updateRowObj_(FLEDX_SHEETS.MECHANIC_ASSIGNMENTS, row._rowIndex, upd);
      return findRowObj_(FLEDX_SHEETS.MECHANIC_ASSIGNMENTS, 'Assignment_ID', row.Assignment_ID);
    }
  }
  for (var j = 0; j < rows.length; j++) {
    if (String(rows[j].Request_ID) === String(params.requestId) && String(rows[j].Assignment_Status) !== 'REASSIGNED') {
      updateRowObj_(FLEDX_SHEETS.MECHANIC_ASSIGNMENTS, rows[j]._rowIndex, { Assignment_Status: 'REASSIGNED', Updated_At: ts });
    }
  }
  var rec = {
    Assignment_ID: generateId_('MAS'),
    Request_ID: params.requestId,
    Bike_ID: params.bikeId,
    Registration_Number: params.registrationNumber,
    Rider_ID: params.riderId,
    Mechanic_ID: targetMech,
    Mechanic_Name: params.mechName,
    Assigned_By: params.assignedBy,
    Assigned_At: ts,
    Assignment_Status: params.assignmentStatus,
    Updated_At: ts,
    Notes: params.notes || ''
  };
  appendRowObj_(FLEDX_SHEETS.MECHANIC_ASSIGNMENTS, rec);
  return rec;
}

function savePrivateDriveFile_(rootPropKey, subfolderName, fileName, mimeType, base64Data) {
  if (ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    throw new Error('Invalid file type. Allowed: JPEG, PNG, WEBP, PDF.');
  }
  var cleanB64 = String(base64Data || '');
  if (cleanB64.indexOf(',') !== -1) cleanB64 = cleanB64.split(',')[1];
  var bytes = Utilities.base64Decode(cleanB64);
  if (!bytes || bytes.length === 0) {
    throw new Error('Uploaded file is empty or corrupted.');
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed size of 5 MB.');
  }
  var parentId = getProp_(rootPropKey);
  var parentFolder = DriveApp.getFolderById(parentId);
  var targetFolder = parentFolder;
  if (subfolderName) {
    var it = parentFolder.getFoldersByName(subfolderName);
    targetFolder = it.hasNext() ? it.next() : parentFolder.createFolder(subfolderName);
    targetFolder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  }
  var blob = Utilities.newBlob(bytes, mimeType, fileName);
  var file = targetFolder.createFile(blob);
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  // Verify file persisted before returning Drive reference
  var verified = DriveApp.getFileById(file.getId());
  if (!verified || verified.isTrashed()) {
    throw new Error('Drive file verification failed.');
  }
  return verified.getId();
}

function savePrivateDriveFileWithMeta_(rootPropKey, subfolderName, fileName, mimeType, base64Data, meta) {
  var driveFileId = savePrivateDriveFile_(rootPropKey, subfolderName, fileName, mimeType, base64Data);
  var file = DriveApp.getFileById(driveFileId);
  var viewLink = file.getUrl();
  var downloadLink = 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(driveFileId);
  var m = meta || {};
  var ts = nowDubai_();
  appendRowObj_(FLEDX_SHEETS.DRIVE_FILES, {
    File_ID: driveFileId,
    File_Name: file.getName(),
    Drive_File_ID: driveFileId,
    Drive_View_Link: viewLink,
    Drive_Download_Link: downloadLink,
    File_Type: m.fileType || 'OTHER_DOCUMENT',
    Related_Record_ID: m.relatedRecordId || '',
    Related_Rider_ID: m.relatedRiderId || '',
    Related_Bike_ID: m.relatedBikeId || '',
    Uploaded_By: m.uploadedBy || 'SYSTEM',
    Uploaded_At: ts,
    Document_Status: m.documentStatus || 'ACTIVE',
    FILE_NAME: file.getName(),
    FILE_TYPE: m.fileType || mimeType || 'OTHER_DOCUMENT',
    DRIVE_FILE_ID: driveFileId,
    FILE_URL: m.appFileUrl || viewLink,
    UPLOAD_DATE: ts,
    BIKE_NUMBER: m.bikeNumber || m.relatedBikeId || '',
    RIDER_ID: m.relatedRiderId || '',
    OIL_CHANGE_RECORD_ID: m.oilChangeRecordId || '',
    Upload_Status: 'SYNCED',
    Upload_Error: ''
  });
  return {
    fileId: driveFileId,
    fileName: file.getName(),
    driveViewLink: viewLink,
    driveDownloadLink: downloadLink
  };
}

function computeMulkiyaInfo_(expiryRaw, fileId) {
  var hasFile = Boolean(String(fileId || '').trim());
  var raw = String(expiryRaw || '').trim();
  var normalized = '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    normalized = raw.slice(0, 10);
  } else if (expiryRaw instanceof Date) {
    normalized = Utilities.formatDate(expiryRaw, 'Asia/Dubai', 'yyyy-MM-dd');
  }
  if (!hasFile || !normalized) {
    return {
      Mulkiya_Expiry_Date: normalized,
      Mulkiya_Status: 'NOT_UPLOADED',
      Days_To_Expiry: null,
      Indicator_Color: 'GREY'
    };
  }
  var todayStr = todayDubai_();
  var tParts = todayStr.split('-');
  var eParts = normalized.split('-');
  var tMs = Date.UTC(Number(tParts[0]), Number(tParts[1]) - 1, Number(tParts[2]));
  var eMs = Date.UTC(Number(eParts[0]), Number(eParts[1]) - 1, Number(eParts[2]));
  var days = Math.round((eMs - tMs) / 86400000);
  var status = 'VALID';
  var color = 'GREEN';
  if (days < 0) {
    status = 'EXPIRED';
    color = 'RED';
  } else if (days <= 7) {
    status = 'URGENT';
    color = 'ORANGE';
  } else if (days <= 30) {
    status = 'EXPIRING_SOON';
    color = 'YELLOW';
  }
  return {
    Mulkiya_Expiry_Date: normalized,
    Mulkiya_Status: status,
    Days_To_Expiry: days,
    Indicator_Color: color
  };
}

function checkMulkiyaExpiryDaily_() {
  var bikes = getAllRows_(FLEDX_SHEETS.BIKES);
  var activeAssignments = getAllRows_(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).filter(function (a) {
    return String(a.AssignmentStatus) === 'ACTIVE';
  });
  var existingNotifs = getAllRows_(FLEDX_SHEETS.NOTIFICATIONS);
  var todayStr = todayDubai_();
  var created = 0;

  var alreadySentToday = function (recipient, msgPrefix) {
    for (var i = 0; i < existingNotifs.length; i++) {
      var n = existingNotifs[i];
      if (
        String(n.RiderID || '').toUpperCase() === String(recipient).toUpperCase() &&
        String(n.CreatedAt || '').slice(0, 10) === todayStr &&
        String(n.Message || '').indexOf(msgPrefix) !== -1
      ) {
        return true;
      }
    }
    return false;
  };

  for (var bIdx = 0; bIdx < bikes.length; bIdx++) {
    var bike = bikes[bIdx];
    var info = computeMulkiyaInfo_(bike.MulkiyaExpiry || bike.Mulkiya_Expiry_Date, bike.MulkiyaFileID || bike.Mulkiya_Drive_File_ID);
    updateRowObj_(FLEDX_SHEETS.BIKES, bike._rowIndex, {
      Mulkiya_Expiry_Date: info.Mulkiya_Expiry_Date,
      Mulkiya_Status: info.Mulkiya_Status,
      Days_To_Expiry: info.Days_To_Expiry === null ? '' : info.Days_To_Expiry,
      Mulkiya_Drive_File_ID: bike.MulkiyaFileID || '',
      Mulkiya_View_Link: bike.MulkiyaViewLink || bike.Mulkiya_View_Link || '',
      Last_Updated_At: nowDubai_()
    });

    if (info.Days_To_Expiry === null) continue;
    var days = info.Days_To_Expiry;
    var shouldNotify = days === 30 || days === 15 || days === 7 || days === 3 || days === 1 || days === 0 || days < 0;
    if (!shouldNotify) continue;

    var keyTag = '[' + bike.BikeID + ' · ' + todayStr + ']';
    var title = days < 0 ? 'Mulkiya EXPIRED' : days <= 7 ? 'Mulkiya URGENT Expiry Alert' : 'Mulkiya Expiring Soon';
    var body =
      days < 0
        ? 'Bike ' + bike.RegistrationNumber + ' (' + bike.BikeID + ') Mulkiya expired ' + Math.abs(days) + ' day(s) ago (' + info.Mulkiya_Expiry_Date + '). ' + keyTag
        : 'Bike ' + bike.RegistrationNumber + ' (' + bike.BikeID + ') Mulkiya expires in ' + days + ' day(s) on ' + info.Mulkiya_Expiry_Date + '. ' + keyTag;

    if (!alreadySentToday('ADMIN', keyTag)) {
      createNotification_('ADMIN', title, body, 'MULKIYA_' + info.Mulkiya_Status);
      created++;
    }
    for (var aIdx = 0; aIdx < activeAssignments.length; aIdx++) {
      if (String(activeAssignments[aIdx].BikeID) === String(bike.BikeID)) {
        var rid = String(activeAssignments[aIdx].RiderID);
        if (!alreadySentToday(rid, keyTag)) {
          createNotification_(rid, title, body, 'MULKIYA_' + info.Mulkiya_Status);
          created++;
        }
      }
    }
  }
  return { checkedBikes: bikes.length, notificationsCreated: created };
}

function verifyAppsScriptAdmin_(payload) {
  var email = String((payload && payload.AdminEmail) || '').trim().toLowerCase();
  var password = String((payload && payload.Password) || '').trim();
  if (!email || !password) {
    throw new Error('AdminEmail and Password are required.');
  }
  var admin = findRowObj_(FLEDX_SHEETS.ADMIN_USERS, 'AdminEmail', email);
  if (!admin || String(admin.IsActive).toUpperCase() !== 'TRUE' || !verifySecret_(password, admin.PasswordHash)) {
    throw new Error('Invalid Apps Script Admin email or password.');
  }
  if (['SUPER_ADMIN', 'ADMIN'].indexOf(String(admin.Role || '').toUpperCase()) === -1) {
    throw new Error('Insufficient role permissions for private Drive access.');
  }
  return admin;
}

function handleUploadFileToDrive_(payload) {
  verifyAppsScriptAdmin_(payload);
  var subfolderName = String(payload.subfolderName || 'Other_Documents').trim() || 'Other_Documents';
  var fileName = String(payload.fileName || 'fledx_upload.bin').trim();
  var mimeType = String(payload.mimeType || 'application/octet-stream').trim();
  var base64Data = String(payload.base64Data || '').trim();
  if (!base64Data) {
    return jsonErr_('base64Data is required for private Google Drive upload.');
  }
  var driveFileId = savePrivateDriveFile_(PROP_KEYS.ROOT_FOLDER_ID, subfolderName, fileName, mimeType, base64Data);
  var file = DriveApp.getFileById(driveFileId);
  return jsonOk_('File stored privately in Google Drive.', {
    driveFileId: driveFileId,
    fileName: file.getName(),
    mimeType: file.getMimeType() || mimeType,
    webViewLink: file.getUrl()
  });
}

function handleVerifyDriveFile_(payload) {
  verifyAppsScriptAdmin_(payload);
  var driveFileId = String(payload.driveFileId || '').trim();
  if (!driveFileId) {
    return jsonErr_('driveFileId is required.');
  }
  try {
    var file = DriveApp.getFileById(driveFileId);
    if (!file || file.isTrashed()) {
      return jsonErr_('Google Drive file is missing or trashed.');
    }
    return jsonOk_('Google Drive file verified.', {
      driveFileId: file.getId(),
      fileName: file.getName(),
      mimeType: file.getMimeType() || 'application/octet-stream'
    });
  } catch (err) {
    return jsonErr_(err && err.message ? err.message : 'Unable to verify Google Drive file access.');
  }
}

function handleGetDriveFile_(payload) {
  verifyAppsScriptAdmin_(payload);
  var driveFileId = String(payload.driveFileId || '').trim();
  if (!driveFileId) {
    return jsonErr_('driveFileId is required.');
  }
  try {
    var file = DriveApp.getFileById(driveFileId);
    if (!file || file.isTrashed()) {
      return jsonErr_('Google Drive file is missing or trashed.');
    }
    var blob = file.getBlob();
    return jsonOk_('Google Drive file retrieved.', {
      driveFileId: file.getId(),
      fileName: file.getName(),
      mimeType: blob.getContentType() || file.getMimeType() || 'application/octet-stream',
      base64: Utilities.base64Encode(blob.getBytes())
    });
  } catch (err) {
    return jsonErr_(err && err.message ? err.message : 'Unable to download private Google Drive file.');
  }
}


