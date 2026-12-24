/* 启动检测更新：读取远程版本清单，发现新版在右下角提示 */
(function () {
  var DEFAULT_REMOTE = [
    'https://tangxi99-download.pages.dev/kuaijie-version.json',
    'https://gh-proxy.com/https://raw.githubusercontent.com/pjq46/laughing-octo-fiesta/board-update/kuaijie-version.json',
    'https://cdn.jsdelivr.net/gh/pjq46/laughing-octo-fiesta@board-update/kuaijie-version.json',
    'https://raw.githubusercontent.com/pjq46/laughing-octo-fiesta/board-update/kuaijie-version.json'
  ];
  var LAST_KEY = 'kuaijie_update_checked_at';
  var VER_KEY = 'kuaijie_update_checked_ver';
  var INTERVAL = 6 * 3600 * 1000;
  var current = null;
  var shown = false;
  var CONFIG = null;
  var NOTICE_KEY = 'kuaijie_notice_seen';

  function loadConfig() {
    if (CONFIG) return Promise.resolve(CONFIG);
    return getJSON('kj-config.json?' + Date.now(), 5000)
      .then(function (c) { CONFIG = c || {}; return CONFIG; })
      .catch(function () { CONFIG = {}; return CONFIG; });
  }

  function remoteList() {
    var u = CONFIG && CONFIG.update && CONFIG.update.manifestUrls;
    if (Array.isArray(u) && u.length) return u;
    return DEFAULT_REMOTE;
  }

  function intervalMs() {
    var h = CONFIG && CONFIG.update && CONFIG.update.intervalHours;
    h = Number(h);
    if (!h || h <= 0) return INTERVAL;
    return Math.min(h, 72) * 3600 * 1000;
  }

  function noticeCard(n) {
    var old = document.getElementById('kj-notice-card');
    if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'kj-notice-card';
    d.style.cssText = 'position:fixed;right:24px;bottom:96px;z-index:99997;width:320px;max-width:44vw;background:rgba(22,30,42,.97);border:1px solid rgba(255,255,255,.14);border-left:3px solid #2DC360;border-radius:14px;padding:14px 16px;color:#eaf0f7;box-shadow:0 16px 40px rgba(0,0,0,.45);font-family:inherit;text-align:left;pointer-events:auto';
    var up = document.getElementById('kj-update-card');
    if (up) {
      var uh = up.getBoundingClientRect().height || 150;
      d.style.bottom = (96 + uh + 10) + 'px';
    }
    d.innerHTML = '<b style="display:block;font-size:12px;color:#7FE3A3;margin-bottom:6px;letter-spacing:.5px">公告</b>' +
      '<p style="margin:0 0 10px;color:#dbe6f2;font-size:13px;line-height:1.55;white-space:pre-wrap"></p>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end">' +
      '<button id="kj-notice-ok" style="border:0;border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer;background:rgba(255,255,255,.1);color:#cfd9e6;font-family:inherit">知道了</button>' +
      '<button id="kj-notice-go" style="border:0;border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer;background:#2DC360;color:#04121f;font-weight:600;font-family:inherit;display:none">查看详情</button></div>';
    d.querySelector('p').textContent = String(n.text || '');
    if (n.url) {
      var go = d.querySelector('#kj-notice-go');
      go.style.display = 'inline-block';
      go.onclick = function () { openDownload({ downloadPage: n.url }); d.remove(); };
    }
    d.querySelector('#kj-notice-ok').onclick = function () { d.remove(); };
    (document.body || document.documentElement).appendChild(d);
    var vv = window.visualViewport;
    var vw = (vv && vv.width) ? Math.min(vv.width, window.innerWidth) : window.innerWidth;
    var r = d.getBoundingClientRect();
    if (r.right > vw - 8) {
      d.style.right = 'auto';
      d.style.left = Math.max(8, vw - r.width - 24) + 'px';
    }
  }

  function maybeNotice() {
    var n = CONFIG && CONFIG.notice;
    if (!n || !n.text) return;
    var id = String(n.id || n.text).slice(0, 80);
    var seen = '';
    try { seen = localStorage.getItem(NOTICE_KEY) || ''; } catch (e) {}
    if (seen === id && !n.force) return;
    try { localStorage.setItem(NOTICE_KEY, id); } catch (e) {}
    setTimeout(function () { noticeCard(n); }, 4000);
  }

  function cmp(a, b) {
    var pa = String(a || '').replace(/^v/i, '').split(/[.\-+]/).map(function (x) { return parseInt(x, 10) || 0; });
    var pb = String(b || '').replace(/^v/i, '').split(/[.\-+]/).map(function (x) { return parseInt(x, 10) || 0; });
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i++) {
      var x = pa[i] || 0, y = pb[i] || 0;
      if (x > y) return 1;
      if (x < y) return -1;
    }
    return 0;
  }

  function getJSON(url, ms) {
    var ctrl = new AbortController();
    var to = setTimeout(function () { ctrl.abort(); }, ms || 7000);
    return fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then(function (r) { clearTimeout(to); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { clearTimeout(to); throw e; });
  }

  function localVersion() {
    if (current) return Promise.resolve(current);
    return getJSON('version.json?' + Date.now(), 4000)
      .then(function (j) { current = (j && j.version) || '0.0.0'; return current; })
      .catch(function () { current = window.__KJ_VERSION__ || (window.EN10_CONFIG && window.EN10_CONFIG.version) || '0.0.0'; return current; });
  }

  function openDownload(info) {
    var forced = CONFIG && CONFIG.update && CONFIG.update.downloadPage;
    var url = (forced && String(forced).trim()) || info.downloadPage || info.url || '';
    if (!url) return;
    if (window.txOpenUrl) window.txOpenUrl(url);
    else window.open(url, '_blank', 'noopener');
  }

  /* 点「立即下载」→ 交给内置下载器（kjdl.exe）在后台拉更新包，
     拉完由主进程以 /S 静默启动更新包，白板自动重启到新版。
     没有内置下载器的老版本仍然退回打开网页下载。 */
  var progBound = false;

  /* 更新装完后清掉「上次检查时间」，重启到新版本后能立刻检查下一次更新 */
  function clearChecked() {
    try { localStorage.removeItem(LAST_KEY); localStorage.removeItem(VER_KEY); } catch (e) {}
  }

  function bindProgress() {
    if (progBound || !window.kjUpdater || !window.kjUpdater.onProgress) return;
    progBound = true;
    window.kjUpdater.onProgress(function (d) {
      var el = document.getElementById('kj-update-tip');
      if (!el) return;
      if (d && (d.phase === 'install' || d.phase === 'ready')) { el.textContent = '下载完成，等待确认安装…'; return; }
      var mb = ((d && d.got) || 0) / 1048576;
      var all = (d && d.total) ? ' / ' + (d.total / 1048576).toFixed(1) + ' MB' : '';
      el.textContent = '正在下载 ' + mb.toFixed(1) + ' MB' + all;
    });
  }

  function startUpdate(info, cardEl) {
    var forced = CONFIG && CONFIG.update && CONFIG.update.downloadPage;
    var url = (forced && String(forced).trim()) || info.downloadPage || info.url || '';
    if (!url) return;
    var btn = cardEl.querySelector('#kj-update-go');
    var tip = cardEl.querySelector('#kj-update-tip');

    if (!window.kjUpdater || !window.kjUpdater.download) {
      openDownload(info);
      cardEl.remove();
      return;
    }

    cardEl.__busy = true;
    if (btn) { btn.disabled = true; btn.textContent = '下载中…'; btn.style.opacity = '.65'; }
    if (tip) tip.textContent = '正在下载 0.0 MB';
    bindProgress();

    var fail = function (msg) {
      if (btn) { btn.disabled = false; btn.textContent = '重试下载'; btn.style.opacity = '1'; }
      if (tip) tip.textContent = '下载失败：' + msg + '。可重试，或到下载页手动安装。';
      cardEl.__busy = false;
    };

    var doInstall = function () {
      if (btn) { btn.disabled = true; btn.textContent = '安装中…'; btn.style.opacity = '.65'; }
      if (tip) tip.textContent = '正在关闭白板并安装，完成后会自动重启…';
      try {
        window.kjUpdater.install().then(function (r) {
          if (!r || !r.ok) {
            if (btn) { btn.disabled = false; btn.textContent = '重试安装'; btn.style.opacity = '1'; }
            if (tip) tip.textContent = '启动安装失败：' + String((r && r.error) || '未知错误') + '。';
          } else {
            clearChecked();
          }
        }).catch(function (e) {
          if (btn) { btn.disabled = false; btn.textContent = '重试安装'; btn.style.opacity = '1'; }
          if (tip) tip.textContent = '启动安装失败：' + String(e && e.message || e) + '。';
        });
      } catch (e) {
        if (btn) { btn.disabled = false; btn.textContent = '重试安装'; btn.style.opacity = '1'; }
        if (tip) tip.textContent = '启动安装失败：' + String(e && e.message || e) + '。';
      }
    };

    try {
      window.kjUpdater.download({ url: url, size: Number(info.size) || 0, version: info.version || '' }).then(function (r) {
        if (r && r.ok) {
          if (r.installing) {
            clearChecked();
            if (btn) { btn.disabled = true; btn.textContent = '安装中…'; btn.style.opacity = '.65'; }
            if (tip) tip.textContent = '正在静默安装，白板会自动重启…';
            return;
          }
          if (btn) {
            btn.disabled = false;
            btn.textContent = '立即安装';
            btn.style.opacity = '1';
            btn.onclick = doInstall;
          }
          if (tip) tip.textContent = '下载完成（' + (((r && r.size) || 0) / 1048576).toFixed(1) + ' MB），已取消安装。点「立即安装」可继续。';
        } else {
          fail(String((r && r.error) || '未知错误'));
        }
      }).catch(function (e) { fail(String(e && e.message || e)); });
    } catch (e) { fail(String(e && e.message || e)); }
  }

  function card(info, cur) {
    var notes = String(info.notes || info.message || '本次更新包含体验与稳定性改进。');
    var old = document.getElementById('kj-update-card');
    if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'kj-update-card';
    d.style.cssText = 'position:fixed;right:24px;bottom:96px;z-index:99997;width:320px;max-width:44vw;background:rgba(22,30,42,.97);border:1px solid rgba(255,255,255,.14);border-left:3px solid #4c9bff;border-radius:14px;padding:14px 16px;color:#eaf0f7;box-shadow:0 16px 40px rgba(0,0,0,.45);font-family:inherit;text-align:left;pointer-events:auto';
    d.innerHTML = '<b style="display:block;font-size:12px;color:#8fc2ff;margin-bottom:6px;letter-spacing:.5px">软件更新</b>' +
      '<h5 style="margin:0 0 6px;font-size:15px;font-weight:600">发现新版本 ' + String(info.version) + '</h5>' +
      '<p style="margin:0 0 10px;color:#a9b8ca;font-size:12px;line-height:1.5;max-height:84px;overflow:auto;white-space:pre-wrap"></p>' +
      '<p id="kj-update-tip" style="margin:0 0 8px;color:#8fc2ff;font-size:12px;line-height:1.4;min-height:1em"></p>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end">' +
      '<button id="kj-update-later" style="border:0;border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer;background:rgba(255,255,255,.1);color:#cfd9e6;font-family:inherit">稍后</button>' +
      '<button id="kj-update-go" style="border:0;border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer;background:#4c9bff;color:#04121f;font-weight:600;font-family:inherit">立即下载</button></div>';
    d.querySelector('p').textContent = '当前 ' + cur + '\n' + notes;
    (document.body || document.documentElement).appendChild(d);
    var vv = window.visualViewport;
    var vw = (vv && vv.width) ? Math.min(vv.width, window.innerWidth) : window.innerWidth;
    var r = d.getBoundingClientRect();
    if (r.right > vw - 8) {
      d.style.right = 'auto';
      d.style.left = Math.max(8, vw - r.width - 24) + 'px';
    }
    d.querySelector('#kj-update-later').onclick = function () { d.remove(); };
    d.querySelector('#kj-update-go').onclick = function () { startUpdate(info, d); };
    setTimeout(function () { if (d.__busy) return; try { d.style.transition = 'opacity .4s'; d.style.opacity = '0.0'; } catch (e) {} }, 20000);
    setTimeout(function () { if (d.__busy) return; try { d.remove(); } catch (e) {} }, 20600);
  }

  function fetchBest(list) {
    var tasks = list.map(function (u) {
      return getJSON(u + (u.indexOf('?') < 0 ? '?t=' + Date.now() : ''), 8000).catch(function () { return null; });
    });
    return Promise.all(tasks).then(function (res) {
      var best = null;
      res.forEach(function (info) {
        if (!info || !info.version) return;
        if (!best || cmp(info.version, best.version) > 0) best = info;
      });
      return best;
    });
  }

  function check(force) {
    window.__KJ_UPDATE_STATUS__ = 'checking';
    return loadConfig().then(function () { return localVersion(); }).then(function (cur) {
      return fetchBest(remoteList()).then(function (info) {
        if (!info) { window.__KJ_UPDATE_STATUS__ = 'error'; return false; }
        if (cmp(info.version, cur) > 0) {
          if (!shown) { shown = true; card(info, cur); }
          window.__KJ_LATEST__ = info;
          window.__KJ_UPDATE_STATUS__ = 'update';
          return true;
        }
        window.__KJ_UPDATE_STATUS__ = 'latest';
        return false;
      });
    }).catch(function () { window.__KJ_UPDATE_STATUS__ = 'error'; return false; });
  }

  function auto() {
    try { if (navigator.onLine === false) return; } catch (e) {}
    loadConfig().then(function () {
      return localVersion().then(function (cur) {
        var last = 0, lastVer = '';
        try {
          last = +(localStorage.getItem(LAST_KEY) || 0);
          lastVer = localStorage.getItem(VER_KEY) || '';
        } catch (e) {}
        /* 节流只在「同一版本」内生效；客户端版本变了（刚用更新包装完）就立即检查，避免下一次更新不提示 */
        if (last && Date.now() - last < intervalMs() && lastVer === cur) { maybeNotice(); return; }
        try {
          localStorage.setItem(LAST_KEY, String(Date.now()));
          localStorage.setItem(VER_KEY, String(cur));
        } catch (e) {}
        setTimeout(function () {
          var done = function () { maybeNotice(); };
          check(false).then(done, done);
        }, 2500);
      });
    }).catch(function () { maybeNotice(); });
  }

  /* 接管原「关于 → 检查更新」，让它查我们的清单 */
  window.EN10Update = {
    checkSilently: auto,
    checkManually: function () { shown = false; return check(true); },
    compare: cmp,
    _last: null
  };

  document.addEventListener('DOMContentLoaded', auto);
  if (document.readyState === 'complete' || document.readyState === 'interactive') auto();
})();
