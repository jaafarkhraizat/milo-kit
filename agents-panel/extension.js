// Agents Panel: one VS Code view for every Claude Code agent across accounts.
// Feed: `claude agents --json --all` per account (the supported script interface), enriched from transcripts.
// See PLAN.md for the design.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const HOME = os.homedir();
const expand = (p) => (p || '').replace(/^~(?=$|\/)/, HOME);
const BUILTIN = [
  { name: 'general-purpose', description: 'Built-in. General research and multi-step tasks.', builtin: true },
  { name: 'Explore', description: 'Built-in. Read-only search across many files.', builtin: true },
  { name: 'Plan', description: 'Built-in. Designs an implementation plan.', builtin: true },
];

// ---------- avatars ----------
// Each agent gets a robot avatar from ~/.milo-kit/avatars (Milo Kit presets): the `avatar:` frontmatter key when set,
// else a stable pick from its name. The default agent ("Claude") uses the kit's chat avatar.
const AVATAR_DIR = path.join(HOME, '.milo-kit', 'avatars');
function avatarFiles() { try { return fs.readdirSync(AVATAR_DIR).filter((f) => /\.(svg|png|webp)$/i.test(f)).sort(); } catch { return []; } }
function claudeAvatar() {
  try { const c = JSON.parse(fs.readFileSync(path.join(HOME, '.milo-kit', 'config.json'), 'utf8')); if (c.avatar && c.avatar.agentPreset) return c.avatar.agentPreset; } catch {}
  return avatarFiles()[0] || '';
}
function avatarFor(name, wanted) {
  const files = avatarFiles();
  if (!files.length) return '';
  if (wanted && files.includes(wanted)) return wanted;
  let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = files.filter((f) => f !== claudeAvatar());
  return (pool.length ? pool : files)[h % (pool.length || files.length)];
}

