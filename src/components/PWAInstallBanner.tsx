import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Info,
  Monitor,
  RefreshCw,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export type FledxInstallAppId = 'rider' | 'mechanic' | 'forms' | 'admin';

interface PWAInstallButtonProps {
  compact?: boolean;
  label?: string;
  appName?: string;
  appId?: FledxInstallAppId;
  darkSurface?: boolean;
}

const DEPLOYED_ORIGIN_FALLBACK = 'https://ais-dev-ujix2lx3n3dkskc3ltnd7u-1008582889432.europe-west2.run.app';

const APP_DISPLAY_META: Record<FledxInstallAppId, { fullName: string; shortName: string; urlPath: string }> = {
  rider: { fullName: 'FLEDX Rider App', shortName: 'FLEDX Rider', urlPath: '/rider/' },
  mechanic: { fullName: 'FLEDX Mechanic App', shortName: 'FLEDX Mech', urlPath: '/mechanic/' },
  forms: { fullName: 'FLEDX Fleet Forms', shortName: 'FLEDX Forms', urlPath: '/forms/' },
  admin: { fullName: 'FLEDX Admin Panel', shortName: 'FLEDX Admin', urlPath: '/admin/' },
};

function resolveDirectAppUrl(urlPath: string): string {
  if (typeof window === 'undefined') return `${DEPLOYED_ORIGIN_FALLBACK}${urlPath}`;
  const origin = window.location.origin || '';
  const isPreviewEmbedOrigin = /ais-pre-|scf\.usercontent\.goog|aistudio\.google\.com/i.test(origin);
  if (!isPreviewEmbedOrigin && (origin.startsWith('http://') || origin.startsWith('https://'))) {
    return `${origin.replace(/\/+$/, '')}${urlPath}`;
  }
  return `${DEPLOYED_ORIGIN_FALLBACK}${urlPath}`;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  label,
  appName,
  appId = 'rider',
  darkSurface = false,
}) => {
  const safeAppId: FledxInstallAppId = APP_DISPLAY_META[appId] ? appId : 'rider';
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    isInAppBrowser,
    installFeedback,
    diagnostics,
    recheckReadiness,
    install,
  } = usePWAInstall(safeAppId);
  const [showGuide, setShowGuide] = useState(false);
  const [showShortcutModal, setShowShortcutModal] = useState(false);
  const [shortcutFeedback, setShortcutFeedback] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const meta = APP_DISPLAY_META[safeAppId];
  const resolvedAppName = appName || meta.fullName;
  const iconSrc = `/${safeAppId}/icons/${safeAppId}-192.png`;
  const directInstallUrl = resolveDirectAppUrl(meta.urlPath);

  const handleDownloadDesktopShortcut = () => {
    try {
      const content = `[InternetShortcut]\r\nURL=${directInstallUrl}\r\nIconIndex=0\r\n`;
      const blob = new Blob([content], { type: 'application/internet-shortcut' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${meta.shortName.replace(/\s+/g, '-')}-Shortcut.url`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      setShortcutFeedback(`Saved ${meta.shortName} desktop shortcut (.url). Double-click it anytime to open.`);
    } catch {
      setShortcutFeedback('Could not create desktop shortcut file. Use Copy URL or browser menu instead.');
    }
  };

  const handleCopyUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(directInstallUrl);
      } else {
        const input = document.createElement('input');
        input.value = directInstallUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Only hide when genuinely launched in standalone/installed mode
  if (isInstalled && !installFeedback) {
    return null;
  }

  // Only show verified installed confirmation after actual appinstalled / userChoice accepted
  if (isInstalled && installFeedback?.type === 'success') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
        <span>{installFeedback.text}</span>
      </div>
    );
  }

  // Strictly when embedded in an iframe: provide real clickable top-level <a> anchor to open deployed URL
  if (isInIframe) {
    if (compact) {
      return (
        <a
          href={directInstallUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={
            darkSurface
              ? 'inline-flex items-center gap-1.5 rounded-lg bg-[#16C5AC] px-3 py-2 text-xs font-bold text-[#102139] hover:bg-[#13b099] transition-colors shadow-xs'
              : 'inline-flex items-center gap-1.5 rounded-lg bg-[#102139] px-3 py-2 text-xs font-bold text-white hover:bg-[#193256] transition-colors shadow-xs'
          }
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          <span>Open {meta.shortName}</span>
        </a>
      );
    }

    return (
      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-left text-xs text-amber-950">
        <p className="font-bold flex items-center gap-1.5">
          <img src={iconSrc} alt={resolvedAppName} className="w-4 h-4 rounded-sm shrink-0" />
          <span>Open {resolvedAppName} in Browser Tab</span>
        </p>
        <p className="text-[11px] text-amber-900/90 leading-relaxed">
          Embedded preview frames cannot trigger home screen installation. Open the dedicated URL in a normal browser tab to install.
        </p>
        <div className="flex gap-2">
          <a
            href={directInstallUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-10 rounded-xl bg-[#102139] text-white font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#193256] transition-colors px-3"
          >
            <ExternalLink className="w-4 h-4 text-[#16C5AC] shrink-0" />
            <span>Open {meta.shortName} in Browser Tab</span>
          </a>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="h-10 px-3 rounded-xl border border-amber-300 bg-white text-amber-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-100 shrink-0"
            title="Copy app URL"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
    );
  }

  // Inside WhatsApp, Telegram, Facebook, Instagram, or Android WebView: prompt user to open in Chrome / Safari
  if (isInAppBrowser && !compact) {
    return (
      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-left text-xs text-amber-950">
        <p className="font-bold flex items-center gap-1.5">
          <img src={iconSrc} alt={resolvedAppName} className="w-4 h-4 rounded-sm shrink-0" />
          <span>Open in {isIOS ? 'Safari' : 'Google Chrome'} to Install App</span>
        </p>
        <p className="text-[11px] text-amber-900/90 leading-relaxed">
          In-app browsers (WhatsApp / Telegram / WebView) block mobile app installation. Tap the <strong>⋮ menu → Open in Browser</strong> or copy this link into <strong>{isIOS ? 'Safari' : 'Chrome'}</strong>.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCopyUrl}
            className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-[#102139] text-white font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-[#193256]"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16C5AC]" /> : <Copy className="w-3.5 h-3.5 text-[#16C5AC]" />}
            <span>{copiedLink ? 'App Link Copied!' : 'Copy App Link'}</span>
          </button>
          <a
            href={directInstallUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-lg border border-amber-300 bg-white text-amber-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-100"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Tab</span>
          </a>
        </div>
      </div>
    );
  }

  // Top-level deployed page: if auth cookie or manifest check failed or insecure context, show actionable recovery
  if (
    !compact &&
    diagnostics.checked &&
    (diagnostics.authCookieIssue || !diagnostics.secureContext || (!isInstallable && !diagnostics.manifestOk))
  ) {
    const issueMessage = !diagnostics.secureContext
      ? 'HTTPS is required by the browser for PWA installation.'
      : diagnostics.manifestError || diagnostics.swError || 'Browser cookie or authentication permission is needed before installation.';

    return (
      <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2.5 text-left text-xs text-red-900">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Browser Permission or PWA Check Required</p>
            <p className="text-[11px] leading-relaxed text-red-800">{issueMessage}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={directInstallUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[130px] h-9 px-3 rounded-lg bg-[#102139] text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:bg-[#193256]"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#16C5AC]" />
            <span>Open Top-Level Tab</span>
          </a>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="h-9 px-3 rounded-lg border border-red-300 bg-white text-red-800 font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:bg-red-100"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => recheckReadiness()}
            className="h-9 px-3 rounded-lg border border-red-300 bg-white text-red-800 font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:bg-red-100"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Check</span>
          </button>
        </div>
      </div>
    );
  }

  // Top-level deployed window with real browser beforeinstallprompt event ready:
  if (isInstallable) {
    return (
      <>
        <div className={compact ? 'inline-flex items-center gap-1.5' : 'space-y-2 w-full'}>
          <div className={compact ? 'inline-flex items-center gap-1.5' : 'flex flex-wrap gap-2'}>
            <button
              type="button"
              onClick={() => install()}
              className={
                compact
                  ? 'inline-flex items-center gap-1.5 rounded-lg bg-[#16C5AC] px-3 py-2 text-xs font-bold text-[#102139] hover:bg-[#13b099] transition-colors shadow-xs'
                  : 'flex-1 min-w-[160px] h-11 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#13b099] transition-colors shadow-sm px-3'
              }
            >
              <img src={iconSrc} alt={resolvedAppName} className="w-4 h-4 rounded-sm shrink-0" />
              <Download className="w-4 h-4 shrink-0" />
              <span>{label || `Install ${meta.shortName}`}</span>
            </button>
            {!compact && (
              <button
                type="button"
                onClick={() => {
                  setShortcutFeedback('');
                  setShowShortcutModal(true);
                }}
                className={
                  darkSurface
                    ? 'h-11 px-3.5 rounded-xl border border-white/25 bg-white/10 text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-white/20 transition-colors'
                    : 'h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-[#102139] font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-slate-50 transition-colors'
                }
              >
                <BookmarkPlus className="w-4 h-4 text-[#16C5AC] shrink-0" />
                <span>Create Shortcut</span>
              </button>
            )}
          </div>
          {!compact && installFeedback && (
            <div className="px-3 py-2 rounded-xl text-[11px] font-medium flex items-center gap-1.5 border bg-slate-50 border-slate-200 text-slate-600">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>{installFeedback.text}</span>
            </div>
          )}
        </div>

        {showShortcutModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4" onClick={() => setShowShortcutModal(false)}>
            <div
              className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-4 text-[#102139]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <img src={iconSrc} alt={resolvedAppName} className="w-11 h-11 rounded-2xl shadow-sm border border-slate-200 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-[#102139] truncate">Create {meta.shortName} Shortcut</h3>
                    <p className="text-[11px] text-slate-500">Add to Home Screen or Desktop for 1-tap access</p>
                  </div>
                </div>
                <button type="button" onClick={() => setShowShortcutModal(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={async () => {
                    await install();
                    setShowShortcutModal(false);
                  }}
                  className="w-full h-11 rounded-xl bg-[#16C5AC] text-[#102139] font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#13b099]"
                >
                  <Download className="w-4 h-4" />
                  <span>Install App &amp; Add Home Screen Shortcut</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDesktopShortcut}
                  className="w-full h-10 rounded-xl border border-slate-300 bg-slate-50 text-[#102139] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-slate-100"
                >
                  <BookmarkPlus className="w-4 h-4 text-[#16C5AC]" />
                  <span>Download Desktop Shortcut (.url)</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white text-[#102139] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-slate-50"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-[#16C5AC]" />}
                  <span>{copiedLink ? 'Direct App URL Copied!' : 'Copy Direct App URL'}</span>
                </button>
              </div>

              {shortcutFeedback && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
                  {shortcutFeedback}
                </div>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  // Top-level browser without automatic prompt event (iOS Safari, Firefox, or Chrome prompt not fired/dismissed):
  const fallbackLabel = isIOS
    ? `Install ${meta.shortName} on iPhone`
    : isAndroid
    ? `Install ${meta.shortName} on Phone`
    : `Install ${meta.shortName} App`;

  return (
    <>
      <div className={compact ? 'inline-block' : 'space-y-2 w-full'}>
        <div className={compact ? 'inline-block' : 'flex flex-wrap gap-2'}>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className={
              compact
                ? darkSurface
                  ? 'inline-flex items-center gap-1.5 rounded-lg bg-[#16C5AC]/20 border border-[#16C5AC]/50 px-3 py-2 text-xs font-semibold text-white hover:bg-[#16C5AC]/30 transition-colors'
                  : 'inline-flex items-center gap-1.5 rounded-lg bg-[#16C5AC]/15 border border-[#16C5AC]/40 px-3 py-2 text-xs font-semibold text-[#102139] hover:bg-[#16C5AC]/25 transition-colors'
                : darkSurface
                ? 'flex-1 min-w-[160px] h-11 rounded-xl border border-[#16C5AC]/50 bg-[#16C5AC]/15 text-white font-semibold text-xs flex items-center justify-center gap-2 hover:bg-[#16C5AC]/25 transition-colors px-3'
                : 'flex-1 min-w-[160px] h-11 rounded-xl border border-[#16C5AC] bg-[#16C5AC]/10 text-[#102139] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-[#16C5AC]/20 transition-colors px-3'
            }
          >
            <img src={iconSrc} alt={resolvedAppName} className="w-4 h-4 rounded-sm shrink-0" />
            {isIOS || isAndroid ? (
              <Smartphone className="w-4 h-4 text-[#16C5AC] shrink-0" />
            ) : (
              <Monitor className="w-4 h-4 text-[#16C5AC] shrink-0" />
            )}
            <span>{label || fallbackLabel}</span>
          </button>

          {!compact && (
            <button
              type="button"
              onClick={() => {
                setShortcutFeedback('');
                setShowShortcutModal(true);
              }}
              className={
                darkSurface
                  ? 'h-11 px-3.5 rounded-xl border border-white/25 bg-white/10 text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-white/20 transition-colors'
                  : 'h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-[#102139] font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-slate-50 transition-colors'
              }
            >
              <BookmarkPlus className="w-4 h-4 text-[#16C5AC] shrink-0" />
              <span>Create Shortcut</span>
            </button>
          )}
        </div>

        {!compact && installFeedback && (
          <div
            className={`px-3 py-2 rounded-xl text-[11px] font-medium flex items-center gap-1.5 border ${
              installFeedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>{installFeedback.text}</span>
          </div>
        )}
      </div>

      {showShortcutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4" onClick={() => setShowShortcutModal(false)}>
          <div
            className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-4 text-[#102139]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <img src={iconSrc} alt={resolvedAppName} className="w-11 h-11 rounded-2xl shadow-sm border border-slate-200 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-[#102139] truncate">Create {meta.shortName} Shortcut</h3>
                  <p className="text-[11px] text-slate-500">Add a 1-tap shortcut to your phone or desktop</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowShortcutModal(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-1.5 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <p className="font-semibold text-[#102139] flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-[#16C5AC]" />
                  iPhone / iPad Home Screen Shortcut (Safari):
                </p>
                <p>1. Open this link in <strong>Safari</strong>.</p>
                <p>2. Tap <strong>Share</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong>.</p>
              </div>
            ) : isAndroid ? (
              <div className="space-y-1.5 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <p className="font-semibold text-[#102139] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#16C5AC]" />
                  Android Home Screen Shortcut (Chrome):
                </p>
                <p>1. Open Chrome&apos;s <strong>⋮ Menu</strong> (top-right).</p>
                <p>2. Tap <strong>Add to Home screen</strong> → <strong>Create shortcut</strong> / <strong>Install</strong>.</p>
              </div>
            ) : (
              <div className="space-y-1.5 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <p className="font-semibold text-[#102139] flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-[#16C5AC]" />
                  Desktop Shortcut (Chrome / Edge):
                </p>
                <p>1. Open browser <strong>⋮ Menu → Cast, save, and share → Create shortcut...</strong></p>
                <p>2. Or click <strong>Download Desktop Shortcut (.url)</strong> below to save a direct desktop launcher.</p>
              </div>
            )}

            <div className="space-y-2">
              {!isIOS && !isAndroid && (
                <button
                  type="button"
                  onClick={handleDownloadDesktopShortcut}
                  className="w-full h-11 rounded-xl bg-[#102139] text-white font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#193256]"
                >
                  <BookmarkPlus className="w-4 h-4 text-[#16C5AC]" />
                  <span>Download Desktop Shortcut (.url)</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white text-[#102139] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-slate-50"
              >
                {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-[#16C5AC]" />}
                <span>{copiedLink ? 'Direct App URL Copied!' : `Copy ${meta.shortName} Direct Link`}</span>
              </button>
            </div>

            {shortcutFeedback && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
                {shortcutFeedback}
              </div>
            )}
          </div>
        </div>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4" onClick={() => setShowGuide(false)}>
          <div
            className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-4 text-[#102139]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <img src={iconSrc} alt={resolvedAppName} className="w-12 h-12 rounded-2xl shadow-sm border border-slate-200 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-[#102139] truncate">Install {resolvedAppName}</h3>
                  <p className="text-[11px] text-slate-500">
                    Adds <strong>{meta.shortName}</strong> shortcut with its FLEDX logo
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {diagnostics.checked && (
              <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${diagnostics.secureContext ? 'text-emerald-600' : 'text-red-500'}`} />
                  <span>HTTPS Context</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${diagnostics.manifestOk ? 'text-emerald-600' : 'text-red-500'}`} />
                  <span>Manifest 200</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${diagnostics.iconsOk ? 'text-emerald-600' : 'text-red-500'}`} />
                  <span>App Icons Ready</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${diagnostics.swOk ? 'text-emerald-600' : 'text-red-500'}`} />
                  <span>Service Worker</span>
                </div>
              </div>
            )}

            {isIOS ? (
              <div className="space-y-2 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <p className="font-semibold text-[#102139] flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-[#16C5AC]" />
                  iPhone / iPad (Safari):
                </p>
                <p>1. Open this link in <strong>Safari</strong> (not WhatsApp or in-app browsers).</p>
                <p>2. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</p>
                <p>3. Scroll down and tap <strong>Add to Home Screen</strong> → tap <strong>Add</strong> for <strong>{meta.shortName}</strong>.</p>
              </div>
            ) : isAndroid ? (
              <div className="space-y-2.5 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <p className="font-semibold text-[#102139] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#16C5AC]" />
                  Android Phone (Google Chrome):
                </p>
                <p>1. Open this link in <strong>Google Chrome</strong> (not inside WhatsApp / Telegram).</p>
                <p>2. Tap Chrome&apos;s <strong>3-dots menu (⋮)</strong> at the top-right.</p>
                <p>3. Tap <strong>Add to Home screen</strong> → <strong>Install</strong> to add <strong>{meta.shortName}</strong>.</p>
              </div>
            ) : (
              <div className="space-y-2 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <p className="font-semibold text-[#102139] flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-[#16C5AC]" />
                  Desktop Install (Chrome / Edge):
                </p>
                <p>1. Look for the <strong>Install app</strong> icon in the right side of the browser address bar.</p>
                <p>2. Or open Chrome <strong>⋮ Menu → Cast, save, and share → Install {resolvedAppName}</strong>.</p>
                <p className="text-[11px] text-slate-500">
                  Note: If you recently dismissed the Chrome prompt or already installed this app, Chrome temporarily hides the automatic popup.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="flex-1 h-10 px-3 rounded-xl bg-[#102139] text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-[#193256]"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16C5AC]" /> : <Copy className="w-3.5 h-3.5 text-[#16C5AC]" />}
                <span>{copiedLink ? 'Direct Link Copied!' : `Copy ${meta.shortName} Link`}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached app active</span>
    </div>
  );
};
