#!/usr/bin/env node
// Chrome polish: the side bar tab strip, its title row, and every icon button in the chat header,
// brought onto one grid (Linear-style): 28px hit boxes, 16px Remix line icons, 6px corners, 2px gaps,
// one muted icon colour that brightens on hover, content edge 20px in.
// Edits settings as text (comments kept), idempotent. Run AFTER antislop.js and sessions-polish.js.
// Usage: node scripts/chrome-polish.js [settings.json ...]   (default: default profile + every VS Code profile)
const fs = require('fs');
const os = require('os');
const path = require('path');
const jsonc = require('../lib/vendor/jsonc-parser/main.js');

const WB = 'custom-ui-style.stylesheet';
const WV = 'custom-ui-style.webview.stylesheet';
const COLORS = 'workbench.colorCustomizations';
const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' } };
const set = (t, p, v) => jsonc.applyEdits(t, jsonc.modify(t, p, v, FORMAT));
const parse = (t) => jsonc.parse(t, [], { allowTrailingComma: true }) || {};

// Remix line icons vendored in lib/remix, used as masks so they take the button colour
function ico(name) {
  let s = fs.readFileSync(path.join(__dirname, '../lib/remix', name + '.svg'), 'utf8').replace(/\s+/g, ' ').trim();
  if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
}

// ── 1. Workbench colours ─────────────────────────────────────────────────────
const THEME_MIX = {
  // inactive tab icons were #5b626c AND faded to 55%: near invisible, and the fade dimmed their badges too
  'activityBarTop.foreground': '#e6e8ec',
  'activityBarTop.inactiveForeground': '#8a919b',
  'activityBarTop.activeBorder': '#00000000', // active tab = filled box, no underline
  'sideBarActivityBarTop.border': '#00000000', // one hairline only, under the title row
  'sideBarTitle.border': '#ffffff0f',
};

// ── 2. Workbench: side bar tab strip + title row ─────────────────────────────
const HDR = '.monaco-workbench .pane-composite-part > .header-or-footer.header';
const BAR = `${HDR} > .composite-bar-container > .composite-bar > .monaco-action-bar`;
const ITEM = `${BAR} .action-item.icon`;
const TITLE = '.monaco-workbench .part.sidebar > .composite.title, .monaco-workbench .part.auxiliarybar > .composite.title';
const TITLE_H2 = '.monaco-workbench .part.sidebar > .composite.title .title-label h2, .monaco-workbench .part.auxiliarybar > .composite.title .title-label h2';
const WB_RULES = {
  // strip: first icon glyph lands 20px in, same edge as the title text and the content below
  [HDR]: { padding: '0 12px 0 14px !important', 'align-items': 'center', 'border-bottom': 'none !important', 'box-shadow': 'none !important' },
  [`${BAR} .actions-container`]: { gap: '2px !important', 'align-items': 'center', 'justify-content': 'flex-start !important' },
  // every tab is the same 28px box, so the spacing is even whatever the icon type
  [ITEM]: {
    width: '28px !important', height: '28px !important', flex: '0 0 28px !important', padding: '0 !important', margin: '0 !important',
    display: 'flex !important', 'align-items': 'center', 'justify-content': 'center', position: 'relative', 'border-radius': '6px',
    transition: 'background-color 120ms ease',
  },
  [`${ITEM}:hover`]: { 'background-color': 'rgba(255, 255, 255, 0.05)' },
  [`${ITEM}.checked`]: { 'background-color': 'rgba(255, 255, 255, 0.08)' },
  // font icons (codicons) and image icons (extensions such as Claude) both draw at 16px
  [`${ITEM} .action-label.codicon`]: {
    width: '16px !important', height: '16px !important', 'font-size': '16px !important', 'line-height': '16px !important',
    padding: '0 !important', margin: '0 !important', display: 'block !important', 'background-color': 'transparent !important', opacity: '1 !important',
  },
  [`${ITEM} .action-label:not(.codicon)`]: {
    width: '16px !important', height: '16px !important', padding: '0 !important', margin: '0 !important', opacity: '1 !important',
    '-webkit-mask-size': '16px 16px !important', 'mask-size': '16px 16px !important',
  },
  // count badge: top-right corner with a cut-out ring, not stamped over the icon's lower half
  [`${ITEM} .badge.compact .badge-content`]: {
    top: '1px !important', right: '0 !important', left: 'auto !important', 'min-width': '14px !important', height: '14px !important',
    'line-height': '14px !important', 'font-size': '9px !important', 'font-weight': '600 !important', padding: '0 4px !important',
    'box-sizing': 'border-box !important', 'box-shadow': '0 0 0 2px var(--vscode-sideBar-background)',
  },
  // title row: text centred in its row (the old 4px nudge pushed it into the content), 20px in, calmer weight
  '.monaco-workbench .pane-composite-part > .title > .title-label': { transform: 'none' },
  [TITLE]: { 'padding-left': '8px', 'border-bottom': '1px solid rgba(255, 255, 255, 0.06)' },
  [TITLE_H2]: { 'font-size': '13px !important', 'font-weight': '500 !important', color: '#e6e8ec' },
};
// older rules this pass replaces: opacity fades and a 28px label box that skewed image icons
const WB_DROP = (k) => /\.composite-bar \.action-item(\.checked|:not\(\.checked\)|:hover) \.action-label$/.test(k)
  || (/header-or-footer/.test(k) && /\.action-item(\.icon)? \.action-label$/.test(k));

// ── 3. Chat header + side bar section header (webview) ───────────────────────
const HB = '[class*="header_"]:has(> .ccUsage)';
const BTN = `${HB} > :is(.mkSkBtn, .mkNotesBtn, .mkSpace, button[aria-label="Bookmarks"], .mkMapToggle)`;
const SH = '[class*="sectionHeader_"]';
const QUIET = { color: 'var(--mk-fg-muted) !important', background: 'transparent' };
const HOVER = { color: 'var(--mk-fg) !important', background: 'rgba(255, 255, 255, 0.055) !important' };
const MASK = (v) => ({ '--mk-ico': v });
const GLYPH = {
  content: "''", width: '16px', height: '16px', flex: 'none', background: 'currentColor',
  '-webkit-mask': 'var(--mk-ico) center / 16px 16px no-repeat', mask: 'var(--mk-ico) center / 16px 16px no-repeat',
};
const WV_RULES = {
  [`${HB} > .mkTokens`]: { height: '24px', margin: '0 6px 0 0' },
  [BTN]: {
    ...QUIET, display: 'inline-flex !important', 'align-items': 'center', 'justify-content': 'center', gap: '4px',
    width: 'auto !important', height: '28px !important', 'min-width': '28px !important', padding: '0 6px !important',
    margin: '0 0 0 2px !important', 'box-sizing': 'border-box', 'border-radius': '6px !important',
    border: '0 !important', 'box-shadow': 'none', outline: 'none',
  },
  [`${BTN}:hover`]: HOVER,
  [`${BTN} > svg`]: { display: 'none !important' },
  [`${BTN}::before`]: GLYPH,
  [`${HB} > .mkSkBtn`]: MASK(ico('flashlight-line')),
  [`${HB} > .mkNotesBtn`]: MASK(ico('message-3-line')),
  [`${HB} > .mkSpace`]: MASK(ico('sparkling-line')),
  [`${HB} > button[aria-label="Bookmarks"]`]: MASK(ico('bookmark-line')),
  [`${HB} > .mkMapToggle`]: MASK(ico('layout-right-2-line')),
  [`${HB} > .mkNotesBtn > b`]: { font: "500 11px/1 'Geist Mono', Menlo, monospace", color: 'inherit' },
  [`${HB} > .mkNotesBtn[data-has]`]: { color: 'var(--mk-accent-soft) !important' },
  [`${HB} > .mkSkBtn[aria-expanded="true"]`]: { color: '#f59f4c !important', background: 'rgba(245, 159, 76, 0.14) !important' },
  [`${HB} > .mkMapToggle[aria-pressed="true"]`]: { color: 'var(--mk-accent-soft) !important', background: 'color-mix(in srgb, var(--mk-accent) 16%, transparent) !important' },
  // section header: the usage button matches Claude's arrow link beside it (same icon set, size, colour)
  [`${SH} > .mkDashBtn`]: { ...QUIET, ...MASK(ico('bar-chart-2-line')), width: '24px', height: '24px', 'border-radius': '6px' },
  [`${SH} > .mkDashBtn:hover`]: HOVER,
  [`${SH} > .mkDashBtn > svg`]: { display: 'none !important' },
  [`${SH} > .mkDashBtn::before`]: GLYPH,
  [`${SH} > .mkDashBtn[aria-pressed="true"]`]: { color: 'var(--mk-accent-soft) !important', background: 'color-mix(in srgb, var(--mk-accent) 16%, transparent) !important' },
  [`${SH} [class*="sectionLink_"]`]: { 'border-radius': '6px' },
};

function run(text) {
  let t = text;
  const data = parse(t);
  for (const [k, v] of Object.entries(THEME_MIX)) t = set(t, [COLORS, '[Theme Mix]', k], v);
  if (data[WB]) {
    for (const k of Object.keys(data[WB])) if (WB_DROP(k)) t = set(t, [WB, k], undefined);
    for (const [sel, props] of Object.entries(WB_RULES)) for (const [p, v] of Object.entries(props)) t = set(t, [WB, sel, p], v);
  }
  if (data[WV]) for (const [sel, props] of Object.entries(WV_RULES)) for (const [p, v] of Object.entries(props)) t = set(t, [WV, sel, p], v);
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
module.exports = { run, WB_RULES, WV_RULES, THEME_MIX };
