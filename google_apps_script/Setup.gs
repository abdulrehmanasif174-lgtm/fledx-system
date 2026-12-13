/**
 * FLEDX DELIVERY SERVICE — Idempotent System Setup Script
 * Run setupFledxSystem() once from the Apps Script Editor to provision all 27 Sheets tabs & private Drive folders.
 */

function setupFledxSystem() {
  var props = PropertiesService.getScriptProperties();

  // 1. Open the ONE central FLEDX Spreadsheet (never create a duplicate)
  var ssId = props.getProperty(PROP_KEYS.SPREADSHEET_ID) || DEFAULT_CENTRAL_SPREADSHEET_ID;
  if (!ssId || ssId === '1MvA0FjqNdNYCQQnduEBrrdiIxMdIhm-Ohk-dBhoBgy4') {
    ssId = DEFAULT_CENTRAL_SPREADSHEET_ID;
  }
  props.setProperty(PROP_KEYS.SPREADSHEET_ID, ssId);
  var ss = SpreadsheetApp.openById(ssId);

  // 2. Inspect existing tabs & Row-1 headers; create ONLY missing tabs and append ONLY missing columns safely
  var sheetNames = Object.keys(FLEDX_HEADERS);
  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var headers = FLEDX_HEADERS[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow === 0 || lastCol === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#102139')
        .setFontColor('#FFFFFF');
      sheet.setFrozenRows(1);
    } else {
      var existingRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
      var existingTrimmed = existingRow.map(function (h) { return String(h || '').trim(); });
      var nonEmptyCount = existingTrimmed.filter(function (h) { return h.length > 0; }).length;
      if (nonEmptyCount === 0) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length)
          .setFontWeight('bold')
          .setBackground('#102139')
          .setFontColor('#FFFFFF');
        sheet.setFrozenRows(1);
      } else {
        var existingSet = {};
        for (var eIdx = 0; eIdx < existingTrimmed.length; eIdx++) {
          if (existingTrimmed[eIdx]) existingSet[existingTrimmed[eIdx]] = true;
        }
        var missingCols = [];
        for (var hIdx = 0; hIdx < headers.length; hIdx++) {
          if (!existingSet[headers[hIdx]]) {
            missingCols.push(headers[hIdx]);
          }
        }
        if (missingCols.length > 0) {
          var startCol = existingTrimmed.length + 1;
          while (startCol > 1 && !existingTrimmed[startCol - 2]) {
            startCol--;
          }
          sheet.getRange(1, startCol, 1, missingCols.length).setValues([missingCols]);
          sheet.getRange(1, startCol, 1, missingCols.length)
            .setFontWeight('bold')
            .setBackground('#102139')
            .setFontColor('#FFFFFF');
        }
      }
    }
  }

  // Remove default empty Sheet1 if other tabs exist
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }

  // 3. Create private Google Drive FLEDX folder hierarchy
  var rootFolder = ensureFolder_(props, PROP_KEYS.ROOT_FOLDER_ID, 'FLEDX', null);
  var profileFolder = ensureFolder_(props, PROP_KEYS.RIDER_PROFILE_FOLDER_ID, 'Rider_Profile_Photos', rootFolder);
  var bikePhotosFolder = ensureFolder_(props, PROP_KEYS.BIKE_PHOTOS_FOLDER_ID, 'Bike_Photos', rootFolder);
  var mulkiyaFolder = ensureFolder_(props, PROP_KEYS.MULKIYA_FOLDER_ID, 'Mulkiya_Documents', rootFolder);
  var inspectionFolder = ensureFolder_(props, PROP_KEYS.INSPECTION_FOLDER_ID, 'Inspection_Photos', rootFolder);
  var receivingFolder = ensureFolder_(props, PROP_KEYS.RECEIVING_FOLDER_ID, 'Receiving_Photos', rootFolder);
  var handoverFolder = ensureFolder_(props, PROP_KEYS.HANDOVER_FOLDER_ID, 'Handover_Photos', rootFolder);
  var docsFolder = ensureFolder_(props, PROP_KEYS.DOCS_FOLDER_ID, 'Other_Documents', rootFolder);
  var chatFolder = ensureFolder_(props, PROP_KEYS.CHAT_FOLDER_ID, 'Chat_Attachments', rootFolder);
  var invoicesFolder = ensureFolder_(props, PROP_KEYS.INVOICES_FOLDER_ID, 'Oil_Invoices', rootFolder);
  var oilChangeInvoicesFolder = ensureFolder_(props, PROP_KEYS.OIL_CHANGE_INVOICES_FOLDER_ID, 'Oil_Change_Invoices', rootFolder);
  var partsPhotosFolder = ensureFolder_(props, PROP_KEYS.PARTS_REQUEST_PHOTOS_FOLDER_ID, 'Parts_Request_Photos', rootFolder);
  var repairPhotosFolder = ensureFolder_(props, PROP_KEYS.REPAIR_REQUEST_PHOTOS_FOLDER_ID, 'Repair_Request_Photos', rootFolder);
  var emergencyFolder = ensureFolder_(props, PROP_KEYS.EMERGENCY_ALERTS_FOLDER_ID, 'Emergency_Alerts', rootFolder);

  // Ensure session secret exists
  if (!props.getProperty(PROP_KEYS.SESSION_SECRET)) {
    props.setProperty(PROP_KEYS.SESSION_SECRET, Utilities.getUuid() + '-' + Utilities.getUuid());
  }

  // 4. Seed default lookup tables if empty (exact canonical options)
  seedLookupIfEmpty_(ss, FLEDX_SHEETS.PROJECTS, 'PRJ-', [
    'NOON FOOD', 'KEETA', 'CAREEM', 'AMAZON', 'CAREFOUR', 'TALABAT', 'NOON MINUTES', 'LULU'
  ]);
  seedLookupIfEmpty_(ss, FLEDX_SHEETS.BIKE_BRANDS, 'BRD-', [
    'Honda 150', 'Honda 160', 'Saniya', 'Pulsar', 'Hunak'
  ]);
  seedLookupIfEmpty_(ss, FLEDX_SHEETS.BIKE_OWNERS, 'OWN-', [
    'FLEDX Delivery Service', 'Easy Lease', 'Noon Food Contractor', 'Star Care', 'Other'
  ]);
  seedLookupIfEmpty_(ss, FLEDX_SHEETS.WORK_LOCATIONS, 'LOC-', [
    'HALA CARS', 'ABU DHABI', 'MADINA ZAYED', 'DUBAI', 'AL AIN', 'SHARJAH', 'AJMAN'
  ]);

  // 5. Seed default Settings if empty
  var settingsSheet = ss.getSheetByName(FLEDX_SHEETS.SETTINGS);
  if (settingsSheet.getLastRow() <= 1) {
    var activeEmail = Session.getActiveUser().getEmail() || 'admin@fledx.ae';
    var defaultSettings = [
      ['COMPANY_NAME', 'FLEDX Delivery Service', 'Official company name for invoices and branding'],
      ['ALLOW_DUPLICATE_OIL_REQUESTS', 'FALSE', 'Allow multiple simultaneous active oil change requests per bike (TRUE/FALSE)'],
      ['CURRENCY', 'AED', 'Default currency code'],
      ['ADMIN_EMAIL', activeEmail, 'Primary system administrator email'],
      ['TIMEZONE', 'Asia/Dubai', 'Company operational timezone'],
      ['POLLING_INTERVAL_SECONDS', '30', 'Active-screen polling interval in seconds (default 30)']
    ];
    settingsSheet.getRange(2, 1, defaultSettings.length, 3).setValues(defaultSettings);
  }

  // 6. Seed default Super Admin if Admin_Users is empty
  var adminSheet = ss.getSheetByName(FLEDX_SHEETS.ADMIN_USERS);
  if (adminSheet.getLastRow() <= 1) {
    var now = nowDubai_();
    var adminEmail = (Session.getActiveUser().getEmail() || 'admin@fledx.ae').toLowerCase();
    adminSheet.appendRow([
      'ADM-001',
      'FLEDX Super Admin',
      adminEmail,
      hashSecret_('FledxAdmin@2026'),
      'SUPER_ADMIN',
      'TRUE',
      now
    ]);
    if (adminEmail !== 'admin@fledx.ae') {
      adminSheet.appendRow([
        'ADM-002',
        'FLEDX Sync Bridge Admin',
        'admin@fledx.ae',
        hashSecret_('FledxAdmin@2026'),
        'SUPER_ADMIN',
        'TRUE',
        now
      ]);
    }
  }

  // 7. Seed clearly marked DEMO/TEST records only if Riders and Bikes are completely empty
  var ridersSheet = ss.getSheetByName(FLEDX_SHEETS.RIDERS);
  var bikesSheet = ss.getSheetByName(FLEDX_SHEETS.BIKES);
  if (ridersSheet.getLastRow() <= 1 && bikesSheet.getLastRow() <= 1) {
    var ts = nowDubai_();
    ridersSheet.appendRow([
      'FLD-1001', '[DEMO] Ahmed Khan', '+971500001001', 'ahmed@fledx.ae', 'NOON FOOD', 'Honda 150',
      'FLEDX Delivery Service', 'ABU DHABI', '', hashSecret_('1234'), 'APPROVED',
      ts, 'ADM-001', ts, '', '', ts, ts
    ]);
    bikesSheet.appendRow([
      'BIKE-1001', 'Honda 150', '[DEMO] CG150', 'AD 12345', 'CHS-DEMO-1001',
      'ENG-DEMO-1001', 20000, 'ASSIGNED', 'FLEDX Delivery Service', 'ABU DHABI', '',
      '', '', ts, ts
    ]);
    ss.getSheetByName(FLEDX_SHEETS.LIVE_ASSIGNED_BIKES).appendRow([
      'ASN-DEMO-1001', 'FLD-1001', '[DEMO] Ahmed Khan', 'BIKE-1001', 'Honda 150',
      'AD 12345', 'ABU DHABI', ts, 'ACTIVE', ts
    ]);
    ss.getSheetByName(FLEDX_SHEETS.HANDOVER).appendRow([
      'HND-DEMO-1001', 'FLD-1001', '[DEMO] Ahmed Khan', 'BIKE-1001', 'AD 12345',
      'Honda 150', 'FLEDX Delivery Service', 'NOON FOOD', 'ABU DHABI', 'Yes', 'Yes', '',
      ts.split(' ')[0], '09:00', 'admin@fledx.ae', '[DEMO TEST DATA] Initial demo handover', ts
    ]);
    ss.getSheetByName(FLEDX_SHEETS.OIL_BASELINE_KM).appendRow([
      'BASE-DEMO-1001', 'BIKE-1001', 'AD 12345', 20000,
      ts.split(' ')[0], '[DEMO] Initial baseline odometer reading', 'admin@fledx.ae', ts
    ]);
  }

  // 8. Seed initial official Oil_Change_Parts catalogue if empty
  var partsSheet = ss.getSheetByName(FLEDX_SHEETS.OIL_CHANGE_PARTS);
  if (partsSheet && partsSheet.getLastRow() <= 1) {
    var ptsTs = nowDubai_();
    var initParts = [
      ['PRT-1001', 'Engine Oil 10W-40 Full Synthetic (1L)', 'OIL-10W40-1L', 'Engine Oil', 'Official FLEDX approved 10W-40 synthetic motorcycle oil.', 35],
      ['PRT-1002', 'Engine Oil Filter', 'FLT-ENG-01', 'Filters', 'Standard OEM oil filter cartridge for delivery bikes.', 18],
      ['PRT-1003', 'Air Filter Element', 'FLT-AIR-02', 'Filters', 'High-dust UAE delivery air filter assembly.', 25],
      ['PRT-1004', 'Spark Plug Standard', 'IGN-SPK-01', 'Ignition', 'Standard motorcycle spark plug.', 20],
      ['PRT-1005', 'Front Brake Pads Set', 'BRK-FRT-01', 'Brakes', 'Front disc brake pad pair.', 45],
      ['PRT-1006', 'Rear Brake Shoes / Pads', 'BRK-RR-02', 'Brakes', 'Rear brake lining/pad set.', 40],
      ['PRT-1007', 'Chain & Sprocket Kit', 'DRV-CHN-01', 'Drivetrain', 'Complete heavy-duty chain and sprocket set.', 110]
    ];
    for (var pIdx = 0; pIdx < initParts.length; pIdx++) {
      var pt = initParts[pIdx];
      partsSheet.appendRow([pt[0], pt[1], pt[2], pt[3], pt[4], pt[5], 'ACTIVE', 'admin@fledx.ae', ptsTs, 'admin@fledx.ae', ptsTs]);
      ss.getSheetByName(FLEDX_SHEETS.PARTS_PRICE_HISTORY).appendRow([
        'PPH-INIT-' + (1001 + pIdx), pt[0], pt[1], 0, pt[5], 'Initial official catalogue price', 'admin@fledx.ae', ptsTs
      ]);
    }
  }

  populateDashboardSheet_(ss);
  applyApprovalDropdowns_(ss);
  formatAllFledxSheets_(ss);
  ensureDailyMulkiyaTrigger_();

  Logger.log('FLEDX Setup Complete!');
  Logger.log('Spreadsheet URL: ' + ss.getUrl());
  Logger.log('Root Drive Folder URL: ' + rootFolder.getUrl());
  Logger.log('Oil Change Invoices Folder ID: ' + oilChangeInvoicesFolder.getId());
  Logger.log('Parts Request Photos Folder ID: ' + partsPhotosFolder.getId());
  Logger.log('Repair Request Photos Folder ID: ' + repairPhotosFolder.getId());
  Logger.log('Emergency Alerts Folder ID: ' + emergencyFolder.getId());

  return {
    spreadsheetUrl: ss.getUrl(),
    rootFolderUrl: rootFolder.getUrl()
  };
}

