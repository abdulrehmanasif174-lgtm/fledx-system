import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  dispatchFledxAction,
  getAuthorizedFile,
  getAuthorizedFileRecord,
  getDatabaseSnapshot,
  mergeSheetApprovalsIntoDb,
  runDailyMulkiyaExpiryCheck,
  syncPendingDriveFilesInternal,
  validateSessionToken,
} from './src/server/fledxEngine.ts';
import {
  downloadGoogleDriveFile,
  getGoogleRuntimeStatus,
  getPublicGoogleSyncConfig,
  getRuntimeGoogleToken,
  linkExistingSpreadsheet,
  loadGoogleSyncConfig,
  provisionFledxDriveFolders,
  provisionFledxGoogleWorkspace,
  pullApprovalsFromGoogleSheet,
  pushDatabaseToGoogleSheets,
  pushSnapshotToAppsScript,
  runRealConnectionTest,
  saveAppsScriptBridge,
  saveGoogleSyncConfig,
  setLiveServerBaseUrl,
  setRuntimeGoogleToken,
  syncNow,
  triggerBackgroundGoogleSync,
  verifyGoogleDriveFileAccess,
  waitForPendingGoogleSync,
} from './src/server/googleSheetsSync.ts';

const MUTATING_ACTIONS = new Set([
  'registerRider',
  'updateRiderProfile',
  'uploadProfilePhoto',
  'uploadDocument',
  'submitOilChangeRequest',
  'attachOilChangeFiles',
  'syncPendingDriveFiles',
  'submitRequest',
  'sendChatMessage',
  'markNotificationRead',
  'approveRider',
  'rejectRider',
  'suspendRider',
  'adminUpdateRider',
  'addBike',
  'updateBike',
  'createHandover',
  'createReceiving',
  'createBikeInspection',
  'resolveMaintenance',
  'createPenalty',
  'reviewPenalty',
  'recordPenaltyPayment',
  'updatePenaltyRecord',
  'reviewDocument',
  'reviewRequest',
  'addOilBaseline',
  'deleteOilBaseline',
  'approveOilChange',
  'rejectOilChange',
  'adminReviewOilRequest',
  'adminVerifyOilCompletion',
  'mechanicAcceptOilJob',
  'mechanicStartOilService',
  'mechanicCompleteOilService',
  'sendAdminMessage',
  'manageDropdowns',
  'manageAdminUser',
  'updateSettings',
  'registerMechanic',
  'mechanicUpdateJob',
  'mechanicCheckIn',
  'mechanicCheckOut',
  'mechanicBreakToggle',
  'mechanicRequestOvertime',
  'adminApproveMechanic',
  'adminCreateMechanic',
  'adminToggleMechanicStatus',
  'adminResetMechanicPassword',
  'adminAssignOilMechanic',
  'adminAssignMechanicJob',
  'adminReviewMechanicOvertime',
  'adminSaveTeamContact',
  'adminDeleteTeamContact',
  'submitEmergencyAlert',
  'resolveEmergencyAlert',
  'adminSendAlertNotification',
  'markMechanicNotificationRead',
  'updateAppDownload',
  'adminSavePart',
  'adminTogglePartStatus',
  'riderSubmitPartRequest',
  'riderSubmitRepairRequest',
  'adminReviewRiderPartRequest',
  'adminReviewRepairRequest',
  'mechanicSubmitOtherPartRequest',
  'adminReviewOtherPartRequest',
  'replaceDocument',
  'runMulkiyaExpiryCheck',
  'softDeleteRecord',
  'bulkSoftDeleteRecords',
  'restoreRecord',
  'permanentDeleteRecord',
  'bulkImportData',
  'bulkUploadDocuments',
  'logBulkExport',
]);

const APPROVAL_ACTIONS = new Set([
  'approveRider',
  'rejectRider',
  'suspendRider',
  'approveOilChange',
  'rejectOilChange',
  'adminReviewOilRequest',
  'adminVerifyOilCompletion',
  'mechanicAcceptOilJob',
  'mechanicStartOilService',
  'mechanicCompleteOilService',
  'attachOilChangeFiles',
  'reviewDocument',
  'replaceDocument',
  'createPenalty',
  'reviewPenalty',
  'recordPenaltyPayment',
  'updatePenaltyRecord',
  'reviewRequest',
  'adminApproveMechanic',
  'adminToggleMechanicStatus',
  'adminAssignOilMechanic',
  'adminReviewMechanicOvertime',
  'resolveEmergencyAlert',
  'resolveMaintenance',
  'adminSavePart',
  'adminTogglePartStatus',
  'adminReviewRiderPartRequest',
  'adminReviewRepairRequest',
  'adminReviewOtherPartRequest',
]);

