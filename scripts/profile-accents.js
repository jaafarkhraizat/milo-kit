#!/usr/bin/env node
// Per-account accents for VS Code profiles (Personal / Bonat / CME), keyed by each profile's window.title.
// Only the title bar and accents are tinted; side bars, status bar and panels stay neutral (#0d0f12).
//   1. In every profile: swaps the kit's blue accent family inside workbench.colorCustomizations["[Theme Mix]"]
//      for the profile's accent, tints the title bar, sets the active tab top line and activity bar icon colour.
//   2. In default + every profile: the chat accent vars (--mk-accent*, --mk-link*) in the webview stylesheet become
//      color-mix() of var(--vscode-button-background), so the custom-ui-style.* block stays IDENTICAL everywhere
//      while the chat and empty-state Milo follow each profile's button colour.
// Run LAST: after the kit installer, antislop.js, sessions-polish.js and chrome-polish.js (antislop resets the blue accent).
// Idempotent. Usage: node scripts/profile-accents.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const jsonc = require('../lib/vendor/jsonc-parser/main.js');

const PROFILES = {
  Personal: { accent: '#e8622c', icons: '#f5a27a' },
  Bonat: { accent: '#8b5cf0', hover: '#9b72f3', icons: '#b99df6', titleBar: '#2a1046' },
  CME: { accent: '#2fa36b', icons: '#7fd3a4' },
};
const NEUTRAL = '#0d0f12';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v * t + hex(b)[i] * (1 - t))); // t = share of a

// Kit blue family -> how to derive it from the profile accent
const BLUES = {
  '3f74e0': (p) => p.accent,
  '5084ea': (p) => p.hover || mix(p.accent, '#ffffff', 0.88),
  '82a9f5': (p) => mix(p.accent, '#ffffff', 0.55),
  '9dbbf7': (p) => mix(p.accent, '#ffffff', 0.45),
  '6ea8fe': (p) => mix(p.accent, '#ffffff', 0.65),
  'a5c8ff': (p) => mix(p.accent, '#ffffff', 0.4),
  '8dbaff': (p) => mix(p.accent, '#ffffff', 0.5),
  '5f90ee': (p) => mix(p.accent, '#ffffff', 0.8),
  '2f5ab8': (p) => mix(p.accent, '#000000', 0.8),
  '3463c7': (p) => mix(p.accent, '#000000', 0.85),
};

// Chat vars: identical in every settings file, driven by the profile's button colour
const B = 'var(--vscode-button-background)';
const cm = (pct, to) => `color-mix(in srgb, ${B} ${pct}%, ${to})`;
const CHAT_VARS = {
  '--mk-accent': B,
  '--mk-accent-strong': cm(80, 'black'),
  '--mk-accent-press': cm(85, 'black'),
  '--mk-accent-hover': cm(88, 'white'),
  '--mk-accent-top': cm(80, 'white'),
  '--mk-link': cm(65, 'white'),
  '--mk-accent-soft': cm(55, 'white'),
  '--mk-link-2': cm(50, 'white'),
  '--mk-accent-softer': cm(45, 'white'),
  '--mk-link-hi': cm(40, 'white'),
  '--mk-accent-pale-2': cm(25, 'white'),
  '--mk-accent-pale': cm(20, 'white'),
};

const USER = path.join(os.homedir(), 'Library/Application Support/Code/User');
const files = [path.join(USER, 'settings.json')];
const pdir = path.join(USER, 'profiles');
if (fs.existsSync(pdir)) for (const d of fs.readdirSync(pdir)) {
  const f = path.join(pdir, d, 'settings.json');
  if (fs.existsSync(f)) files.push(f);
}

const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' } };
const set = (t, p, v) => jsonc.applyEdits(t, jsonc.modify(t, p, v, FORMAT));

for (const file of files) {
  let t = fs.readFileSync(file, 'utf8');
  const d = jsonc.parse(t, [], { allowTrailingComma: true }) || {};
  const before = t;

  // 2. chat vars (all files)
  const wv = d['custom-ui-style.webview.stylesheet'];
  if (wv && wv['html:root']) for (const [k, v] of Object.entries(CHAT_VARS)) {
    if (k in wv['html:root'] && wv['html:root'][k] !== v) t = set(t, ['custom-ui-style.webview.stylesheet', 'html:root', k], v);
  }

  // 1. profile colours (profiles only, matched by window.title)
  const p = file.includes('/profiles/') && PROFILES[d['window.title']];
  if (p) {
    const cur = ((d['workbench.colorCustomizations'] || {})['[Theme Mix]']) || {};
    const next = {};
    for (const [k, v] of Object.entries(cur)) {
      const m = typeof v === 'string' && /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v);
      next[k] = m && BLUES[m[1].toLowerCase()] ? BLUES[m[1].toLowerCase()](p) + (m[2] || '') : v;
    }
    const tb = p.titleBar || mix(p.accent, NEUTRAL, 0.22);
    Object.assign(next, {
      'button.background': p.accent,
      'button.hoverBackground': p.hover || mix(p.accent, '#ffffff', 0.88),
      'titleBar.activeBackground': tb,
      'titleBar.inactiveBackground': p.titleBar ? mix(tb, NEUTRAL, 0.6) : mix(p.accent, NEUTRAL, 0.12),
      'titleBar.border': tb,
      'titleBar.activeForeground': '#e6e8ec',
      'titleBar.inactiveForeground': '#8a919b',
      'tab.activeBorderTop': p.accent,
      'activityBar.foreground': p.icons,
      'activityBarTop.foreground': p.icons,
      'activityBar.activeBorder': p.accent,
    });
    if (JSON.stringify(next) !== JSON.stringify(cur)) t = set(t, ['workbench.colorCustomizations', '[Theme Mix]'], next);
  }

  if (t !== before) { fs.writeFileSync(file, t); console.log('updated', file, p ? `(${d['window.title']})` : '(chat vars)'); }
  else console.log('ok', file);
}
