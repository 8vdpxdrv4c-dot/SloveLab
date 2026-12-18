# SolveLab · K12 解题 3D 试卷演示

开题直接看到教室木桌上的试卷，移入鼠标可用扫描镜阅读。点击同一张试卷后展开 3D 模型和分步讲解。浏览器后退回到只展示桌上试卷的开场。

## 演示截图

**试卷预览**

![木桌上的音乐喷泉试卷，原题与电路及电压图并排显示](demos/screenshots/paper-preview.jpg)

| 木桶里的水有多深（分数应用） | 豆浆机零件的生产安排（列方程） |
| :---: | :---: |
| ![木桶截面、水位与分段铁棒立体模型](demos/screenshots/rod-depth.png) | ![豆浆机、零件模型与生产数量方程的同步讲解](demos/screenshots/soymilk-parts.png) |
| **音乐喷泉何时喷水（二维亚克力图线）** | **公垂线段 · 投影法（立体几何）** |
| ![透明亚克力条电压图与逐步计算喷水时间](demos/screenshots/musical-fountain.jpg) | ![火柴棱边、空间辅助线和公垂线段的几何讲解](demos/screenshots/skew-projection.jpg) |

## 安装 SolveLab

把下面这句话发给 Codex 即可安装。

> 帮我安装这个万能解题SKILL [https://github.com/8vdpxdrv4c-dot/SloveLab](https://github.com/8vdpxdrv4c-dot/SloveLab)

## Demo 题库

**[打开 SolveLab 在线题库](https://8vdpxdrv4c-dot.github.io/SloveLab/)**

题库收录 19 道示例题。可以按学科浏览试卷，也可以点击下方题目直达动画讲解。

### 数学

- [平面图形翻折与二面角](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-gaokao-2024-ii-17&view=demo)
- [笔记本电脑连续打折](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-laptop-successive-discounts&view=demo)
- [弯道追及 · 方程法](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-road-pursuit-equation&view=demo)
- [弯道上的追及问题](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-road-pursuit&view=demo)
- [木桶里的水有多深？（方程法）](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-rod-depth-equation&view=demo)
- [木桶里的水有多深？](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-rod-depth&view=demo)
- [圆锥侧面积与线面平行](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-shanghai-2025-cone&view=demo)
- [异面直线的距离](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-skew-lines&view=demo)
- [公垂线段 · 投影法](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-skew-projection&view=demo)
- [豆浆机零件的生产安排](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=math-soymilk-parts&view=demo)

### 物理

- [磁场中的滑动导体棒](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=physics-induction-rail&view=demo)
- [音乐喷泉何时喷水？](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=physics-musical-fountain&view=demo)
- [竖直圆轨道的临界高度](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=physics-vertical-loop&view=demo)

### 化学

- [镁铝合金与盐酸](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=chemistry-alloy-hydrogen&view=demo)
- [合成氨的平衡常数](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=chemistry-ammonia-equilibrium&view=demo)
- [弹性玩具的成分与检验](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=chemistry-sebs-paraffin-toy&view=demo)

### 生物

- [两对等位基因控制花色](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=biology-flower-cross&view=demo)
- [叶片每小时净积累多少葡萄糖](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=biology-leaf-glucose&view=demo)

### 编程与算法

- [二分找首个匹配](https://8vdpxdrv4c-dot.github.io/SloveLab/engine/index.html?data=cs-binary-search-first&view=demo)

## 题库站点

```bash
python scripts/question_bank.py
```

打开 [本机题库](http://127.0.0.1:8790/)，按学科浏览题目。点击题名打开试卷，再点击试卷进入讲解。单题地址加 `?view=demo` 可直达讲解。新建题库从空库开始，收录确认提交的题目。

站点使用 Python 标准库和 SQLite，数据保存在用户目录的 `.solvelab/questions.sqlite3`。启动时可以用 `SOLVELAB_DATA_DIR` 指定数据目录。

## 在线拍照解题

从题库右侧的「我要解题」进入 `/solve`。手机可拍照或选图，电脑可粘贴和拖放截图，也能输入文字。提交后，服务端读取 SolveLab 的分步教学指南，调用支持图片的模型，校验讲解和作图数据，最后用现有试卷引擎生成独立链接。原图不写入数据库。生成成功的题目和讲解会公开收录到题库中，提交前请移除个人信息。点击「在题库中查看」可定位到刚生成的题目。

服务器使用 `SOLVELAB_OPENAI_API_KEY`、`SOLVELAB_OPENAI_BASE_URL` 和 `SOLVELAB_OPENAI_MODEL`。也可配置数据目录内的 `solver.json`。详见[部署说明](references/deployment.md)。没有密钥时仍可浏览题库和下载技能包。

- `GET /api/solve` 查看当前 IP 的剩余次数、正在生成的数量和服务配置状态。
- `POST /api/solve` 提交 JSON。可提供 `text`（最多 4000 字）和 `image`（JPEG、PNG 或 WebP 的 Base64 data URL）中的一项或两项。成功时返回 201、题名、识别的题干和带挂载前缀的 `url`。
- `GET /solutions/<随机编号>` 打开互动讲解，可加 `?view=demo`。每 IP 累计成功两次后，继续提交会返回 429。重复打开不限次。
- `GET /SolveLab.zip` 下载已打包的技能。在线目录和离线目录共用模板，仅在线目录传入解题入口。

用 `python -m unittest discover -s tests -v` 检查接口、并发和持久化。运行 `node tests/solve-browser.mjs` 检查交互，需要安装 Playwright 和 Chromium，也可用 `CHROME_PATH` 指定本机 Chrome。两组测试都使用临时数据库，无需模型密钥。

## 确认后生成分享链接

技能先生成并交付离线页面，再询问「要生成可以分享访问的链接吗？」。收到当前题目的明确同意后，用已生成的 JSON 和构件发布一次。

```bash
python scripts/solvelab_publish.py examples/my-problem.json
```

新写的构件仍按原流程在 `BUILDERS` 中注册，供离线页面使用。发布时把构件入口和导出名一并传入。其他本题专用 JS 可以继续追加 `--component`，文件放在同一目录并用相对路径导入。

```bash
python scripts/solvelab_publish.py examples/my-problem.json --component engine/js/components/my-problem.js --builder buildMyProblem
```

发布成功后输出单题链接。默认的 `127.0.0.1` 链接仅供本机访问。需要向他人分享时，用 `SOLVELAB_URL` 和 `SOLVELAB_TOKEN` 指定对方可访问的题库地址及其令牌。站点默认在数据目录生成 `api-token`。

### API

- `GET /api/problems` 返回题目 JSON 列表。
- `GET /api/problems/{id}` 返回题目 JSON 与专用构件源码。
- `POST /api/problems` 接收 `application/json` 和 `Authorization: Bearer <token>` 请求头。请求体中的 `problem` 是题目 JSON。带构件时加 `component`，格式为 `{"entry":"my-problem.js","export":"buildMyProblem","files":{"my-problem.js":"源码"}}`。相同 ID 更新原题。只更新 JSON 且场景类型相同时，继续使用已提交的构件。

## 离线打开

双击根目录 `index.html` 或 `engine/index.html`，即可按学科浏览纸质题库。点击题名打开试卷。

单题链接使用 `engine/index.html?data=题目ID`。  
直达演示：再加 `&view=demo`

新题写入 `examples/*.json` 后运行：

```bash
python scripts/build-offline.py
```

## Skill

见 `SKILL.md`。
