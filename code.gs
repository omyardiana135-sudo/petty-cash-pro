/**
 * BACKEND PWA PETTY CASH - GOOGLE APPS SCRIPT (DUAL-MODE DISTRIBUSI & MANUFAKTUR)
 * Mendukung: Auto-Sync, Kas Induk & Topup Driver/Ops (Terima/Tolak),
 * Kas Manufaktur (Direct Pool + Approval Finance), Request Top-Up, Transfer Antar Driver,
 * Notifikasi Background & Jadwal Saldo Harian 08:00 & 20:00 WIB, Master Keterangan, & CRUD
 */

const SPREADSHEET_ID = '1jXj0kgpI9nV5b56V6v5epHCcmNlYr1tXT8hbulz2AwI';
const FOLDER_ID = ''; // OPTIONAL: Isi dengan ID Folder Google Drive khusus nota jika ada

function buildApiOutput(obj, callbackName) {
  const jsonStr = JSON.stringify(obj);
  if (callbackName) {
    const safeCb = String(callbackName).replace(/[^a-zA-Z0-9_$.]/g, '');
    return ContentService
      .createTextOutput(safeCb + '(' + jsonStr + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(jsonStr)
    .setMimeType(ContentService.MimeType.JSON);
}

// 1. RENDER HALAMAN WEB APP (PWA) / ENDPOINT GET & JSONP FALLBACK
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const cb = params.callback || '';

  if (params.ping === '1') {
    return buildApiOutput({ status: 'ok', service: 'Petty Cash Pro API' }, cb);
  }

  if (params.payload) {
    try {
      const payload = JSON.parse(params.payload);
      const result = apiHandler(payload);
      return buildApiOutput(result, cb);
    } catch (error) {
      return buildApiOutput({
        status: 'error',
        message: 'Gagal memproses request GET: ' + (error.message || error.toString())
      }, cb);
    }
  }

  try {
    return HtmlService.createHtmlOutputFromFile('index')
      .setTitle('Petty Cash Pro PWA')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
  } catch (err) {
    return buildApiOutput({
      status: 'ok',
      service: 'Petty Cash Pro API',
      message: 'Backend Google Apps Script aktif dan siap menerima request dari PWA.'
    }, cb);
  }
}

// 1B. ENDPOINT API JSON UNTUK PWA STANDALONE (GITHUB PAGES / VERCEL / NETLIFY)
function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const result = apiHandler(payload);
    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'error',
        message: 'Gagal memproses request POST: ' + (error.message || error.toString())
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// 2. ROUTER API UTAMA (DIPANGGIL VIA google.script.run, doPost, ATAU doGet)
function assertAdminRole(payload) {
  const actorRole = String(payload.actor_role || payload.role || '').trim().toLowerCase();
  if (actorRole !== 'admin' && actorRole !== 'super admin') {
    throw new Error("Akses ditolak: Akun lapangan tidak diizinkan melakukan tindakan Admin/Finance.");
  }
}

function isFieldUserRole(role) {
  const r = String(role || '').trim().toLowerCase();
  return r === 'driver' || r === 'operasional' || r === 'oprasional';
}

function isManufakturRole(role) {
  return String(role || '').trim().toLowerCase() === 'manufaktur';
}

function isManufakturKasRow(jenisMutasi, idUserTujuan) {
  const j = String(jenisMutasi || '');
  const t = String(idUserTujuan || '');
  return t === 'KAS-MANUFAKTUR' || j.indexOf('Manufaktur') !== -1;
}

function apiHandler(payload) {
  try {
    const action = payload.action;
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    let responseData = {};

    switch (action) {
      case 'login':
        responseData = handleLogin(ss, payload.username, payload.password);
        break;
      case 'get_dashboard':
        responseData = handleGetDashboard(ss, payload.userId, payload.role);
        break;
      case 'submit_trx':
        responseData = handleSubmitTrx(ss, payload);
        break;
      case 'approve_trx':
        assertAdminRole(payload);
        responseData = handleApproveTrx(ss, payload);
        break;
      case 'topup_kas_induk':
        assertAdminRole(payload);
        responseData = handleTopupKasInduk(ss, payload);
        break;
      case 'topup_kas_manufaktur':
        assertAdminRole(payload);
        responseData = handleTopupKasManufaktur(ss, payload);
        break;
      case 'topup_driver':
        assertAdminRole(payload);
        responseData = handleTopupDriver(ss, payload);
        break;
      case 'confirm_topup_driver':
        responseData = handleConfirmTopupDriver(ss, payload);
        break;
      case 'admin_edit_trx':
        assertAdminRole(payload);
        responseData = handleAdminEditTrx(ss, payload);
        break;
      case 'admin_delete_trx':
        assertAdminRole(payload);
        responseData = handleAdminDeleteTrx(ss, payload);
        break;
      case 'submit_request_perubahan':
        responseData = handleSubmitRequestPerubahan(ss, payload);
        break;
      case 'approve_request_perubahan':
        assertAdminRole(payload);
        responseData = handleApproveRequestPerubahan(ss, payload);
        break;
      case 'add_user':
        assertAdminRole(payload);
        responseData = handleAddUser(ss, payload);
        break;
      case 'admin_edit_user':
        assertAdminRole(payload);
        responseData = handleAdminEditUser(ss, payload);
        break;
      case 'admin_delete_user':
        assertAdminRole(payload);
        responseData = handleAdminDeleteUser(ss, payload);
        break;
      case 'toggle_user_status':
        assertAdminRole(payload);
        responseData = handleToggleUserStatus(ss, payload);
        break;
      case 'add_kategori':
        assertAdminRole(payload);
        responseData = handleAddKategori(ss, payload);
        break;
      case 'toggle_kategori':
        assertAdminRole(payload);
        responseData = handleToggleKategori(ss, payload);
        break;
      case 'delete_kategori':
        assertAdminRole(payload);
        responseData = handleDeleteKategori(ss, payload);
        break;
      case 'update_own_profile':
        responseData = handleUpdateOwnProfile(ss, payload);
        break;
      case 'submit_request_topup':
        responseData = handleSubmitRequestTopup(ss, payload);
        break;
      case 'approve_request_topup':
        assertAdminRole(payload);
        responseData = handleApproveRequestTopup(ss, payload);
        break;
      case 'submit_transfer_saldo':
        responseData = handleSubmitTransferSaldo(ss, payload);
        break;
      case 'approve_transfer_saldo':
        assertAdminRole(payload);
        responseData = handleApproveTransferSaldo(ss, payload);
        break;
      case 'get_notifications':
        responseData = handleGetNotifications(ss, payload);
        break;
      case 'mark_notifications_read':
        responseData = handleMarkNotificationsRead(ss, payload);
        break;
      case 'save_push_config':
        responseData = handleSavePushConfig(ss, payload);
        break;
      default:
        throw new Error("Action tidak dikenali: " + action);
    }

    return JSON.parse(JSON.stringify({ status: 'success', data: responseData }));
  } catch (error) {
    return { status: 'error', message: error.message || error.toString() };
  }
}

// ==========================================
// --- HELPER: UPLOAD FOTO NOTA / PROFIL KE GOOGLE DRIVE ---
// ==========================================
function formatDriveImageUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  const m = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m && m[1]) {
    return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w600';
  }
  return s;
}

function uploadNotaImageToDrive(base64Data, mimeType, ownerId) {
  if (!base64Data) return "";
  try {
    const blob = Utilities.newBlob(
      Utilities.base64Decode(base64Data),
      mimeType || 'image/jpeg',
      "Nota_" + (ownerId || 'USR') + "_" + new Date().getTime() + ".jpg"
    );
    let folder = DriveApp.getRootFolder();
    if (FOLDER_ID !== "") {
      try { folder = DriveApp.getFolderById(FOLDER_ID); } catch (e) {}
    }
    const file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (permErr) {}
    return file.getUrl();
  } catch (e) {
    throw new Error("Gagal menyimpan foto nota ke Google Drive: " + e.message);
  }
}

// ==========================================
// --- 3. SUBMIT TRANSAKSI (DISTRIBUSI & MANUFAKTUR) ---
// ==========================================
function handleSubmitTrx(ss, payload) {
  const fileUrl = uploadNotaImageToDrive(payload.notaBase64, payload.notaMimeType, payload.userId);

  const sheet = getOrCreateSheet(ss, 'db_transaksi', ['id_transaksi', 'tanggal_input', 'id_user', 'kategori', 'keterangan_manual', 'nominal', 'url_nota', 'status_approval', 'approved_by', 'waktu_approval']);
  const isMfg = String(payload.divisi || '').trim() === 'Manufaktur' || isManufakturRole(payload.actor_role);
  const actorRoleLower = String(payload.actor_role || '').trim().toLowerCase();
  const isAdminActor = (actorRoleLower === 'admin' || actorRoleLower === 'super admin');
  const divisiNotif = isMfg ? 'Manufaktur' : 'Distribusi';
  const prefix = isMfg ? "MFG-" : "TRX-";
  const now = new Date();
  const idTrx = prefix + String(now.getTime()).slice(-8);

  const jamStr = Utilities.formatDate(now, "Asia/Jakarta", "HH:mm");
  let tgl = formatDateIndo(now);
  if (payload.tanggal_nota && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.tanggal_nota).trim())) {
    const p = String(payload.tanggal_nota).trim().split('-');
    tgl = `${p[2]}/${p[1]}/${p[0]} ${jamStr}`;
  }

  const nominalNum = parseFloat(payload.nominal) || 0;
  const userName = getUserNameById(ss, payload.userId);

  // Jika Admin menginput nota di mode Kas Manufaktur, langsung Approved & potong saldo pabrik
  if (isMfg && isAdminActor) {
    const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);
    const curMfgBalance = calculateKasManufakturBalance(sheetKas);
    if (curMfgBalance < nominalNum) {
      throw new Error(
        `Saldo Kas Manufaktur tidak mencukupi (Tersedia: Rp ${curMfgBalance.toLocaleString('id-ID')}, Nota: Rp ${nominalNum.toLocaleString('id-ID')}). Silakan Top-Up Kas Manufaktur terlebih dahulu!`
      );
    }

    const tglApprove = formatDateIndo(now);
    const newMfgBalance = curMfgBalance - nominalNum;
    const idKas = "KAS-" + String(now.getTime()).slice(-8);

    sheet.appendRow([
      idTrx,
      tgl,
      payload.userId,
      payload.kategori,
      payload.keterangan_manual || '',
      nominalNum,
      fileUrl,
      "Approved",
      userName,
      tglApprove
    ]);

    sheetKas.appendRow([
      idKas,
      tglApprove,
      "Expense Manufaktur",
      payload.userId,
      nominalNum,
      `Nota Pabrik ${payload.kategori} (${userName}) - ${idTrx}`,
      userName,
      newMfgBalance
    ]);

    notifyAllAdmins(
      ss,
      'Uang Keluar Kas Manufaktur',
      `${userName} menginput nota pabrik ${payload.kategori} sebesar Rp ${nominalNum.toLocaleString('id-ID')} (${idTrx}). Sisa Kas Manufaktur: Rp ${newMfgBalance.toLocaleString('id-ID')}.`,
      'uang_keluar',
      'Manufaktur'
    );

    return {
      message: `Nota Manufaktur Rp ${nominalNum.toLocaleString('id-ID')} berhasil diinput & langsung memotong saldo Kas Manufaktur.`,
      id_transaksi: idTrx
    };
  }

  sheet.appendRow([
    idTrx,
    tgl,
    payload.userId,
    payload.kategori,
    payload.keterangan_manual || '',
    nominalNum,
    fileUrl,
    "Pending",
    "",
    ""
  ]);

  createNotification(
    ss,
    payload.userId,
    'Transaksi Berhasil Diinput',
    `Nota ${payload.kategori} sebesar Rp ${nominalNum.toLocaleString('id-ID')} (${idTrx}) berhasil dikirim & menunggu approval.`,
    'trx_input',
    divisiNotif
  );
  notifyAllAdmins(
    ss,
    isMfg ? 'Nota Manufaktur Baru Masuk' : 'Nota Distribusi Baru Masuk',
    `${userName} mengajukan nota ${payload.kategori} sebesar Rp ${nominalNum.toLocaleString('id-ID')} (${idTrx}).`,
    'trx_new_admin',
    divisiNotif
  );

  const msg = isMfg
    ? "Nota Manufaktur berhasil dikirim & menunggu persetujuan Finance/Admin."
    : "Nota berhasil dikirim & menunggu persetujuan Admin.";

  return { message: msg, id_transaksi: idTrx };
}

