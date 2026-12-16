// The two time marks are the source of truth. A duration changes only the end mark.
function prettyDuration(seconds){
 const ms=Math.round(seconds*1000);
 const minutes=Math.floor(ms/60000),rest=(ms%60000)/1000;
 if(!minutes)return rest+' 秒';
 return rest?minutes+' 分 '+rest+' 秒':minutes+' 分钟';
}
function showDuration(){
 const summary='已选 '+prettyDuration(b-a);
 const label=$('#selectedTime');
 if(label.dataset.seconds===String(b-a))return;
 label.dataset.seconds=String(b-a);
 label.textContent=summary;
 for(const btn of $$('[data-length]')){
  btn.setAttribute('aria-pressed',Math.abs(b-a-Number(btn.dataset.length))<.00001);
 }
}
function chooseLength(seconds){
 const end=current().end, available=end-a;
 b=seconds>=available-.000001?end:a+seconds;
 seek(b);
 if(seconds>available+.000001)notify('只剩 '+prettyDuration(available)+'，已选到片尾。');
 else $('#notice').hidden=true;
}
function lengthDialog(){
 stop();
 const available=current().end-a;
 dialog('想截多长？',
  '<p>从 '+time(a,2)+' 开始<br>最多可选 '+prettyDuration(available)+'</p>'+
  '<label>输入秒数<input id="seconds" type="text" inputmode="decimal" placeholder="例如 90，就是 1 分 30 秒" autocomplete="off" enterkeyhint="done"></label>'+
  '<div class="extraLengths">'+[2,3,5].map(n=>'<button data-minutes="'+n+'">'+n+' 分钟</button>').join('')+'</div>'+
  '<p id="lengthResult" role="status">也可填小数，如 12.5 秒。</p>'+
  '<p class="error" id="lengthError" role="alert"></p><button id="applyLength" class="green">选中这段</button>');
 const input=$('#seconds');
 function value(){
  const s=input.value.trim().replace(/\s+/g,'').replace(/秒$/,'');
  const t=s.match(/^(\d+)分(?:钟)?(\d+(?:[.,，。]\d+)?)?$/);
  return t?Number(t[1])*60+parse(t[2]||0):parse(s);
 }
 function update(){
  const seconds=value();
  $('#lengthError').textContent='';
  $('#lengthResult').textContent=!Number.isFinite(seconds)||seconds<min?'可填秒数或分秒，例如 90 或 1:30。':
   seconds>available+.000001?'只剩 '+prettyDuration(available)+'，将选到片尾。':
   '选取 '+prettyDuration(seconds)+'，结尾在 '+time(Math.min(current().end,a+seconds),2)+'。';
 }
 input.oninput=update;
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#applyLength').click()}};
 for(const btn of $$('[data-minutes]'))btn.onclick=()=>{input.value=Number(btn.dataset.minutes)*60;update()};
 bind('applyLength',()=>{
  const seconds=value();
  if(!Number.isFinite(seconds)||seconds<min){
   $('#lengthError').textContent='请输入有效时长，例如 30 或 12.5。';return;
  }
  modal.close();chooseLength(seconds);
 });
}

// Both the top shortcut and the clip settings edit a draft until the user taps 完成.
function captionFields(c){
 return '<canvas id="captionPreview" aria-label="字幕画面预览"></canvas>'+
  '<label>字幕内容（本段一直显示）<input id="caption" maxlength="36" value="'+esc(c.caption)+'" placeholder="在这里输入字幕"></label>'+
  '<div>字幕大小</div><div class="sizeButtons" role="group" aria-label="字幕大小">'+
  ['小号','中号','大号','特大'].map((text,i)=>'<button data-caption-size="'+i+'">'+text+'</button>').join('')+'</div>'+
  '<div class="styleTitle">花字样式</div><div class="styleButtons" role="group" aria-label="花字样式">'+
  Object.entries(Edit.captionStyles).map(([key,name])=>'<button data-caption-style="'+key+'" aria-label="'+name+'">'+
   '<canvas width="360" height="180" aria-hidden="true">'+name+'</canvas></button>').join('')+'</div>'+
  (clips.length>1?'<div class="captionBatch"><span>所有片段</span>'+
   '<label><input type="checkbox" id="captionAll" aria-label="所有片段用这个字号">同一字号</label>'+
   '<label><input type="checkbox" id="styleAll" aria-label="所有片段用这个花字">同一花字</label></div>':'');
}
function editCaption(c){
 let captionSize=c.captionSize??2,captionStyle=Edit.captionStyle(c.captionStyle);
 const cv=$('#captionPreview'), cc=cv.getContext('2d',{willReadFrequently:true});
 const input=$('#caption'),rot=$('#rot'),uncrop=$('#uncrop');
 const buttons=$$('[data-caption-size]'),styles=$$('[data-caption-style]');
 function draft(){
  return {...c,caption:input.value.trim(),captionSize,captionStyle,rotation:rot?+rot.value:c.rotation,alignment:uncrop?.checked?null:c.alignment};
 }
 function repaint(){
  if(!modal.open||!cv.isConnected)return;
  const clip=draft();
  const [width,height]=Edit.quality(index===0?[clip,...clips.slice(1)]:clips,960);
  if(cv.width!==width||cv.height!==height){cv.width=width;cv.height=height}
  if(v.readyState>=2)drawFrame(cc,v,clip,pos-c.start);
 }
 function chooseSize(n){
  captionSize=n;
  buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',i===n));
  repaint();
 }
 buttons.forEach((btn,i)=>btn.onclick=()=>chooseSize(i));
 for(const btn of styles){
  const key=btn.dataset.captionStyle;
  Edit.drawStyleSample(btn.querySelector('canvas').getContext('2d'),key);
  btn.setAttribute('aria-pressed',key===captionStyle);
  btn.onclick=()=>{
   captionStyle=key;
   styles.forEach(b=>b.setAttribute('aria-pressed',b===btn));
   repaint();
  };
 }
 input.oninput=repaint;
 if(rot)rot.onchange=repaint;
 if(uncrop)uncrop.onchange=repaint;
 v.addEventListener('loadeddata',repaint);
 v.addEventListener('seeked',repaint);
 modal.addEventListener('close',()=>{
  v.removeEventListener('loadeddata',repaint);
  v.removeEventListener('seeked',repaint);
 },{once:true});
 chooseSize(captionSize);
 return function saveCaption(){
  remember();
  const shared={};
  if($('#captionAll')?.checked)shared.captionSize=captionSize;
  if($('#styleAll')?.checked)shared.captionStyle=captionStyle;
  if(Object.keys(shared).length)clips=clips.map(s=>({...s,...shared}));
  clips[index]=draft();
 };
}
function captionShortcut(){
 stop();
 const c=current();
 dialog('第 '+(index+1)+' 段 · 字幕',captionFields(c)+'<button class="green" id="saveOpt">完成</button>');
 const saveCaption=editCaption(c);
 bind('saveOpt',()=>{
  saveCaption();modal.close();
  select(index,{a,b,pos});
 });
}
