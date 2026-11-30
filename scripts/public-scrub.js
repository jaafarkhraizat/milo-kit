#!/usr/bin/env node
// Maintainer only. Strips the maintainer's personal chat-extras settings before the kit goes public.
// Works on plain JS (src/chat-extras.js) and on the JSON-escaped copy inside settings.jsonc.
// Usage: node scripts/public-scrub.js <file> [...]   (rewrites each file in place)

const fs = require('fs');

function scrub(text) {
  return text
    // launcher pills and project names hold personal prompts and client names
    .replace(/const LAUNCH = \[[\s\S]*?\];/g, 'const LAUNCH = [];')
    .replace(/const PROJECTS = \[[\s\S]*?\];/g, 'const PROJECTS = [];')
    // hx-flow comments button stays a personal add-on
    .replace(/const NOTES_IN_SPACE = true;/g, 'const NOTES_IN_SPACE = false;')
    // Doctor Token runs a script on the maintainer's machine; without it the card stays hidden
    .replace(/const DOCTOR_RUN = '[^']*';/g, "const DOCTOR_RUN = '';");
}

// Personal markers that must never reach the public repo.
const LEAKS = /NOTES_IN_SPACE = true|const (?:LAUNCH|PROJECTS) = \[\s*(?:\\n\s*)?\[|const DOCTOR_RUN = '[^']/;

module.exports = { scrub, LEAKS };

if (require.main === module) {
  for (const f of process.argv.slice(2)) {
    const before = fs.readFileSync(f, 'utf8');
    const after = scrub(before);
    if (LEAKS.test(after)) { console.error('personal chat settings still present in ' + f); process.exit(1); }
    if (after !== before) fs.writeFileSync(f, after);
  }
}
