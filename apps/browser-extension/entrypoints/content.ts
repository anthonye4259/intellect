import {
  detectComplexJargon,
  extractPageContext,
  getSocialPostSelectors,
  isSocialFeedUrl,
  type ExtractedPageContext,
} from '@intellect/context-extraction';
import type {
  AnalysisResult,
  PageChatCitation,
  PageConversationTurn,
  PersonalizedInsight,
  ContactSuggestion,
  SelectionExplanation,
} from '@intellect/intelligence-engine';
import type { AgentActionProposal } from '@intellect/action-engine';
import type { SavedInsight, WorkspaceItem, WorkspaceItemKind } from '@intellect/personal-memory';
import { mayAnalyzeUrl } from '@intellect/privacy';
import type { ContentCommand, RuntimeResponse } from '../lib/messages';
import { sendRuntimeMessage } from '../lib/messages';
import { getSettings, type AppSettings } from '../lib/storage';

const CSS = `
  :host { all: initial; color-scheme: light dark; }
  *, *::before, *::after { box-sizing: border-box; }
  button { font: inherit; }
  .ia-launcher {
    position: fixed; right: 18px; bottom: 18px; z-index: 2147483646;
    width: 46px; height: 46px; border: 0; border-radius: 15px; cursor: pointer;
    display: grid; place-items: center; color: #f6f0e7; font: 600 23px/1 ui-sans-serif, system-ui;
    background: linear-gradient(145deg, #2c2925, #11100e); box-shadow: 0 12px 36px rgba(21,18,14,.28), inset 0 1px rgba(255,255,255,.14);
    transition: transform .18s ease, box-shadow .18s ease; user-select: none;
  }
  .ia-launcher:hover { transform: translateY(-2px); box-shadow: 0 16px 42px rgba(21,18,14,.34), inset 0 1px rgba(255,255,255,.14); }
  .ia-launcher:focus-visible, button:focus-visible { outline: 3px solid rgba(168,125,71,.38); outline-offset: 3px; }
  .ia-dot { position: absolute; width: 8px; height: 8px; right: -1px; top: -1px; border-radius: 50%; background: #b27a3d; border: 2px solid Canvas; }
  .ia-marker-layer { position: fixed; inset: 0; z-index: 2147483645; pointer-events: none; }
  .ia-marker {
    position: fixed; pointer-events: auto; width: 20px; height: 20px; border: 2px solid Canvas;
    border-radius: 999px; padding: 0; cursor: pointer; background: #b87935; color: white;
    box-shadow: 0 4px 14px rgba(48,34,20,.28); font: 800 10px/1 ui-sans-serif, system-ui;
    transform: translate(-50%, -50%); transition: transform .15s ease, opacity .15s ease;
  }
  .ia-marker:hover { transform: translate(-50%, -50%) scale(1.14); }
  .ia-marker[data-urgency="now"] { background: #b84a3c; }
  .ia-marker[data-urgency="watch"] { background: #66736a; }
  .ia-inline-signal {
    position: fixed; pointer-events: auto; width: min(320px, calc(100vw - 28px));
    border: 1px solid rgba(0, 113, 227, .18); border-left: 3px solid #0071e3;
    border-radius: 12px; padding: 9px 11px; cursor: pointer; text-align: left;
    color: #1d1d1f; background: rgba(255,255,255,.96); box-shadow: 0 8px 26px rgba(0,0,0,.16);
    backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    font: 12px/1.35 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .ia-inline-signal:hover { box-shadow: 0 10px 30px rgba(0,0,0,.2); }
  .ia-inline-signal strong { display: block; margin-bottom: 2px; font-size: 11px; }
  .ia-inline-signal span { display: block; color: #6e6e73; }
  .ia-jargon-signal { border-left-color: #34a853; }
  .ia-panel {
    position: fixed; top: 14px; right: 14px; bottom: 14px; z-index: 2147483647;
    width: min(390px, calc(100vw - 28px)); border: 1px solid rgba(92,76,57,.16); border-radius: 22px;
    color: #26221d; background: rgba(250,248,244,.98); box-shadow: 0 24px 80px rgba(35,29,22,.24);
    font: 14px/1.5 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    transform: translateX(calc(100% + 24px)); opacity: 0; transition: transform .24s cubic-bezier(.2,.8,.2,1), opacity .2s;
    display: flex; flex-direction: column; overflow: hidden;
  }
  .ia-panel[data-open="true"] { transform: translateX(0); opacity: 1; }
  .ia-header { height: 66px; display: flex; align-items: center; gap: 11px; padding: 0 17px; border-bottom: 1px solid rgba(82,68,50,.12); flex: 0 0 auto; }
  .ia-mark { width: 32px; height: 32px; border-radius: 10px; background: #1d1a17; color: #f7f1e7; display: grid; place-items: center; font-size: 17px; }
  .ia-title { min-width: 0; flex: 1; }
  .ia-title strong { display: block; font-size: 14px; letter-spacing: -.01em; }
  .ia-title span { display: block; color: #7b7166; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ia-icon-btn { border: 0; background: transparent; color: #81766b; width: 34px; height: 34px; border-radius: 10px; cursor: pointer; font-size: 18px; }
  .ia-icon-btn:hover { background: rgba(70,57,43,.07); color: #28231e; }
  .ia-body { overflow: auto; padding: 18px; flex: 1; scrollbar-width: thin; }
  .ia-kicker { color: #9a6730; font-size: 10px; font-weight: 750; letter-spacing: .11em; text-transform: uppercase; margin-bottom: 7px; }
  .ia-hero { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 17px; }
  .ia-score { width: 52px; height: 52px; border-radius: 50%; flex: 0 0 auto; display: grid; place-items: center; font-size: 14px; font-weight: 700; background: conic-gradient(#9e6a32 var(--score), #e8e2d9 0); position: relative; }
  .ia-score::before { content: ''; position: absolute; inset: 5px; border-radius: 50%; background: #faf8f4; }
  .ia-score span { position: relative; }
  .ia-hero h2 { font: 600 20px/1.16 ui-serif, Georgia, serif; letter-spacing: -.02em; margin: 1px 0 7px; color: #221f1b; }
  .ia-hero p, .ia-muted { margin: 0; color: #6f665d; }
  .ia-card { border: 1px solid rgba(90,72,52,.14); border-radius: 16px; background: #fffefa; padding: 14px; margin: 11px 0; box-shadow: 0 3px 12px rgba(70,55,36,.035); }
  .ia-context-card { border: 1px solid rgba(90,72,52,.14); border-radius: 16px; background: #f5f1ea; padding: 13px; margin: 12px 0 14px; }
  .ia-context-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .ia-context-heading .ia-kicker { margin: 0 0 3px; }
  .ia-context-heading strong { display: block; color: #332d27; font-size: 13px; }
  .ia-context-type { border-radius: 999px; padding: 4px 7px; color: #80603d; background: #eadbc8; font-size: 9px; text-transform: capitalize; }
  .ia-context-meta { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 10px; }
  .ia-context-meta span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: 999px; padding: 3px 7px; color: #6d6258; background: #fffefa; font-size: 9px; }
  .ia-page-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 11px; padding-top: 10px; border-top: 1px solid rgba(90,72,52,.11); }
  .ia-card-top { display: flex; gap: 9px; align-items: center; margin-bottom: 8px; }
  .ia-badge { color: #8b5f30; background: #f5eadc; border-radius: 999px; padding: 3px 7px; font-size: 9px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; }
  .ia-card h3 { font-size: 14px; line-height: 1.3; margin: 0; color: #29241f; }
  .ia-card p { margin: 8px 0; color: #5c544b; }
  .ia-quote { border-left: 2px solid #d6b78f; padding-left: 10px; color: #7a6e63 !important; font: italic 12px/1.5 ui-serif, Georgia, serif; }
  .ia-action { color: #4a4138 !important; font-size: 12px; background: #f5f1ea; border-radius: 9px; padding: 8px 9px; }
  .ia-agent { margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(90,72,52,.11); }
  .ia-agent-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; color: #655b51; font-size: 10px; font-weight: 750; text-transform: uppercase; letter-spacing: .07em; }
  .ia-agent-item { border: 1px solid rgba(90,72,52,.12); border-radius: 11px; padding: 9px; margin-top: 7px; background: #fbf8f3; }
  .ia-agent-item strong { display: block; color: #332d27; font-size: 12px; }
  .ia-agent-item p { margin: 3px 0 8px; font-size: 11px; }
  .ia-risk { font-size: 9px; color: #7a6d61; }
  .ia-agent-confirm { padding: 8px; margin-top: 7px; border-radius: 8px; background: #fff1d9; color: #6d4b24; font-size: 10px; }
  .ia-impact { color: #38312b !important; border-left: 3px solid #b87935; padding: 8px 10px; background: #fbf4e9; border-radius: 0 9px 9px 0; }
  .ia-meta { display: flex; flex-wrap: wrap; gap: 5px; margin: 9px 0; }
  .ia-meta span { border-radius: 999px; padding: 3px 7px; background: #eee8df; color: #6d6258; font-size: 9px; }
  .ia-confidence { color: #82766b; font-size: 10px; }
  .ia-row { display: flex; gap: 7px; align-items: center; flex-wrap: wrap; margin-top: 11px; }
  .ia-button { border: 0; border-radius: 10px; padding: 8px 11px; cursor: pointer; background: #28231e; color: #fffaf2; font-size: 11px; font-weight: 650; }
  .ia-button:hover { background: #151310; }
  .ia-button.secondary { background: #f0ebe3; color: #51483f; }
  .ia-button.secondary:hover { background: #e7dfd4; }
  .ia-button.ghost { background: transparent; color: #807268; padding-inline: 7px; }
  .ia-divider { height: 1px; background: rgba(82,68,50,.1); margin: 17px 0; }
  .ia-status { padding: 10px 12px; border-radius: 11px; color: #695f55; background: #f2eee8; font-size: 11px; margin: 12px 0; }
  .ia-status.warning { background: #fff4df; color: #7b562d; }
  .ia-chat-shell { flex: 0 0 auto; border-top: 1px solid rgba(82,68,50,.12); padding: 10px 12px 11px; background: rgba(250,248,244,.98); }
  .ia-chat-prompts { display: flex; gap: 5px; overflow-x: auto; padding-bottom: 7px; scrollbar-width: none; }
  .ia-chat-prompts::-webkit-scrollbar { display: none; }
  .ia-chat-prompt { flex: 0 0 auto; border: 1px solid rgba(90,72,52,.13); border-radius: 999px; padding: 5px 8px; cursor: pointer; color: #675b50; background: #f3eee7; font-size: 9px; }
  .ia-chat-form { display: flex; align-items: flex-end; gap: 7px; border: 1px solid rgba(90,72,52,.17); border-radius: 13px; padding: 7px; background: #fffefa; }
  .ia-chat-form textarea { flex: 1; min-height: 32px; max-height: 92px; resize: none; border: 0; outline: 0; padding: 6px 5px; color: #2a251f; background: transparent; font: 12px/1.4 ui-sans-serif, system-ui; }
  .ia-chat-send { flex: 0 0 auto; width: 32px; height: 32px; border: 0; border-radius: 10px; cursor: pointer; background: #28231e; color: #fffaf2; font-size: 15px; }
  .ia-chat-send:disabled { cursor: wait; opacity: .55; }
  .ia-chat-note { display: block; padding: 5px 3px 0; color: #8a7e72; font-size: 8px; }
  .ia-chat-thread { border-top: 1px solid rgba(82,68,50,.1); margin-top: 18px; padding-top: 15px; }
  .ia-chat-thread h2 { margin: 0 0 12px; color: #2d2721; font: 600 17px/1.2 ui-serif, Georgia, serif; }
  .ia-chat-message { margin: 9px 0; }
  .ia-chat-message[data-role="user"] { display: flex; justify-content: flex-end; }
  .ia-chat-bubble { max-width: 92%; border-radius: 14px; padding: 10px 11px; white-space: pre-wrap; overflow-wrap: anywhere; color: #4f473f; background: #f0ebe3; font-size: 12px; }
  .ia-chat-message[data-role="assistant"] .ia-chat-bubble { max-width: 100%; color: #312b25; background: #fffefa; border: 1px solid rgba(90,72,52,.13); }
  .ia-chat-source { display: block; width: 100%; margin-top: 7px; border: 0; border-left: 2px solid #d6b78f; padding: 5px 0 5px 8px; color: #776b60; background: transparent; cursor: pointer; text-align: left; font: italic 10px/1.45 ui-serif, Georgia, serif; }
  .ia-chat-source:hover { color: #4f453b; background: rgba(214,183,143,.12); }
  .ia-chat-meta { margin-top: 7px; color: #8a7e72; font-size: 8px; }
  .ia-chat-followups { display: flex; flex-wrap: wrap; gap: 5px; margin: 8px 0 2px; }
  .ia-chat-followups button { border: 1px solid rgba(90,72,52,.13); border-radius: 999px; padding: 5px 8px; cursor: pointer; color: #6d5d4d; background: transparent; font-size: 9px; text-align: left; }
  .ia-empty { min-height: 70%; display: grid; place-items: center; text-align: center; padding: 32px 12px; }
  .ia-empty-inner { max-width: 280px; }
  .ia-empty-icon { width: 50px; height: 50px; border-radius: 16px; margin: 0 auto 14px; display: grid; place-items: center; background: #eee8df; font-size: 22px; }
  .ia-empty h2 { font: 600 21px/1.2 ui-serif, Georgia, serif; margin: 0 0 8px; color: #28231e; }
  .ia-empty p { color: #746a60; margin: 0 0 17px; }
  .ia-spinner { width: 25px; height: 25px; margin: 0 auto 15px; border-radius: 50%; border: 2px solid #e2d9ce; border-top-color: #8d6237; animation: ia-spin .8s linear infinite; }
  @keyframes ia-spin { to { transform: rotate(360deg); } }
  .ia-selection-chip { position: fixed; z-index: 2147483647; border: 0; border-radius: 10px; padding: 7px 10px; background: #1d1a17; color: #fff8ef; box-shadow: 0 8px 25px rgba(0,0,0,.24); cursor: pointer; font: 600 11px/1 ui-sans-serif, system-ui; }
  .ia-selection { white-space: pre-wrap; border-left: 2px solid #d3b083; padding: 10px 0 10px 12px; color: #5f554b; font: italic 13px/1.55 ui-serif, Georgia, serif; margin-bottom: 16px; }
  .ia-term-list { display: grid; gap: 8px; margin: 8px 0 0; padding: 0; list-style: none; }
  .ia-term-list li { color: #5c544b; font-size: 12px; line-height: 1.45; }
  .ia-term-list strong { color: #29241f; }
  @media (prefers-color-scheme: dark) {
    .ia-panel { color: #ece7df; background: rgba(28,26,23,.985); border-color: rgba(255,255,255,.1); }
    .ia-header { border-color: rgba(255,255,255,.08); } .ia-title span, .ia-muted { color: #a9a097; }
    .ia-icon-btn { color: #aba198; } .ia-icon-btn:hover { background: rgba(255,255,255,.07); color: #fff; }
    .ia-hero h2, .ia-card h3, .ia-empty h2 { color: #f3eee7; } .ia-hero p, .ia-card p, .ia-empty p { color: #aaa198; }
    .ia-score { background: conic-gradient(#c99356 var(--score), #47413b 0); } .ia-score::before { background: #1c1a17; }
    .ia-card { background: #24211e; border-color: rgba(255,255,255,.09); box-shadow: none; }
    .ia-context-card { background: #302c27; border-color: rgba(255,255,255,.09); } .ia-context-heading strong { color: #eee8e0; } .ia-context-type { color: #e1c399; background: #4a3c2d; } .ia-context-meta span { color: #c9beb3; background: #24211e; } .ia-page-actions { border-color: rgba(255,255,255,.08); }
    .ia-quote { color: #b7ada2 !important; } .ia-action, .ia-status { color: #c2b8ad !important; background: #312d29; }
    .ia-agent { border-color: rgba(255,255,255,.08); } .ia-agent-item { background: #2d2925; border-color: rgba(255,255,255,.08); } .ia-agent-item strong { color: #eee8e0; } .ia-agent-confirm { background: #463721; color: #f0d5ad; }
    .ia-impact { color: #ddd3c8 !important; background: #302a24; } .ia-meta span { background: #39332e; color: #c9beb3; }
    .ia-button { background: #eee7dd; color: #201d19; } .ia-button.secondary { background: #37322d; color: #d6cdc3; }
    .ia-empty-icon { background: #302c27; } .ia-divider { background: rgba(255,255,255,.08); }
    .ia-chat-shell { background: rgba(28,26,23,.985); border-color: rgba(255,255,255,.08); }
    .ia-chat-prompt, .ia-chat-bubble { background: #312d29; border-color: rgba(255,255,255,.08); color: #c9beb3; }
    .ia-chat-form, .ia-chat-message[data-role="assistant"] .ia-chat-bubble { background: #24211e; border-color: rgba(255,255,255,.09); color: #e5ddd4; }
    .ia-chat-form textarea { color: #eee8e0; } .ia-chat-send { background: #eee7dd; color: #201d19; }
    .ia-chat-thread h2 { color: #f3eee7; } .ia-chat-source, .ia-chat-meta, .ia-chat-note { color: #a9a097; }
    .ia-chat-followups button { border-color: rgba(255,255,255,.1); color: #c9beb3; }
    .ia-inline-signal { color: #f5f5f7; background: rgba(44,44,46,.96); border-color: rgba(41,151,255,.3); }
    .ia-inline-signal span { color: #98989d; }
  }
  @media (prefers-reduced-motion: reduce) { .ia-panel, .ia-launcher { transition: none; } .ia-spinner { animation-duration: 1.5s; } }

  /* Quiet, system-native visual language: one primary action, progressive disclosure for the rest. */
  :host {
    --ia-blue: #0071e3;
    --ia-blue-soft: #e8f2ff;
    --ia-bg: #f5f5f7;
    --ia-surface: #ffffff;
    --ia-ink: #1d1d1f;
    --ia-muted: #6e6e73;
    --ia-line: rgba(0, 0, 0, .10);
    --ia-soft-line: rgba(0, 0, 0, .06);
  }
  .ia-launcher {
    width: 44px; height: 44px; right: 20px; bottom: 20px; border-radius: 14px;
    color: #fff; background: var(--ia-ink); box-shadow: 0 8px 24px rgba(0,0,0,.18);
  }
  .ia-launcher:hover { box-shadow: 0 10px 28px rgba(0,0,0,.22); }
  .ia-launcher:focus-visible, button:focus-visible { outline-color: rgba(0,113,227,.45); }
  .ia-dot { background: var(--ia-blue); }
  .ia-panel {
    top: 12px; right: 12px; bottom: 12px; width: min(392px, calc(100vw - 24px));
    border: 1px solid var(--ia-line); border-radius: 18px; color: var(--ia-ink);
    background: color-mix(in srgb, var(--ia-bg) 94%, transparent); box-shadow: 0 18px 55px rgba(0,0,0,.18);
    backdrop-filter: blur(22px); -webkit-backdrop-filter: blur(22px);
  }
  .ia-header { height: 58px; padding: 0 15px; border-color: var(--ia-soft-line); }
  .ia-mark { width: 30px; height: 30px; border-radius: 9px; color: #fff; background: var(--ia-ink); font-size: 15px; }
  .ia-title strong { color: var(--ia-ink); font-size: 13px; }
  .ia-title span, .ia-muted { color: var(--ia-muted); }
  .ia-icon-btn { color: var(--ia-muted); border-radius: 9px; }
  .ia-icon-btn:hover { color: var(--ia-ink); background: var(--ia-soft-line); }
  .ia-body { padding: 17px 16px; }
  .ia-kicker { color: var(--ia-blue); font-size: 9px; letter-spacing: .09em; }
  .ia-hero { gap: 12px; margin-bottom: 15px; }
  .ia-hero h2, .ia-empty h2, .ia-chat-thread h2 { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif; color: var(--ia-ink); }
  .ia-hero h2 { font-size: 19px; letter-spacing: -.025em; }
  .ia-hero p, .ia-card p, .ia-empty p { color: var(--ia-muted); }
  .ia-score { width: 48px; height: 48px; background: conic-gradient(var(--ia-blue) var(--score), #dfe4ea 0); }
  .ia-score::before { background: var(--ia-bg); }
  .ia-card, .ia-context-card { border-color: var(--ia-line); border-radius: 14px; background: var(--ia-surface); box-shadow: 0 2px 10px rgba(0,0,0,.035); }
  .ia-card { padding: 14px; margin: 10px 0; }
  .ia-context-card { padding: 12px; margin: 10px 0 13px; }
  .ia-context-heading strong, .ia-card h3 { color: var(--ia-ink); }
  .ia-context-type { color: var(--ia-blue); background: var(--ia-blue-soft); }
  .ia-context-meta span, .ia-meta span { color: var(--ia-muted); background: var(--ia-bg); }
  .ia-page-actions { border-color: var(--ia-soft-line); }
  .ia-card-top { margin-bottom: 7px; }
  .ia-badge { color: var(--ia-blue); background: var(--ia-blue-soft); }
  .ia-quote { border-color: #b8d8ff; color: var(--ia-muted) !important; }
  .ia-action { color: var(--ia-ink) !important; background: var(--ia-bg); }
  .ia-impact { color: var(--ia-ink) !important; border-color: var(--ia-blue); background: var(--ia-blue-soft); }
  .ia-contact-card { border: 1px solid var(--ia-line); border-radius: 14px; background: var(--ia-surface); padding: 14px; margin: 12px 0; }
  .ia-contact-card h3 { margin: 0; color: var(--ia-ink); font-size: 14px; }
  .ia-contact-subtitle { margin: 4px 0 10px; color: var(--ia-muted); font-size: 10px; }
  .ia-contact-item { border-top: 1px solid var(--ia-soft-line); padding-top: 11px; margin-top: 11px; }
  .ia-contact-item:first-of-type { border-top: 0; padding-top: 0; margin-top: 0; }
  .ia-contact-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ia-contact-head strong { color: var(--ia-ink); font-size: 13px; }
  .ia-contact-action { border-radius: 999px; padding: 3px 7px; color: var(--ia-blue); background: var(--ia-blue-soft); font-size: 9px; text-transform: capitalize; }
  .ia-contact-role { margin: 3px 0 6px; color: var(--ia-muted); font-size: 10px; }
  .ia-contact-reason { margin: 6px 0; color: var(--ia-muted); font-size: 11px; }
  .ia-contact-message { margin: 8px 0 0; border-left: 2px solid #b8d8ff; padding: 7px 9px; color: var(--ia-ink); background: var(--ia-bg); border-radius: 0 8px 8px 0; font-size: 11px; line-height: 1.45; }
  .ia-contact-message-label { display: block; margin-bottom: 3px; color: var(--ia-muted); font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .ia-contact-item .ia-row { margin-top: 8px; }
  .ia-contact-link { display: inline-block; text-decoration: none; }
  .ia-agent, .ia-divider { border-color: var(--ia-soft-line); background: transparent; }
  .ia-agent-item { border-color: var(--ia-line); background: var(--ia-bg); }
  .ia-agent-item strong { color: var(--ia-ink); }
  .ia-status { color: var(--ia-muted); background: var(--ia-bg); }
  .ia-status.warning { color: #8a4b00; background: #fff4df; }
  .ia-button { border-radius: 9px; padding: 8px 11px; color: #fff; background: var(--ia-blue); font-size: 11px; }
  .ia-button:hover { background: #0066cc; }
  .ia-button.secondary { color: var(--ia-ink); background: #e5e5ea; }
  .ia-button.secondary:hover { background: #d9d9de; }
  .ia-button.ghost { color: var(--ia-muted); }
  .ia-button.ghost:hover { color: var(--ia-ink); background: var(--ia-bg); }
  .ia-primary-actions { gap: 6px; margin-top: 12px; }
  .ia-more-actions { position: relative; margin-left: auto; }
  .ia-more-actions summary { list-style: none; cursor: pointer; border-radius: 9px; padding: 8px 9px; color: var(--ia-muted); font-size: 11px; }
  .ia-more-actions summary::-webkit-details-marker { display: none; }
  .ia-more-actions summary::after { content: '⋯'; margin-left: 4px; font-weight: 700; }
  .ia-more-actions summary:hover, .ia-more-actions[open] summary { color: var(--ia-ink); background: var(--ia-bg); }
  .ia-more-menu { position: absolute; right: 0; bottom: calc(100% + 6px); z-index: 2; display: grid; gap: 2px; min-width: 138px; padding: 5px; border: 1px solid var(--ia-line); border-radius: 11px; background: var(--ia-surface); box-shadow: 0 10px 28px rgba(0,0,0,.14); }
  .ia-more-menu .ia-button { width: 100%; text-align: left; }
  .ia-chat-shell { border-color: var(--ia-soft-line); background: color-mix(in srgb, var(--ia-bg) 94%, transparent); }
  .ia-chat-prompt { color: var(--ia-muted); background: var(--ia-surface); border-color: var(--ia-line); }
  .ia-chat-form { background: var(--ia-surface); border-color: var(--ia-line); }
  .ia-chat-form textarea { color: var(--ia-ink); }
  .ia-chat-send { background: var(--ia-blue); }
  .ia-chat-bubble { color: var(--ia-ink); background: #e5e5ea; }
  .ia-chat-message[data-role="assistant"] .ia-chat-bubble { color: var(--ia-ink); background: var(--ia-surface); border-color: var(--ia-line); }
  .ia-empty-icon { background: var(--ia-blue-soft); color: var(--ia-blue); }
  .ia-empty h2 { font-size: 20px; }

  @media (prefers-color-scheme: dark) {
    :host { --ia-blue: #2997ff; --ia-blue-soft: #173451; --ia-bg: #1c1c1e; --ia-surface: #2c2c2e; --ia-ink: #f5f5f7; --ia-muted: #98989d; --ia-line: rgba(255,255,255,.14); --ia-soft-line: rgba(255,255,255,.09); }
    .ia-panel { background: color-mix(in srgb, var(--ia-bg) 94%, transparent); box-shadow: 0 18px 55px rgba(0,0,0,.48); }
    .ia-score { background: conic-gradient(var(--ia-blue) var(--score), #454548 0); }
    .ia-score::before { background: var(--ia-bg); }
    .ia-button.secondary { color: var(--ia-ink); background: #3a3a3c; }
    .ia-button.secondary:hover { background: #48484a; }
    .ia-status.warning { color: #ffd18a; background: #49361e; }
    .ia-chat-bubble { color: var(--ia-ink); background: #3a3a3c; }
    .ia-inline-signal { color: var(--ia-ink); background: rgba(44,44,46,.96); border-color: rgba(41,151,255,.35); }
    .ia-inline-signal span { color: var(--ia-muted); }
  }
`;

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  })[character] ?? character);
}

