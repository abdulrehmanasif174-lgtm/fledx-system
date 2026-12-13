/**
 * FLEDX DELIVERY SERVICE — Mechanic & Team Contacts Apps Script Module
 * Saves and queries all data in the single Central Google Spreadsheet with dedicated tabs:
 * - Mechanics
 * - Mechanic_Attendance
 * - Mechanic_Jobs
 * - Mechanic_Overtime
 * - Team_Contacts
 * - Emergency_Alerts
 */

function handleRegisterMechanic_(payload) {
  return withLock_(function () {
    var mechanicId = String(payload.MechanicID || '').trim().toUpperCase();
    var fullName = String(payload.FullName || '').trim();
    var mobile = String(payload.Mobile || '').trim();
    var pin = String(payload.PIN || '').trim();

    if (!mechanicId || !fullName || !mobile || !pin) {
      return jsonErr_('Mechanic ID, Full Name, Mobile, and PIN are required.');
    }
    if (findMechanicById_(mechanicId)) {
      return jsonErr_('Mechanic ID "' + mechanicId + '" is already registered.');
    }

    var ts = nowDubai_();
    appendRowObj_(FLEDX_SHEETS.MECHANICS, {
      MechanicID: mechanicId,
      FullName: fullName,
      Mobile: mobile,
      Email: String(payload.Email || '').trim(),
      Workshop: String(payload.Workshop || 'Main Workshop').trim(),
      Specialization: String(payload.Specialization || 'General Repair').trim(),
      Role: 'WORKSHOP_MECHANIC',
      PIN: '',
      PasswordHash: hashSecret_(pin),
      Status: 'PENDING',
      IsActive: 'FALSE',
      CreatedBy: 'SELF_REGISTER',
      LastLogin: '',
      ResetAt: '',
      CreatedAt: ts,
      UpdatedAt: ts
    });
    logActivity_('MECHANIC', mechanicId, 'REGISTER', 'Workshop mechanic registered (pending Admin approval): ' + fullName);
    return jsonOk_('Mechanic registered! Wait for Admin approval.', { MechanicID: mechanicId, Status: 'PENDING' });
  });
}

function handleLoginMechanic_(payload) {
  var mechanicId = String(payload.MechanicID || '').trim().toUpperCase();
  var pin = String(payload.PIN || '').trim();
  if (!mechanicId || !pin) return jsonErr_('Mechanic ID and PIN are required.');

  var mech = findMechanicById_(mechanicId);
  var validPass = mech && (verifySecret_(pin, mech.PasswordHash) || (mech.PIN && String(mech.PIN) === pin));
  if (!validPass) {
    return jsonErr_('Invalid Mechanic ID or PIN.');
  }
  var st = String(mech.Status || '').toUpperCase();
  if (st !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
    return jsonErr_('Mechanic account is not approved or active.');
  }

  updateRowObj_(FLEDX_SHEETS.MECHANICS, mech._rowIndex, { LastLogin: nowDubai_() });
  var session = createSession_('MECHANIC', String(mech.MechanicID).toUpperCase(), { fullName: mech.FullName });
  return jsonOk_('Mechanic login successful.', {
    token: session.token,
    expiresAt: session.expiresAt,
    mechanic: sanitizeMechanic_(mech)
  });
}

function handleLoginOilChangeMechanic_(payload) {
  var mechanicId = String(payload.MechanicID || '').trim().toUpperCase();
  var password = String(payload.Password || '');
  if (!mechanicId || !password) return jsonErr_('Mechanic ID and Password are required.');

  var mech = findMechanicById_(mechanicId);
  if (!mech || !verifySecret_(password, mech.PasswordHash)) {
    return jsonErr_('Invalid Mechanic ID or Password.');
  }
  if (String(mech.Role || '').toUpperCase() !== 'OIL_CHANGE_MECHANIC') {
    return jsonErr_('FORBIDDEN: This account is not an Oil Change Mechanic account.');
  }
  var st = String(mech.Status || '').toUpperCase();
  if (st !== 'APPROVED' || String(mech.IsActive || 'TRUE').toUpperCase() === 'FALSE') {
    return jsonErr_('Account is deactivated or inactive. Contact FLEDX Admin.');
  }
  updateRowObj_(FLEDX_SHEETS.MECHANICS, mech._rowIndex, { LastLogin: nowDubai_() });
  var session = createSession_('OIL_MECHANIC', String(mech.MechanicID).toUpperCase(), { fullName: mech.FullName });
  logActivity_('OIL_MECHANIC', mechanicId, 'OIL_MECHANIC_LOGIN', 'Oil Change Mechanic logged in.');
  return jsonOk_('Oil Change Mechanic login successful.', {
    token: session.token,
    expiresAt: session.expiresAt,
    mechanic: sanitizeMechanic_(mech)
  });
}

