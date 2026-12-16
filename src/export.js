/* 普通脚本，依赖全局 Mediabunny 和 drawFrame(ctx, canvas, clip)。
 * [start, end) 是源视频秒数。按原帧的显示时间裁切，编码不依赖实时播放。
 * 音频按整部影片累计的 48 kHz 样本数对齐。所有输入均为本地 File / AudioBuffer。
 */
(() => {
  'use strict';
  const HZ = 48000;
  const STEREO = { numberOfChannels: 2, sampleRate: HZ };
  const AUDIO_RATE = 128000;
  const ABORT = () => new DOMException('已取消导出。', 'AbortError');
  const gain = n => n == null ? 1 : Math.max(0, Math.min(1, n));
  const audible = clip => !clip.muted && gain(clip.volume) > 0;
  const span=c=>c.end-c.start+(c.hold||0);
  function check(signal) {
    if (signal?.aborted) throw ABORT();
  }

  // 每块直接交给 Blob 存放。封装器回写 MP4/WebM 文件头时只重组对应块。
  function blobTarget(B) {
    const size = 1024 * 1024, blocks = [];
    const stream = new WritableStream({
      write({ position, data }) {
        const i = Math.floor(position / size), local = position % size;
        const old = blocks[i] || new Blob();
        const gap = Math.max(0, local - old.size);
        blocks[i] = new Blob([old.slice(0, local), new Uint8Array(gap), data, old.slice(local + data.length)]);
      }
    });
    return {
      target: new B.StreamTarget(stream, { chunked: true, chunkSize: size }),
      result: type => new Blob(blocks, { type })
    };
  }

  // 部分 Android WebView 不提供默认的 H.264 High Profile，却能编码 Main 或 Baseline。
  // 按宏块数、单边上限和码率选择 Level，竖屏与横屏使用相同规则。
  function avcAlternatives(width, height, bitrate) {
    const x = Math.ceil(width / 16), y = Math.ceil(height / 16);
    // H.264 Annex A，依次是 level_idc、MaxFS、Main/Baseline 最大码率（Mbps）。
    const level = [
      [30, 1620, 10], [31, 3600, 14], [32, 5120, 20],
      [40, 8192, 20], [41, 8192, 50], [42, 8704, 50],
      [50, 22080, 135], [51, 36864, 240]
    ].find(([, max, rate]) => x * y <= max && Math.max(x, y) ** 2 <= 8 * max && bitrate <= rate * 1e6);
    if (!level) return [];
    return ['4d00', '4200'].map(profile => ({ fullCodecString: 'avc1.' + profile + level[0].toString(16) }));
  }

  async function chooseFormat(B, width, height, sound) {
    const bitrate = Math.min(60000000, Math.max(2500000, Math.round(width * height * 8)));
    for (const [video, audio] of [['avc', 'aac'], ['vp8', 'opus'], ['vp9', 'opus']]) {
      if (sound && !await B.canEncodeAudio(audio, { ...STEREO, bitrate: AUDIO_RATE })) continue;
      const mp4 = video === 'avc';
      const profiles = mp4 ? [{}, ...avcAlternatives(width, height, bitrate)] : [{}];
      for (const profile of profiles) {
        const config = { bitrate, latencyMode: 'quality', ...profile };
        if (!await B.canEncodeVideo(video, { width, height, ...config })) continue;
        return {
          video: { codec: video, ...config },
          audio: { codec: audio, bitrate: AUDIO_RATE },
          format: mp4 ? new B.Mp4OutputFormat({ fastStart: false }) : new B.WebMOutputFormat(),
          mime: mp4 ? 'video/mp4' : 'video/webm'
        };
      }
    }
    throw Error('当前浏览器没有可用的导出编码器。请用新版 Chrome 或 Edge 打开。');
  }

  function open(B, clip) {
    return new B.Input({ formats: B.ALL_FORMATS, source: new B.BlobSource(clip.file) });
  }
  async function needsSound(B, clips, signal) {
    const seen = new Set();
    for (const clip of clips) {
      check(signal);
      if (!audible(clip) || seen.has(clip.file)) continue;
      seen.add(clip.file);
      const input = open(B, clip);
      try { if (await input.getPrimaryAudioTrack()) return true; }
      finally { input.dispose(); }
    }
    return false;
  }

  // 同一时基内混音，采样率不同时线性插值。只有背景音乐按整片时间循环。
  function mix(out, source, volume, position, first, limit, repeat) {
    const rate = source.sampleRate / HZ, n = source.length;
    for (let ch = 0; ch < 2; ch++) {
      const dest = out.getChannelData(ch);
      const src = source.getChannelData(Math.min(ch, source.numberOfChannels - 1));
      for (let i = first; i < limit; i++) {
        let p = (position + i) * rate;
        p = repeat ? p % n : Math.max(0, Math.min(n - 1, p));
        const a = Math.floor(p), b = a === n - 1 ? (repeat ? 0 : a) : a + 1;
        dest[i] += volume * (src[a] + (src[b] - src[a]) * (p - a));
      }
    }
  }

  async function* soundBlocks(B, track, clip, offset, music, signal) {
    const base = Math.round(offset * HZ);
    // For separate files, retain the song position from the combined movie.
    const musicStart = base + Math.round((music?.offset || 0) * HZ);
    const length = Math.round((offset + span(clip)) * HZ) - base;
    const it = track ? new B.AudioBufferSink(track).buffers(clip.start, clip.end) : null;
    let packet;
    try {
      for (let cursor = 0; cursor < length;) {
        check(signal);
        const count = Math.min(HZ / 4, length - cursor);
        const block = new AudioBuffer({ ...STEREO, length: count });
        if (music) mix(block, music.buffer, gain(music.volume), musicStart + cursor, 0, count, true);
        // 缺少音轨或音频前后有空隙时，保留相应长度的静音，不让下个片段提前。
        if (it) {
          for (;;) {
            check(signal);
            packet ??= await it.next();
            if (packet.done) break;
            const { timestamp, buffer } = packet.value;
            const start = (timestamp - clip.start) * HZ - cursor;
            const stop = Math.min(Math.round(start + buffer.duration * HZ),Math.round((clip.end-clip.start)*HZ)-cursor);
            if (start >= count) break;
            if (stop > 0 && stop > start) {
              mix(block, buffer, gain(clip.volume), -start,
                Math.max(0, Math.round(start)), Math.min(count, stop), false);
            }
            if (stop > count) break;
            packet = null;
          }
        }
        cursor += count;
        for (let ch = 0; ch < 2; ch++) {
          const data = block.getChannelData(ch);
          for (let i = 0; i < data.length; i++) data[i] = Math.min(1, Math.max(-1, data[i]));
        }
        yield block;
      }
    } finally { await it?.return(); }
  }

  async function renderClip(B, input, clip, offset, context, video, audio, music, signal, progress) {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) {
      throw Error('无法解码画面。请换用 H.264 格式的 MP4，或在新版浏览器中打开。');
    }
    const sound = audio && audible(clip) ? await input.getPrimaryAudioTrack() : null;
    if (sound && !await sound.canDecode()) throw Error('无法读取原声。请换用 AAC 音频，或将这个片段静音。');

    const w = await track.getDisplayWidth(), h = await track.getDisplayHeight();
    const { width, height } = context.canvas, swap = clip.rotation % 180 === 90;
    const scale = Math.min(1, (swap ? height : width) / w, (swap ? width : height) / h);
    // Paint while we still own the decoder frame. On hardware HEVC decoders a
    // queued draw can otherwise see the next occupant of the same texture.
    const sink = new B.VideoSampleSink(track);
    const frame = document.createElement('canvas');
    frame.width=Math.max(1,Math.round(w*scale));
    frame.height=Math.max(1,Math.round(h*scale));
    const pixels=frame.getContext('2d',{alpha:false,willReadFrequently:true});
    const audioIt = audio && soundBlocks(B, sound, clip, offset, music, signal);
    const length = clip.end - clip.start;
    // 跳过时间戳舍入引起的微秒级伪帧。按下一帧的起点确定当前帧时长，也支持可变帧率。
    const eps = Math.min(0.000005, length / 10);
    let prev, audioUntil = 0;
    const writeFrame = async end => {
      check(signal);
      context.save();
      try { prev.sample.draw(pixels,0,0,frame.width,frame.height);
        drawFrame(context, frame, clip, prev.time); }
      finally { context.restore(); }
      await video.add(offset + prev.time, end - prev.time, prev.time === 0 ? { keyFrame: true } : undefined);
      if (end===length && clip.hold) {
        const n = Math.ceil(clip.hold * 25);
        for(let j=0;j<n;j++) await video.add(offset+end+clip.hold*j/n,clip.hold/n);
      }
      while (audioIt && audioUntil < (end===length ? span(clip) : end)) {
        check(signal);
        const { value, done } = await audioIt.next();
        if (done) break;
        await audio.add(value);
        audioUntil += value.duration;
      }
      progress(offset + end);
    };
    try {
      for await (const sample of sink.samples(clip.start + eps, clip.end - eps)) {
        try {
          check(signal);
          const time = prev ? sample.timestamp - clip.start : 0;
          if (time >= length - .00002 && prev) break;
          if (prev && time <= prev.time + eps) continue;
          if (prev) await writeFrame(time);
          prev?.sample.close();
          prev = { sample, time };
        } finally { if (sample !== prev?.sample) sample.close() }
      }
      if (!prev) throw Error('这一段没有可读取的画面，请检查起止时间。');
      await writeFrame(length);
    } finally { prev?.sample.close();frame.width=frame.height=0;await audioIt?.return(); }
  }

  window.exportMovie = async function exportMovie({ clips, width = 1280, height = 720, signal, onProgress, music, onCover }) {
    check(signal);
    const B = window.Mediabunny;
    if (!B || !window.VideoEncoder || !window.VideoDecoder) {
      throw Error('当前浏览器无法精确导出视频。请用新版 Chrome 或 Edge 打开。');
    }
    if (!clips?.length) throw Error('请先添加视频。');
    for (const c of clips) {
      if (!(c.file instanceof Blob) || !Number.isFinite(c.start) || !Number.isFinite(c.end)
          || c.start < 0 || c.end - c.start < 0.001) throw Error('请检查每段视频的素材和起止时间。');
    }
    if (!music?.buffer?.length || !gain(music.volume)) music = null;
    const total = clips.reduce((sum, clip) => sum + span(clip), 0);
    onProgress?.(0);
    const withAudio = Boolean(music) || await needsSound(B, clips, signal);
    const fmt = await chooseFormat(B, width, height, withAudio);
    check(signal);
    const dest = blobTarget(B);
    const output = new B.Output({ format: fmt.format, target: dest.target });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently:true });
    if (!context) throw Error('画面创建失败。请关闭其他标签页，再试一次。');
    const video = new B.CanvasSource(canvas, fmt.video);
    output.addVideoTrack(video);
    const audio = withAudio ? new B.AudioBufferSource(fmt.audio) : null;
    if (audio) output.addAudioTrack(audio);
    let offset = 0, index = 0;
    try {
      await output.start();
      for (const clip of clips) {
        check(signal);
        index++;
        const input = open(B, clip);
        try {
          await renderClip(B, input, clip, offset, context, video, audio, music, signal,
            t => {
              if(onCover){onCover(canvas);onCover=null}
              onProgress?.(Math.min(0.99, t / total));
            });
        } finally { input.dispose(); }
        offset += span(clip);
      }
      check(signal);
      await output.finalize();
      check(signal);
      const result = dest.result(fmt.mime);
      if (!result.size) throw Error('导出文件为空。');
      onProgress?.(1);
      return fmt.mime==='video/mp4'?await normalizeAvc(result):result;
    } catch (e) {
      if (output.state === 'started') await output.cancel().catch(() => {});
      if (signal?.aborted) throw ABORT();
      throw new Error((index ? '第 ' + index + ' 段：' : '') + (e.message || '导出失败。'), { cause: e });
    } finally {
      canvas.width = canvas.height = 0;
    }
  };
})();