const PORT = Number(process.env.PORT) || 3000;

function readSourceFolder(dirName: string) {
  const baseDir = path.resolve(process.cwd(), dirName);
  const files: Array<{ path: string; content: string }> = [];
  function walk(current: string) {
    if (!fs.existsSync(current)) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        files.push({
          path: path.relative(process.cwd(), full),
          content: fs.readFileSync(full, 'utf8'),
        });
      }
    }
  }
  walk(baseDir);
  return files;
}

function readZipEntries(targets: string[]): Array<{ name: string; content: Buffer }> {
  const entries: Array<{ name: string; content: Buffer }> = [];
  const skipDirs = new Set(['node_modules', 'dist', '.git', 'data', 'uploads']);

  function walk(targetPath: string) {
    if (!fs.existsSync(targetPath)) return;
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) {
      entries.push({
        name: path.relative(process.cwd(), targetPath),
        content: fs.readFileSync(targetPath),
      });
      return;
    }
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      if (skipDirs.has(entry.name)) continue;
      walk(path.join(targetPath, entry.name));
    }
  }

  for (const t of targets) {
    walk(path.resolve(process.cwd(), t));
  }
  return entries;
}

function requireAdminHeader(req: express.Request): boolean {
  const adminToken = String(req.headers['x-fledx-admin-token'] || '').trim();
  if (!adminToken) return false;
  const sess = validateSessionToken(adminToken);
  return Boolean(sess && sess.type === 'ADMIN');
}

function getGoogleBearer(req: express.Request): string {
  const auth = String(req.headers.authorization || '');
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.text({ type: 'text/plain', limit: '10mb' }));

  app.use((req, _res, next) => {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    if (host && !host.includes('127.0.0.1') && !host.includes('localhost')) {
      setLiveServerBaseUrl(`${rawProto}://${host}`);
    } else if (host) {
      setLiveServerBaseUrl(`${rawProto}://${host}`);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, message: 'FLEDX Server Active', data: { timezone: 'Asia/Dubai' } });
  });

