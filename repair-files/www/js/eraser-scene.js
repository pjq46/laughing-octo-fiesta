/* ============================================================
   外传1 · 擦黑板：通过插件打开白板时载入预设板书场景
   · 场景只包含一张定制图片（顶部带「这是小房总的定制」标题）
   · 场景放在临时新建的一页上，不改动原有白板页面
   · 擦满 60 秒或退出擦黑板模式后，自动删除这个临时页面并回到原页面
   ============================================================ */
(function () {
  'use strict';
  if (window.TXEraserScene) return;

  var MANIFEST_URL = 'preset/eraser1/manifest.json';
  var loading = false;
  var lastHandledSeq = 0;
  var savedPrevIdx = null;
  var savedDocName = '';
  var currentSceneId = 'eraser1';

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('load failed: ' + src)); };
      img.src = src;
    });
  }

  function closeStartupGate() {
    try {
      if (window.EN10Startup && typeof window.EN10Startup.isOpen === 'function' && window.EN10Startup.isOpen()) {
        window.EN10Startup.close();
      }
    } catch (e) {}
  }

  function canvasLogicalSize() {
    var E = window.EN10;
    var S = E && E.S ? E.S : { zoom: 1 };
    var z = Number(S.zoom) || 1;
    var rect = E.D.canvas.getBoundingClientRect();
    var cw = (rect && rect.width ? rect.width : window.innerWidth) / z;
    var ch = (rect && rect.height ? rect.height : window.innerHeight) / z;
    return { w: Math.max(1, cw), h: Math.max(1, ch) };
  }

  function isScenePage(p) {
    return !!(p && p._txScene && (p._txScene === currentSceneId || p._txScene === 'eraser1'));
  }

  function openScene() {
    if (loading) return Promise.resolve(false);
    if (!window.EN10) return Promise.resolve(false);
    loading = true;
    return fetch(MANIFEST_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('manifest HTTP ' + r.status);
      return r.json();
    }).then(function (man) {
      var items = Array.isArray(man.items) ? man.items : [];
      return Promise.all(items.map(function (it) {
        return loadImage(it.src).then(function (img) {
          return { it: it, img: img };
        }, function () { return null; });
      })).then(function (loaded) {
        loaded = loaded.filter(Boolean);
        if (!loaded.length) throw new Error('no scene images');
        var E = window.EN10;
        var S = E.S;
        currentSceneId = man.id || 'eraser1';
        var dim = canvasLogicalSize();
        var baseW = Number(man.baseWidth) || 1600;
        var baseH = Number(man.baseHeight) || 900;
        var scale = Math.min(dim.w / baseW, dim.h / baseH);
        var offX = (dim.w - baseW * scale) / 2;
        var offY = (dim.h - baseH * scale) / 2;
        var elements = loaded.map(function (entry) {
          var it = entry.it, img = entry.img;
          var natW = img.naturalWidth || it.w || 1;
          var natH = img.naturalHeight || it.h || 1;
          var targetW = Math.max(20, (Number(it.w) || 200) * scale);
          var ratio = targetW / natW;
          return {
            type: 'image',
            img: img,
            src: it.src,
            x: offX + (Number(it.x) || 0) * scale,
            y: offY + (Number(it.y) || 0) * scale,
            w: targetW,
            h: Math.max(20, natH * ratio)
          };
        });

        /* 保护原白板：只摘掉本次/上次临时场景页，其余页面原样保留 */
        var before = Array.isArray(S.pages) ? S.pages.slice() : [];
        var prevIdx = before.length
          ? Math.max(0, Math.min(Number(S.pageIdx) || 0, before.length - 1))
          : 0;
        var prevPage = before[prevIdx] || null;
        var prevWasScene = isScenePage(prevPage);
        var basePages = [];
        var removedBefore = 0;
        before.forEach(function (p, idx) {
          if (isScenePage(p)) {
            if (idx < prevIdx) removedBefore++;
            return;
          }
          basePages.push(p);
        });
        if (!basePages.length) basePages.push({ bg: '#0F261E', elements: [] });
        var restoreIdx;
        if (prevWasScene && savedPrevIdx !== null) restoreIdx = savedPrevIdx;
        else if (prevWasScene) restoreIdx = 0;
        else restoreIdx = Math.max(0, prevIdx - removedBefore);
        restoreIdx = Math.max(0, Math.min(restoreIdx, basePages.length - 1));

        var scenePage = {
          bg: man.bg || '#0F261E',
          elements: elements,
          _txScene: currentSceneId,
          _txTemp: true
        };
        var pages = basePages.concat([scenePage]);

        /* 记住进入前的页面和文档名；新页固定加在最后并切到新页 */
        savedPrevIdx = restoreIdx;
        savedDocName = savedDocName || S.docName || '';
        E.loadBoard(pages, savedDocName, pages.length - 1);
        /* 打开后默认直接选中橡皮，方便擦除 */
        try { E.setActiveTool('eraser'); } catch (e) {}
        /* 把预设画面设为历史起点，避免撤销一次就把整页图画撤没 */
        try { E.resetHistory(); E.pushHistory(); } catch (e) {}
        E.redraw();
        /* 若启动首页浮层还在，立即关闭并稍后再兜底关一次 */
        closeStartupGate();
        setTimeout(closeStartupGate, 350);
        setTimeout(closeStartupGate, 800);
        setTimeout(closeStartupGate, 1500);
        return true;
      });
    }).catch(function (err) {
      try { if (window.console) console.warn('[eraser-scene]', err); } catch (e) {}
      return false;
    }).then(function (ok) {
      loading = false;
      return ok;
    });
  }

  /* 结束后删除新建的擦黑板场景页，回到进入前的原页面 */
  function closeScene() {
    var E = window.EN10;
    if (!E || !E.S) return false;
    var S = E.S;
    var pages = Array.isArray(S.pages) ? S.pages.slice() : [];
    var hadScene = false;
    var kept = [];
    pages.forEach(function (p) {
      if (isScenePage(p)) { hadScene = true; return; }
      kept.push(p);
    });
    if (!hadScene) return false;
    if (!kept.length) kept.push({ bg: '#0F261E', elements: [] });
    var target = savedPrevIdx === null ? 0 : savedPrevIdx;
    target = Math.max(0, Math.min(Number(target) || 0, kept.length - 1));
    var docName = savedDocName || S.docName || '';
    E.loadBoard(kept, docName, target);
    try { E.resetHistory(); E.pushHistory(); } catch (e) {}
    E.redraw();
    savedPrevIdx = null;
    savedDocName = '';
    return true;
  }

  function handleSeq(seq) {
    var n = Number(seq) || 0;
    if (n > lastHandledSeq) {
      lastHandledSeq = n;
      openScene();
    }
  }

  function init() {
    var bridge = window.txEraserScene;
    if (!bridge) return;
    if (typeof bridge.onOpen === 'function') {
      bridge.onOpen(function (seq) { handleSeq(seq); });
    }
    if (typeof bridge.getPending === 'function') {
      bridge.getPending().then(function (seq) { handleSeq(seq); }, function () {});
    }
  }

  window.TXEraserScene = {
    open: openScene,
    close: closeScene,
    hasScene: function () {
      try {
        var S = window.EN10 && window.EN10.S;
        return !!(S && Array.isArray(S.pages) && S.pages.some(isScenePage));
      } catch (e) { return false; }
    },
    getLastHandledSeq: function () { return lastHandledSeq; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();