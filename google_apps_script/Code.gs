/**
 * FLEDX DELIVERY SERVICE — Google Apps Script Web App Entry Router
 */

function doGet(e) {
  return jsonOk_('FLEDX Delivery Service Apps Script API is active.', {
    service: 'FLEDX_API',
    timezone: 'Asia/Dubai'
  });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var action = String(payload.action || '').trim();

    switch (action) {
      // Authentication
      case 'registerRider': return handleRegisterRider_(payload);
      case 'loginRider': return handleLoginRider_(payload);
      case 'validateSession': return handleValidateSession_(payload);
      case 'logoutRider': return handleLogoutRider_(payload);
      case 'adminLogin': return handleAdminLogin_(payload);
      case 'validateAdminSession': return handleValidateAdminSession_(payload);

      // Rider
      case 'getDropdownData': return handleGetDropdownData_();
      case 'getRiderDashboard': return handleGetRiderDashboard_(payload);
      case 'getMyPenalties': return handleGetMyPenalties_(payload);
      case 'getRiderProfile': return handleGetRiderProfile_(payload);
      case 'updateRiderProfile': return handleUpdateRiderProfile_(payload);
      case 'uploadProfilePhoto': return handleUploadProfilePhoto_(payload);

      // Bike
      case 'getCurrentAssignedBike': return handleGetCurrentAssignedBike_(payload);
      case 'getBikeMulkiya': return handleGetBikeMulkiya_(payload);
      case 'getBikeHistory': return handleGetBikeHistory_(payload);

      // Documents
      case 'uploadDocument': return handleUploadDocument_(payload);
      case 'getMyDocuments': return handleGetMyDocuments_(payload);
      case 'getDocumentSecurely': return handleGetDocumentSecurely_(payload);

      // Oil Change
      case 'getOilChangeStatus': return handleGetOilChangeStatus_(payload);
      case 'submitOilChangeRequest': return handleSubmitOilChangeRequest_(payload);
      case 'getMyOilChangeRequests': return handleGetMyOilChangeRequests_(payload);

      // Requests & Notifications
      case 'submitRequest': return handleSubmitRequest_(payload);
      case 'getMyRequests': return handleGetMyRequests_(payload);
      case 'getMyNotifications': return handleGetMyNotifications_(payload);
      case 'markNotificationRead': return handleMarkNotificationRead_(payload);

      // Chat
      case 'getMyConversation': return handleGetMyConversation_(payload);
      case 'sendChatMessage': return handleSendChatMessage_(payload);
      case 'getUnreadMessageCount': return handleGetUnreadMessageCount_(payload);

      // Admin & Forms Operations
      case 'getAdminDashboard': return handleGetAdminDashboard_(payload);
      case 'searchRiders': return handleSearchRiders_(payload);
      case 'getAvailableBikes': return handleGetAvailableBikes_(payload);
      case 'searchBikes': return handleSearchBikes_(payload);
      case 'getAllRiders': return handleGetAllRiders_(payload);
      case 'approveRider': return handleApproveRider_(payload);
      case 'rejectRider': return handleRejectRider_(payload);
      case 'suspendRider': return handleSuspendRider_(payload);
      case 'adminUpdateRider': return handleAdminUpdateRider_(payload);
      case 'getAllBikes': return handleGetAllBikes_(payload);
      case 'addBike': return handleAddBike_(payload);
      case 'updateBike': return handleUpdateBike_(payload);
      case 'createHandover': return handleCreateHandover_(payload);
      case 'createReceiving': return handleCreateReceiving_(payload);
      case 'createBikeInspection': return handleCreateBikeInspection_(payload);
      case 'getBikeInspections': return handleGetBikeInspections_(payload);
      case 'getMaintenanceHistory': return handleGetMaintenanceHistory_(payload);
      case 'resolveMaintenance': return handleResolveMaintenance_(payload);
      case 'getPenaltyRecords': return handleGetPenaltyRecords_(payload);
      case 'createPenalty': return handleCreatePenalty_(payload);
      case 'reviewPenalty': return handleReviewPenalty_(payload);
      case 'recordPenaltyPayment': return handleRecordPenaltyPayment_(payload);
      case 'updatePenaltyRecord': return handleUpdatePenaltyRecord_(payload);
      case 'getLiveAssignments': return handleGetLiveAssignments_(payload);
      case 'getAllDocuments': return handleGetAllDocuments_(payload);
      case 'getDriveFilesRegistry': return handleGetDriveFilesRegistry_(payload);
      case 'runMulkiyaExpiryCheck': return handleRunMulkiyaExpiryCheck_(payload);
      case 'replaceDocument': return handleReplaceDocument_(payload);
      case 'reviewDocument': return handleReviewDocument_(payload);
      case 'getAllRequests': return handleGetAllRequests_(payload);
      case 'reviewRequest': return handleReviewRequest_(payload);
      case 'getOilBaselines': return handleGetOilBaselines_(payload);
      case 'addOilBaseline': return handleAddOilBaseline_(payload);
      case 'deleteOilBaseline': return handleDeleteOilBaseline_(payload);
      case 'getOilChangeRequests': return handleGetOilChangeRequests_(payload);
      case 'adminReviewOilRequest': return handleAdminReviewOilRequest_(payload);
      case 'adminVerifyOilCompletion': return handleAdminVerifyOilCompletion_(payload);
      case 'approveOilChange': return handleApproveOilChange_(payload);
      case 'rejectOilChange': return handleRejectOilChange_(payload);
      case 'getAllConversations': return handleGetAllConversations_(payload);
      case 'sendAdminMessage': return handleSendAdminMessage_(payload);
      case 'getActivityLogs': return handleGetActivityLogs_(payload);
      case 'manageDropdowns': return handleManageDropdowns_(payload);
      case 'getAdminUsers': return handleGetAdminUsers_(payload);
      case 'manageAdminUser': return handleManageAdminUser_(payload);
      case 'getSettings': return handleGetSettings_(payload);
      case 'updateSettings': return handleUpdateSettings_(payload);
      case 'syncFromServer': return handleSyncFromServer_(payload);
      case 'pullAllToServer': return handlePullAllToServer_(payload);
      case 'uploadFileToDrive': return handleUploadFileToDrive_(payload);
      case 'verifyDriveFile': return handleVerifyDriveFile_(payload);
      case 'getDriveFile': return handleGetDriveFile_(payload);

      // Mechanic & Oil Change Mechanic Operations
      case 'registerMechanic': return handleRegisterMechanic_(payload);
      case 'loginMechanic': return handleLoginMechanic_(payload);
      case 'loginOilChangeMechanic': return handleLoginOilChangeMechanic_(payload);
      case 'validateOilMechanicSession': return handleValidateOilMechanicSession_(payload);
      case 'logoutOilMechanic': return handleLogoutOilMechanic_(payload);
      case 'getOilMechanicDashboard': return handleGetOilMechanicDashboard_(payload);
      case 'getMechanicDashboard': return handleGetMechanicDashboard_(payload);
      case 'getMechanicJobs': return handleGetMechanicJobs_(payload);
      case 'mechanicUpdateJob': return handleMechanicUpdateJob_(payload);
      case 'mechanicCheckIn': return handleMechanicCheckIn_(payload);
      case 'mechanicCheckOut': return handleMechanicCheckOut_(payload);
      case 'mechanicBreakToggle': return handleMechanicBreakToggle_(payload);
      case 'mechanicRequestOvertime': return handleMechanicRequestOvertime_(payload);
      case 'getMechanicAttendance': return handleGetMechanicAttendance_(payload);
      case 'getMechanicOvertime': return handleGetMechanicOvertime_(payload);
      case 'adminGetAllMechanics': return handleAdminGetAllMechanics_(payload);
      case 'adminCreateMechanic': return handleAdminCreateMechanic_(payload);
      case 'adminToggleMechanicStatus': return handleAdminToggleMechanicStatus_(payload);
      case 'adminResetMechanicPassword': return handleAdminResetMechanicPassword_(payload);
      case 'adminApproveMechanic': return handleAdminApproveMechanic_(payload);
      case 'adminAssignOilMechanic': return handleAdminAssignOilMechanic_(payload);
      case 'getMechanicAssignments': return handleGetMechanicAssignments_(payload);
      case 'adminAssignMechanicJob': return handleAdminAssignMechanicJob_(payload);
      case 'adminGetMechanicAttendance': return handleAdminGetMechanicAttendance_(payload);
      case 'adminGetMechanicOvertime': return handleAdminGetMechanicOvertime_(payload);
      case 'adminReviewMechanicOvertime': return handleAdminReviewMechanicOvertime_(payload);
      case 'adminGetMechanicJobs': return handleAdminGetMechanicJobs_(payload);
      case 'getMechanicOilRequests': return handleGetMechanicOilRequests_(payload);
      case 'mechanicAcceptOilJob': return handleMechanicAcceptOilJob_(payload);
      case 'mechanicStartOilService': return handleMechanicStartOilService_(payload);
      case 'mechanicCompleteOilService': return handleMechanicCompleteOilService_(payload);

      // Team Contacts
      case 'getTeamContacts': return handleGetTeamContacts_(payload);
      case 'adminGetTeamContacts': return handleAdminGetTeamContacts_(payload);
      case 'adminSaveTeamContact': return handleAdminSaveTeamContact_(payload);
      case 'adminDeleteTeamContact': return handleAdminDeleteTeamContact_(payload);

      // Emergency Alerts & Admin Broadcast Notifications
      case 'getEmergencyAlerts': return handleGetEmergencyAlerts_(payload);
      case 'submitEmergencyAlert': return handleSubmitEmergencyAlert_(payload);
      case 'resolveEmergencyAlert': return handleResolveEmergencyAlert_(payload);
      case 'adminSendAlertNotification': return handleAdminSendAlertNotification_(payload);
      case 'adminGetSentAlerts': return handleAdminGetSentAlerts_(payload);
      case 'getMechanicNotifications': return handleGetMechanicNotifications_(payload);
      case 'markMechanicNotificationRead': return handleMarkMechanicNotificationRead_(payload);

      // Parts Catalogue, Rider Part/Repair Requests, Mechanic Unlisted Parts & Invoices
      case 'getPartsCatalogue': return handleGetPartsCatalogue_(payload);
      case 'getPartsPriceHistory': return handleGetPartsPriceHistory_(payload);
      case 'adminSavePart': return handleAdminSavePart_(payload);
      case 'adminTogglePartStatus': return handleAdminTogglePartStatus_(payload);
      case 'riderSubmitPartRequest': return handleRiderSubmitPartRequest_(payload);
      case 'riderSubmitRepairRequest': return handleRiderSubmitRepairRequest_(payload);
      case 'getMyPartsAndRepairRequests': return handleGetMyPartsAndRepairRequests_(payload);
      case 'adminGetPartsAndRepairRequests': return handleAdminGetPartsAndRepairRequests_(payload);
      case 'adminReviewRiderPartRequest': return handleAdminReviewRiderPartRequest_(payload);
      case 'adminReviewRepairRequest': return handleAdminReviewRepairRequest_(payload);
      case 'mechanicSubmitOtherPartRequest': return handleMechanicSubmitOtherPartRequest_(payload);
      case 'adminReviewOtherPartRequest': return handleAdminReviewOtherPartRequest_(payload);
      case 'getOilChangeInvoices': return handleGetOilChangeInvoices_(payload);
      case 'getAdminReports': return handleGetAdminReports_(payload);

      // Connection Health Check, Soft Delete & Bulk Import
      case 'healthCheck':
      case 'testConnection': return handleTestConnection_(payload);
      case 'softDeleteRecord':
      case 'bulkSoftDeleteRecords': return handleSoftDeleteRecord_(payload);
      case 'getRecycleBin': return handleGetRecycleBin_(payload);
      case 'restoreRecord': return handleRestoreRecord_(payload);
      case 'permanentDeleteRecord': return handlePermanentDeleteRecord_(payload);
      case 'bulkImportData': return handleBulkImportData_(payload);

      default:
        return jsonErr_('Unknown API action: ' + action);
    }
  } catch (err) {
    return jsonErr_(err && err.message ? err.message : 'Internal server error.');
  }
}
