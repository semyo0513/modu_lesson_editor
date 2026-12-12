/* ==========================================================================
   모두의 교안 편집기 · github.js — GitHub 저장소에서 교안 열기·저장(REST API)
   - 서버 없이 브라우저에서 GitHub API 를 직접 부릅니다. 저장소 = 저장 공간 + 버전 기록.
   - 토큰은 사용자가 직접 넣은 fine-grained 토큰(해당 저장소 Contents 읽기/쓰기만)을 씁니다.
     기본은 이 탭에만 보관(sessionStorage), '기억하기'를 고른 경우에만 이 기기(localStorage)에 보관.
   - 토큰은 api.github.com 으로만 보냅니다(다른 주소로 보내는 코드 없음).
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const G = (CE.github = {});

  const API = 'https://api.github.com';
  const TOKEN_KEY = 'mle-gh-token';
  const CFG_KEY = 'mle-gh-cfg';

  /* ---------- 입력 검증 ---------- */
  G.validOwner = (s) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(s || '');
  G.validRepo = (s) => /^[A-Za-z0-9._-]{1,100}$/.test(s || '') && s !== '.' && s !== '..';
  G.validBranch = function (b) {
    if (!b || b.length > 200) return false;
    if (/[\s~^:?*\[\\\x00-\x1f\x7f]/.test(b)) return false;
    if (b.startsWith('/') || b.endsWith('/') || b.endsWith('.') || b.startsWith('-')) return false;
    if (b.includes('..') || b.includes('//') || b.includes('@{') || b === '@') return false;
    return b.split('/').every((seg) => seg && !seg.startsWith('.') && !seg.endsWith('.lock'));
  };
  G.validPath = function (p) {
    if (!p || p.length > 400 || p.startsWith('/') || p.endsWith('/')) return false;
    if (/[\x00-\x1f\x7f\\]/.test(p)) return false;
    if (!/\.html?$/i.test(p)) return false;
    return p.split('/').every((seg) => seg && seg !== '.' && seg !== '..');
  };
  G.validToken = (t) => /^[A-Za-z0-9_]{20,255}$/.test(t || '');

  /** 설정 검사 → 문제가 있으면 한국어 메시지, 없으면 '' */
  G.checkCfg = function (cfg, needPath) {
    if (!G.validOwner(cfg.owner)) return '소유자(계정 이름)를 확인하세요. 영문·숫자·-만, 39자 이내입니다.';
    if (!G.validRepo(cfg.repo)) return '저장소 이름을 확인하세요. 영문·숫자·. _ -만 쓸 수 있습니다.';
    if (!G.validBranch(cfg.branch)) return '브랜치 이름을 확인하세요(보통 main).';
    if (needPath && !G.validPath(cfg.path)) return '파일 경로를 확인하세요. 예: lessons/1차시.html (.html로 끝나야 하며 /로 시작하지 않음)';
    return '';
  };

  /** github.com 주소 붙여넣기 → owner/repo/branch/path 채우기 */
  G.parseUrl = function (s) {
    try {
      const u = new URL(String(s).trim());
      if (u.hostname === 'github.com') {
        const p = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        if (p.length < 2) return null;
        const out = { owner: p[0], repo: p[1].replace(/\.git$/, '') };
        if ((p[2] === 'blob' || p[2] === 'tree') && p[3]) { out.branch = p[3]; if (p.length > 4) out.path = p.slice(4).join('/'); }
        return out;
      }
      const m = /^([A-Za-z0-9-]+)\.github\.io$/.exec(u.hostname);
      if (m) {
        const p = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        if (!p.length) return { owner: m[1], repo: u.hostname };
        return { owner: m[1], repo: p[0], path: p.slice(1).join('/') || undefined };
      }
    } catch (e) { /* 주소 아님 */ }
    return null;
  };

  /* ---------- 토큰·설정 보관 ---------- */
  G.getToken = () => U.store.get('session', TOKEN_KEY) || U.store.get('local', TOKEN_KEY) || '';
  G.isRemembered = () => !!U.store.get('local', TOKEN_KEY);
  G.setToken = function (token, remember) {
    U.store.remove('session', TOKEN_KEY);
    U.store.remove('local', TOKEN_KEY);
    if (!token) return;
    U.store.set(remember ? 'local' : 'session', TOKEN_KEY, token);
  };
  G.clearToken = () => { U.store.remove('session', TOKEN_KEY); U.store.remove('local', TOKEN_KEY); };
  G.getCfg = () => Object.assign({ owner: '', repo: '', branch: 'main', path: '' }, U.store.getJSON('local', CFG_KEY) || {});
  G.setCfg = (cfg) => U.store.setJSON('local', CFG_KEY, { owner: cfg.owner, repo: cfg.repo, branch: cfg.branch, path: cfg.path || '' });

  /* ---------- 요청 ---------- */
  const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

  function errorFor(status, body, headers) {
    const msg = (body && body.message) || '';
    let text;
    if (status === 401) text = '토큰이 올바르지 않거나 만료되었습니다. 새 토큰을 넣어 주세요.';
    else if (status === 403 && headers && headers.get('x-ratelimit-remaining') === '0') text = 'GitHub 요청 한도를 넘었습니다. 잠시 뒤 다시 시도하세요.';
    else if (status === 403) text = '권한이 없습니다. 토큰에 이 저장소의 Contents 읽기/쓰기 권한이 있는지 확인하세요.';
    else if (status === 404) text = '저장소·브랜치·파일을 찾지 못했습니다. 이름과 토큰의 저장소 접근 범위를 확인하세요.';
    else if (status === 409) text = '그사이 다른 곳에서 파일이 바뀌었습니다(충돌).';
    else if (status === 422) text = '요청 내용이 올바르지 않습니다. ' + msg;
    else text = 'GitHub 오류(' + status + ') ' + msg;
    const e = new Error(text);
    e.status = status;
    return e;
  }

  async function request(method, path, opts) {
    opts = opts || {};
    const token = opts.token !== undefined ? opts.token : G.getToken();
    const headers = { Accept: opts.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = 'Bearer ' + token;
    let body;
    if (opts.body) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
    let url = API + path;
    if (method === 'GET') url += (url.includes('?') ? '&' : '?') + '_=' + Date.now(); // 60초 캐시 우회
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), method === 'PUT' ? 60000 : 25000);
    let res;
    try {
      res = await fetch(url, { method, headers, body, signal: ctl.signal });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'GitHub 응답이 늦어 중단했습니다. 네트워크를 확인하세요.' : '네트워크 오류로 GitHub 에 연결하지 못했습니다.');
    } finally {
      clearTimeout(timer);
    }
    if (opts.raw && res.ok) return res.text();
    let data = null;
    try { data = await res.json(); } catch (e) { /* 내용 없음 */ }
    if (!res.ok) throw errorFor(res.status, data, res.headers);
    return data;
  }

  /* ---------- API ---------- */
  /** 저장소 정보(권한 확인용) */
  G.repoInfo = (cfg) => request('GET', '/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo));

  /** 브랜치 안 모든 .html 파일 목록 [{path, size}] */
  G.listHtml = async function (cfg) {
    const data = await request('GET', '/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo) + '/git/trees/' + encodeURIComponent(cfg.branch) + '?recursive=1');
    const list = (data.tree || []).filter((t) => t.type === 'blob' && /\.html?$/i.test(t.path)).map((t) => ({ path: t.path, size: t.size || 0 }));
    list.sort((a, b) => a.path.localeCompare(b.path, 'ko'));
    return { list, truncated: !!data.truncated };
  };

  /** 파일 내용 + sha */
  G.getFile = async function (cfg) {
    const p = '/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo) + '/contents/' + enc(cfg.path) + '?ref=' + encodeURIComponent(cfg.branch);
    const meta = await request('GET', p);
    if (Array.isArray(meta) || meta.type !== 'file') throw new Error('폴더가 아니라 파일 경로를 지정하세요.');
    let text;
    if (meta.encoding === 'base64' && meta.content) text = U.b64ToUtf8(meta.content.replace(/\s/g, ''));
    else text = await request('GET', p, { accept: 'application/vnd.github.raw+json', raw: true }); // 1MB 초과 파일
    return { text, sha: meta.sha, size: meta.size, htmlUrl: meta.html_url };
  };

  /** 현재 sha(없으면 null) */
  G.getMeta = async function (cfg) {
    try {
      const meta = await request('GET', '/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo) + '/contents/' + enc(cfg.path) + '?ref=' + encodeURIComponent(cfg.branch));
      return Array.isArray(meta) ? null : { sha: meta.sha };
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  };

  /** 파일 저장(새로 만들기·고치기). sha 가 맞지 않으면 409 */
  G.putFile = async function (cfg, text, message, sha) {
    const body = { message: message || '교안 수정', content: U.utf8ToB64(text), branch: cfg.branch };
    if (sha) body.sha = sha;
    const data = await request('PUT', '/repos/' + enc(cfg.owner) + '/' + enc(cfg.repo) + '/contents/' + enc(cfg.path), { body });
    return { sha: data.content && data.content.sha, commitUrl: data.commit && data.commit.html_url, htmlUrl: data.content && data.content.html_url };
  };

  /** GitHub Pages 주소(배포를 켠 경우) */
  G.pagesUrl = function (cfg) {
    const user = cfg.owner.toLowerCase();
    const isUserSite = cfg.repo.toLowerCase() === user + '.github.io';
    return 'https://' + user + '.github.io/' + (isUserSite ? '' : enc(cfg.repo) + '/') + enc(cfg.path);
  };
  /** 열린 파일과 같은 폴더(상대 경로 그림을 보여 줄 때 기준 주소) */
  G.rawBase = function (cfg) {
    const dir = cfg.path.includes('/') ? cfg.path.slice(0, cfg.path.lastIndexOf('/') + 1) : '';
    return 'https://raw.githubusercontent.com/' + enc(cfg.owner) + '/' + enc(cfg.repo) + '/' + enc(cfg.branch) + '/' + enc(dir);
  };
})();
