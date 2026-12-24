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
          if(!r){
            if(window.__KJ_UPDATE_STATUS__ === 'error') EN10.toast('检查更新失败，请检查网络后重试', 'fa-triangle-exclamation');
            else EN10.toast('已是最新版本 ' + (C.version || ''), 'fa-check');
          }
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
     点击修复 → 确认弹窗 → 确定后主进程在后台执行修复并最小化；
     点击托盘图标后恢复白板并弹出/刷新修复进度。 */
  var repairProgressOv = null;
  var repairDoneToastShown = false;

  function notifyRepairDone(d){
    if(repairDoneToastShown) return;
    repairDoneToastShown = true;
    if(d && d.needReinstall) EN10.toast('修复完成，正在覆盖安装…', 'fa-check');
    else EN10.toast('修复完成', 'fa-check');
  }

  function fmtBytes(n){
    n = Number(n) || 0;
    if(n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(0, Math.round(n / 1024)) + ' KB';
  }

  function buildRepairHtml(){
    return '<div class="repair-wrap" style="padding:4px 2px;line-height:1.8;text-align:left;font-size:14px">' +
      '<p style="margin:0 0 10px">修复会依次执行以下三步，<b>不会动你的板书、存档和设置</b>：</p>' +
      '<ul style="margin:0 0 12px;padding-left:20px">' +
        '<li>清理应用缓存 <span id="rp-cache-v" style="opacity:.75">等待中</span></li>' +
        '<li>校验程序文件并在线补齐（与远程清单版本不一致时直接进入第三步） <span id="rp-files-v" style="opacity:.75">等待中</span></li>' +
        '<li>必要时下载在线安装包覆盖修复 <span id="rp-reinstall-v" style="opacity:.75">等待中</span></li>' +
      '</ul>' +
      '<p id="rp-tip" style="margin:0;min-height:1.4em;opacity:.9"></p>' +
      '<p style="margin:10px 0 0;text-align:right"><button class="about-btn" id="rp-manual" style="display:none">前往官网手动下载</button></p>' +
    '</div>';
  }

  function setRepairStep(ov, name, text, color){
    if(!ov) return;
    var v = ov.querySelector('#rp-' + name + '-v');
    if(!v) return;
    v.textContent = text;
    v.style.opacity = '1';
    v.style.color = color || '';
  }

  function showManual(ov){
    if(!ov) return;
    var manual = ov.querySelector('#rp-manual');
    if(manual) manual.style.display = 'inline-flex';
  }

  function applyRepairEvent(ov, d){
    if(!ov || !d) return;
    var tip = ov.querySelector('#rp-tip');
    if(d.step === 'cache'){
      if(d.status === 'running') setRepairStep(ov, 'cache', '清理中…');
      if(d.status === 'done') setRepairStep(ov, 'cache', '已完成' + (d.freed ? '（释放 ' + fmtBytes(d.freed) + '）' : ''), '#7FE3A3');
    } else if(d.step === 'files'){
      if(d.status === 'running') setRepairStep(ov, 'files', d.total ? ('补齐中 ' + d.patched + '/' + d.total) : '校验中…');
      if(d.status === 'done') setRepairStep(ov, 'files', d.patched ? ('已补齐 ' + d.patched + ' 个文件') : '文件完整', '#7FE3A3');
      if(d.status === 'warn'){
        if(d.error === 'version-mismatch' || d.error === 'version-unknown'){
          setRepairStep(ov, 'files', '版本不一致（客户端 ' + (d.local || '未知') + ' / 远程 ' + (d.remote || '未知') + '），跳过在线补齐', '#FFB020');
        } else if(d.error === 'no-remote-manifest'){
          setRepairStep(ov, 'files', '无法获取远程清单，跳过在线补齐', '#FFB020');
        } else {
          setRepairStep(ov, 'files', '有 ' + ((d.broken && d.broken.length) || 0) + ' 个文件异常，无法在线补齐', '#FFB020');
        }
      }
    } else if(d.step === 'reinstall'){
      if(d.status === 'running'){
        if(d.phase === 'download'){
          var mb = (d.got || 0) / 1048576;
          var all = d.total ? (' / ' + (d.total / 1048576).toFixed(1) + ' MB') : '';
          setRepairStep(ov, 'reinstall', '下载中 ' + mb.toFixed(1) + ' MB' + all);
          if(tip) tip.textContent = '正在下载在线安装包，请保持网络连接…';
        } else {
          setRepairStep(ov, 'reinstall', '准备中…');
          if(tip) tip.textContent = '正在获取在线安装包…';
        }
      }
      if(d.status === 'done') setRepairStep(ov, 'reinstall', '已下载，正在覆盖安装…', '#7FE3A3');
      if(d.status === 'error'){
        setRepairStep(ov, 'reinstall', '失败：' + (d.error || '未知错误'), '#FF6B6B');
        if(tip) tip.textContent = '自动修复失败（' + (d.error || '未知错误') + '）。';
        showManual(ov);
      }
    } else if(d.step === 'result'){
      if(d.ok){
        if(d.needReinstall){
          if(tip) tip.textContent = '正在覆盖安装最新版本：白板会自动关闭并重新打开，你的板书和存档不受影响。';
        } else if(tip){
          tip.textContent = '修复完成，板书、存档和设置均未受影响。';
        }
        notifyRepairDone(d);
      } else {
        if(tip) tip.textContent = '自动修复失败（' + (d.error || '未知错误') + '）。';
        showManual(ov);
      }
    }
  }

  function bindManual(ov){
    var manual = ov && ov.querySelector('#rp-manual');
    if(!manual) return;
    manual.onclick = function(){
      var C = window.EN10_CONFIG || {};
      if(window.txOpenUrl && C.website) window.txOpenUrl(C.website);
      else if(C.website) window.open(C.website, '_blank');
    };
  }

  function openRepairProgress(snapshot){
    if(repairProgressOv && repairProgressOv.parentNode){
      try { repairProgressOv.remove(); } catch(e) {}
    }
    var ov = EN10.openModal({
      title:'修复进度',
      content: buildRepairHtml(),
      noMax: true,
      actions: [
        { id:'close', label:'关闭', type:'cancel' }
      ]
    });
    repairProgressOv = ov;
    bindManual(ov);
    var tip = ov.querySelector('#rp-tip');
    if(tip) tip.textContent = '正在读取修复进度…';
    var events = (snapshot && snapshot.events) || [];
    events.forEach(function(d){ applyRepairEvent(ov, d); });
    if(snapshot){
      if(snapshot.done && snapshot.ok) notifyRepairDone(snapshot);
      if(snapshot.running){
        if(tip) tip.textContent = '正在后台修复，请稍候…';
      } else if(snapshot.done){
        if(snapshot.ok){
          if(snapshot.needReinstall){
            if(tip) tip.textContent = '正在覆盖安装最新版本：白板会自动关闭并重新打开，你的板书和存档不受影响。';
          } else if(tip){
            tip.textContent = '修复完成，板书、存档和设置均未受影响。';
          }
        } else {
          if(tip) tip.textContent = '自动修复失败（' + (snapshot.error || '未知错误') + '）。';
          showManual(ov);
        }
      }
    }
    return ov;
  }

  function startBackgroundRepair(){
    repairDoneToastShown = false;
    var P = window.txRepair;
    if(!P || !P.startBackground){
      EN10.toast('当前版本不支持后台修复', 'fa-circle-exclamation');
      return;
    }
    Promise.resolve().then(function(){ return P.startBackground(); }).then(function(r){
      if(r && r.ok === false){
        if(r.error === 'busy'){
          EN10.toast('修复正在进行中，点击托盘图标查看进度', 'fa-spinner');
        } else {
          EN10.toast('启动修复失败：' + ((r && r.error) || '未知错误'), 'fa-circle-exclamation');
        }
        return;
      }
      EN10.toast('已开始后台修复，点击托盘图标查看进度', 'fa-wrench');
    }).catch(function(e){
      EN10.toast('启动修复失败：' + String((e && e.message) || e), 'fa-circle-exclamation');
    });
  }

  function openRepair(){
    /* 先关闭关于页，再弹出确认框 */
    if(window.EN10CloseTopModal) window.EN10CloseTopModal();
    EN10.openModal({
      title:'修复客户端',
      noMax: true,
      content:
        '<div class="repair-wrap" style="padding:4px 2px;line-height:1.8;text-align:left;font-size:14px">' +
          '<p style="margin:0 0 10px">将自动清理缓存、校验并在线补齐程序文件，必要时下载在线安装包覆盖修复。</p>' +
          '<p style="margin:0 0 10px">全过程<b>不会动你的板书、存档和设置</b>。</p>' +
          '<p style="margin:0;opacity:.85">点击「确定」后会在后台自动修复，点击托盘中的图标可查看修复进度。</p>' +
        '</div>',
      actions: [
        { id:'cancel', label:'取消', type:'cancel' },
        { id:'confirm', label:'确定', type:'confirm', callback: function(o){
            if(window.EN10CloseTopModal) window.EN10CloseTopModal();
            startBackgroundRepair();
          } }
      ]
    });
  }

  /* 后台修复的实时进度通过全局事件推给已打开的进度弹窗；托盘单击时主进程发送快照重新打开 */
  if(window.txRepair){
    if(window.txRepair.onProgress){
      window.txRepair.onProgress(function(d){
        if(d && d.step === 'cache' && d.status === 'running') repairDoneToastShown = false;
        if(repairProgressOv && repairProgressOv.isConnected) applyRepairEvent(repairProgressOv, d);
        if(d && d.step === 'result' && d.ok) notifyRepairDone(d);
      });
    }
    if(window.txRepair.onShowProgress){
      window.txRepair.onShowProgress(function(state){
        openRepairProgress(state || {});
      });
    }
  }

  window.EN10About = { open: open };
})();
