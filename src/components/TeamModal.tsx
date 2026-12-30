import { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  LogIn,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';

interface TeamModalProps {
  open: boolean;
  user: User | null;
  isAdmin: boolean;
  isSigningIn: boolean;
  syncError: string | null;
  lastSyncedAt: string | null;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onNotify: (message: string) => void;
}

export function TeamModal({
  open,
  user,
  isAdmin,
  isSigningIn,
  syncError,
  lastSyncedAt,
  onClose,
  onSignIn,
  onSignOut,
  onNotify,
}: TeamModalProps) {
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const handleCopyAppLink = async () => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(baseUrl);
      setCopiedLink(true);
      onNotify('คัดลอกลิงก์แอปสำหรับส่งให้เพื่อนเข้าเวรแล้ว');
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onNotify('ไม่สามารถคัดลอกลิงก์อัตโนมัติได้');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="สถานะการซิงก์ข้อมูล Firebase Firestore"
    >
      <div className="bg-white w-full sm:max-w-md max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-display font-bold text-slate-900 flex items-center gap-2">
              <Cloud className="w-5 h-5 text-[#0B62C4] shrink-0" />
              ซิงก์สด Firebase Firestore
            </h2>
            <p className="text-xs text-slate-500">
              เปิดใช้งานได้ทันทีโดยไม่ต้องลงชื่อเข้าใช้ Google
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 overflow-y-auto flex-1 space-y-4">
          <div
            className={`rounded-2xl border p-4 space-y-1.5 ${
              syncError
                ? 'border-rose-200 bg-rose-50'
                : 'border-[#B6E299] bg-[#EDF9E5]'
            }`}
          >
            <div
              className={`text-sm font-bold flex items-center gap-2 ${
                syncError ? 'text-rose-800' : 'text-[#1D7305]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {syncError ? 'พบปัญหาการเชื่อมต่อคลาวด์' : 'กำลังซิงก์ข้อมูลอัตโนมัติทุกเครื่อง'}
            </div>
            <p className={`text-xs leading-relaxed ${syncError ? 'text-rose-700' : 'text-[#1D7305]/90'}`}>
              {syncError
                ? syncError
                : 'ทุกการแก้ไขจะบันทึกลง Firebase Firestore และอัปเดตไปทุกเครื่องที่เปิดลิงก์นี้อยู่แบบเรียลไทม์'}
            </p>
            {lastSyncedAt && !syncError && (
              <p className="text-[11px] text-[#1D7305]/80 pt-1">
                อัปเดตล่าสุดกับคลาวด์: {lastSyncedAt}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopyAppLink}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedLink ? 'คัดลอกลิงก์แอปแล้ว' : 'คัดลอกลิงก์เปิดแอปสำหรับทีม'}
          </button>

          {/* Optional Admin Sign-in strictly for permanent history deletion */}
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-slate-500" />
              ผู้ดูแลระบบ (ไม่บังคับ)
            </p>
            {user ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {user.displayName || user.email}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isAdmin ? 'สิทธิ์ผู้ดูแลระบบ (ลบประวัติถาวรได้)' : 'ไม่ใช่บัญชีผู้ดูแลระบบ'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[34px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  ออก
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-500 leading-relaxed">
                  ผู้ใช้ทั่วไปไม่ต้องเข้าสู่ระบบ เฉพาะผู้ดูแลระบบเท่านั้นที่ต้องเข้าสู่ระบบด้วย Google เมื่อต้องการลบประวัติย้อนหลังออกจากฐานข้อมูลอย่างถาวร
                </p>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={onSignIn}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {isSigningIn ? 'กำลังเปิดหน้าต่าง...' : 'เข้าสู่ระบบผู้ดูแลระบบ (Google)'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-white flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
          >
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
}
