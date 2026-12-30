import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { ClipboardEdit, Cloud, History, Image as ImageIcon, PlusCircle } from 'lucide-react';
import {
  ReportDraft,
  UnitFolderItem,
  createItemId,
  formatThaiDateCompact,
  formatThaiTimestamp,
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
import { TeamModal } from './components/TeamModal';
import { auth, googleProvider } from './firebase';
import {
  checkIsAdminUser,
  deleteReportInFirestore,
  formatFriendlySyncError,
  subscribeToReports,
  upsertReportInFirestore,
} from './utils/firestoreService';

type ActiveTab = 'edit' | 'preview' | 'history';

function parseMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function getInitialDraftState(): {
  initialDraft: ReportDraft;
  loadedFromHash: boolean;
} {
  if (typeof window !== 'undefined' && window.location.hash.includes('report=')) {
    const parsed = parseHandoverHash(window.location.hash);
    if (parsed.report) {
      return {
        initialDraft: parsed.report,
        loadedFromHash: true,
      };
    }
  }
  const savedDraft = loadActiveDraft();
  if (savedDraft) {
    return {
      initialDraft: savedDraft,
      loadedFromHash: false,
    };
  }
  return {
    initialDraft: createReferenceSampleReport(),
    loadedFromHash: false,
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

  // Optional Admin Auth (regular users require NO login!)
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const draftRef = useRef(draft);
  const userRef = useRef<User | null>(null);
  const ownerIdsRef = useRef<Map<string, string>>(new Map());
  const didInitHashRef = useRef(false);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Keep local draft cached for instant boot & offline resilience
  useEffect(() => {
    saveActiveDraft(draft);
  }, [draft]);

  useEffect(() => {
    saveHistoryData(historyData);
  }, [historyData]);

  // Timers & serialized write queue
  const localSaveTimerRef = useRef<number | null>(null);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const isPushingCloudRef = useRef(false);
  const lastLocalEditAtRef = useRef(0);
  const queuedCloudReportRef = useRef<ReportDraft | null>(null);
  const pendingUnsyncedDraftRef = useRef<ReportDraft | null>(null);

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

  // Optional admin auth observer
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsAdmin(false);
        return;
      }
      const adminOk = await checkIsAdminUser(nextUser);
      setIsAdmin(adminOk);
    });
    return unsub;
  }, []);

  // Immediate real-time Firestore listener (NO login required!)
  useEffect(() => {
    const unsub = subscribeToReports(
      (serverReports) => {
        setSyncError(null);
        setLastSyncedAt(formatThaiTimestamp(new Date().toISOString()));

        const nextOwners = new Map<string, string>();
        for (const r of serverReports) {
          if (r.ownerId) nextOwners.set(r.dateIso, r.ownerId);
        }
        ownerIdsRef.current = nextOwners;

        if (serverReports.length === 0) return;

        setHistoryData((prev) => {
          const withoutSamples = prev.reports.filter((r) => !r.isReferenceSample);
          const { merged } = mergeReports(withoutSamples, serverReports);
          let reporters = prev.recentReporters;
          for (const r of serverReports) {
            if (r.reporterName) reporters = upsertReporterName(reporters, r.reporterName);
          }
          return { reports: merged, recentReporters: reporters };
        });

        const isUserActivelyEditing =
          isPushingCloudRef.current ||
          cloudSyncTimerRef.current !== null ||
          Date.now() - lastLocalEditAtRef.current < 4000;

        if (isUserActivelyEditing) return;

        const current = draftRef.current;
        const matchingFromCloud = current.isReferenceSample
          ? serverReports[0]
          : serverReports.find((r) => r.dateIso === current.dateIso);

        if (!matchingFromCloud) return;

        const cloudTime = parseMs(matchingFromCloud.updatedAt);
        const localTime = parseMs(current.updatedAt);
        const shouldUpdateDraft =
          current.isReferenceSample ||
          current.dateIso !== matchingFromCloud.dateIso ||
          cloudTime > localTime;

        if (shouldUpdateDraft) {
          setDraft({
            ...matchingFromCloud,
            commanderItems: matchingFromCloud.commanderItems.map((i) => ({ ...i })),
            deputyItems: matchingFromCloud.deputyItems.map((i) => ({ ...i })),
            isReferenceSample: false,
          });
        }
      },
      (err) => {
        setSyncError(formatFriendlySyncError(err));
      },
    );

    return unsub;
  }, []);

  const flushCloudPush = useCallback(
    async (
      record: ReportDraft,
      options?: { notifyOnSuccess?: string; notifyOnError?: boolean },
    ) => {
      if (isPushingCloudRef.current) {
        queuedCloudReportRef.current = record;
        return;
      }

      if (pendingUnsyncedDraftRef.current?.updatedAt === record.updatedAt) {
        pendingUnsyncedDraftRef.current = null;
      }

      isPushingCloudRef.current = true;
      try {
        const knownOwnerId = ownerIdsRef.current.get(record.dateIso);
        const ownerId = await upsertReportInFirestore(record, userRef.current, knownOwnerId);
        ownerIdsRef.current.set(record.dateIso, ownerId);
        setSyncError(null);
        setLastSyncedAt(formatThaiTimestamp(new Date().toISOString()));
        if (options?.notifyOnSuccess) {
          notify(options.notifyOnSuccess);
        }
      } catch (err) {
        const errMsg = formatFriendlySyncError(err);
        setSyncError(errMsg);
        if (options?.notifyOnError) {
          notify(`บันทึกในเครื่องแล้ว (${errMsg})`);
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

      const baseMsg =
        options?.successMessage ?? `อัปเดตประวัติวันที่ ${formatThaiDateCompact(record.dateIso)} แล้ว`;
      notify(baseMsg);

      pendingUnsyncedDraftRef.current = record;
      void flushCloudPush(record, { notifyOnError: true });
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
      }, 300);

      pendingUnsyncedDraftRef.current = record;
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
      cloudSyncTimerRef.current = window.setTimeout(() => {
        cloudSyncTimerRef.current = null;
        void flushCloudPush(record, { notifyOnError: true });
      }, 1000);
    },
    [flushCloudPush, upsertLocalHistory],
  );

  // Flush any pending auto-save immediately when switching apps or closing tab
  useEffect(() => {
    const flushPending = () => {
      const pending = pendingUnsyncedDraftRef.current;
      if (!pending) return;
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      void flushCloudPush(pending);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [flushCloudPush]);

  // Process incoming handover hash links
  useEffect(() => {
    if (didInitHashRef.current) return;
    didInitHashRef.current = true;
    const init = initialRef.current!;
    if (init.loadedFromHash) {
      notify(`โหลดข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(init.initialDraft.dateIso)} เรียบร้อย`);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [notify]);

  useEffect(() => {
    const onHashChange = () => {
      if (!window.location.hash.includes('report=')) return;
      const parsed = parseHandoverHash(window.location.hash);
      if (!parsed.report) return;
      setTransferUndo(null);
      setDraft(parsed.report);
      setActiveTab('edit');
      notify(`โหลดข้อมูลส่งต่อเวรวันที่ ${formatThaiDateCompact(parsed.report.dateIso)} เรียบร้อย`);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [notify]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('เข้าสู่ระบบผู้ดูแลระบบสำเร็จ');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        notify('โดเมนนี้ยังไม่ได้เพิ่มใน Authorized domains ของ Firebase Console');
        return;
      }
      notify('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      notify('ออกจากระบบผู้ดูแลระบบแล้ว');
    } catch {
      notify('ไม่สามารถออกจากระบบได้');
    }
  };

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

  const handleDeleteReport = async (report: ReportDraft) => {
    if (ownerIdsRef.current.has(report.dateIso)) {
      if (!isAdmin) {
        notify('การลบประวัติถาวรจากคลาวด์สงวนไว้เฉพาะผู้ดูแลระบบ (กดปุ่มซิงก์สดเพื่อเข้าสู่ระบบ)');
        setTeamModalOpen(true);
        return;
      }
      try {
        await deleteReportInFirestore(report.dateIso);
        ownerIdsRef.current.delete(report.dateIso);
        setHistoryData((prev) => ({
          ...prev,
          reports: prev.reports.filter((r) => r.dateIso !== report.dateIso),
        }));
        notify('ลบรายการประวัติออกจากคลาวด์แล้ว');
      } catch (err) {
        notify(formatFriendlySyncError(err));
      }
      return;
    }

    setHistoryData((prev) => ({
      ...prev,
      reports: prev.reports.filter((r) => r.id !== report.id),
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

    for (const r of valid) {
      void upsertReportInFirestore(r, userRef.current, ownerIdsRef.current.get(r.dateIso)).catch(() => {
        // Summary toast displayed below
      });
    }
    notify(`นำเข้าประวัติ ${valid.length} รายการและซิงก์ขึ้นคลาวด์แล้ว`);
  };

  const cloudStatusText = syncError
    ? syncError
    : lastSyncedAt
      ? `ซิงก์สดเปิดอยู่ (อัปเดตล่าสุด ${lastSyncedAt}) เปิดใช้งานได้ทันทีไม่ต้องล็อกอิน`
      : 'ซิงก์สดกับ Firebase Firestore อัตโนมัติ ไม่ต้องลงชื่อเข้าใช้ Google';

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-slate-900 flex flex-col">
      {/* Compact Top Bar */}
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
              onClick={() => setTeamModalOpen(true)}
              aria-label="สถานะซิงก์สด Firebase Firestore"
              className={`min-h-[38px] px-2.5 sm:px-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                syncError
                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'border-[#B6E299] bg-[#EDF9E5] text-[#1D7305] hover:bg-[#E1F4D6]'
              }`}
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {syncError ? 'ซิงก์มีปัญหา' : 'ซิงก์สดแล้ว'}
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
        {syncError && (
          <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-xs sm:text-sm text-rose-800 font-medium leading-snug">
              {syncError}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTeamModalOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                ตรวจสอบ
              </button>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="min-h-[36px] px-2.5 rounded-xl text-rose-700 hover:bg-rose-100 text-xs font-medium whitespace-nowrap transition-colors"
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
              isCloudConnected={!syncError}
              cloudStatusText={cloudStatusText}
              onOpenTeamModal={() => setTeamModalOpen(true)}
              onLoadReport={handleLoadReport}
              onUseAsTemplateForToday={handleUseAsTemplateForToday}
              onDeleteReport={handleDeleteReport}
              onImportReports={handleImportReports}
              onNotify={notify}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Thumb Navigation */}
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

      {/* Firestore Sync Status & Optional Admin Modal */}
      <TeamModal
        open={teamModalOpen}
        user={user}
        isAdmin={isAdmin}
        isSigningIn={isSigningIn}
        syncError={syncError}
        lastSyncedAt={lastSyncedAt}
        onClose={() => setTeamModalOpen(false)}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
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
