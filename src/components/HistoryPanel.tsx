import React from 'react';
import { History, Undo2, Redo2 } from 'lucide-react';

export interface HistoryEntryItem {
  id: string;
  label: string;
  timestamp: number;
}

interface HistoryPanelProps {
  past: HistoryEntryItem[];
  future: HistoryEntryItem[];
  currentLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onJumpToPast: (index: number) => void;
  onJumpToFuture: (index: number) => void;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  past,
  future,
  currentLabel = 'Current State',
  onUndo,
  onRedo,
  onJumpToPast,
  onJumpToFuture,
}) => {
  const total = past.length + future.length;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#1E1E1E] text-zinc-200 select-none">
      <div className="h-[26px] shrink-0 px-2 bg-[#252526] border-b border-white/10 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
          <History className="w-3 h-3 text-[#E5A93C]" />
          History ({past.length}/100)
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className="p-0.5 rounded hover:bg-white/10 disabled:opacity-30"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={onRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="p-0.5 rounded hover:bg-white/10 disabled:opacity-30"
          >
            <Redo2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/[0.04]">
        {total === 0 ? (
          <div className="p-3 text-[11px] text-zinc-500 text-center">
            No history states yet.
          </div>
        ) : (
          <>
            {past.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onJumpToPast(idx)}
                className="w-full px-2.5 py-1 text-left text-[11px] hover:bg-[#2D2D30] flex items-center justify-between gap-2 text-zinc-300"
              >
                <span className="truncate">{entry.label}</span>
                <span className="text-[9.5px] font-mono-tabular text-zinc-500 shrink-0">
                  #{idx + 1}
                </span>
              </button>
            ))}

            <div className="px-2.5 py-1 bg-[#2D2D30] border-l-2 border-[#E5A93C] text-[11px] font-medium text-white flex items-center justify-between gap-2">
              <span className="truncate">{currentLabel}</span>
              <span className="text-[9.5px] text-[#E5A93C] shrink-0">Active</span>
            </div>

            {future.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onJumpToFuture(idx)}
                className="w-full px-2.5 py-1 text-left text-[11px] hover:bg-[#2D2D30] flex items-center justify-between gap-2 text-zinc-500 italic"
              >
                <span className="truncate">{entry.label}</span>
                <span className="text-[9.5px] font-mono-tabular shrink-0">Redo</span>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