function handleValidateOilMechanicSession_(payload) {
  var ctx = requireOilMechanicSession_(payload);
  return jsonOk_('Session valid.', { mechanic: ctx.mechanic });
}

function handleLogoutOilMechanic_(payload) {
  if (payload && payload.token) revokeSession_(payload.token);
  return jsonOk_('Logged out successfully.', null);
}

function handleGetOilMechanicDashboard_(payload) {
  var ctx = requireOilMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  var assignedJobs = getAllRows_(FLEDX_SHEETS.OIL_CHANGE)
    .filter(function (o) {
      return String(o.Mechanic_ID || '').trim().toUpperCase() === mechId;
    })
    .map(function (o) {
      return sanitizeOilChangeForMechanic_(enrichOilChangeRow_(o));
    })
    .reverse();

  var unreadNotifications = getAllRows_(FLEDX_SHEETS.NOTIFICATIONS)
    .filter(function (n) {
      return String(n.RiderID || '').toUpperCase() === mechId && String(n.IsRead || '').toUpperCase() !== 'TRUE';
    })
    .reverse();

  return jsonOk_('Oil Change Mechanic dashboard loaded.', {
    mechanic: ctx.mechanic,
    jobs: assignedJobs,
    counts: {
      newAssigned: assignedJobs.filter(function (j) { return j.Workflow_Status === 'APPROVED_WAITING_MECHANIC'; }).length,
      accepted: assignedJobs.filter(function (j) { return j.Workflow_Status === 'MECHANIC_ACCEPTED'; }).length,
      inProgress: assignedJobs.filter(function (j) { return j.Workflow_Status === 'SERVICE_IN_PROGRESS'; }).length,
      returned: assignedJobs.filter(function (j) { return j.Workflow_Status === 'RETURNED_FOR_CORRECTION'; }).length,
      completed: assignedJobs.filter(function (j) {
        return j.Workflow_Status === 'COMPLETED_PENDING_ADMIN_VERIFICATION' || j.Workflow_Status === 'COMPLETED';
      }).length
    },
    unreadNotifications: unreadNotifications.length,
    latestNotification: unreadNotifications[0] || null
  });
}

function handleGetMechanicDashboard_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var mechId = ctx.mechanic.MechanicID;
  var jobsSheet = ss.getSheetByName('Mechanic_Jobs');

  var jobs = jobsSheet ? jobsSheet.getDataRange().getValues() : [];
  var myJobs = [];
  for (var i = 1; i < jobs.length; i++) {
    if (String(jobs[i][1]).toUpperCase() === mechId) {
      myJobs.push({ Status: jobs[i][9] });
    }
  }

  return jsonOk_('Dashboard loaded.', {
    totalJobs: myJobs.length,
    assigned: myJobs.filter(function(j) { return j.Status === 'ASSIGNED'; }).length,
    inProgress: myJobs.filter(function(j) { return j.Status === 'IN_PROGRESS'; }).length,
    completed: myJobs.filter(function(j) { return j.Status === 'COMPLETED'; }).length
  });
}

function handleGetMechanicJobs_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Jobs') || ss.insertSheet('Mechanic_Jobs');
  var data = sheet.getDataRange().getValues();
  var mechId = ctx.mechanic.MechanicID;
  var jobs = [];

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]).toUpperCase() === mechId) {
      jobs.push({
        JobID: data[i][0],
        MechanicID: data[i][1],
        MechanicName: data[i][2],
        BikeID: data[i][3],
        RegistrationNumber: data[i][4],
        RiderID: data[i][5],
        RiderName: data[i][6],
        IssueSummary: data[i][7],
        AdminInstructions: data[i][8],
        Status: data[i][9],
        RepairNotes: data[i][10],
        PhotoFileIDs: data[i][11],
        LaborCost: data[i][12],
        PartsCost: data[i][13],
        OilCost: data[i][14],
        TotalInvoice: data[i][15],
        InvoiceNotes: data[i][16],
        AssignedDate: data[i][17],
        CompletedDate: data[i][18],
        CreatedAt: data[i][19]
      });
    }
  }
  return jsonOk_('Mechanic jobs loaded.', jobs);
}

