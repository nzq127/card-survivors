# 《卡牌幸存者》实现计划

- 生成时间：2026-12-24 15:16（UTC+8 本地）
- 状态：仅计划，不含源码
- 已确认的关键决策：
  1. **画布**：固定逻辑分辨率 1280×720，按窗口等比缩放居中留边（letterbox）。
  2. **选卡时机**：升级弹出三选一时**暂停战斗**（世界冻结、渲染保留），选完恢复。
  3. **卡牌生效**：选中的牌进入**手牌区**，玩家手动打出（数字键 1~6 或点击手牌）。武器牌打出后装入武器槽自动开火；被动/天赋牌打出后本局永久生效、可叠加。手牌上限 6 张。
  4. **运行与发布**（2026-12-24 追问确认）：开发运行用 Live Server 或 `python3 -m http.server`，不使用 file:// 直接打开；源码保持 ES 模块拆分。另附发布指令：用 esbuild 打包为单文件 `dist/game.html` 供双击分享（esbuild 仅用于发布打包，不用于开发期构建）。
  5. **手牌满规则**（2026-12-24 追问确认）：升级仍可三选一，选中的牌进入**待置换区**，打出手牌后自动置入，不丢卡。
  6. **P3 敌人种类**（2026-12-24 追问确认）：P3 即做 3 种怪（基础/快速/坦克），Boss 仍在 P6。

---

## 1. 目标与范围

### 1.1 目标
- 吸血鬼幸存者式肉鸽 + 卡牌构筑：俯视角 2D、无限平面、怪潮、经验宝石、升级三选一、手牌构筑、死亡结算。
- 单局 10~20 分钟，无局外养成。
- 纯 HTML5 + Canvas 2D + 原生 ES 模块 JS，无构建、无 npm、无 CDN、无外部素材，图形全部用 Canvas 绘制（几何图形/渐变），音效用 WebAudio 合成（P8）。
- 全部可见中文经统一文案表输出；代码中不出现裸中文字符串（注释除外，注释不计入可见文案）。
- 两期输入：第一期键盘+鼠标；第二期触屏，共用同一输入抽象层。

### 1.2 Out of scope（明确不做）
- 局外永久升级、商店、账号、存档系统（除最高存活记录一个 localStorage 键）。
- 多人、联网、排行榜服务端。
- 外部美术/字体/音频资源、Sprite 图集。
- 手柄支持、WebGL、物理引擎、寻路 AI 库。
- 复杂叙事、剧情文本、多语言 UI 切换（文案表预留英文扩展位，但本期只交付 zh-CN）。

---

## 2. 文件结构树与职责

```
index.html                 入口：canvas 元素、CSS（居中/黑边）、唯一 <script type="module" src="src/main.js">
src/
  main.js                  启动：创建 Game、绑定 resize、启动主循环
  config.js                常量表：逻辑分辨率、玩家/敌人基础数值、经验曲线、手牌上限、武器槽上限等
  game.js                  游戏状态机：菜单 / 游玩 / 选卡(暂停) / 暂停 / 结算；各状态的 update+render 分发
  core/
    loop.js                requestAnimationFrame 主循环，固定 dt 累加器（逻辑 60fps，渲染跟随）
    camera.js              相机跟随玩家；世界坐标 ↔ 屏幕坐标换算（含 letterbox 变换）
    input.js               ★输入抽象层：统一输出 moveVector / 确认 / 取消 / 点击坐标；键盘+鼠标适配器（第二期加触摸适配器）
    rng.js                 带种子的伪随机（便于复现 bug；本期可选）
    pool.js                对象池：敌人、子弹、宝石、飘字、粒子
  entities/
    player.js              玩家：位置、速度、HP、武器槽、受击无敌帧
    enemy.js               敌人：类型表驱动（小怪/快怪/坦克/ Boss）、简单追踪 AI、死亡掉落
    projectile.js          武器射弹：飞行、命中、穿透/弹射参数
    gem.js                 经验宝石：落地、磁吸拾取
    floater.js             飘字：伤害数字、升级提示、警告（文字 key + 参数）
  systems/
    spawner.js             按存活时间推进波次：环形屏外刷怪、密度曲线、Boss 时间点
    combat.js              碰撞检测（圆形）、伤害结算、击杀计数、掉落判定
    xp.js                  经验值累加、等级曲线、触发升级事件
    cards.js               ★卡牌引擎：手牌管理、打出结算（武器入槽/被动生效）、三选一抽卡（稀有度权重）
    audio.js               （P8）WebAudio 合成音效：射击、受击、升级、卡牌打出
  ui/
    hud.js                 战斗 HUD：血条、经验条、等级、计时、击杀数、构筑摘要、手牌栏（含打出提示）
    cardSelect.js          升级三选一界面：三张卡渲染、键盘 1~3/鼠标选择、稀有度边框色
    overlays.js            暂停界面、结算界面（存活时间/击杀/本局卡组/最高记录）、开始菜单
  data/
    zh-CN.js               ★文案表：嵌套对象 + t(key, vars) 插值函数，唯一中文出口
    cards.js               卡牌定义表（纯数据）：id、类型(武器/被动/天赋)、稀有度、参数、文案 key
```

依赖方向：`data/*` 与 `config.js` 为叶子；`systems/*` 依赖 `entities/*` 与 `core/*`；`ui/*` 只读游戏状态并调用 `data/zh-CN.js`；`game.js` 编排一切。任何文件不 import DOM 之外的宿主 API。

---

## 3. 中文字案系统设计与用法

- 位置：`src/data/zh-CN.js`，导出 `TEXT`（嵌套对象）与 `t(key, vars)`。
- key 规则：小写英文点分路径，如 `hud.hp`、`cardSelect.rarity.epic`、`floater.bossIncoming`、`overlay.result.time`、`card.ironSword.name` / `card.ironSword.desc`。
- 插值：`t('floater.damage', {v: 12})` → 文案表内写 `"{v}"`；`{0}` 支持位置参数。
- 规则：
  - 任何 `ctx.fillText` / DOM 文本必须经 `t()`，禁止裸中文；验收时全文搜索 `[\u4e00-\u9fff]` 只允许出现在 `zh-CN.js` 与注释中。
  - 卡牌的名称/描述/类型标签/稀有度名全部走 `card.<id>.name`、`card.<id>.desc`、`cardType.<type>`、`rarity.<r>`。
  - 为第二期英文预留：`zh-CN.js` 顶部按 locale 导出当前表即可，调用方不变。
- P1 即建表（哪怕只有几条占位 key），后续阶段只增键不改机制。

---

## 4. 输入抽象层接口设计（第二期触屏复用）

`src/core/input.js` 对游戏只暴露一个对象 `Input`：

```js
Input.state = {
  move: {x, y},        // 归一化移动向量（-1..1），键盘 WASD/方向键 或 摇杆 产生
  confirm: bool,       // 本帧确认（空格/Enter/触摸"确认"按钮）
  cancel: bool,        // 本帧取消（Esc/返回）
  pointer: {x, y, down, clicked},  // 已换算为 1280×720 逻辑坐标；clicked=本帧按下
}
Input.consumeConfirm() / Input.consumeCancel() / Input.consumeClick()  // 一次性消费
Input.attachMouse(canvas, camera)   // 第一期
Input.attachTouch(canvas, camera)   // 第二期新增，不改任何调用方
```

- 适配器只做"设备事件 → Input.state"的翻译；游戏与 UI 只读 `Input`，第二期零逻辑重写。
- 指针坐标换算：canvas CSS 尺寸 → letterbox 逆变换 → 逻辑坐标（与 camera 共用同一套变换函数）。
- 第二期触屏追加：左侧虚拟摇杆（按下起点为圆心，拖动产生 move 向量）、右侧手牌区点击打出、UI 按钮命中区按逻辑坐标检测。横竖屏由 letterbox 缩放天然兼容，不单独做竖屏布局。

---

## 5. 分阶段任务清单

> 运行方式约定：因 ES 模块在 `file://` 下被 Chromium/Firefox CORS 拦截（见 §7 风险 R1），每阶段验证统一用本地静态服务器：`py -m http.server 8000`（或 `python3 -m http.server`）后访问 `http://localhost:8000/`。"双击 index.html 可玩"作为最终验收项在 P8 按 R1 的决议处理。

### P1 骨架（新建：index.html、src/main.js、src/data/zh-CN.js）
- 实现：canvas 铺满窗口 + letterbox 居中；`loop.js` 若并入 main.js 亦可（本阶段允许 2 个源文件：main.js + zh-CN.js，loop 暂内联，P2 拆出）；空游戏世界 + 灰色背景；HUD 占位（用文案表渲染"血量 100 / 等级 1 / 时间 00:00 / 击杀 0"假数据）；resize 监听。
- 验证：打开 localhost，看到居中黑边画布与中文 HUD 占位；缩放窗口黑边对称。
- 验收清单：□ 无控制台报错 □ HUD 全中文且来自 zh-CN.js □ 缩放后画面不变形 □ 全文搜索裸中文仅 zh-CN.js。

### P2 玩家与输入抽象层（新建：core/input.js、core/loop.js、entities/player.js、camera.js；改：main.js、game.js）
- 实现：Input 抽象层（键盘+鼠标）；WASD/方向键移动；无限平面（世界坐标无边界）；相机跟随玩家；主循环固定 dt。
- 验证：角色平滑移动，相机居中跟随，帧率稳定 60fps；Esc 暂不生效（P6）。
- 验收清单：□ 四方向+斜向移动 □ 移动无抖动 □ 世界可无限延伸 □ input.js 无任何 game/ui 依赖。

### P3 敌人生成与自动攻击（新建：systems/spawner.js、systems/combat.js、entities/enemy.js、entities/projectile.js、entities/floater.js、core/pool.js；改：game.js、config.js）
- 实现：屏外环形刷怪（基础怪 1 种）；玩家武器"飞刀"自动向最近敌人开火；圆形碰撞；敌人接触扣血；击杀掉 nothing（宝石 P4）；伤害飘字走文案表；敌人死亡计数。
- 验证：怪物持续涌来并被击杀，飘出中文伤害数字，HUD 击杀数增长；被碰到掉血、血条变化。
- 验收清单：□ 刷怪密度随时间缓增 □ 伤害数字中文且飘字上浮消散 □ 死亡不报错 □ 对象池生效（长时间运行无 GC 卡顿感）。

### P4 经验/升级 + 三选一卡牌界面（新建：systems/xp.js、systems/cards.js、ui/cardSelect.js、data/cards.js；改：entities/gem.js、game.js、hud.js）
- 实现：击杀掉经验宝石、磁吸拾取；经验满升级；升级→游戏暂停→弹出三选一（8~12 张示例卡，覆盖武器/被动/天赋三类、三种稀有度）；选中→进入手牌区（上限 6，满则提示"手牌已满"文案，需先打出）；1~3 键或鼠标选择；HUD 增加手牌栏与"按 1~6 出牌"提示。
- 验证：玩到升级必弹卡；选卡时世界冻结；选完卡出现在手牌栏；手牌满时弹卡仍可用但提示冲突文案。
- 验收清单：□ 卡面中文（名/描述/类型/稀有度）□ 稀有度权重可感（普通居多）□ 暂停/恢复无时间跳变 □ 文案零裸中文。

### P5 卡牌效果系统（改：systems/cards.js、data/cards.js、entities/player.js、ui/hud.js；新增武器/被动实现挂点）
- 实现：手动出牌结算——武器牌装入武器槽（上限 6，各自独立开火：鞭扫/光环/回溯等 3~4 种武器行为）；被动牌（移速/拾取范围/冷却）打出即永久生效可叠层；天赋牌（触发式：击杀爆炸、受伤反伤）挂到 combat.js 事件钩子；HUD 构筑摘要更新。
- 验证：打出武器牌后自动开火可见；叠两张同名被动数值翻倍；构筑摘要实时变化。
- 验收清单：□ 三类卡各≥3 张可玩 □ 叠加规则一致 □ 手牌打出有飘字反馈 □ 卡牌数据纯数据驱动（新增卡只改 cards.js + zh-CN.js）。

### P6 波次节奏、Boss、结算与记录（改：systems/spawner.js、game.js、ui/overlays.js；新增 Boss 实体类型于 enemy.js）
- 实现：波次表驱动（每 2 分钟强度台阶）；第 5/10/15 分钟 Boss 来袭（警告飘字「Boss 来袭」+ 精英怪）；HP 归零→结算界面：存活时间、击杀数、本局卡组列表、最高存活记录；localStorage 键 `cs.bestTime` 读写；Esc 暂停界面。
- 验证：完整玩一局到死或 12 分钟；结算数据正确；刷新页面后最高记录仍在；Boss 有警告与差异化外形。
- 验收清单：□ 单局时长落在 10~20 分钟（可调 config）□ 结算全中文 □ 记录持久化 □ 暂停冻结世界且渲染保留。

### P7 触屏适配（改：core/input.js 增 attachTouch；改：ui/hud.js、ui/cardSelect.js、ui/overlays.js 命中区）
- 实现：检测触摸设备显示虚拟摇杆（左半屏）；手牌/卡牌/按钮全部支持触摸点击（逻辑坐标命中）；按钮命中区放大到 ≥44 逻辑像素；横竖屏均用 letterbox 兼容，超大屏自动限制最大缩放。
- 验证：手机/平板浏览器打开：摇杆移动、点击选卡、点击出牌、点击结算"再来一局"全流程可玩；无鼠标也可通关一局。
- 验收清单：□ input.js 仍是对 game/ui 的唯一接口 □ 键盘与触屏可混用 □ 竖屏可玩（虽为横屏设计）□ 无 300ms 点击延迟（touch-action 处理）。

### P8 打磨（新建：core 粒子或并入 floater；systems/audio.js；改：game.js、hud.js）
- 实现：WebAudio 合成音效（射击/受击/升级/出牌/Boss 警告，振荡器+噪声，无音频文件）；粒子（击杀爆散、升级光圈）；性能核查（对象池覆盖率、离屏剔除、draw 批量化）；已知问题清单文档化（注释或 plans 追加）。
- 验证：Chrome DevTools 性能面板 30 分钟无帧率衰减；音效开关默认开、可静音；全阶段回归。
- 验收清单：□ 60fps 稳定（中端机）□ 音效全合成无外部文件 □ R1 决议落地（见 §7）□ 裸中文扫描通过 □ 已知问题清单更新。

---

## 6. 验收总则（每阶段通用）
1. 控制台零报错零警告。
2. `rg "[\u4e00-\u9fff]" src/ index.html` 仅命中 `zh-CN.js` 与注释。
3. 无外部网络请求（DevTools Network 面板为空，除 localhost 本身）。
4. 每阶段结束给出：打开方式 + 3~5 条肉眼可验证的现象清单。

---

## 7. 已知风险与开放问题

| # | 风险/问题 | 影响 | 建议方案 |
|---|---|---|---|
| R1 | **ES 模块 + file:// 双击运行冲突**：Chromium/Firefox 对 `file://` 的 module 脚本强制 CORS，双击 index.html 会白屏报错。这是浏览器安全限制，非代码问题。 | 硬约束 1 与 ES 模块要求冲突 | 三选一：(a) 交付时附一行启动说明 `py -m http.server`（推荐，零改动）；(b) P8 追加"打包成单文件内联 module"的可选产物（手工内联，不算构建工具）；(c) 放弃 ES 模块改传统 script 全局命名空间（违反约束，不推荐）。**需用户在 P8 前拍板**，P1~P7 一律按 ES 模块 + 本地服务器开发。 |
| R2 | 无限平面 + 大量实体（敌人>300、射弹、飘字）性能 | 帧率下降 | 对象池 + 圆形粗筛碰撞 + 只更新相机视口内实体；P3 起持续压测。 |
| R3 | 手牌"手动打出"与幸存者节奏的张力：战斗中低头找牌可能被打 | 体验风险 | 手牌栏常驻 HUD 底部、数字键 1~6 盲打；出牌不暂停世界（与选卡暂停区分）；若 P5 试玩反馈差，备选：出牌瞬间短暂子弹时间（config 可调）。 |
| R4 | 手牌上限 6 满时升级选卡的冲突规则 | 规则空白 | 当前假设：仍可三选一但选中的牌进"待置换区"，打出一张后方可置入；若用户不喜欢可简化为"满则弃新牌并飘字提示"。**开放问题，P4 前确认**。 |
| R5 | 数值平衡（经验曲线、刷怪密度、卡牌数值）无外部参照 | 单局时长漂移 | 全部数值集中 config.js + cards.js，P6 后做 3 轮试玩调参；不引入任何框架。 |
| R6 | WebAudio 自动播放策略（浏览器要求用户手势后才能出声） | 音效无声 | 在首次点击/按键的 handler 里 resume AudioContext；P8 处理。 |
| R7 | localStorage 在 file:// 下部分浏览器按 origin 隔离 | 记录丢失 | 与 R1 同解：本地服务器下稳定；file:// 下至少不报错（try/catch 包裹）。 |

开放问题汇总（不阻塞 P1~P3，阻塞点已标注）：
1. R1 的最终决议（推荐 a）。
2. R4 手牌满时的换牌规则（P4 前确认）。
3. 敌人种类扩展节奏：P3 只做 1 种怪是否可接受，还是 P3 就要 3 种（影响 P3 工作量）。

---

## 8. 里程碑对应
- M1（P1~P2）：能动、能看、中文 HUD。
- M2（P3~P4）：核心循环成立（杀怪→升级→选卡）。
- M3（P5~P6）：完整一局可玩可死可结算。
- M4（P7~P8）：双端可玩、打磨收尾。

---

## 9. 地牢系统（2026-12-24 追加）

### 第 1 阶段：单房间清怪开门（纯逻辑模块，Node 可独立测试）
- 范围：房间生成器（矩形墙体 + 地面 + 单个出口门）、波次控制器、门状态机。不接渲染与操作接线（属后续接线阶段）。
- 文件：`src/dungeon/room.js`、`src/dungeon/waves.js`、`src/dungeon/door.js`、`tests/dungeon.test.mjs`、`src/data/zh-CN.js`（新增 dungeon.* 键）、`package.json`（test 脚本）。
- 规则：
  - 进入房间后按波次刷怪；上一波全灭才刷下一波；全部波次清空 → phase=cleared。
  - 房间内仍有敌人 → 门关闭、不可通行；全清 → 门自动开启、变色，并一次性输出中文提示「本层已清空，可进入下一层」。
  - 无自动进层：cleared 后 tick/击杀均不推进楼层，必须玩家显式行动。
  - 相机钳制在房间边界内；房间外不可通行（isWalkable / clampCamera）。
- 验收清单：
  - [x] 房间生成：5 段矩形墙 + 地面 + 东侧单门
  - [x] 波次顺序刷新（部分清怪不刷下一波）
  - [x] 门状态机：敌在关闭 / 全清开启 + 变色 + 提示仅一次
  - [x] 不自动进入下一层
  - [x] 相机钳制与房外阻挡
  - [x] 文案全部走 zh-CN 表（代码零裸中文）
  - [x] node --test 用例通过
- 已知限制：未接入游戏主循环（渲染/移动/相机/提示 UI 为后续接线阶段）；刷怪点仅规划坐标、不创建实体；跨层推进未实现。

### 第 2 阶段：经验与装备掉落（纯逻辑模块，Node 可独立测试）
- 范围：掉落判定（两段式）、掉落物地图上限、独立装备栏、拾取结算逻辑。不动房间/波次/门文件；游戏主循环接线仍属后续阶段。
- 文件：`src/dungeon/drops.js`、`src/dungeon/equipment-slots.js`、`src/data/equipment.js`、`src/config.js`（DROP_CONFIG 平衡表）、`src/data/zh-CN.js`（equipment.* 键）、`tests/dungeon-drops.test.mjs`。
- 规则：
  - 小怪死亡两段式判定：先以 dropChance=0.53 判定是否掉落，再按权重 gem:45 / equipment:8 判定类型 → 净比率＝经验宝石 45%、装备 8%、不掉落 47%；数值全部集中在 config.js 的 DROP_CONFIG。
  - 装备与卡牌为两套独立数据结构：卡牌用于升级三选一构筑；装备走独立装备栏（上限 6），满栏拾取时装备留在地面并输出「装备栏已满」。
  - 地图掉落物上限 120：超限时移除最旧经验宝石腾位，永不移除未拾取装备；全为装备时新掉落不生成。
  - 经验宝石拾取复用现有 systems/xp.js 的 addXp 累加经验并返回升级数，游戏层据此触发现有三选一界面；装备拾取输出中文「[品质] 名称 — 说明」。
- 验收清单：
  - [x] 两段式掉落判定，净比率 45% / 8% / 47%（确定性分支 + 种子分布验证）
  - [x] 掉落数值集中于 DROP_CONFIG 平衡配置表
  - [x] 装备与卡牌两套数据结构；独立装备栏、上限 6、满栏中文提示且装备不消失
  - [x] 掉落物上限 120：超限移最旧宝石、不移装备、全装备时拒绝新掉落
  - [x] 宝石拾取复用 addXp 并报告升级数（对接现有三选一界面）
  - [x] 装备拾取显示中文品质/名称/说明；全部掉落文案入 zh-CN 表，代码零裸中文
  - [x] node --test 用例通过；未触碰房间/门/波次逻辑
- 已知限制：装备 stats 本阶段仅入库不生效（应用属后续接线阶段）；掉落渲染、拾取范围、UI 横幅属游戏接线阶段；装备品质抽取为均匀分布；Boss 掉落复用同一判定、未单独定义。

### 第 3 阶段：多层线性推进（纯逻辑模块，Node 可独立测试）
- 范围：FloorRun 层级推进控制器（第 1~5 层线性、无分支）、统一关卡事件、层间切换清理（销毁敌人/未拾取掉落、保留已拾取装备）、层级难度曲线、层数标签接入 HUD。房间/波次/门/掉落模块仅被组合引用、不修改。
- 文件：`src/dungeon/floors.js`、`src/config.js`（FLOOR_CONFIG 难度曲线）、`src/data/zh-CN.js`（dungeon.floor/enterNext/finished）、`src/ui/hud.js`（drawFloorLabel）、`tests/dungeon-floors.test.mjs`。
- 规则：
  - 普通层第 1~5 层线性推进；清完当前层开门（复用门状态机），玩家显式 confirmNextFloor 才进入下一层，无自动进层。
  - 进入新层时销毁上一层敌人与全部未拾取掉落（经验宝石、地面装备），保留已拾取装备（装备栏跨层持久）；清空引用并发 floor:exit 避免对象泄漏。
  - 统一关卡事件：run:start / floor:enter / floor:cleared / floor:exit / run:finished，仅 emit，不触碰 DOM。
  - 难度曲线集中在 FLOOR_CONFIG：enemyCountPerWave(f)=4+2(f-1)、hpMul(f)=1+0.3(f-1)、speedMul(f)=1+0.06(f-1)，随层单调递增。
  - 层数标签「第 {n} 层」走 zh-CN 表，HUD 由 drawFloorLabel 绘制。
- 验收清单：
  - [x] 第 1~5 层线性推进、手动确认进入、不自动进层
  - [x] 进层销毁上一层敌人与未拾取经验、保留已拾取装备、无对象泄漏
  - [x] 统一关卡事件、不直接操作 DOM
  - [x] 难度曲线（数量/血量/移速）集中平衡配置表、随层单调递增
  - [x] 层数标签接入中文 HUD（zh-CN 表 + drawFloorLabel）
  - [x] node --test 用例通过；未修改房间/波次/门/掉落文件
- 已知限制：画布主循环接线（实体渲染、战斗伤害、拾取范围、确认按钮 UI）属后续阶段；「普通层」暗示的特殊层型（精英/Boss 层）未做；各层房间尺寸相同；宝石价值为常量（FLOOR_CONFIG.gemValue）。

### 第 4 阶段：每层分支生成（纯逻辑模块，Node 可独立测试）
- 范围：分支入口生成（每层 2~3 条矩形通道/门）、分支信息中文展示、分支选择（暂停世界、不销毁房间、兄弟分支不可返回）、分支差异（怪物组合/精英词缀/掉落倾向）全部走配置表。drops/waves 内部实现不动（仅引用其导出函数）。
- 文件：`src/dungeon/branches.js`、`src/dungeon/floors.js`（接线）、`src/config.js`（BRANCH_CONFIG/ELITE_AFFIXES/enemyBaseDmg）、`src/data/zh-CN.js`（branch.* 键）、`tests/dungeon-branches.test.mjs`。
- 规则：
  - 第 1~5 层每层清空后生成 2~3 条分支入口（矩形通道），每条预生成中文信息「名称：说明」（骷髅回廊：近战怪物较多 / 炼金密室：远程怪物较多 / 宝物墓道：装备掉落率提高，怪物更强）。
  - 分支差异来自 BRANCH_CONFIG 模板：怪物组合（melee/ranged 权重）、精英词缀（ELITE_AFFIXES：swift/tank/fierce）、掉落倾向（dropBias.equipment）、stat 倍率（statMul），无硬编码。
  - 玩家靠近入口（isNearBranch 纯判定）按确认键或点击后 selectBranch：暂停世界推进（isWorldPaused）、不销毁当前房间；兄弟分支锁定不可返回（reason: locked）。
  - confirmNextFloor 后下一层敌人按所选分支的组合/词缀/倍率生成、掉落应用装备偏置；未选分支时按原线性规则推进（Phase 3 兼容）。
- 验收清单：
  - [x] 每层清空后生成 2~3 条分支入口，中文信息预生成
  - [x] 不同分支对应不同怪物组合/精英词缀/掉落倾向，全部走配置表
  - [x] 靠近入口 + 确认/点击选择；已选分支的兄弟分支不可返回
  - [x] 分支选择暂停世界推进、不销毁当前房间
  - [x] drops/waves 内部实现零改动
  - [x] node --test 用例通过（含 Phase 1~3 全部回归）
- 已知限制：入口渲染、靠近检测与确认键/点击输入属游戏接线阶段（isNearBranch 提供纯判定）；分支模板固定 3 个、随机抽取 2~3 条；templateIds 为确定性注入接口（测试/种子局用）。

### 第 5 阶段：Boss 层与三轮通关（纯逻辑模块，Node 可独立测试）
- 范围：CampaignRun 战役编排——第 5 层清空后开 Boss 门、Boss 层单场 Boss 战（无分支）、Boss 必掉装备（中文品质/说明）、「第 N 次 Boss 战」计数、三轮地牢（层数重开 + 难度递增）、累计 3 次 Boss 击杀 → 「通关成功」结算（用时/击杀/装备/卡组）、血量归零 → 「血量不足，挑战失败」结算并可重开。
- 文件：`src/dungeon/campaign.js`、`src/dungeon/floors.js`（仅加法注入 difficultyMul 参数，默认 1）、`src/config.js`（BOSS_CONFIG/ROUND_CONFIG/roundDifficulty）、`src/data/zh-CN.js`（campaign.* 键）、`tests/campaign.test.mjs`。
- 规则：
  - 第 5 层清空 → BOSS_DOOR_OPEN 事件，enterBossFloor() 显式进入；进入时销毁上一层（敌人/未拾取掉落）；Boss 层无分支、单场 Boss 战。
  - Boss 血量随轮次递增：baseHp × (1 + hpMulPerRound × (round-1))；击败必掉 ≥1 件装备，附中文「[品质] 名称 — 说明」；装备栏有空位时自动拾取，满栏则留在地面并随终局清理销毁。
  - 击败记「第 {n} 次Boss战」；未满 3 次 → nextRound() 显式开启下一轮（层数从 1 重开，数量/血量/移速按 roundDifficulty 递增）；累计 3 次 → 胜利结算。
  - damagePlayer 使血量 ≤0 → 失败结算（restart() 重开）；结算含用时、击杀数、获得装备（带说明）、卡组。
  - 掉落/波次/房间/门/分支内部零改动；floors.js 仅加 difficultyMul 注入参数（默认 1，Phase 3/4 行为不变）。
- 验收清单：
  - [x] 第 5 层清空开 Boss 门；Boss 层单场 Boss 战、无分支
  - [x] Boss 必掉 ≥1 件装备并显示中文品质与说明
  - [x] 「第 N 次Boss战」计数；败后下一轮层数从 1 重开且难度递增
  - [x] 累计 3 次 Boss 击杀 → 「通关成功」结算（用时/击杀/装备/卡组）
  - [x] 血量归零 → 「血量不足，挑战失败」结算、可重开
  - [x] Boss 轮次与通关判定 Node 独立测试，node --test 通过（含 Phase 1~4 回归）
- 已知限制：Boss 层渲染、Boss AI/移动、血条与结算界面 UI 属游戏接线阶段；卡组由游戏层经 recordCard 记录（与选卡界面接线属接线阶段）；Boss 无技能/阶段，仅为血量容器；nextRound 为显式调用（游戏层可在击败反馈后自动触发）。

### 第 6 阶段：暂停与结算界面（UI 模块：只读状态 + 输入抽象层事件路由，Node 可测试）
- 范围：地牢暂停面板（Esc）、通关/失败结算界面；全部中文走 zh-CN 表；UI 只读取状态，交互经输入抽象层事件路由返回动作 ID，由游戏层执行。
- 文件：`src/ui/dungeon-ui.js`、`src/data/zh-CN.js`（campaign.bossFloor/buildLabel/equipmentOwned/controlsLabel/controls/noCards/noEquipment）、`tests/dungeon-ui.test.mjs`。
- 规则：
  - 暂停面板：当前轮次+层数（Boss 层显示「Boss 层」）、当前构筑卡牌（聚合 ×n）、已获得装备（品质/名称/说明）、操作说明、继续/重新开始按钮。
  - 结算界面：通关「通关成功」/ 失败「血量不足，挑战失败」，均含用时/击杀/Boss 次数/抵达轮次/装备/卡组与「重新开始」按钮（Enter 或点击）。
  - 交互路由：routePauseAction/routeSettlementAction 消费 Esc/点击/确认事件，返回 "resume"/"restart"/null，绝不修改 run 状态。
- 验收清单：
  - [x] 暂停面板含层数、构筑卡牌、装备、操作说明，全中文走 zh-CN 表
  - [x] 通关/失败结算界面补齐，均支持重开
  - [x] UI 层只读（绘制与路由后状态快照不变）
  - [x] 交互经输入抽象层事件传递（假输入可测）
  - [x] node --test 通过（含 Phase 1~5 全部回归）
- 已知限制：未接线进 game.js 主循环（Esc→暂停→绘制→执行动作的运行时装配属接线阶段）；结算布局面向常规卡组规模，极端长列表可能拥挤按钮；Boss 层暂停显示轮次+「Boss 层」（无层数编号）。

### 第 7 阶段：输入接入与真机验证（输入抽象层完备 + 设备适配 + LAN 访问）
- 范围：输入抽象层补齐 MoveInput / ConfirmInput / CancelInput / CardSelectInput 四通道；电脑端 WASD/方向键移动、E/空格/回车确认（分支门进入等）、Esc 取消、鼠标点击 UI；手机端虚拟摇杆移动、触屏确认/取消按钮、横屏优先提示、letterbox 等比缩放不失真、禁用双击缩放；局域网真机访问（0.0.0.0 监听 + 输出手机 URL）。战斗/房间/掉落/Boss 轮次模块零改动。
- 文件：`src/core/input.js`（通道化 + E 键 + 触屏按钮 + handleKeyDown/handleTouchButton 提取为 Node 可测纯逻辑）、`src/ui/hud.js`（drawTouchButtons/drawOrientationHint，加法）、`src/main.js`（横屏提示调用）、`index.html`（touch-action: manipulation）、`src/data/zh-CN.js`（ui.* 键）、`package.json`（dev --bind 0.0.0.0 + lan 脚本）、`tools/lan-url.mjs`、`tests/input.test.mjs`。
- 规则：
  - 四通道共用同一 Input 实例：MoveInput（键盘+摇杆统一归一化向量）、ConfirmInput（空格/回车/E + 触屏确认钮）、CancelInput（Esc + 触屏取消钮）、CardSelectInput（数字键 1~9 + 指针点击）。
  - 触屏按钮按逻辑坐标命中、优先于右半区点击；首次触摸后（touchActive）绘制按钮。
  - 竖屏显示「建议横屏游玩」提示条；canvas 以 min-scale letterbox 等比缩放（不失真）；viewport user-scalable=no + body touch-action:manipulation 禁用双击缩放。
  - LAN：python http.server --bind 0.0.0.0；`npm run lan` 输出 http://电脑IP:8080；手机同一 Wi-Fi 直接打开。
- 验收清单：
  - [x] 四通道由键盘/鼠标与摇杆/触屏共同喂入，Node 可测
  - [x] E/空格/回车 → ConfirmInput；Esc → CancelInput；数字键 → CardSelectInput
  - [x] 触屏确认/取消按钮喂入同一通道；虚拟摇杆喂入 MoveInput
  - [x] 双击缩放禁用；letterbox 缩放不失真；横屏提示
  - [x] LAN 0.0.0.0 监听、输出手机 URL
  - [x] 战斗/房间/掉落/Boss 轮次模块零改动；npm test 全绿（含 Phase 1~6 回归）
- 已知限制：分支门「靠近+确认进入」需地牢接线阶段消费 ConfirmInput（isNearBranch/selectBranch 已就绪并测试），本阶段完成输入通道与真机访问；触屏按钮位置固定右下；Windows 防火墙可能需手动放行私有网络。

