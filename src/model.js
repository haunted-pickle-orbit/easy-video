'use strict';
const Edit = (() => {
  const min = .008, len = c => c.end-c.start;
  const duration = clips => clips.reduce((s,c)=>s+len(c)+(c.hold||0),0);
  const clamp = (v,a,b)=>Math.min(b,Math.max(a,v));
  function cut(clip,a,b,keep) {
    if(!Number.isFinite(a+b)||a<clip.start||b>clip.end||b-a<min-1e-6) throw Error('开头要在结尾前，请留出足够的时间。');
    if(keep)return [{...clip,start:a,end:b}];
    const parts=[{...clip,end:a},{...clip,start:b}].filter(c=>len(c)>=min-1e-6);
    if(parts.length===2){parts[0].hold=0;parts[1].fadeIn=false}
    return parts;
  }
  const pad=x=>String(x).padStart(2,'0');
  function time(seconds,precision=1){
    const scale=10**precision,n=Math.round(Math.max(0,seconds)*scale);
    return pad(Math.floor(n/60/scale))+':'+pad(Math.floor(n/scale)%60)+(precision?'.'+String(n%scale).padStart(precision,'0'):'');
  }
  function parse(s) {
    s=String(s).trim().replace(/：/g,':').replace(/[，,。]/g,'.');
    if(!/^(?:\d+:)?\d+(?:\.\d{1,4})?$/.test(s))return NaN;
    const parts=s.split(':').map(Number);
    if(parts.length===1)return parts[0];
    return parts[1]>=60?NaN:parts[0]*60+parts[1];
  }
  const size=(c,h=720)=>{
    const portrait=(c.rotation%180)?c.w>c.h:c.h>c.w;
    return portrait?[h,Math.round(h*16/9)]:[Math.round(h*16/9),h];
  };
  function quality(clips,limit=3840){
    const first=clips[0];
    const [w,h]=first.rotation%180?[first.h,first.w]:[first.w,first.h];
    const peak=Math.max(...clips.map(c=>Math.max(c.w,c.h)));
    const k=Math.min(peak,limit,Math.sqrt(3840*2160/(w*h))*Math.max(w,h))/Math.max(w,h);
    return [w,h].map(x=>Math.max(2,2*Math.round(x*k/2)));
  }
  return {quality,min,len,duration,clamp,cut,time,parse,size};
})();
if(typeof module!=='undefined')module.exports=Edit;

// Both still previews and exports use the same fitting, rotation and caption layout.
function drawFrame(ctx,source,clip,elapsed=1){
  const {width:w,height:h}=ctx.canvas;
  const iw=source.videoWidth||source.displayWidth||source.width,ih=source.videoHeight||source.displayHeight||source.height;
  if(!iw||!ih)return;
  ctx.save();
  ctx.fillStyle='#101311';ctx.fillRect(0,0,w,h);
  if(clip.alignment){
    const {scale,dx,dy}=clip.alignment;
    ctx.translate(dx*w,dy*h);ctx.scale(scale,scale);
  }
  ctx.translate(w/2,h/2);
  ctx.rotate(clip.rotation*Math.PI/180);
  const scale=clip.rotation%180?Math.min(h/iw,w/ih):Math.min(w/iw,h/ih);
  ctx.drawImage(source,-iw*scale/2,-ih*scale/2,iw*scale,ih*scale);
  ctx.restore();
  if(clip.fadeIn && elapsed<.22){
    ctx.save();ctx.fillStyle='rgba(0,0,0,'+.075*(1-elapsed/.22)+')';ctx.fillRect(0,0,w,h);ctx.restore();
  }
  if(clip.sharp && w>240)Detail.apply(ctx,clip.sharp);
  if(!clip.caption)return;
  ctx.save();
  const fs=Math.round(Math.min(w,h)*.055);
  ctx.font='600 '+fs+'px "Microsoft YaHei",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  const lines=[''];
  for(const ch of Array.from(clip.caption)){
    if(ctx.measureText(lines[lines.length-1]+ch).width>w*.88)lines.push('');
    lines[lines.length-1]+=ch;
  }
  lines.forEach((s,i)=>{
    const y=h*.88-(lines.length-1-i)*fs*1.38;
    const width=ctx.measureText(s).width+fs*.8;
    ctx.fillStyle='rgba(0,0,0,.70)';ctx.fillRect((w-width)/2,y-fs*.66,width,fs*1.32);
    ctx.fillStyle='white';ctx.fillText(s,w/2,y);
  });
  ctx.restore();
}
