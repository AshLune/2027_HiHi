<div align="center">

# 2027 跨年烟火大会

**FPV 模拟穿越 · 65 秒互动跨年烟火网页**

<br/>

<img alt="Three.js" src="https://img.shields.io/badge/渲染-Three.js%20%2F%20WebGL2-8b95a5?style=flat-square&labelColor=11131a" />

<br/>

<a href="https://ashlune.github.io/2027_HiHi/"><strong>▶ 在线体验</strong></a>

</div>

---

## 这是什么

一个打开即播放的桌面端跨年互动网页：Three.js 实时渲染夜景、海面与烟花，原生 ES Modules 驱动演出和键鼠交互。纯前端、无构建步骤、无后端。

> **仅支持电脑端**：需要支持 WebGL2 与 Pointer Lock 的桌面浏览器，使用鼠标和键盘操作。

- **巡航**：65 秒循环演出，包含多角度 FPV 飞行、穿冠烟花、五枚照片烟花、数字倒计时与 2027 压轴。
- **逍遥**：自由飞行模式，鼠标转向、`WASD` 飞行，默认随 BGM 强拍自动放烟花。
- **跨越2027**：5 → 1 倒计时与 2027 终章组成的时间模块；巡航首轮自动播放一次，也可手动回放。
- **照片烟花**：五枚内置照片依次升空、绽放成星点照片，再化为缓慢飘落的余烬。
- **背景音乐**：自动播放，巡航与画面按 65 秒循环，音乐按整曲循环。

## 操作

| 操作 | 效果 |
| :--- | :--- |
| 单击画面 | 已捕获鼠标时，从中心发射一枚随机样式烟花；未捕获时只重新捕获鼠标，不发射。照片烟花期间让位。 |
| `Space` | 与单击画面相同，从中心发射一枚；长按只发一枚。 |
| 鼠标移动 | 巡航中不改变视角；逍遥中控制转向与俯仰（水平 360°，垂直约 ±89°）。 |
| 按住左键拖动 | 巡航中环视，松开后回正；逍遥中按住左键不环视。 |
| `W` / `S` | 逍遥中平滑加速 / 减速前进，松开后保持当前速度。 |
| `A` / `D` | 逍遥中平滑转向，停下后回正并保持航向。 |
| `F` | 跨海齐射。 |
| `G` | 手动播放「跨越2027」，等同右下角按钮。 |
| `Shift` | 在巡航 / 逍遥之间切换，等同右上角模式窗口；不会释放鼠标捕获。 |
| `Esc` | 释放鼠标捕获；释放后可点击界面。 |

页面加载时会尝试自动捕获鼠标；若浏览器要求用户手势，底部会提示点击页面任意处或按任意键捕获。捕获后系统光标隐藏、画面中心显示准星，`Esc` 后恢复普通箭头光标。再次点击画面或已选中的模式项可重新捕获；启动捕获只尝试一次，`Esc` 后不会自动重捕。

照片烟花出现期间（约 `38.2s — 47.6s`），单击画面、`Space`、`F`、`G` 及右下角两个按钮会暂时让位，`Shift` 切换时间线仍可用。倒计时与 2027 的镜头锁定期间，拖动环视同样暂时让位。

## 模式与演出

页面默认进入「巡航」。按 `Shift` 或点击右上角模式窗口可切换；切回巡航会从 0 秒重新开始。

### 巡航

65 秒一轮：低空起飞、侧飞环绕、俯冲回眸、海面与天际线俯瞰，穿插四次随 BGM 重拍微调的穿冠烟花。约 38–48 秒为五枚照片烟花，尾段为倒计时、2027 与满屏金色四尺玉，随后平滑回场。

**只有页面打开后的第一轮**会在结尾自动播放「跨越2027」。从第二轮起，以及手动播放后的下一轮，原本属于模块的终章改为普通终章烟花，不再出现倒计时与 2027。

### 逍遥

保留夜景、海湾和自由飞行：鼠标控制方向，`WASD` 飞行，不自动播放照片烟花、倒计时或 2027 终章。默认随 BGM 强拍自动发射烟花：每 2 拍随机释放 1–3 枚，提前升空以让绽放落在拍点；音乐未播放或被自动播放策略拦截时不发射。

### 跨越2027

「跨越2027」是时间模块，不是第三条时间线，内容为 `5 → 4 → 3 → 2 → 1`、2027 成字与金色终章。

- **自动**：只在页面打开后的巡航第一轮末尾发生一次；提前手动触发也会消耗这次机会。
- **手动**：按 `G` 或点击右下角「跨越2027」可反复触发。巡航中插到当前轮末尾；逍遥中作为独立覆盖层播放，不切换时间线、不释放鼠标，期间暂停逍遥自动节拍烟花，结束后继续自由飞行。
- 照片烟花期间 `G` 让位；携带模块的轮次不会再叠加普通终章烟花。

## 照片烟花与音乐

### 照片烟花

五枚照片烟花依次使用 [assets/photos](./assets/photos/) 下的 `test1.webp` … `test5.webp`。火箭从海面升空，星点聚成照片，随后释放为与普通烟花相同的余烬。照片始终叠在实时飞行场景上，不遮挡海湾、大桥与海面。