// ---------- agent tab icons ----------
// The Claude tab icon is set by Claude Code's applyTabIcon, which Milo Kit's Custom UI Style rule patches to ask
// globalThis.__agentTabIcon(comm, state, visible) first (both extensions share the extension host). A tab opened
// from this panel claims the pending agent; its session id is then remembered so the icon survives a reload.
// state: plain | running | pending | done. Running bobs and waddles the avatar instead of spinning a logo.
function tabIconSvg(avatarFile, state, visible) {
  let img = '';
  try {
    const buf = fs.readFileSync(path.join(AVATAR_DIR, avatarFile));
    const mime = /\.svg$/i.test(avatarFile) ? 'image/svg+xml' : /\.png$/i.test(avatarFile) ? 'image/png' : 'image/webp';
    img = `<image href="data:${mime};base64,${buf.toString('base64')}" x="1" y="1" width="14" height="14" clip-path="url(#c)" preserveAspectRatio="xMidYMid slice"/>`;
  } catch { return null; }
  const run = state === 'running'
    ? '<animateTransform attributeName="transform" type="translate" values="0 0.6;0 -0.9;0 0.6" dur="0.7s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>' : '';
  const wob = state === 'running'
    ? '<animateTransform attributeName="transform" type="rotate" values="-7 8 14;7 8 14;-7 8 14" dur="1.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>' : '';
  const dot = state === 'pending' ? '#e2b04e' : state === 'done' ? '#4fae78' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><defs><clipPath id="c"><rect x="1" y="1" width="14" height="14" rx="4"/></clipPath></defs>`
    + `<g opacity="${visible ? 1 : 0.55}"><g>${wob}<g>${run}${img}</g></g>`
    + (dot ? `<circle cx="13.2" cy="13.2" r="2.5" fill="${dot}" stroke="#1e1e1e" stroke-width="1.2"/>` : '') + '</g></svg>';
}

function installTabIcons(view) {
  const dir = path.join(view.ctx.globalStorageUri.fsPath, 'tab-icons');
  fs.mkdirSync(dir, { recursive: true });
  const owner = new WeakMap(); // Claude Code comm -> agent name ('' = plain Claude)
  const iconFile = (agent, state, visible) => {
    const lib = readLibrary().find((a) => a.name === agent);
    const av = (lib && lib.avatar) || avatarFor(agent);
    if (!av) return null;
    const file = path.join(dir, `${slug(agent)}.${slug(av)}.${state}${visible ? '' : '-dim'}.svg`);
    if (!fs.existsSync(file)) { const svg = tabIconSvg(av, state, visible); if (!svg) return null; fs.writeFileSync(file, svg); }
    return file;
  };
  globalThis.__agentTabIcon = (comm, state, visible) => {
    try {
      const sid = comm.tabBadgeAnchor && comm.tabBadgeAnchor.sessionId;
      const map = view.ctx.globalState.get('agentOf', {});
      let agent = sid && map[sid];
      if (!agent) {
        agent = owner.get(comm);
        if (agent === undefined) {
          const p = view.pendingTab;
          agent = p && Date.now() - p.at < 10000 ? p.agent : '';
          if (agent) view.pendingTab = null;
        }
      }
      owner.set(comm, agent);
      if (!agent) return undefined;
      if (sid && map[sid] !== agent) view.remember([sid], agent);
      const file = iconFile(agent, state, visible);
      return file ? path.relative(path.join(comm.context.extensionPath, 'resources'), file) : undefined;
    } catch { return undefined; }
  };
  return { dispose: () => { delete globalThis.__agentTabIcon; } };
}

// ---------- environment ----------

function claudeBin() {
  const dir = path.join(HOME, '.vscode', 'extensions');
  try {
    const exts = fs.readdirSync(dir).filter((d) => d.startsWith('anthropic.claude-code-'))
      .sort((a, b) => cmpVer(b.split('-')[2], a.split('-')[2]));
    for (const e of exts) {
      const b = path.join(dir, e, 'resources', 'native-binary', 'claude');
      if (fs.existsSync(b)) return b;
    }
  } catch {}
  return 'claude';
}
function cmpVer(a = '', b = '') {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

function accounts() {
  const root = expand(vscode.workspace.getConfiguration('agentsPanel').get('accountsDir'));
  let list = [];
  try {
    list = fs.readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'settings.json')))
      .map((d) => ({ id: d.name, label: label(d.name), dir: path.join(root, d.name) }));
  } catch {}
  if (!list.length) list = [{ id: 'default', label: 'Default', dir: path.join(HOME, '.claude') }];
  return list;
}
const label = (s) => (s.length <= 3 ? s.toUpperCase() : s[0].toUpperCase() + s.slice(1));

function currentAccount(list) {
  const env = vscode.workspace.getConfiguration('claudeCode').get('environmentVariables') || [];
  const v = (Array.isArray(env) ? env : []).find((e) => e && e.name === 'CLAUDE_CONFIG_DIR');
  const dir = v && path.resolve(expand(v.value));
  return (list.find((a) => path.resolve(a.dir) === dir) || list[0]).id;
}

function workFolder() {
  const f = vscode.workspace.workspaceFolders;
  return f && f.length ? f[0].uri.fsPath : HOME;
}

function run(bin, args, acct, cwd, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(bin, args, { cwd: cwd || workFolder(), timeout, maxBuffer: 8 << 20, env: { ...process.env, CLAUDE_CONFIG_DIR: acct.dir } },
      (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || (err && err.message) || '') }));
  });
}

// ---------- sessions ----------

const tCache = new Map(); // sessionId -> { file, title, size }

function findTranscript(acct, sid) {
  const hit = tCache.get(sid);
  if (hit && hit.file && fs.existsSync(hit.file)) return hit.file;
  const proj = path.join(acct.dir, 'projects');
  try {
    for (const d of fs.readdirSync(proj)) {
      const f = path.join(proj, d, sid + '.jsonl');
      if (fs.existsSync(f)) { tCache.set(sid, { ...(hit || {}), file: f }); return f; }
    }
  } catch {}
  return null;
}

function tail(file, bytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    return { size, lines };
  } finally { fs.closeSync(fd); }
}

function parse(line) { try { return JSON.parse(line); } catch { return null; } }

function toolLine(b) {
  const i = b.input || {};
  const file = i.file_path || i.notebook_path;
  const arg = file ? path.basename(file) : i.description || i.command || i.pattern || i.url || i.query || i.path || i.prompt || '';
  const short = String(arg).split(HOME).join('~').split('\n')[0];
  return { kind: 'tool', name: b.name, text: short.length > 90 ? short.slice(0, 90) + '…' : short };
}

// Title + last activity + a short peek of the latest turns.
function enrich(acct, s, wantPeek) {
  if (!s.sessionId) return { title: '', activity: '', result: '', lastAt: 0, peek: null };
  return digest(findTranscript(acct, s.sessionId), s.sessionId, wantPeek, false);
}

// Same, from a transcript path. `side` keeps sidechain lines (a delegated subagent's own transcript).
function digest(file, cacheKey, wantPeek, side) {
  const out = { title: '', activity: '', result: '', lastAt: 0, startedAt: 0, peek: null };
  if (!file) return out;
  let st; try { st = fs.statSync(file); } catch { return out; }
  out.lastAt = st.mtimeMs; out.startedAt = st.birthtimeMs || st.mtimeMs;
  const c = tCache.get(cacheKey) || {};
  const { lines } = tail(file, wantPeek ? 400000 : 120000);
  const items = [];
  let title = c.title || '', firstPrompt = '';
  for (const l of lines) {
    if (!l) continue;
    const j = parse(l); if (!j) continue;
    if (j.type === 'custom-title' && j.customTitle) title = j.customTitle;
    else if (j.type === 'ai-title' && j.aiTitle && !(c.custom)) title = j.aiTitle;
    if (j.type === 'custom-title') c.custom = true;
    if (j.isSidechain && !side) continue;
    const m = j.message;
    if (j.type === 'assistant' && m && Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b.type === 'text' && b.text && b.text.trim()) items.push({ kind: 'text', text: b.text.trim() });
        else if (b.type === 'tool_use') items.push(toolLine(b));
      }
    } else if (j.type === 'user' && m && !j.isMeta) {
      const t = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? (m.content.find((b) => b.type === 'text') || {}).text : '';
      if (t && !/^<(command|local-command|system-reminder)/.test(t.trim())) {
        items.push({ kind: 'you', text: t.trim() });
        if (!firstPrompt) firstPrompt = t.trim();
      }
    }
  }
  if (!title) title = c.title || firstPrompt.split('\n')[0].slice(0, 80);
  c.title = title; tCache.set(cacheKey, { ...c, file });
  out.title = title;
  const last = items[items.length - 1];
  if (last) out.activity = last.kind === 'tool' ? `${last.name} ${last.text}`.trim() : last.text.split('\n')[0].slice(0, 120);
  const said = [...items].reverse().find((x) => x.kind === 'text');
  if (said) out.result = said.text.replace(/\s+/g, ' ').slice(0, 240);
  if (wantPeek) out.peek = items.slice(-12).map((x) => ({ ...x, text: x.text.length > 1500 ? x.text.slice(0, 1500) + '…' : x.text }));
  return out;
}

// ---------- runs ----------
// A run of an agent is either a session started with --agent (its transcript has an `agent-setting` line)
// or a delegated subagent (subagents/<id>.meta.json carries `agentType`). Account project folders are
// usually one shared folder, so roots are deduped by real path.

function projectRoots() {
  const seen = new Set(), out = [];
  for (const a of accounts()) {
    let r; try { r = fs.realpathSync(path.join(a.dir, 'projects')); } catch { continue; }
    if (!seen.has(r)) { seen.add(r); out.push({ root: r, account: a.id }); }
  }
  return out;
}
// The agent-setting line is written at the top of the transcript and re-appended near the end, so the
// head and tail of each file are enough. Results are cached per file by mtime.
const AGENT_RE = /"type":"agent-setting","agentSetting":"([^"]+)"/;
const BUILTIN_TYPES = new Set(['fork', 'general-purpose', 'web-fetch', 'workflow-subagent', 'claude-code-guide', 'Explore', 'Plan', 'statusline-setup']);
const fileAgent = new Map(); // file -> { mtime, agent }
function agentOfFile(file, st) {
  const c = fileAgent.get(file);
  if (c && c.mtime === st.mtimeMs) return c.agent;
  let agent = null;
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const n = Math.min(st.size, 8192), head = Buffer.alloc(n);
      fs.readSync(fd, head, 0, n, 0);
      let m = AGENT_RE.exec(head.toString('utf8'));
      if (!m && st.size > 8192) {
        const t = Math.min(st.size - 8192, 16384), tail = Buffer.alloc(t);
        fs.readSync(fd, tail, 0, t, st.size - t);
        m = AGENT_RE.exec(tail.toString('utf8'));
      }
      agent = m ? m[1] : null;
    } finally { fs.closeSync(fd); }
  } catch {}
  fileAgent.set(file, { mtime: st.mtimeMs, agent });
  return agent;
}
const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };

let runCache = { at: 0, list: [] };
async function readRuns(force) {
  if (!force && Date.now() - runCache.at < 30000) return runCache.list;
  {
    const list = [];
    for (const { root, account } of projectRoots()) {
      for (const p of ls(root)) {
        if (!p.isDirectory()) continue;
        const proj = path.join(root, p.name);
        for (const e of ls(proj)) {
          const full = path.join(proj, e.name);
          if (e.isFile() && e.name.endsWith('.jsonl')) {
            let st; try { st = fs.statSync(full); } catch { continue; }
            const agent = agentOfFile(full, st);
            if (agent) list.push({ key: 'm:' + full, agent, sessionId: e.name.slice(0, -6), file: full, account, sub: false, at: st.mtimeMs });
          } else if (e.isDirectory()) {
            const sub = path.join(full, 'subagents');
            for (const s of ls(sub)) {
              if (!s.name.endsWith('.meta.json')) continue;
              let j; try { j = JSON.parse(fs.readFileSync(path.join(sub, s.name), 'utf8')); } catch { continue; }
              if (!j || !j.agentType || j.isBuiltIn || BUILTIN_TYPES.has(j.agentType)) continue;
              const file = path.join(sub, s.name.replace(/\.meta\.json$/, '.jsonl'));
              list.push({ key: 's:' + file, agent: j.agentType, sessionId: e.name, file, account, sub: true, label: j.description || '' });
            }
          }
        }
      }
    }
    for (const r of list) if (r.at == null) { try { r.at = fs.statSync(r.file).mtimeMs; } catch { r.at = 0; } }
    list.sort((a, b) => b.at - a.at);
    runCache = { at: Date.now(), list };
    return list;
  }
}

function runView(r, live) {
  const d = digest(r.file, r.key, false, r.sub);
  return {
    key: r.key, agent: r.agent, sub: r.sub, account: r.account, sessionId: r.sessionId,
    title: r.label || d.title || 'Untitled run', result: d.result || d.activity, at: d.lastAt || r.at, startedAt: d.startedAt,
    group: live ? live.group : 'ready', live: live ? live.key : null,
  };
}

function group(s) {
  if (s.kind === 'interactive') return s.status === 'waiting' ? 'needs' : s.status === 'busy' ? 'working' : 'ready';
  if (s.state === 'blocked' || s.status === 'waiting') return 'needs';
  if (s.state === 'working') return 'working';
  if (s.state === 'done') return 'ready';
  return s.state === 'failed' ? 'failed' : 'stopped';
}

async function readSessions(bin) {
  const list = accounts();
  const all = await Promise.all(list.map(async (a) => {
    const r = await run(bin, ['agents', '--json', '--all'], a, workFolder(), 8000);
    let arr = []; try { arr = JSON.parse(r.out); } catch {}
    return (Array.isArray(arr) ? arr : []).map((s) => {
      const key = `${a.id}:${s.id || s.sessionId || s.pid}`;
      const e = enrich(a, s, false);
      return {
        key, account: a.id, kind: s.kind, id: s.id || null, sessionId: s.sessionId || null, pid: s.pid || null,
        name: s.name || '', title: e.title || s.name || 'Untitled', activity: e.activity, cwd: s.cwd || '',
        startedAt: s.startedAt || 0, lastAt: e.lastAt || s.startedAt || 0, state: s.state || null, status: s.status || null,
        waitingFor: s.waitingFor || '', group: group(s),
      };
    });
  }));
  return { accounts: list, sessions: all.flat() };
}

// ---------- library ----------

function libraryDirs() {
  const seen = new Set(), dirs = [];
  const add = (dir, scope) => {
    let real; try { real = fs.realpathSync(dir); } catch { return; }
    if (seen.has(real)) return; seen.add(real); dirs.push({ dir: real, scope });
  };
  for (const a of accounts()) add(path.join(a.dir, 'agents'), 'Global');
  add(path.join(HOME, '.claude', 'agents'), 'Global');
  for (const f of vscode.workspace.workspaceFolders || []) add(path.join(f.uri.fsPath, '.claude', 'agents'), 'Project');
  return dirs;
}

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const l of m[1].split('\n')) {
    const k = /^([A-Za-z_-]+):\s*(.*)$/.exec(l);
    if (k) meta[k[1]] = k[2].replace(/^["']|["']$/g, '');
  }
  return { meta, body: m[2] };
}

function readLibrary() {
  const out = [];
  for (const { dir, scope } of libraryDirs()) {
    let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')); } catch {}
    for (const f of files) {
      const file = path.join(dir, f);
      let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
      const { meta, body } = frontmatter(text);
      const desc = (meta.description || '').replace(/<example>[\s\S]*$/i, '').replace(/\\n/g, ' ').replace(/\s*Examples?:\s*$/i, '').trim();
      out.push({
        name: meta.name || f.replace(/\.md$/, ''), description: desc, model: meta.model || 'inherit',
        tools: meta.tools || 'All tools', color: meta.color || '', scope, file, dir, lines: body.split('\n').length,
        avatar: avatarFor(meta.name || f.replace(/\.md$/, ''), meta.avatar),
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const slug = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const today = () => new Date().toISOString().slice(0, 10);
const yamlStr = (s) => (/[:#\n"'{}\[\],&*!|>%@`]/.test(s) ? JSON.stringify(s) : s);

