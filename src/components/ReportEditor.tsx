import { useState } from 'react';
import {
  ArrowUp,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Undo2,
  User,
} from 'lucide-react';
import {
  ReportDraft,
  UnitFolderItem,
  createItemId,
  formatThaiDateLong,
  getGrandTotal,
  getSectionTotal,
  getTodayIso,
  shiftIsoDate,
} from '../types/report';
import {
  APPROVED_FOOTER_NOTE,
  DEFAULT_COMMANDER_TITLE,
  DEFAULT_DEPUTY_TITLE,
  DEFAULT_FOOTER_NOTE,
  DEFAULT_TITLE,
  QUICK_UNIT_PRESETS,
  createDefaultCommanderItems,
  createDefaultDeputyItems,
} from '../data/defaults';
import { StepperRow } from './StepperRow';

interface ReportEditorProps {
  draft: ReportDraft;
  recentReporters: string[];
  hasExistingForDate: boolean;
  latestSavedReport: ReportDraft | null;
  lastTransferCount: number | null;
  onChangeDraft: (next: ReportDraft) => void;
  onSaveReport: () => void;
  onClearCounts: () => void;
  onForwardDeputyToCommander: () => void;
  onUndoForward: () => void;
  onLoadLatestTemplate: () => void;
  onOpenPreviewMobile: () => void;
}

