/**
 * ============================================================
 *  PORTAL UNIT DISIPLIN – SMK TAMAN MEDAN | Backend PELBAGAI PENGGUNA
 *  (Google Apps Script)
 * ============================================================
 *  PERANAN
 *   • admin  – Ketua Unit. Urus menu, luluskan/gantung/padam pengguna, lihat log.
 *   • ahli   – Guru unit. Lihat pautan yang dibenarkan sahaja.
 *
 *  ALIRAN PENDAFTARAN
 *   1. Akaun PERTAMA mendaftar dengan KOD_ADMIN  → terus jadi admin.
 *   2. Ahli lain mendaftar tanpa code             → terus jadi ahli (aktif).
 *
 *  CARA PASANG (sekali sahaja):
 *   1. Buat Google Sheet baru > Extensions > Apps Script > tampal fail ini.
 *   2. UBAH  CONFIG.KOD_ADMIN  kepada kod selamat sendiri.
 *   3. Pilih fungsi  setup  > Run  (beri kebenaran / Allow).
 *   4. Deploy > New deployment > Web app
 *        Execute as     : Me
 *        Who has access : Anyone
 *   5. Salin URL /exec → tampal dalam apl.
 *
 *  Selepas ubah kod: Deploy > Manage deployments > pensel > New version > Deploy
 *
 *  Sheet: Pengguna (tersembunyi) · Menu · Sesi (tersembunyi) · Log
 *  NOTA: Pemilik Google Sheet ini boleh melihat semua sheet. Jangan kongsi Sheet ini.
 * ============================================================
 */

const CONFIG = {
  KOD_ADMIN: 'SMKTM2024-ADMIN',  // GANTI dengan kod selamat sendiri. Hanya akaun pertama perlu kod ini.
  SPREADSHEET_ID: '',               // Isi dengan ID Sheet selepas deploy (atau buka dari dalam Sheet)
  SEKOLAH: 'SMK Taman Medan',
  SESI_HARI: 30,
  MAX_GAGAL: 5,                     // Percubaan salah (setiap emel) sebelum dikunci.
  KUNCI_SAAT: 600,                  // 10 minit.
  MAX_MENU: 200,                    // Dinaikkan dari 150 - lebih banyak pautan
  MAX_PENGGUNA: 50,                 // Dinaikkan dari 30 - lebih banyak pengguna
  MAX_LOG: 2000,
  MAX_FOTO_CHARS: 49000            // Had sel Google Sheet ialah 50,000 aksara
};

const SH = { PENGGUNA: 'Pengguna', MENU: 'Menu', SESI: 'Sesi', LOG: 'Log' };
const HDR = {
  Pengguna: ['id', 'nama', 'emel', 'salt', 'hash', 'peranan', 'status', 'dicipta', 'loginAkhir', 'foto'],
  Menu: ['id', 'kategori', 'tajuk', 'url', 'ikon', 'warna', 'susunan', 'akses'],
  Sesi: ['tokenHash', 'emel', 'tamat'],
  Log: ['masa', 'emel', 'tindakan', 'butiran']
};
const WARNA = ['blue', 'green', 'orange', 'red', 'purple', 'teal', 'pink', 'indigo', 'yellow', 'gray'];