### 第 8 阶段：地牢接线进主循环（场景装配 + 游戏状态接线）
- 范围：DungeonScene 场景模块（移动碰撞/相机钳制/敌人追踪/战斗/掉落/分支与 Boss 门确认/轮次渲染）+ game.js 地牢状态接线（startDungeon/updateDungeon/暂停/结算/选卡回环）+ 菜单「地牢模式」按钮。地牢逻辑模块（campaign/floors/branches/drops/door/waves/room/equipment）零改动、仅组合引用。
- 文件：`src/dungeon/scene.js`（新增）、`src/game.js`（dungeon 状态接线）、`src/ui/overlays.js`（菜单地牢按钮）、`src/data/zh-CN.js`（menu.dungeon/campaign.nextRoundHint）、`tests/dungeon-scene.test.mjs`（新增）。
- 规则：
  - 菜单「地牢模式」→ startDungeon()：CampaignRun + DungeonScene，状态 "dungeon"。
  - 场景消费四输入通道：MoveInput 驱动移动（isWalkable 碰撞 + clampCamera）、ConfirmInput 用于分支/Boss 门/轮次推进、Esc 暂停（dungeon-ui 面板 + routePauseAction）、选卡/出牌复用现有 CardEngine 与三选一界面（宝石 → addXp → pendingLevels → cardSelect，chooseCard 回 dungeon）。
  - 敌人战斗：场景内武器开火（复用 calcDamage/updateProjectile/updateGem 纯函数），击杀经 campaign.killEnemy（波次推进+掉落），Boss 伤害经 campaign.hitBoss；荆棘/爆裂天赋在场景生效。
  - 胜利/失败：campaign 事件 → scene.result → 状态 "over" → drawVictoryScreen/drawFailureScreen → routeSettlementAction 重开或 Esc 回菜单。
- 验收清单：
  - [x] 无头模拟完整三轮通关（每轮 5 层+分支+Boss 门+3 次 Boss → 「通关成功」结算）
  - [x] 宝石拾取 → 经验 → 升级信号 → 三选一选卡回环
  - [x] 装备拾取 → 装备栏；满栏提示文案
  - [x] Esc 暂停面板（dungeon-ui）继续/重开路由
  - [x] 玩家死亡 → 「血量不足，挑战失败」结算、可重开
  - [x] 地牢逻辑模块零改动；npm test 全绿（含 Phase 1~7 回归）
- 已知限制：敌人/Boss 为简单几何视觉（无 sprite 差异）；Boss 无技能/阶段；分支门点击命中用屏幕→世界换算（依赖 letterbox）；场景战斗为独立实现（保证 combat.js 零改动），数值共享配置表。

---

## 10. 装备系统（2026-12-24 追加）

### 第 1 阶段：具体效果、丢弃与悬停详情（逻辑 + UI 模块，Node 可独立测试）
- 范围：装备携带真实生效效果（统一效果接口 onEquip/onUnequip/onAttack/onHit）；独立装备管理器（拾取/丢弃事件、套装激活）；稀有度四档（颜色/权重集中配置表、掉落概率挂钩）；装备栏 UI（悬停/键盘选择小窗、右键/拖出丢弃 + 二次确认）。房间/波次/Boss 轮次/技能卡零改动。
- 文件：`src/dungeon/equipment-effects.js`（新增）、`src/dungeon/equipment-manager.js`（新增）、`src/ui/equipment-ui.js`（新增）、`src/data/equipment.js`（11 件装备表重写）、`src/config.js`（EQUIP_QUALITY/EQUIP_SETS）、`src/data/zh-CN.js`（equipment.* 文案）、`src/dungeon/drops.js`（pickEquipmentId 稀有度加权）、`src/core/input.js`（右键 + [ ] 选择通道）、`src/dungeon/scene.js`（装备接线）、`tests/equipment.test.mjs`（新增）、既有装备断言更新。
- 规则：
  - 效果接口：flatDamage/critRate/damageReduction 三种处理器各实现 onEquip/onUnequip/onAttack/onHit；拾取与丢弃都走 manager 事件 + 钩子，不绕过。
  - computeAttack：base×dmgMul → 效果钩子加平添/暴击 → 暴击判定（上限 60%）→ ×2 → 取整；computeIncoming：钩子减伤、保底 1。
  - 套装：EQUIP_SETS 阈值（龙裔 2/3 件、暗影 2 件），按已装备数量自动激活/失效，效果走同一钩子接口。
  - 稀有度四档：common 55 / rare 30 / epic 12 / legendary 3 权重，颜色集中 EQUIP_QUALITY；掉落先定稀有度再档内选件（传说明显更低）。
  - 丢弃：右键装备格或拖出装备格 → 二次确认「确定丢弃该装备？」→ 确定丢弃 / 取消；悬停（鼠标或 [ ] 键盘选择）弹小窗：名称/稀有度/数值效果/系列+数量/已激活套装效果/描述，随光标且不越界。
- 验收清单：
  - [x] 装备效果真实生效（攻击/暴击/减伤），拾取后立即作用
  - [x] 统一效果接口 onEquip/onUnequip/onAttack/onHit，不写在 UI 层
  - [x] 栏位上限 + 满栏「装备栏已满」
  - [x] 右键/拖出丢弃 + 二次确认；拾取与丢弃走同一事件集
  - [x] 悬停/键盘选择小窗全字段、随光标不越界
  - [x] 稀有度四档颜色集中配置表；掉落概率挂钩稀有度（传说明显更低，统计验证）
  - [x] 房间/波次/Boss 轮次/技能卡零改动；npm test 全绿
- 已知限制：装备仅在地牢模式生效（幸存者模式不产生装备）；丢弃确认框不暂停世界；装备效果限战斗三类（攻击/暴击/减伤），无生命/移速类；小窗为固定尺寸布局，极端长文本可能溢出。

### 第 2 阶段：系列羁绊（2026-12-25 追加）
- 范围：系列/羁绊配置表（成员、阈值、效果全部配置驱动）；新增独立羁绊计算模块（纯逻辑、Node 可独立测试）；稀有度↔阈值平衡规则（普通 2 件 / 史诗 3 件 / 传说 4 件激活，越稀有要求越多、效果越强）；新效果类型 damagePercent（攻击力%）与 critDamage（暴击伤害%）经统一钩子真实生效；装备变动立即重算羁绊并以中文飘字提示激活/失效；悬停小窗显示同系列已持有列表与下一档差额；暂停面板新增「当前羁绊」区域。技能卡/房间/波次/Boss 轮次零改动。
- 文件：`src/config.js`（SERIES / SERIES_TIER_RULES，移除 EQUIP_SETS）、`src/data/equipment.js`（12 件，成员资格归口 SERIES.members，新增 oathBlade）、`src/dungeon/bonds.js`（新增）、`src/dungeon/equipment-effects.js`（damagePercent/critDamage 处理器 + critMult）、`src/dungeon/equipment-manager.js`（羁绊重构 + bondActivate/bondDeactivate 事件）、`src/ui/equipment-ui.js`（小窗羁绊块）、`src/ui/dungeon-ui.js`（当前羁绊区域）、`src/data/zh-CN.js`（series.* / bond.* / 新效果文案 / oathBlade）、`src/dungeon/scene.js`（羁绊飘字接线）、`tests/bonds.test.mjs`（新增）、`tests/equipment.test.mjs`（更新）。
- 规则：
  - 每件装备至少属于一个系列（成员资格支持一件多系列）；所有武器必然挂系列；成员资格由 SERIES.members 集中管理，代码零硬编码系列逻辑。
  - 四系列：炼金工坊（common，2 件）、星界回响（rare，2/3 件）、龙之心（epic，3 件：攻击力 +15% 与攻击 +6）、暗影誓约（legendary，4 件：攻击力 +25%、暴击伤害 +50%、攻击 +12）。每系列首阈值等于其稀有度档 baseCount（SERIES_TIER_RULES：common 2 / rare 2 / epic 3 / legendary 4）；羁绊强度随稀有度单调递增（effectScore 2 < 8 < 21 < 87，测试验证）。
  - 羁绊效果真实生效：damagePercent 乘算攻击力、critDamage 提升暴击倍率（默认 2×），与第 1 阶段三类效果共用 onAttack/onHit 钩子；结算顺序为装备效果先、羁绊效果后。
  - 拾取/丢弃/Boss 掉落同步（syncFromSlots）立即重算羁绊；阈值达成/失效 emit bondActivate/bondDeactivate（含系列、阈值、当前件数），场景转为中文飘字「龙之心 3/3 已激活」/「龙之心 效果已失效」。
  - 悬停小窗羁绊块：系列名（已持有件数）、已持有同系列装备列表、已激活羁绊效果、「还差 N 件凑成下一档」；小窗高度 232→300 容纳羁绊信息。暂停面板「当前羁绊」区域显示各系列持有数、激活效果与差额件数。
- 验收清单：
  - [x] 每件装备、每把武器至少属于一个系列（配置 + 测试断言，itemsWithoutSeries 为空）
  - [x] 系列成员、阈值、效果全部配置驱动（SERIES + SERIES_TIER_RULES + validateSeriesConfig，零硬编码）
  - [x] 稀有度↔阈值规则（普通 2 / 史诗 3 / 传说 4）且羁绊强度随稀有度单调递增
  - [x] 羁绊效果真实生效（damagePercent/critDamage 经钩子进入战斗计算，单测覆盖乘算/暴击倍率/叠加顺序）
  - [x] 装备变动立即重算羁绊；激活/失效中文飘字提示（场景接线 + 事件测试）
  - [x] 小窗显示已持有列表与下一档差额；暂停面板「当前羁绊」区域
  - [x] node --test 覆盖：件数不足不激活 / 阈值刚好激活 / 卸下一件失效 / 多系列同时生效（99/99 全绿，含第 1 阶段回归）
- 已知限制：灼烧类持续效果（灼烧叠加/龙息爆发）未实现，示例羁绊简化为攻击力%/暴击伤害/攻击加成即时生效；效果按激活顺序结算（装备先、羁绊后），百分比与平添结果依赖顺序；小窗仍为固定 360×300 布局，多系列或极长持有列表可能溢出；rare 档与 common 档共用 baseCount=2（示例仅锚定普通/史诗/传说）；「龙之心」系列按示例成员表不含同名装备 dragonHeart（该件属星界回响），系列名与装备名存在展示重名。

## 11. 技能卡系统改造（2026-12-25 追加）

### 第 1 阶段：固定 6 技能、同名升级至 3 级、移除与复用（逻辑 + UI，Node 可独立测试）
- 范围：升级三选一卡池固定 6 种技能卡（无第 7 种）；技能栏 6 槽与技能一一对应；选中已拥有同名技能→同槽升 1 级（最高 3 级，满级再选提示「该技能已达最高等级」）；右键技能槽或选中槽后按 Delete/D 键→中文二次确认「确定移除该技能？」→清空槽位与效果+飘字「已移除技能：XXX」，槽位可从 1 级重选；技能效果按配置表分级真实生效并可叠加；暂停面板新增「当前技能（6 槽）」区域；结算界面显示本局技能。装备/羁绊/房间/波次/Boss 轮次模块零改动（战斗复用 player.weapons 与 stacks 既有接口，combat.js/scene.js 战斗代码零改动）。
- 文件：`src/config.js`（SKILL_CONFIG；移除 HAND_MAX/WEAPON_SLOTS/RARITY_WEIGHTS）、`src/data/skills.js`（新增，6 技能表：名称 key/类型/行为/图标色/分级数值）、`src/systems/skills.js`（新增 SkillSystem：槽位一一对应、drawOptions、pick 升级/满级拒绝、remove、applyAll 武器同步+被动 stacks）、`src/entities/player.js`（recompute 改为读取技能配置表数值；修复 heal 语义）、`src/core/input.js`（Delete/D → consumeSkillRemove 通道）、`src/ui/skill-ui.js`（新增：技能栏、命中、移除确认框与路由）、`src/ui/hud.js`（手牌栏→技能栏+技能计数摘要）、`src/ui/cardSelect.js`（三选一改为技能卡：图标/类型/名称/描述/等级状态）、`src/ui/dungeon-ui.js`（暂停面板「当前技能（6 槽）」区域；暂停按钮下移避免拥挤）、`src/ui/overlays.js`（幸存者结算显示本局技能）、`src/game.js`（SkillSystem 接线、chooseSkill、技能槽输入路由：数字键 1~6/点击选槽、右键与 Delete/D 移除、确认框消费）、`src/data/zh-CN.js`（skill.* 块；移除 card.* 与手牌相关键）、删除 `src/data/cards.js` 与 `src/systems/cards.js`、`tests/skills.test.mjs`（新增）、既有测试与 `tools/smoke-test.mjs` 更新。
- 规则：
  - 6 技能：飞刀/鞭扫/守护光环（武器：projectile/arc/aura 行为）+ 迅捷之靴/强韧体魄/锐利研磨（被动：移速/生命上限/伤害）；名称、描述、效果、图标标识全部走 zh-CN 文案表与 data/skills.js 配置表，代码零硬编码。
  - 槽位与技能一一对应（槽 i ↔ SKILLS[i]）：未习得→选入 1 级（飘字「习得技能：XXX」）；已拥有→同槽升 1 级（飘字「技能升级：XXX 升至 N 级」）；3 级满级再选→「该技能已达最高等级」；6 槽满后任何选取只可能是升级或满级拒绝，不会出现第 7 槽。
  - 效果真实生效且随等级叠加：武器参数按级取值（飞刀伤害 10/14/18、弹数 1/1/2 等），升级保留开火计时；被动经 stacks 缩放（移速 +10%/级、生命上限 +20/级且习得即回复 20、伤害 +10%/级），数值全部定义在配置表。
  - 移除：右键技能槽，或数字键/点击选中槽后按 Delete/D → 二次确认 → 确定后清空槽位与全部对应效果、飘字提示；槽位可再次选入同名技能并从 1 级开始；Esc/取消关闭确认框。
  - 技能与装备两套系统：技能只来自升级三选一，装备只来自怪物掉落；技能叠加只影响技能槽，不触碰装备栏与套装羁绊（测试验证 manager 事件零触发、id 空间不相交）。
- 验收清单：
  - [x] 卡池固定 6 种，三选一从 6 种中抽 3 个互异技能，无第 7 种
  - [x] 6 槽一一对应；同名升级飘字「技能升级：XXX 升至 2 级」；满级拒绝提示
  - [x] 右键/Delete/D 移除 + 中文二次确认 + 飘字「已移除技能：XXX」；槽位可从 1 级复用
  - [x] 技能效果真实生效并按级叠加（数值配置表驱动）；暂停面板「当前技能（6 槽）」与各自等级
  - [x] 技能/装备两系统隔离，技能叠加不触发套装羁绊
  - [x] node --test 覆盖：同名升到 3 级、3 级后重复选取被拒、移除后槽位可复用、6 槽满时选取处理（112/112 全绿，含装备羁绊与地牢全部回归）
- 已知限制：D 键与 WASD 右移共用——选中技能槽后按 D 移动会弹出移除确认（Esc/取消可关闭，属需求指定绑定的固有代价）；幸存者模式暂停仍为简洁面板（不列技能，地牢暂停面板已显示）；旧天赋机制（爆裂/荆棘/会心）随旧卡池移除，combat.js 中对应 stacks 分支成为不触发的保留代码；装备确认框打开期间技能移除被抑制（反之亦然），避免双确认框叠加；小窗/确认框布局沿用固定尺寸。

## 12. Boss 之门修复（2026-12-25 追加）

### 第 1 阶段：第 5 层 Boss 之门同源生成、零分支、失败回退（逻辑修复 + 回归测试）
- 范围：修复两个缺陷——(a) 第 5 层清空后仍调用随机分支生成器（出现骷髅回廊/炼金密室等分支入口）；(b) 「Boss 之门已开启」公告发布时没有对应的 Boss 之门对象（只发公告不建门）。改为：第 5 层清空瞬间生成且仅生成一个 Boss 之门（位于当前房间出口位置），公告与门同源（先建门并确认挂载，再公告）；门创建失败必须报错并回退「门未开启」状态，禁止静默通过。装备/技能卡系统零改动。
- 文件：`src/dungeon/floors.js`（bossDoor 生命周期：构造/进层/清层重置；最后一层清空走 createBossDoor 而非 generateBranches；创建失败 throw）、`src/dungeon/campaign.js`（_onFinalFloorCleared 校验门存在且 mounted 才切换 bossDoor 状态并发布公告，payload 携带门对象；校验失败 throw）、`src/dungeon/scene.js`（renderRoom 绘制 Boss 之门+中文标识「Boss 层」；Boss 层/轮末绘制竞技场门作为下一轮入口；updateBossDoorConfirm 优先使用 bossDoor.rect）、`tests/boss-door.test.mjs`（新增回归）、`tests/dungeon-branches.test.mjs`（末层测试更新为新行为）。
- 规则：
  - 第 1~4 层清空照旧生成 2~3 条分支；第 5 层（普通层最后一层）清空只生成一个 Boss 之门，rect 与房间出口 door 重合，BRANCH_READY 不再触发。
  - Boss 之门对象：kind/rect/label（zh-CN「Boss 层」）/open/mounted；挂载到 floorRun.bossDoor 与 room.bossDoor 双引用并校验一致；未清空时门不存在且出口碰撞体不可通行（isWalkable doorOpen=false），清空后通道可通行。
  - 同源保证：createBossDoor 在 FLOOR_CLEARED 事件之前执行；CampaignRun 发布 BOSS_DOOR_OPEN 前校验 door.mounted 与 rect，校验不过 throw「boss-door-missing-at-announcement」且状态保持 floors（门未开启）、零公告；门创建失败 throw「boss-door-create-failed」，同样不静默。
  - 玩家走到门口按 E/空格（或点击门）进入 Boss 层；Boss 层 floorRun 销毁、分支数为 0，竞技场房间仅含 Boss 与门（roundEnd 时门显示为下一轮入口色）。
- 验收清单：
  - [x] 第 5 层清空生成且仅生成 1 个 Boss 之门、分支数 0（BRANCH_READY 仅 4 次）
  - [x] Boss 层进入后分支数 0、floorRun 销毁
  - [x] 公告与门同源：公告 payload 携带已挂载门对象；只发公告不建门的路径被校验拦截并报错
  - [x] 门创建失败：throw 报错、状态回退「门未开启」、零公告（注入失败双路径测试）
  - [x] 门通道可通行、出口碰撞体、中文标识「Boss 层」；未清空时不可通行（isWalkable 断言）
  - [x] node --test 回归：117/117 全绿（含战役/场景/分支全部既有测试）；装备与技能卡零改动
- 已知限制：失败回退依赖 throw 中断（不变量违反属编码错误，正常流程不可达）；RUN_FINISHED payload 的 selectedBranch 字段在末层恒为 null（末层无分支），字段保留以兼容独立 FloorRun 用法；Boss 层竞技场门仅为视觉标识（下一轮入口仍由确认键触发）；门标识复用 campaign.bossFloor 文案「Boss 层」（含空格）。

## 13. 装备拾取修复（2026-12-25 追加）

### 第 1 阶段：掉落可达性、拾取判定与明确反馈（逻辑修复 + 回归测试）
- 范围：修复「部分装备无法捡取」。排查六项：(a) 拾取迭代中 collect splice 导致跳过相邻掉落物（判定失效）；(b) Boss 掉落生成于 (0,0) 墙体内部、满栏时不可见不可拾取且随 nextRound 销毁（静默丢失）；(c) missing 状态静默无反馈；(d) 掉落点无可行走校验；(e) 拾取半径 24 硬编码偏紧；(f) 同名叠加误判——审计不存在（slots 允许重复），补测试证明。稀有度过滤审计无误拦，补测试证明 12 件全可达。只改掉落物与拾取相关文件；装备栏上限/羁绊重算统一走 manager 事件，不绕过。
- 文件：`src/config.js`（DROP_CONFIG.pickupRadius 40）、`src/dungeon/drops.js`（新增 resolveDropPoint：可行走校验+重新取点+地板中心兜底）、`src/dungeon/floors.js`（killEnemy 掉落点经 resolveDropPoint）、`src/dungeon/scene.js`（updateDrops 迭代副本修复+Boss 掉落拾取/满栏与 missing 明确飘字+成功「已获得装备：XXX」；onBossDefeated 未拾取 Boss 掉落重定位到 Boss 死亡点附近可行走位置；renderDrops 渲染 Boss 掉落；boss/roundEnd 状态调用 updateDrops；PICKUP_RADIUS 读配置表）、`src/data/zh-CN.js`（equipment.got/missing）、`tests/drop-pickup.test.mjs`（新增回归）。
- 规则：
  - 掉落物生成位置必须可行走（isWalkable，玩家半径）：墙体/门外/不可达点一律重新取点（最多 12 次），兜底地板中心；敌人掉落点与 Boss 掉落重定位均走此校验。
  - 拾取反馈零静默：成功「已获得装备：XXX」；满栏「装备栏已满」（2s 冷却防刷屏，掉落物保留地面）；不可拾取「无法拾取：装备不存在」。
  - 拾取统一走 manager.pickupFromField：经装备栏上限判定、equip 事件、羁绊立即重算（refreshBonds），悬停小窗每帧从实时 slots 构建自动刷新。
  - 拾取半径取自 DROP_CONFIG.pickupRadius（40），不再硬编码。
  - 同帧多个掉落物在半径内时全部可拾取（迭代副本修复）。
- 验收清单：
  - [x] 全部稀有度装备各若干件：每件可被拾取（效果生效+小窗刷新）或满栏时给出明确拒绝原因（测试覆盖 12 件×满栏拒绝）
  - [x] 生成位置断言在可行走区（resolveDropPoint 墙内/门外/房间外/200 随机点 + FloorRun 实际掉落断言）
  - [x] 拾取判定失效修复：同帧半径内 3 件装备全部拾取（场景级回归）
  - [x] Boss 掉落不再位于墙体：满栏时重定位到 Boss 死亡点附近、roundEnd 可拾取、场景渲染可见
  - [x] 满栏/missing 零静默：明确中文飘字；成功飘字「已获得装备：XXX」
  - [x] 拾取半径配置表化（40）；同名叠加可拾取（含炼金羁绊联动断言）
  - [x] node --test 回归：128/128 全绿；装备栏上限与羁绊重算不被绕过
- 已知限制：Boss 掉落重定位/roundEnd 拾取为场景接线，定位逻辑由 resolveDropPoint 单测覆盖（无场景级 Boss 满栏集成测试）；轮次推进（nextRound）仍销毁未拾取的 Boss 掉落——玩家需在 roundEnd 状态自行拾取；同名装备重复计入系列羁绊件数（与第 2 阶段设计一致）；missing 反馈为防御性路径（正常迭代中不可达）；拾取半径放大到 40 后宝石磁吸（90）仍大于装备半径，两者机制独立。

## 14. 技能卡系统改造：解锁库 + 自由装配 + 卡池扩充（2026-12-25 追加）

### 第 1 阶段：从未解锁即隐藏到自由装配（逻辑 + UI + 效果接线，Node 可独立测试）
- 范围：技能不再初始摊开——初始未拥有任何技能，技能栏只显示空槽与提示「未解锁技能，拾取技能卡后可在此装配」；技能卡成为可拾取掉落物（独立配置 SKILL_DROP_CONFIG + 独立 rng 流，不影响既有装备/宝石掉落序列），拾取后进入「已解锁技能库」且不自动装配；K 键技能面板自由装配/卸下（解锁库与 6 槽完全解耦）；卡池扩充至 13 种（≥12），全部配置驱动、效果真实生效且等级化；暂停面板（地牢+幸存者）显示「已解锁技能库」与「当前装配（6 槽）」。装备羁绊与房间逻辑零改动（扩容背包仅经装备栏上限钩子 isFull(bonus)/add(id, bonus) 生效）。
- 文件：`src/config.js`（SKILL_DROP_CONFIG、BASIC_WEAPON 初始武器）、`src/data/skills.js`（13 技能表：武器 projectile/arc/aura + 被动 stat + 功能/触发效果，逐级快照）、`src/systems/skills.js`（SkillSystem：unlocked 库 / slots 6 槽 / unlock·equip·unequip·unlockFromField·applyAll 效果聚合）、`src/entities/player.js`（recompute 改读 skillStats）、`src/core/input.js`（K 通道 consumeSkillPanel）、`src/dungeon/drops.js`（pickSkillId、rollDropType/rollEnemyDrop 掉落加成）、`src/dungeon/floors.js`（skillRng 独立流、技能卡掉落、dropChanceBonus/dropRerollChance 二次判定）、`src/dungeon/equipment-slots.js` + `equipment-manager.js`（栏位加成钩子）、`src/dungeon/scene.js`（技能卡拾取、连锁闪电、时间缓步、贪婪吸收、掉落加成同步）、`src/ui/skill-ui.js`（技能栏提示/卸下确认 + 技能面板 overlay 与路由）、`src/ui/cardSelect.js`（三选一改为解锁语义）、`src/ui/dungeon-ui.js` + `overlays.js` + `hud.js`（解锁库/当前装配展示）、`src/game.js`（skillPanel 状态、chooseSkill 改解锁、卸下流程）、`src/data/zh-CN.js`（13 技能名称/描述/三级等级说明 + 全部提示文案）、`tests/skills.test.mjs`（重写）+ 既有测试更新。
- 规则：
  - 初始状态：unlocked 空、6 槽全空、技能栏空槽+提示；玩家持有 BASIC_WEAPON 初始武器（非技能卡，保证杀怪→宝石→升级闭环不死锁）。
  - 解锁 ≠ 装配：技能卡拾取/三选一仅进入解锁库；装配在技能面板（K）点击库条目完成——同名已装配→同槽升 1 级（最高 3 级，满级提示「该技能已达最高等级」），新技能→所选/首个空槽 1 级，6 槽满→「技能栏已满，无法装配」。
  - 卸下：右键技能槽/面板槽或选中后 Delete/D → 二次确认「确定卸下该技能？」→ 清槽+移除效果+飘字「已卸下技能：XXX」；解锁保留，可重新从 1 级装配。
  - 13 技能真实效果：飞刀/鞭扫/守护光环（武器按级参数经 player.weapons 双模式生效）；迅捷之靴/强韧体魄/锐利研磨/磁力核心/献祭契约（skillStats 经 recompute 生效，献祭以生命上限换伤害）；扩容背包（装备栏 +1/+2/+3 经拾取上限钩子）；贪婪之触（掉落率+8%/级经 floors 同步、L2 拾取范围、L3 满栏 25% 吸收装备回复生命）；幸运骰（掉落 15/30/45% 二次判定）；连锁闪电（攻击概率跳跃闪电，场景钩子）；时间缓步（受击减速周围敌人，场景钩子）。
  - 解耦：解锁库/槽位/装配/卸下/等级各自独立；装备拾取/丢弃不触发技能事件（测试断言）；技能 id 与装备 id 不相交。
  - 文案：13 技能名称/描述/三级等级说明与全部提示走 zh-CN 表；飘字「已解锁技能：XXX，可在技能面板装配」「已卸下技能：XXX」等。
- 验收清单：
  - [x] 初始无技能、技能栏空槽+中文提示；基础武器保证闭环
  - [x] 技能卡掉落进入解锁库且不自动装配（独立配置与 rng 流，既有掉落序列不变）
  - [x] 6 槽一槽一技能可自由装配；同名同槽升级至 3 级；满级拒绝提示；6 槽满拒绝提示
  - [x] 右键/Delete/D 卸下 + 二次确认「确定卸下该技能？」+ 飘字；卸下后解锁保留、槽位可从 1 级复用
  - [x] 13 技能全部配置驱动、效果真实生效且等级化（武器/被动/功能/触发四类钩子，单测覆盖数值）
  - [x] 暂停面板显示「已解锁技能库」与「当前装配（6 槽）」（地牢+幸存者）
  - [x] 解耦测试：装备变动零技能事件、id 空间不相交；node --test 139/139 全绿（含装备羁绊/房间/Boss 门全部回归）
- 已知限制：连锁闪电/时间缓步/贪婪吸收仅在地牢场景生效（幸存者模式 combat.js 未接触发钩子）；幸运骰的「随机事件」落地为掉落二次判定（分支生成属房间逻辑不可动）；贪婪之触 L3「不消耗栏位」落地为满栏时概率吸收装备并回复生命（语义适配，避免改动装备栏内部）；初始武器 BASIC_WEAPON 非技能卡（防死锁设计）；幸存者模式无技能卡掉落（仅地牢 floors 产出），幸存者经三选一解锁；技能面板与暂停面板极端长列表（13 解锁+6 装配+满装备）可能拥挤按钮。

## 15. 掉落曲线调整：稀有度随层数递增（2026-12-25 追加）

### 第 1 阶段：层数稀有度修正配置表 + Boss 稀有度下限（配置 + 判定 + 回归测试）
- 范围：修复史诗掉率偏低、稀有度不随层数变化。经验掉落整体概率保持 45% 且与层数无关；装备掉落基础概率保持 8%，但装备内部稀有度分布随层数上移（配置表驱动，掉落函数零层数硬编码）；Boss 必掉装备且稀有度下限不低于史诗。只改掉落配置与掉落判定相关文件，装备/技能/房间/羁绊逻辑零改动。
- 文件：`src/config.js`（EQUIP_QUALITY 权重 55/30/12/3 → 50/28/18/4；新增 DROP_RARITY_BY_FLOOR 每层一档权重覆盖表 + DROP_RARITY_BOSS 仅史诗/传说）、`src/dungeon/drops.js`（baseRarityWeights/rarityWeightsForFloor 表查询；pickEquipmentId(rng, rarityWeights)、rollEnemyDrop(rng, bonus, rarityWeights) 接收权重而非判层）、`src/dungeon/floors.js`（killEnemy 两处 rollEnemyDrop 传入 rarityWeightsForFloor(this.floor)）、`src/dungeon/campaign.js`（Boss 掉落传入 DROP_RARITY_BOSS）、`tests/drop-curve.test.mjs`（新增回归）、`tests/equipment.test.mjs` + `tests/campaign.test.mjs`（权重与 Boss 稀有度断言更新）。
- 规则：
  - 经验/装备两判定独立：dropChance 0.53 门 + typeWeights{gem 45, equipment 8} 不变 → 经验净率恒 45%、装备净率恒 8%，与层数无关；稀有度只作用于装备内部的档位选择。
  - 层数稀有度全走配置表 DROP_RARITY_BY_FLOOR（每层一档）：第 1~2 层普通为主（50/47）；第 3~4 层稀有/史诗明显提高（稀有 32/33、史诗 22/26）；第 5 层史诗/传说进一步提高（史诗 32、传说 14）。掉落函数仅做表查询（rarityWeightsForFloor），无层数 if 判断。
  - 史诗/传说权重随层数严格单调递增（史诗 18→20→22→26→32→65，传说 4→5→6→7→14→35）；每档四档合计恒 100%。
  - Boss 层 DROP_RARITY_BOSS = {普通 0, 稀有 0, 史诗 65, 传说 35}：稀有度下限不低于史诗（永不掉普通/稀有），必掉至少 1 件（BOSS_CONFIG.dropCount）。
  - 基础权重（EQUIP_QUALITY）按示例目标调整为普通 50/稀有 28/史诗 18/传说 4（史诗档相对原配置提高）。
- 验收清单：
  - [x] 经验掉落率任意层数恒 45%（±2%，1/2/3/4/5/Boss 各 10000 次模拟断言）；装备基础率恒 8%（±1%）
  - [x] 稀有度随层数单调递增（史诗/传说配置权重严格递增 + 模拟高稀有占比 1<3<5<Boss）
  - [x] 四档合计 100%（每层 + Boss + 基础权重断言）
  - [x] 层数修正全走配置表（rarityWeightsForFloor 表查询测试，掉落函数无层数硬编码）
  - [x] Boss 必掉装备且稀有度下限 ≥ 史诗（5000 次抽取零普通/稀有 + campaign 测试 epic/legendary 断言）
  - [x] 经验与装备判定独立互不影响；node --test 149/149 全绿（含既有掉落/装备/羁绊/战役回归）
- 已知限制：示例「原配置 60/28/10/2」与实际旧配置（55/30/12/3）不符，按示例目标值 50/28/18/4 落地；稀有档权重在第 5 层/Boss 层回落（30/0），单调性仅约束史诗与传说档（符合「史诗与传说权重进一步提高」）；DROP_RARITY_BY_FLOOR 以数字键 1~5 索引，超出表范围的层数回退基础权重（当前 totalFloors=5 不触发）；模拟断言用种子化 rng，统计容差 ±2%/±1% 基于 10000 次抽样。

## 16. 技能拾取升级修复：同名优先升级 + 等级持久化 + 去重迁移（2026-12-25 追加）