// Frontmatter keys the form does not manage (mcpServers, skills, hooks...) survive an edit, with their nested lines.
const MANAGED = new Set(['name', 'description', 'tools', 'model', 'color', 'avatar']);
function extraKeys(file) {
  if (!file || !fs.existsSync(file)) return [];
  const m = /^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
  if (!m) return [];
  const out = []; let keep = false;
  for (const l of m[1].split('\n')) {
    const k = /^([A-Za-z_-]+):/.exec(l);
    if (k) keep = !MANAGED.has(k[1]);
    if (keep) out.push(l);
  }
  return out;
}

function writeDefinition(d) {
  const dirs = libraryDirs();
  const target = d.scope === 'Project' ? path.join(workFolder(), '.claude', 'agents') : (dirs.find((x) => x.scope === 'Global') || {}).dir;
  if (!target) throw new Error('No agent folder found.');
  fs.mkdirSync(target, { recursive: true });
  const name = slug(d.name);
  if (!name) throw new Error('Give the agent a name.');
  const file = d.file && fs.existsSync(d.file) ? d.file : path.join(target, name + '.md');
  if (!d.file && fs.existsSync(file)) throw new Error(`An agent called ${name} already exists.`);
  const fm = ['---', `name: ${name}`, `description: ${yamlStr((d.description || '').trim())}`];
  if (d.tools && d.tools !== 'All tools') fm.push(`tools: ${d.tools}`);
  if (d.model && d.model !== 'inherit') fm.push(`model: ${d.model}`);
  if (d.color) fm.push(`color: ${d.color}`);
  if (d.avatar) fm.push(`avatar: ${d.avatar}`);
  fm.push(...extraKeys(d.file));
  const voice = 'Voice: when the user talks to you, answer in first person ("I found", "I\'d do this"), never in third person about yourself.';
  let body = (d.prompt || '').trim() || `You are ${name}.`;
  if (!/^Voice:/m.test(body)) body += '\n\n' + voice;
  fm.push('---', '', body, '');
  fs.writeFileSync(file, fm.join('\n'));
  return file;
}

