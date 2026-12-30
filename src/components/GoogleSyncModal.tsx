import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  CloudSyncConfig,
  buildAutoConnectUrl,
  isValidAppsScriptUrl,
  testAppsScriptConnection,
} from '../utils/cloudSync';
import { extractGoogleId, generateAppsScriptCode } from '../utils/appsScriptTemplate';

interface GoogleSyncModalProps {
  open: boolean;
  config: CloudSyncConfig;
  isPulling: boolean;
  onClose: () => void;
  onSaveConfig: (next: CloudSyncConfig) => void;
  onPullHistory: () => void;
  onNotify: (message: string) => void;
}

export function GoogleSyncModal({
  open,
  config,
  isPulling,
  onClose,
  onSaveConfig,
  onPullHistory,
  onNotify,
}: GoogleSyncModalProps) {
  const [tab, setTab] = useState<'connect' | 'script'>(
    config.scriptUrl ? 'connect' : 'script',
  );
  const [scriptUrl, setScriptUrl] = useState(config.scriptUrl);
  const [passcode, setPasscode] = useState(config.passcode);
  const [autoSyncOnSave, setAutoSyncOnSave] = useState(config.autoSyncOnSave);
  const [showPasscode, setShowPasscode] = useState(false);

  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Local-only helper inputs to fill the copyable Apps Script template
  const [genSheetInput, setGenSheetInput] = useState('');
  const [genFolderInput, setGenFolderInput] = useState('');
  const [genTabName, setGenTabName] = useState('ประวัติเสนอแฟ้ม');
  const [genPasscode, setGenPasscode] = useState(config.passcode);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedTeamLink, setCopiedTeamLink] = useState(false);

  useEffect(() => {
    if (open) {
      setScriptUrl(config.scriptUrl);
      setPasscode(config.passcode);
      setAutoSyncOnSave(config.autoSyncOnSave);
      setGenPasscode(config.passcode);
      setStatusMsg(null);
      setTab(config.scriptUrl ? 'connect' : 'script');
    }
  }, [open, config.scriptUrl, config.passcode, config.autoSyncOnSave]);

  const generatedCode = useMemo(
    () =>
      generateAppsScriptCode({
        spreadsheetId: extractGoogleId(genSheetInput),
        sheetName: genTabName,
        driveFolderId: extractGoogleId(genFolderInput),
        passcode: genPasscode,
      }),
    [genSheetInput, genTabName, genFolderInput, genPasscode],
  );

  if (!open) return null;

  const urlTrimmed = scriptUrl.trim();
  const isUrlValid = isValidAppsScriptUrl(urlTrimmed);

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    const res = await testAppsScriptConnection(urlTrimmed, passcode);
    setTesting(false);
    if (res.ok) {
      setStatusMsg({
        ok: true,
        text: `เชื่อมต่อสำเร็จ · แท็บ "${res.sheetName || '-'}" มีข้อมูล ${res.totalRows ?? 0} รายการ`,
      });
      if (res.spreadsheetUrl) {
        onSaveConfig({
          scriptUrl: urlTrimmed,
          passcode,
          autoSyncOnSave,
          spreadsheetUrl: res.spreadsheetUrl,
        });
      }
    } else {
      setStatusMsg({ ok: false, text: res.error || 'เชื่อมต่อไม่สำเร็จ' });
    }
  };

  const handleSave = () => {
    if (urlTrimmed && !isUrlValid) {
      setStatusMsg({
        ok: false,
        text: 'ลิงก์ต้องขึ้นต้นด้วย https://script.google.com/macros/s/ และลงท้ายด้วย /exec',
      });
      return;
    }
    onSaveConfig({
      scriptUrl: urlTrimmed,
      passcode,
      autoSyncOnSave,
      spreadsheetUrl: urlTrimmed === config.scriptUrl ? config.spreadsheetUrl : '',
    });
    onNotify(urlTrimmed ? 'บันทึกการตั้งค่า Google Apps Script แล้ว' : 'ยกเลิกการเชื่อมต่อ Web App แล้ว');
    onClose();
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopiedCode(true);
      onNotify('คัดลอกโค้ด Apps Script เรียบร้อย นำไปวางใน Google Sheet ได้เลย');
      window.setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      onNotify('คัดลอกอัตโนมัติไม่สำเร็จ กรุณาคลุมดำและคัดลอกโค้ดด้านล่าง');
    }
  };

  const handleCopyTeamLink = async () => {
    const shareUrl = buildAutoConnectUrl(urlTrimmed);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedTeamLink(true);
      onNotify('คัดลอกลิงก์เปิดแอปสำหรับเครื่องใหม่แล้ว ส่งให้เครื่องอื่นเปิดครั้งเดียวเชื่อมอัตโนมัติ');
      window.setTimeout(() => setCopiedTeamLink(false), 2500);
    } catch {
      onNotify('ไม่สามารถคัดลอกลิงก์อัตโนมัติได้');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="เชื่อมต่อ Google Sheet และ Google Drive"
    >
      <div className="bg-white w-full sm:max-w-xl max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-display font-bold text-slate-900 truncate">
              เชื่อม Google Sheet & Google Drive
            </h2>
            <p className="text-xs text-slate-500">
              ทำงานผ่าน Apps Script บนบัญชีเจ้าของไฟล์ ไม่ต้องล็อกอิน Google ในมือถือ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-5 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('connect')}
              className={`min-h-[40px] px-3 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === 'connect'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cloud className="w-4 h-4" />
              ตั้งค่าเชื่อมต่อ
            </button>
            <button
              type="button"
              onClick={() => setTab('script')}
              className={`min-h-[40px] px-3 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === 'script'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-4 h-4" />
              โค้ด & วิธีติดตั้ง
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="px-5 py-4 overflow-y-auto flex-1 space-y-4">
          {tab === 'connect' ? (
            <>
              <div className="space-y-1.5">
                <label htmlFor="gas-url" className="block text-sm font-medium text-slate-800">
                  Web App URL (จาก Google Apps Script)
                </label>
                <input
                  id="gas-url"
                  type="url"
                  value={scriptUrl}
                  onChange={(e) => {
                    setScriptUrl(e.target.value);
                    setStatusMsg(null);
                  }}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
                />
                {urlTrimmed && !isUrlValid && (
                  <p className="text-xs text-rose-600">
                    กรุณาวาง Web App URL ที่ได้จากการกด Deploy (ลงท้ายด้วย /exec)
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gas-pass" className="block text-sm font-medium text-slate-800">
                  รหัสผ่านทีม (ถ้าตั้งไว้ในสคริปต์)
                </label>
                <div className="relative">
                  <input
                    id="gas-pass"
                    type={showPasscode ? 'text' : 'password'}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="เว้นว่างได้หากไม่ได้ตั้งรหัส"
                    className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode((prev) => !prev)}
                    aria-label={showPasscode ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <span className="text-sm text-slate-700">
                  อัปเดตข้อมูลขึ้น Google Sheet อัตโนมัติทุกครั้งที่มีการเปลี่ยนแปลง
                </span>
                <input
                  type="checkbox"
                  checked={autoSyncOnSave}
                  onChange={(e) => setAutoSyncOnSave(e.target.checked)}
                  className="w-5 h-5 accent-[#0B62C4] rounded shrink-0"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testing || !isUrlValid}
                  onClick={handleTest}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 text-sm font-medium text-slate-800 whitespace-nowrap transition-colors"
                >
                  {testing ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}
                </button>

                {config.scriptUrl && (
                  <button
                    type="button"
                    disabled={isPulling}
                    onClick={onPullHistory}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 text-sm font-medium text-slate-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${isPulling ? 'animate-spin' : ''}`} />
                    {isPulling ? 'กำลังดึงข้อมูล...' : 'ดึงประวัติจาก Sheet'}
                  </button>
                )}

                {config.spreadsheetUrl && (
                  <a
                    href={config.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-3 rounded-xl text-sm font-medium text-[#0B62C4] hover:bg-[#E8F3FF] flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    เปิดไฟล์ Sheet
                  </a>
                )}
              </div>

              {statusMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium leading-relaxed border ${
                    statusMsg.ok
                      ? 'bg-[#EDF9E5] border-[#B6E299] text-[#1D7305]'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}

              {isUrlValid && (
                <div className="p-3.5 rounded-xl bg-[#E8F3FF] border border-[#B7D8FA] space-y-2">
                  <p className="text-xs text-[#084D9C] leading-relaxed">
                    <strong>ใช้งานเครื่องใหม่แบบไม่ต้องกรอกลิงก์ซ้ำ:</strong> ส่งลิงก์ด้านล่างให้เครื่องอื่นเปิดครั้งแรก เครื่องนั้นจะเชื่อมกับ Web App URL นี้และซิงก์ข้อมูลให้อัตโนมัติ (ไม่แนบรหัสผ่านทีมในลิงก์)
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyTeamLink}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] text-white text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    {copiedTeamLink ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                    {copiedTeamLink
                      ? 'คัดลอกลิงก์เชื่อมอัตโนมัติแล้ว'
                      : 'คัดลอกลิงก์เปิดแอปสำหรับเครื่องใหม่'}
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
                ยังไม่มี Web App URL? สลับไปที่แท็บ{' '}
                <button
                  type="button"
                  onClick={() => setTab('script')}
                  className="font-semibold text-[#0B62C4] hover:underline"
                >
                  &ldquo;โค้ด & วิธีติดตั้ง&rdquo;
                </button>{' '}
                เพื่อคัดลอกโค้ดไปวางใน Google Sheet ของคุณ (ทำครั้งเดียวใช้ได้ทั้งทีม)
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs font-semibold text-slate-800">
                  กรอกเพื่อสร้างโค้ดอัตโนมัติ (ข้อมูลไม่ออกจากเครื่องของคุณ)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Google Sheet ID หรือลิงก์ (เว้นว่างได้)
                    </label>
                    <input
                      type="text"
                      value={genSheetInput}
                      onChange={(e) => setGenSheetInput(e.target.value)}
                      placeholder="วางลิงก์หรือ ID ของ Sheet"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Drive Folder ID หรือลิงก์ (สำหรับเก็บ JPG)
                    </label>
                    <input
                      type="text"
                      value={genFolderInput}
                      onChange={(e) => setGenFolderInput(e.target.value)}
                      placeholder="วางลิงก์หรือ ID ของโฟลเดอร์"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      ชื่อแท็บใน Google Sheet
                    </label>
                    <input
                      type="text"
                      value={genTabName}
                      onChange={(e) => setGenTabName(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      รหัสผ่านทีม (แนะนำตั้งไว้)
                    </label>
                    <input
                      type="text"
                      value={genPasscode}
                      onChange={(e) => {
                        setGenPasscode(e.target.value);
                        setPasscode(e.target.value);
                      }}
                      placeholder="เช่น r151duty"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">โค้ด Apps Script (Code.gs)</span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? 'คัดลอกแล้ว' : 'คัดลอกโค้ดทั้งหมด'}
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] leading-relaxed overflow-x-auto max-h-52 font-mono">
                  {generatedCode}
                </pre>
              </div>

              <ol className="space-y-1.5 text-xs text-slate-700 leading-relaxed list-decimal list-inside">
                <li>เปิดไฟล์ Google Sheet ในบัญชีเจ้าของไฟล์ ไปที่เมนู <strong>ส่วนขยาย → Apps Script</strong></li>
                <li>ลบโค้ดเดิมออกทั้งหมด แล้ววางโค้ดที่คัดลอกไว้ด้านบน จากนั้นกด <strong>บันทึก (Ctrl+S)</strong></li>
                <li>กดปุ่ม <strong>ทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่</strong></li>
                <li>เลือกประเภทเป็น <strong>เว็บแอป (Web app)</strong> · ดำเนินการในฐานะ <strong>ฉัน</strong> · ผู้มีสิทธิ์เข้าถึง <strong>ทุกคน (Anyone)</strong> แล้วกดยืนยันสิทธิ์</li>
                <li>คัดลอก <strong>URL ของเว็บแอป</strong> (ลงท้ายด้วย <code>/exec</code>) ไปวางในแท็บ <strong>&ldquo;ตั้งค่าเชื่อมต่อ&rdquo;</strong> แล้วกดบันทึก</li>
              </ol>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
          >
            ปิด
          </button>
          {tab === 'connect' && (
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] px-5 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] text-white text-sm font-semibold whitespace-nowrap"
            >
              บันทึกการตั้งค่า
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