// ==========================================
// --- 4. APPROVAL TRANSAKSI (ADMIN / FINANCE) ---
// ==========================================
function handleApproveTrx(ss, payload) {
  const sheetTrx = getOrCreateSheet(ss, 'db_transaksi', ['id_transaksi', 'tanggal_input', 'id_user', 'kategori', 'keterangan_manual', 'nominal', 'url_nota', 'status_approval', 'approved_by', 'waktu_approval']);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);

  const trxs = sheetTrx.getDataRange().getValues();
  let trxIndex = -1;
  let trxData = null;

  for (let i = 1; i < trxs.length; i++) {
    if (String(trxs[i][0]) === String(payload.id_transaksi)) {
      trxIndex = i + 1;
      trxData = trxs[i];
      break;
    }
  }

  if (trxIndex === -1) throw new Error("Transaksi tidak ditemukan.");
  if (String(trxData[7]) !== "Pending") throw new Error("Transaksi sudah diproses sebelumnya.");

  const tglProcess = formatDateIndo(new Date());
  const idTrx = String(trxData[0]);
  const idUser = String(trxData[2]);
  const nominalTrx = parseFloat(trxData[5]) || 0;
  const isMfgTrx = idTrx.indexOf('MFG-') === 0;

  if (payload.keputusan === 'Approved') {
    const users = sheetUsers.getDataRange().getValues();
    let userName = idUser;

    for (let i = 1; i < users.length; i++) {
      if (String(users[i][0]) === idUser) {
        userName = String(users[i][3] || idUser);
        if (!isMfgTrx) {
          const saldoSkrg = parseFloat(users[i][5]) || 0;
          sheetUsers.getRange(i + 1, 6).setValue(saldoSkrg - nominalTrx);
        }
        break;
      }
    }

    if (isMfgTrx) {
      const curMfgBalance = calculateKasManufakturBalance(sheetKas);
      if (curMfgBalance < nominalTrx) {
        throw new Error(
          `Saldo Kas Manufaktur tidak mencukupi (Tersedia: Rp ${curMfgBalance.toLocaleString('id-ID')}, Nota: Rp ${nominalTrx.toLocaleString('id-ID')}). Silakan Top-Up Kas Manufaktur terlebih dahulu!`
        );
      }
      const newMfgBalance = curMfgBalance - nominalTrx;
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglProcess,
        "Expense Manufaktur",
        idUser,
        nominalTrx,
        `Nota Pabrik ${trxData[3]} (${userName}) - ${idTrx}`,
        payload.pic_nama,
        newMfgBalance
      ]);
    } else {
      const currentKasInduk = calculateKasIndukBalance(sheetKas);
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglProcess,
        "Expense Driver",
        idUser,
        nominalTrx,
        `Nota ${trxData[3]} (${userName}) - ${idTrx}`,
        payload.pic_nama,
        currentKasInduk
      ]);
    }
  }

  sheetTrx.getRange(trxIndex, 8).setValue(payload.keputusan);
  sheetTrx.getRange(trxIndex, 9).setValue(payload.pic_nama);
  sheetTrx.getRange(trxIndex, 10).setValue(tglProcess);

  const divisiNotif = isMfgTrx ? 'Manufaktur' : 'Distribusi';
  const updatedUserSaldo = isMfgTrx ? calculateKasManufakturBalance(sheetKas) : getUserSaldoById(ss, idUser);
  if (payload.keputusan === 'Approved') {
    createNotification(
      ss,
      idUser,
      'Transaksi Disetujui (Approved)',
      `Nota ${trxData[3]} Rp ${nominalTrx.toLocaleString('id-ID')} (${idTrx}) disetujui ${payload.pic_nama}. Sisa saldo: Rp ${updatedUserSaldo.toLocaleString('id-ID')}.`,
      'trx_approved',
      divisiNotif
    );
    notifyAllAdmins(
      ss,
      isMfgTrx ? 'Uang Keluar Kas Manufaktur' : 'Uang Keluar (Nota Approved)',
      isMfgTrx
        ? `Nota pabrik ${idTrx} (${trxData[3]}) sebesar Rp ${nominalTrx.toLocaleString('id-ID')} disetujui. Sisa Kas Manufaktur: Rp ${updatedUserSaldo.toLocaleString('id-ID')}.`
        : `Nota ${idTrx} (${trxData[3]}) sebesar Rp ${nominalTrx.toLocaleString('id-ID')} disetujui. Sisa Kas Induk: Rp ${calculateKasIndukBalance(sheetKas).toLocaleString('id-ID')}.`,
      'uang_keluar',
      divisiNotif
    );
  } else {
    createNotification(
      ss,
      idUser,
      'Transaksi Ditolak (Rejected)',
      `Nota ${trxData[3]} Rp ${nominalTrx.toLocaleString('id-ID')} (${idTrx}) ditolak oleh ${payload.pic_nama}.`,
      'trx_rejected',
      divisiNotif
    );
  }

  return { message: `Transaksi ${idTrx} berhasil di-${payload.keputusan}.` };
}

// ==========================================
// --- 5. KAS INDUK DISTRIBUSI & KAS MANUFAKTUR ---
// ==========================================
function handleTopupKasInduk(ss, payload) {
  const nominal = parseFloat(payload.nominal) || 0;
  if (nominal <= 0) throw new Error("Nominal top-up harus lebih dari Rp 0.");

  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);
  const currentBalance = calculateKasIndukBalance(sheetKas);
  const newBalance = currentBalance + nominal;

  const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
  const tgl = formatDateIndo(new Date());

  sheetKas.appendRow([
    idKas,
    tgl,
    "In",
    "KAS-INDUK",
    nominal,
    payload.keterangan || "Penambahan Saldo Kas Induk Distribusi",
    payload.pic_nama,
    newBalance
  ]);

  notifyAllAdmins(
    ss,
    'Uang Masuk Kas Induk',
    `Kas Induk bertambah +Rp ${nominal.toLocaleString('id-ID')} oleh ${payload.pic_nama}. Sisa Kas Induk: Rp ${newBalance.toLocaleString('id-ID')}.`,
    'uang_masuk',
    'Distribusi'
  );

  return {
    message: `Saldo Kas Induk Distribusi berhasil ditambah sebesar Rp ${nominal.toLocaleString('id-ID')}.`,
    saldo_kas_induk: newBalance
  };
}

function handleTopupKasManufaktur(ss, payload) {
  const nominal = parseFloat(payload.nominal) || 0;
  if (nominal <= 0) throw new Error("Nominal top-up harus lebih dari Rp 0.");

  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);
  const currentBalance = calculateKasManufakturBalance(sheetKas);
  const newBalance = currentBalance + nominal;

  const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
  const tgl = formatDateIndo(new Date());

  sheetKas.appendRow([
    idKas,
    tgl,
    "In (Manufaktur)",
    "KAS-MANUFAKTUR",
    nominal,
    payload.keterangan || "Penambahan Saldo Kas Manufaktur",
    payload.pic_nama,
    newBalance
  ]);

  notifyAllAdmins(
    ss,
    'Uang Masuk Kas Manufaktur',
    `Kas Manufaktur bertambah +Rp ${nominal.toLocaleString('id-ID')}. Sisa Kas Manufaktur: Rp ${newBalance.toLocaleString('id-ID')}.`,
    'uang_masuk',
    'Manufaktur'
  );

  return {
    message: `Saldo Kas Manufaktur berhasil ditambah sebesar Rp ${nominal.toLocaleString('id-ID')}.`,
    saldo_kas_manufaktur: newBalance
  };
}

function handleTopupDriver(ss, payload) {
  const nominal = parseFloat(payload.nominal) || 0;
  if (nominal <= 0) throw new Error("Nominal transfer harus lebih dari Rp 0.");

  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);

  const currentKasBalance = calculateKasIndukBalance(sheetKas);
  if (currentKasBalance <= 0 || currentKasBalance < nominal) {
    throw new Error(
      `Saldo Kas Induk tidak mencukupi (Tersedia: Rp ${currentKasBalance.toLocaleString('id-ID')}). Silakan tambah saldo Kas Induk terlebih dahulu!`
    );
  }

  const users = sheetUsers.getDataRange().getValues();
  let driverRow = -1;
  let driverName = "";

  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]) === String(payload.driver_id)) {
      driverRow = i + 1;
      driverName = String(users[i][3]);
      break;
    }
  }

  if (driverRow === -1) throw new Error("Akun Driver / Operasional tidak ditemukan.");

  const newKasBalance = currentKasBalance - nominal;
  const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
  const tgl = formatDateIndo(new Date());

  sheetKas.appendRow([
    idKas,
    tgl,
    "Out (Top-Up Pending)",
    payload.driver_id,
    nominal,
    `Top-up UM ke ${driverName}` + (payload.keterangan ? ` (${payload.keterangan})` : ''),
    payload.pic_nama,
    newKasBalance
  ]);

  createNotification(
    ss,
    payload.driver_id,
    'Top-Up Saldo UM Masuk',
    `${payload.pic_nama} mengirim Top-Up UM sebesar Rp ${nominal.toLocaleString('id-ID')}. Buka aplikasi untuk konfirmasi Terima/Tolak.`,
    'topup_in',
    'Distribusi'
  );
  notifyAllAdmins(
    ss,
    'Uang Keluar (Top-Up UM)',
    `Transfer Top-Up Rp ${nominal.toLocaleString('id-ID')} dikirim ke ${driverName}. Sisa Kas Induk: Rp ${newKasBalance.toLocaleString('id-ID')}.`,
    'uang_keluar',
    'Distribusi'
  );

  return {
    message: `Top-up Rp ${nominal.toLocaleString('id-ID')} dikirim ke ${driverName}. Menunggu konfirmasi Terima/Tolak.`,
    saldo_kas_induk: newKasBalance
  };
}

function handleConfirmTopupDriver(ss, payload) {
  const idKas = String(payload.id_kas || '').trim();
  const userId = String(payload.userId || '').trim();
  const keputusan = String(payload.keputusan || '').trim();
  const alasan = String(payload.alasan || '').trim();

  if (!idKas || !userId || (keputusan !== 'Accepted' && keputusan !== 'Rejected')) {
    throw new Error("Data konfirmasi top-up tidak valid.");
  }

  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const kasData = sheetKas.getDataRange().getValues();

  let kasRowIdx = -1;
  let kasRow = null;
  for (let i = 1; i < kasData.length; i++) {
    if (String(kasData[i][0]) === idKas) {
      kasRowIdx = i + 1;
      kasRow = kasData[i];
      break;
    }
  }

  if (kasRowIdx === -1) throw new Error("Data top-up tidak ditemukan.");
  if (String(kasRow[3]) !== userId) throw new Error("Akses ditolak: Top-up ini bukan untuk akun Anda.");
  if (String(kasRow[2]) !== 'Out (Top-Up Pending)') {
    throw new Error("Top-up ini sudah dikonfirmasi sebelumnya.");
  }

  const nominal = parseFloat(kasRow[4]) || 0;
  const oldKet = String(kasRow[5] || '');
  const tglNow = formatDateIndo(new Date());

  const users = sheetUsers.getDataRange().getValues();
  let driverRowIdx = -1;
  let driverName = userId;
  let curDriverSaldo = 0;

  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]) === userId) {
      driverRowIdx = i + 1;
      driverName = String(users[i][3] || userId);
      curDriverSaldo = parseFloat(users[i][5]) || 0;
      break;
    }
  }
  if (driverRowIdx === -1) throw new Error("Akun Driver tidak ditemukan.");

  if (keputusan === 'Accepted') {
    sheetKas.getRange(kasRowIdx, 3).setValue("Out (Top-Up Driver)");
    sheetKas.getRange(kasRowIdx, 6).setValue(oldKet + ` [Diterima ${tglNow}]`);
    const nextDriverSaldo = curDriverSaldo + nominal;
    sheetUsers.getRange(driverRowIdx, 6).setValue(nextDriverSaldo);

    createNotification(
      ss,
      userId,
      'Uang Masuk (Top-Up Diterima)',
      `Top-up Rp ${nominal.toLocaleString('id-ID')} diterima. Sisa saldo UM Anda: Rp ${nextDriverSaldo.toLocaleString('id-ID')}.`,
      'uang_masuk',
      'Distribusi'
    );
    notifyAllAdmins(
      ss,
      'Top-Up Diterima User',
      `${driverName} menerima Top-Up Rp ${nominal.toLocaleString('id-ID')}. Sisa saldo ${driverName}: Rp ${nextDriverSaldo.toLocaleString('id-ID')}.`,
      'topup_accepted',
      'Distribusi'
    );

    return {
      message: `Top-up sebesar Rp ${nominal.toLocaleString('id-ID')} berhasil diterima! Saldo UM Anda telah bertambah.`
    };
  } else {
    const ketTolak = oldKet + ` [Ditolak ${tglNow}` + (alasan ? `: ${alasan}` : '') + `]`;
    sheetKas.getRange(kasRowIdx, 3).setValue("Out (Top-Up Ditolak)");
    sheetKas.getRange(kasRowIdx, 6).setValue(ketTolak);

    const curKasInduk = calculateKasIndukBalance(sheetKas);
    const restoredKasBalance = curKasInduk + nominal;
    const idRetur = "KAS-" + String(new Date().getTime()).slice(-8);

    sheetKas.appendRow([
      idRetur,
      tglNow,
      "In (Retur Top-Up)",
      userId,
      nominal,
      `Retur Top-Up ditolak oleh ${driverName} (${idKas})` + (alasan ? ` - Alasan: ${alasan}` : ''),
      driverName,
      restoredKasBalance
    ]);

    notifyAllAdmins(
      ss,
      'Top-Up Ditolak & Saldo Kembali',
      `${driverName} menolak Top-Up Rp ${nominal.toLocaleString('id-ID')}. Saldo dikembalikan ke Kas Induk: Rp ${restoredKasBalance.toLocaleString('id-ID')}.`,
      'uang_masuk',
      'Distribusi'
    );

    return {
      message: `Top-up sebesar Rp ${nominal.toLocaleString('id-ID')} telah ditolak dan saldo dikembalikan ke Kas Induk.`
    };
  }
}