// An agent's flow diagram lives beside it: code-reviewer.md -> code-reviewer.flow.json (Claude Code reads only .md).
const flowPath = (file) => file.replace(/\.md$/, '') + '.flow.json';
const defHash = (file) => { try { return require('crypto').createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 12); } catch { return ''; } };
// A flow counts as blank when nobody wrote anything in it (the starter template, or empty test nodes).
const blankFlow = (f) => !f || !Array.isArray(f.nodes) || f.nodes.every((n) => !String(n.text || '').trim() || n.text === 'First step');

// Ask a headless Claude to read the agent's .md and describe it as steps; the layout is done here, not by the model.
async function describeAgent(bin, acct, file) {
  const text = fs.readFileSync(file, 'utf8');
  const { meta } = frontmatter(text);
  const prompt = `Below is a Claude Code agent definition. Describe what this agent actually does as a UML activity flow.
Reply with ONLY a JSON object, no prose, no code fence:
{"nodes":[{"id":"n1","type":"start|event|action|tool|decision|fork|end","text":"..."}],"edges":[{"from":"n1","to":"n2","label":""}]}
Rules:
- Exactly one "start" node (text ""). Then one "event" node for what triggers or invokes it.
- "action" for each real step it takes, "tool" for a step that is mainly one tool call (text starts with the tool name, e.g. "Bash: run scan.py").
- "decision" for a real branch in its instructions (text is a short question); label its outgoing edges ("yes", "no", "on error"...).
- "fork" nodes only for work the instructions say runs in parallel (one fork to split, one to join).
- One or more "end" nodes; give each a caption of what it returns or writes (e.g. "Ranked fix list").
- 6 to 16 nodes. Each text at most 8 words, plain words, no em dashes. Follow the instructions' real order; invent nothing.

--- ${path.basename(file)} ---
${text.slice(0, 24000)}`;
  const r = await run(bin, ['-p', prompt, '--model', 'sonnet', '--max-turns', '1', '--disallowedTools', 'Bash Edit Write Read Glob Grep WebFetch WebSearch Task',
    '--settings', '{"disableAllHooks": true}'], acct, path.dirname(file), 150000);
  const raw = (/\{[\s\S]*\}/.exec(r.out) || [])[0];
  if (!raw) throw new Error(r.ok ? 'Claude did not return a flow.' : (r.err || 'Could not run Claude.').split('\n')[0]);
  const g = JSON.parse(raw);
  return layoutFlow(g, meta, defHash(file));
}

