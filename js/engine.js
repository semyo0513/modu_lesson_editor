/* ==========================================================================
   모두의 교안 편집기 · engine.js — 교안 HTML 준비·복원(핵심)
   ① prepare : 원본 HTML → 편집 화면용 HTML
               · 교안의 스크립트·on이벤트 속성을 '잠금'(실행되지 않게) — 원래 값은 data-ce-* 에 보관
               · 편집 화면 전용 CSP(script-src 'none'), 기준 주소(base), 편집기 스타일 주입
   ② restore : 편집 화면 DOM → 원본 형식(잠금 해제, 편집기 흔적 제거)
   ③ 내보내기·미리보기·색상 변수·속성 편집 도구
   스크립트를 잠그는 이유: 편집 화면에서 교안 JS 가 돌면 페이저·진행률 등이 DOM 에 생성되고,
   그 상태로 저장하면 다음에 열 때 두 번 생성됩니다. 잠그면 '저장되는 것 = 원본 + 내가 고친 것'.
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const E = (CE.engine = {});

  const P = 'data-ce-attr-';                 // 잠가 둔 원래 속성 접두사
  const DISABLED_TYPE = 'text/x-ce-disabled'; // 실행되지 않는 스크립트 type
  const KEEP_HTTP_EQUIV = /^(content-type|x-ua-compatible|content-language)$/i;
  const SANDBOX_CROSS = 'allow-scripts allow-same-origin allow-presentation allow-popups';
  const TRANSIENT = ['data-ce-sel', 'data-ce-hover', 'data-ce-editing', 'data-ce-orig-ce', 'data-ce-oldidx',
    'data-gramm', 'data-gramm_editor', 'data-enable-grammarly', 'data-ms-editor'];

  /* 편집 화면(iframe) 안에만 들어가는 스타일 — 저장 파일에는 남지 않습니다 */
  E.EDITOR_CSS = [
    '[data-ce-hover]{outline:1.5px dashed rgba(63,138,99,.9)!important;outline-offset:2px!important}',
    '[data-ce-sel]{outline:2.5px solid #2f8a5b!important;outline-offset:2px!important}',
    '[data-ce-editing]{outline:2.5px solid #c9a86a!important;outline-offset:3px!important;cursor:text!important;-webkit-user-select:text!important;user-select:text!important}',
    '[data-ce-editing] *{cursor:text!important;-webkit-user-select:text!important;user-select:text!important}',
    '[data-ce-editing]:empty::before{content:"글자를 입력하세요";opacity:.45}',
    'html.__ce-expand .__ce-sec{display:block!important;opacity:1!important;visibility:visible!important;transform:none!important;animation:none!important}',
    'html.__ce-expand [data-aos],html.__ce-expand .reveal,html.__ce-expand .fade-in,html.__ce-expand .fade-up{opacity:1!important;transform:none!important;visibility:visible!important}',
    '@media (hover:none){body,body *{cursor:pointer}[data-ce-editing],[data-ce-editing] *{cursor:text!important}}'
  ].join('\n');

  /* ---------- 작은 도구 ---------- */
  E.textOf = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');

  function lock(el, name) {
    const v = el.getAttribute(name);
    if (v === null) return;
    el.setAttribute(P + name, v);
    el.removeAttribute(name);
  }
  function addedList(el) {
    return (el.getAttribute('data-ce-added') || '').split(/\s+/).filter(Boolean);
  }
  function markAdded(el, name) {
    const s = new Set(addedList(el));
    s.add(name);
    el.setAttribute('data-ce-added', Array.from(s).join(' '));
  }
  function unmarkAdded(el, name) {
    const s = addedList(el).filter((x) => x !== name);
    if (s.length) el.setAttribute('data-ce-added', s.join(' '));
    else el.removeAttribute('data-ce-added');
  }
  function isCrossOriginHttp(url, base) {
    try {
      const u = new URL(url, base || location.href);
      return /^https?:$/.test(u.protocol) && u.origin !== location.origin;
    } catch (e) { return false; }
  }
  function ensureSandbox(el) {
    if (el.hasAttribute('sandbox') && !addedList(el).includes('sandbox')) lock(el, 'sandbox');
    el.setAttribute('sandbox', SANDBOX_CROSS);
    markAdded(el, 'sandbox');
  }

  E.doctypeString = (dt) => {
    if (!dt) return '';
    let s = '<!DOCTYPE ' + dt.name;
    if (dt.publicId) s += ' PUBLIC "' + dt.publicId + '"';
    if (dt.systemId) s += (dt.publicId ? '' : ' SYSTEM') + ' "' + dt.systemId + '"';
    return s + '>';
  };

  /* ---------- ① 잠금 ---------- */
  /**
   * root(요소 또는 DocumentFragment) 아래 모든 요소에서 실행 요소를 잠급니다.
   * - <script> : type 을 실행 불가 값으로 바꾸고 원래 type 은 data-ce-type 에 보관
   * - on* 속성 : data-ce-attr-on* 으로 이름만 바꿔 보관
   * - meta refresh / CSP, iframe srcdoc, 같은 출처 iframe, object, embed : 잠금
   * - 다른 출처 iframe(유튜브 등) : 보여 주되 sandbox 로 격리
   */
  E.neutralize = function (root, base) {
    const list = root.nodeType === 1 ? [root].concat(Array.from(root.querySelectorAll('*'))) : Array.from(root.querySelectorAll('*'));
    for (const el of list) {
      if (el.closest && el.closest('noscript')) continue; // noscript 안은 편집 화면에서 글자로 취급되므로 건드리지 않음
      for (const a of Array.from(el.attributes)) {
        if (/^on/i.test(a.name)) lock(el, a.name);
      }
      const tag = el.localName;
      if (tag === 'script') {
        if (!el.hasAttribute('data-ce-type')) el.setAttribute('data-ce-type', el.hasAttribute('type') ? el.getAttribute('type') : '__none__');
        el.setAttribute('type', DISABLED_TYPE);
      } else if (tag === 'meta') {
        const he = el.getAttribute('http-equiv');
        if (he && !KEEP_HTTP_EQUIV.test(he)) lock(el, 'http-equiv');
      } else if (tag === 'iframe' || tag === 'frame') {
        lock(el, 'srcdoc');
        const src = el.getAttribute('src');
        if (src && isCrossOriginHttp(src, base)) ensureSandbox(el);
        else if (src) lock(el, 'src');
      } else if (tag === 'object') {
        lock(el, 'data');
      } else if (tag === 'embed') {
        lock(el, 'src');
      }
    }
  };

  /* ---------- 섹션 찾기 ---------- */
  /** .section → section → [data-section] 순으로 찾아 2개 이상이면 '섹션'으로 봅니다(가장 바깥 것만) */
  E.detectSections = function (doc) {
    if (!doc || !doc.body) return [];
    const pick = (sel) => {
      const l = Array.from(doc.body.querySelectorAll(sel));
      return l.filter((x) => !l.some((o) => o !== x && o.contains(x)));
    };
    for (const sel of ['.section', 'section', '[data-section]']) {
      const l = pick(sel);
      if (l.length >= 2) return l;
    }
    return [];
  };

  /**
   * 원본 HTML → 편집 화면용 srcdoc
   * @returns {{srcdoc:string, doctype:string, title:string}}
   */
  E.prepare = function (html, opts) {
    opts = opts || {};
    const doc = new DOMParser().parseFromString(html, 'text/html'); // DOMParser 문서는 스크립트를 실행하지 않음
    const doctype = E.doctypeString(doc.doctype);
    const title = doc.title || '';
    E.neutralize(doc.documentElement, opts.baseHref);

    // 접힌 <details> 는 편집 화면에서만 펼침(저장할 때 되돌림)
    doc.querySelectorAll('details:not([open])').forEach((d) => { d.setAttribute('open', ''); markAdded(d, 'open'); });
    // 섹션 표시(숨은 섹션 펼치기용)
    E.detectSections(doc).forEach((s) => s.classList.add('__ce-sec'));
    if (opts.expand !== false) doc.documentElement.classList.add('__ce-expand');

    const head = doc.head;
    const style = doc.createElement('style');
    style.id = '__ce-style';
    style.setAttribute('data-ce-injected', '');
    style.textContent = E.EDITOR_CSS;
    head.appendChild(style);
    if (opts.baseHref && !doc.querySelector('base[href]')) {
      const b = doc.createElement('base');
      b.setAttribute('href', opts.baseHref);
      b.setAttribute('data-ce-injected', '');
      head.insertBefore(b, head.firstChild);
    }
    // 이중 안전장치: 편집 화면 문서 안의 모든 스크립트 실행 차단
    const csp = doc.createElement('meta');
    csp.setAttribute('http-equiv', 'Content-Security-Policy');
    csp.setAttribute('content', "script-src 'none'; object-src 'none'");
    csp.setAttribute('data-ce-injected', '');
    head.insertBefore(csp, head.firstChild);

    return { srcdoc: (doctype ? doctype + '\n' : '') + doc.documentElement.outerHTML, doctype, title };
  };

  /* ---------- ② 복원 ---------- */
  /** root(요소) 와 그 아래를 원본 형식으로 되돌립니다. 반드시 '복제본'에 사용하세요. */
  E.restore = function (root) {
    root.querySelectorAll('[data-ce-injected]').forEach((n) => n.remove());
    const list = [root].concat(Array.from(root.querySelectorAll('*')));
    for (const el of list) {
      // 1) 편집기가 붙인 속성 제거 → 2) 잠근 속성 되돌리기 (순서 중요: sandbox)
      const added = addedList(el);
      if (added.length) { added.forEach((n) => el.removeAttribute(n)); el.removeAttribute('data-ce-added'); }
      for (const a of Array.from(el.attributes)) {
        if (a.name.startsWith(P)) {
          el.setAttribute(a.name.slice(P.length), a.value);
          el.removeAttribute(a.name);
        }
      }
      if (el.localName === 'script' && el.hasAttribute('data-ce-type')) {
        const t = el.getAttribute('data-ce-type');
        if (t === '__none__') el.removeAttribute('type');
        else el.setAttribute('type', t);
        el.removeAttribute('data-ce-type');
      }
      if (el.hasAttribute('data-ce-editing')) {
        const o = el.getAttribute('data-ce-orig-ce');
        if (o === null) el.removeAttribute('contenteditable');
        else el.setAttribute('contenteditable', o);
      }
      TRANSIENT.forEach((n) => el.removeAttribute(n));
      if (el.classList && el.classList.length) {
        let touched = false;
        Array.from(el.classList).forEach((c) => { if (c.startsWith('__ce-')) { el.classList.remove(c); touched = true; } });
        if (touched && !el.classList.length) el.removeAttribute('class');
      }
    }
    if (root.localName === 'html' && root.hasAttribute('data-ce-orig-theme')) {
      const ot = root.getAttribute('data-ce-orig-theme');
      if (ot === '__none__') root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', ot);
      root.removeAttribute('data-ce-orig-theme');
    }
    return root;
  };

  /** 저장 파일은 항상 UTF-8 로 쓰므로 문자 집합 표기도 맞춥니다(없으면 추가) */
  function normalizeCharset(root) {
    const head = root.querySelector('head');
    if (!head) return;
    const m = head.querySelector('meta[charset]');
    const ct = Array.from(head.querySelectorAll('meta[http-equiv]')).find((x) => /^content-type$/i.test(x.getAttribute('http-equiv')));
    if (m && !/^utf-?8$/i.test(m.getAttribute('charset'))) m.setAttribute('charset', 'utf-8');
    if (ct && !/charset\s*=\s*utf-?8/i.test(ct.getAttribute('content') || '')) ct.setAttribute('content', 'text/html; charset=utf-8');
    if (!m && !ct) {
      const nm = root.ownerDocument.createElement('meta');
      nm.setAttribute('charset', 'utf-8');
      head.insertBefore(nm, head.firstChild);
    }
  }

  /** 편집 화면 문서 → 저장용 HTML 문자열 */
  /**
   * 복원은 '실행 능력이 없는 빈 문서'(createHTMLDocument)로 옮긴 복제본에서 합니다.
   * 편집 화면 문서에는 CSP 가 있어 onclick 같은 속성을 되돌리면 경고가 나기 때문이며,
   * 빈 문서는 화면(브라우징 컨텍스트)이 없어 어떤 스크립트도 실행되지 않습니다.
   */
  const INERT = document.implementation.createHTMLDocument('');
  const inertClone = (node) => INERT.importNode(node, true);

  E.exportHTML = function (doc, doctype) {
    const root = inertClone(doc.documentElement);
    E.restore(root);
    normalizeCharset(root);
    return (doctype ? doctype + '\n' : '') + root.outerHTML; // 끝 줄바꿈을 덧붙이지 않음(저장할수록 body 끝 공백이 늘어나는 것 방지)
  };

  /** 요소 하나의 '깨끗한' HTML (HTML 편집 창용) */
  E.cleanOuterHTML = function (el) {
    const c = inertClone(el);
    E.restore(c);
    return c.outerHTML;
  };

  /** 사용자가 넣는 HTML 조각 → 잠근 상태의 DocumentFragment (편집 화면에서 실행 금지) */
  E.parseFragment = function (doc, html, base) {
    const t = doc.createElement('template');
    t.innerHTML = html; // template 내용은 실행·로드되지 않음
    E.neutralize(t.content, base);
    return t.content;
  };

  /* ---------- ③ 미리보기 ---------- */
  // 샌드박스(다른 출처) 안에서는 localStorage 가 막혀 교안 JS 가 멈출 수 있어 메모리 대체물을 넣습니다.
  const PREVIEW_SHIM =
    "(function(){function mem(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}" +
    "['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('__ce')}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}});" +
    "['pushState','replaceState'].forEach(function(k){var o=history[k];if(o)history[k]=function(){try{return o.apply(history,arguments)}catch(e){}}});})();";

  function hasRelativeResources(doc) {
    const isRel = (v) => v && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(v.trim());
    return Array.from(doc.querySelectorAll('img[src],source[src],video[src],audio[src],link[href],script[src],iframe[src]')).some((n) =>
      isRel(n.getAttribute(n.hasAttribute('src') ? 'src' : 'href'))
    );
  }

  E.buildPreview = function (html, base) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const s = doc.createElement('script');
    s.textContent = PREVIEW_SHIM;
    doc.head.insertBefore(s, doc.head.firstChild);
    // 상대 경로 그림·스타일이 있을 때만 기준 주소를 넣습니다(#섹션 링크가 바깥으로 나가는 것 방지)
    if (base && !doc.querySelector('base[href]') && hasRelativeResources(doc)) {
      const b = doc.createElement('base');
      b.setAttribute('href', base);
      doc.head.insertBefore(b, doc.head.firstChild);
    }
    const dt = E.doctypeString(doc.doctype);
    return (dt ? dt + '\n' : '') + doc.documentElement.outerHTML;
  };

  /* ---------- 속성 편집 ---------- */
  const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href', 'cite', 'background']);

  /** 사용자에게 보여 줄 속성 목록(잠근 속성은 원래 이름으로, 편집기 속성은 숨김) */
  E.getUserAttrs = function (el) {
    const added = addedList(el);
    const out = [];
    for (const a of Array.from(el.attributes)) {
      if (a.name.startsWith(P)) out.push({ name: a.name.slice(P.length), value: a.value, locked: true });
      else if (a.name.startsWith('data-ce-') || added.includes(a.name)) continue;
      else if (a.name === 'contenteditable' && el.hasAttribute('data-ce-editing')) continue;
      else if (a.name === 'class') {
        const v = Array.from(el.classList).filter((c) => !c.startsWith('__ce-')).join(' ');
        if (v) out.push({ name: 'class', value: v, locked: false });
      } else out.push({ name: a.name, value: a.value, locked: false });
    }
    if (el.hasAttribute('data-ce-orig-ce')) out.push({ name: 'contenteditable', value: el.getAttribute('data-ce-orig-ce'), locked: false });
    return out;
  };

  /** 속성 쓰기(검증 + 필요하면 잠금). 돌려주는 값: 'ok' | 'locked' */
  E.setUserAttr = function (el, name, value, base) {
    name = String(name || '').trim();
    if (!/^[A-Za-z_:][-A-Za-z0-9_:.]*$/.test(name)) throw new Error('속성 이름은 영문·숫자·-·_ 만 쓸 수 있습니다.');
    const lower = name.toLowerCase();
    if (lower.startsWith('data-ce-')) throw new Error('편집기가 쓰는 이름이라 쓸 수 없습니다.');
    value = String(value == null ? '' : value);
    if (URL_ATTRS.has(lower) && value) {
      const ok = lower === 'src' || lower === 'poster' ? U.isSafeMediaSrc(value) : U.isSafeLink(value);
      if (!ok) throw new Error('javascript:·data: 같은 주소는 넣을 수 없습니다.');
    }
    const tag = el.localName;
    const isFrame = tag === 'iframe' || tag === 'frame';
    if (lower === 'class') {
      const keep = Array.from(el.classList).filter((c) => c.startsWith('__ce-'));
      el.setAttribute('class', [value.trim()].concat(keep).filter(Boolean).join(' '));
      return 'ok';
    }
    if (lower === 'contenteditable' && el.hasAttribute('data-ce-editing')) { el.setAttribute('data-ce-orig-ce', value); return 'ok'; }
    if (/^on/i.test(lower) || lower === 'srcdoc' || (tag === 'meta' && lower === 'http-equiv') || (isFrame && lower === 'sandbox') ||
        (tag === 'object' && lower === 'data') || (tag === 'embed' && lower === 'src')) {
      el.removeAttribute(P + lower);
      if (!(isFrame && lower === 'sandbox')) el.removeAttribute(lower);
      el.setAttribute(P + lower, value);
      return 'locked';
    }
    if (isFrame && lower === 'src') {
      el.removeAttribute(P + 'src');
      if (isCrossOriginHttp(value, base)) { el.setAttribute('src', value); ensureSandbox(el); return 'ok'; }
      el.removeAttribute('src');
      el.setAttribute(P + 'src', value);
      return 'locked';
    }
    el.removeAttribute(P + lower);
    unmarkAdded(el, lower); // 예: 편집기가 펼친 details 의 open 을 직접 지정하면 그대로 저장
    el.setAttribute(name, value);
    return 'ok';
  };

  E.removeUserAttr = function (el, name) {
    const lower = String(name).toLowerCase();
    el.removeAttribute(P + lower);
    if (lower === 'contenteditable' && el.hasAttribute('data-ce-editing')) { el.removeAttribute('data-ce-orig-ce'); return; }
    if (lower === 'sandbox' && (el.localName === 'iframe' || el.localName === 'frame')) return; // 편집 화면 격리는 유지
    if (lower === 'class') {
      const keep = Array.from(el.classList).filter((c) => c.startsWith('__ce-'));
      if (keep.length) el.setAttribute('class', keep.join(' '));
      else el.removeAttribute('class');
      return;
    }
    unmarkAdded(el, lower);
    el.removeAttribute(name);
  };

  /* ---------- CSS 색상 변수(--이름: 색) ---------- */
  const COLOR_RE = /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\([^()]*\)|hsla?\([^()]*\)|oklch\([^()]*\)|oklab\([^()]*\)|transparent)$/i;
  E.isColor = (v) => COLOR_RE.test(String(v || '').trim());

  /** 스타일 글에서 '가장 안쪽 규칙'마다 색 변수를 찾습니다. no 는 규칙 순번(값을 바꿔도 변하지 않음) */
  function scanStyle(text) {
    const blocks = [];
    const re = /([^{}]*)\{([^{}]*)\}/g;
    let m;
    let no = 0;
    while ((m = re.exec(text))) {
      const bodyStart = m.index + m[1].length + 1;
      const vars = [];
      const vre = /(--[A-Za-z0-9_-]+)(\s*:\s*)([^;]+?)\s*(?=;|$)/g;
      let v;
      while ((v = vre.exec(m[2]))) {
        const raw = v[3];
        if (!COLOR_RE.test(raw.trim())) continue;
        const start = bodyStart + v.index + v[1].length + v[2].length;
        vars.push({ name: v[1], value: raw.trim(), start, end: start + raw.length });
      }
      if (vars.length) {
        let sel = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ');
        const before = text.slice(0, m.index);
        const lb = before.lastIndexOf('{');
        const rb = before.lastIndexOf('}');
        if (lb > rb) {
          const from = Math.max(before.lastIndexOf('}', lb), before.lastIndexOf(';', lb)) + 1;
          const prelude = before.slice(from, lb).replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ');
          if (prelude.startsWith('@')) sel = prelude + ' › ' + sel;
        }
        blocks.push({ no, selector: sel || '(전체)', vars });
      }
      no++;
    }
    return blocks;
  }

  E.scanColorVars = function (doc) {
    const out = [];
    Array.from(doc.querySelectorAll('style')).forEach((st, si) => {
      if (st.hasAttribute('data-ce-injected')) return;
      scanStyle(st.textContent).forEach((b) => out.push({ styleIndex: si, blockNo: b.no, selector: b.selector, vars: b.vars }));
    });
    return out;
  };

  /** ref = { styleIndex, blockNo, name } 의 값을 value 로 바꿉니다 */
  E.updateColorVar = function (doc, ref, value) {
    value = String(value || '').trim();
    if (!COLOR_RE.test(value)) return false;
    const st = doc.querySelectorAll('style')[ref.styleIndex];
    if (!st || st.hasAttribute('data-ce-injected')) return false;
    const text = st.textContent;
    const b = scanStyle(text).find((x) => x.no === ref.blockNo);
    const v = b && b.vars.find((x) => x.name === ref.name);
    if (!v) return false;
    st.textContent = text.slice(0, v.start) + value + text.slice(v.end);
    return true;
  };
})();
