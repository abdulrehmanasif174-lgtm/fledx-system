import fs from 'fs';
import path from 'path';

const apps = [
  { id: 'rider', name: 'FLEDX Rider App', short: 'FLEDX Rider', theme: '#142B3C' },
  { id: 'mechanic', name: 'FLEDX Mechanic App', short: 'FLEDX Mech', theme: '#1e293b' },
  { id: 'oil-mechanic', name: 'FLEDX Oil Mechanic', short: 'FLEDX Oil', theme: '#0f172a' },
  { id: 'forms', name: 'FLEDX Fleet Forms', short: 'FLEDX Forms', theme: '#0284c7' },
  { id: 'admin', name: 'FLEDX Admin Panel', short: 'FLEDX Admin', theme: '#0f172a' },
  { id: 'code', name: 'FLEDX Code Hub', short: 'FLEDX Code', theme: '#1e293b' }
];

const publicDir = path.resolve(process.cwd(), 'public');

apps.forEach(app => {
  const appDir = path.join(publicDir, app.id);
  const iconsDir = path.join(appDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });

  // 1. Manifest
  const manifest = {
    id: `/${app.id}/`,
    name: app.name,
    short_name: app.short,
    start_url: `/${app.id}/`,
    scope: `/${app.id}/`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: app.theme,
    icons: [
      {
        src: `/${app.id}/icons/${app.id}-192.png`,
        sizes: '192x192',
        type: 'image/png'
      },
      {
        src: `/${app.id}/icons/${app.id}-512.png`,
        sizes: '512x512',
        type: 'image/png'
      },
      {
        src: `/${app.id}/icons/${app.id}-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable'
      }
    ]
  };

  fs.writeFileSync(
    path.join(appDir, 'manifest.webmanifest'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  // 2. Service Worker
  const swContent = `const CACHE_NAME = 'fledx-${app.id}-v1';
const STATIC_ASSETS = [
  '/${app.id}/',
  '/index.html',
  '/${app.id}/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.includes('/api/') || url.pathname.includes('script.google.com')) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((networkResponse) => {
        return networkResponse;
      }).catch(() => {
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html') || caches.match('/offline.html');
        }
      });
    })
  );
});
`;

  fs.writeFileSync(path.join(appDir, 'sw.js'), swContent, 'utf-8');

  // 3. Copy icons from /public/icons/
  ['192', '512', 'maskable-512', '180'].forEach(size => {
    const srcIconName = `${app.id}-${size}.png`;
    const destIconName = size === '180' ? 'apple-touch-icon.png' : `${app.id}-${size}.png`;
    const srcPath = path.join(publicDir, 'icons', srcIconName);
    const destPath = path.join(iconsDir, destIconName);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, destPath);
    } else {
      // Fallback to rider icon or generic if missing
      const fallbackSrc = path.join(publicDir, 'icons', `rider-${size}.png`);
      if (fs.existsSync(fallbackSrc)) {
        fs.copyFileSync(fallbackSrc, destPath);
      }
    }
  });

  console.log(`Generated PWA assets for ${app.id}`);
});
console.log('All PWA assets generated successfully.');
