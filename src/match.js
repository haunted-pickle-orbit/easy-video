/* 按源视频时间戳找相似的接点。只处理本机的相邻画面，不分析声音，不识别动作含义。 */
(() => {
  'use strict';
  const W = 36, H = 54, N = W * H;
  const EPS = 0.000005;
  const weights = new Float32Array(N);
  let total = 0;
  for (let i = 0; i < N; i++) {
    const x = (i % W + .5) / W - .5, y = (Math.floor(i / W) + .5) / H - .45;
    // 既比较背景和取景，也让中央的主体占更多权重。
    weights[i] = 1 + 4 * Math.exp(-14 * (x * x + y * y));
    total += weights[i];
  }
  function check(signal) {
    if (signal?.aborted) throw new DOMException('已停止匹配。', 'AbortError');
  }

  function describe(canvas, time) {
    const rgba = canvas.getContext('2d',{willReadFrequently:true}).getImageData(0, 0, W, H).data;
    const y = new Uint8Array(N), u = new Int16Array(N), v = new Int16Array(N);
    for (let p = 0; p < N; p++) {
      const r = rgba[p*4], g = rgba[p*4+1], b = rgba[p*4+2];
      y[p] = (77*r + 150*g + 29*b) >> 8;
      u[p] = b - y[p];
      v[p] = r - y[p];
    }
    return features(time, y, u, v);
  }
  function features(time, y, u, v) {
    const edge = new Uint16Array(N);
    let sum = 0, sum2 = 0;
    for (let p = 0; p < N; p++) {
      sum += y[p] * weights[p];
      sum2 += y[p] * y[p] * weights[p];
      if (p >= W && p % W) edge[p] = Math.abs(y[p]-y[p-W]) + Math.abs(y[p]-y[p-1]);
    }
    return { time, y, u, v, edge, mean: sum/total, variance: sum2/total - (sum/total)**2 };
  }

  async function read(B, clip, from, to, signal, progress) {
    const input = new B.Input({ formats:B.ALL_FORMATS, source:new B.BlobSource(clip.file) });
    const frames = [];
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track || !await track.canDecode()) throw Error('无法读取画面，请换用 H.264 视频。');
      const rotation = ((await track.getRotation()) + (clip.rotation || 0) + 360) % 360;
      const sink = new B.CanvasSink(track, { width:W, height:H, fit:'fill', rotation, poolSize:0 });
      for await (const {timestamp, canvas} of sink.canvases(from + EPS, to - EPS)) {
        check(signal);
        if (timestamp < from - EPS || timestamp >= to - EPS) continue;
        if (frames.length && timestamp <= frames[frames.length-1].time + EPS) continue;
        frames.push(describe(canvas, Math.max(from, timestamp)));
        if (frames.length % 6 === 0) progress((timestamp-from)/(to-from));
      }
    } finally {
      input.dispose();
    }
    check(signal);
    progress(1);
    return frames;
  }

  function motionFeatures(frames) {
    // 按真实时间差而非帧号比较动作，允许两个片段的帧率不同。
    let before = 0, after = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      while (before < i-1 && frames[before+1].time <= f.time-.075) before++;
      while (after < frames.length-1 && frames[after].time < f.time+.075) after++;
      const a = frames[before], b = frames[after], motion = new Int16Array(N);
      const scale = .15 / Math.max(.075, b.time - a.time);
      let energy = 0;
      for (let p = 0; p < N; p++) {
        motion[p] = Math.round((b.y[p] - a.y[p]) * scale);
        energy += Math.abs(motion[p]) * weights[p];
      }
      f.motion = motion;
      f.energy = energy / total;
    }
    return frames;
  }

  // 第二个画面相对第一个画面的缩放与位移（相对左上角，以画面宽、高为单位）。
  // 只建议在视野以内取景，不扩大边界，也不把缩放写回原片。
  const identity = { scale:1, dx:0, dy:0 };
  function geometry(scale, x, y) {
    scale = Math.max(1, Math.min(1.65,scale));
    const clamp = q=>Math.max(1-scale,Math.min(0,q));
    return {scale, dx:clamp(x), dy:clamp(y)};
  }
  function indexes({scale,dx,dy}, step) {
    const list = [], half = Math.floor(step/2);
    for (let j=half;j<H;j+=step) {
      const y = (j+.5-dy*H)/scale-.5;
      for (let i=half;i<W;i+=step) {
        const x = (i+.5-dx*W)/scale-.5, l = Math.min(W-2,Math.floor(x)), t = Math.min(H-2,Math.floor(y));
        list.push({p:j*W+i, at:t*W+l, u:x-l, v:y-t});
      }
    }
    return list;
  }
  function sample(values,at,u,v) {
    return (values[at]*(1-u)+values[at+1]*u)*(1-v)+(values[at+W]*(1-u)+values[at+W+1]*u)*v;
  }
  function reframe(frame, map) {
    const y = new Uint8Array(N), u = new Int16Array(N), v = new Int16Array(N);
    for (const m of map) {
      y[m.p]=Math.round(sample(frame.y,m.at,m.u,m.v));
      u[m.p]=Math.round(sample(frame.u,m.at,m.u,m.v));
      v[m.p]=Math.round(sample(frame.v,m.at,m.u,m.v));
    }
    return features(frame.time,y,u,v);
  }

  // 在代表帧上用加权相关系数粗定位取景，随后对每个源帧进行详细比较。
  function locate(a, b, transform, step) {
    const map = indexes(transform,step);
    const line = new Float32Array(map.length);
    let best = {rank:-Infinity};
    for (const right of b) {
      let sum = 0, square = 0, n = 0;
      for (let i=0;i<map.length;i++) {
        const m=map[i], w=weights[m.p], l=sample(right.y,m.at,m.u,m.v);
        line[i]=l;
        sum+=l*w; square+=l*l*w; n+=w;
      }
      const spread = square - sum*sum/n;
      if (spread < 36*n) continue;
      for (const left of a) {
        let s=0, t=0, product=0;
        for (let i=0;i<map.length;i++) {
          const p=map[i].p, x=left.y[p], wx=x*weights[p];
          s+=wx; t+=x*wx; product+=line[i]*wx;
        }
        const variance=t-s*s/n;
        if (variance < 36*n) continue;
        const corr=(product-s*sum/n)/Math.sqrt(variance*spread);
        const rank=corr-.07*(transform.scale-1);
        if (rank>best.rank) best={rank,transform,left,right};
      }
    }
    return best;
  }
  const yieldUI = ()=>new Promise(resolve=>setTimeout(resolve,0));
  async function align(a,b,signal) {
    const reps=frames=>Array.from({length:5},(_,i)=>frames[Math.round(i*(frames.length-1)/4)]);
    const aa=reps(a), bb=reps(b);
    let best=locate(aa,bb,identity,3);
    const baseline=best.rank;
    if (baseline>.97) return identity;
    for (let level=1;level<=8;level++) {
      const zoom=level*.08;
      for (let i=0;i<=level*2;i++) for (let j=0;j<=level*2;j++) {
        const t=geometry(1+zoom,-.04*i,-.04*j);
        const test=locate(aa,bb,t,3);
        if (test.rank>best.rank) best=test;
      }
      check(signal);
      if (level%2===0) await yieldUI();
    }
    if (best.rank<.47 || best.rank<baseline+.06) return identity;
    // 局部细化，缩放时固定取景中心，避免构图跟着缩放漂移。
    for (const step of [.02,.01,.005]) {
      const {scale,dx,dy}=best.transform;
      const aa=[best.left], bb=[best.right];
      best=locate(aa,bb,best.transform,1);
      for (const z of [-2*step,0,2*step]) for (const x of [-step,0,step]) for (const y of [-step,0,step]) {
        const t=geometry(scale+z,dx+x-z/2,dy+y-z/2);
        const test=locate(aa,bb,t,1);
        if (test.rank>best.rank) best=test;
      }
      check(signal);
    }
    return best.rank>=.49 ? best.transform : identity;
  }

  function compare(a, b) {
    let light = 0, color = 0, edge = 0, motion = 0, product = 0;
    for (let i = 0; i < N; i++) {
      const w = weights[i];
      light += w * Math.abs(a.y[i] - b.y[i]);
      color += w * (Math.abs(a.u[i] - b.u[i]) + Math.abs(a.v[i] - b.v[i]));
      edge += w * Math.abs(a.edge[i] - b.edge[i]);
      motion += w * Math.abs(a.motion[i] - b.motion[i]);
      product += a.y[i] * b.y[i] * w;
    }
    const correlation = (product/total - a.mean*b.mean) / Math.sqrt(Math.max(1, a.variance*b.variance));
    // 亮度、色差、轮廓和运动方向分别计分。没有细节的黑场、白场不作为依据。
    const error = (light + color*.50 + edge*.40 + motion*.65) / total + Math.abs(a.energy-b.energy)*.6;
    const score = Math.exp(-error / 140) * (.65+.35*Math.min(1,correlation));
    const usable = a.variance > 36 && b.variance > 36 && correlation > .48 && score >= .54;
    return { score, usable };
  }

  async function findJoin(B, left, right, signal, progress) {
    const original = { leftEnd:left.end, rightStart:right.start, matched:false, score:0, frames:0 };
    const from = Math.max(left.end-3, (left.start + left.end)/2, left.start+.5,
      Number.isFinite(left.anchor) ? left.anchor+.25 : left.start);
    const to = Math.min(right.start+3, right.start+.60*(right.end-right.start), right.end-.5,
      Number.isFinite(right.anchor) ? right.anchor-.25 : right.end);
    if (left.end-from <= 2*EPS || to-right.start <= 2*EPS) return original;
    const a = await read(B, left, from, left.end, signal, p=>progress(.4*p));
    let b = await read(B, right, right.start, to, signal, p=>progress(.4+.35*p));
    original.frames = a.length+b.length;
    if (a.length < 2 || b.length < 2) return original;
    const aspect=c=>c.rotation%180 ? c.h/c.w : c.w/c.h;
    const sameShape=Math.abs(Math.log(aspect(left)/aspect(right)))<.06;
    const alignment=sameShape ? await align(a,b,signal) : identity;
    if (alignment.scale>1) {
      const map=indexes(alignment,1);
      b=b.map(f=>reframe(f,map));
    }
    motionFeatures(a); motionFeatures(b);
    progress(.8);
    let best = null, nextYield = performance.now()+20;
    for (const x of a) {
      check(signal);
      for (const y of b) {
        const {score, usable} = compare(x,y);
        original.score = Math.max(score, original.score);
        if (!usable) continue;
        const trim = left.end - x.time + y.time - right.start;
        // 画面同样接近时优先少剪。相同的帧由后段保留，前段在这帧开始前结束。
        const rank = score - .0005*trim;
        if (!best || rank > best.rank) best = { rank, leftEnd:x.time, rightStart:y.time, score };
      }
      if (performance.now() >= nextYield) {
        progress(.8+.2*(x.time-from)/(left.end-from));
        await yieldUI();
        nextYield = performance.now()+20;
      }
    }
    check(signal);
    if (!best) return original;
    return { leftEnd:best.leftEnd, rightStart:best.rightStart, score:best.score, matched:true, frames:original.frames, alignment:{...alignment} };
  }

  window.matchCuts = async function matchCuts({ clips, signal, onProgress }) {
    check(signal);
    const B = window.Mediabunny;
    const out = clips.map(c=>({...c})), joins = [];
    const count = out.length-1;
    if (count > 0 && (!B || !window.VideoDecoder)) throw Error('浏览器不支持逐帧读取，请用新版 Chrome 或 Edge。');
    onProgress?.(0);
    for (let i = 0; i < count; i++) {
      check(signal);
      const left = out[i], right = out[i+1];
      const join = await findJoin(B, left, right, signal, p=>onProgress?.((i+p)/count));
      left.end = join.leftEnd;
      right.start = join.rightStart;
      joins.push(join);
      onProgress?.((i+1)/count);
    }
    if (count < 1) onProgress?.(1);
    check(signal);
    return {clips:out, joins};
  };
})();
