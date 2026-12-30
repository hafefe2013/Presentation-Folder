import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardEdit, Cloud, History, Image as ImageIcon, PlusCircle, RefreshCw } from 'lucide-react';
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
  loadActiveDraft,
  loadHistoryData,
  mergeReports,
  normalizeReport,
  parseHandoverHash,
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

function parseMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function getInitialDraftState(): {
  initialDraft: ReportDraft;
  initialLinkSyncUrl: string | null;
  loadedFromHash: boolean;
  autoConnectOnly: boolean;
} {
  if (
    typeof window !== 'undefined' &&
    (window.location.hash.includes('report=') || window.location.hash.includes('sync='))
  ) {
    const parsed = parseHandoverHash(window.location.hash);
    if (parsed.report) {
      return {
        initialDraft: parsed.report,
        initialLinkSyncUrl: parsed.syncUrl,
        loadedFromHash: true,
        autoConnectOnly: false,
      };
    }
    if (parsed.syncUrl) {
      const savedDraft = loadActiveDraft();
      return {
        initialDraft: savedDraft ?? createReferenceSampleReport(),
        initialLinkSyncUrl: parsed.syncUrl,
        loadedFromHash: false,
        autoConnectOnly: true,
      };
    }
  }
  const savedDraft = loadActiveDraft();
  if (savedDraft) {
    return {
      initialDraft: savedDraft,
      initialLinkSyncUrl: null,
      loadedFromHash: false,
      autoConnectOnly: false,
    };
  }
  return {
    initialDraft: createReferenceSampleReport(),
    initialLinkSyncUrl: null,
    loadedFromHash: false,
    autoConnectOnly: false,
  };
}

