var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_http = __toESM(require("node:http"), 1);
var import_node_https = __toESM(require("node:https"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_child_process = require("node:child_process");
var import_node_util = require("node:util");
var import_express = __toESM(require("express"), 1);
var import_ws = require("ws");
var import_qrcode = __toESM(require("qrcode"), 1);
var import_selfsigned = __toESM(require("selfsigned"), 1);
var import_ag_psd = require("ag-psd");

// controllerPage.ts
function getControllerHtml() {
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
  .ws-filters { display: flex; gap: 4px; }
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
    width: 100%; aspect-ratio: 16 / 9; object-fit: cover; display: block;
    background: #111218; pointer-events: none;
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
      <button type="button" id="btnMic" class="mic-btn" title="Voice Commands (App-Only)">\u{1F3A4} Voice</button>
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
        <div id="padFps" class="pad-fps">Connecting \xB7 Sent: 0</div>
        <div class="pad-hint">
          <strong>Zero-Lag Trackpad</strong>
          <span>1-finger drag: Move \xB7 Tap: Left \xB7 Double-tap: DblClick<br/>Double-tap &amp; hold drag: Drag Layer \xB7 2-finger: Right / Scroll</span>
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
        <button type="button" class="dpad-btn" data-dpad="up" title="Up Arrow">\u25B2</button>
        <div></div>
        <button type="button" class="dpad-btn" data-dpad="left" title="Left Arrow">\u25C4</button>
        <button type="button" class="dpad-btn" data-dpad="down" title="Down Arrow">\u25BC</button>
        <button type="button" class="dpad-btn" data-dpad="right" title="Right Arrow">\u25BA</button>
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
      <span>Hold <strong>\u22EE\u22EE</strong> handle to reorder (syncs to PC)</span>
      <span id="studioSyncBadge">Synced</span>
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
      <span id="wsBoxBadge" class="ws-box-badge">Boxes: 0P \xB7 0L</span>
      <button type="button" id="btnWsFillSheet" class="ws-fill-btn" disabled>Fill</button>
      <button type="button" id="btnWsMultiLayer" class="ws-pill-btn">Multi</button>
      <button type="button" id="btnWsClearLayers" class="ws-pill-btn" style="display:none;">Clear</button>
      <button type="button" id="btnWsRefresh" class="ws-pill-btn" title="Refresh Workspace">\u21BB</button>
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
          <button type="button" class="ws-fbtn" data-wsfilter="unused">Not Used</button>
          <button type="button" class="ws-fbtn" data-wsfilter="used">Used</button>
        </div>
        <span id="wsPhotoHint" style="font-size:8.5px;color:#71717a;">Dbl-tap clip \xB7 Hold drag</span>
      </div>

      <div id="wsTplFilterBar" class="ws-filter-bar" style="display:none;">
        <div class="ws-filters">
          <button type="button" class="ws-fbtn active" data-wstplfilter="match">Matched Only</button>
          <button type="button" class="ws-fbtn" data-wstplfilter="all">Show All</button>
        </div>
        <span id="wsTplMatchHint" style="font-size:8.5px;color:#e5a93c;font-weight:700;">Sel: 0P \xB7 0L</span>
      </div>

      <div id="wsBatchBar" class="ws-batch-bar">
        <button type="button" id="btnWsBatchClip" class="ws-act-btn primary">Clip 0 to 0 Layers</button>
        <button type="button" id="btnWsMarkUsed" class="ws-act-btn used">--&gt; Used</button>
        <button type="button" id="btnWsMarkUnused" class="ws-act-btn unused">--&gt; Not Used</button>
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
  var loadedLayouts = [];

  var DEFAULT_STUDIO_LAYOUT = [
    { id:'layout_builder', label:'Layout Builder (1\u20139)', subtitle:'Left / Right boxes \xB7 Stroke \xB7 Rounded', kind:'section', visible:true, actionType:'builder_section', actionValue:'layout_builder', accent:'amber' },
    { id:'loaded_layouts', label:'Loaded Layouts', subtitle:'Quick pick & insert studio layout', kind:'section', visible:true, actionType:'layouts_section', actionValue:'loaded_layouts', accent:'default' },
    { id:'images_clip', label:'Images & Clip', subtitle:'Open Images, Next/Prev, Clip Serial', kind:'section', visible:true, actionType:'images_section', actionValue:'images_clip', accent:'sky' },
    { id:'new_sheet', label:'New Sheet', subtitle:'Auto-create sheet', kind:'action', visible:true, actionType:'voice', actionValue:'new_sheet', accent:'green' },
    { id:'change_bg', label:'Change BG', subtitle:'Random background', kind:'action', visible:true, actionType:'voice', actionValue:'change_bg', accent:'default' },
    { id:'magic_box', label:'Magic Box', subtitle:'RAPID_CLIP_BOX', kind:'action', visible:true, actionType:'voice', actionValue:'magic_box', accent:'amber' },
    { id:'magic_box_v', label:'Magic Box V', subtitle:'RAPID_CLIP_BOX_V', kind:'action', visible:true, actionType:'voice', actionValue:'magic_box_v', accent:'default' },
    { id:'save_psd', label:'Save PSD', subtitle:'Ctrl + S', kind:'action', visible:true, actionType:'combo', actionValue:'ctrl:s', accent:'default' },
    { id:'auto_album', label:'Auto Album', subtitle:'Open Auto Album', kind:'action', visible:true, actionType:'voice', actionValue:'auto_album', accent:'default' },
    { id:'share', label:'Share', subtitle:'120-DPI clipboard JPG', kind:'action', visible:true, actionType:'voice', actionValue:'share', accent:'sky' },
    { id:'undo', label:'Undo', subtitle:'Ctrl + Z', kind:'action', visible:true, actionType:'combo', actionValue:'ctrl:z', accent:'default' },
    { id:'free_transform', label:'Free Transform', subtitle:'Ctrl + T', kind:'action', visible:true, actionType:'combo', actionValue:'ctrl:t', accent:'default' },
    { id:'hold_space_pan', label:'Hold Space Pan', subtitle:'Press & hold to pan', kind:'action', visible:true, actionType:'hold_key', actionValue:'space', accent:'default' }
  ];

  var studioLayout = DEFAULT_STUDIO_LAYOUT.slice();
  try {
    var savedSL = JSON.parse(localStorage.getItem('ra_ctrl_studio_layout') || 'null');
    if (Array.isArray(savedSL) && savedSL.length > 0) studioLayout = savedSL;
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
    padFps.textContent = prefix + ' \xB7 Sent: ' + commandsSent;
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
    if (ws && wsOpen && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(payload));
        return;
      } catch(e) {}
    }
    if (allowHttpFallback === false) return;
    var endpoint = payload && payload.t === 'voice'
      ? '/api/controller/voice'
      : payload && payload.t === 'studio_layout'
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
    if (Array.isArray(msg.loadedLayouts)) {
      loadedLayouts = msg.loadedLayouts;
    }
    if (Array.isArray(msg.studioLayout) && msg.studioLayout.length > 0 && !isReordering) {
      studioLayout = msg.studioLayout;
      try { localStorage.setItem('ra_ctrl_studio_layout', JSON.stringify(studioLayout)); } catch(e) {}
      renderStudioList();
    } else if (Array.isArray(msg.loadedLayouts) && !isReordering) {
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
          var extra = msg.hasNativeBridge ? ' \xB7 Native PC' : ' \xB7 Relay';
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
      setStatus('err', 'Disconnected \u2014 retrying...');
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

  // \u2500\u2500 Voice / Feedback Pill \u2500\u2500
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

  // \u2500\u2500 Draggable & Customizable Studio Tab Renderer + 2-Way Sync \u2500\u2500
  var isReordering = false;
  var dragItemIdx = -1;
  var dragOverIdx = -1;
  var dragPointerId = null;

  function persistAndSyncStudioLayout() {
    try { localStorage.setItem('ra_ctrl_studio_layout', JSON.stringify(studioLayout)); } catch(e) {}
    studioSyncBadge.textContent = 'Syncing...';
    sendPacket({ t: 'studio_layout', items: studioLayout });
    setTimeout(function() { studioSyncBadge.textContent = 'Synced \u2713'; }, 350);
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
      sendPacket({ t: 'voice', action: item.actionValue || item.id, transcript: item.label });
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
    h.textContent = '\u22EE\u22EE';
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
        st.textContent = item.label || 'Layout Builder (1\u20139)';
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
          sb.textContent = side === 'left' ? '\u25C4 Left' : 'Right \u25BA';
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
        wrap.appendChild(body);
      } else if (item.actionType === 'layouts_section') {
        var lh = document.createElement('div');
        lh.className = 'section-head';
        var lt = document.createElement('div');
        lt.className = 'section-title';
        lt.appendChild(createHandle(visIdx));
        var lst = document.createElement('strong');
        lst.textContent = item.label || 'Loaded Layouts';
        lt.appendChild(lst);
        lh.appendChild(lt);
        var lCount = document.createElement('span');
        lCount.className = 'studio-badge';
        lCount.textContent = String(loadedLayouts.length);
        lh.appendChild(lCount);
        wrap.appendChild(lh);

        var lb = document.createElement('div');
        lb.className = 'section-body';
        var row = document.createElement('div');
        row.className = 'loaded-layouts-row';
        if (loadedLayouts.length === 0) {
          var empty = document.createElement('span');
          empty.style.cssText = 'font-size:10px;color:#71717a;padding:4px 2px;';
          empty.textContent = 'Load layouts folder on PC to quick-insert here.';
          row.appendChild(empty);
        } else {
          loadedLayouts.forEach(function(lay) {
            var ch = document.createElement('button');
            ch.type = 'button';
            ch.className = 'layout-chip';
            ch.textContent = lay.name + (lay.count ? ' (' + lay.count + ')' : '');
            ch.addEventListener('click', function() {
              sendPacket({ t: 'voice', action: 'insert_layout', layoutId: lay.id, transcript: lay.name });
              showVoicePill('Insert: ' + lay.name, 'ok', 'LAYOUT');
              haptic(14);
            });
            row.appendChild(ch);
          });
        }
        lb.appendChild(row);
        wrap.appendChild(lb);
      } else if (item.actionType === 'images_section') {
        var ih = document.createElement('div');
        ih.className = 'section-head';
        var itw = document.createElement('div');
        itw.className = 'section-title';
        itw.appendChild(createHandle(visIdx));
        var ist = document.createElement('strong');
        ist.textContent = item.label || 'Images & Clip';
        itw.appendChild(ist);
        ih.appendChild(itw);
        wrap.appendChild(ih);

        var ib = document.createElement('div');
        ib.className = 'section-body';
        var ig = document.createElement('div');
        ig.className = 'img-actions-row';
        [
          { label:'Open Images', act:'open_images', cls:'primary' },
          { label:'\u25C4 Prev', act:'img_prev', cls:'' },
          { label:'Next \u25BA', act:'img_next', cls:'' },
          { label:'Select', act:'img_select_current', cls:'' },
          { label:'Shift Hold', act:'img_shift_hold', cls:'' },
          { label:'Clip Serial', act:'clip_images', cls:'primary' }
        ].forEach(function(b) {
          var mb = document.createElement('button');
          mb.type = 'button';
          mb.className = 'mini-act-btn' + (b.cls ? ' ' + b.cls : '');
          mb.textContent = b.label;
          mb.addEventListener('click', function() {
            sendPacket({ t: 'voice', action: b.act, transcript: b.label });
            showVoicePill(b.label, 'ok', 'IMAGES');
            haptic(12);
          });
          ig.appendChild(mb);
        });
        ib.appendChild(ig);
        wrap.appendChild(ib);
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
      }

      studioListEl.appendChild(wrap);
    });
  }

  // \u2500\u2500 App-Only Hinglish / Hindi / English Voice Command Engine (with getUserMedia pre-warm!) \u2500\u2500
  var WORD_NUMS = {
    one:1, ek:1, '\u090F\u0915':1, two:2, do:2, '\u0926\u094B':2, three:3, teen:3, '\u0924\u0940\u0928':3,
    four:4, char:4, chaar:4, '\u091A\u093E\u0930':4, five:5, panch:5, paanch:5, '\u092A\u093E\u0902\u091A':5, '\u092A\u093E\u0901\u091A':5,
    six:6, chhe:6, che:6, '\u091B\u0939':6, seven:7, saat:7, '\u0938\u093E\u0924':7,
    eight:8, aath:8, '\u0906\u0920':8, nine:9, nau:9, '\u0928\u094C':9, ten:10, das:10, '\u0926\u0938':10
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
    btnMic.textContent = '\u{1F3A4} Voice';
    if (recognition) { try { recognition.stop(); } catch(e) {} }
  }

  function startSpeechRecInstance() {
    recognition = new SpeechRec();
    recognition.lang = voiceConfig.language || 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    isListening = true;
    btnMic.classList.add('listening');
    btnMic.textContent = '\u25CF Listening';
    showVoicePill('Listening (' + recognition.lang + ') \u2014 say "new sheet", "open images"...', '', 'MIC');

    recognition.onresult = function(evt) {
      var res = evt.results[evt.results.length - 1];
      var text = res && res[0] ? res[0].transcript.trim() : '';
      if (!text) return;
      if (!res.isFinal) {
        showVoicePill('"' + text + '"', '', 'HEARING');
        return;
      }
      var matched = matchCommand(text);
      if (matched) {
        sendPacket({
          t: 'voice',
          action: matched.action,
          ruleId: matched.ruleId,
          count: matched.count,
          side: matched.side,
          transcript: text
        });
        showVoicePill('"' + text + '" \u2192 ' + matched.action.replace(/_/g, ' '), 'ok', 'SENT');
        haptic(20);
      } else {
        showVoicePill('No match: "' + text + '"', 'warn', 'RETRY');
      }
    };
    recognition.onerror = function(e) {
      if (e && (e.error === 'not-allowed' || e.error === 'service-not-allowed')) {
        if (!window.isSecureContext && httpsPort > 0) {
          httpsBanner.classList.add('show');
          showVoicePill('Mic blocked on HTTP \u2014 tap Switch to HTTPS above', 'warn', 'HTTPS');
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
        showVoicePill('Microphone permission denied \u2014 allow mic for this site', 'warn', 'PERM');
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

  // \u2500\u2500 INTERACTIVE WORKSPACE ENGINE (Canvas + Images / Layouts / PSDs + Touch Drag-Drop) \u2500\u2500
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
    selectedLayerOrder: [],
    selectedPhotoOrder: []
  };
  var wsItemsLoaded = false;
  var wsToastTimer = null;
  var wsSheetTitleEl = document.getElementById('wsSheetTitle');
  var wsBoxBadgeEl = document.getElementById('wsBoxBadge');
  var btnWsFillSheet = document.getElementById('btnWsFillSheet');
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
    if (ws && wsOpen && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(packet));
        return;
      } catch(e) {}
    }
    fetch('/api/controller/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(function(){});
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
    var used = 0;
    for (var i = 0; i < imgCount; i++) if (wsState.images[i].isUsed) used++;
    var unused = imgCount - used;
    var selC = getSelectedPhotoOrientCounts();
    var boxC = getActiveBoxCounts();

    wsBoxBadgeEl.textContent = 'Boxes: ' + boxC.portrait + 'P \xB7 ' + boxC.landscape + 'L';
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
      if (fv === 'unused') fbtns[f].textContent = 'Not Used (' + unused + ')';
      if (fv === 'used') fbtns[f].textContent = 'Used (' + used + ')';
    }
    var tfbtns = document.querySelectorAll('.ws-fbtn[data-wstplfilter]');
    for (var tf = 0; tf < tfbtns.length; tf++) {
      var tv = tfbtns[tf].getAttribute('data-wstplfilter');
      tfbtns[tf].classList.toggle('active', tv === wsState.tplFilterMode);
    }
    wsTplMatchHintEl.textContent = 'Sel: ' + selC.portrait + 'P \xB7 ' + selC.landscape + 'L';
    btnWsMultiPhoto.style.display = wsState.activeSubTab === 'images' ? 'inline-flex' : 'none';
    wsFilterBarEl.style.display = wsState.activeSubTab === 'images' ? 'flex' : 'none';
    wsTplFilterBarEl.style.display = (wsState.activeSubTab === 'layouts' || wsState.activeSubTab === 'psds') ? 'flex' : 'none';
  }

  function renderWsBatchBar() {
    var np = wsState.selectedPhotoOrder.length;
    var nl = wsState.selectedLayerOrder.length;
    var show = wsState.activeSubTab === 'images' && (np > 0 || nl > 1);
    wsBatchBarEl.classList.toggle('show', show);
    btnWsMultiLayer.classList.toggle('active', wsState.multiLayerMode);
    btnWsClearLayers.style.display = nl > 0 ? 'inline-flex' : 'none';
    btnWsMultiPhoto.classList.toggle('active', wsState.multiPhotoMode);
    btnWsBatchClip.textContent = 'Clip ' + np + ' to ' + nl + ' Layer' + (nl === 1 ? '' : 's');
    btnWsBatchClip.disabled = !(np > 0 && nl > 0 && np === nl);
    btnWsMarkUsed.disabled = np === 0;
    btnWsMarkUnused.disabled = np === 0;
  }

  function renderWsSheet() {
    wsSheetTitleEl.textContent = wsState.sheet.title || 'Sheet';
    var boxC = getActiveBoxCounts();
    wsBoxBadgeEl.textContent = 'Boxes: ' + boxC.portrait + 'P \xB7 ' + boxC.landscape + 'L';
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
        if (wsState.filter === 'used') return im.isUsed;
        if (wsState.filter === 'unused') return !im.isUsed;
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
      for (var i = 0; i < list.length; i++) {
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
      return;
    }

    if (wsState.activeSubTab === 'layouts') {
      if (wsState.layouts.length === 0) {
        wsGridContentEl.innerHTML = '<div class="ws-empty">No Layouts loaded on PC Studio yet.</div>';
        return;
      }
      var selCL = getSelectedPhotoOrientCounts();
      var shownLayouts = wsState.layouts;
      if (wsState.tplFilterMode === 'match') {
        if (selCL.total === 0) {
          wsGridContentEl.innerHTML = '<div class="ws-empty">Select images to filter matching Layouts<br/><button type="button" id="btnWsShowAllLay" class="ws-act-btn" style="margin-top:8px;">Show All (' + wsState.layouts.length + ')</button></div>';
          var bAL = document.getElementById('btnWsShowAllLay');
          if (bAL) bAL.addEventListener('click', function() { wsState.tplFilterMode = 'all'; renderWsDock(); });
          return;
        }
        shownLayouts = wsState.layouts.filter(function(lo) {
          return (lo.portraitCount || 0) === selCL.portrait && (lo.landscapeCount || 0) === selCL.landscape;
        });
        if (shownLayouts.length === 0) {
          wsGridContentEl.innerHTML = '<div class="ws-empty">No Layout matches ' + selCL.portrait + 'P \xB7 ' + selCL.landscape + 'L<br/><button type="button" id="btnWsShowAllLay" class="ws-act-btn" style="margin-top:8px;">Show All (' + wsState.layouts.length + ')</button></div>';
          var bAL2 = document.getElementById('btnWsShowAllLay');
          if (bAL2) bAL2.addEventListener('click', function() { wsState.tplFilterMode = 'all'; renderWsDock(); });
          return;
        }
      }
      var lGrid = document.createElement('div');
      lGrid.className = 'ws-tpl-grid';
      for (var li = 0; li < shownLayouts.length; li++) {
        (function(lo) {
          var card = document.createElement('div');
          card.className = 'ws-tpl-card';
          card.innerHTML = '<img class="ws-tpl-thumb" loading="lazy" decoding="async" src="' + escapeHtml(lo.thumbUrl) + '" alt="" />' +
            '<div class="ws-tpl-meta"><span class="ws-tpl-name">' + escapeHtml(lo.name) + '</span>' +
            '<span class="ws-tpl-slots">' + (lo.portraitCount || 0) + 'P\xB7' + (lo.landscapeCount || 0) + 'L</span></div>';
          bindTouchDrag(card, 'layout', lo, function() {
            sendWsAction({ action: 'apply_layout', layoutId: lo.id });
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
          wsGridContentEl.innerHTML = '<div class="ws-empty">No PSD matches ' + selCP.portrait + 'P \xB7 ' + selCP.landscape + 'L<br/><button type="button" id="btnWsShowAllPsd" class="ws-act-btn" style="margin-top:8px;">Show All (' + wsState.psds.length + ')</button></div>';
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
          card.innerHTML = '<img class="ws-tpl-thumb" loading="lazy" decoding="async" src="' + escapeHtml(ps.thumbUrl) + '" alt="" />' +
            '<div class="ws-tpl-meta"><span class="ws-tpl-name">' + escapeHtml(ps.name) + '</span>' +
            '<span class="ws-tpl-slots">' + (ps.portraitCount || 0) + 'P\xB7' + (ps.landscapeCount || 0) + 'L</span></div>';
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

      if (Array.isArray(data.selectedLayerIds)) {
        wsState.selectedLayerOrder = data.selectedLayerIds.slice();
      }
      // Keep local photo selection order valid against current image list
      var validSet = {};
      for (var i = 0; i < wsState.images.length; i++) validSet[wsState.images[i].id] = true;
      wsState.selectedPhotoOrder = wsState.selectedPhotoOrder.filter(function(id) { return validSet[id]; });

      if (forceRender || document.getElementById('panel-workspace').classList.contains('active')) {
        renderWsSheet();
        renderWsDock();
      }
    }).catch(function(){});
  }

  function handleWsItemsSync(msg) {
    if (msg.sheet) wsState.sheet = msg.sheet;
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
  btnWsBatchClip.addEventListener('click', function() {
    var pIds = wsState.selectedPhotoOrder.slice();
    var lIds = wsState.selectedLayerOrder.slice();
    if (pIds.length === 0 || pIds.length !== lIds.length) {
      showWsToast('Select equal images & layers to batch clip');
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
    showWsToast('Clipped ' + pIds.length + ' \u2192 ' + lIds.length + ' layers!');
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
    showWsToast('Filling ' + boxC.total + ' boxes (' + boxC.portrait + 'P \xB7 ' + boxC.landscape + 'L)...');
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

// src/data/defaultControllerStudio.ts
var DEFAULT_CONTROLLER_STUDIO_ITEMS = [
  {
    id: "layout_builder",
    label: "Layout Builder (1\u20139)",
    subtitle: "Left / Right boxes \xB7 Stroke \xB7 Rounded",
    kind: "section",
    visible: true,
    actionType: "builder_section",
    actionValue: "layout_builder",
    accent: "amber"
  },
  {
    id: "loaded_layouts",
    label: "Loaded Layouts",
    subtitle: "Quick pick & insert studio layout",
    kind: "section",
    visible: true,
    actionType: "layouts_section",
    actionValue: "loaded_layouts",
    accent: "default"
  },
  {
    id: "images_clip",
    label: "Images & Clip",
    subtitle: "Open Images, Next/Prev, Clip Serial",
    kind: "section",
    visible: true,
    actionType: "images_section",
    actionValue: "images_clip",
    accent: "sky"
  },
  {
    id: "new_sheet",
    label: "New Sheet",
    subtitle: "Auto-create sheet",
    kind: "action",
    visible: true,
    actionType: "voice",
    actionValue: "new_sheet",
    accent: "green"
  },
  {
    id: "change_bg",
    label: "Change BG",
    subtitle: "Random background",
    kind: "action",
    visible: true,
    actionType: "voice",
    actionValue: "change_bg",
    accent: "default"
  },
  {
    id: "magic_box",
    label: "Magic Box",
    subtitle: "RAPID_CLIP_BOX",
    kind: "action",
    visible: true,
    actionType: "voice",
    actionValue: "magic_box",
    accent: "amber"
  },
  {
    id: "magic_box_v",
    label: "Magic Box V",
    subtitle: "RAPID_CLIP_BOX_V",
    kind: "action",
    visible: true,
    actionType: "voice",
    actionValue: "magic_box_v",
    accent: "default"
  },
  {
    id: "save_psd",
    label: "Save PSD",
    subtitle: "Ctrl + S",
    kind: "action",
    visible: true,
    actionType: "combo",
    actionValue: "ctrl:s",
    accent: "default"
  },
  {
    id: "auto_album",
    label: "Auto Album",
    subtitle: "Open Auto Album",
    kind: "action",
    visible: true,
    actionType: "voice",
    actionValue: "auto_album",
    accent: "default"
  },
  {
    id: "share",
    label: "Share",
    subtitle: "120-DPI clipboard JPG",
    kind: "action",
    visible: true,
    actionType: "voice",
    actionValue: "share",
    accent: "sky"
  },
  {
    id: "undo",
    label: "Undo",
    subtitle: "Ctrl + Z",
    kind: "action",
    visible: true,
    actionType: "combo",
    actionValue: "ctrl:z",
    accent: "default"
  },
  {
    id: "free_transform",
    label: "Free Transform",
    subtitle: "Ctrl + T",
    kind: "action",
    visible: true,
    actionType: "combo",
    actionValue: "ctrl:t",
    accent: "default"
  },
  {
    id: "hold_space_pan",
    label: "Hold Space Pan",
    subtitle: "Press & hold to pan",
    kind: "action",
    visible: true,
    actionType: "hold_key",
    actionValue: "space",
    accent: "default"
  }
];
function normalizeControllerStudioLayout(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_CONTROLLER_STUDIO_ITEMS.map((item) => ({ ...item }));
  }
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const obj = raw;
    const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : "";
    const label = typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : "";
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    const kind = obj.kind === "section" || obj.kind === "custom" ? obj.kind : "action";
    const validActionTypes = [
      "voice",
      "combo",
      "key",
      "hold_key",
      "builder_section",
      "layouts_section",
      "images_section"
    ];
    const actionType = validActionTypes.includes(obj.actionType) ? obj.actionType : "voice";
    out.push({
      id,
      label: label.slice(0, 60),
      subtitle: typeof obj.subtitle === "string" ? obj.subtitle.slice(0, 80) : "",
      kind,
      visible: obj.visible !== false,
      actionType,
      actionValue: typeof obj.actionValue === "string" ? obj.actionValue.trim().slice(0, 120) : id,
      accent: obj.accent === "green" || obj.accent === "amber" || obj.accent === "sky" ? obj.accent : "default"
    });
  }
  for (const def of DEFAULT_CONTROLLER_STUDIO_ITEMS) {
    if (!seen.has(def.id)) {
      out.push({ ...def });
    }
  }
  return out;
}

// server.ts
var VIRTUAL_ADAPTER_PATTERN = /vmware|virtualbox|vbox|vethernet|hyper-v|wsl|zerotier|tailscale|docker|virbr|hamachi|radmin|npcap|loopback|tunnel|teredo|isatap/i;
function isValidLanIpv4(ip) {
  if (!ip || typeof ip !== "string") return false;
  if (ip.startsWith("127.") || ip.startsWith("169.254.")) return false;
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}
function getIpv4Priority(ip, adapterName) {
  const parts = ip.split(".").map(Number);
  const isWifiOrHotspot = /wi-?fi|wlan|wireless|hotspot|local area connection\*/i.test(adapterName);
  const bonus = isWifiOrHotspot ? 0 : 1;
  if (parts[0] === 192 && parts[1] === 168) return 0 + bonus;
  if (parts[0] === 10) return 2 + bonus;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return 4 + bonus;
  return 10 + bonus;
}
function getLanIpv4Interfaces() {
  const nets = import_node_os.default.networkInterfaces();
  const seen = /* @__PURE__ */ new Set();
  const results = [];
  for (const name of Object.keys(nets)) {
    if (VIRTUAL_ADAPTER_PATTERN.test(name)) continue;
    const list = nets[name];
    if (!Array.isArray(list)) continue;
    for (const net of list) {
      const fam = String(net.family);
      if (fam !== "IPv4" && fam !== "4" || net.internal) continue;
      const addr = String(net.address || "").trim();
      if (!isValidLanIpv4(addr)) continue;
      if (seen.has(addr)) continue;
      seen.add(addr);
      results.push({
        name,
        address: addr,
        priority: getIpv4Priority(addr, name)
      });
    }
  }
  return results.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
}
var SERVER_VK_MAP = {
  shift: 16,
  ctrl: 17,
  control: 17,
  alt: 18,
  v: 86,
  u: 85,
  t: 84,
  z: 90,
  s: 83,
  c: 67,
  x: 88,
  a: 65,
  d: 68,
  y: 89,
  p: 80,
  enter: 13,
  return: 13,
  esc: 27,
  escape: 27,
  delete: 46,
  del: 46,
  backspace: 8,
  tab: 9,
  space: 32,
  left: 37,
  up: 38,
  right: 39,
  down: 40
};
var STANDALONE_PS_BRIDGE = `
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
function resolveServerVk(keyName) {
  const s = String(keyName || "").trim().toLowerCase();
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
function createStandaloneBridge() {
  const isWindows = process.platform === "win32";
  let running = true;
  let ready = !isWindows;
  let mode = "pc";
  let lastError = null;
  let ps = null;
  let stdoutBuf = "";
  let pendingLines = [];
  let explicitlyStopped = false;
  const heldModifiers = /* @__PURE__ */ new Set();
  const heldMouseButtons = /* @__PURE__ */ new Set();
  const status = () => ({
    running,
    ready,
    mode,
    isWindows,
    platform: process.platform,
    heldModifiers: Array.from(heldModifiers),
    heldMouseButtons: Array.from(heldMouseButtons),
    lastError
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
      const encoded = Buffer.from(STANDALONE_PS_BRIDGE, "utf16le").toString("base64");
      console.log("[Controller Bridge] Spawning standalone Windows user32.dll helper...");
      const child = (0, import_node_child_process.spawn)(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
        { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }
      );
      ps = child;
      child.stdout.on("data", (chunk) => {
        stdoutBuf += chunk.toString("utf8");
        let idx;
        while ((idx = stdoutBuf.indexOf("\n")) >= 0) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (line === "READY") {
            ready = true;
            console.log("[Controller Bridge] Standalone Windows helper READY (60fps)");
            const q = pendingLines;
            pendingLines = [];
            for (const cmd of q) {
              try {
                if (!child.stdin.destroyed) child.stdin.write(cmd + "\n");
              } catch {
              }
            }
          }
        }
      });
      child.stderr.on("data", (chunk) => {
        const msg = chunk.toString("utf8").trim();
        if (msg) {
          lastError = msg.slice(0, 300);
          console.error("[Controller Bridge Error]", lastError);
        }
      });
      child.on("exit", () => {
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
  const writeLine = (cmd, autoSpawn = true) => {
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
      ps.stdin.write(cmd + "\n");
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
        writeLine("REL", false);
        const proc = ps;
        ps = null;
        try {
          proc.stdin.write("EXIT\n");
        } catch {
        }
        setTimeout(() => {
          try {
            if (!proc.killed) proc.kill();
          } catch {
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
      writeLine("REL", false);
      return status();
    },
    setMode: (next) => {
      mode = next === "studio" ? "studio" : "pc";
      return status();
    },
    move: (dx, dy) => {
      explicitlyStopped = false;
      const ix = Math.max(-2e3, Math.min(2e3, Math.round(dx || 0)));
      const iy = Math.max(-2e3, Math.min(2e3, Math.round(dy || 0)));
      if (ix === 0 && iy === 0) return true;
      return writeLine(`MOVE ${ix} ${iy}`, true);
    },
    mouseButton: (btn, action) => {
      explicitlyStopped = false;
      const pfx = btn === "right" ? "RIGHT" : btn === "middle" ? "MIDDLE" : "LEFT";
      if (action === "down") {
        heldMouseButtons.add(btn);
        return writeLine(`${pfx}DOWN`, true);
      }
      if (action === "up") {
        heldMouseButtons.delete(btn);
        return writeLine(`${pfx}UP`, true);
      }
      if (action === "dblclick") return writeLine("DBLCLICK", true);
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
    key: (keyName, action = "tap") => {
      explicitlyStopped = false;
      const vk = resolveServerVk(keyName);
      if (vk == null) return false;
      const low = String(keyName || "").trim().toLowerCase();
      const mod = low === "control" ? "ctrl" : low;
      if (action === "down") {
        if (mod === "shift" || mod === "ctrl" || mod === "alt") heldModifiers.add(mod);
        return writeLine(`KEYDOWN ${vk}`, true);
      }
      if (action === "up") {
        if (mod === "shift" || mod === "ctrl" || mod === "alt") heldModifiers.delete(mod);
        return writeLine(`KEYUP ${vk}`, true);
      }
      return writeLine(`KEYTAP ${vk}`, true);
    },
    combo: (mods, keyName) => {
      explicitlyStopped = false;
      const targetVk = resolveServerVk(keyName);
      if (targetVk == null) return false;
      const temps = [];
      for (const m of mods || []) {
        const low = String(m || "").toLowerCase();
        const mod = low === "control" ? "ctrl" : low;
        if (mod !== "shift" && mod !== "ctrl" && mod !== "alt") continue;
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
    getStatus: status
  };
}
var execFileAsync = (0, import_node_util.promisify)(import_node_child_process.execFile);
var IMAGE_EXT = /\.(jpe?g|png|webp|avif)$/i;
var PSD_EXT = /\.psd$/i;
var ASSET_EXT = /\.(png|jpe?g|webp|svg)$/i;
function readImageDimensionsFast(filePath) {
  try {
    const fd = import_node_fs.default.openSync(filePath, "r");
    const buf = Buffer.alloc(131072);
    const bytesRead = import_node_fs.default.readSync(fd, buf, 0, buf.length, 0);
    import_node_fs.default.closeSync(fd);
    if (bytesRead < 24) return { width: 1200, height: 800 };
    if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20)
      };
    }
    if (buf[0] === 255 && buf[1] === 216) {
      let width = 0;
      let height = 0;
      let orientation = 1;
      let offset = 2;
      while (offset + 4 < bytesRead) {
        if (buf[offset] !== 255) {
          offset++;
          continue;
        }
        const marker = buf[offset + 1];
        if (marker === 216 || marker === 217) {
          offset += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        if (marker === 225 && offset + 14 < bytesRead && buf.toString("ascii", offset + 4, offset + 10) === "Exif\0\0") {
          const tiffStart = offset + 10;
          const littleEndian = buf.toString("ascii", tiffStart, tiffStart + 2) === "II";
          const readU16 = (pos) => littleEndian ? buf.readUInt16LE(pos) : buf.readUInt16BE(pos);
          const readU32 = (pos) => littleEndian ? buf.readUInt32LE(pos) : buf.readUInt32BE(pos);
          if (tiffStart + 8 <= bytesRead) {
            const ifdOffset = readU32(tiffStart + 4);
            const ifdStart = tiffStart + ifdOffset;
            if (ifdStart + 2 <= bytesRead) {
              const numEntries = readU16(ifdStart);
              for (let i = 0; i < numEntries; i++) {
                const entry = ifdStart + 2 + i * 12;
                if (entry + 12 > bytesRead) break;
                const tag = readU16(entry);
                if (tag === 274) {
                  orientation = readU16(entry + 8);
                  break;
                }
              }
            }
          }
        }
        if ((marker === 192 || marker === 193 || marker === 194) && offset + 9 < bytesRead) {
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
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
      const chunk = buf.toString("ascii", 12, 16);
      if (chunk === "VP8X" && bytesRead >= 30) {
        const width = 1 + buf.readUIntLE(24, 3);
        const height = 1 + buf.readUIntLE(27, 3);
        return { width, height };
      }
      if (chunk === "VP8L" && bytesRead >= 25) {
        const bits = buf.readUInt32LE(21);
        return {
          width: (bits & 16383) + 1,
          height: (bits >> 14 & 16383) + 1
        };
      }
    }
  } catch {
  }
  return { width: 1200, height: 800 };
}
function safeJoin(dir, file) {
  const resolvedDir = import_node_path.default.resolve(dir);
  const resolvedTarget = import_node_path.default.resolve(resolvedDir, import_node_path.default.basename(file));
  if (!resolvedTarget.startsWith(resolvedDir + import_node_path.default.sep) && resolvedTarget !== resolvedDir) {
    return null;
  }
  return resolvedTarget;
}
function walkPsdLayers(layers, cb) {
  if (!Array.isArray(layers)) return;
  for (const raw of layers) {
    const layer = raw;
    cb(layer);
    if (Array.isArray(layer.children) && layer.children.length > 0) {
      walkPsdLayers(layer.children, cb);
    }
  }
}
async function createApp() {
  const PORT = Number(process.env.PORT) || 3e3;
  const isProd = process.env.NODE_ENV === "production";
  const app = (0, import_express.default)();
  app.use(import_express.default.json({ limit: "10mb" }));
  app.post("/api/fs/pick-folder", async (req, res) => {
    const title = String(req.body?.title || "Select Folder");
    const platform = import_node_os.default.platform();
    try {
      let chosen = "";
      if (platform === "win32") {
        const ps = `
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.FolderBrowserDialog
$f.Description = "${title.replace(/"/g, "'")}"
$f.UseDescriptionForTitle = $true
$f.ShowNewFolderButton = $true
if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }
`;
        const { stdout } = await execFileAsync("powershell", ["-NoProfile", "-STA", "-Command", ps], {
          timeout: 12e4
        });
        chosen = stdout.trim();
      } else if (platform === "darwin") {
        const { stdout } = await execFileAsync(
          "osascript",
          ["-e", `POSIX path of (choose folder with prompt "${title.replace(/"/g, '\\"')}")`],
          { timeout: 12e4 }
        );
        chosen = stdout.trim();
      } else {
        try {
          const { stdout } = await execFileAsync(
            "zenity",
            ["--file-selection", "--directory", `--title=${title}`],
            { timeout: 12e4 }
          );
          chosen = stdout.trim();
        } catch {
          const { stdout } = await execFileAsync(
            "kdialog",
            ["--getexistingdirectory", import_node_os.default.homedir()],
            { timeout: 12e4 }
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
  app.post("/api/fs/list-dirs", (req, res) => {
    try {
      const requested = req.body?.path ? String(req.body.path) : import_node_os.default.homedir();
      const target = import_node_path.default.resolve(requested);
      if (!import_node_fs.default.existsSync(target)) {
        res.status(404).json({ error: "Directory not found" });
        return;
      }
      const entries = import_node_fs.default.readdirSync(target, { withFileTypes: true });
      const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => ({ name: e.name, path: import_node_path.default.join(target, e.name) })).sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true }));
      const imageCount = entries.filter((e) => e.isFile() && IMAGE_EXT.test(e.name)).length;
      const psdCount = entries.filter((e) => e.isFile() && PSD_EXT.test(e.name)).length;
      res.json({
        current: target,
        parent: import_node_path.default.dirname(target) !== target ? import_node_path.default.dirname(target) : null,
        dirs,
        imageCount,
        psdCount
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/fs/scan-images", (req, res) => {
    try {
      const dir = String(req.body?.dir || "");
      if (!dir || !import_node_fs.default.existsSync(dir)) {
        res.status(404).json({ error: "Photos folder not found" });
        return;
      }
      const entries = import_node_fs.default.readdirSync(dir, { withFileTypes: true });
      const items = [];
      for (const entry of entries) {
        if (!entry.isFile() || !IMAGE_EXT.test(entry.name)) continue;
        const full = import_node_path.default.join(dir, entry.name);
        const stat = import_node_fs.default.statSync(full);
        const dims = readImageDimensionsFast(full);
        items.push({
          name: entry.name,
          size: stat.size,
          lastModified: Math.round(stat.mtimeMs),
          width: dims.width,
          height: dims.height,
          isPortrait: dims.height > dims.width,
          isHighlight: /big|highlight|half/i.test(entry.name),
          url: `/api/fs/file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(entry.name)}&m=${Math.round(stat.mtimeMs)}`
        });
      }
      items.sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true }));
      res.json({ dir, name: import_node_path.default.basename(dir), items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/fs/scan-psds", (req, res) => {
    try {
      const dir = String(req.body?.dir || "");
      if (!dir || !import_node_fs.default.existsSync(dir)) {
        res.status(404).json({ error: "PSD folder not found" });
        return;
      }
      const entries = import_node_fs.default.readdirSync(dir, { withFileTypes: true });
      const items = [];
      for (const entry of entries) {
        if (!entry.isFile() || !PSD_EXT.test(entry.name)) continue;
        const full = import_node_path.default.join(dir, entry.name);
        const stat = import_node_fs.default.statSync(full);
        try {
          const buf = import_node_fs.default.readFileSync(full);
          const psd = (0, import_ag_psd.readPsd)(buf, {
            skipLayerImageData: true,
            skipCompositeImageData: true,
            skipThumbnail: true
          });
          const psdW = psd.width || 1800;
          const psdH = psd.height || 600;
          let portraitCount = 0;
          let landscapeCount = 0;
          const slots = [];
          walkPsdLayers(psd.children, (layer) => {
            const lname = String(layer.name || "");
            const isV = /RAPID_CLIP_BOX_V/i.test(lname);
            const isH = !isV && /RAPID_CLIP_BOX(?!_V)/i.test(lname);
            if (!isV && !isH) return;
            const left = Number(layer.left ?? 0);
            const top = Number(layer.top ?? 0);
            const right = Number(layer.right ?? left + 300);
            const bottom = Number(layer.bottom ?? top + 300);
            const width = Math.max(10, right - left);
            const height = Math.max(10, bottom - top);
            const kind = isV || height > width * 1.05 ? "portrait" : "landscape";
            if (kind === "portrait") portraitCount++;
            else landscapeCount++;
            slots.push({
              id: `slot-${slots.length}`,
              name: lname,
              orientation: kind,
              x: left / psdW * 1800,
              y: top / psdH * 600,
              width: width / psdW * 1800,
              height: height / psdH * 600,
              area: width * height
            });
          });
          let thumbnailBase64;
          try {
            const headerLen = 26;
            if (buf.length > headerLen + 8 && buf.toString("ascii", 0, 4) === "8BPS") {
              const colorModeLen = buf.readUInt32BE(headerLen);
              let off = headerLen + 4 + colorModeLen;
              const imgResLen = buf.readUInt32BE(off);
              const resEnd = Math.min(buf.length, off + 4 + imgResLen);
              off += 4;
              while (off + 12 <= resEnd) {
                const sig = buf.toString("ascii", off, off + 4);
                if (sig !== "8BIM") break;
                const resId = buf.readUInt16BE(off + 4);
                const nameLen = buf[off + 6];
                const paddedName = nameLen + 1 + (nameLen + 1) % 2;
                const sizeOff = off + 6 + paddedName;
                if (sizeOff + 4 > resEnd) break;
                const dataSize = buf.readUInt32BE(sizeOff);
                const dataOff = sizeOff + 4;
                if (resId === 1036 && dataSize > 28 && dataOff + dataSize <= resEnd) {
                  const fmt = buf.readUInt32BE(dataOff);
                  if (fmt === 1) {
                    const jpg = buf.subarray(dataOff + 28, dataOff + dataSize);
                    thumbnailBase64 = `data:image/jpeg;base64,${jpg.toString("base64")}`;
                  }
                  break;
                }
                off = dataOff + dataSize + dataSize % 2;
              }
            }
          } catch {
            thumbnailBase64 = void 0;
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
            fileUrl: `/api/fs/file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(entry.name)}&m=${Math.round(stat.mtimeMs)}`
          });
        } catch (parseErr) {
          console.warn("PSD index skipped:", entry.name, parseErr);
        }
      }
      items.sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true }));
      res.json({ dir, name: import_node_path.default.basename(dir), items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/fs/scan-assets", (req, res) => {
    try {
      const dir = String(req.body?.dir || "");
      if (!dir || !import_node_fs.default.existsSync(dir)) {
        res.status(404).json({ error: "Assets folder not found" });
        return;
      }
      const entries = import_node_fs.default.readdirSync(dir, { withFileTypes: true });
      const items = entries.filter((e) => e.isFile() && ASSET_EXT.test(e.name)).map((e) => {
        const stat = import_node_fs.default.statSync(import_node_path.default.join(dir, e.name));
        return {
          name: e.name,
          url: `/api/fs/file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(e.name)}&m=${Math.round(stat.mtimeMs)}`
        };
      });
      res.json({ dir, name: import_node_path.default.basename(dir), items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.get("/api/fs/file", (req, res) => {
    const dir = String(req.query.dir || "");
    const name = String(req.query.name || "");
    const target = safeJoin(dir, name);
    if (!target || !import_node_fs.default.existsSync(target)) {
      res.status(404).end("File not found");
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=86400, immutable");
    res.sendFile(target);
  });
  app.post("/api/fs/move-files", (req, res) => {
    try {
      const dir = String(req.body?.dir || "");
      const subfolder = String(req.body?.subfolder || "").trim();
      const filenames = Array.isArray(req.body?.filenames) ? req.body.filenames : [];
      if (!dir || !import_node_fs.default.existsSync(dir) || !subfolder || /[/\\]/.test(subfolder)) {
        res.status(400).json({ error: "Invalid folder or subfolder name" });
        return;
      }
      const destDir = import_node_path.default.join(import_node_path.default.resolve(dir), subfolder);
      import_node_fs.default.mkdirSync(destDir, { recursive: true });
      const moved = [];
      const errors = [];
      for (const name of filenames) {
        const src = safeJoin(dir, name);
        const dest = import_node_path.default.join(destDir, import_node_path.default.basename(name));
        if (!src || !import_node_fs.default.existsSync(src)) {
          errors.push(`${name}: not found`);
          continue;
        }
        try {
          import_node_fs.default.renameSync(src, dest);
          moved.push(name);
        } catch {
          try {
            import_node_fs.default.copyFileSync(src, dest);
            import_node_fs.default.unlinkSync(src);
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
    "/api/fs/save-psd",
    import_express.default.raw({ type: "application/octet-stream", limit: "500mb" }),
    (req, res) => {
      try {
        const dir = String(req.headers["x-export-dir"] || "").trim();
        const rawName = String(req.headers["x-export-name"] || "spread").trim();
        if (!dir) {
          res.status(400).json({ error: "Export folder path is required" });
          return;
        }
        const resolvedDir = import_node_path.default.resolve(dir);
        import_node_fs.default.mkdirSync(resolvedDir, { recursive: true });
        const cleanBase = import_node_path.default.basename(rawName).replace(/(\.psd)+$/i, "").trim() || "spread";
        const finalName = `${cleanBase}.psd`;
        const fullPath = import_node_path.default.join(resolvedDir, finalName);
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: "Empty PSD data received" });
          return;
        }
        import_node_fs.default.writeFileSync(fullPath, req.body);
        res.json({ ok: true, path: fullPath, filename: finalName, bytes: req.body.length });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    }
  );
  app.post(
    "/api/remove-bg",
    import_express.default.raw({ type: ["image/png", "image/jpeg", "image/webp", "application/octet-stream"], limit: "80mb" }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ ok: false, reason: "empty_image" });
        return;
      }
      const scriptPath = import_node_path.default.resolve(process.cwd(), "scripts", "remove_bg.py");
      if (!import_node_fs.default.existsSync(scriptPath)) {
        res.json({ ok: false, reason: "script_missing" });
        return;
      }
      const tmpDir = import_node_fs.default.mkdtempSync(import_node_path.default.join(import_node_os.default.tmpdir(), "rapidalbum-bg-"));
      const inPath = import_node_path.default.join(tmpDir, "input.png");
      const outPath = import_node_path.default.join(tmpDir, "mask.png");
      const rawModel = String(req.query.model || "birefnet-general");
      const safeModel = /^[a-z0-9_-]{3,40}$/i.test(rawModel) ? rawModel : "birefnet-general";
      try {
        import_node_fs.default.writeFileSync(inPath, req.body);
        const pyBin = import_node_os.default.platform() === "win32" ? "python" : "python3";
        const { stdout } = await execFileAsync(pyBin, [scriptPath, inPath, outPath, safeModel], {
          timeout: 12e4,
          maxBuffer: 10 * 1024 * 1024
        });
        if (!import_node_fs.default.existsSync(outPath)) {
          res.json({ ok: false, reason: "mask_not_created" });
          return;
        }
        const maskBuf = import_node_fs.default.readFileSync(outPath);
        res.setHeader("Content-Type", "image/png");
        res.setHeader("X-Rembg-Engine", stdout.trim() || safeModel);
        res.send(maskBuf);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.json({
          ok: false,
          reason: msg.includes("rembg_not_installed") ? "rembg_not_installed" : "rembg_unavailable",
          detail: msg.slice(0, 300)
        });
      } finally {
        try {
          import_node_fs.default.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
        }
      }
    }
  );
  const g = globalThis;
  const hasNativeBridge = Boolean(g.__rapidNativeMouseBridge) || process.platform === "win32";
  const mouseBridge = g.__rapidNativeMouseBridge ?? createStandaloneBridge();
  const controllerSockets = /* @__PURE__ */ new Set();
  const studioSockets = /* @__PURE__ */ new Set();
  const wsAlive = /* @__PURE__ */ new WeakMap();
  const getCertsDir = () => {
    const base = process.env.RAPID_USER_DATA_DIR && process.env.RAPID_USER_DATA_DIR.trim() ? process.env.RAPID_USER_DATA_DIR.trim() : import_node_path.default.resolve(process.cwd(), ".rapid-certs");
    return import_node_path.default.join(base, "certs");
  };
  const getRapidSettingsDiskPath = () => {
    if (process.env.RAPID_USER_DATA_DIR && process.env.RAPID_USER_DATA_DIR.trim()) {
      return import_node_path.default.join(process.env.RAPID_USER_DATA_DIR.trim(), "rapid_settings.json");
    }
    return null;
  };
  const readStudioLayoutFromDisk = () => {
    try {
      const p = getRapidSettingsDiskPath();
      if (!p || !import_node_fs.default.existsSync(p)) return DEFAULT_CONTROLLER_STUDIO_ITEMS.map((i) => ({ ...i }));
      const raw = JSON.parse(import_node_fs.default.readFileSync(p, "utf8"));
      return normalizeControllerStudioLayout(raw?.studioSettings?.controllerStudioLayout);
    } catch {
      return DEFAULT_CONTROLLER_STUDIO_ITEMS.map((i) => ({ ...i }));
    }
  };
  const persistStudioLayoutToDisk = (items) => {
    try {
      const p = getRapidSettingsDiskPath();
      if (!p) return;
      import_node_fs.default.mkdirSync(import_node_path.default.dirname(p), { recursive: true });
      let current = {};
      if (import_node_fs.default.existsSync(p)) {
        try {
          current = JSON.parse(import_node_fs.default.readFileSync(p, "utf8"));
        } catch {
          current = {};
        }
      }
      const prevSettings = current.studioSettings && typeof current.studioSettings === "object" ? current.studioSettings : {};
      const next = {
        ...current,
        studioSettings: {
          ...prevSettings,
          controllerStudioLayout: items
        },
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      import_node_fs.default.writeFileSync(p, JSON.stringify(next, null, 2), "utf8");
    } catch {
    }
  };
  const ensureSelfSignedCert = async (lanIps) => {
    try {
      const dir = getCertsDir();
      const keyPath = import_node_path.default.join(dir, "controller-key.pem");
      const certPath = import_node_path.default.join(dir, "controller-cert.pem");
      const metaPath = import_node_path.default.join(dir, "controller-ips.json");
      const desiredIps = Array.from(/* @__PURE__ */ new Set(["127.0.0.1", ...lanIps.filter(Boolean)])).sort();
      const desiredSig = desiredIps.join(",");
      if (import_node_fs.default.existsSync(keyPath) && import_node_fs.default.existsSync(certPath) && import_node_fs.default.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(import_node_fs.default.readFileSync(metaPath, "utf8"));
          const ageDays = meta.createdAt ? (Date.now() - meta.createdAt) / 864e5 : 999;
          if (meta.sig === desiredSig && ageDays < 300) {
            return {
              key: import_node_fs.default.readFileSync(keyPath, "utf8"),
              cert: import_node_fs.default.readFileSync(certPath, "utf8")
            };
          }
        } catch {
        }
      }
      const altNames = [
        { type: 2, value: "localhost" },
        ...desiredIps.map((ip) => ({ type: 7, ip }))
      ];
      const pems = await Promise.resolve(
        import_selfsigned.default.generate(
          [{ name: "commonName", value: "RapidAlbum Studio Controller" }],
          {
            keySize: 2048,
            notAfterDate: new Date(Date.now() + 365 * 864e5),
            algorithm: "sha256",
            extensions: [
              { name: "basicConstraints", cA: false },
              { name: "keyUsage", keyCertSign: false, digitalSignature: true, keyEncipherment: true },
              { name: "extKeyUsage", serverAuth: true },
              { name: "subjectAltName", altNames }
            ]
          }
        )
      );
      if (!pems?.private || !pems?.cert) return null;
      import_node_fs.default.mkdirSync(dir, { recursive: true });
      import_node_fs.default.writeFileSync(keyPath, pems.private, { encoding: "utf8", mode: 384 });
      import_node_fs.default.writeFileSync(certPath, pems.cert, { encoding: "utf8", mode: 420 });
      import_node_fs.default.writeFileSync(metaPath, JSON.stringify({ sig: desiredSig, createdAt: Date.now() }), "utf8");
      console.log("[Controller HTTPS] Generated self-signed cert in:", dir);
      return { key: pems.private, cert: pems.cert };
    } catch (err) {
      console.warn("[Controller HTTPS] Failed to generate cert:", err instanceof Error ? err.message : err);
      return null;
    }
  };
  let controllerConfig = {
    mouseDpi: 1200,
    pointerAcceleration: true,
    voice: {
      enablePhoneMic: true,
      language: "en-IN",
      commands: []
    },
    studioLayout: readStudioLayoutFromDisk()
  };
  let loadedLayoutsSummary = [];
  let latestPreviewJpeg = "";
  let previewVersion = 0;
  let controllerWorkspace = {
    version: 0,
    listVersion: 0,
    sheet: {
      id: "",
      title: "No Active Sheet",
      workWidth: 36,
      workHeight: 12,
      layers: [],
      boxCounts: { total: 0, portrait: 0, landscape: 0 }
    },
    images: [],
    layouts: [],
    psds: [],
    selectedLayerIds: [],
    selectedPhotoIds: []
  };
  const MAX_THUMB_CACHE = 800;
  const thumbCache = /* @__PURE__ */ new Map();
  const pendingThumbReqs = /* @__PURE__ */ new Map();
  const setThumbCache = (key, buf) => {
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
  const storeThumbDataUrl = (key, dataUrl) => {
    const prefix = "data:image/jpeg;base64,";
    if (!key || !dataUrl.startsWith(prefix)) return false;
    const b64 = dataUrl.slice(prefix.length);
    if (b64.length === 0 || b64.length > 36e4) return false;
    try {
      const buf = Buffer.from(b64, "base64");
      if (buf.length < 20 || buf.length > 26e4) return false;
      setThumbCache(key, buf);
      return true;
    } catch {
      return false;
    }
  };
  const resolvePlaceholderSvg = (label, accent = "#3f3f46") => {
    const safe = String(label || "Item").replace(/[<>&"']/g, "").slice(0, 18);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="110" viewBox="0 0 160 110"><rect width="160" height="110" fill="#18181f"/><rect x="4" y="4" width="152" height="102" rx="6" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="4 3"/><text x="80" y="59" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="11" font-weight="600">${safe}</text></svg>`;
  };
  let pendingMoveDx = 0;
  let pendingMoveDy = 0;
  let moveFlushScheduled = null;
  const flushCoalescedMove = () => {
    moveFlushScheduled = null;
    if (pendingMoveDx === 0 && pendingMoveDy === 0) return;
    const dx = Math.round(pendingMoveDx);
    const dy = Math.round(pendingMoveDy);
    pendingMoveDx = 0;
    pendingMoveDy = 0;
    if (dx === 0 && dy === 0) return;
    if (!mouseBridge.getStatus().running) mouseBridge.start();
    mouseBridge.move(dx, dy);
  };
  const enqueueMoveDelta = (dx, dy) => {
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
      pointerAcceleration: controllerConfig.pointerAcceleration
    };
  };
  const broadcastToSet = (targets, payload) => {
    for (const sock of targets) {
      if (sock.readyState === import_ws.WebSocket.OPEN) {
        try {
          sock.send(payload);
        } catch {
        }
      }
    }
  };
  const broadcastControllerState = () => {
    const payload = JSON.stringify({ t: "state", ...buildControllerState() });
    broadcastToSet(controllerSockets, payload);
  };
  const broadcastControllerConfig = () => {
    const payload = JSON.stringify({
      t: "config",
      ...controllerConfig,
      loadedLayouts: loadedLayoutsSummary,
      httpsPort: getActiveHttpsPort()
    });
    broadcastToSet(controllerSockets, payload);
  };
  const broadcastStudioLayoutToStudio = (items) => {
    const payload = JSON.stringify({ t: "studio_layout", items, ts: Date.now() });
    broadcastToSet(studioSockets, payload);
  };
  const relayWorkspaceActionToStudio = (msg) => {
    const payload = JSON.stringify({
      t: "ws_action",
      action: String(msg.action || ""),
      layerId: typeof msg.layerId === "string" ? msg.layerId : void 0,
      layerIds: Array.isArray(msg.layerIds) ? msg.layerIds.map(String) : void 0,
      mode: typeof msg.mode === "string" ? msg.mode : void 0,
      photoId: typeof msg.photoId === "string" ? msg.photoId : void 0,
      photoIds: Array.isArray(msg.photoIds) ? msg.photoIds.map(String) : void 0,
      used: typeof msg.used === "boolean" ? msg.used : void 0,
      layoutId: typeof msg.layoutId === "string" ? msg.layoutId : void 0,
      psdId: typeof msg.psdId === "string" ? msg.psdId : void 0,
      ts: Date.now()
    });
    console.log("[Workspace Action \u2192 Studio]", msg.action, msg.photoId || msg.layoutId || msg.psdId || "");
    broadcastToSet(studioSockets, payload);
  };
  const relayVoiceToStudio = (msg) => {
    const payload = JSON.stringify({
      t: "voice",
      action: String(msg.action || ""),
      transcript: String(msg.transcript || ""),
      count: typeof msg.count === "number" ? msg.count : void 0,
      side: msg.side === "left" || msg.side === "right" ? msg.side : void 0,
      rounded: typeof msg.rounded === "boolean" ? msg.rounded : void 0,
      stroke: typeof msg.stroke === "boolean" ? msg.stroke : void 0,
      layoutId: typeof msg.layoutId === "string" ? msg.layoutId : void 0,
      ruleId: typeof msg.ruleId === "string" ? msg.ruleId : void 0,
      ts: Date.now()
    });
    console.log("[Voice Command \u2192 Studio]", msg.action, "|", msg.transcript);
    broadcastToSet(studioSockets, payload);
  };
  const applyControllerEvent = (msg) => {
    const type = String(msg.t || msg.type || "");
    if (type === "m" || type === "move") {
      const dx = Number(msg.dx) || 0;
      const dy = Number(msg.dy) || 0;
      if (dx !== 0 || dy !== 0) enqueueMoveDelta(dx, dy);
      return { broadcast: false };
    }
    if (type === "voice") {
      relayVoiceToStudio(msg);
      return { broadcast: false };
    }
    if (type === "ws_action") {
      relayWorkspaceActionToStudio(msg);
      return { broadcast: false };
    }
    if (type !== "ping") {
      console.log("[Controller Input]", msg);
    }
    if (type === "w" || type === "wheel") {
      const dy = Number(msg.dy) || 0;
      const dx = Number(msg.dx) || 0;
      if (!mouseBridge.getStatus().running) mouseBridge.start();
      mouseBridge.wheel(dy, dx);
      return { broadcast: false };
    }
    if (type === "c" || type === "click" || type === "mouse") {
      const rawBtn = String(msg.btn || msg.button || "left");
      const btn = rawBtn === "right" || rawBtn === "middle" ? rawBtn : "left";
      const rawKind = String(msg.kind || msg.action || "click");
      const kind = rawKind === "down" || rawKind === "up" || rawKind === "dblclick" ? rawKind : "click";
      flushCoalescedMove();
      if (!mouseBridge.getStatus().running) mouseBridge.start();
      mouseBridge.mouseButton(btn, kind);
      return { broadcast: kind === "down" || kind === "up" };
    }
    if (type === "k" || type === "key") {
      const key = String(msg.key || "").trim();
      if (!key) return { broadcast: false };
      const rawAction = String(msg.action || "tap");
      const action = rawAction === "down" || rawAction === "up" ? rawAction : "tap";
      if (!mouseBridge.getStatus().running) mouseBridge.start();
      mouseBridge.key(key, action);
      const low = key.toLowerCase();
      return { broadcast: low === "shift" || low === "ctrl" || low === "control" || low === "alt" };
    }
    if (type === "cb" || type === "combo") {
      const mods = Array.isArray(msg.mods) ? msg.mods.map((m) => String(m)) : [];
      const key = String(msg.key || "").trim();
      if (!key) return { broadcast: false };
      if (!mouseBridge.getStatus().running) mouseBridge.start();
      mouseBridge.combo(mods, key);
      return { broadcast: false };
    }
    if (type === "mode") {
      mouseBridge.setMode(msg.mode === "studio" ? "studio" : "pc");
      return { broadcast: true };
    }
    if (type === "dpi") {
      const nextDpi = Math.max(400, Math.min(2400, Math.round(Number(msg.dpi) || 1200)));
      controllerConfig = { ...controllerConfig, mouseDpi: nextDpi };
      broadcastControllerConfig();
      return { broadcast: true };
    }
    if (type === "studio_layout") {
      const nextLayout = normalizeControllerStudioLayout(msg.items);
      controllerConfig = { ...controllerConfig, studioLayout: nextLayout };
      persistStudioLayoutToDisk(nextLayout);
      broadcastControllerConfig();
      broadcastStudioLayoutToStudio(nextLayout);
      return { broadcast: false };
    }
    if (type === "rel" || type === "release_all") {
      mouseBridge.releaseAll();
      return { broadcast: true };
    }
    return { broadcast: false };
  };
  app.get("/controller", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(getControllerHtml());
  });
  let actualPort = PORT;
  let actualHttpsPort = 0;
  let httpServerRef = null;
  let httpsServerRef = null;
  const getActivePort = () => {
    const addr = httpServerRef?.address();
    if (addr && typeof addr === "object" && typeof addr.port === "number" && addr.port > 0) {
      return addr.port;
    }
    return actualPort;
  };
  const getActiveHttpsPort = () => {
    const addr = httpsServerRef?.address();
    if (addr && typeof addr === "object" && typeof addr.port === "number" && addr.port > 0) {
      return addr.port;
    }
    return actualHttpsPort;
  };
  app.get("/api/controller/info", async (req, res) => {
    try {
      const livePort = getActivePort();
      const liveHttpsPort = getActiveHttpsPort();
      const hasHttps = liveHttpsPort > 0;
      const preferHttp = String(req.query.protocol || "").toLowerCase() === "http";
      const detected = getLanIpv4Interfaces();
      const interfaces = detected.map((item) => {
        const httpUrl2 = `http://${item.address}:${livePort}/controller`;
        const httpsUrl2 = hasHttps ? `https://${item.address}:${liveHttpsPort}/controller` : "";
        return {
          name: item.name,
          address: item.address,
          url: hasHttps && !preferHttp ? httpsUrl2 : httpUrl2,
          httpUrl: httpUrl2,
          httpsUrl: httpsUrl2 || void 0
        };
      });
      const urls = interfaces.map((i) => i.url);
      const requestedIp = String(req.query.ip || "").trim();
      const isRequestedValid = requestedIp.length > 0 && isValidLanIpv4(requestedIp);
      const hostHeader = String(req.headers.host || "").split(":")[0].trim();
      const fallbackHost = isValidLanIpv4(hostHeader) ? hostHeader : "";
      const selectedIp = isRequestedValid ? requestedIp : interfaces[0]?.address || fallbackHost || "";
      const targetIp = selectedIp || "127.0.0.1";
      const httpUrl = `http://${targetIp}:${livePort}/controller`;
      const httpsUrl = hasHttps ? `https://${targetIp}:${liveHttpsPort}/controller` : "";
      const primaryUrl = hasHttps && !preferHttp ? httpsUrl : httpUrl;
      const qrDataUrl = await import_qrcode.default.toDataURL(primaryUrl, {
        width: 240,
        margin: 1,
        color: { dark: "#0d0e11", light: "#ffffff" }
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
        qrDataUrl
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.post("/api/controller/start", (_req, res) => {
    mouseBridge.start();
    broadcastControllerState();
    res.json({ ok: true, ...buildControllerState() });
  });
  app.post("/api/controller/stop", (_req, res) => {
    mouseBridge.stop();
    broadcastControllerState();
    res.json({ ok: true, ...buildControllerState() });
  });
  app.post("/api/controller/mode", (req, res) => {
    const nextMode = req.body?.mode === "studio" ? "studio" : "pc";
    mouseBridge.setMode(nextMode);
    broadcastControllerState();
    res.json({ ok: true, ...buildControllerState() });
  });
  app.post("/api/controller/release-all", (_req, res) => {
    mouseBridge.releaseAll();
    broadcastControllerState();
    res.json({ ok: true, ...buildControllerState() });
  });
  const handleControllerInputHttp = (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const result = applyControllerEvent(body);
      if (result.broadcast) broadcastControllerState();
      res.json({ ok: true, ...buildControllerState() });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
  app.post("/api/controller/input", handleControllerInputHttp);
  app.post("/api/controller/event", handleControllerInputHttp);
  app.get("/api/controller/config", (_req, res) => {
    res.json({
      ok: true,
      ...controllerConfig,
      loadedLayouts: loadedLayoutsSummary,
      httpsPort: getActiveHttpsPort(),
      httpPort: getActivePort()
    });
  });
  app.post("/api/controller/config", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.mouseDpi !== void 0) {
      controllerConfig.mouseDpi = Math.max(400, Math.min(2400, Math.round(Number(body.mouseDpi) || 1200)));
    }
    if (typeof body.pointerAcceleration === "boolean") {
      controllerConfig.pointerAcceleration = body.pointerAcceleration;
    }
    if (body.voice && typeof body.voice === "object") {
      const v = body.voice;
      controllerConfig.voice = {
        enablePhoneMic: v.enablePhoneMic !== false,
        language: typeof v.language === "string" ? v.language : "en-IN",
        commands: Array.isArray(v.commands) ? v.commands : controllerConfig.voice.commands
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
      loadedLayouts: loadedLayoutsSummary,
      httpsPort: getActiveHttpsPort()
    });
  });
  app.post("/api/controller/studio-layout", (req, res) => {
    const items = normalizeControllerStudioLayout(req.body?.items);
    controllerConfig.studioLayout = items;
    persistStudioLayoutToDisk(items);
    broadcastControllerConfig();
    broadcastStudioLayoutToStudio(items);
    res.json({ ok: true, studioLayout: items });
  });
  app.post("/api/controller/layouts", (req, res) => {
    const raw = req.body?.layouts;
    if (Array.isArray(raw)) {
      loadedLayoutsSummary = raw.slice(0, 40).map((it) => {
        const obj = it && typeof it === "object" ? it : {};
        return {
          id: String(obj.id || ""),
          name: String(obj.name || "").slice(0, 60),
          count: typeof obj.count === "number" ? obj.count : void 0
        };
      }).filter((it) => it.id && it.name);
      broadcastControllerConfig();
    }
    res.json({ ok: true, count: loadedLayoutsSummary.length });
  });
  app.post("/api/controller/voice", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    relayVoiceToStudio(body);
    res.json({ ok: true, delivered: studioSockets.size });
  });
  app.post("/api/controller/action", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    relayWorkspaceActionToStudio(body);
    res.json({ ok: true, delivered: studioSockets.size });
  });
  app.post("/api/controller/items", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.clearThumbs === true) {
      thumbCache.clear();
    }
    let listDirty = false;
    if (body.sheet && typeof body.sheet === "object") {
      const sh = body.sheet;
      const rawLayers = Array.isArray(sh.layers) ? sh.layers : [];
      const layers = rawLayers.slice(0, 300).map((item) => {
        const l = item && typeof item === "object" ? item : {};
        return {
          id: String(l.id || ""),
          name: String(l.name || "Layer").slice(0, 80),
          type: String(l.type || "image"),
          x: Math.max(-0.5, Math.min(1.5, Number(l.x) || 0)),
          y: Math.max(-0.5, Math.min(1.5, Number(l.y) || 0)),
          w: Math.max(5e-3, Math.min(2, Number(l.w) || 0.05)),
          h: Math.max(5e-3, Math.min(2, Number(l.h) || 0.05)),
          rotation: typeof l.rotation === "number" ? l.rotation : 0,
          isClipBox: Boolean(l.isClipBox),
          isShapeLayer: Boolean(l.isShapeLayer),
          hasPhoto: Boolean(l.hasPhoto),
          selected: Boolean(l.selected),
          selectOrder: typeof l.selectOrder === "number" ? l.selectOrder : void 0
        };
      }).filter((l) => l.id);
      const rawBoxCounts = sh.boxCounts && typeof sh.boxCounts === "object" ? sh.boxCounts : null;
      const boxCounts = rawBoxCounts ? {
        total: Math.max(0, Number(rawBoxCounts.total) || 0),
        portrait: Math.max(0, Number(rawBoxCounts.portrait) || 0),
        landscape: Math.max(0, Number(rawBoxCounts.landscape) || 0)
      } : void 0;
      controllerWorkspace.sheet = {
        id: String(sh.id || ""),
        title: String(sh.title || "Sheet").slice(0, 80),
        workWidth: Math.max(1, Number(sh.workWidth) || 36),
        workHeight: Math.max(1, Number(sh.workHeight) || 12),
        layers,
        ...boxCounts ? { boxCounts } : {}
      };
    }
    if (Array.isArray(body.images)) {
      listDirty = true;
      controllerWorkspace.images = body.images.slice(0, 2e3).map((item) => {
        const im = item && typeof item === "object" ? item : {};
        const orient = im.orientation === "portrait" || im.orientation === "square" ? im.orientation : "landscape";
        const border = im.border === "red" || im.border === "yellow" ? im.border : "normal";
        return {
          id: String(im.id || ""),
          name: String(im.name || "").slice(0, 120),
          width: Number(im.width) || 0,
          height: Number(im.height) || 0,
          orientation: orient,
          border,
          isUsed: Boolean(im.isUsed),
          isSelected: Boolean(im.isSelected),
          serverDir: typeof im.serverDir === "string" ? im.serverDir : void 0
        };
      }).filter((im) => im.id);
    }
    if (Array.isArray(body.layouts)) {
      listDirty = true;
      controllerWorkspace.layouts = body.layouts.slice(0, 400).map((item) => {
        const lo = item && typeof item === "object" ? item : {};
        return {
          id: String(lo.id || ""),
          name: String(lo.name || "").slice(0, 100),
          totalSlots: Number(lo.totalSlots) || 0,
          portraitCount: Number(lo.portraitCount) || 0,
          landscapeCount: Number(lo.landscapeCount) || 0
        };
      }).filter((lo) => lo.id);
    }
    if (Array.isArray(body.psds)) {
      listDirty = true;
      controllerWorkspace.psds = body.psds.slice(0, 400).map((item) => {
        const ps = item && typeof item === "object" ? item : {};
        return {
          id: String(ps.id || ""),
          name: String(ps.name || "").slice(0, 100),
          totalSlots: Number(ps.totalSlots) || 0,
          portraitCount: Number(ps.portraitCount) || 0,
          landscapeCount: Number(ps.landscapeCount) || 0
        };
      }).filter((ps) => ps.id);
    }
    if (Array.isArray(body.selectedLayerIds)) {
      controllerWorkspace.selectedLayerIds = body.selectedLayerIds.map(String);
    }
    if (Array.isArray(body.selectedPhotoIds)) {
      controllerWorkspace.selectedPhotoIds = body.selectedPhotoIds.map(String);
    }
    controllerWorkspace.version += 1;
    if (listDirty) controllerWorkspace.listVersion += 1;
    broadcastToSet(
      controllerSockets,
      JSON.stringify({
        t: "ws_items_sync",
        version: controllerWorkspace.version,
        listVersion: controllerWorkspace.listVersion,
        listDirty,
        sheet: controllerWorkspace.sheet,
        selectedLayerIds: controllerWorkspace.selectedLayerIds,
        selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
        previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null
      })
    );
    res.json({ ok: true, version: controllerWorkspace.version, listVersion: controllerWorkspace.listVersion });
  });
  app.get("/api/controller/items", (_req, res) => {
    const images = controllerWorkspace.images.map((im) => ({
      id: im.id,
      name: im.name,
      width: im.width,
      height: im.height,
      orientation: im.orientation,
      border: im.border,
      isUsed: im.isUsed,
      isSelected: im.isSelected,
      thumbUrl: `/api/controller/thumb?type=image&id=${encodeURIComponent(im.id)}`
    }));
    const layouts = controllerWorkspace.layouts.map((lo) => ({
      ...lo,
      thumbUrl: `/api/controller/thumb?type=layout&id=${encodeURIComponent(lo.id)}`
    }));
    const psds = controllerWorkspace.psds.map((ps) => ({
      ...ps,
      thumbUrl: `/api/controller/thumb?type=psd&id=${encodeURIComponent(ps.id)}`
    }));
    let usedCount = 0;
    for (const im of controllerWorkspace.images) if (im.isUsed) usedCount++;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      version: controllerWorkspace.version,
      listVersion: controllerWorkspace.listVersion,
      studioConnected: studioSockets.size > 0,
      sheet: controllerWorkspace.sheet,
      previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
      selectedLayerIds: controllerWorkspace.selectedLayerIds,
      selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
      counts: {
        totalImages: images.length,
        used: usedCount,
        unused: images.length - usedCount,
        layouts: layouts.length,
        psds: psds.length
      },
      images,
      layouts,
      psds
    });
  });
  app.post("/api/controller/thumb", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const type = String(body.type || "");
    const id = String(body.id || "");
    const key = String(body.key || (type && id ? `${type}:${id}` : ""));
    const jpeg = String(body.jpeg || "");
    const ok = storeThumbDataUrl(key, jpeg);
    if (!ok) {
      const pending = pendingThumbReqs.get(key);
      if (pending) {
        clearTimeout(pending.timer);
        pendingThumbReqs.delete(key);
        pending.resolve(null);
      }
    }
    res.json({ ok });
  });
  app.get("/api/controller/thumb", async (req, res) => {
    const rawType = String(req.query.type || "");
    const id = String(req.query.id || "").trim();
    if (!id || rawType !== "image" && rawType !== "layout" && rawType !== "psd") {
      res.status(400).type("image/svg+xml").send(resolvePlaceholderSvg("Invalid", "#ef4444"));
      return;
    }
    const key = `${rawType}:${id}`;
    const cached = thumbCache.get(key);
    if (cached) {
      cached.ts = Date.now();
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(cached.buf);
      return;
    }
    let buf = null;
    if (studioSockets.size > 0) {
      let pending = pendingThumbReqs.get(key);
      if (!pending) {
        let resolveFn;
        const promise = new Promise((resolve) => {
          resolveFn = resolve;
        });
        const timer = setTimeout(() => {
          pendingThumbReqs.delete(key);
          resolveFn(null);
        }, 4500);
        pending = { promise, resolve: resolveFn, timer };
        pendingThumbReqs.set(key, pending);
        broadcastToSet(studioSockets, JSON.stringify({ t: "thumb_req", key, type: rawType, id }));
      }
      buf = await pending.promise;
    }
    if (buf) {
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(buf);
      return;
    }
    if (rawType === "image") {
      const meta = controllerWorkspace.images.find((im) => im.id === id);
      if (meta?.serverDir && meta.name) {
        const resolved = import_node_path.default.resolve(meta.serverDir, meta.name);
        if (resolved.startsWith(import_node_path.default.resolve(meta.serverDir)) && import_node_fs.default.existsSync(resolved)) {
          res.setHeader("Cache-Control", "public, max-age=300");
          res.sendFile(resolved);
          return;
        }
      }
    }
    const label = rawType === "layout" ? "LAYOUT" : rawType === "psd" ? "PSD" : "PHOTO";
    const accent = rawType === "layout" ? "#e5a93c" : rawType === "psd" ? "#38bdf8" : "#3f3f46";
    res.setHeader("Cache-Control", "no-store");
    res.type("image/svg+xml").send(resolvePlaceholderSvg(label, accent));
  });
  app.post("/api/controller/preview", (req, res) => {
    const jpeg = String(req.body?.jpeg || "");
    if (jpeg.startsWith("data:image/jpeg;base64,") && jpeg.length < 4e5) {
      latestPreviewJpeg = jpeg;
      previewVersion += 1;
      broadcastToSet(
        controllerSockets,
        JSON.stringify({
          t: "preview",
          previewUrl: `/api/controller/preview.jpg?v=${previewVersion}`,
          jpeg
        })
      );
    }
    res.json({ ok: true, previewVersion });
  });
  app.get("/api/controller/preview.jpg", (_req, res) => {
    const prefix = "data:image/jpeg;base64,";
    if (!latestPreviewJpeg.startsWith(prefix)) {
      res.setHeader("Cache-Control", "no-store");
      res.type("image/svg+xml").send(resolvePlaceholderSvg("No Sheet", "#3f3f46"));
      return;
    }
    try {
      const buf = Buffer.from(latestPreviewJpeg.slice(prefix.length), "base64");
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "no-store");
      res.send(buf);
    } catch {
      res.status(500).end();
    }
  });
  app.get("/api/controller/preview", (_req, res) => {
    res.json({
      jpeg: latestPreviewJpeg || null,
      previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null
    });
  });
  if (isProd) {
    const baseDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
    const distPath = import_node_fs.default.existsSync(import_node_path.default.resolve(baseDir, "../dist")) ? import_node_path.default.resolve(baseDir, "../dist") : import_node_path.default.resolve(process.cwd(), "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(import_node_path.default.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const httpServer = import_node_http.default.createServer(app);
  httpServerRef = httpServer;
  const wss = new import_ws.WebSocketServer({ noServer: true });
  const handleWsUpgrade = (req, socket, head) => {
    try {
      const parsed = new URL(req.url || "/", "http://127.0.0.1");
      if (parsed.pathname !== "/ws/controller") return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } catch {
      socket.destroy();
    }
  };
  httpServer.on("upgrade", handleWsUpgrade);
  const heartbeat = setInterval(() => {
    for (const sock of wss.clients) {
      if (wsAlive.get(sock) === false) {
        try {
          sock.terminate();
        } catch {
        }
        continue;
      }
      wsAlive.set(sock, false);
      try {
        sock.ping();
      } catch {
      }
    }
  }, 15e3);
  wss.on("close", () => {
    clearInterval(heartbeat);
  });
  wss.on("connection", (sock, req) => {
    const reqUrl = new URL(req.url || "/ws/controller", "http://127.0.0.1");
    const role = reqUrl.searchParams.get("role") || "phone";
    wsAlive.set(sock, true);
    if (role === "studio") {
      studioSockets.add(sock);
      try {
        sock.send(JSON.stringify({ t: "state", ...buildControllerState() }));
      } catch {
      }
      broadcastControllerState();
      sock.on("pong", () => wsAlive.set(sock, true));
      sock.on("message", (raw) => {
        wsAlive.set(sock, true);
        try {
          const msg = JSON.parse(String(raw));
          if (msg.t === "ping" && sock.readyState === import_ws.WebSocket.OPEN) {
            sock.send(JSON.stringify({ t: "state", ...buildControllerState() }));
          } else if (msg.t === "thumb_data" && typeof msg.key === "string") {
            const ok = typeof msg.jpeg === "string" && storeThumbDataUrl(msg.key, msg.jpeg);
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
        }
      });
      const onStudioClose = () => {
        studioSockets.delete(sock);
        broadcastControllerState();
      };
      sock.on("close", onStudioClose);
      sock.on("error", onStudioClose);
      return;
    }
    controllerSockets.add(sock);
    if (!mouseBridge.getStatus().running) {
      mouseBridge.start();
    }
    try {
      sock.send(JSON.stringify({ t: "state", ...buildControllerState() }));
      sock.send(
        JSON.stringify({
          t: "config",
          ...controllerConfig,
          loadedLayouts: loadedLayoutsSummary,
          httpsPort: getActiveHttpsPort()
        })
      );
      sock.send(
        JSON.stringify({
          t: "ws_items_sync",
          version: controllerWorkspace.version,
          listVersion: controllerWorkspace.listVersion,
          listDirty: true,
          sheet: controllerWorkspace.sheet,
          selectedLayerIds: controllerWorkspace.selectedLayerIds,
          selectedPhotoIds: controllerWorkspace.selectedPhotoIds,
          previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null
        })
      );
      if (latestPreviewJpeg) {
        sock.send(
          JSON.stringify({
            t: "preview",
            previewUrl: previewVersion > 0 ? `/api/controller/preview.jpg?v=${previewVersion}` : null,
            jpeg: latestPreviewJpeg
          })
        );
      }
    } catch {
    }
    broadcastControllerState();
    sock.on("pong", () => {
      wsAlive.set(sock, true);
    });
    sock.on("message", (raw) => {
      wsAlive.set(sock, true);
      try {
        const msg = JSON.parse(String(raw));
        if (msg.t === "ping") {
          if (sock.readyState === import_ws.WebSocket.OPEN) {
            sock.send(JSON.stringify({ t: "state", ...buildControllerState() }));
          }
          return;
        }
        const { broadcast } = applyControllerEvent(msg);
        if (broadcast) broadcastControllerState();
      } catch {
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
        mouseBridge.releaseAll();
      }
      broadcastControllerState();
    };
    sock.on("close", handleDisconnect);
    sock.on("error", handleDisconnect);
  });
  let closed = false;
  const closeServerCleanly = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    try {
      mouseBridge.releaseAll();
    } catch {
    }
    try {
      for (const sock of wss.clients) {
        try {
          sock.terminate();
        } catch {
        }
      }
      wss.close();
    } catch {
    }
    try {
      const s = httpServer;
      s.closeAllConnections?.();
      httpServer.close();
    } catch {
    }
    try {
      if (httpsServerRef) {
        const hs = httpsServerRef;
        hs.closeAllConnections?.();
        httpsServerRef.close();
      }
    } catch {
    }
  };
  const serverGlobals = globalThis;
  serverGlobals.__rapidCloseServer = closeServerCleanly;
  const startHttpsCompanion = async (baseHttpPort) => {
    try {
      const lanIps = getLanIpv4Interfaces().map((i) => i.address);
      const creds = await ensureSelfSignedCert(lanIps);
      if (!creds) return;
      const httpsServer = import_node_https.default.createServer({ key: creds.key, cert: creds.cert }, app);
      httpsServerRef = httpsServer;
      httpsServer.on("upgrade", handleWsUpgrade);
      const listenHttps = (candidate, maxPort = 3999) => {
        const onErr = (err) => {
          httpsServer.off("error", onErr);
          if (err && (err.code === "EADDRINUSE" || err.code === "EACCES")) {
            if (candidate > 0 && candidate < maxPort) {
              listenHttps(candidate + 1, maxPort);
              return;
            }
            if (candidate !== 0) {
              listenHttps(0, maxPort);
              return;
            }
          }
          console.warn("[Controller HTTPS] Listen error:", err.message);
        };
        httpsServer.once("error", onErr);
        httpsServer.listen(candidate, "0.0.0.0", () => {
          httpsServer.off("error", onErr);
          const addr = httpsServer.address();
          actualHttpsPort = addr && typeof addr === "object" && typeof addr.port === "number" ? addr.port : candidate;
          serverGlobals.__rapidHttpsPort = actualHttpsPort;
          console.log(`RapidAlbum Studio HTTPS Controller running on https://0.0.0.0:${actualHttpsPort}/controller`);
          broadcastControllerConfig();
        });
      };
      const startCandidate = baseHttpPort >= 1024 && baseHttpPort < 3999 ? baseHttpPort + 1 : 3443;
      listenHttps(startCandidate, 3999);
    } catch (err) {
      console.warn("[Controller HTTPS] Companion skipped:", err instanceof Error ? err.message : err);
    }
  };
  const listenWithFallback = (candidatePort, maxPort = 3999) => {
    const onError = (err) => {
      httpServer.off("error", onError);
      if (err && (err.code === "EADDRINUSE" || err.code === "EACCES")) {
        if (candidatePort > 0 && candidatePort < maxPort) {
          listenWithFallback(candidatePort + 1, maxPort);
          return;
        }
        if (candidatePort !== 0) {
          listenWithFallback(0, maxPort);
          return;
        }
      }
      console.error("Server listen error:", err);
    };
    httpServer.once("error", onError);
    httpServer.listen(candidatePort, "0.0.0.0", () => {
      httpServer.off("error", onError);
      const addr = httpServer.address();
      actualPort = addr && typeof addr === "object" && typeof addr.port === "number" ? addr.port : candidatePort;
      process.env.PORT = String(actualPort);
      serverGlobals.__rapidActivePort = actualPort;
      console.log(`RapidAlbum Studio server running on http://0.0.0.0:${actualPort}`);
      void startHttpsCompanion(actualPort);
    });
  };
  listenWithFallback(PORT, 3999);
  process.once("SIGTERM", closeServerCleanly);
  process.once("SIGINT", closeServerCleanly);
}
createApp();
