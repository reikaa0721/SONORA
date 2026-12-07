# 音乐宇宙 · SONORA

[打开线上网站](https://sonora-music-universe.vercel.app/) · Vercel Hobby

SONORA 是一个在浏览器里运行的音乐可视化装置。导入本地音乐，或播放内置的原创合成音轨 **Perihelion**，即可看到实时频谱如何改变空间中的线条、粒子和地形。

## 使用

- **Import audio** 打开文件选择器，也可以把音频文件拖到主画面。
- **Play demo** 播放循环演示。播放器支持暂停、拖动时间轴、调节音量和静音。
- **Solar Flux** 是由发光丝线织成的扭曲环面。**Ion Bloom** 是青色晶体球。**Afterwave** 是持续位移的紫色地形。
- 拖动画面改变观察角度。桌面键盘可用 `Space` 播放或暂停，`1`、`2`、`3` 切换形态，`F` 切换全屏。

音频和频谱分析始终在设备上完成。MP3、WAV、FLAC、M4A 等格式的解码取决于浏览器。对超过 32 MB 的文件，播放和实时频谱保持可用，时间轴以简洁的进度线显示。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```sh
npm ci
npm run dev
npm run build
npm run preview
```

## 实现

使用原生 JavaScript、Web Audio API、Canvas 2D 和 Vite。Web Audio 分析器将 8192 点 FFT 的读数汇总为 64 个对数频带，场景按频带和低中高频能量调整三维顶点，再通过透视投影绘制。开启系统减少动态效果设置时，画面使用静态构型，实时频谱仍持续更新。

场景、几何、演示音频均由源码实时生成。Space Grotesk 与 IBM Plex Mono 字体及其 SIL Open Font License 随仓库保存。
