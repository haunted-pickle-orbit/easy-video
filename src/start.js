// Keep this small and ES5-compatible so the first tap works before the codec library and sample arrive.
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  var wechat = /MicroMessenger/i.test(navigator.userAgent);
  var boot = el('boot'), video = document.querySelector('#watch video'), address = el('address');
  var ready = false, importer, pending, sampleData, previewUrl, waiting, failed = false;

  function hint(reason) {
    el('opening').hidden = false;
    el('home').classList.add('withHint');
    if (reason) el('why').textContent = reason;
    if (!wechat) el('how').textContent = '请复制下方网址，在新版 Chrome 或 Edge 浏览器中打开，再选视频。';
  }
  if (wechat) hint();
  function selectLink() {
    address.focus();
    address.select();
    address.setSelectionRange(0, address.value.length);
  }
  function copied() { el('copied').textContent = '网址已复制，请粘贴到浏览器的地址栏。'; }
  function manualCopy() {
    selectLink();
    try { if (document.execCommand('copy')) { copied(); return; } } catch (e) {}
    el('copied').textContent = '请长按上面的网址，选择「复制」。';
  }
  address.onclick = selectLink;
  el('copyLink').onclick = function () {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(address.value).then(copied, manualCopy);
        return;
      }
    } catch (e) {}
    manualCopy();
  };
  function status(message) {
    boot.hidden = !message;
    boot.textContent = message || '';
    clearTimeout(waiting);
    if (message) waiting = setTimeout(function () {
      hint('加载较慢，可换浏览器打开');
      boot.textContent = '还在等待加载。若长时间未完成，请检查网络或重新打开网址。';
    }, 10000);
  }
  function closeVideo() {
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    el('watch').hidden = true;
  }
  el('endWatch').onclick = closeVideo;
  video.onerror = function () {
    if (video.hasAttribute('src')) el('watchHint').textContent = '这里无法播放该文件。请用新版 Chrome 或 Edge 打开网址，选择 MP4 视频。';
  };
  function preview(file, many) {
    closeVideo();
    el('watch').hidden = false;
    el('watchHint').textContent = (many ? '当前只预览第一条。' : '') + '要剪辑和保存，请用新版 Chrome 或 Edge 打开上方网址。';
    try {
      if (file) video.src = previewUrl = URL.createObjectURL(file);
      else video.src = 'data:video/mp4;base64,' + sampleData;
    } catch (e) { el('watchHint').textContent = '当前窗口无法读取视频，请用浏览器打开。'; }
    el('watch').scrollIntoView(false);
  }
  function run() {
    if (!pending) return;
    if (pending.demo && !sampleData) return status('正在加载课堂示例，稍后会自动打开…');
    if (!ready) return status('已收到选择，工具就绪后会自动打开…');
    status('');
    var task = pending;
    pending = null;
    if (failed) return preview(task.files[0], task.files.length > 1);
    if (!el('watch').hidden) closeVideo();
    importer(task.files, task.demo ? sampleData : null);
  }
  // A few embedded browsers swallow the OS picker request without any error or change event.
  var picking, resetNote;
  function stopWaiting() {
    clearTimeout(picking);
    clearTimeout(resetNote);
    if (el('notice').getAttribute('data-picker')) {
      el('notice').hidden = true;
      el('notice').removeAttribute('data-picker');
    }
  }
  document.addEventListener('click', function (e) {
    stopWaiting();
    var field = e.target;
    if (field.type !== 'file' || e.defaultPrevented) return;
    picking = setTimeout(function () {
      if (document.hidden) return;
      if (field.id === 'music') {
        if (el('err') && el('music') === field) el('err').textContent = '没弹出文件选择框？请用新版 Chrome 或 Edge 打开。';
        return;
      }
      var note = el('notice');
      note.setAttribute('data-picker','1');
      note.textContent = wechat ? '没弹出选择框？点微信右上角「···」，选择「在浏览器打开」。' :
        (field.multiple ? '没弹出相册？试试下方从文件选择。' : '没有弹出选择框？请换新版 Chrome 或 Edge 打开。');
      note.hidden = false;
      resetNote = setTimeout(stopWaiting, 6500);
    }, 1400);
  });
  document.addEventListener('change', stopWaiting, true);
  document.addEventListener('cancel', stopWaiting, true);
  function pick(e) {
    var field = e.target;
    if (!field.files || !field.files.length) return;
    var files = Array.prototype.slice.call(field.files);
    field.value = '';
    pending = {files:files};
    run();
  }
  el('files').onchange = el('singleFile').onchange = pick;
  el('demo').onclick = function () { pending = {files:[],demo:true}; run(); };
  el('help').onclick = function () {
    boot.hidden = false;
    boot.textContent = '选择视频，暂停后按 ±0.1 秒微调，设好开头和结尾，再点「保留这段」和「导出」。';
  };
  // The form may have been used while the HTML was still arriving.
  if (el('files').files && el('files').files.length) pick({target:el('files')});
  else if (el('singleFile').files && el('singleFile').files.length) pick({target:el('singleFile')});
  else status('正在打开剪辑工具，可以先选视频…');

  window.HaoJian = {
    connect:function (fn) { importer = fn; },
    engine:function () {
      ready = true;
      failed = !importer || !window.Mediabunny || !window.exportMovie || !window.matchCuts ||
        !window.VideoDecoder || !window.VideoEncoder || !window.WritableStream || !window.AbortController;
      status('');
      if (failed) hint('这里仅能预览，请换浏览器剪辑');
      run();
    },
    sample:function (data) { sampleData = data; run(); },
    preview:function (file) {
      hint('当前浏览器无法逐帧读取示例');
      preview(file, false);
    }
  };
  document.addEventListener('DOMContentLoaded', function () {
    if (!ready) window.HaoJian.engine();
    if (!sampleData) {
      status('');
      el('demo').onclick = function () { hint('示例未载入，请重新打开网址'); };
      if (pending && pending.demo) el('demo').onclick();
    }
  });
})();
