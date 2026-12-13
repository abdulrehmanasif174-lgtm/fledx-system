import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __fledxSwStatus?: { ok: boolean; scope?: string; error?: string };
  }
}

function resolveCurrentAppKey(): string {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const mode = (params.get('app') || '').toLowerCase();

  if (path.startsWith('/forms') || hash.startsWith('#/forms') || mode === 'forms') return 'forms';
  if (path.startsWith('/admin') || hash.startsWith('#/admin') || mode === 'admin') return 'admin';
  if (
    path.startsWith('/mechanic') ||
    path.startsWith('/oil-mechanic') ||
    hash.startsWith('#/mechanic') ||
    hash.startsWith('#/oil-mechanic') ||
    mode === 'mechanic' ||
    mode === 'oil-mechanic'
  ) {
    return 'mechanic';
  }
  if (path.startsWith('/code') || path.startsWith('/setup') || hash.startsWith('#/code') || mode === 'code') return 'code';
  return 'rider';
}

async function initServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    window.__fledxSwStatus = { ok: false, error: 'Service Workers are not supported in this browser.' };
    window.dispatchEvent(new CustomEvent('fledx-sw-status'));
    return;
  }

  const p = window.location.pathname.toLowerCase();
  // Unify legacy /oil-mechanic URL directly into unified Mechanic App Oil tab
  if (p.startsWith('/oil-mechanic')) {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('tab')) params.set('tab', 'oil');
    window.history.replaceState(null, '', `/mechanic/?${params.toString()}${window.location.hash}`);
  }

  const appKey = resolveCurrentAppKey();
  const swAppKey = appKey === 'code' ? 'admin' : appKey;
  const scopedSwUrl = `/${swAppKey}/sw.js`;
  const scopedScope = `/${swAppKey}/`;

  try {
    // Normalize bare /rider or / to /rider/ so start_url and scope match cleanly
    const currentPath = window.location.pathname.toLowerCase();
    if (currentPath === '/' || currentPath === `/${swAppKey}`) {
      window.history.replaceState(null, '', `${scopedScope}${window.location.search}${window.location.hash}`);
    }

    // Remove stale registrations from different scopes (e.g. legacy / or /oil-mechanic/)
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs
        .filter((reg) => {
          try {
            const regPath = new URL(reg.scope).pathname;
            return regPath !== scopedScope;
          } catch {
            return true;
          }
        })
        .map((reg) => reg.unregister().catch(() => false))
    );

    const reg = await navigator.serviceWorker.register(scopedSwUrl, { scope: scopedScope });
    reg.update().catch(() => {});

    const notifyReady = () => {
      window.__fledxSwStatus = { ok: true, scope: reg.scope || scopedScope };
      window.dispatchEvent(new CustomEvent('fledx-sw-status'));
    };

    if (reg.active) {
      notifyReady();
    } else {
      const installing = reg.installing || reg.waiting;
      if (installing) {
        installing.addEventListener('statechange', () => {
          if (installing.state === 'activated' || installing.state === 'installed') {
            notifyReady();
          }
        });
      }
      Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]).then(() => notifyReady());
    }

    navigator.serviceWorker.addEventListener('controllerchange', notifyReady);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Service Worker registration blocked by browser policy or cookies.';
    window.__fledxSwStatus = { ok: false, scope: scopedScope, error: msg };
    window.dispatchEvent(new CustomEvent('fledx-sw-status'));
  }
}

initServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
