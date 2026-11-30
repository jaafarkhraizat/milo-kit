#!/usr/bin/env node
// Anti-slop pass (Hephaestus agent/rules/anti-slop.md) over VS Code + the Milo Kit chat.
// Edits settings as text (comments kept), idempotent: safe to run again after a kit build or save.
// Usage: node scripts/antislop.js [settings.json ...]   (default: the default profile + every VS Code profile)
const fs = require('fs');
const os = require('os');
const path = require('path');
const jsonc = require('../lib/vendor/jsonc-parser/main.js');

const WV = 'custom-ui-style.webview.stylesheet';
const WB = 'custom-ui-style.stylesheet';
const COLORS = 'workbench.colorCustomizations';
const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' } };
const set = (t, p, v) => jsonc.applyEdits(t, jsonc.modify(t, p, v, FORMAT));
const parse = (t) => jsonc.parse(t, [], { allowTrailingComma: true }) || {};

// ── Palette (Milo Kit "custom": slate side/card, blue accent) ────────────────
const P = {
  gap: '#0a0c0e', side: '#0d0f12', strip: '#121418', editor: '#111317', card: '#16191e', cardHi: '#1d2127', cardHi2: '#262b33',
  text: '#e6e8ec', body: '#c3c8cf', muted: '#8a919b', faint: '#5b626c', lineNo: '#454c56',
  accent: '#3f74e0', accentHover: '#5084ea', accentSoft: '#82a9f5', link: '#6ea8fe', linkHi: '#a5c8ff',
};

