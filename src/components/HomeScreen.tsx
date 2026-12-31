import React, { useMemo, useState } from 'react';
import { ArrowRight, FileText, Layers, Sparkles, UploadCloud } from 'lucide-react';
import { ThemeColors } from '../types/album';

interface HomeScreenProps {
  themeColors: ThemeColors;
  themeLabel?: string;
  onOpenWorkshop: () => void;
  onDropFilesOnWorkshop: (files: File[]) => void;
  onOpenAutoAlbum: () => void;
  onOpenPdfConverter: () => void;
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

export const HomeScreen: React.FC<HomeScreenProps> = ({
  themeColors,
  themeLabel,
  onOpenWorkshop,
  onDropFilesOnWorkshop,
  onOpenAutoAlbum,
  onOpenPdfConverter,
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

        {/* RIGHT CARD: Auto Album Sheets */}
        <button
          type="button"
          onClick={onOpenAutoAlbum}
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
                <Sparkles className="w-6 h-6" />
              </div>
              <span
                className="text-[0.72rem] font-mono-tabular px-2.5 py-1 rounded-full border"
                style={{
                  borderColor: `${themeColors.accent}45`,
                  color: themeColors.accent,
                  backgroundColor: `${themeColors.accent}14`,
                }}
              >
                Smart Planner
              </span>
            </div>

            <h2 className="text-[1.45rem] font-semibold tracking-tight mb-2">
              Auto Album Sheets
            </h2>
            <p
              className="text-[0.88rem] leading-relaxed"
              style={{ color: themeColors.textMuted }}
            >
              Load your photos folder and automatically plan dynamic album spreads with{' '}
              <span style={{ color: themeColors.text }} className="font-medium">
                Big / Half sides, matched layouts, and random backgrounds
              </span>
              . Preview and customize every sheet before generation.
            </p>
          </div>

          <div
            className="mt-8 inline-flex items-center gap-2 text-[0.88rem] font-semibold transition-transform group-hover:translate-x-1"
            style={{ color: themeColors.accent }}
          >
            <span>Open Auto Planner</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* 3RD CARD: PDF Converter (directly below the two main cards) */}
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
    </div>
  );
};
