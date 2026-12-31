import React, { useEffect, useState } from 'react';
import { ArrowUp, Folder, FolderOpen, X } from 'lucide-react';
import { apiListDirs } from '../utils/fileSystem';

interface FolderBrowserModalProps {
  open: boolean;
  title: string;
  mode: 'photos' | 'psds' | 'assets' | 'export';
  onClose: () => void;
  onSelectPath: (dirPath: string) => void;
}

export const FolderBrowserModal: React.FC<FolderBrowserModalProps> = ({
  open,
  title,
  mode,
  onClose,
  onSelectPath,
}) => {
  const [current, setCurrent] = useState('');
  const [parent, setParent] = useState<string | null>(null);
  const [dirs, setDirs] = useState<Array<{ name: string; path: string }>>([]);
  const [imageCount, setImageCount] = useState(0);
  const [psdCount, setPsdCount] = useState(0);
  const [pathInput, setPathInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadDir = async (dirPath?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiListDirs(dirPath);
      setCurrent(data.current);
      setPathInput(data.current);
      setParent(data.parent);
      setDirs(data.dirs);
      setImageCount(data.imageCount);
      setPsdCount(data.psdCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void loadDir();
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[980] flex items-center justify-center bg-black/70 backdrop-blur-[2px]">
      <div className="w-[540px] max-w-[94vw] max-h-[80vh] flex flex-col bg-[#1b1b1f] border border-white/15 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-[#E5A93C]" />
            <h3 className="text-sm font-semibold text-white">{title}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Direct path input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pathInput.trim()) void loadDir(pathInput.trim());
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-[#141417] border-b border-white/8"
        >
          <button
            type="button"
            disabled={!parent}
            onClick={() => parent && void loadDir(parent)}
            className="p-1.5 rounded bg-white/8 hover:bg-white/14 text-zinc-200 disabled:opacity-30"
            title="Parent folder"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <input
            type="text"
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            placeholder="Paste local folder path (e.g. D:\Wedding\Photos)"
            className="flex-1 px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0d0d0f] border border-white/15 rounded text-zinc-100 outline-none focus:border-[#E5A93C]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs bg-white/10 hover:bg-white/16 text-zinc-100 rounded"
          >
            Go
          </button>
        </form>

        {/* Subfolders list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5 min-h-[220px]">
          {loading ? (
            <div className="py-10 text-center text-xs text-zinc-500">Reading folder…</div>
          ) : error ? (
            <div className="py-8 px-4 text-center text-xs text-rose-400">{error}</div>
          ) : dirs.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">No subfolders here.</div>
          ) : (
            dirs.map((d) => (
              <button
                key={d.path}
                onDoubleClick={() => void loadDir(d.path)}
                onClick={() => void loadDir(d.path)}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-[#E5A93C]/18 rounded transition-colors"
              >
                <Folder className="w-4 h-4 text-[#E5A93C]/85 shrink-0" />
                <span className="truncate">{d.name}</span>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#141417] border-t border-white/10">
          <div className="text-[11px] font-mono-tabular text-zinc-400">
            {mode === 'export'
              ? 'Choose destination folder for exported .psd'
              : mode === 'psds'
              ? `${psdCount} .psd files found here`
              : `${imageCount} images found here`}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-zinc-300 hover:text-white rounded hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (current) onSelectPath(current);
                onClose();
              }}
              disabled={!current}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] rounded disabled:opacity-40"
            >
              Select This Folder
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
