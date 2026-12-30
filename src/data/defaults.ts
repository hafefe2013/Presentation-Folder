import { ReportDraft, UnitFolderItem, createItemId, getTodayIso } from '../types/report';

export const DEFAULT_TITLE = 'เสนอแฟ้ม ผบ.ร.151 และ รอง ผบ.ร.151';
export const DEFAULT_COMMANDER_TITLE = '1. บ้าน ผบ.ร.151';
export const DEFAULT_DEPUTY_TITLE = '2. รอง ผบ.ร.151 บก.ควบคุม';
export const DEFAULT_FOOTER_NOTE = '*** นำเสนอ บ้านพัก ผบ.ร 151 และ รอง ผบ.ร.151 เรียบร้อยครับ ***';
export const APPROVED_FOOTER_NOTE = 'นำแจกจ่ายตามสายงานเรียบร้อยครับ';

export function createDefaultCommanderItems(zeroOut = false): UnitFolderItem[] {
  return [
    { id: 'cmd-1', name: 'ฝกพ.', count: zeroOut ? 0 : 1 },
    { id: 'cmd-2', name: 'ฝยก.', count: zeroOut ? 0 : 3 },
    { id: 'cmd-3', name: 'ฝกร.', count: zeroOut ? 0 : 1 },
    { id: 'cmd-4', name: 'ฝกง.', count: zeroOut ? 0 : 5 },
    { id: 'cmd-5', name: 'คณะทำงานฯ', count: zeroOut ? 0 : 1 },
  ];
}

export function createDefaultDeputyItems(zeroOut = false): UnitFolderItem[] {
  return [
    { id: 'dep-1', name: 'คณะทำงานฯ', count: zeroOut ? 0 : 1 },
    { id: 'dep-2', name: 'ฝกพ.', count: zeroOut ? 0 : 1 },
    { id: 'dep-3', name: 'ฝกบ.', count: zeroOut ? 0 : 1 },
  ];
}

export const QUICK_UNIT_PRESETS = [
  'ฝกพ.',
  'ฝยก.',
  'ฝกร.',
  'ฝกง.',
  'ฝกบ.',
  'ฝสส.',
  'ฝขว.',
  'คณะทำงานฯ',
  'ผค.',
  'บก.ควบคุม',
  'งป.',
  'ชพ.',
];

export function createReferenceSampleReport(): ReportDraft {
  return {
    id: 'sample-2026-12-29',
    dateIso: '2026-12-29',
    titleText: DEFAULT_TITLE,
    commanderSectionTitle: DEFAULT_COMMANDER_TITLE,
    deputySectionTitle: DEFAULT_DEPUTY_TITLE,
    commanderItems: createDefaultCommanderItems(false),
    deputyItems: createDefaultDeputyItems(false),
    footerNote: DEFAULT_FOOTER_NOTE,
    reporterName: '',
    handoverNote: 'ข้อมูลอ้างอิงตามตัวอย่างอินโฟกราฟิกประจำวันที่ 29 ธันวาคม 69',
    hideZeroItems: false,
    showReporterOnImage: false,
    updatedAt: '2026-12-29T09:00:00.000Z',
    isReferenceSample: true,
  };
}

export function createBlankReportForDate(dateIso = getTodayIso(), reporterName = ''): ReportDraft {
  return {
    id: createItemId(),
    dateIso,
    titleText: DEFAULT_TITLE,
    commanderSectionTitle: DEFAULT_COMMANDER_TITLE,
    deputySectionTitle: DEFAULT_DEPUTY_TITLE,
    commanderItems: createDefaultCommanderItems(true),
    deputyItems: createDefaultDeputyItems(true),
    footerNote: DEFAULT_FOOTER_NOTE,
    reporterName,
    handoverNote: '',
    hideZeroItems: false,
    showReporterOnImage: false,
    updatedAt: new Date().toISOString(),
  };
}

export function cloneReportForNewDate(source: ReportDraft, newDateIso: string, reporterName = ''): ReportDraft {
  return {
    ...source,
    id: createItemId(),
    dateIso: newDateIso,
    commanderItems: source.commanderItems.map((i) => ({ ...i, id: createItemId() })),
    deputyItems: source.deputyItems.map((i) => ({ ...i, id: createItemId() })),
    reporterName: reporterName || source.reporterName,
    handoverNote: '',
    updatedAt: new Date().toISOString(),
    isReferenceSample: false,
  };
}