// Layered top-down layout: each node sits one row below its deepest parent, rows are centered on x = 0.
function layoutFlow(g, meta, hash) {
  const TYPES = new Set(['start', 'event', 'action', 'tool', 'decision', 'fork', 'end', 'note']);
  const nodes = (g.nodes || []).filter((n) => n && n.id).map((n) => ({ id: String(n.id), type: TYPES.has(n.type) ? n.type : 'action', text: String(n.text || '').trim() }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (g.edges || []).filter((e) => ids.has(String(e.from)) && ids.has(String(e.to)) && e.from !== e.to)
    .map((e, i) => ({ id: 'e' + (i + 1), from: String(e.from), to: String(e.to), label: String(e.label || '').trim() }));
  if (!nodes.length) throw new Error('Claude returned an empty flow.');
  const W = { start: 24, end: 24, decision: 168 }, w = (n) => W[n.type] || 200;
  const H = (n) => n.type === 'start' || n.type === 'end' ? 24 : n.type === 'fork' ? 8 : n.type === 'decision' ? 84 : 44 + 18 * Math.max(0, Math.ceil(n.text.length / 24) - 1);
  // depth by BFS from roots; edges back to an already placed node (loops) do not push it down
  const into = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) into.set(e.to, into.get(e.to) + 1);
  const depth = new Map(), order = [];
  const roots = nodes.filter((n) => n.type === 'start' || !into.get(n.id)).map((n) => n.id);
  const queue = roots.length ? roots : [nodes[0].id];
  for (const id of queue) depth.set(id, 0);
  while (queue.length) {
    const id = queue.shift(); order.push(id);
    for (const e of edges) if (e.from === id) {
      const d = depth.get(id) + 1;
      if (!depth.has(e.to)) { depth.set(e.to, d); queue.push(e.to); }
      else if (d > depth.get(e.to) && !order.includes(e.to) && d < nodes.length) depth.set(e.to, d);
    }
  }
  let extra = Math.max(0, ...depth.values()) + 1;
  for (const n of nodes) if (!depth.has(n.id)) depth.set(n.id, extra++);
  // a decision branch that another branch skips past moves one column right, so the skipping arrow runs clear of it
  const shift = new Map();
  for (const n of nodes) if (n.type === 'decision') {
    const kids = edges.filter((e) => e.from === n.id).map((e) => e.to);
    const deepest = Math.max(...kids.map((k) => depth.get(k)));
    for (const k of kids) if (depth.get(k) < deepest) shift.set(k, 240);
  }
  const rows = [];
  for (const n of nodes) (rows[depth.get(n.id)] = rows[depth.get(n.id)] || []).push(n);
  const xOf = new Map();
  let y = 0, right = 0;
  for (const row of rows.filter(Boolean)) {
    // keep children under their parents: sort the row by the mean x of each node's parents
    const px = (n) => { const ps = edges.filter((e) => e.to === n.id && xOf.has(e.from)).map((e) => xOf.get(e.from)); return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0; };
    row.sort((a, b) => px(a) - px(b));
    const step = 240;
    row.forEach((n, i) => {
      const cx = (i - (row.length - 1) / 2) * step + (shift.get(n.id) || 0);
      xOf.set(n.id, cx);
      n.x = Math.round((cx - w(n) / 2) / 8) * 8; n.y = y;
      right = Math.max(right, n.x + w(n));
    });
    y += Math.max(...row.map(H)) + 56;
  }
  const facts = [meta.tools ? `Tools: ${meta.tools}` : 'Tools: all', `Model: ${meta.model || 'inherit'}`];
  nodes.push({ id: 'meta', type: 'note', x: Math.round((right + 72) / 8) * 8, y: 0, text: facts.join('\n') });
  return { version: 1, source: { hash, built: new Date().toISOString() }, nodes, edges };
}

function archiveDefinition(file) {
  const dir = path.dirname(file);
  const dest = path.join(path.dirname(dir), `${path.basename(dir)}-archive`);
  fs.mkdirSync(dest, { recursive: true });
  const to = path.join(dest, `${path.basename(file, '.md')}-${today()}.md`);
  fs.renameSync(file, to);
  if (fs.existsSync(flowPath(file))) fs.renameSync(flowPath(file), flowPath(to));
  return to;
}

function duplicateDefinition(file) {
  const text = fs.readFileSync(file, 'utf8');
  const base = path.basename(file, '.md');
  let n = 2, to;
  do { to = path.join(path.dirname(file), `${base}-${n}.md`); n++; } while (fs.existsSync(to));
  fs.writeFileSync(to, text.replace(/^name:[^\n]*/m, `name: ${path.basename(to, '.md')}`));
  if (fs.existsSync(flowPath(file))) fs.copyFileSync(flowPath(file), flowPath(to));
  return to;
}

// ---------- view ----------

class AgentsView {
  constructor(ctx) {
    this.ctx = ctx; this.bin = claudeBin(); this.view = null; this.data = { accounts: [], sessions: [] };
    this.prevGroups = new Map(); this.timer = null; this.busy = false; this.first = true; this.backups = new Map();
  }

  resolveWebviewView(view) {
    this.view = view;
    const media = vscode.Uri.joinPath(this.ctx.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [media, vscode.Uri.file(AVATAR_DIR)] };
    this.avatarBase = view.webview.asWebviewUri(vscode.Uri.file(AVATAR_DIR)).toString();
    view.webview.html = this.html(view.webview, media);
    view.webview.onDidReceiveMessage((m) => this.onMessage(m).catch((e) => this.toast(String(e.message || e), true)));
    view.onDidChangeVisibility(() => { this.schedule(); if (view.visible) this.refresh(); });
    view.onDidDispose(() => { this.view = null; });
    this.schedule();
  }

  html(webview, media, page = 'view') {
    const nonce = Math.random().toString(36).slice(2);
    const icons = {};
    for (const f of fs.readdirSync(path.join(media.fsPath, 'icons'))) icons[f.replace(/\.svg$/, '')] = fs.readFileSync(path.join(media.fsPath, 'icons', f), 'utf8');
    const css = [...new Set(['view', page])].map((n) => `<link rel="stylesheet" href="${webview.asWebviewUri(vscode.Uri.joinPath(media, n + '.css'))}">`).join('');
    const js = webview.asWebviewUri(vscode.Uri.joinPath(media, page + '.js'));
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; img-src ${webview.cspSource} data:; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width">${css}</head>
<body><div id="app"></div>
<script nonce="${nonce}">window.ICONS=${JSON.stringify(icons)};</script>
<script nonce="${nonce}" src="${js}"></script></body></html>`;
  }

  schedule() {
    clearInterval(this.timer);
    const s = Math.max(1, Number(vscode.workspace.getConfiguration('agentsPanel').get('pollSeconds')) || 3);
    this.timer = setInterval(() => this.refresh(), (this.view && this.view.visible ? s : 15) * 1000);
  }

  async refresh() {
    if (this.busy) return; this.busy = true;
    try {
      this.data = await readSessions(this.bin);
      const own = this.ctx.globalState.get('agentOf', {});
      for (const s of this.data.sessions) s.agent = own[s.id] || own[s.sessionId] || own['pid:' + s.pid] || own['name:' + s.name] || '';
      this.notify();
      this.post();
    } finally { this.busy = false; }
  }

  // Background agents that start needing you get a VS Code notification (chats already have Milo's Scroll).
  notify() {
    const needs = this.data.sessions.filter((s) => s.group === 'needs');
    if (this.view) this.view.badge = needs.length ? { value: needs.length, tooltip: `${needs.length} agent${needs.length > 1 ? 's' : ''} need you` } : undefined;
    for (const s of this.data.sessions) {
      const was = this.prevGroups.get(s.key);
      if (!this.first && s.kind === 'background' && was && was !== s.group && (s.group === 'needs' || s.group === 'ready' || s.group === 'failed')) {
        const msg = s.group === 'needs' ? `${s.title} needs you${s.waitingFor ? ': ' + s.waitingFor : ''}` : s.group === 'failed' ? `${s.title} failed` : `${s.title} finished`;
        vscode.window.showInformationMessage(msg, s.group === 'needs' ? 'Answer' : 'Open').then((b) => { if (b) this.attach(s); });
      }
      this.prevGroups.set(s.key, s.group);
    }
    this.first = false;
  }

  // Runs of one agent, newest first: indexed runs plus live sessions dispatched from here. '' = Claude (sessions with no agent).
  async runsOf(agent) {
    const live = this.data.sessions;
    const bySid = new Map(live.filter((s) => s.sessionId).map((s) => [s.sessionId, s]));
    if (!agent) {
      const tagged = new Set((await readRuns()).filter((r) => !r.sub).map((r) => r.sessionId));
      return live.filter((s) => !s.agent && !tagged.has(s.sessionId)).sort((a, b) => b.lastAt - a.lastAt).slice(0, 30)
        .map((s) => ({ key: 'l:' + s.key, agent: '', account: s.account, sessionId: s.sessionId, title: s.title, result: s.activity, at: s.lastAt, startedAt: s.startedAt, group: s.group, live: s.key }));
    }
    const out = (await readRuns()).filter((r) => r.agent === agent).slice(0, 40).map((r) => runView(r, !r.sub && bySid.get(r.sessionId)));
    const seen = new Set(out.map((r) => r.sessionId));
    for (const s of live) if (s.agent === agent && !seen.has(s.sessionId)) out.unshift({ key: 'l:' + s.key, agent, account: s.account, sessionId: s.sessionId, title: s.title, result: s.activity, at: s.lastAt, startedAt: s.startedAt, group: s.group, live: s.key });
    return out;
  }

  async post(extra) {
    if (!this.view) return;
    const lib = readLibrary();
    const agents = [{ name: '', label: 'Claude', description: 'Your default agent. Chats with no agent picked.', avatar: claudeAvatar() },
      ...lib.map((a) => ({ ...a, label: a.name }))];
    const runs = await readRuns();
    for (const a of agents) {
      const mine = this.data.sessions.filter((s) => (s.agent || '') === a.name || (a.name && runs.some((r) => !r.sub && r.agent === a.name && r.sessionId === s.sessionId)));
      a.working = mine.filter((s) => s.group === 'working').length;
      a.needs = mine.filter((s) => s.group === 'needs').length;
      const w = mine.find((s) => s.group === 'needs') || mine.find((s) => s.group === 'working');
      a.now = w ? (w.group === 'needs' && w.waitingFor ? 'Waiting: ' + w.waitingFor : w.activity || w.title) : '';
      const last = a.name ? runs.find((r) => r.agent === a.name) : null;
      a.runCount = a.name ? runs.filter((r) => r.agent === a.name).length : 0;
      if (last) { const v = runView(last); a.lastAt = v.at; a.last = v.result || v.title; }
      else if (!a.name) { const s = [...this.data.sessions].sort((x, y) => y.lastAt - x.lastAt)[0]; if (s) { a.lastAt = s.lastAt; a.last = s.title; } }
    }
    this.view.webview.postMessage({
      type: 'state', accounts: this.data.accounts, current: currentAccount(this.data.accounts.length ? this.data.accounts : accounts()),
      agents, folder: workFolder(), home: HOME, now: Date.now(),
      avatarBase: this.avatarBase || '', avatars: avatarFiles(), ...extra,
    });
  }

  remember(keys, agent) {
    if (!agent) return;
    const own = { ...this.ctx.globalState.get('agentOf', {}) };
    for (const k of keys) if (k) own[k] = agent;
    const entries = Object.entries(own); // keep the newest 500
    this.ctx.globalState.update('agentOf', Object.fromEntries(entries.slice(-500)));
  }

  avatarUri(agent) {
    const lib = [...readLibrary(), ...BUILTIN.map((b) => ({ ...b, avatar: avatarFor(b.name) }))];
    const f = agent ? (lib.find((a) => a.name === agent) || {}).avatar || avatarFor(agent) : claudeAvatar();
    return f ? vscode.Uri.file(path.join(AVATAR_DIR, f)) : new vscode.ThemeIcon('robot');
  }

  // A conversation with one agent: a normal Claude Code chat tab (same as its "Open in New Tab"), with
  // "@agent-<name> " prefilled so the message goes to that agent. The default agent opens an empty chat.
  async chat(m) {
    const agent = m.agent || '';
    const text = (agent ? `@agent-${agent} ` : '') + String(m.text || '');
    this.pendingTab = agent ? { agent, at: Date.now() } : null; // the new tab claims this for its icon
    try {
      await vscode.commands.executeCommand('claude-vscode.editor.open', undefined, text || undefined);
    } catch (e) {
      this.toast('Could not open a Claude chat tab: ' + String(e.message || e), true);
    }
    setTimeout(() => this.refresh(), 2500);
  }

  toast(text, error) { if (this.view) this.view.webview.postMessage({ type: 'toast', text, error: !!error }); }
  acct(id) { return accounts().find((a) => a.id === id) || accounts()[0]; }
  find(key) { return this.data.sessions.find((s) => s.key === key); }

  attach(s) {
    const a = this.acct(s.account);
    const t = vscode.window.createTerminal({
      name: `Agent · ${s.title.slice(0, 30)}`, shellPath: this.bin, shellArgs: ['attach', s.id || s.sessionId],
      cwd: fs.existsSync(s.cwd) ? s.cwd : workFolder(), env: { CLAUDE_CONFIG_DIR: a.dir },
      iconPath: this.avatarUri(s.agent), location: vscode.TerminalLocation.Editor,
    });
    t.show();
  }

  open(s) {
    if (s.kind === 'background') return this.attach(s);
    vscode.env.openExternal(vscode.Uri.parse(`vscode://anthropic.claude-code/open?session=${encodeURIComponent(s.sessionId)}`));
  }

  async cli(s, args, done) {
    const r = await run(this.bin, args, this.acct(s.account), workFolder());
    this.toast(r.ok ? done : (r.err || r.out).trim().split('\n')[0], !r.ok);
    this.refresh();
  }

  async onMessage(m) {
    const s = m.key && this.find(m.key);
    switch (m.type) {
      case 'ready': this.post(); return this.refresh();
      case 'refresh': return this.refresh();
      case 'open': return s && this.open(s);
      case 'attach': return s && this.attach(s);
      case 'stop': return s && this.cli(s, ['stop', s.id], 'Stopped.');
      case 'remove': return s && this.cli(s, ['rm', s.id], 'Removed from the list. The transcript stays.');
      case 'respawn': return s && this.cli(s, ['respawn', s.id], 'Restarted.');
      case 'peek': {
        if (!s) return;
        const e = enrich(this.acct(s.account), s, true);
        return this.view.webview.postMessage({ type: 'peek', key: s.key, items: e.peek || [] });
      }
      case 'pickFolder': {
        const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, defaultUri: vscode.Uri.file(m.current || workFolder()) });
        if (r && r[0]) this.view.webview.postMessage({ type: 'folder', path: r[0].fsPath });
        return;
      }
      case 'dispatch': return this.dispatch(m);
      case 'chat': return this.chat(m);
      case 'runs': return this.view.webview.postMessage({ type: 'runs', agent: m.agent, runs: await this.runsOf(m.agent || '') });
      case 'runPeek': {
        const r = await this.findRun(m.key, m.agent);
        const d = r && (r.file ? digest(r.file, r.key, true, r.sub) : enrich(this.acct(r.account), r, true));
        return this.view.webview.postMessage({ type: 'runPeek', key: m.key, items: (d && d.peek) || [] });
      }
      case 'openRun': {
        const r = await this.findRun(m.key, m.agent); if (!r) return;
        const s = r.live && this.find(r.live);
        if (s) return this.open(s);
        return vscode.env.openExternal(vscode.Uri.parse(`vscode://anthropic.claude-code/open?session=${encodeURIComponent(r.sessionId)}`));
      }
      case 'adjust': return this.adjust(m);
      case 'undoAdjust': {
        const prev = this.backups.get(m.file); if (prev == null) return;
        fs.writeFileSync(m.file, prev); this.backups.delete(m.file);
        this.toast('Reverted.'); this.sendDef(m.file); return this.post();
      }
      case 'editDef': return vscode.window.showTextDocument(vscode.Uri.file(m.file));
      case 'saveDef': {
        const file = writeDefinition(m.def);
        this.toast(m.def.file ? 'Saved.' : `Created ${path.basename(file)}.`);
        this.view.webview.postMessage({ type: 'saved', name: slug(m.def.name), file });
        return this.post();
      }
      case 'duplicateDef': { const f = duplicateDefinition(m.file); this.toast(`Copied to ${path.basename(f)}.`); return this.post(); }
      case 'archiveDef': { const f = archiveDefinition(m.file); this.toast(`Moved to ${path.basename(path.dirname(f))}.`); return this.post(); }
      case 'loadDef': return this.sendDef(m.file);
      case 'openFlow': return this.openFlow(m);
    }
  }

  // The agent's flow diagram, in an editor tab. One tab per agent; the file is watched so an outside edit
  // (for example Claude rewriting the JSON) shows up live.
  openFlow(m) {
    if (!m.file) return;
    this.flows = this.flows || new Map();
    const file = flowPath(m.file), title = m.label || m.agent || path.basename(m.file, '.md');
    const open = this.flows.get(file);
    if (open) return open.reveal();
    const media = vscode.Uri.joinPath(this.ctx.extensionUri, 'media');
    const p = vscode.window.createWebviewPanel('agentsPanel.flow', `${title} flow`, vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    const icon = this.avatarUri(m.agent);
    if (icon instanceof vscode.Uri) p.iconPath = icon;
    p.webview.html = this.html(p.webview, media, 'flow');
    this.flows.set(file, p);
    let last = null, building = false;
    const read = () => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
    const stale = (flow) => !!(flow && flow.source && flow.source.hash && flow.source.hash !== defHash(m.file));
    const push = () => {
      const text = read(); last = text;
      let flow = null; try { flow = text && JSON.parse(text); } catch {}
      p.webview.postMessage({ type: 'flow', flow, label: title, stale: stale(flow) });
      return flow;
    };
    // Build the flow from the agent's instructions and save it. The webview applies it as one undoable change.
    const build = async () => {
      if (building) return;
      building = true; p.webview.postMessage({ type: 'building', label: title });
      try {
        const flow = await describeAgent(this.bin, this.acct(currentAccount(accounts())), m.file);
        last = JSON.stringify(flow, null, 2) + '\n'; fs.writeFileSync(file, last);
        p.webview.postMessage({ type: 'flow', flow, label: title, generated: true });
      } catch (e) {
        p.webview.postMessage({ type: 'buildFailed', error: String(e.message || e) });
      } finally { building = false; }
    };
    p.webview.onDidReceiveMessage((msg) => {
      if (msg.type === 'ready') { const f = push(); if (blankFlow(f)) build(); return; }
      if (msg.type === 'rebuild') return build();
      if (msg.type === 'openDef') return vscode.window.showTextDocument(vscode.Uri.file(m.file));
      if (msg.type === 'save') {
        try { last = JSON.stringify(msg.flow, null, 2) + '\n'; fs.writeFileSync(file, last); p.webview.postMessage({ type: 'saved' }); }
        catch (e) { p.webview.postMessage({ type: 'saved', error: String(e.message || e) }); }
      }
    });
    const onChange = () => { const t = read(); if (t !== null && t !== last) push(); };
    fs.watchFile(file, { interval: 1500 }, onChange);
    // the agent's .md edited while the tab is open: flag the flow as out of date
    const onDef = () => { let f = null; try { f = JSON.parse(read()); } catch {} if (stale(f)) p.webview.postMessage({ type: 'stale' }); };
    fs.watchFile(m.file, { interval: 2000 }, onDef);
    p.onDidDispose(() => { fs.unwatchFile(file, onChange); fs.unwatchFile(m.file, onDef); this.flows.delete(file); });
  }

  sendDef(file) {
    const { meta, body } = frontmatter(fs.readFileSync(file, 'utf8'));
    return this.view.webview.postMessage({ type: 'def', def: { ...meta, prompt: body.trim(), file }, canUndo: this.backups.has(file) });
  }

  // Runs view rows carry their own key; the full run (with file path) is looked up server side.
  async findRun(key, agent) {
    if (!key) return null;
    if (key.startsWith('l:')) { const s = this.find(key.slice(2)); return s && { ...s, live: s.key, file: findTranscript(this.acct(s.account), s.sessionId), key }; }
    const r = (await readRuns()).find((x) => x.key === key); if (!r) return null;
    const live = !r.sub && this.data.sessions.find((s) => s.sessionId === r.sessionId);
    return { ...r, live: live ? live.key : null };
  }

  // Change an agent's workflow in plain words: a headless Claude edits its .md file. The old text is kept for Undo.
  async adjust(m) {
    const file = m.file, ask = String(m.instruction || '').trim();
    if (!file || !fs.existsSync(file) || ask.length < 4) return this.toast('Describe the change first.', true);
    const real = fs.realpathSync(file), before = fs.readFileSync(real, 'utf8');
    const prompt = `Edit the Claude Code agent definition at ${real}.\nChange requested: ${ask}\n\nKeep the YAML frontmatter valid and keep the name. Change only what the request needs. Edit no other file. End with one short sentence saying what you changed.`;
    const r = await run(this.bin, ['-p', prompt, '--model', 'sonnet', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read Edit',
      '--settings', '{"disableAllHooks": true}', '--max-turns', '8'], this.acct(currentAccount(accounts())), path.dirname(real), 180000);
    const after = fs.readFileSync(real, 'utf8');
    if (after === before) {
      this.view.webview.postMessage({ type: 'adjusted', ok: false });
      return this.toast(r.ok ? 'No change made. ' + r.out.trim().split('\n').pop() : (r.err || 'Could not run Claude.').split('\n')[0], true);
    }
    this.backups.set(file, before);
    this.view.webview.postMessage({ type: 'adjusted', ok: true, note: r.out.trim().split('\n').pop() || 'Updated.' });
    this.sendDef(file); this.post();
  }

  async dispatch(m) {
    const prompt = String(m.prompt || '').trim();
    if (prompt.length < 4) return this.toast('Write a task of at least four characters.', true);
    const a = this.acct(m.account);
    const args = ['--bg'];
    const name = String(m.name || '').trim() || prompt.split('\n')[0].slice(0, 40);
    args.push('--name', name);
    if (m.agent) args.push('--agent', m.agent);
    if (m.mode) args.push('--permission-mode', m.mode);
    if (m.model) args.push('--model', m.model);
    if (m.isolation === 'none') args.push('--settings', JSON.stringify({ worktree: { bgIsolation: 'none' } }));
    args.push(prompt);
    const cwd = m.cwd && fs.existsSync(m.cwd) ? m.cwd : workFolder();
    const r = await run(this.bin, args, a, cwd, 60000);
    const id = (/backgrounded\s*·\s*([0-9a-f]+)/.exec(r.out) || [])[1];
    if (!id) return this.toast((r.err || r.out || 'Could not start the agent.').trim().split('\n')[0], true);
    this.remember([id, 'name:' + name], m.agent);
    this.view.webview.postMessage({ type: 'dispatched', id });
    this.toast(`Started ${name} in ${a.label}.`);
    this.refresh();
  }
}

