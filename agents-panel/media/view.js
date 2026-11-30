// Agents Panel webview (0.4). Two screens: your agents as avatar rows, and one agent's page
// (message it, see its runs and results, change its workflow by prompt or by form).
(function () {
  const vs = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : { postMessage() {}, getState() {}, setState() {} };
  const I = (n) => (window.ICONS && window.ICONS[n]) || '';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const send = (type, extra) => vs.postMessage({ type, ...extra });

  const saved = vs.getState() || {};
  // view: null = list, '' = Claude, '__new' = new agent form, else an agent name. tab: 'runs' | 'workflow'.
  const ui = { view: saved.view === undefined ? null : saved.view, tab: saved.tab || 'runs', runs: null, open: new Set(), peeks: {}, def: null, canUndo: false, busy: false, note: '', built: undefined };
  let S = { agents: [], accounts: [], now: Date.now(), avatars: [] };
  const persist = () => vs.setState({ view: ui.view, tab: ui.tab });

  const MODELS = [['inherit', 'Same as chat'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];
  const TOOLSETS = [['All tools', 'All tools'], ['Read, Grep, Glob, WebFetch, WebSearch', 'Read only'], ['Read, Grep, Glob, Edit, Write, Bash', 'Read, edit, run'], ['custom', 'Custom']];
  const opts = (list, val) => list.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('');

  function ago(t) {
    if (!t) return '';
    const s = Math.max(0, (S.now - t) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    return Math.floor(s / 86400) + 'd';
  }
  const agentOf = (name) => S.agents.find((a) => a.name === name);
  const avatar = (file, cls) => file && S.avatarBase
    ? `<img class="av ${cls || ''}" src="${esc(S.avatarBase + '/' + file)}" alt="">`
    : `<span class="av none ${cls || ''}">${I('robot-2-line')}</span>`;
  const stateOf = (a) => (a.needs ? 'needs' : a.working ? 'working' : '');

  const app = $('#app');

  // ---------- list ----------

  function renderList() {
    ui.built = null;
    app.innerHTML = `<div class="agents">${S.agents.map((a) => {
      const st = stateOf(a);
      const line = a.now || a.last || (a.name ? 'No runs yet' : 'No chats yet');
      return `<div class="arow ${st}" data-act="chat" data-agent="${esc(a.name)}" role="button" tabindex="0" title="Chat with ${esc(a.label)}">
        <span class="avwrap">${avatar(a.avatar)}${st ? `<i class="ring ${st}"></i>` : ''}</span>
        <span class="main">
          <span class="l1"><span class="name">${esc(a.label)}</span><span class="time">${st === 'working' ? 'working' : st === 'needs' ? 'needs you' : ago(a.lastAt)}</span></span>
          <span class="line">${esc(line)}</span>
        </span>
        <button class="ib chat" data-act="page" data-agent="${esc(a.name)}" title="${esc(a.label)}: runs and workflow" aria-label="${esc(a.label)}: runs and workflow">${I('more-2-line')}</button>
      </div>`;
    }).join('')}
      <div class="arow add" data-go="__new" role="button" tabindex="0"><span class="avwrap"><span class="av none">${I('add-line')}</span></span><span class="main"><span class="name">New agent</span></span></div>
    </div><div class="toast" id="toast" hidden></div>`;
  }

  // ---------- agent page ----------
  // Built once per agent; ticks only refresh the header status and the runs list, so typing is never lost.

  function buildAgent() {
    const isNew = ui.view === '__new';
    const a = isNew ? { name: '', label: 'New agent', description: 'Give it a name, say when to use it, and write how it should work.' } : agentOf(ui.view);
    if (!a && !S.agents.length) { app.innerHTML = '<p class="muted pad">Loading…</p>'; return; } // restored before the first state
    if (!a) { ui.view = null; persist(); return render(); }
    ui.built = ui.view; ui.note = '';
    const hasWf = isNew || !!a.file;
    if (!hasWf) ui.tab = 'runs';
    if (isNew) ui.tab = 'workflow';
    app.innerHTML = `
      <div class="top"><button class="back" data-act="back">${I('arrow-down-s-line')}<span>Agents</span></button>
        ${a.file ? `<span class="topacts"><button class="ib" data-act="openFile" title="Open file" aria-label="Open file">${I('arrow-right-up-line')}</button></span>` : ''}</div>
      <div class="hero">
        <span class="avwrap big" id="heroAv">${isNew ? `<span class="av none big">${I('add-line')}</span>` : avatar(a.avatar, 'big')}</span>
        <div class="main"><div class="hname">${esc(a.label)}</div><div class="hstatus" id="hstatus"></div></div>
      </div>
      ${isNew ? '' : `<div class="pacts">
        <button class="pact primary" data-act="chat" data-agent="${esc(a.name)}" title="Start a new chat with ${esc(a.label)} in a tab">${I('chat')}<span>Chat</span></button>
        ${hasWf ? `<button class="pact" data-tab="workflow" title="Model, tools, instructions, avatar">${I('sliders')}<span>Configure</span></button>
        <button class="pact" data-act="flow" data-agent="${esc(a.name)}" title="Draw how ${esc(a.label)} works: steps, tools, decisions, forks">${I('git-branch-line')}<span>Flow</span></button>
        <button class="pact" data-act="prompt" id="promptBtn" title="Describe a change and Claude edits the agent">${I('sparkling-line')}<span>Edit with prompt</span></button>` : ''}
      </div>`}
      <div id="promptPane" hidden></div>
      <div class="sechead" id="runsHead"><span>Runs <b id="runCount"></b></span></div>
      <div id="runsPane"></div>
      <div id="wfPane"></div>
      <div class="toast" id="toast" hidden></div>`;
    ui.prompt = false;
    ui.runs = null; ui.open.clear(); ui.def = null;
    if (a.file) send('loadDef', { file: a.file });
    if (isNew) { ui.def = { model: 'inherit', tools: 'All tools' }; }
    send('runs', { agent: a.name });
    updateAgent(); renderTab();
  }

  function updateAgent() {
    if (ui.view === '__new') return;
    const a = agentOf(ui.view); if (!a) return;
    const st = stateOf(a);
    const h = $('#hstatus');
    if (h) h.innerHTML = st ? `<span class="pill ${st}">${a.needs ? `${a.needs} need${a.needs > 1 ? '' : 's'} you` : `${a.working} working`}</span>${a.now ? `<span class="now">${esc(a.now)}</span>` : ''}`
      : esc(a.description || '');
    const av = $('#heroAv'); if (av) av.classList.toggle('on', !!st);
  }

  function renderTab() {
    // Configure replaces the runs with the settings form; Back (or Done) returns to the runs.
    const cfg = ui.tab === 'workflow';
    for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', cfg);
    $('#runsPane').hidden = cfg; $('#runsHead').hidden = cfg;
    $('#wfPane').hidden = !cfg;
    if (cfg) { ui.prompt = false; } renderPrompt();
    if (cfg) renderWorkflow(); else renderRuns();
  }

  // ---------- edit with prompt ----------

  function renderPrompt() {
    const pane = $('#promptPane'); if (!pane) return;
    const btn = $('#promptBtn'); if (btn) btn.classList.toggle('on', ui.prompt);
    pane.hidden = !ui.prompt;
    if (!ui.prompt) return;
    const d = ui.def;
    const keep = $('#adjText') ? $('#adjText').value : '';
    pane.innerHTML = `<form class="adjust" id="adjust" autocomplete="off">
        <label for="adjText">Change ${esc(ui.view)} in your words</label>
        <textarea id="adjText" rows="2" placeholder="e.g. Only flag fixes that save over 1k tokens a day" ${ui.busy || !d ? 'disabled' : ''}>${esc(keep)}</textarea>
        <div class="askrow"><span class="hint" id="adjNote">${ui.busy ? 'Claude is editing the agent…' : esc(ui.note)}</span>
          ${ui.canUndo && !ui.busy ? '<button type="button" class="ghost" data-act="undo">Undo</button>' : ''}
          <button type="submit" class="primary" ${ui.busy || !d ? 'disabled' : ''}>${ui.busy ? I('circle-notch') : I('sparkling-line')}<span>${ui.busy ? 'Working' : 'Apply'}</span></button></div>
      </form>`;
    const t = $('#adjText');
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#adjust').requestSubmit(); } });
    $('#adjust').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = t.value.trim();
      if (text.length < 4) return toast('Describe the change first.', true);
      ui.busy = true; renderPrompt();
      send('adjust', { file: ui.def.file, instruction: text });
    });
    if (!ui.busy) t.focus();
  }

  // ---------- runs ----------

  function renderRuns() {
    const pane = $('#runsPane'); if (!pane) return;
    const n = $('#runCount'); if (n) n.textContent = ui.runs ? ui.runs.length || '' : '';
    if (!ui.runs) { pane.innerHTML = '<p class="muted pad">Loading runs…</p>'; return; }
    if (!ui.runs.length) { pane.innerHTML = `<div class="empty"><p>No runs yet</p><p class="muted">Every chat or background task with this agent shows up here, with its result.</p></div>`; return; }
    pane.innerHTML = ui.runs.map((r) => {
      const open = ui.open.has(r.key), items = ui.peeks[r.key];
      return `<div class="run g-${r.group}${open ? ' open' : ''}" data-key="${esc(r.key)}">
        <div class="rhead" data-act="toggle" role="button" tabindex="0" aria-expanded="${open}">
          <span class="dot"></span>
          <span class="main"><span class="l1"><span class="rtitle">${esc(r.title)}</span><span class="time">${ago(r.at)}</span></span>
            ${r.result ? `<span class="rres">${esc(r.result)}</span>` : ''}
            <span class="rmeta">${r.sub ? 'Called by Claude' : r.live ? (r.group === 'working' ? 'Running' : r.group === 'needs' ? 'Needs you' : 'Session open') : 'Finished'}${S.accounts.length > 1 ? ' · ' + esc((S.accounts.find((x) => x.id === r.account) || { label: r.account }).label) : ''}</span></span>
        </div>
        ${open ? `<div class="rbody">${!items ? '<p class="muted">Loading…</p>' : items.length ? `<div class="pitems">${items.map((x) => x.kind === 'tool'
          ? `<div class="pi tool"><b>${esc(x.name)}</b> <code>${esc(x.text)}</code></div>`
          : `<div class="pi ${x.kind}">${x.kind === 'you' ? '<b>You</b> ' : ''}${esc(x.text)}</div>`).join('')}</div>` : '<p class="muted">No messages.</p>'}
          <div class="racts"><button class="ghost" data-act="openRun">${I('arrow-right-up-line')}<span>${r.sub ? 'Open the chat that called it' : 'Open'}</span></button></div></div>` : ''}
      </div>`;
    }).join('');
  }

  // ---------- workflow ----------

  function renderWorkflow() {
    const pane = $('#wfPane'); if (!pane) return;
    const d = ui.def, isNew = ui.view === '__new';
    if (!d) { pane.innerHTML = '<p class="muted pad">Loading…</p>'; return; }
    const preset = TOOLSETS.find(([v]) => v === (d.tools || 'All tools')) ? (d.tools || 'All tools') : 'custom';
    pane.innerHTML = `
      ${isNew ? '' : '<div class="sechead"><span>Configure</span></div>'}
      <form class="wf" id="wf" autocomplete="off">
        ${isNew ? `<label class="field"><span>Name</span><input name="name" required placeholder="code-reviewer"></label>` : ''}
        <label class="field"><span>When Claude should use it</span><textarea name="description" rows="3" required placeholder="Reviews a diff for bugs before I push.">${esc(d.description || '')}</textarea></label>
        <label class="field"><span>Instructions</span><textarea name="prompt" class="mono" rows="12" placeholder="You are a careful reviewer. Read the diff, list real bugs only, most severe first.">${esc(d.prompt || '')}</textarea></label>
        <div class="two">
          <label class="field"><span>Model</span><select name="model">${opts(MODELS, d.model || 'inherit')}</select></label>
          <label class="field"><span>Tools</span><select name="toolset">${opts(TOOLSETS, preset)}</select></label>
        </div>
        <input name="tools" class="${preset === 'custom' ? '' : 'hidden'}" value="${esc(preset === 'custom' ? d.tools || '' : '')}" placeholder="Read, Grep, Bash, mcp__figma">
        <div class="field"><span>Avatar</span><div class="avpick">${(S.avatars || []).map((f) => `<button type="button" class="${f === d.avatar ? 'on' : ''}" data-av="${esc(f)}" title="${esc(f.replace(/^\d+-/, '').replace(/\.\w+$/, '').replace(/-/g, ' '))}">${avatar(f, 'sm')}</button>`).join('')}</div></div>
        <div class="wfacts">${isNew ? '' : '<button type="button" class="ghost" data-tab="runs">Done</button>'}<button type="submit" class="primary" id="saveBtn" ${isNew ? '' : 'disabled'}>${I('check-line')}<span>${isNew ? 'Create agent' : 'Save'}</span></button></div>
      </form>`;
    const f = $('#wf');
    let avatarPick = d.avatar || '';
    const dirty = () => { const b = $('#saveBtn'); if (b) b.disabled = false; };
    f.addEventListener('input', dirty);
    f.toolset.addEventListener('change', () => f.tools.classList.toggle('hidden', f.toolset.value !== 'custom'));
    f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-av]'); if (!b) return;
      avatarPick = b.dataset.av;
      for (const x of f.querySelectorAll('[data-av]')) x.classList.toggle('on', x === b);
      dirty();
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const tools = f.toolset.value === 'custom' ? f.tools.value.trim() || 'All tools' : f.toolset.value;
      send('saveDef', { def: { file: d.file, name: isNew ? f.name.value : d.name, description: f.description.value, model: f.model.value, color: d.color || '', avatar: avatarPick, tools, prompt: f.prompt.value, scope: 'Global' } });
    });
    if (isNew) f.name.focus();
  }

  // ---------- render + events ----------

  function render() {
    if (ui.view === null) renderList(); else buildAgent();
  }

  let toastT;
  function toast(text, error) {
    const t = $('#toast'); if (!t) return;
    t.textContent = text; t.hidden = false; t.classList.toggle('err', !!error);
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, error ? 6000 : 3500);
  }

  let confirmArchive = false;
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { ui.tab = tab.dataset.tab === 'workflow' && ui.tab === 'workflow' ? 'runs' : tab.dataset.tab; persist(); return renderTab(); }
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act, run = act.closest('[data-key]'), key = run && run.dataset.key;
      switch (a) {
        case 'chat': return send('chat', { agent: act.dataset.agent, account: S.current, cwd: S.folder });
        case 'page': ui.view = act.dataset.agent; ui.tab = 'runs'; persist(); return render();
        case 'back': ui.view = null; persist(); return render();
        case 'prompt':
          ui.prompt = !ui.prompt;
          if (ui.prompt && ui.tab === 'workflow') { ui.tab = 'runs'; persist(); renderTab(); ui.prompt = true; }
          return renderPrompt();
        case 'toggle':
          if (ui.open.has(key)) ui.open.delete(key); else { ui.open.add(key); send('runPeek', { key, agent: ui.view }); }
          return renderRuns();
        case 'openRun': return send('openRun', { key, agent: ui.view });
        case 'openFile': return send('editDef', { file: agentOf(ui.view).file });
        case 'flow': { const ag = agentOf(act.dataset.agent); return ag && ag.file && send('openFlow', { file: ag.file, agent: ag.name, label: ag.label }); }
        case 'archive':
          if (!confirmArchive) { confirmArchive = true; act.classList.add('confirm'); act.title = 'Click again to archive'; setTimeout(() => { confirmArchive = false; act.classList.remove('confirm'); }, 3000); return; }
          confirmArchive = false; send('archiveDef', { file: agentOf(ui.view).file }); ui.view = null; persist(); return render();
        case 'undo': return send('undoAdjust', { file: ui.def && ui.def.file });
      }
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) { ui.view = go.dataset.go; ui.tab = 'runs'; persist(); return render(); }
  });
  document.addEventListener('keydown', (e) => {
    const r = e.target.closest && e.target.closest('[role="button"]');
    if (r && e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); }
  });

  window.addEventListener('message', (ev) => {
    const m = ev.data || {};
    switch (m.type) {
      case 'state': {
        const first = !S.agents.length;
        S = m;
        if (ui.view === null) return renderList();
        if (first || ui.built !== ui.view) return buildAgent();
        if (ui.view !== '__new' && !agentOf(ui.view)) { ui.view = null; persist(); return renderList(); }
        updateAgent();
        if (ui.view !== '__new') send('runs', { agent: ui.view });
        return;
      }
      case 'runs':
        if (m.agent !== ui.view) return;
        ui.runs = m.runs;
        { const n = $('#runCount'); if (n) n.textContent = m.runs.length || ''; }
        for (const k of ui.open) send('runPeek', { key: k, agent: ui.view });
        return ui.tab === 'runs' && renderRuns();
      case 'runPeek': ui.peeks[m.key] = m.items; return ui.tab === 'runs' && renderRuns();
      case 'def':
        if (!ui.def || !ui.def.file || ui.def.file === m.def.file) { ui.def = m.def; ui.canUndo = !!m.canUndo; if (ui.tab === 'workflow') renderWorkflow(); if (ui.prompt) renderPrompt(); }
        return;
      case 'adjusted': ui.busy = false; ui.note = m.ok ? m.note : ''; if (m.ok && $('#adjText')) $('#adjText').value = ''; return renderPrompt();
      case 'saved':
        if (ui.view === '__new') { ui.view = m.name; ui.tab = 'workflow'; persist(); }
        else { const b = $('#saveBtn'); if (b) b.disabled = true; }
        return;
      case 'toast': ui.busy && (ui.busy = false, renderPrompt()); return toast(m.text, m.error);
      case 'newDef': ui.view = '__new'; persist(); return render();
      case 'focusComposer': if (ui.view === null) return; ui.view = null; persist(); return render();
    }
  });

  render();
  send('ready');
})();
