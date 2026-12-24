/* ============================================================
   唐熙外传1 · 擦黑板 —— 快捷白板网页版插件桥接
   作用：
   1. 用 manifest.json 的板书/图画初始化快捷白板（图片元素可被橡皮擦除）；
   2. 仅在 game1 中加载时统计“连续使用橡皮”的时长；
   3. 满 60 秒向父页面发送 complete 事件，由 game1 自动继续剧情；
      独立打开时不计时、不跳转；页面上没有“点击继续”的弹窗。
   ============================================================ */
(function () {
  'use strict';

  var THRESHOLD = 60000;
  var GRACE = 1200;
  var MANIFEST_URL = new URL('manifest.json', location.href).href;
  var LABELS = {
    'math-chalk.png': '数学 · 二次函数（沪科版九年级上册）',
    'chinese-chalk.png': '语文 · 岳阳楼记',
    'english-chalk.png': '英语 · Unit 1 Good Learners',
    'science-chalk.png': '物理 · 欧姆定律（沪粤版九年级上册）',
    'illustration.png': '动漫人物插画',
    'painting-starry-night.jpg': '油画 · 星月夜',
    'painting-water-lilies.jpg': '油画 · 睡莲',
    'painting-shrimp.jpg': '水墨画 · 齐白石虾'
  };

  var hostEnabled = detectHostEnabled();
  var sceneReady = false;
  var presetTemplates = [];
  var active = false;
  var resumeAt = 0;
  var accumulated = 0;
  var lastUpAt = 0;
  var completed = false;
  var lastTool = 'eraser';
  var activePointers = {};

  function detectHostEnabled() {
    if (/[?&](game=game1|from=game1)(?:&|#|$)/i.test(location.search)) return true;
    if (/^#.*(?:game1|eraser1)/i.test(location.hash)) return true;
    try {
      if (window.parent && window.parent !== window) return true;
    } catch (e) {}
    try {
      if (/(?:^|\/|\.)game1(?:\.html)?(?:[?#]|$)/i.test(document.referrer || '')) return true;
    } catch (e) {}
    return false;
  }

  function now() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function totalMs() {
    if (completed) return Math.max(accumulated, THRESHOLD);
    return accumulated + (active ? Math.max(0, now() - resumeAt) : 0);
  }

  function post(data) {
    var msg = Object.assign({ source: 'tx-eraser-plugin' }, data || {});
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
    } catch (e) {}
  }

  function resolveAsset(src) {
    var clean = String(src || '').split(/[?#]/)[0];
    var base = clean.split('/').pop() || clean;
    try { return new URL(base, location.href).href; } catch (e) { return base; }
  }

  function labelFor(src) {
    var clean = String(src || '').split(/[?#]/)[0];
    var base = clean.split('/').pop() || clean;
    return LABELS[base] || base.replace(/\.[^.]+$/, '');
  }

  /* ---------- 橡皮连续使用计时 ---------- */
  function resetEraseRun() {
    active = false;
    resumeAt = 0;
    accumulated = 0;
    lastUpAt = 0;
    activePointers = {};
  }

  function setActive(on) {
    if (!hostEnabled || completed) return;
    on = !!on;
    if (on === active) return;
    var t = now();
    if (on) {
      active = true;
      resumeAt = t;
      lastUpAt = 0;
    } else {
      if (active) accumulated += Math.max(0, t - resumeAt);
      active = false;
      resumeAt = 0;
      lastUpAt = t;
      if (accumulated >= THRESHOLD) complete();
    }
  }

  function complete() {
    if (completed) return;
    completed = true;
    accumulated = THRESHOLD;
    active = false;
    resumeAt = 0;
    lastUpAt = now();
    var payload = { durationMs: THRESHOLD, thresholdMs: THRESHOLD };
    post(Object.assign({ type: 'complete', event: 'eraser-continuous-complete' }, payload));
    try {
      window.dispatchEvent(new CustomEvent('tx-eraser-plugin-complete', { detail: payload }));
    } catch (e) {}
    var cb = window.TXGame1EraserPlugin && window.TXGame1EraserPlugin.onComplete;
    if (typeof cb === 'function') { try { cb(payload); } catch (e) {} }
  }

  function currentTool() {
    try { return window.EN10 && window.EN10.S ? window.EN10.S.tool : ''; } catch (e) { return ''; }
  }

  function canUseCanvas() {
    try {
      var S = window.EN10.S;
      return S && S.mode === 'whiteboard' && !S.narrow;
    } catch (e) { return false; }
  }

  /* 在 game1 的白板插件页面内隐藏唐熙外壳右侧三个悬浮按钮（不改 game1/外壳文件） */
  var SHELL_HIDE_STYLE_ID = 'tx-eraser-plugin-hide-shell-btns';
  var shellHideDocs = [];
  function findShellDocs() {
    var docs = [], w = window;
    for (var i = 0; i < 6; i++) {
      var p;
      try { p = w.parent; } catch (e) { break; }
      if (!p || p === w) break;
      w = p;
      try {
        var d = w.document;
        if (d && (d.getElementById('saveHandle') || d.getElementById('checkHandle') || d.getElementById('txQuitBtn'))) {
          docs.push(d);
        }
      } catch (e) { break; }
    }
    return docs;
  }
  function hideShellButtons() {
    var docs = findShellDocs();
    for (var i = 0; i < docs.length; i++) {
      var d = docs[i];
      try {
        if (!d.getElementById(SHELL_HIDE_STYLE_ID)) {
          var st = d.createElement('style');
          st.id = SHELL_HIDE_STYLE_ID;
          st.textContent = '#saveHandle,#checkHandle,#txQuitBtn{display:none!important;}';
          (d.head || d.documentElement).appendChild(st);
          if (shellHideDocs.indexOf(d) < 0) shellHideDocs.push(d);
        }
      } catch (e) {}
    }
  }
  function restoreShellButtons() {
    for (var i = 0; i < shellHideDocs.length; i++) {
      try {
        var d = shellHideDocs[i];
        var st = d.getElementById(SHELL_HIDE_STYLE_ID);
        if (st && st.parentNode) st.parentNode.removeChild(st);
      } catch (e) {}
    }
    shellHideDocs = [];
  }
  window.addEventListener('pagehide', restoreShellButtons);
  window.addEventListener('beforeunload', restoreShellButtons);
  window.addEventListener('unload', restoreShellButtons);

  function bindEraseTracking() {
    var D = window.EN10 && window.EN10.D;
    if (!D || !D.canvas) return;
    var canvas = D.canvas;

    canvas.addEventListener('pointerdown', function (e) {
      if (!hostEnabled || completed) return;
      if (currentTool() === 'eraser' && canUseCanvas()) {
        activePointers[e.pointerId != null ? e.pointerId : 'mouse'] = true;
        setActive(true);
      }
    }, true);

    /* 多点同时擦除时，只要还有任意一根橡皮指针按在画布上就继续计时；
       抬起其中一根不会暂停，只有全部抬起才暂停（累计不清零） */
    function endPointer(e) {
      if (!hostEnabled || completed || !active) return;
      var pid = e && typeof e.pointerId === 'number' ? e.pointerId : null;
      if (pid != null) {
        if (!activePointers[pid]) return;
        delete activePointers[pid];
        if (Object.keys(activePointers).length > 0) return;
      } else {
        activePointers = {};
      }
      setActive(false);
    }
    window.addEventListener('pointerup', endPointer, true);
    window.addEventListener('pointercancel', endPointer, true);
    window.addEventListener('blur', endPointer);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) endPointer();
    });

    /* 定时检查：按住不放也会累计；切到其他工具只暂停，累计时长不清零 */
    setInterval(function () {
      if (!hostEnabled || completed) return;
      var t = currentTool();
      lastTool = t;
      if (active) {
        if (t !== 'eraser' || !canUseCanvas()) {
          activePointers = {};
          setActive(false);
          return;
        }
        if (totalMs() >= THRESHOLD) complete();
      }
    }, 200);
  }

  /* ---------- 初始板书/图画 ---------- */
  function getLogicalSize() {
    var D = window.EN10.D;
    var r = D.app.getBoundingClientRect();
    var w = parseFloat(D.canvas.style.width);
    var h = parseFloat(D.canvas.style.height);
    if (!w || !h) w = r.width || 1600;
    if (!h) h = r.height || 900;
    return { w: w, h: h };
  }

  function loadPreset() {
    return fetch(MANIFEST_URL, { cache: 'no-store' })
      .then(function (res) { if (!res.ok) throw new Error('manifest HTTP ' + res.status); return res.json(); })
      .then(function (man) {
        var S = window.EN10.S;
        var D = window.EN10.D;
        S.mode = 'whiteboard';
        S.pageIdx = 0;
        if (!S.pages || !S.pages.length) S.pages = [{ bg: '#0F261E', elements: [] }];
        S.pages[0].bg = man.bg || '#0F261E';
        var els = S.pages[0].elements;
        var size = getLogicalSize();
        var baseW = man.baseWidth || 1600;
        var baseH = man.baseHeight || 900;
        var scale = Math.min(size.w / baseW, size.h / baseH);
        var ox = (size.w - baseW * scale) / 2;
        var oy = (size.h - baseH * scale) / 2;

        var jobs = (man.items || []).map(function (it) {
          return new Promise(function (resolve) {
            var src = resolveAsset(it.src);
            var img = new Image();
            img.decoding = 'async';
            img.onload = function () {
              var el = {
                type: 'image',
                img: img,
                src: src,
                x: ox + it.x * scale,
                y: oy + it.y * scale,
                w: it.w * scale,
                h: it.h * scale,
                name: labelFor(it.src)
              };
              presetTemplates.push({ src: src, x: el.x, y: el.y, w: el.w, h: el.h, name: el.name });
              els.push(el);
              window.EN10.invalidateInk();
              window.EN10.redraw();
              resolve(true);
            };
            img.onerror = function () { resolve(false); };
            img.src = src;
          });
        });

        return Promise.all(jobs).then(function () {
          window.EN10.updateBg();
          window.EN10.invalidateInk();
          window.EN10.resetHistory();
          window.EN10.redraw();
          window.EN10.setActiveTool('eraser');
          lastTool = currentTool();
          resetEraseRun();
          sceneReady = true;
          post({ type: 'ready', enabled: hostEnabled, preset: 'eraser1' });
        });
      })
      .catch(function (err) {
        sceneReady = true;
        post({ type: 'ready', enabled: hostEnabled, preset: 'eraser1', error: String(err && err.message || err) });
        if (window.EN10 && window.EN10.toast) window.EN10.toast('板书资源加载失败，请刷新重试', 'fa-exclamation-triangle');
      });
  }

  function rebuildPresetElements() {
    var S = window.EN10.S;
    if (!S || !presetTemplates.length) return;
    var els = [];
    presetTemplates.forEach(function (tpl) {
      var img = new Image();
      img.src = tpl.src;
      els.push({ type: 'image', img: img, src: tpl.src, x: tpl.x, y: tpl.y, w: tpl.w, h: tpl.h, name: tpl.name });
    });
    S.mode = 'whiteboard';
    S.pageIdx = 0;
    S.pages[0].bg = '#0F261E';
    S.pages[0].elements = els;
    window.EN10.updateBg();
    window.EN10.invalidateInk();
    window.EN10.resetHistory();
    window.EN10.redraw();
    window.EN10.setActiveTool('eraser');
    lastTool = currentTool();
    resetEraseRun();
  }

  function enableFromGame1() {
    var was = hostEnabled;
    hostEnabled = true;
    if (!was) resetEraseRun();
    post({ type: 'enabled' });
    return true;
  }

  function resetBoard() {
    active = false;
    resumeAt = 0;
    accumulated = 0;
    lastUpAt = 0;
    completed = false;
    rebuildPresetElements();
  }

  window.addEventListener('message', function (e) {
    var data = e.data || {};
    if (data.source === 'game1-eraser-host' && (data.type === 'enable' || data.type === 'init')) {
      enableFromGame1();
      return;
    }
    if (data.source !== 'tx-eraser-plugin-host') return;
    if (data.type === 'enable' || data.type === 'init') { enableFromGame1(); return; }
    if (data.type === 'reset' || data.type === 'open') { resetBoard(); return; }
  });

  function exitToHost() {
    var fe = null;
    try { fe = window.frameElement; } catch (e) {}
    if (!fe || !fe.parentNode) return false;
    try { restoreShellButtons(); } catch (e) {}
    try {
      if (window.parent && window.parent !== window) {
        var host = window.parent;
        var story = host.STORY;
        var prev = '';
        if (host.state && host.state.node && story && story.nodes) {
          var cur = host.state.node;
          var keys = Object.keys(story.nodes);
          for (var i = 0; i < keys.length; i++) {
            var n = story.nodes[keys[i]];
            if (n && n.type === 'choice' && Array.isArray(n.choices)) {
              for (var j = 0; j < n.choices.length; j++) {
                if (n.choices[j] && n.choices[j].next === cur) { prev = keys[i]; break; }
              }
            }
            if (prev) break;
          }
        }
        if (!prev && story && story.nodes && story.nodes.n_wipe_choice) prev = 'n_wipe_choice';
        if (prev && typeof host.go === 'function') host.go(prev);
        host.postMessage({ source: 'tx-eraser-plugin', type: 'exit' }, '*');
      }
    } catch (e) {}
    try {
      fe.parentNode.removeChild(fe);
      return true;
    } catch (e) { return false; }
  }

  window.TXGame1EraserPlugin = {
    enableFromGame1: enableFromGame1,
    exitToHost: exitToHost,
    stop: function () {
      active = false;
      resumeAt = 0;
      hostEnabled = false;
      resetEraseRun();
    },
    start: function () { return true; },
    reset: resetBoard,
    getState: function () {
      var S = window.EN10 && window.EN10.S;
      return {
        enabled: hostEnabled,
        connected: sceneReady,
        completed: completed,
        active: !!active,
        continuousMs: Math.round(totalMs()),
        thresholdMs: THRESHOLD,
        tool: S ? S.tool : '',
        page: S ? S.pageIdx + 1 : 1,
        pages: S && S.pages ? S.pages.length : 1
      };
    },
    onComplete: null
  };

  /* 不使用上游仓库的静默更新弹窗，避免游戏中弹出无关更新提示 */
  if (window.EN10Update) window.EN10Update.checkSilently = function () {};

  if (!window.EN10 || !window.EN10.D || !window.EN10.D.canvas) return;

  hideShellButtons();
  bindEraseTracking();
  loadPreset();
  post({ type: 'boot', enabled: hostEnabled });
})();