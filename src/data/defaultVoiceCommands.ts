import { VoiceCommandRule, VoiceSettings } from '../types/album';

export const DEFAULT_VOICE_COMMANDS: VoiceCommandRule[] = [
  {
    id: 'new_sheet',
    label: 'New Sheet (Auto-Create)',
    action: 'new_sheet',
    phrases: ['new sheet', 'new sheet banao', 'nayi sheet banao', 'create new sheet', 'ek nayi sheet'],
    enabled: true,
    description: 'Opens Ctrl+N and auto-submits Create Sheet using saved Random BG.',
  },
  {
    id: 'change_bg',
    label: 'Change Background',
    action: 'change_bg',
    phrases: ['change background', 'background badlo', 'change bg', 'bg change karo', 'bg badlo'],
    enabled: true,
    description: 'Applies a random background from loaded Backgrounds folder.',
  },
  {
    id: 'open_images',
    label: 'Open Images & Focus First',
    action: 'open_images',
    phrases: ['open images', 'open photos', 'images section kholo', 'images me jao', 'photos kholo'],
    enabled: true,
    description: 'Switches bottom dock to Images tab and focuses the 1st image.',
  },
  {
    id: 'img_select_range',
    label: 'Select N Images from Anchor',
    action: 'img_select_range',
    phrases: ['select {N} from there', 'yaha se {N} select karo', 'select {N} images'],
    enabled: true,
    description: 'Selects N consecutive images starting from Shift anchor (e.g. "select 5 from there").',
  },
  {
    id: 'img_shift_hold',
    label: 'Sticky Shift Anchor',
    action: 'img_shift_hold',
    phrases: ['shift hold', 'shift'],
    enabled: true,
    description: 'Sets sticky Shift selection anchor on the currently focused image.',
  },
  {
    id: 'img_ctrl_hold',
    label: 'Sticky Ctrl Multi-Select',
    action: 'img_ctrl_hold',
    phrases: ['control', 'ctrl'],
    enabled: true,
    description: 'Activates sticky Ctrl multi-select cursor mode in Images tab.',
  },
  {
    id: 'img_release_keys',
    label: 'Release Sticky Keys / Clear',
    action: 'img_release_keys',
    phrases: ['release keys', 'clear selection'],
    enabled: true,
    description: 'Releases sticky Shift/Ctrl voice mode and clears selection.',
  },
  {
    id: 'next_sheet',
    label: 'Next Sheet Tab',
    action: 'next_sheet',
    phrases: ['next sheet', 'agli sheet'],
    enabled: true,
    description: 'Switches to the next open document tab.',
  },
  {
    id: 'prev_sheet',
    label: 'Previous Sheet Tab',
    action: 'prev_sheet',
    phrases: ['previous sheet', 'pichli sheet'],
    enabled: true,
    description: 'Switches to the previous open document tab.',
  },
  {
    id: 'layout_builder',
    label: 'Layout Builder (Left/Right 1–9)',
    action: 'layout_builder',
    phrases: [
      'left {N} boxes',
      'left me {N} box',
      'left {N}',
      'right {N} boxes',
      'right me {N} box',
      'right {N}',
    ],
    enabled: true,
    description: 'Builds 1–9 clip boxes on Left or Right side (e.g. "left 4 boxes").',
  },
  {
    id: 'clip_images',
    label: 'Clip Selected Images (Serial)',
    action: 'clip_images',
    phrases: ['clip images', 'images clip karo', 'clip selected', 'box me dalo', 'clip'],
    enabled: true,
    description: 'Clips selected images into target boxes Left-to-Right in serial order.',
  },
  {
    id: 'magic_box_v',
    label: 'Magic Box Vertical',
    action: 'magic_box_v',
    phrases: ['magic box vertical', 'magic box v'],
    enabled: true,
    description: 'Renames selected layer to RAPID_CLIP_BOX_V.',
  },
  {
    id: 'magic_box',
    label: 'Magic Box',
    action: 'magic_box',
    phrases: ['magic box'],
    enabled: true,
    description: 'Renames selected layer to RAPID_CLIP_BOX.',
  },
  {
    id: 'move_tool',
    label: 'Move Tool (V)',
    action: 'move_tool',
    phrases: ['images move', 'move images', 'move tool'],
    enabled: true,
    description: 'Activates Move Tool (V).',
  },
  {
    id: 'free_transform',
    label: 'Free Transform (Ctrl+T)',
    action: 'free_transform',
    phrases: ['free transform', 'transform'],
    enabled: true,
    description: 'Activates Free Transform on selected layer.',
  },
  {
    id: 'apply_enter',
    label: 'Apply / OK (Enter)',
    action: 'apply_enter',
    phrases: ['apply', 'ok', 'done'],
    enabled: true,
    description: 'Confirms active transform or modal.',
  },
  {
    id: 'cancel_esc',
    label: 'Cancel (Esc)',
    action: 'cancel_esc',
    phrases: ['cancel'],
    enabled: true,
    description: 'Cancels active transform or selection.',
  },
  {
    id: 'undo',
    label: 'Undo (Ctrl+Z)',
    action: 'undo',
    phrases: ['undo', 'wapas'],
    enabled: true,
    description: 'Undoes the last action.',
  },
  {
    id: 'save_sheet',
    label: 'Save Sheet (Ctrl+S)',
    action: 'save_sheet',
    phrases: ['save sheet', 'save karo', 'save'],
    enabled: true,
    description: 'Saves the active sheet.',
  },
  {
    id: 'share',
    label: 'Share 120-DPI Preview',
    action: 'share',
    phrases: ['share karo', 'share'],
    enabled: true,
    description: 'Copies 120-DPI flattened sheet JPG to clipboard.',
  },
  {
    id: 'auto_album',
    label: 'Open Auto Album Sheets',
    action: 'auto_album',
    phrases: ['auto album'],
    enabled: true,
    description: 'Opens the Auto Album Sheets setup modal.',
  },
  {
    id: 'img_next',
    label: 'Focus Next Image',
    action: 'img_next',
    phrases: ['next', 'agla'],
    enabled: true,
    description: 'Moves focus cursor to next image without selecting it.',
  },
  {
    id: 'img_prev',
    label: 'Focus Previous Image',
    action: 'img_prev',
    phrases: ['back', 'previous', 'pichla'],
    enabled: true,
    description: 'Moves focus cursor to previous image without selecting it.',
  },
  {
    id: 'img_deselect_current',
    label: 'Deselect Focused Image',
    action: 'img_deselect_current',
    phrases: ['deselect', 'unselect', 'hatao'],
    enabled: true,
    description: 'Removes focused image from selection (or deletes when outside Images).',
  },
  {
    id: 'img_select_current',
    label: 'Select Focused Image',
    action: 'img_select_current',
    phrases: ['select karo', 'select'],
    enabled: true,
    description: 'Toggles or adds the currently focused image to selection.',
  },
  {
    id: 'delete_layer',
    label: 'Delete Layer',
    action: 'delete_layer',
    phrases: ['delete layer', 'layer delete', 'delete'],
    enabled: true,
    description: 'Deletes the currently selected layer(s).',
  },
];

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  enablePhoneMic: true,
  enablePcMic: false,
  language: 'en-IN',
  commands: DEFAULT_VOICE_COMMANDS,
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  do: 2,
  दो: 2,
  three: 3,
  teen: 3,
  तीन: 3,
  four: 4,
  char: 4,
  chaar: 4,
  चार: 4,
  five: 5,
  panch: 5,
  paanch: 5,
  पांच: 5,
  पाँच: 5,
  six: 6,
  chhe: 6,
  che: 6,
  छह: 6,
  seven: 7,
  saat: 7,
  सात: 7,
  eight: 8,
  aath: 8,
  आठ: 8,
  nine: 9,
  nau: 9,
  नौ: 9,
  ten: 10,
  das: 10,
  दस: 10,
};