function activate(ctx) {
  const view = new AgentsView(ctx);
  ctx.subscriptions.push(
    vscode.window.registerWebviewViewProvider('agentsPanel.view', view, { webviewOptions: { retainContextWhenHidden: true } }),
    installTabIcons(view),
    vscode.commands.registerCommand('agentsPanel.focus', () => vscode.commands.executeCommand('agentsPanel.view.focus')),
    vscode.commands.registerCommand('agentsPanel.refresh', () => view.refresh()),
    vscode.commands.registerCommand('agentsPanel.new', async () => {
      await vscode.commands.executeCommand('agentsPanel.view.focus');
      view.view && view.view.webview.postMessage({ type: 'focusComposer' });
    }),
    vscode.commands.registerCommand('agentsPanel.newDefinition', async () => {
      await vscode.commands.executeCommand('agentsPanel.view.focus');
      view.view && view.view.webview.postMessage({ type: 'newDef' });
    }),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agentsPanel')) view.schedule(); }),
    { dispose: () => clearInterval(view.timer) },
  );
  view.schedule();
  view.refresh();
  require('./projects').registerProjects(ctx, view.bin);
}

module.exports = { activate, deactivate() {}, _test: { frontmatter, describeAgent, layoutFlow, blankFlow, group, readLibrary, writeDefinition, archiveDefinition, duplicateDefinition, enrich, digest, readRuns, runView, slug, readSessions, claudeBin } };
