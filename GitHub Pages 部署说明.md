# GitHub Pages 部署说明

本项目为纯前端 HTML5 游戏（原生 ES 模块 + Canvas，无后端、无数据库、无 API 密钥），
部署到 GitHub Pages 只需静态托管仓库文件，无需任何构建产物上传（Pages 直接服务仓库根目录）。

---

## 一、部署前确认

1. 仓库内应包含（纳入版本控制）：
   - `index.html`（入口，`<script type="module" src="./src/main.js">`，相对路径）
   - `src/` 全部源码（模块间 import 均为 `./xxx` / `../xxx` 相对路径，子目录部署 `/仓库名/` 下可正常解析）
   - `package.json`、`package-lock.json`、`build-release.mjs`、`tools/`、`tests/`
2. 不应包含：`node_modules/`、`dist/`、`*.log`、`.DS_Store`、`.env` 等本地文件（已由 `.gitignore` 忽略）。
3. 全部资源引用均为相对路径（`./xxx`），无 `/` 开头的绝对路径，无 fetch 外部资源。

## 二、部署步骤

1. **建仓库**：在 GitHub 网页端 New repository，名称 `card-survivors`（即 `nzq127/card-survivors`），选 Public，**不要**初始化 README/.gitignore（避免冲突）。
2. **本地初始化并推送**（在 `游戏` 文件夹内执行）：
   ```powershell
   git init
   git add .
   git commit -m "card survivors: initial release"
   git branch -M main
   git remote add origin https://github.com/nzq127/card-survivors.git
   git push -u origin main
   ```
3. **开启 Pages**：仓库网页 → Settings → Pages →
   - Source 选择 **Deploy from a branch**
   - Branch 选择 **main**，目录选择 **/ (root)** → Save
4. **等待 1~3 分钟**：Actions 页出现 `pages build and deployment` 完成标志后生效。
5. **访问**：`https://nzq127.github.io/card-survivors/`
   - 仓库名即 URL 子路径（`/card-survivors/`），ES 模块相对 import 自动正确，无需额外配置。
6. （可选）离线分发备份：本地执行 `npm run build:web`，生成 `dist/game.html` 单文件
   （JS/CSS 全内联、无外部资源），双击（file://）即可游玩。

## 三、常见故障排查表

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| 白屏（无报错或报模块 404） | 分支/目录选错（Pages 未指向 main / root）；或 index.html 不在仓库根 | Settings→Pages 确认 Source=Deploy from a branch、Branch=main、目录=/ (root)；确认 index.html 在仓库根目录 |
| 资源 404（js/css 加载失败） | 资源用了 `/` 开头绝对路径，子目录部署解析到域名根 | 全部改为 `./xxx` 相对路径（本项目已统一）；检查浏览器 Network 面板失败请求的 URL 前缀 |
| ES 模块 MIME/解析错误 | 服务器返回的 Content-Type 非 JS（少见） | GitHub Pages 默认正确；若自建服务器需保证 `.js` 为 `text/javascript` |
| 改动后页面仍是旧版 | 浏览器/CDN 缓存未刷新 | 强制刷新（Ctrl+F5 / Ctrl+Shift+R），或无痕窗口访问；等待 Pages 重新部署完成（Actions 绿勾） |
| 404 整页 | 仓库名拼错、仓库私有、Pages 未启用 | 核对 URL 中的用户名/仓库名；确认仓库 Public 或已为 Pages 付费计划开私有 Pages；确认 Settings→Pages 已保存 |
| 双击 dist/game.html 白屏 | 用了旧构建或未内联资源 | 重新 `npm run build:web`；确认 dist/game.html 内为内联 `<script>` 且无外部 `src=`/`href=` 引用 |
| file:// 下最佳成绩不保存 | 浏览器限制 file:// 的 localStorage | 属预期降级：游戏会内存存档并提示「存档不可用：最佳成绩仅保存在内存中」；https 部署下正常保存 |

## 四、部署后验收

- 打开 Pages URL 能看到首屏菜单（中文标题「卡牌幸存者」）。
- 开始游戏/地牢模式可操作，HUD 为中文（血量/等级/时间/击杀）。
- 打完一层（地牢模式清完一波怪）无报错。
- 刷新页面后最佳存活时间保留（https 环境 localStorage 正常）。