function handleMechanicUpdateJob_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Jobs') || ss.insertSheet('Mechanic_Jobs');
  var data = sheet.getDataRange().getValues();
  var jobId = String(payload.JobID || '').trim();

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === jobId) {
      if (String(data[i][1]).toUpperCase() !== ctx.mechanic.MechanicID) {
        return jsonErr_('FORBIDDEN: This repair job belongs to another mechanic.');
      }
      var row = i + 1;
      if (payload.Status) sheet.getRange(row, 10).setValue(payload.Status);
      if (payload.RepairNotes !== undefined) sheet.getRange(row, 11).setValue(payload.RepairNotes);
      if (payload.LaborCost !== undefined) sheet.getRange(row, 13).setValue(payload.LaborCost);
      if (payload.PartsCost !== undefined) sheet.getRange(row, 14).setValue(payload.PartsCost);
      if (payload.OilCost !== undefined) sheet.getRange(row, 15).setValue(payload.OilCost);
      var total = (Number(payload.LaborCost || 0) + Number(payload.PartsCost || 0) + Number(payload.OilCost || 0));
      sheet.getRange(row, 16).setValue(total);
      if (payload.Status === 'COMPLETED') {
        sheet.getRange(row, 19).setValue(new Date().toISOString());
      }
      return jsonOk_('Job updated successfully.', { JobID: jobId, Status: payload.Status });
    }
  }
  return jsonErr_('Job order not found.');
}

function handleMechanicCheckIn_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Attendance') || ss.insertSheet('Mechanic_Attendance');
  var mechId = ctx.mechanic.MechanicID;
  var mechName = String(ctx.mechanic.FullName || payload.MechanicName || 'Mechanic').trim();
  var today = new Date().toISOString().slice(0, 10);
  var nowTime = new Date().toLocaleTimeString();

  sheet.appendRow([
    'ATT-' + Date.now(),
    mechId,
    mechName,
    today,
    nowTime,
    '',
    '',
    '',
    0,
    'ON_DUTY',
    new Date().toISOString()
  ]);

  return jsonOk_('Clocked in successfully.', { MechanicID: mechId, Status: 'ON_DUTY' });
}

function handleMechanicCheckOut_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Attendance') || ss.insertSheet('Mechanic_Attendance');
  var mechId = ctx.mechanic.MechanicID;
  var today = new Date().toISOString().slice(0, 10);
  var data = sheet.getDataRange().getValues();

  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][1]).toUpperCase() === mechId && String(data[i][3]).slice(0, 10) === today) {
      var row = i + 1;
      var nowTime = new Date().toLocaleTimeString();
      sheet.getRange(row, 6).setValue(nowTime);
      sheet.getRange(row, 9).setValue(8.0);
      sheet.getRange(row, 10).setValue('COMPLETED');
      return jsonOk_('Clocked out successfully.', { MechanicID: mechId, Status: 'COMPLETED' });
    }
  }
  return jsonErr_('No active check-in record found.');
}

function handleMechanicBreakToggle_(payload) {
  requireMechanicSession_(payload);
  return jsonOk_('Break status updated.', { Status: 'ON_BREAK' });
}

function handleMechanicRequestOvertime_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Overtime') || ss.insertSheet('Mechanic_Overtime');
  var otId = 'OT-' + Date.now();
  sheet.appendRow([
    otId,
    ctx.mechanic.MechanicID,
    ctx.mechanic.FullName || '',
    payload.Date || new Date().toISOString().slice(0, 10),
    payload.StartTime || '',
    payload.EndTime || '',
    Number(payload.TotalHours || 2),
    payload.Reason || '',
    'PENDING',
    '',
    '',
    '',
    new Date().toISOString()
  ]);
  return jsonOk_('Overtime request submitted for admin approval.', { OvertimeID: otId });
}

function handleGetMechanicAttendance_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Attendance');
  if (!sheet) return jsonOk_('Attendance loaded.', []);
  var data = sheet.getDataRange().getValues();
  var logs = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]).toUpperCase() === ctx.mechanic.MechanicID) {
      logs.push({
        AttendanceID: data[i][0],
        MechanicID: data[i][1],
        MechanicName: data[i][2],
        Date: data[i][3],
        CheckInTime: data[i][4],
        CheckOutTime: data[i][5],
        DutyHours: data[i][8],
        Status: data[i][9]
      });
    }
  }
  return jsonOk_('Attendance loaded.', logs);
}