如要更换内置照片，替换 `assets/photos/test1–5.webp` 或修改 `js/photoFireworks.js` 顶部的 `DEFAULT_PHOTO_URLS`，然后重新部署。页面只加载仓库中的公开图片，不上传服务器。

### 音乐

`assets/bgm.m4a` 为一段循环背景音乐；四个穿冠节点与「跨越2027」整组会读取实时音频时钟，自动对齐附近的 BGM 强拍。预先分析好的拍点与重拍强度保存在 `js/bgmBeats.js`。

更换 BGM 后需要重新生成拍点：安装 Python 的 `librosa` 与 `ffmpeg`，运行 `python tools/analyze-bgm-beats.py`（找不到 ffmpeg 时加 `--ffmpeg 路径`），然后刷新或重新部署。

## 本地运行

浏览器要求通过 `localhost` 或 HTTPS 加载 ES Modules：

```bash
python -m http.server 8777
```

打开 `http://localhost:8777/`；也可以使用 VS Code 的 Live Server 插件直接打开 [index.html](./index.html)。

## 部署

页面为纯静态站点，无构建命令。请部署整个项目目录，不要只上传 `index.html`：

- **GitHub Pages**：Fork 仓库 → Settings → Pages → Deploy from a branch → 选择 `main` 与 `/(root)`。
- **Cloudflare Pages / Netlify Drop**：直接上传整个目录（或 ZIP）；Cloudflare 会读取仓库中的 `_headers` 缓存配置。
- **Vercel / Cloudflare Pages**：导入仓库，Build Command 留空，Output Directory 填 `.` 或留空。

> 更新后请按 `Ctrl+F5`。GitHub Pages 对 JS 的缓存约 10 分钟；浏览器 Console 出现 `[2027 HiHi] build 20270101d` 即表示已加载本次版本。通过拖拽上传的 Cloudflare Pages / Netlify Drop 副本不会随 Git 推送自动更新，需要重新上传。

## 性能与显卡

- 默认启用完整桌面画质；检测到持续掉帧时会自动分三档降低负载。照片烟花使用独立的 WebGL 星点层，叠加在持续渲染的 3D 飞行舞台上。
- 网页不能强制切换显卡。使用双显卡 Windows 笔记本时，可在「设置 → 系统 → 屏幕 → 图形」把浏览器设为「高性能显卡」，再重启浏览器。实际帧率取决于设备与负载。

## 开发约定

- 项目没有构建步骤，`js/` 下 10 个原生 ES Module 由 [index.html](./index.html) 直接加载；运行页面不需要 Node.js 依赖。
- 发布新版本时，同步更新 `index.html` 的 build meta 与两处 `?v=`、`js/main.js` 的 Console build 行，并更新 [CHANGELOG.md](./CHANGELOG.md)。
- 生产代码不暴露测试专用全局对象；浏览器回归通过真实键鼠输入和页面结果验证。

## 项目结构

```text
├── index.html          # 入口页面、OG 分享信息与 import map
├── _headers            # Cloudflare Pages 缓存与安全响应头
├── CHANGELOG.md        # 版本变更与历史实测记录
├── .editorconfig       # 编辑器缩进、编码与换行约定
├── .gitattributes      # Git 文本/二进制与换行规则
├── .gitignore          # 依赖、构建输出与本地临时文件
├── css/style.css       # 界面、暗角、准星与照片烟花叠层
├── js/                 # 10 个原生 ES Module
│   ├── main.js         # 应用入口、渲染管线、输入、时间线与模式
│   ├── fpvFlight.js    # FPV 运镜、巡航时间线、自由飞行与模块调度
│   ├── crossing2027.js # 倒计时 / 2027 模块数据
│   ├── beatSync.js     # BGM 强拍匹配
│   ├── bgmBeats.js     # 预生成的 BGM 拍点表
│   ├── pyroEngine.js   # 烟花、粒子、烟与数字造型
│   ├── skyHorizon.js   # 星空、天际线与海面反射
│   ├── photoFireworks.js # 照片烟花星点层
│   ├── audio.js        # 背景音乐与音效
│   └── textures.js     # 烟雾与星爆贴图
├── assets/             # 背景音乐、天空全景与五张内置照片
├── vendor/             # 本地 Three.js 及其后处理模块
└── tools/analyze-bgm-beats.py  # 可选的 BGM 拍点分析脚本
```

## 技术栈

- **渲染**：[Three.js](https://threejs.org/)（WebGL2、`EffectComposer`、`UnrealBloomPass`、自定义 GLSL）
- **工程**：原生 HTML / CSS / ES Modules，零构建工具
- **音乐分析**：[librosa](https://librosa.org/) + ffmpeg（仅离线生成拍点表时使用）
- **第三方组件**：Three.js 及其本地资源遵循各自原有许可；librosa 仅作为可选分析工具使用。

版本变更与历史实测记录见 [CHANGELOG.md](./CHANGELOG.md)。

---

<div align="center">

**2027 新年快乐。**

</div>