// ==========================================
// --- 5B. REQUEST TOP-UP SALDO (NON-ADMIN) & APPROVAL ADMIN ---
// ==========================================
function handleSubmitRequestTopup(ss, payload) {
  const userId = String(payload.userId || '').trim();
  const nominal = parseFloat(payload.nominal_request) || 0;
  const keterangan = String(payload.keterangan || '').trim();
  if (!userId) throw new Error("User tidak valid.");
  if (nominal <= 0) throw new Error("Nominal pengajuan top-up harus lebih dari Rp 0.");

  const sheetReqTopup = getOrCreateSheet(ss, 'db_request_topup', [
    'id_req_topup', 'tanggal', 'id_user', 'nominal_request', 'nominal_approved', 'keterangan', 'status', 'processed_by', 'waktu_proses'
  ]);
  const idReq = "RQT-" + String(new Date().getTime()).slice(-8);
  const tgl = formatDateIndo(new Date());

  sheetReqTopup.appendRow([
    idReq,
    tgl,
    userId,
    nominal,
    0,
    keterangan || 'Pengajuan Top-Up Saldo',
    'Pending',
    '',
    ''
  ]);

  const userName = getUserNameById(ss, userId);
  const divisiNotif = isManufakturRole(payload.actor_role) ? 'Manufaktur' : 'Distribusi';
  createNotification(
    ss,
    userId,
    'Request Top-Up Terkirim',
    `Pengajuan top-up saldo Rp ${nominal.toLocaleString('id-ID')} (${idReq}) menunggu persetujuan Admin.`,
    'req_topup',
    divisiNotif
  );
  notifyAllAdmins(
    ss,
    divisiNotif === 'Manufaktur' ? 'Request Top-Up Manufaktur Baru' : 'Request Top-Up Saldo Baru',
    `${userName} mengajukan top-up saldo sebesar Rp ${nominal.toLocaleString('id-ID')} (${idReq}).`,
    'req_topup_admin',
    divisiNotif
  );

  return { message: `Pengajuan top-up Rp ${nominal.toLocaleString('id-ID')} berhasil dikirim ke Admin.` };
}

function handleApproveRequestTopup(ss, payload) {
  const idReq = String(payload.id_req_topup || '').trim();
  const keputusan = String(payload.keputusan || '').trim();
  const picNama = String(payload.pic_nama || 'Admin').trim();
  const customNominal = parseFloat(payload.nominal_approved) || 0;

  const sheetReqTopup = getOrCreateSheet(ss, 'db_request_topup', [
    'id_req_topup', 'tanggal', 'id_user', 'nominal_request', 'nominal_approved', 'keterangan', 'status', 'processed_by', 'waktu_proses'
  ]);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);

  const rows = sheetReqTopup.getDataRange().getValues();
  let rowIdx = -1;
  let reqRow = null;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === idReq) {
      rowIdx = i + 1;
      reqRow = rows[i];
      break;
    }
  }
  if (rowIdx === -1) throw new Error("Data pengajuan top-up tidak ditemukan.");
  if (String(reqRow[6]) !== 'Pending') throw new Error("Pengajuan top-up ini sudah diproses sebelumnya.");

  const targetUserId = String(reqRow[2]);
  const nominalReq = parseFloat(reqRow[3]) || 0;
  const tglNow = formatDateIndo(new Date());

  const users = sheetUsers.getDataRange().getValues();
  let userRowIdx = -1;
  let targetUserName = targetUserId;
  let targetUserRole = 'Driver';
  let targetCurSaldo = 0;

  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]) === targetUserId) {
      userRowIdx = i + 1;
      targetUserName = String(users[i][3] || targetUserId);
      targetUserRole = String(users[i][4] || 'Driver');
      targetCurSaldo = parseFloat(users[i][5]) || 0;
      break;
    }
  }
  if (userRowIdx === -1) throw new Error("Akun pemohon tidak ditemukan.");

  if (keputusan === 'Approved') {
    const finalNominal = customNominal > 0 ? customNominal : nominalReq;
    const curKasInduk = calculateKasIndukBalance(sheetKas);
    if (curKasInduk < finalNominal) {
      throw new Error(
        `Saldo Kas Induk tidak mencukupi (Sisa Kas Induk: Rp ${curKasInduk.toLocaleString('id-ID')}, Disetujui: Rp ${finalNominal.toLocaleString('id-ID')}). Sesuaikan nominal atau Top-Up Kas Induk dahulu!`
      );
    }

    const nextKasInduk = curKasInduk - finalNominal;
    const idKasOut = "KAS-" + String(new Date().getTime()).slice(-8);

    if (isManufakturRole(targetUserRole)) {
      const curMfgBal = calculateKasManufakturBalance(sheetKas);
      const nextMfgBal = curMfgBal + finalNominal;
      sheetKas.appendRow([
        idKasOut,
        tglNow,
        "Out (Transfer ke Pabrik)",
        targetUserId,
        finalNominal,
        `ACC Request Top-Up Manufaktur ${idReq} (${targetUserName})`,
        picNama,
        nextKasInduk
      ]);
      const idKasIn = "KAS-" + String(new Date().getTime() + 1).slice(-8);
      sheetKas.appendRow([
        idKasIn,
        tglNow,
        "In (Manufaktur)",
        "KAS-MANUFAKTUR",
        finalNominal,
        `Top-Up dari Kas Induk (${idReq} - ${targetUserName})`,
        picNama,
        nextMfgBal
      ]);

      sheetReqTopup.getRange(rowIdx, 5).setValue(finalNominal);
      sheetReqTopup.getRange(rowIdx, 7).setValue('Approved');
      sheetReqTopup.getRange(rowIdx, 8).setValue(picNama);
      sheetReqTopup.getRange(rowIdx, 9).setValue(tglNow);

      createNotification(
        ss,
        targetUserId,
        'Request Top-Up Disetujui',
        `Pengajuan top-up disetujui Rp ${finalNominal.toLocaleString('id-ID')} oleh ${picNama}. Sisa Kas Manufaktur: Rp ${nextMfgBal.toLocaleString('id-ID')}.`,
        'uang_masuk',
        'Manufaktur'
      );
      notifyAllAdmins(
        ss,
        'Request Top-Up Manufaktur Disetujui',
        `Request ${idReq} (${targetUserName}) disetujui Rp ${finalNominal.toLocaleString('id-ID')}. Sisa Kas Manufaktur: Rp ${nextMfgBal.toLocaleString('id-ID')}.`,
        'uang_masuk',
        'Manufaktur'
      );
      return { message: `Request Top-Up Manufaktur disetujui sebesar Rp ${finalNominal.toLocaleString('id-ID')}.` };
    } else {
      const nextUserSaldo = targetCurSaldo + finalNominal;
      sheetUsers.getRange(userRowIdx, 6).setValue(nextUserSaldo);
      sheetKas.appendRow([
        idKasOut,
        tglNow,
        "Out (Top-Up Driver)",
        targetUserId,
        finalNominal,
        `ACC Request Top-Up ${idReq} ke ${targetUserName} (Ajuan: Rp ${nominalReq.toLocaleString('id-ID')})`,
        picNama,
        nextKasInduk
      ]);

      sheetReqTopup.getRange(rowIdx, 5).setValue(finalNominal);
      sheetReqTopup.getRange(rowIdx, 7).setValue('Approved');
      sheetReqTopup.getRange(rowIdx, 8).setValue(picNama);
      sheetReqTopup.getRange(rowIdx, 9).setValue(tglNow);

      createNotification(
        ss,
        targetUserId,
        'Request Top-Up Disetujui & Uang Masuk',
        `Pengajuan top-up Anda disetujui Rp ${finalNominal.toLocaleString('id-ID')} oleh ${picNama}. Sisa saldo UM: Rp ${nextUserSaldo.toLocaleString('id-ID')}.`,
        'uang_masuk',
        'Distribusi'
      );
      notifyAllAdmins(
        ss,
        'Request Top-Up Disetujui',
        `Request ${idReq} (${targetUserName}) disetujui Rp ${finalNominal.toLocaleString('id-ID')}. Sisa Kas Induk: Rp ${nextKasInduk.toLocaleString('id-ID')}.`,
        'uang_keluar',
        'Distribusi'
      );
      return { message: `Request Top-Up ${targetUserName} disetujui sebesar Rp ${finalNominal.toLocaleString('id-ID')}.` };
    }
  } else {
    sheetReqTopup.getRange(rowIdx, 7).setValue('Rejected');
    sheetReqTopup.getRange(rowIdx, 8).setValue(picNama);
    sheetReqTopup.getRange(rowIdx, 9).setValue(tglNow);

    const divisiNotif = isManufakturRole(targetUserRole) ? 'Manufaktur' : 'Distribusi';
    createNotification(
      ss,
      targetUserId,
      'Request Top-Up Ditolak',
      `Pengajuan top-up sebesar Rp ${nominalReq.toLocaleString('id-ID')} (${idReq}) ditolak oleh ${picNama}.`,
      'topup_rejected',
      divisiNotif
    );
    return { message: `Request Top-Up ${idReq} telah ditolak.` };
  }
}

// ==========================================
// --- 5C. TRANSFER SESAMA DRIVER & KEMBALIKAN SALDO KE ADMIN ---
// ==========================================
function handleSubmitTransferSaldo(ss, payload) {
  const senderId = String(payload.sender_id || '').trim();
  const jenisTransfer = String(payload.jenis_transfer || '').trim();
  const targetId = jenisTransfer === 'Retur ke Admin' ? 'KAS-INDUK' : String(payload.target_id || '').trim();
  const nominal = parseFloat(payload.nominal) || 0;
  const keterangan = String(payload.keterangan || '').trim();

  if (!senderId) throw new Error("Pengirim tidak valid.");
  if (nominal <= 0) throw new Error("Nominal transfer harus lebih dari Rp 0.");
  if (jenisTransfer !== 'Transfer Driver' && jenisTransfer !== 'Retur ke Admin') {
    throw new Error("Jenis transfer tidak valid.");
  }
  if (jenisTransfer === 'Transfer Driver' && (!targetId || targetId === senderId)) {
    throw new Error("Pilih akun penerima yang valid.");
  }

  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const users = sheetUsers.getDataRange().getValues();
  let senderSaldo = 0;
  let senderName = senderId;
  let targetName = 'Kas Induk Admin';

  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]) === senderId) {
      senderSaldo = parseFloat(users[i][5]) || 0;
      senderName = String(users[i][3] || senderId);
    }
    if (jenisTransfer === 'Transfer Driver' && String(users[i][0]) === targetId) {
      targetName = String(users[i][3] || targetId);
    }
  }

  if (senderSaldo < nominal) {
    throw new Error(`Saldo UM Anda tidak mencukupi (Tersedia: Rp ${senderSaldo.toLocaleString('id-ID')}).`);
  }

  const sheetTrf = getOrCreateSheet(ss, 'db_transfer_saldo', [
    'id_transfer', 'tanggal', 'jenis_transfer', 'id_pengirim', 'id_penerima', 'nominal', 'keterangan', 'status', 'approved_by', 'waktu_proses'
  ]);
  const idTrf = "TRF-" + String(new Date().getTime()).slice(-8);
  const tgl = formatDateIndo(new Date());

  sheetTrf.appendRow([
    idTrf,
    tgl,
    jenisTransfer,
    senderId,
    targetId,
    nominal,
    keterangan || (jenisTransfer === 'Retur ke Admin' ? 'Pengembalian sisa saldo UM ke Admin' : `Transfer saldo UM ke ${targetName}`),
    'Pending',
    '',
    ''
  ]);

  createNotification(
    ss,
    senderId,
    'Pengajuan Transfer Terkirim',
    `Pengajuan ${jenisTransfer} Rp ${nominal.toLocaleString('id-ID')} ke ${targetName} (${idTrf}) menunggu approval Admin.`,
    'transfer_pending',
    'Distribusi'
  );
  notifyAllAdmins(
    ss,
    'Approval Transfer / Retur Saldo',
    `${senderName} mengajukan ${jenisTransfer} sebesar Rp ${nominal.toLocaleString('id-ID')} ke ${targetName} (${idTrf}).`,
    'transfer_admin',
    'Distribusi'
  );

  return { message: `Pengajuan ${jenisTransfer} Rp ${nominal.toLocaleString('id-ID')} berhasil dikirim & menunggu approval Admin.` };
}