function handleGetMechanicOvertime_(payload) {
  var ctx = requireMechanicSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Overtime');
  if (!sheet) return jsonOk_('Overtime loaded.', []);
  var data = sheet.getDataRange().getValues();
  var logs = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]).toUpperCase() === ctx.mechanic.MechanicID) {
      logs.push({
        OvertimeID: data[i][0],
        MechanicID: data[i][1],
        MechanicName: data[i][2],
        Date: data[i][3],
        StartTime: data[i][4],
        EndTime: data[i][5],
        TotalHours: data[i][6],
        Reason: data[i][7],
        ApprovalStatus: data[i][8],
        AdminRemarks: data[i][11]
      });
    }
  }
  return jsonOk_('Overtime loaded.', logs);
}

function handleAdminGetAllMechanics_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var list = getAllRows_(FLEDX_SHEETS.MECHANICS).map(sanitizeMechanic_);
  return jsonOk_('Mechanics loaded.', list);
}

function handleAdminCreateMechanic_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var rawId = String(payload.MechanicID || '').trim().toUpperCase().replace(/\s+/g, '-');
    var fullName = String(payload.FullName || '').trim();
    var mobile = String(payload.Mobile || '').trim();
    var password = String(payload.Password || '');
    var role = String(payload.Role || 'OIL_CHANGE_MECHANIC').trim().toUpperCase();

    if (!fullName || !mobile) return jsonErr_('Full Name and Mobile are required.');
    if (password.length < 6) return jsonErr_('Password must be at least 6 characters.');
    if (['OIL_CHANGE_MECHANIC', 'WORKSHOP_MECHANIC'].indexOf(role) === -1) {
      return jsonErr_('Role must be OIL_CHANGE_MECHANIC or WORKSHOP_MECHANIC.');
    }

    var mechId = rawId || ('OMECH-' + Math.floor(100 + Math.random() * 900));
    if (findMechanicById_(mechId)) {
      return jsonErr_('Mechanic ID "' + mechId + '" already exists.');
    }

    var ts = nowDubai_();
    var rec = {
      MechanicID: mechId,
      FullName: fullName,
      Mobile: mobile,
      Email: String(payload.Email || '').trim(),
      Workshop: String(payload.Workshop || 'Oil Change Bay').trim(),
      Specialization: String(payload.Specialization || (role === 'OIL_CHANGE_MECHANIC' ? 'Engine Oil Service' : 'General Repair')).trim(),
      Role: role,
      PIN: '',
      PasswordHash: hashSecret_(password),
      Status: 'APPROVED',
      IsActive: 'TRUE',
      CreatedBy: ctx.admin.AdminEmail || ctx.admin.AdminID,
      LastLogin: '',
      ResetAt: '',
      CreatedAt: ts,
      UpdatedAt: ts
    };
    appendRowObj_(FLEDX_SHEETS.MECHANICS, rec);
    logActivity_('ADMIN', ctx.admin.AdminID, 'CREATE_MECHANIC', 'Created ' + role + ' account ' + mechId);
    return jsonOk_('Mechanic account created (' + mechId + ').', sanitizeMechanic_(rec));
  });
}

function handleAdminToggleMechanicStatus_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var mechId = String(payload.MechanicID || '').trim().toUpperCase();
    var mech = findMechanicById_(mechId);
    if (!mech) return jsonErr_('Mechanic not found.');
    var activate = payload.IsActive !== undefined
      ? String(payload.IsActive).toUpperCase() === 'TRUE'
      : String(mech.Status || '').toUpperCase() !== 'APPROVED';
    var nextStatus = activate ? 'APPROVED' : 'INACTIVE';
    updateRowObj_(FLEDX_SHEETS.MECHANICS, mech._rowIndex, {
      Status: nextStatus,
      IsActive: activate ? 'TRUE' : 'FALSE',
      UpdatedAt: nowDubai_()
    });
    if (!activate) purgeSubjectSessions_(mechId);
    createNotification_(mechId, 'Account ' + (activate ? 'Activated' : 'Deactivated'), activate ? 'Your FLEDX Mechanic account is now active.' : 'Your FLEDX Mechanic account was deactivated by Admin.', 'MECHANIC_' + nextStatus);
    logActivity_('ADMIN', ctx.admin.AdminID, 'TOGGLE_MECHANIC_STATUS', mechId + ' -> ' + nextStatus);
    return jsonOk_('Mechanic ' + mechId + (activate ? ' activated.' : ' deactivated.'), sanitizeMechanic_(findMechanicById_(mechId)));
  });
}

