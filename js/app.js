/* ==========================================================================
   모두의 교안 편집기 · app.js — 화면 흐름(열기 → 편집 → 저장)과 버튼 연결
   - 버튼은 data-act="명령" 으로 runCommand() 에 연결됩니다.
   - 고칠 때마다: 되돌리기 기록 → 1.2초 뒤 이 기기에 자동 임시저장(IndexedDB)
   - 저장: 파일 받기(.html) 또는 GitHub 커밋(토큰 필요)
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const E = CE.engine;
  const H = CE.history;
  const C = CE.canvas;
  const P = CE.panels;
  const D = CE.dialogs;
  const G = CE.github;
  const $ = U.$;

  const MAX_HTML = 25 * 1024 * 1024;
  const VIEW_KEY = 'mle-view';
  const FORMAT_TAGS = /^(p|h[1-6]|blockquote|div|pre)$/;

  /* ---------- 상태 ---------- */
  const view = Object.assign({ width: 'fit', expand: true, panel: true }, U.store.getJSON('local', VIEW_KEY) || {});
  const state = (CE.state = {
    id: null, name: '', source: null, sourceLabel: '', baseHref: '', doctype: '<!DOCTYPE html>',
    dirty: false, savedAt: 0, view
  });
  let saveTimer = null;
  let opening = false;

  const BLANK =
    '<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>새 교안</title>\n' +
    '<style>\n:root{--bg:#f7f3ea;--ink:#23302a;--accent:#2f8a5b;--line:rgba(35,48,42,.15)}\n' +
    'body{margin:0;background:var(--bg);color:var(--ink);font-family:"Pretendard","Noto Sans KR",system-ui,sans-serif;line-height:1.7}\n' +
    'main{max-width:860px;margin:0 auto;padding:40px 20px 80px}\nh1{font-size:2rem;margin:0 0 .4em}h2{color:var(--accent);margin-top:2em}\n' +
    'section{padding:24px 0;border-bottom:1px solid var(--line)}\nfooter{text-align:center;font-size:.85rem;opacity:.7;padding:24px}\n</style>\n</head>\n<body>\n<main>\n' +
    '<section>\n<h1>새 교안 제목</h1>\n<p>여기를 눌러 학습 안내를 입력하세요.</p>\n</section>\n' +
    '<section>\n<h2>1. 활동</h2>\n<p>활동 내용을 입력하세요. 위쪽 [+ 블록]으로 표·이미지·영상을 넣을 수 있습니다.</p>\n</section>\n' +
    '</main>\n<footer>ⓒ 2026. 창순기획 Co. All rights reserved.</footer>\n</body>\n</html>\n';

  /* ---------- 공개 API(패널·대화상자에서 사용) ---------- */
  const app = (CE.app = {});
  app.currentHTML = () => E.exportHTML(C.getDoc(), state.doctype);
  app.getView = () => view;
  app.run = (cmd) => runCommand(cmd);
  app.setCanvasWidth = (w) => { view.width = w; saveView(); applyCanvasWidth(); };
  app.setExpand = (on) => { view.expand = !!on; saveView(); C.setExpand(on); };
  app.onTitle = (t) => {
    if (t && state.source && /^(new|paste)$/.test(state.source.type)) { state.name = U.cleanName(t); updateDocName(); }
  };
  app.revertOriginal = revertOriginal;
  app.downloadOriginal = downloadOriginal;
  const saveView = () => U.store.setJSON('local', VIEW_KEY, view);

  /* ---------- 화면 전환 ---------- */
  function showEditor(on) {
    $('#startScreen').hidden = on;
    $('#editorScreen').hidden = !on;
    document.body.classList.toggle('is-editing', on);
    U.$$('[data-scope="doc"]').forEach((b) => { b.hidden = !on; });
    if (!on) closeSheet();
  }
  function updateDocName() {
    $('#docName').textContent = state.id ? state.name + '.html' : 'HTML 교안 편집';
    document.title = (state.id ? state.name + ' · ' : '') + '모두의 교안 편집기';
  }
  function setSaveState(text, cls) {
    const s = $('#saveState');
    s.textContent = text;
    s.classList.remove('ok', 'err');
    if (cls) s.classList.add(cls);
  }

  /* ---------- 열기 ---------- */
  function sourceLabel(src) {
    if (!src) return '';
    switch (src.type) {
      case 'file': return '내 기기 파일';
      case 'github': return 'GitHub · ' + src.owner + '/' + src.repo + '/' + src.path;
      case 'url': return '웹 주소 · ' + src.url;
      case 'paste': return '붙여넣은 코드';
      case 'sample': return '사용법 예제';
      case 'new': return '새 교안';
      default: return '';
    }
  }

  /**
   * 문서 열기(모든 열기 방법의 공통 끝)
   * o = { html, name, source, baseHref, id?, fromDraft? }
   */
  async function openDocument(o) {
    if (opening) return;
    opening = true;
    try {
      await flushSave();
      if (U.byteLen(o.html) > MAX_HTML) throw new Error('25MB 보다 큰 파일은 열 수 없습니다.');
      const prepared = E.prepare(o.html, { baseHref: o.baseHref || '', expand: view.expand });
      state.id = o.id || U.uid();
      state.name = U.cleanName(o.name || prepared.title || '교안');
      state.source = o.source || { type: 'file' };
      state.sourceLabel = sourceLabel(state.source);
      state.baseHref = o.baseHref || '';
      state.doctype = prepared.doctype;
      state.dirty = false;
      state.savedAt = o.savedAt || 0;
      if (!o.fromDraft) await CE.store.putOriginal(state.id, o.html).catch(() => U.toast('원본 보관에 실패했습니다(저장 공간 확인). 편집은 계속할 수 있습니다.', 'error'));
      showEditor(true);
      updateDocName();
      applyPanelState();
      await C.mount($('#canvas'), prepared.srcdoc);
      H.reset(C.snapshot());
      applyCanvasWidth();
      updateUndo();
      updateCtx();
      updateCrumbs();
      P.setTab(P.getTab() || 'structure');
      if (o.fromDraft) setSaveState(state.savedAt ? '임시저장 ' + U.fmtDate(state.savedAt) : '', 'ok');
      else await saveDraft();
      if (E.detectSections(C.getDoc()).length && !o.fromDraft) U.toast('글자를 누르면 바로 고칠 수 있습니다. 섹션 순서는 [구조] 탭에서 바꿉니다.');
    } finally {
      opening = false;
    }
  }

  async function openFile(file) {
    if (!file) return;
    if (!/\.html?$/i.test(file.name) && file.type !== 'text/html') { U.toast('.html 파일만 열 수 있습니다.', 'error'); return; }
    if (file.size > MAX_HTML) { U.toast('25MB 보다 큰 파일은 열 수 없습니다.', 'error'); return; }
    try {
      const html = await U.readText(file);
      await openDocument({ html, name: file.name.replace(/\.html?$/i, ''), source: { type: 'file' } });
      U.toast('같은 폴더의 그림(상대 경로)은 편집 화면에 안 보일 수 있지만 저장에는 영향이 없습니다.');
    } catch (e) { U.toast(e.message, 'error'); }
  }

  async function openGithub() {
    const cfg = await D.githubOpen();
    if (!cfg) return;
    setSaveState('GitHub 에서 여는 중…');
    try {
      const r = await G.getFile(cfg);
      await openDocument({
        html: r.text,
        name: cfg.path.split('/').pop().replace(/\.html?$/i, ''),
        source: { type: 'github', owner: cfg.owner, repo: cfg.repo, branch: cfg.branch, path: cfg.path, sha: r.sha },
        baseHref: G.rawBase(cfg)
      });
    } catch (e) { setSaveState(''); U.toast(e.message, 'error'); }
  }

  async function openUrl() {
    const url = await D.url();
    if (!url) return;
    setSaveState('불러오는 중…');
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 25000);
      let res;
      try { res = await fetch(url, { credentials: 'omit', signal: ctl.signal }); } finally { clearTimeout(t); }
      if (!res.ok) throw new Error('불러오지 못했습니다(' + res.status + ').');
      const len = +res.headers.get('content-length') || 0;
      if (len > MAX_HTML) throw new Error('25MB 보다 큰 파일은 열 수 없습니다.');
      const html = await res.text();
      const u = new URL(res.url || url);
      const guess = G.parseUrl(u.href);
      await openDocument({
        html,
        name: decodeURIComponent(u.pathname.split('/').pop() || 'index').replace(/\.html?$/i, '') || 'index',
        source: { type: 'url', url: u.href, ghGuess: guess && guess.path ? { owner: guess.owner, repo: guess.repo, branch: 'main', path: guess.path } : null },
        baseHref: u.href
      });
    } catch (e) {
      setSaveState('');
      U.toast(e.name === 'TypeError' || e.name === 'AbortError' ? '이 주소는 외부 읽기를 막아 열 수 없습니다. 파일을 받아 [내 기기 파일 열기]로 여세요.' : e.message, 'error');
    }
  }

  async function openPaste() {
    const html = await D.paste();
    if (html) await openDocument({ html, name: '', source: { type: 'paste' } }).catch((e) => U.toast(e.message, 'error'));
  }

  async function openSample() {
    try {
      const res = await fetch('samples/sample-lesson.html', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      await openDocument({ html: await res.text(), name: '사용법 예제 교안', source: { type: 'sample' }, baseHref: new URL('samples/', location.href).href });
    } catch (e) {
      U.toast('예제를 불러오지 못했습니다. GitHub Pages(또는 로컬 서버)에서 열어 주세요.', 'error');
    }
  }

  async function openDraft(id) {
    try {
      const d = await CE.store.getDraft(id);
      if (!d) { U.toast('임시저장본을 찾지 못했습니다.', 'error'); renderRecent(); return; }
      await openDocument({ html: d.html, id: d.id, name: d.name, source: d.source, baseHref: d.baseHref, fromDraft: true, savedAt: d.updatedAt });
    } catch (e) { U.toast(e.message, 'error'); }
  }

  /* ---------- 임시저장 ---------- */
  function scheduleSave() {
    state.dirty = true;
    setSaveState('저장 대기…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; saveDraft(); }, 1200);
  }
  async function saveDraft() {
    if (!state.id || !C.isReady()) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      const html = app.currentHTML();
      const now = Date.now();
      await CE.store.putDraft({ id: state.id, name: state.name, html, source: state.source, baseHref: state.baseHref, updatedAt: now, size: U.byteLen(html) });
      state.dirty = false;
      state.savedAt = now;
      setSaveState('자동 저장 ' + U.fmtTime(now), 'ok');
      if (Math.random() < 0.1) CE.store.prune(30).catch(() => {});
    } catch (e) {
      console.error(e);
      setSaveState('임시저장 실패', 'err');
      U.toast('이 기기에 임시저장하지 못했습니다(저장 공간 부족 등). [파일 받기]로 보관하세요.', 'error');
    }
  }
  async function flushSave() {
    if (saveTimer || state.dirty) await saveDraft();
  }

  /* ---------- 편집 이벤트 ---------- */
  C.on('change', (label) => {
    if (!H.push(C.snapshot(), label)) return;
    scheduleSave();
    updateUndo();
    updateCrumbs();
    P.refresh();
  });
  C.on('select', () => { updateCtx(); updateCrumbs(); P.refresh(); });
  C.on('editing', () => updateCtx());
  C.on('shortcut', (k) => runCommand(k === 'save' ? 'save' : k));
  C.on('dropfile', (f) => {
    if (/\.html?$/i.test(f.name)) confirmOpen().then((ok) => ok && openFile(f));
    else U.toast('이미지나 .html 파일만 놓을 수 있습니다.', 'error');
  });
  const confirmOpen = () => (state.id ? U.confirm('다른 교안을 엽니다. 지금 교안은 자동 임시저장되어 [처음 화면 → 최근 작업]에서 다시 열 수 있습니다.', { okLabel: '열기' }) : Promise.resolve(true));

  function undo() {
    C.endEditing();
    const s = H.undo();
    if (s === null) { U.toast('되돌릴 것이 없습니다.'); return; }
    C.restoreSnapshot(s);
    afterHistory();
  }
  function redo() {
    C.endEditing();
    const s = H.redo();
    if (s === null) { U.toast('다시 할 것이 없습니다.'); return; }
    C.restoreSnapshot(s);
    afterHistory();
  }
  function afterHistory() {
    scheduleSave();
    updateUndo();
    updateCtx();
    updateCrumbs();
    P.render(true);
  }
  function updateUndo() {
    const u = $('#btnUndo');
    const r = $('#btnRedo');
    u.disabled = !H.canUndo();
    r.disabled = !H.canRedo();
    u.title = H.canUndo() ? '되돌리기: ' + H.undoLabel() + ' (Ctrl+Z)' : '되돌리기';
    r.title = H.canRedo() ? '다시 하기: ' + H.redoLabel() + ' (Ctrl+Shift+Z)' : '다시 하기';
  }

  /* ---------- 상황별 도구 막대 ---------- */
  function updateCtx() {
    const sel = C.getSelected();
    const editing = !!C.getEditingHost();
    const on = {
      always: true,
      text: editing,
      sel: !!sel && !editing,
      fmt: !!sel && !editing && FORMAT_TAGS.test(sel.localName),
      img: !!sel && !editing && sel.localName === 'img',
      cell: !!sel && !!sel.closest('td,th')
    };
    U.$$('#ctxbar [data-when]').forEach((g) => { g.hidden = !g.dataset.when.split(' ').some((w) => on[w]); });
    if (on.fmt) $('#tagSelect').value = sel.localName;
    $('#ctxHint').hidden = !!sel;
  }

  function updateCrumbs() {
    const box = $('#crumbs');
    box.textContent = '';
    const sel = C.getSelected();
    if (!sel) { box.appendChild(U.el('span', { class: 'muted small', text: '고칠 곳을 누르세요. 글자는 바로 편집되고, Esc 로 끝냅니다.' })); return; }
    const chain = [];
    for (let n = sel; n && n.localName !== 'html'; n = n.parentElement) chain.unshift(n);
    const shown = chain.length > 5 ? chain.slice(-5) : chain;
    if (chain.length > 5) box.appendChild(U.el('span', { class: 'crumb-more', text: '…' }));
    shown.forEach((n, i) => {
      if (i || chain.length > 5) box.appendChild(U.el('span', { class: 'crumb-sep', 'aria-hidden': 'true', text: '›' }));
      box.appendChild(U.el('button', { type: 'button', class: 'crumb' + (n === sel ? ' active' : ''), text: P.tagLabel(n), title: '<' + n.localName + '>', onclick: () => C.select(n, { scroll: true }) }));
    });
  }

  /* ---------- 편집 화면 너비 ---------- */
  function applyCanvasWidth() {
    const wrap = $('#canvasWrap');
    const stage = $('#canvasStage');
    const frame = $('#canvas');
    const W = wrap.clientWidth;
    const Hh = wrap.clientHeight;
    stage.style.cssText = '';
    frame.style.cssText = '';
    wrap.classList.toggle('is-device', view.width !== 'fit');
    if (view.width === 'fit' || !W) return;
    const w = +view.width;
    if (w <= W - 24) {
      stage.style.width = w + 'px';
      frame.style.width = w + 'px';
      return;
    }
    const scale = Math.max(0.2, (W - 16) / w);
    stage.style.width = Math.floor(w * scale) + 'px';
    frame.style.width = w + 'px';
    frame.style.height = Math.ceil(Hh / scale) + 'px';
    frame.style.transform = 'scale(' + scale + ')';
    frame.style.transformOrigin = '0 0';
  }

  /* ---------- 패널(PC: 오른쪽 / 휴대폰: 아래 시트) ---------- */
  const isMobile = () => window.matchMedia('(max-width: 899px)').matches;
  function applyPanelState() {
    $('#editorScreen').classList.toggle('panel-collapsed', !view.panel && !isMobile());
  }
  function togglePanel() {
    if (isMobile()) {
      if ($('#editorScreen').classList.contains('sheet-open')) closeSheet();
      else openSheet();
      return;
    }
    view.panel = !view.panel;
    saveView();
    applyPanelState();
    setTimeout(applyCanvasWidth, 220);
  }
  function openSheet(tabName) {
    if (tabName) P.setTab(tabName);
    $('#editorScreen').classList.add('sheet-open');
    $('#sheetScrim').hidden = false;
    P.render(true);
  }
  function closeSheet() {
    const ed = $('#editorScreen');
    if (!ed) return;
    ed.classList.remove('sheet-open');
    $('#sheetScrim').hidden = true;
  }

  /* ---------- 미리보기 ---------- */
  function preview() {
    C.endEditing();
    const frame = U.el('iframe', { class: 'preview-frame', title: '교안 미리보기', sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals allow-forms' });
    frame.srcdoc = E.buildPreview(app.currentHTML(), state.baseHref);
    const sizes = [['100%', 'PC'], ['820px', '태블릿'], ['390px', '휴대폰']];
    const bar = U.el('div', { class: 'seg', role: 'group', 'aria-label': '미리보기 너비' }, sizes.map(([w, l], i) =>
      U.el('button', { type: 'button', class: 'seg-btn' + (i === 0 ? ' active' : ''), text: l, onclick: (e) => {
        frame.style.width = w;
        U.$$('.seg-btn', bar).forEach((b) => b.classList.toggle('active', b === e.currentTarget));
      } })));
    return U.modal({
      title: '미리보기 — 실제 동작 확인',
      size: 'full',
      autofocus: false,
      actions: [],
      build: () => U.el('div', { class: 'preview-wrap' }, [U.el('div', { class: 'row-between' }, [bar, U.el('span', { class: 'muted small', text: '스크립트가 실행되는 실제 화면입니다(여기서 고친 내용은 저장되지 않음).' })]), U.el('div', { class: 'preview-stage' }, [frame])])
    });
  }

  /* ---------- 소스 다시 적용(전체 소스·원본 되돌리기) ---------- */
  async function applyHTML(html, label) {
    C.endEditing();
    const prepared = E.prepare(html, { baseHref: state.baseHref, expand: view.expand });
    state.doctype = prepared.doctype;
    await C.mount($('#canvas'), prepared.srcdoc);
    applyCanvasWidth();
    H.push(C.snapshot(), label);
    scheduleSave();
    updateUndo();
    updateCtx();
    updateCrumbs();
    P.render(true);
  }
  async function revertOriginal() {
    const html = await CE.store.getOriginal(state.id).catch(() => null);
    if (!html) { U.toast('원본을 찾지 못했습니다.', 'error'); return; }
    if (!(await U.confirm('처음 열었을 때의 원본으로 되돌릴까요? [되돌리기]로 다시 지금 상태로 올 수 있습니다.', { okLabel: '원본으로', danger: true }))) return;
    await applyHTML(html, '원본으로 되돌리기');
    U.toast('원본으로 되돌렸습니다.', 'success');
  }
  async function downloadOriginal() {
    const html = await CE.store.getOriginal(state.id).catch(() => null);
    if (!html) { U.toast('원본을 찾지 못했습니다.', 'error'); return; }
    U.download(U.cleanName(state.name) + '_원본.html', html);
  }

  /* ---------- 저장 ---------- */
  function download() {
    C.endEditing();
    const name = U.fileNameFor(state.name);
    U.download(name, app.currentHTML());
    U.toast(name + ' 파일을 받았습니다.', 'success');
  }

  function githubDefaults() {
    const s = state.source || {};
    if (s.type === 'github') return { owner: s.owner, repo: s.repo, branch: s.branch, path: s.path };
    if (s.ghGuess) return Object.assign({}, s.ghGuess);
    const last = G.getCfg();
    const dir = last.path && last.path.includes('/') ? last.path.slice(0, last.path.lastIndexOf('/') + 1) : '';
    return Object.assign(last, { path: dir + U.fileNameFor(state.name) });
  }

  async function githubSave() {
    C.endEditing();
    await D.githubSave(githubDefaults(), async (cfg, message) => {
      const html = app.currentHTML();
      const s = state.source || {};
      const same = s.type === 'github' && s.owner === cfg.owner && s.repo === cfg.repo && s.branch === cfg.branch && s.path === cfg.path;
      let sha = same ? s.sha : null;
      if (!same) {
        const meta = await G.getMeta(cfg);
        if (meta) {
          if (!(await U.confirm('저장소에 같은 이름의 파일이 이미 있습니다. 덮어쓸까요? (이전 내용은 GitHub 기록에 남습니다)', { okLabel: '덮어쓰기', danger: true }))) return false;
          sha = meta.sha;
        }
      }
      let r;
      try {
        r = await G.putFile(cfg, html, message, sha);
      } catch (e) {
        if (e.status !== 409 && e.status !== 422) throw e;
        const ok = await U.confirm('그사이 GitHub 의 파일이 바뀌었습니다(다른 기기·사람의 수정). 지금 내용으로 덮어쓸까요? 이전 내용은 GitHub 기록에 남습니다.', { title: '저장 충돌', okLabel: '덮어쓰기', danger: true });
        if (!ok) return false;
        const meta = await G.getMeta(cfg);
        r = await G.putFile(cfg, html, message, meta && meta.sha);
      }
      state.source = { type: 'github', owner: cfg.owner, repo: cfg.repo, branch: cfg.branch, path: cfg.path, sha: r.sha };
      state.sourceLabel = sourceLabel(state.source);
      if (!state.baseHref) state.baseHref = G.rawBase(cfg);
      await saveDraft();
      U.toast('GitHub 에 저장했습니다.', 'success', r.commitUrl ? { label: '커밋 보기', href: r.commitUrl } : null);
      return true;
    });
  }

  /* ---------- 블록 추가 ---------- */
  async function addBlock() {
    if (!C.isReady()) return;
    const key = await D.pickBlock();
    if (!key) return;
    const T = D.TEMPLATES[key];
    if (key === 'image') return addImage();
    if (key === 'youtube') { const h = await D.youtube(); if (h) C.insertHTML(h, { edit: false, label: '영상 추가' }); return; }
    if (key === 'button') { const h = await D.buttonNode(); if (h) C.insertHTML(h, { edit: false, label: '버튼 추가' }); return; }
    if (key === 'html') { const h = await D.htmlEdit('', 'HTML 코드 넣기'); if (h) C.insertHTML(h, { edit: false, label: 'HTML 추가' }); return; }
    C.insertHTML(T.html, { label: T.label + ' 추가' });
  }
  async function addImage() {
    const ref = C.getSelected();
    const r = await D.image();
    if (r) C.insertImage(r.src, r.alt, r.caption, ref);
  }
  async function replaceImage() {
    const img = C.getSelected();
    if (!img || img.localName !== 'img') { U.toast('바꿀 이미지를 먼저 누르세요.'); return; }
    const r = await D.image({ replace: true, src: img.getAttribute('src'), alt: img.getAttribute('alt') });
    if (r) C.replaceImage(r.src, r.alt);
  }
  async function editHTML() {
    const sel = C.getSelected();
    const d = C.getDoc();
    if (!sel || sel === d.body) { U.toast('고칠 블록을 먼저 누르세요. 문서 전체는 [전체 소스]에서 고칩니다.'); return; }
    C.endEditing();
    const html = await D.htmlEdit(E.cleanOuterHTML(sel));
    if (html && !C.replaceSelectedHTML(html)) U.toast('HTML 을 확인하세요(요소가 하나 이상 있어야 합니다).', 'error');
  }
  async function editLink() {
    const a = C.currentLink();
    const r = await D.link(a ? { href: a.getAttribute('href'), newTab: a.getAttribute('target') === '_blank' } : null);
    if (!r) return;
    if (r.remove) C.unlink();
    else C.setLink(r.url, r.newTab);
  }

  /* ---------- 최근 작업 ---------- */
  async function renderRecent() {
    const box = $('#recentList');
    let list = [];
    try { list = await CE.store.listDrafts(); } catch (e) { box.textContent = ''; box.appendChild(U.el('p', { class: 'muted small', text: e.message })); return; }
    box.textContent = '';
    $('#recentBox').hidden = !list.length;
    list.slice(0, 12).forEach((d) => {
      box.appendChild(U.el('div', { class: 'recent-item' }, [
        U.el('button', { type: 'button', class: 'recent-open', onclick: () => openDraft(d.id) }, [
          U.icon('file'),
          U.el('span', { class: 'recent-text' }, [U.el('strong', { text: d.name + '.html' }), U.el('span', { class: 'muted small', text: sourceLabel(d.source) + ' · ' + U.fmtDate(d.updatedAt) + ' · ' + U.fmtBytes(d.size || 0) })])
        ]),
        U.el('button', { type: 'button', class: 'icon-btn sm danger', title: '임시저장본 지우기', 'aria-label': d.name + ' 임시저장본 지우기', onclick: async () => {
          if (!(await U.confirm('「' + d.name + '」 임시저장본을 이 기기에서 지울까요? (내 파일·GitHub 의 원본은 그대로입니다)', { okLabel: '지우기', danger: true }))) return;
          await CE.store.deleteDraft(d.id).catch(() => {});
          renderRecent();
        } }, [U.icon('trash')])
      ]));
    });
  }

  async function goHome() {
    C.endEditing();
    await flushSave();
    showEditor(false);
    state.id = null;
    updateDocName();
    setSaveState('');
    renderRecent();
  }

  /* ---------- 앱 테마 ---------- */
  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme');
    const dark = cur === 'dark' || (cur !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    U.store.set('local', 'mle-theme', next);
  }

  /* ---------- 더보기(휴대폰) ---------- */
  function moreMenu() {
    const items = [
      ['preview', 'eye', '미리보기'], ['download', 'download', '파일 받기(.html)'], ['githubSave', 'upload', 'GitHub 에 저장'],
      ['source', 'code', '전체 소스'], ['panel', 'panel', '도구 패널'], ['rename', 'text', '파일 이름 바꾸기'],
      ['theme', 'moon', '밝게/어둡게'], ['help', 'help', '사용법'], ['home', 'home', '처음 화면']
    ];
    return U.modal({
      title: '메뉴',
      autofocus: false,
      actions: [],
      build: (ctx) => U.el('div', { class: 'menu-list' }, items.map(([act, ic, label]) =>
        U.el('button', { type: 'button', class: 'menu-item', onclick: () => { ctx.close(); setTimeout(() => runCommand(act), 30); } }, [U.icon(ic), U.el('span', { text: label })])))
    });
  }

  async function rename() {
    const v = await U.prompt({ title: '파일 이름', label: '받을 때 쓸 이름(.html 은 자동)', value: state.name, okLabel: '바꾸기' });
    if (!v) return;
    state.name = U.cleanName(v);
    updateDocName();
    scheduleSave();
  }

  /* ---------- 명령 실행 ---------- */
  const needDoc = new Set(['undo', 'redo', 'preview', 'source', 'download', 'githubSave', 'save', 'panel', 'addBlock', 'addImage', 'rename', 'replaceImage', 'editHTML']);
  async function runCommand(act) {
    if (!act) return;
    if (needDoc.has(act) && !C.isReady()) return;
    try {
      switch (act) {
        case 'home': return goHome();
        case 'openFile': return $('#fileInput').click();
        case 'openGithub': return (await confirmOpen()) && openGithub();
        case 'openUrl': return (await confirmOpen()) && openUrl();
        case 'openPaste': return (await confirmOpen()) && openPaste();
        case 'openSample': return (await confirmOpen()) && openSample();
        case 'newDoc': return (await confirmOpen()) && openDocument({ html: BLANK, name: '새 교안', source: { type: 'new' } });
        case 'undo': return undo();
        case 'redo': return redo();
        case 'preview': return preview();
        case 'source': { C.endEditing(); const h = await D.source(app.currentHTML()); if (h) await applyHTML(h, '소스 수정'); return; }
        case 'download': return download();
        case 'githubSave': return githubSave();
        case 'save': return state.source && state.source.type === 'github' ? githubSave() : download();
        case 'panel': return togglePanel();
        case 'more': return moreMenu();
        case 'theme': return toggleTheme();
        case 'help': return D.help();
        case 'rename': return rename();
        case 'addBlock': return addBlock();
        case 'addImage': return addImage();
        case 'replaceImage': return replaceImage();
        case 'editHTML': return editHTML();
        case 'link': return editLink();
        case 'bold': case 'italic': case 'underline': case 'strikeThrough': case 'removeFormat': return C.exec(act);
        case 'hilite': return C.exec('hiliteColor', '#fff3a3');
        case 'bigger': return C.scaleText(1.2);
        case 'smaller': return C.scaleText(0.85);
        case 'endEdit': { const s = C.getSelected(); C.endEditing(); return C.select(s); }
        case 'moveUp': return C.move(-1);
        case 'moveDown': return C.move(1);
        case 'duplicate': return C.duplicate();
        case 'remove': return C.remove();
        case 'parent': return C.selectParent();
        case 'alignLeft': return C.setAlign('left');
        case 'alignCenter': return C.setAlign('center');
        case 'alignRight': return C.setAlign('right');
        case 'rowAdd': case 'rowDel': case 'colAdd': case 'colDel': return C.tableOp(act);
        case 'props': return isMobile() ? openSheet('props') : P.setTab('props');
        default: console.warn('알 수 없는 명령', act);
      }
    } catch (e) {
      console.error(e);
      U.toast(e.message || String(e), 'error');
    }
  }

  /* ---------- 시작 ---------- */
  function bind() {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b && !b.disabled) runCommand(b.dataset.act);
    });
    // 도구 막대를 눌러도 편집 중인 글자 선택이 풀리지 않게
    $('#ctxbar').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
    $('#tagSelect').addEventListener('change', (e) => C.changeTag(e.target.value));
    $('#foreColor').addEventListener('change', (e) => C.exec('foreColor', e.target.value));
    $('#fileInput').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f && (await confirmOpen())) openFile(f);
    });
    $('#sheetScrim').addEventListener('click', closeSheet);

    // 처음 화면 끌어다 놓기 + 창 전체 놓기
    const overlay = $('#dropOverlay');
    let depth = 0;
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; depth++; overlay.hidden = false; });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) overlay.hidden = true; });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      overlay.hidden = true;
      const f = Array.from(e.dataTransfer.files).find((x) => /\.html?$/i.test(x.name));
      if (!f) { U.toast('.html 파일을 놓아 주세요. 이미지는 편집 화면 안에 놓으면 들어갑니다.', 'error'); return; }
      if (await confirmOpen()) openFile(f);
    });
    $('#dropZone').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileInput').click(); } });

    // 바깥(편집기 화면) 단축키
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('#editorScreen').classList.contains('sheet-open') && !document.querySelector('dialog[open]')) { closeSheet(); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); if (C.isReady() && state.id) runCommand('save'); return; }
      if (inField || !state.id) return;
      if (k === 'z') { e.preventDefault(); runCommand(e.shiftKey ? 'redo' : 'undo'); }
      else if (k === 'y') { e.preventDefault(); runCommand('redo'); }
    });

    // 화면 크기 변화
    let lastMobile = isMobile();
    const ro = new ResizeObserver(() => {
      applyCanvasWidth();
      if (lastMobile !== isMobile()) { lastMobile = isMobile(); closeSheet(); applyPanelState(); }
    });
    ro.observe($('#canvasWrap'));

    // 나가기 전에 임시저장
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
    window.addEventListener('beforeunload', (e) => {
      if (saveTimer || state.dirty) { flushSave(); e.preventDefault(); e.returnValue = ''; }
    });
  }

  function start() {
    P.init($('#panelBody'), $('#panelTabs'));
    bind();
    showEditor(false);
    updateDocName();
    renderRecent();
    if (location.protocol === 'file:') U.toast('파일로 직접 열면 예제·웹 주소 열기가 막힐 수 있습니다. GitHub Pages 에 올려 쓰세요.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