// ── 1. Workbench colors: keys the base theme (Theme Mix) leaked through ──────
const THEME_MIX = {
  // status bar matched the side panels' surface, not the base theme's #21252b band
  'statusBar.background': P.side, 'statusBar.border': P.side, 'statusBar.noFolderBackground': P.side, 'statusBar.foreground': P.muted,
  'statusBarItem.remoteBackground': P.side, 'statusBarItem.remoteForeground': P.accentSoft,
  // floating panels: the gap separates them, so borders go
  'panel.border': '#00000000', 'terminal.border': '#00000000', 'editorGroup.border': P.gap,
  'sash.hoverBorder': P.accent + '80',
  // keyboard focus was a grey #3e4452c3 ring: visible accent ring instead
  'focusBorder': P.accent + '99', 'list.focusOutline': P.accent + '99', 'list.inactiveFocusOutline': '#00000000',
  'list.activeSelectionBackground': P.accent + '26', 'list.activeSelectionForeground': P.text,
  'list.inactiveSelectionBackground': '#ffffff0d', 'list.focusBackground': '#ffffff0a', 'list.hoverBackground': '#ffffff08',
  'list.highlightForeground': P.accentSoft,
  // badges were grey on grey (#282c34): counts unreadable
  'badge.background': P.accent, 'badge.foreground': '#ffffff', 'activityBarBadge.background': P.accent, 'activityBarBadge.foreground': '#ffffff',
  // one solid accent on primary actions; secondary stays quiet
  'button.background': P.accent, 'button.foreground': '#ffffff', 'button.hoverBackground': P.accentHover,
  'button.secondaryBackground': P.cardHi, 'button.secondaryForeground': P.body, 'button.secondaryHoverBackground': P.cardHi2,
  // inputs sat darker than the panel they were on (#1d1f23 on #15171b) with no edge
  'input.background': P.card, 'input.border': '#ffffff12', 'input.foreground': P.body, 'input.placeholderForeground': P.faint,
  'inputOption.activeBorder': P.accent, 'inputOption.activeBackground': P.accent + '33',
  'dropdown.background': P.card, 'dropdown.border': '#ffffff12', 'checkbox.border': '#ffffff1f', 'checkbox.background': P.card,
  // editor: quieter line highlight, no white boxes around every selection match
  'editor.lineHighlightBackground': '#ffffff06', 'editor.lineHighlightBorder': '#00000000',
  'editor.selectionBackground': P.accent + '40', 'editor.inactiveSelectionBackground': P.accent + '20',
  'editor.selectionHighlightBackground': P.accent + '1f', 'editor.selectionHighlightBorder': '#00000000',
  'editor.wordHighlightBackground': '#ffffff0d', 'editor.wordHighlightStrongBackground': '#ffffff14',
  'editor.findMatchBackground': P.accent + '66', 'editor.findMatchHighlightBackground': P.accent + '29',
  'editorBracketMatch.background': P.accent + '26', 'editorBracketMatch.border': '#00000000',
  'editorIndentGuide.background1': '#ffffff0d', 'editorIndentGuide.activeBackground1': '#ffffff26',
  'editorLineNumber.foreground': P.lineNo, 'editorLineNumber.activeForeground': P.body,
  'editorCursor.foreground': P.accentSoft, 'terminalCursor.foreground': P.accentSoft, 'terminal.selectionBackground': P.accent + '40',
  'peekView.border': '#ffffff14', 'peekViewEditor.background': P.editor, 'peekViewResult.background': P.side,
  'peekViewEditor.matchHighlightBackground': P.accent + '33', 'peekViewResult.matchHighlightBackground': P.accent + '33',
  // scrollbars: no shadow strip, neutral thumb
  'scrollbar.shadow': '#00000000', 'scrollbarSlider.background': '#ffffff12', 'scrollbarSlider.hoverBackground': '#ffffff1f',
  'scrollbarSlider.activeBackground': P.accent + '66',
  'widget.shadow': '#00000059',
  'menu.background': P.card, 'menu.border': '#ffffff12', 'menu.selectionBackground': P.accent + '2e', 'menu.separatorBackground': '#ffffff12',
  'sideBarTitle.foreground': P.body, 'sideBarSectionHeader.foreground': P.muted,
  'panelTitle.activeForeground': P.text, 'panelTitle.inactiveForeground': P.muted, 'panelTitle.activeBorder': P.accent,
  'activityBarTop.foreground': P.text, 'activityBarTop.inactiveForeground': P.muted, 'activityBarTop.activeBorder': '#00000000', // see chrome-polish.js
  'titleBar.activeForeground': P.muted, 'titleBar.inactiveForeground': P.faint,
  'textLink.foreground': P.link, 'textLink.activeForeground': P.linkHi,
  'keybindingLabel.background': '#ffffff0d', 'keybindingLabel.border': '#ffffff14', 'keybindingLabel.bottomBorder': '#ffffff14', 'keybindingLabel.foreground': P.body,
};

