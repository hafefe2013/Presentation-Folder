import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  OperationType,
  TEAM_ID,
  db,
  handleFirestoreError,
} from '../firebase';
import { ReportDraft, UnitFolderItem } from '../types/report';
import {
  DEFAULT_COMMANDER_TITLE,
  DEFAULT_DEPUTY_TITLE,
  DEFAULT_TITLE,
} from '../data/defaults';

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const DATE_ISO_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const MAX_TITLE_LENGTH = 80;
export const MAX_SECTION_TITLE_LENGTH = 60;
export const MAX_FOOTER_LENGTH = 120;
export const MAX_REPORTER_LENGTH = 60;
export const MAX_HANDOVER_NOTE_LENGTH = 500;
export const MAX_DISPLAY_NAME_LENGTH = 80;
export const MAX_ITEM_ID_LENGTH = 80;
export const MAX_ITEM_NAME_LENGTH = 40;
export const MAX_ITEMS_PER_SECTION = 20;

export interface FirestoreReportRecord extends ReportDraft {
  ownerId: string;
  updatedBy: string;
  updatedByName: string;
  teamId: typeof TEAM_ID;
  createdAtIso: string;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && !Number.isNaN(Date.parse(val))) {
    return val;
  }
  return new Date().toISOString();
}

function sanitizeUnitItems(items: UnitFolderItem[]): UnitFolderItem[] {
  return items.slice(0, MAX_ITEMS_PER_SECTION).map((item, idx) => ({
    id: (item.id || `u-${idx}`).trim().slice(0, MAX_ITEM_ID_LENGTH) || `u-${idx}`,
    name: (item.name ?? '').trim().slice(0, MAX_ITEM_NAME_LENGTH),
    count: Math.max(0, Math.min(999, Math.floor(Number(item.count) || 0))),
  }));
}

function getActorDisplayLabel(user: User | null, reporterName: string): string {
  if (user) {
    const raw = (user.displayName || user.email?.split('@')[0] || 'ผู้ดูแลระบบ').trim();
    return raw.slice(0, MAX_DISPLAY_NAME_LENGTH) || 'ผู้ดูแลระบบ';
  }
  const fallback = reporterName.trim() || 'เจ้าหน้าที่เวร';
  return fallback.slice(0, MAX_DISPLAY_NAME_LENGTH);
}

export function isBootstrapAdminUser(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
  );
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isBootstrapAdminUser(user)) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('quota exceeded') || msg.toLowerCase().includes('resource-exhausted');
}

export function formatFriendlySyncError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (isQuotaExceededError(err)) {
    return 'โควตาการใช้งาน Firebase รายวันเต็มชั่วคราว (จะรีเซ็ตวันถัดไป)';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'สิทธิ์การเข้าถึงไม่เพียงพอ (การลบประวัติถาวรต้องเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบ)';
  }
  if (raw.includes('network-request-failed') || raw.includes('offline')) {
    return 'การเชื่อมต่ออินเทอร์เน็ตขาดหาย ข้อมูลเก็บไว้ในเครื่องและจะซิงก์เมื่อออนไลน์';
  }
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Plain message
  }
  return raw;
}

function parseReportDoc(docId: string, data: Record<string, unknown>): FirestoreReportRecord | null {
  const dateIso = typeof data.dateIso === 'string' && DATE_ISO_PATTERN.test(data.dateIso)
    ? data.dateIso
    : DATE_ISO_PATTERN.test(docId)
      ? docId
      : null;
  if (!dateIso) return null;

  const parseItems = (raw: unknown): UnitFolderItem[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .slice(0, MAX_ITEMS_PER_SECTION)
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.slice(0, MAX_ITEM_ID_LENGTH) : `u-${idx}`,
        name: typeof item.name === 'string' ? item.name.slice(0, MAX_ITEM_NAME_LENGTH) : '',
        count: Math.max(0, Math.min(999, Math.floor(Number(item.count) || 0))),
      }));
  };

  return {
    id: dateIso,
    dateIso,
    teamId: TEAM_ID,
    titleText:
      typeof data.titleText === 'string' && data.titleText.trim()
        ? data.titleText.slice(0, MAX_TITLE_LENGTH)
        : DEFAULT_TITLE,
    commanderSectionTitle:
      typeof data.commanderSectionTitle === 'string' && data.commanderSectionTitle.trim()
        ? data.commanderSectionTitle.slice(0, MAX_SECTION_TITLE_LENGTH)
        : DEFAULT_COMMANDER_TITLE,
    deputySectionTitle:
      typeof data.deputySectionTitle === 'string' && data.deputySectionTitle.trim()
        ? data.deputySectionTitle.slice(0, MAX_SECTION_TITLE_LENGTH)
        : DEFAULT_DEPUTY_TITLE,
    commanderItems: parseItems(data.commanderItems),
    deputyItems: parseItems(data.deputyItems),
    footerNote: typeof data.footerNote === 'string' ? data.footerNote.slice(0, MAX_FOOTER_LENGTH) : '',
    reporterName: typeof data.reporterName === 'string' ? data.reporterName.slice(0, MAX_REPORTER_LENGTH) : '',
    handoverNote: typeof data.handoverNote === 'string' ? data.handoverNote.slice(0, MAX_HANDOVER_NOTE_LENGTH) : '',
    hideZeroItems: Boolean(data.hideZeroItems),
    showReporterOnImage: Boolean(data.showReporterOnImage),
    isCommanderApproved: Boolean(data.isCommanderApproved),
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : 'public',
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : 'public',
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName.slice(0, MAX_DISPLAY_NAME_LENGTH) : '',
    createdAtIso: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    isReferenceSample: false,
  };
}

