'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const {min,len,clamp,time,parse,duration,size}=Edit;
const v=$('#screen video'), screen=$('#picture'), ctx=screen.getContext('2d',{willReadFrequently:true}), slider=$('#slider'), modal=$('#modal');
// Some in-app browsers lack native dialogs. Keep close and cancel actions reachable.
if(!modal.showModal||!modal.close){
 modal.classList.add('compat');
 if(!('open' in modal))Object.defineProperty(modal,'open',{get:()=>modal.hasAttribute('open')});
 modal.showModal=()=>{
  modal.setAttribute('open','');document.body.classList.add('blocked');
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
 };
 modal.close=()=>{
  if(!modal.open)return;
  modal.removeAttribute('open');document.body.classList.remove('blocked');
  modal.dispatchEvent(new Event('close'));
 };
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function icon(name,n=20){
 return '<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+ICONS[name].map(([t,a])=>'<'+t+' '+Object.entries(a).map(([k,val])=>k+'="'+val+'"').join(' ')+'/>').join('')+'</svg>';
}
$$('[data-ico]').forEach(x=>x.insertAdjacentHTML('afterbegin',icon(x.dataset.ico,x.id==='undo'?26:19)));
let timer, cancel, cache, music=null, dirty=false, clips=[], index=0, a=0,b=0,pos=0, playingTo=0,job=0;
let maxSide=3840,lastVideoTime=-1;
const sharpNames=['原画','自然','加强'];
const undo=[], sources=new Map(), current=()=>clips[index], pending=()=>current()&&(a!==current().start||b!==current().end);
function notify(message){
 const p=$('#notice');p.textContent=message;p.hidden=false;clearTimeout(timer);timer=setTimeout(()=>p.hidden=true,3800);
}
function dialog(title,body,lock=false){
 $('#notice').hidden=true;
 modal.innerHTML='<div class="between"><h2>'+esc(title)+'</h2>'+(lock?'':'<button class="icon" aria-label="关闭" id="close">'+icon('X')+'</button>')+'</div>'+body;
 if(!lock)$('#close').onclick=()=>modal.close();
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
function fail(e){
 if(e.name==='AbortError'){modal.close();notify('已取消，剪辑还在。');return}
 dialog('请再试一下','<p>'+esc(e.message||e)+'</p><button class="green" id="ok">知道了</button>');
 $('#ok').onclick=()=>modal.close();
}
function bind(id,fn){$('#'+id).onclick=async e=>{try{await fn(e)}catch(e){fail(e)}}}
function progress(title,canStop=true){
 dialog(title,'<p id="percent">正在准备…</p><progress max="1" value="0"></progress><p>请保持屏幕亮着，留在此页。</p>'+(canStop?'<button class="outline wide" id="cancel">取消</button>':''),true);
 cancel=new AbortController();
 if(canStop)bind('cancel',()=>{cancel.abort();$('#percent').textContent='正在取消…'});
 return {signal:cancel.signal,onProgress:t=>{if($('progress')){$('progress').value=t;$('#percent').textContent='已完成 '+Math.round(100*t)+'%'}}};
}
modal.oncancel=e=>{if(writingFile){e.preventDefault();return}if(cancel){e.preventDefault();if($('#cancel'))cancel.abort()}};
function discardCache(){
 requestedParts.clear();
 releaseMovie();
}
function releaseMovie(){
 if(cache)URL.revokeObjectURL(cache.url);
 cache=null;
}
function remember(){
 undo.push({clips:clips.slice(),index,a,b,pos,music});
 if(undo.length>24)undo.shift();
 dirty=true;discardCache();$('#undo').disabled=false;
}
function free(){
 const keep=new Set([clips,...undo.map(s=>s.clips)].flat().map(c=>c.file));
 for(const [file,s] of sources)if(!keep.has(file)){s.input.dispose();URL.revokeObjectURL(s.url);sources.delete(file)}
}
function paint(){
 if(!current()||!v.videoWidth||v.readyState<2)return;
 drawFrame(ctx,v,current(),pos-current().start);
}
function renderTime(){
 const c=current();if(!c)return;
 $('#clock').textContent=time(pos,2)+' / '+time(c.end,2);
 slider.min=c.start;slider.max=c.end;slider.value=pos;
 for(const [key,t] of [['a',a],['b',b],['pos',pos]])slider.style.setProperty('--'+key,100*(t-c.start)/len(c)+'%');
 $('#in small').textContent=time(a,3);$('#out small').textContent=time(b,3);
 $('#in').classList.toggle('changed',a!==c.start);$('#out').classList.toggle('changed',b!==c.end);
 showDuration();
 $('#tip').hidden=!pending()&&!c.demo;
 $('#tip').textContent=pending()?'试听满意，点「保留这段」就剪好了。':'练习时，试试点「10 秒」，再点「试听选段」。';
}
function stop(){
 playingTo=0;v.pause();$('#mode').hidden=true;
 $('#play').innerHTML=icon('Play',22);
}
function seek(t){
 if(!current())return;
 stop();pos=clamp(t,current().start,current().end);
 v.currentTime=Math.max(0,Math.min(pos+0.00001,current().end-.0001));renderTime();
}
function tick(){
 if(!playingTo)return;
 if(v.currentTime>=playingTo-.001||v.ended){seek(playingTo);return}
 if(!v.seeking)pos=clamp(v.currentTime,current().start,playingTo);
 if(lastVideoTime!==v.currentTime){lastVideoTime=v.currentTime;renderTime();paint()}requestAnimationFrame(tick);
}
async function play(selected){
 if(playingTo&&!selected){pos=clamp(v.currentTime,current().start,current().end);stop();renderTime();return}
 if(selected)seek(a);else if(pos>=current().end-.012)seek(current().start);
 playingTo=selected?b:current().end;
 $('#mode').hidden=!selected;$('#mode').textContent='试听选段';
 $('#play').innerHTML=icon('Pause',22);
 try{await v.play();if(playingTo)tick()}catch(e){stop();if(e.name!=='AbortError')throw Error('本机无法播放这段视频，请换用系统浏览器或 MP4。')}
}
v.onloadeddata=v.onseeked=paint;
v.onended=()=>{if(playingTo)seek(playingTo)};
v.onerror=()=>{if(v.hasAttribute('src')){stop();notify('浏览器无法播放此格式，请换用 H.264 视频。')}};
slider.oninput=()=>seek(+slider.value);
function drawStrip(){
 const c=current();
 const strip=$('#strip');strip.classList.toggle('many',clips.length>3);
 strip.innerHTML=clips.map((s,i)=>'<button class="tile '+(i===index?'selected':'')+'" data-i="'+i+'" aria-label="第 '+(i+1)+' 段 '+esc(s.file.name)+'" aria-pressed="'+(i===index)+'"><img alt="" src="'+s.poster+'"><span>'+time(duration([s]))+(s.anchor!=null?' · ★':'')+'</span></button>').join('')+
 '<label id="add" class="picker">'+icon('Plus',26)+'添加视频<input type="file" id="extraFiles" aria-label="添加视频" accept="video/*" multiple></label>';
 $$('.tile').forEach(t=>t.onclick=()=>{if(+t.dataset.i!==index&&allowLeave())select(+t.dataset.i)});
 for(const picker of [$('#extraFiles'),$('#moreFile')]){
  picker.onclick=e=>{if(!allowLeave())e.preventDefault()};
  picker.onchange=async e=>{
   const list=Array.from(e.target.files);e.target.value='';
   if(!list.length)return;
   try{await add(list)}catch(e){fail(e)}
  };
 }
 const selected=$('.selected');
 if(selected)strip.scrollLeft=Math.max(0,selected.offsetLeft-strip.offsetLeft-strip.clientWidth/2+selected.clientWidth/2);
 $('#earlier').disabled=index===0;$('#later').disabled=index===clips.length-1;$('#seam').disabled=clips.length<2;
 $('#info').textContent='第 '+(index+1)+' / '+clips.length+' 段 · 总长 '+time(duration(clips))+(music?' · 有配乐':'');
 $('#anchor').textContent=c.anchor!=null?'已标记 '+time(c.anchor,2):'标记想留的画面';
 $('#match').disabled=clips.length<2;
 $('#undo').disabled=!undo.length;
 $('#captionShortcut').hidden=false;
 $('#captionShortcut').textContent=c.caption?'改字幕':'加字幕';
 $('#sharp').textContent='锐化 · '+sharpNames[c.sharp??0];
 $('#quality').textContent='画质 '+Edit.quality(clips,maxSide).join(' × ');
 posters();
}
async function posters(){
 const id=job;
 for(const [i,c] of clips.entries()){
  const tile=$('.tile[data-i="'+i+'"] img');
  if(!tile||id!==job)return;
  if(c.start<=.0001&&!c.alignment&&!c.rotation)continue;
  try{
   const track=await sources.get(c.file).input.getPrimaryVideoTrack();
   const shot=await new Mediabunny.CanvasSink(track,{width:180}).getCanvas(c.start+Math.min(.12,len(c)/3));
   if(!shot||id!==job)continue;
   const cv=document.createElement('canvas');
   cv.width=180;cv.height=shot.canvas.height;
   drawFrame(cv.getContext('2d',{willReadFrequently:true}),shot.canvas,{...c,caption:''});
   tile.src=cv.toDataURL('image/jpeg',.8);
   const choice=$('[data-export-index="'+i+'"] img');
   if(choice&&tile.isConnected)choice.src=tile.src;
  }catch{/* 已有未裁切封面，预览不受影响。 */}
 }
}
function select(i,restore){
 job++;stop();index=i;
 const c=current();if(!c)return;
 $('#home').hidden=true;$('#editor').hidden=false;$('#top').hidden=false;$('#help').hidden=true;
 const src=sources.get(c.file);
 if(v.src!==src.url){v.src=src.url;v.load()}
 v.muted=c.muted;v.volume=c.volume;
 const [w,h]=Edit.quality(clips,960);screen.width=w;screen.height=h;
 $('#screen').classList.toggle('tall',w<h);
 a=restore?.a??c.start;b=restore?.b??c.end;
 seek(restore?.pos??a);paint();drawStrip();free();
}
function allowLeave(){
 stop();
 return !pending()||confirm('还没应用刚选的范围。放弃这个范围，继续吗？');
}
function resetMarks(){a=current().start;b=current().end;renderTime()}
function mark(start){
 stop();let reset=false;
 if(start){
  if(current().end-pos<min-1e-6)return notify('快到末尾了，往前退一点再设开头。');
  if(b-pos<min-1e-6){b=current().end;reset=true}
  a=pos;
 }else{
  if(pos-current().start<min-1e-6)return notify('还在开头，往后走一点再设结尾。');
  if(pos-a<min-1e-6){a=current().start;reset=true}
  b=pos;
 }
 renderTime();if(reset)notify('另一端已恢复到片段边界。');
}
function replace(replacements,which=0){
 remember();clips.splice(index,1,...replacements);
 if(clips.length)select(Math.min(index+which,clips.length-1));else home();
}
function home(){
 stop();job++;v.removeAttribute('src');v.load();$('#editor').hidden=true;$('#home').hidden=false;$('#top').hidden=!undo.length;$('#export').disabled=true;$('#captionShortcut').hidden=true;$('#help').hidden=!!undo.length;
}
function apply(keep){
 stop();
 if(!pending()&&keep)return notify('已保留整段。可以加视频或直接导出。');
 const parts=Edit.cut(current(),a,b,keep);
 if(!parts.length&&!confirm('将从成片中移除整个片段。原文件不变，继续吗？'))return;
 replace(parts.map(x=>({...x,demo:false,anchor:x.anchor>=x.start&&x.anchor<x.end?x.anchor:undefined})),parts.length===2?1:0);
 notify(parts.length===2?'前后已接好，点「试听接缝」检查。':'已更新，点顶部箭头可撤销。');
}
function split(){
 const c=current();if(!allowLeave())return;
 if(pos-c.start<min||c.end-pos<min)return notify('请先停在片段中间。');
 replace([{...c,end:pos,hold:0,anchor:c.anchor<pos?c.anchor:undefined},{...c,start:pos,fadeIn:false,anchor:c.anchor>=pos?c.anchor:undefined}],1);
 notify('已分开。点「'+(albumApp?'存相册':'导出')+'」，可以分段保存，也可以合成一个视频。');
}
function move(d){
 if(!allowLeave())return;
 remember();const c=clips.splice(index,1)[0];clips.splice(index+d,0,c);select(index+d);
}
function restore(){
 const saved=undo.pop();if(!saved)return;
 stop();discardCache();clips=saved.clips;music=saved.music;
 if(!clips.length){home();return}
 $('#export').disabled=false;select(saved.index,saved);dirty=true;
}
async function inspect(file,demo,signal){
 file=await normalizeAvc(file);
 if(signal.aborted)throw new DOMException('已取消','AbortError');
 const M=Mediabunny;
 const input=new M.Input({formats:M.ALL_FORMATS,source:new M.BlobSource(file)});
 const abort=()=>new DOMException('已取消','AbortError');
 let timeout,stopRead;
 const interruption=new Promise((_,reject)=>{
  stopRead=()=>reject(abort());
  signal.addEventListener('abort',stopRead,{once:true});
  timeout=setTimeout(()=>reject(Error('读取超时，请重试或换个视频')),45000);
 });
 async function read(){
  const track=await input.getPrimaryVideoTrack();
  if(!track||!await track.canDecode())throw Error('本机不支持视频编码');
  const w=await track.getDisplayWidth(),h=await track.getDisplayHeight();
  const start=Math.max(0,await track.getFirstTimestamp()),end=await track.computeDuration();
  if(!(Number.isFinite(end)&&end-start>=min))throw Error('太短或没有时长');
  const thumb=new M.CanvasSink(track,{width:180,fit:'contain'});
  const shot=await thumb.getCanvas(start+Math.min(.18,(end-start)/3));
  if(!shot)throw Error('读不到画面');
  const canvas=document.createElement('canvas');canvas.width=180;canvas.height=shot.canvas.height;
  canvas.getContext('2d').drawImage(shot.canvas,0,0);
  const poster=canvas.toDataURL('image/jpeg',.8);
  return {file,start,end,origin:start,finish:end,w,h,sharp:1,poster,rotation:0,muted:false,volume:1,caption:'',demo,track};
 }
 try{
  const {track,...clip}=await Promise.race([read(),interruption]);
  if(signal.aborted)throw abort();
  sources.set(file,{url:URL.createObjectURL(file),input,packets:new M.EncodedPacketSink(track)});
  return clip;
 }catch(e){input.dispose();throw e}
 finally{clearTimeout(timeout);signal.removeEventListener('abort',stopRead)}
}
async function add(files,demo=false){
 if(!files.length)return;
 stop();
 if(!window.VideoDecoder||!window.VideoEncoder)throw Error('当前浏览器不支持本机精剪。请用新版 Chrome 或 Edge 打开网页，或下载后双击离线文件。');
 const task=progress('正在读取本机视频'),extra=[],errors=[];
 try{
  for(const file of files){
   try{extra.push(await inspect(file,demo,task.signal))}catch(e){
    if(task.signal.aborted){free();throw new DOMException('已取消','AbortError')}
    errors.push(file.name+'（'+e.message+'）')
   }
   task.onProgress((extra.length+errors.length)/files.length);
  }
 }finally{cancel=null;modal.close()}
 if(extra.length){
  const n=clips.length;if(n)remember();else{undo.length=0;discardCache();dirty=false;music=null}
  clips.push(...extra);$('#export').disabled=false;select(n);
 }
 if(demo&&errors.length&&!extra.length){window.HaoJian.preview(files[0]);return}
 if(errors.length)dialog('部分视频无法打开','<p id="filetitle">'+esc(errors.join('、'))+'</p><p>请改用支持原视频格式的浏览器，或从相册另存 H.264 格式的 MP4。</p>');
}
let frames=Promise.resolve();
function stepFrame(dir){
 stop();
 const id=job;
 frames=frames.then(async()=>{
  if(id!==job)return;
  const c=current(),sink=sources.get(c.file).packets;
  const get=t=>sink.getPacket(Math.max(0,t),{metadataOnly:true});
  const frame=await get(Math.min(pos+.000005,c.end-.00001));
  if(!frame||id!==job)return;
  let target;
  if(dir<0 && pos>=c.end-.00001){seek(Math.max(frame.timestamp,c.start));return}
  if(dir<0){
   const prev=frame.timestamp>c.start?await get(frame.timestamp-.00002):null;
   target=prev?.timestamp??c.start;
  }else{
   let lo=frame.timestamp,hi=Math.min(c.end,lo+Math.max(.001,frame.duration||.04)+.00001);
   let p=await get(hi);
   while(hi<c.end&&(!p||p.timestamp<=lo)){hi=Math.min(c.end,hi+.04);p=await get(hi)}
   if(p&&p.timestamp>lo){
    target=p.timestamp;
    if(frame.duration<=0||Math.abs(target-lo-frame.duration)>.0001){
      while(target-lo>.00003){const mid=(target+lo)/2;const test=await get(mid);if(test&&test.timestamp>frame.timestamp)target=test.timestamp;else lo=mid}
    }
   }else target=c.end;
  }
  if(id===job)seek(target);
 }).catch(()=>notify('逐帧定位失败，可以用 0.1 秒按钮。'));
}

function timeDialog(jump){
 stop();
 const c=current();
 const field=(id,label,value)=>'<label>'+label+'<input id="'+id+'" type="text" inputmode="decimal" value="'+Number(value.toFixed(4))+'"></label>';
 dialog(jump?'跳到指定画面':'填写原视频时间',
  '<p>可填秒数（如 12.3），也可填 1:03.5。当前片段 '+time(c.start,3)+' 至 '+time(c.end,3)+'。</p>'+
  (jump?field('goto','跳到第几秒',pos):'<div class="row">'+field('start','开头（秒）',a)+field('end','结尾（秒）',b)+'</div>')+
  '<p class="error" id="problem"></p><button class="green" id="setTime">'+(jump?'跳转':'选中这段')+'</button>'+
  (jump?'':'<button id="reset" class="wide">恢复整段范围</button>'));
 bind('setTime',()=>{
  const t=parse($(jump?'#goto':'#start').value),u=jump?t:parse($('#end').value);
  if(!Number.isFinite(t+u)||t<c.start-.0001||u>c.end+.0001||(!jump&&u-t<min-1e-6)){
   $('#problem').textContent='时间超出片段，或开头和结尾相隔太近。';return
  }
  if(!jump){a=Math.abs(t-c.start)<.0001?c.start:t;b=Math.abs(u-c.end)<.0001?c.end:u}
  seek(jump?t:a);modal.close();
 });
 if(!jump)bind('reset',()=>{resetMarks();modal.close()});
}
function options(){
 stop();const c=current();
 dialog('第 '+(index+1)+' 段 · 字幕与声音',captionFields(c)+
 '<div class="optionsAudio">'+
 '<div class="row"><label>原声音量<input type="range" id="volume" min="0" max="1" step=".05" value="'+c.volume+'"></label>'+
 '<label>顺时针旋转<select id="rot">'+[0,90,180,270].map(n=>'<option '+(n===c.rotation?'selected':'')+' value="'+n+'">'+n+'°</option>').join('')+'</select></label></div>'+
 '<div class="row"><label id="pickMusic" class="outline picker">'+icon('Music')+'<span id="musicAction"></span><input type="file" id="music" accept="audio/*" aria-label="选择配乐"></label><button id="clearMusic">移除配乐</button></div>'+
 '<label id="bgLabel">整片配乐 · <span id="song"></span><input type="range" min="0" max=".8" step=".01" id="gain" value="'+(music?.volume??.1)+'"></label>'+
 (c.alignment?'<label><input type="checkbox" id="uncrop"> 恢复完整取景</label>':'')+'<label><input type="checkbox" id="freeze" '+(c.hold?'checked':'')+'> 结尾定格约半秒</label>'+
 '<p id="err" class="error"></p></div><button class="green" id="saveOpt">完成</button>'+
 '<div class="row"><button id="reuse">再取一段</button><button id="drop" class="error">移除本段</button></div><div id="optionsTitle">'+esc(c.file.name)+'</div>');
 const saveCaption=editCaption(c);
 let nextMusic=music;
 function sync(){
  $('#musicAction').textContent=nextMusic?'更换配乐':'添加配乐';
  $('#bgLabel').hidden=!nextMusic;$('#clearMusic').disabled=!nextMusic;
  $('#song').textContent=nextMusic?nextMusic.name+'（循环）':'';
 }
 sync();
 bind('clearMusic',()=>{nextMusic=null;sync()});
 $('#music').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const btn=$('#saveOpt'),picker=e.target;btn.disabled=picker.disabled=$('#clearMusic').disabled=true;
  $('#err').textContent='正在读取配乐…';
  try{
   if(file.size>40*1024*1024)throw Error('请选择 40 MB 以内的音乐。');
   const audio=new OfflineAudioContext(2,1,48000);
   const buffer=await audio.decodeAudioData(await file.arrayBuffer());
   if(picker!==$('#music')||!modal.open)return;
   nextMusic={buffer,name:file.name};$('#err').textContent='';
  }catch(e){if(picker===$('#music'))$('#err').textContent='音乐读取失败，建议用 40 MB 以内的 MP3。'}
  finally{if(picker===$('#music')){btn.disabled=picker.disabled=false;sync()}}
 };
 bind('saveOpt',()=>{
  saveCaption();const vol=+$('#volume').value;
  clips[index]={...clips[index],volume:vol,muted:vol===0,hold:$('#freeze').checked?(c.hold||.48):0};
  music=nextMusic?{...nextMusic,volume:+$('#gain').value}:null;
  modal.close();select(index,{a,b,pos});
 });
 bind('reuse',async()=>{modal.close();if(allowLeave())await add([new File([c.file],c.file.name,{type:c.file.type})])});
 bind('drop',()=>{if(confirm('从成片中移除这个片段？原视频会保留。')){modal.close();replace([])}});
}
function showGuide(){
 stop();
 dialog('想剪到哪儿，点到哪儿','<p><b>1　找位置</b><br>播放到附近，按暂停。停晚了点 −0.1 秒，停早了点 +0.1 秒。还想更准，按上一帧或下一帧。也可以点时间，直接跳转。</p>'+
 '<p><b>2　从开头截 30 秒</b><br>点「设为开头」，再点「30 秒」，结尾自动选好。也可以点「自定义」填秒数，或照常手动设结尾。试听后点「保留这段」或「删除这段」。</p>'+
 '<p><b>3　换花字和字号</b><br>点顶部「加字幕」，输入文字。选「大号」或「特大」，再点「暖阳」「水墨」等花字看效果。点「完成」后，字幕会一起导出。点顶部箭头可以撤销。</p>'+
 '<p><b>4　接成一条</b><br>可以选多条视频，点缩略图再前移、后移。想接同一动作，在每段暂停并标记想留的画面，再点「逐帧找接点」。若是对话，请优先保留完整句子。</p>'+
 '<p><b>5　试听后保存</b><br>试听接缝会播放切点两边的画面和原声。配乐请在预览全部时听。点「'+(albumApp?'存相册':'导出')+'」后，可以分别选第 1 段、第 2 段，也可以选「合成 1 个视频」。'+
 (albumApp?'选好后会自动保存，等待「已存入相册」再离开。</p><p><b>6　保存到哪里了？</b><br>去手机相册的「昊好剪」里看。旧版下载可以在首页点「把下载过的视频存进相册」。':
 '准备好后还要点绿色「保存」。</p><p><b>6　保存到哪里了？</b><br>在刚才用的浏览器点「菜单」→「下载」或「下载管理」，不用百度搜索。关闭页面前，请确认文件能打开。')+
 '</p><button id="got" class="green">知道了</button>');
 bind('got',()=>modal.close());
}
function anchor(){
 stop();const c=current();
 remember();
 clips[index]={...c,anchor:c.anchor==null?pos:undefined};
 drawStrip();notify(c.anchor==null?'已标记。自动找接点时会保留这一刻。':'已清除标记。');
}
function ready(){
 stop();if(!pending())return true;
 dialog('还有一段没处理','<p>刚刚选中了 '+time(a,3)+' 到 '+time(b,3)+'，先决定这段怎么剪。</p><div class="row"><button id="use" class="outline">保留这段</button><button id="skip" class="outline">删除这段</button></div><button id="reset" class="wide">取消选区</button>');
 bind('use',()=>{modal.close();apply(true)});bind('skip',()=>{modal.close();apply(false)});bind('reset',()=>{modal.close();resetMarks()});return false;
}
async function match(){
 if(!ready())return;
 dialog('找动作相接的地方','<p>逐帧比较相邻片段两端各最多 3 秒的画面和运动。适合同一动作拍了多遍、两段有重复的情况。</p><p>可先标记想留的画面。画面相似也可能是不同的对话，确认前请听一遍。</p><button class="green" id="scan">开始逐帧比较</button>');
 bind('scan',async()=>{
  const task=progress('正在逐帧比较');let result;
  try{result=await window.matchCuts({clips,...task})}finally{cancel=null}
  const joins=result.joins,n=joins.filter(j=>j.matched).length;
  const offer=n&&clips.length===2&&joins[0].alignment?.scale>1.001&&clips[0].rotation===clips[1].rotation&&Math.abs(clips[0].w/clips[0].h-clips[1].w/clips[1].h)<.01;
  const alignment=offer?'<label><input id="align" type="checkbox"> 放大第二段 '+joins[0].alignment.scale.toFixed(2)+' 倍对齐（会裁边）</label>':'';
  const summary=joins.map((j,i)=>'<p>第 '+(i+1)+' → '+(i+2)+' 段 · '+j.frames+' 帧<br>'+(j.matched?time(j.leftEnd,3)+' 接 '+time(j.rightStart,3):'未找到可靠接点，保留原范围')+'</p>').join('');
  dialog(n?'找到了 '+n+' 处接点':'没有合适的接点',summary+alignment+(n?'<p>将剪去约 '+(duration(clips)-duration(result.clips)).toFixed(2)+' 秒。请试听，若说话被截断可撤销。</p><button id="accept" class="green">应用并试听接缝</button>':'<p>可手动选开头和结尾，再点「试听接缝」。</p>'));
  if(n)bind('accept',async()=>{if($('#align')?.checked)result.clips[1].alignment=joins[0].alignment;
   modal.close();remember();clips=result.clips;select(joins.findIndex(j=>j.matched)+1);await seam()});
 });
}
async function renderMovie(parts,quick=false,part=-1){
 const [width,height]=Edit.quality(quick?clips:parts,quick?768:maxSide);
 const task=progress(quick?'正在准备接缝试听':part>=0?'正在准备第 '+(part+1)+' 段':parts.length>1?'正在合成 1 个视频':'正在准备视频');
 let lock;
 try{
  try{lock=await navigator.wakeLock?.request('screen')}catch{}
  const soundtrack=part>0&&music?{...music,offset:duration(clips.slice(0,part))}:music;
  // Use the finished first frame, including the title, rather than a strip thumbnail.
  let poster='';
  const cover=frame=>{
   const cv=document.createElement('canvas'),k=Math.min(1,900/Math.max(width,height));
   cv.width=Math.max(1,Math.round(width*k));cv.height=Math.max(1,Math.round(height*k));
   try{
    cv.getContext('2d').drawImage(frame,0,0,cv.width,cv.height);
    poster=cv.toDataURL('image/jpeg',.93);
   }catch{/* A missing poster should never stop an export. */}
   finally{cv.width=cv.height=0}
  };
  const file=await exportMovie({clips:parts,width,height,...task,music:quick?null:soundtrack,onCover:quick?null:cover});
  return {url:URL.createObjectURL(file),file,poster};
 }finally{cancel=null;if(lock)lock.release().catch(()=>{})}
}
async function seam(){
 if(!ready())return;
 const k=index===0?1:index,l=clips[k-1],r=clips[k];
 const sample=await renderMovie([{...l,fadeIn:len(l)<=1.6&&l.fadeIn,start:Math.max(l.start,l.end-1.6)},{...r,hold:len(r)<=1.6?r.hold:0,end:Math.min(r.end,r.start+1.6)}],true);
 dialog('听第 '+k+' 段和第 '+(k+1)+' 段的接缝','<video src="'+sample.url+'" controls playsinline autoplay loop></video><p>循环播放两边各最多 1.6 秒，不加配乐。听听有没有少一个字，看看动作有没有跳。</p><button class="green" id="done">回去继续剪</button>');
 modal.addEventListener('close',()=>{URL.revokeObjectURL(sample.url)},{once:true});
 bind('done',()=>modal.close());
}
// A native close event may arrive after another dialog has already opened.
modal.addEventListener('close',()=>{if(!modal.open&&modal.querySelector('video'))modal.innerHTML=''});
bind('findVideos',showDownloads);
$('#findVideos').hidden=false;
if(!albumApp)initShelf();
if(albumApp){
 document.body.classList.add('albumMode');
 $('#export').textContent='存相册';
 $('#recoverVideo').hidden=false;
 bind('recoverVideo',()=>window.HaoAlbum.recover());
 window.haoBack=()=>{
  if(writingFile)return true;
  if(cancel){if($('#cancel'))cancel.abort();return true}
  if(modal.open){modal.close();return true}
  if(!v.paused){stop();return true}
  return false;
 };
}else if(/Android/i.test(navigator.userAgent))$('#androidApp').hidden=false;
bind('sharp',()=>{
 stop();
 const c=current();let chosen=c.sharp??0;
 dialog('调整锐化','<canvas id="compare"></canvas><div class="row">'+sharpNames.map((s,i)=>'<button class="outline" data-sharp="'+i+'">'+s+'</button>').join('')+'</div>'+
 '<button class="wide" id="original">按住看原画</button><p>自然档让轮廓更清楚。若出现白边或噪点，换回原画。严重失焦无法还原。</p>'+
 (clips.length>1?'<label><input type="checkbox" id="every" checked> 应用到全部片段</label>':'')+
 '<button class="green" id="setSharp">完成</button>');
 const cv=$('#compare'),cc=cv.getContext('2d',{willReadFrequently:true});
 const [w,h]=Edit.quality(clips,Math.min(1280,maxSide));cv.width=w;cv.height=h;
 function show(level){
  drawFrame(cc,v,{...c,sharp:level},pos-c.start);
  $$('[data-sharp]').forEach(el=>{const on=Number(el.dataset.sharp)===level;el.setAttribute('aria-pressed',on);el.classList.toggle('active',on)});
 }
 show(chosen);
 $$('[data-sharp]').forEach(el=>el.onclick=()=>{chosen=Number(el.dataset.sharp);show(chosen)});
 const orig=$('#original');
 orig.onpointerdown=e=>{e.preventDefault();orig.setPointerCapture(e.pointerId);show(0)};
 orig.onlostpointercapture=orig.onpointercancel=()=>show(chosen);
 orig.onkeydown=e=>{if(e.key===' '||e.key==='Enter')show(0)};
 orig.onkeyup=orig.onblur=()=>show(chosen);
 bind('setSharp',()=>{
  const all=$('#every')?.checked;
  remember();
  clips=clips.map((x,i)=>all||index===i?{...x,sharp:chosen}:x);
  modal.close();paint();drawStrip();notify((all?'全部片段':'本段')+' · '+sharpNames[chosen]);
 });
});
bind('quality',()=>{
 stop();
 dialog('导出画质','<p>原比例，以第一段决定横竖。所有片段按各自帧时间输出。尺寸越大，手机需要的内存越多。</p>'+
 [3840,1920,1280].filter((m,i,ls)=>i===0||Edit.quality(clips,m).join()!==Edit.quality(clips,ls[i-1]).join()).map((m,i)=>'<button class="outline wide" style="margin-bottom:10px" data-limit="'+m+'">'+(i===0?'原片优先':'省空间')+' · '+Edit.quality(clips,m).join(' × ')+'</button>').join('')+
 '<p>默认取素材最大长边，最高约 4K。剪辑后重新编码。手机导出失败时，可试较小尺寸。</p>');
 $$('[data-limit]').forEach(el=>el.onclick=()=>{maxSide=+el.dataset.limit;discardCache();drawStrip();modal.close()});
});
function fromPlan(text,items){
 const inputs=Array.from(new Set(items.map(c=>c.file)));
 let rows;
 if(text.trim().startsWith('[')) rows=JSON.parse(text);
 else rows=text.trim().split(/[\n；;]+/).map(s=>{
   const m=s.trim().match(/^(?:保留|取)?第?\s*(\d+)\s*(?:条|段)?[ ，,：:]*([0-9:.]+)\s*秒?\s*(?:到|至|–|-)\s*([0-9:.]+)\s*秒?$/);
   if(!m)throw Error('请按示例填写，每行写一个选段。');
   return {source:+m[1],start:parse(m[2]),end:parse(m[3])};
 });
 if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Error('可一次导入 1 到 100 段。');
 return rows.map((r,i)=>{
  const file=inputs[r.source-1],c=items.find(c=>c.file===file);
  if(!c||!Number.isInteger(r.source)||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.start<c.origin-.0001||r.end>c.finish+.0001||r.end-r.start<min)throw Error('第 '+(i+1)+' 行的序号或时间不在原片中。');
  const x={...c,start:Math.max(c.origin,r.start),end:Math.min(c.finish,r.end),demo:false,anchor:undefined,alignment:null,hold:0,fadeIn:r.fadeIn===true};
  if(r.alignment){
    const {scale,dx,dy}=r.alignment;
    if(![scale,dx,dy].every(Number.isFinite)||scale<1||scale>2||dx<1-scale||dy<1-scale||dx>0||dy>0)throw Error('取景参数有误。');
    x.alignment={scale,dx,dy};
  }
  if(Number.isInteger(r.sharp)&&r.sharp>=0&&r.sharp<=2)x.sharp=r.sharp;
  if(Number.isFinite(r.hold))x.hold=clamp(r.hold,0,2);
  if(typeof r.caption==='string')x.caption=r.caption.slice(0,36);
  if(Number.isInteger(r.captionSize)&&r.captionSize>=0&&r.captionSize<=3)x.captionSize=r.captionSize;
  if(r.captionStyle!==undefined)x.captionStyle=Edit.captionStyle(r.captionStyle);
  return x;
 });
}
bind('plan',()=>{
 if(!ready())return;
 dialog('按要求剪成一条','<p>按当前素材顺序编号，每行写要留的范围。可重复同一条素材，也可粘贴助手给的剪辑单。</p>'+
 '<textarea rows="5" id="instructions" placeholder="第1条 2秒到6秒&#10;第2条 1.3秒到5秒"></textarea><p id="planError" class="error"></p><button class="green" id="run">按顺序合成</button>');
 bind('run',()=>{
   let chosen;
   try{chosen=fromPlan($('#instructions').value,clips)}catch(e){$('#planError').textContent=e instanceof SyntaxError?'剪辑单格式不完整，请检查。':e.message;return}
   remember();clips=chosen;modal.close();select(0);notify('已排好 '+clips.length+' 段，点预览全部检查。');
 });
});
bind('help',showGuide);bind('guide',showGuide);
bind('captionShortcut',captionShortcut);
for(const btn of $$('[data-length]'))btn.onclick=()=>chooseLength(+btn.dataset.length);
bind('toEnd',()=>chooseLength(current().end-a));
bind('customLength',lengthDialog);
for(const ev of ['dragover','drop'])document.addEventListener(ev,e=>{e.preventDefault();if(ev==='drop'&&!modal.open&&allowLeave())add(Array.from(e.dataTransfer.files)).catch(fail)});
$$('[data-n]').forEach(x=>x.onclick=()=>seek(+((pos+Number(x.dataset.n)).toFixed(6))));
for(const [key,fn] of Object.entries({undo:restore,prev:()=>stepFrame(-1),next:()=>stepFrame(1),clock:()=>timeDialog(true),
 editTime:()=>timeDialog(false),play:()=>play(false),screen:()=>play(false),listen:()=>play(true),in:()=>mark(true),out:()=>mark(false),
 keep:()=>apply(true),remove:()=>apply(false),split,earlier:()=>move(-1),later:()=>move(1),options,anchor,match,seam,preview:()=>output(true),export:()=>output(false)}))bind(key,fn);
document.addEventListener('keydown',e=>{
 if(modal.open||!current()||e.target.matches('input,select,textarea,a')||(e.key===' '&&e.target.closest('button')))return;
 const action={ArrowLeft:'prev',ArrowRight:'next',i:'in',o:'out',' ':'play'}[e.key];
 if(action){e.preventDefault();$('#'+action).click()}
});
window.addEventListener('beforeunload',e=>{if(dirty||cancel||writingFile){e.preventDefault();e.returnValue=''}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.HaoJian.connect(async (files,sample)=>{
 try{
  if(sample){
   const data=atob(sample),bytes=new Uint8Array(data.length);
   for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
   await add([new File([bytes],'课堂练习.mp4',{type:'video/mp4'})],true);
  }else await add(files);
 }catch(e){fail(e)}
});
