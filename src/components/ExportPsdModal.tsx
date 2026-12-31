import React, { useEffect, useState } from 'react';
import { FileDown, FolderOpen, X } from 'lucide-react';
import { apiPickFolder } from '../utils/fileSystem';

interface ExportPsdModalProps {
  open: boolean;
  defaultName: string;
  initialDir: string;
  specLabel: string;
  isExporting: boolean;
  onClose: () => void;
  onBrowseFolder: () => void;
  onConfirmExport: (dir: string, cleanFilename: string) => void;
}

export const ExportPsdModal: React.FC<ExportPsdModalProps> = ({
  open,
  defaultName,
  initialDir,
  specLabel,
  isExporting,
  onClose,
  onBrowseFolder,
  onConfirmExport,
}) => {
  const [dir, setDir] = useState(initialDir);
  const [name, setName] = useState(defaultName);

  useEffect(() => {
    if (open) {
      setDir(initialDir);
      setName(defaultName.replace(/(\.psd)+$/i, ''));
    }
  }, [open, initialDir, defaultName]);

  if (!open) return null;

  const cleanBase = name.replace(/(\.psd)+$/i, '').replace(/[<>:"/\\|?*]/g, '_').trim() || 'spread';
  const finalFilename = `${cleanBase}.psd`;

  const handlePickNative = async () => {
    try {
      const picked = await apiPickFolder('Choose PSD Export Folder');
      if (picked.native) {
        if (picked.path) setDir(picked.path);
        return;
      }
    } catch {
      // fallback to built-in folder modal
    }
    onBrowseFolder();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmExport(dir.trim(), cleanBase);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px]">
      <form
        onSubmit={handleSubmit}
        className="w-[460px] max-w-[94vw] bg-[#1e1e23] border border-white/15 rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <FileDown className="w-4 h-4 text-[#E5A93C]" />
            Export Layered .PSD
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <span className="text-[11px] text-zinc-400 block">Export Folder Path (saved for next time)</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={dir}
                onChange={(e) => setDir(e.target.value)}
                placeholder="Choose folder path or leave blank to download..."
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-tabular bg-[#121215] border border-white/15 rounded text-white outline-none focus:border-[#E5A93C]"
              />
              <button
                type="button"
                onClick={handlePickNative}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 border border-white/12 rounded shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
                Browse
              </button>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px] text-zinc-400">File Name (auto-adds single .psd)</span>
            <div className="flex items-center bg-[#121215] border border-white/15 rounded focus-within:border-[#E5A93C] overflow-hidden">
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Spread_01"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-transparent text-white outline-none"
              />
              <span className="px-2.5 py-1.5 text-xs font-mono-tabular text-[#E5A93C] bg-white/5 border-l border-white/10">
                .psd
              </span>
            </div>
          </label>

          <div className="px-3 py-2 rounded bg-[#121215] border border-white/8 text-[11px] font-mono-tabular text-zinc-300 space-y-1">
            <div className="flex justify-between">
              <span className="text-zinc-500">Output File</span>
              <span className="text-[#E5A93C] font-semibold truncate max-w-[260px]">{finalFilename}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Size</span>
              <span>{specLabel}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#16161a] border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-zinc-300 hover:text-white rounded hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isExporting}
            className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] rounded disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" />
            {isExporting ? 'Exporting PSD…' : dir.trim() ? 'Save .PSD to Folder' : 'Export .PSD'}
          </button>
        </div>
      </form>
    </div>
  );
};
