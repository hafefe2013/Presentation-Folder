import { ReportDraft, StoredHistoryData, formatThaiDateLong, getGrandTotal, getSectionTotal } from '../types/report';
import { createReferenceSampleReport } from '../data/defaults';

const STORAGE_KEY = 'r151_folder_reports_v1';
const DRAFT_KEY = 'r151_folder_draft_v1';
const MAX_REPORTERS = 12;

export function normalizeReport(input: Partial<ReportDraft>): ReportDraft | null {
  if (!input || typeof input.dateIso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.dateIso)) {
    return null;
  }
  const sample = createReferenceSampleReport();
  const sanitizeItems = (arr: unknown, fallback: ReportDraft['commanderItems']) => {
    if (!Array.isArray(arr)) return fallback;
    return arr
      .filter((x): x is { id?: string; name?: string; count?: number } => Boolean(x && typeof x === 'object'))
      .slice(0, 20)
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id : `u-${idx}-${Date.now()}`,
        name: typeof item.name === 'string' ? item.name.trim().slice(0, 40) : 'หน่วย',
        count: Math.max(0, Math.min(999, Math.floor(Number(item.count) || 0))),
      }));
  };

  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id : `rep-${input.dateIso}`,
    dateIso: input.dateIso,
    titleText: typeof input.titleText === 'string' && input.titleText.trim() ? input.titleText.slice(0, 80) : sample.titleText,
    commanderSectionTitle:
      typeof input.commanderSectionTitle === 'string' && input.commanderSectionTitle.trim()
        ? input.commanderSectionTitle.slice(0, 60)
        : sample.commanderSectionTitle,
    deputySectionTitle:
      typeof input.deputySectionTitle === 'string' && input.deputySectionTitle.trim()
        ? input.deputySectionTitle.slice(0, 60)
        : sample.deputySectionTitle,
    commanderItems: sanitizeItems(input.commanderItems, sample.commanderItems),
    deputyItems: sanitizeItems(input.deputyItems, sample.deputyItems),
    footerNote: typeof input.footerNote === 'string' ? input.footerNote.slice(0, 120) : sample.footerNote,
    reporterName: typeof input.reporterName === 'string' ? input.reporterName.trim().slice(0, 60) : '',
    handoverNote: typeof input.handoverNote === 'string' ? input.handoverNote.slice(0, 500) : '',
    hideZeroItems: Boolean(input.hideZeroItems),
    showReporterOnImage: Boolean(input.showReporterOnImage),
    isCommanderApproved: Boolean(input.isCommanderApproved),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : new Date().toISOString(),
    isReferenceSample: Boolean(input.isReferenceSample),
  };
}

export function loadHistoryData(): StoredHistoryData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        reports: [createReferenceSampleReport()],
        recentReporters: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredHistoryData>;
    const reports = Array.isArray(parsed.reports)
      ? parsed.reports
          .map((r) => normalizeReport(r))
          .filter((r): r is ReportDraft => r !== null)
          .sort((a, b) => b.dateIso.localeCompare(a.dateIso) || b.updatedAt.localeCompare(a.updatedAt))
      : [];
    const recentReporters = Array.isArray(parsed.recentReporters)
      ? parsed.recentReporters
          .filter((name): name is string => typeof name === 'string' && Boolean(name.trim()))
          .map((n) => n.trim().slice(0, 60))
          .slice(0, MAX_REPORTERS)
      : [];
    return { reports, recentReporters };
  } catch {
    return {
      reports: [createReferenceSampleReport()],
      recentReporters: [],
    };
  }
}

export function saveHistoryData(data: StoredHistoryData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors silently
  }
}

export function loadActiveDraft(): ReportDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return normalizeReport(JSON.parse(raw) as Partial<ReportDraft>);
  } catch {
    return null;
  }
}

export function saveActiveDraft(draft: ReportDraft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore quota errors silently
  }
}

export function upsertReporterName(existing: string[], name: string): string[] {
  const cleaned = name.trim().slice(0, 60);
  if (!cleaned) return existing;
  return [cleaned, ...existing.filter((item) => item !== cleaned)].slice(0, MAX_REPORTERS);
}

function parseTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function mergeReports(existing: ReportDraft[], incoming: ReportDraft[]): { merged: ReportDraft[]; addedCount: number; updatedCount: number } {
  const map = new Map<string, ReportDraft>();
  for (const r of existing) {
    map.set(r.dateIso, r);
  }
  let addedCount = 0;
  let updatedCount = 0;
  for (const inc of incoming) {
    const curr = map.get(inc.dateIso);
    if (!curr) {
      map.set(inc.dateIso, inc);
      addedCount += 1;
    } else if (
      (curr.isReferenceSample && !inc.isReferenceSample) ||
      parseTimestampMs(inc.updatedAt) > parseTimestampMs(curr.updatedAt)
    ) {
      map.set(inc.dateIso, inc);
      updatedCount += 1;
    }
  }
  const merged = Array.from(map.values()).sort(
    (a, b) => b.dateIso.localeCompare(a.dateIso) || parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt),
  );
  return { merged, addedCount, updatedCount };
}

function isSafeAppsScriptUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com') &&
      parsed.pathname.includes('/macros/s/')
    );
  } catch {
    return false;
  }
}

