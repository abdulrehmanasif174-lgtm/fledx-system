/**
 * FLEDX DELIVERY SERVICE — Rider Live Chat (Private Conversation Isolation)
 */

function handleGetMyConversation_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderId = ctx.rider.RiderID;
  var rows = getAllRows_(FLEDX_SHEETS.CHAT_MESSAGES).filter(function (m) {
    return m.RiderID === riderId;
  });

  // Mark admin messages as read when rider opens conversation
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].SenderType === 'ADMIN' && String(rows[i].IsRead).toUpperCase() !== 'TRUE') {
      updateRowObj_(FLEDX_SHEETS.CHAT_MESSAGES, rows[i]._rowIndex, { IsRead: 'TRUE' });
      rows[i].IsRead = 'TRUE';
    }
  }
  return jsonOk_('Conversation loaded.', rows);
}

function handleSendChatMessage_(payload) {
  var ctx = requireRiderSession_(payload);
  var riderId = ctx.rider.RiderID;
  var text = String(payload.MessageText || '').trim();
  var fileId = '';
  var attachType = '';

  if (payload.Base64Data && payload.MimeType) {
    fileId = savePrivateDriveFile_(
      PROP_KEYS.CHAT_FOLDER_ID,
      riderId,
      riderId + '_CHAT_' + (payload.FileName || 'photo.jpg'),
      payload.MimeType,
      payload.Base64Data
    );
    attachType = payload.MimeType;
  }

  var isLoc = payload.MessageType === 'LOCATION' || Boolean(payload.Latitude && payload.Longitude);
  var lat = payload.Latitude !== undefined && payload.Latitude !== null && payload.Latitude !== '' ? Number(payload.Latitude) : '';
  var lng = payload.Longitude !== undefined && payload.Longitude !== null && payload.Longitude !== '' ? Number(payload.Longitude) : '';
  var address = String(payload.Address || '').trim();
  var googleMapsUrl = String(payload.GoogleMapsUrl || (lat !== '' && lng !== '' ? ('https://www.google.com/maps?q=' + lat + ',' + lng) : ''));

  if (!text && !fileId && !isLoc) {
    return jsonErr_('Message text, location, or attachment is required.');
  }

  var msgId = generateId_('MSG');
  var now = nowDubai_();
  appendRowObj_(FLEDX_SHEETS.CHAT_MESSAGES, {
    MessageID: msgId,
    ConversationID: 'CONV-' + riderId,
    RiderID: riderId,
    SenderType: 'RIDER',
    MessageText: text || (isLoc ? ('📍 Shared Location: ' + (address || (lat + ', ' + lng))) : ''),
    AttachmentFileID: fileId,
    AttachmentType: attachType,
    SentAt: now,
    IsRead: 'FALSE',
    MessageType: isLoc ? 'LOCATION' : 'TEXT',
    Latitude: lat,
    Longitude: lng,
    Address: address,
    GoogleMapsUrl: googleMapsUrl
  });

  return jsonOk_('Message sent.', { MessageID: msgId, SentAt: now });
}

function handleGetUnreadMessageCount_(payload) {
  var ctx = requireRiderSession_(payload);
  var count = getAllRows_(FLEDX_SHEETS.CHAT_MESSAGES).filter(function (m) {
    return m.RiderID === ctx.rider.RiderID && m.SenderType === 'ADMIN' && String(m.IsRead).toUpperCase() !== 'TRUE';
  }).length;
  return jsonOk_('Unread count loaded.', { unreadCount: count });
}