### 第 1 阶段：拾取判定重构、等级映射、去重、悬停预览（逻辑 + UI + 回归测试）
- 范围：修复「捡到相同技能没有升级」Bug。拾取技能卡按唯一 ID 依序判定（未解锁→自动入槽 1 级/满栏入库；已解锁已装配→同槽升级；已解锁未装配→补齐装配保留等级/满栏提示腾槽；满级→拒绝）；等级持久化（卸下不重置、重装保留）；同一技能绝不入两槽 + 启动去重迁移；等级真实生效即时重算；暂停/技能面板显示「Lv.X/3」+ 悬停当前/下一级预览。只改技能拾取/解锁库/技能槽/等级应用相关文件，装备羁绊、房间、掉落生成与 Boss 逻辑零改动。
- 根因：旧 SkillSystem 槽位存 {id, level} 且等级只存在于槽内——拾取走 unlockFromField 仅「解锁入库」从不升级；卸下即丢失等级；无去重保护。故同名拾取既可能重复解锁、又可能（在面板手动装配时）占用第二空槽，且无任何升级效果。
- 文件：`src/systems/skills.js`（重写：levels 映射持久化等级、slots 存 ID、gainSkill 四分支判定、equip/unequip/pickupFromField/dedupeSlots、applyAll 读 levels）、`src/ui/skill-ui.js`（slot.id→slot ID、levelLabel 带 max、drawSkillTooltip 悬停预览、skillGainFloaterSpec 共享飘字规格）、`src/ui/hud.js` + `src/ui/dungeon-ui.js` + `src/ui/overlays.js`（槽位 ID 化 + Lv.X/3 显示）、`src/game.js`（chooseSkill 改 gainSkill、showSkillGainFloater、checkDedupNotice 启动迁移提示、面板卸下/装配飘字）、`src/dungeon/scene.js`（技能卡拾取改 pickupFromField + 共享飘字规格）、`src/data/zh-CN.js`（got/storedFull/needSlot/deduped/nextLevel、levelLabel→Lv.{level}/{max}，移除 unlocked/alreadyUnlocked/acquired/slotsFull）、`tests/skills.test.mjs`（重写）+ `tests/dungeon-ui.test.mjs`（levelLabel max）。
- 规则：
  - 拾取判定（gainSkill，按唯一 ID）：满级→maxed「该技能已达最高等级」；未解锁→unlock 置 1 级（vigor 类 healOnAcquire 即回复）+ 有空槽自动装入「已获得技能：XXX（1级）」/无空槽仅入库「技能栏已满，已存入技能库，可在技能面板装配」；已解锁已装配→同槽 +1 级「技能升级：XXX 升至 N 级」（不新增/不占用其他槽）；已解锁未装配→有空槽按保留等级补齐装配/无空槽「技能已解锁，请先在技能面板腾出槽位」。
  - 等级持久化：levels 映射独立于槽位；卸下仅清槽（解锁与等级保留），重新装配恢复原等级；同一技能绝不入两槽（gainSkill 命中已装配即升级而非新增）。
  - 去重迁移：dedupeSlots 保留首条、其余卸回解锁库（等级不变即最高），构造时调用 + startRun/startDungeon 检查 dedupedCount 飘字「检测到重复技能，已自动整理」。
  - 等级真实生效：applyAll 在每次拾取/装配/卸下/升级后重算武器参数（levels[level-1]）、skillStats（recompute）、activeEffects 与 equipSlotBonus，非仅改显示。
  - 显示：暂停/技能面板/技能栏「Lv.X/3」；悬停技能槽/面板条目弹 drawSkillTooltip 显示当前等级效果 + 下一级预览。
  - 卸下：右键技能槽/面板槽或选中后 Delete/D → 二次确认「确定卸下该技能？」→ 清槽 + 飘字「已卸下技能：XXX」，解锁与等级保留。
- 验收清单：
  - [x] 首次拾取自动入槽 1 级；同名拾取升 2/3 级（同槽）；满级重复拾取被拒并提示
  - [x] 满栏拾取新技能进库不装配（stored）；已解锁未装配补齐装配保留等级；满栏 needSlot 提示
  - [x] 卸下不删解锁不重置等级，重装保留原等级；右键 + 二次确认「确定卸下该技能？」
  - [x] 同一技能绝不入两槽；重复槽位去重迁移仅剩一条且保留等级 + 启动提示
  - [x] 等级真实生效即时重算（武器参数/属性/触发效果随等级变化，单测覆盖）
  - [x] 暂停/技能面板「Lv.X/3」+ 悬停当前/下一级预览
  - [x] node --test 151/151 全绿（含装备羁绊/房间/掉落/Boss 全部回归）；装备羁绊、房间、掉落生成、Boss 逻辑零改动
- 已知限制：游戏未持久化技能状态（仅存 bestTime），「旧存档重复」迁移为防御性机制（dedupeSlots + 启动检查已实现并测试，但无实际存档加载路径触发）；去重「保留等级最高」在等级映射下天然满足（同技能重复槽共享同一等级）；满级技能卡拾取仍会被消耗（不保留在地面）；悬停预览依赖指针位置，移动端无悬停（可改用面板内嵌说明）；三选一 recordCard 仅记录首次解锁（acquired/stored），升级不再计入卡组。

## 17. 装备卸下确认弹窗修复（2026-12-25 追加）

### 第 1 阶段：弹窗显式关闭条件 + 世界暂停 + 键盘等效（UI 修复 + 回归测试）
- 范围：修复「右键卸下装备时确认弹窗消失太快、按钮无法点击」。弹窗改为显式关闭条件控制的模态：仅确认/取消按钮点击、Esc、Enter、或点击弹窗框外（主动移开/取消）关闭；禁止短计时器自动消失、禁止悬停刷新覆盖；弹窗期间冻结世界（玩家/敌人/掉落物/计时），UI 正常响应鼠标，关闭后恢复；命中区域与可见按钮一致、层级高于画布与悬停小窗；关闭原因写入中文文案。只改 UI 弹窗与装备卸下相关文件，不动掉落、房间、技能卡与装备羁绊逻辑。
- 根因：(a) input.js 的 mousedown 对所有按键（含右键）都置 pointer.clicked/down，右键开弹窗时污染点击状态并与拖拽 dragIndex 纠缠，导致弹窗状态被下一帧的点击/拖拽/悬停刷新意外覆盖；(b) scene.updateUi 中弹窗与拖拽、悬停小窗、分支/门确认逻辑耦合，无独立模态隔离；(c) 弹窗期间世界不暂停（玩家可移动/受击/计时推进），状态变化间接冲掉弹窗；(d) 无 Enter 确认、无明确的关闭原因文案。
- 文件：`src/core/input.js`（mousedown 仅左键 e.button===0 置 down/clicked，右键只经 contextmenu 置 rightClicked）、`src/ui/equipment-ui.js`（新增 confirmDialogRect，confirmRects 由其派生；drawDropConfirm 与 confirmDialogRect 对齐；routeDropConfirm 增加 Enter 确认 + 点击框外取消）、`src/data/zh-CN.js`（equipment.unequipped「已卸下装备：{name}」、equipment.cancelled「已取消」，confirmDrop 改「确定卸下该装备？」，移除 dropped）、`src/dungeon/scene.js`（update 弹窗期间冻结世界；updateUi 模态解耦：弹窗打开时只走 routeDropConfirm 并提前返回，右键仅对已占用槽开弹窗；closeEquipConfirm 按原因写飘字）、`tests/equipment.test.mjs`（routeDropConfirm 新行为 + zh 键更新）、新增 `tests/equip-confirm.test.mjs`（场景级回归）。
- 规则：
  - 关闭条件（routeDropConfirm）：Esc→cancel；Enter→confirm；点击「确定」→confirm；点击「取消」→cancel；点击弹窗框外→cancel（主动移开/取消）；框内非按钮点击与纯悬停→不关闭。无任何计时器、无悬停刷新覆盖。
  - 世界暂停：confirmTarget 置位期间 scene.update 跳过玩家/敌人/武器/弹道/掉落/Boss/计时更新，仅保留 updateUi（响应鼠标）与飘字/粒子/特效；关闭后恢复正常推进。
  - 层级与命中：drawDropConfirm 在 renderEquipmentUi 最后绘制（高于画布与悬停小窗）；悬停小窗在弹窗打开时抑制（不抢占点击、不重建闪烁）；confirmRects 命中区域与可见按钮一致。
  - 关闭原因文案：confirm→「已卸下装备：XXX」+ manager.drop（装备回背包/卸下且羁绊重算）；cancel/移开→「已取消」，装备保留原位。
  - 键盘等效：Enter 确认、Esc 取消（与按钮一致）。
- 验收清单：
  - [x] 弹窗仅由按钮/Esc/Enter/点击框外关闭；无计时器自动消失；纯悬停与框内点击不关闭（多帧回归断言弹窗持续）
  - [x] 弹窗期间世界冻结（计时/生命不变），关闭后恢复推进（场景级回归）
  - [x] 命中区域与可见按钮一致、层级高于画布与悬停小窗；悬停小窗弹窗期间不抢占点击
  - [x] 确认→装备卸下（manager.drop）+ 羁绊重算（dragon 3→2 件羁绊失效）；取消→装备保留原位、羁绊不变
  - [x] Enter 确认 / Esc 取消；右键空槽不开弹窗
  - [x] node --test 158/158 全绿（含装备/羁绊/房间/掉落/技能/Boss 全部回归）；掉落、房间、技能卡、装备羁绊逻辑零改动
- 已知限制：「玩家主动移开装备槽」落地为点击弹窗框外取消（主动-dismiss）——纯悬停移开关闭与居中确认/取消按钮几何 incompatible（指针必须离开装备槽才能到达居中按钮），故未采用悬停移开关闭；弹窗保持居中布局（未随装备槽移动）；世界暂停期间飘字/粒子/特效仍更新（非 gameplay 元素）；战役在弹窗期间不会结束（世界冻结故玩家无法死亡/Boss 无法被击），无弹窗与结算重叠边界。

## 18. 满栏替换交互（2026-12-25 追加）

### 第 1 阶段：装备栏满时接触掉落的「待替换」面板（拾取/面板/小窗 + 回归测试）
- 范围：装备栏已满且玩家接触装备掉落物时，不直接拾取、不静默失败，触发「待替换」状态：世界暂停 + 弹出替换面板。左侧显示待拾取装备完整详情（与悬停小窗同一套 buildTooltipData：名称/稀有度/数值效果/所属系列与凑齐数/已激活羁绊/描述），右侧显示当前装备栏全部已装备项（每项可悬停查看完整详情）。点击已装备项→确认「用【新】替换【旧】？」→旧装备掉落地原位置、新装备入该槽、立即重算羁绊并飘字；「放弃拾取」按钮/Esc→关闭面板、不卸下任何装备、掉落物保留、提示「已放弃拾取」。替换走 manager.swapEquipment（同一套装备事件与羁绊重算，不绕过栏位上限）。只改装备拾取/替换面板与悬停小窗相关文件，不动技能卡与房间逻辑。
- 文件：`src/dungeon/equipment-manager.js`（新增 swapEquipment：槽内替换 + syncFromSlots 重算羁绊 + emit swap 事件，不改变槽数=不绕过上限）、`src/data/zh-CN.js`（fullReplaceHint/panelTitle/pendingTitle/currentTitle/abandonButton/replaceConfirm/abandoned/replaced/emptySlot）、`src/ui/equipment-ui.js`（新增 replacePanelLayout/drawEquipmentDetails/drawReplaceConfirm/drawReplacePanel/routeReplacePanel/routeReplaceConfirm）、`src/dungeon/scene.js`（replacePanel/replaceConfirm 状态；update 面板暂停块；updateDrops 满栏分支开面板；updateUi 面板守卫；updateReplacePanel/executeReplace/abandonReplace；renderEquipmentUi 面板渲染与悬停小窗抑制）、新增 `tests/equip-replace.test.mjs`、更新 `tests/drop-pickup.test.mjs`（满栏场景测试改为断言面板）。
- 规则：
  - 触发：满栏（isFull）+ 接触掉落（PICKUP_RADIUS）→ replacePanel={dropId, equipmentId, field}，世界暂停（update 跳过玩家/敌人/掉落/计时），updateUi 守卫，悬停小窗抑制。
  - 面板：左=待拾取装备详情（buildTooltipData 全字段），右=6 槽已装备项（悬停 drawTooltip 完整详情），放弃按钮；无可替换项（items 空）时仅详情+放弃、不显示替换列表、不报错。
  - 替换：点击已装备项→replaceConfirm→「用【新】替换【旧】？」→确认（yes/Enter）→ field.collect 新掉落 + manager.swapEquipment（槽内替换、syncFromSlots 重算羁绊、emit swap）+ 旧装备 field.add 回落地原位置（cd 防立即重触发）+ 飘字「已替换装备：XXX」；羁绊变化经 manager bondActivate/bondDeactivate 事件→场景飘字。
  - 放弃：放弃按钮/Esc→abandonReplace（清面板、掉落物保留、飘字「已放弃拾取」），不卸下任何装备。
  - 面板期间鼠标只作用于面板（routeReplacePanel/routeReplaceConfirm 独占消费；框外点击被吞没不关闭；Esc=放弃）；不可被悬停小窗或公告顶掉。
  - 贪婪之触 L3 自动吸收（salvage）仍优先于面板触发（不动技能卡）；未触发时开面板。
- 验收清单：
  - [x] 满栏接触→不直接拾取、面板打开、掉落物保留（场景级回归）
  - [x] 左侧待拾取详情完整（名称/稀有度/效果/系列凑齐数/激活羁绊/描述）；右侧已装备项可悬停查看详情
  - [x] 替换→旧装备落地原位置、新装备入槽、羁绊重算（dragon 3→2 失效）、飘字；不绕过栏位上限（槽数不变）
  - [x] 放弃/Esc→装备栏与地面掉落物不变、提示「已放弃拾取」
  - [x] 面板期间世界冻结、鼠标只作用于面板、不可被悬停小窗/公告顶掉
  - [x] 无可替换项→仅详情+放弃、不报错
  - [x] 全部文案进 zh-CN；node --test 169/169 全绿（含装备/羁绊/房间/掉落/技能/Boss 全部回归）；技能卡与房间逻辑零改动
- 已知限制：贪婪之触 L3 自动吸收优先于面板（不动技能卡），满栏接触时若吸收触发则不开面板；「旧装备掉落地原位置」落地为接触掉落点（新装备原位，玩家附近），旧装备本在槽位无地面原位置；放弃/替换后涉事掉落物 cd=5 防立即重触发，玩家久留原地约 5 秒后面板会重开；面板为固定布局（1000×540），极端长系列持有列表在左栏可能拥挤；替换确认复用居中 yes/no 按钮（覆盖在面板之上）。

## 19. 受击血量显示修复（2026-12-25 追加）

### 第 1 阶段：血量单一数据源 + 血条同步 + 受击反馈（逻辑修复 + 回归测试）
- 范围：修复「受到伤害时看不到血量下降」。统一伤害流：敌人攻击 → 护甲/减伤/羁绊/装备计算（computeIncoming）→ 扣血（player.applyDamage）→ 受击事件（飘字/音效/震屏/红光）→ UI 与声音响应。HUD 只读 player.hp（单一数据源），不自行推断血量。血条规则：中文「血量：X / Y」、实时缩短、受击白闪、延迟血条（0.4s 追赶）、低于 30% 警示色脉冲。受击反馈四件套：无敌帧闪烁 + 震屏 + 受击音效 + 红光边缘，连续受击不卡顿（无敌帧 0.6s 防连击）。血量永不为负，归零进入失败结算「血量不足，挑战失败」。只改玩家受击/伤害结算/HUD 受击反馈相关文件，装备羁绊、房间、掉落、技能卡零改动。
- 根因：地牢模式 scene.damagePlayer 扣减 campaign.playerHp，而 HUD（hud.js drawHud）读取 player.hp / player.stats.maxHp——两套血量存储从不同步，地牢模式血条永远不动；幸存者模式 combat.hurtPlayer 直接扣 p.hp 故正常。
- 文件：`src/config.js`（新增 HP_FEEDBACK{flashTime 0.15, trailTime 0.4, warnRatio 0.3}、HIT_FEEDBACK{shakeTime 0.18, shakeMag 6, glowTime 0.22}、HIT_COLORS{hurt}）、`src/entities/player.js`（新增 hpTrail/hpFlash 字段、applyDamage(amount)、updateHitFeedback(dt)；recompute 钳制 hpTrail；heal 即时追赶 trail；update 内衰减反馈）、`src/dungeon/campaign.js`（新增 setPlayerHp(hp) 钳制 [0, playerMaxHp] 并触发失败；damagePlayer(amount) 改为委托 setPlayerHp，保持既有返回契约）、`src/dungeon/scene.js`（damagePlayer 统一流：applyDamage → setPlayerHp 同步 → shake/hitGlow → 飘字/音效；updatePlayer 与暂停分支衰减反馈；render 应用震屏偏移）、`src/systems/combat.js`（hurtPlayer 改走 applyDamage + shake/hitGlow + HIT_COLORS）、`src/ui/hud.js`（血条重写：延迟 trail 条 + 主条 + 白闪叠加 + <30% 脉冲警示色 + 非负钳制 + 「血量：」标签；新增 shakeOffset 共享助手与红光边缘晕影）、`src/game.js`（shake/hitGlow 字段与衰减；drawWorld 震屏偏移）、`src/data/zh-CN.js`（hud.hp「生命」→「血量：」）、新增 `tests/hp-feedback.test.mjs`。
- 规则：
  - 单一数据源：player.hp 为显示与结算唯一权威；地牢 campaign.playerHp 经 setPlayerHp 每次受击同步（restart/结算逻辑不变）；HUD 只读 player.hp，不推断。
  - 血条：背景条 → 延迟 trail 条（#ffab91，以 maxHp/trailTime 速率追赶，治疗即时对齐）→ 主条（正常 #e53935；≤30% 脉冲 #ff1744/#ff8a80）→ 受击白闪叠加（hpFlash 0.15s 衰减）；文本「血量：X / Y」非负钳制。
  - 受击反馈：无敌帧闪烁（既有）+ 震屏（shakeTime 0.18s，幅度 6px 随机抖动，render 时偏移相机并还原）+ 受击音效（既有 sfx("hurt")）+ 红光边缘晕影（glowTime 0.22s，drawHud 绘制）；四者独立衰减，连续受击经无敌帧 0.6s 节流不卡顿。
  - 伤害流：敌人接触 → computeIncoming（装备/羁绊减伤钩子，保底 1）→ applyDamage 扣 player.hp（clamp ≥0）→ 受击事件（飘字「-{v}」#ff5252 + 音效 + 震屏 + 红光）→ campaign.setPlayerHp 同步 → HUD 下一帧读取显示；归零 → campaign._failed → 结算「血量不足，挑战失败」。
  - 幸存者模式与地牢模式共用 applyDamage/updateHitFeedback/shakeOffset，反馈行为一致。
- 验收清单：
  - [x] 受击 15 点：player.hp −15、campaign.playerHp 同步 −15、血条比例同步、受击事件（飘字/震屏/红光/白闪）触发
  - [x] 减伤钩子生效：20 点伤害经 damageReduction 5 → 实扣 15（最终值结算）
  - [x] 血量归零 → 失败结算「血量不足，挑战失败」、hp 钳制 0 不出现负数
  - [x] 延迟血条 0.4s 内追赶（trailTime）、白闪 0.15s 衰减、治疗即时对齐、暂停/弹窗期间反馈继续衰减
  - [x] HUD 文本「血量：X / Y」直读 player.hp（capture-ctx 断言渲染文本与 trail>主条宽度）
  - [x] 幸存者模式受击同路径（updateEnemies → hurtPlayer → applyDamage 断言）
  - [x] node --test 175/175 全绿；装备羁绊、房间、掉落、技能卡零改动
- 已知限制：需求提及的暴击/格挡/吸血受击特殊飘字色——当前玩家受击流无暴击/格挡/吸血机制（吸血仅贪婪之触吸收回复，属治疗非受击），故 HIT_COLORS 仅含 hurt 一档，特殊档预留配置位；震屏为相机偏移实现，暂停/面板期间相机被钳制逻辑每帧重算不受影响；红光晕影绘制于 drawHud 起始，暂停/选卡面板叠加时边缘仍可见（0.22s 内快速衰减）；trail 条与背景条同宽时视觉区分依赖主条覆盖（正常游玩中 trail>主条仅出现在受击后 0.4s 内）。

## 20. 技能槽右键卸下修复（2026-12-25 追加）

### 第 1 阶段：确认面板持久化、世界暂停、信息完整（UI 修复 + 回归测试）
- 范围：修复「鼠标移到已满技能槽时右键无反应、无法删除技能」。确认面板改为显式关闭条件控制的模态：已装配槽（含满级）右键打开；仅「确认删除」/「取消」按钮点击、Enter/Esc、点击面板框外、或指针进入面板后移出面板区域关闭；禁止短计时器自动消失、不被悬停小窗顶掉（面板打开期间 tooltip 抑制）。面板放大为 560×380：技能中文名、当前等级 Lv.X/3、当前级完整效果、下一级预览（满级显示「已达最高等级」）、「确认删除」「取消」两按钮；层级高于画布与悬停小窗、命中区域与可见按钮一致、可鼠标点击。面板打开期间暂停世界推进（幸存者+地牢），UI 正常响应。确认→卸下+清槽+移除效果+重算属性+飘字「已移除技能：XXX」，解锁库保留可重装；取消→无任何变化+飘字「已取消」。键盘等效：选中槽后 Delete/D 弹同一面板，Enter 确认/Esc 取消。空槽右键不弹面板、不报错（要求 1 与要求 6 矛盾，经用户确认按测试规格要求 6 执行）。装备羁绊、房间、掉落、Boss 逻辑零改动。
- 根因：game.js handleSkillInput/updateSkillPanel 在面板打开（skillUnequip 置位）后的下一帧无条件执行 skillUnequip = null——routeSkillUnequipConfirm 无用户动作时返回 null，面板状态仍被清空，面板仅存续 1 帧即被dismiss，表现为「右键无反应」。旧面板还偏小（480×200）且仅有标题+名称，缺等级/效果/下一级预览，无 Enter/框外点击/移出关闭，无世界暂停，无取消反馈。
- 文件：`src/ui/skill-ui.js`（skillConfirmRects 常量→skillConfirmDialogRect()/skillConfirmRects() 函数；drawSkillUnequipConfirm(ctx, skills, skillId) 重绘 560×380 大面板；routeSkillUnequipConfirm(input, entered) 增 Enter 确认、框外点击取消、进入过面板后移出取消）、`src/game.js`（handleSkillInput/updateSkillPanel 仅在显式动作时清除 + skillUnequipEntered 武装 + 取消飘字；updatePlaying/updateDungeon 面板打开期间世界暂停分支；equipBusy 扩展至 replacePanel 打开时抑制右键；resetRun/closeSkillPanel 重置 skillUnequipEntered）、`src/dungeon/scene.js`（update 增 skillUnequip 暂停分支，宽松判空兼容测试 stub）、`src/data/zh-CN.js`（confirmUnequip→「确定移除该技能？」、unequipped→「已移除技能：{name}」、新增 cancelled/removeYes/removeNo/maxLevelHint）、`tests/skills.test.mjs`（路由测试重写 + zh 键扩充）、新增 `tests/skill-unequip.test.mjs`。
- 规则：
  - 打开/关闭：已装配槽（含满级）右键→打开；空槽右键→不弹、不报错；关闭仅由按钮点击/Enter/Esc/框外点击/进入过面板后移出触发；无计时器、无悬停刷新覆盖。
  - 移出防误关：技能栏在屏幕底部、面板居中，打开瞬间指针必在面板外——指针进入面板后才置武装（skillUnequipEntered），武装后移出才取消，杜绝打开即被顶掉。
  - 世界暂停：幸存者模式 updatePlaying 面板打开时跳过世界推进（计时/玩家/敌人/弹道），仅更新飘字/粒子/特效/受击反馈；地牢模式 updateDungeon + scene.update 暂停分支冻结 campaign 计时与敌人行动；game.elapsed 同步冻结；UI 与路由正常响应。
  - 确认：skills.unequip 清槽，applyAll 移除效果并重算（武器列表/skillStats/属性），飘字「已移除技能：XXX」；解锁库与等级保留，重装恢复原等级。
  - 取消：无任何变化，飘字「已取消」。
  - 键盘：数字键/点击选中槽 → Delete/D 弹同一面板；Enter 确认 / Esc 取消。
- 验收清单：
  - [x] 满级技能槽右键→面板打开且连续 30 帧不自动关闭、槽位不变、计时冻结
  - [x] 点击「确认删除」→槽位清空、武器效果移除（仅剩初始武器）、解锁库保留、等级保留 3、飘字「已移除技能：飞刀」
  - [x] 点击「取消」→槽位/等级无变化、飘字「已取消」
  - [x] Enter 确认 / Esc 取消；Delete/D 对选中槽弹同一面板
  - [x] 空槽右键→不打开、不报错（5 帧回归）
  - [x] 面板信息完整（名称/Lv.X/3/当前效果/下一级预览或「已达最高等级」）、命中区域=可见按钮、悬停小窗面板期间抑制
  - [x] 地牢模式世界冻结（campaign 计时/血量 30 帧不变）、确认后照常卸下
  - [x] node --test 183/183 全绿；SCAN CLEAN；SMOKE OK；build OK；装备羁绊/房间/掉落/Boss 零改动
- 已知限制：移出关闭需指针先武装（进入过面板），指针若从未进入面板则需按钮/Esc/Enter 关闭（避免打开瞬间因几何位置被误关，属必要取舍）；装备替换面板（replacePanel）与卸下确认（confirmTarget）打开期间右键被抑制，避免双模态叠加；面板为固定 560×380 居中布局，极长效果文本在面板内换行；D 键与 WASD 右移共用（既有局限：按 D 会右移并弹出面板）；确认删除后槽位选中态（skillSelectedIndex）重置，需重新选中。

## 21. 战斗特效增强：技能等级分级表现（2026-12-25 追加）

### 第 1 阶段：FX 配置表 + 分级特效 + hit-stop/震屏 + 降级（新增 fx 系统 + 接线 + 回归测试）
- 范围：所有攻击必须有可见特效（近战挥砍弧光、远程弹道拖尾、命中火花/溅血粒子、暴击额外闪光与数字放大），特效参数全部走配置表 FX_CONFIG，不写死在逻辑里。技能等级越高特效越强：1 级基础、2 级粒子/范围/拖尾明显提升、3 级独立大招级表现（更大范围光效、屏幕轻微震动、拖尾叠加、命中额外爆发粒子与短暂停帧 hit-stop、中文大招飘字如「龙息爆发」「连锁闪电·满级」）。3 级特效与普通攻击显著区分（尺寸更大、颜色更亮、持续更久）。特效系统独立于战斗数值：FX_CONFIG.enabled 关闭后游戏逻辑完全不受影响；性能不足按配置降级（quality low：粒子减半、关闭震屏），自动降级监测（fps EMA < 30 → low），不崩溃。Boss 与精英怪（affix）受击特效增强一档（tiers.boss）。特效文案进 zh-CN 表。伤害公式（calcDamage/computeAttack/computeIncoming）、装备羁绊、房间、掉落逻辑零改动。
- 文件：`src/config.js`（FX_CONFIG：enabled/quality/autoDegrade/degradeFps/particleScale/shakeEnabled/shakeTime/hitStopMax/hitStopCooldown/ultimateCooldown/crit/tiers 1|2|3|boss——每档含 particles/muzzle/sparkRadius/life/glow/sizeScale/floaterScale/shake/hitStop/burst/trail/trailLen/trailWidth/slashWidth/slashLife/slashColor/pulseLife）、`src/systems/fx.js`（新增：fxEnabled/fxQuality/fxShakeEnabled/fxTier/fxLevelOf/fxParticleCount/spawnHitSparks/spawnMuzzleFx/spawnCritFlash/spawnBurstFx/applyShake/applyHitStop/floaterSize/ultimateFloaterSpec/playUltimateFloater/noteFrame 自动降级）、`src/entities/particles.js`（spawnBurst：速度/寿命/半径opts化）、`src/entities/projectile.js`（drawProjectiles 按档拖尾：2 级单段、3 级双段叠加+光晕）、`src/systems/combat.js`（damageEnemy 增 fxLevel/skillId 参数：火花/溅血/暴击闪光/爆发/震屏/hit-stop/放大数字/大招飘字；killEnemy 增强爆散；updateWeapons 武器按级：弹道标记+枪口粒子、弧线分级弧光、光环分级脉冲环；updateProjectiles 传递 fxLevel/skillId；hurtPlayer 补 shakeMag；drawEffects 分级弧光+3 级双圈+脉冲环渲染）、`src/dungeon/scene.js`（damageEnemyRecord/applyHit 同套 fx 接线，Boss 受击走 tiers.boss；updateWeapons/updateProjectiles/maybeChain/killRecord 接线；hitStop 冻结分支；render 震屏幅度；renderProjectiles 复用 drawProjectiles；renderEffects 分级渲染）、`src/game.js`（hitStop/fxHitStopCd/shakeMag/fxUltCd 字段；updatePlaying/updateDungeon 冻结分支（skillUnequip 或 hitStop 期间世界暂停、UI 正常）；noteFrame 每帧调用；drawWorld 震屏幅度）、`src/ui/hud.js`（shakeOffset 增幅度参数）、`src/systems/skills.js`（武器 def 增 level 字段供 fxLevelOf 读取）、`src/data/zh-CN.js`（fx.level3「{name}·满级」+ fx.ultimate.knife/whip/aura/chain/slow 大招名）、新增 `tests/fx.test.mjs`。
- 规则：
  - 分级：fxTier(level, enhanced)——enhanced（Boss/精英）一律 tiers.boss；否则按武器 def.level 取 1/2/3 档；基础武器无 level → 1 档。每档粒子数/范围/寿命/拖尾/弧光/脉冲全在 FX_CONFIG.tiers。
  - 3 级大招表现：命中触发 spawnBurstFx 额外爆发粒子 + applyShake（4px/0.15s）+ applyHitStop（0.05s，全局 0.45s 冷却防连击卡顿）+ playUltimateFloater（每技能 2s 冷却，zh-CN 大招名或「{name}·满级」回退）。
  - 命中特效：spawnHitSparks（档位光色火花 + 敌人色溅血）；暴击追加 spawnCritFlash + 数字放大（crit.floaterScale 1.45 × 档位 floaterScale）；死亡爆散按增强档计数。
  - 关闭/降级：fxEnabled() false 时所有 spawn/flags 直通 no-op、飘字尺寸回退基础值、逻辑数值不变；quality low 时粒子 ×0.5、震屏关闭（hit-stop 保留，代价低）；noteFrame fps EMA < degradeFps 自动降为 low。
  - hit-stop 冻结：game.hitStop > 0 期间 updatePlaying/updateDungeon 走冻结分支（世界/计时暂停、飘字/粒子/特效/UI 输入照常），scene.update 同步冻结分支；stub game 无字段时宽松跳过。
  - 弹道拖尾：drawProjectiles 按档画拖尾（2 级 1 段、3 级 2 段叠加 + 光晕圈），fx 关闭时回退纯色圆点。
- 验收清单：
  - [x] FX_CONFIG 配置表驱动全部特效参数（tiers 1/2/3/boss 单调递增断言：粒子/范围/寿命/拖尾/弧光）
  - [x] 模拟 1/2/3 级命中→粒子数递增（8 < 18 < 52）；3 级触发 hit-stop（≤0.07s）与震屏标志（shake/shakeMag > 0）
  - [x] 暴击→额外闪光粒子 + 数字放大（29 > 15）+ 金色
  - [x] 3 级大招飘字按冷却播放（首次/冷却内抑制/冷却后重播），zh-CN 表解析（龙息爆发/连锁闪电·满级/回退「{name}·满级」）
  - [x] Boss 与精英受击走 tiers.boss（1 级技能命中 Boss 也触发震屏+hit-stop）
  - [x] FX 关闭→伤害数值精确不变、零粒子、零震屏、零 hit-stop、飘字回退基础尺寸；quality low→粒子减半、震屏关闭、hit-stop 保留
  - [x] 自动降级：fps EMA < 30 → quality low；hit-stop 冻结世界一帧后恢复（Game 集成）
  - [x] node --test 193/193 全绿；SCAN CLEAN；SMOKE OK；build OK；伤害公式/装备羁绊/房间/掉落零改动
- 已知限制：hit-stop 与震屏为全局 game 字段，多来源（3 级技能/Boss/精英）竞争同一 shake 计时器（后触发者覆盖幅度，属可接受的表现层取舍）；大招飘字冷却基于 game.elapsed（暂停/面板期间计时冻结→冷却同步冻结）；自动降级为单向（降后不自动回升，需刷新或改配置）；fps EMA 初值 60，模块级状态跨局保持（测试文件内已复位）；拖尾为速度反向直线段（非历史轨迹采样），高速转向时拖尾方向瞬时切换；1 级弹道无拖尾（trail 0），以枪口粒子+命中火花保证可见性；幸存者模式无精英 affix 字段（精英增强仅地牢生效，Boss 增强两模式通用）。

## 22. 装备套装羁绊华丽特效（2026-12-25 追加）

### 第 1 阶段：羁绊激活/升档/失效特效 + 常驻表现 + 面板联动（FX 接线 + 回归测试）
- 范围：羁绊激活或升档播放明显高于普通拾取的表现——角色身上系列主题光环/符文环、屏幕边缘泛起稀有度颜色、粒子环绕、短暂金色闪屏、较大中文公告（如「龙之心 · 三相共鸣 已激活」）；四档稀有度（普通/稀有/史诗/传说）在光环大小、粒子密度、震屏、音效上逐档增强，传说激活允许全屏短时特效；羁绊生效期间常驻表现（脚下光环、环绕粒子、武器附魔光、装备栏图标高亮）与临时特效区分；卸下失效播放「熄灭」反向特效（灰色收缩环+散逸粒子）与提示「龙之心 效果已失效」；拾取/丢弃/替换面板确认替换后羁绊变化立即播放特效（事件同步驱动，不等下一帧/下次受击）；特效参数全走配置表 BOND_FX，可按性能降级（复用 FX quality：粒子减半、震屏关闭），FX 关闭时逻辑不受影响；公告/失效提示/共鸣名/系列名全进 zh-CN 表。伤害公式、房间、掉落逻辑零改动。
- 文件：`src/config.js`（BOND_FX：tiers common/rare/epic/legendary——auraRadius/color/particles/orbit/ringLife/shake/flash/edge/edgeTime/announceSize/sfx/fullScreen 逐档递增，break 熄灭参数、announceLife/flashTime/fullTime/auraPulse）、`src/data/zh-CN.js`（bond.announce「{set} · {res} 已激活」、bond.announcePlain 回退、series.{id}.resonance1/2 共鸣名：炼金共鸣/星轨二重奏/星轨三重奏/三相共鸣/四影归一）、`src/systems/audio.js`（bond/bondEpic/bondLegend/bondBreak 合成音效，逐档增强）、`src/dungeon/scene.js`（bondFx 状态；onEquipmentEvent 分派 playBondActivate/playBondBreak：公告飘字+粒子爆发+符文环 effect+burst 覆盖+震屏+金色闪屏+边缘泛光+传说全屏+sfx；updateBondFx 计时衰减；drawBondAura 常驻脚下光环/环绕粒子/武器附魔光；drawBondScreenFx 边缘/闪屏/全屏；renderEffects 增 bondRing 扩散双环与 bondBreakRing 收缩环；render 接线）、`src/ui/equipment-ui.js`（drawEquipmentBar 羁绊激活系列图标高亮边框，fxEnabled 门控）、新增 `tests/bond-fx.test.mjs`。
- 规则：
  - 激活/升档：manager bondActivate 事件（payload 保持 {seriesId, threshold, held} 不变，档位/共鸣名由场景经 SERIES 配置派生，不破坏既有 deepEqual 测试）→ 公告飘字（有共鸣名用「系列 · 共鸣 已激活」，否则回退「{set} {held}/{need} 已激活」）+ 档位粒子爆发 + bondRing 符文环 + burst 状态覆盖（升档特效覆盖旧特效）+ applyShake（档位幅度）+ 金色闪屏（档位强度）+ 边缘泛光（稀有度色）+ 传说全屏 + 档位音效。
  - 常驻：drawBondAura 每帧读 manager.bondState()，激活系列绘制脚下脉冲光环（档位半径/颜色）+ 环绕粒子（档位密度）+ 武器附魔光（朝向尖端）；装备栏图标对激活系列成员画档位色高亮边框；与临时特效（burst/ring/闪屏/公告）明确区分。
  - 失效：bondDeactivate → 「熄灭」反向特效（灰色收缩环 bondBreakRing + 散逸粒子 + 下滑音效）+ 提示「{set} 效果已失效」；部分阈值仍激活时常驻光环保留。
  - 联动即时性：特效全部在 manager 事件回调内同步触发（pickupFromField/drop/swapEquipment→syncFromSlots/refreshBonds→emit→onEquipmentEvent），替换面板确认替换当帧即播放，不等下一帧或受击。
  - 降级/关闭：粒子数经 fxParticleCount（quality low ×0.5）、震屏经 fxShakeEnabled（low 关闭）、公告飘字保留（信息性）；FX_CONFIG.enabled=false 时粒子/环/闪屏/震屏/音效全灭、羁绊数值与事件照常。
