# StarryKeys · 指尖星键

星夜厚涂风网页下落式钢琴音游。纯 HTML + CSS + 原生 JavaScript，零依赖、零构建、
无外部 CDN 资源——背景、琴键、音效全部 Canvas / Web Audio 程序化生成。
**双击 `index.html` 即可运行**（经典脚本 + `SK` 命名空间组织模块，规避浏览器对
`file://` 下 ES Module 的 CORS 限制）。

## 操作说明

| 输入 | 按键 | 对应音 |
|---|---|---|
| 左排白键 | `A` `S` `D` `F` | C4 D4 E4 F4 |
| 右排白键 | `H` `J` `K` `L` | G4 A4 B4 C5 |
| 延音踏板 | `空格`（长按） | 画面泛黄、拖尾变长、判定窗口放宽 10% |

键位固定为双排 8 键（映射表在 `js/config.js` 的 `KEY_MAP`），不支持自定义键位、
不加载配置；无鼠标点击输入。键盘固定于画布底部（22% 高），判定线为键盘上沿。

- 判定四档：**PERFECT（±30ms）/ GOOD（±90ms）/ OK（±150ms）/ MISS**。
- **长按音符（hold）**：命中后持续按住，期间持续加分；提前松手判 Miss。
- 结算面板（canvas 手绘纸张风）：分数、最大连击、各判定数量、准确率、**S/A/B/C** 评级；
  空格或点击屏幕重开。

## 文件结构

```
指尖/
├── index.html          # 游戏入口（菜单 DOM + canvas）
├── editor.html         # NoteTool 谱面编辑器
├── README.md
├── css/style.css       # 仅菜单覆盖层样式（游戏美术全在 canvas）
└── js/
    ├── config.js       # 全局常量：KEY_MAP 固定键位映射
    ├── handdraw.js     # 手绘工具：种子随机、抖动描边、手写文字
    ├── chart.js        # 谱面 JSON 解析 + 3 首内置谱面（数据不变）
    ├── audio.js        # Web Audio 钢琴合成（双振荡器 + ADSR，不变）
    ├── particles.js    # 星点粒子对象池（不变）
    ├── judge.js        # 四档判定 / 计分 / 评级（不变）
    ├── input.js        # 固定 8 键键盘输入 + 踏板
    ├── renderer_bg.js     # 美术①：静态便签墙背景（软木 + 三层便签 + 图钉，一次绘制缓存，每帧仅 drawImage）
    ├── renderer_piano.js  # 美术②：固定 8 键双排键盘 + 静态紫虚线判定线
    ├── renderer_notes.js  # 美术④：手绘音符块（正弦扰动描边 + 高光三角 + hold 虚线拖尾）
    ├── renderer_ui.js     # 美术⑤⑥：纸张撕裂边结算面板 + Ped. 发光标识 + HUD/弹字
    ├── renderer.js        # 渲染总线：DPR / 布局 / z 序调度
    ├── editor.js           # 编辑器逻辑
    └── main.js             # 主循环 / 状态机 / 判定派发（骨架不变）
```

渲染 z 序：背景 → 键盘+判定线 → 音符 → 粒子 → HUD/弹字/Ped → 滤镜 → 结算面板。
所有模块挂在全局 `SK` 命名空间下，按 `<script defer>` 顺序加载。

## 内置谱面

| 谱面 | 难度 | BPM | 特点 |
|---|---|---|---|
| 小星星 | ★ | 96 | 四分音符为主，2 处长按 |
| 欢乐颂 | ★★ | 120 | 附点节奏，2 处长按 |
| 致爱丽丝 | ★★★ | 132 | 八分音符密集，多处长按 |

## 如何加自己的谱面

### 方式一：NoteTool 编辑器

打开 `editor.html` → 点击琴键在光标处加音符 → 「模式」切换单击/长按 →
「预览」试听 → 「导出 JSON」下载文件，「保存」存 localStorage。

