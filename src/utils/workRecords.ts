import { AlbumSheet } from '../types/album';
import { WorkRecordEntry } from '../types/electron';

const LEGACY_STORAGE_KEY = 'rapid_work_records_json_v1';
const MONTHLY_KEY_PREFIX = 'rapid_records_';
const MONTHLY_KEY_RE = /^rapid_records_(\d{4}-\d{2})$/;
const MAX_RECORDS_PER_MONTH = 5000;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getMonthKey(ts: number): string {
  const d = new Date(Number.isFinite(ts) ? ts : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getMonthLabel(ym: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(ym || '');
  if (!match) return ym || 'Archive';
  const idx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  return `${MONTH_NAMES[idx]} ${match[1]}`;
}

export function getMonthlyRecordFileName(ts: number): string {
  return `rapid_records_${getMonthKey(ts)}.json`;
}

export function formatReadableDateTime(ts: number): { date: string; time: string } {
  const d = new Date(ts);
  const date = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return { date, time };
}

export function collectUsedImageFilenames(sheet: AlbumSheet): string[] {
  const seen = new Set<string>();
  const add = (raw?: string | null) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    if (/^background$/i.test(clean)) return;
    seen.add(clean);
  };

  for (const layer of sheet.layers) {
    if (layer.clippedPhoto?.photoName) {
      add(layer.clippedPhoto.photoName);
    }
    if (layer.type === 'image' && (layer.sourcePhotoId || layer.imageSrc)) {
      add(layer.name);
    }
  }
  return Array.from(seen);
}

function listLocalMonthlyKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && MONTHLY_KEY_RE.test(k)) {
        keys.push(k);
      }
    }
  } catch {
    // ignore
  }
  return keys.sort().reverse();
}

function readLocalMonth(ym: string): WorkRecordEntry[] {
  try {
    const raw = localStorage.getItem(`${MONTHLY_KEY_PREFIX}${ym}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkRecordEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalMonth(ym: string, records: WorkRecordEntry[]): void {
  try {
    localStorage.setItem(
      `${MONTHLY_KEY_PREFIX}${ym}`,
      JSON.stringify(records.slice(0, MAX_RECORDS_PER_MONTH))
    );
  } catch {
    // ignore storage quota errors
  }
}

function readAllLocalRecords(): { records: WorkRecordEntry[]; files: string[] } {
  const keys = listLocalMonthlyKeys();
  const files: string[] = [];
  const merged: WorkRecordEntry[] = [];
  const seenIds = new Set<string>();

  for (const key of keys) {
    const match = MONTHLY_KEY_RE.exec(key);
    const ym = match ? match[1] : '';
    const fileName = `rapid_records_${ym}.json`;
    files.push(fileName);
    const rows = readLocalMonth(ym);
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      if (r.id && seenIds.has(r.id)) continue;
      if (r.id) seenIds.add(r.id);
      merged.push({
        ...r,
        recordFile: r.recordFile || fileName,
        monthLabel: r.monthLabel || getMonthLabel(ym),
      });
    }
  }

  // Backward-compatible read of legacy single backup key
  try {
    const rawLegacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawLegacy) {
      const parsed = JSON.parse(rawLegacy);
      if (Array.isArray(parsed)) {
        for (const r of parsed as WorkRecordEntry[]) {
          if (!r || typeof r !== 'object') continue;
          if (r.id && seenIds.has(r.id)) continue;
          if (r.id) seenIds.add(r.id);
          const ym = getMonthKey(r.timestamp);
          const fileName = `rapid_records_${ym}.json`;
          if (!files.includes(fileName)) files.push(fileName);
          merged.push({
            ...r,
            recordFile: r.recordFile || fileName,
            monthLabel: r.monthLabel || getMonthLabel(ym),
          });
        }
      }
    }
  } catch {
    // ignore
  }

  merged.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
  files.sort().reverse();
  return { records: merged, files };
}

function syncLocalPartitionsFromRecords(records: WorkRecordEntry[]): void {
  const byMonth = new Map<string, WorkRecordEntry[]>();
  for (const r of records) {
    const ym = getMonthKey(r.timestamp);
    const arr = byMonth.get(ym) || [];
    arr.push({
      ...r,
      recordFile: r.recordFile || `rapid_records_${ym}.json`,
      monthLabel: r.monthLabel || getMonthLabel(ym),
    });
    byMonth.set(ym, arr);
  }
  byMonth.forEach((rows, ym) => {
    writeLocalMonth(ym, rows);
  });
}

export async function loadWorkRecords(): Promise<{
  records: WorkRecordEntry[];
  filePath: string;
  files: string[];
}> {
  if (window.rapidElectron?.loadWorkRecords) {
    try {
      const res = await window.rapidElectron.loadWorkRecords();
      if (res && Array.isArray(res.records)) {
        syncLocalPartitionsFromRecords(res.records);
        const derivedFiles =
          Array.isArray(res.files) && res.files.length > 0
            ? res.files
            : Array.from(
                new Set(
                  res.records.map(
                    (r) => r.recordFile || getMonthlyRecordFileName(r.timestamp)
                  )
                )
              )
                .sort()
                .reverse();
        return {
          records: res.records,
          filePath: res.filePath || 'userData/rapid_records_*.json',
          files: derivedFiles,
        };
      }
    } catch {
      // fall through to local monthly backups
    }
  }
  const { records, files } = readAllLocalRecords();
  return {
    records,
    filePath: 'Browser Storage (rapid_records_YYYY-MM.json)',
    files,
  };
}

export async function appendWorkRecord(input: {
  sheet: AlbumSheet;
  loadedFolderName: string | null;
  action: WorkRecordEntry['action'];
  savedSheetName?: string;
  filePath?: string;
}): Promise<WorkRecordEntry> {
  const now = Date.now();
  const ym = getMonthKey(now);
  const recordFile = `rapid_records_${ym}.json`;
  const monthLabel = getMonthLabel(ym);
  const { date, time } = formatReadableDateTime(now);
  const rawName = (input.savedSheetName || input.sheet.title || 'Untitled').trim();
  const sheetName =
    /\.psd$/i.test(rawName) || input.action === 'export-jpg' ? rawName : `${rawName}.psd`;

  const entry: WorkRecordEntry = {
    id: `rec-${now}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    date,
    time,
    loadedFolderName: (input.loadedFolderName || 'Local / Unset').trim(),
    sheetName,
    filePath: input.filePath || input.sheet.filePath,
    action: input.action,
    usedImages: collectUsedImageFilenames(input.sheet),
    recordFile,
    monthLabel,
  };

  const monthExisting = readLocalMonth(ym);
  writeLocalMonth(ym, [entry, ...monthExisting.filter((r) => r.id !== entry.id)]);

  if (window.rapidElectron?.appendWorkRecord) {
    try {
      await window.rapidElectron.appendWorkRecord(entry);
    } catch {
      // local monthly backup already saved
    }
  }
  return entry;
}

export async function clearAllWorkRecords(): Promise<void> {
  for (const key of listLocalMonthlyKeys()) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (window.rapidElectron?.clearWorkRecords) {
    try {
      await window.rapidElectron.clearWorkRecords();
    } catch {
      // ignore
    }
  }
}

export function exportWorkRecordsJson(records: WorkRecordEntry[]): void {
  const blob = new Blob([JSON.stringify(records, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rapid_records_${getMonthKey(Date.now())}_all.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}
