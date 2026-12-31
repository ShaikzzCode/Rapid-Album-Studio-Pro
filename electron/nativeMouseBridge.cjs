/**
 * Bulletproof Persistent Zero-Addon Windows User32.dll Mouse & Keyboard Bridge
 *
 * Uses ONE persistent hidden PowerShell process launched with:
 *   powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand <UTF16LE_BASE64>
 *
 * Why -EncodedCommand instead of -Command -?
 *   - Quotes, newlines, and C# syntax NEVER break PowerShell parsing.
 *   - No conflict between PowerShell's interactive stdin reader and [Console]::OpenStandardInput().
 *   - Every line written to ps.stdin executes immediately with zero buffering delay.
 *   - SetProcessDPIAware() guarantees accurate GetCursorPos/SetCursorPos at 100%-200% Windows scaling.
 *   - Automatically respawns if the PowerShell child exits unexpectedly.
 *   - Safely degrades to state-only tracking on non-Windows platforms.
 */
const { spawn } = require('child_process');

const VK_MAP = {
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
  arrowleft: 0x25,
  up: 0x26,
  arrowup: 0x26,
  right: 0x27,
  arrowright: 0x27,
  down: 0x28,
  arrowdown: 0x28,
  plus: 0xbb,
  minus: 0xbd,
  equal: 0xbb,
};

const MODIFIER_CANONICAL = {
  shift: 'shift',
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
};