function compactText(value: string, maximum = 240): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  return normalized.length > maximum
    ? `${normalized.slice(0, maximum - 1).trimEnd()}…`
    : normalized;
}

function safeExternalUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

async function copyText(value: string): Promise<boolean> {
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  }
}

interface TextPoint {
  node: Text;
  offset: number;
}

interface ChatMessage extends PageConversationTurn {
  citations?: PageChatCitation[];
  provider?: string;
  warning?: string;
  errorCode?: string;
  suggestedQuestions?: string[];
}

function normalizedTextMap(root: Element): { text: string; points: TextPoint[] } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest('[data-intellect-root], script, style, noscript')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let text = '';
  const points: TextPoint[] = [];
  let previousWasSpace = true;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    for (let offset = 0; offset < node.data.length; offset += 1) {
      const character = node.data[offset] ?? '';
      if (/\s/.test(character)) {
        if (!previousWasSpace) {
          text += ' ';
          points.push({ node, offset });
          previousWasSpace = true;
        }
      } else {
        text += character.toLowerCase();
        points.push({ node, offset });
        previousWasSpace = false;
      }
    }
  }
  if (text.endsWith(' ')) {
    text = text.slice(0, -1);
    points.pop();
  }
  return { text, points };
}

function rangeForQuote(root: Element, quote: string): Range | undefined {
  const normalizedQuote = quote.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normalizedQuote.length < 3) return undefined;
  const mapped = normalizedTextMap(root);
  const startIndex = mapped.text.indexOf(normalizedQuote);
  if (startIndex < 0) return undefined;
  const start = mapped.points[startIndex];
  const end = mapped.points[startIndex + normalizedQuote.length - 1];
  if (!start || !end) return undefined;
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, Math.min(end.offset + 1, end.node.data.length));
  return range;
}

