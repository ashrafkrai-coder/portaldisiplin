# Portal Disiplin (Pelbagai Pengguna) – Unit Disiplin SMK Taman Medan

PWA dashboard pautan Google Drive untuk seluruh unit. Backend: Google Sheet + Google Apps Script.

## Peranan

| | Admin (Ketua Unit) | Ahli (guru unit) |
|---|---|---|
| Lihat pautan | Semua | Hanya pautan bertanda "Semua ahli unit" |
| Tambah / ubah / susun / padam pautan | ✅ | ❌ |
| Tetapkan pautan "🔒 Admin sahaja" | ✅ | ❌ |
| Luluskan, tolak, gantung, padam pengguna | ✅ | ❌ |
| Set semula kata laluan pengguna | ✅ | ❌ |
| Jadikan / turunkan admin | ✅ | ❌ |
| Lihat Log Aktiviti | ✅ | ❌ |
| Tukar nama & kata laluan sendiri | ✅ | ✅ |

Menu pautan **dikongsi** oleh semua ahli (satu senarai untuk seluruh unit). Pautan sensitif
(cth. Kes Berat & Buli, Laporan Polis) pada asalnya ditanda "Admin sahaja".
Pautan itu **tidak dihantar langsung** ke peranti ahli — bukan sekadar disembunyikan di skrin.

## Aliran pendaftaran

1. **Akaun pertama** (Ketua Unit) mendaftar dengan `KOD_ADMIN` → terus jadi admin.
2. **Ahli lain** mendaftar dengan `KOD_UNIT` → status **Menunggu**.
3. Admin buka tab **Pengguna** → **Lulus** (atau Tolak). Ahli kemudian boleh log masuk.

Kod diberi kepada ahli secara lisan / WhatsApp unit. Tanpa kelulusan admin, kod sahaja tidak cukup.

## Pemasangan

### 1. Backend (±5 minit)
1. Buat Google Sheet baru (cth: "Portal Disiplin DB") → **Extensions → Apps Script**.
2. Tampal seluruh `code.gs`.
3. Ubah **dua** kod dalam `CONFIG`: `KOD_ADMIN` dan `KOD_UNIT` (mesti berbeza).
4. Pilih fungsi **setup** → **Run** → **Allow**.
5. **Deploy → New deployment → Web app** · Execute as: **Me** · Who has access: **Anyone**.
6. Salin URL berakhir `/exec`.

> Selepas mengubah `code.gs`: **Deploy → Manage deployments → pensel → New version → Deploy**.

### 2. Hos PWA (mesti HTTPS)
Muat naik semua fail (kekal folder `icons/`) ke GitHub Pages / Netlify / Cloudflare Pages.

### 3. Mula guna
1. **Ketua Unit** dahulu: buka apl → tampal URL `/exec` → tab Daftar → guna `KOD_ADMIN`.
2. Tab **Urus Menu** → ketik setiap pautan, tampal URL Google Drive; tetapkan Akses (Semua / Admin sahaja).
3. Beri URL apl + `KOD_UNIT` kepada guru unit. Mereka daftar, anda luluskan dalam tab **Pengguna**.
4. **iPhone:** Safari → Kongsi → **Tambah ke Skrin Utama**. **Android:** menu ⋮ → **Pasang apl**.

## Keselamatan

- Kata laluan disimpan sebagai hash bergaram; token sesi juga di-hash. Sesi 30 hari.
- Semua semakan peranan dibuat di **pelayan**, bukan di skrin. Ahli tidak boleh memanggil tindakan admin.
- Kunci 10 minit selepas 5 percubaan salah — **dikira setiap emel**, jadi seorang pengguna tidak mengunci orang lain.
  Kod pendaftaran juga dikunci selepas 5 percubaan salah.
- Menggantung / memadam pengguna dan menetapkan semula kata laluan menamatkan sesi mereka serta-merta.
- Admin tunggal tidak boleh menggantung, memadam atau menurunkan taraf dirinya sendiri.
- Sheet **Log** merekod pendaftaran, log masuk (berjaya/gagal), ubah menu dan tindakan admin.

## Perkara yang perlu anda tahu

- **Pemilik Google Sheet boleh melihat semua sheet** (termasuk yang tersembunyi). Jangan kongsi Sheet backend ini kepada sesiapa.
  Sebaiknya Sheet dimiliki oleh akaun Ketua Unit atau akaun sekolah.
- Portal hanya menyimpan **pautan**. Kebenaran akses fail kekal ditentukan oleh tetapan kongsi Google Drive — tetapkan folder
  kes & rekod murid kepada **Restricted** dan kongsi kepada individu tertentu sahaja (PDPA). Pautan "Admin sahaja"
  menyembunyikan pautan dalam portal, tetapi sesiapa yang diberi pautan Drive itu secara terus masih boleh membukanya.
- Jangan simpan nama / No. KP murid dalam Google Sheet backend ini.
- Had 30 pengguna dan 150 pautan (boleh diubah dalam `CONFIG`).

## Kecemasan

| Masalah | Penyelesaian (Apps Script → pilih fungsi → Run) |
|---|---|
| Admin terkunci keluar / terpadam | Ubah `EMEL` dalam `pulihAdmin()` kepada emel akaun itu, kemudian Run |
| Semua akaun hilang akses | `resetPengguna()` — padam semua akaun & sesi; akaun pertama yang daftar jadi admin semula (menu & log kekal) |
| Ahli lupa kata laluan | Admin: tab Pengguna → ketik nama → **Set semula kata laluan** (kata laluan sementara dipaparkan sekali) |

## Kemas kini apl
Ubah `VERSI` dalam `sw.js` (cth `portal-disiplin-multi-v2`) setiap kali anda mengubah fail apl.

## Fail
`index.html` (apl) · `code.gs` (backend) · `sw.js` (service worker) · `manifest.json` · `icons/`
