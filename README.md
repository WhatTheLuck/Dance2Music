# Dance2Music

通过身体动作实时生成 MIDI 音乐的独立网页工作台。从 AirMusic 的 `75b67b4` 拆分，仅保留 Dance2Music；使用独立仓库与提交历史。

## 功能

- **中国古典**：四肢动作驱动太鼓 Pattern、古筝与萧。
- **现代温柔**：身体动作生成大提琴旋律，并保留音频 2 的 MIDI 播放控制。
- **节奏打击**：分析四肢位置、速度、加速度，支持峰值与阈值检测、32 Step 量化、音色与概率编辑。
- **输入与预览**：实时摄像头、设备/分辨率选择、9 段测试视频、本地姿态识别模型、动作轨迹、实时钢琴卷帘。
- **MIDI**：输出端口选择、发送开关、消息监视、录制、MIDI 下载和量化 MusicXML 导出。
- **参数**：舞蹈轨迹与生成参数即时生效；节奏打击参数可通过本地服务保存到 `public/config/rhythm-percussion-settings.json`。

沿用原项目的深色石墨界面、荧光绿状态和以画面为中心的布局。AirDJ、独立虚拟乐器、乐器教学曲库及其引擎未包含在本仓库。

## 本地运行

安装 Node.js 22.12 或更高版本，在项目目录执行：

```powershell
npm ci
npm run dev
```

打开 <http://localhost:5174>。默认载入测试视频，可切换为实时摄像头。按空格播放或暂停参考伴奏。

推荐使用桌面版 Chrome 或 Edge。摄像头与 Web MIDI 需要 localhost 或 HTTPS；局域网 HTTP 地址通常不具备所需权限。

```powershell
npm run build
npm run preview
```

构建结果在 `dist/`，本地预览地址为 <http://localhost:4174>。生产构建包含模型、WASM、视频、参考伴奏与 Pattern，不需要从运行时 CDN 加载识别资源。

## 发声与 MIDI 路由

网页负责生成和记录 MIDI。实际乐器音色需由 Ableton Live 或其他支持 MIDI 输入的宿主提供。Windows 可创建 `loopMIDI Port 1`，在网页选择该端口，并在宿主中启用输入。

| 用途 | MIDI 通道（从 1 开始） | 音高 / 控制 |
| --- | --- | --- |
| 古筝 | CH1 | 72–100；奏法切换 24 / 29 |
| 大提琴 | CH8 | 48–79 |
| 太鼓 Pattern | CH10 | Pattern 中的打击音符 |
| 萧 | CH12 | 45–79 |
| 节奏打击 | 默认 CH13 | 默认 36–50；可编辑各轨道通道与音高 |
| 现代舞音频 2 | CH1 | CC103 触发，CC119 停止 |

代码内通道编号从 0 开始。参考伴奏可在页面选择本地音频；它与宿主中的乐器发声分别控制。未连接 MIDI 时仍可进行视频识别、视觉预览和录制导出。

## 参数保存与静态部署

`npm run dev` 和 `npm run preview` 提供节奏参数保存接口，写入本仓库的配置文件。保存后重新构建，使静态部署包含最新参数。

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

浏览器检查使用真实本地视频和姿态识别，验证三种模式、录制下载、步进编辑、输入切换与手机布局；使用模拟 MIDI 端口，并模拟摄像头拒绝权限，不操作实体 MIDI 设备或摄像头。截图写入已忽略的 `screenshots/`。

## 目录

`src/engines/` 包含舞蹈与节奏打击引擎；`src/services/tracking/` 负责姿态识别；`src/services/midi/` 负责 MIDI 与录制；`src/visual/` 绘制骨架、轨迹、曲线和粒子；`public/` 保存完整运行资源。

原 AirMusic 仓库、完整 Ableton 工程以及其他模式的媒体资源不属于本独立仓库。真实摄像头的动作手感、MIDI 设备和 Ableton 音色需在使用现场验证。