export function ReportEditor({
  draft,
  recentReporters,
  hasExistingForDate,
  latestSavedReport,
  lastTransferCount,
  onChangeDraft,
  onSaveReport,
  onClearCounts,
  onForwardDeputyToCommander,
  onUndoForward,
  onLoadLatestTemplate,
  onOpenPreviewMobile,
}: ReportEditorProps) {
  const [editCmdUnits, setEditCmdUnits] = useState(false);
  const [editDepUnits, setEditDepUnits] = useState(false);
  const [showAddCmd, setShowAddCmd] = useState(false);
  const [showAddDep, setShowAddDep] = useState(false);
  const [newCmdName, setNewCmdName] = useState('');
  const [newDepName, setNewDepName] = useState('');
  const [showAdvancedText, setShowAdvancedText] = useState(false);

  const cmdTotal = getSectionTotal(draft.commanderItems);
  const depTotal = getSectionTotal(draft.deputyItems);
  const grandTotal = getGrandTotal(draft);
  const todayIso = getTodayIso();
  const yesterdayIso = shiftIsoDate(todayIso, -1);
  const tomorrowIso = shiftIsoDate(todayIso, 1);

  const updateItems = (
    section: 'commanderItems' | 'deputyItems',
    updater: (items: UnitFolderItem[]) => UnitFolderItem[],
  ) => {
    onChangeDraft({
      ...draft,
      [section]: updater(draft[section]),
      updatedAt: new Date().toISOString(),
      isReferenceSample: false,
    });
  };

  const addUnit = (section: 'commanderItems' | 'deputyItems', rawName: string) => {
    const name = rawName.trim();
    if (!name) return;
    updateItems(section, (items) => [...items, { id: createItemId(), name: name.slice(0, 40), count: 1 }]);
    if (section === 'commanderItems') {
      setNewCmdName('');
      setShowAddCmd(false);
    } else {
      setNewDepName('');
      setShowAddDep(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Live Totals Summary Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-3 divide-x divide-slate-100 text-center">
          <div className="px-2">
            <div className="text-xs font-medium text-slate-500 whitespace-nowrap">บ้าน ผบ.ร.151</div>
            <div className="text-2xl font-display font-bold text-[#2B8A16] tabular-nums mt-0.5">
              {cmdTotal}
            </div>
          </div>
          <div className="px-2">
            <div className="text-xs font-medium text-slate-500 whitespace-nowrap">รอง ผบ.ร.151</div>
            <div className="text-2xl font-display font-bold text-[#0B62C4] tabular-nums mt-0.5">
              {depTotal}
            </div>
          </div>
          <div className="px-2">
            <div className="text-xs font-medium text-slate-500 whitespace-nowrap">
              {draft.isCommanderApproved ? 'อนุมัติ รวมทั้งหมด' : 'รวมทั้งหมด'}
            </div>
            <div className="text-2xl font-display font-bold text-[#C81E1E] tabular-nums mt-0.5">
              {grandTotal}
            </div>
          </div>
        </div>
      </div>

      {/* Date & Duty Reporter Card */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-display font-semibold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#0B62C4]" />
            วันที่รายงานและเวรประจำวัน
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
            {formatThaiDateLong(draft.dateIso)}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="date"
            value={draft.dateIso}
            aria-label="เลือกวันที่รายงาน"
            onChange={(e) => {
              if (!e.target.value) return;
              onChangeDraft({
                ...draft,
                dateIso: e.target.value,
                updatedAt: new Date().toISOString(),
                isReferenceSample: false,
              });
            }}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-base font-medium focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
          />

          <div className="grid grid-cols-3 gap-1.5 sm:w-auto">
            {[
              { label: 'เมื่อวาน', iso: yesterdayIso },
              { label: 'วันนี้', iso: todayIso },
              { label: 'พรุ่งนี้', iso: tomorrowIso },
            ].map((btn) => {
              const active = draft.dateIso === btn.iso;
              return (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() =>
                    onChangeDraft({
                      ...draft,
                      dateIso: btn.iso,
                      updatedAt: new Date().toISOString(),
                      isReferenceSample: false,
                    })
                  }
                  className={`min-h-[44px] px-3 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-slate-100">
          <label
            htmlFor="reporter-name"
            className="flex items-center gap-1.5 text-sm font-medium text-slate-700"
          >
            <User className="w-4 h-4 text-slate-400" />
            ผู้รายงาน / เวรประจำวัน (บันทึกไว้ในประวัติส่งต่อเวร)
          </label>
          <input
            id="reporter-name"
            type="text"
            value={draft.reporterName}
            maxLength={60}
            placeholder="เช่น ส.อ.สมชาย ใจดี (เวรวันที่ 29)"
            onChange={(e) =>
              onChangeDraft({
                ...draft,
                reporterName: e.target.value,
                updatedAt: new Date().toISOString(),
                isReferenceSample: false,
              })
            }
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-base placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
          />

          {recentReporters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs text-slate-500 mr-0.5">ชื่อที่ใช้ล่าสุด:</span>
              {recentReporters.slice(0, 5).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() =>
                    onChangeDraft({
                      ...draft,
                      reporterName: name,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 active:bg-slate-300 transition-colors whitespace-nowrap"
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quick utilities row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          {latestSavedReport && (
            <button
              type="button"
              onClick={onLoadLatestTemplate}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              ดึงยอดจากเวรล่าสุด
            </button>
          )}
          <button
            type="button"
            onClick={onClearCounts}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            ล้างตัวเลขเป็น 0
          </button>
        </div>
      </section>

      {/* Section 1: บ้าน ผบ.ร.151 */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="px-4 sm:px-5 py-3.5 bg-[#EDF9E5] border-b border-[#CBEAB8] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-display font-bold text-[#1D7305] truncate">
              {draft.commanderSectionTitle}
            </h2>
            <p className="text-xs text-[#2B8A16] tabular-nums">รวมทั้งสิ้น {cmdTotal} แฟ้ม</p>
          </div>
          <button
            type="button"
            onClick={() => setEditCmdUnits((prev) => !prev)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              editCmdUnits
                ? 'bg-[#2B8A16] text-white'
                : 'bg-white text-[#1D7305] border border-[#B6E299] hover:bg-[#E1F4D6]'
            }`}
          >
            {editCmdUnits ? 'เสร็จสิ้น' : 'แก้ไขรายชื่อฝ่าย'}
          </button>
        </div>

        <div className="px-4 sm:px-5 py-2">
          {draft.commanderItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">ยังไม่มีรายการฝ่าย กดปุ่มเพิ่มรายการด้านล่าง</p>
          ) : (
            draft.commanderItems.map((item) => (
              <StepperRow
                key={item.id}
                item={item}
                accent="green"
                editMode={editCmdUnits}
                onChangeCount={(count) =>
                  updateItems('commanderItems', (items) =>
                    items.map((x) => (x.id === item.id ? { ...x, count } : x)),
                  )
                }
                onChangeName={(name) =>
                  updateItems('commanderItems', (items) =>
                    items.map((x) => (x.id === item.id ? { ...x, name } : x)),
                  )
                }
                onDelete={() =>
                  updateItems('commanderItems', (items) => items.filter((x) => x.id !== item.id))
                }
              />
            ))
          )}

          {showAddCmd ? (
            <div className="py-3 border-t border-slate-100 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCmdName}
                  maxLength={40}
                  placeholder="ชื่อฝ่าย เช่น ฝสส. หรือ ฝขว."
                  onChange={(e) => setNewCmdName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addUnit('commanderItems', newCmdName);
                    }
                  }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-[#2B8A16]/30 focus:border-[#2B8A16]"
                />
                <button
                  type="button"
                  onClick={() => addUnit('commanderItems', newCmdName)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#2B8A16] text-white text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  เพิ่ม
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_UNIT_PRESETS.filter(
                  (preset) => !draft.commanderItems.some((i) => i.name === preset),
                )
                  .slice(0, 6)
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => addUnit('commanderItems', preset)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-[#EDF9E5] hover:text-[#1D7305] text-xs font-medium whitespace-nowrap"
                    >
                      + {preset}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <div className="py-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowAddCmd(true)}
                className="min-h-[40px] px-3 rounded-xl text-sm font-medium text-[#2B8A16] hover:bg-[#EDF9E5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                เพิ่มฝ่ายในส่วนนี้
              </button>
              {editCmdUnits && (
                <button
                  type="button"
                  onClick={() =>
                    updateItems('commanderItems', () => createDefaultCommanderItems(true))
                  }
                  className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-100 whitespace-nowrap transition-colors"
                >
                  คืนค่าฝ่ายมาตรฐาน
                </button>
              )}
            </div>
          )}
        </div>

        {/* Commander approval action -> updates total label and footer note text */}
        <div className="px-4 sm:px-5 py-3 bg-[#F6FCF2] border-t border-[#CBEAB8] space-y-2">
          {draft.isCommanderApproved || draft.footerNote.trim() === APPROVED_FOOTER_NOTE ? (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#1D7305] font-medium flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">อนุมัติแล้ว · {APPROVED_FOOTER_NOTE}</span>
              </p>
              <button
                type="button"
                onClick={() =>
                  onChangeDraft({
                    ...draft,
                    isCommanderApproved: false,
                    footerNote: DEFAULT_FOOTER_NOTE,
                    updatedAt: new Date().toISOString(),
                    isReferenceSample: false,
                  })
                }
                className="min-h-[36px] px-3 rounded-lg border border-[#B6E299] bg-white hover:bg-[#EDF9E5] text-[#1D7305] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5" />
                คืนข้อความเดิม
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                onChangeDraft({
                  ...draft,
                  isCommanderApproved: true,
                  footerNote: APPROVED_FOOTER_NOTE,
                  updatedAt: new Date().toISOString(),
                  isReferenceSample: false,
                })
              }
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#2B8A16] hover:bg-[#237012] active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>ผบ.ฯ อนุมัติ</span>
            </button>
          )}
        </div>
      </section>

      {/* Section 2: รอง ผบ.ร.151 บก.ควบคุม */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="px-4 sm:px-5 py-3.5 bg-[#E8F3FF] border-b border-[#B7D8FA] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-display font-bold text-[#084D9C] truncate">
              {draft.deputySectionTitle}
            </h2>
            <p className="text-xs text-[#0B62C4] tabular-nums">รวมทั้งสิ้น {depTotal} แฟ้ม</p>
          </div>
          <button
            type="button"
            onClick={() => setEditDepUnits((prev) => !prev)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              editDepUnits
                ? 'bg-[#0B62C4] text-white'
                : 'bg-white text-[#084D9C] border border-[#99C7F8] hover:bg-[#DCEEFF]'
            }`}
          >
            {editDepUnits ? 'เสร็จสิ้น' : 'แก้ไขรายชื่อฝ่าย'}
          </button>
        </div>

        <div className="px-4 sm:px-5 py-2">
          {draft.deputyItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">ยังไม่มีรายการฝ่าย กดปุ่มเพิ่มรายการด้านล่าง</p>
          ) : (
            draft.deputyItems.map((item) => (
              <StepperRow
                key={item.id}
                item={item}
                accent="blue"
                editMode={editDepUnits}
                onChangeCount={(count) =>
                  updateItems('deputyItems', (items) =>
                    items.map((x) => (x.id === item.id ? { ...x, count } : x)),
                  )
                }
                onChangeName={(name) =>
                  updateItems('deputyItems', (items) =>
                    items.map((x) => (x.id === item.id ? { ...x, name } : x)),
                  )
                }
                onDelete={() =>
                  updateItems('deputyItems', (items) => items.filter((x) => x.id !== item.id))
                }
              />
            ))
          )}

          {showAddDep ? (
            <div className="py-3 border-t border-slate-100 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newDepName}
                  maxLength={40}
                  placeholder="ชื่อฝ่าย เช่น ฝยก. หรือ ฝกร."
                  onChange={(e) => setNewDepName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addUnit('deputyItems', newDepName);
                    }
                  }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
                />
                <button
                  type="button"
                  onClick={() => addUnit('deputyItems', newDepName)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0B62C4] text-white text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  เพิ่ม
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_UNIT_PRESETS.filter(
                  (preset) => !draft.deputyItems.some((i) => i.name === preset),
                )
                  .slice(0, 6)
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => addUnit('deputyItems', preset)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-[#E8F3FF] hover:text-[#084D9C] text-xs font-medium whitespace-nowrap"
                    >
                      + {preset}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <div className="py-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowAddDep(true)}
                className="min-h-[40px] px-3 rounded-xl text-sm font-medium text-[#0B62C4] hover:bg-[#E8F3FF] flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                เพิ่มฝ่ายในส่วนนี้
              </button>
              {editDepUnits && (
                <button
                  type="button"
                  onClick={() =>
                    updateItems('deputyItems', () => createDefaultDeputyItems(true))
                  }
                  className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-100 whitespace-nowrap transition-colors"
                >
                  คืนค่าฝ่ายมาตรฐาน
                </button>
              )}
            </div>
          )}
        </div>

        {/* Forward signed deputy folders up to Commander section */}
        {(depTotal > 0 || lastTransferCount !== null) && (
          <div className="px-4 sm:px-5 py-3 bg-[#F5FAFF] border-t border-[#CBE2FA] space-y-2">
            {depTotal > 0 ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  รอง ผบ.ร.151 เซ็นเรียบร้อยแล้ว? กดเพื่อนำยอด{' '}
                  <strong className="text-[#084D9C] tabular-nums">{depTotal} แฟ้ม</strong>{' '}
                  ไปรวมกับส่วน บ้าน ผบ.ร.151 และตั้งยอดส่วนนี้เป็น 0 อัตโนมัติ
                </p>
                <button
                  type="button"
                  onClick={onForwardDeputyToCommander}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all"
                >
                  <ArrowUp className="w-4 h-4 shrink-0" />
                  <span>รองฯ เซ็นแล้ว · โอนยอดไปรวม ผบ.ร.151</span>
                </button>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#084D9C] font-medium">
                  โอนยอด {lastTransferCount} แฟ้มไปรวมที่ บ้าน ผบ.ร.151 แล้ว
                </p>
                <button
                  type="button"
                  onClick={onUndoForward}
                  className="min-h-[36px] px-3 rounded-lg border border-[#99C7F8] bg-white hover:bg-[#E8F3FF] text-[#084D9C] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  ย้อนกลับ
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Handover Memo (Not shown in JPG) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="handover-note" className="text-sm font-display font-semibold text-slate-900">
            บันทึกส่งต่อเวรวันถัดไป
          </label>
          <span className="text-xs text-slate-400 whitespace-nowrap">ไม่แสดงในภาพ JPG</span>
        </div>
        <textarea
          id="handover-note"
          rows={3}
          maxLength={500}
          value={draft.handoverNote}
          placeholder="เช่น แฟ้ม ฝกง. 1 แฟ้มรอส่งกลับพรุ่งนี้ หรือ แจ้งเวรผลัดหน้าตรวจสอบแฟ้มด่วน..."
          onChange={(e) =>
            onChangeDraft({
              ...draft,
              handoverNote: e.target.value,
              updatedAt: new Date().toISOString(),
              isReferenceSample: false,
            })
          }
          className="w-full p-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm leading-relaxed placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4] resize-none"
        />
      </section>

      {/* Collapsible Advanced Infographic Settings */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <button
          type="button"
          onClick={() => setShowAdvancedText((prev) => !prev)}
          className="w-full min-h-[52px] px-4 sm:px-5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <Settings2 className="w-4 h-4 text-slate-500" />
            ตั้งค่าข้อความบนอินโฟกราฟิก
          </span>
          {showAdvancedText ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showAdvancedText && (
          <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-slate-100 space-y-3.5">
            <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
              <span className="text-sm text-slate-700">ซ่อนฝ่ายที่มีจำนวน 0 แฟ้มในภาพ JPG</span>
              <input
                type="checkbox"
                checked={draft.hideZeroItems}
                onChange={(e) =>
                  onChangeDraft({ ...draft, hideZeroItems: e.target.checked })
                }
                className="w-5 h-5 accent-[#0B62C4] rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
              <span className="text-sm text-slate-700">แสดงชื่อผู้รายงานบรรทัดล่างสุดของภาพ</span>
              <input
                type="checkbox"
                checked={draft.showReporterOnImage}
                onChange={(e) =>
                  onChangeDraft({ ...draft, showReporterOnImage: e.target.checked })
                }
                className="w-5 h-5 accent-[#0B62C4] rounded"
              />
            </label>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">หัวข้อหลัก</label>
                <input
                  type="text"
                  value={draft.titleText}
                  maxLength={80}
                  onChange={(e) => onChangeDraft({ ...draft, titleText: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">หัวข้อส่วนที่ 1</label>
                  <input
                    type="text"
                    value={draft.commanderSectionTitle}
                    maxLength={60}
                    onChange={(e) =>
                      onChangeDraft({ ...draft, commanderSectionTitle: e.target.value })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">หัวข้อส่วนที่ 2</label>
                  <input
                    type="text"
                    value={draft.deputySectionTitle}
                    maxLength={60}
                    onChange={(e) =>
                      onChangeDraft({ ...draft, deputySectionTitle: e.target.value })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">ข้อความท้ายภาพ</label>
                <input
                  type="text"
                  value={draft.footerNote}
                  maxLength={120}
                  onChange={(e) => onChangeDraft({ ...draft, footerNote: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeDraft({
                    ...draft,
                    titleText: DEFAULT_TITLE,
                    commanderSectionTitle: DEFAULT_COMMANDER_TITLE,
                    deputySectionTitle: DEFAULT_DEPUTY_TITLE,
                    footerNote: DEFAULT_FOOTER_NOTE,
                  })
                }
                className="text-xs font-medium text-[#0B62C4] hover:underline"
              >
                คืนค่าข้อความตามต้นฉบับ
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Primary Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={onSaveReport}
          className="min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all"
        >
          <Save className="w-4 h-4" />
          {hasExistingForDate ? 'อัปเดตประวัติวันนี้' : 'บันทึกประวัติวันนี้'}
        </button>

        <button
          type="button"
          onClick={onOpenPreviewMobile}
          className="lg:hidden min-h-[48px] px-4 rounded-xl bg-[#0B62C4] hover:bg-[#0952A6] active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all"
        >
          <Eye className="w-4 h-4" />
          ดูภาพ JPG และส่งออก
        </button>
      </div>
    </div>
  );
}
