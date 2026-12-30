import { useEffect, useRef, useState } from 'react';
import { Check, CloudUpload, Copy, Download, ExternalLink, Link2, Save, Share2 } from 'lucide-react';
import { ReportDraft, formatFileDateSlug } from '../types/report';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  canvasToJpegBlob,
  renderReportToCanvas,
} from '../utils/infographicCanvas';
import { formatHandoverMessage, formatLineReportMessage } from '../utils/textFormatter';
import { encodeHandoverToken, triggerFileDownload } from '../utils/storage';
import { CloudSyncConfig, pushReportToGoogle } from '../utils/cloudSync';

interface InfographicPreviewProps {
  draft: ReportDraft;
  hasExistingForDate: boolean;
  syncConfig: CloudSyncConfig;
  onOpenSyncModal: () => void;
  onUpdateSpreadsheetUrl: (url: string) => void;
  onChangeDraft: (next: ReportDraft) => void;
  onSaveReport: () => void;
  onNotify: (message: string) => void;
}

export function InfographicPreview({
  draft,
  hasExistingForDate,
  syncConfig,
  onOpenSyncModal,
  onUpdateSpreadsheetUrl,
  onChangeDraft,
  onSaveReport,
  onNotify,
}: InfographicPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [canvasDims, setCanvasDims] = useState({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
  const [isRendering, setIsRendering] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isUploadingCloud, setIsUploadingCloud] = useState(false);
  const [lastDriveUrl, setLastDriveUrl] = useState('');
  const [copiedLine, setCopiedLine] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [supportsFileShare, setSupportsFileShare] = useState(false);

  useEffect(() => {
    try {
      const testFile = new File([new Uint8Array([0])], 'test.jpg', { type: 'image/jpeg' });
      setSupportsFileShare(
        typeof navigator !== 'undefined' &&
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [testFile] }),
      );
    } catch {
      setSupportsFileShare(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setIsRendering(true);
      const dims = await renderReportToCanvas(canvas, draft);
      if (!cancelled) {
        setCanvasDims(dims);
        try {
          setPreviewDataUrl(canvas.toDataURL('image/jpeg', 0.92));
        } catch {
          setPreviewDataUrl('');
        }
        setIsRendering(false);
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft]);

  const getFilename = () => `รายงานเสนอแฟ้ม_ร151_${formatFileDateSlug(draft.dateIso)}.jpg`;

  const ensureFreshCanvasBlob = async (): Promise<Blob | null> => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    await renderReportToCanvas(canvas, draft);
    return canvasToJpegBlob(canvas, 0.94);
  };

  const handleDownloadJpg = async () => {
    setIsExporting(true);
    try {
      const blob = await ensureFreshCanvasBlob();
      if (!blob) {
        onNotify('ไม่สามารถสร้างไฟล์ภาพได้ กรุณาลองใหม่อีกครั้ง');
        return;
      }
      triggerFileDownload(blob, getFilename());
      onNotify(`ดาวน์โหลด ${getFilename()} เรียบร้อย`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareImage = async () => {
    setIsExporting(true);
    try {
      const blob = await ensureFreshCanvasBlob();
      if (!blob) {
        onNotify('ไม่สามารถสร้างไฟล์ภาพเพื่อแชร์ได้');
        return;
      }
      const file = new File([blob], getFilename(), { type: 'image/jpeg' });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: draft.titleText,
          text: formatLineReportMessage(draft),
          files: [file],
        });
        onNotify('ส่งออกภาพเรียบร้อย');
      } else {
        triggerFileDownload(blob, getFilename());
        onNotify('อุปกรณ์นี้ไม่รองรับการแชร์ตรง ระบบดาวน์โหลดไฟล์ JPG ให้แล้ว');
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        onNotify('ยกเลิกหรือแชร์ไม่สำเร็จ สามารถกดดาวน์โหลด JPG หรือแตะค้างที่รูปได้ครับ');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLineText = async () => {
    const text = formatLineReportMessage(draft);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLine(true);
      onNotify('คัดลอกข้อความสำหรับวางในกลุ่มไลน์แล้ว');
      window.setTimeout(() => setCopiedLine(false), 2000);
    } catch {
      onNotify('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกข้อความด้วยตนเอง');
    }
  };

  const handleCopyHandoverLink = async () => {
    const token = encodeHandoverToken(draft);
    const url = `${window.location.origin}${window.location.pathname}#report=${token}`;
    const msg = formatHandoverMessage(draft, url);
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedLink(true);
      onNotify('คัดลอกข้อความพร้อมลิงก์ส่งต่อเวรแล้ว นำไปวางในไลน์ได้เลย');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('ไม่สามารถคัดลอกลิงก์ได้');
    }
  };

  const handleUploadToGoogle = async () => {
    if (!syncConfig.scriptUrl) {
      onOpenSyncModal();
      return;
    }
    setIsUploadingCloud(true);
    setLastDriveUrl('');
    try {
      const blob = await ensureFreshCanvasBlob();
      if (!blob) {
        onNotify('ไม่สามารถสร้างภาพ JPG ได้');
        return;
      }
      const res = await pushReportToGoogle(syncConfig, draft, {
        jpegBlob: blob,
        filename: getFilename(),
      });
      if (!res.ok) {
        onNotify(res.error || 'อัปโหลดขึ้น Google Drive/Sheet ไม่สำเร็จ');
        return;
      }
      if (res.spreadsheetUrl && res.spreadsheetUrl !== syncConfig.spreadsheetUrl) {
        onUpdateSpreadsheetUrl(res.spreadsheetUrl);
      }
      if (res.fileUrl) {
        setLastDriveUrl(res.fileUrl);
      }
      onNotify('บันทึกข้อมูลลง Google Sheet และอัปโหลดภาพ JPG เข้า Drive เรียบร้อย');
    } finally {
      setIsUploadingCloud(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              ตัวอย่างอินโฟกราฟิก (JPG)
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              ขนาด {canvasDims.width} × {canvasDims.height} px · แตะค้างที่รูปบนมือถือเพื่อบันทึกได้ทันที
            </p>
          </div>
          {isRendering && (
            <span className="text-xs font-medium text-[#0B62C4] whitespace-nowrap">
              กำลังอัปเดต...
            </span>
          )}
        </div>

        {/* Hidden master canvas for crisp JPEG rendering */}
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="hidden"
          aria-hidden="true"
        />

        {/* Visible <img> preview with natural dynamic aspect ratio */}
        <div className="relative w-full rounded-xl overflow-hidden bg-sky-100 border border-slate-200">
          {previewDataUrl ? (
            <img
              src={previewDataUrl}
              alt={`อินโฟกราฟิก ${draft.titleText}`}
              referrerPolicy="no-referrer"
              className="w-full h-auto block select-none"
            />
          ) : (
            <div className="w-full aspect-[1080/1528] flex items-center justify-center text-sm text-sky-900/70">
              กำลังสร้างภาพตัวอย่าง...
            </div>
          )}
        </div>

        {/* Quick one-tap toggle to hide 0-count units for cleaner LINE graphics */}
        <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <span className="text-xs sm:text-sm font-medium text-slate-700">
            ซ่อนฝ่ายที่เป็น 0 แฟ้ม (ช่วยให้ภาพกระชับขึ้น)
          </span>
          <input
            type="checkbox"
            checked={draft.hideZeroItems}
            onChange={(e) => onChangeDraft({ ...draft, hideZeroItems: e.target.checked })}
            className="w-5 h-5 accent-[#0B62C4] rounded shrink-0"
          />
        </label>

        {/* Export actions */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleDownloadJpg}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all"
          >
            <Download className="w-4 h-4" />
            {isExporting ? 'กำลังเตรียมไฟล์ JPG...' : 'ดาวน์โหลดไฟล์ JPG'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            {supportsFileShare ? (
              <button
                type="button"
                disabled={isExporting}
                onClick={handleShareImage}
                className="min-h-[44px] px-3 rounded-xl bg-[#2B8A16] hover:bg-[#237012] active:scale-[0.98] text-white text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
              >
                <Share2 className="w-4 h-4" />
                แชร์เข้ากลุ่มไลน์
              </button>
            ) : (
              <button
                type="button"
                onClick={onSaveReport}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
              >
                <Save className="w-4 h-4" />
                {hasExistingForDate ? 'อัปเดตประวัติ' : 'บันทึกประวัติ'}
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyLineText}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-800 text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
            >
              {copiedLine ? (
                <Check className="w-4 h-4 text-[#2B8A16]" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500" />
              )}
              {copiedLine ? 'คัดลอกแล้ว' : 'คัดลอกข้อความ'}
            </button>
          </div>

          <button
            type="button"
            disabled={isUploadingCloud}
            onClick={handleUploadToGoogle}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#B6E299] bg-[#EDF9E5] hover:bg-[#E1F4D6] disabled:opacity-60 active:scale-[0.98] text-[#1D7305] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all"
          >
            <CloudUpload className="w-4 h-4 shrink-0" />
            {isUploadingCloud
              ? 'กำลังส่งข้อมูล & อัปโหลด JPG...'
              : syncConfig.scriptUrl
                ? 'บันทึกลง Sheet & อัปโหลด JPG ขึ้น Drive'
                : 'เชื่อม Google Sheet & Drive เพื่ออัปโหลด'}
          </button>

          {lastDriveUrl && (
            <a
              href={lastDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#0B62C4] hover:underline py-0.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              เปิดดูไฟล์ JPG ที่อัปโหลดใน Google Drive
            </a>
          )}

          <button
            type="button"
            onClick={handleCopyHandoverLink}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] text-slate-700 text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
          >
            {copiedLink ? (
              <Check className="w-4 h-4 text-[#2B8A16]" />
            ) : (
              <Link2 className="w-4 h-4 text-slate-500" />
            )}
            {copiedLink ? 'คัดลอกลิงก์ส่งต่อเวรแล้ว' : 'คัดลอกลิงก์ส่งต่อเวรให้เครื่องอื่น'}
          </button>
        </div>
      </div>
    </div>
  );
}
