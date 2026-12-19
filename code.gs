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
 *   2. Ahli lain mendaftar dengan KOD_UNIT       → status "menunggu".
 *   3. Admin meluluskan dalam tab "Pengguna"      → ahli boleh log masuk.
 *
 *  CARA PASANG (sekali sahaja):
 *   1. Buat Google Sheet baru > Extensions > Apps Script > tampal fail ini.
 *   2. UBAH  CONFIG.KOD_ADMIN  dan  CONFIG.KOD_UNIT  (dua kod berbeza).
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
  KOD_ADMIN: 'UBAH-KOD-ADMIN',  // <<< WAJIB UBAH. Hanya untuk akaun pertama (Ketua Unit).
  KOD_UNIT: 'UBAH-KOD-UNIT',    // <<< WAJIB UBAH. Beri kepada guru unit untuk mendaftar.
  SPREADSHEET_ID: '',           // Biarkan kosong jika skrip dibuka dari dalam Google Sheet.
  SEKOLAH: 'SMK Taman Medan',
  SESI_HARI: 30,
  MAX_GAGAL: 5,                 // Percubaan salah (setiap emel) sebelum dikunci.
  KUNCI_SAAT: 600,              // 10 minit.
  MAX_MENU: 150,
  MAX_PENGGUNA: 30,
  MAX_LOG: 2000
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

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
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
    try { lock.releaseLock(); } catch (_) {}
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
  const kodSebenar = pertama ? CONFIG.KOD_ADMIN : CONFIG.KOD_UNIT;
  if (!kodSebenar || /^UBAH-KOD/.test(kodSebenar)) {
    throw new Ralat_('Kod pendaftaran belum ditetapkan dalam code.gs.');
  }
  const kunci = 'daftar';
  semakKunci_(kunci);
  if (!sama_(String(r.kod || '').trim(), kodSebenar)) {
    gagal_(kunci);
    throw new Ralat_('Kod pendaftaran salah.');
  }

  const nama = teks_(r.nama, 60);
  const emel = String(r.emel || '').trim().toLowerCase();
  const kl = String(r.katalaluan || '');
  if (!nama) throw new Ralat_('Sila isi nama.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emel)) throw new Ralat_('Format emel tidak sah.');
  if (kl.length < 8) throw new Ralat_('Kata laluan minimum 8 aksara.');
  if (cariPengguna_(emel)) throw new Ralat_('Emel ini telah didaftarkan.');
  if (bil >= CONFIG.MAX_PENGGUNA) throw new Ralat_('Had bilangan pengguna telah dicapai.');

  const salt = Utilities.getUuid();
  const peranan = pertama ? 'admin' : 'ahli';
  const status = pertama ? 'aktif' : 'menunggu';
  jadual_(SH.PENGGUNA).appendRow([Utilities.getUuid(), nama, emel, salt, hashKl_(kl, salt), peranan, status, new Date().toISOString(), '']);
  resetGagal_(kunci);
  log_(emel, 'daftar', peranan + '/' + status);

  if (pertama) {
    semaiMenu_();
    return sesiBaru_(cariPengguna_(emel));
  }
  return { ok: true, menunggu: true };
}

function logMasuk_(r) {
  const emel = String(r.emel || '').trim().toLowerCase();
  const kunci = 'masuk:' + sha_(emel).slice(0, 20);
  semakKunci_(kunci);
  const u = cariPengguna_(emel);
  const sah = u && sama_(hashKl_(String(r.katalaluan || ''), u.salt), u.hash);
  if (!sah) {
    gagal_(kunci);
    log_(emel, 'log_masuk_gagal', '');
    throw new Ralat_('Emel atau kata laluan salah.');
  }
  resetGagal_(kunci);
  if (u.status === 'menunggu') throw new Ralat_('Akaun anda menunggu kelulusan admin.');
  if (u.status !== 'aktif') throw new Ralat_('Akaun anda digantung. Hubungi admin unit.');

  jadual_(SH.PENGGUNA).getRange(u._row, HDR.Pengguna.indexOf('loginAkhir') + 1).setValue(new Date().toISOString());
  log_(u.emel, 'log_masuk', '');
  return sesiBaru_(u);
}

/* ------------------------------------------------------------------ */
/*  Tindakan pengguna log masuk                                        */
/* ------------------------------------------------------------------ */

function sesi_(r) {
  const u = sahkan_(r);
  return paket_(u);
}

function logKeluar_(r) {
  const h = sha_(String(r.token || ''));
  const sh = jadual_(SH.SESI);
  padamBaris_(sh, baris_(sh).filter(function (x) { return x.tokenHash === h; }));
  return { ok: true };
}

