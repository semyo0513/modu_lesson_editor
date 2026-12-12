/* ==========================================================================
   모두의 교안 편집기 · dialogs.js — 대화상자 모음
   블록 고르기, 이미지·유튜브·링크·버튼 넣기, HTML 직접 고치기, 전체 소스,
   주소·붙여넣기로 열기, GitHub 열기·저장, 단축키 도움말
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const D = (CE.dialogs = {});
  const el = U.el;

  /* ---------- 블록 틀 ---------- */
  // 넣을 때 편집 화면 안전 처리(engine.parseFragment)를 거칩니다. 스타일은 어떤 교안에도 어울리도록 인라인·중립색.
  D.TEMPLATES = {
    p: { label: '문단', icon: 'text', html: '<p>새 문단을 입력하세요.</p>' },
    h2: { label: '소제목', icon: 'heading', html: '<h2>소제목</h2>' },
    h3: { label: '작은 제목', icon: 'heading', html: '<h3>작은 제목</h3>' },
    ul: { label: '글머리 목록', icon: 'list', html: '<ul><li>첫째 항목</li><li>둘째 항목</li><li>셋째 항목</li></ul>' },
    ol: { label: '번호 목록', icon: 'list-ordered', html: '<ol><li>첫째 단계</li><li>둘째 단계</li><li>셋째 단계</li></ol>' },
    quote: { label: '인용', icon: 'quote', html: '<blockquote>인용하거나 강조할 글을 입력하세요.</blockquote>' },
    callout: {
      label: '알림 상자',
      icon: 'info',
      html:
        '<div style="margin:16px 0;padding:14px 18px;border-left:4px solid #c9a86a;border-radius:12px;background:rgba(201,168,106,.12)">' +
        '<p style="margin:0 0 6px;font-weight:700">💡 알아두기</p><p style="margin:0">학생에게 꼭 전할 내용을 적으세요.</p></div>'
    },
    table: {
      label: '표',
      icon: 'table',
      html:
        '<table style="width:100%;border-collapse:collapse;margin:16px 0">' +
        '<thead><tr><th style="border:1px solid rgba(128,128,128,.35);padding:8px">항목</th><th style="border:1px solid rgba(128,128,128,.35);padding:8px">내용</th><th style="border:1px solid rgba(128,128,128,.35);padding:8px">비고</th></tr></thead>' +
        '<tbody><tr><td style="border:1px solid rgba(128,128,128,.35);padding:8px">1</td><td style="border:1px solid rgba(128,128,128,.35);padding:8px"></td><td style="border:1px solid rgba(128,128,128,.35);padding:8px"></td></tr>' +
        '<tr><td style="border:1px solid rgba(128,128,128,.35);padding:8px">2</td><td style="border:1px solid rgba(128,128,128,.35);padding:8px"></td><td style="border:1px solid rgba(128,128,128,.35);padding:8px"></td></tr></tbody></table>'
    },
    cards2: {
      label: '카드 2칸',
      icon: 'grid',
      html:
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:16px 0">' +
        '<div style="padding:16px;border:1px solid rgba(128,128,128,.3);border-radius:14px"><h3 style="margin:0 0 6px">카드 제목</h3><p style="margin:0">카드 내용을 입력하세요.</p></div>' +
        '<div style="padding:16px;border:1px solid rgba(128,128,128,.3);border-radius:14px"><h3 style="margin:0 0 6px">카드 제목</h3><p style="margin:0">카드 내용을 입력하세요.</p></div></div>'
    },
    details: {
      label: '접기 상자',
      icon: 'plus',
      // 편집 중에는 펼쳐 보이고(open), 저장할 때는 접힌 상태로 돌아갑니다(data-ce-added).
      html: '<details open data-ce-added="open" style="margin:16px 0"><summary style="cursor:pointer;font-weight:700">눌러서 정답 보기</summary><p>숨겨 둘 내용을 입력하세요.</p></details>'
    },
    hr: { label: '구분선', icon: 'minus', html: '<hr>' },
    image: { label: '이미지', icon: 'image', special: true },
    youtube: { label: '유튜브', icon: 'play', special: true },
    button: { label: '링크 버튼', icon: 'link', special: true },
    html: { label: 'HTML 코드', icon: 'code', special: true }
  };

  /** 블록 고르기 → 키 또는 null */
  D.pickBlock = () =>
    U.modal({
      title: '블록 추가',
      size: 'wide',
      autofocus: false,
      actions: [],
      build: (ctx) => {
        const grid = el('div', { class: 'block-grid' });
        Object.entries(D.TEMPLATES).forEach(([k, t]) => {
          grid.appendChild(el('button', { type: 'button', class: 'block-btn', onclick: () => ctx.close(k) }, [U.icon(t.icon), el('span', { text: t.label })]));
        });
        return el('div', {}, [el('p', { class: 'muted small', text: '고른 블록 아래(섹션을 골랐다면 섹션 맨 끝)에 들어갑니다.' }), grid]);
      }
    });

  /* ---------- 이미지 ---------- */
  /** → { src, alt, caption } 또는 null. replace=true 면 캡션 없음 */
  D.image = (opts) => {
    opts = opts || {};
    let dataUrl = '';
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml', class: 'input' });
    const url = el('input', { type: 'url', class: 'input', placeholder: 'https://… (이미지 주소)', value: opts.src && !/^data:/.test(opts.src) ? opts.src : '' });
    const alt = el('input', { type: 'text', class: 'input', placeholder: '예: 광합성 과정 그림', value: opts.alt || '' });
    const cap = el('input', { type: 'text', class: 'input', placeholder: '그림 아래 설명(선택)' });
    const prev = el('img', { class: 'img-preview', alt: '', hidden: true });
    const info = el('span', { class: 'field-hint' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      try {
        info.textContent = '이미지를 줄이는 중…';
        dataUrl = await U.imageToDataURL(f);
        prev.src = dataUrl;
        prev.hidden = false;
        info.textContent = '교안 파일 안에 넣습니다 · ' + U.fmtBytes(Math.round((dataUrl.length * 3) / 4));
        if (!alt.value) alt.value = f.name.replace(/\.[^.]+$/, '');
      } catch (e) { dataUrl = ''; info.textContent = ''; U.toast(e.message, 'error'); }
    });
    return U.modal({
      title: opts.replace ? '이미지 바꾸기' : '이미지 넣기',
      build: () =>
        el('div', { class: 'stack' }, [
          U.field('내 기기에서 고르기', file),
          info,
          prev,
          U.field('또는 이미지 주소', url, '인터넷 이미지는 원래 사이트에서 지우면 사라집니다.'),
          U.field('대체 글(alt)', alt, '화면 낭독기·이미지가 안 보일 때 읽히는 설명입니다.'),
          opts.replace ? null : U.field('설명(캡션)', cap)
        ]),
      actions: [
        { label: '취소' },
        {
          label: opts.replace ? '바꾸기' : '넣기',
          primary: true,
          onClick: () => {
            const src = dataUrl || url.value.trim();
            if (!src) { U.toast('이미지 파일을 고르거나 주소를 넣으세요.', 'error'); return false; }
            if (!dataUrl && !U.isHttpUrl(src)) { U.toast('이미지 주소는 http(s):// 로 시작해야 합니다.', 'error'); return false; }
            return { src, alt: alt.value.trim(), caption: cap.value.trim() };
          }
        }
      ]
    });
  };

  /* ---------- 유튜브 ---------- */
  D.youtubeId = (s) => {
    s = String(s || '').trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const m = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(s);
    return m ? m[1] : null;
  };
  const youtubeStart = (s) => {
    const m = /[?&#](?:t|start)=(\d+h)?(\d+m)?(\d+)s?/.exec(String(s));
    if (!m) return 0;
    return (parseInt(m[1], 10) || 0) * 3600 + (parseInt(m[2], 10) || 0) * 60 + (parseInt(m[3], 10) || 0);
  };
  D.youtubeHTML = (id, start, title) =>
    '<div style="position:relative;padding-top:56.25%;margin:16px 0;border-radius:12px;overflow:hidden">' +
    '<iframe src="https://www.youtube-nocookie.com/embed/' + id + (start ? '?start=' + start : '') + '" title="' + (title || 'YouTube 동영상').replace(/[<>"&]/g, '') + '"' +
    ' style="position:absolute;inset:0;width:100%;height:100%;border:0" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"' +
    ' allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>';

  D.youtube = () => {
    const url = el('input', { type: 'url', class: 'input', placeholder: 'https://youtu.be/… 또는 https://www.youtube.com/watch?v=…' });
    const title = el('input', { type: 'text', class: 'input', placeholder: '예: 1차시 도입 영상' });
    return U.modal({
      title: '유튜브 영상 넣기',
      build: () => el('div', { class: 'stack' }, [U.field('영상 주소', url, '주소에 t=90 같은 시작 시간이 있으면 그대로 반영합니다.'), U.field('영상 제목(접근성용)', title)]),
      actions: [
        { label: '취소' },
        {
          label: '넣기',
          primary: true,
          onClick: () => {
            const id = D.youtubeId(url.value);
            if (!id) { U.toast('유튜브 영상 주소를 확인하세요.', 'error'); return false; }
            return D.youtubeHTML(id, youtubeStart(url.value), title.value.trim());
          }
        }
      ]
    });
  };

  /* ---------- 링크 ---------- */
  /** → { url, newTab } | { remove: true } | null */
  D.link = (cur) => {
    cur = cur || {};
    const url = el('input', { type: 'text', class: 'input', placeholder: 'https://… 또는 #s2 (섹션 이동)', value: cur.href || '' });
    const nt = el('input', { type: 'checkbox', checked: cur.href ? cur.newTab : true });
    const actions = [{ label: '취소' }];
    if (cur.href) actions.push({ label: '링크 해제', danger: true, value: { remove: true } });
    actions.push({
      label: '적용',
      primary: true,
      onClick: () => {
        const v = url.value.trim();
        if (!v) { U.toast('주소를 입력하세요.', 'error'); return false; }
        if (!U.isSafeLink(v)) { U.toast('javascript:·data: 주소는 쓸 수 없습니다.', 'error'); return false; }
        const fixed = /^(www\.)/i.test(v) ? 'https://' + v : v;
        return { url: fixed, newTab: nt.checked };
      }
    });
    return U.modal({
      title: cur.href ? '링크 고치기' : '링크 걸기',
      build: () => el('div', { class: 'stack' }, [U.field('주소', url, '글자를 드래그해 고른 뒤 링크를 걸면 그 글자에만 걸립니다.'), el('label', { class: 'check' }, [nt, el('span', { text: '새 탭에서 열기' })])]),
      actions
    });
  };

  /** 링크 버튼 → HTML 또는 null */
  D.buttonNode = () => {
    const label = el('input', { type: 'text', class: 'input', value: '활동지 열기' });
    const url = el('input', { type: 'text', class: 'input', placeholder: 'https://…' });
    const nt = el('input', { type: 'checkbox', checked: true });
    return U.modal({
      title: '링크 버튼 넣기',
      build: () => el('div', { class: 'stack' }, [U.field('버튼 글자', label), U.field('연결할 주소', url, '구글 폼·패들렛·활동지 주소 등'), el('label', { class: 'check' }, [nt, el('span', { text: '새 탭에서 열기' })])]),
      actions: [
        { label: '취소' },
        {
          label: '넣기',
          primary: true,
          onClick: () => {
            const v = url.value.trim();
            const t = label.value.trim();
            if (!t) { U.toast('버튼 글자를 입력하세요.', 'error'); return false; }
            if (!v || !U.isSafeLink(v)) { U.toast('주소를 확인하세요.', 'error'); return false; }
            const a = document.createElement('a');
            a.setAttribute('href', v);
            if (nt.checked) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
            a.setAttribute('style', 'display:inline-block;padding:10px 20px;border-radius:999px;background:#2f8a5b;color:#fff;text-decoration:none;font-weight:700');
            a.textContent = t; // 글자는 textContent 로(HTML 해석 안 함)
            return '<p style="margin:16px 0">' + a.outerHTML + '</p>';
          }
        }
      ]
    });
  };

  /* ---------- HTML 직접 고치기 ---------- */
  function codeArea(value, rows) {
    const ta = el('textarea', { class: 'code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', rows: rows || 14 });
    ta.value = value || '';
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        const s = ta.selectionStart;
        ta.setRangeText('  ', s, ta.selectionEnd, 'end');
      }
    });
    return ta;
  }

  /** 블록 HTML(새로 넣기/고치기) → 문자열 또는 null */
  D.htmlEdit = (value, title) => {
    const ta = codeArea(value, 14);
    return U.modal({
      title: title || 'HTML 고치기',
      size: 'wide',
      build: () => el('div', { class: 'stack' }, [ta, el('p', { class: 'muted small', text: '스크립트·onclick 등은 저장 파일에는 그대로 남지만 편집 화면에서는 실행되지 않습니다(미리보기에서 확인).' })]),
      actions: [
        { label: '취소' },
        {
          label: '적용',
          primary: true,
          onClick: () => {
            const v = ta.value.trim();
            if (!v) { U.toast('HTML 을 입력하세요.', 'error'); return false; }
            return v;
          }
        }
      ]
    });
  };

  /** 문서 전체 소스 → 새 소스 또는 null */
  D.source = (html) => {
    const ta = codeArea(html, 24);
    const info = el('span', { class: 'muted small', text: U.fmtBytes(U.byteLen(html)) });
    ta.addEventListener('input', U.debounce(() => { info.textContent = U.fmtBytes(U.byteLen(ta.value)); }, 400));
    return U.modal({
      title: '전체 HTML 소스',
      size: 'full',
      autofocus: false,
      build: () => el('div', { class: 'stack source-wrap' }, [ta, el('div', { class: 'row-between' }, [el('span', { class: 'muted small', text: '고친 뒤 [적용]하면 화면을 다시 그립니다. 되돌리기로 이전 상태로 돌아갈 수 있습니다.' }), info])]),
      actions: [
        { label: '복사', onClick: async () => { try { await navigator.clipboard.writeText(ta.value); U.toast('복사했습니다.', 'success'); } catch (e) { ta.select(); U.toast('복사하지 못했습니다. 직접 선택해 복사하세요.', 'error'); } return false; } },
        { label: '닫기' },
        {
          label: '적용',
          primary: true,
          onClick: () => {
            const v = ta.value;
            if (!/<(html|body|head|div|section|p|h1|main)\b/i.test(v)) { U.toast('HTML 문서가 아닌 것 같습니다.', 'error'); return false; }
            return v;
          }
        }
      ]
    });
  };

  /* ---------- 다른 방법으로 열기 ---------- */
  D.url = () =>
    U.prompt({
      title: '웹 주소로 열기',
      label: 'HTML 파일 주소',
      placeholder: 'https://아이디.github.io/저장소/교안.html',
      hint: 'GitHub Pages·raw.githubusercontent 처럼 외부 읽기를 허용한 주소만 열립니다. 저장은 파일 받기·GitHub 저장으로 합니다.',
      okLabel: '열기',
      validate: (v) => (U.isHttpUrl(v) ? '' : 'http(s):// 로 시작하는 주소를 넣으세요.')
    });

  D.paste = () => {
    const ta = codeArea('', 16);
    ta.placeholder = '<!DOCTYPE html> 부터 </html> 까지 붙여넣으세요.';
    return U.modal({
      title: 'HTML 코드 붙여넣기',
      size: 'wide',
      build: () => el('div', { class: 'stack' }, [ta]),
      actions: [
        { label: '취소' },
        {
          label: '열기',
          primary: true,
          onClick: () => {
            const v = ta.value;
            if (!v.trim()) { U.toast('HTML 코드를 붙여넣으세요.', 'error'); return false; }
            if (!/<[a-z!]/i.test(v)) { U.toast('HTML 코드가 아닌 것 같습니다.', 'error'); return false; }
            return v;
          }
        }
      ]
    });
  };

  /* ---------- GitHub ---------- */
  const G = () => CE.github;
  const TOKEN_HELP = 'https://github.com/settings/personal-access-tokens/new';

  /** 저장소·토큰 입력칸 묶음(열기·저장 공통) */
  function ghFields(cfg, withPath) {
    const f = {
      quick: el('input', { type: 'url', class: 'input', placeholder: 'https://github.com/아이디/저장소 (붙여넣으면 아래가 채워집니다)' }),
      owner: el('input', { type: 'text', class: 'input', value: cfg.owner || '', placeholder: '아이디', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }),
      repo: el('input', { type: 'text', class: 'input', value: cfg.repo || '', placeholder: '저장소 이름', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }),
      branch: el('input', { type: 'text', class: 'input', value: cfg.branch || 'main', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }),
      path: el('input', { type: 'text', class: 'input', value: cfg.path || '', placeholder: '예: lessons/1차시.html', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }),
      token: el('input', { type: 'password', class: 'input', value: G().getToken(), placeholder: 'github_pat_…', autocomplete: 'off', spellcheck: 'false' }),
      remember: el('input', { type: 'checkbox', checked: G().isRemembered() })
    };
    f.quick.addEventListener('input', () => {
      const p = G().parseUrl(f.quick.value);
      if (!p) return;
      f.owner.value = p.owner || f.owner.value;
      f.repo.value = p.repo || f.repo.value;
      if (p.branch) f.branch.value = p.branch;
      if (p.path && /\.html?$/i.test(p.path)) f.path.value = p.path;
    });
    f.read = () => ({ owner: f.owner.value.trim(), repo: f.repo.value.trim(), branch: f.branch.value.trim() || 'main', path: f.path.value.trim().replace(/^\/+/, '') });
    f.applyToken = () => {
      const t = f.token.value.trim();
      if (t && !G().validToken(t)) throw new Error('토큰 형식이 올바르지 않습니다(github_pat_… 또는 ghp_…).');
      G().setToken(t, f.remember.checked);
      return t;
    };
    f.node = el('div', { class: 'stack' }, [
      U.field('저장소 주소로 채우기(선택)', f.quick),
      el('div', { class: 'grid-3' }, [U.field('소유자', f.owner), U.field('저장소', f.repo), U.field('브랜치', f.branch)]),
      withPath ? U.field('파일 경로', f.path, '폴더/파일이름.html — 없으면 새로 만듭니다.') : null,
      el('details', { class: 'token-box' }, [
        el('summary', { text: '토큰(비공개 저장소 열기·저장할 때 필요)' }),
        U.field('개인 액세스 토큰', f.token),
        el('label', { class: 'check' }, [f.remember, el('span', { text: '이 기기에 기억하기(공용 PC에서는 끄세요)' })]),
        el('p', { class: 'muted small' }, [
          '권장: Fine-grained 토큰 → 대상 저장소만 선택 → Contents: Read and write. ',
          el('a', { href: TOKEN_HELP, target: '_blank', rel: 'noopener noreferrer', text: '토큰 만들기' }),
          ' · ',
          el('button', { type: 'button', class: 'link-btn', text: '저장된 토큰 지우기', onclick: () => { G().clearToken(); f.token.value = ''; f.remember.checked = false; U.toast('토큰을 지웠습니다.'); } })
        ])
      ])
    ]);
    f.node.querySelector('.token-box').open = withPath && !G().getToken(); // 저장할 때 토큰이 없으면 펼쳐 둠
    return f;
  }

  /** GitHub 에서 열기 → {owner, repo, branch, path} 또는 null */
  D.githubOpen = () => {
    const f = ghFields(G().getCfg(), false);
    const filter = el('input', { type: 'search', class: 'input', placeholder: '파일 이름으로 거르기', hidden: true });
    const list = el('div', { class: 'file-list', role: 'list' });
    const path = el('input', { type: 'text', class: 'input', placeholder: '또는 경로 직접 입력: lessons/1차시.html', autocapitalize: 'off', spellcheck: 'false' });
    let files = [];
    let ctxRef = null;

    const finish = (p) => {
      const cfg = Object.assign(f.read(), { path: p });
      const err = G().checkCfg(cfg, true);
      if (err) { U.toast(err, 'error'); return false; }
      try { f.applyToken(); } catch (e) { U.toast(e.message, 'error'); return false; }
      G().setCfg(cfg);
      ctxRef.close(cfg);
      return cfg;
    };
    const render = () => {
      list.textContent = '';
      const q = filter.value.trim().toLowerCase();
      const shown = files.filter((x) => !q || x.path.toLowerCase().includes(q)).slice(0, 300);
      if (!shown.length) list.appendChild(el('p', { class: 'muted small', text: files.length ? '맞는 파일이 없습니다.' : 'HTML 파일이 없습니다.' }));
      shown.forEach((x) =>
        list.appendChild(
          el('button', { type: 'button', class: 'file-item', role: 'listitem', onclick: () => finish(x.path) }, [U.icon('file'), el('span', { class: 'file-path', text: x.path }), el('span', { class: 'muted small', text: U.fmtBytes(x.size) })])
        )
      );
    };
    filter.addEventListener('input', render);
    const loadBtn = el('button', { type: 'button', class: 'btn btn-primary', text: '파일 목록 불러오기' });
    loadBtn.addEventListener('click', () =>
      U.withBusy(loadBtn, '불러오는 중…', async () => {
        const cfg = f.read();
        const err = G().checkCfg(cfg, false);
        if (err) { U.toast(err, 'error'); return; }
        try {
          f.applyToken();
          const r = await G().listHtml(cfg);
          files = r.list;
          filter.hidden = files.length < 8;
          render();
          if (r.truncated) U.toast('파일이 많아 일부만 보입니다. 경로를 직접 입력하세요.');
        } catch (e) { U.toast(e.message, 'error'); }
      })
    );
    path.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(path.value.trim()); } });

    return U.modal({
      title: 'GitHub 저장소에서 열기',
      size: 'wide',
      build: (ctx) => {
        ctxRef = ctx;
        return el('div', { class: 'stack' }, [f.node, el('div', { class: 'row' }, [loadBtn]), filter, list, U.field('경로로 바로 열기', path)]);
      },
      actions: [{ label: '취소' }, { label: '경로로 열기', primary: true, onClick: () => finish(path.value.trim()) }]
    });
  };

  /**
   * GitHub 에 저장. doSave(cfg, message) 가 실제 저장(충돌 확인 포함)을 하고 결과를 돌려줍니다.
   * 오류가 나면 창이 그대로 남아 다시 시도할 수 있습니다.
   */
  D.githubSave = (defaults, doSave) => {
    const f = ghFields(defaults, true);
    const msg = el('input', { type: 'text', class: 'input', value: defaults.message || '교안 수정', maxlength: 200 });
    const pages = el('p', { class: 'muted small' });
    const upd = () => {
      const c = f.read();
      pages.textContent = !G().checkCfg(c, true) ? 'Pages 주소(배포를 켠 경우): ' + G().pagesUrl(c) : '';
    };
    ['input', 'change'].forEach((ev) => [f.owner, f.repo, f.path, f.quick].forEach((i) => i.addEventListener(ev, upd)));
    upd();
    return U.modal({
      title: 'GitHub 에 저장(커밋)',
      size: 'wide',
      build: () => el('div', { class: 'stack' }, [f.node, U.field('변경 내용 메모(커밋 메시지)', msg), pages]),
      actions: [
        { label: '취소' },
        {
          label: '저장',
          primary: true,
          onClick: async () => {
            const cfg = f.read();
            const err = G().checkCfg(cfg, true);
            if (err) { U.toast(err, 'error'); return false; }
            const t = f.applyToken();
            if (!t) { U.toast('저장하려면 토큰이 필요합니다. [토큰] 칸을 펼쳐 입력하세요.', 'error'); f.node.querySelector('.token-box').open = true; return false; }
            G().setCfg(cfg);
            const r = await doSave(cfg, msg.value.trim() || '교안 수정');
            return r || false;
          }
        }
      ]
    });
  };

  /* ---------- 도움말 ---------- */
  D.help = () => {
    const rows = [
      ['글 고치기', '글자를 누르면 바로 편집(휴대폰: 한 번 눌러 고르고 한 번 더)'],
      ['편집 끝내기', 'Esc 또는 Ctrl+Enter'],
      ['줄바꿈 / 목록 새 항목', 'Enter (목록 안에서 Shift+Enter 는 줄바꿈)'],
      ['되돌리기 / 다시', 'Ctrl+Z / Ctrl+Shift+Z (또는 Ctrl+Y)'],
      ['저장(파일 받기)', 'Ctrl+S'],
      ['고른 블록 위·아래로', 'Alt+↑ / Alt+↓'],
      ['고른 블록 복제 / 삭제', 'Ctrl+D / Delete'],
      ['굵게 / 기울임 / 밑줄', 'Ctrl+B / Ctrl+I / Ctrl+U (편집 중)'],
      ['이미지 넣기', '이미지를 편집 화면에 끌어다 놓거나 붙여넣기']
    ];
    const tbl = el('table', { class: 'help-table' }, [el('tbody', {}, rows.map((r) => el('tr', {}, [el('th', { text: r[0] }), el('td', { text: r[1] })])))]);
    return U.modal({
      title: '사용법 · 단축키',
      size: 'wide',
      autofocus: false,
      build: () =>
        el('div', { class: 'stack' }, [
          tbl,
          el('p', { class: 'muted small', text: '편집 화면에서는 교안의 스크립트가 멈춰 있어 모든 섹션이 펼쳐져 보입니다. 실제 동작(페이저·테마 전환)은 [미리보기]에서 확인하세요.' }),
          el('p', { class: 'muted small', text: '고치는 내용은 이 브라우저에 자동 임시저장됩니다. 다른 기기에서 쓰려면 파일 받기나 GitHub 저장을 하세요.' })
        ])
    });
  };
})();