// [kategori, tajuk, ikon, warna, akses]   akses: 'semua' | 'admin'
const MENU_ASAL = [
  ['Rekod Disiplin', 'Rekod Kesalahan Disiplin', '⚖️', 'red', 'semua'],
  ['Rekod Disiplin', 'Merit & Demerit', '📊', 'orange', 'semua'],
  ['Rekod Disiplin', 'Ponteng & Kehadiran', '🕘', 'indigo', 'semua'],
  ['Rekod Disiplin', 'Surat Amaran & Panggilan Ibu Bapa', '✉️', 'blue', 'semua'],
  ['Pengurusan Kes', 'Kes Berat & Buli', '🚨', 'red', 'admin'],
  ['Pengurusan Kes', 'Rujukan Kaunseling', '🤝', 'teal', 'semua'],
  ['Pengurusan Kes', 'Laporan Polis & Agensi', '🚔', 'indigo', 'admin'],
  ['Pengurusan Kes', 'Minit Mesyuarat Disiplin', '🗒️', 'gray', 'semua'],
  ['Operasi & Pemantauan', 'Rondaan Disiplin', '🚶', 'green', 'semua'],
  ['Operasi & Pemantauan', 'Pemeriksaan Beg & Pakaian', '🎒', 'orange', 'semua'],
  ['Operasi & Pemantauan', 'Murid Lewat Hadir', '⏰', 'yellow', 'semua'],
  ['Operasi & Pemantauan', 'Program Pencegahan', '📣', 'pink', 'semua'],
  ['Pentadbiran Unit', 'SSDM', '🖥️', 'blue', 'semua'],
  ['Pentadbiran Unit', 'Takwim Unit Disiplin', '📅', 'purple', 'semua'],
  ['Pentadbiran Unit', 'Jadual Guru Bertugas', '🧑‍🏫', 'teal', 'semua'],
  ['Pentadbiran Unit', 'Pengawas Sekolah', '🎖️', 'yellow', 'semua'],
  ['Pentadbiran Unit', 'Peraturan Sekolah', '📜', 'gray', 'semua'],
  ['Pentadbiran Unit', 'Laporan Bulanan & Tahunan', '📈', 'green', 'semua'],
  ['Pentadbiran Unit', 'Surat & Borang', '📄', 'pink', 'semua']
];

/* ------------------------------------------------------------------ */
/*  Titik masuk Web App                                                */
/* ------------------------------------------------------------------ */

