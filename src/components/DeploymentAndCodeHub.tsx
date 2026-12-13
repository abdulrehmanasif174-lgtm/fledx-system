import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, Download, FolderTree, Globe, Server, Smartphone } from 'lucide-react';
import { getApiEndpoint, setApiEndpoint } from '../services/fledxClient.ts';

interface SourceFile {
  path: string;
  content: string;
}

export default function DeploymentAndCodeHub() {
  const [appsScriptFiles, setAppsScriptFiles] = useState<SourceFile[]>([]);
  const [flutterFiles, setFlutterFiles] = useState<SourceFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<SourceFile | null>(null);
  const [copied, setCopied] = useState(false);
  const [endpointInput, setEndpointInput] = useState(getApiEndpoint());
  const [endpointSaved, setEndpointSaved] = useState(false);

  useEffect(() => {
    fetch('/api/source-files')
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) {
          setAppsScriptFiles(res.data.appsScript || []);
          setFlutterFiles(res.data.flutterApp || []);
          if (res.data.appsScript?.length) setSelectedFile(res.data.appsScript[0]);
        }
      })
      .catch(() => {});
  }, []);

  const handleCopy = () => {
    if (!selectedFile) return;
    navigator.clipboard.writeText(selectedFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveEndpoint = (e: React.FormEvent) => {
    e.preventDefault();
    setApiEndpoint(endpointInput);
    setEndpointSaved(true);
    setTimeout(() => setEndpointSaved(false), 2500);
  };

  return (
    <div className="max-w-7xl mx-auto p-3.5 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 min-w-0">
      {/* Architecture & Live Endpoint Connector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#102139]">
              FLEDX System Architecture &amp; Deployment Hub
            </h1>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              <a
                href="/api/download-backend-zip"
                download="fledx_backend_and_admin_panel.zip"
                className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-10 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold hover:opacity-90"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download Backend &amp; Admin ZIP (13 Apps Script + React)</span>
              </a>
              <a
                href="/api/download-flutter-zip"
                download="fledx_rider_flutter_app.zip"
                className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-10 rounded-xl bg-[#102139] text-white text-xs font-semibold hover:bg-[#193256]"
              >
                <Download className="w-4 h-4 text-[#16C5AC] shrink-0" />
                <span>Download Flutter App ZIP</span>
              </a>
              <a
                href="/api/download-full-project-zip"
                download="fledx_complete_project.zip"
                className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-10 rounded-xl border border-slate-300 bg-white text-[#102139] text-xs font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4 text-[#102139] shrink-0" />
                <span>Download Complete Project ZIP</span>
              </a>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every layer of the FLEDX Delivery Service platform is unified on one central Google Spreadsheet (<code className="font-mono-num">1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ</code>): the Google Sheets schema + Google Apps Script backend (<code className="font-mono-num">google_apps_script/</code> including <code className="font-mono-num">Parts.gs</code>), full system docs (<code className="font-mono-num">docs/</code>), optional Flutter mobile source (<code className="font-mono-num">flutter_rider_app/</code>), and all four live installable Web PWAs running on port 3000.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200">
              <Smartphone className="w-5 h-5 text-[#16C5AC] mb-2" />
              <div className="font-display font-bold text-sm text-[#102139]">4 Isolated PWAs</div>
              <div className="text-xs text-slate-500 mt-1">Rider, Unified Mechanic (with Oil Change), Forms &amp; Admin installable via Chrome &amp; Safari</div>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200">
              <Server className="w-5 h-5 text-[#16C5AC] mb-2" />
              <div className="font-display font-bold text-sm text-[#102139]">Apps Script API</div>
              <div className="text-xs text-slate-500 mt-1">LockService, salted password &amp; PIN hashes, role-based access</div>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200">
              <Database className="w-5 h-5 text-[#16C5AC] mb-2" />
              <div className="font-display font-bold text-sm text-[#102139]">29 Sheets + 12 Drive Folders</div>
              <div className="text-xs text-slate-500 mt-1">Private folders, server-authoritative AED parts &amp; invoice snapshots</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#16C5AC] shrink-0" />
            <h2 className="font-display font-bold text-base text-[#102139]">API Endpoint Switcher</h2>
          </div>
          <p className="text-xs text-slate-600">
            By default, this web workspace connects to the built-in Express server (<code className="font-mono-num">/api/fledx</code>). Once you deploy <code className="font-mono-num">google_apps_script/</code>, paste your Google Apps Script Web App URL here to point this Admin Panel &amp; Rider Client directly to Google Sheets.
          </p>
          <form onSubmit={handleSaveEndpoint} className="space-y-3">
            <input
              type="text"
              value={endpointInput}
              onChange={(e) => setEndpointInput(e.target.value)}
              placeholder="/api/fledx or https://script.google.com/macros/s/.../exec"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono-num"
            />
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="px-4 h-10 rounded-xl bg-[#102139] text-white text-xs font-semibold">
                Save Endpoint
              </button>
              <button
                type="button"
                onClick={() => {
                  setEndpointInput('/api/fledx');
                  setApiEndpoint('/api/fledx');
                }}
                className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-[#102139]"
              >
                Reset to Local Server
              </button>
            </div>
            {endpointSaved && <p className="text-xs font-semibold text-emerald-700">Endpoint saved to browser storage.</p>}
          </form>
        </div>
      </div>

      {/* Complete Code Explorer */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 p-4 space-y-5 overflow-y-auto max-h-[620px]">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#102139] mb-2">
              <FolderTree className="w-4 h-4 text-[#16C5AC]" />
              <span>Google Apps Script Backend ({appsScriptFiles.length})</span>
            </div>
            <div className="space-y-1">
              {appsScriptFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedFile(f)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono-num truncate ${
                    selectedFile?.path === f.path ? 'bg-[#102139] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.path}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#102139] mb-2">
              <FolderTree className="w-4 h-4 text-[#16C5AC]" />
              <span>Flutter Rider App ({flutterFiles.length})</span>
            </div>
            <div className="space-y-1">
              {flutterFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedFile(f)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono-num truncate ${
                    selectedFile?.path === f.path ? 'bg-[#102139] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.path}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col max-h-[620px] min-w-0">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
            <span className="font-mono-num text-xs font-semibold text-[#102139] truncate min-w-0">
              {selectedFile?.path || 'Select a file'}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-[#102139] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#16C5AC]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
          </div>
          <pre className="flex-1 p-4 sm:p-5 overflow-auto text-xs font-mono-num text-slate-800 bg-white leading-relaxed max-w-full">
            <code>{selectedFile?.content || ''}</code>
          </pre>
        </div>
      </div>

      {/* 9-Step Deployment Guide & Local Seeded Test Credentials */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#102139]">
          9-Step Production Deployment &amp; Acceptance Testing Guide
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-[#102139]">1–3. Google Sheets &amp; Apps Script</p>
            <p>1. Open script.google.com, create a standalone project, and paste all 13 files from <code className="font-mono-num">google_apps_script/</code> (including <code className="font-mono-num">Parts.gs</code>).</p>
            <p>2. Run <code className="font-mono-num">setupFledxSystem()</code> once to provision only missing tabs/columns inside Spreadsheet <code className="font-mono-num">1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ</code> and all 12 private <code className="font-mono-num">FLEDX</code> Drive folders.</p>
            <p>3. Deploy &rarr; New Deployment &rarr; Web App (Execute as: Me, Who has access: Anyone). All endpoints enforce server-side session tokens &amp; AED pricing rules.</p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#102139]">4–6. Flutter, Drive &amp; Admin Panel</p>
            <p>4. Copy the Apps Script Web App URL into <code className="font-mono-num">flutter_rider_app/lib/utils/constants.dart</code> (or pass <code className="font-mono-num">--dart-define=FLEDX_API_URL=...</code>).</p>
            <p>5. Keep <code className="font-mono-num">FLEDX_DATA/</code> private; files are served strictly through <code className="font-mono-num">getDocumentSecurely</code> &amp; <code className="font-mono-num">getBikeMulkiya</code>.</p>
            <p>6. Host this React Admin Panel on Cloud Run / Vercel / Firebase Hosting and review <code className="font-mono-num">docs/</code> for full API, schema &amp; QA specs.</p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#102139]">7–9. Testing &amp; PWA Installation</p>
            <p>7. Local test Admin accounts: <code className="font-mono-num">admin@fledx.ae</code> (<code className="font-mono-num">FledxAdmin@2026</code>), <code className="font-mono-num">ops@fledx.ae</code> (<code className="font-mono-num">FledxOps@2026</code>), <code className="font-mono-num">viewer@fledx.ae</code> (<code className="font-mono-num">FledxViewer@2026</code>).</p>
            <p>8. Install each FLEDX app directly from <code className="font-mono-num">/rider/</code>, <code className="font-mono-num">/mechanic/</code> (includes Oil Change), <code className="font-mono-num">/forms/</code>, or <code className="font-mono-num">/admin/</code> via Chrome Install App or Safari Add to Home Screen.</p>
            <p>9. Optional native source bundles remain available above in the ZIP archives for archive/reference.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
