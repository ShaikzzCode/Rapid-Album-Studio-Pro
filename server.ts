import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { promisify } from 'node:util';
import express, { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import selfsigned from 'selfsigned';
import { readPsd } from 'ag-psd';
import { getControllerHtml } from './controllerPage';
import {
  DEFAULT_CONTROLLER_STUDIO_ITEMS,
  normalizeControllerStudioLayout,
  type ControllerStudioItem,
} from './src/data/defaultControllerStudio';

interface NativeMouseBridgeLike {
  start: () => BridgeStatus;
  stop: () => BridgeStatus;
  releaseAll: () => BridgeStatus;
  setMode: (mode: 'pc' | 'studio') => BridgeStatus;
  move: (dx: number, dy: number) => boolean;
  mouseButton: (btn: 'left' | 'right' | 'middle', action: 'down' | 'up' | 'click' | 'dblclick') => boolean;
  wheel: (dy: number, dx?: number) => boolean;
  key: (keyName: string, action?: 'down' | 'up' | 'tap') => boolean;
  combo: (mods: string[], keyName: string) => boolean;
  getStatus: () => BridgeStatus;
}

interface BridgeStatus {
  running: boolean;
  ready: boolean;
  mode: 'pc' | 'studio';
  isWindows: boolean;
  platform: string;
  heldModifiers: string[];
  heldMouseButtons: string[];
  lastError: string | null;
}

interface LanInterfaceInfo {
  name: string;
  address: string;
  priority: number;
}

const VIRTUAL_ADAPTER_PATTERN =
  /vmware|virtualbox|vbox|vethernet|hyper-v|wsl|zerotier|tailscale|docker|virbr|hamachi|radmin|npcap|loopback|tunnel|teredo|isatap/i;

function isValidLanIpv4(ip: string): boolean {
  if (!ip || typeof ip !== 'string') return false;
  if (ip.startsWith('127.') || ip.startsWith('169.254.')) return false;
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function getIpv4Priority(ip: string, adapterName: string): number {
  const parts = ip.split('.').map(Number);
  const isWifiOrHotspot = /wi-?fi|wlan|wireless|hotspot|local area connection\*/i.test(adapterName);
  const bonus = isWifiOrHotspot ? 0 : 1;
  if (parts[0] === 192 && parts[1] === 168) return 0 + bonus;
  if (parts[0] === 10) return 2 + bonus;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return 4 + bonus;
  return 10 + bonus;
}

function getLanIpv4Interfaces(): LanInterfaceInfo[] {
  const nets = os.networkInterfaces();
  const seen = new Set<string>();
  const results: LanInterfaceInfo[] = [];

  for (const name of Object.keys(nets)) {
    if (VIRTUAL_ADAPTER_PATTERN.test(name)) continue;
    const list = nets[name];
    if (!Array.isArray(list)) continue;
    for (const net of list) {
      const fam = String(net.family);
      if ((fam !== 'IPv4' && fam !== '4') || net.internal) continue;
      const addr = String(net.address || '').trim();
      if (!isValidLanIpv4(addr)) continue;
      if (seen.has(addr)) continue;
      seen.add(addr);
      results.push({
        name,
        address: addr,
        priority: getIpv4Priority(addr, name),
      });
    }
  }

  return results.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
}

const SERVER_VK_MAP: Record<string, number> = {
  shift: 0x10,
  ctrl: 0x11,
  control: 0x11,
  alt: 0x12,
  v: 0x56,
  u: 0x55,
  t: 0x54,
  z: 0x5a,
  s: 0x53,
  c: 0x43,
  x: 0x58,
  a: 0x41,
  d: 0x44,
  y: 0x59,
  p: 0x50,
  enter: 0x0d,
  return: 0x0d,
  esc: 0x1b,
  escape: 0x1b,
  delete: 0x2e,
  del: 0x2e,
  backspace: 0x08,
  tab: 0x09,
  space: 0x20,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
};

const STANDALONE_PS_BRIDGE = `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Continue'
Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class RapidNativeInput {
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll", SetLastError = true)] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll", SetLastError = true)] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
    [DllImport("user32.dll", SetLastError = true)] public static extern void keybd_event(byte vk, byte scan, uint f, UIntPtr e);
    public const uint LD=0x0002, LU=0x0004, RD=0x0008, RU=0x0010, MD=0x0020, MU=0x0040, WH=0x0800, HWH=0x01000, KU=0x0002;
    public static void Move(int dx, int dy) {
        POINT p;
        if (!GetCursorPos(out p)) return;
        SetCursorPos(p.X + dx, p.Y + dy);
    }
    public static void Btn(uint f, int data) { mouse_event(f, 0, 0, data, UIntPtr.Zero); }
    public static void Click(uint df, uint uf) { mouse_event(df,0,0,0,UIntPtr.Zero); System.Threading.Thread.Sleep(8); mouse_event(uf,0,0,0,UIntPtr.Zero); }
    public static void DblClick() { Click(LD, LU); System.Threading.Thread.Sleep(35); Click(LD, LU); }
    public static void KeyDown(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); }
    public static void KeyUp(byte vk) { keybd_event(vk, 0, KU, UIntPtr.Zero); }
    public static void KeyTap(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(12); keybd_event(vk, 0, KU, UIntPtr.Zero); }
}
'@
try { [RapidNativeInput]::SetProcessDPIAware() | Out-Null } catch {}
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($true) {
    $line = $reader.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line.Length -eq 0) { continue }
    $p = $line.Split(' ')
    $cmd = $p[0].ToUpperInvariant()
    if ($cmd -eq 'EXIT') { break }
    try {
        switch ($cmd) {
            'MOVE'        { if ($p.Length -ge 3) { [RapidNativeInput]::Move([int]$p[1], [int]$p[2]) } }
            'LEFTDOWN'    { [RapidNativeInput]::Btn([RapidNativeInput]::LD, 0) }
            'LEFTUP'      { [RapidNativeInput]::Btn([RapidNativeInput]::LU, 0) }
            'LEFTCLICK'   { [RapidNativeInput]::Click([RapidNativeInput]::LD, [RapidNativeInput]::LU) }
            'DBLCLICK'    { [RapidNativeInput]::DblClick() }
            'RIGHTDOWN'   { [RapidNativeInput]::Btn([RapidNativeInput]::RD, 0) }
            'RIGHTUP'     { [RapidNativeInput]::Btn([RapidNativeInput]::RU, 0) }
            'RIGHTCLICK'  { [RapidNativeInput]::Click([RapidNativeInput]::RD, [RapidNativeInput]::RU) }
            'MIDDLEDOWN'  { [RapidNativeInput]::Btn([RapidNativeInput]::MD, 0) }
            'MIDDLEUP'    { [RapidNativeInput]::Btn([RapidNativeInput]::MU, 0) }
            'MIDDLECLICK' { [RapidNativeInput]::Click([RapidNativeInput]::MD, [RapidNativeInput]::MU) }
            'WHEEL'       { if ($p.Length -ge 2) { [RapidNativeInput]::Btn([RapidNativeInput]::WH, [int]$p[1]) } }
            'HWHEEL'      { if ($p.Length -ge 2) { [RapidNativeInput]::Btn([RapidNativeInput]::HWH, [int]$p[1]) } }
            'KEYDOWN'     { if ($p.Length -ge 2) { [RapidNativeInput]::KeyDown([byte][int]$p[1]) } }
            'KEYUP'       { if ($p.Length -ge 2) { [RapidNativeInput]::KeyUp([byte][int]$p[1]) } }
            'KEYTAP'      { if ($p.Length -ge 2) { [RapidNativeInput]::KeyTap([byte][int]$p[1]) } }
            'REL'         { [RapidNativeInput]::KeyUp(0x10); [RapidNativeInput]::KeyUp(0x11); [RapidNativeInput]::KeyUp(0x12); [RapidNativeInput]::Btn([RapidNativeInput]::LU,0); [RapidNativeInput]::Btn([RapidNativeInput]::RU,0); [RapidNativeInput]::Btn([RapidNativeInput]::MU,0) }
        }
    } catch { [Console]::Error.WriteLine($_.Exception.Message) }
}
`;

function resolveServerVk(keyName: string): number | null {
  const s = String(keyName || '').trim().toLowerCase();
  if (!s) return null;
  if (Object.prototype.hasOwnProperty.call(SERVER_VK_MAP, s)) return SERVER_VK_MAP[s];
  if (/^0x[0-9a-f]+$/i.test(s)) {
    const n = parseInt(s, 16);
    return n >= 1 && n <= 254 ? n : null;
  }
  if (/^[a-z]$/.test(s)) return s.toUpperCase().charCodeAt(0);
  if (/^[0-9]$/.test(s)) return s.charCodeAt(0);
  return null;
}

function createStandaloneBridge(): NativeMouseBridgeLike {
  const isWindows = process.platform === 'win32';
  let running = true;
  let ready = !isWindows;
  let mode: 'pc' | 'studio' = 'pc';
  let lastError: string | null = null;
  let ps: ChildProcessWithoutNullStreams | null = null;
  let stdoutBuf = '';
  let pendingLines: string[] = [];
  let explicitlyStopped = false;
  const heldModifiers = new Set<string>();
  const heldMouseButtons = new Set<string>();

  const status = (): BridgeStatus => ({
    running,
    ready,
    mode,
    isWindows,
    platform: process.platform,
    heldModifiers: Array.from(heldModifiers),
    heldMouseButtons: Array.from(heldMouseButtons),
    lastError,
  });

  const spawnPs = () => {
    if (!isWindows) {
      running = true;
      ready = true;
      return;
    }
    if (ps && !ps.killed && !ps.stdin.destroyed) return;
    running = true;
    ready = false;
    try {
      const encoded = Buffer.from(STANDALONE_PS_BRIDGE, 'utf16le').toString('base64');
      console.log('[Controller Bridge] Spawning standalone Windows user32.dll helper...');
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
      );
      ps = child;
      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        let idx: number;
        while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (line === 'READY') {
            ready = true;
            console.log('[Controller Bridge] Standalone Windows helper READY (60fps)');
            const q = pendingLines;
            pendingLines = [];
            for (const cmd of q) {
              try {
                if (!child.stdin.destroyed) child.stdin.write(cmd + '\n');
              } catch {
                // ignore
              }
            }
          }
        }
      });
      child.stderr.on('data', (chunk) => {
        const msg = chunk.toString('utf8').trim();
        if (msg) {
          lastError = msg.slice(0, 300);
          console.error('[Controller Bridge Error]', lastError);
        }
      });
      child.on('exit', () => {
        if (ps === child) {
          ps = null;
          ready = false;
          running = false;
          heldModifiers.clear();
          heldMouseButtons.clear();
        }
      });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      ps = null;
      ready = false;
      running = false;
    }
  };

  const writeLine = (cmd: string, autoSpawn = true): boolean => {
    if (!isWindows) return true;
    if (autoSpawn && (!ps || ps.killed || ps.stdin.destroyed) && !explicitlyStopped) {
      spawnPs();
    }
    if (!ps || ps.stdin.destroyed) return false;
    if (!ready) {
      if (pendingLines.length < 180) pendingLines.push(cmd);
      return true;
    }
    try {
      ps.stdin.write(cmd + '\n');
      return true;
    } catch {
      ps = null;
      ready = false;
      if (autoSpawn && !explicitlyStopped) {
        spawnPs();
        pendingLines.push(cmd);
      }
      return false;
    }
  };

  return {
    start: () => {
      explicitlyStopped = false;
      spawnPs();
      return status();
    },
    stop: () => {
      explicitlyStopped = true;
      if (ps) {
        writeLine('REL', false);
        const proc = ps;
        ps = null;
        try {
          proc.stdin.write('EXIT\n');
        } catch {
          // ignore
        }
        setTimeout(() => {
          try {
            if (!proc.killed) proc.kill();
          } catch {
            // ignore
          }
        }, 150);
      }
      running = false;
      ready = !isWindows;
      pendingLines = [];
      heldModifiers.clear();
      heldMouseButtons.clear();
      return status();
    },
    releaseAll: () => {
      heldModifiers.clear();
      heldMouseButtons.clear();
      writeLine('REL', false);
      return status();
    },
    setMode: (next) => {
      mode = next === 'studio' ? 'studio' : 'pc';
      return status();
    },
    move: (dx, dy) => {
      explicitlyStopped = false;
      const ix = Math.max(-2000, Math.min(2000, Math.round(dx || 0)));
      const iy = Math.max(-2000, Math.min(2000, Math.round(dy || 0)));
      if (ix === 0 && iy === 0) return true;
      return writeLine(`MOVE ${ix} ${iy}`, true);
    },
    mouseButton: (btn, action) => {
      explicitlyStopped = false;
      const pfx = btn === 'right' ? 'RIGHT' : btn === 'middle' ? 'MIDDLE' : 'LEFT';
      if (action === 'down') {
        heldMouseButtons.add(btn);
        return writeLine(`${pfx}DOWN`, true);
      }
      if (action === 'up') {
        heldMouseButtons.delete(btn);
        return writeLine(`${pfx}UP`, true);
      }
      if (action === 'dblclick') return writeLine('DBLCLICK', true);
      return writeLine(`${pfx}CLICK`, true);
    },
    wheel: (dy, dx = 0) => {
      explicitlyStopped = false;
      const iy = Math.max(-2400, Math.min(2400, Math.round(dy || 0)));
      const ix = Math.max(-2400, Math.min(2400, Math.round(dx || 0)));
      if (iy !== 0) writeLine(`WHEEL ${iy}`, true);
      if (ix !== 0) writeLine(`HWHEEL ${ix}`, true);
      return true;
    },
    key: (keyName, action = 'tap') => {
      explicitlyStopped = false;
      const vk = resolveServerVk(keyName);
      if (vk == null) return false;
      const low = String(keyName || '').trim().toLowerCase();
      const mod = low === 'control' ? 'ctrl' : low;
      if (action === 'down') {
        if (mod === 'shift' || mod === 'ctrl' || mod === 'alt') heldModifiers.add(mod);
        return writeLine(`KEYDOWN ${vk}`, true);
      }
      if (action === 'up') {
        if (mod === 'shift' || mod === 'ctrl' || mod === 'alt') heldModifiers.delete(mod);
        return writeLine(`KEYUP ${vk}`, true);
      }
      return writeLine(`KEYTAP ${vk}`, true);
    },
    combo: (mods, keyName) => {
      explicitlyStopped = false;
      const targetVk = resolveServerVk(keyName);
      if (targetVk == null) return false;
      const temps: number[] = [];
      for (const m of mods || []) {
        const low = String(m || '').toLowerCase();
        const mod = low === 'control' ? 'ctrl' : low;
        if (mod !== 'shift' && mod !== 'ctrl' && mod !== 'alt') continue;
        const vk = resolveServerVk(mod);
        if (vk != null && !heldModifiers.has(mod)) {
          writeLine(`KEYDOWN ${vk}`, true);
          temps.push(vk);
        }
      }
      writeLine(`KEYTAP ${targetVk}`, true);
      for (let i = temps.length - 1; i >= 0; i--) {
        writeLine(`KEYUP ${temps[i]}`, true);
      }
      return true;
    },
    getStatus: status,
  };
}

