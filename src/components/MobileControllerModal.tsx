import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Monitor,
  Network,
  Pencil,
  Power,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';

interface LanInterfaceOption {
  name: string;
  address: string;
  url: string;
}

interface ControllerInfo {
  running: boolean;
  ready: boolean;
  mode: 'pc' | 'studio';
  connectedCount: number;
  heldModifiers: string[];
  heldMouseButtons: string[];
  platform: string;
  isWindows: boolean;
  hasNativeBridge: boolean;
  port: number;
  httpsPort?: number;
  hasHttps?: boolean;
  httpUrl?: string;
  httpsUrl?: string | null;
  selectedIp: string;
  interfaces: LanInterfaceOption[];
  primaryUrl: string;
  urls: string[];
  qrDataUrl: string;
  lastError: string | null;
}

interface MobileControllerModalProps {
  open: boolean;
  onClose: () => void;
}

function isValidIpv4Input(value: string): boolean {
  const ip = value.trim();
  if (!ip || ip.startsWith('127.') || ip.startsWith('169.254.')) return false;
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export const MobileControllerModal: React.FC<MobileControllerModalProps> = ({ open, onClose }) => {
  const [info, setInfo] = useState<ControllerInfo | null>(null);
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [manualMode, setManualMode] = useState<boolean>(false);
  const [manualIp, setManualIp] = useState<string>('');
  const [preferHttp, setPreferHttp] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeQueryIp = manualMode
    ? isValidIpv4Input(manualIp)
      ? manualIp.trim()
      : ''
    : selectedIp;

  const fetchInfo = useCallback(
    async (ipOverride?: string, httpOverride?: boolean) => {
      try {
        setError(null);
        const queryIp = ipOverride !== undefined ? ipOverride : activeQueryIp;
        const useHttp = httpOverride !== undefined ? httpOverride : preferHttp;
        const params = new URLSearchParams();
        if (queryIp) params.set('ip', queryIp);
        if (useHttp) params.set('protocol', 'http');
        const qs = params.toString();
        const url = qs ? `/api/controller/info?${qs}` : '/api/controller/info';
        const res = await fetch(url);
        if (!res.ok) throw new Error('Unable to reach Mobile Controller service');
        const data = (await res.json()) as ControllerInfo;
        setInfo(data);
        if (!manualMode && !selectedIp && data.selectedIp) {
          setSelectedIp(data.selectedIp);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Connection error');
      }
    },
    [activeQueryIp, manualMode, preferHttp, selectedIp]
  );

  useEffect(() => {
    if (!open) return;
    void fetchInfo();
    const timer = window.setInterval(() => {
      void fetchInfo();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [open, fetchInfo]);

  const handleSelectAdapter = (value: string) => {
    if (value === '__manual__') {
      setManualMode(true);
      setManualIp(selectedIp || info?.selectedIp || '');
      return;
    }
    setManualMode(false);
    setSelectedIp(value);
    void fetchInfo(value);
  };

  const handleManualIpChange = (value: string) => {
    setManualIp(value);
    const trimmed = value.trim();
    if (isValidIpv4Input(trimmed)) {
      void fetchInfo(trimmed);
    }
  };

  const handleToggleRunning = async () => {
    if (!info) return;
    setLoading(true);
    try {
      const endpoint = info.running ? '/api/controller/stop' : '/api/controller/start';
      await fetch(endpoint, { method: 'POST' });
      await fetchInfo();
    } finally {
      setLoading(false);
    }
  };

  const handleSetMode = async (mode: 'pc' | 'studio') => {
    setLoading(true);
    try {
      await fetch('/api/controller/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      await fetchInfo();
    } finally {
      setLoading(false);
    }
  };

  const handleReleaseAll = async () => {
    setLoading(true);
    try {
      await fetch('/api/controller/release-all', { method: 'POST' });
      await fetchInfo();
    } finally {
      setLoading(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!info?.primaryUrl) return;
    try {
      await navigator.clipboard.writeText(info.primaryUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!open) return null;

  const manualInvalid = manualMode && manualIp.trim().length > 0 && !isValidIpv4Input(manualIp);
  const interfaces = info?.interfaces || [];

  return (
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#17181c] text-zinc-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#121316]">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold tracking-wide">Mobile Controller</h2>
            {info && (
              <span
                className={`ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  info.connectedCount > 0
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-white/5 text-zinc-400 border border-white/10'
                }`}
              >
                <Wifi className="w-2.5 h-2.5" />
                {info.connectedCount} connected
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {error && (
            <div className="text-xs px-3 py-2 rounded-lg border border-red-500/35 bg-red-500/10 text-red-200">
              {error}
            </div>
          )}

          {/* Network IP Dropdown + Manual IP Edit */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-sky-400" />
                Network IP (Wi-Fi / Hotspot / LAN)
              </label>
              <button
                type="button"
                onClick={() => {
                  if (manualMode) {
                    setManualMode(false);
                    const next = interfaces[0]?.address || '';
                    setSelectedIp(next);
                    void fetchInfo(next);
                  } else {
                    setManualMode(true);
                    setManualIp(selectedIp || info?.selectedIp || '');
                  }
                }}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-300 hover:text-sky-200"
              >
                <Pencil className="w-2.5 h-2.5" />
                {manualMode ? 'Use Detected IP' : 'Manual IP'}
              </button>
            </div>

            {!manualMode ? (
              <select
                value={selectedIp || info?.selectedIp || ''}
                onChange={(e) => handleSelectAdapter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#101114] border border-white/12 text-xs text-zinc-100 focus:outline-none focus:border-sky-500/60"
              >
                {interfaces.length === 0 && (
                  <option value="">No LAN / Wi-Fi IPv4 detected</option>
                )}
                {interfaces.map((iface) => (
                  <option key={iface.address} value={iface.address}>
                    {iface.address} — {iface.name}
                  </option>
                ))}
                <option value="__manual__">Enter IP manually…</option>
              </select>
            ) : (
              <div className="space-y-1">
                <input
                  type="text"
                  value={manualIp}
                  onChange={(e) => handleManualIpChange(e.target.value)}
                  placeholder="e.g. 192.168.43.10"
                  className={`w-full px-2.5 py-1.5 rounded-lg bg-[#101114] border text-xs font-mono text-zinc-100 focus:outline-none ${
                    manualInvalid
                      ? 'border-red-500/60 focus:border-red-400'
                      : 'border-white/12 focus:border-sky-500/60'
                  }`}
                />
                {manualInvalid && (
                  <p className="text-[10px] text-red-300">
                    Enter a valid LAN IPv4 address (not 127.* or 169.254.*).
                  </p>
                )}
              </div>
            )}
          </div>

          {/* QR Code & LAN URL */}
          <div className="flex flex-col items-center gap-3 rounded-lg border border-white/10 bg-[#101114] p-4">
            {info?.qrDataUrl ? (
              <div className="p-2 bg-white rounded-lg shadow">
                <img src={info.qrDataUrl} alt="Controller QR Code" className="w-40 h-40 block" />
              </div>
            ) : (
              <div className="w-44 h-44 flex items-center justify-center rounded-lg border border-dashed border-white/15 text-xs text-zinc-500">
                Generating QR…
              </div>
            )}

            <div className="w-full flex items-center gap-1.5">
              <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-black/50 border border-white/10 text-[11px] font-mono text-zinc-200 truncate">
                {info?.primaryUrl || 'Loading controller address...'}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                disabled={!info?.primaryUrl}
                className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center gap-1 disabled:opacity-40"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="w-full flex items-center justify-between gap-2 text-[10px]">
              <span
                className={`px-2 py-0.5 rounded font-semibold ${
                  info?.hasHttps && !preferHttp
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                    : 'bg-amber-500/15 text-amber-200 border border-amber-500/35'
                }`}
              >
                {info?.hasHttps && !preferHttp ? 'HTTPS Secure (Mic Ready)' : 'HTTP (No Phone Mic)'}
              </span>
              {info?.hasHttps && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !preferHttp;
                    setPreferHttp(next);
                    void fetchInfo(undefined, next);
                  }}
                  className="text-sky-300 hover:text-sky-200 underline"
                >
                  {preferHttp ? 'Switch to HTTPS' : 'Use HTTP'}
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 text-center">
              Scan on your phone over the same Wi-Fi or Hotspot for the 60fps Mouse &amp; Keys trackpad.
            </p>
            {info?.hasHttps && !preferHttp && (
              <p className="text-[10.5px] text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-md px-2.5 py-1.5 text-center leading-snug">
                On phone browser: tap <strong>Advanced &rarr; Proceed</strong> once to enable Microphone Voice Control.
              </p>
            )}
          </div>

          {/* Mode Toggle */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-zinc-400" />
              Pointer Mode
            </span>
            <div className="inline-flex rounded-full p-0.5 bg-black/50 border border-white/10">
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSetMode('pc')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  info?.mode !== 'studio'
                    ? 'bg-emerald-500 text-emerald-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Full PC Mouse
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSetMode('studio')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  info?.mode === 'studio'
                    ? 'bg-[#E5A93C] text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Only Studio
              </button>
            </div>
          </div>

          {/* Held modifiers safety strip */}
          {info && info.heldModifiers.length > 0 && (
            <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-sky-500/35 bg-sky-500/10 text-xs">
              <span className="text-sky-200">
                Held keys: <strong className="uppercase">{info.heldModifiers.join(' + ')}</strong>
              </span>
              <button
                type="button"
                onClick={() => void handleReleaseAll()}
                className="text-[11px] font-semibold text-sky-300 underline hover:text-white"
              >
                Release now
              </button>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={loading || !info}
              onClick={() => void handleToggleRunning()}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                info?.running
                  ? 'border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {info?.running ? 'Stop Engine' : 'Start Engine'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleReleaseAll()}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-white/12 bg-white/5 hover:bg-white/10 text-zinc-200"
              title="Release Shift, Ctrl, Alt, and held mouse buttons"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              Release All Keys
            </button>
            <button
              type="button"
              onClick={() => void fetchInfo()}
              className="p-2 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 text-zinc-300"
              title="Refresh network adapters & status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
