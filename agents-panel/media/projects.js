// Projects view script. Rows come from the extension (projects.json + each instance's hephaestus.json).
(function () {
  const vscode = acquireVsCodeApi();
  const list = document.getElementById('list');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const short = (inst) => (inst || '').replace(/^Hx-/, '').slice(0, 3);

  function render(projects, icons) {
    list.innerHTML = projects.map((p) => {
      const sub = p.created ? `${esc(p.instance)} <span class="tag">· ${p.locked ? 'locked' : esc(p.kit || 'ready')}</span>` : `${esc(p.instance)} <span class="tag">· not set up</span>`;
      const chip = p.created ? `<span class="chip" data-color="${esc(p.accent || '#555')}">${esc(short(p.instance))}</span>` : `<span class="chip empty">${esc(short(p.instance))}</span>`;
      return `<li class="row" tabindex="0" data-id="${esc(p.id)}" data-act="open" title="Open the ${esc(p.instance)} design system">
        ${chip}
        <div class="main"><div class="name">${esc(p.name)}</div><div class="sub">${sub}</div></div>
        <div class="acts">
          <button data-act="configure" title="${p.created ? 'Brand settings' : 'Set it up'}" aria-label="Configure ${esc(p.name)}">${icons.brand}</button>
          <button data-act="chat" title="Chat about it in a Claude tab" aria-label="Chat about ${esc(p.name)}">${icons.chat}</button>
          <button data-act="folder" title="Show the folder" aria-label="Show ${esc(p.name)} folder">${icons.folder}</button>
        </div>
      </li>`;
    }).join('') + `<li class="row add" tabindex="0" data-act="add"><span class="chip empty">${icons.add}</span><div class="main"><div class="name">New project</div></div></li>`;
    // The webview CSP blocks inline style attributes; CSSOM writes are allowed.
    list.querySelectorAll('.chip[data-color]').forEach((c) => { c.style.background = c.dataset.color; });
  }

  list.addEventListener('click', (e) => {
    const row = e.target.closest('.row'); if (!row) return;
    const btn = e.target.closest('button[data-act]');
    vscode.postMessage({ type: (btn || row).dataset.act, id: row.dataset.id });
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('row')) vscode.postMessage({ type: e.target.dataset.act, id: e.target.dataset.id });
  });
  window.addEventListener('message', (ev) => { if (ev.data.type === 'projects') render(ev.data.projects, ev.data.icons || {}); });
  vscode.postMessage({ type: 'ready' });
})();
