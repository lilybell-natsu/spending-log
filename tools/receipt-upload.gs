/**
 * Spending-Log レシート写真の受け口(Google Apps Script)
 *
 * sp-logで撮った写真を受け取り、合言葉に対応する利用者のドライブのフォルダに保存する。
 * また、Claudeが作った本人の取込ファイル(spending-log-receipts-*.json)をsp-logに渡す。
 * 写真の一覧・閲覧と、ファイルの変更・削除の機能は持たない。
 *
 * これは公開用のひな形。合言葉とフォルダIDを入れた実物は private/ に置き、公開しないこと。
 * 仕様は spec/receipt-photo-upload.md を参照。
 */
const USERS = {
  // '合言葉(推測できない長い文字列)': { name: '利用者名', folderId: '写真の保存先フォルダのID', importFolderId: '取込ファイルのフォルダのID' },
  'REPLACE_WITH_LONG_RANDOM_KEY': { name: 'user1', folderId: 'REPLACE_WITH_FOLDER_ID', importFolderId: 'REPLACE_WITH_IMPORT_FOLDER_ID' },
};
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_FILES = 30; // 1回に渡す取込ファイルの上限(残りは次回)

// デプロイ前に1回実行する(ドライブの使用許可と、フォルダIDの確認のため)
function checkFolders() {
  Object.keys(USERS).forEach(function (key) {
    const u = USERS[key];
    console.log(u.name + ' → ' + DriveApp.getFolderById(u.folderId).getName()
      + ' / ' + DriveApp.getFolderById(u.importFolderId).getName());
  });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const key = String(req.key || '');
    if (!Object.prototype.hasOwnProperty.call(USERS, key)) return reply({ ok: false, error: 'auth' });
    const user = USERS[key];

    if (req.action === 'receipts') {
      return reply({ ok: true, user: user.name, autoImport: true, files: newImportFiles(user, req.done) });
    }
    const folder = DriveApp.getFolderById(user.folderId);

    if (req.action === 'ping') return reply({ ok: true, user: user.name, folder: folder.getName() });
    if (req.action !== 'upload') return reply({ ok: false, error: 'bad_request' });

    const name = String(req.name || '');
    if (!/^receipt-\d{8}-\d{6}-[a-z0-9]{4,8}\.jpg$/.test(name)) return reply({ ok: false, error: 'bad_name' });
    // 送信のやり直しで同じ写真が二重に保存されるのを防ぐ
    if (folder.getFilesByName(name).hasNext()) return reply({ ok: true, user: user.name, duplicate: true });

    const bytes = Utilities.base64Decode(String(req.data || ''));
    if (bytes.length > MAX_BYTES) return reply({ ok: false, error: 'too_large' });
    // JPEG(先頭が FF D8 FF)以外は保存しない。Apps Scriptのバイトは符号付き
    if (bytes.length < 4 || (bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8 || (bytes[2] & 255) !== 0xFF) {
      return reply({ ok: false, error: 'bad_image' });
    }
    folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
    return reply({ ok: true, user: user.name });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'server' });
  }
}

// 本人の取込ファイルのうち、スマホがまだ取り込んでいないもの(done にない名前)を古い順に返す
function newImportFiles(user, done) {
  const seen = Array.isArray(done) ? done.map(String) : [];
  const files = DriveApp.getFolderById(user.importFolderId).getFiles();
  const found = [];
  while (files.hasNext()) {
    const file = files.next();
    const name = file.getName();
    if (/^spending-log-receipts-.+\.json$/.test(name) && seen.indexOf(name) < 0) {
      found.push({ file: file, name: name, time: file.getDateCreated().getTime() });
    }
  }
  found.sort(function (a, b) { return a.time - b.time; });
  return found.slice(0, MAX_FILES).map(function (f) {
    return { name: f.name, text: f.file.getBlob().getDataAsString('UTF-8') };
  });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