- 验收清单：
  - [x] 拾取 2 件炼金→激活公告「炼金工坊 · 炼金共鸣 已激活」（档位字号）+ burst/ring/粒子/闪屏 + 震屏 0（普通档）
  - [x] 拾取第 3 件星界→升档公告「星轨三重奏」、burst 对象覆盖旧 burst（timer 重置）、2/3 档同时激活
  - [x] 卸下第 3 件→失效提示「星界回响 效果已失效」+ bondBreakRing 熄灭环 + 散逸粒子，常驻 2 档光环保留
  - [x] 传说 4 件→全屏特效（bondFx.full>0）+ 震屏 + 「四影归一」公告
  - [x] 替换面板确认替换→当帧羁绊特效立即刷新（新 bondRing、新公告、burst 覆盖），不等下一帧
  - [x] 四档 auraRadius/particles/shake/sfx 单调增强、传说独占 fullScreen；quality low 粒子减半
  - [x] FX 关闭→羁绊数值照常生效（减伤 2/攻击 3）、公告保留、零粒子/零环/零闪屏/零震屏
  - [x] node --test 200/200 全绿；SCAN CLEAN；SMOKE OK；build OK；伤害公式/房间/掉落零改动
- 已知限制：共鸣名为每系列每阈值静态配置（新增阈值需同步加 resonance 键，缺失时回退 announcePlain）；常驻光环为程序化椭圆+粒子（非 sprite/符文纹理）；多系列同时激活时光环叠加绘制（半径/颜色不同可区分）；图标高亮为静态边框（无脉冲动画）；bondFx 计时器在主更新路径衰减，确认/替换面板冻结期间暂停（面板关闭后恢复）；幸存者模式无装备故无羁绊特效（装备系统仅地牢）；音效为 WebAudio 合成（静音开关沿用全局 M 键）。

## 23. 装备效果注册与装备栏上限修复（2026-12-25 追加）

### 第 1 阶段：效果接口排查 + 扩容效果 + 上限/UI/满栏同步 + 调试日志（Bug 修复 + 回归测试）
- 范围：修复「部分装备拾取后不触发效果」，重点「扩容背包类装备拾取后装备栏不增加」。逐项排查装备效果接口（onEquip/onUnequip/onAttack/onHit 真实被调用；onStatChange 不存在于当前接口——审计结论，扩容同步经 capBonus 实时读取实现）；禁止只显示图标与描述而不注册效果。新增 slotBonus 效果类型（幸运符 +1 格，1 件 +1 格）：拾取立即增加上限、卸下恢复；上限变化同步刷新装备栏 UI（槽位数动态）、替换面板（当前装备列表动态）与满栏判定（cap+bonus），杜绝「上限变了 UI 没变」「满栏时拾取仍被拒」。所有效果在拾取/丢弃/替换/羁绊变动四条路径正确挂载/卸载（幂等、无重复叠加、无残留）。Boss 掉落自动拾取路径（collectEquipment 绕过 manager）经场景 onBossDefeated → syncFromSlots 补注册效果与羁绊。每次装备变动输出可开关中文调试日志（EQUIP_LOG）：「已装备：XXX，效果已生效」「已卸下：XXX，效果已移除」。房间、掉落、技能卡逻辑零改动。
- 根因：(a) campaign._onBossDefeated 经 takeBossEquipment → collectEquipment 把 Boss 掉落直接 slots.add——绕过 manager：不激活物品效果、不重算羁绊、不含扩容加成 →「拾取后不触发效果」；(b) 装备栏 UI（equipBarRects）与替换面板（replacePanelLayout）写死 DROP_CONFIG.equipmentSlotCap=6，不含任何加成 → 扩容后「上限变了 UI 没变」、第 7 件不可见/不可点；(c) collectEquipment/isFull/add 默认 bonus=0 → 有加成时满栏判定仍按基础上限拒收（「满栏时拾取仍被拒」）；(d) 装备效果类型中不存在扩容类（扩容仅靠技能卡 pack 的 equipSlotBonus，且 pickupFromField 只读技能加成）。
- 文件：`src/config.js`（EQUIP_LOG{enabled:false}）、`src/dungeon/equipment-effects.js`（slotBonus handler：onEquip/onUnequip 调整 equipState.slotBonus，防御 undefined）、`src/data/equipment.js`（luckyCharm 增 slotBonus 1——示例扩容装备，12 件表不变）、`src/dungeon/equipment-slots.js`（EquipmentSlots 增 bonus 字段；isFull/add 默认 bonus=this.bonus → collectEquipment 路径自动含加成）、`src/dungeon/equipment-manager.js`（equipState 增 slotBonus 初始化+归一；capBonus()=equipState.slotBonus+player.equipSlotBonus；syncSlotBonus() 写 slots.bonus；activateEffect/deactivateEffect/syncFromSlots/drop 末尾同步；pickupFromField 改读 capBonus()；equip/drop/swapEquipment 经 logChange 输出调试日志）、`src/ui/equipment-ui.js`（equipBarRects(bonus)/replacePanelLayout(bonus) 动态槽数；drawEquipmentBar/drawReplacePanel/routeReplacePanel 传 manager.capBonus()）、`src/dungeon/scene.js`（updateUi/renderEquipmentUi 用 capBonus 矩形；onSkillEvent 同步 syncSlotBonus（pack 升级即刷新上限）；onBossDefeated 增 manager.syncFromSlots() 补注册 Boss 自动拾取）、`src/data/zh-CN.js`（equipment.effect.slotBonus「装备栏 +{v} 格」、luckyCharm desc 更新、equipLog.equipped/unequipped）、`tests/equipment.test.mjs`（equipState deepEqual 增 slotBonus:0）、`tests/bond-fx.test.mjs`（替换面板测试两段式填充适配 +1 格上限）、新增 `tests/equip-cap.test.mjs`。
- 规则：
  - 效果接口审计：onEquip/onUnequip（activateEffect/deactivateEffect）、onAttack（computeAttack）、onHit（computeIncoming）均真实调用；onStatChange 不存在（未引入死钩子）；每件装备的每条效果都在 EFFECT_HANDLERS 注册（表校验测试保证）。
  - 扩容：slotBonus 1 件 +1 格；上限=基础 6+装备 slotBonus+技能 equipSlotBonus；拾取/卸下即时生效并同步 slots.bonus（满栏判定）、装备栏槽位数、替换面板列表、悬停命中。
  - 四路径挂载/卸载：拾取（pickupFromField→equip→activateEffect）、丢弃（drop→deactivateEffect）、替换（swapEquipment→syncFromSlots 全量重算，幂等无叠加）、羁绊变动（refreshBonds 仅重算 bond:* 效果，不与 item 效果互相污染）；Boss 自动拾取经 onBossDefeated→syncFromSlots 补注册。
  - 调试日志：EQUIP_LOG.enabled 开启时 equip/drop/swap 输出 console 中文日志（t 表文案）；默认关闭；测试验证开关两侧行为。
  - collectEquipment（Boss 掉落/遗留路径）经 slots.bonus 自动含加成，满栏判定不再误拒。
- 验收清单：
  - [x] 拾取幸运符→capBonus +1、equipState.slotBonus 1、装备栏矩形 7、drawEquipmentBar 背景槽 7、第 7 件拾取成功（不误拒）
  - [x] 卸下→capBonus 0、UI 恢复 6 槽
  - [x] 重复同步不叠加：syncFromSlots×2 后 slotBonus 仍 1；第二件 +1 得 2；卸一件得 1
  - [x] 替换触发卸载/挂载各一次：swap 0→slotBonus 0，swap 回→1，槽内恰 1 件
  - [x] 全部 12 件示例装备逐一拾取→equipState 六字段与表效果逐项吻合、item 效果注册在 activeEffects
  - [x] 调试日志开关：开启→「已装备：铁剑，效果已生效」/「已卸下：…」；关闭→零输出
  - [x] 满栏判定用 cap+bonus：7 件（含幸运符）后第 8 件才拒收并保留掉落；技能加成（equipSlotBonus=2）与装备加成合并为 3 → 9 槽
  - [x] Boss 自动拾取路径：collectEquipment 后 syncFromSlots 补注册（slotBonus 0→1）
  - [x] node --test 208/208 全绿；SCAN CLEAN；SMOKE OK；build OK；房间/掉落/技能卡逻辑零改动
- 已知限制：onStatChange 钩子不存在于当前接口（审计结论；扩容同步经 capBonus 实时读取+每帧 UI 渲染实现，未引入无调用方的死钩子）；调试日志覆盖 manager 驱动的变动（拾取/丢弃/替换），Boss 自动拾取经 syncFromSlots 静默补注册（不逐件输出日志）；floors.takeEquipment/campaign.takeEquipment 为遗留路径（运行时无调用方），经 slots.bonus 现已含加成但仍绕过 manager 效果注册——运行时主路径为 manager.pickupFromField 与 onBossDefeated 补注册；幸运符为唯一扩容示例装备（12 件表与系列归属未动，新增装备会破坏表长度/系列校验测试）；替换面板行布局在极端加成（pack L3+幸运符=10 件）下 5 行仍在面板高度内。

## 24. 怪物系统扩展：强度递增、种类分化、远程攻击（2026-12-25 追加）

### 第 1 阶段：层数/分支怪物池 + 真实远程攻击 + 精英词缀（怪物生成重构 + 回归测试）
- 范围：怪物强度随层数单调递增（血量/伤害/移速/经验按层配置，第 1~5 层+Boss 层+第二轮起更高，数值集中平衡配置表）；种类随层解锁（1 层仅普通近战、2 层+冲锋、3 层+远程与精英、4~5 层最全），每层按可用池随机；分支决定怪物池与词缀权重（骷髅回廊=近战/冲锋、炼金密室=远程/投射、宝物墓道=精英词缀概率最高）；远程怪必须真实远程攻击（定时发射投射物、弹道拖尾、命中玩家造成伤害，冷却/弹速/伤害走配置）；精英词缀（迅捷/坚壁/凶猛/护盾/分裂/燃烧）随层数与分支出现、效果真实生效、中文名称显示；Boss 层伤害随轮次递增。只改怪物生成/怪物池/分支映射/远程攻击相关文件，装备、技能卡与房间门逻辑零改动。
- 根因（旧实现缺陷）：地牢敌人仅有 kind="melee"/"ranged" 行为标签且远程怪无任何攻击手段（与近战同样追身，纯站远处）；全部敌人共用同一基础属性（无种类分化）；伤害/经验不随层数增长；词缀仅 3 种且无名称显示、护盾/分裂/燃烧未实现；分支 composition 用 melee/ranged 粗粒度键。
- 文件：`src/config.js`（DUNGEON_ENEMY_TYPES 四种类型表：crawler/charger/spitter/brute——基础属性+behavior+charge/ranged 参数全配置化；FLOOR_ENEMY_CONFIG：unlockFloor{1,2,3,4}+eliteUnlockFloor=3+floors 1~5/boss 的 hpMul/dmgMul/speedMul/xpMul 单调表；ELITE_AFFIXES 扩至 6 种含 nameKey+damageReduce/split*/burn* 参数；BRANCH_CONFIG 模板改类型池 composition+词缀权重；ROUND_CONFIG.dmgMulPerRound+roundDifficulty.dmgMul）、`src/dungeon/floors.js`（rollEnemyKind 按层解锁池过滤+分支权重、无分支均匀池；spawnWaveEnemies 按类型基础属性×层倍率×轮次倍率×分支 statMul×词缀倍率，词缀受 eliteUnlockFloor 门控；分裂词缀死亡生成子体+waves.addExtra 记账；宝石经验值=gemValue×类型 xp×层 xpMul）、`src/dungeon/waves.js`（addExtra：子体计入 remaining，cleared 回 fighting 防带怪通关）、`src/dungeon/scene.js`（updateEnemies 行为分派：charge 冲锋爆发/ranged 保持距离+定时发射投射物（弹速/伤害/冷却/射程全配置）/接触伤害+燃烧词缀施加 DoT；updateEnemyShots 弹道命中玩家经 damagePlayer；updateBurn DoT 经 setPlayerHp 结算；renderEnemyShots 复用 drawProjectiles（fxLevel 2 拖尾）；renderEnemies 词缀中文名标签+类型色；damageEnemyRecord 护盾减伤+最终值飘字；onBossEnter Boss 伤害×轮次 dmgMul；hitStop 冻结分支改为仅冻结世界模拟、分支/门/回合确认路由照常）、`src/data/zh-CN.js`（enemy.crawler/charger/spitter/brute 中文名+affix 六词缀中文名；分支描述更新）、`tests/floor-enemies.test.mjs`（新增）、`tests/dungeon-floors.test.mjs`+`tests/dungeon-branches.test.mjs`+`tests/campaign.test.mjs`（适配新表/新字段）。
- 规则：
  - 强度：每层 hpMul/dmgMul/speedMul/xpMul 单调递增（1.0→2.2/1.0→1.7/1.0→1.24/1.0→2.15，boss 档最高）；轮次 dmgMulPerRound 0.15 叠加；宝石经验随类型 xp×层 xpMul 增长。
  - 解锁池：unlockFloor crawler 1/charger 2/spitter 3/brute 4；rollEnemyKind 先按层过滤再按分支 composition 加权（权重全零回退均匀池）；第 1 层恒为 crawler；词缀门控 eliteUnlockFloor=3。
  - 分支池：骷髅回廊{crawler 0.55, charger 0.45}+swift/fierce 0.15；炼金密室{spitter 0.7, crawler 0.3}+swift/burn 0.25；宝物墓道{crawler 0.35, charger 0.25, brute 0.4}+tank/shield/split 0.4（最高）+装备偏向 0.3。
  - 远程攻击：spitter 保持距离（>220 接近、<121 远离、之间驻停），冷却 2.2s 发射投射物（弹速 250、伤害 6、射程 560），弹道带拖尾（fxLevel 2），命中玩家经 damagePlayer（无敌帧/减伤/荆棘反馈照常），荆棘可回弹至源怪。
  - 词缀效果：swift/speedMul、tank/hpMul、fierce/dmgMul、shield/受伤×0.65、split/死亡分裂 2 子体（40% 血、1.2 速、无词缀防链裂）+waves 记账、burn/接触后 3s 燃烧 DoT 4/s（经 setPlayerHp 结算可致死）；词缀中文名渲染于怪头顶。
  - hit-stop 冻结分支仅冻结世界模拟（敌人/弹道/武器/DoT），分支选择/门确认/回合确认与 UI 路由照常（修复精英词缀击杀触发 hitStop 后确认路由被冻结的停滞）。
- 验收清单：
  - [x] 第 1 层池仅 crawler（普通近战）；后期分支 composition 在第 1 层也只出 crawler；词缀门控 >1
  - [x] 第 3 层炼金密室刷 spitter（远程行为），定时发射投射物（弹速/伤害=配置值、fxLevel≥2 拖尾）并命中玩家扣血
  - [x] 三分支怪物池集合互异：骷髅⊆{crawler,charger}、炼金∋spitter、宝物∋brute；宝物词缀概率最高
  - [x] 强度单调：floors 表四列逐层严格递增（boss 最高）；轮次 dmgMul/hpMul 递增；200 样本平均复合强度逐层递增
  - [x] 护盾减伤实算（10→6.5）；分裂死亡生成 2 子体（40% 血、无词缀）且楼层不清关；燃烧接触后 DoT 持续扣血
  - [x] 词缀中文名渲染（迅捷/坚壁/凶猛/护盾/分裂/燃烧）+敌人类型色/中文名进 zh-CN 表
  - [x] Boss 伤害×轮次 dmgMul；精英击杀触发 hitStop 后分支/门确认路由不停滞
  - [x] node --test 215/215 全绿；SCAN CLEAN；SMOKE OK；build OK；装备/技能卡/房间门逻辑零改动
- 已知限制：Boss 轮次仍只刷 Boss 本体（无小怪增援——waves/boss 架构使然，floors.boss 档倍率已配置备用）；Boss 移速不随轮次增长（仅 hp/dmg）；投射物无墙体碰撞（寿命内直线飞行）；燃烧 DoT 仅由接触施加（投射物不附带词缀效果）；分裂子体同样掉落（ loot 略增，属词缀收益设计）；hitStop 冻结窗口（≤0.07s）内 flushFrame 仍可能丢失该窗口内按下的确认键（0.45s 冷却下极罕见）；词缀中文名标签在怪群密集时可能重叠；幸存者模式 ENEMY_TYPES 未动（两套怪物表独立）。

## 25. 敌方攻击特效：前摇预警与命中反馈（2026-12-25 追加）

### 第 1 阶段：攻击前摇预警 + 命中反馈增强 + 精英/Boss 分化（FX 接线 + 回归测试）
- 范围：确保每一次敌人攻击玩家都被清晰看到。近战挥砍弧光/蓄力闪光前摇、远程发射枪口闪光与弹道拖尾；纯色块敌人以前摇期形状（弧/环）+颜色（闪光）+缩放（体量脉冲）表示预警。玩家受击沿用既有「血量下降+飘字+闪烁」，命中另加火花粒子+屏幕轻微震动（配置化、可降级），连续受击有无敌帧闪烁不卡死。精英与 Boss 攻击明显区别于普通怪：更大预警区（×1.4/×1.8）、更亮颜色、精英专属环形投射物（更大+fxLevel 3 叠加拖尾+光晕）、命中额外爆发粒子。特效参数（前摇时长/拖尾/粒子数/震动强度）全走 ENEMY_FX 配置表，可按性能降级；关闭特效不影响伤害判定（前摇时序属玩法常量，FX 仅控制视觉）。敌方预警/命中文案进 zh-CN 表。伤害公式、装备、房间、掉落逻辑零改动。
- 根因（旧实现缺陷）：敌人攻击零预警——近战接触即扣血、远程发射无枪口闪光、冲锋无蓄力闪光；玩家受击只有飘字/震屏/红晕，无命中火花；精英/Boss 攻击与普通怪无视觉差异。
- 文件：`src/config.js`（ENEMY_FX：windup melee 0.35/charge 0.3/ranged 0.25/boss 0.5 + reachBonus 16/strikeGrace 8/whiffCd 0.45；telegraph 四色+arcWidth；hit sparks/color/eliteBurst/bossBurst/shake{time 0.16, mag 5}；ranged muzzleTime/muzzleSparks；elite telegraphMul 1.4/projectileMul 1.35/projectileColor；boss telegraphMul 1.8）、`src/data/zh-CN.js`（enemy.windup「蓄力」）、`src/dungeon/scene.js`（updateEnemies 前摇状态机：近战挥砍弧光前摇→命中/落空，冲锋蓄力闪光→冲刺，远程蓄力环→枪口闪光+投射物；finishEnemyWindup/fireEnemyShot（精英环形投射物 fxLevel 3）；updateBoss 前摇+站立蓄力；damagePlayer 命中火花+精英/Boss 爆发+配置化震屏（fxShakeEnabled 门控）；renderEnemies 前摇弧/环+体量脉冲+闪光+精英「蓄力」标签；renderBoss 大幅弧光+「蓄力」；renderEffects 枪口闪光环；updateBurn 粒子 FX 门控）、`src/entities/enemy.js`（幸存者 Enemy：windup/facing 字段、前摇期停步、draw 前摇弧光+闪光+Boss 放大）、`src/systems/combat.js`（updateEnemies 前摇流程：进入范围起前摇→到期命中/落空；hurtPlayer 命中火花+Boss 爆发+配置化震屏门控）、`src/entities/projectile.js`（shape "ring" 精英投射物：环形描边+内核）、`tests/enemy-attack-fx.test.mjs`（新增）、`tests/hp-feedback.test.mjs`+`tests/floor-enemies.test.mjs`（前摇时序适配）。
- 规则：
  - 前摇时序为玩法常量（FX 开关不影响）：近战进入触及范围+就绪→前摇 0.35s（停步+弧光渐涨+体量脉冲）→到期若在触及+8px 内且无敌帧外则命中，否则落空（0.45s 冷却）；远程就绪→蓄力环 0.25s→枪口闪光+投射物；冲锋→蓄力闪光 0.3s→冲刺；Boss→0.5s 大幅弧光+「蓄力」标签。
  - 命中反馈：damagePlayer/hurtPlayer 加火花粒子（ENEMY_FX.hit.sparks，quality 降级减半）+精英/Boss 额外爆发（eliteBurst/bossBurst）+震屏（ENEMY_FX.hit.shake，fxShakeEnabled 门控降级关闭）；既有飘字/闪烁/红晕/无敌帧不变，连续受击经无敌帧 0.6s 节流不卡死。
  - 精英/Boss 分化：预警区 ×1.4/×1.8、颜色 eliteColor/bossColor 更亮、精英远程投射物 ring 外形+半径 ×1.35+fxLevel 3（双段拖尾+光晕）、命中额外爆发粒子；Boss 命中 bossBurst 22 粒。
  - 降级/关闭：粒子经 fxParticleCount（low ×0.5）、震屏经 fxShakeEnabled（low 关闭）、前摇视觉经 fxEnabled 门控；FX_CONFIG.enabled=false 时伤害判定/前摇时序/命中扣血完全不变（测试断言 hp 92 精确一致、零粒子、零震屏）。
- 验收清单：
  - [x] 近战：前摇标志（windup>0, kind melee）→30 帧内命中扣血 8、火花粒子、震屏标志；前摇期不扣血
  - [x] 远程：蓄力前摇标志→枪口闪光 effect→投射物（弹速/伤害=配置值、fxLevel≥2 拖尾）→命中扣血+震屏+火花
  - [x] 精英远程：ring 外形、半径 ×1.35、fxLevel 3、精英色；命中精英爆发粒子
  - [x] Boss：前摇标志（kind boss）→命中扣血 12+爆发粒子+震屏；前摇期站立蓄力
  - [x] 幸存者近战：前摇标志→25 帧内命中扣血 8+火花+震屏
  - [x] FX 关闭：前摇时序保留、扣血精确（92）、零粒子、零震屏——伤害流程不受影响
  - [x] 配置表驱动：前摇/倍率/粒子/震屏参数均在 ENEMY_FX；quality low 粒子减半
  - [x] node --test 222/222 全绿；SCAN CLEAN；SMOKE OK；build OK；伤害公式/装备/房间/掉落零改动
- 已知限制：前摇使近战/Boss 攻击可躲（命中判定在到期瞬间按 strikeGrace 8px 宽容结算），属玩法变化（需求要求预警，预警必然伴随可反应窗口）；落空后 0.45s 冷却再蓄力，贴脸持续卡位可被反复白嫖（设计取舍）；幸存者模式无远程/精英怪（ENEMY_TYPES 仅近战+Boss），前摇仅近战/Boss 档；投射物仍无墙体碰撞；精英「专属外形」以环形描边+尺寸+颜色区分（非独立 sprite）；前摇视觉在 FX 关闭时不渲染但时序保留（关闭特效的玩家看不到预警——符合「关闭不影响判定」语义）；震屏归一化沿用 HIT_FEEDBACK.shakeTime（ENEMY_FX 震屏 0.16s 略短于归一基准 0.18s，衰减曲线轻微差异，视觉无感）。

## 26. 清层宝箱三选一 + 统一丢弃/放弃消失规则（2026-12-25 追加）

### 第 1 阶段：地牢宝箱三选一 + 消失规则统一（宝箱系统 + 拾取/放弃面板 + 回归测试）
- 范围：每层小怪清空、门自动开启后房间中央生成宝箱（中文「地牢宝箱」+「按E开启」提示，可触摸点击）；开箱后周围生成 3 个可视化装备选项（图标+中文名+稀有度颜色+悬停完整详情），选中 1 个其余 2 个立即消失，选择走既有装备拾取事件与羁绊重算。生成规则：稀有度沿用当前层权重、至少 1 件不低于稀有、第 5 层（Boss 层）必出 1 件史诗以上、不占地面掉落上限（独立 chestField）。统一消失规则：右键丢弃→直接消失不落地；地面装备接触→「拾取/放弃」面板，放弃→销毁不落地；宝箱未选→销毁；仅未交互的自然掉落留地面。放弃/丢弃不给经验；提示「已丢弃装备：XXX」「已放弃拾取」进 zh-CN。宝箱生成/三选一/消失全走 CHEST_CONFIG 与统一装备事件，不绕过上限与羁绊重算。房间门、技能卡、Boss 轮次逻辑零改动。
- 根因（旧实现缺陷）：地面装备接触即直接拾取（无拾取/放弃选择）；替换面板「放弃」仅关面板、掉落物留地面 cd=5 可反复触发；无宝箱系统；丢弃文案为「已卸下装备」。
- 文件：`src/config.js`（CHEST_CONFIG：optionCount 3/minRank 1/bossFloor 5/bossMinRank 2/reach/选项卡尺寸间距）、`src/dungeon/chest.js`（新增 rollChestEquipment：层权重不重复挑选+保底替换最低稀有度件）、`src/data/zh-CN.js`（chest.name「地牢宝箱」/prompt「按E开启」、equipment.pickupTitle/pickupYes/pickupNo、unequipped→「已丢弃装备：{name}」、confirmDrop→「确定丢弃该装备？」）、`src/ui/equipment-ui.js`（drawPickupConfirm/routePickupConfirm（Esc 取消、Enter/是→拾取、否→放弃销毁、框外取消）、chestOptionLayout、routeReplacePanel/routeReplaceConfirm 的 Esc 改为 cancel（关面板留掉落，放弃按钮才销毁））、`src/dungeon/scene.js`（chest/chestOptions/chestField/chestFloor/chestCenter/pickupConfirm 状态；syncChest 首帧初始化+换层重置；updateChest 生成/开启（近距消费确认键防与门/分支路由争抢）；openChest 三选项入 chestField+金色爆发；updateChestOptions 悬停/点击/数字键选择；selectChestOption 销毁未选两件+满栏走替换面板+否则 pickupFromField；updateDrops 装备接触改拾取/放弃面板（满栏仍走贪婪回收/替换面板）；tryFullPickup 抽取；updatePickupConfirm 放弃→collect 销毁；abandonReplace 改为销毁待拾取掉落；executeReplace 旧装备落地面 field（chestField 来源时不积压）；update() 增 pickupConfirm 冻结分支；renderChest 宝箱+选项卡+悬停详情；onBossEnter 清宝箱）、`tests/chest.test.mjs`（新增 9 条）、drop-pickup/dungeon-scene/equip-replace 测试适配。
- 规则：
  - 宝箱：清层后房间中央生成；近距 E 或点击开启；开启→chestField（独立 DropField，不占地面 maxDropsOnMap）生成 3 件不重复装备；选项卡=图标+名称+稀有度色边框+悬停 buildTooltipData 完整详情；数字键 1-3 或点击选择。
  - 生成：rarityWeightsForFloor 层权重；保底——无稀有以上时替换最低稀有度件为稀有+；第 5 层保底史诗+；选择走 pickupFromField（上限/事件/羁绊重算全不绕过），满栏时转替换面板（chestField 为来源，旧装备落地面）。
  - 消失统一：丢弃（manager.drop）不落地；地面放弃（pickupConfirm 否/替换面板放弃按钮）collect 销毁；宝箱未选两件 collect 销毁；Esc/框外=取消（掉落留地面 cd=5）；仅未交互自然掉落留地面。
  - 提示：丢弃「已丢弃装备：XXX」、放弃「已放弃拾取」、拾取「已获得装备：XXX」均 zh-CN 表；放弃/丢弃无经验。
  - 输入路由：确认键按「近距才消费」原则（宝箱/门各自仅在近距时消费 confirm），bossDoor 分支宝箱先于门路由，防相互吞键。
- 验收清单：
  - [x] 清层后房间中央存在宝箱（坐标=房间中心），「地牢宝箱」「按E开启」文案可解析
  - [x] 开箱生成 3 个不重复选项，地面掉落数不变（不占上限），chestField 3 件
  - [x] 选 1 后其余 2 销毁（chestField 0）、装备入栏、拾取飘字
  - [x] 换层后宝箱/选项/chestField 重置
  - [x] 右键丢弃→装备出栏、地面无新增掉落、「已丢弃装备」飘字
  - [x] 地面装备放弃→掉落销毁（field.find null）、无入栏、「已放弃拾取」飘字
  - [x] 第 5 层宝箱选项含史诗+（200 次生成单测+场景集成）；1-4 层含稀有+（400 次单测）
  - [x] 替换面板放弃→销毁（旧行为留地面已改）；Esc 取消留地面
  - [x] node --test 231/231 全绿；SCAN CLEAN；SMOKE OK；build OK；房间门/技能卡/Boss 轮次零改动
- 已知限制：「Boss 层宝箱」解释为第 5 层（Boss 门所在层）——Boss 轮次竞技场不刷宝箱（不动 Boss 轮次逻辑）；替换面板「放弃」语义由「留地面 cd 重触发」改为「销毁」（需求 4 统一规则，equip-replace 测试已更新）；宝箱选项悬停详情复用装备栏 tooltip（360×300）；选中时若满栏，未选两件已销毁、所选进入替换面板（放弃替换则三件全失）；宝箱开启消费确认键采用近距门控，与分支/门路由共存（同帧多消费者按近距优先）；chestField 不随存档持久（换层/开箱即清）。

## 27. 地图障碍物系统：三类障碍 + 主题驱动 + 连通性 + 伪2.5D渲染（2026-12-25 追加）

### 第 1 阶段：障碍物生成/碰撞/渲染层次（纯 Canvas，无外部图片）
- 范围：房间内生成三类障碍物——阻挡型（大石头/枯木/石柱/水塘/断柱/石棺：不可通行、圆-矩形碰撞、阻挡子弹与近战挥砍）、半阻挡型（矮灌木/骨堆：减速通过 0.55、不挡子弹）、可破坏型（木箱/玻璃罐/实验台/金堆：受击数次破碎，概率掉落经验/装备走既有 rollEnemyDrop 判定）。障碍物由房间主题配置驱动（OBSTACLE_CONFIG.themes 五主题各自权重表与数量区间：草地/骷髅回廊/炼金密室/宝物墓道/Boss 房少量石柱）；主题跟随所选分支（effects.templateId）+ Boss 竞技场固定 boss 主题。生成约束：不覆盖门口（含接近区）、宝箱点/玩家出生点（房间中心）、怪物出生点（波次规划点双向避让）；生成后连通性校验（网格 BFS：关键点可达 + 孤立死区 ≤ maxIsolatedCells），失败重取点（genAttempts 次，兜底无障碍）。渲染层次（伪2.5D）：地面→地面贴花（确定性草簇/碎石 hash 撒点）→掉落物→矮障碍（半阻挡，实体下方）→角色与怪物→高障碍（阻挡/可破坏，实体上方）→特效/粒子/飘字；每个障碍物底部椭圆阴影+顶部高光。圆-矩形碰撞：玩家 isWalkable 阻挡+半阻挡减速+卡住推出；怪物追击 pushOutCircleRect 推挤（确定性沿边滑动不抖动）+半阻挡减速。弹道（玩家+敌方）被阻挡型拦截（可破坏型受玩家弹损伤血）；近战弧光/光环线段-矩形判定遮挡（障碍后的敌人不命中）+挥砍/脉冲可 damageObstacle。可破坏物破碎：中文飘字「{name} 已破碎」+粒子+rollEnemyDrop 掉落（宝石值随层 xpMul）。所有障碍物中文名进 zh-CN 表。怪物强度、装备羁绊、技能卡、掉落概率逻辑零改动。
- 文件：`src/config.js`（OBSTACLE_CONFIG：cell/avoidRadius/maxIsolatedCells/genAttempts/semiSlow + themes 五主题 weights/count + types 12 种 kind/w/h/height/color/hi/hp）、`src/dungeon/obstacles.js`（新增：mulberry32、obstacleRect/circleRectHit/segmentRectHit/pointBlockedByObstacle/obstacleAt/slowFactorAt/pushOutCircleRect/rollObstacleType/doorApproachRect/checkConnectivity（网格 BFS+关键点+孤立阈值）/generateObstacles（主题权重取点+门口/关键点/互斥约束+连通校验+重试兜底））、`src/dungeon/room.js`（room 增 theme/obstacles 字段；isWalkable 增阻挡/可破坏障碍圆-矩形判定，半阻挡通行）、`src/dungeon/branches.js`（effects 增 templateId 驱动房间主题）、`src/dungeon/floors.js`（enterFloor：room.theme=所选分支 templateId 或 grassland；waves.start 后以独立种子生成障碍，避让中心/门关键点/波1出生点）、`src/dungeon/waves.js`（_planPoints 避障重试）、`src/dungeon/scene.js`（Boss 竞技场 boss 主题障碍；renderRoom 地面贴花；renderObstacles 低/高两层+drawObstacle 12 种造型（阴影+高光+破损裂纹）；render 层次接线；updatePlayer 半阻挡减速+卡住推出；updateEnemies 半阻挡减速+pushOut 推挤；updateProjectiles/updateEnemyShots 弹道拦截（obstacleRoom：Boss 状态用竞技场）；updateWeapons 弧光/光环线段遮挡+可破坏挥砍伤害；damageObstacle（扣血→破碎飘字/粒子→rollEnemyDrop 掉落）；segmentBlocked/obstacleRoom 助手）、`src/data/zh-CN.js`（obstacle 12 名+broken）、`tests/obstacles.test.mjs`（新增 7 条）、enemy-attack-fx/floor-enemies 测试清障保确定性。
- 规则：
  - 三类：blocking（通行阻挡+挡弹+挡近战 LOS）、semi（减速 0.55+不挡弹）、destructible（阻挡+受击 hp-- → 0 破碎掉落）。
  - 主题：grassland（rock/deadTree/pond/shrub/crate）、skeletonCorridor（bonePile/brokenPillar/deadTree/crate）、alchemyChamber（glassJar/experimentTable/shrub/crate）、treasureVault（sarcophagus/goldPile/rock/shrub）、boss（stonePillar 2-4）；主题=所选分支 templateId（floor 1 grassland）；Boss 竞技场固定 boss。
  - 约束：门口接近区矩形+关键点（中心/门/出生点）半径 26 避让；障碍互斥间距 8；连通性 BFS 校验失败重试 6 次兜底空障碍。
  - 碰撞：玩家圆-矩形（isWalkable 分轴滑动）；怪物 pushOut 确定性推挤（沿边滑动无抖动）；弹道圆-矩形拦截；近战线段-矩形遮挡。
  - 渲染：地→贴花→掉落→矮障碍→实体→高障碍→特效；阴影椭圆+顶部高光；破损裂纹。
  - 掉落：rollEnemyDrop（既有判定，概率不变）+ resolveDropPoint（避障落点）+ 宝石值 gemValue×层 xpMul。
