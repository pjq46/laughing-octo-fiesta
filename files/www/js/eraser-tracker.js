/* ============================================================
   外传1 · 擦黑板插件支持：统计“连续使用橡皮”的时长
   数据通过本地 19010 服务 /__tx/eraser-state 提供给 game1 插件轮询
   仅当 game1 插件正在运行（向 /__tx/eraser-plugin 发送心跳）时才会计时；
   插件未运行或退出后自动停止并清零，不记录任何橡皮时长。
   ============================================================ */
(function () {
  'use strict';
  if (window.TXEraserTracker) return;

  var THRESHOLD = 60000;   // 连续使用橡皮满 60 秒算完成
  var GRACE = 1200;        // 保留字段兼容旧快照；点击别处/松手不清零
  var active = false;
  var resumeAt = 0;
  var accumulated = 0;
  var lastUpAt = 0;
  var completed = false;
  var completedAt = 0;
  var releaseNeeded = false;
  var sessionId = 1;
  var lastPostedAt = 0;
  var lastPostedBody = '';
  var pluginEnabled = false;
  var pluginStatusBusy = false;
  var pluginLastCheck = 0;
  var lastClientId = '';
  var minimizePending = false;
  var closeTimer = null;

  function now() { return performance.now(); }
  function totalMs() {
    if (completed) return Math.max(accumulated, THRESHOLD);
    return accumulated + (active ? Math.max(0, now() - resumeAt) : 0);
  }
  function snapshot() {
    return {
      active: active,
      continuousMs: Math.round(totalMs()),
      thresholdMs: THRESHOLD,
      graceMs: GRACE,
      completed: completed,
      completedAt: completedAt,
      sessionId: sessionId,
      updatedAt: Date.now()
    };
  }
  function post(force) {
    var t = Date.now();
    if (!force && t - lastPostedAt < 250) return;
    var snap = snapshot();
    var body = JSON.stringify(snap);
    if (!force && body === lastPostedBody && t - lastPostedAt < 1000) return;
    lastPostedAt = t;
    lastPostedBody = body;
    try {
      fetch('/__tx/eraser-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        cache: 'no-store',
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }
  function clearLocalState() {
    active = false;
    resumeAt = 0;
    accumulated = 0;
    lastUpAt = 0;
    completed = false;
    completedAt = 0;
    releaseNeeded = false;
    sessionId++;
  }
  function closeEraserScene() {
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    try {
      if (window.TXEraserScene && typeof window.TXEraserScene.close === 'function') window.TXEraserScene.close();
    } catch (e) {}
  }
  function scheduleCloseEraserScene() {
    if (closeTimer) return;
    closeTimer = setTimeout(function () {
      closeTimer = null;
      closeEraserScene();
    }, 600);
  }
  /* 擦满 60 秒后先删掉临时场景页，再把白板最小化回到唐熙 game1 继续剧情 */
  function minimizeAfterComplete() {
    if (minimizePending) return;
    minimizePending = true;
    setTimeout(function () {
      minimizePending = false;
      closeEraserScene();
      try {
        if (window.easynote) {
          if (typeof window.easynote.minimizeToHost === 'function') window.easynote.minimizeToHost();
          else if (typeof window.easynote.minimize === 'function') window.easynote.minimize();
        }
      } catch (e) {}
    }, 450);
  }
  /* 白板左侧菜单「退出」在擦黑板模式下调用：通知启动器回退到选择节点，然后最小化 */
  function requestExit() {
    try {
      fetch('/__tx/eraser-exit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }
  function checkPluginStatus() {
    if (pluginStatusBusy) return;
    pluginLastCheck = now();
    pluginStatusBusy = true;
    try {
      fetch('/__tx/eraser-plugin', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        pluginStatusBusy = false;
        var en = !!(d && d.ok && d.active);
        var cid = String((d && d.clientId) || '');
        var clientChanged = !!(en && cid && lastClientId && cid !== lastClientId);
        if (en !== pluginEnabled || clientChanged) {
          pluginEnabled = en;
          if (!en || clientChanged) {
            var hadState = active || completed || accumulated > 0;
            clearLocalState();
            if (hadState) post(true);
          }
          if (!en) scheduleCloseEraserScene();
        }
        lastClientId = en ? cid : '';
      }).catch(function () {
        pluginStatusBusy = false;
        if (pluginEnabled) {
          pluginEnabled = false;
          lastClientId = '';
          var hadState = active || completed || accumulated > 0;
          clearLocalState();
          if (hadState) post(true);
          scheduleCloseEraserScene();
        }
      });
    } catch (e) { pluginStatusBusy = false; }
  }
  setInterval(checkPluginStatus, 300);
  setInterval(function () {
    if (pluginEnabled && now() - pluginLastCheck > 280) checkPluginStatus();
  }, 120);
  checkPluginStatus();

  function tick() {
    if (!pluginEnabled) {
      if (active || completed || accumulated > 0) {
        clearLocalState();
        post(true);
      }
      return;
    }
    var t = now();
    if (active && totalMs() >= THRESHOLD && !completed) {
      completed = true;
      completedAt = Date.now();
      accumulated = THRESHOLD;
      active = false;
      resumeAt = 0;
      lastUpAt = t;
      releaseNeeded = true;
      post(true);
      minimizeAfterComplete();
      return;
    }
    post(false);
  }
  setInterval(tick, 100);

  function setActive(on) {
    on = !!on;
    if (!pluginEnabled) return;
    if (completed && releaseNeeded) {
      if (!on) releaseNeeded = false;
      if (!on) post(true);
      return;
    }
    if (on === active) {
      if (on) post(false);
      return;
    }
    var t = now();
    if (on) {
      if (completed) {
        completed = false;
        completedAt = 0;
        accumulated = 0;
        lastUpAt = 0;
        sessionId++;
      }
      active = true;
      resumeAt = t;
      lastUpAt = 0;
    } else {
      if (active) accumulated += Math.max(0, t - resumeAt);
      active = false;
      resumeAt = 0;
      lastUpAt = t;
      if (accumulated >= THRESHOLD && !completed) {
        accumulated = THRESHOLD;
        completed = true;
        completedAt = Date.now();
        releaseNeeded = false;
        minimizeAfterComplete();
      }
    }
    post(true);
  }

  function interrupt() {
    /* 切到其他工具：如果还没完成，直接中断连续计时 */
    if (!pluginEnabled) return;
    if (completed) return;
    if (active) accumulated += Math.max(0, now() - resumeAt);
    active = false;
    resumeAt = 0;
    accumulated = 0;
    lastUpAt = 0;
    sessionId++;
    post(true);
  }

  function reset() {
    if (!pluginEnabled) return;
    active = false;
    resumeAt = 0;
    accumulated = 0;
    lastUpAt = 0;
    completed = false;
    completedAt = 0;
    releaseNeeded = false;
    sessionId++;
    post(true);
  }

  function setThreshold(ms) {
    var v = Number(ms);
    if (v > 0 && v <= 3600000) THRESHOLD = Math.round(v);
    post(true);
  }

  window.TXEraserTracker = {
    setActive: setActive,
    interrupt: interrupt,
    reset: reset,
    setThreshold: setThreshold,
    requestExit: requestExit,
    snapshot: snapshot,
    isActive: function () { return active; },
    isPluginEnabled: function () { return pluginEnabled; },
    getThreshold: function () { return THRESHOLD; }
  };
  post(true);
})();
