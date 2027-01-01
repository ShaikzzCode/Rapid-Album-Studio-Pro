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
    data: string | ArrayBuffer | Uint8Array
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
  getSystemInfo?: () => Promise<{
    totalMemMb: number;
    freeMemMb: number;
    idealMinMb: number;
    idealMaxMb: number;
    gpuName?: string;
    platform?: string;
  }>;
  getSystemPerformance?: () => Promise<{
    totalMemMb: number;
    freeMemMb: number;
    idealMinMb: number;
    idealMaxMb: number;
    gpuName?: string;
    platform?: string;
  }>;
  trackThumbDir?: (dirPath: string) => Promise<{ ok: boolean; thumbDir?: string }>;
  generateThumbsBatch?: (args: {
    dir: string;
    items: Array<{ name: string; mtime: number; size: number }>;
    maxSize?: number;
  }) => Promise<{
    ok: boolean;
    dir?: string;
    concurrency?: number;
    ready: Record<string, string>;
    remaining: Array<{ name: string; mtime: number; size: number }>;
    processedCount?: number;
    total?: number;
    error?: string;
  }>;
  onThumbsProgress?: (cb: (progress: { done: number; total: number }) => void) => () => void;
  listRapidWorkPsds?: (dirPath: string) => Promise<{
    ok: boolean;
    rapidWorkDir: string;
    files: Array<{ name: string; path: string; size: number; mtime: number }>;
    error?: string;
  }>;
  detectPhotoshopPath?: (customPath?: string) => Promise<{ ok: boolean; path: string; platform: string }>;
  enterPhotoshopMode?: (opts?: { exePath?: string }) => Promise<{
    ok: boolean;
    launched?: boolean;
    exePath?: string;
    platform?: string;
    error?: string;
  }>;
  exitPhotoshopMode?: () => Promise<{ ok: boolean; error?: string }>;
  setIgnoreMouseEvents?: (ignore: boolean) => Promise<{ ok: boolean }>;
  runPhotoshopCommand?: (payload: Record<string, unknown>) => Promise<{
    ok: boolean;
    error?: string;
    usedPaths?: string[];
    clippedPaths?: string[];
    created?: string[];
    doc?: {
      hasDoc: boolean;
      name: string;
      width: number;
      height: number;
      dpi: number;
      layerCount: number;
      activeLayerName: string;
    };
  }>;
  minimizeWindow?: () => Promise<{ ok: boolean }>;
  toggleMaximizeWindow?: () => Promise<{ ok: boolean; maximized?: boolean }>;
  closeWindow?: () => Promise<{ ok: boolean }>;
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
