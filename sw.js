/* 游戏加载器 Service Worker：固定 commit 资源缓存优先，导航离线兜底。
   加载器本体（loader.js / loader.css）与更新脚本走网络优先，保证改动立刻生效。
   部署位置：与 index.html 同目录（GitHub Pages 项目站为仓库根目录）。 */
var VERSION = 'game-loader-sw-v42';
var CACHE_PREFIX = 'game-loader-sw-';
var SCOPE = self.registration.scope;
var INDEX_URL = new URL('index.html', SCOPE).href;
var PAGE404_URL = new URL('404.html', SCOPE).href;
var UPDATE_URL = new URL('update-auth.js?v=15', SCOPE).href;
var LOADER_JS_URL = new URL('loader.js', SCOPE).href;
var LOADER_CSS_URL = new URL('loader.css', SCOPE).href;
var CORE_ASSETS = [INDEX_URL, PAGE404_URL, UPDATE_URL, LOADER_JS_URL, LOADER_CSS_URL];

/* 外传白板 eraser1：首屏与备课预设资源按清单预缓存（gen-sw-assets.mjs 生成），
   vendor 大件（MathJax / Three / PDF / face-api）、钢琴音色、头像按需缓存：用过即落盘。 */
var ERASER_PREFIX = new URL('eraser1/', SCOPE).pathname;
var ERASER_INDEX_URL = new URL('eraser1/index.html', SCOPE).href;
var ERASER_ASSETS_URL = new URL('eraser1/sw-assets.json', SCOPE).href;

/* 逐个 add，单个失败不影响整体（某个文件没部署时仍可用其余缓存离线打开）。 */
function precache(cache, urls) {
  return Promise.all(urls.map(function (url) {
    return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
  }));
}

/* 读取 eraser1 预缓存清单；清单本身不入缓存，每次安装都取最新。 */
function eraserAssets() {
  return fetch(new Request(ERASER_ASSETS_URL, { cache: 'no-store' })).then(function (response) {
    if (!response.ok) return [];
    return response.json();
  }).then(function (list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (item) {
      return typeof item === 'string' && item && item.indexOf('eraser1/') === 0;
    }).map(function (item) {
      return new URL(item, SCOPE).href;
    });
  }).catch(function () {
    return [];
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return precache(cache, CORE_ASSETS).then(function () {
        return eraserAssets().then(function (assets) {
          if (!assets.length) return;
          /* 目录地址 /eraser1/ 与 /eraser1/index.html 是两份缓存键，都要存。 */
          return precache(cache, [new URL('eraser1/', SCOPE).href].concat(assets));
        });
      });
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        /* 只清理本加载器的旧缓存；CacheStorage 是整个源共享的，
           不能删除同域其他项目的缓存（例如 axxiu 同域多项目）。 */
        return key.indexOf(CACHE_PREFIX) === 0 && key !== VERSION;
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isCacheable(request, response) {
  if (!response) return false;
  if (!response.ok) return false;                  /* 4xx / 5xx 一律不落盘 */
  if (response.status === 206) return false;       /* 分片响应不完整 */
  if (response.type === 'opaqueredirect') return false;
  if (response.type === 'opaque') return false;    /* 跨域不透明响应无法校验 */
  var url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (request.mode !== 'navigate') {
    var contentType = (response.headers.get('content-type') || '').toLowerCase();
    /* 防止把 HTML 兜底页当作 JS / CSS / JSON 缓存下来。 */
    if (contentType.indexOf('text/html') === 0) return false;
  }
  return true;
}

function cacheResponse(request, response) {
  if (!isCacheable(request, response)) return response;
  var copy = response.clone();
  caches.open(VERSION).then(function (cache) {
    return cache.put(request, copy).catch(function () {});
  }).catch(function () {});
  return response;
}

function networkFirst(request) {
  return fetch(request, { cache: 'no-cache' }).then(function (response) {
    return cacheResponse(request, response);
  }).catch(function () {
    return caches.match(request);
  });
}

function isEraserPath(pathname) {
  return String(pathname || '').indexOf(ERASER_PREFIX) === 0;
}

/* 断网导航的兜底：白板目录落到白板首页，其余落到加载页。
   `/eraser1/` 与 `/eraser1/index.html` 指向同一份文档，两个 URL 都要能命中。 */
function navigationFallback(request) {
  var pathname = new URL(request.url).pathname;
  return caches.match(request).then(function (hit) {
    if (hit) return hit;
    return isEraserPath(pathname) ? caches.match(ERASER_INDEX_URL) : caches.match(INDEX_URL);
  });
}

function networkFirstNavigation(request) {
  return fetch(request).then(function (response) {
    return cacheResponse(request, response);
  }).catch(function () {
    return navigationFallback(request);
  });
}

function cacheFirst(request) {
  return caches.match(request).then(function (hit) {
    if (hit) return hit;
    return fetch(request).then(function (response) {
      return cacheResponse(request, response);
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  // 页面导航：网络优先，断网时回退到缓存的加载页。
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  var url = new URL(request.url);

  // 加载器本体与更新脚本：联网时取最新并刷新缓存，断网时回退到最近缓存。
  if (url.origin === self.location.origin
    && (url.pathname.endsWith('/loader.js')
      || url.pathname.endsWith('/loader.css')
      || url.pathname.endsWith('/update-auth.js'))) {
    event.respondWith(networkFirst(request));
    return;
  }

  // eraser1 白板：清单内资源安装时已预缓存；vendor 大件 / 音色 / 头像首次用到时落盘，之后离线可用。
  if (url.origin === self.location.origin && isEraserPath(url.pathname)) {
    if (url.pathname.indexOf(ERASER_PREFIX + 'sw-assets.json') === 0) event.respondWith(networkFirst(request));
    else event.respondWith(cacheFirst(request));
    return;
  }

  // 固定 commit 的 CDN / Raw 资源：内容不可变，缓存优先。
  var pinned = /^https:\/\/(?:gcore\.jsdelivr\.net|fastly\.jsdelivr\.net|cdn\.jsdelivr\.net)\/gh\/.+@[0-9a-f]{40}\//i.test(request.url)
    || /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[0-9a-f]{40}\//i.test(request.url);
  if (pinned) {
    event.respondWith(cacheFirst(request));
  }
});