function doGet() {
  return out_({ ok: true, apl: 'Portal Disiplin (pelbagai pengguna)', sekolah: CONFIG.SEKOLAH, mesej: 'Backend aktif.' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return out_({ ok: false, ralat: 'Permintaan tidak sah.' });
  }
  if (!req || typeof req !== 'object' || Array.isArray(req) || typeof req.action !== 'string') {
    return out_({ ok: false, ralat: 'Permintaan tidak sah.' });
  }

  const lock = LockService.getScriptLock();
  let dikunci = false;
  try {
    try {
      lock.waitLock(20000);
      dikunci = true;
    } catch (_) {
      return out_({ ok: false, ralat: 'Pelayan sedang sibuk. Sila cuba sebentar lagi.' });
    }

    const tindakan = {
      status: status_,
      daftar: daftar_,
      log_masuk: logMasuk_,
      sesi: sesi_,
      log_keluar: logKeluar_,
      simpan_menu: simpanMenu_,
      kemas_profil: kemasProfil_,
      tukar_katalaluan: tukarKataLaluan_,
      foto_profil: fotoProfil_,
      senarai_pengguna: senaraiPengguna_,
      kemas_pengguna: kemasPengguna_,
      senarai_log: senaraiLog_
    };
    const fn = Object.prototype.hasOwnProperty.call(tindakan, req.action) ? tindakan[req.action] : null;
    if (!fn) return out_({ ok: false, ralat: 'Tindakan tidak dikenali.' });
    return out_(fn(req));
  } catch (err) {
    if (err instanceof Ralat_) return out_({ ok: false, ralat: err.message, kod: err.kod });
    console.error(err);
    return out_({ ok: false, ralat: 'Ralat pelayan. Cuba lagi sebentar.' });
  } finally {
    if (dikunci) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Tindakan awam                                                      */
/* ------------------------------------------------------------------ */

function status_() {
  return { ok: true, adaDaftar: bilPengguna_() > 0, sekolah: CONFIG.SEKOLAH };
}

function daftar_(r) {
  const bil = bilPengguna_();
  const pertama = bil === 0;

  const nama = teks_(r.nama, 60);
  const emel = String(r.emel || '').trim().toLowerCase();
  const kl = String(r.katalaluan || '');
  if (!nama) throw new Ralat_('Sila isi nama.');
  if (emel.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emel)) throw new Ralat_('Format emel tidak sah.');
  if (kl.length < 8 || !kl.trim()) throw new Ralat_('Kata laluan minimum 8 aksara dan bukan ruang kosong.');
  if (kl.length > 200) throw new Ralat_('Kata laluan terlalu panjang.');
  if (cariPengguna_(emel)) throw new Ralat_('Emel ini telah didaftarkan.');
  if (bil >= CONFIG.MAX_PENGGUNA) throw new Ralat_('Had bilangan pengguna telah dicapai.');

  if (pertama) {
    const kodSebenar = String(CONFIG.KOD_ADMIN || '').trim();
    if (!kodSebenar) throw new Ralat_('Kod admin belum ditetapkan. Hubungi admin sistem.');
    if (/^UBAH-KOD/i.test(kodSebenar)) throw new Ralat_('Sila tukar CONFIG.KOD_ADMIN kepada kod sebenar sebelum akaun pertama mendaftar.');
    if (!sama_(String(r.kod || '').trim(), kodSebenar)) throw new Ralat_('Kod admin tidak sah. Akaun pertama perlu masukkan KOD_ADMIN.');
  }

  const id = Utilities.getUuid();
  const salt = Utilities.getUuid();
  const peranan = pertama ? 'admin' : 'ahli';
  const status = 'aktif';
  const dicipta = new Date().toISOString();
  const hash = hashKl_(kl, salt);
  // 10 lajur sepadan dengan HDR.Pengguna (termasuk foto)
  tambahBaris_(jadual_(SH.PENGGUNA), [id, nama, emel, salt, hash, peranan, status, dicipta, '', '']);
  log_(emel, 'daftar', peranan + '/' + status);

  if (pertama) semaiMenu_();
  return sesiBaru_({ id: id, nama: nama, emel: emel, peranan: peranan, status: status, foto: '' });
}

function logMasuk_(r) {
  const emel = String(r.emel || '').trim().toLowerCase();
  const kl = String(r.katalaluan || '');
  if (emel.length > 150 || kl.length > 200) {
    throw new Ralat_('Emel atau kata laluan salah.');
  }
  const kunci = kunciMasuk_(emel);
  semakKunci_(kunci);
  const u = cariPengguna_(emel);
  // Hash tetap dikira walaupun emel tiada, supaya masa tindak balas tidak membocorkan akaun yang wujud.
  const sah = u ? sama_(hashKl_(kl, u.salt), u.hash) : (hashKl_(kl, 'tiada-akaun'), false);
  if (!sah) {
    gagal_(kunci);
    log_(teks_(emel, 120), 'log_masuk_gagal', '');
    throw new Ralat_('Emel atau kata laluan salah.');
  }
  resetGagal_(kunci);
  if (u.status === 'menunggu') throw new Ralat_('Akaun anda menunggu kelulusan admin.');
  if (u.status !== 'aktif') throw new Ralat_('Akaun anda digantung. Hubungi admin unit.');

  tulisSel_(jadual_(SH.PENGGUNA), u._row, HDR.Pengguna.indexOf('loginAkhir') + 1, new Date().toISOString());
  log_(u.emel, 'log_masuk', '');
  return sesiBaru_(u);
}

/* ------------------------------------------------------------------ */
/*  Tindakan pengguna log masuk                                        */
/* ------------------------------------------------------------------ */

function sesi_(r) {
  return paket_(sahkan_(r));
}

function logKeluar_(r) {
  const token = String(r.token || '');
  if (token.length < 20) return { ok: true };
  const h = sha_(token);
  const sh = jadual_(SH.SESI);
  padamBaris_(sh, baris_(sh).filter(function (x) { return x.tokenHash === h; }));
  return { ok: true };
}

function kemasProfil_(r) {
  const u = sahkan_(r);
  const nama = teks_(r.nama, 60);
  if (!nama) throw new Ralat_('Sila isi nama.');
  tulisSel_(jadual_(SH.PENGGUNA), u._row, HDR.Pengguna.indexOf('nama') + 1, nama);
  u.nama = nama;
  return { ok: true, pengguna: profilRingkas_(u) };
}

function tukarKataLaluan_(r) {
  const u = sahkan_(r);
  const lama = String(r.lama || '');
  const baru = String(r.baru || '');
  if (lama.length > 200 || baru.length > 200) throw new Ralat_('Kata laluan terlalu panjang.');

  const kunci = 'tukar:' + sha_(u.emel).slice(0, 20);
  semakKunci_(kunci);
  if (!sama_(hashKl_(lama, u.salt), u.hash)) {
    gagal_(kunci);
    throw new Ralat_('Kata laluan semasa salah.');
  }
  if (baru.length < 8 || !baru.trim()) throw new Ralat_('Kata laluan baru minimum 8 aksara dan bukan ruang kosong.');
  resetGagal_(kunci);
  tetapKl_(u, baru);

  // Tamatkan sesi lain milik pengguna ini; kekalkan peranti semasa.
  const semasa = sha_(String(r.token || ''));
  const ss = jadual_(SH.SESI);
  padamBaris_(ss, baris_(ss).filter(function (x) { return x.emel === u.emel && x.tokenHash !== semasa; }));
  log_(u.emel, 'tukar_kl', '');
  return { ok: true };
}

function fotoProfil_(r) {
  const u = sahkan_(r);
  if (r.foto != null && typeof r.foto !== 'string') throw new Ralat_('Format foto tidak sah.');
  const foto = String(r.foto || '');
  if (foto) {
    if (foto.length > CONFIG.MAX_FOTO_CHARS) throw new Ralat_('Saiz foto terlalu besar. Sila pilih foto yang lebih kecil.');
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(foto)) {
      throw new Ralat_('Format foto tidak sah.');
    }
  }
  tulisSel_(jadual_(SH.PENGGUNA), u._row, HDR.Pengguna.indexOf('foto') + 1, foto);
  u.foto = foto;
  return { ok: true, pengguna: profilRingkas_(u) };
}

/* ------------------------------------------------------------------ */
/*  Tindakan menu (admin sahaja untuk menulis)                         */
/* ------------------------------------------------------------------ */

function simpanMenu_(r) {
  const u = sahkan_(r, true);
  if (!Array.isArray(r.menu)) throw new Ralat_('Data menu tidak sah.');
  if (r.menu.length > CONFIG.MAX_MENU) throw new Ralat_('Terlalu banyak pautan (had ' + CONFIG.MAX_MENU + ').');

  const dipakai = Object.create(null);
  const bersih = [];
  r.menu.forEach(function (m, i) {
    if (!m || typeof m !== 'object') return;
    const tajuk = teks_(m.tajuk, 60);
    if (!tajuk) return;
    const asas = teks_(m.id, 40) || ('m' + Date.now().toString(36) + i);
    let id = asas;
    let cuba = i;
    while (dipakai[id]) {
      id = asas + '_' + cuba;
      cuba++;
    }
    dipakai[id] = true;
    bersih.push([
      id,
      teks_(m.kategori, 40) || 'Lain-lain',
      tajuk,
      urlBersih_(m.url),
      teks_(m.ikon, 12) || '🔗',
      WARNA.indexOf(m.warna) >= 0 ? m.warna : 'blue',
      bersih.length + 1,
      m.akses === 'admin' ? 'admin' : 'semua'
    ]);
  });

  const sh = jadual_(SH.MENU);
  const akhir = sh.getLastRow();
  if (akhir > 1) sh.getRange(2, 1, akhir - 1, HDR.Menu.length).clearContent();
  if (bersih.length) {
    const perlu = bersih.length + 1;
    if (perlu > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), perlu - sh.getMaxRows());
    sh.getRange(2, 1, bersih.length, HDR.Menu.length).setNumberFormat('@').setValues(bersih);
  }
  log_(u.emel, 'simpan_menu', bersih.length + ' pautan');
  return { ok: true, menu: ambilMenu_(u.peranan) };
}

