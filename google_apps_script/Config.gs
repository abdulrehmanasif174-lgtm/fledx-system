/**
 * FLEDX DELIVERY SERVICE — Google Apps Script Configuration & Schema Constants
 * Consistent column headers across all 29 Google Sheets tabs.
 */

var FLEDX_SHEETS = {
  DASHBOARD: 'Dashboard',
  RIDERS: 'Riders',
  BIKES: 'Bikes',
  HANDOVER: 'Handover',
  RECEIVING: 'Receiving',
  LIVE_ASSIGNED_BIKES: 'Live_Assigned_Bikes',
  BIKE_INSPECTIONS: 'Bike_Inspections',
  MAINTENANCE_HISTORY: 'Maintenance_History',
  PENALTY_RECORDS: 'Penalty_Records',
  DOCUMENTS: 'Documents',
  DRIVE_FILES: 'Drive_Files',
  OIL_CHANGE: 'Oil_Change',
  OIL_CHANGE_PARTS: 'Oil_Change_Parts',
  OIL_CHANGE_PART_USAGE: 'Oil_Change_Part_Usage',
  PARTS_PRICE_HISTORY: 'Parts_Price_History',
  RIDER_PART_REQUESTS: 'Rider_Part_Requests',
  REPAIR_REQUESTS: 'Repair_Requests',
  OTHER_PART_REQUESTS: 'Other_Part_Requests',
  OIL_CHANGE_INVOICES: 'Oil_Change_Invoices',
  OIL_BASELINE_KM: 'Oil_Baseline_KM',
  REQUESTS: 'Requests',
  NOTIFICATIONS: 'Notifications',
  CHAT_MESSAGES: 'Chat_Messages',
  EMERGENCY_ALERTS: 'Emergency_Alerts',
  TEAM_CONTACTS: 'Team_Contacts',
  MECHANICS: 'Mechanics',
  MECHANIC_ASSIGNMENTS: 'Mechanic_Assignments',
  MECHANIC_ATTENDANCE: 'Mechanic_Attendance',
  MECHANIC_JOBS: 'Mechanic_Jobs',
  MECHANIC_OVERTIME: 'Mechanic_Overtime',
  PROJECTS: 'Projects',
  BIKE_BRANDS: 'Bike_Brands',
  BIKE_OWNERS: 'Bike_Owners',
  WORK_LOCATIONS: 'Work_Locations',
  SETTINGS: 'Settings',
  ADMIN_USERS: 'Admin_Users',
  ACTIVITY_LOGS: 'Activity_Logs',
  BULK_IMPORT_HISTORY: 'Bulk_Import_History',
  BULK_EXPORT_HISTORY: 'Bulk_Export_History',
  REPORT_HISTORY: 'Report_History'
};

