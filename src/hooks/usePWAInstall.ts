import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __fledxInstallPrompt?: BeforeInstallPromptEvent | null;
    __fledxSwStatus?: { ok: boolean; scope?: string; error?: string };
  }
}

export type InstallResult =
  | { status: 'accepted' }
  | { status: 'dismissed' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

export interface PwaDiagnostics {
  checked: boolean;
  secureContext: boolean;
  manifestOk: boolean;
  manifestError?: string;
  iconsOk: boolean;
  swOk: boolean;
  swError?: string;
  authCookieIssue: boolean;
}

function detectActualIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function detectInAppBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /whatsapp|fban|fbav|fb_iab|instagram|telegram|micromessenger|line\/|snapchat|; wv\)/i.test(ua);
}

function detectActualStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneDisplay =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches;
  const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return standaloneDisplay || iosStandalone;
}

export function usePWAInstall(appId = 'rider') {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__fledxInstallPrompt) {
      return window.__fledxInstallPrompt;
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectActualStandalone());
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState<boolean>(() => detectActualIframe());
  const [isInAppBrowser, setIsInAppBrowser] = useState<boolean>(() => detectInAppBrowser());
  const [installFeedback, setInstallFeedback] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [diagnostics, setDiagnostics] = useState<PwaDiagnostics>({
    checked: false,
    secureContext: typeof window !== 'undefined' ? window.isSecureContext : true,
    manifestOk: true,
    iconsOk: true,
    swOk: true,
    authCookieIssue: false,
  });

  const runReadinessCheck = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const inFrame = detectActualIframe();
    setIsInIframe(inFrame);
    setIsInAppBrowser(detectInAppBrowser());
    if (inFrame) return;

    const secureContext = window.isSecureContext;
    let manifestOk = false;
    let iconsOk = false;
    let manifestError: string | undefined;
    let authCookieIssue = false;

    try {
      const manifestRes = await fetch(`/${appId}/manifest.webmanifest`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const contentType = String(manifestRes.headers.get('content-type') || '').toLowerCase();
      const redirectedCrossOrigin =
        manifestRes.redirected && !manifestRes.url.startsWith(window.location.origin);

      if (redirectedCrossOrigin || manifestRes.status === 401 || manifestRes.status === 403) {
        authCookieIssue = true;
        manifestError =
          'Browser authentication or cookie permission is required to load the app manifest. Open the app tab directly, allow cookies/sign-in, and retry.';
      } else if (!manifestRes.ok) {
        manifestError = `Manifest request returned HTTP ${manifestRes.status}.`;
      } else if (!contentType.includes('json')) {
        authCookieIssue = contentType.includes('html');
        manifestError = authCookieIssue
          ? 'Browser returned a cookie or sign-in page instead of the app manifest JSON. Complete verification and reload.'
          : `Invalid manifest MIME type (${contentType || 'unknown'}).`;
      } else {
        const parsed = await manifestRes.json();
        if (!parsed || !parsed.start_url || !Array.isArray(parsed.icons) || parsed.icons.length === 0) {
          manifestError = 'App manifest is missing required start_url or icons.';
        } else {
          manifestOk = true;
          try {
            const iconChecks = await Promise.all(
              parsed.icons.map(async (ic: { src?: string }) => {
                const iconUrl = String(ic?.src || '').trim();
                if (!iconUrl) return { ok: false, src: '(empty)', status: 400 };
                const res = await fetch(iconUrl, { credentials: 'include', cache: 'no-store' });
                return { ok: res.ok, src: iconUrl, status: res.status };
              })
            );
            const failed = iconChecks.find((c) => !c.ok);
            iconsOk = !failed;
            if (failed) {
              manifestError = `App icon ${failed.src} returned HTTP ${failed.status}.`;
              manifestOk = false;
            }
          } catch {
            iconsOk = false;
            manifestError = 'Failed to load PWA icon assets.';
            manifestOk = false;
          }
        }
      }
    } catch (err) {
      manifestError = err instanceof Error ? err.message : 'Unable to fetch app manifest.';
    }

    let swOk = true;
    let swError: string | undefined;
    if (!('serviceWorker' in navigator)) {
      swOk = false;
      swError = 'Service Worker is not supported in this browser.';
    } else if (window.__fledxSwStatus && !window.__fledxSwStatus.ok) {
      swOk = false;
      swError = window.__fledxSwStatus.error;
    } else {
      try {
        const targetScope = `/${appId}/`;
        let reg = await navigator.serviceWorker.getRegistration(targetScope);
        if (!reg) {
          // Ensure registration completes before marking SW unavailable on cold boot
          reg = await navigator.serviceWorker.register(`/${appId}/sw.js`, { scope: targetScope });
        }
        swOk = Boolean(reg && (reg.active || reg.installing || reg.waiting));
        if (!swOk) {
          swOk = Boolean(window.__fledxSwStatus?.ok);
          if (!swOk && window.__fledxSwStatus?.error) swError = window.__fledxSwStatus.error;
        }
      } catch (err) {
        swOk = false;
        swError = err instanceof Error ? err.message : 'Service Worker status check failed.';
      }
    }

    setDiagnostics({
      checked: true,
      secureContext,
      manifestOk,
      manifestError,
      iconsOk,
      swOk,
      swError,
      authCookieIssue,
    });
  }, [appId]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const checkStandalone = () => setIsInstalled(detectActualStandalone());
    checkStandalone();

    mediaQuery.addEventListener?.('change', checkStandalone);
    const inFrame = detectActualIframe();
    setIsInIframe(inFrame);
    setIsInAppBrowser(detectInAppBrowser());

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));

    if (window.__fledxInstallPrompt) {
      setDeferredPrompt(window.__fledxInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__fledxInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
      setInstallFeedback(null);
    };

    const handleEarlyCaptured = () => {
      if (window.__fledxInstallPrompt) {
        setDeferredPrompt(window.__fledxInstallPrompt);
      }
    };

    const handleConsumed = () => {
      if (!window.__fledxInstallPrompt) {
        setDeferredPrompt(null);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__fledxInstallPrompt = null;
      setInstallFeedback({ type: 'success', text: 'App installed! Launch FLEDX from your Home Screen.' });
    };

    const handleSwStatus = () => {
      runReadinessCheck().catch(() => {});
    };

    const handleVisibilityOrFocus = () => {
      checkStandalone();
      if (window.__fledxInstallPrompt) {
        setDeferredPrompt(window.__fledxInstallPrompt);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('fledx-install-ready', handleEarlyCaptured);
    window.addEventListener('fledx-install-consumed', handleConsumed);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('fledx-sw-status', handleSwStatus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    if (!inFrame) {
      runReadinessCheck().catch(() => {});
    }

    return () => {
      mediaQuery.removeEventListener?.('change', checkStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('fledx-install-ready', handleEarlyCaptured);
      window.removeEventListener('fledx-install-consumed', handleConsumed);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('fledx-sw-status', handleSwStatus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [runReadinessCheck]);

  const install = async (): Promise<InstallResult> => {
    const promptObj = deferredPrompt || window.__fledxInstallPrompt;
    if (!promptObj) {
      return { status: 'unavailable' };
    }
    try {
      await promptObj.prompt();
      const choice = await promptObj.userChoice;
      setDeferredPrompt(null);
      window.__fledxInstallPrompt = null;
      window.dispatchEvent(new CustomEvent('fledx-install-consumed'));
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        setInstallFeedback({ type: 'success', text: 'App installed! Launch it from your Home Screen or App Launcher.' });
        return { status: 'accepted' };
      }
      // Explicitly handle cancellation without claiming installation success
      setInstallFeedback({
        type: 'info',
        text: 'Installation cancelled. You can tap Install App again or install from the Chrome menu (⋮).',
      });
      return { status: 'dismissed' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Browser install prompt could not open.';
      setInstallFeedback({ type: 'error', text: msg });
      return { status: 'error', message: msg };
    }
  };

  return {
    isInstallable: !!(deferredPrompt || (typeof window !== 'undefined' && window.__fledxInstallPrompt)),
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    isInAppBrowser,
    installFeedback,
    diagnostics,
    recheckReadiness: runReadinessCheck,
    clearInstallFeedback: () => setInstallFeedback(null),
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
