import React, { useMemo, useState } from 'react';
import { ArrowRight, FileText, IdCard, Layers, Minus, Square, UploadCloud, Wand2, X } from 'lucide-react';
import { ThemeColors } from '../types/album';

interface HomeScreenProps {
  themeColors: ThemeColors;
  themeLabel?: string;
  onOpenWorkshop: () => void;
  onDropFilesOnWorkshop: (files: File[]) => void;
  onOpenSystemAutoAlbum: () => void;
  onOpenPdfConverter: () => void;
  onOpenPassportPhoto: () => void;
  photoshopModeEnabled?: boolean;
  onTogglePhotoshopMode?: (enabled: boolean) => void;
}

function isLightHex(hex: string): boolean {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b) > 0.52;
}

export const HomeScreen: React.FC<HomeScreenProps> = React.memo(({
  themeColors,
  onOpenWorkshop,
  onDropFilesOnWorkshop,
  onOpenSystemAutoAlbum,
  onOpenPdfConverter,
  onOpenPassportPhoto,
  photoshopModeEnabled = false,
  onTogglePhotoshopMode,
}) => {
  const [dragOverWorkshop, setDragOverWorkshop] = useState(false);

  const isLight = useMemo(() => isLightHex(themeColors.bg), [themeColors.bg]);
  const accentInk = useMemo(
    () => (isLightHex(themeColors.accent) ? '#0D0D0F' : '#FFFFFF'),
    [themeColors.accent]
  );

  const handleWorkshopDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverWorkshop(false);
    const files = Array.from(e.dataTransfer.files || []).filter(
      (f) => /\.(psd|jpe?g|png|webp|avif)$/i.test(f.name) || f.type.startsWith('image/')
    );
    if (files.length > 0) {
      onDropFilesOnWorkshop(files);
    } else {
      onOpenWorkshop();
    }
  };

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col items-center justify-center relative select-none p-6"
      style={{
        backgroundColor: themeColors.bg,
        color: themeColors.text,
        backgroundImage: `radial-gradient(circle at 25% 20%, ${themeColors.accent}18, transparent 48%), radial-gradient(circle at 75% 80%, ${themeColors.dot}14, transparent 50%)`,
      }}
    >
      {/* Top-right bar: Photoshop Mode ON/OFF switch + frameless window controls */}
      <div className="electron-drag absolute top-0 left-0 right-0 h-14 px-5 flex items-center justify-end gap-3 z-20">
        {onTogglePhotoshopMode && (
          <button
            type="button"
            role="switch"
            aria-checked={photoshopModeEnabled}
            onClick={() => onTogglePhotoshopMode(!photoshopModeEnabled)}
            title="Toggle Adobe Photoshop 2025 transparent overlay mode for Workspace and Manual Auto Album"
            className={`electron-no-drag flex items-center gap-2.5 px-3 py-1.5 rounded-full border transition-all duration-200 cursor-pointer shadow-lg ${
              photoshopModeEnabled
                ? 'bg-[#001E36]/95 border-[#31A8FF]/70 text-[#7dd3fc]'
                : 'bg-[#18181c]/90 border-white/15 text-zinc-300 hover:border-white/30'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-md flex items-center justify-center font-extrabold text-[10px] border ${
                photoshopModeEnabled
                  ? 'bg-[#001E36] border-[#31A8FF] text-[#31A8FF]'
                  : 'bg-white/5 border-white/15 text-zinc-400'
              }`}
            >
              Ps
            </span>
            <span className="text-[11.5px] font-semibold tracking-tight whitespace-nowrap">
              Photoshop Mode
            </span>
            <span
              className={`relative inline-flex h-4 w-8 items-center rounded-full transition-colors ${
                photoshopModeEnabled ? 'bg-[#31A8FF]' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                  photoshopModeEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </span>
            <span
              className={`text-[10px] font-mono-tabular font-bold w-6 text-left ${
                photoshopModeEnabled ? 'text-[#31A8FF]' : 'text-zinc-500'
              }`}
            >
              {photoshopModeEnabled ? 'ON' : 'OFF'}
            </span>
          </button>
        )}

        {Boolean(window.rapidElectron?.isElectron) && (
          <div className="electron-no-drag flex items-center gap-0.5 pl-2 border-l border-white/10">
            <button
              type="button"
              onClick={() => void window.rapidElectron?.minimizeWindow?.()}
              title="Minimize"
              className="w-8 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.rapidElectron?.toggleMaximizeWindow?.()}
              title="Maximize / Restore"
              className="w-8 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => void window.rapidElectron?.closeWindow?.()}
              title="Close"
              className="w-8 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-rose-600/85 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Brand header */}
      <div className="mb-10 flex flex-col items-center text-center">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 shadow-lg border"
          style={{
            backgroundColor: themeColors.panelElevated,
            borderColor: `${themeColors.accent}55`,
          }}
        >
          <Layers className="w-6 h-6" style={{ color: themeColors.accent }} />
        </div>
        <h1 className="text-[2rem] font-semibold tracking-tight leading-tight">
          RapidAlbum Studio
        </h1>
        <p className="mt-1.5 text-[0.95rem]" style={{ color: themeColors.textMuted }}>
          Choose how you want to start designing today
        </p>
      </div>

      {/* Two large centered cards */}
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* LEFT CARD: Open Workshop (with direct drag & drop support) */}
        <button
          type="button"
          onClick={onOpenWorkshop}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!dragOverWorkshop) setDragOverWorkshop(true);
          }}
          onDragLeave={(e) => {
            e.stopPropagation();
            setDragOverWorkshop(false);
          }}
          onDrop={handleWorkshopDrop}
          className="group relative text-left rounded-2xl p-8 border transition-all duration-200 flex flex-col justify-between min-h-[260px] shadow-2xl cursor-pointer focus:outline-none hover:-translate-y-1"
          style={{
            backgroundColor: dragOverWorkshop ? themeColors.panelElevated : themeColors.panel,
            borderColor: dragOverWorkshop ? themeColors.accent : themeColors.border,
            boxShadow: dragOverWorkshop
              ? `0 0 0 2px ${themeColors.accent}, 0 24px 60px rgba(0,0,0,0.45)`
              : isLight
              ? '0 18px 45px rgba(0,0,0,0.08)'
              : '0 24px 60px rgba(0,0,0,0.45)',
          }}
        >
          <div>
            <div className="flex items-center justify-between mb-6">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center border transition-transform group-hover:scale-105"
                style={{
                  backgroundColor: `${themeColors.accent}1A`,
                  borderColor: `${themeColors.accent}45`,
                }}
              >
                {dragOverWorkshop ? (
                  <UploadCloud className="w-6 h-6" style={{ color: themeColors.accent }} />
                ) : (
                  <Layers className="w-6 h-6" style={{ color: themeColors.accent }} />
                )}
              </div>
              <span
                className="text-[0.72rem] font-mono-tabular px-2.5 py-1 rounded-full border"
                style={{
                  borderColor: dragOverWorkshop ? themeColors.accent : themeColors.border,
                  color: dragOverWorkshop ? themeColors.accent : themeColors.textMuted,
                  backgroundColor: dragOverWorkshop ? `${themeColors.accent}18` : 'transparent',
                }}
              >
                {dragOverWorkshop ? 'Drop to open now' : 'Drop .PSD / Image'}
              </span>
            </div>

            <h2 className="text-[1.45rem] font-semibold tracking-tight mb-2">
              Open Workshop
            </h2>
            <p
              className="text-[0.88rem] leading-relaxed"
              style={{ color: themeColors.textMuted }}
            >
              Launch the blank Photoshop-style album workspace. You can also drag and drop any{' '}
              <span style={{ color: themeColors.text }} className="font-medium">
                .PSD, .JPG, .PNG, or .WebP
              </span>{' '}
              directly onto this card to open it at original resolution.
            </p>
          </div>

          <div
            className="mt-8 inline-flex items-center gap-2 text-[0.88rem] font-semibold transition-transform group-hover:translate-x-1"
            style={{ color: themeColors.accent }}
          >
            <span>Enter Blank Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </button>

        {/* RIGHT CARD: System Auto Album (replaces old Auto Album Sheets) */}
        <button
          type="button"
          onClick={onOpenSystemAutoAlbum}
          className="group relative text-left rounded-2xl p-8 border transition-all duration-200 flex flex-col justify-between min-h-[260px] shadow-2xl cursor-pointer focus:outline-none hover:-translate-y-1"
          style={{
            backgroundColor: themeColors.panel,
            borderColor: themeColors.border,
            boxShadow: isLight
              ? '0 18px 45px rgba(0,0,0,0.08)'
              : '0 24px 60px rgba(0,0,0,0.45)',
          }}
        >
          <div>
            <div className="flex items-center justify-between mb-6">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center border transition-transform group-hover:scale-105"
                style={{
                  backgroundColor: themeColors.accent,
                  borderColor: themeColors.accent,
                  color: accentInk,
                }}
              >
                <Wand2 className="w-6 h-6" />
              </div>
              <span
                className="text-[0.72rem] font-mono-tabular px-2.5 py-1 rounded-full border"
                style={{
                  borderColor: `${themeColors.accent}45`,
                  color: themeColors.accent,
                  backgroundColor: `${themeColors.accent}14`,
                }}
              >
                RS_01, RS_02…
              </span>
            </div>

            <h2 className="text-[1.45rem] font-semibold tracking-tight mb-2">
              System Auto Album
            </h2>
            <p
              className="text-[0.88rem] leading-relaxed"
              style={{ color: themeColors.textMuted }}
            >
              Template-first wedding album engine using direct PSD{' '}
              <span style={{ color: themeColors.text }} className="font-medium">
                Convert to Layers
              </span>{' '}
              import, zero-duplicate image placement, fast batch export &amp;{' '}
              <span style={{ color: themeColors.text }} className="font-medium">
                Manual Save
              </span>{' '}
              mode.
            </p>
          </div>

          <div
            className="mt-8 inline-flex items-center gap-2 text-[0.88rem] font-semibold transition-transform group-hover:translate-x-1"
            style={{ color: themeColors.accent }}
          >
            <span>Open System Auto Album</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* PDF Converter */}
      <button
        type="button"
        onClick={onOpenPdfConverter}
        className="mt-5 w-full max-w-4xl group rounded-2xl px-6 py-4 border transition-all duration-200 flex items-center justify-between gap-4 cursor-pointer focus:outline-none hover:-translate-y-0.5 shadow-xl"
        style={{
          backgroundColor: themeColors.panel,
          borderColor: themeColors.border,
          boxShadow: isLight
            ? '0 12px 30px rgba(0,0,0,0.06)'
            : '0 14px 36px rgba(0,0,0,0.35)',
        }}
      >
        <div className="flex items-center gap-4 text-left min-w-0">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 transition-transform group-hover:scale-105"
            style={{
              backgroundColor: `${themeColors.accent}1A`,
              borderColor: `${themeColors.accent}45`,
            }}
          >
            <FileText className="w-5 h-5" style={{ color: themeColors.accent }} />
          </div>
          <div className="min-w-0">
            <h3 className="text-[1.08rem] font-semibold tracking-tight leading-snug">
              PDF Converter
            </h3>
            <p
              className="text-[0.8rem] truncate"
              style={{ color: themeColors.textMuted }}
            >
              Batch convert PSDs or JPGs → 120 DPI Resized → Multi-page{' '}
              <span style={{ color: themeColors.text }} className="font-medium">
                Album_Proof.pdf
              </span>
            </p>
          </div>
        </div>
        <div
          className="inline-flex items-center gap-1.5 text-[0.84rem] font-semibold shrink-0 transition-transform group-hover:translate-x-1"
          style={{ color: themeColors.accent }}
        >
          <span>Open Converter</span>
          <ArrowRight className="w-4 h-4" />
        </div>
      </button>

      {/* Passport Photo Generator */}
      <button
        type="button"
        onClick={onOpenPassportPhoto}
        className="mt-3.5 w-full max-w-4xl group rounded-2xl px-6 py-4 border transition-all duration-200 flex items-center justify-between gap-4 cursor-pointer focus:outline-none hover:-translate-y-0.5 shadow-xl"
        style={{
          backgroundColor: themeColors.panel,
          borderColor: themeColors.border,
          boxShadow: isLight
            ? '0 12px 30px rgba(0,0,0,0.06)'
            : '0 14px 36px rgba(0,0,0,0.35)',
        }}
      >
        <div className="flex items-center gap-4 text-left min-w-0">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 transition-transform group-hover:scale-105"
            style={{
              backgroundColor: `${themeColors.accent}1A`,
              borderColor: `${themeColors.accent}45`,
            }}
          >
            <IdCard className="w-5 h-5" style={{ color: themeColors.accent }} />
          </div>
          <div className="min-w-0">
            <h3 className="text-[1.08rem] font-semibold tracking-tight leading-snug">
              Passport Photo Generator
            </h3>
            <p
              className="text-[0.8rem] truncate"
              style={{ color: themeColors.textMuted }}
            >
              Indian &amp; International presets, P-Fix retouch, One-Click BG color &amp;{' '}
              <span style={{ color: themeColors.text }} className="font-medium">
                300 DPI Print Sheets
              </span>
            </p>
          </div>
        </div>
        <div
          className="inline-flex items-center gap-1.5 text-[0.84rem] font-semibold shrink-0 transition-transform group-hover:translate-x-1"
          style={{ color: themeColors.accent }}
        >
          <span>Open Generator</span>
          <ArrowRight className="w-4 h-4" />
        </div>
      </button>
    </div>
  );
});
