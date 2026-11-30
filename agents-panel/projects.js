// Projects view: one row per project design system (a Hephaestus instance like Hx-Z).
// Row click opens the project's DS page (Tools/Project Config server) in a VS Code editor tab:
// a live spec sheet in the brand, a Brand form, and a Claude chat scoped to the instance folder.
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const HOME = os.homedir();
const readJSON = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// Projects root: the agentsPanel.projectsRoot setting, else the first workspace folder that holds a
// Project Config registry (Tools/Project Config/projects.json). No root, no Projects view.
const PC_REL = 'Tools/Project Config';
function projectsRoot() {
  const set = (vscode.workspace.getConfiguration('agentsPanel').get('projectsRoot') || '').replace(/^~(?=$|\/)/, HOME);
  const cands = [set, ...(vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath)].filter(Boolean);
  return cands.find((r) => fs.existsSync(path.join(r, PC_REL, 'projects.json'))) || null;
}
let AZ = projectsRoot();
let PC = AZ && path.join(AZ, PC_REL);
let REG = PC && path.join(PC, 'projects.json');
function accounts() {
  const dir = (vscode.workspace.getConfiguration('agentsPanel').get('accountsDir') || '').replace(/^~(?=$|\/)/, HOME);
  try { return fs.readdirSync(dir).filter((a) => fs.existsSync(path.join(dir, a, 'settings.json'))); } catch { return []; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function nodeBin() {
  const nvm = path.join(HOME, '.nvm/versions/node');
  try { for (const v of fs.readdirSync(nvm).sort().reverse()) { const b = path.join(nvm, v, 'bin/node'); if (fs.existsSync(b)) return { bin: b, env: {} }; } } catch {}
  for (const b of ['/opt/homebrew/bin/node', '/usr/local/bin/node']) if (fs.existsSync(b)) return { bin: b, env: {} };
  return { bin: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } }; // VS Code's own runtime as a last resort
}

function health(port) {
  return new Promise((ok) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 700 }, (res) => {
      let s = ''; res.on('data', (d) => (s += d)); res.on('end', () => ok(s.includes('project-config')));
    });
    req.on('error', () => ok(false)); req.on('timeout', () => { req.destroy(); ok(false); });
  });
}

async function ensureServer(claudeBin) {
  const port = readJSON(REG, {}).port || 4890;
  if (!(await health(port))) {
    const { bin, env } = nodeBin();
    const ps = spawn(bin, [path.join(PC, 'server.mjs')], { cwd: PC, detached: true, stdio: 'ignore', env: { ...process.env, ...env, CLAUDE_BIN: claudeBin || '' } });
    ps.unref();
    for (let i = 0; i < 20 && !(await health(port)); i++) await sleep(250);
  }
  return `http://127.0.0.1:${port}`;
}

function list() {
  return (readJSON(REG, { projects: [] }).projects || []).map((p) => {
    const root = path.join(AZ, p.folder);
    const recipe = readJSON(path.join(root, 'hephaestus.json'));
    return { id: p.id, name: p.name, instance: p.instance, folder: p.folder, root, locked: !!p.locked, created: !!recipe, accent: recipe?.brand?.accent || null, kit: recipe?.kit || null };
  });
}