export interface MatchedVoiceCommand {
  rule: VoiceCommandRule;
  action: string;
  transcript: string;
  count?: number;
  side?: 'left' | 'right';
}

export function normalizeVoiceText(raw: string): string {
  let s = String(raw || '')
    .toLowerCase()
    .replace(/[.,!?;:"'`()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Convert Hindi/English spoken numbers to digits for clean parameter extraction
  const tokens = s.split(' ').map((tok) => {
    if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, tok)) {
      return String(WORD_NUMBERS[tok]);
    }
    return tok;
  });
  s = tokens.join(' ');
  return s;
}

export function matchVoiceCommand(
  rawTranscript: string,
  rules: VoiceCommandRule[] = DEFAULT_VOICE_COMMANDS
): MatchedVoiceCommand | null {
  const norm = normalizeVoiceText(rawTranscript);
  if (!norm) return null;

  const activeRules = (Array.isArray(rules) ? rules : DEFAULT_VOICE_COMMANDS).filter(
    (r) => r && r.enabled !== false && Array.isArray(r.phrases) && r.phrases.length > 0
  );

  // 1) Dynamic parameterized matches first ({N}, left/right)
  for (const rule of activeRules) {
    for (const rawPhrase of rule.phrases) {
      const pNorm = normalizeVoiceText(rawPhrase).replace(/\{n\}/gi, '(\\d+)');
      if (rawPhrase.includes('{N}') || rawPhrase.includes('{n}')) {
        try {
          const re = new RegExp(`(?:^|\\s)${pNorm}(?:\\s|$)`, 'i');
          const m = re.exec(norm);
          if (m) {
            const count = m[1] ? Math.max(1, Math.min(99, parseInt(m[1], 10))) : undefined;
            const side: 'left' | 'right' | undefined = /\bleft\b/i.test(pNorm)
              ? 'left'
              : /\bright\b/i.test(pNorm)
              ? 'right'
              : undefined;
            return { rule, action: rule.action, transcript: rawTranscript, count, side };
          }
        } catch {
          // ignore invalid regex pattern
        }
      }
    }
  }

  // Fallback natural extraction for layout builder ("left 4", "right me 6 box")
  const layoutRule = activeRules.find((r) => r.action === 'layout_builder');
  if (layoutRule) {
    const lm = /\b(left|right)\s+(?:me\s+)?([1-9])(?:\s+box(?:es)?)?\b/i.exec(norm);
    if (lm) {
      return {
        rule: layoutRule,
        action: 'layout_builder',
        transcript: rawTranscript,
        side: lm[1].toLowerCase() === 'left' ? 'left' : 'right',
        count: parseInt(lm[2], 10),
      };
    }
  }

  // Fallback natural extraction for "select N from there / select N images / yaha se N select"
  const rangeRule = activeRules.find((r) => r.action === 'img_select_range');
  if (rangeRule) {
    const rm =
      /\b(?:select\s+(\d{1,2})\s+(?:from\s+there|images?|photos?)|yaha\s+se\s+(\d{1,2})\s+select)\b/i.exec(
        norm
      );
    if (rm) {
      const n = parseInt(rm[1] || rm[2] || '1', 10);
      return {
        rule: rangeRule,
        action: 'img_select_range',
        transcript: rawTranscript,
        count: Math.max(1, Math.min(99, n)),
      };
    }
  }

  // 2) Exact/substring static phrases — prefer longest matching phrase so "magic box v" beats "magic box"
  let best: { rule: VoiceCommandRule; len: number; exact: boolean } | null = null;
  for (const rule of activeRules) {
    for (const rawPhrase of rule.phrases) {
      if (rawPhrase.includes('{N}') || rawPhrase.includes('{n}')) continue;
      const pNorm = normalizeVoiceText(rawPhrase);
      if (!pNorm) continue;
      const exact = norm === pNorm;
      const contains =
        exact || new RegExp(`(?:^|\\s)${pNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`).test(norm);
      if (!contains) continue;
      if (
        !best ||
        (exact && !best.exact) ||
        (exact === best.exact && pNorm.length > best.len)
      ) {
        best = { rule, len: pNorm.length, exact };
      }
    }
  }

  if (best) {
    return { rule: best.rule, action: best.rule.action, transcript: rawTranscript };
  }

  return null;
}
