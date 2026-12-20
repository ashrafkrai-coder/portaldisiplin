/* Service Worker – Portal Disiplin
 * Naikkan nombor VERSI setiap kali anda mengubah fail apl supaya cache dikemas kini. */
const VERSI = 'portal-disiplin-multi-v4-kod-admin';
const SHELL = [
  './',
  'index.html',
  'manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSI)
      // Simpan satu demi satu: jika satu ikon tiada, SW tetap dipasang (addCache sebelum ini gagal semua).
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // Panggilan API (Apps Script) & permintaan luar tidak disentuh.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Halaman: rangkaian dahulu, jika luar talian guna salinan simpanan.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Hanya simpan jawapan yang berjaya (halaman ralat 404/500 tidak boleh menggantikan apl).
          if (res && res.ok) {
            const salin = res.clone();
            e.waitUntil(caches.open(VERSI).then((c) => c.put('index.html', salin)));
          }
          return res;
        })
        .catch(() => caches.match('index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Aset: guna cache dahulu, kemas kini di latar.
  e.respondWith(
    caches.match(req).then((cached) => {
      const rangkaian = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const salin = res.clone();
            e.waitUntil(caches.open(VERSI).then((c) => c.put(req, salin)));
          }
          return res;
        })
        // Tiada cache & tiada rangkaian: pulangkan ralat rangkaian yang sah (bukan undefined).
        .catch(() => cached || Response.error());
      return cached || rangkaian;
    })
  );
});