const execFileAsync = promisify(execFile);

const IMAGE_EXT = /\.(jpe?g|png|webp|avif)$/i;
const PSD_EXT = /\.psd$/i;
const ASSET_EXT = /\.(png|jpe?g|webp|svg)$/i;

/**
 * Fast binary header dimension reader (JPEG + EXIF Orientation / PNG / WebP)
 */
function readImageDimensionsFast(filePath: string): { width: number; height: number } {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(131072);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    if (bytesRead < 24) return { width: 1200, height: 800 };

    // PNG
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }

    // JPEG (SOF0/SOF1/SOF2 + APP1 EXIF Orientation)
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let width = 0;
      let height = 0;
      let orientation = 1;
      let offset = 2;
      while (offset + 4 < bytesRead) {
        if (buf[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buf[offset + 1];
        if (marker === 0xd8 || marker === 0xd9) {
          offset += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(offset + 2);
        if (segLen < 2) break;

        if (marker === 0xe1 && offset + 14 < bytesRead && buf.toString('ascii', offset + 4, offset + 10) === 'Exif\0\0') {
          const tiffStart = offset + 10;
          const littleEndian = buf.toString('ascii', tiffStart, tiffStart + 2) === 'II';
          const readU16 = (pos: number) =>
            littleEndian ? buf.readUInt16LE(pos) : buf.readUInt16BE(pos);
          const readU32 = (pos: number) =>
            littleEndian ? buf.readUInt32LE(pos) : buf.readUInt32BE(pos);
          if (tiffStart + 8 <= bytesRead) {
            const ifdOffset = readU32(tiffStart + 4);
            const ifdStart = tiffStart + ifdOffset;
            if (ifdStart + 2 <= bytesRead) {
              const numEntries = readU16(ifdStart);
              for (let i = 0; i < numEntries; i++) {
                const entry = ifdStart + 2 + i * 12;
                if (entry + 12 > bytesRead) break;
                const tag = readU16(entry);
                if (tag === 0x0112) {
                  orientation = readU16(entry + 8);
                  break;
                }
              }
            }
          }
        }

        if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && offset + 9 < bytesRead) {
          height = buf.readUInt16BE(offset + 5);
          width = buf.readUInt16BE(offset + 7);
          break;
        }
        offset += 2 + segLen;
      }
      if (width > 0 && height > 0) {
        if (orientation >= 5 && orientation <= 8) {
          return { width: height, height: width };
        }
        return { width, height };
      }
    }

    // WebP
    if (
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && bytesRead >= 30) {
        const width = 1 + buf.readUIntLE(24, 3);
        const height = 1 + buf.readUIntLE(27, 3);
        return { width, height };
      }
      if (chunk === 'VP8L' && bytesRead >= 25) {
        const bits = buf.readUInt32LE(21);
        return {
          width: (bits & 0x3fff) + 1,
          height: ((bits >> 14) & 0x3fff) + 1,
        };
      }
    }
  } catch {
    // Fallback
  }
  return { width: 1200, height: 800 };
}

function safeJoin(dir: string, file: string): string | null {
  const resolvedDir = path.resolve(dir);
  const resolvedTarget = path.resolve(resolvedDir, path.basename(file));
  if (!resolvedTarget.startsWith(resolvedDir + path.sep) && resolvedTarget !== resolvedDir) {
    return null;
  }
  return resolvedTarget;
}

function walkPsdLayers(layers: unknown[] | undefined, cb: (layer: Record<string, unknown>) => void) {
  if (!Array.isArray(layers)) return;
  for (const raw of layers) {
    const layer = raw as Record<string, unknown>;
    cb(layer);
    if (Array.isArray(layer.children) && layer.children.length > 0) {
      walkPsdLayers(layer.children, cb);
    }
  }
}

