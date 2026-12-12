/* ==========================================================================
   모두의 교안 편집기 · store.js — 이 기기 안의 임시저장(IndexedDB)
   - drafts    : 고치는 중인 교안 { id, name, html, source, baseHref, updatedAt, size }
   - originals : 처음 열었을 때의 원본 { id, html } (원본으로 되돌리기용)
   - 서버로 보내지 않으며, 이 브라우저 안에만 남습니다.
   ========================================================================== */
(function () {
  'use strict';
  const CE = window.CE;
  const Store = (CE.store = {});
  const DB_NAME = 'modu-lesson-editor';
  const DB_VER = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('이 브라우저는 임시저장(IndexedDB)을 지원하지 않습니다.'));
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('originals')) db.createObjectStore('originals', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('임시저장소를 열지 못했습니다.'));
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }

  /** 트랜잭션 도우미: fn(store) 가 돌려준 요청의 결과를 완료 시점에 돌려줍니다 */
  function tx(names, mode, fn) {
    return open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const t = db.transaction(names, mode);
          let req = null;
          try { req = fn(t); } catch (e) { reject(e); return; }
          t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error || new Error('저장 공간이 부족할 수 있습니다.'));
        })
    );
  }

  Store.putDraft = (d) => tx(['drafts'], 'readwrite', (t) => t.objectStore('drafts').put(d));
  Store.getDraft = (id) => tx(['drafts'], 'readonly', (t) => t.objectStore('drafts').get(id));
  Store.putOriginal = (id, html) => tx(['originals'], 'readwrite', (t) => t.objectStore('originals').put({ id, html }));
  Store.getOriginal = (id) =>
    tx(['originals'], 'readonly', (t) => t.objectStore('originals').get(id)).then((r) => (r ? r.html : null));

  /** 목록(본문 제외), 최근 순 */
  Store.listDrafts = () =>
    tx(['drafts'], 'readonly', (t) => t.objectStore('drafts').getAll()).then((all) =>
      (all || [])
        .map((d) => ({ id: d.id, name: d.name, source: d.source, updatedAt: d.updatedAt, size: d.size }))
        .sort((a, b) => b.updatedAt - a.updatedAt)
    );

  Store.deleteDraft = (id) =>
    tx(['drafts', 'originals'], 'readwrite', (t) => {
      t.objectStore('originals').delete(id);
      return t.objectStore('drafts').delete(id);
    });

  /** 최근 keep 개만 남기고 정리 */
  Store.prune = async (keep = 30) => {
    const list = await Store.listDrafts();
    for (const d of list.slice(keep)) await Store.deleteDraft(d.id);
  };
})();