function handleApproveTransferSaldo(ss, payload) {
  const idTrf = String(payload.id_transfer || '').trim();
  const keputusan = String(payload.keputusan || '').trim();
  const picNama = String(payload.pic_nama || 'Admin').trim();

  const sheetTrf = getOrCreateSheet(ss, 'db_transfer_saldo', [
    'id_transfer', 'tanggal', 'jenis_transfer', 'id_pengirim', 'id_penerima', 'nominal', 'keterangan', 'status', 'approved_by', 'waktu_proses'
  ]);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);

  const rows = sheetTrf.getDataRange().getValues();
  let rowIdx = -1;
  let trfRow = null;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === idTrf) {
      rowIdx = i + 1;
      trfRow = rows[i];
      break;
    }
  }
  if (rowIdx === -1) throw new Error("Data pengajuan transfer tidak ditemukan.");
  if (String(trfRow[7]) !== 'Pending') throw new Error("Pengajuan transfer ini sudah diproses sebelumnya.");

  const jenisTransfer = String(trfRow[2]);
  const senderId = String(trfRow[3]);
  const targetId = String(trfRow[4]);
  const nominal = parseFloat(trfRow[5]) || 0;
  const ketAsli = String(trfRow[6] || '');
  const tglNow = formatDateIndo(new Date());

  const users = sheetUsers.getDataRange().getValues();
  let senderRowIdx = -1;
  let senderName = senderId;
  let senderSaldo = 0;
  let targetRowIdx = -1;
  let targetName = 'Kas Induk Admin';
  let targetSaldo = 0;

  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]) === senderId) {
      senderRowIdx = i + 1;
      senderName = String(users[i][3] || senderId);
      senderSaldo = parseFloat(users[i][5]) || 0;
    }
    if (jenisTransfer === 'Transfer Driver' && String(users[i][0]) === targetId) {
      targetRowIdx = i + 1;
      targetName = String(users[i][3] || targetId);
      targetSaldo = parseFloat(users[i][5]) || 0;
    }
  }

  if (senderRowIdx === -1) throw new Error("Akun pengirim tidak ditemukan.");

  if (keputusan === 'Approved') {
    if (senderSaldo < nominal) {
      throw new Error(`Saldo UM pengirim (${senderName}) saat ini tidak mencukupi (Tersedia: Rp ${senderSaldo.toLocaleString('id-ID')}).`);
    }

    const nextSenderSaldo = senderSaldo - nominal;
    sheetUsers.getRange(senderRowIdx, 6).setValue(nextSenderSaldo);

    if (jenisTransfer === 'Retur ke Admin') {
      const curKasInduk = calculateKasIndukBalance(sheetKas);
      const nextKasInduk = curKasInduk + nominal;
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);

      sheetKas.appendRow([
        idKas,
        tglNow,
        "In (Pengembalian Saldo Driver)",
        senderId,
        nominal,
        `Pengembalian sisa saldo UM dari ${senderName} (${idTrf})` + (ketAsli ? ` - ${ketAsli}` : ''),
        picNama,
        nextKasInduk
      ]);

      sheetTrf.getRange(rowIdx, 8).setValue('Approved');
      sheetTrf.getRange(rowIdx, 9).setValue(picNama);
      sheetTrf.getRange(rowIdx, 10).setValue(tglNow);

      createNotification(
        ss,
        senderId,
        'Pengembalian Saldo Disetujui',
        `Pengembalian saldo Rp ${nominal.toLocaleString('id-ID')} ke Admin disetujui ${picNama}. Sisa saldo UM Anda: Rp ${nextSenderSaldo.toLocaleString('id-ID')}.`,
        'uang_keluar',
        'Distribusi'
      );
      notifyAllAdmins(
        ss,
        'Uang Masuk (Retur Saldo Driver)',
        `${senderName} mengembalikan saldo Rp ${nominal.toLocaleString('id-ID')} ke Kas Induk. Sisa Kas Induk: Rp ${nextKasInduk.toLocaleString('id-ID')}.`,
        'uang_masuk',
        'Distribusi'
      );

      return { message: `Pengembalian saldo Rp ${nominal.toLocaleString('id-ID')} dari ${senderName} berhasil masuk ke Kas Induk.` };
    } else {
      if (targetRowIdx === -1) throw new Error("Akun driver penerima tidak ditemukan.");
      const nextTargetSaldo = targetSaldo + nominal;
      sheetUsers.getRange(targetRowIdx, 6).setValue(nextTargetSaldo);

      const curKasInduk = calculateKasIndukBalance(sheetKas);
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglNow,
        "Transfer Antar Driver",
        targetId,
        nominal,
        `Transfer UM ${senderName} -> ${targetName} (${idTrf})` + (ketAsli ? ` - ${ketAsli}` : ''),
        picNama,
        curKasInduk
      ]);

      sheetTrf.getRange(rowIdx, 8).setValue('Approved');
      sheetTrf.getRange(rowIdx, 9).setValue(picNama);
      sheetTrf.getRange(rowIdx, 10).setValue(tglNow);

      createNotification(
        ss,
        senderId,
        'Transfer Saldo Disetujui (Uang Keluar)',
        `Transfer Rp ${nominal.toLocaleString('id-ID')} ke ${targetName} disetujui ${picNama}. Sisa saldo UM: Rp ${nextSenderSaldo.toLocaleString('id-ID')}.`,
        'uang_keluar',
        'Distribusi'
      );
      createNotification(
        ss,
        targetId,
        'Uang Masuk (Transfer Sesama Driver)',
        `Anda menerima transfer saldo UM Rp ${nominal.toLocaleString('id-ID')} dari ${senderName}. Sisa saldo UM: Rp ${nextTargetSaldo.toLocaleString('id-ID')}.`,
        'uang_masuk',
        'Distribusi'
      );

      return { message: `Transfer Rp ${nominal.toLocaleString('id-ID')} dari ${senderName} ke ${targetName} berhasil disetujui.` };
    }
  } else {
    sheetTrf.getRange(rowIdx, 8).setValue('Rejected');
    sheetTrf.getRange(rowIdx, 9).setValue(picNama);
    sheetTrf.getRange(rowIdx, 10).setValue(tglNow);

    createNotification(
      ss,
      senderId,
      'Pengajuan Transfer / Retur Ditolak',
      `Pengajuan ${jenisTransfer} sebesar Rp ${nominal.toLocaleString('id-ID')} (${idTrf}) ditolak oleh ${picNama}.`,
      'transfer_rejected',
      'Distribusi'
    );
    return { message: `Pengajuan ${idTrf} telah ditolak.` };
  }
}

// ==========================================
// --- 5D. PROFIL USER (GANTI NAMA, PASSWORD & FOTO PROFIL) ---
// ==========================================
function handleUpdateOwnProfile(ss, payload) {
  const userId = String(payload.userId || '').trim();
  const namaBaru = String(payload.nama_lengkap || '').trim();
  const passwordBaru = String(payload.password_baru || '').trim();
  const removePhoto = payload.remove_photo === true;

  if (!userId) throw new Error("User tidak valid.");
  if (!namaBaru) throw new Error("Nama tampilan tidak boleh kosong.");

  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const data = sheetUsers.getDataRange().getValues();
  let rowIdx = -1;
  let oldRow = null;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === userId) {
      rowIdx = i + 1;
      oldRow = data[i];
      break;
    }
  }
  if (rowIdx === -1) throw new Error("Akun user tidak ditemukan.");

  sheetUsers.getRange(rowIdx, 4).setValue(namaBaru);
  if (passwordBaru !== '') {
    if (passwordBaru.length < 4) {
      throw new Error("Password baru minimal 4 karakter.");
    }
    sheetUsers.getRange(rowIdx, 3).setValue(passwordBaru);
  }

  let finalFotoUrl = String(oldRow[7] || '').trim();
  if (removePhoto) {
    finalFotoUrl = '';
    sheetUsers.getRange(rowIdx, 8).setValue('');
  } else if (payload.fotoBase64) {
    const rawDriveUrl = uploadNotaImageToDrive(payload.fotoBase64, payload.fotoMimeType || 'image/jpeg', 'AVATAR_' + userId);
    finalFotoUrl = formatDriveImageUrl(rawDriveUrl);
    sheetUsers.getRange(rowIdx, 8).setValue(finalFotoUrl);
  }

  return {
    message: "Profil akun berhasil diperbarui!",
    nama_lengkap: namaBaru,
    foto_profil: formatDriveImageUrl(finalFotoUrl)
  };
}

// ==========================================
// --- 5E. NOTIFIKASI BACKGROUND & JADWAL SALDO HARIAN 08:00 & 20:00 WIB ---
// ==========================================
function getUserNameById(ss, userId) {
  const sheetUsers = ss.getSheetByName('db_users');
  if (!sheetUsers) return String(userId || '');
  const data = sheetUsers.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(userId)) {
      return String(data[i][3] || userId);
    }
  }
  return String(userId || '');
}

function getUserSaldoById(ss, userId) {
  const sheetUsers = ss.getSheetByName('db_users');
  if (!sheetUsers) return 0;
  const data = sheetUsers.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(userId)) {
      return parseFloat(data[i][5]) || 0;
    }
  }
  return 0;
}

function inferNotifDivisi(rawDivisi, title, body, category) {
  const explicit = String(rawDivisi || '').trim();
  if (explicit === 'Manufaktur' || explicit === 'Distribusi') return explicit;
  const hay = (String(title || '') + ' ' + String(body || '') + ' ' + String(category || '')).toLowerCase();
  if (hay.indexOf('manufaktur') !== -1 || hay.indexOf('pabrik') !== -1 || hay.indexOf('mfg-') !== -1) {
    return 'Manufaktur';
  }
  return 'Distribusi';
}

function createNotification(ss, targetUserId, title, body, category, divisi) {
  try {
    const sheetNotif = getOrCreateSheet(ss, 'db_notifications', [
      'id_notif', 'tanggal', 'target_user_id', 'title', 'body', 'category', 'is_read', 'divisi'
    ]);
    if (sheetNotif.getLastColumn() < 8) {
      sheetNotif.getRange(1, 8).setValue('divisi');
    }
    const resolvedDivisi = inferNotifDivisi(divisi, title, body, category);
    const idNotif = "NTF-" + String(new Date().getTime()) + "-" + Math.floor(Math.random() * 900 + 100);
    const tgl = formatDateIndo(new Date());
    sheetNotif.appendRow([
      idNotif,
      tgl,
      String(targetUserId),
      String(title),
      String(body),
      String(category || 'info'),
      'FALSE',
      resolvedDivisi
    ]);

    const lastRow = sheetNotif.getLastRow();
    if (lastRow > 420) {
      sheetNotif.deleteRows(2, lastRow - 400);
    }

    sendExternalPushIfConfigured(ss, targetUserId, '[' + resolvedDivisi + '] ' + title, body);
  } catch (e) {}
}

