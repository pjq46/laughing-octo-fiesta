(function () {
  function ensureUI() {
    if (document.getElementById('tx-fb-overlay')) return;
    var style = document.createElement('style');
    style.textContent = '#tx-fb-overlay{position:fixed;inset:0;background:rgba(4,8,14,.62);display:flex;align-items:center;justify-content:center;z-index:99999}' +
      '#tx-fb-panel{width:min(420px,86vw);background:#1b2432;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:22px 22px 16px;color:#e9eef6;box-shadow:0 24px 60px rgba(0,0,0,.45)}' +
      '#tx-fb-panel h3{margin:0 0 6px;font-size:17px;font-weight:600}#tx-fb-panel p{margin:0 0 12px;font-size:12px;color:#8fa0b6}' +
      '#tx-fb-input{width:100%;box-sizing:border-box;height:112px;resize:none;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#121924;color:#e9eef6;padding:10px 12px;font-size:14px;outline:none}' +
      '#tx-fb-input:focus{border-color:#39c07a}#tx-fb-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}' +
      '#tx-fb-cancel,#tx-fb-ok{border:0;border-radius:9px;padding:9px 20px;font-size:14px;cursor:pointer}' +
      '#tx-fb-cancel{background:rgba(255,255,255,.1);color:#cfd9e6}#tx-fb-ok{background:#39c07a;color:#06210f;font-weight:600}' +
      '#tx-fb-toast{position:fixed;left:50%;bottom:120px;transform:translateX(-50%);background:rgba(20,28,40,.95);border:1px solid rgba(255,255,255,.12);color:#eaf0f7;font-size:14px;padding:10px 18px;border-radius:10px;z-index:99999;opacity:0;transition:opacity .2s}' +
      '#tx-fb-toast.show{opacity:1}';
    document.head.appendChild(style);
    var overlay = document.createElement('div');
    overlay.id = 'tx-fb-overlay';
    overlay.innerHTML = '<div id="tx-fb-panel"><h3>反馈</h3><p>请描述你遇到的问题或建议</p>' +
      '<textarea id="tx-fb-input" placeholder="写下你的反馈…"></textarea>' +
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
    el._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('tool-feedback');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      ensureUI();
      var ok = document.getElementById('tx-fb-ok');
      var cancel = document.getElementById('tx-fb-cancel');
      var input = document.getElementById('tx-fb-input');
      setTimeout(function () { input.focus(); }, 30);
      cancel.onclick = close;
      ok.onclick = function () {
        var value = (input.value || '').trim();
        close();
        if (value.toUpperCase() === 'CHB') {
          if (window.txLaunchApp) {
            var ret = null;
            try { ret = window.txLaunchApp('CHB'); } catch (e) {}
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
        toast('你的反馈已提交');
      };
    });
  });
})();