- 验收清单：
  - [x] 五主题关键点（门/中心/出生点）全部不被覆盖（逐主题断言）
  - [x] 连通性校验通过（关键点可达+孤立死区≤阈值）+关键点 isWalkable
  - [x] 阻挡型拦截子弹（敌人无伤）+阻挡行走（rock 中心不可走、旁侧可走）
  - [x] 可破坏物 hp 归零销毁+「木箱 已破碎」飘字+掉落判定触发（宝石入 field）
  - [x] 半阻挡减速（slowFactor<1）+不挡行走+阻挡型 pushOut 推出
  - [x] 主题表类型合法+12 种中文名可解析+broken 文案可解析
  - [x] 楼层 grassland 主题生成≥count[0] 个障碍、Boss 竞技场≤count[1]、波次出生点可走
  - [x] node --test 238/238 全绿；SCAN CLEAN；SMOKE OK；build OK；怪物强度/装备羁绊/技能卡/掉落概率零改动
- 已知限制：连通性网格 24px 粗校验，小于格的细缝死区不拦截（maxIsolatedCells 30 容忍装饰性小 pockets）；Boss 状态渲染仍用 floorRun 房间背景（既有行为，障碍判定经 obstacleRoom 切到竞技场）；Boss 本体无 pushOut（可视觉重叠石柱，不影响伤害判定）；怪物绕障为 pushOut 滑动（非 A* 寻路，复杂障碍群可能绕行保守）；可破坏物仅受玩家弹道/近战伤害（敌方弹道只拦截不损伤）；贴花为确定性 hash 撒点（非手绘素材）；主题切换依赖分支选择（未选分支的楼层为 grassland）；障碍物不随楼层存档持久（每层重新生成）。
## 28. 主题怪物阵容 + 玩家角色全面重绘（2026-12-25 追加）
### 第 1 阶段：主题怪 roster / 真实远程攻击 / 多部件 Canvas 角色美术（纯 Canvas，无外部图片）
- 范围：五个主题各自拥有专属怪物阵容（草地 bug 啃叶甲虫+butterfly 鳞粉蝶；骷髅回廊 skeleton 骷髅兵+archer 骷髅弓手；炼金密室 slime 腐蚀史莱姆+alchemist 炼金术士；宝藏墓道 gargoyle 石像鬼+curseMage 诅咒法师），每主题至少一近战/冲锋+一远程；远程怪真实发射投射物（弹速/伤害/冷却/射程/形状全配置：powder 鳞粉/arrow 箭/potion 毒瓶/homing 追踪球），炼金术士毒瓶命中或到期生成毒液池（半径 42/dps 3/持续 4s，站内持续掉血经 setPlayerHp 结算），诅咒法师弹按 turn 3.2 转向追踪玩家；解锁规则由 unlockFloor 按类型改为 unlockBehavior 按行为（melee 1/charge 1/ranged 3），分支 composition 改为 close/ranged 两类权重；Boss 进场围绕 Boss 生成 BOSS_MINION_COUNT=4 只主题怪（取自上一层主题池、第 5 层属性×轮次倍率、无词缀），Boss 分支同步跑 updateEnemies/updateEnemyShots/updatePools，小怪可被玩家武器/弹道击杀（killRecord 兼容 floorRun 为 null 的 Boss 状态：本地标记死亡并从 bossMinions 移除）；玩家角色由单一圆+朝向线重绘为多部件小人（头/躯干/双臂/双腿/武器+脚底椭圆阴影），行走摆腿（walkPhase 按 PLAYER_ART.walkSpeed 累加）、攻击挥砍动画（attackAnim=0.28s，武器高光+弧光斩击轨迹）、朝向翻转（cos(facing)<0 镜像）、受击闪烁保留；怪物渲染改 drawMonster 八种多部件造型（甲虫六足+触须爬行摆动、蝶扇翅悬停+鳞粉光点、骷髅 skull+肋骨、弓手 Skeleton+弓、史莱姆挤压形变+ belly 高光、炼金术士长袍+毒瓶、石像鬼翼扇+角+红眼、诅咒法师兜帽+法珠浮动），全部保留脚底阴影与蓄力预警圈/词缀标签；弹道渲染按 shape 区分（arrow 杆+箭头、potion 瓶身+瓶口、homing 核+脉动环、powder 四粒鳞粉）；武器开火（projectile/boomerang/arc，地牢与幸存者两模式）触发 attackAnim。
- 根因（旧实现缺陷）：怪物只有颜色+半径的圆，五主题无差异；远程怪只有「spitter」一种且无弹形/毒池/追踪；玩家是单圆+线，无行走/攻击/朝向表现；unlockFloor 按类型解锁与主题阵容不匹配。
- 文件：`src/config.js`（THEME_MONSTERS 四主题八怪：nameKey/behavior/hp/speed/dmg/radius/xp/sway/hover/charge/ranged/art + monsterDef 跨主题查找；PLAYER_ART 多部件参数；BOSS_MINION_COUNT；FLOOR_ENEMY_CONFIG.unlockBehavior 替换 unlockFloor；BRANCH_CONFIG composition 改 close/ranged；ELITE_AFFIXES.split.splitType 改 bug）、`src/dungeon/floors.js`（rollEnemyKind 按房间主题池+行为解锁+composition 权重；spawnWaveEnemies/gemValueForFloor 走 monsterDef）、`src/dungeon/scene.js`（bossMinions/lastTheme/enemyPools 状态；spawnBossMinions；onBossEnter/onRoundStart/syncChest 清理弹道毒池并记录主题；updateEnemies 行为分派扩展至 Boss 小怪（obstacleRoom 障碍判定）；fireEnemyShot 弹形/homing/poison；updateEnemyShots 追踪转向+毒池生成；spawnPoisonPool/updatePools/renderPools；updateWeapons 触发 attackAnim；drawMonster 八造型；renderEnemies 兼容 bossMinions；updateProjectiles Boss 状态打小怪；killRecord 兼容 Boss 状态）、`src/entities/player.js`（walkPhase/moving/attackAnim 字段+update 衰减；draw 多部件重绘保留受击闪烁）、`src/entities/projectile.js`（drawProjectiles 按 shape 渲染 arrow/potion/homing/powder）、`src/systems/combat.js`（幸存者模式开火触发 attackAnim）、`src/data/zh-CN.js`（八怪中文名）、`tests/theme-monsters.test.mjs`（新增 6 条）、`tests/floor-enemies/dungeon-floors/dungeon-branches/enemy-attack-fx/campaign/dungeon-scene` 测试适配新表。
- 规则：
  - 主题池：房间主题=所选分支 templateId（未选=grassland）；rollEnemyKind 先按 unlockBehavior 过滤再按 composition（close=melee/charge，ranged=ranged）加权，无分支时均匀池。
  - 远程：windup 0.25s 预警圈→发射；keepDistance 内悬停（hover 不移动）或保持距离；弹到期/命中玩家生成毒池（仅 alchemist）；homing 每帧向玩家转向。
  - 毒池：椭圆渲染+脉动环，站内 dps 结算，寿命到期移除；换层/Boss 进场清空。
  - Boss 小怪：4 只环形分布（半径 150），主题怪池随机，第 5 层属性×roundDifficulty；受玩家弹道/武器伤害，死亡本地移除（不计 campaign.kills）。
  - 玩家美术：阴影→腿（摆动）→躯干（高光）→臂→头（高光）→武器（攻击时高光+斩击弧）；invuln 闪烁逻辑不变。
- 验收清单：
  - [x] 四主题各≥2 怪、至少一 close 一 ranged、kind 跨主题唯一、monsterDef 可查
  - [x] floor 2 掷不出 ranged；unlockBehavior.ranged 层起可掷出
  - [x] 炼金术士弹带 poison，毒池扣血且到期清空
  - [x] 诅咒法师弹 homing>0 且速度向玩家转向
  - [x] Boss 进场生成 4 只主题小怪（环形 100<d<200、affix null），可击杀移除
  - [x] 玩家 idle/移动/攻击/反向/受击五状态渲染不抛错
  - [x] node --test 244/244 全绿；SCAN CLEAN；SMOKE OK；build OK；房间门/技能卡/装备羁绊/掉落概率零改动
- 已知限制：小怪死亡不计入 campaign.kills 与宝石掉落（Boss 状态 floorRun 为 null，走本地移除）；毒池不随存档持久（换层即清）；homing 弹无寿命内上限修正（life=range/speed+0.5 自然到期）；drawMonster 为程序化造型（非 sprite 素材），动画频率由 art.anim 配置；幸存者模式仍用旧 ENEMY_TYPES（crawler/runner/brute/boss），仅共享玩家新美术与 attackAnim；Boss 小怪不受障碍 LOS 遮挡判定以外的复杂寻路（pushOut 滑动同既有限制）。
## 29. 开局选人界面 + 三角色系统（2026-12-25 追加）
### 第 1 阶段：选人流程 / 角色配置表 / 专属技能槽 / 角色右键技能 / 召唤物（纯逻辑与表现分离）
- 范围：游戏启动先进入中文选人界面（三卡片：蓝系法师/红系战士/绿系精灵，展示名称、定位、初始武器、技能说明、一句背景与血/暴/移速），选定写入存档（cs.character），重开不再询问；主菜单提供「更换角色」入口，二次确认「确定更换角色？将清空当前局内进度」后清空局内并回到选人。三角色共享属性框架（血量/攻击/暴击/移速/防具栏/技能槽），差异全部走 CHARACTERS 配置表；第 1 槽固定为角色专属自动平A（法师=法球 projectile、战士=手刀 arc 无投射物、精灵=弓箭 summonBow 由召唤物执行），不可卸下（unequip(0) locked）、不可拾取/覆盖（gainSkill exclusive locked、drawOptions 排除 exclusive）、随角色升级自动 1→3 级且真实生效（伤害/频率/范围随等级），悬停显示 Lv.N/3 与下一级预览、满级显示已达最高等级。右键技能统一走角色技能事件：右键第 1 槽或空处触发当前角色技能（冷却提示飘字），右键仅 2~6 槽走卸下流程。法师「连锁闪电」：半径 280 内必定连锁至多 3 目标、伤害吃暴击率、初始伤害高于法球平A、跳跃弧光特效+命中爆发；战士「血战」：持续 6s 内造成伤害按 25% 转化回血、红色回血飘字+HUD 中文倒计时；精灵「双生召唤」：补第二只召唤物、持续 8s 全召唤物锁血+增伤 1.5 倍、结束后虚弱 5s（攻速/伤害下降）并中文提示恢复；召唤物血量=精灵本体、归零进入休整自动回血、回满自动重返战斗（中文状态提示）。特效按角色区分：连锁弧光+命中爆发、吸血红数字、召唤物弓箭拖尾（fxLevel 2）与倒地/复活表现、专属 3 级触发 3 级大招特效（fxLevelOf=3 → ultimate floater）。暂停面板（地牢与幸存者）同步显示当前角色、专属技能等级、已装配技能。
- 根因（旧实现缺陷）：无选人流程；初始平A为全局 BASIC_WEAPON 不区分角色；技能槽无「固定第 1 槽专属技能」概念；无召唤物与角色右键技能；暴击仅靠 stacks 无角色基值。
- 文件：`src/config.js`（CHARACTERS/CHARACTER_ORDER/CHARACTER_SKILL_CONFIG：chainLightning/bloodBattle/twinSummon/summon 参数、STORAGE_CHARACTER_KEY）、`src/data/skills.js`（mageOrb/warriorSlash/elfBow 专属技能三级参数）、`src/core/storage.js`（loadCharacter/saveCharacter）、`src/entities/player.js`（characterId/charSkillCd/bloodBattle/summonLock；recompute 走角色基值+critChance/armorSlots/skillSlots）、`src/systems/skills.js`（setCharacter/exclusiveId/exclusiveLevel/levelUpExclusive；slots[0] 固定、unequip(0) locked、gainSkill exclusive locked、drawOptions 排除 exclusive、applyAll 角色化武器种子与 summonBow 跳过）、`src/entities/summon.js`（Summon 类：跟随/弓箭平A/接触受伤/倒地回血/虚弱/锁血 + drawSummon）、`src/systems/character.js`（makeSummon/applyLifesteal/updateCharacterTimers/exclusiveDamage/triggerCharacterSkill/summonContext）、`src/systems/combat.js`（calcDamage 角色暴击基值、damageEnemy 吸血钩子、drawEffects chainArc）、`src/dungeon/equipment-effects.js`（computeAttack 角色暴击基值）、`src/dungeon/scene.js`（summons/combatTargets/updateCharacterSystems/updateSummons/renderSummons；onRoundStart 精灵初始召唤；damageEnemyRecord/applyHit 吸血钩子；floors/boss 分支角色系统更新；renderEffects chainArc）、`src/game.js`（charSelect 状态与路由、更换角色确认、characterContext/triggerCharSkill/updateSummons、handleSkillInput 右键分流、升级专属技能钩子、drawWorld 召唤物渲染）、`src/ui/charSelect.js`（新增：卡片/路由/更换确认框）、`src/ui/overlays.js`（uiRects.switchChar、drawMenu 角色行+更换按钮+确认框、drawPause 角色行）、`src/ui/dungeon-ui.js`（drawPausePanel 角色段）、`src/ui/hud.js`（血战倒计时）、`src/systems/fx.js`（drawChainArc）、`src/data/zh-CN.js`（char/charSelect/summon/专属技能/状态/倒计时文案；旧触发技能 chain 改名「感应闪电」避免与法师技能重名）、`tests/characters.test.mjs`（新增 7 条）、`tests/dungeon-scene.test.mjs` 适配存档角色。
- 规则：
  - 选人：无存档→charSelect；点击/1~3 选定→saveCharacter→menu；更换角色→二次确认→清局内→charSelect。
  - 专属槽：slots[0] 固定专属技能；unequip/gainSkill/pickup 均拒绝；升级走 levelUpExclusive（addXp 升级钩子，地牢与幸存者均挂）。
  - 右键：槽 1 或空处→角色技能（冷却/无目标中文飘字）；槽 2~6→卸下确认。
  - 角色技能：连锁闪电≤3 目标吃暴击；血战 25% 吸血+倒计时；双生召唤锁血增伤→结束虚弱→恢复提示；召唤物倒地回满复活提示。
  - 特效：chainArc 跳跃弧光、吸血红飘字、召唤物箭拖尾与倒地/复活、专属 3 级 ultimate 特效。
- 验收清单：
  - [x] 选人后角色固定且存档生效；重开不再询问（2 条测试）
  - [x] 三角色属性差异正确（血量/暴击/移速走配置表）
  - [x] 连锁闪电至多 3 目标且吃暴击、伤害高于法球平A、冷却生效
  - [x] 血战期间回血数值正确（40 伤害回 10）、关闭后不回血
  - [x] 召唤物归零倒地→自动回满→重返战斗；锁血期间不掉血；结束虚弱→恢复提示
  - [x] 第 1 槽不可卸下/不可拾取覆盖；drawOptions 不含专属技能
  - [x] 专属技能 1→3 级真实生效（武器参数与 fxLevel 变化）
  - [x] node --test 254/254 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：召唤物仅精灵拥有且每轮一只（双生召唤补至两只）；召唤物接触受伤为简化判定（半径接触+0.6s 冷却）；锁血为「不受伤害」而非「血量固定值」；连锁闪电不吃装备羁绊钩子以外的加成（走 computeAttack 含羁绊钩子，幸存者模式走 calcDamage 不含羁绊钩子——两模式伤害管线既有差异）；更换角色清空局内进度但不保留存档最佳成绩；旧触发技能「chain」中文名改为「感应闪电」以避免与法师专属技能重名（仅文案，逻辑不变）。
## 30. 清层宝箱一次性开启修复（2026-12-25 追加）
### 第 1 阶段：宝箱实体一次性状态 + 三选一面板一次性 + 异常迁移清理
- 范围：修复「清层宝箱可无限开启」：宝箱实体增加 opened 一次性标记；开启瞬间置标记、同帧销毁实体并写 chestOpenedFloor 层守卫（该层不再 respawn）；三选一面板一次性——选中/Esc 关闭/玩家离开区域（超出 reach+80）即关闭且未选两件直接 collect 消失（不落地）；换层/Boss 进场/回合重开统一 clearChestFlow 清理残影与残留选项；启动与回合开始执行 migrateChestState：发现「已开启但未销毁」的宝箱实体即清理并中文提示「已清理异常宝箱」；世界内遇到残留 opened 实体时销毁并提示「该宝箱已开启」且不再重生。新增 chest.alreadyOpened / chest.cleaned 文案。
- 根因：旧实现 openChest 仅置 chest=null，而 fr.state 仍为 cleared，updateChest 的 spawn 分支（`if (fr.state === "cleared") spawnChest`）每帧重新生成宝箱；面板也无关闭/离开路径与一次性守卫。
- 文件：`src/dungeon/scene.js`（chest.opened 标记+chestOpenedFloor 层守卫+openChest 前置守卫+opened 实体销毁提示；updateChestOptions 增加 Esc 关闭与离开区域关闭；closeChestOptions/clearChestFlow/migrateChestState；onRoundStart/onBossEnter/syncChest 清理接线）、`src/data/zh-CN.js`（chest.alreadyOpened/chest.cleaned）、`tests/chest-once.test.mjs`（新增 6 条：连续触碰 10 次仅一次三选一且实体销毁；离开区域关闭不落地；Esc 关闭不落地；跨层无残留；旧存档异常宝箱迁移清理不产装备；残留 opened 实体销毁提示不重生）。
- 规则：开启上限 1 次/层；面板关闭（选中/取消/离开）后未选装备消失；死亡/换层/Boss/重开均清理；迁移仅移除实体与选项、不产装备。
- 验收清单：
  - [x] 同一箱子连续触碰 10 次 → 仅生成一次三选一、chest 实体销毁、chestOpenedFloor 守卫生效
  - [x] 离开区域/Esc → 面板关闭、未选两件消失、地面无新增掉落
  - [x] 开箱后跨层 → 无残留选项与选项场
  - [x] 旧异常宝箱 → migrateChestState 清理 + 「已清理异常宝箱」提示、不产装备
  - [x] node --test 260/260 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：宝箱状态不跨会话持久（存档仅最佳成绩与角色），迁移为会话内防御性守卫；离开区域阈值 reach+80 为固定值；面板打开期间 Esc 仅关面板不暂停（模态语义）。
## 31. 波次分段 + 巨型怪 + 房间放大（2026-12-25 追加）
### 第 1 阶段：波次段配置 / 末波巨型怪（特殊技能）/ 房间尺寸格化
- 范围：波次数走分段配置表 WAVE_SEGMENTS（1~5 层 3 波、6~10 层 5 波、11~15 层 5 波）+ wavesForFloor；每层末波在常规刷怪外保底 3 只巨型怪（GIANT_CONFIG：体型 2~2.5 倍、段倍率 hp/dmg/speed、中文前缀「巨型」+专属名如巨型虫王/巨型骷髅兵）；巨型怪带特殊技能（配置驱动）：chargeSmash 冲锋撞击带击退、slamJump 跃地重砸范围冲击波、summonMinions 召唤小怪、shieldBody 护盾霸体（受伤×0.2+护盾环）、poisonGround 毒沼地域（复用毒池）；技能有前摇预警环+中文飘字；巨型怪伤害显著高于同层普通怪；掉落走既有曲线但装备权重×3、掉率+0.15；巨型怪 UI 区别：橙血条+名称标签+护盾/技能预警环，精英词缀可叠加；房间尺寸格化 ROOM_CONFIG（cell 60，普通 34×20=2040×1200、Boss 44×28=2640×1680），相机钳制与行走边界随房间自动正确；FLOOR_ENEMY_CONFIG.floors 扩展 6~15 层倍率。
- 根因（旧实现缺陷）：波次数为单一 FLOOR_CONFIG.wavesPerFloor 不分级；末波无保底精英/巨型刷新；房间尺寸为硬编码 1600×1200/1400×1000 与格数无对应；巨型怪概念缺失。
- 文件：`src/config.js`（ROOM_CONFIG/ENEMY_RADIUS/WAVE_SEGMENTS/wavesForFloor/GIANT_CONFIG/giantSegmentForFloor；floors 表扩 6~15）、`src/dungeon/waves.js`（planPoints 公共化）、`src/dungeon/floors.js`（房间格化尺寸、waveCount=wavesForFloor、spawnGiants 末波保底+addExtra、巨型掉落权重/掉率加成）、`src/dungeon/drops.js`（rollDropType/rollEnemyDrop 装备权重乘数参数）、`src/dungeon/scene.js`（Boss 房格化；巨型技能状态机 swindup/skillCd/shield 于 updateEnemies；applyGiantSkill 五技能；damageEnemyRecord 护盾减伤；renderEnemies 巨型血条/名称/护盾环/技能预警环；renderEffects shockwave）、`src/data/zh-CN.js`（giant.* 文案）、`tests/giant-waves.test.mjs`（新增 6 条）、既有测试适配（波次末波计数、掉落/宝石/击杀总数含巨型）。
- 规则：波次推进保持「上一波清完再刷下一波」，末波清完（含巨型）才开门；玩家停留不自动进层；巨型怪技能冷却独立于普攻；词缀与巨型叠加生效。
- 验收清单：
  - [x] 波次段配置：1~5→3、6~10→5、11~15→5（wavesForFloor + FloorRun 实测）
  - [x] 每层末波恰 3 只巨型怪、带特殊技能、体型 2~2.5 倍
  - [x] 巨型怪伤害高于同层普通怪；装备掉落权重×3（确定性 rng 验证）
  - [x] 房间 2040×1200 / Boss 2640×1680；clampCamera 与 isWalkable 边界正确
  - [x] 巨型 UI（血条/名称/预警）与词缀叠加渲染不抛错
  - [x] node --test 266/266 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：当前一轮仍 5 层（totalFloors=5），6~15 层段为配置预留（wavesForFloor/倍率表已就绪）；巨型技能前摇期间仍可被行为普攻打断字段独立（swindup 与 windup 分离）；召唤小怪计入当前波 remaining（addExtra）；护盾为减伤 80% 而非免伤；房间格化后旧存档房间尺寸不适用（无房间持久化）。
## 32. 三龙 Boss 系统（两阶段 + 全屏技能预警）（2026-12-25 追加）
### 第 1 阶段：三条龙配置表 / 两阶段状态机 / 全屏攻击预警体系 / Boss 战公告
- 范围：三次 Boss 对局分别对应赤焰飞龙（ember，火雨落点预警+燃烧地面）、霜雷飞龙（frost，冰环收缩逼位+落雷追踪）、黯影飞龙（shadow，暗影爆发+分身幻影），走 DRAGON_CONFIG/DRAGON_ORDER/dragonForRound 配置表；每条龙两条命：第一命归零进入眩晕倒地（不可选中、不受伤害、不响应控制，倒地特效+公告「XX 已倒下，正在积蓄力量…」），眩晕持续后苏醒（公告「XX 已苏醒」）进入第二条命（伤害+30%~50%、攻速/冷却缩短、预警时间略短，走 phase2 配置）；第二命归零才判定击败进入既有通关流程（3 次击败后通关结算）；全屏攻击均有地面预警（落点圈/收缩环/追踪标记/爆发圈）先于伤害判定，预警时长可配置且受 phase2 telegraphMul 影响；玩家血量归零走既有失败结算；Boss 战无分支门（既有）、Boss 必掉史诗+装备（既有规则沿用）；龙攻击特效可区分（火/冰雷/暗影配色），命中特效沿用既有体系。
- 根因（旧实现缺陷）：Boss 为单一紫色圆+单条命，无龙种差异、无两阶段、无全屏技能预警体系；公告/技能文案缺失。
- 文件：`src/config.js`（DRAGON_ORDER/DRAGON_CONFIG：名称键/机制标识/配色/眩晕时长/phase2 倍率/技能参数；dragonForRound）、`src/dungeon/campaign.js`（BOSS_STUN/BOSS_WAKE 事件；boss 对象加 phase/state/stunTime/dragonId/倍率/phase2Hp；hitBoss 两阶段分流+眩晕期免伤；tickStun 苏醒恢复属性）、`src/dungeon/scene.js`（onBossStun/onBossWake 公告+特效；bossEntity 龙字段；updateBoss 眩晕门控+技能冷却+phase2 倍率同步；startDragonAttack/updateBossAttacks/resolveDragonAttack/spawnPhantoms；applyHit/弹道/武器目标/战斗目标眩晕免伤门控；renderBoss 龙配色/倒地形态/名称/phase2 光环；renderBossAttacks 预警渲染；幻影 ttl 衰减）、`src/data/zh-CN.js`（dragon.*、boss.down/wake/gathering）、`tests/dragon-boss.test.mjs`（新增 6 条）、既有测试适配两阶段（campaign/dungeon-scene）。
- 规则：眩晕期 campaign.hitBoss 与 scene 各伤害入口均免伤且不可选中；苏醒后 hp=phase2Hp、倍率生效；火雨落点标记+燃烧池复用毒池机制；冰环收缩外圈判定；落雷追踪玩家；暗影爆发以起手玩家位置为心；幻影为限时小怪；预警对象带 alive 生命周期字段（compact 清理）。
- 验收清单：
  - [x] 三龙机制标识互异（fireRain/iceRingLightning/shadowBurstPhantom）且对应第 1/2/3 次对局
  - [x] 第一命归零→眩晕：不可选中、弹道/武器/applyHit 均免伤
  - [x] 苏醒→可攻击、hp=phase2Hp、伤害/冷却/预警倍率提升
  - [x] 第二命归零才击败；3 次击败才通关结算
  - [x] 火雨预警先于伤害判定（预警期血量不变，结算后扣血+燃烧池）
  - [x] Boss 必掉史诗+装备（事件载荷校验）
  - [x] node --test 272/272 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：眩晕倒计时由 scene.updateBoss 驱动（暂停/结算态不流逝）；幻影与既有 Boss 随从共用 bossMinions 列表；冰环安全区判定以 arena 中心为心；phase2 属性倍率在苏醒事件一次性作用于 bossEntity.dmg，其余倍率每帧同步自 campaign.boss；预警渲染为程序化图形（非素材）。
## 33. Boss 入场全屏演出与公告（2026-12-25 追加）
### 第 1 阶段：入场演出状态机 / 逐条中文公告 / 世界冻结 / 扩图表现适配
- 范围：进入 Boss 层瞬间触发全屏演出：屏幕变暗（BOSS_INTRO_CONFIG.dimAlpha）、龙影掠过（sweepSpeed 配置的剪影横越）、三条中文公告逐条显示（每龙各自 introLines 配置入中文表，如「赤焰飞龙 已苏醒」「你已进入 赤焰飞龙 的领地」「小心，不要被它发现」），每条停留 perLine=1.8s（可配置 1.5~2.5 区间）；点击或按任意键加速当前条（不可一次跳过整段）；公告期间世界冻结（玩家/怪物/投射物/毒池/计时 elapsed 全停，仅公告 UI 与反馈粒子响应）；结束后 Boss 激活行动。三次对局均播放；死亡重开再进 Boss 层重播。表现适配扩图：Boss 房 44×28 格下玩家与 Boss 出生点分置两端（西/东），火雨落点改为全 arena 随机覆盖、冰环起始半径按 arena 对角线缩放；公告绘制于 HUD 之上不被遮挡；粒子/震屏受 fxEnabled 降级而公告与预警判定不省略、关闭特效不影响伤害。
- 根因（旧实现缺陷）：Boss 进场无演出与公告，世界立即激活；出生点居中无对峙感；火雨落点以玩家为中心小范围、冰环半径硬编码与扩图不匹配。
- 文件：`src/config.js`（BOSS_INTRO_CONFIG：perLine/dimAlpha/sweepSpeed/fontSize/y）、`src/data/zh-CN.js`（dragon.*.introLines 数组、boss.introHint；t() 支持数组值）、`src/dungeon/scene.js`（bossIntro 状态机 updateIntro/drawBossIntro/introActive；update() 顶部冻结门控；onBossEnter 出生点分置两端+建公告；fireRain 落点全 arena、iceRing startRadius 按 arena 对角线）、`src/game.js`（elapsed 与 handleSkillInput 在演出期冻结；render 在 HUD 后叠绘演出）、`tests/boss-intro.test.mjs`（新增 5 条）、`tests/dungeon-scene.test.mjs` 适配演出冻结。
- 规则：演出期 scene.update 仅跑公告/反馈层；加速输入只推进当前条；演出结束才跑世界与 Boss AI；公告颜色取龙配色（与稀有度色彩体系同源的 accent 色）。
- 验收清单：
  - [x] 进 Boss 层世界冻结（玩家/怪物/投射物/血量不变）且公告按序 3 条、结束后 Boss 激活移动
  - [x] 点击/按键加速仅推进当前条，不能整段跳过
  - [x] 出生点分置两端（间距 > arena 半宽）
  - [x] 重开后重进 Boss 层完整重播
  - [x] 三龙公告与配色互异、无裸中文
  - [x] node --test 277/277 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：项目无小地图组件，区域指示由 arena 墙体/门几何随 ROOM_CONFIG 自动等比（无独立小地图可缩放）；加速为「推进当前条」而非全局倍速；演出期间暂停键被公告消费（不可暂停）；龙影为程序化剪影椭圆（非素材）。
## 34. 技能栏三区块化 + 三角色建模差异化（2026-12-25 追加）
### 第 1 阶段：天赋/普通/主动三独立区 / 角色多部件建模 / 旧结构清理
- 范围：技能栏重构为三块完全独立区域——天赋（角色初始平A，独立字段 talentId，面板最上方，不占 1~6 槽、不可卸下/丢弃/拾取装配）、普通技能槽 6 个（slots 数组，升级三选一与技能卡，同名最高 3 级，悬停右键卸下弹长确认框：暂停世界、确认/取消按钮、Enter 确认 Esc 取消、不自动消失）、主动技能位（activeId 独立字段，右键释放，冷却中文倒计时，冷却中右键提示「技能冷却中」，不可卸下/替换/占槽）。天赋即角色平A并替换通用射击：法师法球（紫色弹体+拖尾）、战士手刀（近战弧光、零投射物）、精灵弓箭（召唤物箭矢拖尾+命中插箭 stuckArrow 特效）；天赋随角色升级自动 1→3 级真实生效，满级提示。清理旧「平A占第1槽」与「平A不显示」两套逻辑；旧结构若平A占普通槽启动迁移到天赋栏保留等级。UI：HUD 栏＝天赋chip+1~6槽+主动chip（含冷却条）；技能面板自上而下 天赋→普通1~6→主动(右键)→技能库，每块中文标题；悬停显示名称/等级/效果/下一级预览；暂停面板同步角色、天赋等级、6槽状态、主动冷却、已解锁库。三角色建模差异化（非换色）：法师蓝紫长袍+尖帽+法杖+待机摆动+攻击前推；战士红棕重甲+护肩+宽厚身形+长刀+攻击前倾；精灵绿轻装+披风+纤细+弓+耳尖+拉弓箭；三者均有脚底椭圆阴影与武器高光（伪2.5D）；部件集合/配色/动画时长走 CHARACTERS.model 配置表；召唤物为缩小版精灵弓手（不复用玩家模型）。
- 根因（旧实现缺陷）：平A与槽1绑定造成「占槽/不显示」两套并存逻辑；技能栏仅 6 槽无天赋/主动区；角色仅单圆换色无建模差异。
- 文件：`src/config.js`（CHARACTERS.model：parts/palette/anim）、`src/systems/skills.js`（talentId/activeId/slots 三独立字段、migrateLegacy、applyAll 天赋武器、gainSkill/unequip/drawOptions 清理）、`src/ui/skill-ui.js`（三区块 HUD 栏与面板、天赋/主动 chip、冷却条、面板右键主动释放）、`src/game.js`（hover -2/-3 区块、右键分流、面板 active 动作、冷却提示文案）、`src/entities/player.js`（三角色多部件绘制+animTime）、`src/entities/summon.js`（缩小精灵弓手）、`src/dungeon/scene.js` + `src/systems/combat.js`（stuckArrow 特效与渲染）、`src/ui/dungeon-ui.js` + `src/ui/overlays.js`（暂停面板同步三区块信息）、`src/data/zh-CN.js`（天赋/主动/就绪/冷却/槽标题文案）、`tests/skill-zones.test.mjs`（新增 8 条）、`tests/characters.test.mjs` 适配。
- 规则：天赋/普通/主动数据结构完全分离（talentId / slots[6] / activeId）；右键仅普通槽卸下、其余位置释放主动；冷却中右键拒绝并提示；迁移仅当槽0为平A类技能且保留等级。
- 验收清单：
  - [x] 天赋不占 1~6 槽且不可卸下/拾取（含 drawOptions 排除）
  - [x] 6 槽满时新技能进库不装配（stored）
  - [x] 同名 3 级后拒绝（maxed）
  - [x] 右键卸下仅普通槽；主动区右键释放、冷却中拒绝
  - [x] 战士平A零投射物
  - [x] 三角色部件集合互异（配置表驱动）
  - [x] 旧存档平A占槽迁移保留等级
  - [x] node --test 286/286 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：天赋等级仍随角色升级自动提升（拾取不提供天赋）；主动冷却计时沿用 player.charSkillCd；插箭特效为 0.7s 衰减图形；召唤物建模为简化精灵弓手（部件少于玩家）；HUD 天赋/主动 chip 悬停仅天赋显示 tooltip（主动以冷却条呈现）。