function sendExternalPushIfConfigured(ss, targetUserId, title, body) {
  try {
    const sheetUsers = ss.getSheetByName('db_users');
    if (!sheetUsers) return;
    const data = sheetUsers.getDataRange().getValues();
    let topic = '';
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(targetUserId)) {
        topic = String(data[i][8] || '').trim();
        break;
      }
    }
    if (!topic) return;

    UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(topic), {
      method: 'post',
      headers: {
        'Title': String(title || 'Petty Cash Pro'),
        'Priority': 'high',
        'Tags': 'moneybag'
      },
      payload: String(body || ''),
      muteHttpExceptions: true
    });
  } catch (e) {}
}

function notifyAllAdmins(ss, title, body, category, divisi) {
  try {
    const sheetUsers = ss.getSheetByName('db_users');
    if (!sheetUsers) return;
    const data = sheetUsers.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const role = String(data[i][4] || '').trim();
      const status = String(data[i][6] || 'Aktif').trim();
      if ((role === 'Admin' || role === 'Super Admin') && status === 'Aktif') {
        createNotification(ss, String(data[i][0]), title, body, category, divisi);
      }
    }
  } catch (e) {}
}

function generateDailySaldoNotifications(ss, slotLabel) {
  const sheetUsers = ss.getSheetByName('db_users');
  const sheetKas = ss.getSheetByName('db_kas_induk');
  if (!sheetUsers) return;

  const users = sheetUsers.getDataRange().getValues();
  const kasIndukBal = calculateKasIndukBalance(sheetKas);
  const kasMfgBal = calculateKasManufakturBalance(sheetKas);

  const perUserSummaryLines = [];
  for (let i = 1; i < users.length; i++) {
    const uid = String(users[i][0] || '').trim();
    const nama = String(users[i][3] || uid).trim();
    const role = String(users[i][4] || '').trim();
    const saldo = parseFloat(users[i][5]) || 0;
    const status = String(users[i][6] || 'Aktif').trim();
    if (!uid || status !== 'Aktif') continue;

    if (isFieldUserRole(role)) {
      perUserSummaryLines.push(`${nama} (${role}): Rp ${saldo.toLocaleString('id-ID')}`);
      createNotification(
        ss,
        uid,
        `Info Sisa Saldo Harian (${slotLabel} WIB)`,
        `Halo ${nama}, sisa saldo UM Anda saat ini adalah Rp ${saldo.toLocaleString('id-ID')}.`,
        'daily_saldo',
        'Distribusi'
      );
    } else if (isManufakturRole(role)) {
      createNotification(
        ss,
        uid,
        `Info Saldo Kas Manufaktur (${slotLabel} WIB)`,
        `Halo ${nama}, sisa saldo Kas Manufaktur saat ini adalah Rp ${kasMfgBal.toLocaleString('id-ID')}.`,
        'daily_saldo',
        'Manufaktur'
      );
    }
  }

  const rincianAkunStr = perUserSummaryLines.length > 0
    ? perUserSummaryLines.join(' | ')
    : 'Belum ada akun lapangan aktif';

  notifyAllAdmins(
    ss,
    `Laporan Saldo Harian Distribusi (${slotLabel} WIB)`,
    `Kas Induk: Rp ${kasIndukBal.toLocaleString('id-ID')} || Saldo Akun: ${rincianAkunStr}`,
    'daily_saldo_admin',
    'Distribusi'
  );

  notifyAllAdmins(
    ss,
    `Laporan Saldo Harian Manufaktur (${slotLabel} WIB)`,
    `Sisa Saldo Kas Manufaktur (Pabrik): Rp ${kasMfgBal.toLocaleString('id-ID')}.`,
    'daily_saldo_admin',
    'Manufaktur'
  );
}

function checkAndTriggerScheduledDailySummary(ss) {
  try {
    const now = new Date();
    const dateKey = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd");
    const hourNum = parseInt(Utilities.formatDate(now, "Asia/Jakarta", "HH"), 10);
    const props = PropertiesService.getScriptProperties();

    if (hourNum >= 8 && hourNum < 20) {
      const slot08Key = 'DAILY_SALDO_' + dateKey + '_08';
      if (!props.getProperty(slot08Key)) {
        props.setProperty(slot08Key, 'DONE');
        generateDailySaldoNotifications(ss, '08:00');
      }
    } else if (hourNum >= 20) {
      const slot20Key = 'DAILY_SALDO_' + dateKey + '_20';
      if (!props.getProperty(slot20Key)) {
        props.setProperty(slot20Key, 'DONE');
        generateDailySaldoNotifications(ss, '20:00');
      }
    }
  } catch (e) {}
}

// Fungsi Trigger Google Apps Script (Jalankan 1x dari menu Run di GAS Editor untuk jadwal otomatis)
function setupDailySaldoTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    const fn = triggers[i].getHandlerFunction();
    if (fn === 'runDailySaldo08WIB' || fn === 'runDailySaldo20WIB') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('runDailySaldo08WIB')
    .timeBased()
    .inTimezone('Asia/Jakarta')
    .atHour(8)
    .everyDays(1)
    .create();

  ScriptApp.newTrigger('runDailySaldo20WIB')
    .timeBased()
    .inTimezone('Asia/Jakarta')
    .atHour(20)
    .everyDays(1)
    .create();
}

function runDailySaldo08WIB() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const dateKey = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  PropertiesService.getScriptProperties().setProperty('DAILY_SALDO_' + dateKey + '_08', 'DONE');
  generateDailySaldoNotifications(ss, '08:00');
}

function runDailySaldo20WIB() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const dateKey = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  PropertiesService.getScriptProperties().setProperty('DAILY_SALDO_' + dateKey + '_20', 'DONE');
  generateDailySaldoNotifications(ss, '20:00');
}

function handleGetNotifications(ss, payload) {
  const uid = String(payload.userId || '').trim();
  const filterDivisi = String(payload.divisi || '').trim();
  if (!uid) throw new Error("User ID wajib diisi.");

  checkAndTriggerScheduledDailySummary(ss);

  const sheetNotif = getOrCreateSheet(ss, 'db_notifications', [
    'id_notif', 'tanggal', 'target_user_id', 'title', 'body', 'category', 'is_read', 'divisi'
  ]);
  const rows = sheetNotif.getDataRange().getValues();
  const list = [];
  let unreadCount = 0;
  let unreadDistribusi = 0;
  let unreadManufaktur = 0;

  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][2]) === uid) {
      const isRead = String(rows[i][6]).toUpperCase() === 'TRUE';
      const itemDivisi = inferNotifDivisi(rows[i][7], rows[i][3], rows[i][4], rows[i][5]);

      if (!isRead) {
        if (itemDivisi === 'Manufaktur') unreadManufaktur++;
        else unreadDistribusi++;

        if (!filterDivisi || filterDivisi === itemDivisi) {
          unreadCount++;
        }
      }

      if (list.length < 60) {
        list.push({
          id_notif: String(rows[i][0]),
          tanggal: formatCellDateIndo(rows[i][1]),
          title: String(rows[i][3]),
          body: String(rows[i][4]),
          category: String(rows[i][5] || 'info'),
          is_read: isRead,
          divisi: itemDivisi
        });
      }
    }
  }

  return {
    unread_count: unreadCount,
    unread_distribusi: unreadDistribusi,
    unread_manufaktur: unreadManufaktur,
    notifications: list
  };
}

function handleMarkNotificationsRead(ss, payload) {
  const uid = String(payload.userId || '').trim();
  const idNotif = String(payload.id_notif || '').trim();
  const filterDivisi = String(payload.divisi || '').trim();
  const sheetNotif = getOrCreateSheet(ss, 'db_notifications', [
    'id_notif', 'tanggal', 'target_user_id', 'title', 'body', 'category', 'is_read', 'divisi'
  ]);
  const rows = sheetNotif.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][2]) === uid) {
      const itemDivisi = inferNotifDivisi(rows[i][7], rows[i][3], rows[i][4], rows[i][5]);
      if (filterDivisi && itemDivisi !== filterDivisi) continue;
      if (!idNotif || idNotif === 'ALL' || String(rows[i][0]) === idNotif) {
        sheetNotif.getRange(i + 1, 7).setValue('TRUE');
      }
    }
  }
  return { message: "Notifikasi ditandai sudah dibaca." };
}

function handleSavePushConfig(ss, payload) {
  const uid = String(payload.userId || '').trim();
  const topic = String(payload.ntfy_topic || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const data = sheetUsers.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === uid) {
      sheetUsers.getRange(i + 1, 9).setValue(topic);
      return { message: "Kanal Push Background HP berhasil disimpan.", ntfy_topic: topic };
    }
  }
  throw new Error("Akun user tidak ditemukan.");
}

// ==========================================
// --- 6. KELOLA USER (ADMIN) ---
// ==========================================
function handleAddUser(ss, payload) {
  const sheet = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).toLowerCase() === String(payload.username).toLowerCase().trim()) {
      throw new Error("Username sudah terdaftar! Gunakan username lain.");
    }
  }

  let lastNum = 0;
  for (let i = 1; i < data.length; i++) {
    const idStr = String(data[i][0] || '');
    if (idStr.indexOf('USR-') === 0) {
      const num = parseInt(idStr.split('-')[1], 10) || 0;
      if (num > lastNum) lastNum = num;
    }
  }
  const newId = 'USR-' + String(lastNum + 1).padStart(3, '0');
  const initialSaldo = isFieldUserRole(payload.role) ? (parseFloat(payload.saldo_um) || 0) : 0;

  sheet.appendRow([
    newId,
    String(payload.username).trim(),
    String(payload.password).trim(),
    String(payload.nama_lengkap).trim(),
    payload.role,
    initialSaldo,
    "Aktif",
    "",
    ""
  ]);

  return { message: `Akun ${payload.nama_lengkap} (${newId}) berhasil dibuat!` };
}

function handleToggleUserStatus(ss, payload) {
  const sheet = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.id_user)) {
      const current = String(data[i][6]);
      const nextStatus = current === 'Aktif' ? 'Nonaktif' : 'Aktif';
      sheet.getRange(i + 1, 7).setValue(nextStatus);
      return { message: `Status user diubah menjadi ${nextStatus}.` };
    }
  }
  throw new Error("User tidak ditemukan.");
}

// ==========================================
// --- 7. KELOLA MASTER KETERANGAN / KATEGORI ---
// ==========================================
function handleAddKategori(ss, payload) {
  const nama = String(payload.nama_kategori || '').trim();
  if (!nama) throw new Error("Nama keterangan tidak boleh kosong.");

  const isMfg = String(payload.divisi || '').trim() === 'Manufaktur';
  const prefix = isMfg ? 'KMF-' : 'KAT-';

  const sheet = getOrCreateSheet(ss, 'db_master_kategori', ['id_kategori', 'nama_kategori', 'status']);
  const data = sheet.getDataRange().getValues();

  let lastNum = 0;
  for (let i = 1; i < data.length; i++) {
    const idStr = String(data[i][0] || '');
    const samePool = isMfg ? (idStr.indexOf('KMF-') === 0) : (idStr.indexOf('KMF-') !== 0);
    if (samePool && String(data[i][1]).toLowerCase() === nama.toLowerCase()) {
      throw new Error("Keterangan tersebut sudah ada di daftar.");
    }
    if (idStr.indexOf(prefix) === 0) {
      const num = parseInt(idStr.split('-')[1], 10) || 0;
      if (num > lastNum) lastNum = num;
    }
  }

  const newId = prefix + String(lastNum + 1).padStart(3, '0');
  sheet.appendRow([newId, nama, 'Aktif']);

  return { message: `Keterangan "${nama}" berhasil ditambahkan.` };
}

function handleToggleKategori(ss, payload) {
  const sheet = getOrCreateSheet(ss, 'db_master_kategori', ['id_kategori', 'nama_kategori', 'status']);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.id_kategori)) {
      const next = String(data[i][2]) === 'Aktif' ? 'Nonaktif' : 'Aktif';
      sheet.getRange(i + 1, 3).setValue(next);
      return { message: `Status keterangan diubah menjadi ${next}.` };
    }
  }
  throw new Error("Data keterangan tidak ditemukan.");
}

function handleDeleteKategori(ss, payload) {
  const sheet = getOrCreateSheet(ss, 'db_master_kategori', ['id_kategori', 'nama_kategori', 'status']);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.id_kategori)) {
      sheet.deleteRow(i + 1);
      return { message: "Keterangan berhasil dihapus." };
    }
  }
  throw new Error("Data keterangan tidak ditemukan.");
}

