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
  function pgstErrorText(code, detail) {
    var map = {
      'no-d-drive': '未检测到 D 盘，请先确认 D 盘可用',
      'not-enough-space': 'D 盘可用空间不足，至少需要约 2.4 GB',
      'no-downloader': '缺少内置下载器，请先修复客户端',
      'manifest-failed': '无法获取安装清单，请检查网络后重试',
      'download-failed': '分片下载失败，请检查网络后重试',
      'merge-failed': '分片合并失败，请重试',
      'sha256-mismatch': '安装包校验失败，请重试',
      'extract-failed': '解压失败，请确认 D 盘空间和权限后重试',
      'no-exe': '安装后未找到启动程序，请重试',
      'no-uninstaller': '安装包缺少卸载程序，请重试',
      'registry-failed': '写入卸载注册表失败，请重试',
      'launch-failed': '启动失败，请检查安装目录',
      'busy': '安装正在进行中，请稍候',
      'install-failed': '安装失败，请重试'
    };
    var msg = map[code] || ('安装失败（' + (code || '未知错误') + '）');
    if (detail && (code === 'download-failed' || code === 'extract-failed' || code === 'registry-failed' || code === 'no-exe' || code === 'launch-failed')) {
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
        /* 已安装：直接启动。首次安装：完全后台完成，不自动启动，不显示进度/面板 */
        if (res.launched) toast('正在启动 PUKEY_GODDESS_SHOT_TRICK…');
        return;
      }
      toast(pgstErrorText(res && res.error, res && res.detail));
    }).catch(function (e) {
      pgstRunning = false;
      toast(pgstErrorText('install-failed', String((e && e.message) || e)));
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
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
        if (value.toUpperCase() === 'PGST') {
          close();
          startPgst();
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