const PULL_BEFORE_ACTIONS = new Set([
  'loginRider',
  'loginMechanic',
  'loginOilChangeMechanic',
  'getRiderDashboard',
  'getOilChangeStatus',
  'getMyOilChangeRequests',
  'getMyPenalties',
  'getMechanicDashboard',
  'getOilMechanicDashboard',
  'getMechanicOilRequests',
  'getAdminDashboard',
  'getAllRiders',
  'adminGetAllMechanics',
  'getMechanicAssignments',
  'getOilChangeRequests',
  'getAllDocuments',
  'getAllRequests',
  'getPenaltyRecords',
  'adminGetMechanicOvertime',
  'getTeamContacts',
  'getEmergencyAlerts',
  'getPartsCatalogue',
  'getMyPartsAndRepairRequests',
  'adminGetPartsAndRepairRequests',
  'getOilChangeInvoices',
  'getAdminReports',
  'getRecycleBin',
]);

  app.post('/api/fledx', async (req, res) => {
    let payload = req.body;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch {
        payload = {};
      }
    }
    if (!payload || typeof payload !== 'object') payload = {};
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ') && !payload.token) {
      payload.token = authHeader.slice(7).trim();
    }
    const action = String(payload?.action || '').trim();
    if (PULL_BEFORE_ACTIONS.has(action)) {
      try {
        await pullApprovalsFromGoogleSheet(mergeSheetApprovalsIntoDb);
      } catch {
        // Ignore transient sheet pull error so app stays responsive
      }
    }
    const result = await dispatchFledxAction(payload || {});
    if (result.success && MUTATING_ACTIONS.has(action)) {
      triggerBackgroundGoogleSync(getDatabaseSnapshot, mergeSheetApprovalsIntoDb);
      if (APPROVAL_ACTIONS.has(action)) {
        await waitForPendingGoogleSync(2500);
      }
    }
    res.json(result);
  });

  app.get('/api/files/:fileId/meta', async (req, res) => {
    const token = String(req.query.token || req.headers.authorization?.replace('Bearer ', '') || '');
    const record = getAuthorizedFileRecord(req.params.fileId, token);
    if (!record) {
      res.status(403).json({ success: false, message: 'Forbidden or file not found.', data: null });
      return;
    }
    let driveAccess: { checked: boolean; accessible: boolean; error?: string; mimeType?: string } = {
      checked: false,
      accessible: Boolean(record.driveFileId),
    };
    if (record.driveFileId) {
      const check = await verifyGoogleDriveFileAccess(record.driveFileId);
      driveAccess = {
        checked: true,
        accessible: check.accessible,
        error: check.reason,
        mimeType: check.mimeType,
      };
    }
    res.json({
      success: true,
      message: 'Authorized file metadata loaded.',
      data: {
        fileId: record.fileId,
        fileName: record.fileName,
        mimeType: record.mimeType,
        driveFileId: record.driveFileId,
        driveSyncStatus: record.driveSyncStatus,
        uploadError: record.uploadError,
        fileUrl: record.fileUrl,
        uploadDate: record.uploadDate,
        bikeNumber: record.bikeNumber,
        riderId: record.riderId,
        oilChangeRecordId: record.oilChangeRecordId,
        hasLocalDiskFile: record.hasLocalDiskFile,
        driveAccess,
      },
    });
  });

  app.get('/api/files/:fileId', async (req, res) => {
    const token = String(req.query.token || req.headers.authorization?.replace('Bearer ', '') || '');
    const record = getAuthorizedFileRecord(req.params.fileId, token);
    if (!record) {
      res.status(403).json({ success: false, message: 'Forbidden or file not found.', data: null });
      return;
    }

    const asAttachment =
      String(req.query.download || '') === '1' ||
      String(req.query.download || '').toLowerCase() === 'true';

    // If stored on private Google Drive, verify Drive permission when configured (never expose broken/unauthorized Drive files)
    if (record.driveFileId) {
      const driveCheck = await verifyGoogleDriveFileAccess(record.driveFileId);
      if (driveCheck.checked && !driveCheck.accessible && !record.hasLocalDiskFile) {
        res.status(403).json({
          success: false,
          message: driveCheck.reason || 'Google Drive permission check failed for this private file.',
          data: null,
        });
        return;
      }
    }

    if (record.hasLocalDiskFile && record.filePath) {
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${asAttachment ? 'attachment' : 'inline'}; filename="${record.fileName}"`
      );
      fs.createReadStream(record.filePath).pipe(res);
      return;
    }

    if (record.driveFileId) {
      const driveData = await downloadGoogleDriveFile(record.driveFileId);
      if (!driveData.ok || !driveData.buffer) {
        res.status(403).json({
          success: false,
          message: driveData.error || 'Unable to download private file from Google Drive.',
          data: null,
        });
        return;
      }
      res.setHeader('Content-Type', driveData.mimeType || record.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${asAttachment ? 'attachment' : 'inline'}; filename="${driveData.fileName || record.fileName}"`
      );
      res.send(driveData.buffer);
      return;
    }

    res.status(404).json({ success: false, message: 'File contents unavailable.', data: null });
  });

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const data = entry.content;
    const crc = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

  app.get('/api/source-files', (_req, res) => {
    res.json({
      success: true,
      data: {
        appsScript: readSourceFolder('google_apps_script'),
        flutterApp: readSourceFolder('flutter_rider_app'),
      },
    });
  });

  app.get('/api/download-flutter-zip', (_req, res) => {
    const zipEntries = readZipEntries(['flutter_rider_app']);
    const zipBuf = createZipBuffer(zipEntries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="fledx_rider_flutter_app.zip"');
    res.send(zipBuf);
  });

  app.get('/api/download-backend-zip', (_req, res) => {
    const zipEntries = readZipEntries([
      'google_apps_script',
      'src',
      'public',
      'server.ts',
      'index.html',
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'metadata.json',
    ]);
    const zipBuf = createZipBuffer(zipEntries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="fledx_backend_and_admin_panel.zip"');
    res.send(zipBuf);
  });

  app.get('/api/download-full-project-zip', (_req, res) => {
    const zipEntries = readZipEntries([
      'google_apps_script',
      'flutter_rider_app',
      'src',
      'public',
      'server.ts',
      'index.html',
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'metadata.json',
    ]);
    const zipBuf = createZipBuffer(zipEntries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="fledx_complete_project.zip"');
    res.send(zipBuf);
  });

  // Google Sheets & Google Drive 1P Sync Routes (Admin-only + OAuth Bearer token / Apps Script Bridge)
  app.get('/api/google/status', (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    res.json({
      success: true,
      message: 'Google sync status loaded.',
      data: {
        config: getPublicGoogleSyncConfig(),
        runtime: getGoogleRuntimeStatus(),
      },
    });
  });

  app.post('/api/google/register-token', (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req);
    if (!bearer) {
      res.status(400).json({ success: false, message: 'Missing Google OAuth Bearer token.', data: null });
      return;
    }
    setRuntimeGoogleToken(bearer);
    syncPendingDriveFilesInternal()
      .then((s) => {
        if (s.syncedCount > 0) triggerBackgroundGoogleSync(getDatabaseSnapshot, mergeSheetApprovalsIntoDb);
      })
      .catch(() => {});
    res.json({
      success: true,
      message: 'Google Workspace session linked cleanly.',
      data: {
        config: getPublicGoogleSyncConfig(),
        runtime: getGoogleRuntimeStatus(),
      },
    });
  });

  app.post('/api/google/provision-drive', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req) || getRuntimeGoogleToken() || '';
    if (!bearer) {
      res.status(401).json({ success: false, message: 'Sign in with Google first to create private Drive folders.', data: null });
      return;
    }
    try {
      await provisionFledxDriveFolders(bearer, req.body?.email);
      res.json({
        success: true,
        message: 'Private FLEDX Google Drive folder hierarchy verified/created.',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
        },
      });
    } catch (e) {
      res.status(400).json({
        success: false,
        message: e instanceof Error ? e.message : 'Failed to create Google Drive folders.',
        data: null,
      });
    }
  });

  app.post('/api/google/apps-script-bridge', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const appsScriptUrl = String(req.body?.appsScriptUrl || '').trim();
    const adminEmail = String(req.body?.adminEmail || 'admin@fledx.ae').trim();
    const adminPassword = String(req.body?.adminPassword || '').trim();
    if (!appsScriptUrl.startsWith('https://script.google.com/')) {
      res.status(400).json({
        success: false,
        message: 'Enter a valid Google Apps Script Web App URL (https://script.google.com/...).',
        data: null,
      });
      return;
    }
    try {
      await saveAppsScriptBridge(appsScriptUrl, adminEmail, adminPassword, getDatabaseSnapshot());
      syncPendingDriveFilesInternal()
        .then((s) => {
          if (s.syncedCount > 0) triggerBackgroundGoogleSync(getDatabaseSnapshot, mergeSheetApprovalsIntoDb);
        })
        .catch(() => {});
      res.json({
        success: true,
        message: '24/7 Google Apps Script Auto-Sync connected and all 29 tabs synchronized!',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
        },
      });
    } catch (e) {
      res.status(400).json({
        success: false,
        message: e instanceof Error ? e.message : 'Failed to connect Apps Script Web App.',
        data: null,
      });
    }
  });

  app.post('/api/google/provision', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req) || getRuntimeGoogleToken() || '';
    if (!bearer) {
      res.status(401).json({ success: false, message: 'Sign in with Google first to provision a Workspace.', data: null });
      return;
    }
    try {
      await provisionFledxGoogleWorkspace(bearer, req.body?.email);
      await pushDatabaseToGoogleSheets(bearer, getDatabaseSnapshot());
      res.json({
        success: true,
        message: '21-tab FLEDX Google Spreadsheet & private Drive folders created and live auto-sync enabled!',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
        },
      });
    } catch (e) {
      res.status(400).json({ success: false, message: e instanceof Error ? e.message : 'Google Sheets provision failed', data: null });
    }
  });

  app.post('/api/google/link-existing', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req) || getRuntimeGoogleToken() || '';
    const spreadsheetId = String(req.body?.spreadsheetId || '').trim();
    if (!bearer || !spreadsheetId) {
      res.status(400).json({ success: false, message: 'Google Bearer token and Spreadsheet ID are required.', data: null });
      return;
    }
    try {
      const linked = await linkExistingSpreadsheet(bearer, spreadsheetId, req.body?.email);
      const pullResult = await pullApprovalsFromGoogleSheet(mergeSheetApprovalsIntoDb, bearer, true);
      const createdCount = linked.inspection?.createdTabs?.length || 0;
      const addedColsTabsCount = Object.keys(linked.inspection?.addedColumnsByTab || {}).length;
      res.json({
        success: true,
        message: `Spreadsheet linked cleanly (preserved existing data; added ${createdCount} missing tab(s), updated ${addedColsTabsCount} tab header(s), pulled ${pullResult.updatedCount} record update(s)).`,
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
          inspection: linked.inspection,
          pullResult,
        },
      });
    } catch (e) {
      res.status(400).json({ success: false, message: e instanceof Error ? e.message : 'Failed to link spreadsheet', data: null });
    }
  });

  app.post('/api/google/push', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req) || getRuntimeGoogleToken() || '';
    const existingCfg = loadGoogleSyncConfig();
    if (!bearer && !existingCfg?.appsScriptUrl) {
      res.status(401).json({ success: false, message: 'Sign in with Google or connect an Apps Script Web App URL first.', data: null });
      return;
    }
    try {
      if (bearer && existingCfg?.spreadsheetId) {
        await pushDatabaseToGoogleSheets(bearer, getDatabaseSnapshot());
      }
      if (existingCfg?.appsScriptUrl && existingCfg.appsScriptAdminEmail && existingCfg.appsScriptAdminPassword) {
        await pushSnapshotToAppsScript(
          existingCfg.appsScriptUrl,
          existingCfg.appsScriptAdminEmail,
          existingCfg.appsScriptAdminPassword,
          getDatabaseSnapshot()
        );
        existingCfg.lastSyncedAt = new Date().toISOString();
        existingCfg.lastSyncError = '';
        saveGoogleSyncConfig(existingCfg);
      }
      res.json({
        success: true,
        message: 'All 29 tabs synchronized to Google Sheets.',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
        },
      });
    } catch (e) {
      res.status(400).json({ success: false, message: e instanceof Error ? e.message : 'Sync failed', data: null });
    }
  });

  app.post('/api/google/sync-now', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req);
    if (bearer) setRuntimeGoogleToken(bearer);
    try {
      const result = await syncNow(getDatabaseSnapshot, mergeSheetApprovalsIntoDb, bearer || undefined);
      res.json({
        success: true,
        message:
          result.pulledCount > 0
            ? `Synced with Google Sheets & pulled ${result.pulledCount} update(s).`
            : 'All tabs & Dashboard synchronized cleanly with Google Sheets.',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
          pullResult: result,
        },
      });
    } catch (e) {
      res.status(400).json({
        success: false,
        message: e instanceof Error ? e.message : 'Manual sync failed.',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
          pullResult: null,
        },
      });
    }
  });

  app.post('/api/google/pull', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req) || getRuntimeGoogleToken() || '';
    if (bearer) setRuntimeGoogleToken(bearer);
    const existingCfg = loadGoogleSyncConfig();
    if (!bearer && !existingCfg?.appsScriptUrl) {
      res.status(401).json({ success: false, message: 'Sign in with Google or connect an Apps Script Web App URL first.', data: null });
      return;
    }
    try {
      const pullResult = await pullApprovalsFromGoogleSheet(mergeSheetApprovalsIntoDb, bearer || undefined, true);
      res.json({
        success: true,
        message:
          pullResult.updatedCount > 0
            ? `Pulled ${pullResult.updatedCount} approval/update(s) from Google Sheet (${pullResult.changes.slice(0, 3).join(', ')})`
            : 'Checked Google Sheet — all approvals are already up to date.',
        data: {
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
          pullResult,
        },
      });
    } catch (e) {
      res.status(400).json({ success: false, message: e instanceof Error ? e.message : 'Pull from Google Sheet failed', data: null });
    }
  });

  app.post('/api/google/test-connection', async (req, res) => {
    if (!requireAdminHeader(req)) {
      res.status(401).json({ success: false, message: 'Unauthorized admin session.', data: null });
      return;
    }
    const bearer = getGoogleBearer(req);
    if (bearer) setRuntimeGoogleToken(bearer);
    try {
      const testResult = await runRealConnectionTest(getDatabaseSnapshot, bearer || undefined);
      const failedChecks = testResult.checks.filter((c) => !c.passed);
      res.json({
        success: testResult.ok,
        message: testResult.ok
          ? 'All Google Sheets & Drive connection checks passed.'
          : `${failedChecks.length} check(s) need attention: ${failedChecks.map((c) => `${c.label} — ${c.detail}`).join(' | ')}`,
        data: {
          ...testResult,
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
        },
      });
    } catch (e) {
      res.status(400).json({
        success: false,
        message: e instanceof Error ? e.message : 'Connection test failed.',
        data: {
          ok: false,
          checks: [],
          testedAt: new Date().toISOString(),
          config: getPublicGoogleSyncConfig(),
          runtime: getGoogleRuntimeStatus(),
        },
      });
    }
  });

  app.get('/api/google/public-sync-info', async (_req, res) => {
    const publicCfg = getPublicGoogleSyncConfig();
    const runtime = getGoogleRuntimeStatus();
    let pollingIntervalSeconds = 30;
    try {
      const appCfgRes = await dispatchFledxAction({ action: 'getPublicAppConfig' });
      const rawPoll = Number((appCfgRes?.data as Record<string, unknown> | null)?.pollingIntervalSeconds);
      if (Number.isFinite(rawPoll) && rawPoll >= 10 && rawPoll <= 300) {
        pollingIntervalSeconds = rawPoll;
      }
    } catch {
      // Fallback to 30s default
    }
    res.json({
      success: true,
      message: 'Public sync status loaded.',
      data: {
        syncState: runtime.syncState,
        spreadsheetName: runtime.spreadsheetName,
        spreadsheetId: publicCfg?.spreadsheetId || '',
        spreadsheetUrl: publicCfg?.spreadsheetUrl || '',
        lastSyncedAt: publicCfg?.lastSyncedAt || '',
        lastFailedSyncAt: publicCfg?.lastFailedSyncAt || '',
        lastSyncError: publicCfg?.lastSyncError || '',
        driveFolderReady: Boolean(
          publicCfg?.subfolders?.Oil_Change_Invoices || publicCfg?.rootFolderId || publicCfg?.appsScriptUrl
        ),
        isAutoSyncReady: runtime.isAutoSyncReady,
        pollingIntervalSeconds,
      },
    });
  });

  // Redirect legacy /oil-mechanic URL cleanly into the unified Mechanic App Oil tab (strictly 4 apps)
  app.get(['/oil-mechanic', '/oil-mechanic/'], (_req, res) => {
    return res.redirect(302, '/mechanic/?tab=oil');
  });
  app.get('/oil-mechanic/*', (_req, res) => {
    return res.redirect(302, '/mechanic/?tab=oil');
  });

  // Serve per-app static icons from public/<app>/icons first, with fallback to public/icons
  for (const appDir of ['rider', 'mechanic', 'forms', 'admin'] as const) {
    app.use(`/${appDir}/icons`, express.static(path.resolve(process.cwd(), 'public', appDir, 'icons'), { maxAge: '7d' }));
  }
  const PUBLIC_ICONS_DIR = path.resolve(process.cwd(), 'public/icons');
  app.use(
    ['/icons', '/rider/icons', '/mechanic/icons', '/forms/icons', '/admin/icons'],
    express.static(PUBLIC_ICONS_DIR, { maxAge: '7d' })
  );

  const APP_MANIFEST_META: Record<
    string,
    {
      id: string;
      name: string;
      shortName: string;
      description: string;
      orientation: 'portrait' | 'any';
      themeColor: string;
      bgColor: string;
    }
  > = {
    rider: {
      id: 'rider',
      name: 'FLEDX Rider App',
      shortName: 'FLEDX Rider',
      description: 'FLEDX Delivery Service — Bilingual Rider Portal, Live Alerts, Oil Change & Mulkiya.',
      orientation: 'portrait',
      themeColor: '#142B3C',
      bgColor: '#FFFFFF',
    },
    mechanic: {
      id: 'mechanic',
      name: 'FLEDX Mechanic App',
      shortName: 'FLEDX Mech',
      description: 'FLEDX Unified Mechanic App — Repair Jobs, Oil Change Service, Attendance & Invoices.',
      orientation: 'portrait',
      themeColor: '#1C1917',
      bgColor: '#FFFFFF',
    },
    forms: {
      id: 'forms',
      name: 'FLEDX Fleet Forms',
      shortName: 'FLEDX Forms',
      description: 'FLEDX Fleet Operations Forms — Handover, Receiving, Add Bike & Inspections.',
      orientation: 'any',
      themeColor: '#1E1B4B',
      bgColor: '#FFFFFF',
    },
    admin: {
      id: 'admin',
      name: 'FLEDX Admin Panel',
      shortName: 'FLEDX Admin',
      description: 'FLEDX Unified Fleet Admin & Desktop Control Panel.',
      orientation: 'any',
      themeColor: '#102139',
      bgColor: '#FFFFFF',
    },
  };

  function resolveAppKey(raw?: unknown): string {
    const val = String(raw || '').trim().toLowerCase();
    if (val === 'mechanic' || val === 'oil-mechanic') return 'mechanic';
    if (val === 'forms' || val === 'admin') return val;
    if (val === 'code') return 'admin';
    return 'rider';
  }

  function resolveAppKeyFromRequest(reqUrl: string, queryApp?: unknown): string {
    if (queryApp) return resolveAppKey(queryApp);
    const lowerUrl = reqUrl.toLowerCase().split('?')[0];
    if (lowerUrl.startsWith('/mechanic') || lowerUrl.startsWith('/oil-mechanic')) return 'mechanic';
    if (lowerUrl.startsWith('/forms')) return 'forms';
    if (lowerUrl.startsWith('/admin') || lowerUrl.startsWith('/code')) return 'admin';
    return 'rider';
  }

  function injectAppHeadMetadata(html: string, reqUrl: string, queryApp?: unknown): string {
    const appKey = resolveAppKeyFromRequest(reqUrl, queryApp);
    const meta = APP_MANIFEST_META[appKey] || APP_MANIFEST_META.rider;
    let out = html
      .replace(/<title>.*?<\/title>/i, `<title>${meta.name}</title>`)
      .replace(/<meta name="theme-color" content="[^"]*"\s*\/?>/i, `<meta name="theme-color" content="${meta.themeColor}" />`)
      .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/?>/i, `<meta name="apple-mobile-web-app-title" content="${meta.shortName}" />`)
      .replace(/<link rel="apple-touch-icon" href="[^"]*"\s*\/?>/i, `<link rel="apple-touch-icon" href="/${meta.id}/icons/${meta.id}-180.png" />`)
      .replace(/<link rel="icon"[^>]*href="[^"]*"\s*\/?>/i, `<link rel="icon" type="image/svg+xml" href="/${meta.id}/icons/${meta.id}.svg" />`)
      .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${meta.name}" />`)
      .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${meta.description}" />`);

    const manifestLinkTag = `<link rel="manifest" href="/${meta.id}/manifest.webmanifest" crossorigin="use-credentials" />`;
    if (/<link rel="manifest"[^>]*>/i.test(out)) {
      out = out.replace(/<link rel="manifest"[^>]*>/i, manifestLinkTag);
    } else {
      out = out.replace('</head>', `  ${manifestLinkTag}\n  </head>`);
    }
    return out;
  }

  function buildAppManifest(rawKey: string) {
    const appKey = resolveAppKey(rawKey);
    const meta = APP_MANIFEST_META[appKey] || APP_MANIFEST_META.rider;
    const scopedStart = `/${meta.id}/`;
    return {
      id: scopedStart,
      name: meta.name,
      short_name: meta.shortName,
      description: meta.description,
      start_url: scopedStart,
      scope: scopedStart,
      display: 'standalone',
      orientation: meta.orientation,
      background_color: meta.bgColor,
      theme_color: meta.themeColor,
      prefer_related_applications: false,
      icons: [
        {
          src: `/${meta.id}/icons/${meta.id}-192.png`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/${meta.id}/icons/${meta.id}-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/${meta.id}/icons/${meta.id}-maskable-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    };
  }

  function applyPwaHeaders(req: express.Request, res: express.Response) {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
  }

  app.get('/:appKey(rider|mechanic|forms|admin)/manifest.webmanifest', (req, res) => {
    applyPwaHeaders(req, res);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.status(200).json(buildAppManifest(req.params.appKey));
  });

  app.get('/api/manifest/:appFile', (req, res) => {
    applyPwaHeaders(req, res);
    const raw = String(req.params.appFile || '').replace('.webmanifest', '');
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.status(200).json(buildAppManifest(raw));
  });

  // Always serve a valid scoped Service Worker at /<app>/sw.js
  function buildScopedSwScript(appKey: string): string {
    const safeApp = resolveAppKey(appKey);
    return `
const CACHE_NAME = 'fledx-pwa-${safeApp}-v7';
const STATIC_PRECACHE = [
  '/offline.html',
  '/${safeApp}/icons/${safeApp}-192.png',
  '/${safeApp}/icons/${safeApp}-512.png',
  '/${safeApp}/icons/${safeApp}.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_PRECACHE))
      .catch(() => {})
      .finally(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('fledx-pwa-${safeApp}-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache API calls, auth, manifests, service workers, or dev bundler modules
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.endsWith('/sw.js') ||
    url.pathname === '/sw.js' ||
    url.pathname === '/dev-sw.js' ||
    url.pathname.endsWith('.webmanifest') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        const offline = await caches.match('/offline.html');
        if (offline) return offline;
        return new Response('Offline — Please reconnect to continue.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  const isStaticAsset =
    url.pathname.includes('/icons/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/offline.html' ||
    /\\.(js|css|png|svg|ico|webp|woff2?)$/i.test(url.pathname);

  if (!isStaticAsset) return;

  event.respondWith((async () => {
    try {
      const networkRes = await fetch(req);
      if (networkRes && networkRes.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, networkRes.clone()).catch(() => {});
      }
      return networkRes;
    } catch {
      const cached = await caches.match(req);
      if (cached) return cached;
      throw new Error('Offline asset unavailable');
    }
  })());
});
`.trim();
  }

  app.get('/:appKey(rider|mechanic|forms|admin)/sw.js', (req, res) => {
    applyPwaHeaders(req, res);
    const appKey = resolveAppKey(req.params.appKey || 'rider');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', `/${appKey}/`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).send(buildScopedSwScript(appKey));
  });

  // Canonicalize bare app entry URLs (/rider -> /rider/) so every installed PWA stays strictly inside its /<app>/ scope
  app.get(/^\/(rider|mechanic|forms|admin|code)$/, (req, res) => {
    const qIdx = req.originalUrl.indexOf('?');
    const qs = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
    return res.redirect(302, `${req.path}/${qs}`);
  });

  // Redirect only explicit /?app=<other> queries; serve HTTP 200 on / directly for readiness probes
  app.get('/', (req, res, next) => {
    if (req.query?.app) {
      const targetApp = resolveAppKey(req.query.app);
      return res.redirect(302, `/${targetApp}/`);
    }
    return next();
  });

  // Serve /<app>/ routes directly with HTTP 200

  const isNonHtmlAssetPath = (urlPath: string): boolean => {
    const clean = urlPath.split('?')[0].toLowerCase();
    if (
      clean.startsWith('/api/') ||
      clean.startsWith('/icons/') ||
      clean.includes('/icons/') ||
      clean === '/sw.js' ||
      clean.endsWith('/sw.js') ||
      clean === '/dev-sw.js' ||
      clean.startsWith('/workbox-') ||
      clean.startsWith('/@') ||
      clean.startsWith('/src/') ||
      clean.startsWith('/node_modules/')
    ) {
      return true;
    }
    return /\.(js|mjs|ts|tsx|css|png|jpg|jpeg|svg|ico|webp|webmanifest|json|map|woff2?)$/i.test(clean);
  };

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.get(['/admin', '/admin/', '/forms', '/forms/', '/mechanic', '/mechanic/', '/rider', '/rider/', '/code', '/code/', '/admin/*', '/forms/*', '/mechanic/*', '/rider/*', '/code/*'], async (req, res, next) => {
      if (isNonHtmlAssetPath(req.originalUrl)) return next();
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        template = injectAppHeadMetadata(template, req.originalUrl, req.query?.app);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(template);
      } catch (e) {
        next(e);
      }
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      if (isNonHtmlAssetPath(req.originalUrl)) return next();
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        template = injectAppHeadMetadata(template, req.originalUrl, req.query?.app);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(template);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (isNonHtmlAssetPath(req.originalUrl)) return next();
      try {
        let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
        html = injectAppHeadMetadata(html, req.originalUrl, req.query?.app);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(html);
      } catch {
        res.sendFile(path.join(distDir, 'index.html'));
      }
    });
  }

  // Run Mulkiya daily expiry notification engine at boot and every 6 hours (deduplicated per day in Asia/Dubai)
  try {
    runDailyMulkiyaExpiryCheck();
  } catch {
    // Do not block startup on boot check
  }
  setInterval(() => {
    try {
      const res = runDailyMulkiyaExpiryCheck();
      if (res.notificationsCreated > 0) {
        triggerBackgroundGoogleSync(getDatabaseSnapshot, mergeSheetApprovalsIntoDb);
      }
    } catch {
      // Ignore transient interval error
    }
  }, 6 * 60 * 60 * 1000);

  // Continuous 2-way Google Sheets approval polling every 20s when connected
  setInterval(() => {
    pullApprovalsFromGoogleSheet(mergeSheetApprovalsIntoDb).catch(() => {});
  }, 20000);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FLEDX Delivery Service running on http://localhost:${PORT}`);
  });
}

startServer();
