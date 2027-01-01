export function getControllerHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="theme-color" content="#0d0e11" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<title>RapidAlbum Mobile Controller</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: #0d0e11; color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    touch-action: manipulation;
  }
  .app {
    display: flex; flex-direction: column; height: 100dvh; width: 100%;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: radial-gradient(circle at 50% 0%, #191b22 0%, #0d0e11 55%);
  }
  .header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 7px 10px; border-bottom: 1px solid rgba(255,255,255,0.08);
    background: rgba(15,16,20,0.94); gap: 6px; flex-shrink: 0;
  }
  .brand { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; white-space: nowrap; }
  .dot {
    width: 8px; height: 8px; border-radius: 999px; background: #f59e0b;
    box-shadow: 0 0 8px rgba(245,158,11,0.7); flex-shrink: 0;
  }
  .dot.ok { background: #10b981; box-shadow: 0 0 10px rgba(16,185,129,0.85); }
  .dot.err { background: #ef4444; box-shadow: 0 0 10px rgba(239,68,68,0.8); }
  .header-right { display: flex; align-items: center; gap: 6px; }
  .mic-btn {
    border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.06); color: #e4e4e7;
    padding: 5px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
    display: flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap;
  }
  .mic-btn.listening {
    background: #ef4444; border-color: #f87171; color: #fff;
    box-shadow: 0 0 14px rgba(239,68,68,0.65); animation: pulseMic 1.2s infinite ease-in-out;
  }
  .mic-btn.disabled { opacity: 0.4; }
  @keyframes pulseMic {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.04); }
  }
  .tabs {
    display: flex; background: rgba(255,255,255,0.06); padding: 2px;
    border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);
  }
  .tab-btn {
    border: 0; background: transparent; color: #a1a1aa; font-size: 10.5px; font-weight: 600;
    padding: 4px 8px; border-radius: 6px; cursor: pointer; white-space: nowrap;
  }
  .tab-btn.active { background: #e5a93c; color: #111216; }

  .https-banner {
    display: none; align-items: center; justify-content: space-between; gap: 8px;
    padding: 6px 10px; border-radius: 9px; font-size: 10.5px; flex-shrink: 0;
    background: rgba(245,158,11,0.16); border: 1px solid rgba(245,158,11,0.45); color: #fef3c7;
  }
  .https-banner.show { display: flex; }
  .btn-https-switch {
    border: 1px solid #f59e0b; background: #f59e0b; color: #181004;
    padding: 4px 9px; border-radius: 7px; font-size: 10px; font-weight: 800;
    white-space: nowrap; cursor: pointer;
  }

  .voice-pill {
    display: none; align-items: center; justify-content: space-between; gap: 8px;
    padding: 5px 10px; border-radius: 9px; font-size: 11px; flex-shrink: 0;
    background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.35); color: #e0f2fe;
  }
  .voice-pill.show { display: flex; }
  .voice-pill.ok { background: rgba(16,185,129,0.14); border-color: rgba(16,185,129,0.4); color: #d1fae5; }
  .voice-pill.warn { background: rgba(245,158,11,0.14); border-color: rgba(245,158,11,0.4); color: #fef3c7; }
  .voice-pill strong { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.85; white-space: nowrap; }

  .panel { display: none; flex: 1; min-height: 0; flex-direction: column; padding: 7px 9px 9px; gap: 6px; }
  .panel.active { display: flex; }

  /* Mode toggle + DPI bar */
  .controls-bar { display: flex; flex-direction: column; gap: 4px; flex-shrink: 0; }
  .controls-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .mode-pill {
    display: flex; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
    border-radius: 999px; padding: 2px; flex-shrink: 0;
  }
  .mode-btn {
    border: 0; background: transparent; color: #a1a1aa; font-size: 10px; font-weight: 700;
    padding: 4px 8px; border-radius: 999px; cursor: pointer; white-space: nowrap;
  }
  .mode-btn.active-pc { background: #10b981; color: #052e1e; }
  .mode-btn.active-studio { background: #e5a93c; color: #1b1304; }
  .dpi-presets { display: flex; gap: 3px; flex-wrap: nowrap; overflow-x: auto; }
  .dpi-chip {
    border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04);
    color: #a1a1aa; font-size: 9.5px; font-weight: 700; padding: 3px 6px;
    border-radius: 6px; cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums;
  }
  .dpi-chip.active { background: rgba(16,185,129,0.18); border-color: #10b981; color: #6ee7b7; }
  .dpi-row {
    display: flex; align-items: center; gap: 8px;
    background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
    padding: 2px 9px; border-radius: 999px;
  }
  .dpi-row span { font-size: 9.5px; font-weight: 700; color: #d4d4d8; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dpi-row input[type=range] { flex: 1; accent-color: #10b981; height: 16px; margin: 0; }

  /* Trackpad zone */
  .pad-row { display: flex; flex: 1; min-height: 118px; gap: 6px; }
  .trackpad {
    position: relative; flex: 1; border-radius: 14px; overflow: hidden;
    background:
      linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px),
      linear-gradient(160deg, #171920 0%, #101216 100%);
    background-size: 28px 28px, 28px 28px, 100% 100%;
    border: 1px solid rgba(255,255,255,0.12);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -10px 30px rgba(0,0,0,0.45);
    touch-action: none;
  }
  .trackpad.touching {
    border-color: rgba(16,185,129,0.55);
    box-shadow: inset 0 0 24px rgba(16,185,129,0.08), 0 0 0 1px rgba(16,185,129,0.2);
  }
  .trackpad.dragging {
    border-color: rgba(56,189,248,0.85);
    box-shadow: inset 0 0 28px rgba(56,189,248,0.14), 0 0 0 1px rgba(56,189,248,0.35);
  }
  .trackpad.studio-mode.touching {
    border-color: rgba(229,169,60,0.6);
    box-shadow: inset 0 0 24px rgba(229,169,60,0.08), 0 0 0 1px rgba(229,169,60,0.2);
  }
  .pad-hint {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; pointer-events: none;
    color: rgba(255,255,255,0.22); text-align: center; padding: 12px; gap: 3px;
  }
  .pad-hint strong { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: rgba(255,255,255,0.3); }
  .pad-hint span { font-size: 9px; line-height: 1.35; }
  .pad-badge {
    position: absolute; top: 7px; left: 9px; font-size: 9px; font-weight: 700;
    letter-spacing: 0.08em; text-transform: uppercase; padding: 2px 7px; border-radius: 999px;
    background: rgba(16,185,129,0.14); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.3);
    pointer-events: none;
  }
  .pad-badge.studio { background: rgba(229,169,60,0.14); color: #fcd34d; border-color: rgba(229,169,60,0.3); }
  .pad-badge.drag { background: rgba(56,189,248,0.22); color: #e0f2fe; border-color: rgba(56,189,248,0.55); }
  .pad-fps {
    position: absolute; top: 7px; right: 9px; font-size: 9px; font-weight: 700;
    color: rgba(255,255,255,0.5); font-variant-numeric: tabular-nums; pointer-events: none;
  }
  .ripple {
    position: absolute; width: 42px; height: 42px; border-radius: 999px;
    margin-left: -21px; margin-top: -21px; pointer-events: none; opacity: 0;
    border: 2px solid rgba(16,185,129,0.75); background: rgba(16,185,129,0.14);
    transform: translate3d(-100px,-100px,0) scale(0.8);
    transition: opacity 0.12s ease;
  }
  .ripple.show { opacity: 1; }
  .ripple.drag { border-color: rgba(56,189,248,0.9); background: rgba(56,189,248,0.22); }
  .scroll-strip {
    width: 32px; border-radius: 12px; flex-shrink: 0;
    background: repeating-linear-gradient(
      to bottom,
      rgba(255,255,255,0.08) 0px,
      rgba(255,255,255,0.08) 2px,
      transparent 2px,
      transparent 10px
    ), #14161b;
    border: 1px solid rgba(255,255,255,0.1);
    display: flex; align-items: center; justify-content: center;
    touch-action: none; position: relative;
  }
  .scroll-strip span {
    writing-mode: vertical-rl; transform: rotate(180deg);
    font-size: 8.5px; font-weight: 700; letter-spacing: 0.16em;
    text-transform: uppercase; color: rgba(255,255,255,0.38); pointer-events: none;
  }
  .scroll-strip.active { border-color: rgba(16,185,129,0.65); background-color: #17231f; }

  .click-bar { display: grid; grid-template-columns: 1.25fr 0.9fr 1.25fr; gap: 5px; flex-shrink: 0; }
  .btn-click {
    height: 36px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12);
    background: linear-gradient(180deg, #242730 0%, #181a21 100%);
    color: #f4f4f5; font-size: 11px; font-weight: 700;
    display: flex; align-items: center; justify-content: center; cursor: pointer;
    box-shadow: 0 2px 0 rgba(0,0,0,0.45); touch-action: none;
  }
  .btn-click:active, .btn-click.down { transform: translateY(1px); background: #2e3440; border-color: #10b981; color: #6ee7b7; }

  .mods-row { display: grid; grid-template-columns: repeat(3, 1fr) 1.25fr; gap: 5px; flex-shrink: 0; }
  .btn-mod {
    height: 34px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.12);
    background: #171920; color: #d4d4d8; font-size: 11px; font-weight: 700;
    cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px;
  }
  .btn-mod .led { width: 6px; height: 6px; border-radius: 999px; background: rgba(255,255,255,0.2); }
  .btn-mod.active { background: rgba(56,189,248,0.18); border-color: #38bdf8; color: #e0f2fe; box-shadow: 0 0 14px rgba(56,189,248,0.38); }
  .btn-mod.active .led { background: #38bdf8; box-shadow: 0 0 8px #38bdf8; }
  .btn-release {
    height: 34px; border-radius: 9px; border: 1px solid rgba(239,68,68,0.4);
    background: rgba(239,68,68,0.12); color: #fca5a5; font-size: 9.5px; font-weight: 700;
    cursor: pointer; padding: 0 5px; line-height: 1.05; text-align: center;
  }

  /* Shortcut Grid + Mini D-Pad row */
  .bottom-controls {
    display: flex; gap: 7px; align-items: stretch; flex-shrink: 0;
  }
  .shortcut-grid {
    flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;
  }
  .btn-key {
    height: 36px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1);
    background: #14161c; color: #f4f4f5; cursor: pointer;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
  }
  .btn-key strong { font-size: 10px; font-weight: 700; line-height: 1.05; }
  .btn-key span { font-size: 8px; color: #a1a1aa; line-height: 1; }
  .btn-key:active { background: #27272a; border-color: #e5a93c; }
  .btn-key.accent { border-color: rgba(229,169,60,0.35); background: rgba(229,169,60,0.08); }
  .btn-key.danger { border-color: rgba(239,68,68,0.3); color: #fca5a5; }

  .dpad-wrap {
    width: 104px; flex-shrink: 0; display: grid;
    grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, 1fr);
    gap: 4px; padding: 2px; border-radius: 10px;
    background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.09);
  }
  .dpad-btn {
    border-radius: 7px; border: 1px solid rgba(255,255,255,0.14);
    background: linear-gradient(180deg, #252833 0%, #171920 100%);
    color: #e4e4e7; font-size: 13px; font-weight: 800;
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; touch-action: none; padding: 0;
  }
  .dpad-btn:active, .dpad-btn.active {
    background: rgba(56,189,248,0.22); border-color: #38bdf8; color: #e0f2fe;
    box-shadow: 0 0 10px rgba(56,189,248,0.45);
  }
  .dpad-center {
    display: flex; align-items: center; justify-content: center;
    font-size: 7px; font-weight: 800; color: #71717a; letter-spacing: 0.05em;
  }

  /* Studio Tab (Draggable Reorderable Sections + Action Cards) */
  .studio-scroll {
    flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 7px;
    padding-bottom: 4px; -webkit-overflow-scrolling: touch;
  }
  .studio-hint-bar {
    display: flex; align-items: center; justify-content: space-between;
    font-size: 10px; color: #a1a1aa; padding: 0 2px; flex-shrink: 0;
  }
  .studio-hint-bar strong { color: #e5a93c; }
  .studio-item {
    position: relative; border-radius: 12px;
    border: 1px solid rgba(255,255,255,0.1);
    background: linear-gradient(180deg, #1b1e27 0%, #12141a 100%);
    transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
  }
  .studio-item.dragging-item {
    opacity: 0.92; z-index: 40;
    border-color: #38bdf8; box-shadow: 0 12px 32px rgba(0,0,0,0.6), 0 0 0 1px rgba(56,189,248,0.45);
  }
  .studio-item.drop-target {
    border-color: #e5a93c; box-shadow: 0 0 0 2px rgba(229,169,60,0.35);
  }
  .studio-item.accent-green { border-color: rgba(16,185,129,0.4); }
  .studio-item.accent-amber { border-color: rgba(229,169,60,0.4); }
  .studio-item.accent-sky { border-color: rgba(56,189,248,0.4); }

  .drag-handle {
    display: flex; align-items: center; justify-content: center;
    width: 28px; min-height: 36px; flex-shrink: 0;
    color: #71717a; font-size: 14px; font-weight: 900; letter-spacing: -1px;
    cursor: grab; touch-action: none; border-radius: 8px;
  }
  .drag-handle:active { color: #e5a93c; background: rgba(255,255,255,0.06); }

  .section-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 6px 8px 5px 4px; border-bottom: 1px solid rgba(255,255,255,0.06); gap: 6px;
  }
  .section-title { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .section-title strong { font-size: 11.5px; font-weight: 800; color: #f4f4f5; white-space: nowrap; }
  .section-title span { font-size: 9px; color: #71717a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .section-body { padding: 8px; }

  /* Dedicated Layout Builder 1-9 Section */
  .builder-opts {
    display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 7px; flex-wrap: wrap;
  }
  .side-toggle {
    display: flex; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
    border-radius: 8px; padding: 2px;
  }
  .side-btn {
    border: 0; background: transparent; color: #a1a1aa; font-size: 10px; font-weight: 800;
    padding: 4px 10px; border-radius: 6px; cursor: pointer;
  }
  .side-btn.active { background: #e5a93c; color: #161004; }
  .opt-chips { display: flex; gap: 5px; }
  .opt-chip {
    border: 1px solid rgba(255,255,255,0.14); background: #12141a; color: #a1a1aa;
    font-size: 10px; font-weight: 700; padding: 4px 8px; border-radius: 7px; cursor: pointer;
  }
  .opt-chip.active { background: rgba(16,185,129,0.2); border-color: #10b981; color: #6ee7b7; }
  .builder-grid-9 {
    display: grid; grid-template-columns: repeat(9, 1fr); gap: 4px;
  }
  .b-num-btn {
    height: 38px; border-radius: 8px; border: 1px solid rgba(229,169,60,0.35);
    background: linear-gradient(180deg, rgba(229,169,60,0.18) 0%, rgba(229,169,60,0.06) 100%);
    color: #fef3c7; font-size: 14px; font-weight: 800; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
  }
  .b-num-btn:active { background: #e5a93c; color: #161004; }

  .loaded-layouts-row {
    display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px;
  }
  .layout-chip {
    flex-shrink: 0; border: 1px solid rgba(255,255,255,0.12); background: #101218;
    color: #e4e4e7; border-radius: 8px; padding: 7px 10px; font-size: 10.5px; font-weight: 600;
    cursor: pointer; white-space: nowrap;
  }
  .layout-chip:active { border-color: #e5a93c; background: rgba(229,169,60,0.15); }

  .img-actions-row {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px;
  }
  .mini-act-btn {
    height: 34px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
    background: #101218; color: #e4e4e7; font-size: 10px; font-weight: 700; cursor: pointer;
  }
  .mini-act-btn.primary { border-color: rgba(56,189,248,0.45); background: rgba(56,189,248,0.14); color: #e0f2fe; }
  .mini-act-btn:active { border-color: #e5a93c; }

  .studio-action-row {
    display: flex; align-items: center; gap: 4px; padding: 4px 6px 4px 4px;
  }
  .studio-action-btn {
    flex: 1; min-height: 44px; border: 0; background: transparent; color: #f4f4f5;
    display: flex; flex-direction: column; align-items: flex-start; justify-content: center;
    padding: 4px 6px; text-align: left; cursor: pointer; border-radius: 8px;
  }
  .studio-action-btn:active, .studio-action-btn.down { background: rgba(229,169,60,0.16); }
  .studio-action-btn strong { font-size: 12.5px; font-weight: 700; line-height: 1.15; }
  .studio-action-btn span { font-size: 9.5px; color: #a1a1aa; line-height: 1.15; }
  .studio-badge {
    font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;
    padding: 2px 6px; border-radius: 999px; background: rgba(255,255,255,0.06); color: #a1a1aa;
    margin-right: 4px; flex-shrink: 0;
  }

  .studio-footer {
    display: flex; align-items: center; justify-content: space-between;
    gap: 8px; padding: 6px 9px; border-radius: 10px; flex-shrink: 0;
    background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
    font-size: 10px; color: #a1a1aa;
  }
  .btn-reconnect {
    border: 1px solid rgba(255,255,255,0.15); background: #27272a; color: #fff;
    padding: 4px 8px; border-radius: 7px; font-size: 10px; font-weight: 600; cursor: pointer;
  }
  .warn-banner {
    display: none; font-size: 10px; padding: 4px 8px; border-radius: 7px;
    background: rgba(245,158,11,0.14); border: 1px solid rgba(245,158,11,0.35);
    color: #fde68a; text-align: center; flex-shrink: 0;
  }
  .warn-banner.show { display: block; }

  /* TAB 3: INTERACTIVE WORKSPACE */
  #panel-workspace { padding: 6px 8px 8px; gap: 6px; overflow: hidden; }
  .ws-topbar {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    flex-shrink: 0;
  }
  .ws-sheet-title {
    font-size: 11px; font-weight: 800; color: #f4f4f5;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;
  }
  .ws-pill-btn {
    border: 1px solid rgba(255,255,255,0.14); background: #181a22; color: #d4d4d8;
    font-size: 9.5px; font-weight: 700; padding: 4px 8px; border-radius: 7px;
    cursor: pointer; white-space: nowrap; flex-shrink: 0;
  }
  .ws-pill-btn.active {
    background: rgba(229,169,60,0.2); border-color: #e5a93c; color: #fde68a;
    box-shadow: 0 0 10px rgba(229,169,60,0.28);
  }
  .ws-pill-btn.cyan.active {
    background: rgba(56,189,248,0.2); border-color: #38bdf8; color: #e0f2fe;
  }
  .ws-pill-btn.danger {
    border-color: rgba(244,63,94,0.55); background: rgba(244,63,94,0.16); color: #fecdd3;
  }
  .ws-pill-btn.danger:disabled { opacity: 0.35; cursor: not-allowed; }
  .ws-pill-btn.amber.active {
    background: rgba(229,169,60,0.24); border-color: #e5a93c; color: #fde68a;
  }
  .ws-fbtn.red.active { background: rgba(239,68,68,0.22); border-color: #ef4444; color: #fecaca; }
  .ws-fbtn.yellow.active { background: rgba(250,204,21,0.2); border-color: #facc15; color: #fef08a; }
  .ws-fbtn.free.active { background: rgba(16,185,129,0.2); border-color: #10b981; color: #a7f3d0; }
  .ws-tools-row {
    display: flex; align-items: center; gap: 4px; flex-wrap: nowrap; overflow-x: auto;
    padding: 4px 6px; border-bottom: 1px solid rgba(255,255,255,0.06);
    flex-shrink: 0; scrollbar-width: none;
  }
  .ws-tools-row::-webkit-scrollbar { display: none; }
  .ws-load-more {
    width: 100%; margin-top: 8px; padding: 8px; border-radius: 8px;
    border: 1px solid rgba(229,169,60,0.45); background: rgba(229,169,60,0.12);
    color: #fde68a; font-size: 11px; font-weight: 800; cursor: pointer;
  }
  .ws-stage-wrap {
    position: relative; flex: 0 0 34%; min-height: 118px; max-height: 245px;
    display: flex; align-items: center; justify-content: center;
    background: radial-gradient(circle at 50% 50%, #1c1e26 0%, #101116 100%);
    border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 6px;
    overflow: hidden; touch-action: none;
  }
  .ws-stage-wrap.drop-sheet {
    border-color: #e5a93c; box-shadow: inset 0 0 24px rgba(229,169,60,0.18), 0 0 0 1px #e5a93c;
  }
  .ws-sheet {
    position: relative; background: #18181f; border-radius: 3px;
    box-shadow: 0 8px 26px rgba(0,0,0,0.65); overflow: hidden;
    border: 1px solid rgba(255,255,255,0.16);
  }
  .ws-sheet-img {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: fill; pointer-events: none; display: block;
  }
  .ws-sheet-empty {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-size: 10px; font-weight: 700; color: rgba(255,255,255,0.32); pointer-events: none;
    text-align: center; padding: 8px;
  }
  .ws-layer-hit {
    position: absolute; border: 1px dashed rgba(255,255,255,0.28);
    background: rgba(255,255,255,0.02); cursor: pointer;
    box-sizing: border-box; transform-origin: center center;
  }
  .ws-layer-hit.clip-box { border-color: rgba(229,169,60,0.52); }
  .ws-layer-hit.clip-box.filled { border-color: rgba(16,185,129,0.5); border-style: solid; }
  .ws-layer-hit.selected {
    border: 2px solid #38bdf8; background: rgba(56,189,248,0.16);
    box-shadow: 0 0 0 1px rgba(56,189,248,0.45); z-index: 8;
  }
  .ws-layer-hit.drop-hover {
    border: 2.5px solid #e5a93c !important; background: rgba(229,169,60,0.32) !important;
    box-shadow: 0 0 16px rgba(229,169,60,0.65); z-index: 12;
  }
  .ws-order-badge {
    position: absolute; top: 2px; left: 2px; min-width: 16px; height: 16px;
    border-radius: 999px; background: #e5a93c; color: #111216;
    font-size: 9.5px; font-weight: 900; display: flex; align-items: center; justify-content: center;
    padding: 0 3px; pointer-events: none; box-shadow: 0 1px 4px rgba(0,0,0,0.6);
  }
  .ws-layer-label {
    position: absolute; bottom: 1px; right: 2px; max-width: 92%;
    font-size: 7px; font-weight: 700; color: rgba(255,255,255,0.8);
    background: rgba(0,0,0,0.55); padding: 0 3px; border-radius: 2px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: none;
  }

  .ws-toast {
    display: none; position: absolute; top: 6px; left: 50%; transform: translateX(-50%);
    z-index: 30; background: rgba(15,16,22,0.94); border: 1px solid rgba(229,169,60,0.55);
    color: #fef3c7; font-size: 10px; font-weight: 700; padding: 4px 10px;
    border-radius: 999px; white-space: nowrap; max-width: 92%;
    overflow: hidden; text-overflow: ellipsis; pointer-events: none;
    box-shadow: 0 6px 18px rgba(0,0,0,0.6);
  }
  .ws-toast.show { display: block; }

  .ws-dock {
    flex: 1; min-height: 0; display: flex; flex-direction: column;
    background: #13151b; border: 1px solid rgba(255,255,255,0.1);
    border-radius: 12px; overflow: hidden;
  }
  .ws-subtabs {
    display: flex; align-items: center; justify-content: space-between;
    padding: 4px 6px; border-bottom: 1px solid rgba(255,255,255,0.08);
    background: rgba(255,255,255,0.03); gap: 5px; flex-shrink: 0;
  }
  .ws-subtab-group { display: flex; gap: 3px; }
  .ws-subtab {
    border: 0; background: transparent; color: #a1a1aa; font-size: 10px; font-weight: 700;
    padding: 5px 9px; border-radius: 7px; cursor: pointer; white-space: nowrap;
  }
  .ws-subtab.active { background: #e5a93c; color: #12100a; }
  .ws-filter-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 4px;
    padding: 5px 6px; border-bottom: 1px solid rgba(255,255,255,0.06);
    flex-shrink: 0; flex-wrap: wrap;
  }
  .ws-filters { display: flex; gap: 4px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .ws-filters::-webkit-scrollbar { display: none; }
  .ws-fbtn {
    border: 1px solid rgba(255,255,255,0.12); background: #191b22; color: #a1a1aa;
    font-size: 9.5px; font-weight: 700; padding: 3px 8px; border-radius: 999px; cursor: pointer;
  }
  .ws-fbtn.active { background: rgba(56,189,248,0.18); border-color: #38bdf8; color: #e0f2fe; }
  .ws-box-badge {
    font-size: 9px; font-weight: 800; color: #e4e4e7; background: #191b22;
    border: 1px solid rgba(255,255,255,0.14); border-radius: 6px; padding: 3px 6px;
    white-space: nowrap; flex-shrink: 0; font-variant-numeric: tabular-nums;
  }
  .ws-fill-btn {
    border: 0; background: #e5a93c; color: #12100a; font-size: 9.5px; font-weight: 900;
    padding: 4px 8px; border-radius: 7px; cursor: pointer; white-space: nowrap; flex-shrink: 0;
  }
  .ws-fill-btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .ws-batch-bar {
    display: none; align-items: center; justify-content: space-between; gap: 5px;
    padding: 5px 6px; background: rgba(229,169,60,0.08);
    border-bottom: 1px solid rgba(229,169,60,0.28); flex-shrink: 0;
  }
  .ws-batch-bar.show { display: flex; }
  .ws-act-btn {
    border: 1px solid rgba(255,255,255,0.14); background: #1b1e27; color: #e4e4e7;
    font-size: 9.5px; font-weight: 800; padding: 5px 8px; border-radius: 7px;
    cursor: pointer; white-space: nowrap;
  }
  .ws-act-btn.primary {
    background: #e5a93c; border-color: #e5a93c; color: #12100a; flex: 1;
  }
  .ws-act-btn.primary:disabled { opacity: 0.45; }
  .ws-act-btn.used { border-color: rgba(16,185,129,0.45); color: #6ee7b7; background: rgba(16,185,129,0.12); }
  .ws-act-btn.unused { border-color: rgba(244,63,94,0.4); color: #fda4af; background: rgba(244,63,94,0.1); }

  .ws-grid-scroll {
    flex: 1; min-height: 0; overflow-y: auto; padding: 6px;
    -webkit-overflow-scrolling: touch;
  }
  .ws-img-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(74px, 1fr)); gap: 6px;
  }
  .ws-tpl-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 7px;
  }
  .ws-photo-card {
    position: relative; border-radius: 6px; overflow: hidden; cursor: pointer;
    display: flex; flex-direction: column; background: #1e1e24;
    border: 2px solid #33333d; touch-action: pan-y;
  }
  .ws-photo-card.border-yellow { border-color: #facc15; background: #713f12; }
  .ws-photo-card.border-red { border-color: #ef4444; background: #7f1d1d; }
  .ws-photo-card.used { opacity: 0.52; }
  .ws-photo-card.selected {
    box-shadow: 0 0 0 2px #38bdf8, 0 0 12px rgba(56,189,248,0.55); opacity: 1;
  }
  .ws-photo-thumb {
    width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block;
    background: #14151a; pointer-events: none;
  }
  .ws-photo-name {
    font-size: 8px; font-weight: 600; color: #f4f4f5; padding: 2px 3px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center;
    background: rgba(0,0,0,0.45); pointer-events: none;
  }
  .ws-used-tag {
    position: absolute; top: 2px; right: 2px; font-size: 7px; font-weight: 900;
    background: rgba(16,185,129,0.92); color: #052e1e; padding: 1px 4px;
    border-radius: 3px; pointer-events: none;
  }
  .ws-sel-num {
    position: absolute; top: 2px; left: 2px; min-width: 16px; height: 16px;
    border-radius: 999px; background: #38bdf8; color: #041b28;
    font-size: 9px; font-weight: 900; display: flex; align-items: center; justify-content: center;
    padding: 0 3px; pointer-events: none; box-shadow: 0 1px 4px rgba(0,0,0,0.65);
  }
  .ws-tpl-card {
    position: relative; border-radius: 7px; overflow: hidden; cursor: pointer;
    background: #1a1c24; border: 1px solid rgba(255,255,255,0.12);
    display: flex; flex-direction: column; touch-action: pan-y;
  }
  .ws-tpl-card:active { border-color: #e5a93c; }
  .ws-tpl-thumb {
    width: 100%; aspect-ratio: 3 / 2; object-fit: contain; display: block;
    background: #101116; pointer-events: none; padding: 2px; box-sizing: border-box;
  }
  .ws-tpl-thumb.ws-psd-thumb {
    aspect-ratio: 3 / 1;
  }
  .ws-tpl-meta {
    display: flex; align-items: center; justify-content: space-between; gap: 4px;
    padding: 4px 6px; pointer-events: none;
  }
  .ws-tpl-name {
    font-size: 9px; font-weight: 700; color: #f4f4f5;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;
  }
  .ws-tpl-slots {
    font-size: 8px; font-weight: 800; color: #fde68a; background: rgba(229,169,60,0.18);
    padding: 1px 4px; border-radius: 4px; white-space: nowrap;
  }
  .b-undo-row {
    display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 7px;
  }
  .b-undo-btn {
    padding: 7px 10px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.14);
    background: #1f222c; color: #f4f4f5; font-size: 11px; font-weight: 700;
    cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px;
  }
  .b-undo-btn:active { background: #e5a93c; color: #09090b; border-color: #e5a93c; }
  .ws-layout-toolbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px;
  }
  .ws-layout-search {
    flex: 1 1 130px; min-width: 110px; padding: 6px 9px; border-radius: 7px;
    border: 1px solid rgba(255,255,255,0.14); background: #111218; color: #f4f4f5;
    font-size: 11px; outline: none;
  }
  .ws-layout-search:focus { border-color: #e5a93c; }
  .ws-autoclip-btn {
    padding: 6px 9px; border-radius: 7px; font-size: 10px; font-weight: 800;
    border: 1px solid rgba(255,255,255,0.14); background: #1a1c24; color: #a1a1aa;
    cursor: pointer; white-space: nowrap;
  }
  .ws-autoclip-btn.active {
    border-color: #10b981; background: rgba(16,185,129,0.18); color: #6ee7b7;
  }
  .ws-tpl-actions {
    display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 0 5px 5px;
  }
  .ws-tpl-side-btn {
    padding: 5px 4px; border-radius: 5px; border: 1px solid rgba(255,255,255,0.14);
    background: #14161e; color: #e4e4e7; font-size: 9.5px; font-weight: 800; cursor: pointer;
  }
  .ws-tpl-side-btn:active {
    background: #e5a93c; color: #09090b; border-color: #e5a93c;
  }
  .ws-empty {
    height: 100%; min-height: 80px; display: flex; align-items: center; justify-content: center;
    font-size: 11px; color: #71717a; text-align: center; padding: 12px;
  }
  .ws-drag-ghost {
    position: fixed; z-index: 9999; width: 68px; height: 52px; border-radius: 7px;
    overflow: hidden; border: 2px solid #38bdf8; background: #14161e;
    pointer-events: none; transform: translate(-50%, -115%);
    box-shadow: 0 12px 28px rgba(0,0,0,0.75); display: none;
  }
  .ws-drag-ghost img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body>
<div class="app">
  <div class="header">
    <div class="brand">
      <div id="statusDot" class="dot"></div>
      <span>RapidAlbum</span>
    </div>
    <div class="header-right">
      <button type="button" id="btnMic" class="mic-btn" title="Voice Commands (App-Only)">🎤 Voice</button>
      <div class="tabs">
        <button type="button" class="tab-btn active" data-tab="mouse">Mouse</button>
        <button type="button" class="tab-btn" data-tab="studio">Studio</button>
        <button type="button" class="tab-btn" data-tab="workspace">Canvas</button>
      </div>
    </div>
  </div>

  <!-- 1-tap HTTPS redirect banner when phone opens insecure HTTP LAN URL -->
  <div id="httpsBanner" class="https-banner" style="margin: 6px 9px 0;">
    <span>Phone Mic requires HTTPS on local IP.</span>
    <button type="button" id="btnSwitchHttps" class="btn-https-switch">Switch to HTTPS for Mic</button>
  </div>

  <!-- TAB 1: MOUSE & KEYS -->
  <div id="panel-mouse" class="panel active">
    <div id="warnBanner" class="warn-banner">Reconnecting to PC controller...</div>
    <div id="voicePill" class="voice-pill">
      <span id="voiceText">Listening...</span>
      <strong id="voiceTag">APP</strong>
    </div>

    <div class="controls-bar">
      <div class="controls-top">
        <div class="mode-pill">
          <button type="button" id="btnModePc" class="mode-btn active-pc">Full PC</button>
          <button type="button" id="btnModeStudio" class="mode-btn">Only Studio</button>
        </div>
        <div class="dpi-presets">
          <button type="button" class="dpi-chip" data-dpi="400">400</button>
          <button type="button" class="dpi-chip" data-dpi="800">800</button>
          <button type="button" class="dpi-chip active" data-dpi="1200">1200</button>
          <button type="button" class="dpi-chip" data-dpi="1600">1600</button>
          <button type="button" class="dpi-chip" data-dpi="2400">2400</button>
        </div>
      </div>
      <div class="dpi-row">
        <span>Mouse DPI</span>
        <input id="dpiSlider" type="range" min="400" max="2400" step="100" value="1200" />
        <span id="dpiLabel">1200 DPI</span>
      </div>
    </div>

    <div class="pad-row">
      <div id="trackpad" class="trackpad">
        <div id="padBadge" class="pad-badge">Full PC</div>
        <div id="padFps" class="pad-fps">Connecting · Sent: 0</div>
        <div class="pad-hint">
          <strong>Zero-Lag Trackpad</strong>
          <span>1-finger drag: Move · Tap: Left · Double-tap: DblClick<br/>Double-tap &amp; hold drag: Drag Layer · 2-finger: Right / Scroll</span>
        </div>
        <div id="ripple" class="ripple"></div>
      </div>
      <div id="scrollStrip" class="scroll-strip">
        <span>Scroll</span>
      </div>
    </div>

    <div class="click-bar">
      <button type="button" id="btnLeftClick" class="btn-click">Left Click</button>
      <button type="button" id="btnMiddleClick" class="btn-click">Middle / Pan</button>
      <button type="button" id="btnRightClick" class="btn-click">Right Click</button>
    </div>

    <div class="mods-row">
      <button type="button" class="btn-mod" data-mod="shift"><span class="led"></span>Shift</button>
      <button type="button" class="btn-mod" data-mod="ctrl"><span class="led"></span>Ctrl</button>
      <button type="button" class="btn-mod" data-mod="alt"><span class="led"></span>Alt</button>
      <button type="button" id="btnReleaseAll" class="btn-release">Release<br/>All Keys</button>
    </div>

    <div class="bottom-controls">
      <div class="shortcut-grid">
        <button type="button" class="btn-key" data-tap="v"><strong>V</strong><span>Move</span></button>
        <button type="button" class="btn-key" data-tap="u"><strong>U</strong><span>Shape</span></button>
        <button type="button" class="btn-key accent" data-combo="ctrl:t"><strong>Ctrl+T</strong><span>Transf</span></button>
        <button type="button" class="btn-key accent" data-tap="enter"><strong>Enter</strong><span>Apply</span></button>
        <button type="button" class="btn-key" data-tap="esc"><strong>Esc</strong><span>Cancel</span></button>
        <button type="button" class="btn-key" data-combo="ctrl:z"><strong>Ctrl+Z</strong><span>Undo</span></button>
        <button type="button" class="btn-key" data-combo="ctrl:s"><strong>Ctrl+S</strong><span>Save</span></button>
        <button type="button" class="btn-key danger" data-tap="delete"><strong>Del</strong><span>Remove</span></button>
      </div>
      <!-- Smooth Mini D-Pad Navigation Arrows (Hold for 30Hz continuous repeat, works with Shift/Ctrl!) -->
      <div class="dpad-wrap" aria-label="Arrow Keys Navigation">
        <div></div>
        <button type="button" class="dpad-btn" data-dpad="up" title="Up Arrow">▲</button>
        <div></div>
        <button type="button" class="dpad-btn" data-dpad="left" title="Left Arrow">◄</button>
        <button type="button" class="dpad-btn" data-dpad="down" title="Down Arrow">▼</button>
        <button type="button" class="dpad-btn" data-dpad="right" title="Right Arrow">►</button>
      </div>
    </div>
  </div>

  <!-- TAB 2: DRAGGABLE & CUSTOMIZABLE STUDIO DECK -->
  <div id="panel-studio" class="panel">
    <div id="voicePillStudio" class="voice-pill">
      <span id="voiceTextStudio">Ready</span>
      <strong id="voiceTagStudio">SYNC</strong>
    </div>
    <div class="studio-hint-bar">
      <span>Hold <strong>⋮⋮</strong> handle to reorder (syncs to PC)</span>
      <span id="studioSyncBadge">Synced</span>
    </div>
    <div style="display:flex;gap:6px;padding:6px 9px;border-bottom:1px solid rgba(255,255,255,0.08);background:#121319;flex-shrink:0;">
      <input id="offlineCmdInput" type="text" placeholder="Type command (e.g. new sheet, save, left 4 boxes)..." style="flex:1;min-width:0;border:1px solid rgba(255,255,255,0.14);background:#0c0d12;color:#f4f4f5;border-radius:7px;padding:6px 9px;font-size:11px;outline:none;" />
      <button type="button" id="btnOfflineCmdSend" class="ws-fill-btn" style="padding:6px 11px;font-size:11px;">Send</button>
    </div>
    <div id="studioList" class="studio-scroll"></div>
    <div class="studio-footer">
      <span id="studioStatusText">Connecting...</span>
      <div style="display:flex;gap:6px;">
        <button type="button" id="btnStudioRelease" class="btn-reconnect">Release</button>
        <button type="button" id="btnReconnect" class="btn-reconnect">Reconnect</button>
      </div>
    </div>
  </div>

  <!-- TAB 3: INTERACTIVE WORKSPACE (TOP SHEET + BOTTOM IMAGES / LAYOUTS / PSDs) -->
  <div id="panel-workspace" class="panel">
    <div class="ws-topbar">
      <div id="wsSheetTitle" class="ws-sheet-title">No Active Sheet</div>
      <span id="wsBoxBadge" class="ws-box-badge">Sheet Boxes: 0 (0P · 0L)</span>
      <button type="button" id="btnWsFillSheet" class="ws-fill-btn" disabled>Fill</button>
      <button type="button" id="btnWsDeleteLayer" class="ws-pill-btn danger" disabled title="Delete selected layer or clear clipped photo">🗑 Del</button>
      <button type="button" id="btnWsMultiLayer" class="ws-pill-btn">Multi</button>
      <button type="button" id="btnWsClearLayers" class="ws-pill-btn" style="display:none;">Clear</button>
      <button type="button" id="btnWsRefresh" class="ws-pill-btn" title="Refresh Workspace">↻</button>
    </div>

    <div id="wsStageWrap" class="ws-stage-wrap">
      <div id="wsToast" class="ws-toast"></div>
      <div id="wsSheet" class="ws-sheet" style="width:100%;height:100%;">
        <img id="wsSheetImg" class="ws-sheet-img" alt="" style="display:none;" />
        <div id="wsSheetEmpty" class="ws-sheet-empty">Open a sheet on PC Studio to preview &amp; clip</div>
        <div id="wsLayerOverlay" style="position:absolute;inset:0;"></div>
      </div>
    </div>

    <div class="ws-dock">
      <div class="ws-subtabs">
        <div class="ws-subtab-group">
          <button type="button" class="ws-subtab active" data-wstab="images">Images</button>
          <button type="button" class="ws-subtab" data-wstab="layouts">Layouts</button>
          <button type="button" class="ws-subtab" data-wstab="psds">PSDs</button>
        </div>
        <button type="button" id="btnWsMultiPhoto" class="ws-pill-btn cyan" style="display:inline-flex;">Pick N</button>
      </div>

      <div id="wsFilterBar" class="ws-filter-bar">
        <div class="ws-filters">
          <button type="button" class="ws-fbtn active" data-wsfilter="all">All</button>
          <button type="button" class="ws-fbtn red" data-wsfilter="red">Red</button>
          <button type="button" class="ws-fbtn yellow" data-wsfilter="yellow">Yellow</button>
          <button type="button" class="ws-fbtn" data-wsfilter="landscape">Landscape</button>
          <button type="button" class="ws-fbtn free" data-wsfilter="free">Free</button>
        </div>
      </div>

      <div id="wsToolsRow" class="ws-tools-row">
        <button type="button" id="btnWsSmartObj" class="ws-pill-btn amber active" title="Toggle clipping as Smart Object">Smart Obj: ON</button>
        <button type="button" id="btnWsSelectUnused" class="ws-pill-btn">Select unused</button>
        <button type="button" id="btnWsClearPhotos" class="ws-pill-btn">Clear</button>
        <button type="button" id="btnWsUsedToFolder" class="ws-pill-btn">Used → folder</button>
        <button type="button" id="btnWsSelToNotUsed" class="ws-pill-btn danger">Sel → not used</button>
      </div>

      <div id="wsTplFilterBar" class="ws-filter-bar" style="display:none;">
        <div class="ws-filters">
          <button type="button" class="ws-fbtn active" data-wstplfilter="match">Matched Only</button>
          <button type="button" class="ws-fbtn" data-wstplfilter="all">Show All</button>
        </div>
        <span id="wsTplMatchHint" style="font-size:8.5px;color:#e5a93c;font-weight:700;">Sel: 0P · 0L</span>
      </div>

      <div id="wsBatchBar" class="ws-batch-bar">
        <button type="button" id="btnWsBatchClip" class="ws-act-btn primary">Clip Selected</button>
        <button type="button" id="btnWsMarkUsed" class="ws-act-btn used">Mark Used</button>
        <button type="button" id="btnWsMarkUnused" class="ws-act-btn unused">Mark Not Used</button>
      </div>

      <div id="wsGridScroll" class="ws-grid-scroll">
        <div id="wsGridContent"></div>
      </div>
    </div>
  </div>
  <div id="wsDragGhost" class="ws-drag-ghost"><img id="wsDragGhostImg" alt="" /></div>
</div>

<script>
(function() {
  var ws = null;
  var wsOpen = false;
  var reconnectTimer = null;
  var mode = 'pc';
  var httpsPort = 0;
  var mouseDpi = parseInt(localStorage.getItem('ra_ctrl_dpi') || '1200', 10);
  if (!Number.isFinite(mouseDpi) || mouseDpi < 400 || mouseDpi > 2400) mouseDpi = 1200;
  var pointerAcceleration = true;
  var commandsSent = 0;
  var heldMods = { shift: false, ctrl: false, alt: false };

  var builderSide = localStorage.getItem('ra_ctrl_side') === 'left' ? 'left' : 'right';
  var builderStroke = localStorage.getItem('ra_ctrl_stroke') !== '0';
  var builderRounded = localStorage.getItem('ra_ctrl_rounded') === '1';
  function sanitizeStudioLayout(arr) {
    if (!Array.isArray(arr)) return DEFAULT_STUDIO_LAYOUT.slice();
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || it.id === 'loaded_layouts' || it.id === 'images_clip' || it.actionType === 'layouts_section' || it.actionType === 'images_section') continue;
      var copy = Object.assign({}, it);
      if (copy.id === 'save_psd' && copy.actionType === 'combo') { copy.actionType = 'voice'; copy.actionValue = 'save_sheet'; copy.label = 'Save Sheet'; }
      else if (copy.id === 'undo' && copy.actionType === 'combo') { copy.actionType = 'voice'; copy.actionValue = 'undo'; }
      else if (copy.id === 'free_transform' && copy.actionType === 'combo') { copy.actionType = 'voice'; copy.actionValue = 'free_transform'; }
      out.push(copy);
    }
    return out.length > 0 ? out : DEFAULT_STUDIO_LAYOUT.slice();
  }

  var DEFAULT_STUDIO_LAYOUT = [
    { id:'layout_builder', label:'Layout Builder (1–9)', subtitle:'Left / Right boxes · Stroke · Rounded', kind:'section', visible:true, actionType:'builder_section', actionValue:'layout_builder', accent:'amber' },
    { id:'new_sheet', label:'New Sheet', subtitle:'Auto-create sheet', kind:'action', visible:true, actionType:'voice', actionValue:'new_sheet', accent:'green' },
    { id:'change_bg', label:'Change BG', subtitle:'Random background', kind:'action', visible:true, actionType:'voice', actionValue:'change_bg', accent:'default' },
    { id:'magic_box', label:'Magic Box', subtitle:'RAPID_CLIP_BOX', kind:'action', visible:true, actionType:'voice', actionValue:'magic_box', accent:'amber' },
    { id:'magic_box_v', label:'Magic Box V', subtitle:'RAPID_CLIP_BOX_V', kind:'action', visible:true, actionType:'voice', actionValue:'magic_box_v', accent:'default' },
    { id:'save_psd', label:'Save Sheet', subtitle:'Ctrl + S', kind:'action', visible:true, actionType:'voice', actionValue:'save_sheet', accent:'default' },
    { id:'auto_album', label:'Auto Album', subtitle:'Open Auto Album', kind:'action', visible:true, actionType:'voice', actionValue:'auto_album', accent:'default' },
    { id:'share', label:'Share', subtitle:'120-DPI clipboard JPG', kind:'action', visible:true, actionType:'voice', actionValue:'share', accent:'sky' },
    { id:'undo', label:'Undo', subtitle:'Ctrl + Z', kind:'action', visible:true, actionType:'voice', actionValue:'undo', accent:'default' },
    { id:'free_transform', label:'Free Transform', subtitle:'Ctrl + T', kind:'action', visible:true, actionType:'voice', actionValue:'free_transform', accent:'default' },
    { id:'hold_space_pan', label:'Hold Space Pan', subtitle:'Press & hold to pan', kind:'action', visible:true, actionType:'hold_key', actionValue:'space', accent:'default' }
  ];

  var studioLayout = DEFAULT_STUDIO_LAYOUT.slice();
  try {
    var savedSL = JSON.parse(localStorage.getItem('ra_ctrl_studio_layout') || 'null');
    if (Array.isArray(savedSL) && savedSL.length > 0) studioLayout = sanitizeStudioLayout(savedSL);
  } catch(e) {}

  var voiceConfig = {
    enablePhoneMic: true,
    language: 'en-IN',
    commands: [
      { id:'new_sheet', action:'new_sheet', phrases:['new sheet','new sheet banao','nayi sheet banao','create new sheet','ek nayi sheet'] },
      { id:'change_bg', action:'change_bg', phrases:['change background','background badlo','change bg','bg change karo','bg badlo'] },
      { id:'open_images', action:'open_images', phrases:['open images','open photos','images section kholo','images me jao','photos kholo'] },
      { id:'img_select_range', action:'img_select_range', phrases:['select {N} from there','yaha se {N} select karo','select {N} images'] },
      { id:'img_shift_hold', action:'img_shift_hold', phrases:['shift hold','shift'] },
      { id:'img_ctrl_hold', action:'img_ctrl_hold', phrases:['control','ctrl'] },
      { id:'img_release_keys', action:'img_release_keys', phrases:['release keys','clear selection'] },
      { id:'next_sheet', action:'next_sheet', phrases:['next sheet','agli sheet'] },
      { id:'prev_sheet', action:'prev_sheet', phrases:['previous sheet','pichli sheet'] },
      { id:'layout_builder', action:'layout_builder', phrases:['left {N} boxes','left me {N} box','left {N}','right {N} boxes','right me {N} box','right {N}'] },
      { id:'clip_images', action:'clip_images', phrases:['clip images','images clip karo','clip selected','box me dalo','clip'] },
      { id:'magic_box_v', action:'magic_box_v', phrases:['magic box vertical','magic box v'] },
      { id:'magic_box', action:'magic_box', phrases:['magic box'] },
      { id:'move_tool', action:'move_tool', phrases:['images move','move images','move tool'] },
      { id:'free_transform', action:'free_transform', phrases:['free transform','transform'] },
      { id:'apply_enter', action:'apply_enter', phrases:['apply','ok','done'] },
      { id:'cancel_esc', action:'cancel_esc', phrases:['cancel'] },
      { id:'undo', action:'undo', phrases:['undo','wapas'] },
      { id:'save_sheet', action:'save_sheet', phrases:['save sheet','save karo','save'] },
      { id:'share', action:'share', phrases:['share karo','share'] },
      { id:'auto_album', action:'auto_album', phrases:['auto album'] },
      { id:'img_next', action:'img_next', phrases:['next','agla'] },
      { id:'img_prev', action:'img_prev', phrases:['back','previous','pichla'] },
      { id:'img_deselect_current', action:'img_deselect_current', phrases:['deselect','unselect','hatao'] },
      { id:'img_select_current', action:'img_select_current', phrases:['select karo','select'] },
      { id:'delete_layer', action:'delete_layer', phrases:['delete layer','layer delete','delete'] }
    ]
  };

  // Coalesced 60fps pointer delta accumulator
  var accDx = 0, accDy = 0, accRemX = 0, accRemY = 0;
  var accWheelY = 0, accWheelX = 0;
  var rafScheduled = false;

  var statusDot = document.getElementById('statusDot');
  var warnBanner = document.getElementById('warnBanner');
  var studioStatusText = document.getElementById('studioStatusText');
  var studioSyncBadge = document.getElementById('studioSyncBadge');
  var studioListEl = document.getElementById('studioList');
  var btnModePc = document.getElementById('btnModePc');
  var btnModeStudio = document.getElementById('btnModeStudio');
  var dpiSlider = document.getElementById('dpiSlider');
  var dpiLabel = document.getElementById('dpiLabel');
  var trackpad = document.getElementById('trackpad');
  var padBadge = document.getElementById('padBadge');
  var padFps = document.getElementById('padFps');
  var ripple = document.getElementById('ripple');
  var scrollStrip = document.getElementById('scrollStrip');
  var btnMic = document.getElementById('btnMic');
  var httpsBanner = document.getElementById('httpsBanner');
  var btnSwitchHttps = document.getElementById('btnSwitchHttps');
  var voicePill = document.getElementById('voicePill');
  var voiceText = document.getElementById('voiceText');
  var voiceTag = document.getElementById('voiceTag');
  var voicePillStudio = document.getElementById('voicePillStudio');
  var voiceTextStudio = document.getElementById('voiceTextStudio');
  var voiceTagStudio = document.getElementById('voiceTagStudio');

  function isLocalhostHost() {
    var h = location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  }
  function updateHttpsBanner() {
    var insecureLan = !window.isSecureContext && location.protocol === 'http:' && !isLocalhostHost();
    httpsBanner.classList.toggle('show', insecureLan && httpsPort > 0);
  }
  btnSwitchHttps.addEventListener('click', function() {
    var targetPort = httpsPort > 0 ? httpsPort : (Number(location.port || 3000) + 1);
    location.href = 'https://' + location.hostname + ':' + targetPort + '/controller';
  });

  function updatePadStatus() {
    var prefix = wsOpen ? 'Connected' : 'HTTP Fallback';
    padFps.textContent = prefix + ' · Sent: ' + commandsSent;
  }

  function renderDpi() {
    dpiSlider.value = String(mouseDpi);
    dpiLabel.textContent = mouseDpi + ' DPI';
    var chips = document.querySelectorAll('.dpi-chip[data-dpi]');
    for (var i = 0; i < chips.length; i++) {
      var val = parseInt(chips[i].getAttribute('data-dpi'), 10);
      chips[i].classList.toggle('active', val === mouseDpi);
    }
  }

  function applyDpi(next, syncServer) {
    mouseDpi = Math.max(400, Math.min(2400, Math.round(next / 100) * 100));
    try { localStorage.setItem('ra_ctrl_dpi', String(mouseDpi)); } catch(e) {}
    renderDpi();
    if (syncServer) sendPacket({ t: 'dpi', dpi: mouseDpi });
  }

  dpiSlider.addEventListener('input', function() {
    applyDpi(parseInt(dpiSlider.value, 10) || 1200, true);
  });
  var dpiChips = document.querySelectorAll('.dpi-chip[data-dpi]');
  for (var dc = 0; dc < dpiChips.length; dc++) {
    dpiChips[dc].addEventListener('click', function() {
      applyDpi(parseInt(this.getAttribute('data-dpi'), 10) || 1200, true);
      haptic(10);
    });
  }

  function haptic(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 10); } catch(e) {}
  }

  function sendPacket(payload, allowHttpFallback) {
    if (payload && payload.t !== 'ping') {
      commandsSent++;
      updatePadStatus();
    }
    var isDiscreteCmd =
      payload &&
      (payload.t === 'voice' ||
        payload.t === 'studio_action' ||
        payload.t === 'canvas_cmd' ||
        payload.t === 'ws_action');
    if (isDiscreteCmd) {
      // Discrete commands ALWAYS go through HTTP /api/controller/action so offline hotspot
      // WSS flakiness never drops a Studio button, Canvas button, or Voice command.
      // Server relays immediately to Studio WS AND buffers in /api/controller/poll ring buffer.
      try {
        fetch('/api/controller/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true
        }).catch(function(){
          if (ws && wsOpen && ws.readyState === 1) {
            try { ws.send(JSON.stringify(payload)); } catch(e) {}
          }
        });
      } catch(e) {
        if (ws && wsOpen && ws.readyState === 1) {
          try { ws.send(JSON.stringify(payload)); } catch(err) {}
        }
      }
      return;
    }
    if (ws && wsOpen && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(payload));
        return;
      } catch(e) {}
    }
    if (allowHttpFallback === false) return;
    var endpoint = payload && payload.t === 'studio_layout'
      ? '/api/controller/studio-layout'
      : '/api/controller/input';
    try {
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(function(){});
    } catch(e) {}
  }

  // Smooth DPI + optional acceleration curve
  function computeScaledDelta(rawDx, rawDy) {
    var baseMult = mouseDpi / 800;
    var mag = Math.hypot(rawDx, rawDy);
    var accel = 1.0;
    if (pointerAcceleration) {
      if (mag < 2.2) accel = 0.65;
      else if (mag > 8) accel = Math.min(2.35, 1.0 + (mag - 8) * 0.065);
    }
    return { x: rawDx * baseMult * accel, y: rawDy * baseMult * accel };
  }

  function flushFrame() {
    rafScheduled = false;
    if (accDx !== 0 || accDy !== 0) {
      var scaled = computeScaledDelta(accDx, accDy);
      accDx = 0; accDy = 0;
      var sx = scaled.x + accRemX;
      var sy = scaled.y + accRemY;
      var ix = Math.trunc(sx);
      var iy = Math.trunc(sy);
      accRemX = sx - ix;
      accRemY = sy - iy;
      if (ix !== 0 || iy !== 0) {
        sendPacket({ t: 'm', dx: ix, dy: iy }, !wsOpen);
      }
    }
    if (accWheelY !== 0 || accWheelX !== 0) {
      var wy = Math.round(accWheelY);
      var wx = Math.round(accWheelX);
      accWheelY = 0; accWheelX = 0;
      if (wy !== 0 || wx !== 0) {
        sendPacket({ t: 'w', dy: wy, dx: wx }, !wsOpen);
      }
    }
  }
  function scheduleFlush() {
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(flushFrame);
    }
  }

  var isDraggingLeft = false;
  function renderMode() {
    if (isDraggingLeft) {
      padBadge.textContent = 'Dragging';
      padBadge.className = 'pad-badge drag';
      trackpad.classList.add('dragging');
      return;
    }
    trackpad.classList.remove('dragging');
    if (mode === 'studio') {
      btnModePc.className = 'mode-btn';
      btnModeStudio.className = 'mode-btn active-studio';
      padBadge.textContent = 'Only Studio';
      padBadge.className = 'pad-badge studio';
      trackpad.classList.add('studio-mode');
    } else {
      btnModePc.className = 'mode-btn active-pc';
      btnModeStudio.className = 'mode-btn';
      padBadge.textContent = 'Full PC';
      padBadge.className = 'pad-badge';
      trackpad.classList.remove('studio-mode');
    }
  }

  function renderMods() {
    var buttons = document.querySelectorAll('.btn-mod[data-mod]');
    for (var i = 0; i < buttons.length; i++) {
      var m = buttons[i].getAttribute('data-mod');
      buttons[i].classList.toggle('active', Boolean(heldMods[m]));
    }
  }

  function setStatus(state, text) {
    statusDot.className = 'dot ' + (state === 'ok' ? 'ok' : state === 'err' ? 'err' : '');
    studioStatusText.textContent = text;
    warnBanner.classList.toggle('show', state !== 'ok');
    updatePadStatus();
  }

  function applyConfigPayload(msg) {
    if (typeof msg.mouseDpi === 'number') { mouseDpi = msg.mouseDpi; renderDpi(); }
    if (typeof msg.pointerAcceleration === 'boolean') pointerAcceleration = msg.pointerAcceleration;
    if (typeof msg.httpsPort === 'number' && msg.httpsPort > 0) {
      httpsPort = msg.httpsPort;
      updateHttpsBanner();
    }
    if (msg.voice && typeof msg.voice === 'object') {
      voiceConfig.enablePhoneMic = msg.voice.enablePhoneMic !== false;
      voiceConfig.language = msg.voice.language || 'en-IN';
      if (Array.isArray(msg.voice.commands) && msg.voice.commands.length > 0) {
        voiceConfig.commands = msg.voice.commands;
      }
      btnMic.classList.toggle('disabled', !voiceConfig.enablePhoneMic);
    }
    if (Array.isArray(msg.studioLayout) && msg.studioLayout.length > 0 && !isReordering) {
      studioLayout = sanitizeStudioLayout(msg.studioLayout);
      try { localStorage.setItem('ra_ctrl_studio_layout', JSON.stringify(studioLayout)); } catch(e) {}
      renderStudioList();
    }
  }

  function connectWs() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (ws) { try { ws.onclose = null; ws.close(); } catch(e) {} }
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var url = proto + '//' + location.host + '/ws/controller?role=phone';
    setStatus('wait', 'Connecting...');
    try { ws = new WebSocket(url); } catch(e) {
      setStatus('err', 'HTTP fallback active');
      reconnectTimer = setTimeout(connectWs, 2000);
      return;
    }
    ws.onopen = function() {
      wsOpen = true;
      setStatus('ok', 'Connected (Zero-Lag)');
      sendPacket({ t: 'ping' }, false);
    };
    ws.onmessage = function(evt) {
      try {
        var msg = JSON.parse(evt.data);
        if (msg.t === 'state') {
          if (msg.mode === 'studio' || msg.mode === 'pc') { mode = msg.mode; renderMode(); }
          var arr = Array.isArray(msg.heldModifiers) ? msg.heldModifiers : [];
          heldMods.shift = arr.indexOf('shift') >= 0;
          heldMods.ctrl = arr.indexOf('ctrl') >= 0;
          heldMods.alt = arr.indexOf('alt') >= 0;
          renderMods();
          if (typeof msg.mouseDpi === 'number' && msg.mouseDpi !== mouseDpi) {
            mouseDpi = msg.mouseDpi;
            renderDpi();
          }
          if (typeof msg.pointerAcceleration === 'boolean') pointerAcceleration = msg.pointerAcceleration;
          var extra = msg.hasNativeBridge ? ' · Native PC' : ' · Relay';
          setStatus('ok', 'Connected (' + (msg.connectedCount || 1) + ')' + extra);
        } else if (msg.t === 'config') {
          applyConfigPayload(msg);
        } else if (msg.t === 'ws_items_sync') {
          handleWsItemsSync(msg);
        } else if (msg.t === 'preview') {
          if (msg.previewUrl) updateWsPreview(msg.previewUrl);
          else if (msg.jpeg) updateWsPreview(msg.jpeg);
        }
      } catch(e) {}
    };
    ws.onerror = function() { wsOpen = false; updatePadStatus(); };
    ws.onclose = function() {
      wsOpen = false;
      setStatus('err', 'Disconnected — retrying...');
      reconnectTimer = setTimeout(connectWs, 1500);
    };
  }

  // Tabs
  var tabBtns = document.querySelectorAll('.tab-btn[data-tab]');
  for (var t = 0; t < tabBtns.length; t++) {
    tabBtns[t].addEventListener('click', function() {
      var target = this.getAttribute('data-tab');
      for (var j = 0; j < tabBtns.length; j++) tabBtns[j].classList.remove('active');
      this.classList.add('active');
      document.getElementById('panel-mouse').classList.toggle('active', target === 'mouse');
      document.getElementById('panel-studio').classList.toggle('active', target === 'studio');
      document.getElementById('panel-workspace').classList.toggle('active', target === 'workspace');
      if (target === 'studio') renderStudioList();
      if (target === 'workspace') {
        fitWsSheetBox();
        if (!wsItemsLoaded) fetchWsItems(true);
        else renderWsSheet();
      }
      haptic(8);
    });
  }

  btnModePc.addEventListener('click', function() { mode = 'pc'; renderMode(); sendPacket({ t: 'mode', mode: 'pc' }); haptic(10); });
  btnModeStudio.addEventListener('click', function() { mode = 'studio'; renderMode(); sendPacket({ t: 'mode', mode: 'studio' }); haptic(10); });

  // Trackpad touch engine with Double-Tap-Hold Drag
  var activeTouches = {};
  var gestureStartTime = 0, gestureMaxTouches = 0, gestureMovedDist = 0, lastTapTime = 0;
  var prevMidX = 0, prevMidY = 0;

  function showRipple(clientX, clientY) {
    var rect = trackpad.getBoundingClientRect();
    ripple.style.transform = 'translate3d(' + (clientX - rect.left) + 'px,' + (clientY - rect.top) + 'px,0)';
    ripple.classList.add('show');
    ripple.classList.toggle('drag', isDraggingLeft);
  }
  function hideRipple() { ripple.classList.remove('show'); }

  trackpad.addEventListener('touchstart', function(e) {
    e.preventDefault();
    var now = Date.now();
    for (var i = 0; i < e.changedTouches.length; i++) {
      var ct = e.changedTouches[i];
      activeTouches[ct.identifier] = { x: ct.clientX, y: ct.clientY };
    }
    var count = e.touches.length;
    if (count === e.changedTouches.length) {
      gestureStartTime = now;
      gestureMaxTouches = count;
      gestureMovedDist = 0;
      if (count === 1 && now - lastTapTime < 280) {
        isDraggingLeft = true;
        renderMode();
        sendPacket({ t: 'c', btn: 'left', kind: 'down' });
        haptic(18);
      }
    } else if (count > gestureMaxTouches) {
      gestureMaxTouches = count;
    }
    if (count >= 2) {
      prevMidX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
      prevMidY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
    }
    trackpad.classList.add('touching');
    if (count >= 1) showRipple(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });

  trackpad.addEventListener('touchmove', function(e) {
    e.preventDefault();
    var count = e.touches.length;
    if (count === 1) {
      var tk = e.touches[0];
      var prev = activeTouches[tk.identifier];
      if (prev) {
        var dx = tk.clientX - prev.x;
        var dy = tk.clientY - prev.y;
        gestureMovedDist += Math.hypot(dx, dy);
        accDx += dx; accDy += dy;
        scheduleFlush();
      }
      activeTouches[tk.identifier] = { x: tk.clientX, y: tk.clientY };
      showRipple(tk.clientX, tk.clientY);
    } else if (count >= 2) {
      var mx = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
      var my = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
      var sdx = mx - prevMidX, sdy = my - prevMidY;
      prevMidX = mx; prevMidY = my;
      gestureMovedDist += Math.hypot(sdx, sdy);
      accWheelY += sdy * 4.2;
      accWheelX += -sdx * 3.5;
      scheduleFlush();
      for (var i = 0; i < count; i++) {
        activeTouches[e.touches[i].identifier] = { x: e.touches[i].clientX, y: e.touches[i].clientY };
      }
      showRipple(mx, my);
    }
  }, { passive: false });

  function onTrackpadEnd(e) {
    e.preventDefault();
    var now = Date.now();
    for (var i = 0; i < e.changedTouches.length; i++) {
      delete activeTouches[e.changedTouches[i].identifier];
    }
    if (e.touches.length === 0) {
      trackpad.classList.remove('touching');
      hideRipple();
      if (isDraggingLeft) {
        isDraggingLeft = false;
        renderMode();
        sendPacket({ t: 'c', btn: 'left', kind: 'up' });
        lastTapTime = 0;
        gestureMaxTouches = 0;
        return;
      }
      var elapsed = now - gestureStartTime;
      if (gestureMovedDist < 10 && elapsed < 250) {
        if (gestureMaxTouches === 2) {
          sendPacket({ t: 'c', btn: 'right', kind: 'click' });
          haptic(18);
        } else if (gestureMaxTouches === 1) {
          if (now - lastTapTime < 300) {
            sendPacket({ t: 'c', btn: 'left', kind: 'dblclick' });
            lastTapTime = 0;
            haptic(16);
          } else {
            sendPacket({ t: 'c', btn: 'left', kind: 'click' });
            lastTapTime = now;
            haptic(10);
          }
        }
      }
      gestureMaxTouches = 0;
    } else if (e.touches.length >= 2) {
      prevMidX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
      prevMidY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
    }
  }
  trackpad.addEventListener('touchend', onTrackpadEnd, { passive: false });
  trackpad.addEventListener('touchcancel', onTrackpadEnd, { passive: false });

  // Scroll strip
  var scrollLastY = null;
  scrollStrip.addEventListener('touchstart', function(e) {
    e.preventDefault();
    scrollLastY = e.touches[0].clientY;
    scrollStrip.classList.add('active');
  }, { passive: false });
  scrollStrip.addEventListener('touchmove', function(e) {
    e.preventDefault();
    if (scrollLastY == null) return;
    var y = e.touches[0].clientY;
    accWheelY += -(y - scrollLastY) * 5.2;
    scrollLastY = y;
    scheduleFlush();
  }, { passive: false });
  function endScroll() { scrollLastY = null; scrollStrip.classList.remove('active'); }
  scrollStrip.addEventListener('touchend', endScroll, { passive: false });
  scrollStrip.addEventListener('touchcancel', endScroll, { passive: false });

  function bindMouseButton(id, btnName) {
    var el = document.getElementById(id);
    if (!el) return;
    var isDown = false;
    function down(e) { e.preventDefault(); if (isDown) return; isDown = true; el.classList.add('down'); sendPacket({ t: 'c', btn: btnName, kind: 'down' }); haptic(12); }
    function up(e) { e.preventDefault(); if (!isDown) return; isDown = false; el.classList.remove('down'); sendPacket({ t: 'c', btn: btnName, kind: 'up' }); }
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
    el.addEventListener('mousedown', down);
    window.addEventListener('mouseup', function() { if (isDown) { isDown = false; el.classList.remove('down'); sendPacket({ t: 'c', btn: btnName, kind: 'up' }); } });
  }
  bindMouseButton('btnLeftClick', 'left');
  bindMouseButton('btnMiddleClick', 'middle');
  bindMouseButton('btnRightClick', 'right');

  var modBtns = document.querySelectorAll('.btn-mod[data-mod]');
  for (var m = 0; m < modBtns.length; m++) {
    modBtns[m].addEventListener('click', function() {
      var mod = this.getAttribute('data-mod');
      var next = !heldMods[mod];
      heldMods[mod] = next;
      renderMods();
      sendPacket({ t: 'k', key: mod, action: next ? 'down' : 'up' });
      haptic(next ? 16 : 10);
    });
  }

  // Smooth Mini D-Pad (Single tap = 1 key tap; Hold = 30Hz rAF-throttled continuous repeat, zero stuck keys!)
  var dpadActive = null;
  var dpadDelayTimer = null;
  var dpadRaf = 0;
  var dpadLastTs = 0;

  function stopDpadRepeat() {
    if (dpadDelayTimer) { clearTimeout(dpadDelayTimer); dpadDelayTimer = null; }
    if (dpadRaf) { cancelAnimationFrame(dpadRaf); dpadRaf = 0; }
    if (dpadActive) {
      dpadActive.el.classList.remove('active');
      dpadActive = null;
    }
  }
  function dpadTick(ts) {
    if (!dpadActive) return;
    if (ts - dpadLastTs >= 33) {
      dpadLastTs = ts;
      sendPacket({ t: 'k', key: dpadActive.dir, action: 'tap' });
    }
    dpadRaf = requestAnimationFrame(dpadTick);
  }
  var dpadBtns = document.querySelectorAll('.dpad-btn[data-dpad]');
  for (var dp = 0; dp < dpadBtns.length; dp++) {
    (function(el) {
      var dir = el.getAttribute('data-dpad');
      el.addEventListener('pointerdown', function(e) {
        e.preventDefault();
        stopDpadRepeat();
        try { el.setPointerCapture(e.pointerId); } catch(err) {}
        el.classList.add('active');
        dpadActive = { el: el, dir: dir, pointerId: e.pointerId };
        sendPacket({ t: 'k', key: dir, action: 'tap' });
        haptic(9);
        dpadDelayTimer = setTimeout(function() {
          dpadDelayTimer = null;
          if (!dpadActive || dpadActive.el !== el) return;
          dpadLastTs = performance.now();
          dpadRaf = requestAnimationFrame(dpadTick);
        }, 165);
      });
      var endFn = function(e) {
        if (dpadActive && dpadActive.el === el) {
          if (e && e.preventDefault) e.preventDefault();
          stopDpadRepeat();
        }
      };
      el.addEventListener('pointerup', endFn);
      el.addEventListener('pointercancel', endFn);
      el.addEventListener('lostpointercapture', endFn);
    })(dpadBtns[dp]);
  }
  window.addEventListener('blur', stopDpadRepeat);
  document.addEventListener('visibilitychange', function() { if (document.hidden) stopDpadRepeat(); });

  function releaseAllKeys() {
    stopDpadRepeat();
    heldMods.shift = false; heldMods.ctrl = false; heldMods.alt = false;
    isDraggingLeft = false;
    renderMods(); renderMode();
    sendPacket({ t: 'rel' });
    sendPacket({ t: 'voice', action: 'img_release_keys', transcript: 'release keys' });
    haptic(20);
  }
  document.getElementById('btnReleaseAll').addEventListener('click', releaseAllKeys);
  document.getElementById('btnStudioRelease').addEventListener('click', releaseAllKeys);
  document.getElementById('btnReconnect').addEventListener('click', connectWs);

  var tapBtns = document.querySelectorAll('[data-tap]');
  for (var k = 0; k < tapBtns.length; k++) {
    tapBtns[k].addEventListener('click', function() {
      sendPacket({ t: 'k', key: this.getAttribute('data-tap'), action: 'tap' });
      haptic(10);
    });
  }
  var comboBtns = document.querySelectorAll('[data-combo]');
  for (var c = 0; c < comboBtns.length; c++) {
    comboBtns[c].addEventListener('click', function() {
      var parts = (this.getAttribute('data-combo') || '').split(':');
      if (parts.length === 2) {
        sendPacket({ t: 'cb', mods: parts[0].split('+').filter(Boolean), key: parts[1] });
        haptic(14);
      }
    });
  }

  // ── Voice / Feedback Pill ──
  var pillTimer = null;
  function showVoicePill(text, tone, tag) {
    voiceText.textContent = text;
    voiceTag.textContent = tag || 'APP';
    voicePill.className = 'voice-pill show ' + (tone || '');
    voiceTextStudio.textContent = text;
    voiceTagStudio.textContent = tag || 'SYNC';
    voicePillStudio.className = 'voice-pill show ' + (tone || '');
    if (pillTimer) clearTimeout(pillTimer);
    pillTimer = setTimeout(function() {
      if (!isListening) {
        voicePill.classList.remove('show');
        voicePillStudio.classList.remove('show');
      }
    }, 2900);
  }

  // ── Draggable & Customizable Studio Tab Renderer + 2-Way Sync ──
  var isReordering = false;
  var dragItemIdx = -1;
  var dragOverIdx = -1;
  var dragPointerId = null;

  function persistAndSyncStudioLayout() {
    try { localStorage.setItem('ra_ctrl_studio_layout', JSON.stringify(studioLayout)); } catch(e) {}
    studioSyncBadge.textContent = 'Syncing...';
    sendPacket({ t: 'studio_layout', items: studioLayout });
    setTimeout(function() { studioSyncBadge.textContent = 'Synced ✓'; }, 350);
  }

  function triggerStudioItem(item) {
    if (!item) return;
    if (item.actionType === 'combo') {
      var raw = String(item.actionValue || '').toLowerCase();
      if (raw.indexOf(':') >= 0) {
        var p = raw.split(':');
        sendPacket({ t: 'cb', mods: p[0].split('+').filter(Boolean), key: p[1] });
      } else if (raw.indexOf('+') >= 0) {
        var parts = raw.split('+').map(function(s){return s.trim();}).filter(Boolean);
        var key = parts.pop();
        sendPacket({ t: 'cb', mods: parts, key: key });
      } else {
        sendPacket({ t: 'k', key: raw, action: 'tap' });
      }
      showVoicePill(item.label + ' (' + item.actionValue + ')', 'ok', 'KEY');
    } else if (item.actionType === 'key') {
      sendPacket({ t: 'k', key: item.actionValue || item.label, action: 'tap' });
      showVoicePill(item.label, 'ok', 'KEY');
    } else {
      sendPacket({ t: 'studio_action', action: item.actionValue || item.id, transcript: item.label });
      showVoicePill('Triggered: ' + item.label, 'ok', 'STUDIO');
    }
    haptic(14);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, function(ch) {
      return ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;';
    });
  }

  function createHandle(idx) {
    var h = document.createElement('div');
    h.className = 'drag-handle';
    h.textContent = '⋮⋮';
    h.setAttribute('title', 'Drag to reorder');
    h.addEventListener('pointerdown', function(e) {
      e.preventDefault();
      e.stopPropagation();
      isReordering = true;
      dragItemIdx = idx;
      dragOverIdx = idx;
      dragPointerId = e.pointerId;
      try { h.setPointerCapture(e.pointerId); } catch(err) {}
      var cards = studioListEl.querySelectorAll('.studio-item[data-idx]');
      if (cards[idx]) cards[idx].classList.add('dragging-item');
      haptic(14);
    });
    h.addEventListener('pointermove', function(e) {
      if (!isReordering || e.pointerId !== dragPointerId) return;
      e.preventDefault();
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var target = el && el.closest ? el.closest('.studio-item[data-idx]') : null;
      var cards = studioListEl.querySelectorAll('.studio-item[data-idx]');
      for (var i = 0; i < cards.length; i++) cards[i].classList.remove('drop-target');
      if (target) {
        var nextIdx = parseInt(target.getAttribute('data-idx'), 10);
        if (Number.isFinite(nextIdx) && nextIdx !== dragItemIdx) {
          dragOverIdx = nextIdx;
          target.classList.add('drop-target');
        } else {
          dragOverIdx = dragItemIdx;
        }
      }
    });
    function finishDrag() {
      if (!isReordering) return;
      var from = dragItemIdx;
      var to = dragOverIdx;
      isReordering = false;
      dragItemIdx = -1;
      dragOverIdx = -1;
      dragPointerId = null;
      if (from >= 0 && to >= 0 && from !== to) {
        // Map visible indices back to actual studioLayout indices
        var visibleList = studioLayout.filter(function(it) { return it.visible !== false; });
        var movedItem = visibleList[from];
        var targetItem = visibleList[to];
        if (movedItem && targetItem) {
          var realFrom = studioLayout.indexOf(movedItem);
          var realTo = studioLayout.indexOf(targetItem);
          if (realFrom >= 0 && realTo >= 0) {
            var arr = studioLayout.slice();
            var spliced = arr.splice(realFrom, 1)[0];
            arr.splice(realTo, 0, spliced);
            studioLayout = arr;
            persistAndSyncStudioLayout();
            haptic(18);
          }
        }
      }
      renderStudioList();
    }
    h.addEventListener('pointerup', finishDrag);
    h.addEventListener('pointercancel', finishDrag);
    return h;
  }

  function renderStudioList() {
    if (isReordering) return;
    studioListEl.innerHTML = '';
    var visible = studioLayout.filter(function(it) { return it && it.visible !== false; });
    visible.forEach(function(item, visIdx) {
      var wrap = document.createElement('div');
      var accentCls = item.accent === 'green' ? ' accent-green' : item.accent === 'amber' ? ' accent-amber' : item.accent === 'sky' ? ' accent-sky' : '';
      wrap.className = 'studio-item' + accentCls;
      wrap.setAttribute('data-idx', String(visIdx));

      if (item.actionType === 'builder_section') {
        var head = document.createElement('div');
        head.className = 'section-head';
        var titleWrap = document.createElement('div');
        titleWrap.className = 'section-title';
        titleWrap.appendChild(createHandle(visIdx));
        var st = document.createElement('strong');
        st.textContent = item.label || 'Layout Builder (1–9)';
        titleWrap.appendChild(st);
        head.appendChild(titleWrap);
        var sideBadge = document.createElement('span');
        sideBadge.className = 'studio-badge';
        sideBadge.textContent = builderSide.toUpperCase() + ' HALF';
        head.appendChild(sideBadge);
        wrap.appendChild(head);

        var body = document.createElement('div');
        body.className = 'section-body';

        var opts = document.createElement('div');
        opts.className = 'builder-opts';

        var sideToggle = document.createElement('div');
        sideToggle.className = 'side-toggle';
        ['left', 'right'].forEach(function(side) {
          var sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'side-btn' + (builderSide === side ? ' active' : '');
          sb.textContent = side === 'left' ? '◄ Left' : 'Right ►';
          sb.addEventListener('click', function() {
            builderSide = side;
            try { localStorage.setItem('ra_ctrl_side', side); } catch(e) {}
            haptic(8);
            renderStudioList();
          });
          sideToggle.appendChild(sb);
        });
        opts.appendChild(sideToggle);

        var optChips = document.createElement('div');
        optChips.className = 'opt-chips';
        var strokeBtn = document.createElement('button');
        strokeBtn.type = 'button';
        strokeBtn.className = 'opt-chip' + (builderStroke ? ' active' : '');
        strokeBtn.textContent = 'Stroke';
        strokeBtn.addEventListener('click', function() {
          builderStroke = !builderStroke;
          try { localStorage.setItem('ra_ctrl_stroke', builderStroke ? '1' : '0'); } catch(e) {}
          haptic(8);
          renderStudioList();
        });
        var roundBtn = document.createElement('button');
        roundBtn.type = 'button';
        roundBtn.className = 'opt-chip' + (builderRounded ? ' active' : '');
        roundBtn.textContent = 'Rounded';
        roundBtn.addEventListener('click', function() {
          builderRounded = !builderRounded;
          try { localStorage.setItem('ra_ctrl_rounded', builderRounded ? '1' : '0'); } catch(e) {}
          haptic(8);
          renderStudioList();
        });
        optChips.appendChild(strokeBtn);
        optChips.appendChild(roundBtn);
        opts.appendChild(optChips);
        body.appendChild(opts);

        var grid9 = document.createElement('div');
        grid9.className = 'builder-grid-9';
        for (var n = 1; n <= 9; n++) {
          (function(num) {
            var nb = document.createElement('button');
            nb.type = 'button';
            nb.className = 'b-num-btn';
            nb.textContent = String(num);
            nb.addEventListener('click', function() {
              sendPacket({
                t: 'voice',
                action: 'layout_builder',
                count: num,
                side: builderSide,
                stroke: builderStroke,
                rounded: builderRounded,
                transcript: builderSide + ' ' + num + ' boxes'
              });
              showVoicePill('Build ' + num + ' boxes (' + builderSide.toUpperCase() + ')', 'ok', 'BUILDER');
              haptic(14);
            });
            grid9.appendChild(nb);
          })(n);
        }
        body.appendChild(grid9);
        var undoRow = document.createElement('div');
        undoRow.className = 'b-undo-row';
        var bUndo = document.createElement('button');
        bUndo.type = 'button';
        bUndo.className = 'b-undo-btn';
        bUndo.textContent = '↶ Undo';
        bUndo.addEventListener('click', function() {
          sendPacket({ t: 'studio_action', action: 'undo', transcript: 'undo' });
          showVoicePill('Undo', 'ok', 'STUDIO');
          haptic(12);
        });
        var bRedo = document.createElement('button');
        bRedo.type = 'button';
        bRedo.className = 'b-undo-btn';
        bRedo.textContent = '↷ Redo';
        bRedo.addEventListener('click', function() {
          sendPacket({ t: 'studio_action', action: 'redo', transcript: 'redo' });
          showVoicePill('Redo', 'ok', 'STUDIO');
          haptic(12);
        });
        undoRow.appendChild(bUndo);
        undoRow.appendChild(bRedo);
        body.appendChild(undoRow);
        wrap.appendChild(body);
      } else if (item.actionType === 'hold_key') {
        var hrow = document.createElement('div');
        hrow.className = 'studio-action-row';
        hrow.appendChild(createHandle(visIdx));
        var hb = document.createElement('button');
        hb.type = 'button';
        hb.className = 'studio-action-btn';
        hb.innerHTML = '<strong>' + escapeHtml(item.label) + '</strong><span>' + escapeHtml(item.subtitle || 'Press & hold') + '</span>';
        var hDown = false;
        var keyName = item.actionValue || 'space';
        function startHold(e) {
          if (e) e.preventDefault();
          if (hDown) return;
          hDown = true;
          hb.classList.add('down');
          sendPacket({ t: 'k', key: keyName, action: 'down' });
          haptic(12);
        }
        function endHold(e) {
          if (e) e.preventDefault();
          if (!hDown) return;
          hDown = false;
          hb.classList.remove('down');
          sendPacket({ t: 'k', key: keyName, action: 'up' });
        }
        hb.addEventListener('pointerdown', startHold);
        hb.addEventListener('pointerup', endHold);
        hb.addEventListener('pointercancel', endHold);
        hb.addEventListener('lostpointercapture', endHold);
        hrow.appendChild(hb);
        var badgeH = document.createElement('span');
        badgeH.className = 'studio-badge';
        badgeH.textContent = 'HOLD';
        hrow.appendChild(badgeH);
        wrap.appendChild(hrow);
      } else {
        var arow = document.createElement('div');
        arow.className = 'studio-action-row';
        arow.appendChild(createHandle(visIdx));
        var ab = document.createElement('button');
        ab.type = 'button';
        ab.className = 'studio-action-btn';
        ab.innerHTML = '<strong>' + escapeHtml(item.label) + '</strong><span>' + escapeHtml(item.subtitle || item.actionValue) + '</span>';
        ab.addEventListener('click', function() { triggerStudioItem(item); });
        arow.appendChild(ab);
        var badge = document.createElement('span');
        badge.className = 'studio-badge';
        badge.textContent = item.kind === 'custom' ? 'CUSTOM' : (item.actionType === 'combo' ? 'KEY' : 'APP');
        arow.appendChild(badge);
        wrap.appendChild(arow);

        // Side-by-side 10-step [← Back] & [Next →] background history buttons directly under Change BG
        if (item.id === 'change_bg' || item.actionValue === 'change_bg') {
          var bgRow = document.createElement('div');
          bgRow.style.cssText = 'display:flex;gap:6px;padding:0 8px 8px 34px;';
          var backBtn = document.createElement('button');
          backBtn.type = 'button';
          backBtn.className = 'mini-act-btn';
          backBtn.style.cssText = 'flex:1;justify-content:center;padding:6px 8px;font-size:10.5px;font-weight:700;';
          backBtn.textContent = '← Back';
          backBtn.disabled = !wsState.bgHistory || !wsState.bgHistory.canBack;
          backBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            if (backBtn.disabled) return;
            sendPacket({ t: 'studio_action', action: 'bg_back', transcript: 'Change BG Back' });
            showVoicePill('Background ← Back', 'ok', 'BG');
            haptic(12);
          });

          var nextBtn = document.createElement('button');
          nextBtn.type = 'button';
          nextBtn.className = 'mini-act-btn';
          nextBtn.style.cssText = 'flex:1;justify-content:center;padding:6px 8px;font-size:10.5px;font-weight:700;';
          nextBtn.textContent = 'Next →';
          nextBtn.disabled = !wsState.bgHistory || !wsState.bgHistory.canNext;
          nextBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            if (nextBtn.disabled) return;
            sendPacket({ t: 'studio_action', action: 'bg_next', transcript: 'Change BG Next' });
            showVoicePill('Background Next →', 'ok', 'BG');
            haptic(12);
          });

          if (wsState.bgHistory && wsState.bgHistory.total > 0) {
            var histTag = document.createElement('span');
            histTag.style.cssText = 'align-self:center;font-size:9px;color:#a1a1aa;font-variant-numeric:tabular-nums;padding:0 2px;white-space:nowrap;';
            histTag.textContent = (wsState.bgHistory.index + 1) + '/' + wsState.bgHistory.total;
            bgRow.appendChild(backBtn);
            bgRow.appendChild(histTag);
            bgRow.appendChild(nextBtn);
          } else {
            bgRow.appendChild(backBtn);
            bgRow.appendChild(nextBtn);
          }
          wrap.appendChild(bgRow);
        }
      }

      studioListEl.appendChild(wrap);
    });
  }

  // ── App-Only Hinglish / Hindi / English Voice Command Engine (with getUserMedia pre-warm!) ──
  var WORD_NUMS = {
    one:1, ek:1, 'एक':1, two:2, do:2, 'दो':2, three:3, teen:3, 'तीन':3,
    four:4, char:4, chaar:4, 'चार':4, five:5, panch:5, paanch:5, 'पांच':5, 'पाँच':5,
    six:6, chhe:6, che:6, 'छह':6, seven:7, saat:7, 'सात':7,
    eight:8, aath:8, 'आठ':8, nine:9, nau:9, 'नौ':9, ten:10, das:10, 'दस':10
  };
  function normText(raw) {
    var s = String(raw || '').toLowerCase().replace(/[.,!?;:"'()\\[\\]{}]/g, ' ').replace(/\\s+/g, ' ').trim();
    return s.split(' ').map(function(tok) {
      return Object.prototype.hasOwnProperty.call(WORD_NUMS, tok) ? String(WORD_NUMS[tok]) : tok;
    }).join(' ');
  }
  function matchCommand(raw) {
    var norm = normText(raw);
    if (!norm) return null;
    var rules = (voiceConfig.commands || []).filter(function(r) { return r && r.enabled !== false && Array.isArray(r.phrases); });
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      for (var j = 0; j < rule.phrases.length; j++) {
        var ph = String(rule.phrases[j] || '');
        if (ph.indexOf('{N}') >= 0 || ph.indexOf('{n}') >= 0) {
          var pNorm = normText(ph).replace(/\\{n\\}/gi, '(\\\\d+)');
          try {
            var m = new RegExp('(?:^|\\\\s)' + pNorm + '(?:\\\\s|$)', 'i').exec(norm);
            if (m) {
              var count = m[1] ? Math.max(1, Math.min(99, parseInt(m[1], 10))) : undefined;
              var side = /\\bleft\\b/i.test(pNorm) ? 'left' : /\\bright\\b/i.test(pNorm) ? 'right' : undefined;
              return { action: rule.action, ruleId: rule.id, count: count, side: side, transcript: raw };
            }
          } catch(e) {}
        }
      }
    }
    var lm = /\\b(left|right)\\s+(?:me\\s+)?([1-9])(?:\\s+box(?:es)?)?\\b/i.exec(norm);
    if (lm) return { action:'layout_builder', side: lm[1].toLowerCase() === 'left' ? 'left' : 'right', count: parseInt(lm[2], 10), transcript: raw };
    var rm = /\\b(?:select\\s+(\\d{1,2})\\s+(?:from\\s+there|images?|photos?)|yaha\\s+se\\s+(\\d{1,2})\\s+select)\\b/i.exec(norm);
    if (rm) return { action:'img_select_range', count: Math.max(1, parseInt(rm[1] || rm[2], 10)), transcript: raw };

    var best = null;
    for (var a = 0; a < rules.length; a++) {
      var rl = rules[a];
      for (var b = 0; b < rl.phrases.length; b++) {
        var rawPh = String(rl.phrases[b] || '');
        if (rawPh.indexOf('{N}') >= 0 || rawPh.indexOf('{n}') >= 0) continue;
        var pn = normText(rawPh);
        if (!pn) continue;
        var exact = norm === pn;
        var esc = pn.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
        var hit = exact || new RegExp('(?:^|\\\\s)' + esc + '(?:\\\\s|$)').test(norm);
        if (hit && (!best || (exact && !best.exact) || (exact === best.exact && pn.length > best.len))) {
          best = { action: rl.action, ruleId: rl.id, len: pn.length, exact: exact, transcript: raw };
        }
      }
    }
    return best;
  }

  var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null;
  var isListening = false;

  function stopMic() {
    isListening = false;
    btnMic.classList.remove('listening');
    btnMic.textContent = '🎤 Voice';
    if (recognition) { try { recognition.stop(); } catch(e) {} }
  }

  function startSpeechRecInstance() {
    recognition = new SpeechRec();
    recognition.lang = voiceConfig.language || 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    isListening = true;
    btnMic.classList.add('listening');
    btnMic.textContent = '● Listening';
    showVoicePill('Listening (' + recognition.lang + ') — say "new sheet", "open images"...', '', 'MIC');

    recognition.onresult = function(evt) {
      var res = evt.results[evt.results.length - 1];
      var text = res && res[0] ? res[0].transcript.trim() : '';
      if (!text) return;
      if (!res.isFinal) {
        showVoicePill('"' + text + '"', '', 'HEARING');
        return;
      }
      var matched = matchCommand(text);
      sendPacket({
        t: 'voice',
        action: matched ? matched.action : '',
        ruleId: matched ? matched.ruleId : undefined,
        count: matched ? matched.count : undefined,
        side: matched ? matched.side : undefined,
        text: text,
        transcript: text
      });
      if (matched) {
        showVoicePill('"' + text + '" → ' + matched.action.replace(/_/g, ' '), 'ok', 'SENT');
        haptic(20);
      } else {
        showVoicePill('Sent to PC: "' + text + '"', 'ok', 'PC');
        haptic(12);
      }
    };
    recognition.onerror = function(e) {
      if (e && (e.error === 'not-allowed' || e.error === 'service-not-allowed')) {
        if (!window.isSecureContext && httpsPort > 0) {
          httpsBanner.classList.add('show');
          showVoicePill('Mic blocked on HTTP — tap Switch to HTTPS above', 'warn', 'HTTPS');
        } else {
          showVoicePill('Microphone permission denied in browser settings', 'warn', 'PERM');
        }
        stopMic();
      }
    };
    recognition.onend = function() {
      if (isListening) {
        try { recognition.start(); } catch(e) { stopMic(); }
      }
    };
    try { recognition.start(); } catch(e) { stopMic(); }
  }

  function startMic() {
    if (!voiceConfig.enablePhoneMic) {
      showVoicePill('Phone Voice Control is disabled in PC Settings', 'warn', 'OFF');
      return;
    }
    if (!window.isSecureContext && location.protocol === 'http:' && !isLocalhostHost()) {
      updateHttpsBanner();
      showVoicePill('Switch to HTTPS to enable Phone Microphone', 'warn', 'HTTPS');
      return;
    }
    if (!SpeechRec) {
      showVoicePill('SpeechRecognition not supported on this browser', 'warn', 'N/A');
      return;
    }
    // Pre-warm microphone permission cleanly via getUserMedia before SpeechRecognition.start()
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function(stream) {
        try {
          stream.getTracks().forEach(function(tr) { tr.stop(); });
        } catch(e) {}
        startSpeechRecInstance();
      }).catch(function() {
        showVoicePill('Microphone permission denied — allow mic for this site', 'warn', 'PERM');
        stopMic();
      });
    } else {
      startSpeechRecInstance();
    }
  }

  btnMic.addEventListener('click', function() {
    if (isListening) stopMic();
    else startMic();
    haptic(14);
  });

  var offlineCmdInputEl = document.getElementById('offlineCmdInput');
  var btnOfflineCmdSendEl = document.getElementById('btnOfflineCmdSend');
  function submitOfflineTextCommand() {
    if (!offlineCmdInputEl) return;
    var text = String(offlineCmdInputEl.value || '').trim();
    if (!text) return;
    var matched = matchCommand(text);
    sendPacket({
      t: 'voice',
      action: matched ? matched.action : '',
      ruleId: matched ? matched.ruleId : undefined,
      count: matched ? matched.count : undefined,
      side: matched ? matched.side : undefined,
      text: text,
      transcript: text
    });
    showVoicePill(
      matched
        ? '"' + text + '" → ' + matched.action.replace(/_/g, ' ')
        : 'Sent to PC: "' + text + '"',
      'ok',
      matched ? 'SENT' : 'PC'
    );
    offlineCmdInputEl.value = '';
    haptic(14);
  }
  if (btnOfflineCmdSendEl) {
    btnOfflineCmdSendEl.addEventListener('click', submitOfflineTextCommand);
  }
  if (offlineCmdInputEl) {
    offlineCmdInputEl.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitOfflineTextCommand();
      }
    });
  }

  window.addEventListener('pagehide', function() {
    stopMic();
    stopDpadRepeat();
    if (heldMods.shift || heldMods.ctrl || heldMods.alt || isDraggingLeft) {
      sendPacket({ t: 'rel' });
    }
  });

  setInterval(function() {
    if (ws && wsOpen && ws.readyState === 1) {
      try { ws.send('{"t":"ping"}'); } catch(e) {}
    }
  }, 15000);

  // Pull initial live config (Mouse DPI, Voice rules, Studio layout, HTTPS port) from server
  fetch('/api/controller/config').then(function(r) { return r.json(); }).then(function(cfg) {
    if (cfg) applyConfigPayload(cfg);
  }).catch(function(){});

  // ── INTERACTIVE WORKSPACE ENGINE (Canvas + Images / Layouts / PSDs + Touch Drag-Drop) ──
  var wsState = {
    sheet: {
      id: '',
      title: 'No Active Sheet',
      workWidth: 36,
      workHeight: 12,
      layers: [],
      boxCounts: { total: 0, portrait: 0, landscape: 0 }
    },
    images: [],
    layouts: [],
    psds: [],
    previewUrl: '',
    listVersion: -1,
    activeSubTab: 'images',
    filter: 'all',
    tplFilterMode: 'match',
    multiLayerMode: false,
    multiPhotoMode: false,
    smartObject: true,
    autoClip: true,
    layoutQuery: '',
    pageLimit: 60,
    selectedLayerOrder: [],
    selectedPhotoOrder: []
  };
  var WS_PAGE_SIZE = 60;
  var wsItemsLoaded = false;
  var wsToastTimer = null;
  var wsSheetTitleEl = document.getElementById('wsSheetTitle');
  var wsBoxBadgeEl = document.getElementById('wsBoxBadge');
  var btnWsFillSheet = document.getElementById('btnWsFillSheet');
  var btnWsDeleteLayer = document.getElementById('btnWsDeleteLayer');
  var wsStageWrapEl = document.getElementById('wsStageWrap');
  var wsSheetEl = document.getElementById('wsSheet');
  var wsSheetImgEl = document.getElementById('wsSheetImg');
  var wsSheetEmptyEl = document.getElementById('wsSheetEmpty');
  var wsLayerOverlayEl = document.getElementById('wsLayerOverlay');
  var wsToastEl = document.getElementById('wsToast');
  var btnWsMultiLayer = document.getElementById('btnWsMultiLayer');
  var btnWsClearLayers = document.getElementById('btnWsClearLayers');
  var btnWsRefresh = document.getElementById('btnWsRefresh');
  var btnWsMultiPhoto = document.getElementById('btnWsMultiPhoto');
  var wsFilterBarEl = document.getElementById('wsFilterBar');
  var wsToolsRowEl = document.getElementById('wsToolsRow');
  var btnWsSmartObj = document.getElementById('btnWsSmartObj');
  var btnWsSelectUnused = document.getElementById('btnWsSelectUnused');
  var btnWsClearPhotos = document.getElementById('btnWsClearPhotos');
  var btnWsUsedToFolder = document.getElementById('btnWsUsedToFolder');
  var btnWsSelToNotUsed = document.getElementById('btnWsSelToNotUsed');
  var wsTplFilterBarEl = document.getElementById('wsTplFilterBar');
  var wsTplMatchHintEl = document.getElementById('wsTplMatchHint');
  var wsBatchBarEl = document.getElementById('wsBatchBar');
  var btnWsBatchClip = document.getElementById('btnWsBatchClip');
  var btnWsMarkUsed = document.getElementById('btnWsMarkUsed');
  var btnWsMarkUnused = document.getElementById('btnWsMarkUnused');
  var wsGridContentEl = document.getElementById('wsGridContent');
  var wsDragGhostEl = document.getElementById('wsDragGhost');
  var wsDragGhostImgEl = document.getElementById('wsDragGhostImg');

  function showWsToast(text) {
    wsToastEl.textContent = text;
    wsToastEl.classList.add('show');
    if (wsToastTimer) clearTimeout(wsToastTimer);
    wsToastTimer = setTimeout(function() { wsToastEl.classList.remove('show'); }, 2200);
  }

  function sendWsAction(payload) {
    var packet = Object.assign({ t: 'ws_action' }, payload);
    sendPacket(packet);
  }

  function updateWsPreview(url) {
    if (!url) return;
    wsState.previewUrl = url;
    wsSheetImgEl.onload = function() {
      wsSheetImgEl.style.display = 'block';
      wsSheetEmptyEl.style.display = 'none';
    };
    wsSheetImgEl.src = url;
  }

  function fitWsSheetBox() {
    var rect = wsStageWrapEl.getBoundingClientRect();
    var availW = Math.max(80, rect.width - 14);
    var availH = Math.max(60, rect.height - 14);
    var sw = Math.max(1, wsState.sheet.workWidth || 36);
    var sh = Math.max(1, wsState.sheet.workHeight || 12);
    var aspect = sw / sh;
    var w = availW;
    var h = w / aspect;
    if (h > availH) {
      h = availH;
      w = h * aspect;
    }
    wsSheetEl.style.width = Math.round(w) + 'px';
    wsSheetEl.style.height = Math.round(h) + 'px';
  }

  window.addEventListener('resize', function() {
    if (document.getElementById('panel-workspace').classList.contains('active')) {
      fitWsSheetBox();
    }
  });

  function getSelectedPhotoOrientCounts() {
    var map = {};
    for (var i = 0; i < wsState.images.length; i++) map[wsState.images[i].id] = wsState.images[i];
    var p = 0;
    var l = 0;
    for (var j = 0; j < wsState.selectedPhotoOrder.length; j++) {
      var im = map[wsState.selectedPhotoOrder[j]];
      if (!im) continue;
      if (im.orientation === 'portrait') p++;
      else l++;
    }
    return { total: p + l, portrait: p, landscape: l };
  }

  function getActiveBoxCounts() {
    if (wsState.sheet && wsState.sheet.boxCounts) {
      return wsState.sheet.boxCounts;
    }
    var layers = (wsState.sheet && wsState.sheet.layers) || [];
    var p = 0;
    var l = 0;
    for (var i = 0; i < layers.length; i++) {
      var ly = layers[i];
      if (!ly.isClipBox && !ly.isShapeLayer) continue;
      var aspect = (ly.h * (wsState.sheet.workHeight || 12)) / Math.max(0.01, ly.w * (wsState.sheet.workWidth || 36));
      if (aspect > 1.04) p++;
      else l++;
    }
    return { total: p + l, portrait: p, landscape: l };
  }

  function renderWsSubTabCounts() {
    var imgCount = wsState.images.length;
    var layCount = wsState.layouts.length;
    var psdCount = wsState.psds.length;
    var redC = 0, yellowC = 0, landC = 0, freeC = 0, usedC = 0;
    for (var i = 0; i < imgCount; i++) {
      var im = wsState.images[i];
      if (im.isUsed) usedC++; else freeC++;
      if (im.border === 'red') redC++;
      else if (im.border === 'yellow' || im.orientation === 'portrait') yellowC++;
      else landC++;
    }
    var selC = getSelectedPhotoOrientCounts();
    var boxC = getActiveBoxCounts();

    wsBoxBadgeEl.textContent = 'Sheet Boxes: ' + boxC.total + ' (' + boxC.portrait + 'P · ' + boxC.landscape + 'L)';
    btnWsFillSheet.disabled = boxC.total === 0;

    var stabs = document.querySelectorAll('.ws-subtab[data-wstab]');
    for (var s = 0; s < stabs.length; s++) {
      var tab = stabs[s].getAttribute('data-wstab');
      stabs[s].classList.toggle('active', tab === wsState.activeSubTab);
      if (tab === 'images') stabs[s].textContent = 'Images (' + imgCount + ')';
      if (tab === 'layouts') stabs[s].textContent = 'Layouts (' + layCount + ')';
      if (tab === 'psds') stabs[s].textContent = 'PSDs (' + psdCount + ')';
    }
    var fbtns = document.querySelectorAll('.ws-fbtn[data-wsfilter]');
    for (var f = 0; f < fbtns.length; f++) {
      var fv = fbtns[f].getAttribute('data-wsfilter');
      fbtns[f].classList.toggle('active', fv === wsState.filter);
      if (fv === 'all') fbtns[f].textContent = 'All (' + imgCount + ')';
      if (fv === 'red') fbtns[f].textContent = 'Red (' + redC + ')';
      if (fv === 'yellow') fbtns[f].textContent = 'Yellow (' + yellowC + ')';
      if (fv === 'landscape') fbtns[f].textContent = 'Landscape (' + landC + ')';
      if (fv === 'free') fbtns[f].textContent = 'Free (' + freeC + ')';
    }
    var tfbtns = document.querySelectorAll('.ws-fbtn[data-wstplfilter]');
    for (var tf = 0; tf < tfbtns.length; tf++) {
      var tv = tfbtns[tf].getAttribute('data-wstplfilter');
      tfbtns[tf].classList.toggle('active', tv === wsState.tplFilterMode);
    }
    wsTplMatchHintEl.textContent = 'Sel: ' + selC.portrait + 'P · ' + selC.landscape + 'L';
    btnWsMultiPhoto.style.display = wsState.activeSubTab === 'images' ? 'inline-flex' : 'none';
    wsFilterBarEl.style.display = wsState.activeSubTab === 'images' ? 'flex' : 'none';
    wsToolsRowEl.style.display = wsState.activeSubTab === 'images' ? 'flex' : 'none';
    wsTplFilterBarEl.style.display = (wsState.activeSubTab === 'layouts' || wsState.activeSubTab === 'psds') ? 'flex' : 'none';
    btnWsSmartObj.classList.toggle('active', !!wsState.smartObject);
    btnWsSmartObj.textContent = wsState.smartObject ? 'Smart Obj: ON' : 'Smart Obj: OFF';
    btnWsUsedToFolder.disabled = usedC === 0;
    btnWsSelectUnused.disabled = freeC === 0;
  }

  function renderWsBatchBar() {
    var np = wsState.selectedPhotoOrder.length;
    var nl = wsState.selectedLayerOrder.length;
    var show = wsState.activeSubTab === 'images' && np > 0;
    wsBatchBarEl.classList.toggle('show', show);
    btnWsMultiLayer.classList.toggle('active', wsState.multiLayerMode);
    btnWsClearLayers.style.display = nl > 0 ? 'inline-flex' : 'none';
    btnWsDeleteLayer.disabled = nl === 0;
    btnWsMultiPhoto.classList.toggle('active', wsState.multiPhotoMode);
    btnWsBatchClip.textContent = nl > 0 ? ('Clip ' + np + ' → ' + nl) : ('Clip Selected (' + np + ')');
    btnWsBatchClip.disabled = np === 0;
    btnWsMarkUsed.disabled = np === 0;
    btnWsMarkUnused.disabled = np === 0;
    btnWsClearPhotos.disabled = np === 0;
    btnWsSelToNotUsed.disabled = np === 0;
  }

  function renderWsSheet() {
    wsSheetTitleEl.textContent = wsState.sheet.title || 'Sheet';
    var boxC = getActiveBoxCounts();
    wsBoxBadgeEl.textContent = 'Sheet Boxes: ' + boxC.total + ' (' + boxC.portrait + 'P · ' + boxC.landscape + 'L)';
    btnWsFillSheet.disabled = boxC.total === 0;
    fitWsSheetBox();
    var layers = wsState.sheet.layers || [];
    wsSheetEmptyEl.style.display = (wsState.previewUrl || layers.length > 0) ? 'none' : 'flex';
    wsLayerOverlayEl.innerHTML = '';

    var orderMap = {};
    for (var o = 0; o < wsState.selectedLayerOrder.length; o++) {
      orderMap[wsState.selectedLayerOrder[o]] = o + 1;
    }

    for (var i = 0; i < layers.length; i++) {
      var l = layers[i];
      var hit = document.createElement('div');
      var ord = orderMap[l.id] || 0;
      var cls = 'ws-layer-hit';
      if (l.isClipBox) cls += ' clip-box';
      if (l.hasPhoto) cls += ' filled';
      if (ord > 0) cls += ' selected';
      hit.className = cls;
      hit.setAttribute('data-layer-id', l.id);
      hit.style.left = (l.x * 100) + '%';
      hit.style.top = (l.y * 100) + '%';
      hit.style.width = Math.max(2, l.w * 100) + '%';
      hit.style.height = Math.max(2, l.h * 100) + '%';
      if (l.rotation) hit.style.transform = 'rotate(' + l.rotation + 'deg)';
      hit.style.zIndex = ord > 0 ? String(10 + ord) : String(2 + Math.min(i, 6));

      if (ord > 0) {
        var bd = document.createElement('span');
        bd.className = 'ws-order-badge';
        bd.textContent = String(ord);
        hit.appendChild(bd);
      }
      if (l.isClipBox || ord > 0) {
        var lb = document.createElement('span');
        lb.className = 'ws-layer-label';
        lb.textContent = l.name;
        hit.appendChild(lb);
      }

      (function(layerObj) {
        hit.addEventListener('click', function(ev) {
          ev.stopPropagation();
          if (wsState.multiLayerMode) {
            var idx = wsState.selectedLayerOrder.indexOf(layerObj.id);
            if (idx >= 0) wsState.selectedLayerOrder.splice(idx, 1);
            else wsState.selectedLayerOrder.push(layerObj.id);
            sendWsAction({ action: 'select_layer', layerIds: wsState.selectedLayerOrder.slice() });
            showWsToast(wsState.selectedLayerOrder.length + ' layer(s) selected');
          } else {
            wsState.selectedLayerOrder = [layerObj.id];
            sendWsAction({ action: 'select_layer', layerId: layerObj.id, mode: 'single' });
            showWsToast('Selected: ' + layerObj.name);
          }
          renderWsSheet();
          renderWsBatchBar();
          haptic(10);
        });
      })(l);

      wsLayerOverlayEl.appendChild(hit);
    }
    renderWsBatchBar();
  }

  // Touch Hold-to-Drag Engine (Image -> Sheet Box, Layout -> Sheet, PSD -> Convert Confirm!)
  var wsDrag = null;
  var wsLastPhotoTap = { id: '', time: 0 };
  window.addEventListener('touchmove', function(ev) {
    if (wsDrag && ev.cancelable) ev.preventDefault();
  }, { passive: false });

  function clearWsDropHighlights() {
    wsStageWrapEl.classList.remove('drop-sheet');
    var prev = wsLayerOverlayEl.querySelectorAll('.drop-hover');
    for (var i = 0; i < prev.length; i++) prev[i].classList.remove('drop-hover');
  }

  function findDropTargetAt(clientX, clientY) {
    wsDragGhostEl.style.display = 'none';
    var el = document.elementFromPoint(clientX, clientY);
    wsDragGhostEl.style.display = 'block';
    if (!el) return { overSheet: false, layerId: null };
    var hitEl = el.closest ? el.closest('.ws-layer-hit') : null;
    if (hitEl && wsLayerOverlayEl.contains(hitEl)) {
      return { overSheet: true, layerId: hitEl.getAttribute('data-layer-id'), hitEl: hitEl };
    }
    if (wsStageWrapEl.contains(el)) {
      return { overSheet: true, layerId: null, hitEl: null };
    }
    return { overSheet: false, layerId: null, hitEl: null };
  }

  function bindTouchDrag(card, itemType, itemObj, onShortTap) {
    var holdTimer = null;
    var startX = 0, startY = 0, activeDrag = false, movedTooFar = false;

    function cleanup() {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    }

    function onMove(ev) {
      var dx = ev.clientX - startX;
      var dy = ev.clientY - startY;
      if (!activeDrag) {
        if (Math.hypot(dx, dy) > 10) {
          movedTooFar = true;
          if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        }
        return;
      }
      ev.preventDefault();
      wsDragGhostEl.style.left = ev.clientX + 'px';
      wsDragGhostEl.style.top = ev.clientY + 'px';
      clearWsDropHighlights();
      var tgt = findDropTargetAt(ev.clientX, ev.clientY);
      if (tgt.overSheet) {
        if (itemType === 'image' && tgt.hitEl) {
          tgt.hitEl.classList.add('drop-hover');
        } else {
          wsStageWrapEl.classList.add('drop-sheet');
        }
      }
    }

    function onUp(ev) {
      var wasDrag = activeDrag;
      var wasMove = movedTooFar;
      cleanup();
      if (wasDrag) {
        clearWsDropHighlights();
        var tgt = findDropTargetAt(ev.clientX, ev.clientY);
        wsDragGhostEl.style.display = 'none';
        wsDrag = null;
        if (tgt.overSheet) {
          if (itemType === 'image') {
            var targetId = tgt.layerId;
            if (!targetId && wsState.selectedLayerOrder.length > 0) {
              targetId = wsState.selectedLayerOrder[0];
            }
            if (targetId) {
              sendWsAction({ action: 'clip_photo_to_layer', photoId: itemObj.id, layerId: targetId });
              itemObj.isUsed = true;
              renderWsDock();
              showWsToast('Clipped ' + itemObj.name);
              haptic(22);
            } else {
              sendWsAction({ action: 'dblclick_photo', photoId: itemObj.id });
              itemObj.isUsed = true;
              renderWsDock();
              showWsToast('Placed ' + itemObj.name);
              haptic(18);
            }
          } else if (itemType === 'layout') {
            sendWsAction({ action: 'apply_layout', layoutId: itemObj.id });
            showWsToast('Applied layout: ' + itemObj.name);
            haptic(22);
          } else if (itemType === 'psd') {
            sendWsAction({ action: 'drop_psd_on_sheet', psdId: itemObj.id });
            showWsToast('Confirm "Convert PSD to layers?" on PC');
            haptic(24);
          }
        }
        return;
      }
      if (!wasMove && onShortTap) {
        onShortTap();
      }
    }

    function onCancel() {
      cleanup();
      if (activeDrag) {
        activeDrag = false;
        clearWsDropHighlights();
        wsDragGhostEl.style.display = 'none';
        wsDrag = null;
      }
    }

    card.addEventListener('pointerdown', function(ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      startX = ev.clientX;
      startY = ev.clientY;
      activeDrag = false;
      movedTooFar = false;
      holdTimer = setTimeout(function() {
        if (movedTooFar) return;
        activeDrag = true;
        wsDrag = { type: itemType, item: itemObj };
        wsDragGhostImgEl.src = itemObj.thumbUrl || '';
        wsDragGhostEl.style.left = startX + 'px';
        wsDragGhostEl.style.top = startY + 'px';
        wsDragGhostEl.style.display = 'block';
        haptic(20);
        showWsToast(itemType === 'image' ? 'Drop onto a sheet box!' : 'Drop onto active sheet!');
      }, 210);
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    });
  }

  function renderWsDock() {
    renderWsSubTabCounts();
    renderWsBatchBar();
    wsGridContentEl.innerHTML = '';

    if (wsState.activeSubTab === 'images') {
      var list = wsState.images.filter(function(im) {
        if (wsState.filter === 'red') return im.border === 'red';
        if (wsState.filter === 'yellow') return im.border === 'yellow' || (im.border !== 'red' && im.orientation === 'portrait');
        if (wsState.filter === 'landscape') return im.border !== 'red' && im.border !== 'yellow' && im.orientation !== 'portrait';
        if (wsState.filter === 'free') return !im.isUsed;
        return true;
      });
      if (list.length === 0) {
        wsGridContentEl.innerHTML = '<div class="ws-empty">' + (wsState.images.length === 0 ? 'No photos loaded on PC Studio yet.' : 'No photos match this filter.') + '</div>';
        return;
      }
      var selOrderMap = {};
      for (var s = 0; s < wsState.selectedPhotoOrder.length; s++) {
        selOrderMap[wsState.selectedPhotoOrder[s]] = s + 1;
      }
      var grid = document.createElement('div');
      grid.className = 'ws-img-grid';
      var renderCount = Math.min(list.length, wsState.pageLimit || WS_PAGE_SIZE);
      for (var i = 0; i < renderCount; i++) {
        (function(im) {
          var card = document.createElement('div');
          var ord = selOrderMap[im.id] || 0;
          var cls = 'ws-photo-card';
          if (im.border === 'yellow') cls += ' border-yellow';
          else if (im.border === 'red') cls += ' border-red';
          if (im.isUsed) cls += ' used';
          if (ord > 0) cls += ' selected';
          card.className = cls;

          var img = document.createElement('img');
          img.className = 'ws-photo-thumb';
          img.loading = 'lazy';
          img.decoding = 'async';
          img.src = im.thumbUrl;
          img.alt = im.name;
          card.appendChild(img);

          if (ord > 0) {
            var sn = document.createElement('span');
            sn.className = 'ws-sel-num';
            sn.textContent = String(ord);
            card.appendChild(sn);
          }
          if (im.isUsed) {
            var ut = document.createElement('span');
            ut.className = 'ws-used-tag';
            ut.textContent = 'USED';
            card.appendChild(ut);
          }
          var nm = document.createElement('div');
          nm.className = 'ws-photo-name';
          nm.textContent = im.name;
          card.appendChild(nm);

          bindTouchDrag(card, 'image', im, function() {
            var now = Date.now();
            if (wsLastPhotoTap.id === im.id && now - wsLastPhotoTap.time < 340) {
              // Double-tap -> immediate clip + auto-advance to next empty box!
              wsLastPhotoTap = { id: '', time: 0 };
              sendWsAction({ action: 'dblclick_photo', photoId: im.id });
              im.isUsed = true;
              showWsToast('Clipped ' + im.name + ' (Used)');
              haptic(18);
              renderWsDock();
              return;
            }
            wsLastPhotoTap = { id: im.id, time: now };
            if (wsState.multiPhotoMode) {
              var idx = wsState.selectedPhotoOrder.indexOf(im.id);
              if (idx >= 0) wsState.selectedPhotoOrder.splice(idx, 1);
              else wsState.selectedPhotoOrder.push(im.id);
              renderWsDock();
              haptic(8);
            } else {
              wsState.selectedPhotoOrder = [im.id];
              renderWsDock();
              haptic(6);
            }
          });

          grid.appendChild(card);
        })(list[i]);
      }
      wsGridContentEl.appendChild(grid);
      if (list.length > renderCount) {
        var remaining = list.length - renderCount;
        var moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'ws-load-more';
        moreBtn.textContent = 'Load More (' + remaining + ' remaining)';
        moreBtn.addEventListener('click', function() {
          wsState.pageLimit = (wsState.pageLimit || WS_PAGE_SIZE) + WS_PAGE_SIZE;
          renderWsDock();
        });
        wsGridContentEl.appendChild(moreBtn);
      }
      return;
    }

    if (wsState.activeSubTab === 'layouts') {
      var lBar = document.createElement('div');
      lBar.className = 'ws-layout-toolbar';
      var lSearch = document.createElement('input');
      lSearch.type = 'search';
      lSearch.className = 'ws-layout-search';
      lSearch.placeholder = 'Filter layouts…';
      lSearch.value = wsState.layoutQuery || '';
      lSearch.addEventListener('input', function() {
        wsState.layoutQuery = lSearch.value;
        var pos = lSearch.selectionStart || lSearch.value.length;
        if (window.__wsLayoutSearchTimer) clearTimeout(window.__wsLayoutSearchTimer);
        window.__wsLayoutSearchTimer = setTimeout(function() {
          renderWsDock();
          var nextInput = wsGridContentEl.querySelector('.ws-layout-search');
          if (nextInput) {
            nextInput.focus();
            try { nextInput.setSelectionRange(pos, pos); } catch(e) {}
          }
        }, 120);
      });
      lBar.appendChild(lSearch);

      var bAll = document.createElement('button');
      bAll.type = 'button';
      bAll.className = 'ws-autoclip-btn' + (wsState.tplFilterMode === 'all' ? ' active' : '');
      bAll.textContent = 'All';
      bAll.addEventListener('click', function() { wsState.tplFilterMode = 'all'; renderWsDock(); });
      lBar.appendChild(bAll);

      var bMatch = document.createElement('button');
      bMatch.type = 'button';
      bMatch.className = 'ws-autoclip-btn' + (wsState.tplFilterMode === 'match' ? ' active' : '');
      bMatch.textContent = 'Match';
      bMatch.addEventListener('click', function() { wsState.tplFilterMode = 'match'; renderWsDock(); });
      lBar.appendChild(bMatch);

      var bAutoClip = document.createElement('button');
      bAutoClip.type = 'button';
      bAutoClip.className = 'ws-autoclip-btn' + (wsState.autoClip !== false ? ' active' : '');
      bAutoClip.textContent = wsState.autoClip !== false ? 'Auto Clip: ON' : 'Auto Clip: OFF';
      bAutoClip.addEventListener('click', function() {
        wsState.autoClip = !(wsState.autoClip !== false);
        sendWsAction({ action: 'toggle_auto_clip', value: wsState.autoClip });
        showWsToast('Auto Clip ' + (wsState.autoClip ? 'ON' : 'OFF'));
        haptic(10);
        renderWsDock();
      });
      lBar.appendChild(bAutoClip);
      wsGridContentEl.appendChild(lBar);

      if (wsState.layouts.length === 0) {
        var empL = document.createElement('div');
        empL.className = 'ws-empty';
        empL.textContent = 'No Layouts loaded on PC Studio yet.';
        wsGridContentEl.appendChild(empL);
        return;
      }
      var selCL = getSelectedPhotoOrientCounts();
      var shownLayouts = wsState.layouts;
      if (wsState.tplFilterMode === 'match') {
        if (selCL.total > 0) {
          shownLayouts = shownLayouts.filter(function(lo) {
            return (lo.portraitCount || 0) === selCL.portrait && (lo.landscapeCount || 0) === selCL.landscape;
          });
        }
      }
      var q = String(wsState.layoutQuery || '').trim().toLowerCase();
      if (q) {
        shownLayouts = shownLayouts.filter(function(lo) {
          return String(lo.name || '').toLowerCase().indexOf(q) >= 0 ||
            ((lo.portraitCount || 0) + 'p ' + (lo.landscapeCount || 0) + 'l').indexOf(q) >= 0;
        });
      }
      if (shownLayouts.length === 0) {
        var noM = document.createElement('div');
        noM.className = 'ws-empty';
        noM.innerHTML = 'No matching layouts<br/><button type="button" id="btnWsShowAllLay" class="ws-act-btn" style="margin-top:8px;">Show All (' + wsState.layouts.length + ')</button>';
        wsGridContentEl.appendChild(noM);
        var bAL2 = document.getElementById('btnWsShowAllLay');
        if (bAL2) bAL2.addEventListener('click', function() { wsState.tplFilterMode = 'all'; wsState.layoutQuery = ''; renderWsDock(); });
        return;
      }
      var lGrid = document.createElement('div');
      lGrid.className = 'ws-tpl-grid';
      for (var li = 0; li < shownLayouts.length; li++) {
        (function(lo) {
          var card = document.createElement('div');
          card.className = 'ws-tpl-card';
          var loImg = document.createElement('img');
          loImg.className = 'ws-tpl-thumb';
          loImg.loading = 'lazy';
          loImg.decoding = 'async';
          loImg.alt = lo.name || '';
          loImg.src = lo.thumbUrl;
          loImg.addEventListener('error', function() {
            if (!loImg.dataset.retried) {
              loImg.dataset.retried = '1';
              setTimeout(function() {
                loImg.src = lo.thumbUrl + (lo.thumbUrl.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now();
              }, 700);
            }
          });
          card.appendChild(loImg);
          var loMeta = document.createElement('div');
          loMeta.className = 'ws-tpl-meta';
          loMeta.innerHTML = '<span class="ws-tpl-name">' + escapeHtml(lo.name) + '</span>' +
            '<span class="ws-tpl-slots">' + (lo.portraitCount || 0) + 'P·' + (lo.landscapeCount || 0) + 'L</span>';
          card.appendChild(loMeta);
          var acts = document.createElement('div');
          acts.className = 'ws-tpl-actions';
          var leftBtn = document.createElement('button');
          leftBtn.type = 'button';
          leftBtn.className = 'ws-tpl-side-btn';
          leftBtn.textContent = '◄ Left';
          leftBtn.addEventListener('click', function(ev) {
            ev.stopPropagation();
            sendWsAction({ action: 'apply_layout', layoutId: lo.id, side: 'left', autoClip: wsState.autoClip !== false });
            showWsToast('Left: ' + lo.name);
            haptic(14);
          });
          var rightBtn = document.createElement('button');
          rightBtn.type = 'button';
          rightBtn.className = 'ws-tpl-side-btn';
          rightBtn.textContent = 'Right ►';
          rightBtn.addEventListener('click', function(ev) {
            ev.stopPropagation();
            sendWsAction({ action: 'apply_layout', layoutId: lo.id, side: 'right', autoClip: wsState.autoClip !== false });
            showWsToast('Right: ' + lo.name);
            haptic(14);
          });
          acts.appendChild(leftBtn);
          acts.appendChild(rightBtn);
          card.appendChild(acts);
          bindTouchDrag(card, 'layout', lo, function() {
            sendWsAction({ action: 'apply_layout', layoutId: lo.id, side: builderSide || 'left', autoClip: wsState.autoClip !== false });
            showWsToast('Applied layout: ' + lo.name);
            haptic(14);
          });
          lGrid.appendChild(card);
        })(shownLayouts[li]);
      }
      wsGridContentEl.appendChild(lGrid);
      return;
    }

    if (wsState.activeSubTab === 'psds') {
      if (wsState.psds.length === 0) {
        wsGridContentEl.innerHTML = '<div class="ws-empty">No PSD Templates loaded on PC Studio yet.</div>';
        return;
      }
      var selCP = getSelectedPhotoOrientCounts();
      var shownPsds = wsState.psds;
      if (wsState.tplFilterMode === 'match') {
        if (selCP.total === 0) {
          wsGridContentEl.innerHTML = '<div class="ws-empty">Select images to filter matching PSDs<br/><button type="button" id="btnWsShowAllPsd" class="ws-act-btn" style="margin-top:8px;">Show All (' + wsState.psds.length + ')</button></div>';
          var bAP = document.getElementById('btnWsShowAllPsd');
          if (bAP) bAP.addEventListener('click', function() { wsState.tplFilterMode = 'all'; renderWsDock(); });
          return;
        }
        shownPsds = wsState.psds.filter(function(ps) {
          return (ps.portraitCount || 0) === selCP.portrait && (ps.landscapeCount || 0) === selCP.landscape;
        });
        if (shownPsds.length === 0) {
          wsGridContentEl.innerHTML = '<div class="ws-empty">No PSD matches ' + selCP.portrait + 'P · ' + selCP.landscape + 'L<br/><button type="button" id="btnWsShowAllPsd" class="ws-act-btn" style="margin-top:8px;">Show All (' + wsState.psds.length + ')</button></div>';
          var bAP2 = document.getElementById('btnWsShowAllPsd');
          if (bAP2) bAP2.addEventListener('click', function() { wsState.tplFilterMode = 'all'; renderWsDock(); });
          return;
        }
      }
      var pGrid = document.createElement('div');
      pGrid.className = 'ws-tpl-grid';
      for (var pi = 0; pi < shownPsds.length; pi++) {
        (function(ps) {
          var card = document.createElement('div');
          card.className = 'ws-tpl-card';
          var psImg = document.createElement('img');
          psImg.className = 'ws-tpl-thumb ws-psd-thumb';
          psImg.loading = 'lazy';
          psImg.decoding = 'async';
          psImg.alt = ps.name || '';
          psImg.src = ps.thumbUrl;
          psImg.addEventListener('error', function() {
            if (!psImg.dataset.retried) {
              psImg.dataset.retried = '1';
              setTimeout(function() {
                psImg.src = ps.thumbUrl + (ps.thumbUrl.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now();
              }, 700);
            }
          });
          card.appendChild(psImg);
          var psMeta = document.createElement('div');
          psMeta.className = 'ws-tpl-meta';
          psMeta.innerHTML = '<span class="ws-tpl-name">' + escapeHtml(ps.name) + '</span>' +
            '<span class="ws-tpl-slots">' + (ps.portraitCount || 0) + 'P·' + (ps.landscapeCount || 0) + 'L</span>';
          card.appendChild(psMeta);
          bindTouchDrag(card, 'psd', ps, function() {
            sendWsAction({ action: 'open_psd', psdId: ps.id });
            showWsToast('Opening Untitled from ' + ps.name);
            haptic(16);
          });
          pGrid.appendChild(card);
        })(shownPsds[pi]);
      }
      wsGridContentEl.appendChild(pGrid);
    }
  }

  function fetchWsItems(forceRender) {
    fetch('/api/controller/items').then(function(r) { return r.json(); }).then(function(data) {
      if (!data || !data.ok) return;
      wsItemsLoaded = true;
      wsState.sheet = data.sheet || wsState.sheet;
      wsState.images = Array.isArray(data.images) ? data.images : [];
      wsState.layouts = Array.isArray(data.layouts) ? data.layouts : [];
      wsState.psds = Array.isArray(data.psds) ? data.psds : [];
      wsState.listVersion = data.listVersion || 0;
      if (data.previewUrl) updateWsPreview(data.previewUrl);

      if (typeof data.smartObject === 'boolean') {
        wsState.smartObject = data.smartObject;
      }
      if (typeof data.autoClip === 'boolean') {
        wsState.autoClip = data.autoClip;
      }
      if (data.bgHistory && typeof data.bgHistory === 'object') {
        wsState.bgHistory = data.bgHistory;
        if (document.getElementById('panel-studio').classList.contains('active')) {
          renderStudioList();
        }
      }
      if (Array.isArray(data.selectedLayerIds)) {
        wsState.selectedLayerOrder = data.selectedLayerIds.slice();
      }
      // Keep local photo selection order valid against current image list & sync from PC if provided
      var validSet = {};
      for (var i = 0; i < wsState.images.length; i++) validSet[wsState.images[i].id] = true;
      if (Array.isArray(data.selectedPhotoIds) && data.selectedPhotoIds.length > 0) {
        wsState.selectedPhotoOrder = data.selectedPhotoIds.filter(function(id) { return validSet[id]; });
      } else {
        wsState.selectedPhotoOrder = wsState.selectedPhotoOrder.filter(function(id) { return validSet[id]; });
      }

      if (forceRender || document.getElementById('panel-workspace').classList.contains('active')) {
        renderWsSheet();
        renderWsDock();
      }
      if (!wsState.previewUrl) {
        fetch('/api/controller/state').then(function(rs) { return rs.json(); }).then(function(st) {
          if (!st || !st.ok) return;
          if (st.previewUrl) updateWsPreview(st.previewUrl);
          if (st.bgHistory && typeof st.bgHistory === 'object') {
            wsState.bgHistory = st.bgHistory;
            if (document.getElementById('panel-studio').classList.contains('active')) {
              renderStudioList();
            }
          }
          if (st.sheet && (!wsState.sheet || !wsState.sheet.layers || wsState.sheet.layers.length === 0)) {
            wsState.sheet = st.sheet;
            renderWsSheet();
          }
        }).catch(function(){});
      }
    }).catch(function(){});
  }

  // Offline HTTP auto-refresh safety net for mobile Chrome (keeps Canvas tab & BG history live without WS)
  setInterval(function() {
    var wsPanelActive = document.getElementById('panel-workspace').classList.contains('active');
    var studioPanelActive = document.getElementById('panel-studio').classList.contains('active');
    if (wsPanelActive && !wsOpen) {
      fetchWsItems(true);
    } else if (studioPanelActive && !wsOpen) {
      fetch('/api/controller/state').then(function(r) { return r.json(); }).then(function(st) {
        if (st && st.ok && st.bgHistory) {
          wsState.bgHistory = st.bgHistory;
          renderStudioList();
        }
      }).catch(function(){});
    }
  }, 2400);

  function handleWsItemsSync(msg) {
    if (msg.sheet) wsState.sheet = msg.sheet;
    if (typeof msg.smartObject === 'boolean') {
      wsState.smartObject = msg.smartObject;
    }
    if (typeof msg.autoClip === 'boolean') {
      wsState.autoClip = msg.autoClip;
    }
    if (msg.bgHistory && typeof msg.bgHistory === 'object') {
      wsState.bgHistory = msg.bgHistory;
      if (document.getElementById('panel-studio').classList.contains('active')) {
        renderStudioList();
      }
    }
    if (Array.isArray(msg.selectedLayerIds)) {
      wsState.selectedLayerOrder = msg.selectedLayerIds.slice();
    }
    if (msg.previewUrl) updateWsPreview(msg.previewUrl);
    if (msg.listDirty || msg.listVersion !== wsState.listVersion) {
      if (document.getElementById('panel-workspace').classList.contains('active') || wsItemsLoaded) {
        fetchWsItems(false);
      }
      return;
    }
    if (document.getElementById('panel-workspace').classList.contains('active')) {
      renderWsSheet();
      renderWsSubTabCounts();
      renderWsBatchBar();
    }
  }

  // Workspace UI controls
  btnWsMultiLayer.addEventListener('click', function() {
    wsState.multiLayerMode = !wsState.multiLayerMode;
    renderWsBatchBar();
    showWsToast(wsState.multiLayerMode ? 'Multi-Select layers ON (1, 2, 3...)' : 'Single layer select');
    haptic(10);
  });
  btnWsClearLayers.addEventListener('click', function() {
    wsState.selectedLayerOrder = [];
    sendWsAction({ action: 'select_layer', layerIds: [] });
    renderWsSheet();
    renderWsBatchBar();
    haptic(8);
  });
  btnWsRefresh.addEventListener('click', function() {
    sendWsAction({ action: 'refresh_workspace' });
    setTimeout(function() { fetchWsItems(true); }, 180);
    showWsToast('Syncing from PC...');
    haptic(10);
  });
  btnWsMultiPhoto.addEventListener('click', function() {
    wsState.multiPhotoMode = !wsState.multiPhotoMode;
    if (!wsState.multiPhotoMode && wsState.selectedPhotoOrder.length > 1) {
      wsState.selectedPhotoOrder = wsState.selectedPhotoOrder.slice(-1);
    }
    renderWsDock();
    showWsToast(wsState.multiPhotoMode ? 'Pick N images in order (1, 2, 3...)' : 'Single photo pick');
    haptic(10);
  });
  btnWsDeleteLayer.addEventListener('click', function() {
    var lIds = wsState.selectedLayerOrder.slice();
    if (lIds.length === 0) {
      showWsToast('Select a layer on the canvas first');
      return;
    }
    sendWsAction({ action: 'delete_selected', layerIds: lIds });
    showWsToast('Deleting selected layer' + (lIds.length > 1 ? 's' : '') + '...');
    haptic(18);
  });
  btnWsSmartObj.addEventListener('click', function() {
    wsState.smartObject = !wsState.smartObject;
    sendWsAction({ action: 'toggle_smart_object', enabled: wsState.smartObject });
    renderWsSubTabCounts();
    showWsToast('Smart Object clipping ' + (wsState.smartObject ? 'ON' : 'OFF'));
    haptic(10);
  });
  btnWsSelectUnused.addEventListener('click', function() {
    var unused = [];
    for (var i = 0; i < wsState.images.length; i++) {
      if (!wsState.images[i].isUsed) unused.push(wsState.images[i].id);
    }
    wsState.selectedPhotoOrder = unused;
    sendWsAction({ action: 'select_all_unused' });
    renderWsDock();
    showWsToast('Selected ' + unused.length + ' unused photo(s)');
    haptic(12);
  });
  btnWsClearPhotos.addEventListener('click', function() {
    wsState.selectedPhotoOrder = [];
    sendWsAction({ action: 'clear_photo_selection' });
    renderWsDock();
    haptic(8);
  });
  btnWsUsedToFolder.addEventListener('click', function() {
    sendWsAction({ action: 'move_used_to_folder' });
    showWsToast('Moving used photos to folder...');
    haptic(16);
  });
  btnWsSelToNotUsed.addEventListener('click', function() {
    var pIds = wsState.selectedPhotoOrder.slice();
    if (pIds.length === 0) {
      showWsToast('Select photos first');
      return;
    }
    sendWsAction({ action: 'move_selected_to_not_used', photoIds: pIds });
    wsState.selectedPhotoOrder = [];
    renderWsDock();
    showWsToast('Moving ' + pIds.length + ' to not used folder...');
    haptic(16);
  });
  btnWsBatchClip.addEventListener('click', function() {
    var pIds = wsState.selectedPhotoOrder.slice();
    var lIds = wsState.selectedLayerOrder.slice();
    if (pIds.length === 0) {
      showWsToast('Select images first to clip');
      return;
    }
    if (lIds.length === 0) {
      sendWsAction({ action: 'fill_sheet', photoIds: pIds });
      showWsToast('Auto-clipping ' + pIds.length + ' selected photo(s)...');
      haptic(20);
      return;
    }
    if (pIds.length !== lIds.length) {
      showWsToast('Select equal images & layers (' + pIds.length + ' vs ' + lIds.length + ')');
      return;
    }
    sendWsAction({ action: 'batch_clip', photoIds: pIds, layerIds: lIds });
    var map = {};
    for (var i = 0; i < pIds.length; i++) map[pIds[i]] = true;
    for (var j = 0; j < wsState.images.length; j++) {
      if (map[wsState.images[j].id]) wsState.images[j].isUsed = true;
    }
    wsState.selectedPhotoOrder = [];
    renderWsDock();
    showWsToast('Clipped ' + pIds.length + ' → ' + lIds.length + ' layers!');
    haptic(24);
  });
  btnWsMarkUsed.addEventListener('click', function() {
    if (wsState.selectedPhotoOrder.length === 0) return;
    var pIds = wsState.selectedPhotoOrder.slice();
    sendWsAction({ action: 'mark_photos_used', photoIds: pIds, used: true });
    var m = {};
    for (var i = 0; i < pIds.length; i++) m[pIds[i]] = true;
    for (var j = 0; j < wsState.images.length; j++) if (m[wsState.images[j].id]) wsState.images[j].isUsed = true;
    wsState.selectedPhotoOrder = [];
    renderWsDock();
    showWsToast('Moved ' + pIds.length + ' to Used');
    haptic(14);
  });
  btnWsMarkUnused.addEventListener('click', function() {
    if (wsState.selectedPhotoOrder.length === 0) return;
    var pIds = wsState.selectedPhotoOrder.slice();
    sendWsAction({ action: 'mark_photos_used', photoIds: pIds, used: false });
    var m = {};
    for (var i = 0; i < pIds.length; i++) m[pIds[i]] = true;
    for (var j = 0; j < wsState.images.length; j++) if (m[wsState.images[j].id]) wsState.images[j].isUsed = false;
    wsState.selectedPhotoOrder = [];
    renderWsDock();
    showWsToast('Moved ' + pIds.length + ' to Not Used');
    haptic(14);
  });

  var wsSubTabBtns = document.querySelectorAll('.ws-subtab[data-wstab]');
  for (var wt = 0; wt < wsSubTabBtns.length; wt++) {
    wsSubTabBtns[wt].addEventListener('click', function() {
      wsState.activeSubTab = this.getAttribute('data-wstab');
      renderWsDock();
      haptic(8);
    });
  }
  var wsFilterBtns = document.querySelectorAll('.ws-fbtn[data-wsfilter]');
  for (var wf = 0; wf < wsFilterBtns.length; wf++) {
    wsFilterBtns[wf].addEventListener('click', function() {
      wsState.filter = this.getAttribute('data-wsfilter');
      wsState.pageLimit = WS_PAGE_SIZE;
      renderWsDock();
      haptic(6);
    });
  }
  var wsTplFilterBtns = document.querySelectorAll('.ws-fbtn[data-wstplfilter]');
  for (var wtf = 0; wtf < wsTplFilterBtns.length; wtf++) {
    wsTplFilterBtns[wtf].addEventListener('click', function() {
      wsState.tplFilterMode = this.getAttribute('data-wstplfilter');
      renderWsDock();
      haptic(6);
    });
  }
  btnWsFillSheet.addEventListener('click', function() {
    var boxC = getActiveBoxCounts();
    var selC = getSelectedPhotoOrientCounts();
    if (boxC.total === 0) {
      showWsToast('No clip boxes on active sheet');
      return;
    }
    if (selC.total !== boxC.total || selC.portrait !== boxC.portrait || selC.landscape !== boxC.landscape) {
      showWsToast('Need ' + boxC.portrait + ' Portrait & ' + boxC.landscape + ' Landscape to Fill');
      haptic(16);
      return;
    }
    var pIds = wsState.selectedPhotoOrder.slice();
    sendWsAction({ action: 'fill_sheet', photoIds: pIds });
    showWsToast('Filling ' + boxC.total + ' boxes (' + boxC.portrait + 'P · ' + boxC.landscape + 'L)...');
    haptic(22);
  });

  renderDpi();
  renderMode();
  renderMods();
  renderStudioList();
  updateHttpsBanner();
  connectWs();
})();
</script>
</body>
</html>`;
}
