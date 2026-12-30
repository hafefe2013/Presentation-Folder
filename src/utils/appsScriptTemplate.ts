export interface AppsScriptConfigInput {
  spreadsheetId: string;
  sheetName: string;
  driveFolderId: string;
  passcode: string;
}

function escapeJsString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' ');
}

export function generateAppsScriptCode(input: AppsScriptConfigInput): string {
  const spreadsheetId = escapeJsString(input.spreadsheetId.trim());
  const sheetName = escapeJsString(input.sheetName.trim() || 'ประวัติเสนอแฟ้ม');
  const driveFolderId = escapeJsString(input.driveFolderId.trim());
  const passcode = escapeJsString(input.passcode.trim());

  return `// ===== ตั้งค่า Google Sheet & Google Drive (ร.151) =====
// แก้ไขค่าด้านล่างให้ตรงกับไฟล์ของคุณ (เว้น SPREADSHEET_ID ว่างได้หากวางสคริปต์นี้ในไฟล์ Google Sheet โดยตรง)
const SPREADSHEET_ID = '${spreadsheetId}';
const SHEET_NAME = '${sheetName}';
const DRIVE_FOLDER_ID = '${driveFolderId}';
const TEAM_PASSCODE = '${passcode}'; // แนะนำตั้งรหัสทีมเพื่อป้องกันบุคคลอื่นส่งข้อมูล (เว้นว่าง = ไม่ตรวจรหัส)

const HEADERS = [
  'วันที่ (ISO)',
  'วันที่ (ไทย)',
  'บ้าน ผบ.ร.151 (รายละเอียด)',
  'รวม บ้าน ผบ.ร.151',
  'รอง ผบ.ร.151 (รายละเอียด)',
  'รวม รอง ผบ.ร.151',
  'รวมทั้งหมด',
  'ผู้รายงาน/เวร',
  'หมายเหตุส่งต่อเวร',
  'ลิงก์ภาพ JPG (Drive)',
  'ข้อมูลเต็ม (JSON)',
  'อัปเดตล่าสุด',
];

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isAuthorized(key) {
  if (!TEAM_PASSCODE) return true;
  return String(key || '') === TEAM_PASSCODE;
}

function safeCell(value) {
  if (typeof value === 'number') return value;
  const s = String(value == null ? '' : value);
  if (/^[=+\\-@\\t\\r]/.test(s)) return "'" + s;
  return s;
}

function getTargetSheet() {
  const ss = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function saveJpgToDrive(base64Data, filename) {
  const cleanName = String(filename || 'report.jpg').replace(/[^a-zA-Z0-9ก-๙._-]/g, '_');
  const bytes = Utilities.base64Decode(base64Data);
  const blob = Utilities.newBlob(bytes, 'image/jpeg', cleanName);

  let folder;
  if (DRIVE_FOLDER_ID) {
    folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  } else {
    folder = DriveApp.getRootFolder();
  }
  const file = folder.createFile(blob);
  return {
    fileId: file.getId(),
    fileUrl: file.getUrl(),
    fileName: file.getName(),
  };
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!isAuthorized(params.key)) {
      return jsonOut({ ok: false, error: 'รหัสผ่านทีมไม่ถูกต้อง' });
    }
    const action = String(params.action || 'ping');
    const sheet = getTargetSheet();

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        sheetName: sheet.getName(),
        totalRows: Math.max(0, sheet.getLastRow() - 1),
        spreadsheetUrl: sheet.getParent().getUrl(),
      });
    }

    if (action === 'list') {
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonOut({ ok: true, reports: [], spreadsheetUrl: sheet.getParent().getUrl() });
      }
      const startRow = Math.max(2, lastRow - 119);
      const count = lastRow - startRow + 1;
      const values = sheet.getRange(startRow, 1, count, HEADERS.length).getValues();
      const reports = [];
      for (let i = values.length - 1; i >= 0; i -= 1) {
        const row = values[i];
        const rawJson = String(row[10] || '').trim();
        if (rawJson) {
          try {
            const parsed = JSON.parse(rawJson);
            if (parsed && parsed.dateIso) {
              reports.push(parsed);
            }
          } catch (err) {
            // ข้ามแถวที่ JSON ไม่สมบูรณ์
          }
        }
      }
      return jsonOut({
        ok: true,
        reports: reports,
        spreadsheetUrl: sheet.getParent().getUrl(),
      });
    }

    return jsonOut({ ok: false, error: 'ไม่รู้จักคำสั่ง' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!isAuthorized(body.key)) {
      return jsonOut({ ok: false, error: 'รหัสผ่านทีมไม่ถูกต้อง' });
    }

    const report = body.report;
    if (!report || !report.dateIso || !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(report.dateIso))) {
      return jsonOut({ ok: false, error: 'ข้อมูลรายงานไม่ถูกต้อง' });
    }

    const sheet = getTargetSheet();
    let uploadedFileUrl = '';
    if (body.jpegBase64 && String(body.jpegBase64).length > 50) {
      const saved = saveJpgToDrive(String(body.jpegBase64), body.filename || ('รายงานเสนอแฟ้ม_ร151_' + report.dateIso + '.jpg'));
      uploadedFileUrl = saved.fileUrl;
    }

    const cmdItems = Array.isArray(report.commanderItems) ? report.commanderItems : [];
    const depItems = Array.isArray(report.deputyItems) ? report.deputyItems : [];
    const cmdSum = cmdItems.reduce(function (s, i) { return s + Math.max(0, Number(i.count) || 0); }, 0);
    const depSum = depItems.reduce(function (s, i) { return s + Math.max(0, Number(i.count) || 0); }, 0);
    const cmdDetail = cmdItems.map(function (i) { return String(i.name || '') + ' ' + (Number(i.count) || 0); }).join(', ');
    const depDetail = depItems.map(function (i) { return String(i.name || '') + ' ' + (Number(i.count) || 0); }).join(', ');

    // ตรวจว่ามีแถวของวันที่นี้อยู่แล้วหรือไม่
    const lastRow = sheet.getLastRow();
    let existingRow = -1;
    let existingFileUrl = '';
    if (lastRow > 1) {
      const dateCol = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
      for (let i = 0; i < dateCol.length; i += 1) {
        if (String(dateCol[i][0]).trim() === String(report.dateIso).trim()) {
          existingRow = i + 2;
          existingFileUrl = String(sheet.getRange(existingRow, 10).getValue() || '');
          break;
        }
      }
    }

    const finalFileUrl = uploadedFileUrl || existingFileUrl;
    const nowText = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const rowValues = [
      safeCell(report.dateIso),
      safeCell(body.thaiDateLabel || report.dateIso),
      safeCell(cmdDetail),
      cmdSum,
      safeCell(depDetail),
      depSum,
      cmdSum + depSum,
      safeCell(report.reporterName || ''),
      safeCell(report.handoverNote || ''),
      safeCell(finalFileUrl),
      JSON.stringify(report),
      nowText,
    ];

    if (existingRow > 0) {
      sheet.getRange(existingRow, 1, 1, HEADERS.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }

    return jsonOut({
      ok: true,
      mode: existingRow > 0 ? 'updated' : 'created',
      fileUrl: finalFileUrl,
      spreadsheetUrl: sheet.getParent().getUrl(),
      updatedAt: nowText,
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (e2) {
      // ignore
    }
  }
}
`;
}

export function extractGoogleId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  // Match Google Sheets URL: /spreadsheets/d/<ID>
  const sheetMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (sheetMatch) return sheetMatch[1];
  // Match Google Drive folder URL: /folders/<ID>
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  // Match query id=<ID>
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch) return queryMatch[1];
  return trimmed;
}