// ==========================================
// --- 8. CRUD TRANSAKSI LANGSUNG (ADMIN) ---
// ==========================================
function handleAdminEditTrx(ss, payload) {
  const sheetTrx = getOrCreateSheet(ss, 'db_transaksi', ['id_transaksi', 'tanggal_input', 'id_user', 'kategori', 'keterangan_manual', 'nominal', 'url_nota', 'status_approval', 'approved_by', 'waktu_approval']);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);

  const trxs = sheetTrx.getDataRange().getValues();
  let rowIndex = -1;
  let oldRow = null;

  for (let i = 1; i < trxs.length; i++) {
    if (String(trxs[i][0]) === String(payload.id_transaksi)) {
      rowIndex = i + 1;
      oldRow = trxs[i];
      break;
    }
  }
  if (rowIndex === -1) throw new Error("Transaksi tidak ditemukan.");

  const idTrx = String(oldRow[0]);
  const isMfgTrx = idTrx.indexOf('MFG-') === 0;
  const idUser = String(oldRow[2]);
  const oldNominal = parseFloat(oldRow[5]) || 0;
  const oldStatus = String(oldRow[7] || 'Pending');

  const newKategori = String(payload.kategori || oldRow[3]).trim();
  const newKetManual = String(payload.keterangan_manual !== undefined ? payload.keterangan_manual : oldRow[4]).trim();
  const newNominal = parseFloat(payload.nominal) || 0;
  const newStatus = String(payload.status_approval || oldStatus).trim();
  const tglNow = formatDateIndo(new Date());

  if (newNominal <= 0) throw new Error("Nominal harus lebih dari Rp 0.");

  let newUrlNota = String(oldRow[6] || '');
  if (payload.notaBase64) {
    newUrlNota = uploadNotaImageToDrive(payload.notaBase64, payload.notaMimeType, idUser);
  }

  let saldoDelta = 0;
  if (oldStatus === 'Approved' && newStatus === 'Approved') {
    saldoDelta = oldNominal - newNominal;
  } else if (oldStatus === 'Approved' && newStatus !== 'Approved') {
    saldoDelta = oldNominal;
  } else if (oldStatus !== 'Approved' && newStatus === 'Approved') {
    saldoDelta = -newNominal;
  }

  let userName = idUser;
  const users = sheetUsers.getDataRange().getValues();
  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]) === idUser) {
      userName = String(users[i][3] || idUser);
      if (!isMfgTrx && saldoDelta !== 0) {
        const curSaldo = parseFloat(users[i][5]) || 0;
        sheetUsers.getRange(i + 1, 6).setValue(curSaldo + saldoDelta);
      }
      break;
    }
  }

  if (saldoDelta !== 0) {
    if (isMfgTrx) {
      const curMfgBal = calculateKasManufakturBalance(sheetKas);
      if (saldoDelta < 0 && curMfgBal < Math.abs(saldoDelta)) {
        throw new Error(`Saldo Kas Manufaktur tidak mencukupi untuk selisih perubahan ini (Tersedia: Rp ${curMfgBal.toLocaleString('id-ID')}).`);
      }
      const nextMfgBal = curMfgBal + saldoDelta;
      const jenisMut = saldoDelta > 0 ? "In (Koreksi Manufaktur)" : "Expense Manufaktur";
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglNow,
        jenisMut,
        idUser,
        Math.abs(saldoDelta),
        `Edit Nota Manufaktur ${idTrx} (${userName}): ${oldStatus} Rp ${oldNominal.toLocaleString('id-ID')} -> ${newStatus} Rp ${newNominal.toLocaleString('id-ID')}`,
        payload.pic_nama,
        nextMfgBal
      ]);
    } else {
      const currentKasInduk = calculateKasIndukBalance(sheetKas);
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglNow,
        "Koreksi Admin",
        idUser,
        Math.abs(saldoDelta),
        `Edit Nota ${idTrx} (${userName}): ${oldStatus} Rp ${oldNominal.toLocaleString('id-ID')} -> ${newStatus} Rp ${newNominal.toLocaleString('id-ID')}`,
        payload.pic_nama,
        currentKasInduk
      ]);
    }
  }

  sheetTrx.getRange(rowIndex, 4).setValue(newKategori);
  sheetTrx.getRange(rowIndex, 5).setValue(newKetManual);
  sheetTrx.getRange(rowIndex, 6).setValue(newNominal);
  sheetTrx.getRange(rowIndex, 7).setValue(newUrlNota);
  sheetTrx.getRange(rowIndex, 8).setValue(newStatus);
  sheetTrx.getRange(rowIndex, 9).setValue(payload.pic_nama);
  sheetTrx.getRange(rowIndex, 10).setValue(tglNow);

  return { message: `Transaksi ${idTrx} berhasil diperbarui.` };
}

function handleAdminDeleteTrx(ss, payload) {
  const sheetTrx = getOrCreateSheet(ss, 'db_transaksi', ['id_transaksi', 'tanggal_input', 'id_user', 'kategori', 'keterangan_manual', 'nominal', 'url_nota', 'status_approval', 'approved_by', 'waktu_approval']);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);

  const trxs = sheetTrx.getDataRange().getValues();
  let rowIndex = -1;
  let oldRow = null;

  for (let i = 1; i < trxs.length; i++) {
    if (String(trxs[i][0]) === String(payload.id_transaksi)) {
      rowIndex = i + 1;
      oldRow = trxs[i];
      break;
    }
  }
  if (rowIndex === -1) throw new Error("Transaksi tidak ditemukan.");

  const idTrx = String(oldRow[0]);
  const isMfgTrx = idTrx.indexOf('MFG-') === 0;
  const idUser = String(oldRow[2]);
  const oldNominal = parseFloat(oldRow[5]) || 0;
  const oldStatus = String(oldRow[7] || 'Pending');
  const tglNow = formatDateIndo(new Date());

  if (oldStatus === 'Approved' && oldNominal > 0) {
    let userName = idUser;
    const users = sheetUsers.getDataRange().getValues();
    for (let i = 1; i < users.length; i++) {
      if (String(users[i][0]) === idUser) {
        userName = String(users[i][3] || idUser);
        if (!isMfgTrx) {
          const curSaldo = parseFloat(users[i][5]) || 0;
          sheetUsers.getRange(i + 1, 6).setValue(curSaldo + oldNominal);
        }
        break;
      }
    }

    if (isMfgTrx) {
      const curMfgBal = calculateKasManufakturBalance(sheetKas);
      const nextMfgBal = curMfgBal + oldNominal;
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglNow,
        "In (Koreksi Manufaktur)",
        idUser,
        oldNominal,
        `Hapus Nota Manufaktur Approved ${idTrx} (${userName}) - Saldo Kas Manufaktur dikembalikan`,
        payload.pic_nama,
        nextMfgBal
      ]);
    } else {
      const currentKasInduk = calculateKasIndukBalance(sheetKas);
      const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
      sheetKas.appendRow([
        idKas,
        tglNow,
        "Koreksi Hapus",
        idUser,
        oldNominal,
        `Hapus Nota Approved ${idTrx} (${userName}) - Saldo UM dikembalikan`,
        payload.pic_nama,
        currentKasInduk
      ]);
    }
  }

  sheetTrx.deleteRow(rowIndex);
  return { message: `Transaksi ${idTrx} berhasil dihapus.` };
}

// ==========================================
// --- 9. CRUD USER LANGSUNG (ADMIN) ---
// ==========================================
function handleAdminEditUser(ss, payload) {
  const sheet = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const data = sheet.getDataRange().getValues();
  let rowIndex = -1;
  let oldRow = null;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.id_user)) {
      rowIndex = i + 1;
      oldRow = data[i];
    } else if (String(data[i][1]).toLowerCase() === String(payload.username).toLowerCase().trim()) {
      throw new Error("Username sudah digunakan oleh akun lain!");
    }
  }
  if (rowIndex === -1) throw new Error("Akun user tidak ditemukan.");

  const newPass = String(payload.password || '').trim() !== '' ? String(payload.password).trim() : String(oldRow[2]);
  const newSaldo = isFieldUserRole(payload.role) ? (parseFloat(payload.saldo_um) || 0) : 0;

  sheet.getRange(rowIndex, 2).setValue(String(payload.username).trim());
  sheet.getRange(rowIndex, 3).setValue(newPass);
  sheet.getRange(rowIndex, 4).setValue(String(payload.nama_lengkap).trim());
  sheet.getRange(rowIndex, 5).setValue(payload.role);
  sheet.getRange(rowIndex, 6).setValue(newSaldo);
  sheet.getRange(rowIndex, 7).setValue(payload.status || 'Aktif');

  return { message: `Data akun ${payload.nama_lengkap} berhasil diperbarui.` };
}

function handleAdminDeleteUser(ss, payload) {
  const sheet = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.id_user)) {
      sheet.deleteRow(i + 1);
      return { message: "Akun user berhasil dihapus permanen." };
    }
  }
  throw new Error("Akun user tidak ditemukan.");
}

// ==========================================
// --- 10. REQUEST PERUBAHAN STAF & APPROVAL ADMIN ---
// ==========================================
function handleSubmitRequestPerubahan(ss, payload) {
  const sheetReq = getOrCreateSheet(ss, 'db_request_perubahan', ['id_request', 'id_transaksi', 'jenis_request', 'request_by', 'alasan', 'data_baru', 'status_request', 'approved_by']);
  const reqData = sheetReq.getDataRange().getValues();

  for (let i = 1; i < reqData.length; i++) {
    if (String(reqData[i][1]) === String(payload.id_transaksi) && String(reqData[i][6]) === 'Pending') {
      throw new Error("Transaksi ini sudah memiliki pengajuan perubahan yang menunggu persetujuan Admin.");
    }
  }

  const alasan = String(payload.alasan || '').trim();
  if (!alasan) throw new Error("Alasan pengajuan perubahan wajib diisi.");

  const idReq = "REQ-" + String(new Date().getTime()).slice(-8);
  let dataBaruStr = '';
  if (payload.jenis_request === 'Request Edit') {
    const dataBaruObj = Object.assign({}, payload.data_baru || {});
    if (payload.notaBase64) {
      dataBaruObj.url_nota_baru = uploadNotaImageToDrive(
        payload.notaBase64,
        payload.notaMimeType,
        payload.request_by
      );
    }
    dataBaruStr = JSON.stringify(dataBaruObj);
  }

  sheetReq.appendRow([
    idReq,
    String(payload.id_transaksi),
    String(payload.jenis_request),
    String(payload.request_by),
    alasan,
    dataBaruStr,
    "Pending",
    ""
  ]);

  const userName = getUserNameById(ss, payload.request_by);
  const isMfgReq = String(payload.id_transaksi || '').indexOf('MFG-') === 0;
  notifyAllAdmins(
    ss,
    'Pengajuan Perubahan Nota',
    `${userName} mengajukan ${payload.jenis_request} untuk transaksi ${payload.id_transaksi} (${idReq}).`,
    'req_perubahan_admin',
    isMfgReq ? 'Manufaktur' : 'Distribusi'
  );

  return { message: "Pengajuan perubahan berhasil dikirim ke Admin." };
}