## 35. 暂停返回主页面 + 天赋开局自带修复 + 主动技能实装（2026-12-25 追加）
### 第 1 阶段：暂停面板「回到主页面」/ resetRun 角色重应用 / attackType 分发 / 主动等级成长
- 范围：暂停面板（地牢与幸存者）新增「回到主页面」按钮，点击弹二次确认「确定返回主页面？当前局内进度将丢失」；确认后终止对局：cleanupFloor 清怪与掉落、scene 引用置空、resetRun 重建玩家/技能/实体/计时、返回主页面（标题+开始+选人入口），返回过程不调用已销毁对象；键盘 Enter 确认、Esc 取消（无确认框时 Esc 继续游戏）。修复根因缺陷：resetRun 重建 SkillSystem 后未重应用角色，导致开局后 talentId/activeId 为空——天赋平A与右键主动技能整局失效；现 resetRun 内 setCharacter，天赋开局 1 级自带、主动右键实装。天赋分发改走 CHARACTERS.attackType（projectile/melee/summon → 法球/手刀弧光/召唤弓），禁止共用射击逻辑；主动技能等级随角色成长走配置 levelMul/levelCdMul（伤害/回血/锁血增伤提升、冷却缩短）；天赋栏显示「天赋：法球 Lv.N/3」组合行。删除旧「平A占第1槽」「平A不显示」「主动无效果」残留路径（右键仅普通槽卸下、其余位置释放主动）。
- 文件：`src/game.js`（resetRun 角色重应用、pauseHomeConfirm 状态、returnToHome 完整清理、updatePaused 确认路由、渲染叠绘确认框）、`src/ui/dungeon-ui.js`（pauseHome 按钮+hitPause "home"）、`src/ui/overlays.js`（pauseHomeConfirmRects/drawPauseHomeConfirm、暂停按钮改「回到主页面」）、`src/config.js`（CHARACTERS.attackType、CHARACTER_SKILL_CONFIG.levelMul/levelCdMul）、`src/systems/skills.js`（天赋武器 behavior 按 attackType 分发）、`src/systems/character.js`（主动等级倍率、吸血 mul）、`src/ui/skill-ui.js`（天赋组合行）、`src/data/zh-CN.js`（pause.home/homeConfirm、skill.talentLine）、`tests/pause-home.test.mjs`（新增 6 条）。
- 验收清单：
  - [x] 暂停面板有「回到主页面」+二次确认；确认后场景完整清理、可重新开局、无残留实体/血量/装备
  - [x] Enter 确认 / Esc 取消；面板返回前正常响应鼠标
  - [x] 天赋开局 1 级自带、不占普通槽、不可卸下（既有测试续证）
  - [x] attackType 分发：法师法球投射物/战士手刀弧光零投射物/精灵召唤弓
  - [x] 主动右键释放进入冷却、冷却中拒绝；等级倍率走配置
  - [x] node --test 292/292 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：音效为单发音无需停止（无循环音源）；清理不保留局内任何进度（设计如此）；主动等级与天赋等级绑定（角色成长同步提升）；幸存者模式暂停同样走确认流程。
## 36. 召唤物独立实体化 + 双生召唤修复 + 技能继承设计 + 位移统一（2026-12-26 追加）
### 第 1 阶段：召唤物独立实体 / 闪现修复 / 双生召唤每次生效 / inheritToSummon 继承（锁 1 级）/ 天赋弓箭可见
- 范围：召唤物改为完全独立实体（独立 id/血量/伤害/攻速/状态/buffs 容器/碰撞半径/渲染层/头顶血条+中文「召唤物」标识+继承图标点），与玩家仅单向指令通信、不共享属性对象与装备列表；召唤物寿命 duration=25s 到期移除归零，双生召唤每次释放补足至 2 只或刷新两者寿命/虚弱/锁血并播放特效+中文飘字+进入冷却（冷却中右键拒绝提示）；玩家位移统一为 movePlayer 单写入管线（输入→速度→分段分轴碰撞→回退标记→pos+碰撞框同写→渲染），高速不穿模，击退/房间切换均有来源与上限，F3 调试开关显示每帧坐标/速度/回退标记；新增技能卡「守护光环」inheritToSummon=true（默认 false 其余技能），召唤物继承恒 1 级、不占槽、不进三选一；召唤物不继承装备/羁绊/词条，自身属性仅走角色配置表；精灵天赋弓箭由召唤物发射可见箭矢（拖尾+命中插箭+伤害飘字）。
- 根因（旧实现缺陷）：双生召唤仅 while<2 补足、已满时只进冷却不刷新；召唤物无独立寿命/继承/buffs；玩家位移多处分散写入（输入、击退、房间切换）导致闪现穿模；天赋弓箭依赖召唤物但召唤物无独立实体表现。
- 文件：`src/entities/summon.js`（id/life/inherited/buffs/expired/reduceFactor；头顶血条+「召唤物」标签+继承图标；接触减伤）、`src/systems/character.js`（makeSummon 继承+寿命；双生召唤刷新+飘字+特效；spawnBurstFx 修正）、`src/systems/skills.js`（inheritedSkills 锁 1 级）、`src/data/skills.js`（guardAura inheritToSummon）、`src/dungeon/scene.js`（movePlayer 统一位移管线+moveInfo；击退走 movePlayer；房间切换记录来源；updateSummons 到期归零；召唤生成带继承）、`src/game.js`（spawnCharacterSummon/characterContext 带继承；updateSummons 归零；drawMoveDebug F3 调试层）、`src/core/input.js`（F3 debugMove）、`src/config.js`（summon.duration）、`src/data/zh-CN.js`（summon.label、guardAura 文案）、`tests/summon-design.test.mjs`（新增 7 条）。
- 规则：继承等级恒 1（召唤物侧不随玩家升级）；继承不占槽/不进三选一；召唤物无装备系统；位移每帧单次最终写入；冷却/持续/虚弱/连锁/回血比例全走配置。
- 验收清单：
  - [x] 连续 5 次右键双生召唤：每次补足/刷新（life 重置、weak 清空、锁血刷新）且冷却生效；清空后下次仍补足 2 只
  - [x] 守护光环继承恒 1 级（玩家升 3 级后召唤物仍 1）；不进三选一
  - [x] 召唤物血量/上限与玩家分离、不随玩家装备变化
  - [x] 精灵天赋 1 级发射可见箭矢（shape arrow、fxLevel≥2 拖尾）
  - [x] 高速位移不穿模且记录回退标记；击退/房间切换有来源
  - [x] 旧存档平A占槽迁移保留等级（elfBow 用例）
  - [x] node --test 299/299 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：召唤物寿命 25s 到期静默移除（无消失特效）；继承仅守护光环一张卡（其余 inheritToSummon 默认 false）；调试层 F3 仅显示 dungeon moveInfo（幸存者模式显示玩家坐标）；召唤物寻路仍为直线跟随+接触伤害简化模型。
## 37. 召唤物全量继承 + 局末清空 + 存档迁移（2026-12-26 追加）
### 第 1 阶段：删除白名单改全量镜像 / 同帧动态同步 / 局末销毁 / 存档清理 / 取消寿命
- 范围：删除 inheritToSummon 字段与全部可继承分类逻辑；继承来源改为玩家当前实际拥有的全部技能（天赋+1~6 槽装配+已生效套装羁绊+触发类），逐帧重建镜像表同帧增删；召唤物侧等级恒 1、不占槽、不进三选一、不可卸下；羁绊效果作为镜像 bonds 同步（critRate/damagePercent 等作用于召唤物弹体与减伤）；触发类技能（连锁/缓速）改由召唤物自身攻击触发（ctx.damageEnemy/slowEnemy 钩子）；召唤物无寿命字段与到期移除（仅战斗/休整两态无限循环）；双生召唤持续时间只控制锁血增伤 buff，结束进入虚弱再恢复；跟随带分轴避障+与玩家/其他召唤物分离碰撞；局末（死亡/通关结算、返回主页面、重开）销毁全部召唤物实体与镜像；新局召唤物仅继承天赋并提示「召唤物就绪」；存档不持久化召唤物技能，旧残留字段启动清理并提示「已清理召唤物历史数据」。
- 根因（旧实现缺陷）：白名单继承漏技能且不同步；召唤物有寿命到期静默消失；局末残留实体；存档无清理路径。
- 文件：`src/entities/summon.js`（mirror 镜像字段、无 life/expired、避障跟随+分离碰撞、自身触发链/缓速、羁绊 crit/dmg 作用、头顶血条+「召唤物」+继承图标）、`src/systems/skills.js`（summonMirror 全量镜像锁 1 级，删除 inheritedSkills）、`src/data/skills.js`（删除 inheritToSummon）、`src/systems/character.js`（makeSummon 带 skills+bonds；双生召唤仅刷新 weak）、`src/dungeon/scene.js`（updateSummons 每帧重建镜像+ctx 钩子 obstacles/rng/damageEnemy/slowEnemy；onRoundStart 就绪飘字；删除到期过滤）、`src/game.js`（幸存者镜像重建+ctx；结算/重开清理召唤物；legacySummonCleaned）、`src/core/storage.js`（cleanLegacySummonData）、`src/ui/overlays.js`（主菜单清理提示）、`src/data/zh-CN.js`（summon.ready/legacyCleaned）、`tests/summon-design.test.mjs`（重写 13 条）。
- 验收清单：
  - [x] 装配任意技能同帧镜像、等级 1；卸下同帧失去、重装配恢复
  - [x] 玩家升 3 级召唤物镜像仍 1 级
  - [x] 羁绊激活同帧进入镜像 bonds
  - [x] 不继承装备面板属性；无 duration 字段且 60 秒仍存活
  - [x] 触发类由召唤物自身攻击触发（chain 钩子命中）
  - [x] 死亡结算后实体与镜像清空；新局仅天赋+就绪提示
  - [x] 旧存档残留字段清理+中文提示；读档不恢复旧局召唤物技能
  - [x] node --test 306/306 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：羁绊镜像仅复制 type/value（召唤物侧仅 critRate/damagePercent 生效）；触发钩子在幸存者模式 slowEnemy 为空操作；镜像每帧重建（O(槽数) 开销可忽略）；分离碰撞为半径推挤简化模型。
## 38. 角色自动闪现 Bug 修复（2026-12-26 追加）
### 第 1 阶段：统一位移写入管线审计 / 入场禁强制位移 / 击退命中门控 / 房间重置带来源
- 范围：审计全部玩家坐标写入点并收敛到统一管线：地牢 movePlayer（输入→速度→分段分轴碰撞→回退→pos+hitbox 同写→来源标记）；房间切换/入场经 resetPlayerPos 唯一入口（source: roomReset）；幸存者 player.update 为自身管线且 game 层打来源标记（move/idle）；震屏确认仅渲染层（scene.render 与 game.drawWorld 均加回还原相机偏移，不累加、不写玩家）。巨型怪入场冲击波/生成不再写玩家坐标（本就无写入，确认无 push-out 硬改玩家）；chargeSmash 击退改为命中门控（玩家进入 e.radius+player.radius+strikeGrace 才施加）且位移受 knockbackCap 配置上限；楼层变更重置移到分支确认处理之后（修复重置把确认位置 teleport 回中心导致确认失败的次生 Bug）；静止帧保留上一位移来源标记便于 F3 归因；F3 调试层增加 hitbox 半径显示。
- 根因：① chargeSmash 解算时无条件击退玩家（未判定命中）→ 巨型怪入场后玩家被强制位移表现为"自动闪现"；② 楼层重置若置于确认处理之前会覆盖确认位置（次生 Bug，已修）；③ 震屏若累加相机不回还原会污染渲染基线（已确认两模式均还原）。
- 文件：`src/dungeon/scene.js`（resetPlayerPos 唯一入口+来源标记；onRoundStart/onBossEnter 改走入口；楼层变更重置后置到 updateBranchConfirm 之后；chargeSmash 命中门控+cap；静止帧 moveInfo 保留来源）、`src/game.js`（幸存者 moveInfo 来源标记；drawMoveDebug 增加半径）、`src/config.js`（chargeSmash.knockbackCap）、`tests/flash-fix.test.mjs`（新增 4 条：静止入场零位移、高速斜向不穿模不突跳、击退门控+上限、房间重置来源与无残留）。
- 验收清单：
  - [x] 站定不动→巨型怪入场前后 pos/hitbox 误差 0
  - [x] 贴墙/障碍斜向高速移动无突跳不穿模、单帧位移不超过步长
  - [x] 击退仅命中后施加且 ≤ knockbackCap；未命中零位移
  - [x] 房间切换坐标重置为出生点、来源 roomReset、无上一帧残留
  - [x] 全 src 仅 resetPlayerPos 与 player.update 两处坐标写入（均带来源/管线）
  - [x] node --test 310/310 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：幸存者模式无碰撞几何，player.update 即其管线（无回退标记需求）；击退为单帧管线写入（分段碰撞仍生效）；F3 调试层仅显示当前帧 moveInfo；震屏还原依赖 render 末尾减法（单 render 路径无提前 return）。
## 39. 守护光环重复条目合并（2026-12-26 追加）
### 第 1 阶段：技能库同名唯一 / 等级合并 / 旧存档迁移 / 悬停单窗
- 范围：删除旧 "aura" 条目，与 "guardAura" 合并为单条「守护光环」：Lv1 伤害 6/半径 110，Lv2+ 半径 120/140 与召唤物接触减伤 15%/20%/25% 作为同一条目的等级表现；升级只提升该条目等级数值（gainSkill 原地升级，不生成新卡片）；SkillSystem.migrateDuplicates 启动迁移旧双条目：合并到较高等级记录、删除重复条目、保留已装配槽位、unlocked 去重；旧存档遗留技能字段（cs.skillSlots/cs.skills）启动清理并中文提示「已合并重复技能数据」（主菜单行 + migrationNotice 标记）；技能面板态抑制 HUD 栏悬停 tooltip，消除双层叠窗（悬停详情仅一处）。
- 根因：历史迭代先后加入 "aura" 与 "guardAura" 两个条目且中文名同为「守护光环」，技能库出现同名双卡；旧存档/内存状态可能同时持有两者。
- 文件：`src/data/skills.js`（删 aura 条目、guardAura 等级合并）、`src/data/zh-CN.js`（guardAura 等级文案合并、fx.ultimate.guardAura、skill.mergedNotice、删 skill.aura）、`src/systems/skills.js`（migrateDuplicates + migrationNotice）、`src/core/storage.js`（cleanLegacySkillData）、`src/game.js`（启动清理+迁移通知标记）、`src/ui/overlays.js`（主菜单合并提示行）、`src/ui/hud.js` + `src/ui/skill-ui.js`（面板态抑制 HUD tooltip）、`tests/skill-dedup.test.mjs`（新增 5 条）、`tests/skills/dungeon-ui/fx` 测试适配 guardAura。
- 验收清单：
  - [x] 技能库同名技能唯一（全表显示名去重断言）
  - [x] 升 3 级条目数不变（unlocked/slots/SKILLS 均 1 条）
  - [x] 旧双条目迁移：合并到较高等级、删除重复、保留槽位、等级取 max
  - [x] 旧存档字段清理 + 中文提示
  - [x] 面板态悬停单窗（HUD tooltip 抑制）
  - [x] node --test 315/315 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：迁移仅处理内存槽位/解锁表与遗留存档字段（当前存档体系不持久化技能列表）；合并后旧 "aura" id 不再存在，外部引用需走 guardAura；tooltip 抑制仅针对技能面板态。
## 40. 分池技能卡批次 + 词条联动 + Boss 限定技能（2026-12-26 追加）
### 第 1 阶段：角色分池 / 22 新技能 / 词条联动 / Boss 三选一 / 可见特效与飘字
- 范围：技能池按角色过滤（ROLE_POOLS：法师法术池 6、战士近战池 6、精灵召唤/自然池 6、通用池 6 含原有贪婪之触/迅捷之靴/幸运骰并入、Boss 限定池 3）；升级三选一只从「当前角色池+通用池」抽取，Boss 击败后单独三选一仅 Boss 池；同名叠加最高 3 级（原地升级不生成新卡）；词条联动 POOL_SYNERGY 同池 2/4 件触发额外效果（奥术共鸣/战意/自然亲和），悬停显示可凑组合；新技能全部进中文文案表（名称/说明/三级预览），图标配置色块+符号无外部资源；触发类技能均有可见特效与中文飘字（奥术引爆/盾反/不屈/连射/新星/旋风/战吼/自然之怒/跃击/分身/坍缩/藤蔓/定身/风行者层数/法力穿透）。
- 新技能清单：法师=奥术过载、霜冻新星、法力虹吸、镜像分身、连锁强化、湮灭坍缩；战士=旋风斩、盾反、战吼、血怒、跃击、不屈；精灵=荆棘缠绕、藤蔓生长、兽群领袖、月之恩泽、自然之怒、风行者；通用=猎手直觉、储备弹匣、学者笔记；Boss=龙焰掌控、龙鳞护体、龙影步伐。
- 实现：src/systems/skill-effects.js（周期效果/区域系统/命中钩子/受击钩子/击杀钩子/不屈/区域渲染 drawZones）；skills.js applyAll 嵌套参数 fx[skillId] + 词条联动 poolCounts/synergyActive + drawOptions 分池与 bossPool；player.js recompute 增 critRate/xpMul/summonDmgMul/summonSpeedMul + applyJump；summon.js 增 kind/projectileShape/life/buff/beast 小箭/月恩泽增益；scene/combat 双模式接线（updateSkillEffects、onEnemyHit/onKill/onPlayerDamaged/tryUnbreakable、stun/burn、weaken、nextPierce、spareMagazine、windwalker/bloodRage 攻速伤害、zones 渲染）；game.js Boss 三选一（openBossCardSelect + roundEnd 触发 + chooseSkill 复位）；skill-ui.js 悬停联动提示。
- 验收清单：
  - [x] 三角色技能池互不串池；Boss 池仅 Boss 后三选一
  - [x] 新技能可升 3 级且数值真实生效（嵌套参数断言）
  - [x] 词条联动 2/4 件激活与卸下失效
  - [x] 全部新技能中文文案齐备（名称/说明/三级）
  - [x] 触发类技能有特效+飘字；区域/晕眩/减速/燃烧/虚弱字段双模式生效
  - [x] node --test 320/320 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：联动仅统计已装配槽（不含天赋）；镜像分身不受伤害且到期移除（life 有限）；区域系统为简化椭圆渲染+周期结算；Boss 三选一每场 Boss 仅一次；幸存者模式无障碍故跃击不做碰撞约束（player.applyJump 直写属玩家自身管线）。
## 41. 第二召唤物消散 / 面板只读 / 双生召唤每层限两次（2026-12-26 追加）
### 第 1 阶段：临时召唤物寿命 / 面板升级误绑移除 / 每层次数限制
- 范围：双生召唤生成的第二只召唤物拥有独立持续时间（summon.duration=20s），倒计时结束自动消散（中文「召唤物已消散」+消散粒子）；第一只常驻召唤物 life=Infinity 永久存在（血量归零仍走休整回血）；锁血+增伤 buff 与召唤物存在时长分开计时（buff 结束进入虚弱，召唤物继续存活至消散）；死亡/通关/返回主页面随结算清理销毁第二只，切层保留至自然消散（III.4 细则覆盖 Bug1.4 的切层条款）。技能面板单击/双击/悬停/Enter/空格一律不触发升级：移除 routeSkillPanelAction 的 equip 动作（改 selectLib 只读高亮），升级仅来自三选一与技能卡拾取；调试升级改为 F3 调试层下 Ctrl+Shift+U 组合键（中文标注「调试用」）。双生召唤每层限 2 次：进入层重置为 2，主动位显示「本层剩余 N 次」，耗尽右键无效提示「本层召唤次数已用尽」，次数不跨层累积、不随升级增加。
- 根因：① 第二只召唤物无寿命字段（§37 移除 duration 时一并移除）→ 不消散；② routeSkillPanelAction 库chip点击绑定 equip→gainSkill→原地升级 = 面板单击即升级 Bug；③ 无每层次数计数。
- 文件：`src/config.js`（summon.duration 20）、`src/data/zh-CN.js`（summon.despawned、skill.summonNoUses/summonUses/debugUp）、`src/entities/summon.js`（消散飘字+粒子）、`src/entities/player.js`（summonUsesLeft=2）、`src/systems/character.js`（makeSummon life 参数；twinSummon 次数扣减与第二只寿命）、`src/systems/skills.js`（debugUpgrade）、`src/core/input.js`（Ctrl+Shift+U 调试组合键 + consumeDebugUpgrade）、`src/game.js`（ctx.makeSummon 带 life；noUses 飘字；面板 equip→selectLib；调试组合键升级；skillLibSelected）、`src/ui/skill-ui.js`（routeSkillPanelAction 只读化；主动位剩余次数行；库chip高亮）、`src/dungeon/scene.js`（换层/回合重置 summonUsesLeft）、`tests/summon-limits.test.mjs`（新增 5 条）、`tests/skills.test`/`summon-design` 适配。
- 验收清单：
  - [x] 第二只 20s 自动消散+中文提示+特效；第一只永久存在
  - [x] buff 与存在时长分别计时；buff 结束虚弱但召唤物存活
  - [x] 面板单击/右键/悬停/Escape 均不改变等级；右键仅 1~6 槽卸下确认
  - [x] 调试升级仅 Ctrl+Shift+U（F3 调试层语义）生效
  - [x] 每层 2 次、耗尽 noUses+提示、换层重置、不跨层累积
  - [x] 死亡/通关/回主页销毁第二只；切层保留至自然消散
  - [x] node --test 325/325 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：Bug1.4 的「切层销毁」与 III.4 的「切层保留至自然消散」冲突，以 III.4 细则为准（死亡/通关/回主页仍销毁）；调试组合键需 F3 调试层语义下使用（组合键本身不依赖 F3 开关）；次数计数存于 player 实例，重开新局随 resetRun 重置。
## 42. Boss 特效修复 + 三龙造型重做（2026-12-26 追加）
### 第 1 阶段：特效池/裁剪/降级/暂停计时修复 + 龙形绘制与分区碰撞
- 范围：修复 Boss 战攻击特效消失的四个方向——① 特效池：onBossEnter 重建 effects/particles 并按 FX_CONFIG.effectsCap（high 600/low 300）设容量，pushEffect 满时淘汰最旧（新特效永不丢弃），创建失败一次中文警告（fx.createFailed，console.warn 单次）；② 裁剪：renderEffects 改为「屏幕外且房间外」才剔除（房间边界随 44×28 Boss 房正确计算），房间内特效必绘；③ 降级：quality low 仅缩减粒子数（particleScale），命中特效/飘字/拖尾不受降级影响（fxEnabled 仅受主开关控制）；④ 暂停计时：Boss 入场公告期间特效/粒子/飘字计时冻结（intro 门控不再 update），恢复后继续播放，不再因时间差过期销毁。特效播放与伤害解耦：伤害数值独立结算，特效异常不跳过伤害。F3 调试层新增特效数/池余量/降级状态。三龙造型重做：DRAGON_CONFIG.visual 配置表（build/bodyLen/wingSpan/scale/extras/parts），renderBoss 绘制长条躯干+颈+头（吻部/双角/发光眼朝向玩家）+双膜翼（待机小幅扇动、前摇/前冲大幅张开）+尖长尾带尾鳍摆动+前肢爪；赤焰敦实宽翼+火星、霜雷修长翼尖冰晶+霜雾电弧、黯影最巨翼膜破损+暗影拖尾；状态机：待机悬停/前冲/前摇张翼仰头/倒地翻转/苏醒起身（wakeT 插值）/死亡；碰撞改分区（头/身/双翼/尾 5 区 bossZones+dragonHit），弹体命中按分区判定、受击特效落在实际命中点；体型大于巨型怪且按翼展-margin 钳制不穿墙；Boss 技能解算新增可见冲击波/弧光特效（pushEffect）。
- 根因：① 入场未重建特效缓冲且无容量管理；② 裁剪范围按旧房间尺寸/屏幕硬算；③ 降级语义未隔离粒子数与特效开关；④ 公告暂停期间特效计时未冻结；⑤ renderBoss 为单圆占位、碰撞单一大圆。
- 文件：`src/config.js`（FX_CONFIG.effectsCap、DRAGON_CONFIG.visual）、`src/systems/fx.js`（fxDegraded/warnFxOnce/pushEffectBounded）、`src/data/zh-CN.js`（fx.createFailed）、`src/dungeon/scene.js`（池重建+容量+pushEffect、intro 冻结、renderEffects 裁剪、resolveDragonAttack 特效、updateBoss 钳制+wakeT、bossZones/dragonHit、弹体分区命中、renderBoss 龙形、drawMoveDebug fx 信息）、`src/game.js`（F3 fx 调试行）、`tests/boss-fx-dragon.test.mjs`（新增 6 条）。
- 验收清单：
  - [x] 降级（quality low）下 Boss 命中特效与飘字仍生成
  - [x] 公告暂停期间特效计时冻结、恢复后继续
  - [x] 特效池满时淘汰最旧、不溢出、不丢新特效
  - [x] 三龙部件集合互异且均含 torso/neck/head/wings/tail/legs
  - [x] 碰撞分区 ≥3 区、头/身/尾命中判定、远点不命中
  - [x] 体型 > 巨型怪上限、翼展钳制不穿墙
  - [x] node --test 331/331 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：倒地表现为翻转椭圆+脉冲环（非逐帧骨骼动画）；特效裁剪容差 240px/160px 固定；wakeT 起身插值 0.8s；分区碰撞为圆近似（翼为圆而非矩形膜翼）。
## 43. 技能槽卸下/装配状态管理修复（2026-12-26 追加）
### 第 1 阶段：槽位单一数据源 + 显式置空 + 装配拒绝原因 + 存档镜像同步
- 范围：修复「槽满卸下一件后点击新技能无法装配」：卸下流程固定为确认→普通槽数组显式置 null→清理该技能 buff/计时器/悬停焦点/词条联动→applyAll 刷新面板与库列表→写回存档镜像；失败回滚快照并中文提示「卸下失败，请重试」。装配流程固定为 tryEquip：严格遍历 0~5 取第一个 null（禁用 length/缓存索引）→校验未重复装配、角色池相符→写入→刷新→写回镜像；无空槽提示「技能槽已满」，重复提示「该技能已在槽位中」，池不符提示「角色技能池不符」，全部中文原因、禁止静默失败。技能库点击装配自动取第一个空槽（或键盘已选空槽），两路径均可用；卸下后焦点状态（skillEquipSlot/skillLibSelected/skillSelectedIndex）重置。存档镜像 cs.skillMirror 与逻辑数组同源同步（gainSkill/tryEquip/unequip 均写回），启动时校验角色与池后恢复（restoreSlots）。F3 调试层输出装配尝试目标槽与拒绝原因。
- 根因：旧装配经 gainSkill 的 resolveSlot 虽取 indexOf(null)，但库点击路径在 §41 被改为只读 selectLib 不再触发装配；卸下后焦点索引未重置导致后续点击传入旧槽/越界；无存档镜像造成显示与持久层不同步风险。
- 文件：`src/systems/skills.js`（tryEquip/restoreSlots/cleanupSkillEffects/persist、unequip 快照回滚+清理+写回、gainSkill 各分支写回）、`src/core/storage.js`（saveSkillMirror/loadSkillMirror）、`src/game.js`（库点击装配路径+拒绝原因飘字+lastEquipAttempt、卸下确认焦点重置与失败提示、构造期镜像恢复、F3 装配调试行）、`src/data/zh-CN.js`（slotFull/alreadyEquipped/poolMismatch/unequipFailed）、`tests/slot-state.test.mjs`（新增 5 条）。
- 验收清单：
  - [x] 装满 6→卸下第 3 槽显式 null→库点击装入第一个空槽（索引 2）
  - [x] 5 轮装满→卸下→装配循环槽数与顺序正确、无残留
  - [x] 卸下后 buff/计时器/词条联动同步失效；重复装配拒绝并提示
  - [x] 未选中槽位时库点击自动装入空槽；越界/undefined 目标槽不静默（reject+reason）
  - [x] 存档镜像与逻辑数组同步；启动恢复校验角色与池
  - [x] node --test 336/336 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：镜像仅存 slots/levels/charId（不存解锁库）；restoreSlots 仅在同角色且池相符时生效；tryEquip 不校验解锁状态（库点击路径已过滤 unlocked）；F3 调试行仅显示最近一次装配尝试。

## 44. 装备系列扩充 + 同名只计一件 + 角色专属装备（2026-12-26 追加）
### 第 1 阶段：系列判定核心规则 / 6 新系列 / roleOnly 专属装备 / 掉落表过滤 / 面板与公告
- 范围：①系列羁绊件数按「同一种装备个体只计 1 件」统计（computeBondState/countSeriesMembers 去重），数值词条照常叠加、羁绊档位不叠加，凑档必须用同系列不同个体；悬停显示所属系列、已拥有/未拥有个体列表、当前件数与下一档效果，并标注「同名只计 1 件」。②新增 6 系列共 18 件（龙裔 4：龙之心/龙鳞甲/龙牙刃/龙翼披风，2 火抗+灼烧反伤、3 击杀龙焰、4 Boss 战增伤减伤+全屏龙形特效；星月 3：法强+法力回复、星痕爆发；战魂 3：护甲+生命偷取、受击反击冲击波；林歌 3：召唤物伤害攻速、召唤物+1 共享光环；深渊 3：暴击率暴伤、低血暗影形态；圣光 3：生命回复受治疗、致命免疫一次），档位效果全部走 SERIES 配置表，新增系列/个体只改配置与数据。③roleOnly 专属装备：法师奥术之源+秘法刻印、战士断钢战刃+血战护腕、精灵风语长弓+林间露饰（各 2 件）；未选该角色时专属装备不进入任何掉落表（普通怪/巨型怪/Boss/宝箱/障碍破坏全过滤）、拾取与装配拒绝并中文提示「仅法师/战士/精灵可装备」、面板灰显标注；旧存档残留启动清理并提示「已清理不可装备的装备」。④专属效果走配置并与角色机制联动（法球/连锁闪电、手刀、弓箭经 computeAttack 钩子生效）。⑤羁绊激活/升级全屏中文公告横幅+档位特效递增，装备栏下方常驻系列名与件数；专属装备角色印记角标+角色色描边；满栏替换时被替换装备直接消失不再落地。
- 根因：旧 computeBondState 按持有数计件，同名重复可堆羁绊；装备池无角色过滤，专属装备会流入异角色掉落；替换流程把旧装备重新落地；公告仅玩家头顶飘字且无系列常驻显示。
- 文件：`src/config.js`（SERIES 新增 6 系列+topFx）、`src/data/equipment.js`（24 新装备+equipmentAllowedFor/equipmentPoolFor）、`src/data/zh-CN.js`（24 名称描述/24 效果文案/6 系列名与共鸣/roleLabel/roleOnly/sameNameNote/roleCleaned/bond.missing）、`src/dungeon/equipment-effects.js`（24 新效果处理器+百分比集合格式化）、`src/dungeon/bonds.js`（去重计件+held/missing/duplicates）、`src/dungeon/equipment-slots.js`（roleOnlyText）、`src/dungeon/equipment-manager.js`（allowedSlotIds、equip/pickup/swap/sync 角色门控、bondState/activeBondLines 过滤）、`src/dungeon/drops.js`+`src/dungeon/chest.js`（pickEquipmentId/rollEnemyDrop/rollChestEquipment 按 characterId 过滤池）、`src/dungeon/floors.js`+`src/dungeon/campaign.js`（characterId 透传、Boss 掉落过滤+takeBossEquipment 防御）、`src/dungeon/scene.js`（campaign 默认 characterId、宝箱/障碍掉落过滤、替换不落地、角色拒绝提示、bondAnnounce 横幅、bondDragon 特效）、`src/ui/equipment-ui.js`（专属角标/角色色描边、灰显、tooltip 系列/未拥有/同名注记/角色注记、常驻系列行、动态 tooltip 高度）、`src/core/storage.js`（cleanLegacyEquipmentData）、`src/game.js`（启动/选角清理+提示飘字）、`tests/equipment-series.test.mjs`（新增 15 条）、`tests/equipment.test.mjs`/`tests/bonds.test.mjs`/`tests/drop-pickup.test.mjs`/`tests/equip-replace.test.mjs`/`tests/equip-cap.test.mjs`（适配新数据与新规）。
- 验收清单：
  - [x] 龙之心×3 羁绊 1 件、数值三倍；龙之心+龙鳞甲 2 件；4 件触发顶档并播放公告与龙形特效；不同系列互不干扰
  - [x] 法师 200 次掉落+整层清理+宝箱+Boss 均不含战士/精灵专属；异角色专属拾取/装配/交换拒绝并中文提示；专属效果按角色生效
  - [x] 旧存档残留异角色专属启动清理（含损坏 JSON、全移除删键、无角色不清理），其余装备不受影响
  - [x] 悬停显示系列/已拥有/未拥有/件数/下一档+「同名只计 1 件」；激活全屏中文公告；装备栏常驻系列名与件数；专属角标与「仅 XX 可装备」
  - [x] 替换后旧装备直接消失不落地；丢弃/放弃拾取不产生掉落
  - [x] node --test 351/351 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：星痕叠层、暗影形态无敌、致命免疫、反击冲击波、灼烧反伤、击杀龙焰、Boss 战增伤、召唤物数量+1/共享光环、生命偷取/回复等深层机制已入配置表并累积到 player.equipState，但运行时接线需改动技能/召唤/战斗系统（本条范围禁止），后续版本再接；龙之心同属星界与龙裔两系列（双系列计数各自独立）；characterId 为 null 时不做角色过滤（仅测试/遗留路径，实机开局必选角色）；商店与事件系统不存在，专属过滤已覆盖现有全部产出途径。