export function subscribeToReports(
  onReports: (reports: FirestoreReportRecord[]) => void,
  onError: (err: unknown) => void,
): () => void {
  const path = 'reports';
  const q = query(
    collection(db, path),
    where('teamId', '==', TEAM_ID),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FirestoreReportRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = parseReportDoc(docSnap.id, docSnap.data());
        if (parsed) list.push(parsed);
      }
      list.sort(
        (a, b) =>
          b.dateIso.localeCompare(a.dateIso) ||
          Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
      onReports(list);
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged via handleFirestoreError; surfaced to caller via onError
      }
    },
  );
}

export async function upsertReportInFirestore(
  report: ReportDraft,
  user: User | null,
  knownOwnerId?: string,
): Promise<string> {
  if (!DATE_ISO_PATTERN.test(report.dateIso)) {
    throw new Error('รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)');
  }
  const reportId = report.dateIso;
  const path = `reports/${reportId}`;
  const docRef = doc(db, 'reports', reportId);
  const actorId = user?.uid ?? 'public';

  const sanitizedFields = {
    titleText: (report.titleText.trim() || DEFAULT_TITLE).slice(0, MAX_TITLE_LENGTH),
    commanderSectionTitle: (report.commanderSectionTitle.trim() || DEFAULT_COMMANDER_TITLE).slice(
      0,
      MAX_SECTION_TITLE_LENGTH,
    ),
    deputySectionTitle: (report.deputySectionTitle.trim() || DEFAULT_DEPUTY_TITLE).slice(
      0,
      MAX_SECTION_TITLE_LENGTH,
    ),
    commanderItems: sanitizeUnitItems(report.commanderItems),
    deputyItems: sanitizeUnitItems(report.deputyItems),
    footerNote: (report.footerNote ?? '').slice(0, MAX_FOOTER_LENGTH),
    reporterName: (report.reporterName ?? '').trim().slice(0, MAX_REPORTER_LENGTH),
    handoverNote: (report.handoverNote ?? '').slice(0, MAX_HANDOVER_NOTE_LENGTH),
    hideZeroItems: Boolean(report.hideZeroItems),
    showReporterOnImage: Boolean(report.showReporterOnImage),
    isCommanderApproved: Boolean(report.isCommanderApproved),
    updatedBy: actorId,
    updatedByName: getActorDisplayLabel(user, report.reporterName),
    updatedAt: serverTimestamp(),
  };

  try {
    let existsOnServer = Boolean(knownOwnerId);
    if (!existsOnServer) {
      const snap = await getDoc(docRef);
      existsOnServer = snap.exists();
    }

    if (existsOnServer) {
      await updateDoc(docRef, sanitizedFields);
      return knownOwnerId || actorId;
    }

    await setDoc(docRef, {
      id: reportId,
      dateIso: reportId,
      teamId: TEAM_ID,
      ownerId: actorId,
      createdAt: serverTimestamp(),
      ...sanitizedFields,
    });
    return actorId;
  } catch (error) {
    handleFirestoreError(
      error,
      knownOwnerId ? OperationType.UPDATE : OperationType.WRITE,
      path,
    );
  }
}

export async function deleteReportInFirestore(dateIso: string): Promise<void> {
  if (!DATE_ISO_PATTERN.test(dateIso)) return;
  const path = `reports/${dateIso}`;
  try {
    await deleteDoc(doc(db, 'reports', dateIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
