/**
 * Spending-Log レシート写真の受け口(Google Apps Script)
 *
 * sp-logで撮った写真を受け取り、合言葉に対応する利用者のドライブのフォルダに保存する。
 * できるのは「写真を新しく保存する」ことだけで、一覧・閲覧・変更・削除の機能は持たない。
 *
 * これは公開用のひな形。合言葉とフォルダIDを入れた実物は private/ に置き、公開しないこと。
 * 仕様は spec/receipt-photo-upload.md を参照。
 */
const USERS = {
  // '合言葉(推測できない長い文字列)': { name: '利用者名', folderId: '写真の保存先フォルダのID' },
  'REPLACE_WITH_LONG_RANDOM_KEY': { name: 'user1', folderId: 'REPLACE_WITH_FOLDER_ID' },
};
const MAX_BYTES = 15 * 1024 * 1024;

// デプロイ前に1回実行する(ドライブの使用許可と、フォルダIDの確認のため)
function checkFolders() {
  Object.keys(USERS).forEach(function (key) {
    const u = USERS[key];
    console.log(u.name + ' → ' + DriveApp.getFolderById(u.folderId).getName());
  });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const key = String(req.key || '');
    if (!Object.prototype.hasOwnProperty.call(USERS, key)) return reply({ ok: false, error: 'auth' });
    const user = USERS[key];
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

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
