/* ==========================================================================
   모두의 교안 편집기 · structure.js — 섹션(단계) 단위 이동·복제·삭제 + 번호 자동 정리
   창순기획 교안처럼 '섹션 ↔ 사이드바 메뉴 ↔ STAGE 카드'가 번호로 이어진 교안에서
   섹션 하나를 옮기면 아래 항목을 함께 맞춥니다.
     · 사이드바 메뉴(.nav-item) 순서·data-target·번호(.nav-num)
     · 섹션 id(s1, s2 …), data-index, 제목 id(s1-title), MODULE 번호(.banner-label)
     · 안내 화면 STAGE 카드(.stage-card) 대상·순서·STAGE 번호(.stage-no)
     · 진행률 문구(#progress-text "1 / N 단계")의 전체 수, 본문 안 #s3 같은 링크
   번호 규칙은 '원본에서 일정한 간격'일 때만 바꿉니다(예: id 가 s1부터인지 s0부터인지 자동 판단).
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const U = CE.util;
  const E = CE.engine;
  const S = (CE.structure = {});
  const C = () => CE.canvas;
  const doc = () => C().getDoc();

  const firstNum = (s) => { const m = /\d+/.exec(s || ''); return m ? m[0] : null; };
  const pad = (n, width) => String(n).padStart(width, '0');
  /** 원래 숫자 자리수 규칙을 유지하며 숫자 교체(01 → 02, 7 → 8) */
  function replaceFirstNum(text, n) {
    return text.replace(/\d+/, (m) => (m.length > 1 && m[0] === '0' ? pad(n, m.length) : String(n)));
  }
  /** [{idx, num}] 이 모두 같은 간격(num - idx)이면 그 간격, 아니면 null */
  function constOffset(pairs) {
    if (!pairs.length) return null;
    const c = pairs[0].num - pairs[0].idx;
    return pairs.every((p) => p.num - p.idx === c) ? c : null;
  }
  /** 숫자만 든 가장 안쪽 요소(번호 뱃지) 찾기 */
  function numLeaf(el) {
    const cand = el.querySelector('.nav-num');
    if (cand) return cand;
    return Array.from(el.querySelectorAll('*')).find((n) => !n.children.length && /^\s*\d+\s*$/.test(n.textContent)) || null;
  }
  function headingOf(sec) {
    return sec.querySelector('.banner h1, .banner h2, header h1, header h2') || sec.querySelector('h1, h2, h3');
  }

  /* ---------- 현재 구조 읽기 ---------- */
  function model() {
    const d = doc();
    const sections = E.detectSections(d);
    let navs = Array.from(d.querySelectorAll('.nav-item[data-target]'));
    if (!navs.length) navs = Array.from(d.querySelectorAll('.nav-item'));
    const paired = sections.length > 0 && navs.length === sections.length;
    return { d, sections, navs: paired ? navs : [], paired };
  }

  S.list = function () {
    if (!doc()) return [];
    const m = model();
    return m.sections.map((el, i) => {
      const h = headingOf(el);
      const nt = m.navs[i] && (m.navs[i].querySelector('.nav-title') || m.navs[i]);
      return { el, index: i, title: E.textOf(h) || E.textOf(nt) || el.id || '섹션 ' + (i + 1), label: E.textOf(el.querySelector('.banner-label')) };
    });
  };
  S.isPaired = () => !!doc() && model().paired;
  S.handles = (el) => !!el && !!doc() && model().sections.includes(el);

  /* ---------- 번호 정리 ---------- */
  /**
   * 작업 전에 섹션마다 data-ce-oldidx(원래 순번)를 달아 두고, 작업 뒤 이 함수를 부르면
   * '원래 순번 → 새 순번' 표를 만들어 모든 번호를 다시 매깁니다.
   * 복제본은 data-ce-oldidx="dup", 원본 번호 규칙(간격)은 작업 전 상태(before)로 판단합니다.
   */
  function renumber(d, before) {
    const secs = Array.from(d.querySelectorAll('[data-ce-oldidx]'));
    const map = new Map(); // 원래 순번 → 새 순번
    let dupNew = -1;
    secs.forEach((s, i) => {
      const o = s.getAttribute('data-ce-oldidx');
      if (o === 'dup') dupNew = i;
      else map.set(+o, i);
    });
    const idMap = new Map(); // 원래 id → 새 id(본문 링크 고치기용)

    // 섹션 id · data-index · 제목 id · MODULE 번호
    secs.forEach((s, i) => {
      if (before.idOff !== null && /^s\d+$/.test(s.id)) {
        const oldId = s.id;
        const nid = 's' + (i + before.idOff);
        const lb = s.getAttribute('aria-labelledby');
        const title = lb && /^s\d+-title$/.test(lb) ? s.querySelector('[id="' + lb + '"]') : null;
        s.id = nid;
        if (title) { title.id = nid + '-title'; s.setAttribute('aria-labelledby', nid + '-title'); }
        if (s.getAttribute('data-ce-oldidx') !== 'dup') idMap.set(oldId, nid);
      }
      if (before.diOff !== null && s.hasAttribute('data-index')) s.setAttribute('data-index', String(i + before.diOff));
      const bl = s.querySelector('.banner-label');
      if (bl && before.blOff !== null && firstNum(bl.textContent) !== null) bl.textContent = replaceFirstNum(bl.textContent, i + before.blOff);
    });

    // 사이드바 메뉴(이미 섹션과 같은 순서로 옮겨져 있음)
    if (before.paired) {
      let navs = Array.from(d.querySelectorAll('.nav-item[data-target]'));
      if (!navs.length) navs = Array.from(d.querySelectorAll('.nav-item'));
      navs.forEach((n, i) => {
        if (before.ntOff !== null && n.hasAttribute('data-target')) n.setAttribute('data-target', String(i + before.ntOff));
        const leaf = numLeaf(n);
        if (leaf && before.nnOff !== null) leaf.textContent = replaceFirstNum(leaf.textContent, i + before.nnOff);
      });
    }

    // STAGE 카드: 대상 바꾸기 → 지운 섹션 카드 제거 → 대상 순서로 정렬 → STAGE 번호
    if (before.ntOff !== null) {
      const off = before.ntOff;
      d.querySelectorAll('.stage-card[data-target]').forEach((c) => {
        if (c.hasAttribute('data-ce-dupcard')) {
          c.setAttribute('data-target', String(dupNew + off));
          c.removeAttribute('data-ce-dupcard');
          return;
        }
        const t = parseInt(c.getAttribute('data-target'), 10);
        if (isNaN(t)) return;
        const ni = map.get(t - off);
        if (ni === undefined) c.remove();
        else c.setAttribute('data-target', String(ni + off));
      });
      const parents = new Set(Array.from(d.querySelectorAll('.stage-card[data-target]'), (c) => c.parentElement));
      parents.forEach((p) => {
        const cards = Array.from(p.children).filter((c) => c.matches('.stage-card[data-target]'));
        cards.sort((a, b) => +a.getAttribute('data-target') - +b.getAttribute('data-target')).forEach((c) => p.appendChild(c));
      });
      // STAGE 번호는 카드 '순서'를 따릅니다(첫 카드 = STAGE 01). 안내 섹션을 옮겨도 STAGE 00 이 생기지 않음
      if (before.snOff !== null) {
        parents.forEach((p) => {
          Array.from(p.children).filter((c) => c.matches('.stage-card[data-target]')).forEach((c, k) => {
            const n = c.querySelector('.stage-no');
            if (n && firstNum(n.textContent) !== null) n.textContent = replaceFirstNum(n.textContent, k + before.snOff);
          });
        });
      }
    }

    // 진행률 문구의 전체 단계 수
    const pt = d.getElementById('progress-text');
    if (pt) pt.textContent = pt.textContent.replace(/(\d+)(\s*\/\s*)(\d+)/, (m, a, sep) => a + sep + secs.length);

    // 본문 안 #s3 같은 링크(제자리 이동만 정확히 고칠 수 있으므로 삭제된 대상은 그대로 둠)
    if (idMap.size) {
      d.querySelectorAll('a[href^="#s"]').forEach((a) => {
        const k = a.getAttribute('href').slice(1);
        if (idMap.has(k) && idMap.get(k) !== k) a.setAttribute('href', '#' + idMap.get(k));
      });
    }
    secs.forEach((s) => s.removeAttribute('data-ce-oldidx'));
  }

  /** 작업 전 번호 규칙(간격) 기록 + 섹션에 원래 순번 표시 */
  function prepare(m) {
    const secs = m.sections;
    secs.forEach((s, i) => s.setAttribute('data-ce-oldidx', String(i)));
    const ids = [];
    const dis = [];
    const bls = [];
    secs.forEach((s, i) => {
      const mm = /^s(\d+)$/.exec(s.id);
      if (mm) ids.push({ idx: i, num: +mm[1] });
      if (s.hasAttribute('data-index') && /^\d+$/.test(s.getAttribute('data-index'))) dis.push({ idx: i, num: +s.getAttribute('data-index') });
      const bl = s.querySelector('.banner-label');
      const bn = bl && firstNum(bl.textContent);
      if (bn !== null && bn !== undefined) bls.push({ idx: i, num: +bn });
    });
    const nts = [];
    const nns = [];
    m.navs.forEach((n, i) => {
      if (/^\d+$/.test(n.getAttribute('data-target') || '')) nts.push({ idx: i, num: +n.getAttribute('data-target') });
      const leaf = numLeaf(n);
      if (leaf) nns.push({ idx: i, num: +firstNum(leaf.textContent) });
    });
    // STAGE 카드는 메뉴와 같은 data-target 규칙을 씁니다. 메뉴가 없으면 섹션 순번(0부터)으로 가정
    let ntOff = constOffset(nts);
    if (!m.paired) ntOff = m.d.querySelector('.stage-card[data-target]') ? 0 : null;
    // STAGE 번호 규칙: 묶음 안 카드 순서(0부터)와 번호의 간격
    const sns = [];
    new Set(Array.from(m.d.querySelectorAll('.stage-card[data-target]'), (c) => c.parentElement)).forEach((p) => {
      Array.from(p.children).filter((c) => c.matches('.stage-card[data-target]')).forEach((c, k) => {
        const n = c.querySelector('.stage-no');
        const v = n && firstNum(n.textContent);
        if (v !== null && v !== undefined) sns.push({ idx: k, num: +v });
      });
    });
    return {
      paired: m.paired,
      idOff: ids.length === secs.length ? constOffset(ids) : null,
      diOff: constOffset(dis),
      blOff: bls.length >= 2 ? constOffset(bls) : null,
      ntOff,
      nnOff: constOffset(nns),
      snOff: constOffset(sns)
    };
  }

  /* ---------- 작업 ---------- */
  S.move = function (sec, dir) {
    const m = model();
    const i = m.sections.indexOf(sec);
    const j = i + dir;
    if (i < 0) return;
    if (j < 0 || j >= m.sections.length) { U.toast(dir < 0 ? '이미 첫 섹션입니다.' : '이미 마지막 섹션입니다.'); return; }
    C().endEditing();
    const before = prepare(m);
    const other = m.sections[j];
    if (dir < 0) other.before(sec); else other.after(sec);
    if (m.paired) {
      const nv = m.navs[i];
      const no = m.navs[j];
      if (dir < 0) no.before(nv); else no.after(nv);
    }
    renumber(m.d, before);
    C().commit('섹션 이동');
    C().select(sec, { scroll: true });
  };

  S.duplicate = function (sec) {
    const m = model();
    const i = m.sections.indexOf(sec);
    if (i < 0) return;
    C().endEditing();
    const before = prepare(m);
    const clone = C().clearTransient(sec.cloneNode(true));
    clone.setAttribute('data-ce-oldidx', 'dup');
    C().uniquifyIds(clone, (id) => /^s\d+(-title)?$/.test(id));
    const h = headingOf(clone);
    if (h) h.appendChild(m.d.createTextNode(' (복사본)'));
    sec.after(clone);
    if (m.paired) {
      const nc = C().clearTransient(m.navs[i].cloneNode(true));
      nc.removeAttribute('aria-current');
      nc.classList.remove('active', 'is-active', 'current');
      const t = nc.querySelector('.nav-title');
      if (t) t.appendChild(m.d.createTextNode(' (복사본)'));
      m.navs[i].after(nc);
    }
    if (before.ntOff !== null) {
      m.d.querySelectorAll('.stage-card[data-target="' + (i + before.ntOff) + '"]').forEach((c) => {
        const cc = C().clearTransient(c.cloneNode(true));
        cc.setAttribute('data-ce-dupcard', '');
        c.after(cc);
      });
    }
    renumber(m.d, before);
    C().commit('섹션 복제');
    C().select(clone, { scroll: true });
  };

  S.remove = async function (sec) {
    const m = model();
    const i = m.sections.indexOf(sec);
    if (i < 0) return;
    const title = E.textOf(headingOf(sec)) || sec.id || '섹션 ' + (i + 1);
    const extra = m.paired ? ' 사이드바 메뉴와 안내 화면 카드도 함께 지우고 번호를 다시 매깁니다.' : '';
    const ok = await U.confirm('「' + title + '」 섹션을 지울까요?' + extra + ' (되돌리기로 복구할 수 있습니다)', { title: '섹션 삭제', okLabel: '삭제', danger: true });
    if (!ok || !doc() || !doc().contains(sec)) return;
    C().endEditing();
    const m2 = model();
    const k = m2.sections.indexOf(sec);
    if (k < 0) return;
    const before = prepare(m2);
    const next = m2.sections[k + 1] || m2.sections[k - 1] || null;
    sec.remove();
    if (m2.paired) m2.navs[k].remove();
    renumber(m2.d, before);
    C().commit('섹션 삭제');
    C().select(next, { scroll: !!next });
  };
})();