function handleAdminResetMechanicPassword_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  return withLock_(function () {
    var mechId = String(payload.MechanicID || '').trim().toUpperCase();
    var newPassword = String(payload.NewPassword || payload.Password || '');
    if (!mechId) return jsonErr_('MechanicID is required.');
    if (newPassword.length < 6) return jsonErr_('New password must be at least 6 characters.');
    var mech = findMechanicById_(mechId);
    if (!mech) return jsonErr_('Mechanic not found.');
    var ts = nowDubai_();
    updateRowObj_(FLEDX_SHEETS.MECHANICS, mech._rowIndex, {
      PasswordHash: hashSecret_(newPassword),
      PIN: '',
      ResetAt: ts,
      UpdatedAt: ts
    });
    purgeSubjectSessions_(mechId);
    createNotification_(mechId, 'Password Reset by Admin', 'Your FLEDX Mechanic password was reset by Admin.', 'MECHANIC_PASSWORD_RESET');
    logActivity_('ADMIN', ctx.admin.AdminID, 'RESET_MECHANIC_PASSWORD', 'Reset password for ' + mechId);
    return jsonOk_('Password reset for mechanic ' + mechId + '.', sanitizeMechanic_(findMechanicById_(mechId)));
  });
}

function handleAdminApproveMechanic_(payload) {
  var ctx = requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var mechId = String(payload.MechanicID || '').trim().toUpperCase();
  var status = String(payload.Status || 'APPROVED').trim().toUpperCase();
  if (['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'INACTIVE'].indexOf(status) === -1) {
    return jsonErr_('Invalid mechanic status.');
  }
  var mech = findMechanicById_(mechId);
  if (!mech) return jsonErr_('Mechanic not found.');
  updateRowObj_(FLEDX_SHEETS.MECHANICS, mech._rowIndex, {
    Status: status,
    IsActive: status === 'APPROVED' ? 'TRUE' : 'FALSE',
    UpdatedAt: nowDubai_()
  });
  if (status !== 'APPROVED') purgeSubjectSessions_(mechId);
  logActivity_('ADMIN', ctx.admin.AdminID, 'APPROVE_MECHANIC', mechId + ' -> ' + status);
  return jsonOk_('Mechanic status updated.', sanitizeMechanic_(findMechanicById_(mechId)));
}

function handleAdminAssignMechanicJob_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Jobs') || ss.insertSheet('Mechanic_Jobs');
  var jobId = 'JOB-' + Date.now();
  sheet.appendRow([
    jobId,
    payload.MechanicID || '',
    payload.MechanicName || 'Assigned Mechanic',
    payload.BikeID || '',
    payload.RegistrationNumber || 'N/A',
    payload.RiderID || '',
    payload.RiderName || '',
    payload.IssueSummary || '',
    payload.AdminInstructions || '',
    'ASSIGNED',
    '',
    '',
    Number(payload.LaborCost || 0),
    Number(payload.PartsCost || 0),
    Number(payload.OilCost || 0),
    Number(payload.LaborCost || 0) + Number(payload.PartsCost || 0) + Number(payload.OilCost || 0),
    '',
    new Date().toISOString().slice(0, 10),
    '',
    new Date().toISOString()
  ]);
  return jsonOk_('Job assigned successfully.', { JobID: jobId });
}

function handleAdminGetMechanicAttendance_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Attendance');
  if (!sheet) return jsonOk_('Attendance loaded.', []);
  var data = sheet.getDataRange().getValues();
  var logs = [];
  for (var i = 1; i < data.length; i++) {
    logs.push({
      AttendanceID: data[i][0],
      MechanicID: data[i][1],
      MechanicName: data[i][2],
      Date: data[i][3],
      CheckInTime: data[i][4],
      CheckOutTime: data[i][5],
      DutyHours: data[i][8],
      Status: data[i][9]
    });
  }
  return jsonOk_('Attendance loaded.', logs);
}

