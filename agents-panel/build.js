#!/usr/bin/env node
// Packs this folder into agents-panel-<version>.vsix and installs it into the default profile and every
// VS Code profile on this machine. Usage: node build.js [--no-install]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SRC = __dirname;
const pkg = JSON.parse(fs.readFileSync(path.join(SRC, 'package.json'), 'utf8'));
const out = path.join(SRC, `${pkg.name}-${pkg.version}.vsix`);
const CODE = '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code';
// every VS Code profile on this machine, read from VS Code's own profile list
const PROFILES = (() => {
  const base = process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support/Code') : path.join(os.homedir(), '.config/Code');
  try { return (JSON.parse(fs.readFileSync(path.join(base, 'User/globalStorage/storage.json'), 'utf8')).userDataProfiles || []).map((p) => p.name); } catch { return []; }
})();

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-vsix-'));
const ext = path.join(stage, 'extension');
fs.mkdirSync(ext);
for (const f of ['package.json', 'extension.js', 'projects.js', 'media']) fs.cpSync(path.join(SRC, f), path.join(ext, f), { recursive: true });
fs.writeFileSync(path.join(ext, 'readme.md'), `# ${pkg.displayName}\n\n${pkg.description}\n`);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
fs.writeFileSync(path.join(stage, 'extension.vsixmanifest'), `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${pkg.name}" Version="${pkg.version}" Publisher="${pkg.publisher}" />
    <DisplayName>${esc(pkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${esc(pkg.description)}</Description>
    <Categories>Other</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${pkg.engines.vscode}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui" />
    </Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/readme.md" Addressable="true" />
  </Assets>
</PackageManifest>
`);
fs.writeFileSync(path.join(stage, '[Content_Types].xml'), '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".css" ContentType="text/css"/><Default Extension=".svg" ContentType="image/svg+xml"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>');
for (const f of fs.readdirSync(SRC)) if (f.endsWith('.vsix')) fs.rmSync(path.join(SRC, f));
execFileSync('zip', ['-qrX', out, 'extension.vsixmanifest', '[Content_Types].xml', 'extension'], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
console.log('Built', path.basename(out));

if (!process.argv.includes('--no-install')) {
  for (const p of [null, ...PROFILES]) {
    const args = ['--install-extension', out, '--force', ...(p ? ['--profile', p] : [])];
    try { execFileSync(CODE, args, { stdio: 'pipe' }); console.log('Installed in', p || 'Default'); }
    catch (e) { console.log('Install failed in', p || 'Default', String(e.stderr || e.message).split('\n')[0]); }
  }
  console.log('Reload VS Code windows to load it (Developer: Reload Window).');
}
