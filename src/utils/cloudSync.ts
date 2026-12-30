import { ReportDraft, formatThaiDateLong } from '../types/report';
import { normalizeReport } from './storage';

const SYNC_CONFIG_KEY = 'r151_apps_script_sync_v1';

export interface CloudSyncConfig {
  scriptUrl: string;
  passcode: string;
  autoSyncOnSave: boolean;
  spreadsheetUrl: string;
}

function getEnvDefaultScriptUrl(): string {
  const raw = String(import.meta.env.VITE_DEFAULT_APPS_SCRIPT_URL || '').trim();
  return isValidAppsScriptUrl(raw) ? raw : '';
}

export function loadCloudSyncConfig(): CloudSyncConfig {
  const envDefault = getEnvDefaultScriptUrl();
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) {
      return {
        scriptUrl: envDefault,
        passcode: '',
        autoSyncOnSave: true,
        spreadsheetUrl: '',
      };
    }
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    const savedUrl = typeof parsed.scriptUrl === 'string' ? parsed.scriptUrl.trim() : '';
    return {
      scriptUrl: savedUrl || envDefault,
      passcode: typeof parsed.passcode === 'string' ? parsed.passcode : '',
      autoSyncOnSave: parsed.autoSyncOnSave !== false,
      spreadsheetUrl: typeof parsed.spreadsheetUrl === 'string' ? parsed.spreadsheetUrl.trim() : '',
    };
  } catch {
    return {
      scriptUrl: envDefault,
      passcode: '',
      autoSyncOnSave: true,
      spreadsheetUrl: '',
    };
  }
}

export function saveCloudSyncConfig(config: CloudSyncConfig): void {
  try {
    localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function isValidAppsScriptUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com') &&
      parsed.pathname.includes('/macros/s/')
    );
  } catch {
    return false;
  }
}

export function buildAutoConnectUrl(scriptUrl: string): string {
  const trimmed = scriptUrl.trim();
  const base = `${window.location.origin}${window.location.pathname}`;
  if (!isValidAppsScriptUrl(trimmed)) return base;
  return `${base}#sync=${encodeURIComponent(trimmed)}`;
}

export interface PingResult {
  ok: boolean;
  sheetName?: string;
  totalRows?: number;
  spreadsheetUrl?: string;
  error?: string;
}

export async function testAppsScriptConnection(
  scriptUrl: string,
  passcode: string,
): Promise<PingResult> {
  if (!isValidAppsScriptUrl(scriptUrl)) {
    return {
      ok: false,
      error: 'ลิงก์ไม่ถูกต้อง ต้องเป็น Web App URL จาก Google Apps Script (ขึ้นต้นด้วย https://script.google.com/macros/s/...)',
    };
  }

  try {
    const url = new URL(scriptUrl.trim());
    url.searchParams.set('action', 'ping');
    if (passcode.trim()) {
      url.searchParams.set('key', passcode.trim());
    }
    const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
    if (!res.ok) {
      return { ok: false, error: `เชื่อมต่อไม่สำเร็จ (รหัส ${res.status})` };
    }
    const data = (await res.json()) as PingResult;
    return data;
  } catch {
    return {
      ok: false,
      error: 'ไม่สามารถติดต่อ Web App ได้ ตรวจสอบว่า Deploy ตั้งสิทธิ์เป็น "ทุกคน (Anyone)" และลิงก์ลงท้ายด้วย /exec',
    };
  }
}

export interface PushReportResult {
  ok: boolean;
  mode?: 'created' | 'updated';
  fileUrl?: string;
  spreadsheetUrl?: string;
  error?: string;
}

function blobToBase64Payload(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('แปลงไฟล์ภาพไม่สำเร็จ'));
    reader.readAsDataURL(blob);
  });
}

export async function pushReportToGoogle(
  config: CloudSyncConfig,
  report: ReportDraft,
  options?: { jpegBlob?: Blob | null; filename?: string },
): Promise<PushReportResult> {
  if (!isValidAppsScriptUrl(config.scriptUrl)) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL ที่ถูกต้อง' };
  }

  try {
    let jpegBase64 = '';
    if (options?.jpegBlob) {
      jpegBase64 = await blobToBase64Payload(options.jpegBlob);
    }

    const payload = {
      key: config.passcode.trim(),
      report,
      thaiDateLabel: formatThaiDateLong(report.dateIso),
      jpegBase64: jpegBase64 || undefined,
      filename: options?.filename || undefined,
    };

    // Use text/plain to send a simple CORS request (Apps Script does not reply to OPTIONS preflight)
    const res = await fetch(config.scriptUrl.trim(), {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return { ok: false, error: `ส่งข้อมูลไม่สำเร็จ (รหัส ${res.status})` };
    }

    const data = (await res.json()) as PushReportResult;
    return data;
  } catch {
    return {
      ok: false,
      error: 'ส่งข้อมูลไปยัง Google Sheet/Drive ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตหรือการตั้งค่าสิทธิ์ Web App',
    };
  }
}

export interface FetchReportsResult {
  ok: boolean;
  reports: ReportDraft[];
  spreadsheetUrl?: string;
  error?: string;
}

export async function fetchReportsFromGoogle(config: CloudSyncConfig): Promise<FetchReportsResult> {
  if (!isValidAppsScriptUrl(config.scriptUrl)) {
    return { ok: false, reports: [], error: 'ยังไม่ได้ตั้งค่า Web App URL ที่ถูกต้อง' };
  }

  try {
    const url = new URL(config.scriptUrl.trim());
    url.searchParams.set('action', 'list');
    if (config.passcode.trim()) {
      url.searchParams.set('key', config.passcode.trim());
    }
    const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
    if (!res.ok) {
      return { ok: false, reports: [], error: `ดึงข้อมูลไม่สำเร็จ (รหัส ${res.status})` };
    }
    const raw = (await res.json()) as {
      ok?: boolean;
      reports?: Partial<ReportDraft>[];
      spreadsheetUrl?: string;
      error?: string;
    };
    if (!raw.ok) {
      return { ok: false, reports: [], error: raw.error || 'ดึงข้อมูลไม่สำเร็จ' };
    }
    const reports = Array.isArray(raw.reports)
      ? raw.reports
          .map((item) => normalizeReport(item))
          .filter((item): item is ReportDraft => item !== null)
      : [];
    return {
      ok: true,
      reports,
      spreadsheetUrl: raw.spreadsheetUrl,
    };
  } catch {
    return {
      ok: false,
      reports: [],
      error: 'ไม่สามารถดึงประวัติจาก Google Sheet ได้ ตรวจสอบการตั้งค่า Web App URL',
    };
  }
}
