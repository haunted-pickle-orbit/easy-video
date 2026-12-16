'use strict';
// A bounded, luma-only two-scale unsharp mask. All pixels and scratch space stay in this tab.
// The low-pass kernel is [1,4,6,4,1]/16. Horizontal sums are kept in a five-row ring.
const Detail = (() => {
 let rows, lum, stride=0;
 function filter(data,w,h,mode){
  if(!mode || w<5 || h<5)return;
  if(stride!==w){
    stride=w;rows=new Uint16Array(w*5);lum=new Uint8Array(w*5);
  }
  const boost=mode===2?1.42:.82, cap=mode===2?17:10;
  for(let y=0;y<h;y++){
    const base=(y%5)*w;
    for(let x=0,k=4*y*w;x<w;x++,k+=4)
      lum[base+x]=(54*data[k]+183*data[k+1]+19*data[k+2]+128)>>8;
    for(let i=base+2;i<base+w-2;i++)
      rows[i]=lum[i-2]+4*(lum[i-1]+lum[i+1])+6*lum[i]+lum[i+2];
    if(y<4)continue;
    const p0=((y-4)%5)*w,p1=((y-3)%5)*w,p2=((y-2)%5)*w,p3=((y-1)%5)*w;
    for(let x=2,k=((y-2)*w+2)*4;x<w-2;x++,k+=4){
      const i=p2+x,c=lum[i];
      const mid=(rows[p0+x]+rows[base+x]+4*(rows[p1+x]+rows[p3+x])+6*rows[i])/256;
      const diff=c-mid, amount=Math.abs(diff);
      if(amount<=1.35)continue; // Flat walls, codec speckle and small sensor fluctuations.
      const l=lum[i-1],r=lum[i+1],u=lum[p1+x],d=lum[p3+x];
      const gx=Math.abs(l-r)+.5*Math.abs(lum[i-2]-lum[i+2]);
      const gy=Math.abs(u-d)+.5*Math.abs(lum[p0+x]-lum[base+x]);
      const detail=Math.min(1,(gx+gy)/22);
      const fine=c-.25*(l+r+u+d);
      // A sharp, isolated dot has no spatial support. Avoid bright outlines on hard edges.
      const edge=Math.max(.15,1-amount/60);
      const strength=(amount-1.35+.2*Math.min(amount,Math.abs(fine)))*boost*detail*edge;
      const lo=Math.min(l,r,u,d,lum[i-2],lum[i+2],lum[p0+x],lum[base+x]);
      const hi=Math.max(l,r,u,d,lum[i-2],lum[i+2],lum[p0+x],lum[base+x]);
      const change=diff>0?Math.min(strength,cap,hi+3-c,255-Math.max(data[k],data[k+1],data[k+2])):
        Math.min(strength,cap,c-lo+3,Math.min(data[k],data[k+1],data[k+2]));
      if(change<.5)continue;
      const delta=diff>0?Math.round(change):-Math.round(change);
      data[k]+=delta;data[k+1]+=delta;data[k+2]+=delta;
    }
  }
 }
 function apply(ctx,mode){
  if(mode!==1&&mode!==2)return;
  const {width,height}=ctx.canvas;
  const image=ctx.getImageData(0,0,width,height);
  filter(image.data,width,height,mode);
  ctx.putImageData(image,0,0);
 }
 return {filter,apply};
})();
if(typeof module!=='undefined')module.exports=Detail;
