# Dance2Music

通过身体动作触发浏览器音频采样的独立网页工作台，默认进入节奏鼓点模式。从 AirMusic 的 `75b67b4` 拆分，仅保留 Dance2Music；使用独立仓库与提交历史。

## 功能

- **中国古典**：四肢动作驱动太鼓 Pattern、古筝与萧。
- **现代温柔**：身体动作生成大提琴旋律，并保留音频 2 的 MIDI 播放控制。
- **节奏鼓点（默认）**：分析四肢位置、速度、加速度，以 32 Step 量化触发 Planet Kit 的 16 个原始 WAV 采样；支持力度、音量、静音、试听和音色/概率编辑。
- **输入与预览**：实时摄像头、设备/分辨率选择、9 段测试视频、本地姿态识别模型、动作轨迹、实时钢琴卷帘。
- **录制导出**：节奏采样触发同时记录 MIDI，支持 MIDI 下载和量化 MusicXML 导出。节奏模式不请求 MIDI 权限、不向外部端口发送信号；其他两种辅助模式保留手动 MIDI 连接。
- **参数**：舞蹈轨迹与生成参数即时生效；节奏打击参数可通过本地服务保存到 `public/config/rhythm-percussion-settings.json`。
- **概率分布**：点击音序器的“查看概率分布”，可切换至 32 步纵向直方图。每步显示全部 16 个音色的首次抽样概率，与实际选音算法一致；参数变化即时更新，支持返回步进编辑。

沿用原项目的深色石墨界面、荧光绿状态和以画面为中心的布局。AirDJ、独立虚拟乐器、乐器教学曲库及其引擎未包含在本仓库。

## 本地运行

安装 Node.js 22.12 或更高版本，在项目目录执行：

```powershell
npm ci
npm run dev
```

打开 <http://localhost:5174>。默认进入节奏鼓点并载入测试视频 7（`29034875649-1-192.mp4`），可切换为实时摄像头。点击“启用声音”后动作即可触发采样；下方每轨的“试听”可单独播放音色并解锁浏览器音频。

推荐使用桌面版 Chrome 或 Edge。摄像头与 Web MIDI 需要 localhost 或 HTTPS；局域网 HTTP 地址通常不具备所需权限。

```powershell
npm run build
npm run preview
```

构建结果在 `dist/`，本地预览地址为 <http://localhost:4174>。生产构建包含模型、WASM、视频、参考伴奏、Pattern 及完整 drumkit 采样，不需要从运行时 CDN 加载识别资源。

## 浏览器采样发声

节奏鼓点使用原生 Web Audio：16 个 WAV 预先解码到内存，触发时创建独立音源并按力度调节音量，支持叠音与完整尾音。闭镲会截断开镲，主输出带动态压缩保护。浏览器要求第一次播放由点击解锁，刷新后需重新启用声音。加载失败会显示错误并可重试。

原始采样保存在根目录的 drumkit/，开发服务和生产构建自动提供这些文件；无需额外音源、MIDI 端口或 Ableton。映射按截图从左下角起逐行从左向右排列：

| Pitch | 原始采样 |
| --- | --- |
| 36 | Kick 909 DMX 2.wav |
| 37 | Snap Fingers SP.wav |
| 38 | Clap Layered.wav |
| 39 | Wood Block DMX Vinyl.wav |
| 40 | Snare Vintage DM.wav |
| 41 | Kick Mule Hit.wav |
| 42 | Hihat Closed Vintage DM.wav |
| 43 | Guitar Jazz Mute C3.wav |
| 44 | Hihat Closed DM Accent.wav |
| 45 | Tom 808 DMX.wav |
| 46 | Hihat Open DM Vintage.wav |
| 47 | Tom 808 Hi DMX.wav |
| 48 | Synth Prism Dmin 2.wav |
| 49 | Synth Prism Emin 2.wav |
| 50 | Crash 808 Prommer.wav |
| 51 | Shaker DMX Vinyl 2.wav |

截图中两组同名缩略标签分别按 Vintage/Accent 闭镲、Dmin/Emin Synth Prism 区分，完整文件名可通过试听按钮的提示查看。

已有 15 轨配置会按原节奏角色迁移至 16 个采样，保留检测阈值、BPM、步进状态及概率参数；保存后写入 planet-v1 配置。每轨可从 36–51 的采样列表选择音色。

## 辅助舞蹈模式的 MIDI 路由

中国古典和现代温柔是辅助模式，沿用原 MIDI 生成流程，其乐器音色仍需由外部宿主提供。节奏鼓点已直接在网页内发声。Windows 可创建 `loopMIDI Port 1`，在网页选择该端口，并在宿主中启用输入。

| 用途 | MIDI 通道（从 1 开始） | 音高 / 控制 |
| --- | --- | --- |
| 古筝 | CH1 | 72–100；奏法切换 24 / 29 |
| 大提琴 | CH8 | 48–79 |
| 太鼓 Pattern | CH10 | Pattern 中的打击音符 |
| 萧 | CH12 | 45–79 |
| 节奏鼓点录制 | CH13 | 36–51；仅内部记录，不向外部端口发送 |
| 现代舞音频 2 | CH1 | CC103 触发，CC119 停止 |

代码内通道编号从 0 开始。参考伴奏可在页面选择本地音频；它与宿主中的乐器发声分别控制。未连接 MIDI 时仍可进行视频识别、视觉预览和录制导出。

## 参数保存与静态部署

`npm run dev` 和 `npm run preview` 提供节奏参数保存接口，写入本仓库的配置文件。保存后重新构建，使静态部署包含最新参数。

页面初始参数直接取自当前 `public/config/rhythm-percussion-settings.json`，加载后再从本地服务读取最新保存值；构建时会包含同一份配置。

静态托管可直接使用 `dist/`，支持参数调节和录制下载，但不提供写回项目文件的保存接口。静态站点需要部署在域名根路径，并通过 HTTPS 访问。

## 检查

```powershell
npm run lint
npm test
npm run build
```

浏览器检查需要先启动预览服务，安装有 Edge（Windows）或 Playwright Chromium（其他系统）：

```powershell
npm run preview
# 另开一个终端
npm run test:browser
```

浏览器检查使用真实本地视频和姿态识别，验证三种模式、录制下载、步进编辑、输入切换与手机布局；解码并触发全部真实 WAV 采样，验证动作发声、静音恢复与零外部 MIDI 输出，同时模拟摄像头拒绝权限，不操作实体 MIDI 设备或摄像头。截图写入已忽略的 `screenshots/`。

## 目录

`drumkit/` 保存 16 个原始采样；`src/services/audio/` 负责浏览器采样播放；`src/engines/` 包含舞蹈与节奏打击引擎；`src/services/tracking/` 负责姿态识别；`src/services/midi/` 负责 MIDI 与录制；`src/visual/` 绘制骨架、轨迹、曲线和粒子；`public/` 保存完整运行资源。

原 AirMusic 仓库、完整 Ableton 工程以及其他模式的媒体资源不属于本独立仓库。真实摄像头的动作手感、MIDI 设备和 Ableton 音色需在使用现场验证。
