/* ==========================================================================
   모두의 교안 편집기 · history.js — 되돌리기/다시 하기
   - 바뀔 때마다 문서 전체 스냅숏(문자열)을 쌓습니다. 단순하지만 어떤 변경이든 정확히 되돌립니다.
   - 최대 80단계, 합계 약 80MB(대략)를 넘으면 오래된 것부터 버립니다.
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const H = (CE.history = {});
  const MAX_STEPS = 80;
  const MAX_CHARS = 40 * 1024 * 1024; // UTF-16 기준 약 80MB
  let stack = [];
  let labels = [];
  let idx = -1;

  H.reset = (snap) => { stack = [snap]; labels = ['열기']; idx = 0; };

  /** 새 상태를 쌓습니다. 직전과 같으면 무시하고 false */
  H.push = (snap, label) => {
    if (idx >= 0 && stack[idx] === snap) return false;
    stack = stack.slice(0, idx + 1);
    labels = labels.slice(0, idx + 1);
    stack.push(snap);
    labels.push(label || '편집');
    let total = stack.reduce((a, s) => a + s.length, 0);
    while (stack.length > 2 && (stack.length > MAX_STEPS || total > MAX_CHARS)) {
      total -= stack.shift().length;
      labels.shift();
    }
    idx = stack.length - 1;
    return true;
  };

  H.undo = () => (idx > 0 ? stack[--idx] : null);
  H.redo = () => (idx < stack.length - 1 ? stack[++idx] : null);
  H.canUndo = () => idx > 0;
  H.canRedo = () => idx < stack.length - 1;
  H.undoLabel = () => (idx > 0 ? labels[idx] : '');
  H.redoLabel = () => (idx < stack.length - 1 ? labels[idx + 1] : '');
})();
