/**
 * FLEDX DELIVERY SERVICE — Private Document Upload & Secure Retrieval
 */

function handleUploadDocument_(payload) {
  var ctx = requireRiderSession_(payload);
  var docType = String(payload.DocumentType || '').trim().toUpperCase();
  var fileName = String(payload.FileName || 'document.jpg').trim();
  var mimeType = String(payload.MimeType || '').trim();
  var base64Data = String(payload.Base64Data || '').trim();
  var expiryDate = String(payload.ExpiryDate || '').trim();

  if (['EMIRATES_ID', 'DRIVING_LICENCE'].indexOf(docType) === -1) {
    return jsonErr_('Riders may only upload EMIRATES_ID or DRIVING_LICENCE.');
  }
  if (!base64Data || !mimeType) {
    return jsonErr_('File payload and MIME type are required.');
  }

  var now = nowDubai_();
  var docId = generateId_('DOC');
  var uploaded = savePrivateDriveFileWithMeta_(
    PROP_KEYS.DOCS_FOLDER_ID,
    ctx.rider.RiderID,
    ctx.rider.RiderID + '_' + docType + '_' + fileName,
    mimeType,
    base64Data,
    {
      fileType: docType,
      relatedRecordId: docId,
      relatedRiderId: ctx.rider.RiderID,
      uploadedBy: ctx.rider.RiderID,
      documentStatus: 'PENDING'
    }
  );

  appendRowObj_(FLEDX_SHEETS.DOCUMENTS, {
    DocumentID: docId,
    RiderID: ctx.rider.RiderID,
    BikeID: '',
    DocumentType: docType,
    DriveFileID: uploaded.fileId,
    File_ID: uploaded.fileId,
    Drive_View_Link: uploaded.driveViewLink,
    Drive_Download_Link: uploaded.driveDownloadLink,
    FileName: fileName,
    UploadDate: now,
    ExpiryDate: expiryDate,
    ReviewStatus: 'PENDING',
    Document_Status: 'PENDING',
    IsReplaced: 'FALSE',
    PreviousDocumentID: '',
    ReplacedByDocID: '',
    ReplacedBy: '',
    ReplacedAt: '',
    AdminRemarks: '',
    ReviewedBy: '',
    ReviewedAt: ''
  });

  logActivity_('RIDER', ctx.rider.RiderID, 'DOCUMENT_UPLOAD', 'Uploaded ' + docType + ' (' + docId + ').');
  return jsonOk_('Document uploaded securely and queued for Admin review.', {
    DocumentID: docId,
    File_ID: uploaded.fileId,
    Drive_View_Link: uploaded.driveViewLink,
    ReviewStatus: 'PENDING'
  });
}

function handleGetMyDocuments_(payload) {
  var ctx = requireRiderSession_(payload);
  var docs = getAllRows_(FLEDX_SHEETS.DOCUMENTS).filter(function (d) {
    return d.RiderID === ctx.rider.RiderID && d.DocumentType !== 'MULKIYA' && String(d.IsReplaced || '').toUpperCase() !== 'TRUE';
  }).reverse();
  return jsonOk_('Documents loaded.', docs);
}

function handleGetDocumentSecurely_(payload) {
  var sess = getSession_(payload && payload.token);
  if (!sess) return jsonErr_('UNAUTHORIZED');
  var docId = String(payload.DocumentID || '').trim();
  var doc = findRowObj_(FLEDX_SHEETS.DOCUMENTS, 'DocumentID', docId);
  if (!doc) return jsonErr_('Document not found.');

  if (sess.type === 'RIDER') {
    if (doc.DocumentType === 'MULKIYA') {
      var activeBike = getActiveBikeForRider_(sess.subjectId);
      if (!activeBike || activeBike.BikeID !== doc.BikeID) {
        return jsonErr_('FORBIDDEN: You do not have active assignment access to this Mulkiya.');
      }
    } else if (doc.RiderID !== sess.subjectId) {
      return jsonErr_('FORBIDDEN: You may only access your own documents.');
    }
  } else if (sess.type !== 'ADMIN') {
    return jsonErr_('UNAUTHORIZED');
  }

  var file = DriveApp.getFileById(doc.DriveFileID);
  var blob = file.getBlob();
  return jsonOk_('Document retrieved securely.', {
    DocumentID: doc.DocumentID,
    FileName: doc.FileName || file.getName(),
    MimeType: blob.getContentType(),
    Base64Data: Utilities.base64Encode(blob.getBytes())
  });
}
