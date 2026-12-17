/* ============================================================
   关于页：ParkerEasiNote10 · 流动极光背景 · 创作团队
   ============================================================ */
(function(){
  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(ch){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]; });
  }

  function open(){
    var C = window.EN10_CONFIG || {};
    var team = C.team || [];
    var teamHtml = team.map(function(t){
      return '<div class="team-item" title="' + esc(t.name) + (t.role ? ' · ' + esc(t.role) : '') + '">' +
        '<img src="' + esc(t.avatar) + '" alt="' + esc(t.name) + '" loading="lazy">' +
        '<div style="min-width:0"><div class="tn">' + esc(t.name) + '</div><div class="tr">' + esc(t.role || '') + '</div></div>' +
      '</div>';
    }).join('');

    var content =
      '<div class="about-wrap">' +
        '<div class="glow" aria-hidden="true"><span class="g1"></span><span class="g2"></span><span class="g3"></span>' +
          '<span class="g4"></span><span class="g5"></span></div>' +
        '<div class="about-scroll">' +
          /* 图标与名称单独一行：以前 tag 也塞在文字块里，文字块比图标高一倍，
             align-items:center 把图标压到两行中间，看着就是“错位”。 */
          '<div class="about-logo-row">' +
            '<img class="about-logo" src="assets/img/logo.png" alt="ParkerEasiNote10">' +
            '<div class="about-name">Parker<span>EasiNote10</span></div>' +
          '</div>' +
          '<div class="about-tag">' + esc(C.cnName || '快捷白板') + ' · ' + esc(C.slogan || '') + '</div>' +
          '<p class="about-desc">' +
            '面向课堂的轻量白板：笔迹、圈选、课件、板书与课堂工具都在一个页面里。<br>' +
            '已开源，欢迎交流与反馈。技术交流群 <b>' + esc(C.qq || '') + '</b>' +
          '</p>' +
          '<div class="about-links">' +
            '<a class="about-btn primary" href="' + esc(C.website || '#') + '" target="_blank" rel="noopener">' +
              '<i class="fas fa-globe"></i>官方网站</a>' +
            '<a class="about-btn" href="' + esc(C.github || '#') + '" target="_blank" rel="noopener">' +
              '<i class="fab fa-github"></i>GitHub 仓库</a>' +
            '<button class="about-btn" id="about-check-update"><i class="fas fa-rotate"></i>检查更新</button>' +
            '<button class="about-btn" id="about-repair-client"><i class="fas fa-wrench"></i>修复客户端</button>' +
          '</div>' +
          '<div class="about-sec-title">创作团队（共 ' + team.length + ' 位）</div>' +
          '<div class="team-grid">' + teamHtml + '</div>' +
          '<div class="about-footer">' +
            '<span class="ver">版本 ' + esc(C.version || '') + '</span>' +
            '<span>内核 ' + esc(C.kernel || C.version || '') + '</span>' +
            '<span>© ' + esc(C.build ? C.build.split('.')[0] : '2026') + ' ParkerStudio</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    var ov = EN10.openModal({
      title:'',
      cls:'about-modal',
      content: content,
      noMax: true,
      actions:[]
    });
    var btn = ov.querySelector('#about-check-update');
    if(btn) btn.onclick = function(){
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>检查中';
      if(window.EN10Update){
        window.EN10Update.checkManually().then(function(r){
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-rotate"></i>检查更新';
          if(!r) EN10.toast('已是最新版本 ' + (C.version || ''), 'fa-check');
        });
      } else {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-rotate"></i>检查更新';
      }
    };
    var repBtn = ov.querySelector('#about-repair-client');
    if(repBtn) repBtn.onclick = function(){ openRepair(); };
    return ov;
  }

  /* ================= 修复客户端 =================
     主进程依次：清缓存 → 按 integrity.json 校验并在线补齐 → 仍不行就下载在线安装包覆盖安装。
     全部过程只清理缓存/替换程序文件，不触碰板书、存档与设置。 */
  var repairCb = null, repairBound = false;

  function fmtBytes(n){
    n = Number(n) || 0;
    if(n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(0, Math.round(n / 1024)) + ' KB';
  }

  function openRepair(){
    var content =
      '<div class="repair-wrap" style="padding:4px 2px;line-height:1.8">' +
        '<p style="margin:0 0 10px">修复会依次执行以下三步，<b>不会动你的板书、存档和设置</b>：</p>' +
        '<ul style="margin:0 0 12px;padding-left:20px">' +
          '<li>清理应用缓存 <span id="rp-cache-v" style="opacity:.75">等待中</span></li>' +
          '<li>校验程序文件并在线补齐（与远程清单版本不一致时直接进入第三步） <span id="rp-files-v" style="opacity:.75">等待中</span></li>' +
          '<li>必要时下载在线安装包覆盖修复 <span id="rp-reinstall-v" style="opacity:.75">等待中</span></li>' +
        '</ul>' +
        '<p id="rp-tip" style="margin:0;min-height:1.4em;opacity:.9"></p>' +
        '<p style="margin:10px 0 0;text-align:right"><button class="about-btn" id="rp-manual" style="display:none">前往官网手动下载</button></p>' +
      '</div>';

    var ov = EN10.openModal({
      title:'修复客户端',
      cls:'about-modal',
      content: content,
      noMax: true,
      actions: [
        { id:'close', label:'关闭', type:'cancel' },
        { id:'run', label:'开始修复', type:'confirm', callback: function(o){ runRepair(o); } }
      ]
    });

    var manual = ov.querySelector('#rp-manual');
    if(manual) manual.onclick = function(){
      var C = window.EN10_CONFIG || {};
      if(window.txOpenUrl && C.website) window.txOpenUrl(C.website);
      else if(C.website) window.open(C.website, '_blank');
    };

    if(!repairBound && window.txRepair && window.txRepair.onProgress){
      repairBound = true;
      window.txRepair.onProgress(function(d){ if(repairCb) repairCb(d); });
    }
    return ov;
  }

  function runRepair(ov){
    var tip = ov.querySelector('#rp-tip');
    var manual = ov.querySelector('#rp-manual');
    var runBtn = ov.querySelector('[data-act="run"]');
    function setStep(name, text, color){
      var v = ov.querySelector('#rp-' + name + '-v');
      if(!v) return;
      v.textContent = text;
      v.style.opacity = '1';
      v.style.color = color || '';
    }
    if(runBtn){ runBtn.disabled = true; runBtn.textContent = '修复中…'; runBtn.style.opacity = '.6'; }
    if(tip) tip.textContent = '正在开始修复…';
    var done = false;
    repairCb = function(d){
      if(!d || done) return;
      if(d.step === 'cache'){
        if(d.status === 'running') setStep('cache', '清理中…');
        if(d.status === 'done') setStep('cache', '已完成' + (d.freed ? '（释放 ' + fmtBytes(d.freed) + '）' : ''), '#7FE3A3');
      } else if(d.step === 'files'){
        if(d.status === 'running') setStep('files', d.total ? ('补齐中 ' + d.patched + '/' + d.total) : '校验中…');
        if(d.status === 'done') setStep('files', d.patched ? ('已补齐 ' + d.patched + ' 个文件') : '文件完整', '#7FE3A3');
        if(d.status === 'warn'){
          if(d.error === 'version-mismatch' || d.error === 'version-unknown'){
            setStep('files', '版本不一致（客户端 ' + (d.local || '未知') + ' / 远程 ' + (d.remote || '未知') + '），跳过在线补齐', '#FFB020');
          } else if(d.error === 'no-remote-manifest'){
            setStep('files', '无法获取远程清单，跳过在线补齐', '#FFB020');
          } else {
            setStep('files', '有 ' + ((d.broken && d.broken.length) || 0) + ' 个文件异常，无法在线补齐', '#FFB020');
          }
        }
      } else if(d.step === 'reinstall'){
        if(d.status === 'running'){
          if(d.phase === 'download'){
            var mb = (d.got || 0) / 1048576;
            var all = d.total ? (' / ' + (d.total / 1048576).toFixed(1) + ' MB') : '';
            setStep('reinstall', '下载中 ' + mb.toFixed(1) + ' MB' + all);
            if(tip) tip.textContent = '正在下载在线安装包，请保持网络连接…';
          } else {
            setStep('reinstall', '准备中…');
            if(tip) tip.textContent = '正在获取在线安装包…';
          }
        }
        if(d.status === 'done') setStep('reinstall', '已下载，正在覆盖安装…', '#7FE3A3');
        if(d.status === 'error') setStep('reinstall', '失败：' + (d.error || '未知错误'), '#FF6B6B');
      }
    };
    var P = window.txRepair;
    if(!P || !P.run){
      done = true;
      if(tip) tip.textContent = '当前版本不支持自动修复，请前往官网手动下载最新版本。';
      if(manual) manual.style.display = 'inline-flex';
      if(runBtn){ runBtn.disabled = false; runBtn.textContent = '开始修复'; runBtn.style.opacity = '1'; }
      return;
    }
    Promise.resolve().then(function(){ return P.run(); }).then(function(r){
      done = true;
      if(r && r.ok && r.needReinstall){
        if(tip) tip.textContent = '正在覆盖安装最新版本：白板会自动关闭并重新打开，你的板书和存档不受影响。';
        return;
      }
      if(r && r.ok){
        if(tip) tip.textContent = '修复完成，正在重新加载页面…';
        setTimeout(function(){ try{ location.reload(); }catch(e){} }, 1200);
        return;
      }
      var err = (r && r.error) || '未知错误';
      if(tip) tip.textContent = '自动修复失败（' + err + '）。可以点下方按钮前往官网手动下载安装，或稍后重试。';
      if(manual) manual.style.display = 'inline-flex';
      if(runBtn){ runBtn.disabled = false; runBtn.textContent = '重试'; runBtn.style.opacity = '1'; }
    }).catch(function(e){
      done = true;
      if(tip) tip.textContent = '自动修复失败（' + String((e && e.message) || e) + '）。可以点下方按钮前往官网手动下载安装。';
      if(manual) manual.style.display = 'inline-flex';
      if(runBtn){ runBtn.disabled = false; runBtn.textContent = '重试'; runBtn.style.opacity = '1'; }
    });
  }

  window.EN10About = { open: open };
})();
