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
  // Measure at the same font size on every canvas. Scale at paint time so the
  // preview and a high resolution export break lines at the same characters.
  const captionRatios=[.055,.072,.09,.11], captionLayouts=new WeakMap();
  function drawCaption(ctx,clip){
    const text=clip.caption;
    if(!text)return;
    const {width:w,height:h}=ctx.canvas;
    const ratio=Number.isInteger(clip.captionSize)?captionRatios[clip.captionSize]||.09:.09;
    ctx.save();
    ctx.font='600 100px "Microsoft YaHei",sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    let layout=captionLayouts.get(ctx);
    if(!layout||layout.text!==text||layout.ratio!==ratio||layout.w!==w||layout.h!==h){
      const measure=s=>ctx.measureText(s).width;
      const scale=Math.min(w,h)*ratio/100;
      const limit=w*.9/scale-80; // 5% side margins plus 0.4 em padding.
      function wrap(width){
        const lines=[];
        let line='';
        for(const ch of text){
          if(line && measure(line+ch)>width){lines.push(line);line=''}
          line+=ch;
        }
        return lines.concat(line);
      }
      let lines=wrap(limit);
      // Avoid leaving only one Chinese character on the last line.
      if(lines.length>1){
        const balanced=wrap(Math.min(limit,measure(text)/lines.length+99));
        if(balanced.length===lines.length)lines=balanced;
      }
      const unit=Math.min(scale,h*.84/(138*lines.length-6));
      const rows=lines.map((line,i)=>({
        line,width:Math.min(limit,measure(line)),y:-66-(lines.length-1-i)*138
      }));
      layout={text,ratio,w,h,unit,rows};
      captionLayouts.set(ctx,layout);
    }
    ctx.translate(w/2,h*.92);
    ctx.scale(layout.unit,layout.unit);
    for(const {line,width,y} of layout.rows){
      ctx.fillStyle='rgba(0,0,0,.70)';ctx.fillRect(-width/2-40,y-66,width+80,132);
      ctx.fillStyle='white';ctx.fillText(line,0,y,width);
    }
    ctx.restore();
  }
  return {quality,min,len,duration,clamp,cut,time,parse,size,drawCaption};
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
  Edit.drawCaption(ctx,clip);
}
