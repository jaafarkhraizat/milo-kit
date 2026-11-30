// Agents Panel flow editor (0.5). A small UML activity canvas for one agent: add nodes from the palette,
// type into them, drag from a dot to connect. Saved as <agent>.flow.json next to the agent's .md file.
(function () {
  const vs = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : { postMessage() {}, getState() {}, setState() {} };
  const I = (n) => (window.ICONS && window.ICONS[n]) || '';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const GRID = 8;
  const snap = (v) => Math.round(v / GRID) * GRID;
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const G = (inner) => `<svg viewBox="0 0 20 20" class="glyph">${inner}</svg>`;
  const TYPES = {
    start: { name: 'Start', hint: 'Where the run begins', caption: true, glyph: G('<circle cx="10" cy="10" r="6" class="f"/>') },
    event: { name: 'Event', hint: 'Something that triggers or wakes it', ph: 'When this happens', path: 'M0 0H100V100H0L14 50Z', glyph: G('<path d="M3 5h14v10H3l3-5z"/>') },
    action: { name: 'Action', hint: 'A step it takes', ph: 'What it does', glyph: G('<rect x="2.5" y="5" width="15" height="10" rx="4"/>') },
    tool: { name: 'Tool', hint: 'A tool call: Read, Bash, an MCP...', ph: 'Tool and what for', tag: true, glyph: G('<rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="M6 8.5l2 1.5-2 1.5M10 12h4"/>') },
    decision: { name: 'Decision', hint: 'A question that splits the path', ph: 'Question?', path: 'M50 0L100 50L50 100L0 50Z', glyph: G('<path d="M10 2.5l7.5 7.5-7.5 7.5L2.5 10z"/>') },
    fork: { name: 'Fork / join', hint: 'Split into parallel paths, or join them', caption: true, glyph: G('<rect x="2" y="8.5" width="16" height="3" rx="1" class="f"/><path d="M6 4v4M14 4v4M6 12v4M14 12v4"/>') },
    end: { name: 'End', hint: 'Where the run finishes', caption: true, glyph: G('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.5" class="f"/>') },
    note: { name: 'Note', hint: 'A comment pinned to the flow', ph: 'Note', path: 'M0 0H88L100 14V100H0Z', glyph: G('<path d="M4 3h9l3 3v11H4z"/><path d="M13 3v3h3"/>') },
  };
  const ORDER = ['start', 'event', 'action', 'tool', 'decision', 'fork', 'end', 'note'];
  const DIR = { t: [0, -1], b: [0, 1], l: [-1, 0], r: [1, 0] };
  const S16 = (inner) => `<svg viewBox="0 0 16 16" class="glyph">${inner}</svg>`;
  const ICON = {
    undo: S16('<path d="M5 3L2 6l3 3"/><path d="M2 6h7.5a4 4 0 010 8H6"/>'),
    redo: S16('<path d="M11 3l3 3-3 3"/><path d="M14 6H6.5a4 4 0 000 8H10"/>'),
    minus: S16('<path d="M3.5 8h9"/>'),
    plus: S16('<path d="M3.5 8h9M8 3.5v9"/>'),
    fit: S16('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
    trash: S16('<path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9"/>'),
  };

  let F = { version: 1, nodes: [], edges: [] };
  let label = '', loaded = false;
  let view = { x: 0, y: 0, z: 1 };
  let sel = null; // { kind: 'node' | 'edge', id }
  let editing = null; // { node | edge, el, before }
  let drag = null;
  const hist = [], fut = [];
  const els = new Map();
  const mids = new Map();

  document.getElementById('app').innerHTML = `
    <header class="fbar">
      <span class="ftitle"><b id="ttl"></b><span>flow</span></span>
      <span class="fstatus" id="status"></span>
      <span class="grow"></span>
      <button class="ib" data-cmd="undo" title="Undo (Cmd+Z)" aria-label="Undo">${ICON.undo}</button>
      <button class="ib" data-cmd="redo" title="Redo (Cmd+Shift+Z)" aria-label="Redo">${ICON.redo}</button>
      <span class="fsep"></span>
      <button class="ib" data-cmd="zoomOut" title="Zoom out" aria-label="Zoom out">${ICON.minus}</button>
      <button class="zpct" data-cmd="zoom100" id="zpct" title="Reset to 100%">100%</button>
      <button class="ib" data-cmd="zoomIn" title="Zoom in" aria-label="Zoom in">${ICON.plus}</button>
      <button class="ib" data-cmd="fit" title="Fit the flow" aria-label="Fit the flow">${ICON.fit}</button>
      <span class="fsep"></span>
      <button class="ghost" data-cmd="rebuild" id="rebuild" title="Read the agent's .md file and redraw this flow from it (Cmd+Z undoes)">${I('sparkling-line')}<span>From instructions</span></button>
      <button class="ghost" data-cmd="openDef" title="Open the agent's .md file">${I('arrow-right-up-line')}<span>Instructions</span></button>
    </header>
    <div class="stage" id="stage">
      <div class="world" id="world">
        <svg class="edges" id="edges">
          <defs>
            <marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 1L10 5L0 9z" class="ah"/></marker>
            <marker id="ahs" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 1L10 5L0 9z" class="ah sel"/></marker>
          </defs>
          <g id="eg"></g>
          <path id="ghost" class="ghost hidden"/>
        </svg>
        <div class="layer" id="nodes"></div>
        <div class="layer" id="labels"></div>
      </div>
      <nav class="palette" aria-label="Add a node">${ORDER.map((t) => `${t === 'note' ? '<i class="psep"></i>' : ''}<button data-add="${t}" title="${esc(TYPES[t].name)}: ${esc(TYPES[t].hint)}. Click to add, or drag onto the canvas.">${TYPES[t].glyph}</button>`).join('')}</nav>
      <div class="selbar" id="selbar" hidden></div>
      <div class="pghost hidden" id="pghost"></div>
      <div class="fbuild" id="fbuild" hidden>${I('circle-notch')}<span>Reading the instructions and drawing the flow</span></div>
      <p class="fhint">Double-click the canvas to add a step. Double-click a node or arrow to type. Drag a dot to connect.</p>
    </div>`;

  const stage = $('#stage'), world = $('#world'), eg = $('#eg'), ghost = $('#ghost'), nodesEl = $('#nodes'), labelsEl = $('#labels'), selbar = $('#selbar'), pghost = $('#pghost');
  const byId = (id) => F.nodes.find((n) => n.id === id);
  const edgeById = (id) => F.edges.find((e) => e.id === id);

  // ---------- state + history ----------

  function change(fn) {
    hist.push(JSON.stringify(F)); if (hist.length > 200) hist.shift();
    fut.length = 0;
    fn();
    renderNodes(); save();
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(F)); F = JSON.parse(from.pop());
    if (sel && !(sel.kind === 'node' ? byId(sel.id) : edgeById(sel.id))) sel = null;
    renderNodes(); save();
  }

  let saveT;
  function save() {
    status('Saving');
    clearTimeout(saveT);
    saveT = setTimeout(() => vs.postMessage({ type: 'save', flow: F }), 350);
  }
  const status = (t) => { $('#status').textContent = t; };

  function seed() {
    return { version: 1, nodes: [
      { id: 'start', type: 'start', x: 88, y: 0, text: '' },
      { id: 'a1', type: 'action', x: 0, y: 72, text: 'First step' },
      { id: 'end', type: 'end', x: 88, y: 176, text: '' },
    ], edges: [{ id: 'e1', from: 'start', to: 'a1', label: '' }, { id: 'e2', from: 'a1', to: 'end', label: '' }] };
  }

  // ---------- rendering ----------

  function nodeHTML(n) {
    const t = TYPES[n.type] || TYPES.action;
    const shape = t.path ? `<svg class="shape" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${t.path}" vector-effect="non-scaling-stroke"/></svg>` : '';
    return `<div class="node n-${esc(n.type)}${sel && sel.kind === 'node' && sel.id === n.id ? ' sel' : ''}" data-id="${esc(n.id)}">${shape}`
      + `${t.tag ? `<span class="tag">${t.glyph}${esc(t.name)}</span>` : ''}`
      + `<div class="txt" data-ph="${esc(t.ph || 'Label')}">${esc(n.text)}</div>`
      + ['t', 'r', 'b', 'l'].map((p) => `<i class="port p-${p}" data-port="${p}"></i>`).join('') + '</div>';
  }

  function renderNodes() {
    nodesEl.innerHTML = F.nodes.map(nodeHTML).join('');
    els.clear();
    for (const el of nodesEl.children) {
      const n = byId(el.dataset.id); els.set(n.id, el);
      el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    }
    renderEdges(); place();
  }

  function box(id) {
    const n = byId(id), el = els.get(id);
    if (!n || !el) return null;
    return { x: n.x, y: n.y, w: el.offsetWidth, h: el.offsetHeight, type: n.type };
  }
  const cen = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  function anchor(b, side, toward) {
    const c = cen(b);
    let x = c.x, y = c.y;
    if (side === 't') y = b.y; else if (side === 'b') y = b.y + b.h;
    else if (side === 'l') x = b.x + (b.type === 'event' ? b.w * 0.14 : 0); else x = b.x + b.w;
    // edges into a fork bar spread along it instead of meeting in the middle
    if (b.type === 'fork' && (side === 't' || side === 'b') && toward) x = clamp(toward.x, b.x + 10, b.x + b.w - 10);
    return { x, y };
  }
  function curve(p0, s0, p3, s3) {
    const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y), c = clamp(dist * 0.45, 24, 120);
    const p1 = { x: p0.x + DIR[s0][0] * c, y: p0.y + DIR[s0][1] * c };
    const p2 = s3 ? { x: p3.x + DIR[s3][0] * c, y: p3.y + DIR[s3][1] * c } : p3;
    return {
      d: `M${p0.x} ${p0.y}C${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`,
      mid: { x: (p0.x + 3 * p1.x + 3 * p2.x + p3.x) / 8, y: (p0.y + 3 * p1.y + 3 * p2.y + p3.y) / 8 },
    };
  }
  function geo(e) {
    const a = box(e.from), b = box(e.to);
    if (!a || !b) return null;
    const ac = cen(a), bc = cen(b), dx = bc.x - ac.x, dy = bc.y - ac.y;
    const vert = a.type === 'fork' || b.type === 'fork' || Math.abs(dy) > Math.abs(dx) * 0.75;
    const sa = vert ? (dy >= 0 ? 'b' : 't') : (dx >= 0 ? 'r' : 'l');
    const sb = vert ? (dy >= 0 ? 't' : 'b') : (dx >= 0 ? 'l' : 'r');
    return curve(anchor(a, sa, bc), sa, anchor(b, sb, ac), sb);
  }
  const isNoteEdge = (e) => { const a = byId(e.from), b = byId(e.to); return (a && a.type === 'note') || (b && b.type === 'note'); };

  function renderEdges() {
    let paths = '', labels = '';
    mids.clear();
    for (const e of F.edges) {
      const g = geo(e); if (!g) continue;
      mids.set(e.id, g.mid);
      const on = sel && sel.kind === 'edge' && sel.id === e.id, note = isNoteEdge(e);
      paths += `<g class="edge${on ? ' sel' : ''}${note ? ' dash' : ''}" data-edge="${esc(e.id)}"><path class="hit" d="${g.d}"/><path class="line" d="${g.d}"${note ? '' : ` marker-end="url(#${on ? 'ahs' : 'ah'})"`}/></g>`;
      if (e.label || (editing && editing.edge === e.id)) labels += `<div class="elabel${on ? ' sel' : ''}" data-edge="${esc(e.id)}">${esc(e.label)}</div>`;
    }
    eg.innerHTML = paths;
    if (!(editing && editing.edge)) labelsEl.innerHTML = labels;
    for (const el of labelsEl.children) { const m = mids.get(el.dataset.edge); if (m) { el.style.left = m.x + 'px'; el.style.top = m.y + 'px'; } }
  }

  function applySel() {
    for (const [id, el] of els) el.classList.toggle('sel', !!sel && sel.kind === 'node' && sel.id === id);
    for (const g of eg.children) {
      const on = !!sel && sel.kind === 'edge' && sel.id === g.dataset.edge;
      g.classList.toggle('sel', on);
      const line = g.lastElementChild;
      if (line.hasAttribute('marker-end')) line.setAttribute('marker-end', `url(#${on ? 'ahs' : 'ah'})`);
    }
    for (const l of labelsEl.children) l.classList.toggle('sel', !!sel && sel.kind === 'edge' && sel.id === l.dataset.edge);
    place();
  }
  function select(s) { sel = s; applySel(); }

  function place() {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    const g = 16 * view.z;
    stage.style.backgroundSize = `${g}px ${g}px`;
    stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
    $('#zpct').textContent = Math.round(view.z * 100) + '%';
    placeSelbar();
  }

  function placeSelbar() {
    if (!sel || editing || drag && drag.cap) { selbar.hidden = true; return; }
    let x, y;
    if (sel.kind === 'node') {
      const b = box(sel.id); if (!b) { selbar.hidden = true; return; }
      x = view.x + (b.x + b.w / 2) * view.z; y = view.y + b.y * view.z - (b.type === 'fork' ? 18 : 10);
    } else {
      const m = mids.get(sel.id); if (!m) { selbar.hidden = true; return; }
      x = view.x + m.x * view.z; y = view.y + m.y * view.z - 14;
    }
    const kind = sel.kind + (sel.kind === 'node' ? ':' + byId(sel.id).type : '');
    if (selbar.dataset.kind !== kind) {
      selbar.dataset.kind = kind;
      selbar.innerHTML = sel.kind === 'node'
        ? ORDER.map((t) => `<button data-type="${t}" class="${byId(sel.id).type === t ? 'on' : ''}" title="Make it ${esc(TYPES[t].name)}">${TYPES[t].glyph}</button>`).join('')
          + `<i class="psep v"></i><button data-cmd="edit" title="Edit text (Enter)">${I('edit-line')}</button><button data-cmd="delete" class="del" title="Delete (Backspace)">${ICON.trash}</button>`
        : `<button data-cmd="edit" class="wide" title="Label this arrow (Enter)">${I('edit-line')}<span>Label</span></button><button data-cmd="delete" class="del" title="Delete (Backspace)">${ICON.trash}</button>`;
    }
    selbar.style.left = x + 'px'; selbar.style.top = y + 'px';
    selbar.hidden = false;
  }

  // ---------- view ----------

  function toWorld(ev) {
    const r = stage.getBoundingClientRect();
    return { x: (ev.clientX - r.left - view.x) / view.z, y: (ev.clientY - r.top - view.y) / view.z };
  }
  function zoomAt(cx, cy, z) {
    const r = stage.getBoundingClientRect(), sx = cx - r.left, sy = cy - r.top;
    const wx = (sx - view.x) / view.z, wy = (sy - view.y) / view.z;
    view.z = clamp(z, 0.25, 2.5);
    view.x = sx - wx * view.z; view.y = sy - wy * view.z;
    place();
  }
  const zoomCenter = (f) => { const r = stage.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, view.z * f); };
  function fit() {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!F.nodes.length) { view = { x: W / 2, y: 80, z: 1 }; return place(); }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of F.nodes) { const b = box(n.id); if (!b) continue; x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    const z = clamp(Math.min((W - 200) / (x1 - x0 || 1), (H - 160) / (y1 - y0 || 1)), 0.3, 1.25);
    view = { z, x: W / 2 + 24 - ((x0 + x1) / 2) * z, y: H / 2 - ((y0 + y1) / 2) * z };
    place();
  }

  // ---------- editing ----------

  function addNode(type, at, from, top) {
    const n = { id: uid(), type, x: 0, y: 0, text: '' };
    change(() => { F.nodes.push(n); if (from) F.edges.push({ id: uid(), from, to: n.id, label: '' }); });
    const el = els.get(n.id);
    n.x = snap(at.x - el.offsetWidth / 2); n.y = snap(top ? at.y : at.y - el.offsetHeight / 2);
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    renderEdges(); select({ kind: 'node', id: n.id });
    if (!TYPES[type].caption) startEdit(n.id);
  }

  // Palette click: below the selected node and wired to it, else in the middle of the view.
  function addNear(type) {
    const s = sel && sel.kind === 'node' && box(sel.id);
    if (!s) { const r = stage.getBoundingClientRect(); return addNode(type, toWorld({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }), null); }
    const at = { x: s.x + s.w / 2, y: s.y + s.h + 56 };
    const taken = (p) => F.nodes.some((n) => { const b = box(n.id); return b && Math.abs(b.x + b.w / 2 - p.x) < 150 && p.y < b.y + b.h + 16 && p.y + 44 > b.y - 16; });
    for (let i = 0; i < 6 && taken(at); i++) at.x += 232;
    addNode(type, at, sel.id, true);
  }

  function removeSel() {
    if (!sel) return;
    const s = sel; sel = null;
    change(() => {
      if (s.kind === 'node') { F.nodes = F.nodes.filter((n) => n.id !== s.id); F.edges = F.edges.filter((e) => e.from !== s.id && e.to !== s.id); }
      else F.edges = F.edges.filter((e) => e.id !== s.id);
    });
  }

  function link(from, to) {
    if (!to || from === to || F.edges.some((e) => e.from === from && e.to === to)) return;
    const id = uid();
    change(() => F.edges.push({ id, from, to, label: '' }));
    select({ kind: 'edge', id });
  }

  function editable(el, before, done) {
    el.contentEditable = 'true';
    el.focus();
    const r = document.createRange(); r.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    editing.el = el; editing.before = before; editing.done = done;
    placeSelbar();
  }
  function startEdit(id) {
    const el = els.get(id); if (!el) return;
    finishEdit(true);
    editing = { node: id };
    editable(el.querySelector('.txt'), byId(id).text, (text) => { byId(id).text = text; });
  }
  function startEdge(id) {
    finishEdit(true);
    renderEdges(); // fresh labels; while editing.edge is set, renderEdges leaves them alone
    editing = { edge: id };
    const e = edgeById(id);
    if (!labelsEl.querySelector(`[data-edge="${CSS.escape(id)}"]`)) {
      const d = document.createElement('div'); d.className = 'elabel sel'; d.dataset.edge = id;
      const m = mids.get(id) || { x: 0, y: 0 }; d.style.left = m.x + 'px'; d.style.top = m.y + 'px';
      labelsEl.appendChild(d);
    }
    editable(labelsEl.querySelector(`[data-edge="${CSS.escape(id)}"]`), e.label, (text) => { edgeById(id).label = text; });
  }
  function finishEdit(commit) {
    if (!editing || !editing.el) { editing = null; return; }
    const { el, before, done } = editing;
    const text = el.innerText.replace(/\u00a0/g, ' ').replace(/^\s+|\s+$/g, '');
    editing = null;
    el.contentEditable = 'false';
    if (commit && text !== (before || '')) change(() => done(text));
    else { el.textContent = before || ''; renderEdges(); place(); }
  }

  // ---------- pointer ----------

  stage.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.button !== 1) return;
    if (ev.target.closest('.selbar')) return;
    if (editing && ev.target.closest('[contenteditable="true"]')) return;
    if (editing) finishEdit(true);
    const base = { cx: ev.clientX, cy: ev.clientY, cap: false };
    const pal = ev.target.closest('[data-add]');
    if (pal) { drag = { ...base, kind: 'palette', type: pal.dataset.add }; return; }
    if (ev.target.closest('.palette')) return;
    const port = ev.target.closest('.port'), nodeEl = ev.target.closest('.node'), edgeEl = ev.target.closest('[data-edge]');
    if (ev.button === 0 && port && nodeEl) { select({ kind: 'node', id: nodeEl.dataset.id }); drag = { ...base, kind: 'link', from: nodeEl.dataset.id, side: port.dataset.port }; return; }
    if (ev.button === 0 && nodeEl) {
      const n = byId(nodeEl.dataset.id), p = toWorld(ev);
      select({ kind: 'node', id: n.id });
      drag = { ...base, kind: 'move', id: n.id, ox: p.x - n.x, oy: p.y - n.y, snap: JSON.stringify(F) };
      return;
    }
    if (ev.button === 0 && edgeEl) { select({ kind: 'edge', id: edgeEl.dataset.edge }); return; }
    drag = { ...base, kind: 'pan', vx: view.x, vy: view.y };
  });

  stage.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    if (!drag.cap) {
      if (Math.hypot(ev.clientX - drag.cx, ev.clientY - drag.cy) < 4) return;
      drag.cap = true; stage.setPointerCapture(ev.pointerId); stage.classList.add('dragging', 'd-' + drag.kind); placeSelbar();
    }
    const p = toWorld(ev);
    if (drag.kind === 'pan') { view.x = drag.vx + ev.clientX - drag.cx; view.y = drag.vy + ev.clientY - drag.cy; return place(); }
    if (drag.kind === 'move') {
      const n = byId(drag.id), el = els.get(drag.id);
      n.x = snap(p.x - drag.ox); n.y = snap(p.y - drag.oy);
      el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
      return renderEdges();
    }
    if (drag.kind === 'link') {
      const b = box(drag.from);
      ghost.setAttribute('d', curve(anchor(b, drag.side, p), drag.side, p, null).d);
      ghost.classList.remove('hidden');
      const over = document.elementFromPoint(ev.clientX, ev.clientY), t = over && over.closest('.node');
      for (const [id, el] of els) el.classList.toggle('target', !!t && el === t && id !== drag.from);
      return;
    }
    if (drag.kind === 'palette') {
      if (!pghost.firstChild) pghost.innerHTML = TYPES[drag.type].glyph;
      pghost.classList.remove('hidden');
      const r = stage.getBoundingClientRect();
      pghost.style.left = ev.clientX - r.left + 'px'; pghost.style.top = ev.clientY - r.top + 'px';
    }
  });

  function endDrag(ev, cancel) {
    const d = drag; drag = null;
    if (!d) return;
    stage.classList.remove('dragging', 'd-' + d.kind);
    ghost.classList.add('hidden'); pghost.classList.add('hidden'); pghost.innerHTML = '';
    for (const el of els.values()) el.classList.remove('target');
    if (cancel) return placeSelbar();
    if (d.kind === 'pan' && !d.cap) return select(null);
    if (d.kind === 'move' && d.cap) { hist.push(d.snap); fut.length = 0; save(); return placeSelbar(); }
    if (d.kind === 'palette') {
      const over = document.elementFromPoint(ev.clientX, ev.clientY);
      if (!d.cap) return addNear(d.type);
      if (over && stage.contains(over) && !over.closest('.palette')) return addNode(d.type, toWorld(ev), null);
      return;
    }
    if (d.kind === 'link' && d.cap) {
      const over = document.elementFromPoint(ev.clientX, ev.clientY), t = over && over.closest('.node');
      if (t) return link(d.from, t.dataset.id);
      if (over && stage.contains(over) && !over.closest('.palette, .selbar')) {
        const p = toWorld(ev), side = d.side;
        return addNode('action', { x: p.x, y: p.y + (side === 't' ? -22 : side === 'b' ? 22 : 0) }, d.from);
      }
    }
    placeSelbar();
  }
  stage.addEventListener('pointerup', (ev) => endDrag(ev, false));
  stage.addEventListener('pointercancel', (ev) => endDrag(ev, true));

  stage.addEventListener('dblclick', (ev) => {
    if (ev.target.closest('.palette, .selbar, [contenteditable="true"]')) return;
    const nodeEl = ev.target.closest('.node'), edgeEl = ev.target.closest('[data-edge]');
    if (nodeEl) return startEdit(nodeEl.dataset.id);
    if (edgeEl) return startEdge(edgeEl.dataset.edge);
    addNode('action', toWorld(ev), null);
  });

  stage.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey) return zoomAt(ev.clientX, ev.clientY, view.z * Math.exp(-ev.deltaY * 0.01));
    view.x -= ev.deltaX; view.y -= ev.deltaY; place();
  }, { passive: false });

  // ---------- text keys ----------

  document.addEventListener('keydown', (ev) => {
    if (editing && editing.el) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finishEdit(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finishEdit(false); }
      return;
    }
    const mod = ev.metaKey || ev.ctrlKey, k = ev.key.toLowerCase();
    if (mod && k === 'z') { ev.preventDefault(); return ev.shiftKey ? restore(fut, hist) : restore(hist, fut); }
    if (mod && k === 'y') { ev.preventDefault(); return restore(fut, hist); }
    if (!sel) return;
    if (ev.key === 'Backspace' || ev.key === 'Delete') { ev.preventDefault(); return removeSel(); }
    if (ev.key === 'Enter' || ev.key === 'F2') { ev.preventDefault(); return sel.kind === 'node' ? startEdit(sel.id) : startEdge(sel.id); }
    if (ev.key === 'Escape') return select(null);
  });
  document.addEventListener('paste', (ev) => {
    if (!editing || !editing.el) return;
    ev.preventDefault();
    document.execCommand('insertText', false, (ev.clipboardData && ev.clipboardData.getData('text/plain')) || '');
  });
  document.addEventListener('input', () => { if (editing && editing.node) { renderEdges(); } });
  document.addEventListener('focusout', (ev) => { if (editing && ev.target === editing.el) finishEdit(true); });

  // ---------- buttons ----------

  document.addEventListener('click', (ev) => {
    const ty = ev.target.closest('[data-type]');
    if (ty && sel && sel.kind === 'node') { const n = byId(sel.id); if (n.type !== ty.dataset.type) { change(() => { n.type = ty.dataset.type; }); selbar.dataset.kind = ''; placeSelbar(); } return; }
    const b = ev.target.closest('[data-cmd]'); if (!b) return;
    switch (b.dataset.cmd) {
      case 'undo': return restore(hist, fut);
      case 'redo': return restore(fut, hist);
      case 'zoomIn': return zoomCenter(1.2);
      case 'zoomOut': return zoomCenter(1 / 1.2);
      case 'zoom100': return zoomCenter(1 / view.z);
      case 'fit': return fit();
      case 'openDef': return vs.postMessage({ type: 'openDef' });
      case 'rebuild': return vs.postMessage({ type: 'rebuild' });
      case 'edit': return sel && (sel.kind === 'node' ? startEdit(sel.id) : startEdge(sel.id));
      case 'delete': return removeSel();
    }
  });

  window.addEventListener('resize', place);

  function building(on) {
    $('#fbuild').hidden = !on;
    $('#rebuild').disabled = on;
    if (on) markStale(false);
  }
  // The .md changed after this flow was built: say so and point at the button.
  function markStale(on) {
    $('#rebuild').classList.toggle('stale', on);
    if (on) status('Instructions changed since this flow was built');
  }

  window.addEventListener('message', (ev) => {
    const m = ev.data || {};
    if (m.type === 'flow') {
      label = m.label || label; $('#ttl').textContent = label; document.title = label + ' flow';
      const f = m.flow && Array.isArray(m.flow.nodes) ? m.flow : null;
      if (loaded && !f) return;
      if (editing) finishEdit(false);
      if (m.generated) building(false);
      if (m.generated && loaded) {
        // one undoable step, so Cmd+Z brings back the hand-drawn version
        sel = null;
        change(() => { F = f; if (!Array.isArray(F.edges)) F.edges = []; });
        requestAnimationFrame(fit); return status('Built from the instructions');
      }
      F = f || seed(); if (!Array.isArray(F.edges)) F.edges = [];
      if (sel && !(sel.kind === 'node' ? byId(sel.id) : edgeById(sel.id))) sel = null;
      renderNodes();
      if (!loaded) { loaded = true; requestAnimationFrame(fit); status(m.generated ? 'Built from the instructions' : f ? '' : 'New flow, saves on first change'); }
      else status('Reloaded from file');
      markStale(!!m.stale);
    }
    if (m.type === 'stale') markStale(true);
    if (m.type === 'building') { building(true); status('Building'); }
    if (m.type === 'buildFailed') { building(false); status('Could not build: ' + m.error); }
    if (m.type === 'saved') status(m.error ? 'Not saved: ' + m.error : 'Saved');
  });

  vs.postMessage({ type: 'ready' });
})();