/* ------------------------------------------------------------------ */
/*  Pengurusan pengguna (admin sahaja)                                 */
/* ------------------------------------------------------------------ */

function senaraiPengguna_(r) {
  sahkan_(r, true);
  return { ok: true, pengguna: senaraiRingkas_() };
}

function kemasPengguna_(r) {
  const admin = sahkan_(r, true);
  const emel = String(r.emel || '').trim().toLowerCase();
  const t = cariPengguna_(emel);
  if (!t) throw new Ralat_('Pengguna tidak dijumpai.');
  const diri = t.emel === admin.emel;
  const sh = jadual_(SH.PENGGUNA);
  const set = function (lajur, nilai) { tulisSel_(sh, t._row, HDR.Pengguna.indexOf(lajur) + 1, nilai); };
  const tindakan = String(r.tindakan || '');
  const hasil = {};

  switch (tindakan) {
    case 'lulus':
      if (t.status !== 'menunggu') throw new Ralat_('Akaun ini tidak menunggu kelulusan.');
      set('status', 'aktif');
      break;
    case 'tolak':
      if (t.status !== 'menunggu') throw new Ralat_('Akaun ini tidak menunggu kelulusan.');
      padamSatuBaris_(sh, t._row);
      batalSesi_(t.emel);
      break;
    case 'gantung':
      if (diri) throw new Ralat_('Anda tidak boleh menggantung akaun sendiri.');
      if (t.status !== 'aktif') throw new Ralat_('Hanya akaun aktif boleh digantung.');
      set('status', 'digantung');
      batalSesi_(t.emel);
      break;
    case 'aktifkan':
      if (t.status !== 'digantung') throw new Ralat_('Akaun ini tidak digantung.');
      set('status', 'aktif');
      resetGagal_(kunciMasuk_(t.emel));
      break;
    case 'jadi_admin':
      if (t.status !== 'aktif') throw new Ralat_('Hanya akaun aktif boleh dijadikan admin.');
      set('peranan', 'admin');
      break;
    case 'jadi_ahli':
      if (t.peranan !== 'admin') throw new Ralat_('Pengguna ini bukan admin.');
      if (t.status === 'aktif' && bilAdminAktif_() <= 1) throw new Ralat_('Mesti ada sekurang-kurangnya seorang admin.');
      set('peranan', 'ahli');
      break;
    case 'padam':
      if (diri) throw new Ralat_('Anda tidak boleh memadam akaun sendiri.');
      padamSatuBaris_(sh, t._row);
      batalSesi_(t.emel);
      break;
    case 'reset_kl': {
      if (diri) throw new Ralat_('Guna Tetapan > Tukar kata laluan untuk akaun anda sendiri.');
      const sementara = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      tetapKl_(t, sementara);
      batalSesi_(t.emel);
      resetGagal_(kunciMasuk_(t.emel));
      hasil.kataLaluanSementara = sementara;
      break;
    }
    default:
      throw new Ralat_('Tindakan tidak dikenali.');
  }
  log_(admin.emel, tindakan, t.emel);
  hasil.ok = true;
  hasil.pengguna = senaraiRingkas_();
  return hasil;
}

