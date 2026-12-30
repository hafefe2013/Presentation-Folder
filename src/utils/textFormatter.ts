import { ReportDraft, formatThaiDateLong, getGrandTotal, getSectionTotal } from '../types/report';

export function formatLineReportMessage(report: ReportDraft): string {
  const cmdItems = report.hideZeroItems
    ? report.commanderItems.filter((i) => i.count > 0)
    : report.commanderItems;
  const depItems = report.hideZeroItems
    ? report.deputyItems.filter((i) => i.count > 0)
    : report.deputyItems;

  const cmdTotal = getSectionTotal(report.commanderItems);
  const depTotal = getSectionTotal(report.deputyItems);
  const grandTotal = getGrandTotal(report);

  const lines: string[] = [
    report.titleText,
    `ประจำวันที่ ${formatThaiDateLong(report.dateIso)}`,
    '',
    report.commanderSectionTitle,
    ...cmdItems.map((item) => `• ${item.name} จำนวน ${item.count} แฟ้ม`),
    `รวมทั้งสิ้น ${cmdTotal} แฟ้ม`,
    '',
    report.deputySectionTitle,
    ...depItems.map((item) => `• ${item.name} จำนวน ${item.count} แฟ้ม`),
    `รวมทั้งสิ้น ${depTotal} แฟ้ม`,
    '',
    `${report.isCommanderApproved ? 'อนุมัติ ' : ''}รวมทั้งหมด ${grandTotal} แฟ้ม`,
  ];

  if (report.footerNote.trim()) {
    lines.push(report.footerNote.trim());
  }

  if (report.reporterName.trim()) {
    lines.push(`ผู้รายงาน: ${report.reporterName.trim()}`);
  }

  return lines.join('\n');
}

export function formatHandoverMessage(
  report: ReportDraft,
  handoverUrl?: string,
  options?: { isLiveSync?: boolean },
): string {
  const grandLabel = report.isCommanderApproved ? 'อนุมัติ รวมทั้งหมด' : 'รวมทั้งหมด';
  const lines: string[] = [
    `ส่งต่อเวรเสนอแฟ้ม ร.151 (${formatThaiDateLong(report.dateIso)})`,
    `• บ้าน ผบ.ร.151: ${getSectionTotal(report.commanderItems)} แฟ้ม`,
    `• รอง ผบ.ร.151 บก.ควบคุม: ${getSectionTotal(report.deputyItems)} แฟ้ม`,
    `• ${grandLabel}: ${getGrandTotal(report)} แฟ้ม`,
  ];

  if (report.reporterName.trim()) {
    lines.push(`ผู้ส่งต่อ/เวร: ${report.reporterName.trim()}`);
  }

  if (report.handoverNote.trim()) {
    lines.push(`หมายเหตุส่งต่อเวร: ${report.handoverNote.trim()}`);
  }

  if (handoverUrl) {
    lines.push(
      '',
      options?.isLiveSync
        ? 'กดลิงก์นี้เพื่อเปิดและรับอัปเดตล่าสุดอัตโนมัติ (เชื่อม Google Sheet):'
        : 'กดลิงก์นี้เพื่อดึงข้อมูลไปกรอกต่อในมือถือ:',
      handoverUrl,
    );
  }

  return lines.join('\n');
}
