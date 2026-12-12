/* ==========================================================================
   모두의 교안 편집기 · canvas.js — 편집 화면(iframe) 다루기
   - 교안을 iframe(srcdoc)에 띄우고, 누른 곳을 '선택' → 글자면 바로 '편집' 상태로 만듭니다.
     (터치 화면: 한 번 누르면 선택, 한 번 더 누르면 편집 — 키보드가 불쑥 뜨지 않게)
   - 교안 스크립트는 engine.js 가 잠가 두므로 편집 화면에서는 실행되지 않습니다.
   - 모든 변경은 commit() → 'change' 이벤트로 알려 되돌리기 기록·임시저장으로 이어집니다.
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const E = CE.engine;
  const C = (CE.canvas = {});

  // 글자 편집 대상이 아닌 요소(그림·입력칸 등)
  const MEDIA = new Set(['img', 'svg', 'video', 'audio', 'iframe', 'canvas', 'object', 'embed', 'picture', 'input', 'select', 'textarea', 'progress', 'meter', 'hr', 'br', 'math']);
  // 선택할 수 없는 요소
  const SKIP = new Set(['html', 'head', 'script', 'style', 'meta', 'link', 'title', 'base', 'template', 'noscript']);
  // 비어 있어도 글자를 쓸 수 있는 요소
  const EMPTY_TEXT_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'td', 'th', 'dt', 'dd', 'blockquote', 'figcaption', 'caption', 'summary', 'pre', 'label', 'a', 'button']);
  const FORMAT_TAGS = /^(p|h[1-6]|blockquote|div|pre)$/;
  const XHTML = 'http://www.w3.org/1999/xhtml';

  let frame = null;
  let doc = null;
  let win = null;
  let selected = null;
  let editing = null;
  let editStart = '';
  let savedRange = null;
  let hovered = null;
  let lastPointer = 'mouse';
  let typingTimer = null;
  const handlers = {};

  C.on = (name, fn) => { (handlers[name] = handlers[name] || []).push(fn); };
  function emit(name, data) {
    (handlers[name] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } });
  }

  C.getDoc = () => doc;
  C.getWin = () => win;
  C.isReady = () => !!doc;
  C.getSelected = () => (selected && doc && doc.contains(selected) ? selected : null);
  C.getEditingHost = () => editing;
  const baseHref = () => (CE.state && CE.state.baseHref) || '';

  const closestEl = (node, sel) => {
    const e = node && (node.nodeType === 1 ? node : node.parentElement);
    return e ? e.closest(sel) : null;
  };

  /* ---------- 불러오기 ---------- */
  C.mount = function (iframe, srcdoc) {
    frame = iframe;
    const prev = frame.contentDocument;
    doc = win = null;
    selected = editing = hovered = savedRange = null;
    clearTimeout(typingTimer);
    return new Promise((resolve) => {
      let done = false;
      let poll = null;
      const finish = () => {
        if (done) return;
        const d = frame.contentDocument;
        if (!d || d === prev || d.URL !== 'about:srcdoc' || !d.body) return; // 이전 문서는 무시
        done = true;
        clearInterval(poll);
        doc = d;
        win = frame.contentWindow;
        bind();
        resolve(doc);
      };
      frame.addEventListener('load', function onLoad() { finish(); if (!done) frame.addEventListener('load', onLoad, { once: true }); }, { once: true });
      frame.srcdoc = srcdoc;
      // 외부 글꼴·이미지 로딩이 길어도 문서 구조가 준비되면 바로 편집 시작
      poll = setInterval(() => {
        const d = frame.contentDocument;
        if (d && d !== prev && d.readyState !== 'loading') finish();
      }, 250);
    });
  };

  function bind() {
    doc.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType || 'mouse'; }, true);
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('auxclick', (e) => { if (closestEl(e.target, 'a')) e.preventDefault(); }, true);
    doc.addEventListener('submit', (e) => e.preventDefault(), true);
    doc.addEventListener('mouseover', onOver, true);
    doc.addEventListener('mouseout', (e) => { if (!e.relatedTarget) clearHover(); }, true);
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('input', onInput, true);
    doc.addEventListener('paste', onPaste, true);
    doc.addEventListener('selectionchange', onSelectionChange);
    doc.addEventListener('dragstart', (e) => { if (!editing || !editing.contains(e.target)) e.preventDefault(); }, true);
    doc.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); }, true);
    doc.addEventListener('drop', onDrop, true);
  }
  const hasFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');

  /* ---------- 누른 곳 → 선택 대상 ---------- */
  /** 굵게·링크 같은 '글자 안쪽' 요소를 누르면 그 글을 담은 블록을 고릅니다 */
  function resolveTarget(node) {
    let t = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!t || !doc) return null;
    const svg = t.closest('svg');
    if (svg) t = svg;
    while (t && t !== doc.body && t.parentElement && t.parentElement !== doc.documentElement) {
      if (MEDIA.has(t.localName)) break;
      const d = win.getComputedStyle(t).display;
      if (d === 'inline' || d === 'contents') { t = t.parentElement; continue; }
      break;
    }
    if (!t || SKIP.has(t.localName) || t === doc.documentElement) return null;
    return t;
  }
  C.resolveTarget = resolveTarget;

  function hasDirectText(el) {
    for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    return false;
  }
  function hasBlockDescendant(el) {
    for (const d of el.querySelectorAll('*')) {
      if (d.localName === 'br') continue;
      const disp = win.getComputedStyle(d).display;
      if (disp === 'none' || disp === 'contents' || disp.startsWith('inline')) continue;
      return true;
    }
    return false;
  }
  /** 이 요소를 통째로 글자 편집해도 되는가 */
  C.isEditableHost = function (el) {
    if (!el || !doc || el === doc.body || el === doc.documentElement) return false;
    if (el.namespaceURI !== XHTML) return false;
    const tag = el.localName;
    if (MEDIA.has(tag) || SKIP.has(tag)) return false;
    if (hasDirectText(el)) return true;
    if (hasBlockDescendant(el)) return false;
    if (el.textContent.trim()) return true;
    return EMPTY_TEXT_TAGS.has(tag);
  };

  /* ---------- 마우스·키보드 ---------- */
  function onClick(e) {
    const t = e.target;
    if (editing && editing.contains(t)) {
      if (closestEl(t, 'a,button,label,summary')) e.preventDefault(); // 링크 이동·버튼 동작 막기
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const target = resolveTarget(t);
    if (!target) return;
    const firstTouch = lastPointer === 'touch' && target !== selected;
    C.select(target, { edit: !firstTouch, point: { x: e.clientX, y: e.clientY } });
  }

  function onOver(e) {
    const t = resolveTarget(e.target);
    if (t === hovered) return;
    clearHover();
    if (t && t !== selected && t !== editing && t !== doc.body) {
      hovered = t;
      hovered.setAttribute('data-ce-hover', '');
    }
  }
  function clearHover() {
    if (hovered) hovered.removeAttribute('data-ce-hover');
    hovered = null;
  }

  const isFormField = (n) => !!n && n.nodeType === 1 && (/^(input|textarea|select)$/.test(n.localName) || (n.isContentEditable && !n.hasAttribute('data-ce-editing') && !closestEl(n, '[data-ce-editing]')));

  function onKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중에는 건드리지 않음
    if (mod && !e.altKey) {
      const lk = k.toLowerCase();
      if (lk === 'z') { e.preventDefault(); emit('shortcut', e.shiftKey ? 'redo' : 'undo'); return; }
      if (lk === 'y') { e.preventDefault(); emit('shortcut', 'redo'); return; }
      if (lk === 's') { e.preventDefault(); emit('shortcut', 'save'); return; }
      if (lk === 'd' && !editing && C.getSelected()) { e.preventDefault(); C.duplicate(); return; }
    }
    if (editing) {
      if (k === 'Escape') { e.preventDefault(); C.endEditing(); emit('select', selected); return; }
      if (k === 'Enter') {
        e.preventDefault();
        if (mod) { C.endEditing(); emit('select', selected); return; }
        if (editing.localName === 'li' && !e.shiftKey) newListItem();
        else insertLineBreak();
      }
      return;
    }
    const sel = C.getSelected();
    if (!sel || isFormField(e.target)) return;
    if (k === 'Escape') { C.select(null); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); C.remove(); return; }
    if (e.altKey && k === 'ArrowUp') { e.preventDefault(); C.move(-1); return; }
    if (e.altKey && k === 'ArrowDown') { e.preventDefault(); C.move(1); return; }
    if (k === 'Enter' && C.isEditableHost(sel)) { e.preventDefault(); C.select(sel, { edit: true }); }
  }

  function onInput() {
    if (!editing) return;
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { typingTimer = null; if (editing) C.commit('글 고침'); }, 900);
  }

  function onSelectionChange() {
    if (!editing) return;
    const s = win.getSelection();
    if (s.rangeCount && editing.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange();
  }

  async function onPaste(e) {
    const cd = e.clipboardData;
    if (!cd) return;
    const img = Array.from(cd.files || []).find((f) => /^image\//.test(f.type));
    const text = cd.getData('text/plain');
    if (!editing && !img) return;
    e.preventDefault();
    if (img && !text) {
      try {
        const url = await U.imageToDataURL(img);
        const ref = editing || C.getSelected();
        C.endEditing();
        C.insertImage(url, '', '', ref);
      } catch (err) { U.toast(err.message, 'error'); }
      return;
    }
    if (editing && text) insertPlainText(text); // 다른 곳의 서식은 버리고 글자만 붙여넣기
  }

  async function onDrop(e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []);
    const img = files.find((f) => /^image\//.test(f.type));
    if (!img) { if (files[0]) emit('dropfile', files[0]); return; }
    try {
      const url = await U.imageToDataURL(img);
      const ref = resolveTarget(doc.elementFromPoint(e.clientX, e.clientY)) || C.getSelected();
      C.insertImage(url, img.name.replace(/\.[^.]+$/, ''), '', ref);
    } catch (err) { U.toast(err.message, 'error'); }
  }

  /* ---------- 선택 ---------- */
  C.select = function (el, opts) {
    opts = opts || {};
    if (!doc) return;
    if (el && (!doc.contains(el) || SKIP.has(el.localName) || el === doc.documentElement)) el = null;
    if (editing && editing !== el) C.endEditing();
    if (selected && selected !== el) selected.removeAttribute('data-ce-sel');
    clearHover();
    selected = el;
    if (el) {
      el.setAttribute('data-ce-sel', '');
      if (opts.edit && el !== editing && C.isEditableHost(el)) startEditing(el, opts);
      if (opts.scroll) C.scrollTo(el);
    }
    emit('select', el);
  };

  C.scrollTo = function (el, block) {
    try { el.scrollIntoView({ block: block || 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); }
  };

  function caretFromPoint(x, y) {
    if (doc.caretRangeFromPoint) return doc.caretRangeFromPoint(x, y);
    if (doc.caretPositionFromPoint) {
      const p = doc.caretPositionFromPoint(x, y);
      if (!p) return null;
      const r = doc.createRange();
      r.setStart(p.offsetNode, p.offset);
      r.collapse(true);
      return r;
    }
    return null;
  }

  function startEditing(el, opts) {
    if (el.hasAttribute('contenteditable')) el.setAttribute('data-ce-orig-ce', el.getAttribute('contenteditable'));
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('data-ce-editing', '');
    editing = el;
    editStart = el.innerHTML;
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    let range = null;
    if (opts.selectAll) { range = doc.createRange(); range.selectNodeContents(el); }
    else if (opts.point) range = caretFromPoint(opts.point.x, opts.point.y);
    if (!range || !el.contains(range.startContainer)) {
      range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(!!opts.atStart);
    }
    const s = win.getSelection();
    s.removeAllRanges();
    s.addRange(range);
    savedRange = range.cloneRange();
    emit('editing', el);
  }

  /** 글자 편집 끝내기(바뀐 게 있으면 기록) */
  C.endEditing = function () {
    const el = editing;
    if (!el) return;
    clearTimeout(typingTimer);
    typingTimer = null;
    editing = null;
    savedRange = null;
    if (el.innerHTML === '<br>') el.innerHTML = '';
    const orig = el.getAttribute('data-ce-orig-ce');
    if (orig === null) el.removeAttribute('contenteditable');
    else el.setAttribute('contenteditable', orig);
    el.removeAttribute('data-ce-orig-ce');
    el.removeAttribute('data-ce-editing');
    try { win.getSelection().removeAllRanges(); } catch (e) { /* 무시 */ }
    if (el.innerHTML !== editStart) C.commit('글 고침');
    emit('editing', null);
  };

  function restoreRange() {
    if (!editing) return false;
    try { editing.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
    if (savedRange && editing.contains(savedRange.startContainer)) {
      const s = win.getSelection();
      s.removeAllRanges();
      s.addRange(savedRange);
    }
    return true;
  }

  /* ---------- 기록 ---------- */
  C.commit = (label) => emit('change', label || '편집');

  /** 되돌리기용 스냅숏: 선택·편집 표시를 뺀 문서 전체 */
  C.snapshot = function () {
    const clone = doc.documentElement.cloneNode(true);
    C.clearTransient(clone);
    return clone.innerHTML;
  };
  C.restoreSnapshot = function (html) {
    clearTimeout(typingTimer);
    editing = selected = hovered = savedRange = null;
    doc.documentElement.innerHTML = html;
    emit('select', null);
  };

  /** 선택·편집 표시 지우기(복제본·스냅숏용) */
  C.clearTransient = function (node) {
    const list = [node].concat(Array.from(node.querySelectorAll('[data-ce-sel],[data-ce-hover],[data-ce-editing],[data-ce-oldidx]')));
    list.forEach((n) => {
      if (n.nodeType !== 1) return;
      n.removeAttribute('data-ce-sel');
      n.removeAttribute('data-ce-hover');
      n.removeAttribute('data-ce-oldidx');
      if (n.hasAttribute('data-ce-editing')) {
        const o = n.getAttribute('data-ce-orig-ce');
        if (o === null) n.removeAttribute('contenteditable');
        else n.setAttribute('contenteditable', o);
        n.removeAttribute('data-ce-orig-ce');
        n.removeAttribute('data-ce-editing');
      }
    });
    return node;
  };

  /** 복제한 덩어리 안의 id 가 겹치지 않게 바꾸고, 안쪽 참조(for·aria·#링크)도 함께 바꿉니다 */
  C.uniquifyIds = function (root, skip) {
    const used = new Set(Array.from(doc.querySelectorAll('[id]'), (n) => n.id));
    const map = new Map();
    [root].concat(Array.from(root.querySelectorAll('[id]'))).forEach((n) => {
      if (!n.id || (skip && skip(n.id))) return;
      const base = n.id.replace(/-\d+$/, '');
      let i = 2;
      let nid;
      do { nid = base + '-' + i++; } while (used.has(nid));
      used.add(nid);
      map.set(n.id, nid);
      n.id = nid;
    });
    if (!map.size) return;
    [root].concat(Array.from(root.querySelectorAll('*'))).forEach((n) => {
      ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'href'].forEach((a) => {
        const v = n.getAttribute(a);
        if (!v) return;
        const nv = a === 'href'
          ? (v[0] === '#' && map.has(v.slice(1)) ? '#' + map.get(v.slice(1)) : v)
          : v.split(/\s+/).map((x) => map.get(x) || x).join(' ');
        if (nv !== v) n.setAttribute(a, nv);
      });
    });
  };

  /* ---------- 글자 서식 ---------- */
  C.exec = function (cmd, value) {
    if (!editing) { U.toast('먼저 고칠 글자를 눌러 편집 상태로 만드세요.'); return false; }
    restoreRange();
    const css = cmd === 'foreColor' || cmd === 'hiliteColor';
    if (css) doc.execCommand('styleWithCSS', false, true);
    const ok = doc.execCommand(cmd, false, value);
    if (css) doc.execCommand('styleWithCSS', false, false);
    C.commit('서식');
    return ok;
  };

  /** 선택한 글자 크기 배율 바꾸기(1.2 = 20% 크게) */
  C.scaleText = function (factor) {
    if (!editing) { U.toast('먼저 고칠 글자를 눌러 편집 상태로 만드세요.'); return; }
    restoreRange();
    const s = win.getSelection();
    if (!s.rangeCount || s.getRangeAt(0).collapsed) { U.toast('크기를 바꿀 글자를 드래그해서 고르세요.'); return; }
    const r = s.getRangeAt(0);
    const span = doc.createElement('span');
    span.style.fontSize = factor + 'em';
    span.appendChild(r.extractContents());
    r.insertNode(span);
    const nr = doc.createRange();
    nr.selectNodeContents(span);
    s.removeAllRanges();
    s.addRange(nr);
    C.commit('글자 크기');
  };

  function insertLineBreak() {
    try {
      if (doc.queryCommandSupported && doc.queryCommandSupported('insertLineBreak') && doc.execCommand('insertLineBreak')) return;
    } catch (e) { /* 아래 수동 처리 */ }
    const s = win.getSelection();
    if (!s.rangeCount) return;
    const r = s.getRangeAt(0);
    r.deleteContents();
    const br = doc.createElement('br');
    r.insertNode(br);
    if (!br.nextSibling) br.parentNode.appendChild(doc.createElement('br')); // 줄 끝이면 빈 줄이 보이도록
    r.setStartAfter(br);
    r.collapse(true);
    s.removeAllRanges();
    s.addRange(r);
  }

  function insertPlainText(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    lines.forEach((line, i) => {
      if (i) insertLineBreak();
      if (line) doc.execCommand('insertText', false, line);
    });
  }

  /** 목록 항목에서 Enter → 커서 뒤 글을 새 항목으로 */
  function newListItem() {
    const li = editing;
    const nli = doc.createElement('li');
    const s = win.getSelection();
    if (s.rangeCount) {
      const r = s.getRangeAt(0);
      r.deleteContents();
      const tail = doc.createRange();
      tail.setStart(r.endContainer, r.endOffset);
      tail.setEnd(li, li.childNodes.length);
      nli.appendChild(tail.extractContents());
    }
    li.after(nli);
    C.endEditing();
    C.select(nli, { edit: true, atStart: true });
  }

  /* ---------- 링크 ---------- */
  C.currentLink = function () {
    if (!editing) {
      const t = C.getSelected();
      return t && t.localName === 'a' ? t : null;
    }
    const s = win.getSelection();
    const node = s.rangeCount ? s.getRangeAt(0).startContainer : savedRange && savedRange.startContainer;
    const a = closestEl(node, 'a');
    return a && (editing.contains(a) || a === editing) ? a : null;
  };

  C.setLinkTarget = function (a, newTab) {
    if (newTab) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    } else {
      a.removeAttribute('target');
      const rel = (a.getAttribute('rel') || '').replace(/\b(noopener|noreferrer)\b/g, '').trim();
      if (rel) a.setAttribute('rel', rel);
      else a.removeAttribute('rel');
    }
  };

  C.setLink = function (url, newTab) {
    if (!U.isSafeLink(url)) { U.toast('쓸 수 없는 주소입니다.', 'error'); return; }
    if (editing) restoreRange();
    const a = C.currentLink();
    if (a) {
      a.setAttribute('href', url);
      C.setLinkTarget(a, newTab);
      C.commit('링크');
      return;
    }
    if (!editing) { U.toast('링크를 걸 글자를 먼저 누르세요.'); return; }
    const s = win.getSelection();
    if (!s.rangeCount || s.getRangeAt(0).collapsed) {
      const na = doc.createElement('a');
      na.setAttribute('href', url);
      na.textContent = url;
      C.setLinkTarget(na, newTab);
      if (s.rangeCount) s.getRangeAt(0).insertNode(na);
      else editing.appendChild(na);
    } else {
      const marker = 'ce-link-' + Date.now();
      doc.execCommand('createLink', false, marker);
      editing.querySelectorAll('a[href="' + marker + '"]').forEach((x) => {
        x.setAttribute('href', url);
        C.setLinkTarget(x, newTab);
      });
    }
    C.commit('링크');
  };

  function unwrap(el) {
    const p = el.parentNode;
    while (el.firstChild) p.insertBefore(el.firstChild, el);
    el.remove();
    return p;
  }
  C.unlink = function () {
    if (editing) restoreRange();
    const a = C.currentLink();
    if (!a) { U.toast('링크가 걸린 글자를 먼저 누르세요.'); return; }
    if (a === editing) C.endEditing();
    const parent = unwrap(a);
    C.commit('링크 해제');
    if (!editing && parent.nodeType === 1) C.select(resolveTarget(parent));
  };

  /* ---------- 블록 다루기 ---------- */
  const isProtected = (el) => !el || !doc || el === doc.body || el === doc.documentElement || el === doc.head || !doc.body.contains(el);
  function sibling(el, dir) {
    let s = dir < 0 ? el.previousElementSibling : el.nextElementSibling;
    while (s && SKIP.has(s.localName)) s = dir < 0 ? s.previousElementSibling : s.nextElementSibling;
    return s;
  }

  C.selectParent = function () {
    const t = C.getSelected();
    if (!t || t === doc.body) return;
    const p = t.parentElement;
    if (p && p !== doc.documentElement) C.select(p, {});
  };

  C.move = function (dir) {
    const el = C.getSelected();
    if (isProtected(el)) return;
    if (CE.structure.handles(el)) return CE.structure.move(el, dir);
    C.endEditing();
    const s = sibling(el, dir);
    if (!s) { U.toast(dir < 0 ? '이미 맨 위입니다.' : '이미 맨 아래입니다.'); return; }
    if (dir < 0) s.before(el);
    else s.after(el);
    C.scrollTo(el, 'nearest');
    C.commit('블록 이동');
    emit('select', el);
  };

  C.duplicate = function () {
    const el = C.getSelected();
    if (isProtected(el)) return;
    if (CE.structure.handles(el)) return CE.structure.duplicate(el);
    C.endEditing();
    const clone = C.clearTransient(el.cloneNode(true));
    C.uniquifyIds(clone);
    el.after(clone);
    C.commit('블록 복제');
    C.select(clone, { scroll: true });
  };

  function nextSelectable(el) {
    return sibling(el, 1) || sibling(el, -1) || (el.parentElement !== doc.documentElement ? el.parentElement : null);
  }
  C.remove = function () {
    const el = C.getSelected();
    if (isProtected(el)) return;
    if (CE.structure.handles(el)) return CE.structure.remove(el);
    C.endEditing();
    const next = nextSelectable(el);
    el.remove();
    selected = null;
    C.commit('블록 삭제');
    C.select(next);
  };

  C.changeTag = function (tag) {
    const el = C.getSelected();
    if (isProtected(el) || !FORMAT_TAGS.test(tag)) return;
    if (!FORMAT_TAGS.test(el.localName)) { U.toast('문단·제목·인용·상자만 형식을 바꿀 수 있습니다.'); return; }
    if (el.localName === tag) return;
    C.endEditing();
    const n = doc.createElement(tag);
    for (const a of Array.from(el.attributes)) n.setAttribute(a.name, a.value);
    while (el.firstChild) n.appendChild(el.firstChild);
    C.clearTransient(n);
    el.replaceWith(n);
    selected = null;
    C.commit('형식 바꿈');
    C.select(n, { edit: true });
  };

  C.setAlign = function (value) {
    const el = C.getSelected();
    if (isProtected(el)) return;
    el.style.textAlign = el.style.textAlign === value ? '' : value;
    if (!el.getAttribute('style')) el.removeAttribute('style');
    C.commit('정렬');
  };

  /** 아무것도 선택하지 않았을 때 넣을 곳: 화면 가운데의 섹션 → main → body */
  function defaultRef() {
    const secs = E.detectSections(doc);
    const mid = win.innerHeight / 2;
    const hit = secs.find((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid && r.height > 0; });
    return hit || doc.querySelector('main,[role=main],#content') || doc.body;
  }
  const isInsertContainer = (el) => el === doc.body || el.classList.contains('__ce-sec') || /^(main|article|section)$/.test(el.localName);

  /** 노드들을 선택한 블록 '아래'(섹션·본문을 골랐다면 그 '안쪽 끝')에 넣습니다 */
  C.insertNodes = function (nodes, opts) {
    opts = opts || {};
    if (!doc || !nodes.length) return null;
    C.endEditing();
    let ref = opts.ref && doc.contains(opts.ref) ? opts.ref : C.getSelected();
    if (!ref || ref === doc.documentElement || ref === doc.head) ref = defaultRef();
    const frag = doc.createDocumentFragment();
    nodes.forEach((n) => frag.appendChild(n));
    if (isInsertContainer(ref)) ref.appendChild(frag);
    else ref.after(frag);
    const first = nodes.find((n) => n.nodeType === 1);
    C.commit(opts.label || '블록 추가');
    if (first) C.select(first, { edit: opts.edit !== false && C.isEditableHost(first), selectAll: true, scroll: true });
    return first;
  };

  C.insertHTML = function (html, opts) {
    const frag = E.parseFragment(doc, html, baseHref());
    const nodes = Array.from(frag.childNodes).filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim()));
    if (!nodes.length) { U.toast('넣을 내용이 없습니다.', 'error'); return null; }
    return C.insertNodes(nodes, opts);
  };

  /** 선택 요소를 새 HTML 로 통째로 바꾸기 */
  C.replaceSelectedHTML = function (html) {
    const el = C.getSelected();
    if (isProtected(el)) return false;
    const frag = E.parseFragment(doc, html, baseHref());
    const nodes = Array.from(frag.childNodes).filter((n) => n.nodeType === 1);
    if (!nodes.length) return false;
    C.endEditing();
    el.replaceWith(frag);
    selected = null;
    C.commit('HTML 수정');
    C.select(nodes[0], { scroll: true });
    return true;
  };

  /* ---------- 이미지 ---------- */
  C.buildFigure = function (src, alt, caption) {
    const f = doc.createElement('figure');
    f.setAttribute('style', 'margin:16px 0;text-align:center');
    const img = doc.createElement('img');
    img.setAttribute('src', src);
    img.setAttribute('alt', alt || '');
    img.setAttribute('loading', 'lazy');
    img.setAttribute('style', 'max-width:100%;height:auto;border-radius:12px');
    f.appendChild(img);
    if (caption) {
      const fc = doc.createElement('figcaption');
      fc.textContent = caption;
      fc.setAttribute('style', 'font-size:.9em;opacity:.8;margin-top:6px');
      f.appendChild(fc);
    }
    return f;
  };
  C.insertImage = function (src, alt, caption, ref) {
    if (!U.isSafeMediaSrc(src)) { U.toast('쓸 수 없는 이미지 주소입니다.', 'error'); return null; }
    return C.insertNodes([C.buildFigure(src, alt, caption)], { ref, edit: false, label: '이미지 추가' });
  };
  C.replaceImage = function (src, alt) {
    const img = C.getSelected();
    if (!img || img.localName !== 'img') return;
    if (!U.isSafeMediaSrc(src)) { U.toast('쓸 수 없는 이미지 주소입니다.', 'error'); return; }
    img.setAttribute('src', src);
    img.removeAttribute('srcset');
    if (alt !== undefined) img.setAttribute('alt', alt);
    const pic = img.parentElement && img.parentElement.localName === 'picture' ? img.parentElement : null;
    if (pic) pic.querySelectorAll('source').forEach((s) => s.remove());
    C.commit('이미지 바꿈');
    emit('select', img);
  };

  /* ---------- 표 ---------- */
  C.tableOp = function (op) {
    const t = C.getSelected();
    const cell = t && t.closest('td,th');
    if (!cell) { U.toast('표의 칸을 먼저 누르세요.'); return; }
    C.endEditing();
    const row = cell.parentElement;
    const table = cell.closest('table');
    const idx = Array.from(row.children).indexOf(cell);
    const pick = (r) => (r ? r.children[Math.min(idx, r.children.length - 1)] : null);
    if (op === 'rowAdd') {
      const nr = C.clearTransient(row.cloneNode(true));
      Array.from(nr.children).forEach((c) => { c.textContent = ''; c.removeAttribute('id'); });
      row.after(nr);
      C.commit('행 추가');
      C.select(pick(nr), { edit: true });
    } else if (op === 'rowDel') {
      if (table.rows.length <= 1) { U.toast('마지막 줄입니다. 표 전체를 지우려면 표를 골라 삭제하세요.'); return; }
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      selected = null;
      C.commit('행 삭제');
      C.select(pick(next) || table);
    } else if (op === 'colAdd') {
      Array.from(table.rows).forEach((r) => {
        const c = r.cells[idx];
        if (c) c.after(doc.createElement(c.localName));
      });
      C.commit('열 추가');
      C.select(row.cells[idx + 1] || cell, { edit: true });
    } else if (op === 'colDel') {
      if (row.cells.length <= 1) { U.toast('마지막 칸입니다. 표 전체를 지우려면 표를 골라 삭제하세요.'); return; }
      Array.from(table.rows).forEach((r) => { const c = r.cells[idx]; if (c) c.remove(); });
      selected = null;
      C.commit('열 삭제');
      C.select(pick(row));
    }
  };

  /* ---------- 찾기·바꾸기 ---------- */
  function textNodes() {
    const out = [];
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest('script,style,noscript,template,textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    let n;
    while ((n = w.nextNode())) out.push(n);
    return out;
  }
  C.findAll = function (q, caseSensitive) {
    if (!doc || !q) return [];
    const res = [];
    const qq = caseSensitive ? q : q.toLowerCase();
    textNodes().forEach((n) => {
      const v = caseSensitive ? n.nodeValue : n.nodeValue.toLowerCase();
      let i = v.indexOf(qq);
      while (i >= 0) { res.push({ node: n, index: i, length: q.length }); i = v.indexOf(qq, i + qq.length); }
    });
    return res;
  };
  C.showMatch = function (m) {
    if (!m || !doc.contains(m.node)) return;
    C.select(resolveTarget(m.node.parentElement));
    const r = doc.createRange();
    r.setStart(m.node, m.index);
    r.setEnd(m.node, Math.min(m.node.length, m.index + m.length));
    const s = win.getSelection();
    s.removeAllRanges();
    s.addRange(r);
    C.scrollTo(m.node.parentElement);
  };
  C.replaceAll = function (q, rep, caseSensitive) {
    if (!q) return 0;
    C.endEditing();
    const re = new RegExp(U.escapeRegExp(q), caseSensitive ? 'g' : 'gi');
    let count = 0;
    textNodes().forEach((n) => {
      const nv = n.nodeValue.replace(re, () => { count++; return rep; });
      if (nv !== n.nodeValue) n.nodeValue = nv;
    });
    if (count) C.commit('모두 바꾸기');
    return count;
  };

  /* ---------- 보기 설정(저장 파일에는 영향 없음) ---------- */
  C.setExpand = (on) => { if (doc) doc.documentElement.classList.toggle('__ce-expand', !!on); };
  C.isExpand = () => !!doc && doc.documentElement.classList.contains('__ce-expand');
  C.hasThemeAttr = () => !!doc && (doc.documentElement.hasAttribute('data-theme') || doc.documentElement.hasAttribute('data-ce-orig-theme'));
  C.getViewTheme = () => {
    const h = doc.documentElement;
    if (!h.hasAttribute('data-ce-orig-theme')) return 'original';
    return h.getAttribute('data-theme') === h.getAttribute('data-ce-orig-theme') ? 'original' : h.getAttribute('data-theme');
  };
  C.setViewTheme = function (v) {
    const h = doc.documentElement;
    if (!h.hasAttribute('data-ce-orig-theme')) h.setAttribute('data-ce-orig-theme', h.hasAttribute('data-theme') ? h.getAttribute('data-theme') : '__none__');
    const orig = h.getAttribute('data-ce-orig-theme');
    if (!v || v === 'original') {
      if (orig === '__none__') h.removeAttribute('data-theme');
      else h.setAttribute('data-theme', orig);
    } else h.setAttribute('data-theme', v);
  };
})();
