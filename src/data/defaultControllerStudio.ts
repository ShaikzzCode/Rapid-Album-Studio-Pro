export type ControllerStudioItemKind = 'section' | 'action' | 'custom';

export type ControllerStudioActionType = 'voice' | 'combo' | 'key' | 'hold_key' | 'builder_section' | 'layouts_section' | 'images_section';

export interface ControllerStudioItem {
  id: string;
  label: string;
  subtitle?: string;
  kind: ControllerStudioItemKind;
  visible: boolean;
  actionType: ControllerStudioActionType;
  actionValue: string; // voice action id, hotkey combo like 'ctrl:s', key like 'space', or section id
  accent?: 'default' | 'green' | 'amber' | 'sky';
}

export const DEFAULT_CONTROLLER_STUDIO_ITEMS: ControllerStudioItem[] = [
  {
    id: 'layout_builder',
    label: 'Layout Builder (1–9)',
    subtitle: 'Left / Right boxes · Stroke · Rounded',
    kind: 'section',
    visible: true,
    actionType: 'builder_section',
    actionValue: 'layout_builder',
    accent: 'amber',
  },
  {
    id: 'new_sheet',
    label: 'New Sheet',
    subtitle: 'Auto-create sheet',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'new_sheet',
    accent: 'green',
  },
  {
    id: 'change_bg',
    label: 'Change BG',
    subtitle: 'Random background',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'change_bg',
    accent: 'default',
  },
  {
    id: 'magic_box',
    label: 'Magic Box',
    subtitle: 'RAPID_CLIP_BOX',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'magic_box',
    accent: 'amber',
  },
  {
    id: 'magic_box_v',
    label: 'Magic Box V',
    subtitle: 'RAPID_CLIP_BOX_V',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'magic_box_v',
    accent: 'default',
  },
  {
    id: 'save_psd',
    label: 'Save Sheet',
    subtitle: 'Ctrl + S',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'save_sheet',
    accent: 'default',
  },
  {
    id: 'auto_album',
    label: 'Auto Album',
    subtitle: 'Open Auto Album',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'auto_album',
    accent: 'default',
  },
  {
    id: 'share',
    label: 'Share',
    subtitle: '120-DPI clipboard JPG',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'share',
    accent: 'sky',
  },
  {
    id: 'undo',
    label: 'Undo',
    subtitle: 'Ctrl + Z',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'undo',
    accent: 'default',
  },
  {
    id: 'free_transform',
    label: 'Free Transform',
    subtitle: 'Ctrl + T',
    kind: 'action',
    visible: true,
    actionType: 'voice',
    actionValue: 'free_transform',
    accent: 'default',
  },
  {
    id: 'hold_space_pan',
    label: 'Hold Space Pan',
    subtitle: 'Press & hold to pan',
    kind: 'action',
    visible: true,
    actionType: 'hold_key',
    actionValue: 'space',
    accent: 'default',
  },
];

export function normalizeControllerStudioLayout(input: unknown): ControllerStudioItem[] {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_CONTROLLER_STUDIO_ITEMS.map((item) => ({ ...item }));
  }
  const seen = new Set<string>();
  const out: ControllerStudioItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Partial<ControllerStudioItem>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : '';
    if (!id || !label || seen.has(id)) continue;
    // Completely remove deprecated Loaded Layouts and Images & Clip sections from saved layouts
    if (
      id === 'loaded_layouts' ||
      id === 'images_clip' ||
      obj.actionType === 'layouts_section' ||
      obj.actionType === 'images_section'
    ) continue;
    seen.add(id);
    const kind = obj.kind === 'section' || obj.kind === 'custom' ? obj.kind : 'action';
    const validActionTypes: ControllerStudioActionType[] = [
      'voice',
      'combo',
      'key',
      'hold_key',
      'builder_section',
      'layouts_section',
      'images_section',
    ];
    let actionType: ControllerStudioActionType = validActionTypes.includes(obj.actionType as ControllerStudioActionType)
      ? (obj.actionType as ControllerStudioActionType)
      : 'voice';
    let actionValue = typeof obj.actionValue === 'string' ? obj.actionValue.trim().slice(0, 120) : id;
    // Migrate legacy OS-combo studio triggers to reliable app-level voice actions
    if (id === 'save_psd' && actionType === 'combo') {
      actionType = 'voice';
      actionValue = 'save_sheet';
    } else if (id === 'undo' && actionType === 'combo') {
      actionType = 'voice';
      actionValue = 'undo';
    } else if (id === 'free_transform' && actionType === 'combo') {
      actionType = 'voice';
      actionValue = 'free_transform';
    }
    out.push({
      id,
      label: label.slice(0, 60),
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.slice(0, 80) : '',
      kind,
      visible: obj.visible !== false,
      actionType,
      actionValue,
      accent:
        obj.accent === 'green' || obj.accent === 'amber' || obj.accent === 'sky'
          ? obj.accent
          : 'default',
    });
  }
  // Ensure built-in sections/actions aren't silently lost after an update
  for (const def of DEFAULT_CONTROLLER_STUDIO_ITEMS) {
    if (!seen.has(def.id)) {
      out.push({ ...def });
    }
  }
  return out;
}
