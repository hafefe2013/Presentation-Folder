import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardEdit, Cloud, History, Image as ImageIcon, PlusCircle } from 'lucide-react';
import {
  ReportDraft,
  UnitFolderItem,
  createItemId,
  formatThaiDateCompact,
  getSectionTotal,
  getTodayIso,
} from './types/report';
import {
  cloneReportForNewDate,
  createBlankReportForDate,
  createReferenceSampleReport,
} from './data/defaults';
import {
  decodeHandoverToken,
  loadActiveDraft,
  loadHistoryData,
  mergeReports,
  normalizeReport,
  saveActiveDraft,
  saveHistoryData,
  upsertReporterName,
} from './utils/storage';
import { ReportEditor } from './components/ReportEditor';
import { InfographicPreview } from './components/InfographicPreview';
import { HistoryView } from './components/HistoryView';
import { GoogleSyncModal } from './components/GoogleSyncModal';
import {
  CloudSyncConfig,
  fetchReportsFromGoogle,
  loadCloudSyncConfig,
  pushReportToGoogle,
  saveCloudSyncConfig,
} from './utils/cloudSync';

type ActiveTab = 'edit' | 'preview' | 'history';

export default function App() {
  const [historyData, setHistoryData] = useState(() => loadHistoryData());
  const [draft, setDraft] = useState<ReportDraft>(() => {
    // Check URL hash handover link first
    if (typeof window !== 'undefined' && window.location.hash.includes('report=')) {
      const fromHash = decodeHandoverToken(window.location.hash);
      if (fromHash) return fromHash;
    }
    const savedDraft = loadActiveDraft();
    if (savedDraft) return savedDraft;
    return createReferenceSampleReport();
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('edit');
  const [toast, setToast] = useState<string | null>(null);
  const [transferUndo, setTransferUndo] = useState<{
    commanderItems: UnitFolderItem[];
    deputyItems: UnitFolderItem[];
    transferredCount: number;
  } | null>(null);
  const [syncConfig, setSyncConfig] = useState<CloudSyncConfig>(() => loadCloudSyncConfig());
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [isPullingCloud, setIsPullingCloud] = useState(false);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Inform user if loaded from a shared handover link
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('report=')) {
      const fromHash = decodeHandoverToken(window.location.hash);
      if (fromHash) {
        notify(`โหลดข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(fromHash.dateIso)} เรียบร้อย`);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }, [notify]);

  // Persist active draft locally
  useEffect(() => {
    saveActiveDraft(draft);
  }, [draft]);

  // Persist history locally
  useEffect(() => {
    saveHistoryData(historyData);
  }, [historyData]);

  const hasExistingForDate = useMemo(
    () => historyData.reports.some((r) => r.dateIso === draft.dateIso && !r.isReferenceSample),
    [historyData.reports, draft.dateIso],
  );

  const latestSavedReport = historyData.reports[0] ?? null;

  const handleSaveReport = useCallback(() => {
    const nowIso = new Date().toISOString();
    const record: ReportDraft = {
      ...draft,
      updatedAt: nowIso,
      isReferenceSample: false,
    };

    setHistoryData((prev) => {
      const existingIdx = prev.reports.findIndex((r) => r.dateIso === record.dateIso);
      let nextReports: ReportDraft[];
      if (existingIdx >= 0) {
        nextReports = [...prev.reports];
        nextReports[existingIdx] = { ...record, id: prev.reports[existingIdx].id };
      } else {
        nextReports = [record, ...prev.reports];
      }
      nextReports.sort(
        (a, b) => b.dateIso.localeCompare(a.dateIso) || b.updatedAt.localeCompare(a.updatedAt),
      );
      return {
        reports: nextReports,
        recentReporters: upsertReporterName(prev.recentReporters, record.reporterName),
      };
    });

    setDraft(record);
    notify(`บันทึกประวัติวันที่ ${formatThaiDateCompact(record.dateIso)} เรียบร้อย`);

    // Auto-sync row to Google Sheet if configured
    if (syncConfig.scriptUrl && syncConfig.autoSyncOnSave) {
      pushReportToGoogle(syncConfig, record).then((res) => {
        if (res.ok) {
          if (res.spreadsheetUrl && res.spreadsheetUrl !== syncConfig.spreadsheetUrl) {
            const updated = { ...syncConfig, spreadsheetUrl: res.spreadsheetUrl };
            setSyncConfig(updated);
            saveCloudSyncConfig(updated);
          }
          notify(`บันทึกและซิงก์วันที่ ${formatThaiDateCompact(record.dateIso)} ขึ้น Google Sheet แล้ว`);
        } else {
          notify(`บันทึกในเครื่องแล้ว (แต่ซิงก์ Google Sheet ไม่สำเร็จ: ${res.error || 'ตรวจสอบการเชื่อมต่อ'})`);
        }
      });
    }
  }, [draft, notify, syncConfig]);

  const handleSaveSyncConfig = useCallback((next: CloudSyncConfig) => {
    setSyncConfig(next);
    saveCloudSyncConfig(next);
  }, []);

  const handlePullFromGoogle = useCallback(async () => {
    if (!syncConfig.scriptUrl) {
      setSyncModalOpen(true);
      return;
    }
    setIsPullingCloud(true);
    try {
      const res = await fetchReportsFromGoogle(syncConfig);
      if (!res.ok) {
        notify(res.error || 'ดึงข้อมูลจาก Google Sheet ไม่สำเร็จ');
        return;
      }
      if (res.spreadsheetUrl && res.spreadsheetUrl !== syncConfig.spreadsheetUrl) {
        const updated = { ...syncConfig, spreadsheetUrl: res.spreadsheetUrl };
        setSyncConfig(updated);
        saveCloudSyncConfig(updated);
      }
      if (res.reports.length === 0) {
        notify('เชื่อมต่อได้แล้ว แต่ยังไม่มีประวัติใน Google Sheet');
        return;
      }
      setHistoryData((prev) => {
        const { merged, addedCount, updatedCount } = mergeReports(prev.reports, res.reports);
        let reporters = prev.recentReporters;
        for (const r of res.reports) {
          if (r.reporterName) reporters = upsertReporterName(reporters, r.reporterName);
        }
        notify(`ดึงประวัติจาก Google Sheet แล้ว (เพิ่ม ${addedCount} · อัปเดต ${updatedCount})`);
        return { reports: merged, recentReporters: reporters };
      });
    } finally {
      setIsPullingCloud(false);
    }
  }, [syncConfig, notify]);

  const handleNewTodayReport = () => {
    const today = getTodayIso();
    const lastReporter = historyData.recentReporters[0] ?? '';
    setTransferUndo(null);
    setDraft(createBlankReportForDate(today, lastReporter));
    setActiveTab('edit');
    notify(`เริ่มกรอกรายงานใหม่ประจำวันที่ ${formatThaiDateCompact(today)}`);
  };

  const handleClearCounts = () => {
    setTransferUndo(null);
    setDraft((prev) => ({
      ...prev,
      commanderItems: prev.commanderItems.map((i) => ({ ...i, count: 0 })),
      deputyItems: prev.deputyItems.map((i) => ({ ...i, count: 0 })),
      updatedAt: new Date().toISOString(),
      isReferenceSample: false,
    }));
    notify('ล้างตัวเลขทุกฝ่ายเป็น 0 แล้ว');
  };

  const handleForwardDeputyToCommander = () => {
    const depTotal = getSectionTotal(draft.deputyItems);
    if (depTotal <= 0) return;

    const prevCmd = draft.commanderItems.map((i) => ({ ...i }));
    const prevDep = draft.deputyItems.map((i) => ({ ...i }));
    const nextCmd = draft.commanderItems.map((i) => ({ ...i }));

    for (const depItem of draft.deputyItems) {
      const qty = Math.max(0, Math.floor(Number(depItem.count) || 0));
      if (qty <= 0) continue;
      const targetName = depItem.name.trim().toLowerCase();
      const matchIdx = nextCmd.findIndex((c) => c.name.trim().toLowerCase() === targetName);
      if (matchIdx >= 0) {
        nextCmd[matchIdx] = {
          ...nextCmd[matchIdx],
          count: Math.min(999, nextCmd[matchIdx].count + qty),
        };
      } else {
        nextCmd.push({
          id: createItemId(),
          name: depItem.name,
          count: Math.min(999, qty),
        });
      }
    }

    const nextDep = draft.deputyItems.map((i) => ({ ...i, count: 0 }));

    setTransferUndo({
      commanderItems: prevCmd,
      deputyItems: prevDep,
      transferredCount: depTotal,
    });
    setDraft((prev) => ({
      ...prev,
      commanderItems: nextCmd,
      deputyItems: nextDep,
      updatedAt: new Date().toISOString(),
      isReferenceSample: false,
    }));
    notify(`โอนยอด ${depTotal} แฟ้มไปรวมกับ บ้าน ผบ.ร.151 แล้ว (ยอด รองฯ = 0)`);
  };

  const handleUndoForward = () => {
    if (!transferUndo) return;
    setDraft((prev) => ({
      ...prev,
      commanderItems: transferUndo.commanderItems.map((i) => ({ ...i })),
      deputyItems: transferUndo.deputyItems.map((i) => ({ ...i })),
      updatedAt: new Date().toISOString(),
      isReferenceSample: false,
    }));
    setTransferUndo(null);
    notify('ย้อนกลับยอดก่อนโอนแฟ้มเรียบร้อยแล้ว');
  };

  const handleLoadLatestTemplate = () => {
    if (!latestSavedReport) return;
    setTransferUndo(null);
    setDraft(cloneReportForNewDate(latestSavedReport, draft.dateIso, draft.reporterName));
    notify(`ดึงรายการและยอดจากวันที่ ${formatThaiDateCompact(latestSavedReport.dateIso)} มาใช้แล้ว`);
  };

  const handleLoadReport = (report: ReportDraft, goToPreview = false) => {
    setTransferUndo(null);
    setDraft({
      ...report,
      commanderItems: report.commanderItems.map((i) => ({ ...i })),
      deputyItems: report.deputyItems.map((i) => ({ ...i })),
    });
    setActiveTab(goToPreview ? 'preview' : 'edit');
    notify(`เปิดรายงานวันที่ ${formatThaiDateCompact(report.dateIso)} แล้ว`);
  };

  const handleUseAsTemplateForToday = (report: ReportDraft) => {
    const today = getTodayIso();
    const lastReporter = historyData.recentReporters[0] ?? '';
    setTransferUndo(null);
    setDraft(cloneReportForNewDate(report, today, lastReporter));
    setActiveTab('edit');
    notify(`คัดลอกโครงสร้างมาเริ่มรายงานวันที่ ${formatThaiDateCompact(today)}`);
  };

  const handleDeleteReport = (id: string) => {
    setHistoryData((prev) => ({
      ...prev,
      reports: prev.reports.filter((r) => r.id !== id),
    }));
    notify('ลบรายการประวัติแล้ว');
  };

  const handleImportReports = (incomingRaw: ReportDraft[]) => {
    const valid = incomingRaw
      .map((r) => normalizeReport(r))
      .filter((r): r is ReportDraft => r !== null);
    if (valid.length === 0) {
      notify('ไม่พบรายการที่นำเข้าได้');
      return;
    }
    setHistoryData((prev) => {
      const { merged } = mergeReports(prev.reports, valid);
      let reporters = prev.recentReporters;
      for (const r of valid) {
        if (r.reporterName) reporters = upsertReporterName(reporters, r.reporterName);
      }
      return { reports: merged, recentReporters: reporters };
    });
    notify(`นำเข้าและผสานประวัติ ${valid.length} รายการเรียบร้อย`);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-slate-900 flex flex-col">
      {/* Compact Top Bar — 3 clean zones on desktop */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 lg:gap-8">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/1798548146550_537e1148.jpg`}
              alt="ตรากรมทหารราบที่ 151"
              className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shrink-0 border border-amber-300"
              referrerPolicy="no-referrer"
            />
            <span className="font-display font-bold text-base sm:text-lg text-slate-900 tracking-tight whitespace-nowrap shrink-0">
              เสนอแฟ้ม ร.151
            </span>
          </div>

          {/* Desktop Text Navigation */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'edit' || activeTab === 'preview'
                  ? 'border-[#0B62C4] text-[#0B62C4]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              กรอกและส่งออกภาพ
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history'
                  ? 'border-[#0B62C4] text-[#0B62C4]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              ประวัติและส่งต่อเวร ({historyData.reports.length})
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              aria-label="เชื่อมต่อ Google Sheet และ Google Drive"
              className={`min-h-[38px] px-2.5 sm:px-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                syncConfig.scriptUrl
                  ? 'border-[#B6E299] bg-[#EDF9E5] text-[#1D7305] hover:bg-[#E1F4D6]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {syncConfig.scriptUrl ? 'เชื่อม Sheet แล้ว' : 'เชื่อม Sheet/Drive'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleNewTodayReport}
              className="min-h-[38px] px-3 sm:px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>เริ่มวันใหม่</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-24 lg:pb-10">
        {/* Desktop Split Workspace (Editor + Sticky Live JPG Preview) */}
        {activeTab !== 'history' && (
          <div className="lg:grid lg:grid-cols-12 lg:gap-6 items-start">
            <div className={`${activeTab === 'preview' ? 'hidden lg:block' : 'block'} lg:col-span-7`}>
              <ReportEditor
                draft={draft}
                recentReporters={historyData.recentReporters}
                hasExistingForDate={hasExistingForDate}
                latestSavedReport={latestSavedReport}
                lastTransferCount={transferUndo?.transferredCount ?? null}
                onChangeDraft={setDraft}
                onSaveReport={handleSaveReport}
                onClearCounts={handleClearCounts}
                onForwardDeputyToCommander={handleForwardDeputyToCommander}
                onUndoForward={handleUndoForward}
                onLoadLatestTemplate={handleLoadLatestTemplate}
                onOpenPreviewMobile={() => setActiveTab('preview')}
              />
            </div>

            <div
              className={`${activeTab === 'edit' ? 'hidden lg:block' : 'block'} lg:col-span-5 lg:sticky lg:top-20`}
            >
              <InfographicPreview
                draft={draft}
                hasExistingForDate={hasExistingForDate}
                syncConfig={syncConfig}
                onOpenSyncModal={() => setSyncModalOpen(true)}
                onUpdateSpreadsheetUrl={(spreadsheetUrl) =>
                  handleSaveSyncConfig({ ...syncConfig, spreadsheetUrl })
                }
                onChangeDraft={setDraft}
                onSaveReport={handleSaveReport}
                onNotify={notify}
              />
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="max-w-3xl mx-auto">
            <HistoryView
              reports={historyData.reports}
              syncConfig={syncConfig}
              isPullingCloud={isPullingCloud}
              onOpenSyncModal={() => setSyncModalOpen(true)}
              onPullFromGoogle={handlePullFromGoogle}
              onLoadReport={handleLoadReport}
              onUseAsTemplateForToday={handleUseAsTemplateForToday}
              onDeleteReport={handleDeleteReport}
              onImportReports={handleImportReports}
              onNotify={notify}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Thumb Navigation (<= 62px height, keeps sticky aggregate < 15% viewport) */}
      <nav
        aria-label="เมนูหลัก"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-3 h-[60px]">
          {[
            { id: 'edit' as const, label: 'กรอกข้อมูล', icon: ClipboardEdit },
            { id: 'preview' as const, label: 'ภาพ & ส่งออก', icon: ImageIcon },
            { id: 'history' as const, label: 'ประวัติเวร', icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active ? 'text-[#0B62C4]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Google Apps Script Sync Modal */}
      <GoogleSyncModal
        open={syncModalOpen}
        config={syncConfig}
        isPulling={isPullingCloud}
        onClose={() => setSyncModalOpen(false)}
        onSaveConfig={handleSaveSyncConfig}
        onPullHistory={handlePullFromGoogle}
        onNotify={notify}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium shadow-lg text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