const PS_BRIDGE_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Continue'
Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class RapidNativeInput {
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll", SetLastError = true)] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll", SetLastError = true)] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
    [DllImport("user32.dll", SetLastError = true)] public static extern void keybd_event(byte vk, byte scan, uint f, UIntPtr e);

    public const uint LD  = 0x0002;
    public const uint LU  = 0x0004;
    public const uint RD  = 0x0008;
    public const uint RU  = 0x0010;
    public const uint MD  = 0x0020;
    public const uint MU  = 0x0040;
    public const uint WH  = 0x0800;
    public const uint HWH = 0x01000;
    public const uint KU  = 0x0002;

    public static void Move(int dx, int dy, bool clamp, int bx, int by, int bw, int bh) {
        POINT p;
        if (!GetCursorPos(out p)) return;
        int nx = p.X + dx;
        int ny = p.Y + dy;
        if (clamp && bw > 0 && bh > 0) {
            if (nx < bx) nx = bx;
            if (ny < by) ny = by;
            if (nx > bx + bw - 1) nx = bx + bw - 1;
            if (ny > by + bh - 1) ny = by + bh - 1;
        }
        SetCursorPos(nx, ny);
    }

    public static void Btn(uint flag, int data) {
        mouse_event(flag, 0, 0, data, UIntPtr.Zero);
    }

    public static void Click(uint downFlag, uint upFlag) {
        mouse_event(downFlag, 0, 0, 0, UIntPtr.Zero);
        System.Threading.Thread.Sleep(8);
        mouse_event(upFlag, 0, 0, 0, UIntPtr.Zero);
    }

    public static void DblClick() {
        Click(LD, LU);
        System.Threading.Thread.Sleep(35);
        Click(LD, LU);
    }

    public static void KeyDown(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); }
    public static void KeyUp(byte vk) { keybd_event(vk, 0, KU, UIntPtr.Zero); }
    public static void KeyTap(byte vk) {
        keybd_event(vk, 0, 0, UIntPtr.Zero);
        System.Threading.Thread.Sleep(12);
        keybd_event(vk, 0, KU, UIntPtr.Zero);
    }
}
'@
try { [RapidNativeInput]::SetProcessDPIAware() | Out-Null } catch {}
$clamp = $false; $bx = 0; $by = 0; $bw = 0; $bh = 0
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
            'MOVE'        { if ($p.Length -ge 3) { [RapidNativeInput]::Move([int]$p[1], [int]$p[2], $clamp, $bx, $by, $bw, $bh) } }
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
            'REL'         {
                [RapidNativeInput]::KeyUp(0x10)
                [RapidNativeInput]::KeyUp(0x11)
                [RapidNativeInput]::KeyUp(0x12)
                [RapidNativeInput]::Btn([RapidNativeInput]::LU, 0)
                [RapidNativeInput]::Btn([RapidNativeInput]::RU, 0)
                [RapidNativeInput]::Btn([RapidNativeInput]::MU, 0)
            }
            'CLAMP'       { if ($p.Length -ge 5) { $clamp = $true; $bx = [int]$p[1]; $by = [int]$p[2]; $bw = [int]$p[3]; $bh = [int]$p[4] } }
            'UNCLAMP'     { $clamp = $false }
        }
    } catch {
        [Console]::Error.WriteLine($_.Exception.Message)
    }
}
`;

function resolveVk(keyName) {
  if (typeof keyName === 'number' && Number.isFinite(keyName)) {
    const n = Math.round(keyName);
    return n >= 1 && n <= 254 ? n : null;
  }
  const s = String(keyName || '').trim().toLowerCase();
  if (!s) return null;
  if (Object.prototype.hasOwnProperty.call(VK_MAP, s)) {
    return VK_MAP[s];
  }
  if (/^0x[0-9a-f]+$/i.test(s)) {
    const n = parseInt(s, 16);
    return n >= 1 && n <= 254 ? n : null;
  }
  if (/^[a-z]$/.test(s)) {
    return s.toUpperCase().charCodeAt(0);
  }
  if (/^[0-9]$/.test(s)) {
    return s.charCodeAt(0);
  }
  return null;
}

function clampInt(val, min, max) {
  const n = Math.round(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function getEncodedBridgeCommand() {
  return Buffer.from(PS_BRIDGE_SCRIPT, 'utf16le').toString('base64');
}

function createNativeMouseBridge({ getWindowBounds } = {}) {
  const isWindows = process.platform === 'win32';
  let ps = null;
  let ready = false;
  let running = false;
  let mode = 'pc'; // 'pc' | 'studio'
  let lastError = null;
  const heldModifiers = new Set(); // 'shift' | 'ctrl' | 'alt'
  const heldMouseButtons = new Set(); // 'left' | 'right' | 'middle'
  let pendingLines = [];
  let stdoutBuf = '';
  let lastBoundsKey = '';
  let explicitlyStopped = false;

  function ensureRunning() {
    if (!isWindows) {
      running = true;
      ready = true;
      return true;
    }
    if (ps && !ps.killed && ps.stdin && !ps.stdin.destroyed && ps.stdin.writable) {
      return true;
    }
    if (explicitlyStopped) return false;
    start();
    return Boolean(ps);
  }

  function writeLine(line, autoSpawn = true) {
    if (!isWindows) return true;
    if (autoSpawn && !ensureRunning()) return false;
    if (!ps || !ps.stdin || ps.stdin.destroyed || !ps.stdin.writable) {
      return false;
    }
    if (!ready) {
      if (pendingLines.length < 180) pendingLines.push(line);
      return true;
    }
    try {
      ps.stdin.write(line + '\n');
      return true;
    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
      ps = null;
      ready = false;
      running = false;
      if (autoSpawn && !explicitlyStopped) {
        console.warn('[Controller Bridge] Write failed, respawning PowerShell:', lastError);
        start();
        if (pendingLines.length < 180) pendingLines.push(line);
        return true;
      }
      return false;
    }
  }

  function syncBoundsClamp(force = false) {
    if (mode !== 'studio') {
      if (force || lastBoundsKey !== 'UNCLAMP') {
        lastBoundsKey = 'UNCLAMP';
        writeLine('UNCLAMP', false);
      }
      return;
    }
    const b = typeof getWindowBounds === 'function' ? getWindowBounds() : null;
    if (!b || !b.width || !b.height) return;
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    const w = Math.max(100, Math.round(b.width));
    const h = Math.max(100, Math.round(b.height));
    const key = `${x},${y},${w},${h}`;
    if (force || key !== lastBoundsKey) {
      lastBoundsKey = key;
      writeLine(`CLAMP ${x} ${y} ${w} ${h}`, false);
    }
  }

  function start() {
    explicitlyStopped = false;
    if (isWindows && ps && !ps.killed && ps.stdin && !ps.stdin.destroyed) {
      running = true;
      syncBoundsClamp(false);
      return getStatus();
    }
    running = true;
    ready = false;
    lastError = null;
    lastBoundsKey = '';

    if (!isWindows) {
      ready = true;
      return getStatus();
    }

    try {
      const encoded = getEncodedBridgeCommand();
      console.log('[Controller Bridge] Spawning persistent Windows user32.dll PowerShell helper...');
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encoded,
        ],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );

      ps = child;

      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        let idx;
        while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (line === 'READY') {
            ready = true;
            console.log('[Controller Bridge] Windows user32.dll helper READY (60fps)');
            syncBoundsClamp(true);
            if (pendingLines.length > 0) {
              const queued = pendingLines;
              pendingLines = [];
              for (const q of queued) {
                try {
                  if (child.stdin && !child.stdin.destroyed && child.stdin.writable) {
                    child.stdin.write(q + '\n');
                  }
                } catch {}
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

      child.on('error', (err) => {
        lastError = err && err.message ? err.message : String(err);
        console.error('[Controller Bridge Spawn Error]', lastError);
        if (ps === child) {
          ps = null;
          ready = false;
          running = false;
        }
      });

      child.on('exit', (code, signal) => {
        console.log(`[Controller Bridge] PowerShell helper exited (code=${code}, signal=${signal})`);
        if (ps === child) {
          ps = null;
          ready = false;
          running = false;
          heldModifiers.clear();
          heldMouseButtons.clear();
        }
      });
    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
      console.error('[Controller Bridge Exception]', lastError);
      ps = null;
      ready = false;
      running = false;
    }

    return getStatus();
  }

  function releaseAll() {
    for (const btn of Array.from(heldMouseButtons)) {
      const prefix = btn === 'right' ? 'RIGHT' : btn === 'middle' ? 'MIDDLE' : 'LEFT';
      writeLine(`${prefix}UP`, false);
    }
    heldMouseButtons.clear();

    for (const mod of Array.from(heldModifiers)) {
      const vk = resolveVk(mod);
      if (vk != null) writeLine(`KEYUP ${vk}`, false);
    }
    heldModifiers.clear();
    writeLine('REL', false);
    return getStatus();
  }

  function stop() {
    explicitlyStopped = true;
    if (ps) {
      releaseAll();
      const proc = ps;
      ps = null;
      try {
        if (proc.stdin && !proc.stdin.destroyed && proc.stdin.writable) {
          proc.stdin.write('EXIT\n');
        }
      } catch {}
      setTimeout(() => {
        try {
          if (!proc.killed) proc.kill();
        } catch {}
      }, 180);
    }
    ready = false;
    running = false;
    pendingLines = [];
    heldModifiers.clear();
    heldMouseButtons.clear();
    return getStatus();
  }

  function setMode(nextMode) {
    mode = nextMode === 'studio' ? 'studio' : 'pc';
    syncBoundsClamp(true);
    return getStatus();
  }

  function move(dx, dy) {
    explicitlyStopped = false;
    const ix = clampInt(dx, -2000, 2000);
    const iy = clampInt(dy, -2000, 2000);
    if (ix === 0 && iy === 0) return true;
    if (mode === 'studio') syncBoundsClamp(false);
    return writeLine(`MOVE ${ix} ${iy}`, true);
  }

  function mouseButton(btn, action) {
    explicitlyStopped = false;
    const b = btn === 'right' || btn === 'middle' ? btn : 'left';
    const prefix = b === 'right' ? 'RIGHT' : b === 'middle' ? 'MIDDLE' : 'LEFT';
    if (action === 'down') {
      heldMouseButtons.add(b);
      return writeLine(`${prefix}DOWN`, true);
    }
    if (action === 'up') {
      heldMouseButtons.delete(b);
      return writeLine(`${prefix}UP`, true);
    }
    if (action === 'dblclick') {
      return writeLine('DBLCLICK', true);
    }
    return writeLine(`${prefix}CLICK`, true);
  }

  function wheel(dy, dx = 0) {
    explicitlyStopped = false;
    const iy = clampInt(dy, -2400, 2400);
    const ix = clampInt(dx, -2400, 2400);
    let ok = true;
    if (iy !== 0) ok = writeLine(`WHEEL ${iy}`, true) && ok;
    if (ix !== 0) ok = writeLine(`HWHEEL ${ix}`, true) && ok;
    return ok;
  }

  function key(keyName, action = 'tap') {
    explicitlyStopped = false;
    const vk = resolveVk(keyName);
    if (vk == null) return false;
    const canonical = MODIFIER_CANONICAL[String(keyName || '').trim().toLowerCase()] || null;
    if (action === 'down') {
      if (canonical) heldModifiers.add(canonical);
      return writeLine(`KEYDOWN ${vk}`, true);
    }
    if (action === 'up') {
      if (canonical) heldModifiers.delete(canonical);
      return writeLine(`KEYUP ${vk}`, true);
    }
    return writeLine(`KEYTAP ${vk}`, true);
  }

  function combo(mods, keyName) {
    explicitlyStopped = false;
    const targetVk = resolveVk(keyName);
    if (targetVk == null) return false;
    const modList = Array.isArray(mods) ? mods : [];
    const tempPressed = [];
    for (const m of modList) {
      const canonical = MODIFIER_CANONICAL[String(m || '').trim().toLowerCase()];
      if (!canonical) continue;
      const vk = resolveVk(canonical);
      if (vk != null && !heldModifiers.has(canonical)) {
        writeLine(`KEYDOWN ${vk}`, true);
        tempPressed.push(vk);
      }
    }
    writeLine(`KEYTAP ${targetVk}`, true);
    for (let i = tempPressed.length - 1; i >= 0; i--) {
      writeLine(`KEYUP ${tempPressed[i]}`, true);
    }
    return true;
  }

  function getStatus() {
    return {
      running,
      ready,
      mode,
      isWindows,
      platform: process.platform,
      heldModifiers: Array.from(heldModifiers),
      heldMouseButtons: Array.from(heldMouseButtons),
      lastError,
    };
  }

  return {
    start,
    stop,
    releaseAll,
    setMode,
    move,
    mouseButton,
    wheel,
    key,
    combo,
    syncBoundsClamp,
    getStatus,
  };
}

module.exports = {
  createNativeMouseBridge,
  VK_MAP,
};
