# popcut

照片踩点成片：拖进照片和一首歌，自动踩着鼓点剪成 1080×1920 的竖屏短片。全程在浏览器里完成，素材不上传。

*Beat-synced vertical reels from your photos, made entirely in the browser. No upload, no install.*

**[在线使用](https://itsshawnzzz.github.io/popcut/)** · **[下载单文件版](https://github.com/itsshawnzzz/popcut/releases/latest/download/popcut.html)**

![popcut 界面](docs/screenshot.png)

## 怎么用

- **在线版**：用 Chrome 或 Edge 打开 <https://itsshawnzzz.github.io/popcut/>。
- **单文件版**：下载 [`popcut.html`](https://github.com/itsshawnzzz/popcut/releases/latest/download/popcut.html)，用 Chrome 或 Edge 双击打开，断网也能用。
- **自己运行**：需要 Node 22 以上。

```sh
npm install
npm run dev      # 本地开发
npm test         # 单元测试
npm run build    # 生成单文件 dist/index.html
```

没有素材时点“载入示例”，图片和鼓点都由代码生成。

## 功能

- 识别歌曲的 BPM 和每一拍的位置，自动选出最响的一段，也可以拖动波形自己选。
- 三个模板：弹出放大、拍立得、快切闪白。
- 照片和视频混用，可调顺序、切换速度和画面文字。
- 导出 H.264 + AAC 的 MP4，或无声版（发布时在 Instagram 里配原声）。

## 它是怎么工作的

```
歌曲 ─ 解码 ─ 频谱通量 ─ 自相关求 BPM ─ 动态规划定每一拍 ─┐
                                                          ├─ 时间线 ─ drawReel(t) ─┬─ 预览
照片 / 视频 ───────────────────────── 模板（JSON）────────┘                        └─ 逐帧编码 ─ MP4
```

- **找鼓点**（`src/core/beat.ts`）：自己写的 FFT 和节拍跟踪，不依赖第三方库，放在 Web Worker 里运行，不卡界面。
- **预览和导出一致**：两边调用同一个 `drawReel(t)`，画面只由时间 `t` 决定。
- **音画同步**：预览只用音频时钟计时，不会越播越偏。
- **导出**（`src/media/export.ts`）：用 WebCodecs 调用浏览器自带的编码器，由 [Mediabunny](https://mediabunny.dev) 封装成 MP4。

## 做一个新模板

模板是纯数据，不用写代码。复制 `src/templates/pop.json`，改完在 `src/templates/index.ts` 里登记，再运行 `npm test` 检查格式。

| 字段 | 含义 |
|---|---|
| `beatsPerShot` | 每个素材占几拍 |
| `tailBeats` | 最后一张多停几拍 |
| `keep` | 下面保留几张旧画面 |
| `slots` | 小图轮流出现的位置和角度 |
| `keyframes` | 从出现到定格的动画，`at` 的单位是拍 |

## 已知限制

- 导出 MP4 需要 Chrome、Edge 或 Safari 26 以上。Firefox 只能导出 WebM。
- 浏览器打不开 HEIC 照片，要先转成 JPG。
- 视频素材自带的声音不会进入成片。
- 节奏自由或没有鼓点的歌可能识别不准，可以手动填 BPM。

## 许可证

代码为 [MIT](LICENSE)。打包文件内含 Mediabunny（MPL-2.0），以及字体 Special Elite（Apache-2.0）、Caveat 和 Anton（OFL-1.1）。请只使用你有权使用的音乐。
