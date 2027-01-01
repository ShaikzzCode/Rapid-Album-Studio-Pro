import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Cpu,
  Eye,
  EyeOff,
  FolderOpen,
  GripVertical,
  Mic,
  Minus,
  MousePointer2,
  Palette,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import defaultThemesJson from '../data/themes.json';
import {
  DEFAULT_VOICE_COMMANDS,
  DEFAULT_VOICE_SETTINGS,
} from '../data/defaultVoiceCommands';
import {
  DEFAULT_CONTROLLER_STUDIO_ITEMS,
  normalizeControllerStudioLayout,
  type ControllerStudioActionType,
  type ControllerStudioItem,
} from '../data/defaultControllerStudio';
import {
  StudioDefaultPaths,
  StudioSettings,
  StudioThemeDef,
  ThemeColors,
  VoiceCommandRule,
  VoiceSettings,
} from '../types/album';
import { apiPickFolder } from '../utils/fileSystem';
import { DEFAULT_SYSTEM_CURATED_LAYOUTS } from '../utils/systemAutoAlbumEngine';

export function applyUiFontSize(px?: number) {
  const safe = Math.max(10, Math.min(18, Math.round(Number(px) || 13)));
  document.documentElement.style.setProperty('--app-font-size', `${safe}px`);
  document.documentElement.style.fontSize = `${safe}px`;
}

export const BUILTIN_THEMES: StudioThemeDef[] = defaultThemesJson as StudioThemeDef[];

export function applyThemeColors(colors: ThemeColors) {
  const root = document.documentElement;
  root.setAttribute('data-theme-active', '1');
  root.style.setProperty('--t-bg', colors.bg);
  root.style.setProperty('--t-panel', colors.panel);
  root.style.setProperty('--t-panel-alt', colors.panelAlt);
  root.style.setProperty('--t-panel-elevated', colors.panelElevated);
  root.style.setProperty('--t-canvas-bg', colors.canvasBg);
  root.style.setProperty('--t-border', colors.border);
  root.style.setProperty('--t-text', colors.text);
  root.style.setProperty('--t-text-muted', colors.textMuted);
  root.style.setProperty('--t-accent', colors.accent);
  root.style.setProperty('--t-dot', colors.dot);
}

export function resolveActiveThemeColors(settings: StudioSettings): ThemeColors {
  if (settings.useCustomColors && settings.customColors) {
    return settings.customColors;
  }
  const all = [...BUILTIN_THEMES, ...(settings.customThemes || [])];
  const found = all.find((t) => t.id === settings.theme) || BUILTIN_THEMES[0];
  return found.colors;
}

interface SettingsModalProps {
  open: boolean;
  settings: StudioSettings;
  onSave: (next: StudioSettings) => void;
  onClose: () => void;
}

type SettingsTab = 'paths' | 'workspace' | 'mouse' | 'voice' | 'performance';

const DPI_PRESETS = [400, 800, 1200, 1600, 2400];

const PATH_FIELDS: Array<{ key: keyof StudioDefaultPaths; label: string; placeholder: string }> = [
  { key: 'psdTemplates', label: 'PSD Templates Folder', placeholder: 'e.g. D:\\AlbumAssets\\PSD_Templates' },
  { key: 'layouts', label: 'Layouts Folder (Right Sidebar)', placeholder: 'e.g. D:\\AlbumAssets\\Layouts' },
  { key: 'autoLayouts', label: 'Auto Layouts Path (For Auto Album)', placeholder: 'e.g. D:\\AlbumAssets\\Auto_Layouts' },
  { key: 'masks', label: 'Assets → Masks', placeholder: 'e.g. D:\\AlbumAssets\\Masks' },
  { key: 'backgrounds', label: 'Assets → Backgrounds', placeholder: 'e.g. D:\\AlbumAssets\\Backgrounds' },
  { key: 'stickers', label: 'Assets → Stickers / Cliparts', placeholder: 'e.g. D:\\AlbumAssets\\Stickers' },
  { key: 'overlays', label: 'Assets → Overlays', placeholder: 'e.g. D:\\AlbumAssets\\Overlays' },
  { key: 'defaultImages', label: 'Default Images Folder', placeholder: 'e.g. D:\\Weddings\\SelectedPhotos' },
];

const CUSTOM_COLOR_FIELDS: Array<{ key: keyof ThemeColors; label: string }> = [
  { key: 'bg', label: 'App BG' },
  { key: 'panel', label: 'Panels' },
  { key: 'panelAlt', label: 'Header / Alt' },
  { key: 'panelElevated', label: 'Cards / Menus' },
  { key: 'canvasBg', label: 'Canvas Desk' },
  { key: 'accent', label: 'Accent' },
  { key: 'text', label: 'Main Text' },
  { key: 'textMuted', label: 'Muted Text' },
];

const ACTION_OPTIONS = [
  'new_sheet',
  'change_bg',
  'open_images',
  'img_shift_hold',
  'img_select_range',
  'img_ctrl_hold',
  'img_next',
  'img_prev',
  'img_select_current',
  'img_deselect_current',
  'img_release_keys',
  'layout_builder',
  'clip_images',
  'magic_box',
  'magic_box_v',
  'move_tool',
  'free_transform',
  'apply_enter',
  'cancel_esc',
  'undo',
  'save_sheet',
  'delete_layer',
  'next_sheet',
  'prev_sheet',
  'share',
  'auto_album',
];

