import { useEffect, useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { ReportDraft, formatFileDateSlug } from '../types/report';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  canvasToJpegBlob,
  renderReportToCanvas,
} from '../utils/infographicCanvas';
import { formatLineReportMessage } from '../utils/textFormatter';
import { triggerFileDownload } from '../utils/storage';

interface InfographicPreviewProps {
  draft: ReportDraft;
  onChangeDraft: (next: ReportDraft) => void;
  onNotify: (message: string) => void;
}

export function InfographicPreview({
  draft,
  onChangeDraft,
  onNotify,
}: InfographicPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [canvasDims, setCanvasDims] = useState({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
  const [isRendering, setIsRendering] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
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
        <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
          <span className="text-xs sm:text-sm font-medium text-slate-700">
            ซ่อนฝ่ายที่เป็น 0 แฟ้ม (ช่วยให้ภาพกระชับขึ้น)
          </span>
          <span className="relative inline-flex items-center shrink-0">
            <input
              type="checkbox"
              role="switch"
              aria-checked={draft.hideZeroItems}
              checked={draft.hideZeroItems}
              onChange={(e) => onChangeDraft({ ...draft, hideZeroItems: e.target.checked })}
              className="sr-only peer"
            />
            <span className="w-11 h-6 rounded-full bg-slate-300 transition-colors duration-200 peer-checked:bg-[#0B62C4] peer-focus-visible:ring-2 peer-focus-visible:ring-[#0B62C4]/40 peer-focus-visible:ring-offset-2" />
            <span className="pointer-events-none absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 peer-checked:translate-x-5" />
          </span>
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

          {supportsFileShare && (
            <button
              type="button"
              disabled={isExporting}
              onClick={handleShareImage}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#2B8A16] hover:bg-[#237012] active:scale-[0.98] text-white text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
            >
              <Share2 className="w-4 h-4" />
              แชร์เข้ากลุ่มไลน์
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