function handleApproveRequestPerubahan(ss, payload) {
  const sheetReq = getOrCreateSheet(ss, 'db_request_perubahan', ['id_request', 'id_transaksi', 'jenis_request', 'request_by', 'alasan', 'data_baru', 'status_request', 'approved_by']);
  const sheetTrx = getOrCreateSheet(ss, 'db_transaksi', ['id_transaksi', 'tanggal_input', 'id_user', 'kategori', 'keterangan_manual', 'nominal', 'url_nota', 'status_approval', 'approved_by', 'waktu_approval']);
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  const sheetKas = getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);

  const reqs = sheetReq.getDataRange().getValues();
  let reqRowIdx = -1;
  let reqRow = null;

  for (let i = 1; i < reqs.length; i++) {
    if (String(reqs[i][0]) === String(payload.id_request)) {
      reqRowIdx = i + 1;
      reqRow = reqs[i];
      break;
    }
  }

  if (reqRowIdx === -1) throw new Error("Data pengajuan tidak ditemukan.");
  if (String(reqRow[6]) !== 'Pending') throw new Error("Pengajuan ini sudah diproses sebelumnya.");

  const idTrx = String(reqRow[1]);
  const jenisReq = String(reqRow[2]);
  const dataBaruJson = String(reqRow[5] || '');

  if (payload.keputusan === 'Approved') {
    const trxs = sheetTrx.getDataRange().getValues();
    let trxRowIdx = -1;
    let trxRow = null;

    for (let i = 1; i < trxs.length; i++) {
      if (String(trxs[i][0]) === idTrx) {
        trxRowIdx = i + 1;
        trxRow = trxs[i];
        break;
      }
    }

    if (trxRowIdx === -1) throw new Error("Transaksi target sudah tidak ditemukan di database.");

    const idUser = String(trxRow[2]);
    const isMfgTrx = idTrx.indexOf('MFG-') === 0;
    const oldNominal = parseFloat(trxRow[5]) || 0;
    const trxStatus = String(trxRow[7] || 'Pending');
    const tglNow = formatDateIndo(new Date());

    if (jenisReq === 'Request Delete') {
      if (trxStatus === 'Approved' && oldNominal > 0) {
        let userName = idUser;
        const users = sheetUsers.getDataRange().getValues();
        for (let i = 1; i < users.length; i++) {
          if (String(users[i][0]) === idUser) {
            userName = String(users[i][3] || idUser);
            if (!isMfgTrx) {
              const curSaldo = parseFloat(users[i][5]) || 0;
              sheetUsers.getRange(i + 1, 6).setValue(curSaldo + oldNominal);
            }
            break;
          }
        }
        if (isMfgTrx) {
          const curMfgBal = calculateKasManufakturBalance(sheetKas);
          const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
          sheetKas.appendRow([
            idKas, tglNow, "In (Koreksi Manufaktur)", idUser, oldNominal,
            `ACC Hapus Nota Manufaktur ${idTrx} (${userName})`, payload.pic_nama, curMfgBal + oldNominal
          ]);
        } else {
          const currentKasInduk = calculateKasIndukBalance(sheetKas);
          const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
          sheetKas.appendRow([
            idKas, tglNow, "Koreksi Hapus", idUser, oldNominal,
            `ACC Hapus Nota ${idTrx} (${userName})`, payload.pic_nama, currentKasInduk
          ]);
        }
      }
      sheetTrx.deleteRow(trxRowIdx);
    } else if (jenisReq === 'Request Edit') {
      let dataBaru = {};
      try { dataBaru = JSON.parse(dataBaruJson); } catch (e) {}
      const newKategori = String(dataBaru.kategori || trxRow[3]).trim();
      const newKet = String(dataBaru.keterangan_manual !== undefined ? dataBaru.keterangan_manual : trxRow[4]).trim();
      const newNominal = parseFloat(dataBaru.nominal) || oldNominal;

      if (trxStatus === 'Approved' && newNominal !== oldNominal) {
        const diff = oldNominal - newNominal;
        let userName = idUser;
        const users = sheetUsers.getDataRange().getValues();
        for (let i = 1; i < users.length; i++) {
          if (String(users[i][0]) === idUser) {
            userName = String(users[i][3] || idUser);
            if (!isMfgTrx) {
              const curSaldo = parseFloat(users[i][5]) || 0;
              sheetUsers.getRange(i + 1, 6).setValue(curSaldo + diff);
            }
            break;
          }
        }
        if (isMfgTrx) {
          const curMfgBal = calculateKasManufakturBalance(sheetKas);
          if (diff < 0 && curMfgBal < Math.abs(diff)) {
            throw new Error(`Saldo Kas Manufaktur tidak mencukupi untuk kenaikan nominal nota (Tersedia: Rp ${curMfgBal.toLocaleString('id-ID')}).`);
          }
          const jenisMut = diff > 0 ? "In (Koreksi Manufaktur)" : "Expense Manufaktur";
          const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
          sheetKas.appendRow([
            idKas, tglNow, jenisMut, idUser, Math.abs(diff),
            `ACC Edit Nota Manufaktur ${idTrx} (${userName}): Rp ${oldNominal.toLocaleString('id-ID')} -> Rp ${newNominal.toLocaleString('id-ID')}`,
            payload.pic_nama, curMfgBal + diff
          ]);
        } else {
          const currentKasInduk = calculateKasIndukBalance(sheetKas);
          const idKas = "KAS-" + String(new Date().getTime()).slice(-8);
          sheetKas.appendRow([
            idKas, tglNow, "Koreksi Edit", idUser, Math.abs(diff),
            `ACC Edit Nota ${idTrx} (${userName}): Rp ${oldNominal.toLocaleString('id-ID')} -> Rp ${newNominal.toLocaleString('id-ID')}`,
            payload.pic_nama, currentKasInduk
          ]);
        }
      }

      sheetTrx.getRange(trxRowIdx, 4).setValue(newKategori);
      sheetTrx.getRange(trxRowIdx, 5).setValue(newKet);
      sheetTrx.getRange(trxRowIdx, 6).setValue(newNominal);
      if (dataBaru.url_nota_baru) {
        sheetTrx.getRange(trxRowIdx, 7).setValue(String(dataBaru.url_nota_baru).trim());
      }
    }
  }

  sheetReq.getRange(reqRowIdx, 7).setValue(payload.keputusan);
  sheetReq.getRange(reqRowIdx, 8).setValue(payload.pic_nama);

  const requesterId = String(reqRow[3] || '').trim();
  const isMfgTrxNotif = idTrx.indexOf('MFG-') === 0;
  if (requesterId) {
    createNotification(
      ss,
      requesterId,
      `Pengajuan Perubahan ${payload.keputusan}`,
      `Pengajuan ${jenisReq} untuk transaksi ${idTrx} telah di-${payload.keputusan} oleh ${payload.pic_nama}.`,
      payload.keputusan === 'Approved' ? 'trx_approved' : 'trx_rejected',
      isMfgTrxNotif ? 'Manufaktur' : 'Distribusi'
    );
  }

  return { message: `Pengajuan ${payload.id_request} berhasil di-${payload.keputusan}.` };
}

// ==========================================
// --- HELPER: AUTO-CREATE SHEET & HEADER ---
// ==========================================
function getOrCreateSheet(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (headers && headers.length > 0) {
      sheet.appendRow(headers);
    }
  }
  return sheet;
}

// ==========================================
// --- HELPER: FORMAT TANGGAL INDONESIA ---
// ==========================================
function formatDateIndo(dateObj) {
  const d = (dateObj instanceof Date && !isNaN(dateObj.getTime())) ? dateObj : new Date();
  return Utilities.formatDate(d, "Asia/Jakarta", "dd/MM/yyyy HH:mm");
}

function formatCellDateIndo(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, "Asia/Jakarta", "dd/MM/yyyy HH:mm");
  }
  return String(val || '').trim();
}

function extractIsoDateFromCell(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, "Asia/Jakarta", "yyyy-MM-dd");
  }
  const raw = String(val || '').trim().split(' ')[0];
  const parts = raw.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  return '';
}

// ==========================================
// --- HELPER: KALKULASI SALDO KAS INDUK & MANUFAKTUR ---
// ==========================================
function calculateKasIndukBalance(sheetKas) {
  if (!sheetKas) return 0;
  const data = sheetKas.getDataRange().getValues();
  let balance = 0;
  for (let i = 1; i < data.length; i++) {
    const jenis = String(data[i][2] || '').trim();
    const tujuan = String(data[i][3] || '').trim();
    const nominal = parseFloat(data[i][4]) || 0;
    if (isManufakturKasRow(jenis, tujuan)) continue;

    if (jenis === 'In' || jenis === 'In (Retur Top-Up)' || jenis === 'In (Pengembalian Saldo Driver)') {
      balance += nominal;
    } else if (jenis.indexOf('Out (Top-Up') === 0 || jenis === 'Out (Transfer ke Pabrik)' || jenis === 'Out (Transfer ke Kas Manufaktur)') {
      balance -= nominal;
    }
  }
  return balance;
}

function calculateKasManufakturBalance(sheetKas) {
  if (!sheetKas) return 0;
  const data = sheetKas.getDataRange().getValues();
  let balance = 0;
  for (let i = 1; i < data.length; i++) {
    const jenis = String(data[i][2] || '').trim();
    const tujuan = String(data[i][3] || '').trim();
    const nominal = parseFloat(data[i][4]) || 0;
    if (!isManufakturKasRow(jenis, tujuan)) continue;

    if (jenis.indexOf('In') === 0) {
      balance += nominal;
    } else if (jenis.indexOf('Expense') === 0 || jenis.indexOf('Out') === 0) {
      balance -= nominal;
    }
  }
  return balance;
}

// ==========================================
// --- HELPER: INISIALISASI DATA AWAL JIKA SHEET KOSONG ---
// ==========================================
function ensureDefaultSheetsAndSeed(ss) {
  const sheetUsers = getOrCreateSheet(ss, 'db_users', ['id_user', 'username', 'password', 'nama_lengkap', 'role', 'saldo_um', 'status', 'foto_profil', 'ntfy_topic']);
  if (sheetUsers.getLastColumn() < 8) {
    sheetUsers.getRange(1, 8).setValue('foto_profil');
  }
  if (sheetUsers.getLastColumn() < 9) {
    sheetUsers.getRange(1, 9).setValue('ntfy_topic');
  }
  if (sheetUsers.getLastRow() <= 1) {
    sheetUsers.appendRow(['USR-001', 'admin', 'admin123', 'Administrator Finance', 'Admin', 0, 'Aktif', '', '']);
  }

  const sheetKat = getOrCreateSheet(ss, 'db_master_kategori', ['id_kategori', 'nama_kategori', 'status']);
  if (sheetKat.getLastRow() <= 1) {
    sheetKat.appendRow(['KAT-001', 'BBM / Bensin', 'Aktif']);
    sheetKat.appendRow(['KAT-002', 'Tol & Parkir', 'Aktif']);
    sheetKat.appendRow(['KAT-003', 'Konsumsi / Uang Makan', 'Aktif']);
    sheetKat.appendRow(['KMF-001', 'Sparepart & Maintenance Mesin', 'Aktif']);
    sheetKat.appendRow(['KMF-002', 'Bahan Pembantu Produksi', 'Aktif']);
  }

  getOrCreateSheet(ss, 'db_transaksi', ['id_transaksi', 'tanggal_input', 'id_user', 'kategori', 'keterangan_manual', 'nominal', 'url_nota', 'status_approval', 'approved_by', 'waktu_approval']);
  getOrCreateSheet(ss, 'db_kas_induk', ['id_kas', 'tanggal', 'jenis_mutasi', 'id_user_tujuan', 'nominal', 'keterangan', 'pic_finance', 'saldo_akhir']);
  getOrCreateSheet(ss, 'db_request_perubahan', ['id_request', 'id_transaksi', 'jenis_request', 'request_by', 'alasan', 'data_baru', 'status_request', 'approved_by']);
  getOrCreateSheet(ss, 'db_request_topup', ['id_req_topup', 'tanggal', 'id_user', 'nominal_request', 'nominal_approved', 'keterangan', 'status', 'processed_by', 'waktu_proses']);
  getOrCreateSheet(ss, 'db_transfer_saldo', ['id_transfer', 'tanggal', 'jenis_transfer', 'id_pengirim', 'id_penerima', 'nominal', 'keterangan', 'status', 'approved_by', 'waktu_proses']);
  getOrCreateSheet(ss, 'db_notifications', ['id_notif', 'tanggal', 'target_user_id', 'title', 'body', 'category', 'is_read', 'divisi']);
}

// ==========================================
// --- 11. LOGIN & DASHBOARD DATA ---
// ==========================================
function handleLogin(ss, username, password) {
  ensureDefaultSheetsAndSeed(ss);
  const uname = String(username || '').trim().toLowerCase();
  const pass = String(password || '').trim();

  if (!uname || !pass) {
    throw new Error("Username dan password wajib diisi.");
  }

  const sheetUsers = ss.getSheetByName('db_users');
  const data = sheetUsers.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    const rowUname = String(data[i][1] || '').trim().toLowerCase();
    const rowPass = String(data[i][2] || '').trim();
    if (rowUname === uname && rowPass === pass) {
      const status = String(data[i][6] || 'Aktif').trim();
      if (status !== 'Aktif') {
        throw new Error("Akun Anda berstatus Nonaktif. Hubungi Admin/Finance.");
      }
      return {
        id_user: String(data[i][0]),
        username: String(data[i][1]),
        nama_lengkap: String(data[i][3]),
        role: String(data[i][4]),
        saldo_um: parseFloat(data[i][5]) || 0,
        status: status,
        foto_profil: formatDriveImageUrl(data[i][7]),
        ntfy_topic: String(data[i][8] || '').trim()
      };
    }
  }

  throw new Error("Username atau password salah.");
}

