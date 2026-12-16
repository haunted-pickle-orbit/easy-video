const assert=require('node:assert/strict');
const {filter}=require('../src/sharpen.js');
const E=require('../src/model.js');
const w=32,h=24;
function build(fn){
  const d=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++){
    const v=fn(i%w,i/w|0);
    d.set([v,v+5,v+10,255],i*4);
  }
  return d;
}
for(const mode of [0,1,2]){
  const flat=build((x,y)=>120+(x+y)%2);
  const copy=flat.slice();filter(copy,w,h,mode);
  assert.deepEqual(copy,flat);
}
const soft=build(x=>80+Math.max(0,Math.min(80,(x-14)*10)));
const natural=soft.slice(),strong=soft.slice();
filter(natural,w,h,1);filter(strong,w,h,2);
const p=(w*10+14)*4;
const hard=build(x=>x<15?80:160);
filter(hard,w,h,2);
assert.equal(hard[p],77); // high-contrast outline limited to three levels
assert(strong[p]<natural[p] && natural[p]<soft[p]);
for(const [arr,max] of [[natural,10],[strong,17]]){
  for(let i=0;i<arr.length;i+=4){
    assert.equal(arr[i+3],255);
    assert.equal(arr[i+2]-arr[i],10);
    assert(Math.abs(arr[i]-soft[i])<=max);
  }
}
const c={start:0,end:10,rotation:0,w:1080,h:1920};
assert.deepEqual(E.quality([c]),[1080,1920]);
assert.deepEqual(E.quality([c],1280),[720,1280]);
assert.equal(E.duration(E.cut(c,4,7,false)),7);
assert.equal(E.duration(E.cut(c,1,1+1/30,true)).toFixed(3),'0.033');
const fx={...c,hold:.48,fadeIn:true};
assert.deepEqual(E.cut(fx,1,3,false).map(p=>[p.fadeIn,p.hold]),[[true,0],[false,.48]]);
assert.deepEqual(E.cut(fx,0,3,false).map(p=>[p.fadeIn,p.hold]),[[true,.48]]);
assert.equal(E.parse('1:23.5'),83.5);
assert(Number.isNaN(E.parse('0:61')));
// Model full-width CJK characters, checking the transformed backing boxes as
// well as the text. The same caption must keep its wrapping on export.
const caption='今天我们一起读课文'.repeat(4);
assert.equal(caption.length,36);
for(const [width,height] of [[960,540],[540,960],[720,720]]){
  let unit,x0,y0,measured=0;
  const ctx={
    canvas:{width,height},save(){},restore(){},
    translate(x,y){x0=x;y0=y},scale(x,y){assert.equal(x,y);unit=x},
    measureText(t){measured++;return {width:Array.from(t).length*100}},
    fillRect(x,y,w,h){
      const {width:W,height:H}=this.canvas;
      assert.ok(x0+x*unit>=.05*W-1e-6 && x0+(x+w)*unit<=.95*W+1e-6);
      assert.ok(y0+y*unit>=.08*H-1e-6 && y0+(y+h)*unit<=.92*H+1e-6);
    },
    fillText(s){this.lines.push(s)}
  };
  function draw(captionSize){
    ctx.lines=[];
    E.drawCaption(ctx,{caption,captionSize});
    assert.equal(ctx.lines.join(''),caption);
    return {unit,lines:ctx.lines};
  }
  const sizes=[0,1,2,3].map(draw);
  for(let i=1;i<4;i++)assert.ok(sizes[i].unit>sizes[i-1].unit);
  assert.deepEqual(draw(undefined),sizes[2]);
  const calls=measured;
  draw(2);assert.equal(measured,calls);
  ctx.canvas={width:2*width,height:2*height};
  sizes.forEach((s,i)=>assert.deepEqual(draw(i),{unit:2*s.unit,lines:s.lines}));
}
console.log('锐化、画幅、剪切、字幕字号、换行和安全边距通过。');