function senaraiLog_(r) {
  sahkan_(r, true);
  const semua = baris_(jadual_(SH.LOG));
  const akhir = semua.slice(-40).reverse().map(function (x) {
    return { masa: keIso_(x.masa), emel: String(x.emel || ''), tindakan: String(x.tindakan || ''), butiran: String(x.butiran || '') };
  });
  return { ok: true, log: akhir };
}

/* ------------------------------------------------------------------ */
/*  Sesi & keselamatan                                                 */
/* ------------------------------------------------------------------ */

function profilRingkas_(u) {
  return {
    nama: String(u.nama || ''),
    emel: String(u.emel || ''),
    peranan: String(u.peranan || ''),
    foto: String(u.foto || '')
  };
}

function paket_(u) {
  const admin = u.peranan === 'admin';
  const p = {
    ok: true,
    pengguna: profilRingkas_(u),
    menu: ambilMenu_(u.peranan)
  };
  if (admin) {
    p.sheetUrl = ss_().getUrl();
    p.menunggu = baris_(jadual_(SH.PENGGUNA)).filter(function (x) { return x.status === 'menunggu'; }).length;
  }
  return p;
}

function sesiBaru_(u) {
  const sh = jadual_(SH.SESI);
  const kini = Date.now();
  padamBaris_(sh, baris_(sh).filter(function (x) { return Number(x.tamat) < kini; }));

  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  tambahBaris_(sh, [sha_(token), u.emel, kini + CONFIG.SESI_HARI * 86400000]);
  const p = paket_(u);
  p.token = token;
  return p;
}

