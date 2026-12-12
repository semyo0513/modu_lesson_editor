/* ==========================================================================
   모두의 교안 편집기 · panels.js — 오른쪽 패널(휴대폰: 아래에서 올라오는 시트)
   탭: 구조(섹션·목차·보기) / 속성(링크·이미지·스타일·속성) / 색상(CSS 색 변수) / 찾기 / 문서
   - 화면 글자는 모두 textContent 로 넣습니다(교안 내용이 편집기 화면에서 실행되지 않게).
   - 입력칸에 글을 쓰는 동안에는 다시 그리지 않고, 칸을 벗어나면 그립니다.
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const E = CE.engine;
  const P = (CE.panels = {});
  const el = U.el;
  const C = () => CE.canvas;

  let body = null;
  let tab = 'structure';
  let pending = false;
  const find = { q: '', rep: '', cs: false, matches: [], cur: -1, status: '' }; // 다시 그려도 유지

  /* ---------- 이름표 ---------- */
  const LABELS = {
    p: '문단', h1: '제목 1', h2: '제목 2', h3: '제목 3', h4: '제목 4', h5: '제목 5', h6: '제목 6',
    ul: '글머리 목록', ol: '번호 목록', li: '목록 항목', dl: '정의 목록', dt: '용어', dd: '설명',
    a: '링크', img: '이미지', figure: '그림', figcaption: '그림 설명', picture: '그림',
    table: '표', thead: '표 머리', tbody: '표 본문', tr: '표 행', td: '표 칸', th: '표 머리칸', caption: '표 제목',
    blockquote: '인용', section: '구역', header: '머리 영역', footer: '바닥 영역', nav: '메뉴', aside: '옆 영역',
    main: '본문', article: '글', div: '상자', span: '글 조각', button: '버튼', details: '접기 상자', summary: '접기 제목',
    iframe: '삽입 화면', video: '동영상', audio: '소리', svg: '그림(SVG)', hr: '구분선', pre: '코드 상자', code: '코드',
    strong: '굵게', b: '굵게', em: '기울임', i: '기울임', label: '라벨', input: '입력칸', form: '양식', body: '문서 전체'
  };
  const CLASS_LABELS = [['__ce-sec', '섹션'], ['banner', '배너'], ['stage-card', 'STAGE 카드'], ['stage-grid', 'STAGE 카드 묶음'],
    ['goal-grid', '학습 목표 묶음'], ['goal', '학습 목표'], ['nav-item', '메뉴 항목'], ['sidebar', '사이드바'], ['brand', '브랜드'], ['page-footer', '페이지 바닥']];
  P.tagLabel = function (n) {
    if (!n) return '';
    for (const [c, l] of CLASS_LABELS) if (n.classList && n.classList.contains(c)) return l;
    return LABELS[n.localName] || n.localName;
  };

  /* ---------- 공통 ---------- */
  const box = (title, children, cls) => el('section', { class: 'pbox' + (cls ? ' ' + cls : '') }, [title ? el('h3', { class: 'pbox-title', text: title }) : null].concat(children));
  const btn = (text, onclick, o) => {
    o = o || {};
    return el('button', { type: 'button', class: 'btn btn-sm' + (o.primary ? ' btn-primary' : '') + (o.danger ? ' btn-danger' : ''), title: o.title || null, 'aria-label': o.aria || null, onclick }, [o.icon ? U.icon(o.icon) : null, text ? el('span', { text }) : null]);
  };
  const ibtn = (icon, title, onclick, danger) => el('button', { type: 'button', class: 'icon-btn sm' + (danger ? ' danger' : ''), title, 'aria-label': title, onclick }, [U.icon(icon)]);
  const hint = (t) => el('p', { class: 'muted small', text: t });

  P.init = function (bodyEl, tabsEl) {
    body = bodyEl;
    tabsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) P.setTab(b.dataset.tab);
    });
    tabsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tabs = U.$$('[data-tab]', tabsEl);
      const i = tabs.findIndex((t) => t.dataset.tab === tab);
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      P.setTab(n.dataset.tab);
      n.focus();
    });
    body.addEventListener('focusout', () => setTimeout(() => { if (pending && !typing()) P.render(true); }, 0));
  };

  P.setTab = function (name) {
    tab = name;
    U.$$('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    P.render(true);
  };
  P.getTab = () => tab;

  const typing = () => {
    const a = document.activeElement;
    return !!(body && a && body.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'color');
  };

  /** 다시 그리기. force 가 아니면 입력 중일 때 미룹니다 */
  P.render = function (force) {
    if (!body) return;
    if (!force && P.skipNext) { P.skipNext = false; return; } // 색 고르는 중에는 다시 그리지 않음
    if (!force && typing()) { pending = true; return; }
    pending = false;
    const scroll = body.scrollTop;
    body.textContent = '';
    if (!C().isReady()) { body.appendChild(hint('교안을 열면 여기에 도구가 나타납니다.')); return; }
    try {
      const map = { structure: renderStructure, props: renderProps, colors: renderColors, find: renderFind, doc: renderDoc };
      (map[tab] || renderStructure)();
    } catch (e) {
      console.error(e);
      body.appendChild(hint('패널을 그리는 중 문제가 생겼습니다: ' + e.message));
    }
    body.scrollTop = scroll;
  };
  P.refresh = U.debounce(() => P.render(false), 120);

  /* ---------- 구조 ---------- */
  function renderStructure() {
    const app = CE.app;
    const view = app.getView();
    const widths = [['fit', '맞춤'], ['1280', 'PC'], ['820', '태블릿'], ['390', '휴대폰']];
    const wrow = el('div', { class: 'seg', role: 'group', 'aria-label': '편집 화면 너비' },
      widths.map(([k, l]) => el('button', { type: 'button', class: 'seg-btn' + (view.width === k ? ' active' : ''), 'aria-pressed': view.width === k ? 'true' : 'false', text: l, onclick: () => { app.setCanvasWidth(k); P.render(true); } })));
    const exp = el('input', { type: 'checkbox', checked: C().isExpand(), onchange: (e) => { app.setExpand(e.target.checked); } });
    const viewChildren = [wrow, el('label', { class: 'check' }, [exp, el('span', { text: '숨은 섹션도 모두 펼쳐 보기' })])];
    if (C().hasThemeAttr()) {
      const cur = C().getViewTheme();
      viewChildren.push(el('div', { class: 'seg', role: 'group', 'aria-label': '교안 테마 미리 보기' },
        [['original', '원래대로'], ['light', '라이트'], ['dark', '다크']].map(([k, l]) =>
          el('button', { type: 'button', class: 'seg-btn' + (cur === k ? ' active' : ''), text: l, onclick: () => { C().setViewTheme(k); P.render(true); } }))));
      viewChildren.push(hint('테마 미리 보기는 저장 파일에 영향을 주지 않습니다.'));
    }
    body.appendChild(box('보기', viewChildren));

    const secs = CE.structure.list();
    if (secs.length) {
      const sel = C().getSelected();
      const rows = secs.map((s, i) =>
        el('div', { class: 'sec-row' + (sel && (sel === s.el || s.el.contains(sel)) ? ' active' : '') }, [
          el('button', { type: 'button', class: 'sec-title', title: '이 섹션으로 이동', onclick: () => C().select(s.el, { scroll: true }) }, [
            el('span', { class: 'sec-no', text: String(i + 1).padStart(2, '0') }),
            el('span', { class: 'sec-text' }, [el('strong', { text: s.title }), s.label ? el('span', { class: 'muted small', text: s.label }) : null])
          ]),
          el('div', { class: 'sec-tools' }, [
            ibtn('arrow-up', '위로', () => CE.structure.move(s.el, -1)),
            ibtn('arrow-down', '아래로', () => CE.structure.move(s.el, 1)),
            ibtn('copy', '복제', () => CE.structure.duplicate(s.el)),
            ibtn('trash', '삭제', () => CE.structure.remove(s.el), true)
          ])
        ])
      );
      body.appendChild(box('섹션 ' + secs.length + '개', [
        CE.structure.isPaired() ? hint('사이드바 메뉴·STAGE 카드·번호가 함께 정리됩니다.') : null,
        el('div', { class: 'sec-list' }, rows),
        el('div', { class: 'row' }, [btn('섹션 끝에 블록 추가', () => CE.app.run('addBlock'), { icon: 'plus' })])
      ]));
    }

    const d = C().getDoc();
    const heads = Array.from(d.body.querySelectorAll('h1,h2,h3')).filter((h) => !h.closest('nav,aside,.sidebar,template') && E.textOf(h)).slice(0, 200);
    if (heads.length) {
      body.appendChild(box('제목 목차', [el('div', { class: 'toc' }, heads.map((h) =>
        el('button', { type: 'button', class: 'toc-item lv-' + h.localName, onclick: () => C().select(h, { scroll: true }) }, [el('span', { class: 'toc-tag', text: h.localName.toUpperCase() }), el('span', { text: E.textOf(h) })])))]));
    }
    if (!secs.length && !heads.length) body.appendChild(hint('섹션이나 제목이 없는 문서입니다. 편집 화면에서 바로 고쳐 보세요.'));
  }

  /* ---------- 속성 ---------- */
  const BAD_CSS = /expression\s*\(|javascript:|vbscript:|-moz-binding|behavior\s*:|@import/i;

  function renderProps() {
    const t = C().getSelected();
    if (!t) { body.appendChild(hint('편집 화면에서 고칠 곳을 누르면 여기에 속성이 나타납니다.')); return; }
    const d = C().getDoc();
    const desc = (t.id ? '#' + t.id + ' ' : '') + Array.from(t.classList).filter((c) => !c.startsWith('__ce-')).map((c) => '.' + c).join('');
    body.appendChild(el('div', { class: 'sel-head' }, [el('strong', { text: P.tagLabel(t) }), el('code', { class: 'muted small', text: '<' + t.localName + '> ' + desc })]));

    // 링크
    const a = t.localName === 'a' ? t : C().currentLink();
    if (a) {
      const href = el('input', { type: 'text', class: 'input', value: a.getAttribute('href') || '' });
      const nt = el('input', { type: 'checkbox', checked: a.getAttribute('target') === '_blank' });
      body.appendChild(box('링크', [
        U.field('주소', href),
        el('label', { class: 'check' }, [nt, el('span', { text: '새 탭에서 열기' })]),
        el('div', { class: 'row' }, [
          btn('적용', () => {
            const v = href.value.trim();
            if (!U.isSafeLink(v)) { U.toast('쓸 수 없는 주소입니다.', 'error'); return; }
            a.setAttribute('href', v);
            C().setLinkTarget(a, nt.checked);
            C().commit('링크');
            U.toast('링크를 고쳤습니다.', 'success');
          }, { primary: true }),
          btn('링크 해제', () => C().unlink(), { icon: 'unlink' })
        ])
      ]));
    }

    // 이미지
    if (t.localName === 'img') {
      const src = t.getAttribute('src') || '';
      const alt = el('input', { type: 'text', class: 'input', value: t.getAttribute('alt') || '' });
      const w = el('input', { type: 'text', class: 'input', value: t.style.width || '', placeholder: '예: 60%  또는 320px' });
      body.appendChild(box('이미지', [
        el('img', { class: 'img-preview', src: U.isSafeMediaSrc(src) ? src : '', alt: '' }),
        hint(/^data:/.test(src) ? '파일 안에 들어 있는 이미지 · ' + U.fmtBytes(Math.round((src.length * 3) / 4)) : src),
        U.field('대체 글(alt)', alt),
        U.field('너비', w),
        el('div', { class: 'row' }, [
          btn('적용', () => {
            t.setAttribute('alt', alt.value.trim());
            const wv = w.value.trim();
            if (wv && !/^\d+(\.\d+)?(px|%|em|rem|vw)?$/.test(wv)) { U.toast('너비는 60% 또는 320px 처럼 쓰세요.', 'error'); return; }
            t.style.width = wv ? (/^\d+(\.\d+)?$/.test(wv) ? wv + 'px' : wv) : '';
            if (!t.getAttribute('style')) t.removeAttribute('style');
            C().commit('이미지 속성');
          }, { primary: true }),
          btn('이미지 바꾸기', () => CE.app.run('replaceImage'), { icon: 'image' })
        ])
      ]));
    }

    // 삽입 화면(유튜브 등)
    if (t.localName === 'iframe') {
      const cur = t.getAttribute('src') || t.getAttribute('data-ce-attr-src') || '';
      body.appendChild(box('삽입 화면', [hint(cur || '주소 없음'), btn('유튜브 주소 바꾸기', async () => {
        const html = await CE.dialogs.youtube();
        if (!html) return;
        const m = /src="([^"]+)"/.exec(html);
        if (m) { E.setUserAttr(t, 'src', m[1].replace(/&amp;/g, '&'), CE.state.baseHref); C().commit('영상 바꿈'); P.render(true); }
      }, { icon: 'play' })]));
    }

    // 빠른 스타일
    if (t !== d.body) {
      const cs = C().getWin().getComputedStyle(t);
      const color = el('input', { type: 'color', value: U.toHex(t.style.color) || U.toHex(cs.color) || '#222222', title: '글자색' });
      const bg = el('input', { type: 'color', value: U.toHex(t.style.backgroundColor) || U.toHex(cs.backgroundColor) || '#ffffff', title: '배경색' });
      const size = el('select', { class: 'input' }, [['', '원래 크기'], ['0.85em', '작게'], ['1.15em', '조금 크게'], ['1.35em', '크게'], ['1.7em', '아주 크게']].map(([v, l]) => el('option', { value: v, text: l })));
      size.value = ['0.85em', '1.15em', '1.35em', '1.7em'].includes(t.style.fontSize) ? t.style.fontSize : '';
      const setStyle = (prop, v, label) => {
        t.style[prop] = v;
        if (!t.getAttribute('style')) t.removeAttribute('style');
        C().commit(label);
      };
      color.addEventListener('change', () => setStyle('color', color.value, '글자색'));
      bg.addEventListener('change', () => setStyle('backgroundColor', bg.value, '배경색'));
      size.addEventListener('change', () => setStyle('fontSize', size.value, '글자 크기'));
      const styleTa = el('textarea', { class: 'code small-code', rows: 3, spellcheck: 'false' });
      styleTa.value = t.getAttribute('style') || '';
      body.appendChild(box('스타일(이 블록만)', [
        el('div', { class: 'style-row' }, [el('label', { class: 'swatch' }, [color, el('span', { text: '글자색' })]), el('label', { class: 'swatch' }, [bg, el('span', { text: '배경색' })]), size]),
        el('div', { class: 'row' }, [
          btn('정렬 왼쪽', () => C().setAlign('left'), { icon: 'align-left' }),
          btn('가운데', () => C().setAlign('center'), { icon: 'align-center' }),
          btn('오른쪽', () => C().setAlign('right'), { icon: 'align-right' })
        ]),
        el('details', { class: 'mini' }, [
          el('summary', { text: 'style 속성 직접 쓰기' }),
          styleTa,
          el('div', { class: 'row' }, [
            btn('적용', () => {
              const v = styleTa.value.trim();
              if (BAD_CSS.test(v)) { U.toast('쓸 수 없는 값이 들어 있습니다.', 'error'); return; }
              if (v) t.setAttribute('style', v); else t.removeAttribute('style');
              C().commit('스타일');
            }, { primary: true }),
            btn('스타일 지우기', () => { t.removeAttribute('style'); C().commit('스타일 지움'); }, { icon: 'eraser' })
          ])
        ])
      ]));
    }

    // 속성 표
    const attrs = E.getUserAttrs(t).filter((x) => x.name !== 'style');
    const rows = attrs.map((x) => {
      const val = el('input', { type: 'text', class: 'input', value: x.value, 'aria-label': x.name + ' 값' });
      val.addEventListener('change', () => {
        try {
          const r = E.setUserAttr(t, x.name, val.value, CE.state.baseHref);
          C().commit('속성');
          if (r === 'locked') U.toast('이 속성은 저장되지만 편집 화면에서는 실행되지 않습니다.');
        } catch (e) { U.toast(e.message, 'error'); val.value = x.value; }
      });
      return el('div', { class: 'attr-row' }, [
        el('span', { class: 'attr-name', title: x.locked ? '편집 화면에서는 멈춰 있는 속성' : x.name, text: (x.locked ? '🔒 ' : '') + x.name }),
        val,
        ibtn('x', x.name + ' 지우기', () => { E.removeUserAttr(t, x.name); C().commit('속성 삭제'); P.render(true); }, true)
      ]);
    });
    const nName = el('input', { type: 'text', class: 'input', placeholder: '이름 (예: title)', autocapitalize: 'off', spellcheck: 'false' });
    const nVal = el('input', { type: 'text', class: 'input', placeholder: '값' });
    body.appendChild(box('속성', [
      rows.length ? el('div', { class: 'attr-list' }, rows) : hint('속성이 없습니다.'),
      el('div', { class: 'attr-row add' }, [nName, nVal, ibtn('plus', '속성 추가', () => {
        try {
          if (!nName.value.trim()) { U.toast('속성 이름을 입력하세요.', 'error'); return; }
          if (nName.value.trim().toLowerCase() === 'style') { U.toast('style 은 위 [스타일] 칸에서 고치세요.'); return; }
          const r = E.setUserAttr(t, nName.value, nVal.value, CE.state.baseHref);
          C().commit('속성 추가');
          if (r === 'locked') U.toast('저장되지만 편집 화면에서는 실행되지 않습니다.');
          P.render(true);
        } catch (e) { U.toast(e.message, 'error'); }
      })])
    ]));

    body.appendChild(el('div', { class: 'row' }, [
      btn('HTML 고치기', () => CE.app.run('editHTML'), { icon: 'code' }),
      t !== d.body ? btn('바깥 블록 고르기', () => C().selectParent(), { icon: 'parent' }) : null
    ]));
  }

  /* ---------- 색상 ---------- */
  function renderColors() {
    const d = C().getDoc();
    const groups = E.scanColorVars(d);
    if (!groups.length) {
      body.appendChild(hint('이 교안에는 --이름: 색 형태의 CSS 색 변수가 없습니다. 블록 색은 [속성] 탭의 스타일에서 바꿀 수 있습니다.'));
      return;
    }
    body.appendChild(hint('교안 전체 색을 한 번에 바꿉니다. 창순기획 교안은 라이트·다크 두 벌이 있습니다.'));
    const commit = U.debounce(() => { P.skipNext = true; C().commit('색 변수'); }, 500);
    groups.forEach((g) => {
      const rows = g.vars.map((v) => {
        const ref = { styleIndex: g.styleIndex, blockNo: g.blockNo, name: v.name };
        const text = el('input', { type: 'text', class: 'input color-text', value: v.value, spellcheck: 'false', 'aria-label': v.name });
        const hex = U.toHex(v.value);
        const pick = el('input', { type: 'color', value: hex || '#000000', title: hex ? '색 고르기' : '반투명·특수 색은 글자로 고치세요', disabled: !hex });
        const apply = (value) => {
          if (!E.updateColorVar(d, ref, value)) { U.toast('색 값을 확인하세요(#2f8a5b, rgb(…) 등).', 'error'); return false; }
          commit();
          return true;
        };
        pick.addEventListener('input', () => { if (apply(pick.value)) text.value = pick.value; });
        text.addEventListener('change', () => {
          if (apply(text.value.trim())) { const h = U.toHex(text.value); if (h) { pick.value = h; pick.disabled = false; } }
          else text.value = v.value;
        });
        return el('div', { class: 'color-row' }, [pick, el('code', { class: 'color-name', text: v.name }), text]);
      });
      body.appendChild(box(g.selector, rows, 'color-box'));
    });
  }

  /* ---------- 찾기·바꾸기 ---------- */
  function renderFind() {
    const q = el('input', { type: 'search', class: 'input', value: find.q, placeholder: '찾을 글자' });
    const rep = el('input', { type: 'text', class: 'input', value: find.rep, placeholder: '바꿀 글자' });
    const cs = el('input', { type: 'checkbox', checked: find.cs });
    const status = el('p', { class: 'muted small', 'aria-live': 'polite', text: find.status });
    const say = (t) => { find.status = t; status.textContent = t; };
    const run = () => {
      find.q = q.value;
      find.cs = cs.checked;
      find.matches = C().findAll(find.q, find.cs);
      find.cur = find.matches.length ? 0 : -1;
      say(find.q ? find.matches.length + '곳 찾음' : '');
      if (find.cur >= 0) C().showMatch(find.matches[0]);
    };
    const go = (dir) => {
      if (!find.matches.length) { run(); return; }
      find.cur = (find.cur + dir + find.matches.length) % find.matches.length;
      say(find.matches.length + '곳 중 ' + (find.cur + 1) + '번째');
      C().showMatch(find.matches[find.cur]);
    };
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (find.q === q.value && find.matches.length) go(e.shiftKey ? -1 : 1); else run(); } });
    cs.addEventListener('change', run);
    rep.addEventListener('input', () => { find.rep = rep.value; });
    body.appendChild(box('찾기', [
      q,
      el('label', { class: 'check' }, [cs, el('span', { text: '대소문자 구분' })]),
      el('div', { class: 'row' }, [btn('찾기', run, { primary: true, icon: 'search' }), btn('이전', () => go(-1), { icon: 'arrow-up' }), btn('다음', () => go(1), { icon: 'arrow-down' })]),
      status
    ]));
    body.appendChild(box('바꾸기', [
      rep,
      el('div', { class: 'row' }, [
        btn('이것만 바꾸기', () => {
          const m = find.matches[find.cur];
          if (!m || !C().getDoc().contains(m.node)) { U.toast('먼저 [찾기]를 누르세요.'); return; }
          C().endEditing();
          const v = m.node.nodeValue;
          if (v.substr(m.index, m.length).toLowerCase() !== find.q.toLowerCase()) { run(); return; }
          m.node.nodeValue = v.slice(0, m.index) + rep.value + v.slice(m.index + m.length);
          C().commit('바꾸기');
          const keep = find.cur;
          find.matches = C().findAll(find.q, find.cs);
          find.cur = find.matches.length ? Math.min(keep, find.matches.length - 1) : -1;
          say(find.matches.length + '곳 남음');
          if (find.cur >= 0) C().showMatch(find.matches[find.cur]);
        }),
        btn('모두 바꾸기', async () => {
          if (!q.value) { U.toast('찾을 글자를 입력하세요.'); return; }
          const n = C().findAll(q.value, cs.checked).length;
          if (!n) { U.toast('찾은 곳이 없습니다.'); return; }
          if (!(await U.confirm('「' + q.value + '」 ' + n + '곳을 「' + rep.value + '」(으)로 바꿀까요?', { okLabel: '모두 바꾸기' }))) return;
          const c = C().replaceAll(q.value, rep.value, cs.checked);
          find.matches = [];
          find.cur = -1;
          say(c + '곳을 바꿨습니다.');
          U.toast(c + '곳을 바꿨습니다.', 'success');
        }, { primary: true })
      ]),
      hint('글자만 바꿉니다(태그·속성·스크립트 안 글자는 제외).')
    ]));
  }

  /* ---------- 문서 ---------- */
  function renderDoc() {
    const d = C().getDoc();
    const st = CE.state;
    const titleEl = d.querySelector('head > title');
    const meta = d.querySelector('meta[name="description"]');
    const title = el('input', { type: 'text', class: 'input', value: titleEl ? titleEl.textContent : '' });
    const desc = el('textarea', { class: 'input', rows: 2 });
    desc.value = meta ? meta.getAttribute('content') || '' : '';
    const lang = el('input', { type: 'text', class: 'input', value: d.documentElement.getAttribute('lang') || '', placeholder: 'ko', maxlength: 20 });
    body.appendChild(box('문서 정보', [
      U.field('브라우저 탭 제목(<title>)', title),
      U.field('설명(검색·공유 미리보기)', desc),
      U.field('언어(lang)', lang),
      el('div', { class: 'row' }, [btn('적용', () => {
        let te = d.querySelector('head > title');
        if (!te) { te = d.createElement('title'); d.head.appendChild(te); }
        te.textContent = title.value.trim();
        let m = d.querySelector('meta[name="description"]');
        if (desc.value.trim()) {
          if (!m) { m = d.createElement('meta'); m.setAttribute('name', 'description'); d.head.appendChild(m); }
          m.setAttribute('content', desc.value.trim());
        } else if (m) m.remove();
        const lv = lang.value.trim();
        if (lv && !/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lv)) { U.toast('언어는 ko, en 처럼 쓰세요.', 'error'); return; }
        if (lv) d.documentElement.setAttribute('lang', lv); else d.documentElement.removeAttribute('lang');
        C().commit('문서 정보');
        CE.app.onTitle(title.value.trim());
        U.toast('적용했습니다.', 'success');
      }, { primary: true })])
    ]));

    const html = CE.app.currentHTML();
    const imgs = Array.from(d.images);
    const dataImgs = imgs.filter((i) => /^data:/.test(i.getAttribute('src') || ''));
    const dataSize = dataImgs.reduce((s, i) => s + Math.round((i.getAttribute('src').length * 3) / 4), 0);
    const scripts = d.querySelectorAll('script').length;
    const stats = [
      ['섹션', CE.structure.list().length + '개'],
      ['이미지', imgs.length + '개' + (dataImgs.length ? ' (파일 안 ' + dataImgs.length + '개 · ' + U.fmtBytes(dataSize) + ')' : '')],
      ['스크립트', scripts + '개 (편집 화면에서는 멈춤)'],
      ['파일 크기', U.fmtBytes(U.byteLen(html))],
      ['열어 온 곳', st.sourceLabel || '-'],
      ['임시저장', st.savedAt ? U.fmtDate(st.savedAt) : '-']
    ];
    body.appendChild(box('현황', [el('table', { class: 'stat-table' }, [el('tbody', {}, stats.map(([k, v]) => el('tr', {}, [el('th', { text: k }), el('td', { text: v })])))])]));
    if (U.byteLen(html) > 900 * 1024) body.appendChild(hint('파일이 큽니다. 파일 안 이미지가 많으면 GitHub 에 이미지 파일로 올리고 주소로 넣는 편이 가볍습니다.'));

    body.appendChild(box('도구', [
      el('div', { class: 'row wrap' }, [
        btn('전체 소스', () => CE.app.run('source'), { icon: 'code' }),
        btn('원본 파일 받기', () => CE.app.downloadOriginal(), { icon: 'download' }),
        btn('원본으로 되돌리기', () => CE.app.revertOriginal(), { icon: 'undo', danger: true })
      ]),
      hint('원본은 처음 열었을 때의 상태입니다. 되돌린 뒤에도 [되돌리기]로 다시 올 수 있습니다.')
    ]));
  }
})();