export function encodeHandoverToken(report: ReportDraft): string {
  const compact = {
    v: 1,
    d: report.dateIso,
    u: report.updatedAt,
    t: report.titleText,
    ct: report.commanderSectionTitle,
    dt: report.deputySectionTitle,
    c: report.commanderItems.map((i) => [i.name, i.count]),
    p: report.deputyItems.map((i) => [i.name, i.count]),
    f: report.footerNote,
    r: report.reporterName,
    n: report.handoverNote,
    h: report.hideZeroItems ? 1 : 0,
    sr: report.showReporterOnImage ? 1 : 0,
    a: report.isCommanderApproved ? 1 : 0,
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeHandoverToken(token: string): ReportDraft | null {
  try {
    let cleaned = token.trim().replace(/^#/, '').replace(/^R151:/i, '');
    const reportMatch = cleaned.match(/(?:^|&)report=([A-Za-z0-9\-_]+)/);
    if (reportMatch) {
      cleaned = reportMatch[1];
    } else {
      cleaned = cleaned.replace(/^report=/, '').split('&')[0];
    }
    const padded = cleaned.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (parsed.v === 1 && typeof parsed.d === 'string') {
      const toItems = (arr: unknown, prefix: string) =>
        Array.isArray(arr)
          ? arr
              .filter((row): row is [string, number] => Array.isArray(row) && row.length >= 2)
              .map(([name, count], idx) => ({
                id: `${prefix}-${idx}-${Date.now()}`,
                name: String(name).trim().slice(0, 40),
                count: Math.max(0, Math.min(999, Math.floor(Number(count) || 0))),
              }))
          : [];
      // Default to epoch when an older link lacks `u` so newer Google Sheet records always take precedence
      const safeUpdatedAt =
        typeof parsed.u === 'string' && !Number.isNaN(Date.parse(parsed.u))
          ? parsed.u
          : '1970-01-01T00:00:00.000Z';
      return normalizeReport({
        id: `handover-${parsed.d}-${Date.now()}`,
        dateIso: parsed.d,
        titleText: typeof parsed.t === 'string' ? parsed.t : undefined,
        commanderSectionTitle: typeof parsed.ct === 'string' ? parsed.ct : undefined,
        deputySectionTitle: typeof parsed.dt === 'string' ? parsed.dt : undefined,
        commanderItems: toItems(parsed.c, 'hc'),
        deputyItems: toItems(parsed.p, 'hd'),
        footerNote: typeof parsed.f === 'string' ? parsed.f : undefined,
        reporterName: typeof parsed.r === 'string' ? parsed.r : '',
        handoverNote: typeof parsed.n === 'string' ? parsed.n : '',
        hideZeroItems: parsed.h === 1,
        showReporterOnImage: parsed.sr === 1,
        isCommanderApproved: parsed.a === 1,
        updatedAt: safeUpdatedAt,
        isReferenceSample: false,
      });
    }
    return normalizeReport(parsed as Partial<ReportDraft>);
  } catch {
    return null;
  }
}

export interface ParsedHandoverHash {
  report: ReportDraft | null;
  dateIso: string | null;
  syncUrl: string | null;
}

export function buildHandoverUrl(report: ReportDraft, syncScriptUrl?: string): string {
  const token = encodeHandoverToken(report);
  const base = `${window.location.origin}${window.location.pathname}`;
  const trimmedSync = (syncScriptUrl || '').trim();
  if (trimmedSync && isSafeAppsScriptUrl(trimmedSync)) {
    return `${base}#report=${token}&date=${encodeURIComponent(report.dateIso)}&s=${encodeURIComponent(trimmedSync)}`;
  }
  return `${base}#report=${token}`;
}

export function parseHandoverHash(rawInput: string): ParsedHandoverHash {
  const raw = rawInput.trim();
  const hashIdx = raw.indexOf('#');
  const fragment = hashIdx >= 0 ? raw.slice(hashIdx + 1) : raw;
  const params = new URLSearchParams(fragment);

  const rawReport = params.get('report');
  const hasSyncOnly = !rawReport && params.has('sync');
  const report = hasSyncOnly
    ? null
    : rawReport
      ? decodeHandoverToken(rawReport)
      : decodeHandoverToken(raw);

  const rawDate = params.get('date');
  const dateIso =
    rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : report?.dateIso ?? null;

  const rawSync = params.get('sync') || params.get('s');
  const syncUrl = rawSync && isSafeAppsScriptUrl(rawSync) ? rawSync.trim() : null;

  return { report, dateIso, syncUrl };
}

export function buildCsvContent(reports: ReportDraft[]): string {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = [
    'วันที่ (ISO)',
    'วันที่ (ไทย)',
    'บ้าน ผบ.ร.151 (รายละเอียด)',
    'รวม บ้าน ผบ.ร.151',
    'รอง ผบ.ร.151 บก.ควบคุม (รายละเอียด)',
    'รวม รอง ผบ.ร.151',
    'รวมทั้งหมด',
    'ผู้รายงาน/เวร',
    'หมายเหตุส่งต่อเวร',
  ];
  const rows = reports.map((r) => {
    const cmdDetail = r.commanderItems.map((i) => `${i.name} ${i.count}`).join(', ');
    const depDetail = r.deputyItems.map((i) => `${i.name} ${i.count}`).join(', ');
    return [
      r.dateIso,
      formatThaiDateLong(r.dateIso),
      cmdDetail,
      getSectionTotal(r.commanderItems),
      depDetail,
      getSectionTotal(r.deputyItems),
      getGrandTotal(r),
      r.reporterName,
      r.handoverNote,
    ]
      .map(escape)
      .join(',');
  });
  // Add UTF-8 BOM so Microsoft Excel reads Thai characters cleanly
  return `\uFEFF${[header.map(escape).join(','), ...rows].join('\r\n')}`;
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
