# 音乐授权清单 LICENSES

收录原则：**只收 CC0 或免署名可商用授权**；CC BY（需署名）曲目单独标记并在选曲界面显示署名。

| 曲目 | 作者 | 来源 | 授权 | 备注 |
|---|---|---|---|---|
| 小星星 (twinkle.mp3) | Traditional | 公有领域旋律 | CC0 | 占位槽，mp3 缺失时合成兜底 |
| 欢乐颂 (ode.mp3) | Traditional | 公有领域旋律 | CC0 | 占位槽，mp3 缺失时合成兜底 |
| 致爱丽丝·片段 (elise.mp3) | Beethoven | 公有领域作品 | CC0 | 占位槽，mp3 缺失时合成兜底 |

当前 `assets/music/` 暂无 mp3：游戏走合成兜底照常可玩（AudioEngine 控制台提示）。
放入 mp3 后无需改代码，相对路径 `assets/music/<name>.mp3` 自动生效。

新增曲目流程：
1. 确认授权为 CC0 / 免署名可商用（CC BY 需在 manifest 标 `"license": "CC BY"` 并填 author 署名）；
2. mp3 放入 `assets/music/`；
3. `node tools/genchart.js assets/music/<name>.mp3 [--bpm 120]` 生成谱面到 `assets/charts/`；
4. 在 `assets/charts/manifest.json` 手动补一行曲目信息。