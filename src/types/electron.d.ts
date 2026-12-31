export interface RapidElectronDialogFilter {
  name: string;
  extensions: string[];
}

export interface WorkRecordEntry {
  id: string;
  timestamp: number;
  date: string;
  time: string;
  loadedFolderName: string;
  sheetName: string;
  filePath?: string;
  action: 'save' | 'save-as' | 'export-psd' | 'export-jpg';
  usedImages: string[];
  recordFile?: string;
  monthLabel?: string;
}

export interface RapidElectronBridge {
  isElectron?: boolean;
  openFolderDialog: (opts?: {
    title?: string;
    memoryKey?: string;
    defaultPath?: string;
  }) => Promise<string | null>;
  openFilesDialog: (opts?: {
    title?: string;
    memoryKey?: string;
    defaultPath?: string;
    multiple?: boolean;
    filters?: RapidElectronDialogFilter[];
  }) => Promise<string[]>;
  saveFileDialog: (opts?: {
    title?: string;
    memoryKey?: string;
    defaultDir?: string;
    defaultName?: string;
    filters?: RapidElectronDialogFilter[];
  }) => Promise<string | null>;
  writeFile: (
    filePath: string,
    data: ArrayBuffer | Uint8Array
  ) => Promise<{ ok: boolean; filePath?: string; bytes?: number; error?: string }>;
  saveBinary?: (
    filePath: string,
    data: ArrayBuffer | Uint8Array
  ) => Promise<{ ok: boolean; filePath?: string; bytes?: number; error?: string }>;
  listFiles?: (
    dirPath: string,
    extensions?: string[]
  ) => Promise<Array<{ name: string; path: string; size: number }>>;
  readFile?: (
    filePath: string
  ) => Promise<{ ok: boolean; data?: Uint8Array; error?: string }>;
  openPath?: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  copyImageToClipboard?: (
    data: ArrayBuffer | Uint8Array
  ) => Promise<{ ok: boolean; error?: string }>;
  confirmExit?: () => Promise<{ ok: boolean }>;
  onCloseRequested?: (cb: () => void) => () => void;
  loadWorkRecords: () => Promise<{ filePath: string; files?: string[]; records: WorkRecordEntry[] }>;
  appendWorkRecord: (
    record: WorkRecordEntry
  ) => Promise<{ ok: boolean; filePath?: string; count?: number; error?: string }>;
  clearWorkRecords: () => Promise<{ ok: boolean; filePath?: string }>;
  openSplitImagesWindow: (bounds?: { width?: number; height?: number }) => Promise<{
    ok: boolean;
    alreadyOpen?: boolean;
  }>;
  closeSplitImagesWindow: () => Promise<{ ok: boolean }>;
  sendSplitImagesState: (state: unknown) => void;
  sendSplitImagesAction: (action: unknown) => void;
  onSplitImagesState: (cb: (state: unknown) => void) => () => void;
  onSplitImagesAction: (cb: (action: unknown) => void) => () => void;
  onSplitImagesClosed: (cb: () => void) => () => void;
  controllerStatus?: () => Promise<ControllerBridgeStatus>;
  controllerStart?: () => Promise<ControllerBridgeStatus>;
  controllerStop?: () => Promise<ControllerBridgeStatus>;
  controllerSetMode?: (mode: 'pc' | 'studio') => Promise<ControllerBridgeStatus>;
  controllerReleaseKeys?: () => Promise<ControllerBridgeStatus>;
  loadAppSettings?: () => Promise<RapidDiskSettings | null>;
  saveAppSettings?: (
    patch: Partial<RapidDiskSettings>
  ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
}

export interface RapidDiskSettings {
  studioSettings?: Record<string, unknown>;
  randomBg?: boolean;
  exportDir?: string;
  thumbSize?: number;
  updatedAt?: number;
}

export interface ControllerBridgeStatus {
  running: boolean;
  ready: boolean;
  mode: 'pc' | 'studio';
  isWindows: boolean;
  platform: string;
  heldModifiers: string[];
  heldMouseButtons: string[];
  lastError: string | null;
}

declare global {
  interface Window {
    rapidElectron?: RapidElectronBridge;
  }
}

export {};