export default function App() {
  const initialRef = useRef<ReturnType<typeof getInitialDraftState> | null>(null);
  if (!initialRef.current) {
    initialRef.current = getInitialDraftState();
  }

  const [historyData, setHistoryData] = useState(() => loadHistoryData());
  const [draft, setDraft] = useState<ReportDraft>(() => initialRef.current!.initialDraft);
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
  const [pendingLinkSyncUrl, setPendingLinkSyncUrl] = useState<string | null>(() => {
    const saved = loadCloudSyncConfig();
    const fromLink = initialRef.current!.initialLinkSyncUrl;
    return !saved.scriptUrl && fromLink ? fromLink : null;
  });

  const draftRef = useRef(draft);
  const syncConfigRef = useRef(syncConfig);
  const lastAutoPullAtRef = useRef(0);
  const didInitHashRef = useRef(false);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    syncConfigRef.current = syncConfig;
  }, [syncConfig]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist active draft locally
  useEffect(() => {
    saveActiveDraft(draft);
  }, [draft]);

  // Persist history locally
  useEffect(() => {
    saveHistoryData(historyData);
  }, [historyData]);

  const latestSavedReport = historyData.reports[0] ?? null;

  const localSaveTimerRef = useRef<number | null>(null);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const isPushingCloudRef = useRef(false);
  const isPullInFlightRef = useRef(false);
  const lastLocalEditAtRef = useRef(0);
  const queuedCloudReportRef = useRef<ReportDraft | null>(null);

  const clearAutoTimers = useCallback(() => {
    if (localSaveTimerRef.current !== null) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAutoTimers, [clearAutoTimers]);

  const upsertLocalHistory = useCallback((record: ReportDraft) => {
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
        (a, b) => b.dateIso.localeCompare(a.dateIso) || parseMs(b.updatedAt) - parseMs(a.updatedAt),
      );
      return {
        reports: nextReports,
        recentReporters: upsertReporterName(prev.recentReporters, record.reporterName),
      };
    });
  }, []);

  const flushCloudPush = useCallback(
    async (record: ReportDraft, options?: { notifyOnSuccess?: string; notifyOnError?: boolean }) => {
      const cfg = syncConfigRef.current;
      if (!cfg.scriptUrl) return;

      if (isPushingCloudRef.current) {
        queuedCloudReportRef.current = record;
        return;
      }

      isPushingCloudRef.current = true;
      try {
        const res = await pushReportToGoogle(cfg, record);
        if (res.ok) {
          if (res.spreadsheetUrl && res.spreadsheetUrl !== cfg.spreadsheetUrl) {
            const updated = { ...cfg, spreadsheetUrl: res.spreadsheetUrl };
            setSyncConfig(updated);
            saveCloudSyncConfig(updated);
          }
          if (options?.notifyOnSuccess) {
            notify(options.notifyOnSuccess);
          }
        } else if (options?.notifyOnError) {
          notify(`บันทึกในเครื่องแล้ว (ซิงก์ Google Sheet ไม่สำเร็จ: ${res.error || 'ตรวจสอบการเชื่อมต่อ'})`);
        }
      } finally {
        isPushingCloudRef.current = false;
        const queued = queuedCloudReportRef.current;
        if (queued) {
          queuedCloudReportRef.current = null;
          void flushCloudPush(queued, { notifyOnError: true });
        }
      }
    },
    [notify],
  );

  const commitReportToHistoryAndCloud = useCallback(
    (nextDraft: ReportDraft, options?: { successMessage?: string }) => {
      clearAutoTimers();
      lastLocalEditAtRef.current = Date.now();
      const record: ReportDraft = {
        ...nextDraft,
        updatedAt: new Date().toISOString(),
        isReferenceSample: false,
      };
      upsertLocalHistory(record);
      setDraft(record);

      const cfg = syncConfigRef.current;
      const baseMsg =
        options?.successMessage ?? `อัปเดตประวัติวันที่ ${formatThaiDateCompact(record.dateIso)} แล้ว`;
      notify(baseMsg);

      if (cfg.scriptUrl && cfg.autoSyncOnSave) {
        void flushCloudPush(record, {
          notifyOnSuccess: options?.successMessage
            ? `${options.successMessage} และอัปเดตขึ้น Google Sheet แล้ว`
            : `อัปเดตวันที่ ${formatThaiDateCompact(record.dateIso)} ขึ้น Google Sheet แล้ว`,
          notifyOnError: true,
        });
      }
    },
    [clearAutoTimers, flushCloudPush, notify, upsertLocalHistory],
  );

  const handleUserEditDraft = useCallback(
    (nextDraft: ReportDraft) => {
      lastLocalEditAtRef.current = Date.now();
      const record: ReportDraft = {
        ...nextDraft,
        updatedAt: new Date().toISOString(),
        isReferenceSample: false,
      };
      setDraft(record);

      if (localSaveTimerRef.current !== null) {
        window.clearTimeout(localSaveTimerRef.current);
      }
      localSaveTimerRef.current = window.setTimeout(() => {
        localSaveTimerRef.current = null;
        upsertLocalHistory(record);
      }, 350);

      const cfg = syncConfigRef.current;
      if (cfg.scriptUrl && cfg.autoSyncOnSave) {
        if (cloudSyncTimerRef.current !== null) {
          window.clearTimeout(cloudSyncTimerRef.current);
        }
        cloudSyncTimerRef.current = window.setTimeout(() => {
          cloudSyncTimerRef.current = null;
          void flushCloudPush(record, { notifyOnError: true });
        }, 1100);
      }
    },
    [flushCloudPush, upsertLocalHistory],
  );

  const handleSaveSyncConfig = useCallback((next: CloudSyncConfig) => {
    setSyncConfig(next);
    saveCloudSyncConfig(next);
    if (next.scriptUrl) {
      setPendingLinkSyncUrl(null);
    }
  }, []);

  const pullLatestFromGoogle = useCallback(
    async (options?: {
      silent?: boolean;
      overrideUrl?: string;
      targetDateIso?: string;
      forceReplaceDraft?: boolean;
      notifyOnDraftUpdate?: boolean;
    }) => {
      const cfg = syncConfigRef.current;
      const effectiveUrl = (options?.overrideUrl || cfg.scriptUrl || '').trim();
      if (!effectiveUrl) {
        if (!options?.silent) {
          setSyncModalOpen(true);
        }
        return;
      }

      if (options?.silent && isPullInFlightRef.current) {
        return;
      }

      const fetchCfg: CloudSyncConfig = options?.overrideUrl && options.overrideUrl !== cfg.scriptUrl
        ? { scriptUrl: effectiveUrl, passcode: '', autoSyncOnSave: true, spreadsheetUrl: '' }
        : cfg;

      if (!options?.silent) {
        setIsPullingCloud(true);
      }
      isPullInFlightRef.current = true;
      lastAutoPullAtRef.current = Date.now();

      try {
        const res = await fetchReportsFromGoogle(fetchCfg);
        if (!res.ok) {
          if (options?.overrideUrl && !cfg.scriptUrl && (res.error || '').includes('รหัสผ่าน')) {
            setPendingLinkSyncUrl(effectiveUrl);
            notify('ลิงก์นี้เชื่อม Google Sheet แบบมีรหัสผ่านทีม กรุณากดเชื่อมและใส่รหัสผ่านเพื่อดูข้อมูลล่าสุด');
          } else if (!options?.silent) {
            notify(res.error || 'ดึงข้อมูลจาก Google Sheet ไม่สำเร็จ');
          }
          return;
        }

        if (
          !options?.overrideUrl &&
          res.spreadsheetUrl &&
          res.spreadsheetUrl !== cfg.spreadsheetUrl
        ) {
          const updated = { ...cfg, spreadsheetUrl: res.spreadsheetUrl };
          setSyncConfig(updated);
          saveCloudSyncConfig(updated);
        }

        if (res.reports.length === 0) {
          if (!options?.silent) {
            notify('เชื่อมต่อได้แล้ว แต่ยังไม่มีประวัติใน Google Sheet');
          }
          return;
        }

        setHistoryData((prev) => {
          const { merged, addedCount, updatedCount } = mergeReports(prev.reports, res.reports);
          let reporters = prev.recentReporters;
          for (const r of res.reports) {
            if (r.reporterName) reporters = upsertReporterName(reporters, r.reporterName);
          }
          const reportersChanged =
            reporters.length !== prev.recentReporters.length ||
            reporters.some((name, idx) => name !== prev.recentReporters[idx]);

          if (!options?.silent) {
            notify(`ดึงประวัติจาก Google Sheet แล้ว (เพิ่ม ${addedCount} · อัปเดต ${updatedCount})`);
          }
          if (addedCount === 0 && updatedCount === 0 && !reportersChanged) {
            return prev;
          }
          return { reports: merged, recentReporters: reporters };
        });

        const isUserActivelyEditing =
          options?.silent &&
          !options?.forceReplaceDraft &&
          (isPushingCloudRef.current ||
            cloudSyncTimerRef.current !== null ||
            Date.now() - lastLocalEditAtRef.current < 4000);

        if (isUserActivelyEditing) {
          return;
        }

        const current = draftRef.current;
        const targetDate = options?.targetDateIso || current.dateIso;
        const matchingFromCloud = res.reports.find((r) => r.dateIso === targetDate);
        if (matchingFromCloud) {
          const cloudTime = parseMs(matchingFromCloud.updatedAt);
          const localTime = parseMs(current.updatedAt);
          const shouldUpdateDraft =
            options?.forceReplaceDraft ||
            current.dateIso !== targetDate ||
            current.isReferenceSample ||
            cloudTime > localTime;
          if (shouldUpdateDraft) {
            setDraft({
              ...matchingFromCloud,
              commanderItems: matchingFromCloud.commanderItems.map((i) => ({ ...i })),
              deputyItems: matchingFromCloud.deputyItems.map((i) => ({ ...i })),
              isReferenceSample: false,
            });
            if (options?.notifyOnDraftUpdate || !options?.silent) {
              notify(`อัปเดตข้อมูลล่าสุดวันที่ ${formatThaiDateCompact(matchingFromCloud.dateIso)} จาก Google Sheet แล้ว`);
            }
          }
        }
      } finally {
        isPullInFlightRef.current = false;
        if (!options?.silent) {
          setIsPullingCloud(false);
        }
      }
    },
    [notify],
  );

  const handlePullFromGoogle = useCallback(() => {
    void pullLatestFromGoogle({ silent: false, notifyOnDraftUpdate: true });
  }, [pullLatestFromGoogle]);

  // Process incoming handover hash on first load
  useEffect(() => {
    if (didInitHashRef.current) return;
    didInitHashRef.current = true;
    const init = initialRef.current!;
    if (init.autoConnectOnly && init.initialLinkSyncUrl) {
      const cfg = syncConfigRef.current;
      if (!cfg.scriptUrl) {
        const autoCfg: CloudSyncConfig = {
          scriptUrl: init.initialLinkSyncUrl,
          passcode: '',
          autoSyncOnSave: true,
          spreadsheetUrl: '',
        };
        setSyncConfig(autoCfg);
        syncConfigRef.current = autoCfg;
        saveCloudSyncConfig(autoCfg);
        setPendingLinkSyncUrl(null);
        notify('เชื่อมต่อ Google Sheet ให้อัตโนมัติแล้ว กำลังดึงข้อมูลล่าสุด...');
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      void pullLatestFromGoogle({
        silent: true,
        overrideUrl: cfg.scriptUrl ? undefined : init.initialLinkSyncUrl,
        targetDateIso: init.initialDraft.dateIso,
        notifyOnDraftUpdate: true,
      });
    } else if (init.loadedFromHash) {
      const targetDate = init.initialDraft.dateIso;
      const cfg = syncConfigRef.current;
      const liveUrl = cfg.scriptUrl || init.initialLinkSyncUrl;
      if (liveUrl) {
        notify(`โหลดข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(targetDate)} กำลังตรวจเวอร์ชันล่าสุด...`);
        void pullLatestFromGoogle({
          silent: true,
          overrideUrl: cfg.scriptUrl ? undefined : init.initialLinkSyncUrl || undefined,
          targetDateIso: targetDate,
          notifyOnDraftUpdate: true,
        });
      } else {
        notify(`โหลดข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(targetDate)} เรียบร้อย`);
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } else if (syncConfigRef.current.scriptUrl) {
      // Auto-check Google Sheet for newer version of the active date on open
      void pullLatestFromGoogle({
        silent: true,
        targetDateIso: init.initialDraft.dateIso,
        notifyOnDraftUpdate: true,
      });
    }
  }, [notify, pullLatestFromGoogle]);

  // Listen for new handover or auto-connect links opened while the tab is already loaded
  useEffect(() => {
    const onHashChange = () => {
      if (!window.location.hash.includes('report=') && !window.location.hash.includes('sync=')) {
        return;
      }
      const parsed = parseHandoverHash(window.location.hash);

      if (!parsed.report && parsed.syncUrl) {
        const cfg = syncConfigRef.current;
        if (!cfg.scriptUrl) {
          const autoCfg: CloudSyncConfig = {
            scriptUrl: parsed.syncUrl,
            passcode: '',
            autoSyncOnSave: true,
            spreadsheetUrl: '',
          };
          setSyncConfig(autoCfg);
          syncConfigRef.current = autoCfg;
          saveCloudSyncConfig(autoCfg);
          setPendingLinkSyncUrl(null);
          notify('เชื่อมต่อ Google Sheet ให้อัตโนมัติแล้ว กำลังดึงข้อมูลล่าสุด...');
        }
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        void pullLatestFromGoogle({
          silent: true,
          overrideUrl: cfg.scriptUrl ? undefined : parsed.syncUrl,
          targetDateIso: draftRef.current.dateIso,
          notifyOnDraftUpdate: true,
        });
        return;
      }

      if (!parsed.report) return;
      setTransferUndo(null);
      setDraft(parsed.report);
      setActiveTab('edit');

      const cfg = syncConfigRef.current;
      if (!cfg.scriptUrl && parsed.syncUrl) {
        setPendingLinkSyncUrl(parsed.syncUrl);
      }
      const liveUrl = cfg.scriptUrl || parsed.syncUrl;
      if (liveUrl) {
        notify(`โหลดข้อมูลวันที่ ${formatThaiDateCompact(parsed.report.dateIso)} กำลังตรวจเวอร์ชันล่าสุด...`);
        void pullLatestFromGoogle({
          silent: true,
          overrideUrl: cfg.scriptUrl ? undefined : parsed.syncUrl || undefined,
          targetDateIso: parsed.report.dateIso,
          notifyOnDraftUpdate: true,
        });
      } else {
        notify(`โหลดข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(parsed.report.dateIso)} เรียบร้อย`);
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [notify, pullLatestFromGoogle]);

  // Auto-refresh silently every 15 seconds while visible & connected to Google Sheet
  useEffect(() => {
    const activeUrl = syncConfig.scriptUrl || pendingLinkSyncUrl;
    if (!activeUrl) return;

    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      const cfg = syncConfigRef.current;
      void pullLatestFromGoogle({
        silent: true,
        overrideUrl: cfg.scriptUrl ? undefined : pendingLinkSyncUrl || undefined,
        targetDateIso: draftRef.current.dateIso,
        notifyOnDraftUpdate: true,
      });
    };

    const intervalId = window.setInterval(tick, 15000);
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastAutoPullAtRef.current < 1000) return;
      tick();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [syncConfig.scriptUrl, pendingLinkSyncUrl, pullLatestFromGoogle]);

  const handleConnectPendingLink = useCallback(() => {
    if (!pendingLinkSyncUrl) return;
    const next: CloudSyncConfig = {
      scriptUrl: pendingLinkSyncUrl,
      passcode: '',
      autoSyncOnSave: true,
      spreadsheetUrl: '',
    };
    setSyncConfig(next);
    saveCloudSyncConfig(next);
    setPendingLinkSyncUrl(null);
    setSyncModalOpen(true);
    notify('กรอก URL ของทีมให้แล้ว กดบันทึกหรือใส่รหัสผ่านทีม (ถ้ามี)');
  }, [pendingLinkSyncUrl, notify]);

  const handleNewTodayReport = () => {
    const today = getTodayIso();
    const lastReporter = historyData.recentReporters[0] ?? '';
    clearAutoTimers();
    setTransferUndo(null);
    setDraft(createBlankReportForDate(today, lastReporter));
    setActiveTab('edit');
    notify(`เริ่มกรอกรายงานใหม่ประจำวันที่ ${formatThaiDateCompact(today)}`);
  };

  const handleClearCounts = () => {
    setTransferUndo(null);
    commitReportToHistoryAndCloud(
      {
        ...draft,
        commanderItems: draft.commanderItems.map((i) => ({ ...i, count: 0 })),
        deputyItems: draft.deputyItems.map((i) => ({ ...i, count: 0 })),
      },
      { successMessage: 'ล้างตัวเลขทุกฝ่ายเป็น 0 แล้ว' },
    );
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
    commitReportToHistoryAndCloud(
      {
        ...draft,
        commanderItems: nextCmd,
        deputyItems: nextDep,
      },
      { successMessage: `โอนยอด ${depTotal} แฟ้มไปรวมกับ บ้าน ผบ.ร.151 แล้ว (ยอด รองฯ = 0)` },
    );
  };

  const handleUndoForward = () => {
    if (!transferUndo) return;
    const restored: ReportDraft = {
      ...draft,
      commanderItems: transferUndo.commanderItems.map((i) => ({ ...i })),
      deputyItems: transferUndo.deputyItems.map((i) => ({ ...i })),
    };
    setTransferUndo(null);
    commitReportToHistoryAndCloud(restored, {
      successMessage: 'ย้อนกลับยอดก่อนโอนแฟ้มเรียบร้อยแล้ว',
    });
  };

  const handleLoadLatestTemplate = () => {
    if (!latestSavedReport) return;
    setTransferUndo(null);
    commitReportToHistoryAndCloud(
      cloneReportForNewDate(latestSavedReport, draft.dateIso, draft.reporterName),
      {
        successMessage: `ดึงรายการและยอดจากวันที่ ${formatThaiDateCompact(latestSavedReport.dateIso)} มาใช้แล้ว`,
      },
    );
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
            {syncConfig.scriptUrl && (
              <button
                type="button"
                disabled={isPullingCloud}
                onClick={handlePullFromGoogle}
                aria-label="ดึงข้อมูลล่าสุดจาก Google Sheet"
                title="ดึงข้อมูลล่าสุดจาก Google Sheet"
                className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${isPullingCloud ? 'animate-spin text-[#0B62C4]' : ''}`} />
                <span className="hidden md:inline">ดึงล่าสุด</span>
              </button>
            )}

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
        {!syncConfig.scriptUrl && pendingLinkSyncUrl && (
          <div className="mb-4 rounded-2xl border border-[#B7D8FA] bg-[#E8F3FF] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-xs sm:text-sm text-[#084D9C] font-medium leading-snug">
              ลิงก์นี้เชื่อม Google Sheet ของทีมอยู่ กดเพื่อเชื่อมต่อถาวรบนเครื่องนี้และรับอัปเดตล่าสุดอัตโนมัติ
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConnectPendingLink}
                className="min-h-[36px] px-3 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                เชื่อม Sheet ทีมนี้
              </button>
              <button
                type="button"
                onClick={() => setPendingLinkSyncUrl(null)}
                className="min-h-[36px] px-2.5 rounded-xl text-[#084D9C] hover:bg-[#DCEEFF] text-xs font-medium whitespace-nowrap transition-colors"
              >
                ปิด
              </button>
            </div>
          </div>
        )}

        {/* Desktop Split Workspace (Editor + Sticky Live JPG Preview) */}
        {activeTab !== 'history' && (
          <div className="lg:grid lg:grid-cols-12 lg:gap-6 items-start">
            <div className={`${activeTab === 'preview' ? 'hidden lg:block' : 'block'} lg:col-span-7`}>
              <ReportEditor
                draft={draft}
                lastTransferCount={transferUndo?.transferredCount ?? null}
                onChangeDraft={handleUserEditDraft}
                onCommitDraft={(nextDraft, msg) =>
                  commitReportToHistoryAndCloud(nextDraft, { successMessage: msg })
                }
                onClearCounts={handleClearCounts}
                onForwardDeputyToCommander={handleForwardDeputyToCommander}
                onUndoForward={handleUndoForward}
                onOpenPreviewMobile={() => setActiveTab('preview')}
              />
            </div>

            <div
              className={`${activeTab === 'edit' ? 'hidden lg:block' : 'block'} lg:col-span-5 lg:sticky lg:top-20`}
            >
              <InfographicPreview
                draft={draft}
                onChangeDraft={handleUserEditDraft}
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
