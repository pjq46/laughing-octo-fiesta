/* 更新脚本：检测新版本、下载、SHA-256 校验并切换版本，不再需要密码。
   同时维护 loader_hash_state：记录当前 HTML 目标和上一版哈希，供缓存三态判断。
   文件名保留 update-auth.js，以兼容现有页面和 Service Worker 的引用。 */
(function () {
  'use strict';

  var MAX_GAME_BYTES = 33554432;
  var MAX_MANIFEST_BYTES = 65536;
  var DEFAULT_FILE = (meta('game-file') || 'game.html').replace(/^\/+/, '');
  /* 与 loader.js 保持一致：?game=game1.html（别名 ?file=）指定要运行/更新的游戏文件，
     不传则用页面 meta 里的 game-file。非法参数忽略，回落到默认文件。 */
  function queryFile() {
    try {
      var qs = new URLSearchParams(location.search);
      var value = String(qs.get('game') || qs.get('file') || '').trim().replace(/^\/+/, '');
      return value && validFile(value) ? value : '';
    } catch (e) { return ''; }
  }
  var FILE = queryFile() || DEFAULT_FILE;

  /* 每个游戏文件的版本清单：<文件名去扩展名>-version.json（game.html -> game-version.json，game1.html -> game1-version.json）。 */
  function manifestName(file) {
    return file.split('/').pop().replace(/\.html?$/i, '') + '-version.json';
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function readJSON(key) {
    try {
      var value = localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch (e) { return null; }
  }

  function meta(name) {
    var el = document.querySelector('meta[name="' + name + '"]');
    return el ? (el.getAttribute('content') || '') : '';
  }

  function validFile(value) {
    var text = String(value || '');
    return text.length <= 200
      && /^[A-Za-z0-9._\-\/]+$/.test(text)
      && text.split('/').every(function (part) { return part && part !== '.' && part !== '..'; });
  }

  function validRepo(value) {
    var text = String(value || '');
    return text.length <= 200
      && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:@[A-Za-z0-9._-]{1,40})?$/.test(text);
  }

  function encodePath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
  }

  function toHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out;
  }

  /* 纯 JS 的 SHA-256：部分手机浏览器 / 内置 WebView 在非安全上下文里没有 crypto.subtle，
     之前会直接判“浏览器不支持 SHA-256”而更新失败。这里自带实现兜底，按块推进避免卡死界面。 */
  var SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256Hex(buffer) {
    return new Promise(function (resolve, reject) {
      try {
        var data = new Uint8Array(buffer);
        var len = data.length;
        var blocks = Math.floor(len / 64);
        var rest = len - blocks * 64;
        var tail = new Uint8Array(rest < 56 ? 64 : 128);
        tail.set(data.subarray(blocks * 64));
        tail[rest] = 0x80;
        var bits = len * 8;
        var hi = Math.floor(bits / 4294967296);
        var lo = bits >>> 0;
        var tEnd = tail.length;
        tail[tEnd - 8] = (hi >>> 24) & 255;
        tail[tEnd - 7] = (hi >>> 16) & 255;
        tail[tEnd - 6] = (hi >>> 8) & 255;
        tail[tEnd - 5] = hi & 255;
        tail[tEnd - 4] = (lo >>> 24) & 255;
        tail[tEnd - 3] = (lo >>> 16) & 255;
        tail[tEnd - 2] = (lo >>> 8) & 255;
        tail[tEnd - 1] = lo & 255;

        var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        var w = new Int32Array(64);
        function ror(x, n) {
          return (x >>> n) | (x << (32 - n));
        }
        function block(arr, off) {
          var i, j;
          for (i = 0; i < 16; i++) {
            j = off + i * 4;
            w[i] = (arr[j] << 24) | (arr[j + 1] << 16) | (arr[j + 2] << 8) | arr[j + 3];
          }
          for (i = 16; i < 64; i++) {
            var x = w[i - 15];
            var y = w[i - 2];
            var s0 = ror(x, 7) ^ ror(x, 18) ^ (x >>> 3);
            var s1 = ror(y, 17) ^ ror(y, 19) ^ (y >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
          }
          var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
          for (i = 0; i < 64; i++) {
            var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
            var ch = (e & f) ^ (~e & g);
            var t1 = (h + S1 + ch + SHA_K[i] + w[i]) | 0;
            var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
            var maj = (a & b) ^ (a & c) ^ (b & c);
            var t2 = (S0 + maj) | 0;
            h = g;
            g = f;
            f = e;
            e = (d + t1) | 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) | 0;
          }
          H[0] = (H[0] + a) | 0;
          H[1] = (H[1] + b) | 0;
          H[2] = (H[2] + c) | 0;
          H[3] = (H[3] + d) | 0;
          H[4] = (H[4] + e) | 0;
          H[5] = (H[5] + f) | 0;
          H[6] = (H[6] + g) | 0;
          H[7] = (H[7] + h) | 0;
        }

        var done = 0;
        function step() {
          try {
            var start = Date.now();
            while (done < blocks && Date.now() - start < 30) {
              block(data, done * 64);
              done++;
            }
            if (done < blocks) {
              setTimeout(step, 0);
              return;
            }
            for (var k = 0; k < tail.length; k += 64) block(tail, k);
            var out = '';
            for (var m = 0; m < 8; m++) out += ('00000000' + (H[m] >>> 0).toString(16)).slice(-8);
            resolve(out);
          } catch (stepError) {
            reject(stepError);
          }
        }
        step();
      } catch (error) {
        reject(error);
      }
    });
  }

  function digest(buffer) {
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      try {
        return window.crypto.subtle.digest('SHA-256', buffer)
          .then(function (bits) { return toHex(new Uint8Array(bits)); })
          .catch(function () { return sha256Hex(buffer); });
      } catch (e) {}
    }
    return sha256Hex(buffer);
  }

  /* timeoutMs 是“停滞超时”而不是总时长：每收到一块数据就重置计时。
     慢网（几十 KB/s）下 16.9 MB 可能要几分钟，原来的总时长上限会把还在正常
     下载的连接掐断，表现为进度停在十几 MB 然后报更新失败。 */
  function download(url, timeoutMs, expectedSize) {
    return new Promise(function (resolve, reject) {
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = null;
      function arm() {
        if (!controller) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () { controller.abort(); }, timeoutMs);
      }
      var options = { cache: 'no-store' };
      if (controller) {
        options.signal = controller.signal;
        arm();
      }
      fetch(url, options).then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        /* GitHub Pages 对 html 会 gzip 传输，Content-Length 是压缩后大小（约 12.1 MB），
           而浏览器解压后实际是 16.9 MB。分母取两者较大值，避免进度条走到 100% 还在下载、
           或显示成 12.1 MB 让人以为文件只有 12.1 MB。 */
        var headerLength = Number(response.headers.get('Content-Length') || 0);
        var length = Math.max(headerLength, Number(expectedSize) || 0);
        if (length > MAX_GAME_BYTES) throw new Error('文件过大');
        if (response.body && response.body.getReader) {
          var reader = response.body.getReader();
          var chunks = [];
          var total = 0;
          function readNext() {
            return reader.read().then(function (part) {
              if (part.done) {
                var output = new Uint8Array(total);
                var offset = 0;
                for (var i = 0; i < chunks.length; i++) {
                  output.set(chunks[i], offset);
                  offset += chunks[i].length;
                }
                return output.buffer;
              }
              total += part.value.length;
              arm();
              if (window.__loaderUpdateProgress) {
                try { window.__loaderUpdateProgress(total, length); } catch (progError) {}
              }
              if (total > MAX_GAME_BYTES) {
                return reader.cancel().then(function () {
                  throw new Error('文件过大');
                });
              }
              chunks.push(part.value);
              return readNext();
            });
          }
          return readNext();
        }
        return response.arrayBuffer().then(function (buffer) {
          if (buffer.byteLength > MAX_GAME_BYTES) throw new Error('文件过大');
          return buffer;
        });
      }).then(function (buffer) {
        if (timer) clearTimeout(timer);
        resolve(buffer);
      }).catch(function (error) {
        if (timer) clearTimeout(timer);
        reject(error);
      });
    });
  }

  function decodeHash(value) {
    var text = String(value || '');
    if (/^[0-9a-f]{64}$/i.test(text)) return text.toLowerCase();
    try {
      var b64 = text.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var raw = atob(b64);
      if (raw.length !== 32) return '';
      var out = '';
      for (var i = 0; i < raw.length; i++) out += ('0' + raw.charCodeAt(i).toString(16)).slice(-2);
      return out;
    } catch (e) { return ''; }
  }

  /* 读取该游戏自己的版本清单（<文件名>-version.json）。清单由 Pages 部署工作流根据仓库里的 HTML 重新生成，
     提供当前 main 的真实 SHA-256 与体积，避免 jsDelivr 元数据与实际文件不一致。 */
  function fetchManifest(file, timeoutMs) {
    return new Promise(function (resolve) {
      var empty = { sha: '', size: 0 };
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = null;
      var options = { cache: 'no-store' };
      if (controller) {
        options.signal = controller.signal;
        timer = setTimeout(function () { controller.abort(); }, timeoutMs);
      }
      var url = new URL(manifestName(file), location.href).href + '?ts=' + Date.now();
      fetch(url, options).then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        var length = Number(response.headers.get('Content-Length') || 0);
        if (length > MAX_MANIFEST_BYTES) throw new Error('版本清单过大');
        return response.text();
      }).then(function (text) {
        if (text.length > MAX_MANIFEST_BYTES) throw new Error('版本清单过大');
        var json = JSON.parse(text);
        if (timer) clearTimeout(timer);
        if (!json || json.file !== file) { resolve(empty); return; }
        var sha = decodeHash(json.sha256);
        var size = Number(json.size);
        resolve({ sha: sha, size: size > 0 && size < 1e9 ? size : 0 });
      }).catch(function () {
        if (timer) clearTimeout(timer);
        resolve(empty);
      });
    });
  }

  function fetchRemoteHash(file, timeoutMs) {
    return fetchManifest(file, timeoutMs).then(function (manifest) { return manifest.sha; });
  }

  function openGameCache() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var request = indexedDB.open('game_loader_cache_v1', 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains('pages')) db.createObjectStore('pages', { keyPath: 'key' });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('IndexedDB open failed')); };
    });
  }

  /* 更新时先写入新缓存，再切换版本指针；这样重新加载后无需重复下载，
     即使更新后马上断网也能进入。顺带删除同一游戏的历史缓存，避免占满配额。 */
  function cacheGame(record, prefix) {
    return openGameCache().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction('pages', 'readwrite');
          var store = tx.objectStore('pages');
          store.put(record);
          var keys = store.getAllKeys();
          keys.onsuccess = function () {
            (keys.result || []).forEach(function (key) {
              var text = String(key);
              if ((text === prefix || text.indexOf(prefix + '|') === 0) && text !== record.key) store.delete(text);
            });
          };
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { db.close(); reject(tx.error || new Error('IndexedDB write failed')); };
          tx.onabort = function () { db.close(); reject(tx.error || new Error('IndexedDB write aborted')); };
        } catch (e) {
          db.close();
          reject(e);
        }
      });
    });
  }

  function runUpdate() {
    return new Promise(function (resolve) {
      showLoader();
      var updateButton = document.getElementById('updYes');
      var ignoreButton = document.getElementById('updNo');
      var updateText = document.getElementById('updText');
      var repoMeta = meta('game-repo');
      var file = FILE;

      function showLoader() {
        var stage = document.getElementById('stage');
        var saveHandle = document.getElementById('saveHandle');
        var checkHandle = document.getElementById('checkHandle');
        var bar = document.getElementById('updBar');
        var pct = document.getElementById('pct');
        var fill = document.getElementById('fill');
        var size = document.getElementById('size');
        var tip = document.getElementById('tip');
        var err = document.getElementById('err');
        if (stage) {
          stage.style.display = 'none';
          /* 手机上同时存在「旧游戏文档 + 新下载缓冲」很容易内存不足，
             先把旧文档释放掉，失败时再整页重载恢复。 */
          try { stage.removeAttribute('srcdoc'); } catch (freeError) {}
        }
        if (saveHandle) saveHandle.style.display = 'none';
        if (checkHandle) checkHandle.style.display = 'none';
        if (bar) bar.hidden = true;
        if (pct) pct.textContent = '0%';
        if (fill) fill.style.width = '0%';
        if (size) size.textContent = '0.0 / – MB';
        if (tip) tip.textContent = '正在下载新版本…';
        if (err) err.textContent = '';
      }

      function showGame() {
        var stage = document.getElementById('stage');
        var saveHandle = document.getElementById('saveHandle');
        var checkHandle = document.getElementById('checkHandle');
        var bar = document.getElementById('updBar');
        if (stage) stage.style.display = 'block';
        if (saveHandle) saveHandle.style.display = 'block';
        if (checkHandle) checkHandle.style.display = 'block';
        if (bar) bar.hidden = false;
      }

      var lastAt = 0;
      var lastBytes = 0;
      var speed = 0;
      window.__loaderUpdateProgress = function (bytes, total) {
        var pct = document.getElementById('pct');
        var fill = document.getElementById('fill');
        var size = document.getElementById('size');
        var spd = document.getElementById('speed');
        var percent = total ? Math.max(1, Math.min(99, Math.round((bytes / total) * 100))) : 0;
        if (pct) pct.textContent = percent ? percent + '%' : (bytes / 1048576).toFixed(1) + ' MB';
        if (fill) fill.style.width = percent + '%';
        if (size) size.textContent = (bytes / 1048576).toFixed(1) + ' / ' + (total ? (total / 1048576).toFixed(1) : '–') + ' MB';
        var now = Date.now();
        if (!lastAt) {
          lastAt = now;
          lastBytes = bytes;
        } else if (now - lastAt >= 400) {
          var inst = ((bytes - lastBytes) * 1000) / (now - lastAt);
          speed = speed ? speed * 0.6 + inst * 0.4 : inst;
          lastAt = now;
          lastBytes = bytes;
        }
        if (spd) {
          spd.textContent = speed >= 1048576
            ? (speed / 1048576).toFixed(1) + ' MB/s'
            : speed > 0 ? Math.max(1, Math.round(speed / 1024)) + ' KB/s' : '–';
        }
      };
      window.__loaderUpdateProgress.reset = function () {
        lastAt = 0;
        lastBytes = 0;
        speed = 0;
      };

      function fail(message) {
        window.__loaderUpdateProgress = null;
        try { sessionStorage.setItem('loader_update_error', message); } catch (storageError) {}
        if (updateText) updateText.textContent = message;
        if (updateButton) updateButton.disabled = false;
        if (ignoreButton) ignoreButton.disabled = false;
        resolve(false);
        /* 旧游戏文档在开始下载时已释放，无法原地还原：整页重载回到缓存里的旧版本，
           重载后由提示条显示失败原因并提供“重试”。 */
        setTimeout(function () { location.reload(); }, 600);
      }

      if (!repoMeta || !file || !validRepo(repoMeta) || !validFile(file)) {
        fail('更新失败：仓库或文件名不合法');
        return;
      }

      var at = repoMeta.lastIndexOf('@');
      var repoPath = at < 0 ? repoMeta : repoMeta.slice(0, at);
      var metaRef = at < 0 ? 'main' : (repoMeta.slice(at + 1) || 'main');
      if (metaRef && metaRef !== 'main' && !/^[0-9a-f]{7,40}$/i.test(metaRef)) {
        fail('更新失败：分支配置不合法');
        return;
      }
      var baseRef = /^[0-9a-f]{7,40}$/i.test(metaRef) ? metaRef : 'main';
      var encodedRepo = encodePath(repoPath);
      var updateKey = 'loader_update_check|' + encodedRepo + '|' + file;
      var metaHash = String(meta('game-sha256') || '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(metaHash)) {
        fail('更新失败：页面哈希无效');
        return;
      }
      /* 用页面里的 ref（部署时是提交号）取文件，避免 jsDelivr @main 的 12 小时旧缓存。 */
      var encodedRef = encodeURIComponent(baseRef);
      var encodedFile = encodePath(file);
      /* 线路顺序：jsDelivr 各线路优先，GitHub raw 次之，本站直连放最后兜底。
         前四条都拿不到（被拦 / 超时）时才回落到与页面同源的 game.html。 */
      var urls = [
        'https://gcore.jsdelivr.net/gh/' + encodedRepo + '@' + encodedRef + '/' + encodedFile,
        'https://testingcf.jsdelivr.net/gh/' + encodedRepo + '@' + encodedRef + '/' + encodedFile,
        'https://cdn.jsdelivr.net/gh/' + encodedRepo + '@' + encodedRef + '/' + encodedFile,
        'https://raw.githubusercontent.com/' + encodedRepo + '/' + encodedRef + '/' + encodedFile,
        new URL(encodedFile, location.href).href
      ];

      /* 不以本地缓存里的旧哈希作为目标值：先向 game-version.json 确认当前 main 的真实哈希。
         这样即使页面上的“发现新版本”提示来自过期缓存，也不会拿旧哈希去校验新文件。 */
      if (updateText) updateText.textContent = '正在确认新版本…';
      fetchManifest(file, 15000).then(function (manifest) {
        var remoteHash = manifest.sha;
        if (!/^[0-9a-f]{64}$/.test(remoteHash)) {
          fail('更新失败：无法获取新版本校验值，请稍后再试');
          return;
        }
        var expected = remoteHash;
        /* 目标体积取清单里的 size（每个游戏各自不同），不再用页面 meta 的 game-size。 */
        var manifestSize = manifest.size || 0;
        var index = 0;
        var lastError = '';

        function tryNext() {
          if (index >= urls.length) {
            fail(
              lastError === 'SHA-256 不一致'
                ? '更新失败：文件校验不一致，可能被网络代理改写，请重试'
                : '更新失败：网络下载超时或中断，请换网络后重试'
            );
            return;
          }
          if (updateText) updateText.textContent = '正在下载新版本…（' + (index + 1) + '/' + urls.length + '）';
          var currentUrl = urls[index++];
          var expectedSize = manifestSize;
          if (window.__loaderUpdateProgress && window.__loaderUpdateProgress.reset) window.__loaderUpdateProgress.reset();
          /* 下载失败才换线路；下载成功之后的“校验/解码/写缓存”失败不再重下 16.9 MB，
             否则手机上会被误报成“网络错误”，还白耗一遍流量。 */
          download(currentUrl, 45e3, expectedSize).then(function (buffer) {
            if (updateText) updateText.textContent = '正在校验新版本…';
            if (expectedSize && buffer.byteLength < expectedSize - 1024) {
              throw new Error('下载不完整');
            }
            return digest(buffer).then(function (hash) {
              if (hash !== expected) throw new Error('SHA-256 不一致');
              var key = 'page|' + location.origin + '|' + encodedRepo + '|' + file;
              var prefix = key;
              /* 用 TextDecoder 直接解码，比 Blob().text() 少一份 16.9 MB 的拷贝。 */
              var html = new TextDecoder('utf-8').decode(buffer);
              buffer = null;
              return cacheGame({
                key: key,
                html: html,
                url: currentUrl,
                savedAt: Date.now(),
                digest: expected
              }, prefix).catch(function () { return false; }).then(function () {
                /* 更新成功后写入当前浏览器的本地覆盖；第二种模式同时由工作流同步 index/404 的哈希。 */
                var hashStateKey = 'loader_hash_state|' + encodedRepo + '|' + file;
                var hashState = readJSON(hashStateKey) || {};
                var pageHash = FILE === DEFAULT_FILE ? metaHash : '';
                var oldHash = /^[0-9a-f]{64}$/i.test(hashState.prev || '') && hashState.prev !== expected
                  ? hashState.prev
                  : (/^[0-9a-f]{64}$/i.test(pageHash) && pageHash !== expected ? pageHash : '');
                writeJSON(hashStateKey, { target: expected, prev: oldHash, at: Date.now() });
                if (!writeJSON('loader_ref_override|' + repoMeta + '|' + file, {
                  base: baseRef, commit: 'main', sha: expected, at: Date.now()
                })) {
                  fail('更新失败：无法保存版本信息，请清理浏览器存储后重试');
                  return;
                }
                writeJSON(updateKey, { at: Date.now(), hash: expected, dismissed: '' });
                if (updateText) updateText.textContent = '更新完成，正在重新加载…';
                location.reload();
              });
            });
          }, function (error) {
            lastError = (error && error.message) || '下载失败';
            tryNext();
          }).catch(function (error) {
            /* 下载成功但处理阶段出错：给出真实原因，不再伪装成网络问题。 */
            var reason = (error && error.message) || '未知错误';
            if (reason === 'SHA-256 不一致') {
              fail('更新失败：文件校验不一致，可能被网络代理改写，请重试');
            } else if (reason === '下载不完整') {
              fail('更新失败：下载被中途截断，请重试');
            } else {
              fail('更新失败：保存新版本失败（' + String(reason).slice(0, 40) + '）');
            }
          });
        }

        tryNext();
      });
    });
  }

  /* 更新按钮：直接执行，不再弹密码框。脚本缺失时按钮保持 disabled，避免误触。 */
  function installUpdate() {
    var updateButton = document.getElementById('updYes');
    if (!updateButton) return;
    updateButton.disabled = false;
    var running = false;
    updateButton.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (running) return;
      running = true;
      updateButton.disabled = true;
      var ignoreButton = document.getElementById('updNo');
      var updateText = document.getElementById('updText');
      if (ignoreButton) ignoreButton.disabled = true;
      if (updateText) updateText.textContent = '正在准备更新…';
      runUpdate().then(function (success) {
        running = false;
        updateButton.disabled = false;
        if (ignoreButton) ignoreButton.disabled = false;
        if (!success && updateText && updateText.textContent === '正在准备更新…') {
          updateText.textContent = '更新未完成';
        }
      });
    }, true);
  }

  /* 供加载器里的“检查更新”按钮复用：同一套清单读取、下载、校验与重载逻辑。 */
  window.__loaderUpdate = {
    file: FILE,
    remoteHash: function () { return fetchRemoteHash(FILE, 15000); },
    run: runUpdate,
    current: function () { return FILE === DEFAULT_FILE ? decodeHash(meta('game-sha256')) : ''; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installUpdate);
  } else {
    installUpdate();
  }
})();