function sahkan_(r, perluAdmin) {
  const token = String(r.token || '');
  if (token.length < 20) throw new Ralat_('Sesi tamat. Sila log masuk semula.', 'SESI_TAMAT');
  const h = sha_(token);
  const kini = Date.now();
  const s = baris_(jadual_(SH.SESI)).filter(function (x) { return x.tokenHash === h && Number(x.tamat) > kini; })[0];
  if (!s) throw new Ralat_('Sesi tamat. Sila log masuk semula.', 'SESI_TAMAT');
  const u = cariPengguna_(s.emel);
  if (!u || u.status !== 'aktif') throw new Ralat_('Akaun tidak aktif. Sila hubungi admin.', 'SESI_TAMAT');
  if (perluAdmin && u.peranan !== 'admin') throw new Ralat_('Tindakan ini hanya untuk admin.');
  return u;
}

function batalSesi_(emel) {
  const sh = jadual_(SH.SESI);
  padamBaris_(sh, baris_(sh).filter(function (x) { return x.emel === emel; }));
}

function tetapKl_(u, kl) {
  const salt = Utilities.getUuid();
  jadual_(SH.PENGGUNA).getRange(u._row, HDR.Pengguna.indexOf('salt') + 1, 1, 2)
    .setNumberFormat('@').setValues([[salt, hashKl_(kl, salt)]]);
}

// Kunci percubaan gagal dikira untuk setiap kunci (emel / "daftar").
function kunciMasuk_(emel) {
  return 'masuk:' + sha_(String(emel || '').trim().toLowerCase()).slice(0, 20);
}
function semakKunci_(kunci) {
  const n = Number(CacheService.getScriptCache().get('g:' + kunci) || 0);
  if (n >= CONFIG.MAX_GAGAL) {
    throw new Ralat_('Terlalu banyak percubaan gagal. Cuba lagi dalam ' + Math.ceil(CONFIG.KUNCI_SAAT / 60) + ' minit.');
  }
}
function gagal_(kunci) {
  const c = CacheService.getScriptCache();
  c.put('g:' + kunci, String(Number(c.get('g:' + kunci) || 0) + 1), CONFIG.KUNCI_SAAT);
}
function resetGagal_(kunci) { CacheService.getScriptCache().remove('g:' + kunci); }

function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function hashKl_(kl, salt) {
  let h = kl + ':' + salt;
  for (let i = 0; i < 5000; i++) h = sha_(h + salt);
  return h;
}
function sama_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* ------------------------------------------------------------------ */
/*  Sheet & data                                                       */
/* ------------------------------------------------------------------ */

class Ralat_ extends Error {
  constructor(mesej, kod) { super(mesej); this.kod = kod || ''; }
}

let SS_CACHE_ = null;
function ss_() {
  if (SS_CACHE_) return SS_CACHE_;
  const ss = CONFIG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Ralat_('Google Sheet tidak ditemui. Tetapkan CONFIG.SPREADSHEET_ID.');
  SS_CACHE_ = ss;
  return ss;
}

const JADUAL_CACHE_ = Object.create(null);
function jadual_(nama) {
  if (!JADUAL_CACHE_[nama]) JADUAL_CACHE_[nama] = bukaJadual_(nama);
  return JADUAL_CACHE_[nama];
}

function bukaJadual_(nama) {
  const ss = ss_();
  const h = HDR[nama];
  let sh = ss.getSheetByName(nama);
  if (!sh) {
    sh = ss.insertSheet(nama);
    // Format teks biasa: elak nilai bermula "=" dijalankan sebagai formula.
    sh.getRange(1, 1, sh.getMaxRows(), h.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    if (nama === SH.PENGGUNA || nama === SH.SESI) { try { sh.hideSheet(); } catch (_) {} }
    return sh;
  }

  // Naik taraf automatik jika helaian lama belum mempunyai pengepala lajur baharu (cth: foto).
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const semasa = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) { return String(x || '').trim(); });
  const perluTambah = h.filter(function (k) { return semasa.indexOf(k) < 0; });
  if (perluTambah.length) {
    const mula = sh.getLastColumn() + 1;
    const akhirCol = mula + perluTambah.length - 1;
    if (akhirCol > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), akhirCol - sh.getMaxColumns());
    sh.getRange(1, mula, sh.getMaxRows(), perluTambah.length).setNumberFormat('@');
    sh.getRange(1, mula, 1, perluTambah.length).setValues([perluTambah]).setFontWeight('bold').setBackground('#e8f0fe');
  }
  return sh;
}