### 方式二：直接写 JSON

```json
{
  "bpm": 120,
  "offset": 0,
  "notes": [
    { "time": 1000, "key": "C4", "type": "tap" },
    { "time": 2000, "key": "E4", "type": "hold", "duration": 800 }
  ]
}
```

可用音域：固定 8 键 C4 ~ C5。谱面里的黑键与超域音会按 `js/config.js` 的写死规则自动折叠：
黑键 C#/Db→C、D#/Eb→D、F#/Gb→G、G#/Ab→A、A#/Bb→B；低于 C4 加八度、高于 C5 减八度。
因此《致爱丽丝》等含黑键/高音的谱面也完全可玩。把导出的 JSON 加进 `js/chart.js`
的 `list` 数组即出现在主菜单：

```js
const list = [twinkle, ode, elise, SK.Charts.parse({ bpm: 100, offset: 0, notes: [ /* 你的音符 */ ] })];
```

## 技术要点

- `requestAnimationFrame` 主循环，逻辑与渲染分离，`deltaTime` 保证不同刷新率掉速一致。
- 音符与粒子预分配对象池，运行中不新建对象。
- Canvas 按 `devicePixelRatio` 缩放，横竖屏自适应（竖屏键盘区上移）。
- 判定基于 `AudioContext.currentTime`，不受渲染帧率影响。
- 美术层（bg/piano/notes/ui）与逻辑层（chart/judge/audio/input/particles）完全解耦，换皮不换骨。
## �����ߣ��ⲿ���� + ������������

### ��Ƶ˫·����js/audioEngine.js��
- \ile://\��\<audio>\ Ԫ�� + \createMediaElementSource\ ���� Web Audio ͼ��lowBoost/pad ����Ч�������� crossorigin
- \http/https\��fetch + decodeAudioData + AudioBufferSourceNode ��ȷ����
- ͳһ�ӿڣ�load / play / pause / resume / seek / getCurrentTime / setVolume / tick
- �������룺ÿ֡ tick(gameTime) ����Ƶʱ�Ӳ�ֵ�������ݲ� ��30ms �ڲ���
- ���ף���Ƶ����ʧ�� �� �ϳ�ģʽ��console ��ʾ��δ�ҵ���Ƶ�ļ������л��ϳ�ģʽ��������Ϸ�ճ�����
- �״β��Ű���ѡ����������ϣ����Զ���

### ������ manifest
- \ssets/charts/manifest.json\ ������Ŀ�嵥������/����/��Ȩ/�Ѷ�/bpm/����/����/seed��
- file:// ������Ŀ¼Ҳ�� fetch��ʹ�� main.js ����ռλ�嵥��3 �� = �������� + ���ֲۣ�
- http(s) ���Զ��� manifest ����ռλ�嵥
- ѡ��������ʾ������/�Ѷ���/BPM/������/ʱ��/seed/����������CC BY ��Ŀ�����������
- seed ���ֶ����룺�������������� \genchart --seed\ ���ܺ���Ч

### �����������ɣ�tools/genchart.js��Node �ű������������
\\\
node tools/genchart.js assets/music/xxx.mp3 [--bpm 120] [--seed 0] [--out path]
\\\
- wav �������� JS ���룻mp3 �� \
pm i node-mp3-decoder\������ת wav��
- FFT Ƶ��ͨ�� onset �� ����ع� BPM �� ��������������(��50ms) �� ���ߴֹ��� C4~C5
- �� chartNormalizer��js/config.js �̶�������򣩹� 8 �����ֲ������һ�� >35% ΢��/�� seed ���� ��5
- ��� \{bpm, offset, duration, notes[], seed, source, generatedAt}\ �� assets/charts/

### ��Ȩ
assets/LICENSES.md��ֻ�� CC0 / �����������ã�CC BY ������ǲ�������������ǰ assets/music/ ���� mp3���ߺϳɶ��ס�
