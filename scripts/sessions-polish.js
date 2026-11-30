#!/usr/bin/env node
// Sessions sidebar polish (Claude Code "Sessions" webview), Linear-style grid.
// One grid for every row: 8px inset, 16px leading slot, 8px gap, text at +32, trailing items end 8px from the edge.
// Rows 30px, controls 32px, sentence-case section labels, icon-text gap 8px everywhere.
// Edits settings as text (comments kept), idempotent: rerun after a kit build or save.
// Usage: node scripts/sessions-polish.js [settings.json ...]   (default: default profile + every VS Code profile)
const fs = require('fs');
const os = require('os');
const path = require('path');
const jsonc = require('../lib/vendor/jsonc-parser/main.js');

const WV = 'custom-ui-style.webview.stylesheet';
const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' } };
const set = (t, p, v) => jsonc.applyEdits(t, jsonc.modify(t, p, v, FORMAT));
const parse = (t) => jsonc.parse(t, [], { allowTrailingComma: true }) || {};

const SB = '[class*="sessionsBody_"]';
const SH = '[class*="sectionHeader_"]';
const ROW = { height: '30px !important', 'min-height': '30px !important', padding: '0 8px !important', gap: '8px !important', 'margin-top': '0 !important', 'border-radius': 'var(--mk-r-8) !important' };
const SLOT14 = { width: '14px !important', height: '14px !important', margin: '0 1px !important', 'flex-shrink': '0' }; // 14px glyph in a 16px slot

// Each entry merges these properties into the rule (other properties stay).
const RULES = {
  // page: side padding matches the view title inset; 4px top so the first section sits right under the title hairline
  '[class*="root_"]:has(> [class*="sectionHeader_"])': { padding: '4px 20px 20px !important' },

  // section headers: chevron in the same 16px slot as rows, label on the +32 text line, icons end 8px from the edge
  [SH]: { 'min-height': '28px', 'margin-bottom': '8px', 'padding-right': '4px', gap: '2px' },
  [`${SH} [class*="sectionToggle_"]`]: { padding: '0 8px !important', gap: '8px !important', height: '28px !important' },
  [`${SH} [class*="sectionChevron_"]`]: { ...SLOT14, color: 'var(--mk-fg-faint) !important' },
  [`${SH} [class*="sectionLabel_"]`]: { 'font-size': '12px !important', 'font-weight': '500 !important', 'line-height': '16px', 'text-transform': 'none !important', 'letter-spacing': '0 !important' },
  [`${SH} [class*="sectionLink_"]`]: { width: '24px', height: '24px', 'min-height': '24px !important', 'border-radius': 'var(--mk-r-6)' },
  '.mkDashBtn': { width: '24px', height: '24px', 'border-radius': 'var(--mk-r-6)' },
  [`${SH}:has(+ ${SB}) [class*="sectionLabel_"]::after`]: { height: '18px', padding: '0 7px 0 16px', background: 'radial-gradient(circle at 8px 50%, #98c379 0 3px, transparent 3.5px), rgba(152, 195, 121, 0.10)' },

  // account card: label and percent share a baseline
  '[class*="accountUsageBody_"] [class*="usageBarHeader_"]': { 'align-items': 'baseline !important' },

  // control stack: 32px tall, 8px apart, 12px before the list
  [SB]: { gap: '8px' },
  [`${SB} > [class*="root_"]`]: { gap: '8px' },
  [`${SB} [class*="newSessionButton_"]`]: { height: '32px', gap: '8px !important' },
  [`${SB} [class*="newSessionIcon_"]`]: { width: '16px !important', height: '16px !important', 'flex-shrink': '0' },
  [`${SB} [class*="segmented_"]`]: { 'box-sizing': 'border-box' },
  [`${SB} [class*="segmented_"] > [class*="tab_"]`]: { height: '26px', gap: '8px !important' },
  [`${SB} [class*="tabIcon_"]`]: { width: '16px !important', height: '16px !important' },
  [`${SB} [class*="searchInput_"]`]: { 'box-sizing': 'border-box !important', height: '32px !important', padding: '0 28px 0 31px !important', 'line-height': '30px !important' },
  [`${SB} [class*="searchIcon_"]`]: { width: '14px !important', height: '14px !important', left: '9px !important' },
  [`${SB} [class*="searchClearButton_"]`]: { right: '7px !important' },

  // list: groups and sessions on one grid
  [`${SB} [class*="sessionsList_"]`]: { gap: '2px !important', 'margin-top': '4px' },
  [`${SB} [class*="groupHeader_"]`]: ROW,
  [`${SB} [class*="groupChevron_"]`]: { ...SLOT14, color: 'var(--mk-fg-faint) !important' },
  [`${SB} [class*="groupName_"]`]: { 'line-height': '16px' },
  [`${SB} [class*="groupCount_"]`]: { 'font-size': '11px !important', 'line-height': '16px', 'min-width': '16px', 'text-align': 'right', 'border-radius': '0 !important' },
  [`${SB} [class*="sessionItem_"]`]: ROW,
  [`${SB} [class*="sessionItem_"] [class*="sessionName_"]`]: { 'line-height': '16px' },
  [`${SB} [class*="sessionItem_"] [class*="sessionTime_"]`]: { 'line-height': '16px' },
  [`${SB} [class*="sessionItem_"] [class*="actionButton_"]`]: { width: '22px', height: '22px', 'border-radius': 'var(--mk-r-6)' },
};

function run(text) {
  let t = text;
  if (!parse(t)[WV]) return t;
  for (const [sel, props] of Object.entries(RULES)) for (const [p, v] of Object.entries(props)) t = set(t, [WV, sel, p], v);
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
module.exports = { run, RULES };