function normalizeVoiceDraft(v?: VoiceSettings): VoiceSettings {
  return {
    enablePhoneMic: v?.enablePhoneMic !== false,
    enablePcMic: Boolean(v?.enablePcMic),
    language: v?.language || 'en-IN',
    commands:
      Array.isArray(v?.commands) && v.commands.length > 0
        ? v.commands.map((c) => ({ ...c, phrases: [...(c.phrases || [])] }))
        : DEFAULT_VOICE_COMMANDS.map((c) => ({ ...c, phrases: [...c.phrases] })),
  };
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onSave,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('paths');
  const [draft, setDraft] = useState<StudioSettings>(settings);
  const [randomBgDraft, setRandomBgDraft] = useState<boolean>(true);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [voiceJsonText, setVoiceJsonText] = useState<string>('');
  const [voiceJsonError, setVoiceJsonError] = useState<string | null>(null);
  const [curatedLayoutsText, setCuratedLayoutsText] = useState<string>('');
  const [curatedLayoutsError, setCuratedLayoutsError] = useState<string | null>(null);
  const [newCmdLabel, setNewCmdLabel] = useState('');
  const [newCmdAction, setNewCmdAction] = useState('new_sheet');
  const [newCmdPhrases, setNewCmdPhrases] = useState('');
  const [studioLayoutDraft, setStudioLayoutDraft] = useState<ControllerStudioItem[]>(() =>
    normalizeControllerStudioLayout(settings.controllerStudioLayout)
  );
  const [dragStudioIdx, setDragStudioIdx] = useState<number | null>(null);
  const [newBtnLabel, setNewBtnLabel] = useState('');
  const [newBtnType, setNewBtnType] = useState<ControllerStudioActionType>('voice');
  const [newBtnValue, setNewBtnValue] = useState('');
  const [newBtnSubtitle, setNewBtnSubtitle] = useState('');
  const [sysInfo, setSysInfo] = useState<{
    totalMemMb: number;
    freeMemMb: number;
    idealMinMb: number;
    idealMaxMb: number;
    gpuName: string;
  }>({
    totalMemMb: 16384,
    freeMemMb: 8192,
    idealMinMb: 9011,
    idealMaxMb: 11796,
    gpuName: 'Hardware Accelerated GPU',
  });
  const [perfMemLimitMb, setPerfMemLimitMb] = useState<number>(() => {
    const raw = Number(settings?.performance?.memoryLimitMb);
    return Number.isFinite(raw) && raw >= 1024 ? Math.round(raw) : 8192;
  });
  const [perfUseGpu, setPerfUseGpu] = useState<boolean>(
    () => settings?.performance?.useGpu !== false
  );
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const voice = normalizeVoiceDraft(settings.voice);
    let rbg = settings.randomBg;
    if (typeof rbg !== 'boolean') {
      try {
        const raw = localStorage.getItem('rapidalbum_random_bg');
        rbg = raw === null ? true : raw === '1';
      } catch {
        rbg = true;
      }
    }
    setRandomBgDraft(rbg);
    const normalizedLayout = normalizeControllerStudioLayout(settings.controllerStudioLayout);
    setStudioLayoutDraft(normalizedLayout);
    const safePerf = {
      memoryLimitMb:
        Number.isFinite(Number(settings?.performance?.memoryLimitMb)) &&
        Number(settings?.performance?.memoryLimitMb) >= 1024
          ? Math.round(Number(settings?.performance?.memoryLimitMb))
          : 8192,
      useGpu: settings?.performance?.useGpu !== false,
    };
    setDraft({
      ...settings,
      mouseDpi: settings.mouseDpi || 1200,
      pointerAcceleration: settings.pointerAcceleration !== false,
      controllerPort: settings.controllerPort || 3000,
      controllerAutoStart: settings.controllerAutoStart !== false,
      defaultSheetWidth: settings.defaultSheetWidth || 36,
      defaultSheetHeight: settings.defaultSheetHeight || 12,
      defaultSheetDpi: settings.defaultSheetDpi || 250,
      randomBg: rbg,
      voice,
      performance: safePerf,
      controllerStudioLayout: normalizedLayout,
      systemAutoAlbumCuratedLayouts:
        Array.isArray(settings.systemAutoAlbumCuratedLayouts) &&
        settings.systemAutoAlbumCuratedLayouts.length > 0
          ? [...settings.systemAutoAlbumCuratedLayouts]
          : [...DEFAULT_SYSTEM_CURATED_LAYOUTS],
    });
    setVoiceJsonText(JSON.stringify(voice.commands, null, 2));
    setVoiceJsonError(null);
    const curatedInit =
      Array.isArray(settings.systemAutoAlbumCuratedLayouts) &&
      settings.systemAutoAlbumCuratedLayouts.length > 0
        ? settings.systemAutoAlbumCuratedLayouts
        : DEFAULT_SYSTEM_CURATED_LAYOUTS;
    setCuratedLayoutsText(JSON.stringify(curatedInit, null, 2));
    setCuratedLayoutsError(null);
    setJsonError(null);
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    setPerfUseGpu(settings?.performance?.useGpu !== false);
    const savedMb = Number(settings?.performance?.memoryLimitMb);
    if (Number.isFinite(savedMb) && savedMb >= 1024) {
      setPerfMemLimitMb(Math.round(savedMb));
    } else {
      setPerfMemLimitMb(8192);
    }

    let cancelled = false;
    const detectWebGlGpu = (): string => {
      try {
        const canvas = document.createElement('canvas');
        const gl =
          canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl');
        if (!gl) return '';
        const ext = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
        if (!ext) return '';
        return String((gl as WebGLRenderingContext).getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').trim();
      } catch {
        return '';
      }
    };

    const loadHw = async () => {
      const webglGpu = detectWebGlGpu();
      let totalMemMb = 0;
      let freeMemMb = 0;
      let idealMinMb = 0;
      let idealMaxMb = 0;
      let gpuName = webglGpu;

      try {
        const perfFn =
          window.rapidElectron?.getSystemPerformance ||
          window.rapidElectron?.getSystemInfo;
        if (typeof perfFn === 'function') {
          const info = await perfFn();
          if (info && Number(info.totalMemMb) > 0) {
            totalMemMb = Number(info.totalMemMb);
            freeMemMb = Number(info.freeMemMb || Math.round(totalMemMb * 0.5));
            idealMinMb = Number(info.idealMinMb || Math.round(totalMemMb * 0.55));
            idealMaxMb = Number(info.idealMaxMb || Math.round(totalMemMb * 0.72));
            if (info.gpuName) gpuName = String(info.gpuName);
          }
        }
      } catch {
        // fallback cleanly to server/browser detection below
      }

      if (!totalMemMb) {
        try {
          const res = await fetch('/api/system/info');
          if (res.ok) {
            const data = await res.json();
            if (data?.totalMemMb > 0) {
              totalMemMb = Number(data.totalMemMb);
              freeMemMb = Number(data.freeMemMb || Math.round(totalMemMb * 0.5));
              idealMinMb = Number(data.idealMinMb || Math.round(totalMemMb * 0.55));
              idealMaxMb = Number(data.idealMaxMb || Math.round(totalMemMb * 0.72));
            }
          }
        } catch {
          // fallback cleanly to browser estimate below
        }
      }

      if (!totalMemMb) {
        try {
          const navMemGb = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory);
          totalMemMb = Number.isFinite(navMemGb) && navMemGb > 0 ? Math.round(navMemGb * 1024) : 16384;
        } catch {
          totalMemMb = 16384;
        }
        freeMemMb = Math.round(totalMemMb * 0.6);
        idealMinMb = Math.round(totalMemMb * 0.55);
        idealMaxMb = Math.round(totalMemMb * 0.72);
      }

      if (cancelled) return;
      setSysInfo({
        totalMemMb,
        freeMemMb,
        idealMinMb,
        idealMaxMb,
        gpuName: gpuName || 'Hardware Accelerated GPU',
      });
      if (!Number.isFinite(savedMb) || savedMb < 1024) {
        setPerfMemLimitMb(Math.min(totalMemMb, Math.max(1024, Math.round(totalMemMb * 0.65))));
      } else {
        setPerfMemLimitMb(Math.min(totalMemMb, Math.max(1024, Math.round(savedMb))));
      }
    };

    void loadHw();
    return () => {
      cancelled = true;
    };
  }, [open, settings?.performance?.memoryLimitMb, settings?.performance?.useGpu]);

  if (!open) return null;

  const allThemes: StudioThemeDef[] = [...BUILTIN_THEMES, ...(draft.customThemes || [])];
  const activeCustomColors: ThemeColors = draft.customColors || resolveActiveThemeColors(draft);
  const voiceState: VoiceSettings = draft.voice || DEFAULT_VOICE_SETTINGS;

  const updatePath = (key: keyof StudioDefaultPaths, val: string) => {
    setDraft((prev) => ({
      ...prev,
      defaultPaths: { ...prev.defaultPaths, [key]: val },
    }));
  };

  const handleImportThemeJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
      const imported: StudioThemeDef[] = [];
      for (const item of list) {
        if (item && typeof item === 'object' && 'colors' in item) {
          const obj = item as Partial<StudioThemeDef>;
          const id = String(obj.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`);
          const colors = { ...BUILTIN_THEMES[0].colors, ...(obj.colors || {}) };
          imported.push({
            id,
            label: String(obj.label || id),
            desc: String(obj.desc || 'Imported from JSON'),
            colors,
            isCustom: true,
          });
        }
      }
      if (imported.length === 0) {
        setJsonError('JSON must be a theme object or array with a "colors" field.');
        return;
      }
      setJsonError(null);
      setDraft((prev) => ({
        ...prev,
        theme: imported[0].id,
        useCustomColors: false,
        customThemes: [...(prev.customThemes || []), ...imported],
      }));
      applyThemeColors(imported[0].colors);
    } catch {
      setJsonError('Invalid JSON theme file.');
    }
  };

  const handleDownloadSampleJson = () => {
    const sample = JSON.stringify(BUILTIN_THEMES[0], null, 2);
    const blob = new Blob([sample], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'custom-theme.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAddVoiceCommand = () => {
    const phrases = newCmdPhrases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (phrases.length === 0) return;
    const rule: VoiceCommandRule = {
      id: `custom-${Date.now()}`,
      label: newCmdLabel.trim() || newCmdAction.replace(/_/g, ' '),
      action: newCmdAction,
      phrases,
      enabled: true,
    };
    const nextCommands = [rule, ...voiceState.commands];
    setDraft((prev) => ({ ...prev, voice: { ...voiceState, commands: nextCommands } }));
    setVoiceJsonText(JSON.stringify(nextCommands, null, 2));
    setVoiceJsonError(null);
    setNewCmdLabel('');
    setNewCmdPhrases('');
  };

  const handleDeleteVoiceCommand = (id: string) => {
    const nextCommands = voiceState.commands.filter((c) => c.id !== id);
    setDraft((prev) => ({ ...prev, voice: { ...voiceState, commands: nextCommands } }));
    setVoiceJsonText(JSON.stringify(nextCommands, null, 2));
    setVoiceJsonError(null);
  };

  const handleVoiceJsonChange = (val: string) => {
    setVoiceJsonText(val);
    try {
      const parsed = JSON.parse(val);
      if (!Array.isArray(parsed)) {
        setVoiceJsonError('Voice commands JSON must be an array of rule objects.');
        return;
      }
      const cleaned: VoiceCommandRule[] = parsed
        .filter((r) => r && typeof r === 'object' && r.action && Array.isArray(r.phrases))
        .map((r, i) => ({
          id: String(r.id || `rule-${i}`),
          label: String(r.label || r.action),
          action: String(r.action),
          phrases: r.phrases.map((p: unknown) => String(p)).filter(Boolean),
          enabled: r.enabled !== false,
          description: r.description ? String(r.description) : undefined,
        }));
      setVoiceJsonError(null);
      setDraft((prev) => ({ ...prev, voice: { ...voiceState, commands: cleaned } }));
    } catch {
      setVoiceJsonError('Invalid JSON syntax — fix before saving.');
    }
  };

  const handleCancel = () => {
    applyThemeColors(resolveActiveThemeColors(settings));
    applyUiFontSize(settings.uiFontSize);
    onClose();
  };

  const handleCuratedLayoutsChange = (val: string) => {
    setCuratedLayoutsText(val);
    try {
      const parsed = JSON.parse(val);
      if (!Array.isArray(parsed)) {
        setCuratedLayoutsError('Must be a JSON array of template name strings.');
        return;
      }
      const cleaned = parsed.map((v) => String(v || '').trim()).filter(Boolean);
      if (cleaned.length === 0) {
        setCuratedLayoutsError('Include at least one layout name.');
        return;
      }
      setCuratedLayoutsError(null);
      setDraft((prev) => ({ ...prev, systemAutoAlbumCuratedLayouts: cleaned }));
    } catch {
      setCuratedLayoutsError('Invalid JSON syntax — fix before saving.');
    }
  };

  const handleSaveAll = () => {
    if (voiceJsonError) {
      setActiveTab('voice');
      return;
    }
    if (curatedLayoutsError) {
      setActiveTab('workspace');
      return;
    }
    const nextSettings: StudioSettings = {
      ...draft,
      randomBg: randomBgDraft,
      voice: voiceState,
      controllerStudioLayout: studioLayoutDraft,
      performance: {
        memoryLimitMb: perfMemLimitMb,
        useGpu: perfUseGpu,
      },
      systemAutoAlbumCuratedLayouts:
        Array.isArray(draft.systemAutoAlbumCuratedLayouts) &&
        draft.systemAutoAlbumCuratedLayouts.length > 0
          ? draft.systemAutoAlbumCuratedLayouts
          : [...DEFAULT_SYSTEM_CURATED_LAYOUTS],
    };
    try {
      localStorage.setItem('rapidalbum_random_bg', randomBgDraft ? '1' : '0');
    } catch {
      // ignore
    }
    try {
      void window.rapidElectron?.saveAppSettings?.({ randomBg: randomBgDraft });
    } catch {
      // ignore
    }
    onSave(nextSettings);
    onClose();
  };

  const moveStudioItem = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= studioLayoutDraft.length || to >= studioLayoutDraft.length) return;
    setStudioLayoutDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const toggleStudioItemVisible = (id: string) => {
    setStudioLayoutDraft((prev) =>
      prev.map((item) => (item.id === id ? { ...item, visible: !item.visible } : item))
    );
  };

  const handleAddCustomStudioButton = () => {
    const label = newBtnLabel.trim();
    const actionValue = newBtnValue.trim();
    if (!label || !actionValue) return;
    const item: ControllerStudioItem = {
      id: `custom_${Date.now().toString(36)}`,
      label,
      subtitle: newBtnSubtitle.trim() || actionValue,
      kind: 'custom',
      visible: true,
      actionType: newBtnType,
      actionValue,
      accent: 'sky',
    };
    setStudioLayoutDraft((prev) => [...prev, item]);
    setNewBtnLabel('');
    setNewBtnValue('');
    setNewBtnSubtitle('');
  };

  const handleDeleteCustomStudioButton = (id: string) => {
    setStudioLayoutDraft((prev) => prev.filter((item) => item.id !== id));
  };

  const clampedMemMax = Math.max(2048, sysInfo.totalMemMb);
  const clampedMemMb = Math.min(clampedMemMax, Math.max(1024, perfMemLimitMb));
  const memPct = Math.round((clampedMemMb / Math.max(1, sysInfo.totalMemMb)) * 100);

  const navItems: Array<{ id: SettingsTab; label: string; desc: string; icon: React.ReactNode }> = [
    { id: 'paths', label: 'Folder Paths & Assets', desc: 'Templates, layouts, assets', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'workspace', label: 'Workspace & Defaults', desc: 'Theme, font, sheet, BG', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'performance', label: 'Performance', desc: 'RAM usage & GPU acceleration', icon: <Cpu className="w-4 h-4" /> },
    { id: 'mouse', label: 'Mobile Controller & Studio Tab', desc: 'DPI, layout order, custom keys', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'voice', label: 'Voice Commands', desc: 'Hinglish JSON rules & mic', icon: <Mic className="w-4 h-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-[800] flex flex-col bg-[#111216] text-zinc-100 select-none">
      {/* Top Bar */}
      <header className="h-14 shrink-0 flex items-center justify-between px-5 border-b border-white/10 bg-[#15161b]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleCancel}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/12 text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#E5A93C]" />
            <span>Back to Studio</span>
          </button>
          <div className="h-5 w-px bg-white/10" />
          <div>
            <h1 className="text-sm font-semibold text-white tracking-tight">Studio Settings</h1>
            <p className="text-[10.5px] text-zinc-400">Saved permanently in rapid_settings.json across ports &amp; updates</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="px-3.5 py-1.5 text-xs rounded-lg bg-white/6 hover:bg-white/12 text-zinc-300 border border-white/10 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={Boolean(voiceJsonError || curatedLayoutsError)}
            className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-40 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Changes
          </button>
        </div>
      </header>

      {/* Body Split */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Category Navigation */}
        <aside className="w-64 shrink-0 border-r border-white/10 bg-[#14151a] p-3 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E5A93C]/14 border-[#E5A93C]/50 text-white'
                    : 'border-transparent hover:bg-white/5 text-zinc-300'
                }`}
              >
                <span className={`mt-0.5 ${active ? 'text-[#E5A93C]' : 'text-zinc-400'}`}>
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold">{item.label}</span>
                  <span className="block text-[10px] text-zinc-400 mt-0.5">{item.desc}</span>
                </span>
              </button>
            );
          })}
        </aside>

        {/* Content Pane */}
        <main className="flex-1 min-w-0 overflow-y-auto p-6">
          <div className="max-w-3xl space-y-6">
            {/* TAB 1: FOLDER PATHS */}
            {activeTab === 'paths' && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-white">Folder Paths &amp; Assets</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Configured folders load immediately when you save and automatically on every app startup.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        defaultPaths: {
                          layouts: '',
                          autoLayouts: '',
                          psdTemplates: '',
                          masks: '',
                          backgrounds: '',
                          stickers: '',
                          overlays: '',
                          defaultImages: '',
                        },
                      }))
                    }
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-white/12 bg-white/5 hover:bg-white/10 text-xs text-zinc-300"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Clear All
                  </button>
                </div>

                <div className="space-y-3">
                  {PATH_FIELDS.map((f) => (
                    <div key={f.key} className="p-3 rounded-lg bg-[#16171d] border border-white/10 space-y-1.5">
                      <span className="text-xs font-medium text-zinc-200">{f.label}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={draft.defaultPaths[f.key] || ''}
                          onChange={(e) => updatePath(f.key, e.target.value)}
                          placeholder={f.placeholder}
                          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-[#0f1014] border border-white/12 rounded-md text-white placeholder:text-zinc-600 outline-none focus:border-[#E5A93C]"
                        />
                        <button
                          type="button"
                          title={`Browse ${f.label}`}
                          onClick={async () => {
                            try {
                              const picked = await apiPickFolder(
                                `Select ${f.label}`,
                                `settings-${f.key}`,
                                draft.defaultPaths[f.key] || undefined
                              );
                              if (picked.native && picked.path) updatePath(f.key, picked.path);
                            } catch {
                              // ignore cancel
                            }
                          }}
                          className="shrink-0 h-[34px] px-3 rounded-md bg-white/8 hover:bg-white/15 border border-white/12 text-xs text-zinc-100 flex items-center gap-1.5 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
                          Browse
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="p-3 rounded-lg bg-[#16171d] border border-[#31A8FF]/30 space-y-1.5">
                    <span className="text-xs font-medium text-[#31A8FF]">
                      Adobe Photoshop 2025 Executable Path (Photoshop Mode)
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draft.photoshopExePath || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, photoshopExePath: e.target.value }))
                        }
                        placeholder="C:\Program Files\Adobe\Adobe Photoshop 2025\Photoshop.exe"
                        className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-[#0f1014] border border-white/12 rounded-md text-white placeholder:text-zinc-600 outline-none focus:border-[#31A8FF]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await window.rapidElectron?.detectPhotoshopPath?.(
                              draft.photoshopExePath || undefined
                            );
                            if (res?.ok && res.path) {
                              setDraft((prev) => ({ ...prev, photoshopExePath: res.path }));
                            } else {
                              setDraft((prev) => ({
                                ...prev,
                                photoshopExePath:
                                  'C:\\Program Files\\Adobe\\Adobe Photoshop 2025\\Photoshop.exe',
                              }));
                            }
                          } catch {
                            setDraft((prev) => ({
                              ...prev,
                              photoshopExePath:
                                'C:\\Program Files\\Adobe\\Adobe Photoshop 2025\\Photoshop.exe',
                            }));
                          }
                        }}
                        className="shrink-0 h-[34px] px-3 rounded-md bg-[#31A8FF]/15 hover:bg-[#31A8FF]/25 border border-[#31A8FF]/40 text-xs text-[#31A8FF] font-medium cursor-pointer"
                      >
                        Auto-Detect
                      </button>
                    </div>
                    <p className="text-[10.5px] text-zinc-500">
                      Used when launching Photoshop Mode from the Home Screen. Leave blank to auto-detect installed Adobe Photoshop.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 2: WORKSPACE & DEFAULTS */}
            {activeTab === 'workspace' && (
              <section className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-white">Workspace &amp; Defaults</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Configure UI scale, theme appearance, tooltips, and default new-sheet properties.
                  </p>
                </div>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#16171d] border border-white/10 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">Show Hover Tooltips</div>
                    <div className="text-[11px] text-zinc-400">Display Photoshop-style descriptions and shortcuts on hover.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.showTooltips !== false}
                    onChange={(e) => setDraft((prev) => ({ ...prev, showTooltips: e.target.checked }))}
                    className="accent-[#E5A93C] w-4 h-4 shrink-0 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#16171d] border border-white/10 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">Persistent Random BG on New Sheets</div>
                    <div className="text-[11px] text-zinc-400">Automatically fit a random image from loaded Backgrounds folder.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={randomBgDraft}
                    onChange={(e) => setRandomBgDraft(e.target.checked)}
                    className="accent-[#E5A93C] w-4 h-4 shrink-0 cursor-pointer"
                  />
                </label>

                {/* Default Sheet Size */}
                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-100">Default New Sheet Size &amp; DPI</div>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="text-[10.5px] text-zinc-400">Width (inches)</span>
                      <input
                        type="number"
                        min={4}
                        max={120}
                        value={draft.defaultSheetWidth || 36}
                        onChange={(e) => setDraft((prev) => ({ ...prev, defaultSheetWidth: Number(e.target.value) || 36 }))}
                        className="w-full px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10.5px] text-zinc-400">Height (inches)</span>
                      <input
                        type="number"
                        min={4}
                        max={80}
                        value={draft.defaultSheetHeight || 12}
                        onChange={(e) => setDraft((prev) => ({ ...prev, defaultSheetHeight: Number(e.target.value) || 12 }))}
                        className="w-full px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10.5px] text-zinc-400">Default DPI</span>
                      <input
                        type="number"
                        min={72}
                        max={600}
                        value={draft.defaultSheetDpi || 250}
                        onChange={(e) => setDraft((prev) => ({ ...prev, defaultSheetDpi: Number(e.target.value) || 250 }))}
                        className="w-full px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                      />
                    </label>
                  </div>
                </div>

                {/* UI Font Size */}
                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">UI Font Size</div>
                      <div className="text-[11px] text-zinc-400">Min 10px – Max 18px global interface scaling.</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.max(10, (draft.uiFontSize || 13) - 1);
                          setDraft((prev) => ({ ...prev, uiFontSize: next }));
                          applyUiFontSize(next);
                        }}
                        className="w-7 h-7 rounded bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-12 text-center font-mono text-xs font-semibold text-[#E5A93C]">
                        {Math.max(10, Math.min(18, Math.round(draft.uiFontSize || 13)))}px
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.min(18, (draft.uiFontSize || 13) + 1);
                          setDraft((prev) => ({ ...prev, uiFontSize: next }));
                          applyUiFontSize(next);
                        }}
                        className="w-7 h-7 rounded bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={18}
                    step={1}
                    value={Math.max(10, Math.min(18, Math.round(draft.uiFontSize || 13)))}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setDraft((prev) => ({ ...prev, uiFontSize: next }));
                      applyUiFontSize(next);
                    }}
                    className="studio-slider w-full"
                  />
                </div>

                {/* Themes */}
                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                      <Palette className="w-4 h-4 text-[#E5A93C]" />
                      <span>App Themes (JSON)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleDownloadSampleJson}
                        className="px-2 py-1 text-[10.5px] text-zinc-300 bg-white/8 hover:bg-white/15 rounded"
                      >
                        Sample JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="flex items-center gap-1 px-2.5 py-1 text-[10.5px] font-medium bg-[#E5A93C]/20 text-[#E5A93C] border border-[#E5A93C]/40 hover:bg-[#E5A93C] hover:text-[#0D0D0F] rounded"
                      >
                        <Upload className="w-3 h-3" /> Load Theme JSON
                      </button>
                      <input
                        ref={fileRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleImportThemeJson(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>
                  {jsonError && (
                    <div className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/25 px-2.5 py-1.5 rounded">
                      {jsonError}
                    </div>
                  )}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {allThemes.map((t) => {
                      const active = !draft.useCustomColors && draft.theme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setDraft((prev) => ({ ...prev, theme: t.id, useCustomColors: false }));
                            applyThemeColors(t.colors);
                          }}
                          className={`flex items-start gap-2.5 p-2 rounded-md border text-left transition-colors ${
                            active ? 'border-[#E5A93C] bg-[#E5A93C]/12' : 'border-white/10 bg-[#101116] hover:bg-white/5'
                          }`}
                        >
                          <div className="flex flex-col gap-0.5 shrink-0 pt-0.5">
                            <span className="w-5 h-2 rounded-[2px] border border-white/20" style={{ backgroundColor: t.colors.bg }} />
                            <span className="w-5 h-2 rounded-[2px] border border-white/20" style={{ backgroundColor: t.colors.panel }} />
                            <span className="w-5 h-1.5 rounded-[2px]" style={{ backgroundColor: t.colors.accent }} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold text-white truncate">{t.label}</div>
                            <div className="text-[9.5px] text-zinc-400 truncate mt-0.5">{t.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-xs font-semibold text-zinc-200">Custom Theme Colors</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.useCustomColors)}
                          onChange={(e) => {
                            const enabled = e.target.checked;
                            const colors = draft.customColors || resolveActiveThemeColors(draft);
                            setDraft((prev) => ({ ...prev, useCustomColors: enabled, customColors: colors }));
                            if (enabled) applyThemeColors(colors);
                            else {
                              const base = allThemes.find((t) => t.id === draft.theme) || BUILTIN_THEMES[0];
                              applyThemeColors(base.colors);
                            }
                          }}
                          className="accent-[#E5A93C] w-3.5 h-3.5"
                        />
                        Use custom colors
                      </span>
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {CUSTOM_COLOR_FIELDS.map((cf) => {
                        const hex = activeCustomColors[cf.key];
                        return (
                          <label key={cf.key} className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded bg-[#101116] border border-white/10 cursor-pointer">
                            <span className="text-[10px] text-zinc-300 truncate">{cf.label}</span>
                            <input
                              type="color"
                              value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#18181b'}
                              onChange={(e) => {
                                const nextColors: ThemeColors = { ...activeCustomColors, [cf.key]: e.target.value };
                                setDraft((prev) => ({ ...prev, useCustomColors: true, customColors: nextColors }));
                                applyThemeColors(nextColors);
                              }}
                              className="w-5 h-4 rounded border border-white/20 bg-transparent cursor-pointer shrink-0"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* System Auto Album Curated Layouts (JSON) */}
                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">System Auto Album Curated Layouts</div>
                      <div className="text-[11px] text-zinc-400">
                        Priority Auto Layouts PSD names (case-insensitive match) for Portrait &amp; Mixed sides.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const reset = [...DEFAULT_SYSTEM_CURATED_LAYOUTS];
                        setDraft((prev) => ({ ...prev, systemAutoAlbumCuratedLayouts: reset }));
                        setCuratedLayoutsText(JSON.stringify(reset, null, 2));
                        setCuratedLayoutsError(null);
                      }}
                      className="shrink-0 flex items-center gap-1 px-2.5 py-1 text-[10.5px] rounded border border-white/12 bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset 38 Defaults
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-zinc-400">Editable JSON array of template stems:</span>
                    {curatedLayoutsError ? (
                      <span className="text-rose-400">{curatedLayoutsError}</span>
                    ) : (
                      <span className="text-emerald-400">
                        Valid JSON · {(draft.systemAutoAlbumCuratedLayouts || DEFAULT_SYSTEM_CURATED_LAYOUTS).length} layouts
                      </span>
                    )}
                  </div>
                  <textarea
                    value={curatedLayoutsText}
                    onChange={(e) => handleCuratedLayoutsChange(e.target.value)}
                    spellCheck={false}
                    className="w-full h-56 p-3 rounded-md bg-[#0b0c10] border border-white/12 font-mono text-[11px] leading-relaxed text-zinc-100 focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
              </section>
            )}

            {/* TAB 3: MOUSE & CONTROLLER */}
            {activeTab === 'mouse' && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Mouse &amp; Mobile Controller</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Tune mobile trackpad DPI, pointer acceleration, and local controller startup preferences.
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-[#16171d] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">Mouse DPI / Sensitivity</div>
                      <div className="text-[11px] text-zinc-400">Syncs immediately to connected phone trackpad (400–2400 DPI).</div>
                    </div>
                    <span className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/35 text-xs font-mono font-semibold text-emerald-300">
                      {draft.mouseDpi || 1200} DPI
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DPI_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, mouseDpi: preset }))}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold border cursor-pointer ${
                          (draft.mouseDpi || 1200) === preset
                            ? 'bg-emerald-500 text-emerald-950 border-emerald-400'
                            : 'bg-[#0f1014] text-zinc-300 border-white/12 hover:bg-white/10'
                        }`}
                      >
                        {preset} DPI
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={400}
                    max={2400}
                    step={100}
                    value={draft.mouseDpi || 1200}
                    onChange={(e) => setDraft((prev) => ({ ...prev, mouseDpi: Number(e.target.value) || 1200 }))}
                    className="studio-slider w-full"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#16171d] border border-white/10 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">Pointer Acceleration Curve</div>
                    <div className="text-[11px] text-zinc-400">Slow drags stay pixel-accurate; fast swipes travel smoothly across dual displays.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.pointerAcceleration !== false}
                    onChange={(e) => setDraft((prev) => ({ ...prev, pointerAcceleration: e.target.checked }))}
                    className="accent-emerald-500 w-4 h-4 shrink-0 cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-1.5">
                    <span className="text-xs font-semibold text-zinc-100">Preferred Controller Port</span>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={draft.controllerPort || 3000}
                      onChange={(e) => setDraft((prev) => ({ ...prev, controllerPort: Number(e.target.value) || 3000 }))}
                      className="w-full px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">Auto-Start Controller</div>
                      <div className="text-[10.5px] text-zinc-400">Wake native bridge when phone connects.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.controllerAutoStart !== false}
                      onChange={(e) => setDraft((prev) => ({ ...prev, controllerAutoStart: e.target.checked }))}
                      className="accent-[#E5A93C] w-4 h-4 shrink-0 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Controller Studio Manager (2-way synced with Phone Studio tab) */}
                <div className="p-4 rounded-lg bg-[#16171d] border border-white/10 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Controller Studio Tab Manager</h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Drag rows or use arrows to set the order on your phone&apos;s <strong>Studio</strong> tab. Changes sync live in both directions.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStudioLayoutDraft(DEFAULT_CONTROLLER_STUDIO_ITEMS.map((i) => ({ ...i })))}
                      className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/12 bg-[#0f1014] hover:bg-white/10 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Order
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                    {studioLayoutDraft.map((item, idx) => (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={() => setDragStudioIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragStudioIdx !== null && dragStudioIdx !== idx) {
                            moveStudioItem(dragStudioIdx, idx);
                          }
                          setDragStudioIdx(null);
                        }}
                        onDragEnd={() => setDragStudioIdx(null)}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                          item.visible
                            ? 'bg-[#0f1014] border-white/10 text-zinc-100'
                            : 'bg-[#0f1014]/50 border-white/5 text-zinc-500'
                        } ${dragStudioIdx === idx ? 'opacity-60 border-sky-400' : ''}`}
                      >
                        <GripVertical className="w-4 h-4 text-zinc-500 cursor-grab shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold truncate">{item.label}</span>
                            <span className="text-[9.5px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-zinc-400">
                              {item.kind === 'section' ? 'Section' : item.kind === 'custom' ? 'Custom' : 'Action'}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-zinc-400 truncate">
                            {item.subtitle || item.actionValue} · <span className="font-mono text-zinc-500">{item.actionType}:{item.actionValue}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveStudioItem(idx, idx - 1)}
                            title="Move up"
                            className="p-1 rounded border border-white/10 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === studioLayoutDraft.length - 1}
                            onClick={() => moveStudioItem(idx, idx + 1)}
                            title="Move down"
                            className="p-1 rounded border border-white/10 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStudioItemVisible(item.id)}
                            title={item.visible ? 'Hide on phone' : 'Show on phone'}
                            className={`p-1 rounded border cursor-pointer ${
                              item.visible
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                : 'border-white/10 bg-white/5 text-zinc-500'
                            }`}
                          >
                            {item.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          {item.kind === 'custom' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomStudioButton(item.id)}
                              title="Remove custom button"
                              className="p-1 rounded border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* + Add Custom Button */}
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-[#E5A93C]" />
                      Add Custom Button
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={newBtnLabel}
                        onChange={(e) => setNewBtnLabel(e.target.value)}
                        placeholder="Button Label (e.g. Export JPG)"
                        className="px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                      />
                      <select
                        value={newBtnType}
                        onChange={(e) => setNewBtnType(e.target.value as ControllerStudioActionType)}
                        className="px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                      >
                        <option value="voice">App / Voice Action</option>
                        <option value="combo">Shortcut Combo (ctrl:s)</option>
                        <option value="key">Single Key Tap (v)</option>
                      </select>
                      <input
                        type="text"
                        value={newBtnValue}
                        onChange={(e) => setNewBtnValue(e.target.value)}
                        placeholder={
                          newBtnType === 'combo'
                            ? 'e.g. ctrl+shift:s or ctrl:d'
                            : newBtnType === 'key'
                            ? 'e.g. v, enter, delete'
                            : 'e.g. new_sheet, clip_images'
                        }
                        className="px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs font-mono text-white"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newBtnSubtitle}
                          onChange={(e) => setNewBtnSubtitle(e.target.value)}
                          placeholder="Subtitle (optional)"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomStudioButton}
                          disabled={!newBtnLabel.trim() || !newBtnValue.trim()}
                          className="px-3 py-1.5 rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 4: VOICE COMMANDS & JSON RULES */}
            {activeTab === 'voice' && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-white">Voice Commands &amp; Editable JSON Rules</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Strict app-only scope: voice triggers execute exclusively inside RapidAlbum Studio.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const reset = DEFAULT_VOICE_COMMANDS.map((c) => ({ ...c, phrases: [...c.phrases] }));
                      setDraft((prev) => ({ ...prev, voice: { ...voiceState, commands: reset } }));
                      setVoiceJsonText(JSON.stringify(reset, null, 2));
                      setVoiceJsonError(null);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-white/12 bg-white/5 hover:bg-white/10 text-xs text-zinc-300"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#16171d] border border-white/10 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">Enable Voice Control on Phone Controller</div>
                      <div className="text-[10.5px] text-zinc-400">Default: Checked (recommended)</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={voiceState.enablePhoneMic !== false}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, voice: { ...voiceState, enablePhoneMic: e.target.checked } }))
                      }
                      className="accent-emerald-500 w-4 h-4 shrink-0 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#16171d] border border-white/10 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">Enable Voice Control on PC/Laptop Mic</div>
                      <div className="text-[10.5px] text-zinc-400">Default: Unchecked (optional)</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(voiceState.enablePcMic)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, voice: { ...voiceState, enablePcMic: e.target.checked } }))
                      }
                      className="accent-[#E5A93C] w-4 h-4 shrink-0 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">Voice Language Mode</div>
                    <div className="text-[10.5px] text-zinc-400">Supports Hinglish + Hindi + English trigger phrases.</div>
                  </div>
                  <select
                    value={voiceState.language || 'en-IN'}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        voice: { ...voiceState, language: e.target.value as 'en-IN' | 'hi-IN' | 'en-US' },
                      }))
                    }
                    className="px-3 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                  >
                    <option value="en-IN">Hinglish + English (en-IN)</option>
                    <option value="hi-IN">Hindi + Hinglish (hi-IN)</option>
                    <option value="en-US">English (en-US)</option>
                  </select>
                </div>

                {/* Quick + Add Command Builder */}
                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-100">+ Add Command</div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={newCmdLabel}
                      onChange={(e) => setNewCmdLabel(e.target.value)}
                      placeholder="Label (e.g. Quick Save)"
                      className="px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                    />
                    <select
                      value={newCmdAction}
                      onChange={(e) => setNewCmdAction(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                    >
                      {ACTION_OPTIONS.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newCmdPhrases}
                      onChange={(e) => setNewCmdPhrases(e.target.value)}
                      placeholder="Phrases (comma separated)"
                      className="px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/12 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddVoiceCommand}
                      disabled={!newCmdPhrases.trim()}
                      className="flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-emerald-950 text-xs font-semibold disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Rule
                    </button>
                  </div>

                  {/* Quick chip list */}
                  <div className="max-h-40 overflow-y-auto space-y-1 pt-1">
                    {voiceState.commands.map((cmd) => (
                      <div key={cmd.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#0f1014] border border-white/8 text-[11px]">
                        <div className="min-w-0 flex-1 truncate">
                          <span className="font-semibold text-white">{cmd.label}</span>
                          <span className="mx-1.5 text-zinc-600">→</span>
                          <span className="font-mono text-[#E5A93C] text-[10px]">{cmd.action}</span>
                          <span className="ml-2 text-zinc-400">[{cmd.phrases.join(', ')}]</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteVoiceCommand(cmd.id)}
                          className="p-1 text-zinc-500 hover:text-rose-400"
                          title="Delete rule"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Editable JSON Editor */}
                <div className="p-3.5 rounded-lg bg-[#16171d] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-100">Live Editable Voice Commands JSON</span>
                    {voiceJsonError ? (
                      <span className="text-[10.5px] text-rose-400">{voiceJsonError}</span>
                    ) : (
                      <span className="text-[10.5px] text-emerald-400">Valid JSON · {voiceState.commands.length} rules</span>
                    )}
                  </div>
                  <textarea
                    value={voiceJsonText}
                    onChange={(e) => handleVoiceJsonChange(e.target.value)}
                    spellCheck={false}
                    className="w-full h-72 p-3 rounded-md bg-[#0b0c10] border border-white/12 font-mono text-[11px] leading-relaxed text-zinc-100 focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
              </section>
            )}

            {activeTab === 'performance' && (
              <section className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-white">Performance</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Configure memory allocation and graphics processor acceleration for large 12×36 300 DPI sheets and 100-tab workflows.
                  </p>
                </div>

                {/* Section A — Memory Usage */}
                <div className="p-4 rounded-xl bg-[#16171d] border border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                      Memory Usage
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-400">
                      Available RAM: <strong className="text-zinc-100">{sysInfo.totalMemMb} MB</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 bg-[#101116] px-3 py-2 rounded-lg border border-white/8">
                    <span>
                      Ideal Range (55%–72%):{' '}
                      <strong className="text-emerald-400 font-mono">
                        {sysInfo.idealMinMb} MB – {sysInfo.idealMaxMb} MB
                      </strong>
                    </span>
                    <span>
                      Free right now:{' '}
                      <strong className="text-zinc-200 font-mono">{sysInfo.freeMemMb} MB</strong>
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="text-xs text-zinc-200 font-medium">
                        Let RapidAlbum Studio use:
                      </label>
                      <input
                        type="number"
                        min={1024}
                        max={clampedMemMax}
                        step={256}
                        value={clampedMemMb}
                        onChange={(e) => {
                          const v = Math.round(Number(e.target.value));
                          if (Number.isFinite(v)) {
                            setPerfMemLimitMb(Math.min(clampedMemMax, Math.max(1024, v)));
                          }
                        }}
                        className="w-28 px-2.5 py-1 rounded bg-[#0c0d11] border border-white/15 font-mono text-xs text-white text-right focus:outline-none focus:border-[#E5A93C]"
                      />
                      <span className="text-xs text-zinc-400 font-mono">
                        MB <span className="text-[#E5A93C] font-semibold">({memPct}%)</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPerfMemLimitMb((v) => Math.max(1024, v - 512))}
                        title="Decrease RAM limit by 512 MB"
                        className="h-7 w-7 flex items-center justify-center rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-200 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={1024}
                        max={clampedMemMax}
                        step={128}
                        value={clampedMemMb}
                        onChange={(e) => setPerfMemLimitMb(Number(e.target.value))}
                        className="studio-slider flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => setPerfMemLimitMb((v) => Math.min(clampedMemMax, v + 512))}
                        title="Increase RAM limit by 512 MB"
                        className="h-7 w-7 flex items-center justify-center rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-200 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-zinc-500">
                      Saved permanently in rapid_settings.json. In the desktop app, heap changes apply fully on next launch.
                    </p>
                  </div>
                </div>

                {/* Section B — Graphic Processor Settings */}
                <div className="p-4 rounded-xl bg-[#16171d] border border-white/10 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                    Graphic Processor Settings
                  </h3>
                  <div className="px-3 py-2 rounded-lg bg-[#101116] border border-white/8 flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-400">Detected Graphics Processor</span>
                    <span className="font-mono text-zinc-100 truncate max-w-[65%]">
                      {sysInfo.gpuName}
                    </span>
                  </div>
                  <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={perfUseGpu}
                      onChange={(e) => setPerfUseGpu(e.target.checked)}
                      className="mt-0.5 accent-[#E5A93C] w-4 h-4 rounded"
                    />
                    <span className="space-y-0.5">
                      <span className="block text-xs font-medium text-zinc-100">
                        Use Graphics Processor
                      </span>
                      <span className="block text-[11px] text-zinc-400">
                        Enables hardware-accelerated GPU canvas compositing for smooth zooming, panning, and Free Transform at 60 FPS.
                      </span>
                    </span>
                  </label>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