// ── 2. Workbench stylesheet ──────────────────────────────────────────────────
const TAB = '.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab';
// floating layers keep one ring + one shadow; the inset top "bevel" goes (SLOP-10)
const FLOAT_SHADOW = '0 0 0 1px rgba(255, 255, 255, 0.07), 0 16px 40px -12px rgba(0, 0, 0, 0.6) !important';
const SENTENCE = { 'text-transform': 'none !important', 'letter-spacing': '0 !important' };
const WB_RULES = {
  '.monaco-workbench .part.editor, .monaco-workbench .part.sidebar, .monaco-workbench .part.auxiliarybar, .monaco-workbench .part.panel':
    { 'clip-path': 'none !important' },
  [TAB]: { 'border-radius': 'var(--mk-r-8)', 'margin': '5px 2px 0 2px', 'height': '28px !important', 'line-height': '28px' },
  [`${TAB}.active`]: { 'box-shadow': '0 0 0 1px rgba(255, 255, 255, 0.06)' },
  '.quick-input-widget': {
    'border-radius': 'var(--mk-r-12) !important', 'overflow': 'hidden', 'backdrop-filter': 'none !important', '-webkit-backdrop-filter': 'none !important',
    'box-shadow': FLOAT_SHADOW,
  },
  '.monaco-editor .suggest-widget, .monaco-editor .find-widget, .monaco-hover, .monaco-workbench .notification-toast, .monaco-workbench .notifications-center': {
    'border-radius': 'var(--mk-r-10) !important', 'overflow': 'hidden', 'backdrop-filter': 'none !important', '-webkit-backdrop-filter': 'none !important',
    'box-shadow': FLOAT_SHADOW,
  },
  '.monaco-menu-container, .monaco-menu .monaco-action-bar.vertical': { 'border-radius': 'var(--mk-r-10) !important' },
  '.monaco-list .monaco-list-row': { 'border-radius': 'var(--mk-r-6)' },
  '.quick-input-widget .quick-input-list .monaco-list-row': { 'border-radius': 'var(--mk-r-8) !important' },
  '.quick-input-widget .monaco-inputbox': { 'border-radius': 'var(--mk-r-8) !important', 'background-color': 'rgba(255, 255, 255, 0.04) !important' },
  // SLOP-07: VS Code's tracked-uppercase view titles ("EXPLORER", "PROBLEMS") become sentence case
  '.monaco-pane-view .pane > .pane-header > .title, .monaco-workbench .part.sidebar > .title > .title-label h2, .monaco-workbench .part.auxiliarybar > .title > .title-label h2':
    { ...SENTENCE, 'font-size': '12px !important', 'font-weight': '600 !important' },
  '.monaco-workbench .pane-composite-part > .title > .composite-bar-container > .composite-bar > .monaco-action-bar .action-item, .monaco-workbench .pane-composite-part > .header-or-footer > .composite-bar-container > .composite-bar > .monaco-action-bar .action-item':
    SENTENCE,
  '.open-editors .monaco-list .monaco-list-row .editor-group': { ...SENTENCE, 'font-size': '12px !important', 'font-weight': '600 !important' },
  '.settings-tabs-widget > .monaco-action-bar .action-item .action-label, .monaco-editor .settings-header-widget .title-container .title, .extension-editor > .body > .navbar > .monaco-action-bar > .actions-container > .action-item > .action-label':
    SENTENCE,
};
const WB_VARS = { '--mk-gap': 'rgb(15 17 20)', '--mk-r-6': '6px', '--mk-r-8': '8px', '--mk-r-10': '10px', '--mk-r-12': '12px' };

// ── 3. Plain settings: performance ───────────────────────────────────────────
const PLAIN = {
  'editor.largeFileOptimizations': true, // was false: big files got full tokenizing and folding
  'editor.cursorSmoothCaretAnimation': 'explicit', // animate jumps only, not every keystroke
  'workbench.list.smoothScrolling': false, // lists move instantly on arrow keys
  'terminal.integrated.smoothScrolling': false,
  'telemetry.telemetryLevel': 'off',
  'files.watcherExclude': {
    '**/.git/objects/**': true, '**/.git/subtree-cache/**': true, '**/.hg/store/**': true,
    '**/node_modules/**': true, '**/dist/**': true, '**/.next/**': true, '**/build/**': true, '**/*.nosync/**': true,
  },
};

