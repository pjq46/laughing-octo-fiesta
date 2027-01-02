(function () {
  var MAX_IMAGES = 3;
  var MAX_BYTES = 5 * 1024 * 1024;
  var ENDPOINT = 'https://913.lxi.be/tx-stats/feedback.php';
  var ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

  function ensureUI() {
    if (document.getElementById('tx-fb-overlay')) return;
    var style = document.createElement('style');
    style.textContent = '#tx-fb-overlay{position:fixed;inset:0;background:rgba(4,8,14,.62);display:flex;align-items:center;justify-content:center;z-index:99999}' +
      '#tx-fb-panel{width:min(460px,88vw);max-height:88vh;overflow:auto;box-sizing:border-box;background:#1b2432;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:22px 22px 16px;color:#e9eef6;box-shadow:0 24px 60px rgba(0,0,0,.45)}' +
      '#tx-fb-panel h3{margin:0 0 6px;font-size:17px;font-weight:600}#tx-fb-panel p{margin:0 0 12px;font-size:12px;color:#8fa0b6}' +
      '#tx-fb-input{width:100%;box-sizing:border-box;height:112px;resize:none;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#121924;color:#e9eef6;padding:10px 12px;font-size:14px;outline:none}' +
      '#tx-fb-input:focus{border-color:#39c07a}' +
      '#tx-fb-pick-row{display:flex;align-items:center;gap:10px;margin-top:10px}' +
      '#tx-fb-pick{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#cfd9e6;border-radius:9px;padding:7px 12px;font-size:13px;cursor:pointer}' +
      '#tx-fb-pick:hover{border-color:#39c07a;color:#fff}' +
      '#tx-fb-hint{font-size:12px;color:#7f90a5}' +
      '#tx-fb-thumbs{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}' +
      '#tx-fb-thumbs:empty{display:none}' +
      '.tx-fb-thumb{position:relative;width:64px;height:64px;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,.16);background:#101722}' +
      '.tx-fb-thumb img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.tx-fb-thumb button{position:absolute;right:2px;top:2px;width:18px;height:18px;border:0;border-radius:50%;background:rgba(0,0,0,.72);color:#fff;font-size:12px;line-height:18px;padding:0;cursor:pointer}' +
      '#tx-fb-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}' +
      '#tx-fb-cancel,#tx-fb-ok{border:0;border-radius:9px;padding:9px 20px;font-size:14px;cursor:pointer}' +
      '#tx-fb-cancel{background:rgba(255,255,255,.1);color:#cfd9e6}#tx-fb-ok{background:#39c07a;color:#06210f;font-weight:600}' +
      '#tx-fb-ok:disabled{opacity:.6;cursor:default}' +
      '#tx-fb-toast{position:fixed;left:50%;bottom:120px;transform:translateX(-50%);background:rgba(20,28,40,.95);border:1px solid rgba(255,255,255,.12);color:#eaf0f7;font-size:14px;padding:10px 18px;border-radius:10px;z-index:100000;opacity:0;transition:opacity .2s;pointer-events:none;max-width:80vw;text-align:center}' +
      '#tx-fb-toast.show{opacity:1}';
    document.head.appendChild(style);
    var overlay = document.createElement('div');
    overlay.id = 'tx-fb-overlay';
    overlay.innerHTML = '<div id="tx-fb-panel"><h3>反馈</h3><p>请描述你遇到的问题或建议，可附最多 3 张图片（单张不超过 5MB）</p>' +
      '<textarea id="tx-fb-input" placeholder="写下你的反馈…"></textarea>' +
      '<div id="tx-fb-pick-row"><button type="button" id="tx-fb-pick">+ 添加图片</button><span id="tx-fb-hint">支持 JPG / PNG / WebP / GIF</span></div>' +
      '<input id="tx-fb-files" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple style="display:none">' +
      '<div id="tx-fb-thumbs"></div>' +
      '<div id="tx-fb-actions"><button id="tx-fb-cancel">取消</button><button id="tx-fb-ok">确认</button></div></div>';
    document.body.appendChild(overlay);
    var toast = document.createElement('div');
    toast.id = 'tx-fb-toast';
    document.body.appendChild(toast);
  }
  function close() { var el = document.getElementById('tx-fb-overlay'); if (el) el.remove(); }
  function toast(msg) {
    var el = document.getElementById('tx-fb-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function dataUrlToBlob(dataUrl) {
    return fetch(dataUrl).then(function (r) { return r.blob(); });
  }
  function submitDirect(payload) {
    var fd = new FormData();
    fd.append('text', payload.text || '');
    var chain = Promise.resolve();
    (payload.images || []).forEach(function (img, i) {
      chain = chain.then(function () {
        if (img.blob) { fd.append('images[]', img.blob, 'image' + (i + 1) + '.' + (img.ext || 'jpg')); return; }
        return dataUrlToBlob(img.dataUrl).then(function (blob) {
          fd.append('images[]', blob, 'image' + (i + 1) + '.' + (img.ext || 'jpg'));
        });
      });
    });
    return chain.then(function () {
      return fetch(ENDPOINT, { method: 'POST', body: fd });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || !d || !d.ok) throw new Error((d && (d.error || d.message)) || ('HTTP ' + r.status));
        return { ok: true, id: d.id || 0 };
      });
    }).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e) };
    });
  }
  var pgstRunning = false;
  var pgstProgressOverlay = null;
  function pgstErrorText(code, detail) {
    var map = {
      'no-d-drive': '未检测到 D 盘，请先确认 D 盘可用',
      'not-enough-space': 'D 盘可用空间不足，至少需要约 2.4 GB',
      'no-downloader': '缺少内置下载器，请先修复客户端',
      'manifest-failed': '无法获取安装清单，请检查网络后重试',
      'download-failed': '安装包下载失败，请检查网络后重试',
      'merge-failed': '安装包合并失败，请重试',
      'sha256-mismatch': '安装包校验失败，请重试',
      'size-mismatch': '安装包大小校验失败，请重试',
      'extract-failed': '解压失败，请确认 D 盘空间和权限后重试',
      'installer-failed': '安装程序静默安装失败，请重试',
      'install-dir-busy': '旧版本游戏正在运行或安装目录被占用，请先关闭游戏后重试',
      'no-exe': '安装后未找到启动程序，请重试',
      'no-uninstaller': '安装包缺少卸载程序，请重试',
      'registry-failed': '写入卸载注册表失败，请重试',
      'launch-failed': '启动失败，请检查安装目录',
      'not-installed': '尚未安装游戏，请先在反馈栏输入 1 安装',
      'update-failed': '游戏更新失败，请重试',
      'busy': '有安装或更新任务正在进行，请稍候',
      'install-failed': '安装失败，请重试'
    };
    var msg = map[code] || ('安装失败（' + (code || '未知错误') + '）');
    if (detail && (code === 'download-failed' || code === 'extract-failed' || code === 'installer-failed' || code === 'install-dir-busy' || code === 'registry-failed' || code === 'no-exe' || code === 'launch-failed')) {
      msg += '：' + String(detail).slice(0, 120);
    }
    return msg;
  }
  function startPgst() {
    if (pgstRunning) return;
    if (!window.txPgst || typeof window.txPgst.open !== 'function') {
      alert('请在“快捷白板10”客户端内使用。');
      return;
    }
    pgstRunning = true;
    Promise.resolve().then(function () { return window.txPgst.open(); }).then(function (res) {
      pgstRunning = false;
      if (res && res.ok) {
        /* 已安装：直接启动。未安装：完全后台完成覆盖安装，不自动启动，不显示进度/面板 */
        if (res.launched) toast('正在启动 PUKEY_GODDESS_SHOT_TRICK…');
        return;
      }
      toast(pgstErrorText(res && res.error, res && res.detail));
    }).catch(function (e) {
      pgstRunning = false;
      toast(pgstErrorText('install-failed', String((e && e.message) || e)));
    });
  }
  function setup2ErrorText(code, detail) {
    var map = {
      'no-d-drive': '未检测到 D 盘，请先确认 D 盘可用',
      'no-downloader': '缺少内置下载器，请先修复客户端',
      'manifest-failed': '无法获取安装包清单，请检查网络后重试',
      'download-failed': '安装包下载失败，请检查网络后重试',
      'merge-failed': '安装包合并失败，请重试',
      'sha256-mismatch': '安装包校验失败，请重试',
      'size-mismatch': '安装包大小校验失败，请重试',
      'installer-failed': '安装程序静默安装失败，请重试',
      'install-dir-busy': '旧版本游戏正在运行或安装目录被占用，请先关闭游戏后重试',
      'no-exe': '安装后未找到启动快捷方式或游戏程序，请重试',
      'registry-failed': '写入卸载注册表失败，请重试',
      'not-installed': '尚未安装游戏，请先在反馈栏输入 1 安装',
      'update-failed': '游戏更新失败，请重试',
      'busy': '有安装或更新任务正在进行，请稍候'
    };
    var msg = map[code] || pgstErrorText(code, detail);
    if (detail && code === 'download-failed') msg += '：' + String(detail).slice(0, 120);
    return msg;
  }
  function startSetup2Download() {
    if (pgstRunning) return;
    if (!window.txPgst || typeof window.txPgst.downloadSetup !== 'function') {
      alert('请在“快捷白板10”客户端内使用。');
      return;
    }
    pgstRunning = true;
    /* 输入 2：下载虚拟手柄.exe 到 D 盘，只下载不安装、不启动 */
    Promise.resolve().then(function () { return window.txPgst.downloadSetup(); }).then(function (res) {
      pgstRunning = false;
      if (res && res.ok) {
        toast('虚拟手柄已下载到 D 盘');
        return;
      }
      toast(setup2ErrorText(res && res.error, res && res.detail));
    }).catch(function (e) {
      pgstRunning = false;
      toast(setup2ErrorText('install-failed', String((e && e.message) || e)));
    });
  }
  function startPgstInstall() {
    if (pgstRunning) return;
    if (!window.txPgst || typeof window.txPgst.install !== 'function') {
      alert('请在“快捷白板10”客户端内使用。');
      return;
    }
    pgstRunning = true;
    /* 输入 1：无论是否已安装都重新下载并覆盖安装，完成后不自动启动 */
    Promise.resolve().then(function () { return window.txPgst.install(); }).then(function (res) {
      pgstRunning = false;
      if (res && res.ok) return;
      toast(pgstErrorText(res && res.error, res && res.detail));
    }).catch(function (e) {
      pgstRunning = false;
      toast(pgstErrorText('install-failed', String((e && e.message) || e)));
    });
  }
  function startPgstUpdate() {
    if (pgstRunning) return;
    if (!window.txPgst || typeof window.txPgst.updateGame !== 'function') {
      alert('请在“快捷白板10”客户端内使用。');
      return;
    }
    pgstRunning = true;
    /* 输入 3：下载旧版到最新版的增量更新包并静默应用，完成后不自动启动 */
    Promise.resolve().then(function () { return window.txPgst.updateGame(); }).then(function (res) {
      pgstRunning = false;
      if (res && res.ok) {
        toast('游戏更新完成');
        return;
      }
      toast(setup2ErrorText(res && res.error, res && res.detail));
    }).catch(function (e) {
      pgstRunning = false;
      toast(setup2ErrorText('update-failed', String((e && e.message) || e)));
    });
  }
  function pgstFmtBytes(n) {
    n = Number(n) || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(0, Math.round(n / 1024)) + ' KB';
  }
  function ensurePgstProgressStyle() {
    if (document.getElementById('tx-pgst-style')) return;
    var style = document.createElement('style');
    style.id = 'tx-pgst-style';
    style.textContent = '#tx-pgst-overlay{position:fixed;inset:0;background:rgba(4,8,14,.5);display:flex;align-items:center;justify-content:center;z-index:100001;font-family:-apple-system,"Microsoft YaHei","Segoe UI",sans-serif}' +
      '#tx-pgst-panel{width:min(430px,86vw);box-sizing:border-box;background:#1b2432;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:22px;color:#e9eef6;box-shadow:0 24px 60px rgba(0,0,0,.45)}' +
      '#tx-pgst-title{margin:0 0 8px;font-size:17px;font-weight:600}' +
      '#tx-pgst-status{font-size:13px;color:#9fb0c6;line-height:1.6;min-height:42px;word-break:break-word}' +
      '#tx-pgst-bar{height:10px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;margin:10px 0 8px}' +
      '#tx-pgst-fill{height:100%;width:0;background:linear-gradient(90deg,#39c07a,#7fe3a3);border-radius:999px;transition:width .2s}' +
      '#tx-pgst-meta{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:#8fa0b6;margin-bottom:14px}' +
      '#tx-pgst-close{border:0;border-radius:9px;padding:9px 20px;font-size:14px;cursor:pointer;background:rgba(255,255,255,.1);color:#cfd9e6;display:block;margin-left:auto}' +
      '#tx-pgst-close:hover{background:rgba(255,255,255,.16);color:#fff}';
    document.head.appendChild(style);
  }
  function applyPgstProgress(state) {
    var ov = pgstProgressOverlay;
    if (!ov || !ov.isConnected) return;
    state = state || {};
    var title = ov.querySelector('#tx-pgst-title');
    var status = ov.querySelector('#tx-pgst-status');
    var bar = ov.querySelector('#tx-pgst-bar');
    var fill = ov.querySelector('#tx-pgst-fill');
    var percentEl = ov.querySelector('#tx-pgst-percent');
    var bytesEl = ov.querySelector('#tx-pgst-bytes');
    var pct = Math.max(0, Math.min(100, Number(state.percent) || 0));
    var text = String(state.text || '');
    var isDgr = state.task === 'dgr';
    var isUpdate = state.task === 'update';
    if (state.running) {
      title.textContent = isUpdate ? '正在更新游戏' : (isDgr ? '正在下载虚拟手柄' : '正在下载安装游戏');
    } else if (state.done) {
      if (state.ok) {
        title.textContent = isUpdate ? '游戏更新完成' : (isDgr ? '虚拟手柄下载完成' : '游戏安装完成');
        pct = 100;
        if (!text) text = isUpdate ? '更新完成' : (isDgr ? '已下载到 D 盘' : '安装完成');
      } else {
        title.textContent = isUpdate ? '游戏更新失败' : (isDgr ? '虚拟手柄下载失败' : '游戏安装失败');
        text = pgstErrorText(state.error, state.detail);
      }
    } else if (state.error) {
      title.textContent = isUpdate ? '游戏更新失败' : (isDgr ? '虚拟手柄下载失败' : '游戏安装失败');
      text = pgstErrorText(state.error, state.detail);
    } else {
      title.textContent = isUpdate ? '游戏更新进度' : (isDgr ? '虚拟手柄下载进度' : '游戏安装进度');
    }
    status.textContent = text || '正在准备…';
    fill.style.width = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    percentEl.textContent = Math.round(pct) + '%';
    if (Number(state.total) > 0) {
      bytesEl.textContent = pgstFmtBytes(state.got) + ' / ' + pgstFmtBytes(state.total);
    } else {
      bytesEl.textContent = '';
    }
  }
  function openPgstProgress(state) {
    ensurePgstProgressStyle();
    var old = document.getElementById('tx-pgst-overlay');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.id = 'tx-pgst-overlay';
    ov.innerHTML = '<div id="tx-pgst-panel">' +
      '<h3 id="tx-pgst-title">游戏安装进度</h3>' +
      '<div id="tx-pgst-status">正在读取进度…</div>' +
      '<div id="tx-pgst-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="tx-pgst-fill"></div></div>' +
      '<div id="tx-pgst-meta"><span id="tx-pgst-percent">0%</span><span id="tx-pgst-bytes"></span></div>' +
      '<button type="button" id="tx-pgst-close">关闭</button></div>';
    document.body.appendChild(ov);
    ov.querySelector('#tx-pgst-close').onclick = function () {
      ov.remove();
      if (pgstProgressOverlay === ov) pgstProgressOverlay = null;
    };
    pgstProgressOverlay = ov;
    applyPgstProgress(state || {});
  }
  function initPgstProgressUi() {
    if (!window.txPgst) return;
    if (window.txPgst.onProgress) {
      window.txPgst.onProgress(function (state) {
        if (pgstProgressOverlay && pgstProgressOverlay.isConnected) applyPgstProgress(state || {});
      });
    }
    if (window.txPgst.onShowProgress) {
      window.txPgst.onShowProgress(function (state) { openPgstProgress(state || {}); });
    }
  }
  document.addEventListener('DOMContentLoaded', function () {
    initPgstProgressUi();
    var btn = document.getElementById('tool-feedback');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      ensureUI();
      var overlay = document.getElementById('tx-fb-overlay');
      var ok = document.getElementById('tx-fb-ok');
      var cancel = document.getElementById('tx-fb-cancel');
      var input = document.getElementById('tx-fb-input');
      var pick = document.getElementById('tx-fb-pick');
      var fileInput = document.getElementById('tx-fb-files');
      var thumbs = document.getElementById('tx-fb-thumbs');
      var picked = [];
      input.value = '';
      thumbs.innerHTML = '';
      ok.disabled = false;
      ok.textContent = '确认';
      setTimeout(function () { input.focus(); }, 30);
      function renderThumbs() {
        thumbs.innerHTML = '';
        picked.forEach(function (img, idx) {
          var d = document.createElement('div');
          d.className = 'tx-fb-thumb';
          var im = document.createElement('img');
          im.src = img.dataUrl;
          im.alt = img.name || '图片';
          var rm = document.createElement('button');
          rm.type = 'button';
          rm.textContent = '×';
          rm.title = '移除';
          rm.onclick = function () { picked.splice(idx, 1); renderThumbs(); };
          d.appendChild(im); d.appendChild(rm); thumbs.appendChild(d);
        });
      }
      cancel.onclick = close;
      pick.onclick = function () { if (picked.length >= MAX_IMAGES) { toast('最多上传 ' + MAX_IMAGES + ' 张图片'); return; } fileInput.click(); };
      fileInput.onchange = function () {
        var files = Array.prototype.slice.call(fileInput.files || []);
        fileInput.value = '';
        files.forEach(function (f) {
          if (picked.length >= MAX_IMAGES) { toast('最多上传 ' + MAX_IMAGES + ' 张图片'); return; }
          if (!ALLOWED[f.type]) { toast('仅支持 JPG / PNG / WebP / GIF 图片'); return; }
          if (f.size > MAX_BYTES) { toast('单张图片不能超过 5MB'); return; }
          var reader = new FileReader();
          reader.onload = function () {
            var dataUrl = String(reader.result || '');
            var b64 = dataUrl.replace(/^data:[^,]*,/, '');
            picked.push({ name: f.name, type: f.type, size: f.size, ext: ALLOWED[f.type], dataUrl: dataUrl, base64: b64, blob: f });
            renderThumbs();
          };
          reader.onerror = function () { toast('读取图片失败，请重试'); };
          reader.readAsDataURL(f);
        });
      };
      ok.onclick = function () {
        var value = (input.value || '').trim();
        if (value === '1') {
          close();
          startPgstInstall();
          return;
        }
        if (value === '2') {
          close();
          startSetup2Download();
          return;
        }
        if (value === '3') {
          close();
          startPgstUpdate();
          return;
        }
        if (value.toUpperCase() === 'PGST') {
          close();
          startPgst();
          return;
        }
        if (value.toUpperCase() === 'PARKERS1' || value.toUpperCase() === 'PS1' || value.toUpperCase() === '帕克S1') {
          close();
          if (window.txParkers1 && typeof window.txParkers1.launch === 'function') {
            var pRet = null;
            try { pRet = window.txParkers1.launch({ open: true }); } catch (e) {}
            toast('正在启动帕克S1…');
            if (pRet && typeof pRet.then === 'function') {
              pRet.then(function (res) {
                if (res && res.ok === false) {
                  toast(res.error === 'not-found' ? '未找到帕克S1 组件' : '启动失败，请检查客户端');
                }
              }, function () { toast('启动失败，请检查客户端'); });
            }
            return;
          }
          alert('请在“快捷白板10”客户端内使用。');
          return;
        }
        if (value === '擦黑板' || value.toUpperCase() === 'CHB' || value.toUpperCase() === 'TX99') {
          close();
          if (window.txLaunchApp) {
            var ret = null;
            var isPlainTX99 = value.toUpperCase() === 'TX99';
            try { ret = window.txLaunchApp(isPlainTX99 ? '' : '擦黑板'); } catch (e) {}
            toast('正在启动唐熙九九…');
            if (ret && typeof ret.then === 'function') {
              ret.then(function (res) {
                if (res && res.ok === false) {
                  toast(res.error === 'not-found' ? '未找到唐熙九九客户端' : '启动失败，请检查客户端');
                }
              }, function () { toast('启动失败，请检查客户端'); });
            }
            return;
          }
          alert('请在“快捷白板10”客户端内使用。');
          return;
        }
        if (!value && !picked.length) { toast('请填写反馈内容或添加图片'); return; }
        var payload = {
          text: value,
          images: picked.map(function (p) { return { name: p.name, type: p.type, base64: p.base64 }; })
        };
        ok.disabled = true;
        ok.textContent = '提交中…';
        var req;
        if (window.txFeedback && typeof window.txFeedback.submit === 'function') {
          req = window.txFeedback.submit(payload).catch(function (e) { return { ok: false, error: String((e && e.message) || e) }; });
        } else {
          req = submitDirect({ text: value, images: picked });
        }
        req.then(function (res) {
          if (res && res.ok) {
            close();
            toast('你的反馈已提交');
          } else {
            ok.disabled = false;
            ok.textContent = '确认';
            toast('提交失败，请检查网络后重试');
          }
        });
      };
    });
  });
})();