function handleAdminGetMechanicOvertime_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Overtime');
  if (!sheet) return jsonOk_('Overtime loaded.', []);
  var data = sheet.getDataRange().getValues();
  var logs = [];
  for (var i = 1; i < data.length; i++) {
    logs.push({
      OvertimeID: data[i][0],
      MechanicID: data[i][1],
      MechanicName: data[i][2],
      Date: data[i][3],
      StartTime: data[i][4],
      EndTime: data[i][5],
      TotalHours: data[i][6],
      Reason: data[i][7],
      ApprovalStatus: data[i][8],
      AdminRemarks: data[i][11]
    });
  }
  return jsonOk_('Overtime loaded.', logs);
}

function handleAdminReviewMechanicOvertime_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Overtime');
  if (!sheet) return jsonErr_('Overtime tab not found.');
  var otId = String(payload.OvertimeID || '').trim();
  var decision = String(payload.Decision || 'APPROVED').toUpperCase();
  var remarks = String(payload.AdminRemarks || '').trim();
  var data = sheet.getDataRange().getValues();

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === otId) {
      sheet.getRange(i + 1, 9).setValue(decision);
      sheet.getRange(i + 1, 10).setValue('admin@fledx.ae');
      sheet.getRange(i + 1, 11).setValue(new Date().toISOString());
      sheet.getRange(i + 1, 12).setValue(remarks);
      return jsonOk_('Overtime ' + decision.toLowerCase(), { OvertimeID: otId });
    }
  }
  return jsonErr_('Overtime record not found.');
}

function handleAdminGetMechanicJobs_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Mechanic_Jobs');
  if (!sheet) return jsonOk_('Mechanic jobs loaded.', []);
  var data = sheet.getDataRange().getValues();
  var jobs = [];
  for (var i = 1; i < data.length; i++) {
    jobs.push({
      JobID: data[i][0],
      MechanicID: data[i][1],
      MechanicName: data[i][2],
      BikeID: data[i][3],
      RegistrationNumber: data[i][4],
      RiderID: data[i][5],
      RiderName: data[i][6],
      IssueSummary: data[i][7],
      AdminInstructions: data[i][8],
      Status: data[i][9],
      RepairNotes: data[i][10],
      PhotoFileIDs: data[i][11],
      LaborCost: data[i][12],
      PartsCost: data[i][13],
      OilCost: data[i][14],
      TotalInvoice: data[i][15],
      InvoiceNotes: data[i][16],
      AssignedDate: data[i][17],
      CompletedDate: data[i][18],
      CreatedAt: data[i][19]
    });
  }
  return jsonOk_('Mechanic jobs loaded.', jobs);
}

function handleGetTeamContacts_(payload) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Team_Contacts');
  if (!sheet) return jsonOk_('Team contacts loaded.', []);
  var data = sheet.getDataRange().getValues();
  var contacts = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][7]).toUpperCase() === 'ACTIVE') {
      contacts.push({
        ContactID: data[i][0],
        NameEnglish: data[i][1],
        NameArabic: data[i][2],
        DepartmentEnglish: data[i][3],
        DepartmentArabic: data[i][4],
        WhatsAppNumber: data[i][5],
        PhoneNumber: data[i][6],
        Status: data[i][7],
        DisplayOrder: data[i][8]
      });
    }
  }
  return jsonOk_('Team contacts loaded.', contacts);
}

function handleAdminGetTeamContacts_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Team_Contacts');
  if (!sheet) return jsonOk_('Admin contacts loaded.', []);
  var data = sheet.getDataRange().getValues();
  var contacts = [];
  for (var i = 1; i < data.length; i++) {
    contacts.push({
      ContactID: data[i][0],
      NameEnglish: data[i][1],
      NameArabic: data[i][2],
      DepartmentEnglish: data[i][3],
      DepartmentArabic: data[i][4],
      WhatsAppNumber: data[i][5],
      PhoneNumber: data[i][6],
      Status: data[i][7],
      DisplayOrder: data[i][8]
    });
  }
  return jsonOk_('Admin contacts loaded.', contacts);
}