function contextFingerprint(context: ExtractedPageContext): string {
  return context.passages.map((passage) => `${passage.id}:${passage.text.slice(0, 80)}`).join('|');
}

function stableContactId(suggestion: ContactSuggestion): string {
  const value = `${location.href}|${suggestion.passageId}|${suggestion.name}|${suggestion.action}`;
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `workspace-contact-${(hash >>> 0).toString(36)}`;
}

function createSavedInsight(insight: PersonalizedInsight): SavedInsight {
  return {
    id: insight.id,
    url: location.href,
    title: insight.title,
    summary: insight.explanation,
    whyItMatters: insight.whyItMatters,
    potentialEffect: insight.potentialEffect,
    affectedAreas: insight.affectedAreas,
    urgency: insight.urgency,
    sourceQuote: insight.sourceQuote,
    category: insight.category,
    capture: 'manual',
    createdAt: new Date().toISOString(),
  };
}

function createWorkspaceItem(insight: PersonalizedInsight, kind: WorkspaceItemKind): WorkspaceItem {
  const isTask = kind === 'task';
  const title = isTask
    ? insight.suggestedAction ?? `Review: ${insight.title}`
    : insight.title;
  const content = isTask
    ? `${insight.whyItMatters}\n\nPotential effect: ${insight.potentialEffect}`
    : `${insight.explanation}\n\nWhy it matters: ${insight.whyItMatters}`;
  return {
    id: `workspace-${kind}-${insight.id}`,
    kind,
    title: title.slice(0, 240),
    content: content.slice(0, 4_000),
    status: 'open',
    sourceUrl: location.href,
    sourceTitle: document.title,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function createContactWorkspaceItem(suggestion: ContactSuggestion): WorkspaceItem {
  const role = [suggestion.role, suggestion.organization].filter(Boolean).join(' · ');
  const content = [
    role,
    `Recommended action: ${suggestion.action}`,
    suggestion.reason,
    suggestion.message ? `Suggested note: ${suggestion.message}` : '',
    `Evidence: “${suggestion.sourceQuote}”`,
  ].filter(Boolean).join('\n\n');
  const now = new Date().toISOString();
  return {
    id: stableContactId(suggestion),
    kind: 'note',
    title: `${suggestion.action === 'follow' ? 'Follow' : suggestion.action === 'connect' ? 'Connect with' : 'Message'} ${suggestion.name}`.slice(0, 240),
    content: content.slice(0, 4_000),
    capture: 'manual',
    status: 'open',
    sourceUrl: location.href,
    sourceTitle: document.title,
    createdAt: now,
    updatedAt: now,
  };
}

export default defineContentScript({
  matches: ['<all_urls>'],
  registration: 'runtime',
  runAt: 'document_idle',
  async main() {
    if (window.top !== window || document.querySelector('[data-intellect-root]')) return;
    let settings = await getSettings();
    if (!settings.assistantEnabled) return;

    const host = document.createElement('div');
    host.dataset.intellectRoot = 'true';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>${CSS}</style>
      <div class="ia-marker-layer" aria-label="Intellect highlights"></div>
      <button class="ia-launcher" aria-label="Open Intellect"><span aria-hidden="true">◇</span></button>
      <aside class="ia-panel" data-open="false" role="dialog" aria-modal="false" aria-hidden="true" aria-label="AI productivity panel" inert>
        <header class="ia-header">
          <span class="ia-mark" aria-hidden="true">◇</span>
          <div class="ia-title"><strong>Intellect</strong><span>${escapeHtml(document.title || location.hostname)}</span></div>
          <button class="ia-icon-btn ia-settings" aria-label="Open settings">···</button>
          <button class="ia-icon-btn ia-close" aria-label="Close panel">×</button>
        </header>
        <main class="ia-body" aria-live="polite"><div class="ia-empty"><div class="ia-empty-inner"><div class="ia-empty-icon">◇</div><h2>Quiet intelligence</h2><p>See the few things on this page that connect to your goals and interests.</p><button class="ia-button ia-analyze">Analyze this page</button></div></div></main>
        <footer class="ia-chat-shell">
          <div class="ia-chat-prompts" aria-label="Suggested questions">
            <button class="ia-chat-prompt" type="button" data-chat-prompt="Explain this simply.">Explain simply</button>
            <button class="ia-chat-prompt" type="button" data-chat-prompt="Why does this matter to me?">Why it matters</button>
            <button class="ia-chat-prompt" type="button" data-chat-prompt="How could this affect me, and what should I do next?">Effect on me</button>
          </div>
          <form class="ia-chat-form">
            <textarea rows="1" maxlength="2000" aria-label="Ask Intellect about this page" placeholder="Ask about this page…"></textarea>
            <button class="ia-chat-send" type="submit" aria-label="Send question">↑</button>
          </form>
          <small class="ia-chat-note">Uses only the model you connect. Intellect never supplies a shared paid key.</small>
        </footer>
      </aside>
    `;
    document.documentElement.append(host);

    const pageHighlightStyle = document.createElement('style');
    pageHighlightStyle.dataset.intellectHighlightStyle = 'true';
    pageHighlightStyle.textContent = `
      ::highlight(intellect-relevant) {
        color: inherit;
        background-color: rgba(224, 174, 101, .34);
        text-decoration: underline 2px rgba(174, 109, 44, .58);
        text-underline-offset: 2px;
      }
      ::highlight(intellect-citation) {
        color: inherit;
        background-color: rgba(0, 113, 227, .17);
        text-decoration: underline 2px rgba(0, 113, 227, .72);
        text-underline-offset: 3px;
      }
      ::highlight(intellect-selection) {
        color: inherit;
        background-color: rgba(0, 113, 227, .20);
        text-decoration: underline 2px rgba(0, 113, 227, .82);
        text-underline-offset: 3px;
      }
      ::highlight(intellect-contact) {
        color: inherit;
        background-color: rgba(125, 95, 255, .12);
        text-decoration: underline 2px rgba(125, 95, 255, .60);
        text-underline-offset: 3px;
      }
    `;
    (document.head || document.documentElement).append(pageHighlightStyle);

    const launcher = shadow.querySelector<HTMLButtonElement>('.ia-launcher')!;
    const panel = shadow.querySelector<HTMLElement>('.ia-panel')!;
    const body = shadow.querySelector<HTMLElement>('.ia-body')!;
    const chatForm = shadow.querySelector<HTMLFormElement>('.ia-chat-form')!;
    const chatInput = chatForm.querySelector<HTMLTextAreaElement>('textarea')!;
    const chatSend = chatForm.querySelector<HTMLButtonElement>('.ia-chat-send')!;
    const markerLayer = shadow.querySelector<HTMLElement>('.ia-marker-layer')!;
    let analysis: AnalysisResult | undefined;
    let isOpen = false;
    let selectionChip: HTMLButtonElement | undefined;
    let pendingSelectionRange: Range | undefined;
    let analysisInFlight = false;
    let lastFeedFingerprint = '';
    let feedTimer: number | undefined;
    let feedCooldownUntil = 0;
    let markerTargets: Array<{ button: HTMLButtonElement; target: HTMLElement; passageId: string }> = [];
    let jargonTarget: { button: HTMLButtonElement; target: HTMLElement } | undefined;
    let jargonInFlight = false;
    let lastJargonFingerprint = '';
    let citationFlashTimer: number | undefined;
    let chatMessages: ChatMessage[] = [];
    let chatPending = false;
    let automaticAwarenessStarted = false;
    let runtimeEnabled: boolean = settings.assistantEnabled;
    let launcherVisibleByDefault = !settings.autoAnalyze;
    launcher.style.display = launcherVisibleByDefault ? 'grid' : 'none';

    const setOpen = (open: boolean) => {
      if (open && !runtimeEnabled) return;
      isOpen = open;
      panel.dataset.open = String(open);
      panel.setAttribute('aria-hidden', String(!open));
      panel.inert = !open;
      if (!open) clearSelectionHighlight();
      launcher.style.display = open ? 'none' : (launcherVisibleByDefault ? 'grid' : 'none');
      if (open) shadow.querySelector<HTMLButtonElement>('.ia-close')?.focus();
      else if (launcherVisibleByDefault) launcher.focus();
    };

    const renderChatThread = () => {
      body.querySelector('.ia-chat-thread')?.remove();
      if (chatMessages.length === 0 && !chatPending) return;
      const thread = document.createElement('section');
      thread.className = 'ia-chat-thread';
      thread.setAttribute('aria-label', 'Conversation about this page');
      thread.innerHTML = `<h2>Conversation</h2>${chatMessages.map((message) => {
        const citations = message.citations?.map((citation) =>
          `<button type="button" class="ia-chat-source" data-chat-source="${escapeHtml(citation.passageId)}" data-chat-quote="${escapeHtml(citation.quote)}" aria-label="Show cited source">“${escapeHtml(citation.quote)}”</button>`,
        ).join('') ?? '';
        const followups = message.suggestedQuestions?.length
          ? `<div class="ia-chat-followups">${message.suggestedQuestions.map((question) =>
            `<button type="button" data-chat-followup="${escapeHtml(question)}">${escapeHtml(question)}</button>`,
          ).join('')}</div>`
          : '';
        const setup = message.errorCode === 'MODEL_REQUIRED'
          ? '<div class="ia-row"><button class="ia-button ia-chat-setup" type="button">Connect an AI model</button></div>'
          : '';
        const meta = message.role === 'assistant' && message.provider
          ? `<div class="ia-chat-meta">${escapeHtml(message.provider)}${message.warning ? ` · ${escapeHtml(message.warning)}` : ''}</div>`
          : message.warning
            ? `<div class="ia-chat-meta">${escapeHtml(message.warning)}</div>`
            : '';
        const role = message.role === 'assistant' ? 'assistant' : 'user';
        return `<div class="ia-chat-message" data-role="${role}"><div class="ia-chat-bubble">${escapeHtml(message.content)}${citations}${meta}${followups}${setup}</div></div>`;
      }).join('')}${chatPending ? '<div class="ia-chat-message" data-role="assistant"><div class="ia-chat-bubble"><div class="ia-spinner"></div>Reading the page and your context…</div></div>' : ''}`;
      body.append(thread);
      thread.querySelector<HTMLButtonElement>('.ia-chat-setup')?.addEventListener('click', () => {
        void chrome.runtime.openOptionsPage();
      });
      thread.querySelectorAll<HTMLButtonElement>('[data-chat-followup]').forEach((button) => {
        button.addEventListener('click', () => {
          chatInput.value = button.dataset.chatFollowup ?? '';
          chatForm.requestSubmit();
        });
      });
      thread.querySelectorAll<HTMLButtonElement>('[data-chat-source]').forEach((button) => {
        button.addEventListener('click', () => focusPassage(button.dataset.chatSource ?? '', button.dataset.chatQuote));
      });
      requestAnimationFrame(() => {
        body.scrollTop = body.scrollHeight;
      });
    };

    const positionMarkers = () => {
      for (const { button, target } of markerTargets) {
        const rect = target.getBoundingClientRect();
        const visible = rect.bottom >= 0 && rect.top <= window.innerHeight && rect.right >= 0;
        button.hidden = !visible;
        if (!visible) continue;
        if (button.classList.contains('ia-inline-signal')) {
          const width = button.offsetWidth || Math.min(320, window.innerWidth - 28);
          const height = button.offsetHeight || 64;
          const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left));
          const below = rect.bottom + 10;
          const top = below + height <= window.innerHeight
            ? below
            : Math.max(12, rect.top - height - 10);
          button.style.left = `${left}px`;
          button.style.top = `${top}px`;
        } else {
          button.style.left = `${Math.min(window.innerWidth - 12, Math.max(12, rect.right + 10))}px`;
          button.style.top = `${Math.min(window.innerHeight - 12, Math.max(12, rect.top + 18))}px`;
        }
      }
      if (jargonTarget) {
        const { button, target } = jargonTarget;
        const rect = target.getBoundingClientRect();
        const visible = rect.bottom >= 0 && rect.top <= window.innerHeight && rect.right >= 0;
        button.hidden = !visible;
        if (visible) {
          const width = button.offsetWidth || Math.min(320, window.innerWidth - 28);
          const height = button.offsetHeight || 64;
          const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left));
          const below = rect.bottom + 10;
          const top = below + height <= window.innerHeight
            ? below
            : Math.max(12, rect.top - height - 10);
          button.style.left = `${left}px`;
          button.style.top = `${top}px`;
        }
      }
    };

    const focusPassage = (passageId: string, quote?: string) => {
      if (!passageId) return;
      const markerTarget = markerTargets.find((item) => item.passageId === passageId);
      let target = markerTarget?.target;
      let range: Range | undefined;
      if (!target) {
        const passage = extractPageContext(document, location.href).passages.find((item) => item.id === passageId);
        target = passage ? document.querySelector<HTMLElement>(passage.selector) ?? undefined : undefined;
      }
      if (!target || target.closest('[data-intellect-root]')) return;
      if (quote) range = rangeForQuote(target, quote);
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const cssRegistry = (globalThis.CSS as unknown as {
        highlights?: { delete(name: string): boolean; set(name: string, highlight: unknown): void };
      }).highlights;
      const HighlightConstructor = (globalThis as typeof globalThis & {
        Highlight?: new (...ranges: Range[]) => unknown;
      }).Highlight;
      if (citationFlashTimer) window.clearTimeout(citationFlashTimer);
      document.querySelectorAll<HTMLElement>('[data-intellect-citation]').forEach((element) => {
        delete element.dataset.intellectCitation;
        element.style.removeProperty('background-image');
        element.style.removeProperty('border-radius');
      });
      cssRegistry?.delete('intellect-citation');
      if (range && HighlightConstructor && cssRegistry) {
        cssRegistry.set('intellect-citation', new HighlightConstructor(range));
        citationFlashTimer = window.setTimeout(() => cssRegistry.delete('intellect-citation'), 1800);
      } else {
        const hadPersistentFallback = target.dataset.intellectHighlight === 'true';
        target.dataset.intellectCitation = 'true';
        target.style.setProperty('background-image', 'linear-gradient(180deg, transparent 70%, rgba(0, 113, 227, .48) 70%)', 'important');
        target.style.setProperty('border-radius', '3px', 'important');
        citationFlashTimer = window.setTimeout(() => {
          delete target?.dataset.intellectCitation;
          if (hadPersistentFallback) {
            target?.style.setProperty('background-image', 'linear-gradient(180deg, transparent 72%, rgba(221, 174, 105, .28) 72%)', 'important');
          } else {
            target?.style.removeProperty('background-image');
            target?.style.removeProperty('border-radius');
          }
        }, 1800);
      }
      if (markerTarget) {
        markerTarget.button.hidden = false;
        markerTarget.button.focus({ preventScroll: true });
      }
    };

    const clearSelectionHighlight = () => {
      const cssRegistry = (globalThis.CSS as unknown as {
        highlights?: { delete(name: string): boolean };
      }).highlights;
      cssRegistry?.delete('intellect-selection');
      document.querySelectorAll<HTMLElement>('[data-intellect-selection]').forEach((element) => {
        delete element.dataset.intellectSelection;
        element.style.removeProperty('background-image');
        element.style.removeProperty('border-radius');
      });
    };

    const highlightSelectedText = (selectedText: string) => {
      clearSelectionHighlight();
      const nativeSelection = document.getSelection();
      const pendingText = pendingSelectionRange?.toString().trim();
      let range: Range | undefined = pendingText === selectedText ? pendingSelectionRange?.cloneRange() : undefined;
      pendingSelectionRange = undefined;
      if (!range && nativeSelection && nativeSelection.rangeCount > 0 && !nativeSelection.isCollapsed) {
        const candidate = nativeSelection.getRangeAt(0).cloneRange();
        const startElement = candidate.startContainer.nodeType === Node.ELEMENT_NODE
          ? candidate.startContainer as Element
          : candidate.startContainer.parentElement;
        if (startElement && !startElement.closest('[data-intellect-root]')) range = candidate;
      }
      if (!range) {
        const context = extractPageContext(document, location.href);
        for (const passage of context.passages) {
          const element = document.querySelector<HTMLElement>(passage.selector);
          if (!element || element.closest('[data-intellect-root]')) continue;
          range = rangeForQuote(element, selectedText);
          if (range) break;
        }
      }
      if (!range) return;
      const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer as Element
        : range.startContainer.parentElement;
      const target = ((startElement?.closest('article, main, p, li, section, div') as HTMLElement | null) ?? startElement) as HTMLElement | null | undefined;
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const cssRegistry = (globalThis.CSS as unknown as {
        highlights?: { set(name: string, highlight: unknown): void };
      }).highlights;
      const HighlightConstructor = (globalThis as typeof globalThis & {
        Highlight?: new (...ranges: Range[]) => unknown;
      }).Highlight;
      if (HighlightConstructor && cssRegistry) {
        cssRegistry.set('intellect-selection', new HighlightConstructor(range));
      } else if (target) {
        target.dataset.intellectSelection = 'true';
        target.style.setProperty('background-image', 'linear-gradient(180deg, transparent 72%, rgba(0, 113, 227, .36) 72%)', 'important');
        target.style.setProperty('border-radius', '3px', 'important');
      }
    };

    const focusSource = (insightId: string) => {
      const insight = analysis?.insights.find((item) => item.id === insightId);
      if (insight) focusPassage(insight.passageId, insight.sourceQuote);
    };

    const clearJargonSignal = () => {
      jargonTarget?.button.remove();
      jargonTarget = undefined;
    };

    const clearHighlights = () => {
      const cssRegistry = (globalThis.CSS as unknown as {
        highlights?: { delete(name: string): boolean };
      }).highlights;
      cssRegistry?.delete('intellect-relevant');
      cssRegistry?.delete('intellect-citation');
      cssRegistry?.delete('intellect-selection');
      cssRegistry?.delete('intellect-contact');
      if (citationFlashTimer) window.clearTimeout(citationFlashTimer);
      document.querySelectorAll<HTMLElement>('[data-intellect-highlight]').forEach((element) => {
        delete element.dataset.intellectHighlight;
        element.style.removeProperty('background-image');
        element.style.removeProperty('border-radius');
      });
      document.querySelectorAll<HTMLElement>('[data-intellect-citation]').forEach((element) => {
        delete element.dataset.intellectCitation;
        element.style.removeProperty('background-image');
        element.style.removeProperty('border-radius');
      });
      document.querySelectorAll<HTMLElement>('[data-intellect-selection]').forEach((element) => {
        delete element.dataset.intellectSelection;
        element.style.removeProperty('background-image');
        element.style.removeProperty('border-radius');
      });
      document.querySelectorAll<HTMLElement>('[data-intellect-contact]').forEach((element) => {
        delete element.dataset.intellectContact;
        element.style.removeProperty('background-image');
        element.style.removeProperty('border-radius');
      });
      clearJargonSignal();
      markerLayer.replaceChildren();
      markerTargets = [];
    };

    const setRuntimeEnabled = (enabled: boolean) => {
      runtimeEnabled = enabled;
      if (enabled) {
        launcher.style.display = launcherVisibleByDefault ? 'grid' : 'none';
        return;
      }
      setOpen(false);
      clearHighlights();
      selectionChip?.remove();
      selectionChip = undefined;
      launcher.style.display = 'none';
      markerLayer.replaceChildren();
    };

    const applySettings = (nextSettings: AppSettings) => {
      settings = nextSettings;
      launcherVisibleByDefault = !settings.autoAnalyze;

      if (!settings.assistantEnabled) {
        setRuntimeEnabled(false);
        return;
      }

      runtimeEnabled = true;
      launcher.style.display = isOpen ? 'none' : (launcherVisibleByDefault ? 'grid' : 'none');
      if (!settings.passiveHighlights || settings.attentionMode === 'quiet') clearHighlights();

      // A newly blocked host must lose its existing overlay immediately, even
      // though the content script itself cannot be unloaded from the tab.
      if (!mayAnalyzeUrl(location.href, settings.siteAccess, 'manual')) {
        setOpen(false);
        body.replaceChildren();
        chatMessages = [];
      }
      if (settings.autoAnalyze) startAutomaticAwareness();
    };

    const applyHighlights = (result: AnalysisResult) => {
      clearHighlights();
      if (!settings.passiveHighlights || settings.attentionMode === 'quiet') return;
      const context = extractPageContext(document, location.href);
      const byId = new Map(context.passages.map((passage) => [passage.id, passage]));
      const ranges: Range[] = [];
      const HighlightConstructor = (globalThis as typeof globalThis & {
        Highlight?: new (...ranges: Range[]) => unknown;
      }).Highlight;
      const cssRegistry = (globalThis.CSS as unknown as {
        highlights?: { set(name: string, highlight: unknown): void };
      }).highlights;
      const supportsExactHighlights = Boolean(HighlightConstructor && cssRegistry);
      const highlightLimit = settings.attentionMode === 'focus' ? 4 : 2;
      const contactRanges: Range[] = [];
      for (const highlight of result.highlights.slice(0, highlightLimit)) {
        const passage = byId.get(highlight.passageId);
        if (!passage) continue;
        const element = document.querySelector<HTMLElement>(passage.selector);
        if (!element || element.closest('[data-intellect-root]')) continue;
        const range = rangeForQuote(element, highlight.quote);
        if (range && supportsExactHighlights) {
          ranges.push(range);
        } else {
          element.dataset.intellectHighlight = 'true';
          element.style.setProperty(
            'background-image',
            'linear-gradient(180deg, transparent 72%, rgba(221, 174, 105, .28) 72%)',
            'important',
          );
          element.style.setProperty('border-radius', '3px', 'important');
        }

        const target = passage.containerSelector
          ? document.querySelector<HTMLElement>(passage.containerSelector) ?? element
          : element;
        if (markerTargets.length === 0) {
          const insight = result.insights.find((item) => item.id === highlight.insightId);
          const marker = document.createElement('button');
          marker.className = 'ia-inline-signal';
          marker.dataset.insightId = highlight.insightId;
          marker.type = 'button';
          marker.innerHTML = `<strong>${escapeHtml(compactText(result.summary, 120))}</strong><span>${escapeHtml(compactText(insight?.explanation ?? highlight.reason, 180))}</span>`;
          marker.setAttribute('aria-label', `Open Intellect insight: ${compactText(result.summary, 120)}`);
          marker.addEventListener('click', () => {
            setOpen(true);
            body.querySelector<HTMLElement>(`[data-insight-id="${highlight.insightId}"]`)
              ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          });
          markerLayer.append(marker);
          markerTargets.push({ button: marker, target, passageId: passage.id });
        }
      }

      // Contact recommendations stay quiet: mark only the exact evidence
      // passage, without adding another page-level marker or overlay.
      for (const suggestion of result.contactSuggestions?.slice(0, 3) ?? []) {
        const passage = byId.get(suggestion.passageId);
        if (!passage) continue;
        const element = document.querySelector<HTMLElement>(passage.selector);
        if (!element || element.closest('[data-intellect-root]')) continue;
        const range = rangeForQuote(element, suggestion.sourceQuote);
        if (range && supportsExactHighlights) {
          contactRanges.push(range);
        } else {
          element.dataset.intellectContact = 'true';
          element.style.setProperty(
            'background-image',
            'linear-gradient(180deg, transparent 72%, rgba(125, 95, 255, .22) 72%)',
            'important',
          );
          element.style.setProperty('border-radius', '3px', 'important');
        }
      }

      if (ranges.length > 0 && HighlightConstructor && cssRegistry) {
        cssRegistry.set('intellect-relevant', new HighlightConstructor(...ranges));
      }
      if (contactRanges.length > 0 && HighlightConstructor && cssRegistry) {
        cssRegistry.set('intellect-contact', new HighlightConstructor(...contactRanges));
      }
      positionMarkers();
    };

    const bindResultActions = (result: AnalysisResult) => {
      const renderActionPlan = (host: HTMLElement, actions: AgentActionProposal[]) => {
        if (!actions.length) {
          host.innerHTML = '<div class="ia-status">No safe actions are available for this insight.</div>';
          return;
        }
        host.innerHTML = `<div class="ia-agent-head"><span>Agent plan</span><span>Local · allowlisted</span></div>${actions.map((action, index) => `
          <div class="ia-agent-item" data-action-index="${index}">
            <strong>${escapeHtml(action.title)}</strong>
            <p>${escapeHtml(action.description)}</p>
            <div class="ia-row"><span class="ia-risk">${escapeHtml(action.risk)} risk</span><button class="ia-button secondary" data-action-open="${index}">${action.requiresConfirmation ? 'Review' : 'Do it'}</button></div>
            <div data-action-confirm></div>
          </div>`).join('')}`;

        host.querySelectorAll<HTMLButtonElement>('[data-action-open]').forEach((button) => {
          button.addEventListener('click', async () => {
            const action = actions[Number(button.dataset.actionOpen)];
            if (!action) return;
            const item = button.closest<HTMLElement>('.ia-agent-item');
            const confirmation = item?.querySelector<HTMLElement>('[data-action-confirm]');
            if (action.requiresConfirmation && button.dataset.confirmed !== 'true') {
              button.dataset.confirmed = 'true';
              button.textContent = 'Open draft';
              if (confirmation) confirmation.innerHTML = '<div class="ia-agent-confirm">Review checkpoint: this opens a prefilled draft. Intellect will not send, save, purchase, publish, or delete anything.</div>';
              return;
            }
            button.disabled = true;
            button.textContent = 'Opening…';
            const response = await sendRuntimeMessage({
              type: 'EXECUTE_ACTION',
              action,
              confirmed: button.dataset.confirmed === 'true',
            });
            if (response.ok && 'execution' in response) {
              button.textContent = response.execution.destination ? 'Opened' : 'Done';
              if (confirmation) confirmation.innerHTML = `<div class="ia-status">${escapeHtml(response.execution.message)}</div>`;
            } else {
              button.disabled = false;
              button.textContent = 'Try again';
              if (confirmation) confirmation.innerHTML = `<div class="ia-status warning">${escapeHtml(response.ok ? 'Unexpected response.' : response.error)}</div>`;
            }
          });
        });
      };

      body.querySelectorAll<HTMLButtonElement>('[data-agent-plan]').forEach((button) => {
        button.addEventListener('click', async () => {
          const insight = result.insights.find((item) => item.id === button.dataset.agentPlan);
          const host = button.closest<HTMLElement>('.ia-card')?.querySelector<HTMLElement>('[data-agent-host]');
          if (!insight || !host) return;
          button.disabled = true;
          button.textContent = 'Planning…';
          const response = await sendRuntimeMessage({
            type: 'PLAN_ACTIONS',
            context: {
              insightId: insight.id,
              category: insight.category,
              title: insight.title,
              whyItMatters: insight.whyItMatters,
              potentialEffect: insight.potentialEffect,
              ...(insight.suggestedAction ? { suggestedAction: insight.suggestedAction } : {}),
              sourceUrl: location.href,
              sourceTitle: document.title,
              sourceQuote: insight.sourceQuote,
              urgency: insight.urgency,
            },
          });
          button.textContent = response.ok && 'actions' in response ? 'Plan ready' : 'Try again';
          if (response.ok && 'actions' in response) renderActionPlan(host, response.actions);
          else host.innerHTML = `<div class="ia-status warning">${escapeHtml(response.ok ? 'Unexpected response.' : response.error)}</div>`;
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-save]').forEach((button) => {
        button.addEventListener('click', async () => {
          const insight = result.insights.find((item) => item.id === button.dataset.save);
          if (!insight) return;
          const response = await sendRuntimeMessage({ type: 'SAVE_INSIGHT', insight: createSavedInsight(insight) });
          button.textContent = response.ok ? 'Saved' : 'Try again';
          button.disabled = response.ok;
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-show-source]').forEach((button) => {
        button.addEventListener('click', () => focusSource(button.dataset.showSource ?? ''));
      });
      body.querySelectorAll<HTMLButtonElement>('[data-contact-source]').forEach((button) => {
        button.addEventListener('click', () => focusPassage(button.dataset.contactSource ?? '', button.dataset.contactQuote));
      });
      body.querySelectorAll<HTMLButtonElement>('[data-contact-copy]').forEach((button) => {
        button.addEventListener('click', async () => {
          const suggestion = result.contactSuggestions?.find((item) => item.id === button.dataset.contactCopy);
          if (!suggestion?.message) return;
          const copied = await copyText(suggestion.message);
          const original = button.textContent ?? 'Copy message';
          button.textContent = copied ? 'Copied' : 'Copy failed';
          if (copied) window.setTimeout(() => { button.textContent = original; }, 1600);
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-contact-note]').forEach((button) => {
        button.addEventListener('click', async () => {
          const suggestion = result.contactSuggestions?.find((item) => item.id === button.dataset.contactNote);
          if (!suggestion) return;
          button.disabled = true;
          const response = await sendRuntimeMessage({
            type: 'ADD_WORKSPACE_ITEM',
            item: createContactWorkspaceItem(suggestion),
          });
          if (response.ok) {
            button.textContent = 'Saved';
          } else {
            button.disabled = false;
            button.textContent = 'Try again';
          }
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-workspace-kind]').forEach((button) => {
        button.addEventListener('click', async () => {
          const insight = result.insights.find((item) => item.id === button.dataset.workspaceId);
          const kind = button.dataset.workspaceKind;
          if (!insight || (kind !== 'note' && kind !== 'task')) return;
          button.disabled = true;
          const response = await sendRuntimeMessage({
            type: 'ADD_WORKSPACE_ITEM',
            item: createWorkspaceItem(insight, kind),
          });
          if (response.ok && 'workspaceItem' in response) {
            button.textContent = 'Added';
          } else {
            button.disabled = false;
            button.textContent = 'Try again';
          }
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-remember]').forEach((button) => {
        button.addEventListener('click', async () => {
          const insight = result.insights.find((item) => item.id === button.dataset.remember);
          if (!insight) return;
          button.disabled = true;
          const saved = await sendRuntimeMessage({
            type: 'SAVE_INSIGHT',
            insight: { ...createSavedInsight(insight), feedback: 'useful' },
          });
          if (saved.ok) {
            await sendRuntimeMessage({ type: 'FEEDBACK', insightId: insight.id, feedback: 'useful' });
            button.textContent = 'Added for review';
          } else {
            button.disabled = false;
            button.textContent = 'Try again';
          }
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-feedback]').forEach((button) => {
        button.addEventListener('click', async () => {
          const insight = result.insights.find((item) => item.id === button.dataset.id);
          const feedback = button.dataset.feedback === 'useful' ? 'useful' : 'not-useful';
          if (!insight) return;
          await sendRuntimeMessage({
            type: 'SAVE_INSIGHT',
            insight: { ...createSavedInsight(insight), feedback },
          });
          await sendRuntimeMessage({ type: 'FEEDBACK', insightId: insight.id, feedback });
          button.parentElement?.querySelectorAll('button').forEach((item) => (item.disabled = true));
        });
      });
      const primaryInsight = result.insights[0];
      body.querySelectorAll<HTMLButtonElement>('[data-page-action]').forEach((button) => {
        button.addEventListener('click', async () => {
          if (!primaryInsight) return;
          const action = button.dataset.pageAction;
          button.disabled = true;
          const originalLabel = button.textContent ?? '';
          button.textContent = 'Working…';
          try {
            if (action === 'save') {
              const response = await sendRuntimeMessage({ type: 'SAVE_INSIGHT', insight: createSavedInsight(primaryInsight) });
              if (!response.ok) throw new Error(response.error);
            } else if (action === 'note' || action === 'task') {
              const response = await sendRuntimeMessage({ type: 'ADD_WORKSPACE_ITEM', item: createWorkspaceItem(primaryInsight, action) });
              if (!response.ok) throw new Error(response.error);
            } else {
              return;
            }
            button.textContent = action === 'save' ? 'Saved' : action === 'note' ? 'Note added' : 'Task added';
          } catch {
            button.disabled = false;
            button.textContent = originalLabel || 'Try again';
          }
        });
      });
      body.querySelector<HTMLButtonElement>('.ia-refresh')?.addEventListener('click', () => void runAnalysis('manual', true));
      body.querySelector<HTMLButtonElement>('.ia-profile')?.addEventListener('click', () => void chrome.runtime.openOptionsPage());
    };

    const renderAnalysis = (
      result: AnalysisResult,
      cached = false,
      _context?: ExtractedPageContext,
    ) => {
      analysis = result;
      if (result.status === 'quiet') {
        // Quiet pages stay quiet. Do not show a judgement card or a relevance score;
        // the launcher remains available for an explicit chat or re-check.
        clearHighlights();
        body.replaceChildren();
        bindResultActions(result);
        renderChatThread();
        shadow.querySelector('.ia-dot')?.remove();
        return;
      }
      const cards = result.insights
        .map(
          (insight) => `<article class="ia-card" data-insight-id="${escapeHtml(insight.id)}" data-passage-id="${escapeHtml(insight.passageId)}">
            <div class="ia-card-top"><span class="ia-badge">${escapeHtml(insight.category)}</span><h3>${escapeHtml(insight.title)}</h3></div>
            <p>${escapeHtml(compactText(insight.explanation, 260))}</p>
            <div class="ia-meta"><span>${escapeHtml(insight.urgency)}</span>${insight.affectedAreas.map((area) => `<span>${escapeHtml(area)}</span>`).join('')}</div>
            <p class="ia-quote">“${escapeHtml(compactText(insight.sourceQuote, 220))}”</p>
            <div class="ia-row ia-primary-actions"><button class="ia-button ghost" data-show-source="${escapeHtml(insight.id)}">View in article</button><details class="ia-more-actions"><summary>More</summary><div class="ia-more-menu"><button class="ia-button ghost" data-agent-plan="${escapeHtml(insight.id)}">Plan actions</button><button class="ia-button ghost" data-save="${escapeHtml(insight.id)}">Save</button><button class="ia-button ghost" data-workspace-kind="note" data-workspace-id="${escapeHtml(insight.id)}" aria-label="Save this insight as a note">Add note</button><button class="ia-button ghost" data-workspace-kind="task" data-workspace-id="${escapeHtml(insight.id)}" aria-label="Add this insight as a task">Add task</button><button class="ia-button ghost" data-remember="${escapeHtml(insight.id)}" aria-label="Remember this insight" title="Add a memory proposal for your review">Remember</button><button class="ia-button ghost" data-feedback="not-useful" data-id="${escapeHtml(insight.id)}" aria-label="Not useful insight">Not useful</button><details class="ia-confidence"><summary>Why this surfaced</summary><p>${escapeHtml(compactText(insight.whyItMatters, 220))} ${escapeHtml(compactText(insight.potentialEffect, 220))}</p></details></div></details></div>
            <div class="ia-agent" data-agent-host></div>
          </article>`,
        )
        .join('');
      const contactSuggestions = result.contactSuggestions ?? [];
      const contactCard = contactSuggestions.length > 0
        ? `<section class="ia-contact-card" aria-label="People to contact"><div class="ia-kicker">Next connection</div><h3>People worth knowing</h3><p class="ia-contact-subtitle">Grounded in this page · review before you send anything</p>${contactSuggestions.map((suggestion) => `
          <article class="ia-contact-item">
            <div class="ia-contact-head"><strong>${escapeHtml(suggestion.name)}</strong><span class="ia-contact-action">${escapeHtml(suggestion.action)}</span></div>
            ${(suggestion.role || suggestion.organization) ? `<p class="ia-contact-role">${escapeHtml([suggestion.role, suggestion.organization].filter(Boolean).join(' · '))}</p>` : ''}
            <p class="ia-contact-reason">${escapeHtml(suggestion.reason)}</p>
            ${suggestion.message ? `<div class="ia-contact-message"><span class="ia-contact-message-label">What to say</span>${escapeHtml(suggestion.message)}</div>` : ''}
            <div class="ia-row"><button class="ia-button ghost" data-contact-source="${escapeHtml(suggestion.passageId)}" data-contact-quote="${escapeHtml(suggestion.sourceQuote)}">View evidence</button>${safeExternalUrl(suggestion.profileUrl) ? `<a class="ia-button secondary ia-contact-link" href="${escapeHtml(safeExternalUrl(suggestion.profileUrl) ?? '')}" target="_blank" rel="noreferrer">Open profile</a>` : ''}${suggestion.message ? `<button class="ia-button secondary" data-contact-copy="${escapeHtml(suggestion.id)}">Copy message</button>` : ''}<button class="ia-button ghost" data-contact-note="${escapeHtml(suggestion.id)}">Save note</button></div>
          </article>`).join('')}</section>`
        : '';
      body.innerHTML = `
        <div class="ia-kicker">For you</div>
        <div class="ia-hero"><div><h2>${escapeHtml(compactText(result.summary, 260))}</h2><p>${escapeHtml(compactText(result.strongestReason, 220))}</p></div></div>
        ${result.provider.warning ? `<div class="ia-status warning">${escapeHtml(result.provider.warning)}</div>` : ''}
        ${cards}
        ${contactCard}
        <div class="ia-row"><button class="ia-button ghost ia-refresh">Refresh</button>${cached ? '<span class="ia-confidence">Saved locally</span>' : ''}</div>`;
      bindResultActions(result);
      renderChatThread();
      applyHighlights(result);
      shadow.querySelector('.ia-dot')?.remove();
      if (!settings.autoAnalyze && !isOpen) launcher.insertAdjacentHTML('beforeend', '<span class="ia-dot" aria-hidden="true"></span>');
    };

    const renderError = (message: string, code?: string) => {
      if (code === 'PROFILE_REQUIRED') {
        // Profile setup belongs in the extension popup and is persisted once in
        // chrome.storage. Never turn every page into another onboarding screen.
        body.replaceChildren();
        renderChatThread();
        return;
      }
      const setup = code === 'MODEL_REQUIRED'
        ? '<button class="ia-button secondary ia-model-setup">Connect your API key</button>'
        : '<button class="ia-button secondary ia-refresh">Try again</button>';
      body.innerHTML = `<div class="ia-empty"><div class="ia-empty-inner"><div class="ia-empty-icon">!</div><h2>${code === 'MODEL_REQUIRED' ? 'Connect your AI model' : 'Couldn’t analyze this page'}</h2><p>${escapeHtml(message)}</p><div class="ia-row" style="justify-content:center">${setup}</div></div></div>`;
      body.querySelector<HTMLButtonElement>('.ia-model-setup')?.addEventListener('click', () => {
        void chrome.runtime.openOptionsPage();
      });
      bindResultActions(analysis ?? ({ insights: [] } as unknown as AnalysisResult));
      renderChatThread();
    };

    const runAnalysis = async (
      intent: 'automatic' | 'manual',
      force = false,
      suppressLoading = false,
    ) => {
      if (!runtimeEnabled) return;
      if (intent === 'automatic' && (
        !settings.autoAnalyze || !mayAnalyzeUrl(location.href, settings.siteAccess, 'automatic')
      )) return;
      if (analysisInFlight) return;
      if (intent === 'manual') setOpen(true);
      if (!suppressLoading) {
        body.innerHTML = '<div class="ia-empty"><div class="ia-empty-inner"><div class="ia-spinner"></div><h2>Finding what matters</h2><p>Reading the page locally before deciding whether a model is useful.</p></div></div>';
        renderChatThread();
      }
      analysisInFlight = true;
      try {
        const context = extractPageContext(document, location.href, {
          maxCharacters: settings.maxSourceCharacters * 2,
        });
        const fingerprint = contextFingerprint(context);
        if (intent === 'automatic' && suppressLoading && !force && fingerprint === lastFeedFingerprint) return;
        const response: RuntimeResponse = await sendRuntimeMessage({
          type: 'ANALYZE_PAGE',
          context,
          intent,
          force,
        });
        if (!response.ok || !('analysis' in response)) {
          if (!response.ok && intent === 'automatic' && response.code === 'SITE_NOT_ALLOWED') {
            if (suppressLoading) return;
            body.innerHTML = '<div class="ia-empty"><div class="ia-empty-inner"><div class="ia-empty-icon">◇</div><h2>Quiet intelligence</h2><p>Analyze only when you ask.</p><button class="ia-button ia-analyze">Analyze this page</button></div></div>';
            body.querySelector<HTMLButtonElement>('.ia-analyze')?.addEventListener('click', () => void runAnalysis('manual'));
            return;
          }
          if (!suppressLoading) {
            if (response.ok) renderError('Unexpected response.');
            else renderError(response.error, response.code);
          }
          return;
        }
        lastFeedFingerprint = fingerprint;
        renderAnalysis(response.analysis, response.cached, context);
        void maybeSimplifyJargon(context);
      } catch (error) {
        if (!suppressLoading) {
          renderError(error instanceof Error ? error.message : 'Unexpected page-analysis error.');
        }
      } finally {
        analysisInFlight = false;
      }
    };

    function startAutomaticAwareness(): void {
      if (
        automaticAwarenessStarted ||
        !settings.autoAnalyze ||
        !mayAnalyzeUrl(location.href, settings.siteAccess, 'automatic')
      ) return;
      automaticAwarenessStarted = true;
      window.setTimeout(() => void runAnalysis('automatic'), 900);

      let observedUrl = location.href;
      window.setInterval(() => {
        if (location.href === observedUrl) return;
        observedUrl = location.href;
        chatMessages = [];
        chatInput.value = '';
        renderChatThread();
        if (!mayAnalyzeUrl(observedUrl, settings.siteAccess, 'automatic')) return;
        window.setTimeout(() => void runAnalysis('automatic', true, true), 700);
      }, 1_500);

      if (isSocialFeedUrl(location.href)) {
        const postSelectors = getSocialPostSelectors(location.href);
        const scheduleFeedAnalysis = () => {
          if (feedTimer !== undefined) window.clearTimeout(feedTimer);
          const delay = Math.max(1_200, feedCooldownUntil - Date.now());
          feedTimer = window.setTimeout(() => {
            feedTimer = undefined;
            feedCooldownUntil = Date.now() + 8_000;
            void runAnalysis('automatic', false, true);
          }, delay);
        };
        const feedObserver = new MutationObserver((mutations) => {
          const changed = mutations.some((mutation) => [...mutation.addedNodes].some((node) => {
            if (!(node instanceof Element)) return false;
            return postSelectors.some((selector) => node.matches(selector) || Boolean(node.querySelector(selector)));
          }));
          if (changed) scheduleFeedAnalysis();
        });
        feedObserver.observe(document.body, { childList: true, subtree: true });
        window.addEventListener('scroll', scheduleFeedAnalysis, { passive: true });
      }
    }

    const renderSelectionResult = (selection: string, result: SelectionExplanation) => {
      const terms = result.terms?.length
        ? `<article class="ia-card"><h3>Key terms</h3><ul class="ia-term-list">${result.terms.map((item) => `<li><strong>${escapeHtml(item.term)}</strong> — ${escapeHtml(item.meaning)}</li>`).join('')}</ul></article>`
        : '';
      body.innerHTML = `<div class="ia-kicker">Plain English</div><div class="ia-selection">${escapeHtml(selection.slice(0, 1200))}</div><article class="ia-card"><h3>What it means</h3><p>${escapeHtml(result.explanation)}</p></article>${terms}<article class="ia-card"><h3>Why it connects</h3><p>${escapeHtml(result.connection)}</p></article>${result.warning ? `<div class="ia-status warning">${escapeHtml(result.warning)}</div>` : ''}<div class="ia-status">${escapeHtml(result.provider)}</div>`;
      renderChatThread();
    };

    const renderJargonSignal = (
      context: ExtractedPageContext,
      passageId: string,
      selection: string,
      result: SelectionExplanation,
    ) => {
      const passage = context.passages.find((item) => item.id === passageId);
      const target = passage ? document.querySelector<HTMLElement>(passage.selector) : undefined;
      if (!target || target.closest('[data-intellect-root]')) return;
      clearJargonSignal();
      const signal = document.createElement('button');
      signal.type = 'button';
      signal.className = 'ia-inline-signal ia-jargon-signal';
      signal.innerHTML = `<strong>Plain English</strong><span>${escapeHtml(compactText(result.explanation, 220))}</span>`;
      signal.setAttribute('aria-label', `Simplify technical language: ${compactText(result.explanation, 180)}`);
      signal.addEventListener('click', () => {
        setOpen(true);
        highlightSelectedText(selection);
        renderSelectionResult(selection, result);
      });
      markerLayer.append(signal);
      jargonTarget = { button: signal, target };
      positionMarkers();
    };

    const maybeSimplifyJargon = async (context: ExtractedPageContext) => {
      if (!settings.autoAnalyze || settings.attentionMode === 'quiet' || jargonInFlight) return;
      const candidate = context.passages
        .map((passage) => ({ passage, jargon: detectComplexJargon(passage.text) }))
        .filter((item): item is { passage: ExtractedPageContext['passages'][number]; jargon: NonNullable<ReturnType<typeof detectComplexJargon>> } => Boolean(item.jargon))
        .sort((left, right) => (right.jargon.score - left.jargon.score) || (left.passage.position - right.passage.position))[0];
      if (!candidate) return;
      const fingerprint = `${candidate.passage.id}:${candidate.jargon.text}`;
      if (fingerprint === lastJargonFingerprint) return;
      lastJargonFingerprint = fingerprint;
      jargonInFlight = true;
      try {
        const response = await sendRuntimeMessage({
          type: 'EXPLAIN_SELECTION',
          selection: candidate.jargon.text,
          title: context.title,
          url: context.url,
        });
        if (response.ok && 'explanation' in response && response.explanation.provider !== 'local-relevance' && !response.explanation.warning) {
          renderJargonSignal(context, candidate.passage.id, candidate.jargon.text, response.explanation);
        }
      } catch {
        // Automatic reading help is optional; never turn a model/network failure
        // into a visible page error or an unhandled background rejection.
      } finally {
        jargonInFlight = false;
      }
    };

    const explainCurrentSelection = async (provided?: string) => {
      if (!runtimeEnabled) return;
      const selection = provided?.trim() || document.getSelection()?.toString().trim() || '';
      if (!selection) return;
      setOpen(true);
      highlightSelectedText(selection);
      body.innerHTML = `<div class="ia-kicker">Simplify this passage</div><div class="ia-selection">${escapeHtml(selection.slice(0, 1200))}</div><div class="ia-spinner"></div><p class="ia-muted" style="text-align:center">Translating the jargon into plain English…</p>`;
      try {
        const response = await sendRuntimeMessage({
          type: 'EXPLAIN_SELECTION',
          selection,
          title: document.title,
          url: location.href,
        });
        if (!response.ok || !('explanation' in response)) {
          if (response.ok) renderError('Unexpected response.');
          else renderError(response.error, response.code);
          return;
        }
        renderSelectionResult(selection, response.explanation);
      } catch (error) {
        renderError(error instanceof Error ? error.message : 'The selected text could not be explained.');
      }
    };

    launcher.addEventListener('click', () => {
      setOpen(true);
      if (!analysis) void runAnalysis('manual');
    });
    shadow.querySelector<HTMLButtonElement>('.ia-close')!.addEventListener('click', () => setOpen(false));
    shadow.querySelector<HTMLButtonElement>('.ia-settings')!.addEventListener('click', () => void chrome.runtime.openOptionsPage());
    body.querySelector<HTMLButtonElement>('.ia-analyze')!.addEventListener('click', () => void runAnalysis('manual'));
    shadow.querySelectorAll<HTMLButtonElement>('[data-chat-prompt]').forEach((button) => {
      button.addEventListener('click', () => {
        chatInput.value = button.dataset.chatPrompt ?? '';
        chatForm.requestSubmit();
      });
    });
    chatInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        chatForm.requestSubmit();
      }
    });
    chatForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!runtimeEnabled) return;
      const question = chatInput.value.trim();
      if (!question || chatPending) return;
      const history: PageConversationTurn[] = chatMessages
        .filter((message) => !message.errorCode)
        .map(({ role, content }) => ({ role, content }))
        .slice(-8);
      chatMessages.push({ role: 'user', content: question });
      chatInput.value = '';
      chatPending = true;
      chatInput.disabled = true;
      chatSend.disabled = true;
      setOpen(true);
      renderChatThread();
      try {
        const context = extractPageContext(document, location.href, {
          maxCharacters: settings.maxSourceCharacters * 2,
        });
        const response = await sendRuntimeMessage({
          type: 'CHAT_WITH_PAGE',
          question,
          context,
          history,
        });
        if (response.ok && 'chat' in response) {
          chatMessages.push({
            role: 'assistant',
            content: response.chat.answer,
            citations: response.chat.citations,
            suggestedQuestions: response.chat.suggestedQuestions,
            provider: `${response.chat.provider.id}/${response.chat.provider.model}`,
            ...(response.chat.warning ? { warning: response.chat.warning } : {}),
          });
        } else {
          chatMessages.push({
            role: 'assistant',
            content: response.ok ? 'The model returned an unexpected response.' : response.error,
            ...(!response.ok && response.code ? { errorCode: response.code } : {}),
          });
        }
      } catch (error) {
        chatMessages.push({
          role: 'assistant',
          content: error instanceof Error ? error.message : 'The conversation could not continue.',
        });
      } finally {
        chatPending = false;
        chatInput.disabled = false;
        chatSend.disabled = false;
        renderChatThread();
        chatInput.focus();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isOpen) setOpen(false);
    });
    let markerFrame = 0;
    const refreshMarkerPositions = () => {
      if (markerFrame) return;
      markerFrame = requestAnimationFrame(() => {
        markerFrame = 0;
        positionMarkers();
      });
    };
    window.addEventListener('resize', refreshMarkerPositions, { passive: true });
    window.addEventListener('scroll', refreshMarkerPositions, { passive: true, capture: true });
    document.addEventListener('mouseup', (event) => {
      if (!runtimeEnabled) return;
      selectionChip?.remove();
      selectionChip = undefined;
      const selection = document.getSelection()?.toString().trim() ?? '';
      if (selection.length < 12 || selection.length > 4000) return;
      pendingSelectionRange = document.getSelection()?.rangeCount
        ? document.getSelection()?.getRangeAt(0).cloneRange()
        : undefined;
      const mouse = event as MouseEvent;
      selectionChip = document.createElement('button');
      selectionChip.className = 'ia-selection-chip';
      selectionChip.textContent = 'Simplify with Intellect';
      selectionChip.style.left = `${Math.min(mouse.clientX + 8, window.innerWidth - 160)}px`;
      selectionChip.style.top = `${Math.max(8, mouse.clientY - 42)}px`;
      selectionChip.addEventListener('click', () => {
        selectionChip?.remove();
        void explainCurrentSelection(selection);
      });
      shadow.append(selectionChip);
    });

    chrome.runtime.onMessage.addListener((command: ContentCommand, _sender, sendResponse) => {
      if (command.type === 'INTELLECT_PING') {
        sendResponse({ ok: true });
        return;
      }
      if (command.type === 'INTELLECT_UPDATE_SETTINGS') {
        applySettings(command.settings);
        sendResponse({ ok: true });
        return;
      }
      if (command.type === 'INTELLECT_SET_ENABLED') {
        setRuntimeEnabled(command.enabled);
        sendResponse({ ok: true });
        return;
      }
      if (command.type === 'INTELLECT_TOGGLE_PANEL') setOpen(!isOpen);
      if (command.type === 'INTELLECT_TRIGGER_ANALYSIS') void runAnalysis('manual', true);
      if (command.type === 'INTELLECT_SHOW_SELECTION') void explainCurrentSelection(command.selection);
      if (command.type === 'INTELLECT_SEND_CONTEXT_TO_MAC') {
        const context = extractPageContext(document, location.href, {
          maxCharacters: settings.maxSourceCharacters * 2,
        });
        void sendRuntimeMessage({ type: 'SEND_CONTEXT_TO_MAC', context }).then((response) => {
          sendResponse({ ok: response.ok && 'sent' in response && response.sent });
        });
        return true;
      }
    });

    startAutomaticAwareness();
  },
});
