export interface UnitFolderItem {
  id: string;
  name: string;
  count: number;
}

export interface ReportDraft {
  id: string;
  /** ISO date string YYYY-MM-DD */
  dateIso: string;
  titleText: string;
  commanderSectionTitle: string;
  deputySectionTitle: string;
  commanderItems: UnitFolderItem[];
  deputyItems: UnitFolderItem[];
  footerNote: string;
  reporterName: string;
  handoverNote: string;
  hideZeroItems: boolean;
  showReporterOnImage: boolean;
  isCommanderApproved?: boolean;
  updatedAt: string;
  isReferenceSample?: boolean;
}

export interface StoredHistoryData {
  reports: ReportDraft[];
  recentReporters: string[];
}

export const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return getTodayIso();
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function formatThaiDateLong(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return dateIso;
  const beShort = String((y + 543) % 100).padStart(2, '0');
  const monthName = THAI_MONTHS_FULL[m - 1] ?? '';
  return `${d} ${monthName} ${beShort}`;
}

export function formatThaiDateCompact(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return dateIso;
  const beShort = String((y + 543) % 100).padStart(2, '0');
  const monthShort = THAI_MONTHS_SHORT[m - 1] ?? '';
  return `${d} ${monthShort} ${beShort}`;
}

export function formatFileDateSlug(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return dateIso;
  const beShort = String((y + 543) % 100).padStart(2, '0');
  const monthShort = (THAI_MONTHS_SHORT[m - 1] ?? '').replace(/\./g, '');
  return `${d}${monthShort}${beShort}`;
}

export function formatThaiTimestamp(isoString: string): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${dt.getDate()} ${THAI_MONTHS_SHORT[dt.getMonth()]} ${String((dt.getFullYear() + 543) % 100).padStart(2, '0')} · ${hh}:${mm} น.`;
}

export function getSectionTotal(items: UnitFolderItem[]): number {
  return items.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.count) || 0)), 0);
}

export function getGrandTotal(report: ReportDraft): number {
  return getSectionTotal(report.commanderItems) + getSectionTotal(report.deputyItems);
}

export function createItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