function handleGetDashboard(ss, userId, role) {
  ensureDefaultSheetsAndSeed(ss);
  checkAndTriggerScheduledDailySummary(ss);
  const uid = String(userId || '').trim();

  const sheetUsers = ss.getSheetByName('db_users');
  const sheetTrx = ss.getSheetByName('db_transaksi');
  const sheetKas = ss.getSheetByName('db_kas_induk');
  const sheetKat = ss.getSheetByName('db_master_kategori');
  const sheetReq = ss.getSheetByName('db_request_perubahan');
  const sheetReqTopup = ss.getSheetByName('db_request_topup');
  const sheetTransfer = ss.getSheetByName('db_transfer_saldo');

  const usersRaw = sheetUsers.getDataRange().getValues();
  const userMap = {};
  const allUsers = [];
  const drivers = [];
  const peerDrivers = [];
  const manufakturUsers = [];
  let activeUserRow = null;

  for (let i = 1; i < usersRaw.length; i++) {
    const uObj = {
      id_user: String(usersRaw[i][0] || '').trim(),
      username: String(usersRaw[i][1] || '').trim(),
      nama_lengkap: String(usersRaw[i][3] || '').trim(),
      role: String(usersRaw[i][4] || '').trim(),
      saldo_um: parseFloat(usersRaw[i][5]) || 0,
      status: String(usersRaw[i][6] || 'Aktif').trim(),
      foto_profil: formatDriveImageUrl(usersRaw[i][7]),
      ntfy_topic: String(usersRaw[i][8] || '').trim()
    };
    if (!uObj.id_user) continue;
    userMap[uObj.id_user] = uObj;
    allUsers.push(uObj);

    if (isFieldUserRole(uObj.role)) {
      drivers.push(uObj);
      if (uObj.status === 'Aktif') {
        peerDrivers.push({
          id_user: uObj.id_user,
          nama_lengkap: uObj.nama_lengkap,
          role: uObj.role
        });
      }
    } else if (isManufakturRole(uObj.role)) {
      manufakturUsers.push(uObj);
    }

    if (uObj.id_user === uid) {
      activeUserRow = uObj;
    }
  }

  if (!activeUserRow || activeUserRow.status !== 'Aktif') {
    throw new Error("SESSION_INVALID: Akun tidak ditemukan atau telah dinonaktifkan.");
  }

  const effectiveRole = activeUserRow.role;
  const isAdmin = (effectiveRole === 'Admin' || effectiveRole === 'Super Admin');

  const katRaw = sheetKat.getDataRange().getValues();
  const kategoriAktif = [];
  const kategoriAll = [];
  const kategoriMfgAktif = [];
  const kategoriMfgAll = [];

  for (let i = 1; i < katRaw.length; i++) {
    const idKat = String(katRaw[i][0] || '').trim();
    const namaKat = String(katRaw[i][1] || '').trim();
    const stKat = String(katRaw[i][2] || 'Aktif').trim();
    if (!idKat || !namaKat) continue;

    const itemKat = { id_kategori: idKat, nama_kategori: namaKat, status: stKat };
    if (idKat.indexOf('KMF-') === 0) {
      kategoriMfgAll.push(itemKat);
      if (stKat === 'Aktif') kategoriMfgAktif.push(namaKat);
    } else {
      kategoriAll.push(itemKat);
      if (stKat === 'Aktif') kategoriAktif.push(namaKat);
    }
  }

  const trxRaw = sheetTrx.getDataRange().getValues();
  const transaksi = [];
  const transaksiMfg = [];
  const trxMap = {};

  for (let i = 1; i < trxRaw.length; i++) {
    const idTrx = String(trxRaw[i][0] || '').trim();
    if (!idTrx) continue;

    const tUserId = String(trxRaw[i][2] || '').trim();
    const uInfo = userMap[tUserId] || { nama_lengkap: tUserId, role: '-' };
    const isMfg = idTrx.indexOf('MFG-') === 0;

    const tObj = {
      id_transaksi: idTrx,
      tanggal: formatCellDateIndo(trxRaw[i][1]),
      tanggal_iso: extractIsoDateFromCell(trxRaw[i][1]),
      id_user: tUserId,
      nama_driver: uInfo.nama_lengkap,
      role_user: uInfo.role,
      divisi: isMfg ? 'Manufaktur' : 'Distribusi',
      kategori: String(trxRaw[i][3] || '').trim(),
      keterangan: String(trxRaw[i][4] || '').trim(),
      nominal: parseFloat(trxRaw[i][5]) || 0,
      url_nota: String(trxRaw[i][6] || '').trim(),
      status: String(trxRaw[i][7] || 'Pending').trim(),
      approved_by: String(trxRaw[i][8] || '').trim(),
      waktu_approval: formatCellDateIndo(trxRaw[i][9])
    };
    trxMap[idTrx] = tObj;

    if (!isAdmin && tUserId !== uid) continue;

    if (isMfg) {
      transaksiMfg.push(tObj);
    } else {
      transaksi.push(tObj);
    }
  }
  transaksi.reverse();
  transaksiMfg.reverse();

  const reqRaw = sheetReq.getDataRange().getValues();
  const requestPerubahan = [];
  const requestPerubahanMfg = [];

  for (let i = 1; i < reqRaw.length; i++) {
    const idReq = String(reqRaw[i][0] || '').trim();
    if (!idReq) continue;

    const idTrx = String(reqRaw[i][1] || '').trim();
    const reqBy = String(reqRaw[i][3] || '').trim();
    if (!isAdmin && reqBy !== uid) continue;

    const uInfo = userMap[reqBy] || { nama_lengkap: reqBy };
    let dataBaruObj = null;
    const rawDataBaru = String(reqRaw[i][5] || '').trim();
    if (rawDataBaru) {
      try { dataBaruObj = JSON.parse(rawDataBaru); } catch (e) {}
    }

    const rObj = {
      id_request: idReq,
      id_transaksi: idTrx,
      jenis_request: String(reqRaw[i][2] || '').trim(),
      request_by: reqBy,
      nama_driver: uInfo.nama_lengkap,
      alasan: String(reqRaw[i][4] || '').trim(),
      data_baru: dataBaruObj,
      status_request: String(reqRaw[i][6] || 'Pending').trim(),
      approved_by: String(reqRaw[i][7] || '').trim(),
      trx_lama: trxMap[idTrx] || null
    };

    if (idTrx.indexOf('MFG-') === 0) {
      requestPerubahanMfg.push(rObj);
    } else {
      requestPerubahan.push(rObj);
    }
  }
  requestPerubahan.reverse();
  requestPerubahanMfg.reverse();

  const kasRaw = sheetKas.getDataRange().getValues();
  const kasIndukHistory = [];
  const kasManufakturHistory = [];
  const driverTopups = [];

  for (let i = 1; i < kasRaw.length; i++) {
    const idKas = String(kasRaw[i][0] || '').trim();
    if (!idKas) continue;

    const jenisMut = String(kasRaw[i][2] || '').trim();
    const tujuan = String(kasRaw[i][3] || '').trim();
    const kObj = {
      id_kas: idKas,
      tanggal: formatCellDateIndo(kasRaw[i][1]),
      jenis_mutasi: jenisMut,
      id_user_tujuan: tujuan,
      nominal: parseFloat(kasRaw[i][4]) || 0,
      keterangan: String(kasRaw[i][5] || '').trim(),
      pic_finance: String(kasRaw[i][6] || '').trim(),
      saldo_akhir: parseFloat(kasRaw[i][7]) || 0
    };

    if (isAdmin) {
      if (isManufakturKasRow(jenisMut, tujuan)) {
        kasManufakturHistory.push(kObj);
      } else {
        kasIndukHistory.push(kObj);
      }
    }

    if (tujuan === uid && jenisMut.indexOf('Out (Top-Up') === 0) {
      let stTopup = 'Accepted';
      if (jenisMut === 'Out (Top-Up Pending)') stTopup = 'Pending';
      else if (jenisMut === 'Out (Top-Up Ditolak)') stTopup = 'Rejected';

      driverTopups.push({
        id_kas: idKas,
        tanggal: kObj.tanggal,
        jenis_mutasi: jenisMut,
        nominal: kObj.nominal,
        keterangan: kObj.keterangan,
        pic_finance: kObj.pic_finance,
        status_topup: stTopup
      });
    }
  }
  kasIndukHistory.reverse();
  kasManufakturHistory.reverse();
  driverTopups.reverse();

  const saldoKasInduk = calculateKasIndukBalance(sheetKas);
  const saldoKasManufaktur = calculateKasManufakturBalance(sheetKas);

  const reqTopupRaw = sheetReqTopup.getDataRange().getValues();
  const requestTopups = [];
  for (let i = 1; i < reqTopupRaw.length; i++) {
    const idRt = String(reqTopupRaw[i][0] || '').trim();
    if (!idRt) continue;
    const reqUid = String(reqTopupRaw[i][2] || '').trim();
    if (!isAdmin && reqUid !== uid) continue;
    const uInfo = userMap[reqUid] || { nama_lengkap: reqUid, role: '-' };
    requestTopups.push({
      id_req_topup: idRt,
      tanggal: formatCellDateIndo(reqTopupRaw[i][1]),
      id_user: reqUid,
      nama_user: uInfo.nama_lengkap,
      role_user: uInfo.role,
      nominal_request: parseFloat(reqTopupRaw[i][3]) || 0,
      nominal_approved: parseFloat(reqTopupRaw[i][4]) || 0,
      keterangan: String(reqTopupRaw[i][5] || '').trim(),
      status: String(reqTopupRaw[i][6] || 'Pending').trim(),
      processed_by: String(reqTopupRaw[i][7] || '').trim(),
      waktu_proses: formatCellDateIndo(reqTopupRaw[i][8])
    });
  }
  requestTopups.reverse();

  const trfRaw = sheetTransfer.getDataRange().getValues();
  const transferSaldos = [];
  for (let i = 1; i < trfRaw.length; i++) {
    const idTrf = String(trfRaw[i][0] || '').trim();
    if (!idTrf) continue;
    const sId = String(trfRaw[i][3] || '').trim();
    const tId = String(trfRaw[i][4] || '').trim();
    if (!isAdmin && sId !== uid && tId !== uid) continue;
    const sInfo = userMap[sId] || { nama_lengkap: sId, role: '-' };
    const tInfo = tId === 'KAS-INDUK'
      ? { nama_lengkap: 'Kas Induk Admin', role: 'Admin' }
      : (userMap[tId] || { nama_lengkap: tId, role: '-' });

    transferSaldos.push({
      id_transfer: idTrf,
      tanggal: formatCellDateIndo(trfRaw[i][1]),
      jenis_transfer: String(trfRaw[i][2] || '').trim(),
      id_pengirim: sId,
      nama_pengirim: sInfo.nama_lengkap,
      id_penerima: tId,
      nama_penerima: tInfo.nama_lengkap,
      nominal: parseFloat(trfRaw[i][5]) || 0,
      keterangan: String(trfRaw[i][6] || '').trim(),
      status: String(trfRaw[i][7] || 'Pending').trim(),
      approved_by: String(trfRaw[i][8] || '').trim(),
      waktu_proses: formatCellDateIndo(trfRaw[i][9])
    });
  }
  transferSaldos.reverse();
  const notifRes = handleGetNotifications(ss, { userId: uid, divisi: '' });

  return {
    user_id: activeUserRow.id_user,
    user_nama: activeUserRow.nama_lengkap,
    user_role: effectiveRole,
    foto_profil: activeUserRow.foto_profil,
    ntfy_topic: activeUserRow.ntfy_topic,
    saldo_um: activeUserRow.saldo_um,
    saldo_kas_induk: saldoKasInduk,
    saldo_kas_manufaktur: saldoKasManufaktur,
    server_time: Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm:ss"),
    drivers: isAdmin ? drivers : [],
    peer_drivers: peerDrivers,
    manufaktur_users: isAdmin ? manufakturUsers : [],
    all_users: isAdmin ? allUsers : [],
    transaksi: transaksi,
    transaksi_mfg: transaksiMfg,
    request_perubahan: requestPerubahan,
    request_perubahan_mfg: requestPerubahanMfg,
    request_topups: requestTopups,
    transfer_saldos: transferSaldos,
    notifications: notifRes.notifications,
    unread_notif_count: notifRes.unread_count,
    unread_distribusi: notifRes.unread_distribusi,
    unread_manufaktur: notifRes.unread_manufaktur,
    driver_topups: driverTopups,
    kas_induk_history: kasIndukHistory,
    kas_manufaktur_history: kasManufakturHistory,
    kategori_aktif: kategoriAktif,
    kategori_all: kategoriAll,
    kategori_mfg_aktif: kategoriMfgAktif,
    kategori_mfg_all: kategoriMfgAll
  };
}
