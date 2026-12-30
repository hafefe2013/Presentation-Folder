import { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ReportDraft,
  formatThaiDateCompact,
  formatThaiDateLong,
  formatThaiTimestamp,
  getGrandTotal,
  getSectionTotal,
} from '../types/report';
import {
  buildCsvContent,
  buildHandoverUrl,
  parseHandoverHash,
  triggerFileDownload,
} from '../utils/storage';
import { formatHandoverMessage } from '../utils/textFormatter';

import { CloudSyncConfig } from '../utils/cloudSync';

interface HistoryViewProps {
  reports: ReportDraft[];
  syncConfig: CloudSyncConfig;
  isPullingCloud: boolean;
  onOpenSyncModal: () => void;
  onPullFromGoogle: () => void;
  onLoadReport: (report: ReportDraft, goToPreview?: boolean) => void;
  onUseAsTemplateForToday: (report: ReportDraft) => void;
  onDeleteReport: (id: string) => void;
  onImportReports: (incoming: ReportDraft[]) => void;
  onNotify: (message: string) => void;
}

export function HistoryView({
  reports,
  syncConfig,
  isPullingCloud,
  onOpenSyncModal,
  onPullFromGoogle,
  onLoadReport,
  onUseAsTemplateForToday,
  onDeleteReport,
  onImportReports,
  onNotify,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importTokenText, setImportTokenText] = useState('');
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredReports = normalizedQuery
    ? reports.filter((r) => {
        const dateStr = formatThaiDateLong(r.dateIso).toLowerCase();
        const reporter = r.reporterName.toLowerCase();
        const note = r.handoverNote.toLowerCase();
        const units = [...r.commanderItems, ...r.deputyItems]
          .map((i) => i.name.toLowerCase())
          .join(' ');
        return (
          dateStr.includes(normalizedQuery) ||
          r.dateIso.includes(normalizedQuery) ||
          reporter.includes(normalizedQuery) ||
          note.includes(normalizedQuery) ||
          units.includes(normalizedQuery)
        );
      })
    : reports;

  const totalDays = reports.length;
  const totalFoldersSum = reports.reduce((sum, r) => sum + getGrandTotal(r), 0);
  const avgFolders = totalDays > 0 ? Math.round((totalFoldersSum / totalDays) * 10) / 10 : 0;

  const handleCopyHandover = async (report: ReportDraft) => {
    const isLiveSync = Boolean(syncConfig.scriptUrl);
    const url = buildHandoverUrl(report, syncConfig.scriptUrl);
    const msg = formatHandoverMessage(report, url, { isLiveSync });
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(report.id);
      onNotify(`คัดลอกข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(report.dateIso)} แล้ว`);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onNotify('ไม่สามารถคัดลอกข้อความได้');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ version: 1, reports }, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(blob, `ประวัติเสนอแฟ้ม_ร151_${stamp}.json`);
    onNotify('ส่งออกไฟล์สำรองประวัติ (.json) เรียบร้อย');
  };

  const handleExportCsv = () => {
    const csv = buildCsvContent(reports);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(blob, `สรุปเสนอแฟ้ม_ร151_${stamp}.csv`);
    onNotify('ส่งออกตาราง CSV (เปิดใน Excel ได้) เรียบร้อย');
  };

  const handleJsonFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { reports?: ReportDraft[] } | ReportDraft[];
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.reports)
          ? parsed.reports
          : [];
      if (list.length === 0) {
        onNotify('ไม่พบข้อมูลรายงานในไฟล์ที่เลือก');
        return;
      }
      onImportReports(list);
    } catch {
      onNotify('ไฟล์ไม่ถูกต้อง กรุณาเลือกไฟล์ .json ที่ส่งออกจากโปรแกรมนี้');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePasteImport = () => {
    const raw = importTokenText.trim();
    if (!raw) return;
    const hashMatch = raw.match(/#([^\s]+)/);
    const parsed = parseHandoverHash(hashMatch ? `#${hashMatch[1]}` : raw);
    const decoded = parsed.report;
    if (!decoded) {
      onNotify('รหัสหรือลิงก์ส่งต่อเวรไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
      return;
    }
    onImportReports([decoded]);
    onLoadReport(decoded, false);
    setImportTokenText('');
    setShowTokenBox(false);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Compact Stats Overview */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-3 divide-x divide-slate-100 text-center">
          <div className="px-2">
            <div className="text-xs font-medium text-slate-500">วันที่บันทึก</div>
            <div className="text-2xl font-display font-bold text-slate-900 tabular-nums mt-0.5">
              {totalDays}
            </div>
          </div>
          <div className="px-2">
            <div className="text-xs font-medium text-slate-500">แฟ้มสะสม</div>
            <div className="text-2xl font-display font-bold text-[#0B62C4] tabular-nums mt-0.5">
              {totalFoldersSum}
            </div>
          </div>
          <div className="px-2">
            <div className="text-xs font-medium text-slate-500">เฉลี่ย / วัน</div>
            <div className="text-2xl font-display font-bold text-[#2B8A16] tabular-nums mt-0.5">
              {avgFolders}
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Sync & Handover Tools (hidden by default for cleaner list view) */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowTools((prev) => !prev)}
          aria-expanded={showTools}
          className="w-full min-h-[46px] px-4 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-center justify-between gap-2 text-sm font-medium text-slate-700 transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Settings2 className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">ซิงก์ Google Sheet / สำรองและส่งต่อประวัติ</span>
          </span>
          <span className="flex items-center gap-1 text-xs font-medium text-[#0B62C4] whitespace-nowrap shrink-0">
            {showTools ? 'ซ่อน' : 'แสดง'}
            {showTools ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {showTools && (
          <>
            {/* Google Sheet & Drive Sync Card */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-display font-semibold text-slate-900 flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-[#0B62C4] shrink-0" />
                    เชื่อม Google Sheet & Google Drive
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {syncConfig.scriptUrl
                      ? 'เชื่อมต่อผ่าน Apps Script แล้ว สามารถดึงประวัติล่าสุดจากเวรอื่นหรือส่งออกขึ้น Drive ได้ทันที'
                      : 'เชื่อมต่อด้วย Apps Script Web App บนบัญชีเจ้าของไฟล์ เพื่อให้เวรทุกคนดึงประวัติและเก็บ JPG ร่วมกันได้'}
                  </p>
                </div>
                {syncConfig.spreadsheetUrl && (
                  <a
                    href={syncConfig.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[#0B62C4] hover:bg-[#E8F3FF] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    เปิด Sheet
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {syncConfig.scriptUrl && (
                  <button
                    type="button"
                    disabled={isPullingCloud}
                    onClick={onPullFromGoogle}
                    className="min-h-[42px] px-4 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] disabled:opacity-60 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${isPullingCloud ? 'animate-spin' : ''}`} />
                    {isPullingCloud ? 'กำลังดึงประวัติ...' : 'ดึงประวัติจาก Google Sheet'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenSyncModal}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium whitespace-nowrap transition-colors"
                >
                  {syncConfig.scriptUrl ? 'ตั้งค่า / ดูโค้ด Apps Script' : 'ตั้งค่าเชื่อมต่อ Sheet & Drive'}
                </button>
              </div>
            </section>

            {/* Shift Handover & Backup Controls */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  ส่งต่อประวัติให้เวรวันถัดไป
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  ข้อมูลจะถูกเก็บไว้ในเครื่องนี้ สามารถส่งไฟล์สำรองหรือคัดลอกลิงก์ส่งต่อในกลุ่มไลน์ให้คนเข้าเวรถัดไปเปิดใช้งานต่อได้ทันที
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Download className="w-4 h-4 text-[#0B62C4]" />
                  สำรองประวัติ (.json)
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Upload className="w-4 h-4 text-[#2B8A16]" />
                  นำเข้าประวัติ (.json)
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-slate-600" />
                  ส่งออก Excel (.csv)
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleJsonFilePicked}
                className="hidden"
              />

              <div className="pt-2 border-t border-slate-100">
                {showTokenBox ? (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={importTokenText}
                      onChange={(e) => setImportTokenText(e.target.value)}
                      placeholder="วางลิงก์หรือข้อความส่งต่อเวรที่คัดลอกมาจากกลุ่มไลน์..."
                      className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 resize-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handlePasteImport}
                        className="min-h-[40px] px-4 rounded-xl bg-[#0B62C4] text-white text-sm font-medium whitespace-nowrap"
                      >
                        นำเข้าข้อมูลเวร
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowTokenBox(false);
                          setImportTokenText('');
                        }}
                        className="min-h-[40px] px-3 rounded-xl text-slate-600 hover:bg-slate-100 text-sm font-medium whitespace-nowrap"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTokenBox(true)}
                    className="text-xs font-medium text-[#0B62C4] hover:underline flex items-center gap-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    รับลิงก์หรือรหัสส่งต่อเวรจากเพื่อน? กดวางที่นี่
                  </button>
                )}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Search & History List */}
      <section className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาตามวันที่ ชื่อผู้รายงาน ฝ่าย หรือหมายเหตุ..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
          />
        </div>

        {filteredReports.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 py-12 px-4 text-center text-sm text-slate-500">
            {reports.length === 0
              ? 'ยังไม่มีประวัติที่บันทึกไว้ เริ่มกรอกรายงานในหน้าแรกแล้วระบบจะบันทึกให้อัตโนมัติครับ'
              : 'ไม่พบประวัติที่ตรงกับคำค้นหา'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredReports.map((report) => {
              const cmdSum = getSectionTotal(report.commanderItems);
              const depSum = getSectionTotal(report.deputyItems);
              const total = getGrandTotal(report);
              const isDeleting = confirmDeleteId === report.id;

              return (
                <article
                  key={report.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="text-base font-display font-bold text-slate-900">
                        ประจำวันที่ {formatThaiDateLong(report.dateIso)}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {report.reporterName ? `ผู้รายงาน: ${report.reporterName}` : 'ไม่ระบุผู้รายงาน'}
                        {' · '}
                        บันทึกเมื่อ {formatThaiTimestamp(report.updatedAt)}
                        {report.isReferenceSample ? ' · ตัวอย่างต้นฉบับ' : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs text-slate-500">รวมทั้งหมด</div>
                      <div className="text-2xl font-display font-bold text-[#C81E1E] tabular-nums leading-tight">
                        {total}
                      </div>
                    </div>
                  </div>

                  {/* Breakdown line — clean unboxed typography */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm border-t border-slate-100 pt-2.5">
                    <span className="text-slate-700">
                      บ้าน ผบ.ร.151:{' '}
                      <strong className="text-[#1F7A04] tabular-nums">{cmdSum} แฟ้ม</strong>
                    </span>
                    <span className="text-slate-700">
                      รอง ผบ.ร.151:{' '}
                      <strong className="text-[#0950A8] tabular-nums">{depSum} แฟ้ม</strong>
                    </span>
                  </div>

                  {report.handoverNote.trim() && (
                    <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">หมายเหตุส่งต่อเวร: </span>
                      {report.handoverNote}
                    </div>
                  )}

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onLoadReport(report, false)}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      เปิดแก้ไข / ส่งออก
                    </button>

                    <button
                      type="button"
                      onClick={() => onUseAsTemplateForToday(report)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      ใช้เป็นแม่แบบวันนี้
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyHandover(report)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      {copiedId === report.id ? (
                        <Check className="w-3.5 h-3.5 text-[#2B8A16]" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      {copiedId === report.id ? 'คัดลอกแล้ว' : 'คัดลอกส่งต่อเวร'}
                    </button>

                    {isDeleting ? (
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteReport(report.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          ยืนยันลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] px-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-medium whitespace-nowrap"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(report.id)}
                        aria-label={`ลบรายงานวันที่ ${formatThaiDateCompact(report.dateIso)}`}
                        className="min-h-[40px] min-w-[40px] ml-auto flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