var FLEDX_HEADERS = {
  Dashboard: ['Metric_Group', 'Metric_Name', 'Live_Value', 'Status_Indicator', 'Updated_At'],
  Riders: [
    'RiderID', 'FullName', 'Mobile', 'Email', 'Project', 'BikeBrand', 'BikeOwner',
    'WorkLocation', 'ProfilePhotoFileID', 'PINHash', 'Status', 'RegistrationDate', 'ApprovedBy',
    'ApprovalDate', 'RejectionReason', 'LastLogin', 'CreatedAt', 'UpdatedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'
  ],
  Bikes: [
    'BikeID', 'BikeBrand', 'BikeModel', 'RegistrationNumber', 'ChassisNumber',
    'EngineNumber', 'CurrentKM', 'BikeStatus', 'BikeOwner', 'WorkLocation', 'ParkingLocation',
    'MulkiyaFileID', 'MulkiyaExpiry', 'Mulkiya_Expiry_Date', 'Mulkiya_Status', 'Days_To_Expiry',
    'Mulkiya_Drive_File_ID', 'Mulkiya_View_Link', 'CreatedAt', 'UpdatedAt', 'Last_Updated_At',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'
  ],
  Handover: [
    'HandoverID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'BikeBrand', 'BikeOwner', 'Project', 'WorkLocation', 'MulkiyaGiven', 'HelmetGiven',
    'BikePhotoFileID', 'HandoverDate', 'HandoverTime', 'AdminEmail', 'Remarks', 'CreatedAt'
  ],
  Receiving: [
    'ReceivingID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'ReceivingDate', 'ReceivingTime', 'MulkiyaReturned', 'HelmetReturned', 'BikeCondition',
    'DamageChecklist', 'MissingItemsChecklist', 'PenaltyProposed', 'PenaltyAmount', 'PenaltyReason',
    'NextBikeStatus', 'ParkingLocation', 'PhotoFileIDs', 'AdminEmail', 'Remarks', 'CreatedAt'
  ],
  Live_Assigned_Bikes: [
    'AssignmentID', 'RiderID', 'RiderName', 'BikeID', 'BikeBrand',
    'RegistrationNumber', 'WorkLocation', 'AssignedDate', 'AssignmentStatus', 'UpdatedAt'
  ],
  Bike_Inspections: [
    'InspectionID', 'BikeID', 'RegistrationNumber', 'BikeBrand', 'InspectionResult',
    'IssueChecklist', 'Description', 'Remarks', 'NextBikeStatus', 'PhotoFileIDs',
    'InspectedBy', 'InspectionDate', 'CreatedAt'
  ],
  Maintenance_History: [
    'MaintenanceID', 'BikeID', 'RegistrationNumber', 'InspectionID', 'IssueSummary',
    'Status', 'ReportedBy', 'ResolvedBy', 'ResolvedAt', 'ResolutionNotes', 'CreatedAt'
  ],
  Penalty_Records: [
    'PenaltyID', 'PenaltyDate', 'Source', 'ReferenceID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'ProposedAmount', 'FinalAmount', 'PaidAmount', 'OutstandingBalance', 'PaymentStatus',
    'Reason', 'Description', 'ApprovalStatus', 'RejectionReason', 'ProposedBy',
    'ReviewedBy', 'ReviewedAt', 'PaidAt', 'AdminRemarks', 'CreatedAt', 'UpdatedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'
  ],
  Documents: [
    'DocumentID', 'RiderID', 'BikeID', 'DocumentType', 'DriveFileID', 'File_ID',
    'Drive_View_Link', 'Drive_Download_Link', 'FileName', 'UploadDate', 'ExpiryDate',
    'ReviewStatus', 'Document_Status', 'IsReplaced', 'PreviousDocumentID', 'ReplacedByDocID',
    'ReplacedBy', 'ReplacedAt', 'AdminRemarks', 'ReviewedBy', 'ReviewedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'
  ],
  Drive_Files: [
    'File_ID', 'File_Name', 'Drive_File_ID', 'Drive_View_Link', 'Drive_Download_Link',
    'File_Type', 'Related_Record_ID', 'Related_Rider_ID', 'Related_Bike_ID',
    'Uploaded_By', 'Uploaded_At', 'Document_Status',
    'FILE_NAME', 'FILE_TYPE', 'DRIVE_FILE_ID', 'FILE_URL', 'UPLOAD_DATE',
    'BIKE_NUMBER', 'RIDER_ID', 'OIL_CHANGE_RECORD_ID', 'Upload_Status', 'Upload_Error'
  ],
  Oil_Change: [
    'Request_ID', 'Rider_ID', 'Bike_ID', 'Submitted_Current_KM', 'Last_Approved_Service_KM',
    'KM_Difference', 'Request_Date', 'Request_Time', 'Admin_Status', 'Admin_ID',
    'Admin_Approval_Date', 'Rejection_Reason', 'Mechanic_ID', 'Mechanic_Assigned_Date',
    'Service_Start_Time', 'Actual_Service_KM', 'Service_Completion_Date', 'Oil_Type',
    'Oil_Quantity', 'Service_Remarks', 'Invoice_Drive_File_ID', 'Final_Admin_Status',
    'Final_Admin_ID', 'Final_Approval_Date', 'Final_Rejection_Reason', 'Updated_At',
    'Workflow_Status', 'Rider_Name', 'Registration_Number', 'Mechanic_Name', 'Invoice_Number',
    'Invoice_ID', 'Parts_Total_AED', 'Labour_Charge_AED', 'Additional_Charges_AED',
    'Discount_AED', 'Grand_Total_AED',
    'FILE_NAME', 'FILE_TYPE', 'DRIVE_FILE_ID', 'FILE_URL', 'UPLOAD_DATE',
    'BIKE_NUMBER', 'RIDER_ID', 'OIL_CHANGE_RECORD_ID', 'Attached_Files_JSON', 'Attached_Files_Count'
  ],
  Oil_Change_Parts: [
    'Part_ID', 'Part_Name', 'Part_Code', 'Category', 'Bike_Brand', 'Description',
    'Unit_Price_AED', 'Active_Status', 'Created_By', 'Created_At', 'Updated_By', 'Updated_At',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'
  ],
  Oil_Change_Part_Usage: [
    'Usage_ID', 'Request_ID', 'Invoice_ID', 'Bike_ID', 'Rider_ID', 'Mechanic_ID',
    'Part_ID', 'Part_Name_Snapshot', 'Category_Snapshot', 'Quantity',
    'Unit_Price_Snapshot_AED', 'Line_Total_AED', 'Is_Approved_Item', 'Created_At'
  ],
  Parts_Price_History: [
    'History_ID', 'Part_ID', 'Part_Name', 'Previous_Price_AED', 'New_Price_AED',
    'Reason', 'Changed_By', 'Changed_At'
  ],
  Rider_Part_Requests: [
    'Part_Req_ID', 'Rider_ID', 'Rider_Name', 'Bike_ID', 'Registration_Number',
    'Request_Type', 'Catalogue_Part_ID', 'Proposed_Part_Name', 'Proposed_Category',
    'Problem_Description', 'Photo_File_ID', 'Workflow_Status', 'Admin_ID',
    'Admin_Decision_Date', 'Approved_Part_ID', 'Approved_Official_Price_AED',
    'Rejection_Reason', 'Created_At', 'Updated_At'
  ],
  Repair_Requests: [
    'Repair_Req_ID', 'Rider_ID', 'Rider_Name', 'Bike_ID', 'Registration_Number',
    'Category', 'Issue_Summary', 'Description', 'Photo_File_ID', 'Part_Req_ID',
    'Workflow_Status', 'Admin_ID', 'Admin_Notes', 'Assigned_Mechanic_ID', 'Created_At', 'Updated_At'
  ],
  Other_Part_Requests: [
    'Other_Part_Req_ID', 'Request_ID', 'Mechanic_ID', 'Mechanic_Name', 'Bike_ID',
    'Rider_ID', 'Proposed_Part_Name', 'Category', 'Quantity', 'Proposed_Price_AED',
    'Justification', 'Workflow_Status', 'Admin_ID', 'Approved_Part_ID', 'Approved_Price_AED',
    'Rejection_Reason', 'Admin_Decision_Date', 'Created_At', 'Updated_At'
  ],
  Oil_Change_Invoices: [
    'Invoice_ID', 'Invoice_Number', 'Request_ID', 'Rider_ID', 'Rider_Name', 'Bike_ID',
    'Registration_Number', 'Mechanic_ID', 'Mechanic_Name', 'Service_Date',
    'Actual_Service_KM', 'Parts_Total_AED', 'Labour_Charge_AED', 'Additional_Charges_AED',
    'Discount_AED', 'Grand_Total_AED', 'Parts_Snapshot_JSON', 'Invoice_Status',
    'Drive_File_ID', 'Verified_By', 'Verified_At', 'Remarks', 'Created_At', 'Updated_At',
    'FILE_NAME', 'FILE_TYPE', 'DRIVE_FILE_ID', 'FILE_URL', 'UPLOAD_DATE',
    'BIKE_NUMBER', 'RIDER_ID', 'OIL_CHANGE_RECORD_ID', 'Attached_Files_JSON', 'Attached_Files_Count'
  ],
  Oil_Baseline_KM: [
    'BaselineID', 'BikeID', 'RegistrationNumber', 'OldKM', 'ServiceDate',
    'Notes', 'AddedBy', 'CreatedAt'
  ],
  Requests: [
    'RequestID', 'RiderID', 'RequestType', 'Description', 'RequestDate',
    'Status', 'AdminRemarks', 'UpdatedAt'
  ],
  Notifications: [
    'NotificationID', 'RiderID', 'Title', 'Message', 'NotificationType',
    'IsRead', 'CreatedAt'
  ],
  Chat_Messages: [
    'MessageID', 'ConversationID', 'RiderID', 'SenderType', 'MessageText',
    'AttachmentFileID', 'AttachmentType', 'SentAt', 'IsRead',
    'MessageType', 'Latitude', 'Longitude', 'Address', 'GoogleMapsUrl'
  ],
  Emergency_Alerts: [
    'AlertID', 'RiderID', 'RiderName', 'BikeID', 'RegistrationNumber',
    'AlertType', 'Description', 'MediaFileID', 'MediaType', 'Status',
    'AdminRemarks', 'CreatedAt',
    'Latitude', 'Longitude', 'Accuracy', 'Address', 'LocationTimestamp', 'GoogleMapsUrl', 'HasLocation'
  ],
  Team_Contacts: [
    'ContactID', 'NameEnglish', 'NameArabic', 'DepartmentEnglish', 'DepartmentArabic',
    'WhatsAppNumber', 'PhoneNumber', 'Status', 'DisplayOrder', 'CreatedAt'
  ],
  Mechanics: [
    'MechanicID', 'FullName', 'Mobile', 'Email', 'Workshop',
    'Specialization', 'Role', 'PIN', 'PasswordHash', 'Status',
    'IsActive', 'CreatedBy', 'LastLogin', 'ResetAt', 'CreatedAt', 'UpdatedAt',
    'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'
  ],
  Mechanic_Assignments: [
    'Assignment_ID', 'Request_ID', 'Bike_ID', 'Registration_Number', 'Rider_ID',
    'Mechanic_ID', 'Mechanic_Name', 'Assigned_By', 'Assigned_At', 'Assignment_Status',
    'Updated_At', 'Notes'
  ],
  Mechanic_Attendance: [
    'AttendanceID', 'MechanicID', 'MechanicName', 'Date', 'CheckInTime',
    'CheckOutTime', 'BreakStartTime', 'BreakEndTime', 'DutyHours', 'Status', 'CreatedAt'
  ],
  Mechanic_Jobs: [
    'JobID', 'MechanicID', 'MechanicName', 'BikeID', 'RegistrationNumber',
    'RiderID', 'RiderName', 'IssueSummary', 'AdminInstructions', 'Status',
    'RepairNotes', 'PhotoFileIDs', 'LaborCost', 'PartsCost', 'OilCost',
    'TotalInvoice', 'InvoiceNotes', 'AssignedDate', 'CompletedDate', 'CreatedAt'
  ],
  Mechanic_Overtime: [
    'OvertimeID', 'MechanicID', 'MechanicName', 'Date', 'StartTime',
    'EndTime', 'TotalHours', 'Reason', 'ApprovalStatus', 'ApprovedBy',
    'ApprovedAt', 'AdminRemarks', 'CreatedAt'
  ],
  Projects: ['ProjectID', 'ProjectName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Bike_Brands: ['BrandID', 'BrandName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Bike_Owners: ['OwnerID', 'OwnerName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Work_Locations: ['LocationID', 'LocationName', 'IsActive', 'Is_Deleted', 'Deleted_At', 'Deleted_By', 'Delete_Reason'],
  Settings: ['SettingKey', 'SettingValue', 'Description'],
  Admin_Users: ['AdminID', 'AdminName', 'AdminEmail', 'PasswordHash', 'Role', 'IsActive', 'CreatedAt'],
  Activity_Logs: ['LogID', 'UserType', 'UserID', 'Action', 'Description', 'Timestamp'],
  Bulk_Import_History: ['ImportID', 'TargetModule', 'SourceType', 'DuplicateMode', 'TotalRows', 'ImportedCount', 'UpdatedCount', 'SkippedCount', 'FailedCount', 'ImportedBy', 'CreatedAt'],
  Bulk_Export_History: ['ExportID', 'ModuleName', 'Format', 'RowCount', 'ExportedBy', 'FiltersSummary', 'CreatedAt'],
  Report_History: ['ReportID', 'ReportName', 'Format', 'Preset', 'FromDate', 'ToDate', 'FiltersSummary', 'GeneratedBy', 'CreatedAt']
};

var PROP_KEYS = {
  SPREADSHEET_ID: 'FLEDX_SPREADSHEET_ID',
  ROOT_FOLDER_ID: 'FLEDX_ROOT_FOLDER_ID',
  RIDER_PROFILE_FOLDER_ID: 'FLEDX_RIDER_PROFILE_PHOTOS_FOLDER_ID',
  BIKE_PHOTOS_FOLDER_ID: 'FLEDX_BIKE_PHOTOS_FOLDER_ID',
  INSPECTION_FOLDER_ID: 'FLEDX_INSPECTION_PHOTOS_FOLDER_ID',
  RECEIVING_FOLDER_ID: 'FLEDX_RECEIVING_PHOTOS_FOLDER_ID',
  HANDOVER_FOLDER_ID: 'FLEDX_HANDOVER_PHOTOS_FOLDER_ID',
  DOCS_FOLDER_ID: 'FLEDX_RIDER_DOCS_FOLDER_ID',
  MULKIYA_FOLDER_ID: 'FLEDX_MULKIYA_FOLDER_ID',
  CHAT_FOLDER_ID: 'FLEDX_CHAT_FOLDER_ID',
  INVOICES_FOLDER_ID: 'FLEDX_OIL_INVOICES_FOLDER_ID',
  OIL_CHANGE_INVOICES_FOLDER_ID: 'FLEDX_OIL_CHANGE_INVOICES_FOLDER_ID',
  PARTS_REQUEST_PHOTOS_FOLDER_ID: 'FLEDX_PARTS_REQUEST_PHOTOS_FOLDER_ID',
  REPAIR_REQUEST_PHOTOS_FOLDER_ID: 'FLEDX_REPAIR_REQUEST_PHOTOS_FOLDER_ID',
  EMERGENCY_ALERTS_FOLDER_ID: 'FLEDX_EMERGENCY_ALERTS_FOLDER_ID',
  SESSION_SECRET: 'FLEDX_SESSION_SECRET'
};

var MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
var ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf'
];

var DEFAULT_CENTRAL_SPREADSHEET_ID = '1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ';

function getProp_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function setProp_(key, val) {
  PropertiesService.getScriptProperties().setProperty(key, val);
}

function getSpreadsheet_() {
  var id = getProp_(PROP_KEYS.SPREADSHEET_ID) || DEFAULT_CENTRAL_SPREADSHEET_ID;
  if (!id || id === '1MvA0FjqNdNYCQQnduEBrrdiIxMdIhm-Ohk-dBhoBgy4') {
    id = DEFAULT_CENTRAL_SPREADSHEET_ID;
    setProp_(PROP_KEYS.SPREADSHEET_ID, id);
  }
  if (!getProp_(PROP_KEYS.SPREADSHEET_ID)) {
    setProp_(PROP_KEYS.SPREADSHEET_ID, id);
  }
  return SpreadsheetApp.openById(id);
}

function jsonOk_(message, data) {
  return ContentService
    .createTextOutput(JSON.stringify({
      success: true,
      message: message || 'Operation successful',
      data: data === undefined ? null : data
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonErr_(message, data) {
  return ContentService
    .createTextOutput(JSON.stringify({
      success: false,
      message: message || 'Operation failed',
      data: data === undefined ? null : data
    }))
    .setMimeType(ContentService.MimeType.JSON);
}