class ProjectsView {
  constructor(ctx, claudeBin) { this.ctx = ctx; this.claudeBin = claudeBin; this.view = null; }

  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.file(path.join(this.ctx.extensionPath, 'media'))] };
    view.webview.html = this.html(view.webview);
    view.webview.onDidReceiveMessage((m) => this.on(m));
    view.onDidChangeVisibility(() => view.visible && this.refresh());
    if (REG) this.watch = fs.watch(REG, () => this.refresh());
    view.onDidDispose(() => this.watch?.close());
  }

  refresh() {
    if (!this.icons) {
      const icon = (f) => { try { return fs.readFileSync(path.join(this.ctx.extensionPath, 'media/icons', f), 'utf8'); } catch { return ''; } };
      this.icons = { brand: icon('sliders.svg'), chat: icon('chat.svg'), folder: icon('folder-3-line.svg'), add: icon('add-line.svg') };
    }
    this.view?.webview.postMessage({ type: 'projects', projects: list(), icons: this.icons });
  }

  async open(id, tab) {
    try {
      const base = await ensureServer(this.claudeBin);
      const token = fs.readFileSync(path.join(PC, 'state/token'), 'utf8').trim();
      const url = `${base}/p/${encodeURIComponent(id)}?t=${token}${tab ? `&tab=${tab}` : ''}`;
      if (vscode.workspace.getConfiguration('agentsPanel').get('projectsOpenIn') === 'browser') return vscode.env.openExternal(vscode.Uri.parse(url));
      await vscode.commands.executeCommand('simpleBrowser.show', url);
    } catch (e) {
      vscode.window.showErrorMessage(`Could not start the Project Config server: ${e.message}`);
    }
  }

  async on(m) {
    const p = list().find((x) => x.id === m.id);
    if (m.type === 'ready') return this.refresh();
    if (m.type === 'open' && p) return this.open(p.id);
    if (m.type === 'configure' && p) return this.open(p.id, 'brand');
    if (m.type === 'folder' && p) {
      if (!fs.existsSync(p.root)) return vscode.window.showInformationMessage(`${p.instance} has no folder yet. Configure it first.`);
      return vscode.commands.executeCommand('revealInExplorer', vscode.Uri.file(path.join(p.root, fs.existsSync(path.join(p.root, 'CLAUDE.md')) ? 'CLAUDE.md' : '')));
    }
    if (m.type === 'chat' && p) {
      const text = `Work in the ${p.instance} design system (${p.name}) at "${p.folder}". Read its CLAUDE.md first. `;
      return vscode.commands.executeCommand('claude-vscode.editor.open', undefined, text);
    }
    if (m.type === 'add') return this.add();
  }

  async add() {
    if (!AZ) return vscode.window.showInformationMessage('Projects need a Project Config registry. Set agentsPanel.projectsRoot to the folder that holds Tools/Project Config.');
    const name = await vscode.window.showInputBox({ title: 'New project', prompt: 'Project or client name', placeHolder: 'Fleksis' });
    if (!name) return;
    const initials = name.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 3);
    const instance = await vscode.window.showInputBox({ title: 'New project', prompt: 'Design system name', value: `Hx-${initials}` });
    if (!instance) return;
    const pick = await vscode.window.showOpenDialog({ title: `Where should ${instance} live? Pick the client folder.`, canSelectFolders: true, canSelectFiles: false, defaultUri: vscode.Uri.file(path.join(AZ, 'Work')), openLabel: 'Use this folder' });
    if (!pick?.[0]) return;
    const folder = path.relative(AZ, path.join(pick[0].fsPath, instance));
    if (folder.startsWith('..')) return vscode.window.showErrorMessage('Pick a folder inside the projects root.');
    const reg = readJSON(REG);
    let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    while (reg.projects.some((x) => x.id === id)) id += '-2';
    const account = await vscode.window.showQuickPick(accounts().length ? accounts() : ['default'], { title: 'Which Claude account should its chat use?' });
    reg.projects.push({ id, name, instance, folder, account: account || accounts()[0] || 'default' });
    fs.writeFileSync(REG, JSON.stringify(reg, null, 2) + '\n');
    this.refresh();
    this.open(id, 'brand');
  }

  html(webview) {
    const nonce = Math.random().toString(36).slice(2);
    const css = webview.asWebviewUri(vscode.Uri.file(path.join(this.ctx.extensionPath, 'media', 'projects.css')));
    const js = webview.asWebviewUri(vscode.Uri.file(path.join(this.ctx.extensionPath, 'media', 'projects.js')));
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body><ul id="list" class="list"></ul><script nonce="${nonce}" src="${js}"></script></body></html>`;
  }
}

function registerProjects(ctx, claudeBin) {
  vscode.commands.executeCommand('setContext', 'agentsPanel.hasProjects', !!AZ);
  ctx.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration('agentsPanel.projectsRoot')) return;
    AZ = projectsRoot(); PC = AZ && path.join(AZ, PC_REL); REG = PC && path.join(PC, 'projects.json');
    vscode.commands.executeCommand('setContext', 'agentsPanel.hasProjects', !!AZ);
  }));
  const view = new ProjectsView(ctx, claudeBin);
  ctx.subscriptions.push(
    vscode.window.registerWebviewViewProvider('agentsPanel.projects', view, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('agentsPanel.addProject', () => view.add()),
    vscode.commands.registerCommand('agentsPanel.openProject', async () => {
      const pick = await vscode.window.showQuickPick(list().map((p) => ({ label: p.name, description: p.instance + (p.created ? '' : '  not set up'), id: p.id })), { title: 'Open project design system' });
      if (pick) view.open(pick.id);
    }),
  );
}

module.exports = { registerProjects, _test: { list, nodeBin } };