function handleAdminSaveTeamContact_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Team_Contacts') || ss.insertSheet('Team_Contacts');
  var contactId = String(payload.ContactID || '').trim();

  if (contactId) {
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) === contactId) {
        var row = i + 1;
        sheet.getRange(row, 2).setValue(payload.NameEnglish || '');
        sheet.getRange(row, 3).setValue(payload.NameArabic || '');
        sheet.getRange(row, 4).setValue(payload.DepartmentEnglish || '');
        sheet.getRange(row, 5).setValue(payload.DepartmentArabic || '');
        sheet.getRange(row, 6).setValue(payload.WhatsAppNumber || '');
        sheet.getRange(row, 7).setValue(payload.PhoneNumber || '');
        sheet.getRange(row, 8).setValue(payload.Status || 'ACTIVE');
        sheet.getRange(row, 9).setValue(Number(payload.DisplayOrder || 1));
        return jsonOk_('Contact updated successfully.', { ContactID: contactId });
      }
    }
  }

  var newId = 'CNT-' + Date.now();
  sheet.appendRow([
    newId,
    payload.NameEnglish || '',
    payload.NameArabic || '',
    payload.DepartmentEnglish || '',
    payload.DepartmentArabic || '',
    payload.WhatsAppNumber || '',
    payload.PhoneNumber || '',
    payload.Status || 'ACTIVE',
    Number(payload.DisplayOrder || 1),
    new Date().toISOString()
  ]);
  return jsonOk_('Contact created successfully.', { ContactID: newId });
}

function handleAdminDeleteTeamContact_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Team_Contacts');
  if (!sheet) return jsonErr_('Team_Contacts tab not found.');
  var contactId = String(payload.ContactID || '').trim();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === contactId) {
      sheet.deleteRow(i + 1);
      return jsonOk_('Contact deleted successfully.');
    }
  }
  return jsonErr_('Contact not found.');
}

function handleGetEmergencyAlerts_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Emergency_Alerts');
  if (!sheet) return jsonOk_('Alerts loaded.', []);
  var data = sheet.getDataRange().getValues();
  var alerts = [];
  for (var i = 1; i < data.length; i++) {
    alerts.push({
      AlertID: data[i][0],
      RiderID: data[i][1],
      RiderName: data[i][2],
      RiderFullName: data[i][2],
      BikeID: data[i][3],
      RegistrationNumber: data[i][4],
      AlertType: data[i][5],
      Description: data[i][6],
      MediaFileID: data[i][7],
      MediaType: data[i][8],
      Status: data[i][9],
      AdminRemarks: data[i][10],
      CreatedAt: data[i][11],
      Latitude: data[i][12] || null,
      Longitude: data[i][13] || null,
      Accuracy: data[i][14] || null,
      Address: data[i][15] || '',
      LocationTimestamp: data[i][16] || '',
      GoogleMapsUrl: data[i][17] || '',
      HasLocation: Boolean(data[i][12] && data[i][13])
    });
  }
  return jsonOk_('Alerts loaded.', alerts.reverse());
}

function handleSubmitEmergencyAlert_(payload) {
  var ctx = requireRiderSession_(payload);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Emergency_Alerts') || ss.insertSheet('Emergency_Alerts');
  var alertId = 'EM-' + Date.now();
  var lat = payload.Latitude !== undefined && payload.Latitude !== null && payload.Latitude !== '' ? Number(payload.Latitude) : '';
  var lng = payload.Longitude !== undefined && payload.Longitude !== null && payload.Longitude !== '' ? Number(payload.Longitude) : '';
  var accuracy = payload.Accuracy ? Number(payload.Accuracy) : '';
  var address = String(payload.Address || '').trim();
  var locTs = String(payload.LocationTimestamp || '').trim();
  var gMapsUrl = String(payload.GoogleMapsUrl || (lat !== '' && lng !== '' ? ('https://www.google.com/maps?q=' + lat + ',' + lng) : ''));

  sheet.appendRow([
    alertId,
    ctx.rider.RiderID,
    ctx.rider.FullName || payload.RiderName || '',
    payload.BikeID || '',
    payload.RegistrationNumber || '',
    payload.AlertType || 'Bike Breakdown',
    payload.Description || '',
    '',
    payload.MimeType || 'image/jpeg',
    'OPEN',
    '',
    nowDubai_(),
    lat,
    lng,
    accuracy,
    address,
    locTs,
    gMapsUrl,
    (lat !== '' && lng !== '') ? 'TRUE' : 'FALSE'
  ]);
  return jsonOk_('Emergency alert sent.', { AlertID: alertId });
}

