import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import {
  Bike,
  ClipboardList,
  Code2,
  Shield,
  Wrench,
} from 'lucide-react';

const AdminPanel = lazy(() => import('./components/AdminPanel.tsx'));
const DeploymentAndCodeHub = lazy(() => import('./components/DeploymentAndCodeHub.tsx'));
const FormsApp = lazy(() => import('./components/FormsApp.tsx'));
const RiderMobileApp = lazy(() => import('./components/RiderMobileApp.tsx'));
const MechanicPortal = lazy(() => import('./components/MechanicPortal.tsx'));

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected UI error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#102139] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#16C5AC] text-[#102139] flex items-center justify-center font-bold text-xl">
            F
          </div>
          <h1 className="font-display text-xl font-bold">FLEDX App Reload Needed</h1>
          <p className="text-xs text-slate-300 max-w-sm">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 h-10 rounded-xl bg-[#16C5AC] text-[#102139] text-xs font-bold"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export type AppMode = 'rider' | 'admin' | 'forms' | 'mechanic' | 'code';

function resolveStandaloneApp(): { app: AppMode; mechDefaultTab: 'dashboard' | 'oil' } {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const mode = (params.get('app') || '').toLowerCase();
  const tabParam = (params.get('tab') || '').toLowerCase();

  if (path.startsWith('/forms') || hash.startsWith('#/forms') || hash.startsWith('#forms') || mode === 'forms') {
    return { app: 'forms', mechDefaultTab: 'dashboard' };
  }
  if (path.startsWith('/admin') || hash.startsWith('#/admin') || hash.startsWith('#admin') || mode === 'admin') {
    return { app: 'admin', mechDefaultTab: 'dashboard' };
  }
  if (
    path.startsWith('/oil-mechanic') ||
    hash.startsWith('#/oil-mechanic') ||
    hash.startsWith('#oil-mechanic') ||
    mode === 'oil-mechanic'
  ) {
    return { app: 'mechanic', mechDefaultTab: 'oil' };
  }
  if (path.startsWith('/mechanic') || hash.startsWith('#/mechanic') || hash.startsWith('#mechanic') || mode === 'mechanic') {
    return { app: 'mechanic', mechDefaultTab: tabParam === 'oil' ? 'oil' : 'dashboard' };
  }
  if (path.startsWith('/code') || path.startsWith('/setup') || hash.startsWith('#/code') || hash.startsWith('#code') || mode === 'code') {
    return { app: 'code', mechDefaultTab: 'dashboard' };
  }
  return { app: 'rider', mechDefaultTab: 'dashboard' };
}

const APPS_META: Record<
  AppMode,
  {
    label: string;
    shortName: string;
    manifestKey: string;
    icon: React.ComponentType<{ className?: string }>;
    logo: string;
    path: string;
  }
> = {
  rider: {
    label: 'FLEDX Rider App',
    shortName: 'FLEDX Rider',
    manifestKey: 'rider',
    icon: Bike,
    logo: '/rider/icons/rider-192.png',
    path: '/rider/',
  },
  mechanic: {
    label: 'FLEDX Mechanic App',
    shortName: 'FLEDX Mech',
    manifestKey: 'mechanic',
    icon: Wrench,
    logo: '/mechanic/icons/mechanic-192.png',
    path: '/mechanic/',
  },
  forms: {
    label: 'FLEDX Fleet Forms',
    shortName: 'FLEDX Forms',
    manifestKey: 'forms',
    icon: ClipboardList,
    logo: '/forms/icons/forms-192.png',
    path: '/forms/',
  },
  admin: {
    label: 'FLEDX Admin Panel',
    shortName: 'FLEDX Admin',
    manifestKey: 'admin',
    icon: Shield,
    logo: '/admin/icons/admin-192.png',
    path: '/admin/',
  },
  code: {
    label: 'FLEDX Code Hub',
    shortName: 'FLEDX Admin',
    manifestKey: 'admin',
    icon: Code2,
    logo: '/admin/icons/admin-192.png',
    path: '/code/',
  },
};

export default function App() {
  const [resolved, setResolved] = useState<{ app: AppMode; mechDefaultTab: 'dashboard' | 'oil' }>(() =>
    resolveStandaloneApp()
  );
  const currentApp = resolved.app;

  useEffect(() => {
    const handleUrlChange = () => {
      setResolved(resolveStandaloneApp());
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  useEffect(() => {
    const meta = APPS_META[currentApp] || APPS_META.rider;
    document.title = `${meta.label} — FLEDX`;

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]') as HTMLMetaElement | null;
    if (appleTitle && appleTitle.content !== meta.shortName) {
      appleTitle.content = meta.shortName;
    }

    const ensureLink = (rel: string, href: string, type?: string, crossOrigin?: string) => {
      let el = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
      if (!el) {
        el = document.createElement('link');
        el.rel = rel;
        document.head.appendChild(el);
      }
      if (type && el.type !== type) el.type = type;
      if (crossOrigin) {
        if (el.getAttribute('crossorigin') !== crossOrigin) {
          el.setAttribute('crossorigin', crossOrigin);
        }
      } else {
        el.removeAttribute('crossorigin');
      }
      if (el.getAttribute('href') !== href) {
        el.href = href;
      }
    };

    ensureLink('manifest', `/${meta.manifestKey}/manifest.webmanifest`, undefined, 'use-credentials');
    ensureLink('apple-touch-icon', `/${meta.manifestKey}/icons/${meta.manifestKey}-180.png`);
    ensureLink('icon', `/${meta.manifestKey}/icons/${meta.manifestKey}.svg`, 'image/svg+xml');
  }, [currentApp]);

  return (
    <div className="relative min-h-screen bg-[#F5F7FA] text-[#102139] overflow-x-clip">
      {/* Strictly Isolated 4-App Container (Rider, Admin, Forms, Unified Mechanic) */}
      <AppErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#102139] text-white flex flex-col items-center justify-center gap-3 p-6">
              <div className="w-12 h-12 rounded-2xl bg-[#16C5AC] text-[#102139] flex items-center justify-center font-display font-extrabold text-xl">
                F
              </div>
              <p className="text-xs text-slate-300 font-medium tracking-wide">
                Loading {APPS_META[currentApp]?.label || 'FLEDX App'}...
              </p>
            </div>
          }
        >
          {currentApp === 'forms' && <FormsApp />}
          {currentApp === 'admin' && <AdminPanel />}
          {currentApp === 'mechanic' && <MechanicPortal defaultTab={resolved.mechDefaultTab} />}
          {currentApp === 'code' && <DeploymentAndCodeHub />}
          {currentApp === 'rider' && <RiderMobileApp />}
        </Suspense>
      </AppErrorBoundary>
    </div>
  );
}