async function createApp() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.post('/api/fs/pick-folder', async (req: Request, res: Response) => {
    const title = String(req.body?.title || 'Select Folder');
    const platform = os.platform();
    try {
      let chosen = '';
      if (platform === 'win32') {
        const ps = `
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.FolderBrowserDialog
$f.Description = "${title.replace(/"/g, "'")}"
$f.UseDescriptionForTitle = $true
$f.ShowNewFolderButton = $true
if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }
`;
        const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-STA', '-Command', ps], {
          timeout: 120000,
        });
        chosen = stdout.trim();
      } else if (platform === 'darwin') {
        const { stdout } = await execFileAsync(
          'osascript',
          ['-e', `POSIX path of (choose folder with prompt "${title.replace(/"/g, '\\"')}")`],
          { timeout: 120000 }
        );
        chosen = stdout.trim();
      } else {
        try {
          const { stdout } = await execFileAsync(
            'zenity',
            ['--file-selection', '--directory', `--title=${title}`],
            { timeout: 120000 }
          );
          chosen = stdout.trim();
        } catch {
          const { stdout } = await execFileAsync(
            'kdialog',
            ['--getexistingdirectory', os.homedir()],
            { timeout: 120000 }
          );
          chosen = stdout.trim();
        }
      }
      res.json({ ok: true, path: chosen || null, native: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.json({ ok: false, path: null, native: false, reason: msg });
    }
  });

  app.post('/api/fs/list-dirs', (req: Request, res: Response) => {
    try {
      const requested = req.body?.path ? String(req.body.path) : os.homedir();
      const target = path.resolve(requested);
      if (!fs.existsSync(target)) {
        res.status(404).json({ error: 'Directory not found' });
        return;
      }
      const entries = fs.readdirSync(target, { withFileTypes: true });
      const dirs = entries
        .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
        .map((e) => ({ name: e.name, path: path.join(target, e.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      const imageCount = entries.filter((e) => e.isFile() && IMAGE_EXT.test(e.name)).length;
      const psdCount = entries.filter((e) => e.isFile() && PSD_EXT.test(e.name)).length;

      res.json({
        current: target,
        parent: path.dirname(target) !== target ? path.dirname(target) : null,
        dirs,
        imageCount,
        psdCount,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/fs/scan-images', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '');
      if (!dir || !fs.existsSync(dir)) {
        res.status(404).json({ error: 'Photos folder not found' });
        return;
      }
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const items = [];
      for (const entry of entries) {
        if (!entry.isFile() || !IMAGE_EXT.test(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const stat = fs.statSync(full);
        const dims = readImageDimensionsFast(full);
        items.push({
          name: entry.name,
          size: stat.size,
          lastModified: Math.round(stat.mtimeMs),
          width: dims.width,
          height: dims.height,
          isPortrait: dims.height > dims.width,
          isHighlight: /big|highlight|half/i.test(entry.name),
          url: `/api/fs/file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(entry.name)}&m=${Math.round(stat.mtimeMs)}`,
        });
      }
      items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      res.json({ dir, name: path.basename(dir), items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/fs/scan-psds', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '');
      if (!dir || !fs.existsSync(dir)) {
        res.status(404).json({ error: 'PSD folder not found' });
        return;
      }
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const items = [];
      for (const entry of entries) {
        if (!entry.isFile() || !PSD_EXT.test(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const stat = fs.statSync(full);
        try {
          const buf = fs.readFileSync(full);
          const psd = readPsd(buf, {
            skipLayerImageData: true,
            skipCompositeImageData: true,
            skipThumbnail: true,
          });
          const psdW = psd.width || 1800;
          const psdH = psd.height || 600;
          let portraitCount = 0;
          let landscapeCount = 0;
          const slots: Array<{
            id: string;
            name: string;
            orientation: 'portrait' | 'landscape';
            x: number;
            y: number;
            width: number;
            height: number;
            area: number;
          }> = [];

          walkPsdLayers(psd.children, (layer) => {
            const lname = String(layer.name || '');
            const isV = /RAPID_CLIP_BOX_V/i.test(lname);
            const isH = !isV && /RAPID_CLIP_BOX(?!_V)/i.test(lname);
            if (!isV && !isH) return;
            const left = Number(layer.left ?? 0);
            const top = Number(layer.top ?? 0);
            const right = Number(layer.right ?? left + 300);
            const bottom = Number(layer.bottom ?? top + 300);
            const width = Math.max(10, right - left);
            const height = Math.max(10, bottom - top);
            const kind = isV || height > width * 1.05 ? 'portrait' : 'landscape';
            if (kind === 'portrait') portraitCount++;
            else landscapeCount++;
            slots.push({
              id: `slot-${slots.length}`,
              name: lname,
              orientation: kind,
              x: (left / psdW) * 1800,
              y: (top / psdH) * 600,
              width: (width / psdW) * 1800,
              height: (height / psdH) * 600,
              area: width * height,
            });
          });

          let thumbnailBase64: string | undefined;
          try {
            const headerLen = 26;
            if (buf.length > headerLen + 8 && buf.toString('ascii', 0, 4) === '8BPS') {
              const colorModeLen = buf.readUInt32BE(headerLen);
              let off = headerLen + 4 + colorModeLen;
              const imgResLen = buf.readUInt32BE(off);
              const resEnd = Math.min(buf.length, off + 4 + imgResLen);
              off += 4;
              while (off + 12 <= resEnd) {
                const sig = buf.toString('ascii', off, off + 4);
                if (sig !== '8BIM') break;
                const resId = buf.readUInt16BE(off + 4);
                const nameLen = buf[off + 6];
                const paddedName = nameLen + 1 + ((nameLen + 1) % 2);
                const sizeOff = off + 6 + paddedName;
                if (sizeOff + 4 > resEnd) break;
                const dataSize = buf.readUInt32BE(sizeOff);
                const dataOff = sizeOff + 4;
                if (resId === 1036 && dataSize > 28 && dataOff + dataSize <= resEnd) {
                  const fmt = buf.readUInt32BE(dataOff);
                  if (fmt === 1) {
                    const jpg = buf.subarray(dataOff + 28, dataOff + dataSize);
                    thumbnailBase64 = `data:image/jpeg;base64,${jpg.toString('base64')}`;
                  }
                  break;
                }
                off = dataOff + dataSize + (dataSize % 2);
              }
            }
          } catch {
            thumbnailBase64 = undefined;
          }

          items.push({
            id: `srv-psd-${entry.name}-${Math.round(stat.mtimeMs)}`,
            name: entry.name,
            portraitCount,
            landscapeCount,
            totalSlots: slots.length,
            width: psdW,
            height: psdH,
            slots,
            thumbnailUrl: thumbnailBase64,
            dir,
            fileUrl: `/api/fs/file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(entry.name)}&m=${Math.round(stat.mtimeMs)}`,
          });
        } catch (parseErr) {
          console.warn('PSD index skipped:', entry.name, parseErr);
        }
      }
      items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      res.json({ dir, name: path.basename(dir), items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/fs/scan-assets', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '');
      if (!dir || !fs.existsSync(dir)) {
        res.status(404).json({ error: 'Assets folder not found' });
        return;
      }
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const items = entries
        .filter((e) => e.isFile() && ASSET_EXT.test(e.name))
        .map((e) => {
          const stat = fs.statSync(path.join(dir, e.name));
          return {
            name: e.name,
            url: `/api/fs/file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(e.name)}&m=${Math.round(stat.mtimeMs)}`,
          };
        });
      res.json({ dir, name: path.basename(dir), items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/fs/file', (req: Request, res: Response) => {
    const dir = String(req.query.dir || '');
    const name = String(req.query.name || '');
    const target = safeJoin(dir, name);
    if (!target || !fs.existsSync(target)) {
      res.status(404).end('File not found');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.sendFile(target);
  });

  // Shared ultra-lightweight (~140px JPEG) thumbnail cache inside <ImagesFolder>/.rapid_thumbs/
  const THUMB_CACHE_DIR_NAME = '.rapid_thumbs';
  const sessionThumbDirs = new Set<string>();
  const folderWatchers = new Map<string, fs.FSWatcher>();
  const folderWatchClients = new Map<string, Set<Response>>();
  const folderWatchDebounce = new Map<string, NodeJS.Timeout>();

  const hideThumbDirOnWindows = (cacheDir: string) => {
    if (process.platform !== 'win32' || !cacheDir) return;
    try {
      execFile('attrib', ['+h', cacheDir], { windowsHide: true }, () => {});
    } catch {
      // ignore non-Windows or permission errors
    }
  };

  const ensureHiddenThumbDir = (absDir: string): string => {
    const cacheDir = path.join(absDir, THUMB_CACHE_DIR_NAME);
    const existed = fs.existsSync(cacheDir);
    if (!existed) {
      fs.mkdirSync(cacheDir, { recursive: true });
    }
    sessionThumbDirs.add(cacheDir);
    hideThumbDirOnWindows(cacheDir);
    return cacheDir;
  };

  const broadcastFolderEvent = (absDir: string, type: 'folder_changed' | 'cache_deleted') => {
    const clients = folderWatchClients.get(absDir);
    if (!clients || clients.size === 0) return;
    const payload = `data: ${JSON.stringify({ type, dir: absDir, ts: Date.now() })}\n\n`;
    for (const client of Array.from(clients)) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
  };

  const ensureFolderWatcher = (absDir: string) => {
    if (folderWatchers.has(absDir)) return;
    try {
      const watcher = fs.watch(absDir, (_eventType, filename) => {
        const name = filename ? String(filename) : '';
        if (name === THUMB_CACHE_DIR_NAME) {
          const cacheDir = path.join(absDir, THUMB_CACHE_DIR_NAME);
          if (!fs.existsSync(cacheDir)) {
            try {
              ensureHiddenThumbDir(absDir);
            } catch {
              // ignore
            }
            const existingTimer = folderWatchDebounce.get(absDir);
            if (existingTimer) clearTimeout(existingTimer);
            folderWatchDebounce.set(
              absDir,
              setTimeout(() => {
                folderWatchDebounce.delete(absDir);
                broadcastFolderEvent(absDir, 'cache_deleted');
              }, 220)
            );
          }
          return;
        }
        if (name && !IMAGE_EXT.test(name) && name !== 'Rapid Work') return;
        const existingTimer = folderWatchDebounce.get(absDir);
        if (existingTimer) clearTimeout(existingTimer);
        folderWatchDebounce.set(
          absDir,
          setTimeout(() => {
            folderWatchDebounce.delete(absDir);
            broadcastFolderEvent(absDir, 'folder_changed');
          }, 260)
        );
      });
      watcher.on('error', () => {
        try {
          watcher.close();
        } catch {
          // ignore
        }
        folderWatchers.delete(absDir);
      });
      folderWatchers.set(absDir, watcher);
    } catch {
      // ignore unsupported watch errors
    }
  };

  const cleanupSessionThumbDirs = () => {
    for (const timer of folderWatchDebounce.values()) {
      clearTimeout(timer);
    }
    folderWatchDebounce.clear();
    for (const watcher of folderWatchers.values()) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
    }
    folderWatchers.clear();
    for (const clients of folderWatchClients.values()) {
      for (const client of clients) {
        try {
          client.end();
        } catch {
          // ignore
        }
      }
    }
    folderWatchClients.clear();
    for (const dir of Array.from(sessionThumbDirs)) {
      try {
        if (dir && path.basename(dir) === THUMB_CACHE_DIR_NAME && fs.existsSync(dir)) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      } catch {
        // ignore
      }
      sessionThumbDirs.delete(dir);
    }
  };

  const makeSafeThumbFileName = (imageName: string, mtimeMs: number, sizeBytes = 0): string => {
    const clean = path
      .basename(imageName)
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .slice(0, 110);
    return `${clean}__${Math.round(mtimeMs || 0)}_${Math.round(sizeBytes || 0)}.jpg`;
  };

  app.post('/api/fs/thumbs/sync', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '').trim();
      if (!dir || !fs.existsSync(dir)) {
        res.status(404).json({ ok: false, error: 'Images folder not found' });
        return;
      }
      const absDir = path.resolve(dir);
      const cacheDir = ensureHiddenThumbDir(absDir);
      ensureFolderWatcher(absDir);
      const entries = fs.readdirSync(absDir, { withFileTypes: true });
      const liveImages = new Map<string, { mtime: number; size: number; thumbFile: string }>();

      for (const entry of entries) {
        if (!entry.isFile() || !IMAGE_EXT.test(entry.name)) continue;
        const stat = fs.statSync(path.join(absDir, entry.name));
        const mtime = Math.round(stat.mtimeMs);
        const size = Math.round(stat.size);
        liveImages.set(entry.name, {
          mtime,
          size,
          thumbFile: makeSafeThumbFileName(entry.name, mtime, size),
        });
      }

      const validThumbFiles = new Set<string>();
      liveImages.forEach((v) => validThumbFiles.add(v.thumbFile));

      let purgedCount = 0;
      const existingThumbFiles = new Set<string>();
      if (fs.existsSync(cacheDir)) {
        for (const f of fs.readdirSync(cacheDir)) {
          if (!f.endsWith('.jpg')) continue;
          if (!validThumbFiles.has(f)) {
            try {
              fs.unlinkSync(path.join(cacheDir, f));
              purgedCount++;
            } catch {
              // ignore unlink error
            }
          } else {
            existingThumbFiles.add(f);
          }
        }
      }

      const existing: Record<string, { thumbUrl: string; mtime: number; size: number }> = {};
      const missing: Array<{ name: string; mtime: number; size: number; url: string }> = [];
      liveImages.forEach((info, name) => {
        if (existingThumbFiles.has(info.thumbFile)) {
          existing[name] = {
            mtime: info.mtime,
            size: info.size,
            thumbUrl: `/api/fs/thumb?dir=${encodeURIComponent(absDir)}&file=${encodeURIComponent(info.thumbFile)}`,
          };
        } else {
          missing.push({
            name,
            mtime: info.mtime,
            size: info.size,
            url: `/api/fs/file?dir=${encodeURIComponent(absDir)}&name=${encodeURIComponent(name)}&m=${info.mtime}`,
          });
        }
      });

      res.json({
        ok: true,
        dir: absDir,
        cacheDir,
        purgedCount,
        existing,
        missing,
        allCached: missing.length === 0,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Pure-Node fast-path JPEG APP1 EXIF embedded thumbnail extractor (<0.5ms per DSLR/phone JPEG)
  const extractExifThumbnailBuffer = async (filePath: string): Promise<Buffer | null> => {
    let fh: fs.promises.FileHandle | null = null;
    try {
      fh = await fs.promises.open(filePath, 'r');
      const headSize = 256 * 1024;
      const head = Buffer.allocUnsafe(headSize);
      const { bytesRead } = await fh.read(head, 0, headSize, 0);
      if (bytesRead < 32 || head[0] !== 0xff || head[1] !== 0xd8) return null;
      const buf = head.subarray(0, bytesRead);
      let pos = 2;
      while (pos + 4 < buf.length) {
        if (buf[pos] !== 0xff) {
          pos += 1;
          continue;
        }
        const marker = buf[pos + 1];
        if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
          pos += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(pos + 2);
        if (segLen < 2 || pos + 2 + segLen > buf.length) break;
        if (marker === 0xe1 && segLen > 14 && buf.toString('ascii', pos + 4, pos + 10) === 'Exif\0\0') {
          const tiffStart = pos + 10;
          const bo = buf.toString('ascii', tiffStart, tiffStart + 2);
          const le = bo === 'II';
          if (!le && bo !== 'MM') return null;
          const r16 = (o: number) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
          const r32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
          if (tiffStart + 8 > buf.length || r16(tiffStart + 2) !== 0x002a) return null;
          const ifd0Off = r32(tiffStart + 4);
          const ifd0Pos = tiffStart + ifd0Off;
          if (ifd0Pos + 2 > buf.length) return null;
          const n0 = r16(ifd0Pos);
          const nextPtrPos = ifd0Pos + 2 + n0 * 12;
          if (nextPtrPos + 4 > buf.length) return null;
          const ifd1Off = r32(nextPtrPos);
          if (!ifd1Off) return null;
          const ifd1Pos = tiffStart + ifd1Off;
          if (ifd1Pos + 2 > buf.length) return null;
          const n1 = r16(ifd1Pos);
          let thumbOffset = 0;
          let thumbLen = 0;
          for (let i = 0; i < n1; i++) {
            const ent = ifd1Pos + 2 + i * 12;
            if (ent + 12 > buf.length) break;
            const tag = r16(ent);
            if (tag === 0x0201) thumbOffset = r32(ent + 8);
            else if (tag === 0x0202) thumbLen = r32(ent + 8);
          }
          if (thumbOffset > 0 && thumbLen > 512 && thumbLen < 200000) {
            const start = tiffStart + thumbOffset;
            const end = start + thumbLen;
            let raw: Buffer;
            if (end <= buf.length) {
              raw = Buffer.from(buf.subarray(start, end));
            } else {
              raw = Buffer.allocUnsafe(thumbLen);
              const readRes = await fh.read(raw, 0, thumbLen, start);
              if (readRes.bytesRead < 512) return null;
              raw = raw.subarray(0, readRes.bytesRead);
            }
            if (raw[0] === 0xff && raw[1] === 0xd8) {
              return raw;
            }
          }
          return null;
        }
        pos += 2 + segLen;
      }
      return null;
    } catch {
      return null;
    } finally {
      if (fh) {
        try {
          await fh.close();
        } catch {
          // ignore
        }
      }
    }
  };

  // Pure-Node PSD/PSB embedded JPEG thumbnail extractor (ImageResource ID 1036 / 1033)
  const extractPsdThumbnailJpeg = async (filePath: string): Promise<Buffer | null> => {
    let fh: fs.promises.FileHandle | null = null;
    try {
      fh = await fs.promises.open(filePath, 'r');
      const header = Buffer.allocUnsafe(30);
      const hRead = await fh.read(header, 0, 30, 0);
      if (hRead.bytesRead < 30 || header.toString('ascii', 0, 4) !== '8BPS') return null;
      const version = header.readUInt16BE(4);
      if (version !== 1 && version !== 2) return null;
      const colorModeLen = header.readUInt32BE(26);
      const imgResLenPos = 30 + colorModeLen;
      const lenBuf = Buffer.allocUnsafe(4);
      const lRead = await fh.read(lenBuf, 0, 4, imgResLenPos);
      if (lRead.bytesRead < 4) return null;
      const imgResLen = lenBuf.readUInt32BE(0);
      if (imgResLen <= 0 || imgResLen > 16 * 1024 * 1024) return null;
      const resBuf = Buffer.allocUnsafe(imgResLen);
      const rRead = await fh.read(resBuf, 0, imgResLen, imgResLenPos + 4);
      if (rRead.bytesRead < 12) return null;
      let pos = 0;
      while (pos + 12 <= rRead.bytesRead) {
        const sig = resBuf.toString('ascii', pos, pos + 4);
        if (sig !== '8BIM') break;
        const id = resBuf.readUInt16BE(pos + 4);
        const nameLen = resBuf[pos + 6];
        // Pascal string padded to even length including length byte
        const nameBlock = nameLen + 1 + ((nameLen + 1) % 2);
        const sizePos = pos + 6 + nameBlock;
        if (sizePos + 4 > rRead.bytesRead) break;
        const dataSize = resBuf.readUInt32BE(sizePos);
        const dataPos = sizePos + 4;
        if ((id === 1036 || id === 1033) && dataSize > 28 && dataPos + dataSize <= rRead.bytesRead) {
          const format = resBuf.readUInt32BE(dataPos);
          if (format === 1) {
            const jpegStart = dataPos + 28;
            const jpegEnd = dataPos + dataSize;
            if (jpegEnd - jpegStart > 200 && resBuf[jpegStart] === 0xff && resBuf[jpegStart + 1] === 0xd8) {
              return Buffer.from(resBuf.subarray(jpegStart, jpegEnd));
            }
          }
        }
        const paddedSize = dataSize + (dataSize % 2);
        pos = dataPos + paddedSize;
      }
      return null;
    } catch {
      return null;
    } finally {
      if (fh) {
        try {
          await fh.close();
        } catch {
          // ignore
        }
      }
    }
  };

  // Bounded parallel batch EXIF thumbnail extractor (10x-20x faster than sequential full decode)
  app.post('/api/fs/thumbs/generate-batch', async (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '').trim();
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (!dir || !fs.existsSync(dir)) {
        res.status(404).json({ ok: false, error: 'Images folder not found' });
        return;
      }
      const absDir = path.resolve(dir);
      const cacheDir = ensureHiddenThumbDir(absDir);
      const concurrency = Math.min(16, Math.max(8, os.cpus().length || 8));
      const ready: Record<string, string> = {};
      const remaining: Array<{ name: string; mtime: number; size: number; url: string }> = [];
      let cursor = 0;

      const processOne = async (raw: unknown) => {
        const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
        const name = path.basename(String(obj?.name || '').trim());
        if (!name || !IMAGE_EXT.test(name)) return;
        const fullPath = path.join(absDir, name);
        let mtime = Number(obj?.mtime) || 0;
        let size = Number(obj?.size) || 0;
        if (!mtime || !size) {
          try {
            const st = await fs.promises.stat(fullPath);
            mtime = Math.round(st.mtimeMs);
            size = Math.round(st.size);
          } catch {
            return;
          }
        }
        const thumbFile = makeSafeThumbFileName(name, mtime, size);
        const thumbPath = path.join(cacheDir, thumbFile);
        const thumbUrl = `/api/fs/thumb?dir=${encodeURIComponent(absDir)}&file=${encodeURIComponent(thumbFile)}`;

        if (fs.existsSync(thumbPath)) {
          ready[name] = thumbUrl;
          return;
        }

        // Fast-path: extract embedded EXIF thumbnail (retry once on transient file lock)
        if (/\.jpe?g$/i.test(name)) {
          let exifBuf: Buffer | null = null;
          for (let attempt = 0; attempt < 2; attempt++) {
            exifBuf = await extractExifThumbnailBuffer(fullPath);
            if (exifBuf) break;
            if (attempt === 0) await new Promise((r) => setTimeout(r, 12));
          }
          if (exifBuf && exifBuf.length > 512) {
            try {
              await fs.promises.writeFile(thumbPath, exifBuf);
              ready[name] = thumbUrl;
              return;
            } catch {
              // fall through to browser decode queue
            }
          }
        }

        remaining.push({
          name,
          mtime,
          size,
          url: `/api/fs/file?dir=${encodeURIComponent(absDir)}&name=${encodeURIComponent(name)}&m=${mtime}`,
        });
      };

      const workers = Array.from({ length: Math.min(concurrency, rawItems.length || 1) }, async () => {
        while (cursor < rawItems.length) {
          const idx = cursor++;
          await processOne(rawItems[idx]);
        }
      });
      await Promise.all(workers);

      res.json({
        ok: true,
        dir: absDir,
        concurrency,
        ready,
        remaining,
        processedCount: Object.keys(ready).length,
        total: rawItems.length,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/fs/thumbs/save', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '').trim();
      const name = String(req.body?.name || '').trim();
      const mtime = Number(req.body?.mtime) || 0;
      const size = Number(req.body?.size) || 0;
      const dataUrl = String(req.body?.dataUrl || '');
      if (!dir || !name || !fs.existsSync(dir) || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ ok: false, error: 'Invalid thumbnail payload' });
        return;
      }
      const absDir = path.resolve(dir);
      const cacheDir = ensureHiddenThumbDir(absDir);
      const thumbFile = makeSafeThumbFileName(name, mtime, size);
      const b64 = dataUrl.split(',')[1] || '';
      if (!b64) {
        res.status(400).json({ ok: false, error: 'Empty image data' });
        return;
      }
      fs.writeFileSync(path.join(cacheDir, thumbFile), Buffer.from(b64, 'base64'));
      res.json({
        ok: true,
        thumbFile,
        thumbUrl: `/api/fs/thumb?dir=${encodeURIComponent(absDir)}&file=${encodeURIComponent(thumbFile)}`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/fs/thumbs/events', (req: Request, res: Response) => {
    const dir = String(req.query.dir || '').trim();
    if (!dir || !fs.existsSync(dir)) {
      res.status(404).end('Folder not found');
      return;
    }
    const absDir = path.resolve(dir);
    ensureFolderWatcher(absDir);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', dir: absDir })}\n\n`);

    let set = folderWatchClients.get(absDir);
    if (!set) {
      set = new Set<Response>();
      folderWatchClients.set(absDir, set);
    }
    set.add(res);

    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(ping);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(ping);
      const current = folderWatchClients.get(absDir);
      if (current) {
        current.delete(res);
        if (current.size === 0) {
          folderWatchClients.delete(absDir);
          const watcher = folderWatchers.get(absDir);
          if (watcher) {
            try {
              watcher.close();
            } catch {
              // ignore
            }
            folderWatchers.delete(absDir);
          }
        }
      }
    });
  });

  app.get('/api/fs/thumb', (req: Request, res: Response) => {
    const dir = String(req.query.dir || '').trim();
    const file = path.basename(String(req.query.file || '').trim());
    if (!dir || !file || !file.endsWith('.jpg')) {
      res.status(400).end('Bad request');
      return;
    }
    const target = path.join(path.resolve(dir), THUMB_CACHE_DIR_NAME, file);
    if (!fs.existsSync(target)) {
      res.status(404).end('Thumbnail not found');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.sendFile(target);
  });

  app.get('/api/fs/rapid-work-psds', (req: Request, res: Response) => {
    try {
      const dir = String(req.query.dir || '').trim();
      if (!dir) {
        res.json({ ok: true, rapidWorkDir: '', files: [] });
        return;
      }
      const absBase = path.resolve(dir);
      const rapidWorkDir =
        path.basename(absBase).toLowerCase() === 'rapid work'
          ? absBase
          : path.join(absBase, 'Rapid Work');
      if (!fs.existsSync(rapidWorkDir)) {
        res.json({ ok: true, rapidWorkDir, files: [] });
        return;
      }
      const entries = fs.readdirSync(rapidWorkDir, { withFileTypes: true });
      const files: Array<{ name: string; path: string; size: number; mtime: number }> = [];
      for (const entry of entries) {
        if (!entry.isFile() || !/\.psd$/i.test(entry.name)) continue;
        const fullPath = path.join(rapidWorkDir, entry.name);
        try {
          const st = fs.statSync(fullPath);
          files.push({
            name: entry.name,
            path: fullPath,
            size: st.size,
            mtime: Math.round(st.mtimeMs),
          });
        } catch {
          // ignore unreadable file
        }
      }
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      res.json({ ok: true, rapidWorkDir, files });
    } catch (err) {
      res.status(500).json({ ok: false, rapidWorkDir: '', files: [], error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/system/info', (_req: Request, res: Response) => {
    const totalMemMb = Math.max(1024, Math.round(os.totalmem() / (1024 * 1024)));
    const freeMemMb = Math.max(256, Math.round(os.freemem() / (1024 * 1024)));
    res.json({
      ok: true,
      totalMemMb,
      freeMemMb,
      idealMinMb: Math.round(totalMemMb * 0.55),
      idealMaxMb: Math.round(totalMemMb * 0.72),
      platform: process.platform,
    });
  });

  // Album JSON record persistence (<ImagesFolder>/Rapid Work/rapid_album_record.json)
  app.post('/api/fs/album-record', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '').trim();
      const record = req.body?.record;
      if (!dir || !record || typeof record !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid album record payload' });
        return;
      }
      const rapidDir = path.join(path.resolve(dir), 'Rapid Work');
      fs.mkdirSync(rapidDir, { recursive: true });
      const filePath = path.join(rapidDir, 'rapid_album_record.json');
      fs.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf8');
      res.json({ ok: true, filePath, savedDir: rapidDir });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/fs/album-record', (req: Request, res: Response) => {
    try {
      const dir = String(req.query.dir || '').trim();
      if (!dir) {
        res.json({ ok: true, exists: false, record: null, usedFilenames: [] });
        return;
      }
      const filePath = path.join(path.resolve(dir), 'Rapid Work', 'rapid_album_record.json');
      if (!fs.existsSync(filePath)) {
        res.json({ ok: true, exists: false, filePath, record: null, usedFilenames: [] });
        return;
      }
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        sheets?: Array<{
          placedPhotos?: Array<{ filename?: string; name?: string }>;
        }>;
        usedFilenames?: string[];
      };
      const usedSet = new Set<string>();
      if (Array.isArray(raw.usedFilenames)) {
        raw.usedFilenames.forEach((f) => {
          if (typeof f === 'string' && f.trim()) usedSet.add(f.trim());
        });
      }
      if (Array.isArray(raw.sheets)) {
        raw.sheets.forEach((s) => {
          if (!Array.isArray(s?.placedPhotos)) return;
          s.placedPhotos.forEach((p) => {
            const nm = String(p?.filename || p?.name || '').trim();
            if (nm) usedSet.add(nm);
          });
        });
      }
      res.json({
        ok: true,
        exists: true,
        filePath,
        record: raw,
        usedFilenames: Array.from(usedSet),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/fs/move-files', (req: Request, res: Response) => {
    try {
      const dir = String(req.body?.dir || '');
      const subfolder = String(req.body?.subfolder || '').trim();
      const filenames: string[] = Array.isArray(req.body?.filenames) ? req.body.filenames : [];

      if (!dir || !fs.existsSync(dir) || !subfolder || /[/\\]/.test(subfolder)) {
        res.status(400).json({ error: 'Invalid folder or subfolder name' });
        return;
      }

      const destDir = path.join(path.resolve(dir), subfolder);
      fs.mkdirSync(destDir, { recursive: true });

      const moved: string[] = [];
      const errors: string[] = [];

      for (const name of filenames) {
        const src = safeJoin(dir, name);
        const dest = path.join(destDir, path.basename(name));
        if (!src || !fs.existsSync(src)) {
          errors.push(`${name}: not found`);
          continue;
        }
        try {
          fs.renameSync(src, dest);
          moved.push(name);
        } catch {
          try {
            fs.copyFileSync(src, dest);
            fs.unlinkSync(src);
            moved.push(name);
          } catch (copyErr) {
            errors.push(`${name}: ${copyErr instanceof Error ? copyErr.message : String(copyErr)}`);
          }
        }
      }
      res.json({ moved, errors });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post(
    '/api/fs/save-psd',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    (req: Request, res: Response) => {
      try {
        const dir = String(req.headers['x-export-dir'] || '').trim();
        const rawName = String(req.headers['x-export-name'] || 'spread').trim();
        if (!dir) {
          res.status(400).json({ error: 'Export folder path is required' });
          return;
        }
        const resolvedDir = path.resolve(dir);
        fs.mkdirSync(resolvedDir, { recursive: true });
        const cleanBase = path.basename(rawName).replace(/(\.psd)+$/i, '').trim() || 'spread';
        const finalName = `${cleanBase}.psd`;
        const fullPath = path.join(resolvedDir, finalName);
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Empty PSD data received' });
          return;
        }
        fs.writeFileSync(fullPath, req.body);
        res.json({ ok: true, path: fullPath, filename: finalName, bytes: req.body.length });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    }
  );

  let cachedRembgAvailable: boolean | null = null;
  let rembgProbePromise: Promise<boolean> | null = null;
  const checkRembgAvailable = (): Promise<boolean> => {
    if (cachedRembgAvailable !== null) return Promise.resolve(cachedRembgAvailable);
    if (rembgProbePromise) return rembgProbePromise;
    const pyBin = os.platform() === 'win32' ? 'python' : 'python3';
    rembgProbePromise = execFileAsync(pyBin, ['-c', 'import rembg'], { timeout: 6000 })
      .then(() => {
        cachedRembgAvailable = true;
        return true;
      })
      .catch(() => {
        cachedRembgAvailable = false;
        return false;
      })
      .finally(() => {
        rembgProbePromise = null;
      });
    return rembgProbePromise;
  };

  app.get('/api/remove-bg/status', async (_req: Request, res: Response) => {
    const scriptPath = path.resolve(process.cwd(), 'scripts', 'remove_bg.py');
    if (!fs.existsSync(scriptPath)) {
      res.json({ available: false, reason: 'script_missing' });
      return;
    }
    const available = await checkRembgAvailable();
    res.json({ available, reason: available ? 'ready' : 'rembg_not_installed' });
  });

  app.post(
    '/api/remove-bg',
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'], limit: '80mb' }),
    async (req: Request, res: Response) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ ok: false, reason: 'empty_image' });
        return;
      }
      const scriptPath = path.resolve(process.cwd(), 'scripts', 'remove_bg.py');
      if (!fs.existsSync(scriptPath)) {
        res.json({ ok: false, reason: 'script_missing' });
        return;
      }
      const available = await checkRembgAvailable();
      if (!available) {
        res.json({ ok: false, reason: 'rembg_not_installed' });
        return;
      }
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rapidalbum-bg-'));
      const inPath = path.join(tmpDir, 'input.png');
      const outPath = path.join(tmpDir, 'mask.png');
      const rawModel = String(req.query.model || 'birefnet-general');
      const safeModel = /^[a-z0-9_-]{3,40}$/i.test(rawModel) ? rawModel : 'birefnet-general';
      const useMatting = String(req.query.matting || 'true').toLowerCase() !== 'false';
      try {
        fs.writeFileSync(inPath, req.body);
        const pyBin = os.platform() === 'win32' ? 'python' : 'python3';
        const { stdout } = await execFileAsync(
          pyBin,
          [scriptPath, inPath, outPath, safeModel, useMatting ? 'true' : 'false'],
          {
            timeout: useMatting ? 120000 : 30000,
            maxBuffer: 10 * 1024 * 1024,
          }
        );
        if (!fs.existsSync(outPath)) {
          res.json({ ok: false, reason: 'mask_not_created' });
          return;
        }
        const maskBuf = fs.readFileSync(outPath);
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('X-Rembg-Engine', stdout.trim() || safeModel);
        res.send(maskBuf);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('rembg_not_installed')) cachedRembgAvailable = false;
        res.json({
          ok: false,
          reason: msg.includes('rembg_not_installed') ? 'rembg_not_installed' : 'rembg_unavailable',
          detail: msg.slice(0, 300),
        });
      } finally {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore temp cleanup failure
        }
      }
    }
  );

  // ── Mobile Controller (Zero-Lag Coalesced Mouse + Mouse DPI + App-Only Voice) ──
  const g = globalThis as unknown as { __rapidNativeMouseBridge?: NativeMouseBridgeLike };
  const hasNativeBridge = Boolean(g.__rapidNativeMouseBridge) || process.platform === 'win32';
  const mouseBridge: NativeMouseBridgeLike = g.__rapidNativeMouseBridge ?? createStandaloneBridge();
  const controllerSockets = new Set<WebSocket>();
  const studioSockets = new Set<WebSocket>();
  const wsAlive = new WeakMap<WebSocket, boolean>();

  const getCertsDir = (): string => {
    const base =
      process.env.RAPID_USER_DATA_DIR && process.env.RAPID_USER_DATA_DIR.trim()
        ? process.env.RAPID_USER_DATA_DIR.trim()
        : path.resolve(process.cwd(), '.rapid-certs');
    return path.join(base, 'certs');
  };

  const getRapidSettingsDiskPath = (): string | null => {
    if (process.env.RAPID_USER_DATA_DIR && process.env.RAPID_USER_DATA_DIR.trim()) {
      return path.join(process.env.RAPID_USER_DATA_DIR.trim(), 'rapid_settings.json');
    }
    return null;
  };

  const readStudioLayoutFromDisk = (): ControllerStudioItem[] => {
    try {
      const p = getRapidSettingsDiskPath();
      if (!p || !fs.existsSync(p)) return DEFAULT_CONTROLLER_STUDIO_ITEMS.map((i) => ({ ...i }));
      const raw = JSON.parse(fs.readFileSync(p, 'utf8')) as {
        studioSettings?: { controllerStudioLayout?: unknown };
      };
      return normalizeControllerStudioLayout(raw?.studioSettings?.controllerStudioLayout);
    } catch {
      return DEFAULT_CONTROLLER_STUDIO_ITEMS.map((i) => ({ ...i }));
    }
  };

  const persistStudioLayoutToDisk = (items: ControllerStudioItem[]) => {
    try {
      const p = getRapidSettingsDiskPath();
      if (!p) return;
      fs.mkdirSync(path.dirname(p), { recursive: true });
      let current: Record<string, unknown> = {};
      if (fs.existsSync(p)) {
        try {
          current = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>;
        } catch {
          current = {};
        }
      }
      const prevSettings =
        current.studioSettings && typeof current.studioSettings === 'object'
          ? (current.studioSettings as Record<string, unknown>)
          : {};
      const next = {
        ...current,
        studioSettings: {
          ...prevSettings,
          controllerStudioLayout: items,
        },
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8');
    } catch {
      // ignore disk write errors
    }
  };

  const ensureSelfSignedCert = async (lanIps: string[]): Promise<{ key: string; cert: string } | null> => {
    try {
      const dir = getCertsDir();
      const keyPath = path.join(dir, 'controller-key.pem');
      const certPath = path.join(dir, 'controller-cert.pem');
      const metaPath = path.join(dir, 'controller-ips.json');
      const desiredIps = Array.from(new Set(['127.0.0.1', ...lanIps.filter(Boolean)])).sort();
      const desiredSig = desiredIps.join(',');

      if (fs.existsSync(keyPath) && fs.existsSync(certPath) && fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { sig?: string; createdAt?: number };
          const ageDays = meta.createdAt ? (Date.now() - meta.createdAt) / 86400000 : 999;
          if (meta.sig === desiredSig && ageDays < 300) {
            return {
              key: fs.readFileSync(keyPath, 'utf8'),
              cert: fs.readFileSync(certPath, 'utf8'),
            };
          }
        } catch {
          // regenerate below
        }
      }

      const altNames: Array<{ type: 2; value: string } | { type: 7; ip: string }> = [
        { type: 2, value: 'localhost' },
        ...desiredIps.map((ip) => ({ type: 7 as const, ip })),
      ];
      const pems = await Promise.resolve(
        selfsigned.generate(
          [{ name: 'commonName', value: 'RapidAlbum Studio Controller' }],
          {
            keySize: 2048,
            notAfterDate: new Date(Date.now() + 365 * 86400000),
            algorithm: 'sha256',
            extensions: [
              { name: 'basicConstraints', cA: false },
              { name: 'keyUsage', keyCertSign: false, digitalSignature: true, keyEncipherment: true },
              { name: 'extKeyUsage', serverAuth: true },
              { name: 'subjectAltName', altNames },
            ],
          }
        )
      );
      if (!pems?.private || !pems?.cert) return null;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(keyPath, pems.private, { encoding: 'utf8', mode: 0o600 });
      fs.writeFileSync(certPath, pems.cert, { encoding: 'utf8', mode: 0o644 });
      fs.writeFileSync(metaPath, JSON.stringify({ sig: desiredSig, createdAt: Date.now() }), 'utf8');
      console.log('[Controller HTTPS] Generated self-signed cert in:', dir);
      return { key: pems.private, cert: pems.cert };
    } catch (err) {
      console.warn('[Controller HTTPS] Failed to generate cert:', err instanceof Error ? err.message : err);
      return null;
    }
  };

  let controllerConfig: {
    mouseDpi: number;
    pointerAcceleration: boolean;
    voice: {
      enablePhoneMic: boolean;
      language: string;
      commands: unknown[];
    };
    studioLayout: ControllerStudioItem[];
  } = {
    mouseDpi: 1200,
    pointerAcceleration: true,
    voice: {
      enablePhoneMic: true,
      language: 'en-IN',
      commands: [],
    },
    studioLayout: readStudioLayoutFromDisk(),
  };
  let latestPreviewJpeg = '';
  let previewVersion = 0;

  interface ControllerWorkspaceLayer {
    id: string;
    name: string;
    type: string;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation?: number;
    isClipBox?: boolean;
    isShapeLayer?: boolean;
    hasPhoto?: boolean;
    selected?: boolean;
    selectOrder?: number;
  }
  interface ControllerWorkspaceImage {
    id: string;
    name: string;
    width: number;
    height: number;
    orientation: 'portrait' | 'landscape' | 'square';
    border: 'yellow' | 'red' | 'normal';
    isUsed: boolean;
    isSelected: boolean;
    serverDir?: string;
    thumbFile?: string;
  }
  interface ControllerWorkspaceTpl {
    id: string;
    name: string;
    totalSlots: number;
    portraitCount: number;
    landscapeCount: number;
    filePath?: string;
  }
  let controllerWorkspace: {
    version: number;
    listVersion: number;
    sheet: {
      id: string;
      title: string;
      workWidth: number;
      workHeight: number;
      layers: ControllerWorkspaceLayer[];
      boxCounts?: { total: number; portrait: number; landscape: number };
    };
    images: ControllerWorkspaceImage[];
    layouts: ControllerWorkspaceTpl[];
    psds: ControllerWorkspaceTpl[];
    selectedLayerIds: string[];
    selectedPhotoIds: string[];
    smartObject: boolean;
    autoClip: boolean;
    bgHistory: { index: number; total: number; canBack: boolean; canNext: boolean };
  } = {
    version: 0,
    listVersion: 0,
    sheet: {
      id: '',
      title: 'No Active Sheet',
      workWidth: 36,
      workHeight: 12,
      layers: [],
      boxCounts: { total: 0, portrait: 0, landscape: 0 },
    },
    images: [],
    layouts: [],
    psds: [],
    selectedLayerIds: [],
    selectedPhotoIds: [],
    smartObject: true,
    autoClip: true,
    bgHistory: { index: -1, total: 0, canBack: false, canNext: false },
  };
  let lastHttpControllerAt = 0;

  // In-memory LRU cache for 160px q=0.65 JPEG thumbnails (zero disk bloat, instant scroll)
  const MAX_THUMB_CACHE = 800;
  const thumbCache = new Map<string, { buf: Buffer; ts: number }>();
  const pendingThumbReqs = new Map<
    string,
    {
      promise: Promise<Buffer | null>;
      resolve: (buf: Buffer | null) => void;
      timer: NodeJS.Timeout;
    }
  >();

  const setThumbCache = (key: string, buf: Buffer) => {
    if (thumbCache.has(key)) thumbCache.delete(key);
    thumbCache.set(key, { buf, ts: Date.now() });
    if (thumbCache.size > MAX_THUMB_CACHE) {
      const oldestKey = thumbCache.keys().next().value;
      if (oldestKey) thumbCache.delete(oldestKey);
    }
    const pending = pendingThumbReqs.get(key);
    if (pending) {
      clearTimeout(pending.timer);
      pendingThumbReqs.delete(key);
      pending.resolve(buf);
    }
  };

  const storeThumbDataUrl = (key: string, dataUrl: string): boolean => {
    const prefix = 'data:image/jpeg;base64,';
    if (!key || !dataUrl.startsWith(prefix)) return false;
    const b64 = dataUrl.slice(prefix.length);
    if (b64.length === 0 || b64.length > 360000) return false;
    try {
      const buf = Buffer.from(b64, 'base64');
      if (buf.length < 20 || buf.length > 260000) return false;
      setThumbCache(key, buf);
      return true;
    } catch {
      return false;
    }
  };

  const resolvePlaceholderSvg = (label: string, accent = '#3f3f46'): string => {
    const safe = String(label || 'Item')
      .replace(/[<>&"']/g, '')
      .slice(0, 18);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="110" viewBox="0 0 160 110"><rect width="160" height="110" fill="#18181f"/><rect x="4" y="4" width="152" height="102" rx="6" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="4 3"/><text x="80" y="59" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="11" font-weight="600">${safe}</text></svg>`;
  };

  // Respect explicit user Stop Engine toggle — NEVER auto-restart until user clicks Start!
  let controllerEngineStoppedByUser = false;
  const ensureBridgeRunningIfAllowed = (): boolean => {
    if (controllerEngineStoppedByUser) return false;
    if (!mouseBridge.getStatus().running) mouseBridge.start();
    return mouseBridge.getStatus().running;
  };

  // Coalesced mouse move accumulator (prevents stale packet queue & PC lag!)
  let pendingMoveDx = 0;
  let pendingMoveDy = 0;
  let moveFlushScheduled: NodeJS.Timeout | null = null;
  const flushCoalescedMove = () => {
    moveFlushScheduled = null;
    if (pendingMoveDx === 0 && pendingMoveDy === 0) return;
    const dx = Math.round(pendingMoveDx);
    const dy = Math.round(pendingMoveDy);
    pendingMoveDx = 0;
    pendingMoveDy = 0;
    if (dx === 0 && dy === 0) return;
    if (!ensureBridgeRunningIfAllowed()) return;
    mouseBridge.move(dx, dy);
  };
  const enqueueMoveDelta = (dx: number, dy: number) => {
    pendingMoveDx += dx;
    pendingMoveDy += dy;
    if (!moveFlushScheduled) {
      moveFlushScheduled = setTimeout(flushCoalescedMove, 8);
    }
  };

  const buildControllerState = () => {
    const st = mouseBridge.getStatus();
    return {
      ...st,
      hasNativeBridge,
      connectedCount: controllerSockets.size,
      studioConnectedCount: studioSockets.size,
      mouseDpi: controllerConfig.mouseDpi,
      pointerAcceleration: controllerConfig.pointerAcceleration,
    };
  };

  const broadcastToSet = (targets: Set<WebSocket>, payload: string) => {
    for (const sock of targets) {
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(payload);
        } catch {
          // ignore broken socket
        }
      }
    }
  };

  const broadcastPhonePresence = () => {
    const payload = JSON.stringify({
      t: 'phone_presence',
      connectedCount: controllerSockets.size,
      ts: Date.now(),
    });
    broadcastToSet(studioSockets, payload);
  };

  const broadcastControllerState = () => {
    const payload = JSON.stringify({ t: 'state', ...buildControllerState() });
    broadcastToSet(controllerSockets, payload);
  };

  const broadcastControllerConfig = () => {
    const payload = JSON.stringify({
      t: 'config',
      ...controllerConfig,
      httpsPort: getActiveHttpsPort(),
    });
    broadcastToSet(controllerSockets, payload);
  };

  const broadcastStudioLayoutToStudio = (items: ControllerStudioItem[]) => {
    const payload = JSON.stringify({ t: 'studio_layout', items, ts: Date.now() });
    broadcastToSet(studioSockets, payload);
  };

  const relayWorkspaceActionToStudio = (msg: Record<string, unknown>) => {
    const payload = JSON.stringify({
      t: 'ws_action',
      action: String(msg.action || ''),
      layerId: typeof msg.layerId === 'string' ? msg.layerId : undefined,
      layerIds: Array.isArray(msg.layerIds) ? msg.layerIds.map(String) : undefined,
      mode: typeof msg.mode === 'string' ? msg.mode : undefined,
      deleteMode: typeof msg.deleteMode === 'string' ? msg.deleteMode : undefined,
      enabled: typeof msg.enabled === 'boolean' ? msg.enabled : undefined,
      photoId: typeof msg.photoId === 'string' ? msg.photoId : undefined,
      photoIds: Array.isArray(msg.photoIds) ? msg.photoIds.map(String) : undefined,
      used: typeof msg.used === 'boolean' ? msg.used : undefined,
      layoutId: typeof msg.layoutId === 'string' ? msg.layoutId : undefined,
      psdId: typeof msg.psdId === 'string' ? msg.psdId : undefined,
      ts: Date.now(),
    });
    console.log('[Workspace Action → Studio]', msg.action, msg.photoId || msg.layoutId || msg.psdId || '');
    enqueueStudioCommand(JSON.parse(payload) as Record<string, unknown>);
    broadcastToSet(studioSockets, payload);
  };

  let controllerCmdSeq = 0;
  const controllerPendingCmds: Array<{ seq: number; msg: Record<string, unknown> }> = [];
  const enqueueStudioCommand = (msg: Record<string, unknown>): number => {
    controllerCmdSeq += 1;
    controllerPendingCmds.push({ seq: controllerCmdSeq, msg });
    if (controllerPendingCmds.length > 100) {
      controllerPendingCmds.splice(0, controllerPendingCmds.length - 100);
    }
    return controllerCmdSeq;
  };

  const relayVoiceToStudio = (msg: Record<string, unknown>): number => {
    const outType =
      msg.t === 'canvas_cmd' ? 'canvas_cmd' : msg.t === 'studio_action' ? 'studio_action' : 'voice';
    const transcript = String(msg.transcript || msg.text || '').trim();
    const obj: Record<string, unknown> = {
      t: outType,
      action: String(msg.action || '').trim(),
      text: transcript,
      transcript,
      count: typeof msg.count === 'number' ? msg.count : undefined,
      side: msg.side === 'left' || msg.side === 'right' ? msg.side : undefined,
      rounded: typeof msg.rounded === 'boolean' ? msg.rounded : undefined,
      stroke: typeof msg.stroke === 'boolean' ? msg.stroke : undefined,
      layoutId: typeof msg.layoutId === 'string' ? msg.layoutId : undefined,
      ruleId: typeof msg.ruleId === 'string' ? msg.ruleId : undefined,
      layerIds: Array.isArray(msg.layerIds) ? msg.layerIds.map(String) : undefined,
      ts: Date.now(),
    };
    const seq = enqueueStudioCommand(obj);
    obj.seq = seq;
    const payload = JSON.stringify(obj);
    console.log(`[${outType} → Studio #${seq}]`, obj.action || '(text)', '|', transcript);
    broadcastToSet(studioSockets, payload);
    return seq;
  };

  const applyControllerEvent = (msg: Record<string, unknown>): { broadcast: boolean } => {
    const type = String(msg.t || msg.type || '');
    if (type === 'm' || type === 'move') {
      const dx = Number(msg.dx) || 0;
      const dy = Number(msg.dy) || 0;
      if (dx !== 0 || dy !== 0) enqueueMoveDelta(dx, dy);
      return { broadcast: false };
    }
    if (type === 'voice' || type === 'studio_action' || type === 'canvas_cmd') {
      relayVoiceToStudio(msg);
      return { broadcast: false };
    }
    if (type === 'ws_action') {
      relayWorkspaceActionToStudio(msg);
      return { broadcast: false };
    }
    if (type !== 'ping') {
      console.log('[Controller Input]', msg);
    }
    if (type === 'w' || type === 'wheel') {
      const dy = Number(msg.dy) || 0;
      const dx = Number(msg.dx) || 0;
      if (!ensureBridgeRunningIfAllowed()) return { broadcast: false };
      mouseBridge.wheel(dy, dx);
      return { broadcast: false };
    }
    if (type === 'c' || type === 'click' || type === 'mouse') {
      const rawBtn = String(msg.btn || msg.button || 'left');
      const btn: 'left' | 'right' | 'middle' =
        rawBtn === 'right' || rawBtn === 'middle' ? rawBtn : 'left';
      const rawKind = String(msg.kind || msg.action || 'click');
      const kind: 'down' | 'up' | 'click' | 'dblclick' =
        rawKind === 'down' || rawKind === 'up' || rawKind === 'dblclick' ? rawKind : 'click';
      // Flush any queued delta first so clicks hit the exact final cursor position!
      flushCoalescedMove();
      if (!ensureBridgeRunningIfAllowed()) return { broadcast: false };
      mouseBridge.mouseButton(btn, kind);
      return { broadcast: kind === 'down' || kind === 'up' };
    }
    if (type === 'k' || type === 'key') {
      const key = String(msg.key || '').trim();
      if (!key) return { broadcast: false };
      const rawAction = String(msg.action || 'tap');
      const action: 'down' | 'up' | 'tap' =
        rawAction === 'down' || rawAction === 'up' ? rawAction : 'tap';
      if (!ensureBridgeRunningIfAllowed()) return { broadcast: false };
      mouseBridge.key(key, action);
      const low = key.toLowerCase();
      return { broadcast: low === 'shift' || low === 'ctrl' || low === 'control' || low === 'alt' };
    }
    if (type === 'cb' || type === 'combo') {
      const mods = Array.isArray(msg.mods) ? msg.mods.map((m) => String(m)) : [];
      const key = String(msg.key || '').trim();
      if (!key) return { broadcast: false };
      if (!ensureBridgeRunningIfAllowed()) return { broadcast: false };
      mouseBridge.combo(mods, key);
      return { broadcast: false };
    }
    if (type === 'mode') {
      mouseBridge.setMode(msg.mode === 'studio' ? 'studio' : 'pc');
      return { broadcast: true };
    }
    if (type === 'dpi') {
      const nextDpi = Math.max(400, Math.min(2400, Math.round(Number(msg.dpi) || 1200)));
      controllerConfig = { ...controllerConfig, mouseDpi: nextDpi };
      broadcastControllerConfig();
      return { broadcast: true };
    }
    if (type === 'studio_layout') {
      const nextLayout = normalizeControllerStudioLayout(msg.items);
      controllerConfig = { ...controllerConfig, studioLayout: nextLayout };
      persistStudioLayoutToDisk(nextLayout);
      broadcastControllerConfig();
      broadcastStudioLayoutToStudio(nextLayout);
      return { broadcast: false };
    }
    if (type === 'rel' || type === 'release_all') {
      mouseBridge.releaseAll();
      return { broadcast: true };
    }
    return { broadcast: false };
  };

  app.get('/controller', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(getControllerHtml());
  });

  let actualPort = PORT;
  let actualHttpsPort = 0;
  let httpServerRef: http.Server | null = null;
  let httpsServerRef: https.Server | null = null;
  const getActivePort = (): number => {
    const addr = httpServerRef?.address();
    if (addr && typeof addr === 'object' && typeof addr.port === 'number' && addr.port > 0) {
      return addr.port;
    }
    return actualPort;
  };
  const getActiveHttpsPort = (): number => {
    const addr = httpsServerRef?.address();
    if (addr && typeof addr === 'object' && typeof addr.port === 'number' && addr.port > 0) {
      return addr.port;
    }
    return actualHttpsPort;
  };

  app.get('/api/controller/info', async (req: Request, res: Response) => {
    try {
      const livePort = getActivePort();
      const liveHttpsPort = getActiveHttpsPort();
      const hasHttps = liveHttpsPort > 0;
      const preferHttp = String(req.query.protocol || '').toLowerCase() === 'http';
      const detected = getLanIpv4Interfaces();
      const interfaces = detected.map((item) => {
        const httpUrl = `http://${item.address}:${livePort}/controller`;
        const httpsUrl = hasHttps ? `https://${item.address}:${liveHttpsPort}/controller` : '';
        return {
          name: item.name,
          address: item.address,
          url: hasHttps && !preferHttp ? httpsUrl : httpUrl,
          httpUrl,
          httpsUrl: httpsUrl || undefined,
        };
      });
      const urls = interfaces.map((i) => i.url);

      const requestedIp = String(req.query.ip || '').trim();
      const isRequestedValid = requestedIp.length > 0 && isValidLanIpv4(requestedIp);

      const hostHeader = String(req.headers.host || '').split(':')[0].trim();
      const fallbackHost = isValidLanIpv4(hostHeader) ? hostHeader : '';

      const selectedIp = isRequestedValid
        ? requestedIp
        : interfaces[0]?.address || fallbackHost || '';

      const targetIp = selectedIp || '127.0.0.1';
      const httpUrl = `http://${targetIp}:${livePort}/controller`;
      const httpsUrl = hasHttps ? `https://${targetIp}:${liveHttpsPort}/controller` : '';
      const primaryUrl = hasHttps && !preferHttp ? httpsUrl : httpUrl;

      const qrDataUrl = await QRCode.toDataURL(primaryUrl, {
        width: 240,
        margin: 1,
        color: { dark: '#0d0e11', light: '#ffffff' },
      });

      res.json({
        ...buildControllerState(),
        port: livePort,
        httpsPort: liveHttpsPort,
        hasHttps,
        httpUrl,
        httpsUrl: httpsUrl || null,
        selectedIp,
        interfaces,
        primaryUrl,
        urls: urls.length > 0 ? urls : [primaryUrl],
        qrDataUrl,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/controller/start', (_req: Request, res: Response) => {
    controllerEngineStoppedByUser = false;
    mouseBridge.start();
    broadcastControllerState();
    res.json({ ok: true, stoppedByUser: false, ...buildControllerState() });
  });

  app.post('/api/controller/stop', (_req: Request, res: Response) => {
    controllerEngineStoppedByUser = true;
    mouseBridge.stop();
    broadcastControllerState();
    res.json({ ok: true, stoppedByUser: true, ...buildControllerState() });
  });

  app.use('/api/controller', (_req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.get('/api/controller/state', (_req: Request, res: Response) => {
    lastHttpControllerAt = Date.now();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      stoppedByUser: controllerEngineStoppedByUser,
      ...buildControllerState(),
      sheet: controllerWorkspace.sheet,
      previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
      selectedLayerIds: controllerWorkspace.selectedLayerIds,
      selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
      smartObject: controllerWorkspace.smartObject,
      autoClip: controllerWorkspace.autoClip,
      bgHistory: controllerWorkspace.bgHistory,
    });
  });

  app.post('/api/controller/mode', (req: Request, res: Response) => {
    const nextMode = req.body?.mode === 'studio' ? 'studio' : 'pc';
    mouseBridge.setMode(nextMode);
    broadcastControllerState();
    res.json({ ok: true, ...buildControllerState() });
  });

  app.post('/api/controller/release-all', (_req: Request, res: Response) => {
    mouseBridge.releaseAll();
    broadcastControllerState();
    res.json({ ok: true, ...buildControllerState() });
  });

  const handleControllerInputHttp = (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = applyControllerEvent(body);
      if (result.broadcast) broadcastControllerState();
      res.json({ ok: true, ...buildControllerState() });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };

  app.post('/api/controller/input', handleControllerInputHttp);
  app.post('/api/controller/event', handleControllerInputHttp);

  app.get('/api/controller/config', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ...controllerConfig,
      httpsPort: getActiveHttpsPort(),
      httpPort: getActivePort(),
    });
  });

  app.post('/api/controller/config', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (body.mouseDpi !== undefined) {
      controllerConfig.mouseDpi = Math.max(400, Math.min(2400, Math.round(Number(body.mouseDpi) || 1200)));
    }
    if (typeof body.pointerAcceleration === 'boolean') {
      controllerConfig.pointerAcceleration = body.pointerAcceleration;
    }
    if (body.voice && typeof body.voice === 'object') {
      const v = body.voice as Record<string, unknown>;
      controllerConfig.voice = {
        enablePhoneMic: v.enablePhoneMic !== false,
        language: typeof v.language === 'string' ? v.language : 'en-IN',
        commands: Array.isArray(v.commands) ? v.commands : controllerConfig.voice.commands,
      };
    }
    if (Array.isArray(body.studioLayout)) {
      controllerConfig.studioLayout = normalizeControllerStudioLayout(body.studioLayout);
      persistStudioLayoutToDisk(controllerConfig.studioLayout);
    }
    broadcastControllerConfig();
    broadcastControllerState();
    res.json({
      ok: true,
      ...controllerConfig,
      httpsPort: getActiveHttpsPort(),
    });
  });

  app.post('/api/controller/studio-layout', (req: Request, res: Response) => {
    const items = normalizeControllerStudioLayout((req.body as { items?: unknown })?.items);
    controllerConfig.studioLayout = items;
    persistStudioLayoutToDisk(items);
    broadcastControllerConfig();
    broadcastStudioLayoutToStudio(items);
    res.json({ ok: true, studioLayout: items });
  });

  // Kept as harmless no-op for backward compatibility after removing Loaded Layouts section
  app.post('/api/controller/layouts', (_req: Request, res: Response) => {
    res.json({ ok: true, count: 0 });
  });

  app.get('/api/controller/poll', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const since = Math.max(0, Number(req.query.since) || 0);
    const cmds = controllerPendingCmds.filter((item) => item.seq > since);
    const phoneActive =
      controllerSockets.size > 0 || Date.now() - lastHttpControllerAt < 30000;
    res.json({
      ok: true,
      latestSeq: controllerCmdSeq,
      phoneActive,
      cmds,
    });
  });

  app.post('/api/controller/voice', (req: Request, res: Response) => {
    lastHttpControllerAt = Date.now();
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const seq = relayVoiceToStudio({ ...body, t: 'voice' });
    res.json({ ok: true, delivered: studioSockets.size, seq });
  });

  app.post('/api/controller/studio-action', (req: Request, res: Response) => {
    lastHttpControllerAt = Date.now();
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const seq = relayVoiceToStudio({ ...body, t: 'studio_action' });
    res.json({ ok: true, delivered: studioSockets.size, seq });
  });

  const STUDIO_TAB_ACTIONS = new Set([
    'new_sheet',
    'change_bg',
    'bg_back',
    'bg_next',
    'open_images',
    'clip_images',
    'move_tool',
    'move',
    'free_transform',
    'apply_enter',
    'apply',
    'cancel_esc',
    'cancel',
    'undo',
    'redo',
    'save_sheet',
    'save_psd',
    'delete_layer',
    'delete',
    'next_sheet',
    'prev_sheet',
    'share',
    'auto_album',
    'layout_builder',
    'insert_layout',
    'magic_box',
    'magic_box_v',
  ]);

  app.post('/api/controller/action', (req: Request, res: Response) => {
    lastHttpControllerAt = Date.now();
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const act = String(body.action || '');
    const hasText = Boolean(String(body.text || body.transcript || '').trim());
    if (
      body.t === 'studio_action' ||
      body.t === 'voice' ||
      body.t === 'canvas_cmd' ||
      STUDIO_TAB_ACTIONS.has(act) ||
      (!act && hasText)
    ) {
      const seq = relayVoiceToStudio(body);
      res.json({ ok: true, delivered: studioSockets.size, seq });
    } else {
      relayWorkspaceActionToStudio(body);
      res.json({ ok: true, delivered: studioSockets.size, seq: controllerCmdSeq });
    }
  });

  // Lightweight Workspace Sync (PC Studio -> Server -> Phone /controller)
  app.post('/api/controller/items', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (body.clearThumbs === true) {
      thumbCache.clear();
    }
    let listDirty = false;

    if (body.sheet && typeof body.sheet === 'object') {
      const sh = body.sheet as Record<string, unknown>;
      const rawLayers = Array.isArray(sh.layers) ? sh.layers : [];
      const layers: ControllerWorkspaceLayer[] = rawLayers.slice(0, 300).map((item) => {
        const l = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: String(l.id || ''),
          name: String(l.name || 'Layer').slice(0, 80),
          type: String(l.type || 'image'),
          x: Math.max(-0.5, Math.min(1.5, Number(l.x) || 0)),
          y: Math.max(-0.5, Math.min(1.5, Number(l.y) || 0)),
          w: Math.max(0.005, Math.min(2.0, Number(l.w) || 0.05)),
          h: Math.max(0.005, Math.min(2.0, Number(l.h) || 0.05)),
          rotation: typeof l.rotation === 'number' ? l.rotation : 0,
          isClipBox: Boolean(l.isClipBox),
          isShapeLayer: Boolean(l.isShapeLayer),
          hasPhoto: Boolean(l.hasPhoto),
          selected: Boolean(l.selected),
          selectOrder: typeof l.selectOrder === 'number' ? l.selectOrder : undefined,
        };
      }).filter((l) => l.id);

      const rawBoxCounts =
        sh.boxCounts && typeof sh.boxCounts === 'object'
          ? (sh.boxCounts as Record<string, unknown>)
          : null;
      const boxCounts = rawBoxCounts
        ? {
            total: Math.max(0, Number(rawBoxCounts.total) || 0),
            portrait: Math.max(0, Number(rawBoxCounts.portrait) || 0),
            landscape: Math.max(0, Number(rawBoxCounts.landscape) || 0),
          }
        : undefined;

      controllerWorkspace.sheet = {
        id: String(sh.id || ''),
        title: String(sh.title || 'Sheet').slice(0, 80),
        workWidth: Math.max(1, Number(sh.workWidth) || 36),
        workHeight: Math.max(1, Number(sh.workHeight) || 12),
        layers,
        ...(boxCounts ? { boxCounts } : {}),
      };
    }

    if (Array.isArray(body.images)) {
      listDirty = true;
      controllerWorkspace.images = body.images.slice(0, 2000).map((item) => {
        const im = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const id = String(im.id || '');
        const inlineThumb = typeof im.thumbDataUrl === 'string' ? im.thumbDataUrl : '';
        if (id && inlineThumb.startsWith('data:image/jpeg;base64,') && inlineThumb.length < 60000) {
          storeThumbDataUrl(`image:${id}`, inlineThumb);
        }
        const rawThumbFile = typeof im.thumbFile === 'string' ? path.basename(im.thumbFile) : undefined;
        let resolvedThumbFile = rawThumbFile && rawThumbFile.endsWith('.jpg') ? rawThumbFile : undefined;
        if (!resolvedThumbFile && typeof im.thumbUrl === 'string' && im.thumbUrl.includes('file=')) {
          try {
            const parsedUrl = new URL(im.thumbUrl, 'http://localhost');
            const f = path.basename(parsedUrl.searchParams.get('file') || '');
            if (f.endsWith('.jpg')) resolvedThumbFile = f;
          } catch {
            // ignore
          }
        }
        const orient: 'portrait' | 'landscape' | 'square' =
          im.orientation === 'portrait' || im.orientation === 'square' ? im.orientation : 'landscape';
        const border: 'yellow' | 'red' | 'normal' =
          im.border === 'red' || im.border === 'yellow' ? im.border : 'normal';
        return {
          id,
          name: String(im.name || '').slice(0, 120),
          width: Number(im.width) || 0,
          height: Number(im.height) || 0,
          orientation: orient,
          border,
          isUsed: Boolean(im.isUsed),
          isSelected: Boolean(im.isSelected),
          serverDir: typeof im.serverDir === 'string' ? im.serverDir : undefined,
          thumbFile: resolvedThumbFile,
        };
      }).filter((im) => im.id);
    }

    if (Array.isArray(body.layouts)) {
      listDirty = true;
      controllerWorkspace.layouts = body.layouts.slice(0, 400).map((item) => {
        const lo = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const id = String(lo.id || '');
        const inlineThumb = typeof lo.thumbDataUrl === 'string' ? lo.thumbDataUrl : '';
        if (id && inlineThumb.startsWith('data:image/jpeg;base64,') && inlineThumb.length < 180000) {
          storeThumbDataUrl(`layout:${id}`, inlineThumb);
        }
        return {
          id,
          name: String(lo.name || '').slice(0, 100),
          totalSlots: Number(lo.totalSlots) || 0,
          portraitCount: Number(lo.portraitCount) || 0,
          landscapeCount: Number(lo.landscapeCount) || 0,
          filePath: typeof lo.filePath === 'string' && lo.filePath.trim() ? lo.filePath.trim() : undefined,
        };
      }).filter((lo) => lo.id);
    }

    if (Array.isArray(body.psds)) {
      listDirty = true;
      controllerWorkspace.psds = body.psds.slice(0, 400).map((item) => {
        const ps = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const id = String(ps.id || '');
        const inlineThumb = typeof ps.thumbDataUrl === 'string' ? ps.thumbDataUrl : '';
        if (id && inlineThumb.startsWith('data:image/jpeg;base64,') && inlineThumb.length < 180000) {
          storeThumbDataUrl(`psd:${id}`, inlineThumb);
        }
        return {
          id,
          name: String(ps.name || '').slice(0, 100),
          totalSlots: Number(ps.totalSlots) || 0,
          portraitCount: Number(ps.portraitCount) || 0,
          landscapeCount: Number(ps.landscapeCount) || 0,
          filePath: typeof ps.filePath === 'string' && ps.filePath.trim() ? ps.filePath.trim() : undefined,
        };
      }).filter((ps) => ps.id);
    }

    if (Array.isArray(body.selectedLayerIds)) {
      controllerWorkspace.selectedLayerIds = body.selectedLayerIds.map(String);
    }
    if (Array.isArray(body.selectedPhotoIds)) {
      controllerWorkspace.selectedPhotoIds = body.selectedPhotoIds.map(String);
    }
    if (typeof body.smartObject === 'boolean') {
      controllerWorkspace.smartObject = body.smartObject;
    }
    if (typeof body.autoClip === 'boolean') {
      controllerWorkspace.autoClip = body.autoClip;
    }
    if (body.bgHistory && typeof body.bgHistory === 'object') {
      const bh = body.bgHistory as Record<string, unknown>;
      controllerWorkspace.bgHistory = {
        index: typeof bh.index === 'number' ? bh.index : -1,
        total: Math.max(0, Number(bh.total) || 0),
        canBack: Boolean(bh.canBack),
        canNext: Boolean(bh.canNext),
      };
    }

    controllerWorkspace.version += 1;
    if (listDirty) controllerWorkspace.listVersion += 1;

    broadcastToSet(
      controllerSockets,
      JSON.stringify({
        t: 'ws_items_sync',
        version: controllerWorkspace.version,
        listVersion: controllerWorkspace.listVersion,
        listDirty,
        sheet: controllerWorkspace.sheet,
        selectedLayerIds: controllerWorkspace.selectedLayerIds,
        selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
        smartObject: controllerWorkspace.smartObject,
        autoClip: controllerWorkspace.autoClip,
        bgHistory: controllerWorkspace.bgHistory,
        previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
      })
    );

    res.json({ ok: true, version: controllerWorkspace.version, listVersion: controllerWorkspace.listVersion });
  });

  app.get('/api/controller/items', (_req: Request, res: Response) => {
    lastHttpControllerAt = Date.now();
    const images = controllerWorkspace.images.map((im) => ({
      id: im.id,
      name: im.name,
      width: im.width,
      height: im.height,
      orientation: im.orientation,
      border: im.border,
      isUsed: im.isUsed,
      isSelected: im.isSelected,
      thumbUrl: `/api/controller/thumb?type=image&id=${encodeURIComponent(im.id)}`,
    }));
    const layouts = controllerWorkspace.layouts.map((lo) => ({
      ...lo,
      thumbUrl: `/api/controller/layout-thumb/${encodeURIComponent(lo.id)}`,
    }));
    const psds = controllerWorkspace.psds.map((ps) => ({
      ...ps,
      thumbUrl: `/api/controller/thumb?type=psd&id=${encodeURIComponent(ps.id)}`,
    }));
    let usedCount = 0;
    for (const im of controllerWorkspace.images) if (im.isUsed) usedCount++;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      version: controllerWorkspace.version,
      listVersion: controllerWorkspace.listVersion,
      studioConnected: studioSockets.size > 0,
      sheet: controllerWorkspace.sheet,
      previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
      selectedLayerIds: controllerWorkspace.selectedLayerIds,
      selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
      smartObject: controllerWorkspace.smartObject,
      autoClip: controllerWorkspace.autoClip,
      bgHistory: controllerWorkspace.bgHistory,
      counts: {
        totalImages: images.length,
        used: usedCount,
        unused: images.length - usedCount,
        layouts: layouts.length,
        psds: psds.length,
      },
      images,
      layouts,
      psds,
    });
  });

  // Upload cached 160px JPEG thumbnail from PC Studio
  app.post('/api/controller/thumb', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const type = String(body.type || '');
    const id = String(body.id || '');
    const key = String(body.key || (type && id ? `${type}:${id}` : ''));
    const jpeg = String(body.jpeg || '');
    const ok = storeThumbDataUrl(key, jpeg);
    if (!ok) {
      // Unblock waiting GET requests with null so phone doesn't hang
      const pending = pendingThumbReqs.get(key);
      if (pending) {
        clearTimeout(pending.timer);
        pendingThumbReqs.delete(key);
        pending.resolve(null);
      }
    }
    res.json({ ok });
  });

  const serveControllerThumb = async (
    rawType: 'image' | 'layout' | 'psd',
    id: string,
    res: Response
  ) => {
    const key = `${rawType}:${id}`;
    const cached = thumbCache.get(key);
    if (cached) {
      cached.ts = Date.now();
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.buf);
      return;
    }

    // Ultra-fast disk-first path for mobile Images: ALWAYS serve tiny .rapid_thumbs JPEG (never full-res!)
    if (rawType === 'image') {
      const meta = controllerWorkspace.images.find((im) => im.id === id);
      if (meta?.serverDir) {
        const absDir = path.resolve(meta.serverDir);
        const thumbDir = path.join(absDir, THUMB_CACHE_DIR_NAME);
        if (meta.thumbFile) {
          const directThumb = path.join(thumbDir, path.basename(meta.thumbFile));
          if (fs.existsSync(directThumb)) {
            res.setHeader('Content-Type', 'image/jpeg');
            res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
            res.sendFile(directThumb);
            return;
          }
        }
        if (meta.name && fs.existsSync(thumbDir)) {
          const cleanPrefix = `${path.basename(meta.name).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 110)}__`;
          try {
            const match = fs.readdirSync(thumbDir).find((f) => f.startsWith(cleanPrefix) && f.endsWith('.jpg'));
            if (match) {
              res.setHeader('Content-Type', 'image/jpeg');
              res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
              res.sendFile(path.join(thumbDir, match));
              return;
            }
          } catch {
            // ignore
          }
        }
        // Try instant EXIF embedded thumbnail extraction directly on disk before asking PC
        if (meta.name && /\.jpe?g$/i.test(meta.name)) {
          const fullImg = path.resolve(absDir, path.basename(meta.name));
          if (fullImg.startsWith(absDir) && fs.existsSync(fullImg)) {
            const exifBuf = await extractExifThumbnailBuffer(fullImg);
            if (exifBuf) {
              storeThumbDataUrl(key, `data:image/jpeg;base64,${exifBuf.toString('base64')}`);
              res.setHeader('Content-Type', 'image/jpeg');
              res.setHeader('Cache-Control', 'public, max-age=86400');
              res.send(exifBuf);
              return;
            }
          }
        }
      }
    }

    // Ultra-fast server-side PSD embedded thumbnail (Resource 1036) for Layouts & PSDs
    if (rawType === 'layout' || rawType === 'psd') {
      const list = rawType === 'layout' ? controllerWorkspace.layouts : controllerWorkspace.psds;
      const meta = list.find((t) => t.id === id);
      if (meta?.filePath && /\.(psd|psb)$/i.test(meta.filePath) && fs.existsSync(meta.filePath)) {
        const psdThumb = await extractPsdThumbnailJpeg(meta.filePath);
        if (psdThumb) {
          thumbCache.set(key, { buf: psdThumb, ts: Date.now() });
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(psdThumb);
          return;
        }
      }
    }

    // Ask connected PC Studio to send the tiny 160px JPEG thumbnail on demand
    let buf: Buffer | null = null;
    if (studioSockets.size > 0) {
      let pending = pendingThumbReqs.get(key);
      if (!pending) {
        let resolveFn!: (b: Buffer | null) => void;
        const promise = new Promise<Buffer | null>((resolve) => {
          resolveFn = resolve;
        });
        const timer = setTimeout(() => {
          pendingThumbReqs.delete(key);
          resolveFn(null);
        }, 5000);
        pending = { promise, resolve: resolveFn, timer };
        pendingThumbReqs.set(key, pending);
        broadcastToSet(studioSockets, JSON.stringify({ t: 'thumb_req', key, type: rawType, id }));
      }
      buf = await pending.promise;
    }

    if (buf) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
      return;
    }

    const label = rawType === 'layout' ? 'LAYOUT' : rawType === 'psd' ? 'PSD' : 'PHOTO';
    const accent = rawType === 'layout' ? '#e5a93c' : rawType === 'psd' ? '#38bdf8' : '#3f3f46';
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/svg+xml').send(resolvePlaceholderSvg(label, accent));
  };

  // Dedicated local HTTP endpoint for Mobile Controller Canvas layout/PSD thumbnails (supports ?path=...)
  app.get('/api/controller/layout-thumb', async (req: Request, res: Response) => {
    const rawPath = String(req.query.path || '').trim();
    if (!rawPath || !/\.(psd|psb)$/i.test(rawPath)) {
      res.status(400).type('image/svg+xml').send(resolvePlaceholderSvg('LAYOUT', '#e5a93c'));
      return;
    }
    const resolved = path.resolve(rawPath);
    const cacheKey = `path:${resolved}`;
    const cached = thumbCache.get(cacheKey);
    if (cached) {
      cached.ts = Date.now();
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.buf);
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).type('image/svg+xml').send(resolvePlaceholderSvg('MISSING', '#ef4444'));
      return;
    }
    const thumb = await extractPsdThumbnailJpeg(resolved);
    if (thumb) {
      thumbCache.set(cacheKey, { buf: thumb, ts: Date.now() });
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(thumb);
      return;
    }
    res.status(404).type('image/svg+xml').send(resolvePlaceholderSvg('PSD', '#38bdf8'));
  });

  app.get('/api/controller/layout-thumb/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).type('image/svg+xml').send(resolvePlaceholderSvg('LAYOUT', '#e5a93c'));
      return;
    }
    await serveControllerThumb('layout', id, res);
  });

  // Serve cached 160px JPEG thumbnail (asks PC Studio lazily on cache miss)
  app.get('/api/controller/thumb', async (req: Request, res: Response) => {
    const rawType = String(req.query.type || '');
    const id = String(req.query.id || '').trim();
    if (!id || (rawType !== 'image' && rawType !== 'layout' && rawType !== 'psd')) {
      res.status(400).type('image/svg+xml').send(resolvePlaceholderSvg('Invalid', '#ef4444'));
      return;
    }
    await serveControllerThumb(rawType, id, res);
  });

  app.post('/api/controller/preview', (req: Request, res: Response) => {
    const jpeg = String(req.body?.jpeg || '');
    if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length < 400000) {
      latestPreviewJpeg = jpeg;
      previewVersion += 1;
      broadcastToSet(
        controllerSockets,
        JSON.stringify({
          t: 'preview',
          previewUrl: `/api/controller/preview.jpg?v=${previewVersion}`,
          jpeg,
        })
      );
    }
    res.json({ ok: true, previewVersion });
  });

  app.get('/api/controller/preview.jpg', (_req: Request, res: Response) => {
    const prefix = 'data:image/jpeg;base64,';
    if (!latestPreviewJpeg.startsWith(prefix)) {
      res.setHeader('Cache-Control', 'no-store');
      res.type('image/svg+xml').send(resolvePlaceholderSvg('No Sheet', '#3f3f46'));
      return;
    }
    try {
      const buf = Buffer.from(latestPreviewJpeg.slice(prefix.length), 'base64');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buf);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/api/controller/preview', (_req: Request, res: Response) => {
    res.json({
      jpeg: latestPreviewJpeg || null,
      previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
    });
  });

  if (isProd) {
    // Installed .exe aur local dist dono ke liye sahi path
    const baseDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();
    const distPath = fs.existsSync(path.resolve(baseDir, '../dist'))
      ? path.resolve(baseDir, '../dist')
      : path.resolve(process.cwd(), 'dist');

    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  httpServerRef = httpServer;
  const wss = new WebSocketServer({ noServer: true });

  const handleWsUpgrade = (
    req: http.IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer
  ) => {
    try {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      if (parsed.pathname !== '/ws/controller') return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  };
  httpServer.on('upgrade', handleWsUpgrade);

  const heartbeat = setInterval(() => {
    for (const sock of wss.clients) {
      if (wsAlive.get(sock) === false) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      wsAlive.set(sock, false);
      try {
        sock.ping();
      } catch {
        // ignore
      }
    }
  }, 15000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  wss.on('connection', (sock, req) => {
    const reqUrl = new URL(req.url || '/ws/controller', 'http://127.0.0.1');
    const role = reqUrl.searchParams.get('role') || 'phone';
    wsAlive.set(sock, true);

    if (role === 'studio') {
      studioSockets.add(sock);
      try {
        sock.send(JSON.stringify({ t: 'state', ...buildControllerState() }));
      } catch {
        // ignore
      }
      broadcastControllerState();
      sock.on('pong', () => wsAlive.set(sock, true));
      sock.on('message', (raw) => {
        wsAlive.set(sock, true);
        try {
          const msg = JSON.parse(String(raw)) as Record<string, unknown>;
          if (msg.t === 'ping' && sock.readyState === WebSocket.OPEN) {
            sock.send(JSON.stringify({ t: 'state', ...buildControllerState() }));
          } else if (msg.t === 'thumb_data' && typeof msg.key === 'string') {
            const ok = typeof msg.jpeg === 'string' && storeThumbDataUrl(msg.key, msg.jpeg);
            if (!ok) {
              const pending = pendingThumbReqs.get(msg.key);
              if (pending) {
                clearTimeout(pending.timer);
                pendingThumbReqs.delete(msg.key);
                pending.resolve(null);
              }
            }
          }
        } catch {
          // ignore
        }
      });
      const onStudioClose = () => {
        studioSockets.delete(sock);
        broadcastControllerState();
      };
      sock.on('close', onStudioClose);
      sock.on('error', onStudioClose);
      return;
    }

    controllerSockets.add(sock);
    ensureBridgeRunningIfAllowed();

    try {
      sock.send(JSON.stringify({ t: 'state', ...buildControllerState() }));
      sock.send(
        JSON.stringify({
          t: 'config',
          ...controllerConfig,
          httpsPort: getActiveHttpsPort(),
        })
      );
      sock.send(
        JSON.stringify({
          t: 'ws_items_sync',
          version: controllerWorkspace.version,
          listVersion: controllerWorkspace.listVersion,
          listDirty: true,
          sheet: controllerWorkspace.sheet,
          selectedLayerIds: controllerWorkspace.selectedLayerIds,
          selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
          smartObject: controllerWorkspace.smartObject,
          previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
        })
      );
      if (latestPreviewJpeg) {
        sock.send(
          JSON.stringify({
            t: 'preview',
            previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
            jpeg: latestPreviewJpeg,
          })
        );
      }
    } catch {
      // ignore
    }
    broadcastControllerState();
    broadcastPhonePresence();

    sock.on('pong', () => {
      wsAlive.set(sock, true);
    });

    sock.on('message', (raw) => {
      wsAlive.set(sock, true);
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        if (msg.t === 'ping') {
          if (sock.readyState === WebSocket.OPEN) {
            sock.send(JSON.stringify({ t: 'state', ...buildControllerState() }));
          }
          return;
        }
        const { broadcast } = applyControllerEvent(msg);
        if (broadcast) broadcastControllerState();
      } catch {
        // ignore malformed packet
      }
    });

    const handleDisconnect = () => {
      controllerSockets.delete(sock);
      if (controllerSockets.size === 0) {
        pendingMoveDx = 0;
        pendingMoveDy = 0;
        if (moveFlushScheduled) {
          clearTimeout(moveFlushScheduled);
          moveFlushScheduled = null;
        }
        // Auto-release all held Shift/Ctrl/Alt & mouse buttons when phone disconnects
        mouseBridge.releaseAll();
      }
      broadcastControllerState();
      broadcastPhonePresence();
    };

    sock.on('close', handleDisconnect);
    sock.on('error', handleDisconnect);
  });

  let closed = false;
  const closeServerCleanly = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    try {
      mouseBridge.releaseAll();
    } catch {
      // ignore
    }
    try {
      cleanupSessionThumbDirs();
    } catch {
      // ignore
    }
    try {
      for (const sock of wss.clients) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
      }
      wss.close();
    } catch {
      // ignore
    }
    try {
      const s = httpServer as http.Server & { closeAllConnections?: () => void };
      s.closeAllConnections?.();
      httpServer.close();
    } catch {
      // ignore
    }
    try {
      if (httpsServerRef) {
        const hs = httpsServerRef as https.Server & { closeAllConnections?: () => void };
        hs.closeAllConnections?.();
        httpsServerRef.close();
      }
    } catch {
      // ignore
    }
  };

  const serverGlobals = globalThis as unknown as {
    __rapidActivePort?: number;
    __rapidHttpsPort?: number;
    __rapidCloseServer?: () => void;
  };
  serverGlobals.__rapidCloseServer = closeServerCleanly;

  const startHttpsCompanion = async (baseHttpPort: number) => {
    try {
      const lanIps = getLanIpv4Interfaces().map((i) => i.address);
      const creds = await ensureSelfSignedCert(lanIps);
      if (!creds) return;
      const httpsServer = https.createServer({ key: creds.key, cert: creds.cert }, app);
      httpsServerRef = httpsServer;
      httpsServer.on('upgrade', handleWsUpgrade);

      const listenHttps = (candidate: number, maxPort = 3999) => {
        const onErr = (err: NodeJS.ErrnoException) => {
          httpsServer.off('error', onErr);
          if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
            if (candidate > 0 && candidate < maxPort) {
              listenHttps(candidate + 1, maxPort);
              return;
            }
            if (candidate !== 0) {
              listenHttps(0, maxPort);
              return;
            }
          }
          console.warn('[Controller HTTPS] Listen error:', err.message);
        };
        httpsServer.once('error', onErr);
        httpsServer.listen(candidate, '0.0.0.0', () => {
          httpsServer.off('error', onErr);
          const addr = httpsServer.address();
          actualHttpsPort =
            addr && typeof addr === 'object' && typeof addr.port === 'number'
              ? addr.port
              : candidate;
          serverGlobals.__rapidHttpsPort = actualHttpsPort;
          console.log(`RapidAlbum Studio HTTPS Controller running on https://0.0.0.0:${actualHttpsPort}/controller`);
          broadcastControllerConfig();
        });
      };

      const startCandidate = baseHttpPort >= 1024 && baseHttpPort < 3999 ? baseHttpPort + 1 : 3443;
      listenHttps(startCandidate, 3999);
    } catch (err) {
      console.warn('[Controller HTTPS] Companion skipped:', err instanceof Error ? err.message : err);
    }
  };

  const listenWithFallback = (candidatePort: number, maxPort = 3999) => {
    const onError = (err: NodeJS.ErrnoException) => {
      httpServer.off('error', onError);
      if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
        if (candidatePort > 0 && candidatePort < maxPort) {
          listenWithFallback(candidatePort + 1, maxPort);
          return;
        }
        if (candidatePort !== 0) {
          listenWithFallback(0, maxPort);
          return;
        }
      }
      console.error('Server listen error:', err);
    };

    httpServer.once('error', onError);
    httpServer.listen(candidatePort, '0.0.0.0', () => {
      httpServer.off('error', onError);
      const addr = httpServer.address();
      actualPort =
        addr && typeof addr === 'object' && typeof addr.port === 'number'
          ? addr.port
          : candidatePort;
      process.env.PORT = String(actualPort);
      serverGlobals.__rapidActivePort = actualPort;
      console.log(`RapidAlbum Studio server running on http://0.0.0.0:${actualPort}`);
      void startHttpsCompanion(actualPort);
    });
  };

  listenWithFallback(PORT, 3999);

  process.once('SIGTERM', closeServerCleanly);
  process.once('SIGINT', closeServerCleanly);
}

createApp();