function handleResolveEmergencyAlert_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Emergency_Alerts');
  if (!sheet) return jsonErr_('Emergency_Alerts tab not found.');
  var alertId = String(payload.AlertID || '').trim();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === alertId) {
      sheet.getRange(i + 1, 10).setValue('RESOLVED');
      sheet.getRange(i + 1, 11).setValue(payload.AdminRemarks || 'Resolved by admin');
      return jsonOk_('Emergency resolved.');
    }
  }
  return jsonErr_('Alert not found.');
}

function handleAdminSendAlertNotification_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN']);
  var ss = getSpreadsheet_();
  var notifSheet = ss.getSheetByName('Notifications') || ss.insertSheet('Notifications');
  var targetGroup = String(payload.TargetGroup || 'ALL_RIDERS').toUpperCase();
  var targetId = String(payload.TargetID || '').trim().toUpperCase();
  var title = String(payload.Title || '').trim();
  var message = String(payload.Message || '').trim();
  var priority = String(payload.Priority || 'URGENT').toUpperCase();
  if (!title || !message) return jsonErr_('Alert title and message are required.');

  var notifType = priority === 'URGENT' ? 'ADMIN_ALERT_URGENT' : (priority === 'WARNING' ? 'ADMIN_ALERT_WARNING' : 'ADMIN_ALERT_INFO');
  var recipients = [];

  if (targetGroup === 'ALL_RIDERS') {
    var ridersSheet = ss.getSheetByName('Riders');
    if (ridersSheet) {
      var rData = ridersSheet.getDataRange().getValues();
      for (var i = 1; i < rData.length; i++) {
        if (String(rData[i][10]).toUpperCase() === 'APPROVED') {
          recipients.push(String(rData[i][0]));
        }
      }
    }
  } else if (targetGroup === 'SINGLE_RIDER') {
    recipients.push(targetId);
  } else if (targetGroup === 'ALL_MECHANICS') {
    var mechSheet = ss.getSheetByName('Mechanics');
    if (mechSheet) {
      var mData = mechSheet.getDataRange().getValues();
      for (var j = 1; j < mData.length; j++) {
        if (String(mData[j][7]).toUpperCase() === 'APPROVED') {
          recipients.push(String(mData[j][0]).toUpperCase());
        }
      }
    }
  } else if (targetGroup === 'SINGLE_MECHANIC') {
    recipients.push(targetId);
  }

  var now = new Date().toISOString();
  for (var k = 0; k < recipients.length; k++) {
    notifSheet.appendRow([
      'NTF-' + Date.now() + '-' + k,
      recipients[k],
      title,
      message,
      notifType,
      'FALSE',
      now
    ]);
  }
  return jsonOk_('Alert sent to ' + recipients.length + ' recipient(s).', { sentCount: recipients.length });
}

function handleAdminGetSentAlerts_(payload) {
  requireAdminSession_(payload, ['SUPER_ADMIN', 'ADMIN', 'VIEWER']);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Notifications');
  if (!sheet) return jsonOk_('Sent alerts loaded.', []);
  var data = sheet.getDataRange().getValues();
  var out = [];
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][4]).indexOf('ADMIN_ALERT_') === 0) {
      out.push({
        NotificationID: data[i][0],
        RiderID: data[i][1],
        Title: data[i][2],
        Message: data[i][3],
        NotificationType: data[i][4],
        IsRead: data[i][5],
        CreatedAt: data[i][6]
      });
    }
  }
  return jsonOk_('Sent alerts loaded.', out);
}

function handleGetMechanicNotifications_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  var rows = getAllRows_(FLEDX_SHEETS.NOTIFICATIONS)
    .filter(function (n) {
      return String(n.RiderID || '').toUpperCase() === mechId;
    })
    .reverse();
  return jsonOk_('Mechanic notifications loaded.', rows);
}

function handleMarkMechanicNotificationRead_(payload) {
  var ctx = requireOilJobMechanicSession_(payload);
  var mechId = String(ctx.mechanic.MechanicID).toUpperCase();
  var notifId = String(payload.NotificationID || '').trim();
  var rows = getAllRows_(FLEDX_SHEETS.NOTIFICATIONS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].RiderID || '').toUpperCase() === mechId && (notifId === 'ALL' || String(rows[i].NotificationID) === notifId)) {
      updateRowObj_(FLEDX_SHEETS.NOTIFICATIONS, rows[i]._rowIndex, { IsRead: 'TRUE' });
    }
  }
  return jsonOk_('Notification updated.', null);
}

