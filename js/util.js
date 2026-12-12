/* ==========================================================================
   모두의 교안 편집기 · util.js — 공통 도구
   - 전역 이름은 CE 하나만 씁니다(모듈끼리 이름 충돌 방지).
   - 편집기 화면에 글자를 넣을 때는 textContent만 씁니다(innerHTML 미사용 → XSS 차단).
   ========================================================================== */
(function () {
  'use strict';
  const CE = (window.CE = window.CE || {});
  const U = (CE.util = {});

  /* ---------- DOM ---------- */
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /**
   * 안전한 요소 생성기
   * U.el('button', { class: 'btn', text: '저장', onclick: fn }, [자식...])
   * - text 는 textContent 로 들어가므로 HTML 이 해석되지 않습니다.
   */
  U.el = function (tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k === 'value') node.value = v;
        else if (k === 'checked') node.checked = !!v;
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of [].concat(children == null ? [] : children)) {
      if (c == null || c === false) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  };

  /** index.html 의 SVG 스프라이트(#i-이름) 아이콘 */
  const SVGNS = 'http://www.w3.org/2000/svg';
  U.icon = function (name, cls) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVGNS, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  };

  /* ---------- 알림(토스트) ---------- */
  U.toast = function (msg, type, action) {
    let box = document.getElementById('toasts');
    if (!box) {
      box = U.el('div', { id: 'toasts', class: 'toasts', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(box);
    }
    const item = U.el('div', { class: 'toast toast-' + (type || 'info') }, [U.el('span', { text: msg })]);
    if (action && action.href && U.isHttpUrl(action.href)) {
      item.appendChild(U.el('a', { href: action.href, target: '_blank', rel: 'noopener noreferrer', text: action.label }));
    }
    // 모달(top layer)이 열려 있으면 그 안에 띄워야 보입니다.
    const openDlg = Array.from(document.querySelectorAll('dialog[open]')).pop();
    (openDlg || box).appendChild(openDlg ? U.el('div', { class: 'toasts toasts-in-dialog' }, [item]) : item);
    const holder = openDlg ? item.parentElement : null;
    requestAnimationFrame(() => item.classList.add('show'));
    const ms = action ? 8000 : type === 'error' ? 5500 : 3200;
    setTimeout(() => {
      item.classList.remove('show');
      setTimeout(() => (holder || item).remove(), 300);
    }, ms);
  };

  /* ---------- 대화상자(모달) ---------- */
  /**
   * U.modal({ title, build(ctx) → Node, actions:[{label, value, primary, danger, onClick(ctx)}], size, cancelValue })
   * - onClick 이 false 를 돌려주면 창을 닫지 않습니다(입력 검증 실패 등).
   * - onClick 이 예외를 던지면 알림을 띄우고 창은 그대로 둡니다.
   */
  U.modal = function (opts) {
    return new Promise((resolve) => {
      const cancelValue = opts.cancelValue === undefined ? null : opts.cancelValue;
      let result = cancelValue;
      const dlg = U.el('dialog', { class: 'modal' + (opts.size ? ' modal-' + opts.size : ''), 'aria-label': opts.title });
      const ctx = {
        dialog: dlg,
        close(v) { result = v === undefined ? cancelValue : v; if (dlg.open) dlg.close(); }
      };
      const head = U.el('header', { class: 'modal-head' }, [
        U.el('h2', { text: opts.title }),
        U.el('button', { type: 'button', class: 'icon-btn', 'aria-label': '닫기', title: '닫기', onclick: () => ctx.close(cancelValue) }, [U.icon('x')])
      ]);
      const body = U.el('div', { class: 'modal-body' });
      const content = typeof opts.build === 'function' ? opts.build(ctx) : opts.body;
      if (content) body.appendChild(content);
      dlg.append(head, body);

      const actions = opts.actions === undefined ? [{ label: '닫기' }] : opts.actions;
      if (actions.length) {
        const foot = U.el('footer', { class: 'modal-foot' });
        actions.forEach((a) => {
          const btn = U.el('button', {
            type: 'button',
            class: 'btn' + (a.primary ? ' btn-primary' : '') + (a.danger ? ' btn-danger' : ''),
            text: a.label
          });
          btn.addEventListener('click', async () => {
            if (!a.onClick) return ctx.close(a.value === undefined ? null : a.value);
            btn.disabled = true;
            try {
              const r = await a.onClick(ctx);
              if (r !== false && dlg.open) ctx.close(r === undefined ? (a.value === undefined ? null : a.value) : r);
            } catch (err) {
              console.error(err);
              U.toast(err.message || String(err), 'error');
            } finally {
              btn.disabled = false;
            }
          });
          foot.appendChild(btn);
        });
        dlg.appendChild(foot);
      }
      dlg.addEventListener('cancel', () => { result = cancelValue; }); // Esc
      dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
      document.body.appendChild(dlg);
      dlg.showModal();
      if (opts.onOpen) opts.onOpen(ctx);
      if (opts.autofocus !== false) {
        const first = body.querySelector('input:not([type=hidden]):not([type=checkbox]):not([readonly]),textarea,select');
        if (first) setTimeout(() => first.focus(), 40);
      }
    });
  };

  /** 확인 창 → true / false */
  U.confirm = (message, o = {}) =>
    U.modal({
      title: o.title || '확인',
      cancelValue: false,
      autofocus: false,
      build: () => U.el('p', { class: 'pre-line', text: message }),
      actions: [
        { label: o.cancelLabel || '취소', value: false },
        { label: o.okLabel || '확인', value: true, primary: !o.danger, danger: !!o.danger }
      ]
    });

  /** 한 줄 입력 창 → 문자열 / null */
  U.prompt = (o) => {
    const input = U.el('input', { type: o.type || 'text', class: 'input', value: o.value || '', placeholder: o.placeholder || '', autocomplete: 'off' });
    return U.modal({
      title: o.title,
      build: (ctx) => {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            const b = ctx.dialog.querySelector('.btn-primary');
            if (b) b.click();
          }
        });
        return U.el('div', {}, [U.field(o.label, input, o.hint)]);
      },
      actions: [
        { label: '취소', value: null },
        {
          label: o.okLabel || '확인',
          primary: true,
          onClick: () => {
            const v = input.value.trim();
            const err = o.validate ? o.validate(v) : '';
            if (err) { U.toast(err, 'error'); return false; }
            return v;
          }
        }
      ]
    });
  };

  /** 라벨 + 입력칸 묶음 */
  U.field = (label, control, hint) =>
    U.el('label', { class: 'field' }, [
      U.el('span', { class: 'field-label', text: label }),
      control,
      hint ? U.el('span', { class: 'field-hint', text: hint }) : null
    ]);

  /** 버튼을 잠시 '작업 중' 상태로 바꾸고 fn 실행 */
  U.withBusy = async (btn, busyText, fn) => {
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyText;
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
  };

  /* ---------- 입력 검증 ---------- */
  U.isHttpUrl = (s) => {
    try {
      const u = new URL(String(s).trim());
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (e) { return false; }
  };
  const BAD_SCHEME = /^(javascript|vbscript|data|file):/i;
  /** 링크 주소: 상대 경로·#섹션·mailto·tel·http(s) 허용, 스크립트성 주소 차단 */
  U.isSafeLink = (s) => {
    const v = String(s || '').trim().replace(/[\u0000- ]/g, '');
    return !!v && !BAD_SCHEME.test(v);
  };
  /** 이미지 주소: 위 규칙 + 이미지 data URL 허용 */
  U.isSafeMediaSrc = (s) => {
    const v = String(s || '').trim();
    if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml|avif|bmp)[;,]/i.test(v)) return true;
    return U.isSafeLink(v);
  };
  U.escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** 파일 이름에 쓸 수 없는 기호를 걸러 냅니다 */
  U.cleanName = (s) =>
    String(s || '')
      .replace(/\.(html?)$/i, '')
      .replace(/[\\/:*?"<>|#%&{}$!'@`=+;^~[\]]/g, ' ')
      .replace(/[\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || '교안';
  U.fileNameFor = (name) => U.cleanName(name) + '.html';

  /* ---------- 시간 · 크기 ---------- */
  U.debounce = (fn, ms) => {
    let t = null;
    let last = [];
    const d = (...args) => { last = args; clearTimeout(t); t = setTimeout(() => { t = null; fn(...last); }, ms); };
    d.cancel = () => { clearTimeout(t); t = null; };
    return d;
  };
  U.fmtBytes = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB');
  U.fmtTime = (t) => {
    const d = new Date(t);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  U.fmtDate = (t) => {
    const d = new Date(t);
    return d.toDateString() === new Date().toDateString() ? '오늘 ' + U.fmtTime(t) : `${d.getMonth() + 1}월 ${d.getDate()}일 ${U.fmtTime(t)}`;
  };
  U.byteLen = (s) => new Blob([s]).size;
  U.uid = () =>
    window.isSecureContext && crypto.randomUUID
      ? crypto.randomUUID()
      : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  /* ---------- 인코딩 ---------- */
  /** UTF-8 문자열 → base64 (큰 문서도 스택이 넘치지 않게 나눠서 변환) */
  U.utf8ToB64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    return btoa(bin);
  };
  U.b64ToUtf8 = (b64) => {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  };

  /* ---------- 파일 ---------- */
  /** 텍스트 파일 읽기: UTF-8 우선, 깨지면 EUC-KR(옛 한글 문서)로 다시 읽기 */
  U.readText = async (file) => {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('euc-kr').decode(buf); }
  };
  U.readDataURL = (file) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('파일을 읽지 못했습니다.'));
      r.readAsDataURL(file);
    });
  const loadImg = (src) =>
    new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('이미지를 열 수 없습니다.'));
      i.src = src;
    });

  /**
   * 이미지 파일 → data URL
   * 사진은 긴 변 maxSide(px)로 줄여 교안 용량을 아낍니다. GIF(움짤)·SVG 는 그대로 둡니다.
   */
  U.imageToDataURL = async (file, maxSide = 1600) => {
    if (!file || !/^image\/(png|jpeg|gif|webp|svg\+xml|avif|bmp)$/.test(file.type)) {
      throw new Error('PNG·JPG·GIF·WEBP·SVG 이미지만 넣을 수 있습니다.');
    }
    if (file.size > 15 * 1024 * 1024) throw new Error('이미지는 15MB 이하만 넣을 수 있습니다.');
    const raw = await U.readDataURL(file);
    if (/gif|svg/.test(file.type)) return raw;
    const img = await loadImg(raw);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale === 1 && file.size < 300 * 1024) return raw;
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * scale);
    cv.height = Math.round(img.naturalHeight * scale);
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0, cv.width, cv.height);
    // 투명 부분이 없는 PNG(화면 캡처 등)는 JPEG 로 바꾸면 훨씬 가볍습니다
    let keepPng = false;
    if (file.type === 'image/png') {
      const data = g.getImageData(0, 0, cv.width, cv.height).data;
      const step = Math.max(4, Math.floor(data.length / 4 / 40000) * 4); // 최대 약 4만 점만 검사
      for (let i = 3; i < data.length; i += step) if (data[i] < 250) { keepPng = true; break; }
    }
    let out;
    if (keepPng) out = cv.toDataURL('image/png');
    else {
      const flat = document.createElement('canvas'); // JPEG 는 투명이 검게 되므로 흰 바탕에 다시 그림
      flat.width = cv.width;
      flat.height = cv.height;
      const fg = flat.getContext('2d');
      fg.fillStyle = '#ffffff';
      fg.fillRect(0, 0, flat.width, flat.height);
      fg.drawImage(cv, 0, 0);
      out = flat.toDataURL('image/jpeg', 0.85);
    }
    return out.length < raw.length ? out : raw;
  };

  U.download = (filename, text) => {
    const blob = new Blob([text], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = U.el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  /* ---------- 브라우저 저장소(예외에 안전) ---------- */
  const area = (name) => (name === 'session' ? window.sessionStorage : window.localStorage);
  U.store = {
    get(a, k) { try { return area(a).getItem(k); } catch (e) { return null; } },
    set(a, k, v) { try { area(a).setItem(k, v); return true; } catch (e) { return false; } },
    remove(a, k) { try { area(a).removeItem(k); } catch (e) { /* 무시 */ } },
    getJSON(a, k) { try { return JSON.parse(area(a).getItem(k) || 'null'); } catch (e) { return null; } },
    setJSON(a, k, v) { return U.store.set(a, k, JSON.stringify(v)); }
  };

  /** 색 문자열(rgb/#hex) → #rrggbb, 투명·해석 불가는 null */
  U.toHex = (c) => {
    const s = String(c || '').trim();
    let m = s.match(/^#([0-9a-f]{3})$/i);
    if (m) return '#' + m[1].split('').map((x) => x + x).join('').toLowerCase();
    m = s.match(/^#([0-9a-f]{6})$/i);
    if (m) return '#' + m[1].toLowerCase();
    m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
    if (m) {
      if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
      return '#' + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, '0')).join('');
    }
    return null;
  };
})();
