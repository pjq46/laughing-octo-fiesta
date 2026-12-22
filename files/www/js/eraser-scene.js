/* ============================================================
   外传1 · 擦黑板：通过插件打开白板时载入预设板书场景
   · 包含数学、语文、英语、物理（九年级上册）板书和用户提供的图画
   · 全部作为图片元素加入白板，可用橡皮直接擦除
   ============================================================ */
(function () {
  'use strict';
  if (window.TXEraserScene) return;

  var MANIFEST_URL = 'preset/eraser1/manifest.json';
  var loading = false;
  var lastHandledSeq = 0;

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
        var oldPages = (S.pages || []).map(function (p) {
          var copy = { bg: p.bg, elements: (p.elements || []).slice() };
          if (p._txScene) copy._txScene = p._txScene;
          return copy;
        });
        var scenePage = { bg: man.bg || '#0F261E', elements: elements, _txScene: man.id || 'eraser1' };
        var sid = scenePage._txScene;
        var sceneIdx = -1;
        for (var pi = 0; pi < oldPages.length; pi++) {
          if (oldPages[pi]._txScene === sid) { sceneIdx = pi; break; }
        }
        var pages;
        if (sceneIdx >= 0) {
          /* 已存在同一场景页：原地替换画面，避免重复堆积页面 */
          oldPages[sceneIdx] = scenePage;
          pages = oldPages;
        } else if (oldPages.length === 1 && (!oldPages[0].elements || oldPages[0].elements.length === 0)) {
          /* 全新打开只有一张空白页：直接用场景页替换 */
          pages = [scenePage];
        } else {
          /* 场景页放在最前，原白板页面保留在后面，不破坏已有内容 */
          pages = [scenePage].concat(oldPages);
        }
        E.loadBoard(pages, man.title || S.docName || '');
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
    getLastHandledSeq: function () { return lastHandledSeq; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
