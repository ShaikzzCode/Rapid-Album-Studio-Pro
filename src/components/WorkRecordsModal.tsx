import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileImage,
  Folder,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { WorkRecordEntry } from '../types/electron';
import {
  clearAllWorkRecords,
  exportWorkRecordsJson,
  getMonthKey,
  getMonthLabel,
  loadWorkRecords,
} from '../utils/workRecords';

interface WorkRecordsModalProps {
  open: boolean;
  onClose: () => void;
}

const ACTION_LABELS: Record<WorkRecordEntry['action'], string> = {
  save: 'Saved (Ctrl+S)',
  'save-as': 'Save As',
  'export-psd': 'Export PSD',
  'export-jpg': 'Export JPG',
};

export const WorkRecordsModal: React.FC<WorkRecordsModalProps> = ({ open, onClose }) => {
  const [records, setRecords] = useState<WorkRecordEntry[]>([]);
  const [filePath, setFilePath] = useState('rapid_records_YYYY-MM.json');
  const [recordFiles, setRecordFiles] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadWorkRecords();
      setRecords(res.records);
      setFilePath(res.filePath);
      setRecordFiles(res.files || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void refresh();
    }
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      if ((rec.sheetName || '').toLowerCase().includes(q)) return true;
      if ((rec.loadedFolderName || '').toLowerCase().includes(q)) return true;
      if ((rec.filePath || '').toLowerCase().includes(q)) return true;
      if ((rec.date || '').toLowerCase().includes(q)) return true;
      if ((rec.monthLabel || '').toLowerCase().includes(q)) return true;
      if ((rec.recordFile || '').toLowerCase().includes(q)) return true;
      return (rec.usedImages || []).some((img) => img.toLowerCase().includes(q));
    });
  }, [query, records]);

  if (!open) return null;

  const handleClear = async () => {
    if (records.length === 0) return;
    await clearAllWorkRecords();
    setRecords([]);
    setRecordFiles([]);
  };

  const qLower = query.trim().toLowerCase();

  return (
    <div
      className="fixed inset-0 z-[92000] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[920px] max-h-[85vh] bg-[#18181B] border border-white/15 rounded-lg shadow-2xl flex flex-col overflow-hidden text-zinc-100"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#141417] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 text-[#E5A93C] shrink-0" />
            <h2 className="text-sm font-semibold text-white truncate">Search Work Records</h2>
            <span className="text-[10.5px] font-mono-tabular text-zinc-400 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 shrink-0">
              {filtered.length} / {records.length}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportWorkRecordsJson(records)}
              disabled={records.length === 0}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/14 border border-white/12 rounded text-zinc-100 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3 h-3 text-[#E5A93C]" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={records.length === 0}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/25 rounded text-rose-300 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear Log
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="p-3 bg-[#16161a] border-b border-white/8 space-y-1.5 shrink-0">
          <div className="relative">
            <Search className="pointer-events-none w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search image filename (e.g. 4021 or IMG_4021.jpg), sheet name, or folder…"
              className="w-full h-9 pl-9 pr-8 bg-[#111114] border border-white/15 rounded text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#E5A93C]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-tabular text-zinc-500">
            <span className="truncate">
              Folder: {filePath}
            </span>
            <span className="shrink-0 text-zinc-400">
              {recordFiles.length > 0
                ? `Scanning ${recordFiles.length} monthly file${recordFiles.length === 1 ? '' : 's'} (${recordFiles.slice(0, 3).join(', ')}${recordFiles.length > 3 ? ', …' : ''})`
                : 'Partitioned by month: rapid_records_YYYY-MM.json'}
            </span>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-xs text-zinc-400">Loading work records…</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              {records.length === 0
                ? 'No saved or exported sheet records yet. Save or export a PSD to automatically log it.'
                : `No records match "${query}".`}
            </div>
          ) : (
            filtered.map((rec) => (
              <div
                key={rec.id}
                className="rounded-md bg-[#141417] border border-white/10 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <FileImage className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
                      {rec.sheetName}
                    </span>
                    <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-white/8 text-zinc-300">
                      {ACTION_LABELS[rec.action] || rec.action}
                    </span>
                    <span
                      title={rec.recordFile || `rapid_records_${getMonthKey(rec.timestamp)}.json`}
                      className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-[#E5A93C]/12 border border-[#E5A93C]/30 text-[#E5A93C]"
                    >
                      {rec.monthLabel || getMonthLabel(getMonthKey(rec.timestamp))} ·{' '}
                      {rec.recordFile || `rapid_records_${getMonthKey(rec.timestamp)}.json`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[10.5px] font-mono-tabular text-zinc-400">
                    <span className="flex items-center gap-1">
                      <Folder className="w-3 h-3 text-zinc-500" />
                      {rec.loadedFolderName}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-zinc-500" />
                      {rec.date}, {rec.time}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/8">
                  <div className="text-[10px] text-zinc-500 mb-1.5 font-mono-tabular">
                    Used Images ({rec.usedImages.length})
                  </div>
                  {rec.usedImages.length === 0 ? (
                    <div className="text-[11px] text-zinc-500 italic">
                      No clipped or placed image filenames recorded for this sheet.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {rec.usedImages.map((img, i) => {
                        const isMatch = qLower && img.toLowerCase().includes(qLower);
                        return (
                          <span
                            key={`${rec.id}-${i}`}
                            className={`px-2 py-0.5 rounded text-[10.5px] font-mono-tabular border ${
                              isMatch
                                ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#E5A93C] font-semibold'
                                : 'bg-[#1f1f24] border-white/10 text-zinc-200'
                            }`}
                          >
                            {img}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
