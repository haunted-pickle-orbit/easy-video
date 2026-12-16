# HaoJian · A mobile video editor for the browser

[简体中文](README.md) · English

**[Try it in your browser](https://haunted-pickle-orbit.github.io/easy-video/?v=0.3.0)** · [Download the single-file offline edition](https://github.com/haunted-pickle-orbit/easy-video/releases/latest/download/HaoJian.html) · [View the editor at full size](docs/showcase/editor.png)

Cut a long pause between a teacher’s question and a student’s answer. Move in **0.1-second steps** or **one source frame at a time**, listen across the cut, then export separate clips or a single video.

HaoJian (昊好剪) is free, with no account or watermark. Your footage stays on your device and the original files stay intact. The offline edition runs from one HTML file without a server, AI model or API key. **The interface is in Chinese.** This guide pairs the main controls with their on-screen labels.

<p align="center">
  <img src="docs/showcase/cut-demo.gif" width="31%" alt="Select seconds 4 to 7, cut the pause, merge and save as MP4">
  <img src="docs/showcase/captions.png" width="31%" alt="Preview an extra-large caption and optionally apply its size to all clips">
  <img src="docs/showcase/save-options.png" width="31%" alt="Export two clips of 4 and 15.8 seconds separately or one 19.8-second video">
</p>

[Watch the 15-second walkthrough](docs/showcase/cut-demo.gif) · [See caption sizes](docs/showcase/captions.png) · [Compare export options](docs/showcase/save-options.png)

## Make your first cut

Try the built-in illustrated lesson with synthetic narration. You can leave your gallery closed. The GIF shows Edge emulating a phone touchscreen, with orange outlines marking taps and some waits shortened.

1. Tap **用一段课堂示例练习** (try the classroom sample). The 22.8-second clip includes three seconds of waiting after a question.
2. Tap **填写起止时间** (enter times). Enter **4** for the start and **7** for the end. Tap **选中这段** (select), then **试听选段** to preview the pause.
3. Tap **删除这段** (remove). You now have two clips of **4** and **15.8 seconds**. Tap **试听接缝** to hear the transition. If you clipped a syllable, undo at the top and adjust the range.
4. Tap **导出** (export) → **合成 1 个视频** (merge) → **保存合成视频 MP4** (save). Expect a video of about **19.8 seconds**.

To practice keeping a fixed duration, reopen the sample, tap **10 秒**, preview the selection, then tap **保留这段** (keep).

## Import footage from your phone

- In WeChat, choose **··· → 在浏览器打开** before selecting files. You can also copy the URL into a recent Chrome or Edge browser. Moving to another browser leaves the current edit behind.
- Tap **选择视频** to select one or more videos. If the gallery does not open, try **从文件选一条** (pick a file), then **从文件再添加一条** to add another.
- If the sample is loading, give it time to open. **仅能预览** means the browser can play the video but lacks the features needed for editing and export.
- Reordering, previewing a cut and matching frames require adjacent clips. Add another video or use **在此分开** (split here). Undo becomes available after an edit.
- Save before closing or refreshing the page. The editor does not keep drafts.

## Save individual clips or one video

Splitting a 13-second video at second 6 gives you clips of **6 and 7 seconds**. For two 6-second clips, select the second clip, tap **自定义** (custom), enter 6 seconds, select the range and tap **保留这段**.

- **Separate files.** Tap **导出** → **单独导出第 1 段** → **保存第 1 段 MP4**. Check the download, then choose **继续导出第 2 段** and save again. You can export just one clip. Each clip keeps its own orientation, resolution, captions and audio. Music starts at the clip’s position in the full sequence.
- **One file.** Tap **导出** → **合成 1 个视频** → **保存合成视频 MP4**. Two 6-second clips make a 12-second video. **预览全部** previews the full sequence with music.
- **Only one clip in the editor.** Export prepares it directly. Tap the green save button and wait for the browser to finish downloading.

### Find a saved video

Search for **昊好剪** in your file manager or check the browser’s Downloads list. Videos may take time to appear in your gallery. Where supported, **自己选择保存位置** lets you choose a folder. WeChat’s built-in browser can block downloads.

Suggested filenames include 第1段 (clip 1), 第2段 (clip 2) or 合成 (merged). **保存的视频在哪儿？** on the home screen shows the last five suggested filenames in this browser. The list records save requests, so check Downloads for completion. It contains no source filenames, footage or drafts. Clearing it leaves your videos intact. It cannot track renames, older versions’ downloads or other browsers.

## Keep 30 seconds or enlarge captions

1. Pause where the clip should begin and tap **设为开头** (set start).
2. Tap **30 秒** to select the next 30 seconds. Starting at second 5 sets the end to second 35. If the video ends sooner, the app shows the actual duration. Preview and tap **保留这段**.
3. For longer clips, use **1 分钟**, **自定义** (2, 3 or 5 minutes, or any duration in seconds) or **到片尾** (to the end). The ±1 s and ±0.1 s buttons move the playhead.
4. Tap **加字幕**, type your text, choose a size and tap **完成**. Sizes run from 小号 (small) to 特大 (extra large), with 大号 (large) selected by default. **所有片段用这个字号** applies the size across clips while keeping each caption’s text. Tap **改字幕** to edit. A caption lasts for the whole clip, so split first to caption only a portion.
5. Export and save. Holding the final frame adds time to the result.

## Fine-tune a sequence

- **Choose the exact frame.** Pause near the cut, then use **上一帧** (previous frame) or **下一帧** (next frame). Set the start and end with **设为开头** and **设为结尾**. The end is exclusive. To keep the current frame, advance one frame before setting the end.
- **Check the dialogue.** Select a thumbnail and use **前移** or **后移** to put each answer after its question. **试听接缝** plays up to 1.6 seconds on either side of a cut.
- **Match two takes.** Pause on a frame you want to keep, tap **标记想留的画面**, then **逐帧找接点**. The editor compares brightness, color, edges and motion within up to three seconds on each side of a join, protecting marked frames. Optional zoom alignment crops the edges. Preview the change and undo if needed. Visual matching cannot interpret dialogue or guarantee that actions line up.
- **Sharpen.** Pause and tap **锐化** to compare original, natural (default) and stronger settings. Hold to see the original. Sharpening uses local luminance differences, limits noise and high-contrast edges, then adds captions. It cannot restore detail lost to severe defocus or motion blur.
- **Sound and framing.** In **字幕与声音**, adjust the original volume, rotate a clip, restore its full framing, hold the final frame or loop music across the sequence.

### Import an edit list

Tap **导入剪辑单**. Source numbers follow first appearance and can repeat. For this example, load two videos first. These lines select one range from each video in order. Choose the merged export to save one video.

```text
第1条 2秒到6秒
第2条 1.3秒到5秒
```

You can also paste JSON. Times are seconds in each original source, including the start and excluding the end. This example keeps four seconds from the first video and holds the last frame of the second clip for 0.48 seconds. Optional fields `caption` and `captionSize` set text and size (0–3, small to extra large).

```json
[{"source":1,"start":2,"end":6,"sharp":1},{"source":2,"start":1.3,"end":5,"hold":0.48}]
```

The editor does not exchange chat messages or infer timestamps from free-form descriptions.

## Compatibility and limits

- Export re-encodes the video. For a merged video, the first clip sets the aspect ratio. By default the longest source edge sets the size, capped at 3840 pixels on the long side and roughly 4K total pixels. Mixed orientations may have black bars. Enlarging small sources adds no real detail. A smaller output option saves space.
- Editing requires WebCodecs. The editor tries H.264/AAC in MP4 first, then WebM if necessary. Some galleries and messaging apps cannot play WebM. H.265 import depends on your device and browser. Prefer SDR H.264/AAC footage. HDR color fidelity is unsupported.
- Keep the original files and test a short clip first. Long, high-resolution exports use more memory and battery. Keep the tab in the foreground. Playback and frame stepping depend on device decoding speed.
- For a native Android timeline, see the separate [RooMCutNext](https://github.com/bones0008/RooMCutNext) project. Related work includes [Mediabunny](https://github.com/Vanilagy/mediabunny) and [brainCUT](https://github.com/swimmingbrain/braincut).

## Feedback

If HaoJian helped you finish a video, consider starring the project. To [report a problem](https://github.com/haunted-pickle-orbit/easy-video/issues), include your device, browser, steps and on-screen message. Try reproducing it with the sample so you can keep real classroom footage and personal details private.

## Build and test

Run `node build.mjs` with Node.js 18+ to generate the standalone `index.html`. Building requires no network access or package installation. Tests need Playwright and Edge, or set `BROWSER_CHANNEL` to `chrome` for Chrome.

```sh
node tests/detail.cjs
node tests/separate.cjs
node tests/save-as.cjs
node tests/duration.cjs
node tests/captions.cjs
node tests/startup.cjs
node tests/picker.cjs
node tests/controls.cjs
node tests/workflow.cjs
node tests/frames.cjs
```

Touch tests wait for a browser file chooser request before supplying the sample. The picker suite runs Edge and Chrome by default. Use `BROWSER_CHANNEL` to select one. Startup tests simulate a WeChat user agent, slow script loading and unavailable encoders. Check gallery permissions, the WeChat browser and downloads on a physical phone as well.

[Saving and downloads](src/save.js) · [Duration and caption controls](src/controls.js) · [Frame matching](src/match.js) · [Encoding](src/export.js) · [Sharpening](src/sharpen.js) · [Framing and layout](src/model.js)

## Credits

The offline file includes the unmodified [Mediabunny 1.66.8 browser bundle](https://www.npmjs.com/package/mediabunny/v/1.66.8) ([MPL 2.0](vendor/Mediabunny-LICENSE.txt), [corresponding source](https://github.com/Vanilagy/mediabunny/tree/v1.66.8/src)) and a subset of [Lucide](https://github.com/lucide-icons/lucide) icons ([license](vendor/Lucide-LICENSE.txt)). The sample illustrations come from the companion project [昊好读](https://github.com/haunted-pickle-orbit/easy-ppt).
