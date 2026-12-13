const fs = require('fs');
const path = require('path');

const apps = [
  { id: 'rider', name: 'FLEDX Rider App', short: 'FLEDX Rider', theme: '#142B3C', orientation: 'portrait' },
  { id: 'mechanic', name: 'FLEDX Mechanic App', short: 'FLEDX Mech', theme: '#1C1917', orientation: 'portrait' },
  { id: 'forms', name: 'FLEDX Fleet Forms', short: 'FLEDX Forms', theme: '#1E1B4B', orientation: 'any' },
  { id: 'admin', name: 'FLEDX Admin Panel', short: 'FLEDX Admin', theme: '#102139', orientation: 'any' },
];

const publicDir = path.resolve(process.cwd(), 'public');

// Clean up deprecated standalone oil-mechanic folder if present
const legacyOilDir = path.join(publicDir, 'oil-mechanic');
if (fs.existsSync(legacyOilDir)) {
  fs.rmSync(legacyOilDir, { recursive: true, force: true });
}

apps.forEach((app) => {
  const appDir = path.join(publicDir, app.id);
  const iconsDir = path.join(appDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });

  // 1. Web App Manifest
  const manifest = {
    id: `/${app.id}/`,
    name: app.name,
    short_name: app.short,
    start_url: `/${app.id}/`,
    scope: `/${app.id}/`,
    display: 'standalone',
    orientation: app.orientation,
    background_color: '#FFFFFF',
    theme_color: app.theme,
    icons: [
      {
        src: `/${app.id}/icons/${app.id}-192.png`,
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: `/${app.id}/icons/${app.id}-512.png`,
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: `/${app.id}/icons/${app.id}-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  fs.writeFileSync(
    path.join(appDir, 'manifest.webmanifest'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  // 2. Scoped Service Worker — caches ONLY static assets, never APIs/auth/PINs/private files
  const swContent = `const CACHE_NAME = 'fledx-pwa-${app.id}-v6';
const STATIC_PRECACHE = [
  '/offline.html',
  '/${app.id}/icons/${app.id}-192.png',
  '/${app.id}/icons/${app.id}-512.png',
  '/${app.id}/icons/${app.id}.svg'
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
        .filter((k) => k.startsWith('fledx-pwa-${app.id}-') && k !== CACHE_NAME)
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
`;

  fs.writeFileSync(path.join(appDir, 'sw.js'), swContent, 'utf-8');

  // 3. Copy PNG & SVG icons from /public/icons/ into /public/<app>/icons/
  ['192', '512', 'maskable-512', '180'].forEach((size) => {
    const srcIconName = `${app.id}-${size}.png`;
    const destIconName = `${app.id}-${size}.png`;
    const srcPath = path.join(publicDir, 'icons', srcIconName);
    const destPath = path.join(iconsDir, destIconName);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, destPath);
    } else {
      const fallbackSrc = path.join(publicDir, 'icons', `rider-${size}.png`);
      if (fs.existsSync(fallbackSrc)) {
        fs.copyFileSync(fallbackSrc, destPath);
      }
    }
  });

  const svgSrc = path.join(publicDir, 'icons', `${app.id}.svg`);
  const svgDest = path.join(iconsDir, `${app.id}.svg`);
  if (fs.existsSync(svgSrc)) {
    fs.copyFileSync(svgSrc, svgDest);
  } else if (fs.existsSync(path.join(publicDir, 'icons', 'rider.svg'))) {
    fs.copyFileSync(path.join(publicDir, 'icons', 'rider.svg'), svgDest);
  }

  console.log(`Generated PWA assets for ${app.id}`);
});
console.log('All 4 official FLEDX PWA assets generated successfully.');