function kemasProfil_(r) {
  const u = sahkan_(r);
  const nama = teks_(r.nama, 60);
  if (!nama) throw new Ralat_('Sila isi nama.');
  jadual_(SH.PENGGUNA).getRange(u._row, HDR.Pengguna.indexOf('nama') + 1).setValue(nama);
  return { ok: true, pengguna: { nama: nama, emel: u.emel, peranan: u.peranan } };
}

function tukarKataLaluan_(r) {
  const u = sahkan_(r);
  const kunci = 'tukar:' + sha_(u.emel).slice(0, 20);
  semakKunci_(kunci);
  if (!sama_(hashKl_(String(r.lama || ''), u.salt), u.hash)) {
    gagal_(kunci);
    throw new Ralat_('Kata laluan semasa salah.');
  }
  const baru = String(r.baru || '');
  if (baru.length < 8) throw new Ralat_('Kata laluan baru minimum 8 aksara.');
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
  const foto = String(r.foto || '');
  if (foto && !/^data:image\/(png|jpeg|webp);base64,/.test(foto)) {
    throw new Ralat_('Format foto tidak sah.');
  }
  const sh = jadual_(SH.PENGGUNA);
  sh.getRange(u._row, HDR.Pengguna.indexOf('foto') + 1).setValue(foto);
  return { ok: true, pengguna: { nama: u.nama, emel: u.emel, peranan: u.peranan, foto: foto } };
}

/* ------------------------------------------------------------------ */
/*  Tindakan menu (admin sahaja untuk menulis)                         */
/* ------------------------------------------------------------------ */