// ── 4. Chat (Milo Kit webview) ───────────────────────────────────────────────
function chatEdits(t) {
  const wv = parse(t)[WV];
  if (!wv) return t;
  t = set(t, [WV, 'html:root', '--mk-hi'], '0 0 transparent'); // the inset top bevel on every raised element
  t = set(t, [WV, 'html:root', '--mk-gap'], 'rgb(15 17 20)');
  for (const [sel, rule] of Object.entries(wv)) {
    const v = (p) => (rule[p] === undefined ? '' : String(rule[p]));
    const imp = (p, x) => (/!important/.test(v(p)) ? `${x} !important` : x); // keep the old priority
    // SLOP-07 tracked-uppercase labels -> sentence case, one step larger, readable muted grey
    if (/uppercase/.test(v('text-transform'))) {
      t = set(t, [WV, sel, 'text-transform'], imp('text-transform', 'none'));
      if (rule['letter-spacing'] !== undefined) t = set(t, [WV, sel, 'letter-spacing'], imp('letter-spacing', '0'));
      if (/^(10\.5|11)px/.test(v('font-size'))) t = set(t, [WV, sel, 'font-size'], imp('font-size', '12px'));
      if (/^500( !important)?$/.test(v('font-weight'))) t = set(t, [WV, sel, 'font-weight'], imp('font-weight', '600'));
      if (/^500 10\.5px/.test(v('font'))) t = set(t, [WV, sel, 'font'], imp('font', '600 12px/1.2 Geist, sans-serif'));
      if (/fg-faint|fg-12|#6f7785/.test(v('color'))) t = set(t, [WV, sel, 'color'], imp('color', 'var(--mk-fg-muted)'));
    } else if (/sectionLabel_/.test(sel) && /^0\.0[4-9]em/.test(v('letter-spacing'))) {
      t = set(t, [WV, sel, 'letter-spacing'], '0 !important');
    }
    // SLOP-01 two-stop gradient on the New session button -> flat accent
    if (/newSessionButton_/.test(sel) && /linear-gradient/.test(v('background'))) {
      t = set(t, [WV, sel, 'background'], /:hover/.test(sel) ? 'var(--mk-accent-hover) !important' : 'var(--mk-accent) !important');
    }
    // key caps: flat fill (the inset bottom edge still reads as a key)
    if (/data-mk-t="key"/.test(sel)) {
      const m = /^linear-gradient\((.+),\s*([^,]+)\)$/.exec(v('background'));
      if (m) t = set(t, [WV, sel, 'background'], m[2].trim());
    }
    // SLOP-10: 16px corners on menus and panels -> 12px. Message bubbles and the composer keep their shape.
    if (/^\[class\^="menuPopup_"\]|accountUsageBody_|^\.mkSkBody$/.test(sel) && /--mk-r-16/.test(v('border-radius'))) {
      t = set(t, [WV, sel, 'border-radius'], v('border-radius').replace('--mk-r-16', '--mk-r-12'));
    }
    if (sel === '.mkUsage' && /^(16px|var\(--mk-r-16\))$/.test(v('border-radius'))) t = set(t, [WV, sel, 'border-radius'], 'var(--mk-r-12)');
  }
  if (!('--mk-r-12' in (parse(t)[WV]['html:root'] || {}))) t = set(t, [WV, 'html:root', '--mk-r-12'], '12px');
  return t;
}

function run(text) {
  let t = text;
  const data = parse(t);
  if (data[COLORS] && data[COLORS]['[Kanagawa Dragon]']) t = set(t, [COLORS, '[Kanagawa Dragon]'], undefined); // unused theme block
  for (const [k, v] of Object.entries(THEME_MIX)) t = set(t, [COLORS, '[Theme Mix]', k], v);
  if (data[WB]) {
    for (const [sel, rule] of Object.entries(WB_RULES)) t = set(t, [WB, sel], rule);
    for (const [k, v] of Object.entries(WB_VARS)) t = set(t, [WB, 'body', k], v);
  }
  for (const [k, v] of Object.entries(PLAIN)) t = set(t, [k], v);
  t = chatEdits(t);
  const errors = [];
  jsonc.parse(t, errors, { allowTrailingComma: true });
  if (errors.length) throw new Error('result does not parse');
  return t;
}

if (require.main === module) {
  const user = path.join(os.homedir(), 'Library/Application Support/Code/User');
  let files = process.argv.slice(2);
  if (!files.length) {
    files = [path.join(user, 'settings.json')];
    try { for (const d of fs.readdirSync(path.join(user, 'profiles'))) { const f = path.join(user, 'profiles', d, 'settings.json'); if (fs.existsSync(f)) files.push(f); } } catch (e) { /* none */ }
  }
  for (const f of files) {
    const before = fs.readFileSync(f, 'utf8');
    const after = run(before);
    if (after === before) { console.log('unchanged', f); continue; }
    fs.writeFileSync(f, after);
    console.log('updated', f, `${before.length} -> ${after.length} bytes`);
  }
}
module.exports = { run };