## 45. 三 Bug 修复 + 障碍物与飞龙重做（2026-12-26 追加）
### 第 1 阶段：技能库升级 / Boss 状态机 / 羁绊去重回归 / 障碍物与飞龙绘制
- 范围：①Bug1 拾取已解锁未装配的同名技能卡不再升级：gainSkill 改为按「已解锁且同名」统一查找（天赋栏+1~6 槽+技能库），命中即升不要求已装配；已装配按槽位顺序先升，未装配直接提升库中等级并提示「XX 升至 Lv.N（未装配）」，有空位时弹「是否将 XX 装配到空槽？」确认装入第一个空槽、拒绝仅留库中；equip() 改为显式装配（保留等级），三选一选卡升级后自动装入空槽。②Bug2 Boss 状态机显式化：入场→第一命→倒地（不可选中+眩晕表现，固定 6 秒可配置 BOSS_STATE.stunDuration）→苏醒（清 invulnerable、血量重置第二命满值、血条同步重建、恢复攻击、起身特效+中文公告）→第二命→死亡；倒地计时移到 scene.update 顶部独立通道，不再被公告/面板/hitStop 冻结；超过 1.5 倍时长未苏醒强制迁移并中文警告；每次迁移写入 bossStateLog 并校验非法迁移。③Bug3 羁绊去重回归断言（同名两件不触发二档、不同个体两件触发、四件同名仍 1 件）。④障碍物按主题重绘为可辨认实物（草地：带树冠树根的大树+带草皮岩石堆；骷髅墓道：断裂石碑+枯骨堆+锈蚀铁笼；炼金：药桶+实验台+石柱），全部带轮廓描边、顶部高光与地面椭圆投影，半阻挡物虚线轮廓+不同色调，可破坏物破损裂纹+血条提示。⑤飞龙新建 src/entities/dragon.js 按西方龙重做：鳄形修长躯干、长颈、蛇形长尾、带指骨膜翼、带角吻狼形头、四足带爪、背脊棘刺、鼻息与口中蓄光；三龙以翼形/配色/特效区分（赤焰宽翼红橙+火星、霜雷细长翼蓝白+冰晶霜雾电弧、黯影巨型破翼紫黑+暗影拖尾）；六种姿态（悬停扇翼/前冲/技能前摇张翼仰头/倒地翻转/苏醒起身/死亡）轮廓互不相同；碰撞沿用头/身/翼/尾分区。
- 根因：Bug1 gainSkill 仅在 slots.indexOf 命中时升级，库中未装配技能按原等级装配或 needSlot 拒绝，等级永不提升；Bug2 血条绘制取 bossEntity.hp/maxHp 而 onBossHit 只在 BOSS_HIT 事件同步、tickStun 苏醒不发该事件导致血条长期为空，且倒地计时只在 updateBoss 内被公告/面板/hitStop 提前 return 阻断（冻结时间源）；Bug3 去重计件上一轮已实现，用户所见为旧 Pages 构建行为，本轮补回归断言并推送发布。
- 文件：`src/systems/skills.js`（gainSkill 统一升级+equip 显式化）、`src/ui/skill-ui.js`（upgradedUnequipped 飘字+装配提示对话框与路由）、`src/game.js`（选卡升级自动入空槽）、`src/dungeon/campaign.js`（BOSS_STATE 状态机+bossStateLog+强制苏醒+BOSS_WAKE forced）、`src/dungeon/scene.js`（update 顶部独立倒地计时、updateBoss 血条同步与倒地停攻、onBossWake 同步+强制警告、renderBoss 改用 drawDragon、技能装配提示、drawObstacle 包装）、`src/entities/dragon.js`（新增西方龙渲染）、`src/dungeon/obstacles.js`（drawObstacleShape 主题实物绘制）、`src/config.js`（BOSS_STATE、DRAGON_CONFIG 解剖参数与 parts、障碍新类型 cage/barrel 与主题权重）、`src/data/zh-CN.js`（技能提示/forceWake/障碍新名称）、`tests/bugfix-45.test.mjs`（新增 14 条）、`tests/skills.test.mjs`/`tests/skill-unequip.test.mjs`/`tests/dungeon-scene.test.mjs`/`tests/dragon-boss.test.mjs`/`tests/summon-design.test.mjs`（适配新规）。
- 验收清单：
  - [x] 库中未装配技能同名拾取等级 +1 并提示「未装配」；有空位弹装配提示，确认入第一个空槽、拒绝留库
  - [x] Boss 倒地 6 秒必苏醒：invulnerable 清除、血量第二命满值、血条非空、恢复攻击、起身特效+公告；倒地计时不被公告/面板冻结；超 1.5 倍强制苏醒+中文警告；迁移日志完整合法
  - [x] 同名两件不触发二档、不同个体两件触发、四件同名仍 1 件
  - [x] 障碍物按主题生成且均有描边与投影；半阻挡虚线；可破坏物裂纹+血条
  - [x] 三龙绘制含翼/头/尾/爪部件且互不相同；六姿态轮廓互不相同；碰撞分区、体型大于巨型怪、不穿出 Boss 房
  - [x] node --test 365/365 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：death 姿态渲染器已支持并测试，但击败流程当前立即移除 Boss（死亡动画未接入场景，仅倒地/苏醒接入）；天赋栏不在拾取搜索范围（天赋为专属技能不出现在掉落，升级走升级卡路径）；强制苏醒兜底仅在计时异常场景可达（正常路径 stunTime 与 stunElapsed 同步推进）；障碍主题权重已调整（crate 不再由任何主题生成，玻璃罐/灌木/木箱移出炼金主题），房间按层生成不受旧存档影响；死亡姿态的「翻转倒地」为风格化表现而非物理模拟。

## 46. 位移技能限战斗 + 战斗中禁拾装备（2026-12-26 追加）
### 第 1 阶段：单一战斗状态源 / 位移门控 / 拾取拦截 / 替换规则回归
- 范围：①战斗状态单一权威源：scene（地牢）与 game（幸存模式）各自维护 lastHit/lastAttack，受击（damagePlayer/hurtPlayer）或主动攻击（damageEnemyRecord/damageObstacle/damageEnemy）刷新，COMBAT_CONFIG.combatWindow 默认 4 秒可配置，窗口结束自动脱战并飘字「已脱离战斗」；两套规则（位移门控与拾取拦截）读同一 combatActive。②位移门控：skill-effects 新增 displacementAllowed(host)，跃击（leapStrike，当前唯一位移技能）非战斗时不跳跃/不伤害/不眩晕/不播特效、tick 计时不重置（不进入冷却），每 2 秒节流飘字「仅战斗中可使用」；战斗时正常释放+进冷却；skillHost 暴露 isInCombat（scene 读 combatActive，game 读 combatActive）。③拾取拦截：战斗中接触装备不拾取、不弹详情、不进替换流程，装备留原地并节流飘字「战斗中无法拾取装备」；脱战下一帧自动恢复（站在装备上即弹拾取/替换面板，无需离开再回来）；经验/金币/宝石与宝箱三选一不受影响；巨型怪与 Boss 掉落不因禁拾销毁。④满栏替换规则回归：被替换装备掉落在原地（撤销 §45 的「替换即消失」过度延伸），丢弃/放弃拾取仍直接消失。⑤UI：战斗中角色脚下橙色脉冲战斗光环；F3 调试层新增 combat Y/N + 剩余窗口秒数（地牢与幸存模式均显示）。
- 根因：此前无战斗状态概念，跃击无条件自动跳跃、装备拾取无条件触发；§45 将「丢弃/放弃消失」错误延伸到「替换」，被替换装备不再落地。
- 文件：`src/config.js`（COMBAT_CONFIG）、`src/systems/skill-effects.js`（displacementAllowed + 跃击门控与节流提示）、`src/dungeon/scene.js`（combat 状态字段/方法/updateCombatState/damageEnemyRecord·damageObstacle·damagePlayer 标记/skillHost.isInCombat/拾取拦截/executeReplace 恢复落地/drawCombatAura）、`src/game.js`（幸存模式 combat 状态与 markCombatHit·Attack/combatInfo/updateCombatState/skillHost.isInCombat/drawMoveDebug 战斗行）、`src/systems/combat.js`（hurtPlayer·damageEnemy 标记）、`src/data/zh-CN.js`（combat 文案组）、`tests/combat-rules.test.mjs`（新增 9 条）、`tests/equip-replace.test.mjs`（替换落地断言回归）。
- 验收清单：
  - [x] 非战斗跃击：无位移、无冷却消耗、提示「仅战斗中可使用」；战斗跃击：正常位移+冲击波+进冷却；受击刷新窗口；窗口结束脱战提示且位移再被拒
  - [x] 战斗中接触装备不拾取、装备留原地不销毁、提示「战斗中无法拾取装备」；脱战后同位置自动弹拾取机会；宝石/宝箱不受影响
  - [x] 满栏替换：脱战显示详情可选替换、被替换装备掉落在原地；战斗中不进替换流程
  - [x] 两套规则共用同一 combatActive；F3 显示战斗状态与剩余窗口
  - [x] node --test 374/374 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：跃击为自动触发的光环技能（无按键绑定），「按位移键/冷却中重复按提示」适用于未来按键式位移技能（combat.cooldown 文案已备）；当前仅跃击一个位移技能，位移词条与位移类装备效果尚不存在（displacementAllowed 钩子已备好）；幸存模式与地牢模式各自维护战斗状态（同语义双实现，模式间不互通）；战斗光环为脚下脉冲环，无独立状态图标。

## 47. 技能库无上限 + 可滚动面板 + 库内单击只读（2026-12-26 追加）
### 第 1 阶段：库容量/持久化/滚动展示
- 范围：①技能库容量无上限：数据层本就无上限分支（unlock 无条件 push），本次补齐持久化缺口——mirror 增存 unlocked 库、gainSkill 的 stored 路径补 persist()（此前入库技能不存档，重启即丢，为真实丢失根因）；restoreSlots 恢复库并按 mirror.levels 回收旧档中「有等级但不在库/槽」的技能（recovered），mirror 既无 unlocked 也无 levels 时判定 lost 并启动飘字「部分历史技能数据已丢失」，不静默丢弃。②全部来源（普通怪/巨型怪/Boss 掉落、宝箱、三选一、存档恢复、调试）统一经 gainSkill/unlock 入库，同名只升级不新增条目，不同技能各占一条。③技能面板库区改为可滚动列表：滚轮（Input.wheelDelta/consumeWheel）+ 可拖动滚动条，滚动范围随条目数自动增长（maxScroll 无硬上限），越界钳制不回弹；库顶常驻「已解锁技能 N」，空库「暂无已解锁技能」；悬停浮窗改不透明底色（#0c1016）且绘制于裁剪区外层级最高。④库内单击只做选中与查看详情：移除 updateSkillPanel selectLib 处理器中的 tryEquip 自动装配（违反「单击绝不触发装配」），装配沿用既有规则（tryEquip 与拾取装配提示不变）。
- 根因：mirror 仅存 slots/levels 不存 unlocked，且 stored 路径不 persist，库内技能重启丢失；库 chips 无界向下绘制且无滚动，条目多时溢出屏幕可视丢失；库内单击曾自动装配，违反只读要求。
- 文件：`src/core/input.js`（wheelDelta/consumeWheel/canvas wheel 监听）、`src/systems/skills.js`（persist 增 unlocked、stored 路径 persist、restoreSlots 库恢复+levels 回收+lost 判定+restoreReport）、`src/game.js`（libScroll 状态、滚轮/拖动滚动、route 传 scroll、selectLib 只选中、libraryLossNotice 飘字）、`src/ui/skill-ui.js`（skillPanelLayout 滚动视口/滚动条/maxScroll、drawSkillPanel 裁剪+计数头+滚动条、routeSkillPanelAction scroll 参数、tooltip 不透明）、`src/data/zh-CN.js`（libraryCount/libraryEmpty/libraryLost）、`tests/skill-library.test.mjs`（新增 9 条）、`tests/slot-state.test.mjs`（库内单击改只读断言）。
- 验收清单：
  - [x] 37 个非专属技能全部入库无丢失；Boss 池技能与普通技能一视同仁
  - [x] 滚动范围随条目增长、两端钳制、滚动后数据完整；滚轮与拖动均可滚动且 consumeWheel 清零
  - [x] 库顶常驻计数、空库提示、悬停浮窗不透明且层级最高
  - [x] 库内单击仅选中：不装配、不升级、等级不变；显式 tryEquip 装配沿用既有规则
  - [x] mirror 持久化库并在恢复时带回；旧档 levels 可回收；裸 mirror 报 lost 并飘字提示
  - [x] node --test 383/383 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：当前技能池共 37 个非专属技能，「60 个不同技能」以全量 37 个验证（容量无上限由代码无分支+滚动无硬上限保证，后续加技能无需改逻辑）；事件/任务奖励系统不存在，现有来源已全部覆盖；装配入口为拾取装配提示与显式 tryEquip，面板库内单击按本条要求改为只读。

## 48. 连锁闪电特效强化 + 天赋随等级升阶 + 急速连击（2026-12-26 追加）
### 第 1 阶段：纯加法三项
- 范围：①连锁闪电逐段可见：触发后不再一帧结算，改为 player.chainQueue 逐跳延迟传播（chainFx.jumpDelay），每跳生成折线电弧 chainSeg（fx.drawChainSeg 带抖动折线+拖尾残影）、落点光爆 shockwave、目标受击闪白 hitFlash、电火花、伤害飘字，暴击飘字放大并加电光描边（floater outline 新选项），链身亮度/粗细按跳跃序号 decay 递减，每跳 zap 音效；参数全部走 CHARACTER_SKILL_CONFIG.chainLightning.chainFx 配置表，特效降级只减粒子数不关闪电链与飘字。②天赋随角色等级升阶：TALENT_TIERS=[1,5,15]，exclusiveLevel 改为 talentTierFor(player.level) 派生（1~4→Lv.1、5~14→Lv.2、15+→Lv.3，上限 3），不占普通槽不可卸下；applyAll/syncTalentLevel 同步 levels[talentId]；三角色天赋（法球/手刀/弓箭）伤害、频率、弹体/攻击次数随档位真实提升（levels 数组）；精灵升阶同时提升召唤物弓箭伤害与频率（summonContext 增 cooldown 覆盖，summon.js 用 ctx.cooldown），召唤物继承等级恒为 1 不变；升到 5/15 级播放全屏中文公告「天赋进阶：XX Lv.N」+进阶特效（game.talentBanner + 粒子）；旧存档残留天赋等级按当前角色等级重算钳制并启动提示「天赋等级已同步」。③新增通用池被动「急速连击」rapidCombo：每级 +12% 攻速（12/24/36），STAT_KEYS 增 attackSpeedPct → player.stats.atkSpeedMul，scene/combat 两处武器计时（含天赋平A、1~6 槽武器、光环 tick）除以 atkSpeedMul，叠加方式走 ATTACK_SPEED_CONFIG（乘算，与 windwalker/bloodRage 一致），不改变角色技能冷却；进入三池（ROLE_POOLS.general）均可抽取，同名叠加至 3 级，悬停显示当前加成与下一级预览。
- 根因：旧连锁闪电一帧内对全部目标结算+单一 chainArc，过程不可见、无落点/闪白/描边；旧天赋等级靠 levelUpExclusive 每次升级 +1（且地牢模式从不同步），与角色等级档位脱钩、旧存档残留高水位；攻速无统一乘数入口。
- 文件：`src/config.js`（TALENT_TIERS/talentTierFor/ATTACK_SPEED_CONFIG/chainFx/ROLE_POOLS.general 增 rapidCombo）、`src/data/skills.js`（rapidCombo）、`src/systems/skills.js`（STAT_KEYS+attackSpeedPct、exclusiveLevel 派生、syncTalentLevel、levelUpExclusive→sync、applyAll 同步天赋）、`src/systems/character.js`（chainQueue+updateChainQueue、summonContext cooldown 覆盖、zap 音效）、`src/entities/summon.js`（ctx.cooldown）、`src/entities/floater.js`（outline）、`src/entities/player.js`（atkSpeedMul）、`src/systems/fx.js`（drawChainSeg）、`src/systems/audio.js`（zap）、`src/systems/combat.js`（攻速计时、hitFlash 衰减、chainSeg 渲染、updateChainQueue 调用）、`src/dungeon/scene.js`（updateChainQueue、hitFlash 衰减+闪白渲染、chainSeg 渲染、攻速计时、升级天赋同步+公告）、`src/game.js`（talentBanner+渲染+tick、announceTalentAdvance、启动天赋同步提示、updateGems 公告、updateChainQueue 调用）、`src/data/zh-CN.js`（talentAdvance/talentSynced/rapidCombo）、`tests/talent-chain-speed.test.mjs`（新增 9 条）、`tests/characters.test.mjs`/`tests/summon-design.test.mjs`/`tests/skill-zones.test.mjs`（适配天赋档位新模型）。
- 验收清单：
  - [x] 法师 4→5 级天赋升 Lv.2、14→15 级升 Lv.3，伤害/频率/弹体数真实提升；三角色均适用
  - [x] 连锁闪电每段跳跃生成特效实体（chainSeg 逐跳、延迟传播、一帧不结算、亮度粗细递减、落点光爆、闪白、暴击描边飘字、zap 音效）
  - [x] 精灵升阶提升召唤物弓箭伤害与频率，召唤物继承等级恒 1
  - [x] 旧存档残留天赋等级钳制到档位并启动提示「天赋等级已同步」
  - [x] 急速连击可升 3 级、攻速 +36%、武器攻击间隔真实缩短（/1.36）、角色技能冷却不变、三池可抽取
  - [x] node --test 392/392 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：连锁闪电命中 Boss 时走 applyHit 的 Boss 路径（伤害正确），但 hitFlash 闪白渲染仅接入普通怪物 drawMonster，Boss 不闪白；幸存（playing）模式敌人闪白衰减已接入但渲染未加白色覆盖层（主模式地牢已接入）；天赋档位为派生值，旧存档的手动天赋等级在启动同步时被钳制（符合「禁止高于档位残留」）；急速连击只压缩武器/光环攻击间隔，不压缩触发类技能内部冷却与角色主动技冷却。

## 49. 趣味性内容包：房间事件 + 词缀池 + 连斩 + 小成就 + 宝箱重掷 + 龙台词 + 聊天框（2026-12-27 追加）
### 第 1 阶段：纯加法七项（不改动既有系统语义，无剧情系统）
- 范围：①房间随机事件：每层清怪开门后（非 Boss 层）随机 1 个事件，小窗展示不阻断移动、每层一次不可反悔——神秘商人（金币换装备：金币不足/装备栏满时提示且可重试，成交后事件消失）、诅咒祭坛（献出当前生命 10% 换 6 秒攻速 +35%， altarBuff 乘入武器计时）、游荡宝箱怪（追踪玩家但不攻击，击杀掉额外经验 40 且不掉装备，走 killRecord 专用分支）。②怪物词缀池 MONSTER_AFFIX_POOL（与 elite 词缀/巨型怪技能独立叠加，第 2 层起 16% 概率，权重/数值/颜色全配置驱动）：迅捷（移速 ×1.3）、护盾（首次受击完全免疫并破碎飘字）、分裂（死亡裂 2 只 30% 血小怪）、燃烧（死亡留火焰区域每秒 5 伤害 3.5 秒）、冰霜（命中玩家减速 45% 1.6 秒）；渲染为词缀色描边环 + 头顶中文名（与 elite 白环并存时错位排列），F3 调试行显示最近词缀怪。③连斩：3 秒窗口叠层，10/25/50 分别触发小幅移速 +12%（4 秒）/金币雨 +25/3 秒子弹时间（敌人移速 ×0.5、玩家不变），断连清零且奖励可随新连斩重新触发；HUD 右上显示金币与连斩数 + 倒计时条。④局内小成就（纯反馈不加属性，复用轻提示通道）：首杀巨型怪/无伤过一层（floorDamageTaken 含直击/毒池/灼烧）/凑齐 4 件羁绊/达成 15 级天赋/击败第一条龙，每局各一次。⑤宝箱重掷：三选一面板下方新增「重掷（本层剩 1 次）」按钮，弃当前 3 件按当前层稀有度权重重新生成，每层 1 次，Boss 层灰显禁用并提示，宝箱仍一次性开启后销毁。⑥三条飞龙各 3 句中文挑衅台词：进入 Boss 层随机 1 句（同龙不连续重复），在既有入场公告播完后经轻提示通道追加显示，不改公告演出/每句时长/暂停/Boss 状态机。⑦左下角可折叠小聊天框：3~5 行短句、半透明、点击图标折叠/展开、不遮挡 HUD/技能栏/不抢焦点/不阻断移动；短句来源角色自言自语/召唤物吐槽/怪物与龙旁白/事件旁白/系统拟人化，按角色与场景随机、短期（6 条窗口）不重复；纯表现层不写存档。⑧轻提示通道 LightFx（需求 8/18 共用）：小型条状弹幕，同屏最多 2 条、队列上限 5、自动淡出，尺寸远小于 Boss 公告；成就/连斩奖励/事件/台词/重掷反馈统一走该通道。金币为新增轻量货币（击杀 base 2/精英 +3/巨型 +8，仅局内有效不存档），作为商人交易与金币雨奖励的载体，不改动任何既有掉落来源规则。
- 根因：既有内容偏数值成长、缺少节奏变化与氛围反馈；Boss 公告后无个性台词；宝箱三选一不满意时无补救手段；无低风险的正反馈通道（大字公告滥用会掩盖真正的 Boss 公告）。
- 文件：`src/config.js`（ROOM_EVENT_CONFIG/MONSTER_AFFIX_POOL/COMBO_CONFIG/ACHIEVEMENT_CONFIG/GOLD_CONFIG/CHEST_REROLL_CONFIG/LIGHT_CONFIG/DRAGON_TAUNT_CONFIG）、`src/systems/lightfx.js`（新增：弹幕队列 + 聊天框状态与绘制 + 短期去重）、`src/dungeon/events.js`（新增：rollRoomEvent/rollFunAffix/EVENT_META）、`src/dungeon/scene.js`（gold/light/combo/altarBuff/bulletTime/playerSlow/成就追踪/floorDamageTaken、killRecord 宝箱怪分支与击杀奖励、damageEnemyRecord 护盾免疫、damagePlayer 冰霜减速与承伤统计、updateEnemies 宝箱怪移动与子弹时间、updatePlayer 连斩移速与冰霜、updateWeapons 祭坛攻速、updatePools/updateBurn 承伤统计、宝箱重掷、Boss 台词选择与公告后发射、聊天框环境句、nearestAffixDebug、词缀渲染、renderRoomEvents/renderChestMonster、render 接入 light）、`src/dungeon/floors.js`（rollFunAffixStat、普通/巨型怪 funAffix 挂载、fun 分裂）、`src/ui/hud.js`（金币 + 连斩 HUD）、`src/game.js`（F3 词缀行）、`src/data/zh-CN.js`（funAffix/event/combo/ach/chat/chest.reroll*/hud.gold/hud.combo/dragon.*.tauntLines 全部文案）、`tests/fun-pack.test.mjs`（新增 26 条）、`tests/dungeon-branches.test.mjs`（速度断言适配词缀乘数）。
- 验收清单：
  - [x] 每层清怪后随机 1 事件且仅 1 次；商人金币不足/满栏可重试不消耗；祭坛扣当前生命 10% 并短时攻速；宝箱怪只给经验不掉装备
  - [x] 词缀池第 1 层不出现、第 2 层起按权重挂载；护盾首击免疫后正常结算；分裂子怪无词缀；燃烧留火区；冰霜命中减速玩家；与 elite 词缀叠加显示
  - [x] 连斩 3 秒窗口叠层、10/25/50 奖励各触发一次、断连清零可重新累积；HUD 连斩数 + 倒计时 + 金币
  - [x] 五个成就各触发一次且只走轻提示通道（弹幕 + 飘字 + 聊天框），无任何属性变化；受击后无伤成就不再触发
  - [x] 重掷每层 1 次、重掷后 3 件按当前层权重新生成、Boss 层灰显提示、宝箱一次性销毁规则不变
  - [x] 三条龙台词各 3 句、同龙不连续重复、公告播完后追加、公告时长/暂停/状态机不变
  - [x] 聊天框 3~5 行、可折叠、短期不重复、不遮挡 HUD/技能栏、不写存档
  - [x] 弹幕同屏 ≤2、队列 ≤5、自动淡出、显著小于 Boss 公告
  - [x] node --test 418/418 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：金币为局内轻量货币（不存档、不跨局），商人定价 30 金币约需 15 次普通击杀积累，属体验参数可后续调整；房间事件在第 5 层（Boss 前最后一层）不生成（Boss 层已有宝箱与 Boss 战，避免叠加过载）；挑衅台词选择「公告播完后经弹幕追加」而非并入公告行序列，以严格满足「不改公告时长」；聊天框环境句为定时器驱动（9 秒）+ 事件驱动，无输入焦点概念（游戏本身无文本输入）；词缀池与 elite 词缀独立 roll，同一怪可双词缀（渲染错位、F3 以 + 连接）。

## 50. 商人自由选购商店 + 独立装备栏面板 + 库点击装配回归修复（2026-12-27 追加）
### 第 1 阶段：Bug1 回归修复 / Bug2 满栏拦截删除 / 装备栏面板与右键丢弃 / 商人自由选购
- 范围：①Bug1（§43 修复经 §47「库内单击只读」回归）：恢复库点击装配——selectLib 处理器接回 equipFromLibrary→tryEquip：严格遍历 0~5 找第一个 null 槽（禁用缓存索引/length/旧目标槽，prefer 槽经当前 slots 数组实时校验，undefined/越界回退第一个空槽）→校验同名未重复装配→写入→applyAll 刷新→persist 写回存档；玩家已选中空槽则装入该槽、未选中自动取第一个空槽，两条路径均可用；装配被拒必给中文原因（技能槽已满/该技能已在槽位中/角色技能池不符/天赋技能不可装配/无法装配：技能不存在），禁止静默失败；lastEquipAttempt 重新接线（此前仅被 drawMoveDebug 读取、从未写入的孤儿代码），F3 输出本次装配尝试的目标槽与拒绝原因。卸下确认关闭回调同步完成：槽位显式置 null→cleanupSkillEffects+applyAll 清理 buff/计时器/词条联动→面板与库列表实时刷新→焦点清空（skillUnequip/skillEquipSlot/skillLibSelected/skillUnequipEntered）→persist 写回，不留到下一帧或下次打开面板。②Bug2：删除商人「装备栏满」前置拦截与静默 return——打开商店不再判定装备栏，满栏只影响购买时能否直接装备：满栏时点购买关商店并进入既有满栏替换面板（待购买详情+当前装备栏+替换/放弃，文案 shopPending/shopAbandon/shopAbandoned）；金币在点购买时校验（不足飘「金币不足：需要 {v}」）、替换确认时扣除，放弃/取消不扣。③新增独立装备栏面板：HUD 中文按钮「装备栏」+ 快捷键 B（与技能面板 K 分开，sceneUiBusy 守卫防与替换/拾取/丢弃/商店面板叠加）；面板显示当前装备网格、栏位上限（含加成）、系列羁绊件数与效果、悬停小窗（复用 buildTooltipData/drawTooltip 同一套信息）；可关闭（Esc/B/关闭按钮/点击面板外）。面板内右键任意装备→复用既有装备确认框（「确定丢弃该装备？」、Enter 确认/Esc 取消/按钮可点击/不被短计时器自动关闭/层级高于悬停小窗/不反复重建）→确认后 manager.drop（不落地、不给经验、羁绊立即重算）+悬停状态清空+飘字「已丢弃装备：XX」；右键删除只作用于面板内，HUD 装备栏右键丢弃、地面拾取/放弃、丢弃即消失、满栏替换规则全部不变。④商人改自由选购商店：取消「金币换 1 件随机装备直接塞给玩家」；商店展示 3~4 件可视化商品（MERCHANT_SHOP_CONFIG：minItems/maxItems/minRank/priceByQuality 20/35/55/80），每件显示中文名/稀有度/具体效果/价格/所属系列，悬停完整详情；玩家自由点选购买任意件数（0/1/多件，仅受金币与栏位限制），买下走既有 slots.add+manager.equip 管线（效果激活+羁绊重算），未购买商品关闭商店后直接消失（不落地、不占地面掉落上限、不产生任何地面掉落物）；商店仍为每层随机事件之一、每层触发一次（关闭即消耗事件，选择后不可反悔）、不阻断移动；事件触发规则（rollRoomEvent/spawnRoomEvent/checkFloorCleared）与掉落来源规则零改动。
- 根因：Bug1——§47 的「库内单击只读」改动移除了 updateSkillPanel selectLib 处理器中的 tryEquip 调用，库点击退回纯选中（§43 修复回归），卸下后点库中新技能无任何装配路径；lastEquipAttempt 只读不写，F3 装配调试行永不显示。Bug2——interactRoomEvent 商人分支在交易前检查 slots.isFull 并静默 return（merchantFull 提示），满栏错误阻断「打开商店」本身。
- 文件：`src/config.js`（MERCHANT_SHOP_CONFIG 新增；ROOM_EVENT_CONFIG.types.merchant 移除 goldCost）、`src/data/zh-CN.js`（merchantBought 改「已购买：{name}」、merchant.desc 更新为自由选购、event.shop* 8 键、hud.equipPanelButton、equipment.panelHeading/panelClose/capLabel、skill.rejectExclusive/rejectUnknown、ui.close、campaign.controls 增 B 装备栏；merchantFull 保留为未引用文案键）、`src/core/input.js`（KeyB+consumeEquipPanel+flushFrame 复位）、`src/game.js`（selectLib→equipFromLibrary：tryEquip+prefer 实时校验+lastEquipAttempt+拒绝飘字；skillEquipRejectKey；equipPanel 状态/openEquipPanel/closeEquipPanel/updateEquipPanel（routeDropConfirm 复用）；updateDungeon B 键与 HUD 按钮路由+sceneUiBusy 守卫；render equipPanel 分支；resetRun 增 equipPanelConfirm/lastEquipAttempt）、`src/ui/equipment-ui.js`（equipPanelLayout/drawEquipPanel/hitEquipPanelItem；shopPanelLayout/drawShopPanel；drawReplacePanel 商店文案变体）、`src/ui/hud.js`（equipPanelButtonRect+装备栏按钮绘制，打开态高亮）、`src/dungeon/scene.js`（shop 状态；interactRoomEvent 商人→openShop（删除满栏/金币前置拦截）；openShop/updateShop/buyShopItem/closeShop/renderShop；update 接线（不阻断世界）；updateRoomEventFlow/updateUi 商店守卫；executeReplace/abandonReplace 商店来源支持（field 可空、替换确认扣金币、商店文案）；换层/onRoundStart 清商店；render 接入 renderShop）、`tests/shop-equip-panel.test.mjs`（新增 14 条）、`tests/slot-state.test.mjs`（库点击断言改回装配，恢复 §43 语义）、`tests/fun-pack.test.mjs`（两条商人旧行为用例重写为自由选购商店断言，含满栏可开店+替换面板+放弃回归）。
- 验收清单：
  - [x] 装满 6 槽→确认框卸下→库点击成功装入第一个空槽；连续 5 轮「装满→卸下→装配」不乱序、无残留（终态恰为初始槽序）；确认/取消关闭后旧焦点（skillEquipSlot/skillLibSelected）均清空
  - [x] 已选中空槽时库点击装入该槽（非第一个空槽）；满槽/重复装配拒绝给中文原因（skill.slotFull/skill.alreadyEquipped）且 lastEquipAttempt 记录目标槽与 reason 供 F3 输出
  - [x] 装备栏满时商店正常打开并展示 3~4 件商品（无 merchantFull 拦截、事件未消耗）；点购买触发替换面板（shop 来源、携带价格）、可放弃购买（金币/装备栏/地面掉落全部不变）
  - [x] 「装备栏」按钮与 B 键均可开关面板；Esc/关闭按钮/点击面板外关闭；面板打开期间世界冻结
  - [x] 面板内右键确认后装备消失（不落地、不给经验）、羁绊立即重算（dragon 3→2 失效）、悬停状态清空、飘字「已丢弃装备：XX」；确认框 30 帧不自动关闭、Enter 确认/Esc 取消、右键空槽不弹框
  - [x] 商店可选买 A 不买 B、可买多件（金币精确扣减）、金币不足被拒（提示含所需金额、商品不消耗）、未购商品关闭后消失；商店全程零地面掉落物、掉落来源规则不变（既有 drop-curve/drop-pickup 回归全绿）
  - [x] 商店打开期间世界照常推进（不阻断移动）；商店关闭即消耗事件（每层一次、不可反悔）；换层/回合重置清商店
  - [x] node --test 432/432 全绿（连跑两次稳定）；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：商店关闭即消耗商人事件（打开后未购买也视为一次遭遇，严格满足「每层只触发一次、选择后不可反悔」）；既有 HUD 装备栏右键丢弃保留（要求 12「丢弃规则全部不变」），新增面板右键丢弃仅作用于面板内，两处丢弃共用同一确认框与文案；商店替换时被替换的旧装备按既有满栏替换规则掉落在玩家位置（属替换规则而非商店产出的地面掉落）；金币不足在点购买时校验、替换确认时扣除（面板期间世界冻结、无扣款缺口，放弃/取消不扣款）；装备栏面板仅地牢模式可用（幸存者模式无装备系统，B 键与按钮不响应）；商店商品经 rollChestEquipment 生成（与宝箱同源、按角色池过滤、稀有度下限 minRank=1），价格按品质档配置；event.merchantFull 文案键保留未引用（fun-pack 文案表测试仍断言其可解析）。