function simpanMenu_(r) {
  const u = sahkan_(r, true);
  if (!Array.isArray(r.menu)) throw new Ralat_('Data menu tidak sah.');
  if (r.menu.length > CONFIG.MAX_MENU) throw new Ralat_('Terlalu banyak pautan (had ' + CONFIG.MAX_MENU + ').');

  const dipakai = {};
  const bersih = [];
  r.menu.forEach(function (m, i) {
    const tajuk = teks_(m.tajuk, 60);
    if (!tajuk) return;
    let id = teks_(m.id, 40) || ('m' + Date.now().toString(36) + i);
    if (dipakai[id]) id = id + '_' + i;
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
  if (bersih.length) sh.getRange(2, 1, bersih.length, HDR.Menu.length).setValues(bersih);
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
  const set = function (lajur, nilai) { sh.getRange(t._row, HDR.Pengguna.indexOf(lajur) + 1).setValue(nilai); };
  const tindakan = String(r.tindakan || '');
  let hasil = {};

  switch (tindakan) {
    case 'lulus':
      if (t.status !== 'menunggu') throw new Ralat_('Akaun ini tidak menunggu kelulusan.');
      set('status', 'aktif');
      break;
    case 'tolak':
      if (t.status !== 'menunggu') throw new Ralat_('Akaun ini tidak menunggu kelulusan.');
      sh.deleteRow(t._row);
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
      break;
    case 'jadi_admin':
      if (t.status !== 'aktif') throw new Ralat_('Hanya akaun aktif boleh dijadikan admin.');
      set('peranan', 'admin');
      break;
    case 'jadi_ahli':
      if (t.peranan !== 'admin') throw new Ralat_('Pengguna ini bukan admin.');
      if (diri && bilAdminAktif_() <= 1) throw new Ralat_('Mesti ada sekurang-kurangnya seorang admin.');
      set('peranan', 'ahli');
      break;
    case 'padam':
      if (diri) throw new Ralat_('Anda tidak boleh memadam akaun sendiri.');
      sh.deleteRow(t._row);
      batalSesi_(t.emel);
      break;
    case 'reset_kl': {
      const sementara = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      tetapKl_(t, sementara);
      batalSesi_(t.emel);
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
    return { masa: String(x.masa), emel: String(x.emel), tindakan: String(x.tindakan), butiran: String(x.butiran) };
  });
  return { ok: true, log: akhir };
}

/* ------------------------------------------------------------------ */
/*  Sesi & keselamatan                                                 */
/* ------------------------------------------------------------------ */

function paket_(u) {
  const admin = u.peranan === 'admin';
  const p = {
    ok: true,
    pengguna: { nama: u.nama, emel: u.emel, peranan: u.peranan, foto: String(u.foto || '') },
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
  sh.appendRow([sha_(token), u.emel, kini + CONFIG.SESI_HARI * 86400000]);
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
  jadual_(SH.PENGGUNA).getRange(u._row, HDR.Pengguna.indexOf('salt') + 1, 1, 2).setValues([[salt, hashKl_(kl, salt)]]);
}

// Kunci percubaan gagal dikira untuk setiap kunci (emel / "daftar"), bukan global.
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
  for (let i = 0; i < 200; i++) h = sha_(h + salt);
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

function ss_() {
  return CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function jadual_(nama) {
  const ss = ss_();
  let sh = ss.getSheetByName(nama);
  if (!sh) {
    sh = ss.insertSheet(nama);
    const h = HDR[nama];
    // Format teks biasa: elak nilai bermula "=" dijalankan sebagai formula.
    sh.getRange(1, 1, sh.getMaxRows(), h.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    if (nama === SH.PENGGUNA || nama === SH.SESI) sh.hideSheet();
  }
  return sh;
}

function baris_(sh) {
  const v = sh.getDataRange().getValues();
  const h = v.shift();
  return v.map(function (r, i) {
    const o = { _row: i + 2 };
    h.forEach(function (k, j) { o[k] = r[j]; });
    return o;
  }).filter(function (o) { return String(o[h[0]]) !== ''; });
}

// Padam beberapa baris dari bawah ke atas supaya nombor baris kekal sah.
function padamBaris_(sh, senarai) {
  senarai.slice().sort(function (a, b) { return b._row - a._row; })
    .forEach(function (x) { sh.deleteRow(x._row); });
}

function bilPengguna_() { return baris_(jadual_(SH.PENGGUNA)).length; }
function bilAdminAktif_() {
  return baris_(jadual_(SH.PENGGUNA)).filter(function (u) { return u.peranan === 'admin' && u.status === 'aktif'; }).length;
}

function cariPengguna_(emel) {
  emel = String(emel || '').trim().toLowerCase();
  return baris_(jadual_(SH.PENGGUNA)).filter(function (u) { return String(u.emel).toLowerCase() === emel; })[0] || null;
}

function senaraiRingkas_() {
  return baris_(jadual_(SH.PENGGUNA)).map(function (u) {
    return {
      nama: String(u.nama), emel: String(u.emel), peranan: String(u.peranan), status: String(u.status),
      dicipta: String(u.dicipta), loginAkhir: String(u.loginAkhir || ''), foto: String(u.foto || '')
    };
  });
}

function ambilMenu_(peranan) {
  const admin = peranan === 'admin';
  return baris_(jadual_(SH.MENU))
    .sort(function (a, b) { return Number(a.susunan) - Number(b.susunan); })
    .map(function (m) {
      return {
        id: String(m.id), kategori: String(m.kategori || 'Lain-lain'), tajuk: String(m.tajuk),
        url: String(m.url || ''), ikon: String(m.ikon || '🔗'),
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
  sh.getRange(2, 1, data.length, HDR.Menu.length).setValues(data);
}

function log_(emel, tindakan, butiran) {
  try {
    const sh = jadual_(SH.LOG);
    sh.appendRow([new Date().toISOString(), String(emel || ''), tindakan, teks_(butiran, 200)]);
    if (sh.getLastRow() > CONFIG.MAX_LOG + 200) sh.deleteRows(2, 200);
  } catch (err) { console.error(err); }
}

function teks_(v, maks) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, maks);
}

function urlBersih_(v) {
  let u = String(v == null ? '' : v).trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) {
    if (u.indexOf('.') < 0) throw new Ralat_('URL tidak sah: ' + teks_(u, 40));
    u = 'https://' + u;
  }
  if (u.length > 2000 || !/^https?:\/\/[^\s]+$/i.test(u)) throw new Ralat_('URL tidak sah: ' + teks_(u, 40));
  return u;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/*  Fungsi manual (jalankan dari editor Apps Script)                   */
/* ------------------------------------------------------------------ */

/** Jalankan SEKALI selepas tampal kod: cipta semua sheet & minta kebenaran. */
function setup() {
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
    if (akhir > 1) sh.deleteRows(2, akhir - 1);
  });
  Logger.log('Semua akaun & sesi dipadam. Daftar semula dengan KOD_ADMIN.');
}

/** Admin terkunci keluar? Tukar EMEL di bawah, kemudian Run. Akaun itu dijadikan admin aktif. */
function pulihAdmin() {
  const EMEL = 'GANTI@emel.com';
  const u = cariPengguna_(EMEL);
  if (!u) { Logger.log('Emel tidak dijumpai dalam sheet Pengguna.'); return; }
  const sh = jadual_(SH.PENGGUNA);
  sh.getRange(u._row, HDR.Pengguna.indexOf('peranan') + 1, 1, 2).setValues([['admin', 'aktif']]);
  Logger.log(EMEL + ' kini admin aktif.');
}
