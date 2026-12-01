// SECURITY PATCH — paste these helpers into code.gs
// Replace the existing assertAdminRole(payload) function with this version.

function assertAdminRole(payload) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const uid = String(payload.userId || payload.id_user || '').trim();

  if (!uid) {
    throw new Error('Akses ditolak: userId wajib dikirim.');
  }

  const sheetUsers = ss.getSheetByName('db_users');
  if (!sheetUsers) {
    throw new Error('Akses ditolak: sheet db_users tidak ditemukan.');
  }

  const rows = sheetUsers.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === uid) {
      const role = String(rows[i][4] || '').trim().toLowerCase();
      const status = String(rows[i][6] || 'Aktif').trim();

      if (status !== 'Aktif') {
        throw new Error('Akses ditolak: akun tidak aktif.');
      }

      if (role === 'admin' || role === 'super admin') {
        return;
      }

      throw new Error('Akses ditolak: hanya Admin/Finance yang dapat menjalankan tindakan ini.');
    }
  }

  throw new Error('Akses ditolak: akun tidak ditemukan.');
}

// Optional: prevent simultaneous approval/topup operations from race conditions.
// Wrap the mutation code inside this helper.
function withMutationLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// Validate that an ID belongs to an active account for non-admin actions.
function assertActiveUser(payload) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const uid = String(payload.userId || payload.sender_id || payload.request_by || '').trim();
  if (!uid) throw new Error('User ID wajib dikirim.');

  const sheetUsers = ss.getSheetByName('db_users');
  if (!sheetUsers) throw new Error('Sheet db_users tidak ditemukan.');

  const rows = sheetUsers.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === uid) {
      if (String(rows[i][6] || 'Aktif').trim() !== 'Aktif') {
        throw new Error('Akun Anda sudah dinonaktifkan.');
      }
      return {
        id_user: uid,
        role: String(rows[i][4] || '').trim(),
        nama_lengkap: String(rows[i][3] || '').trim()
      };
    }
  }

  throw new Error('Akun tidak ditemukan.');
}