## 51. 手机触屏适配：输入映射 + 触屏 UI + 性能降级（2026-12-27 追加）
### 第 1 阶段：触屏输入源 / 摇杆与按钮 / 详情卡 / 安全区与降级 / 发布验证（纯加法，玩法逻辑与数值零改动）
- 范围：①输入抽象层复用：触屏只是新增输入源——摇杆经既有 updateMove 并入 MoveInput（死区 TOUCH_CONFIG.joystickDeadZone=8、方向归一化、量程 joystickRange=60、键鼠摇杆共存摇杆优先）；右「确认」圆钮→confirmFlag（ConfirmInput，E/空格同通道）、「取消」→cancelFlag（CancelInput，Esc 同通道）、「技能」→skillPanelFlag（K 等效）、「暂停」→cancelFlag（Esc 等效）；电脑键鼠路径原样，pointerType/触摸自动启用（首触 touchActive + (pointer: coarse) 预启用）。②右键统一映射长按 400ms（TOUCH_CONFIG.longPressMs 可配置）：updateTouch(dt) 在 game.update 每帧累积按住时长，超阈值在触点置 pointer.rightClicked→既有右键路径原样消费（主动技能位 triggerCharSkill、1~6 槽卸下确认、装备栏丢弃确认、装备面板丢弃确认），不绕过任何二次确认框；屏幕右侧「操作」按钮为长按等效入口：点按武装 operateArmed，下一次轻触目标改为 rightClicked（一次性，取消按钮可解除）。③悬停映射为单击详情卡：触屏单击技能库 chip/装备栏槽/装备面板条目/商店商品→touch-ui.js 详情卡（复用 drawSkillTooltip/buildTooltipData+drawTooltip 同一套信息：名称、稀有度、效果、系列与羁绊件数、等级与下一级预览、商店价格），卡带「装配/购买/丢弃/丢失/取消」按钮（丢弃与装配均转既有确认流程，不绕过）；卡不透明 #0c1016、render 末尾绘制层级最高、不裁剪；单击卡片本身不触发装配/升级/购买；卡外单击或取消关闭；弹窗/详情卡/聊天框/弹幕期间摇杆仍响应（仅既有确认框/暂停面板按原规则暂停世界）。④技能库触摸滑动：拖拽超过 dragThreshold=12 判定为滑动→libScroll 随 dy 增减并钳制（drag.consumed 防误触点击），条目无上限、滚动范围随数据增长、库顶计数常驻（既有绘制不变）；滚动条区域同属视口滑动范围。⑤HUD 触屏化：confirm/cancel/operate 150×64、skillPanel/pause 124×44（全部 ≥44px），equipPanelButton 触屏态 124×48；安全区避让：main.js 以 env(safe-area-inset-*) 探针测量→Input.applySafeInsets（CSS px÷view.scale 转逻辑坐标）→按钮/装备栏按钮随刘海与手势条偏移，resize/orientationchange 重测；竖屏提示文案改「请横屏游玩」（ui.portraitHint，drawOrientationHint 既有钩子，不崩溃）。⑥viewport 增 viewport-fit=cover（index.html 与 build-release 双模板），user-scalable=no/maximum-scale=1/touch-action:none|manipulation 防缩放与下拉刷新（既有保留）。⑦触屏性能降级 TOUCH_CONFIG.touchFx：fxParticleCount ×0.5、pushEffectBounded 上限 min(cap, 300)、applyShake ×0.5（强度降级非关闭）；命中特效、伤害飘字、连锁闪电链、血条反馈、羁绊公告均不受降级影响（不经过这三处或保持原绘制）。⑧F3 调试层触屏模式默认隐藏（debugMove && !touchActive，电脑端不变）。⑨发布：dev 脚本改 node tools/serve.mjs（--host/--port 参数，默认 0.0.0.0:8080，win32 normalize 反斜杠修正 + statSync.isFile 防目录读取崩溃 + handler try/catch 防单请求崩服），dev:py/lan/build:web/verify:web 不变；dist/game.html 仍全内联相对路径，file:// 下 localStorage 走 storage.js 既有 try/catch 内存回退。
- 根因：既有触屏层仅有摇杆状态与 confirm/cancel 按钮矩形（§9 阶段），无长按右键、无详情卡、无滑动滚动、无安全区、无触屏降级、无技能/暂停按钮；win32 下 path.normalize("/") 产生反斜杠导致 serve.mjs 根路径读目录崩溃（本轮修复）。
- 文件：`src/config.js`（TOUCH_CONFIG：longPressMs/joystickDeadZone/joystickRange/dragThreshold/touchFx）、`src/core/input.js`（touch.drag/operateArmed/safeInsets/applySafeInsets；handleTouchButton 增 operate/skillPanel/pause；attachTouch 重写（tap 延迟到 touchend、drag 跟踪、长按候选）；updateTouch(dt)/finishDrag(id)；updateMove 死区量程走配置；模块期 applySafeInsets 初始化按钮矩形）、`src/ui/touch-ui.js`（新增：touchCardLayout/drawTouchCard——详情卡布局/按钮/复用悬停小窗信息渲染）、`src/ui/hud.js`（drawTouchButtons 五按钮+操作武装高亮+确认圆钮；equipPanelButtonRect 触屏 48 高+安全区；drawOrientationHint 改 ui.portraitHint）、`src/game.js`（update 接 Input.updateTouch(dt)+updateTouchCard 前置路由；openTouchCard/closeTouchCard/updateTouchCard（装配/购买/丢弃按钮转既有流程）；updateSkillPanel 触摸滑动滚动+selectLib 触屏开卡；updateDungeon 装备栏槽单击开卡；updateEquipPanel 条目单击开卡；F3 触屏隐藏；render 末尾绘卡）、`src/dungeon/scene.js`（updateShop 触屏商品单击开详情卡，购买经卡上按钮）、`src/systems/fx.js`（fxParticleCount/pushEffectBounded/applyShake 触屏降级）、`src/main.js`（env(safe-area-inset-*) 探针+onResize/orientationchange+(pointer: coarse) 预启用）、`index.html`+`build-release.mjs`（viewport-fit=cover、body touch-action）、`tools/serve.mjs`（新增 node 静态服务器）、`package.json`（dev 改 serve.mjs）、`src/data/zh-CN.js`（ui.portraitHint、touch.* 9 键）、`tests/touch.test.mjs`（新增 8 条）。
- 验收清单：
  - [x] 摇杆产生标准 MoveInput（死区归零、满量程单位向量、对角归一化、超量程钳制），键鼠共存不冲突
  - [x] 长按 400ms 触发既有右键→确认框流程，确认后效果与鼠标右键路径一致（卸下槽位/焦点清空断言）
  - [x] 单击详情卡不触发装配或升级（库 chip 单击开卡、等级与装配不变），卡上装配按钮显式装配成功
  - [x] 技能库滑动滚动范围随数据增长、条目不丢（unlocked 数与槽位不变）、滑动后点击不误触
  - [x] 弹窗/详情卡期间摇杆仍产生移动输入；卡外单击关卡
  - [x] 横竖屏切换/安全区变化无异常：按钮矩形随 insets 偏移、update/render 不抛错、竖屏提示文案可解析
  - [x] 触屏降级：粒子 ×0.5、特效上限 ≤300、震屏 ×0.5；命中特效/飘字/连锁/血条/羁绊公告不经过降级点（既有断言全绿）
  - [x] 操作按钮武装→轻触目标转右键、可解除；confirm/cancel/skillPanel/pause 按钮走既有通道；按钮尺寸全部 ≥44px
  - [x] serve.mjs：根路径→index.html、静态资源 200、目录/缺失→404、单请求异常不崩服；npm run dev -- --host 0.0.0.0 可用
  - [x] node --test 440/440 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK（含无 localStorage file:// 模拟启动）
- 已知限制：聊天框折叠点击位于左半屏，触屏下该区域优先响应摇杆（聊天框仅展示不可折叠，属输入映射取舍）；滚动条「拖动滑块」在触屏下退化为视口滑动（同一滚动语义，不按滑块比例跳位）；长按右键与详情卡单击为互斥手势（按住 ≥400ms 不动=右键，轻触=单击/开卡，移动 >12px=滑动）；详情卡打开时其余点击一律先关卡（同帧不穿透到下层 UI）；触屏降级为配置常量（TOUCH_CONFIG.touchFx），未按帧率二次自适应（既有 fps 自动降级 FX_CONFIG.autoDegrade 仍独立生效）；(pointer: coarse) 预启用使触屏笔记本首帧即显触屏按钮（首触亦启用，二者取或）。

## 52. 横屏引导层 + 触屏键位辨识 + 宝箱三选一触屏修复（2026-12-27 追加）
### 第 1 阶段：竖屏引导 / 按钮分区与图标 / 键位说明层 / 宝箱点选根因修复（纯触屏引导层与输入门控，玩法逻辑零改动）
- 范围：①横屏引导层：竖屏（innerHeight>innerWidth）+ 触屏 + 未-dismissed + 进入游戏前（menu/charSelect）显示全屏不覆盖引导层（drawPortraitGuide，唯一全屏覆盖且不响应摇杆的层，Input.touchBlocked 门控摇杆与触屏按钮）；「切换横屏」按钮→attemptLandscape：依次 requestFullscreen（若可用）→ screen.orientation.lock('landscape')，任一不支持/失败→兜底文案「请开启系统自动旋转并横置手机」+「我已横屏，继续」按钮（点击即 dismissed，不卡死）；成功但 2 秒仍竖屏→兜底（死锁兜底）；orientationchange/resize（main.js onResize）+ 每帧 isPortrait 重算→宽>高自动收起，横屏刷新不重弹；项目无 PWA/manifest（requirement 4 条件项，跳过）。②触屏按钮分区与辨识：固定分区（左下=摇杆区 x<0.42W·y>0.55H，右下=确认/主动/操作/取消，顶部=技能/暂停/装备栏），按钮命中区=可见区且 ≥44px（确认 72×72 主色圆钮+对勾图标、取消 76×48 次级、主动 88×60 独立橙描边+爆发图标、操作 128×60 青描边+时钟图标且直接标注「长按=右键」、技能/暂停 124×44、装备栏 124×48 盾牌图标），暗底亮描边高对比；按钮间、按钮与技能栏、按钮与摇杆区均不重叠（测试断言）；activeSkill 钮复用既有 rightClicked 通道（handleSkillInput 空槽右键→triggerCharSkill），不新增输入事件。③键位说明层：首次进入 playing/dungeon 且触屏且未提示过→半透明层逐项列「摇杆移动/确认/长按=右键/主动技能/装备栏/暂停」+「知道了，不再提示」按钮→写 localStorage cs.touchKeyHintSeen（独立键，不改 storage.js 既有持久化），不重复弹出。④宝箱三选一触屏修复（Bug）：根因=attachTouch 摇杆激活区为整个左半屏（clientX<innerWidth/2），宝箱选项（optionW132·gap24·居中展开）在横屏手机上落于左半→轻触被摇杆劫持而非产生 clicked→选项无法点选（游戏层 clicked&&hover 路由本身完好）。修复：摇杆激活区收窄到左下分区（requirement 6  mandated「左下=移动摇杆」），并新增 Input.worldTargetProbe（game 注入闭包→scene.isChestInteractive：宝箱/三选项/重掷按钮的屏坐标命中）——探针命中时轻触走单击（drag→clicked）而非摇杆，即使落在摇杆区；attachTouch 顺序=touchBlocked 门控→触屏按钮→探针→摇杆区→单击。宝箱确认回调零改动（selectChestOption 既有：另两件 collect 不落地、pickupFromField 拾取事件+羁绊重算、宝箱销毁 chestOpenedFloor 不可再开、飘字 equipment.got「已获得装备：XX」）；重掷后新三件同样可点选；暂停行为不变（updateChestOptions 不阻断世界）。⑤「单击详情卡不装配不升级」边界不变：仅技能库/装备栏面板/商店（§51），宝箱选项单击=确认选择（非查看详情），详情卡拦截不覆盖宝箱。
- 根因：Bug=摇杆激活区（整左半屏）吞掉宝箱选项轻触；引导层此前仅一句横幅（drawOrientationHint）无可操作入口；触屏按钮无图标/分区规范、activeSkill 无独立入口；键位说明缺失。
- 文件：`src/config.js`（TOUCH_CONFIG.joystickZone {xMax:0.42,yMin:0.55}）、`src/data/zh-CN.js`（guide.title/desc/switch/fallback/continue、hint.title/joystick/confirm/operate/active/equip/pause/gotIt、touch.activeLabel、operateLabel 改「长按=右键」）、`src/core/input.js`（touchBlocked/worldTargetProbe 字段；applySafeInsets 新按钮布局 confirm 圆钮/cancel 次级/activeSkill/operate 右下+skillPanel/pause 顶部；handleTouchButton 增 activeSkill→rightClicked；attachTouch 门控重写：touchBlocked→按钮→探针→摇杆区→单击）、`src/ui/hud.js`（drawTouchIcon 矢量图标+TOUCH_BUTTON_COLORS 分区配色+drawTouchButtons 图标/标签/圆钮；装备栏钮触屏态盾牌图标；移除 drawOrientationHint）、`src/ui/touch-ui.js`（portraitGuideLayout/drawPortraitGuide、touchKeyHintLayout/TOUCH_HINT_ITEMS/drawTouchKeyHint）、`src/dungeon/scene.js`（isChestInteractive：chestOptions 选项/重掷 rect、chest 开启 rect 的屏坐标命中）、`src/game.js`（构造器注入 worldTargetProbe+读 cs.touchKeyHintSeen；update 接 touchBlocked/updatePortraitGuide/maybeShowTouchKeyHint/updateTouchKeyHint；isPortrait/portraitGuideVisible（仅 menu/charSelect）/updatePortraitGuide（含 2s 死锁兜底）/attemptLandscape（fs+lock 异步、失败置 fallback）/maybeShowTouchKeyHint/updateTouchKeyHint（持久化））、`src/main.js`（移除旧横幅、render 后绘 drawTouchKeyHint+drawPortraitGuide）、`tests/touch-guide-chest.test.mjs`（新增 5 条）、`tests/touch.test.mjs`（按钮断言适配新布局+activeSkill 路由+引导/提示绘制不抛错）。
- 验收清单：
  - [x] 竖屏启动显示引导层+「切换横屏」；锁失败兜底「请开启系统自动旋转并横置手机」+「我已横屏，继续」可关闭；横屏自动收起且不重弹
  - [x] 引导层为唯一全屏覆盖且不响应摇杆层；进入游戏后弹窗/详情卡/弹幕/聊天框期间摇杆仍可用（既有规则不变）
  - [x] 触屏按钮中文标签+矢量图标、分区固定不重叠、命中区=可见区且 ≥44px；activeSkill 复用 rightClicked 不新增输入事件
  - [x] 键位说明层首次进入显示、逐项说明、「知道了，不再提示」写本地存档不重弹
  - [x] 宝箱选项落于摇杆区时轻触经探针走单击→选中入栏、另两件消失不落地、面板关闭、宝箱不可再开、飘字「已获得装备：XX」；重掷后新三件同样可选；Boss 层重掷禁用（既有 fun-pack 断言）
  - [x] 技能库单击仍不装配不升级、长按仍触发既有确认框、弹窗期间摇杆可用（既有 touch 断言）
  - [x] node --test 445/445 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：摇杆激活区由整左半屏收窄为左下分区（requirement 6 mandated，非 §17 禁止的 MoveInput 输出改动），左半屏中上部轻触不再激活摇杆而转为单击/滑动——此为宝箱修复的必要边界调整；位于左下摇杆区内的分支/门/房间事件轻触仍可能被摇杆劫持（探针仅覆盖宝箱流程，属范围内取舍）；引导层仅 menu/charSelect 显示，游戏中途转竖屏不弹引导（游戏继续 letterbox 运行）；键位说明层与详情卡居中区域存在一次性重叠（说明层绘于最上、按钮先路由）；cs.touchKeyHintSeen 为独立 localStorage 键（未改 storage.js 既有持久化链）；项目无 PWA/manifest，orientation:landscape 增强项不适用。

## 53. 手机触屏三问题修复：选项即时触发 / 横屏锁续期 / 触控延迟测量（2026-12-28 追加）

### 第 1 阶段：触屏事件派发分区 + 横屏锁续期 + F3 延迟行（仅改触屏派发/命中判定/锁续期，玩法逻辑与既有输入映射语义零改动）
- 范围：①选项类目标 pointerdown 即时触发：新增 Input.zoneProbe（game 构造器注入闭包→game.computeGestureZone，返回 "option"/"rightclick"/null，取代 §52 仅覆盖宝箱的 worldTargetProbe），attachTouch 派发顺序=touchBlocked 门控→触屏按钮→zoneProbe→摇杆区→drag；zoneProbe 命中 "option"（竖屏引导按钮/键位提示按钮/详情卡按钮/暂停面板与回首页确认/选卡面板/卸装确认/技能装备提示/拾取-替换-放弃确认/替换面板/商店商品/宝箱三选一项与重掷按钮及宝箱本体）时 pointerdown 同帧置 pointer.clicked 且不创建 drag——无 400ms 长按、无 12px 位移门槛、不被摇杆劫持；命中 "rightclick"（技能栏槽位/主动技能 chip/装备栏槽位）时创建 drag 且 longPress:true，保留既有长按 400ms=右键语义；世界区 drag longPress:false；updateTouch 仅对 longPress:true 的 drag 累积长按。computeGestureZone 判定顺序：顶层覆盖物→场景模态（装备提示/确认框/替换面板/商店）→isChestInteractive→装备栏 rightclick（地牢限定，依赖 scene.manager）→技能栏 rightclick（游戏级，playing/dungeon 两模式均可用，本轮移出地牢守卫）→null；宝箱命中委托 scene.isChestInteractive(lx,ly)（内部已 screenToWorld 转换，rect 为世界坐标）。②横屏锁续期：新增 game.lockLandscape()（screen.orientation.lock，Promise 化）与 relockLandscape()（仅续锁，不主动 requestFullscreen，避免非手势上下文弹窗拦截）；main.js visibilitychange（回前台）与 fullscreenchange 调 relockLandscape——浏览器在前台/全屏变化时释放方向锁导致自动回竖屏；attemptLandscape 的 lock 失败时手势内重试一次；fs 与 lock 任一失败→既有兜底文案与竖屏引导；全程不调用 unlock/exitFullscreen/lock('portrait')，绝不强制竖屏。③触控延迟测量：Input.markPress() 在任一触屏按钮命中时记录 touchPressAt/touchPressMeasured=false；game.update 首帧测量 lastPressLatency=performance.now()-touchPressAt（一次性）；F3 调试行新增 `touch->frame X.Xms`（y=700，仅 touchActive 且已测量时显示，ASCII 不算文案）。
- 根因：①选项类目标原先在 touchend（finishDrag）才置 pointer.clicked，需「干净轻触」（无位移、不按满 400ms）→响应慢、需按多次，且左半屏摇杆区曾劫持宝箱选项轻触（§52 已收窄分区但探针仅覆盖宝箱）；②浏览器在 visibility/fullscreen 变化时释放 screen.orientation 锁→手机自动切回竖屏；③触控按下→帧处理无测量点，无法验证「反应过长」是否修复。
- 文件：`src/core/input.js`（worldTargetProbe→zoneProbe；attachTouch 分区派发重写；updateTouch longPress 门控；markPress/touchPressAt/touchPressMeasured/lastPressLatency 字段）、`src/game.js`（构造器注入 zoneProbe；computeGestureZone 分区判定；lockLandscape/relockLandscape；attemptLandscape 一次重试；update 延迟测量；drawMoveDebug touch->frame 行；移除 chestOptionLayout 导入）、`src/main.js`（visibilitychange/fullscreenchange→relockLandscape；orientationchange 仍走 onResize）、`tests/touch.test.mjs`（长按用例伪造 drag 补 longPress:true）、`tests/touch-guide-chest.test.mjs`（改用 zoneProbe+pointerdown 即触发断言，resetInput 后重注入探针）、`tests/touch-gesture.test.mjs`（新增 5 条）。
- 验收清单：
  - [x] req15：HUD 按钮 pointerdown 同帧触发无延迟；命中区=可见区且 ≥44px；resize/orientationchange 后一致；无手势要求；连点 10 次全部命中
  - [x] req16：横屏锁成功/降级均不强制竖屏；前台与全屏变化 relock 续期；引导仅用户竖屏显示；锁失败走兜底文案
  - [x] req17：宝箱三选一 pointerdown 同帧选中，不受 400ms/12px 影响；选项面板内禁长按；商店商品→详情卡→购买按钮均 pointerdown；rightclick 区（技能栏/装备栏）保留长按
  - [x] F3 touch->frame 延迟行；摇杆拖拽仍产生归一化 MoveInput（既有断言全绿）；resetInput 后探针需重注入的测试坑已在用例中处理
  - [x] node --test 450/450 全绿；SCAN CLEAN；SMOKE OK；build:web OK；verify:web OK
- 已知限制：命中判定仍用视口派生逻辑坐标（toLogical+applySafeInsets，resize/orientationchange 重算），与视口命中等价且无陈旧坐标漂移；「地面装备放弃」解释为既有 pickupConfirm 的「放弃」按钮（归入 option 即时触发），未新增地面掉落长按行为；attemptLandscape 中 fs 与 lock 任一失败即兜底（按需求「任一不支持或失败」字面执行）；同帧多次按压折叠为布尔标志（sub-frame 延迟不可测）；左下摇杆区内分支/门/房间事件仍可被摇杆劫持（zoneProbe 不覆盖，§52 取舍不变）；relockLandscape 仅续锁不主动 requestFullscreen（非手势上下文调用会被浏览器拒绝并可能弹窗）。

## 54. 双 Bug 修复 + 拾取过滤器 + 触屏显式按钮 + 龙强度/后期难度（2026-12-28 追加）

### 第 1 阶段：Bug1 Boss 技能掉落 / Bug2 特效残留 / 拾取过滤器 / 触屏改造 / 龙强度（仅改 Boss 掉落配置、特效生命周期、拾取过滤器、触屏按钮与文案、触摸事件层、Boss 与后期难度配置相关文件）
- 范围：①Bug1 统一掉落入口：config 新增 BOSS_SKILL_DROPS（ember→dragonFlame、frost→dragonScale；shadow 无）+ bossSkillDropForRound；campaign BOSS_DEFEATED 载荷加 dragonId；scene.onBossDefeated 调 skills.grantBossSkill——未解锁则 unlock 直接入库（库无容量上限，永不因容量消失）+ 飘字「已解锁技能：XX」+ 粒子入库特效；已解锁走 gainSkill 只升等级不新增条目（同名规则）；删除 bossCardsOffered「仅首次击败」标志与 openBossCardSelect/bossCardPool（Boss 三选一整体移除）；mirror 持久化新增 bossSkills 记录，restoreSlots 检测：旧存档（无 bossSkills 字段）或记录在库中缺失 → bossSkillLostReport → 开局飘字「历史 Boss 技能数据已丢失」（不补发、不静默）；第 3 条龙击败直接通关不掉技能。②Bug2 特效残留：scene 新增 roomInstance/bossInstance 实例号（切层/onRoundStart/onBossEnter 递增）+ clearTransientFx（effects/particles/floaters/zones/enemyPools/enemyShots/bossAttacks/bondFx/bondAnnounce/burn 统一清空，切层/死亡/通关调用；resetRun 补清 playing 态 effects/particles/floaters）+ validateFxRooms 每帧校验（惰性 stamp room、跨实例强制移除、非有限 life/t 移除）；safeLife 兜底（毒池/预警/幻影/技能区域/特效 life 异常值→配置默认）。排查结论：无 NaN/无限时长路径（dt 恒正、无循环特效），残留根因是切层不清容器 + 无房间归属校验。③拾取过滤器：新 settings-ui.js 设置面板（菜单/暂停面板入口，门槛 全部/稀有及以上/史诗及以上，默认全部，cs.groundFilter 持久化）；scene.isFilteredDrop 动态判定（品质 rank < 门槛 rank 且未交互：cd<=0 且不在 pickupConfirm 中）；低于门槛的地面装备以半透明缩略图标渲染（品质色圆+白环，alpha 0.45），触碰即 field.collect + LightFx 轻提示「已过滤：XX」（不弹面板/不阻断移动/不给经验/不触发羁绊）；门槛变更即时生效；不影响掉落生成、Boss 必掉（自动收取）、宝箱三选一、商店、满栏替换、战斗禁拾、装备系列/角色专属。④触屏：删除长按计时器/longPress 字段/「长按=右键」文案（operateLabel→「右键」、hint 改点按语义）；技能栏槽位与技能面板槽位新增「⋯」按钮（44×44，命中=可见区）→ 既有卸装确认框；装备面板条目新增「删除」按钮 → 既有丢弃确认框；地面装备放弃=pickupConfirm 既有「放弃」按钮（option 区即时点按）；主动技能=既有「技能」按钮单击（rightClicked 通道）；触屏事件改为队列累积（start/move 入队、updateTouch 每帧一次消费；end/cancel 立即归零并移除同 id 队列事件防粘住）；pointercancel/blur 立即清摇杆/拖拽/按下态；摇杆与按钮独立 pointerId 互不抢占，第三指不干扰；命中区=可见区+hitPad(6) 且 ≥hitMin(56)（touchHitRects 与可见区分离，按钮绘制用可见区）；按下态高亮+缩放反馈；navigator.vibrate(10ms) 可配置（TOUCH_CONFIG.vibrateMs，0=关）；main.js toLogical 用 canvas.getBoundingClientRect 修正；html/body/canvas touch-action:none + overscroll-behavior:none + user-select:none + -webkit-touch-callout:none（index.html 与 build-release.mjs 同步）。⑤改名：zh-CN「主动」→「技能」（touch.activeLabel/skill.activeTitle/hud.activeCd/hint.active 全表无「主动」残留）。⑥龙强度/后期难度：DRAGON_ROUND_CONFIG（rateMul 1/1.2/1.45、densityMul 1/1.25/1.5、telegraphMul 1/0.92/0.85）+ TELEGRAPH_FLOOR 1.2（所有龙技预警 max(基础×倍率, 下限)，弹幕密度 scaling：fireRain marks/幻影数量 round(基础×densityMul)）；PHASE2_ROUND_CONFIG 第二命逐轮 dmgBonus 30%/45%/60%（dmgMul 1.3/1.45/1.6）、attackCdMul 0.75/0.62/0.5、cdMul 0.75/0.65/0.55（_wakeBoss 配置驱动；移除 onBossWake 的 b.dmg 二次乘 phase2.dmgMul，近战伤害改 b.dmg×dmgMul 单次应用，技能伤害不再双重放大）；BOSS_ASSIST_CONFIG 第 2/3 轮 Boss 层助战（minions 5/6 + 带词缀巨型怪 1/2，巨型怪属性走 giantStatMul 配置、必带池词缀）；GIANT_CONFIG.segments 新增 cooldownMul（1/0.85/0.7）与 affixCount（1/1/2）——11~15 层巨型怪保底 2 条既有池加权词缀（funAffix+funAffix2，不重复、终止性兜底），巨型怪技能冷却 ×cooldownMul；DRAGON_PHASE_SKILL + PHASE_SKILL_THRESHOLDS：第一条命血量 50%/25% 各触发一次阶段转换技（bossAttacks kind phaseSkill，预警 ≥ 下限，全屏伤害 b.dmg×damageMul×dmgMul，frost 附加减速；仅 active 态触发、倒地期间不追加、苏醒清空不冲突）；F3 调试行 dragon rN id dmg× rate× dens× ph50/ph25 tfloor（scene.bossDebugInfo）。
- 根因：Bug1——bossCardsOffered 标志使 Boss 三选一仅首次击败触发，且掉落走卡池而非必掉入库；Bug2——切层仅重置部分容器（effects/particles/floaters/zones/pools/bossAttacks/bondFx/burn 不清），无房间归属校验与时长兜底；触屏——长按计时依赖「干净按住」语义慢且不可靠。
- 文件：`src/config.js`（BOSS_SKILL_DROPS/bossSkillDropForRound、DRAGON_ROUND_CONFIG/TELEGRAPH_FLOOR/PHASE2_ROUND_CONFIG/DRAGON_PHASE_SKILL/BOSS_ASSIST_CONFIG、GIANT segments cooldownMul/affixCount、GROUND_FILTER_*、TOUCH_CONFIG hitPad/hitMin/vibrateMs、删 longPressMs）、`src/data/zh-CN.js`（主动→技能改名 + skill.bossUnlock/boss.bossSkillLost/equipment.filtered/equipment.deleteLabel/settings.*/menu.settings/dragon.*.phaseSkill/boss.phaseSkill）、`src/core/storage.js`（loadGroundFilter/saveGroundFilter）、`src/systems/skills.js`（grantBossSkill/bossSkills 记录/persist/restoreSlots 丢失检测）、`src/dungeon/campaign.js`（dragonId 载荷、_wakeBoss 逐轮第二命配置）、`src/dungeon/scene.js`（roomInstance/bossInstance/clearTransientFx/validateFxRooms/safeLife、grantBossSkillDrop、checkPhaseSkill/spawnPhaseSkill、startDragonAttack 轮次倍率+预警下限、spawnBossMinions 助战、updateDrops/renderDrops/isFilteredDrop、funAffix2 消费点、bossDebugInfo）、`src/dungeon/floors.js`（11~15 层双词缀+skillCdMul）、`src/systems/skill-effects.js`（zoneLifeOf 兜底）、`src/core/input.js`（事件队列/去长按/pointercancel/命中扩边/按下态/震动）、`src/ui/hud.js`（按下态渲染、equipPanelButtonHitRect）、`src/ui/skill-ui.js`（⋯ 按钮×2 处）、`src/ui/equipment-ui.js`（删除按钮）、`src/ui/settings-ui.js`（新）、`src/ui/overlays.js`+`src/ui/dungeon-ui.js`（设置入口按钮）、`src/game.js`（settingsOpen 路由/render 包装、bossCards 移除、⋯/删除路由、F3 dragon 行、resetRun 清 FX、bossSkillLost 提示）、`src/main.js`（rect 修正）、`index.html`+`build-release.mjs`（CSS）、`tools/verify-dist.mjs`（canvas 桩补 getBoundingClientRect）、tests（新增 boss-fixes/ground-filter/touch-exp/dragon-rounds 四文件 18 条；适配 touch/touch-gesture/touch-guide-chest/skill-pools）。
- 验收清单：
  - [x] req34：龙 1/2 必掉专属技能入库+中文提示+入库特效；龙 3 不掉直接通关；无「未放到技能库」文案；旧存档丢失提示不补发；切层无上一房特效/地面区域；特效时长均有限正数
  - [x] req35：史诗门槛下稀有装备触碰即消失（无面板/不阻断/无经验/无羁绊/轻提示）；巨型怪掉落照常生成；Boss 必掉自动收取；宝箱三选一不受影响；关闭恢复；门槛即时生效；持久化校验
  - [x] req36/37：长按不再触发任何效果；四处显式按钮走既有确认框且效果一致；「主动」全部显示「技能」；事件队列不丢；pointercancel 归零；双 pointerId 独立；resize 后命中区⊇可见区≥56/可见≥44；弹窗期间摇杆可用
  - [x] req38：三轮强度单调递增；预警≥1.2s 下限；第二命 30%/45%/60% 逐轮放大；2/3 轮助战怪正确生成；11~15 层巨型怪 2 词缀+冷却缩短；50%/25% 阶段技带预警触发且不与倒地/苏醒冲突；既有断言全绿
  - [x] node --test 468/468；SCAN 0 命中；SMOKE OK；build:web OK；verify:web OK
- 已知限制：阶段转换技仅在第一条命血条 50%/25% 触发（第二条命血条不再触发，「各触发一次」按需求字面执行）；hp 一次性跌破 25%（爆发伤害）时 50% 与 25% 同帧各触发一次属预期；技能栏 1-2 号槽的「⋯」按钮几何上位于左下摇杆区内，但 rightclick 分区路由保证点按不被摇杆劫持；「地面装备放弃」沿用 pickupConfirm 既有「放弃」按钮（未新增独立按钮）；装备面板「删除」按钮与条目文本在长名称时视觉相邻（按钮后绘覆盖）；第二命伤害归一化（移除 onBossWake 二次乘算）使技能伤害不再双重放大——数值较旧版下降，属需求 27 配置驱动的预期变化；旧存档（无 bossSkills 字段）升级后首次开局会看到一次「历史 Boss 技能数据已丢失」提示（不得静默的直接推论）；phaseSkill 全屏伤害无安全区（预警≥下限保证可反应，非秒杀）。