function ensureFolder_(props, propKey, folderName, parentFolder) {
  var existingId = props.getProperty(propKey);
  if (existingId) {
    try {
      var f = DriveApp.getFolderById(existingId);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  var folder = parentFolder ? parentFolder.createFolder(folderName) : DriveApp.createFolder(folderName);
  folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  props.setProperty(propKey, folder.getId());
  return folder;
}

function seedLookupIfEmpty_(ss, sheetName, prefix, items) {
  var sheet = ss.getSheetByName(sheetName);
  if (sheet.getLastRow() > 1) return;
  var rows = [];
  for (var i = 0; i < items.length; i++) {
    var num = ('00' + (i + 1)).slice(-3);
    rows.push([prefix + num, items[i], 'TRUE']);
  }
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
}

function applyApprovalDropdowns_(ss) {
  var rules = [
    { sheetName: FLEDX_SHEETS.RIDERS, column: 'Status', values: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] },
    { sheetName: FLEDX_SHEETS.MECHANICS, column: 'Status', values: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'INACTIVE'] },
    { sheetName: FLEDX_SHEETS.MECHANICS, column: 'Role', values: ['OIL_CHANGE_MECHANIC', 'WORKSHOP_MECHANIC'] },
    { sheetName: FLEDX_SHEETS.MECHANICS, column: 'IsActive', values: ['TRUE', 'FALSE'] },
    {
      sheetName: FLEDX_SHEETS.MECHANIC_ASSIGNMENTS,
      column: 'Assignment_Status',
      values: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'COMPLETED', 'RETURNED', 'REASSIGNED']
    },
    {
      sheetName: FLEDX_SHEETS.OIL_CHANGE,
      column: 'Workflow_Status',
      values: [
        'PENDING_ADMIN_APPROVAL',
        'REJECTED',
        'APPROVED_WAITING_MECHANIC',
        'MECHANIC_ACCEPTED',
        'SERVICE_IN_PROGRESS',
        'COMPLETED_PENDING_ADMIN_VERIFICATION',
        'COMPLETED',
        'RETURNED_FOR_CORRECTION'
      ]
    },
    { sheetName: FLEDX_SHEETS.OIL_CHANGE, column: 'Admin_Status', values: ['PENDING', 'APPROVED', 'REJECTED'] },
    { sheetName: FLEDX_SHEETS.OIL_CHANGE, column: 'Final_Admin_Status', values: ['PENDING', 'APPROVED', 'REJECTED'] },
    { sheetName: FLEDX_SHEETS.DOCUMENTS, column: 'ReviewStatus', values: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'] },
    { sheetName: FLEDX_SHEETS.REQUESTS, column: 'Status', values: ['PENDING', 'IN_PROGRESS', 'APPROVED', 'REJECTED', 'COMPLETED'] },
    { sheetName: FLEDX_SHEETS.PENALTY_RECORDS, column: 'ApprovalStatus', values: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISPUTED'] },
    { sheetName: FLEDX_SHEETS.PENALTY_RECORDS, column: 'PaymentStatus', values: ['N/A', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'] },
    { sheetName: FLEDX_SHEETS.MECHANIC_OVERTIME, column: 'ApprovalStatus', values: ['PENDING', 'APPROVED', 'REJECTED'] },
    { sheetName: FLEDX_SHEETS.EMERGENCY_ALERTS, column: 'Status', values: ['OPEN', 'IN_PROGRESS', 'RESOLVED'] },
    { sheetName: FLEDX_SHEETS.TEAM_CONTACTS, column: 'Status', values: ['ACTIVE', 'INACTIVE'] },
    { sheetName: FLEDX_SHEETS.OIL_CHANGE_PARTS, column: 'Active_Status', values: ['ACTIVE', 'INACTIVE'] },
    { sheetName: FLEDX_SHEETS.RIDER_PART_REQUESTS, column: 'Workflow_Status', values: ['PENDING_ADMIN_APPROVAL', 'APPROVED', 'REJECTED'] },
    { sheetName: FLEDX_SHEETS.REPAIR_REQUESTS, column: 'Workflow_Status', values: ['PENDING_ADMIN_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'] },
    { sheetName: FLEDX_SHEETS.OTHER_PART_REQUESTS, column: 'Workflow_Status', values: ['PENDING_ADMIN_APPROVAL', 'APPROVED', 'REJECTED'] },
    { sheetName: FLEDX_SHEETS.OIL_CHANGE_INVOICES, column: 'Invoice_Status', values: ['PENDING_ADMIN_VERIFICATION', 'APPROVED', 'RETURNED_FOR_CORRECTION'] }
  ];

  for (var i = 0; i < rules.length; i++) {
    var ruleDef = rules[i];
    var sheet = ss.getSheetByName(ruleDef.sheetName);
    if (!sheet) continue;
    var headers = FLEDX_HEADERS[ruleDef.sheetName] || [];
    var colIdx = headers.indexOf(ruleDef.column);
    if (colIdx === -1) continue;
    try {
      var validation = SpreadsheetApp.newDataValidation()
        .requireValueInList(ruleDef.values, true)
        .setAllowInvalid(true)
        .build();
      var maxRows = Math.max(sheet.getMaxRows(), 500);
      sheet.getRange(2, colIdx + 1, maxRows - 1, 1).setDataValidation(validation);
    } catch (e) {}
  }
}

function populateDashboardSheet_(ss) {
  var sheet = ss.getSheetByName(FLEDX_SHEETS.DASHBOARD);
  if (!sheet) sheet = ss.insertSheet(FLEDX_SHEETS.DASHBOARD, 0);
  // Preserve existing Dashboard rows & formatting if already populated
  if (sheet.getLastRow() > 1) return;
  var ts = nowDubai_();
  var rows = [
    FLEDX_HEADERS.Dashboard,
    ['Riders', 'Total Riders', '=MAX(0, COUNTA(Riders!A2:A))', 'ACTIVE', ts],
    ['Riders', 'Active (Approved) Riders', '=COUNTIF(Riders!K2:K, "APPROVED")', 'APPROVED', ts],
    ['Riders', 'Pending Rider Approvals', '=COUNTIF(Riders!K2:K, "PENDING")', 'PENDING', ts],
    ['Bikes', 'Total Bikes', '=MAX(0, COUNTA(Bikes!A2:A))', 'ACTIVE', ts],
    ['Bikes', 'Available Bikes', '=COUNTIF(Bikes!H2:H, "AVAILABLE")', 'AVAILABLE', ts],
    ['Bikes', 'Assigned Bikes', '=COUNTIF(Bikes!H2:H, "ASSIGNED")', 'ASSIGNED', ts],
    ['Bikes', 'Parking Bikes', '=COUNTIF(Bikes!H2:H, "PARKING")', 'PARKING', ts],
    ['Bikes', 'Maintenance Bikes', '=COUNTIF(Bikes!H2:H, "MAINTENANCE")', 'MAINTENANCE', ts],
    ['Mulkiya', 'Valid Mulkiya (>30d)', '=COUNTIF(Bikes!O2:O, "VALID")', 'VALID', ts],
    ['Mulkiya', 'Expiring Soon Mulkiya (<=30d)', '=COUNTIF(Bikes!O2:O, "EXPIRING_SOON")+COUNTIF(Bikes!O2:O, "URGENT")', 'EXPIRING_SOON', ts],
    ['Mulkiya', 'Urgent Mulkiya (<=7d)', '=COUNTIF(Bikes!O2:O, "URGENT")', 'URGENT', ts],
    ['Mulkiya', 'Expired Mulkiya', '=COUNTIF(Bikes!O2:O, "EXPIRED")', 'EXPIRED', ts],
    ['Workflows', 'Pending Oil Change Requests', '=COUNTIF(Oil_Change!AA2:AA, "PENDING_ADMIN_APPROVAL")+COUNTIF(Oil_Change!AA2:AA, "COMPLETED_PENDING_ADMIN_VERIFICATION")', 'PENDING_ADMIN_APPROVAL', ts],
    ['Workflows', 'Pending Parts Approval', '=COUNTIF(Rider_Part_Requests!L2:L, "PENDING_ADMIN_APPROVAL")', 'PENDING_ADMIN_APPROVAL', ts],
    ['Workflows', 'Pending Repair Requests', '=COUNTIF(Repair_Requests!K2:K, "PENDING_ADMIN_APPROVAL")', 'PENDING_ADMIN_APPROVAL', ts]
  ];
  sheet.getRange(1, 1, rows.length, 5).setValues(rows);
}

function formatAllFledxSheets_(ss) {
  var sheets = ss.getSheets();
  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s];
    var name = sheet.getName();
    var lastCol = Math.max(sheet.getLastColumn(), (FLEDX_HEADERS[name] || []).length, 1);
    var lastRow = Math.max(sheet.getLastRow(), 1);
    var headerRange = sheet.getRange(1, 1, 1, lastCol);
    headerRange
      .setFontFamily('Inter')
      .setFontSize(10)
      .setFontWeight('bold')
      .setBackground('#102139')
      .setFontColor('#FFFFFF')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 34);
    sheet.setFrozenRows(1);

    if (lastRow > 1) {
      var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
      dataRange
        .setFontFamily('Inter')
        .setFontSize(10)
        .setVerticalAlignment('middle');
    }

    // Add alternating row banding only if none exists (preserve existing sheet formatting)
    try {
      var bandings = sheet.getBandings();
      if (!bandings || bandings.length === 0) {
        sheet.getRange(1, 1, Math.max(lastRow, 2), lastCol)
          .applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false);
      }
    } catch (e) {}

    // Filter on data tables
    try {
      if (name !== FLEDX_SHEETS.DASHBOARD && !sheet.getFilter() && lastRow >= 1) {
        sheet.getRange(1, 1, Math.max(lastRow, 1), lastCol).createFilter();
      }
    } catch (e) {}

    // AED currency formatting & Date formatting by header name
    var headers = FLEDX_HEADERS[name] || [];
    if (lastRow > 1 && headers.length > 0) {
      for (var c = 0; c < headers.length; c++) {
        var h = String(headers[c]);
        if (h.indexOf('AED') !== -1 || h === 'PenaltyAmount' || h === 'ProposedAmount' || h === 'FinalAmount' || h === 'PaidAmount' || h === 'OutstandingBalance' || h === 'TotalInvoice' || h === 'LaborCost' || h === 'PartsCost' || h === 'OilCost') {
          sheet.getRange(2, c + 1, lastRow - 1, 1).setNumberFormat('#,##0.00 "AED"');
        } else if (h === 'MulkiyaExpiry' || h === 'Mulkiya_Expiry_Date' || h === 'ExpiryDate' || h === 'ServiceDate' || h === 'Service_Completion_Date' || h === 'PenaltyDate') {
          sheet.getRange(2, c + 1, lastRow - 1, 1).setNumberFormat('yyyy-mm-dd');
        }
      }
    }

    // Conditional status coloring across status columns
    try {
      var rules = [];
      var targetRange = sheet.getRange(2, 1, Math.max(lastRow - 1, 100), lastCol);
      var greenTerms = ['APPROVED', 'ACTIVE', 'VALID', 'COMPLETED', 'RESOLVED', 'PAID'];
      var yellowTerms = ['PENDING', 'PENDING_ADMIN_APPROVAL', 'PENDING ADMIN APPROVAL', 'EXPIRING_SOON', 'APPROVED_WAITING_MECHANIC', 'MECHANIC_ACCEPTED', 'IN_PROGRESS', 'SERVICE_IN_PROGRESS', 'COMPLETED_PENDING_ADMIN_VERIFICATION', 'PARTIALLY_PAID'];
      var orangeTerms = ['URGENT', 'RETURNED_FOR_CORRECTION', 'MAINTENANCE', 'OPEN', 'UNPAID', 'DISPUTED'];
      var redTerms = ['EXPIRED', 'REJECTED', 'SUSPENDED'];
      var greyTerms = ['NOT_UPLOADED', 'REPLACED', 'INACTIVE', 'CANCELLED', 'N/A'];

      var addEqRules = function (terms, bg, fg) {
        for (var t = 0; t < terms.length; t++) {
          rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(terms[t]).setBackground(bg).setFontColor(fg).setBold(true).setRanges([targetRange]).build());
        }
      };
      addEqRules(greenTerms, '#ECFDF5', '#047857');
      addEqRules(yellowTerms, '#FFFBEB', '#B45309');
      addEqRules(orangeTerms, '#FFF7ED', '#C2410C');
      addEqRules(redTerms, '#FEF2F2', '#B91C1C');
      addEqRules(greyTerms, '#F1F5F9', '#475569');
      sheet.setConditionalFormatRules(rules);
    } catch (e) {}

    try {
      sheet.autoResizeColumns(1, Math.min(lastCol, 24));
    } catch (e) {}
  }
}

function ensureDailyMulkiyaTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'checkMulkiyaExpiryDaily_') {
      return;
    }
  }
  ScriptApp.newTrigger('checkMulkiyaExpiryDaily_')
    .timeBased()
    .atHour(6)
    .everyDays(1)
    .create();
}