function tulisSel_(sh, row, col, nilai) {
  sh.getRange(row, col).setNumberFormat('@').setValue(nilai);
}

function tambahBaris_(sh, row) {
  const r = sh.getLastRow() + 1;
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.getRange(r, 1, 1, row.length).setNumberFormat('@').setValues([row]);
}

function baris_(sh) {
  const v = sh.getDataRange().getValues();
  if (!v.length || !v[0] || !v[0].length) return [];
  const h = v.shift();
  const k0 = String(h[0] || '').trim();
  if (!k0) return [];
  return v.map(function (r, i) {
    const o = { _row: i + 2 };
    h.forEach(function (k, j) { o[k] = r[j]; });
    return o;
  }).filter(function (o) { return String(o[k0] == null ? '' : o[k0]) !== ''; });
}

function padamSatuBaris_(sh, row) {
  // Elak ralat Sheets jika cuba memadam satu-satunya baris tidak dibekukan.
  if (sh.getFrozenRows() > 0 && sh.getMaxRows() - sh.getFrozenRows() <= 1) {
    const cols = Math.max(sh.getLastColumn(), 1);
    sh.getRange(row, 1, 1, cols).clearContent();
    return;
  }
  sh.deleteRow(row);
}

// Padam beberapa baris dari bawah ke atas supaya nombor baris kekal sah.
function padamBaris_(sh, senarai) {
  const unik = Object.create(null);
  const barisUnik = [];
  senarai.forEach(function (x) {
    if (!unik[x._row]) { unik[x._row] = true; barisUnik.push(x._row); }
  });
  barisUnik.sort(function (a, b) { return b - a; })
    .forEach(function (r) { padamSatuBaris_(sh, r); });
}

function bilPengguna_() { return baris_(jadual_(SH.PENGGUNA)).length; }
function bilAdminAktif_() {
  return baris_(jadual_(SH.PENGGUNA)).filter(function (u) { return u.peranan === 'admin' && u.status === 'aktif'; }).length;
}

function cariPengguna_(emel) {
  emel = String(emel || '').trim().toLowerCase();
  if (!emel) return null;
  return baris_(jadual_(SH.PENGGUNA)).filter(function (u) { return String(u.emel).toLowerCase() === emel; })[0] || null;
}

function senaraiRingkas_() {
  return baris_(jadual_(SH.PENGGUNA)).map(function (u) {
    return {
      nama: String(u.nama || ''),
      emel: String(u.emel || ''),
      peranan: String(u.peranan || ''),
      status: String(u.status || ''),
      dicipta: keIso_(u.dicipta),
      loginAkhir: keIso_(u.loginAkhir),
      foto: String(u.foto || '')
    };
  });
}

function ambilMenu_(peranan) {
  const admin = peranan === 'admin';
  return baris_(jadual_(SH.MENU))
    .sort(function (a, b) { return Number(a.susunan) - Number(b.susunan); })
    .map(function (m) {
      let url = String(m.url || '').trim();
      if (url && !/^https?:\/\//i.test(url)) {
        if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && url.indexOf('.') >= 0) url = 'https://' + url;
        else url = '';
      }
      return {
        id: String(m.id),
        kategori: String(m.kategori || 'Lain-lain'),
        tajuk: String(m.tajuk),
        url: url,
        ikon: String(m.ikon || '🔗'),
        warna: WARNA.indexOf(m.warna) >= 0 ? m.warna : 'blue',
        akses: m.akses === 'admin' ? 'admin' : 'semua'
      };
    })
    .filter(function (m) { return admin || m.akses === 'semua'; });
}

