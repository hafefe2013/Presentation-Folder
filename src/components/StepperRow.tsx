import { Minus, Plus, Trash2 } from 'lucide-react';
import { UnitFolderItem } from '../types/report';

interface StepperRowProps {
  item: UnitFolderItem;
  accent: 'green' | 'blue';
  editMode: boolean;
  onChangeCount: (count: number) => void;
  onChangeName: (name: string) => void;
  onDelete: () => void;
}

export function StepperRow({
  item,
  accent,
  editMode,
  onChangeCount,
  onChangeName,
  onDelete,
}: StepperRowProps) {
  const accentBtn =
    accent === 'green'
      ? 'bg-[#2B8A16] hover:bg-[#237012] active:bg-[#1C5C0E] text-white'
      : 'bg-[#0B62C4] hover:bg-[#0952A6] active:bg-[#074287] text-white';

  const countHighlight =
    item.count > 0
      ? accent === 'green'
        ? 'text-[#1F7A04] bg-[#EDF9E5] border-[#B6E299]'
        : 'text-[#0950A8] bg-[#E8F3FF] border-[#99C7F8]'
      : 'text-slate-400 bg-slate-50 border-slate-200';

  return (
    <div className="flex items-center justify-between gap-3 py-2.5 border-b border-slate-100 last:border-b-0">
      <div className="flex-1 min-w-0">
        {editMode ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={item.name}
              onChange={(e) => onChangeName(e.target.value)}
              maxLength={40}
              aria-label="ชื่อฝ่ายหรือหน่วย"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-base font-medium focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 focus:border-[#0B62C4]"
            />
            <button
              type="button"
              onClick={onDelete}
              aria-label={`ลบรายการ ${item.name}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 active:bg-rose-100 transition-colors shrink-0"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <span className="block text-base font-semibold text-slate-800 truncate">{item.name}</span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onChangeCount(Math.max(0, item.count - 1))}
          disabled={item.count <= 0}
          aria-label={`ลดจำนวนแฟ้ม ${item.name}`}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-35 disabled:pointer-events-none transition-all"
        >
          <Minus className="w-5 h-5" />
        </button>

        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          value={item.count}
          aria-label={`จำนวนแฟ้ม ${item.name}`}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const parsed = parseInt(e.target.value, 10);
            onChangeCount(Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(999, parsed)));
          }}
          className={`w-16 min-h-[44px] text-center rounded-xl border text-lg font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0B62C4]/30 transition-colors ${countHighlight}`}
        />

        <button
          type="button"
          onClick={() => onChangeCount(Math.min(999, item.count + 1))}
          aria-label={`เพิ่มจำนวนแฟ้ม ${item.name}`}
          className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl active:scale-[0.97] transition-all ${accentBtn}`}
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