function semaiMenu_() {
  const sh = jadual_(SH.MENU);
  if (baris_(sh).length) return;
  const data = MENU_ASAL.map(function (m, i) { return ['m' + (i + 1), m[0], m[1], '', m[2], m[3], i + 1, m[4]]; });
  if (data.length + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), data.length + 1 - sh.getMaxRows());
  sh.getRange(2, 1, data.length, HDR.Menu.length).setNumberFormat('@').setValues(data);
}

function log_(emel, tindakan, butiran) {
  try {
    const sh = jadual_(SH.LOG);
    tambahBaris_(sh, [new Date().toISOString(), teks_(emel, 120), teks_(tindakan, 40), teks_(butiran, 200)]);
    if (sh.getLastRow() > CONFIG.MAX_LOG + 200) sh.deleteRows(2, 200);
  } catch (err) { console.error(err); }
}

function keIso_(v) {
  return v instanceof Date ? v.toISOString() : String(v == null ? '' : v);
}

function teks_(v, maks) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, maks);
}

function urlBersih_(v) {
  let u = String(v == null ? '' : v).trim();
  if (!u) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^https?:\/\//i.test(u)) {
    throw new Ralat_('URL tidak sah: ' + teks_(u, 40));
  }
  if (!/^https?:\/\//i.test(u)) {
    if (u.indexOf('.') < 0) throw new Ralat_('URL tidak sah: ' + teks_(u, 40));
    u = 'https://' + u;
  }
  if (u.length > 2000 || !/^https?:\/\/([^\/\s?#@:]+\.)+[^\/\s?#@:]+(:\d+)?([/?#][^\s]*)?$/i.test(u)) {
    throw new Ralat_('URL tidak sah: ' + teks_(u, 40));
  }
  return u;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/*  Fungsi manual (jalankan dari editor Apps Script)                   */
/* ------------------------------------------------------------------ */

/** Jalankan SEKALI selepas tampal kod: cipta/naik taraf semua sheet & minta kebenaran. */
function setup() {
  if (/^UBAH-KOD/i.test(CONFIG.KOD_ADMIN)) {
    Logger.log('AMARAN: Sila tukar CONFIG.KOD_ADMIN kepada kod sebenar sebelum mendaftar.');
  }
  jadual_(SH.PENGGUNA);
  jadual_(SH.SESI);
  jadual_(SH.LOG);
  semaiMenu_();
  Logger.log('Siap. Sekarang: Deploy > New deployment > Web app (Execute as: Me, Access: Anyone).');
}

/** Semua akaun hilang akses? Padam SEMUA akaun & sesi. Akaun pertama yang daftar jadi admin semula. */
function resetPengguna() {
  [SH.PENGGUNA, SH.SESI].forEach(function (n) {
    const sh = jadual_(n);
    const akhir = sh.getLastRow();
    if (akhir > 1) sh.getRange(2, 1, akhir - 1, Math.max(sh.getLastColumn(), 1)).clearContent();
  });
  resetGagal_('daftar');
  Logger.log('Semua akaun & sesi dipadam. Daftar semula dengan KOD_ADMIN.');
}

/** Admin terkunci keluar? Tukar EMEL di bawah, kemudian Run. Akaun itu dijadikan admin aktif. */
function pulihAdmin() {
  const EMEL = 'GANTI@emel.com';
  if (EMEL === 'GANTI@emel.com') { Logger.log('Sila tukar EMEL kepada emel admin yang sebenar terlebih dahulu.'); return; }
  const u = cariPengguna_(EMEL);
  if (!u) { Logger.log('Emel tidak dijumpai dalam sheet Pengguna.'); return; }
  const sh = jadual_(SH.PENGGUNA);
  tulisSel_(sh, u._row, HDR.Pengguna.indexOf('peranan') + 1, 'admin');
  tulisSel_(sh, u._row, HDR.Pengguna.indexOf('status') + 1, 'aktif');
  resetGagal_(kunciMasuk_(EMEL));
  Logger.log(EMEL + ' kini admin aktif.');
}
