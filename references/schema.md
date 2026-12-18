# 题目数据 Schema（SolveLab）

引擎读取一个 JSON（`?data=` 相对/绝对 URL），驱动试卷页和解题演示页。

## 顶层字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | string | 题目唯一 id |
| `subject` | string | `math` / `physics` / `chemistry` / `biology` / `junior_math` / `computer_science` |
| `theme` | string | 可选：`gold` / `purple` / `blue` / `green` / `teal`；默认按学科 |
| `exam` | object | 题库与试卷的题目信息，右侧黑板不展示原题 |
| `paper` | object | 试卷页排版（`bodyHtml` 内请放真实 SVG 题图，勿用虚线框占位） |
| `scene` | object | 演示场景类型与参数 |
| `controls` | array | 底部开关/滑块 |
| `parts` | array | 各小问的步骤脚本 |
| `statusBar` | object | 可选，生物等状态条 |

## paper

新题有 SVG 原图时，在 `paper` 内设置 `"figureSize": "large"`，并在 `bodyHtml` 的 `.fig` 内提供原图 SVG。预览页最大绘图区宽为试卷的 50%、高为 68%，讲解页原图最大宽度为试卷的 40.8%，可用高度随原题文字排版确定。引擎保留 SVG 比例并在绘图区内居中放大。省略 `figureSize` 时兼容已有题目的常规版式。印刷文字及原图标签字号遵循 [视觉标准](../SKILL.md#视觉标准)，参考 [音乐喷泉题](../examples/physics-musical-fountain.json)。

## scene.type

可选 `scene.view` 取 `"paper"` 或 `"spatial"`。省略时 `paperStage`、平面几何、解析几何、函数图与追及题自动采用纸面视角。自定义的纸上构件可以像 `paperStage` 一样声明 `root.userData.paperView = true`。全题共用取景基准。

二维图形更便于理解时，优先在对应构件中使用 Canvas 2D。沿用已登记的 `scene.type` 或先注册新构件。将纸面坐标映射到画布时注意 Canvas 的纵坐标向下，确保图形与原题 SVG 同向。用同一组纸面坐标定位 `placeTag` 标签和 `target` 连线端点。

具体构件与题型对应关系见 [学科指南](subject-guide.md)。运行时的类型注册表在 `engine/js/components/builders.js` 的 `BUILDERS` 中。新增专用演示时，记录适用条件、动画状态与例题，避免换一组数字就沿用原来的图形结论。

### params 要点

- **successive-discount** 用于两次折扣依次作用于当时的价格。`originalPrice` 为原价，`memberRate`、`cardRate` 用百分数前面的数字（如 `12`、`5`）。纸面状态 `member`、`card` 分别推进两次降价，`basis` 绘制第二次折扣的基数括号，`compare` 合并高亮两段差价，`result` 显示总降幅，均从 0 到 1。

- `vertical-loop` 和 `induction-rail` 使用无量纲状态驱动纸面演示。具体适用条件、可用变量和锚点见 [动画设计指南](storyboard.md)。两者均使用 `params: {}`。
- `solid-geometry` 的正方体构造可用 `slide: ["O","B","P","Q"]` 平移已有线段。要求两端位移完全相同，先画出 OB，再显示平移构件。使用 `target: {"object":"pq"}` 跟随名为 pq 的移动线段。

- **solid-geometry**：`edge`，`points`（书本坐标：x,y 底面，z 高），`highlightPoints`，`plane.points`，`section.points`，`auxLines`
  - 圆锥、正方体和外接球的透明外壳使用 [`glowingSolid`](../engine/js/components/materials.js) 随视角加强轮廓内侧的光晕，正方体同时勾亮各面的接缝。保留内部辅助线和顶点的可读性。
  - 正方体和通过 `params.vertices`、`params.edges` 定义的单体都可用 `params.constructions` 定义按讲解绘制的图形。对象名供 `show`、`hide` 使用，初始隐藏。每项用 `drawMs` 指定绘制时长，单位为毫秒。单体的 `params.points` 可给构造补充坐标，例如箭头的终点。
  - `point: "P"` 在已定义的点位画出标记和名称，`offset` 为书本坐标下的标签偏移。`path: ["P","Q"]` 从 P 画到 Q，可继续添加顶点，虚线加 `dashed: true`。
  - 单体的 `cone: { apex: "P", center: "O", rim: "A" }` 根据三个顶点画出竖直的直圆锥。用 `edges` 保留题图上的母线，底面圆周由构件绘制。
  - `arc: { at: "O", from: "A", to: "C", size: 0.3 }` 沿两条射线间的小圆弧起笔。`size` 为绘制半径，省略时取圆心到 `from` 的距离。
  - `sweep: { from: "Q", along: ["O","C"], point: "M", range: [0.24, 0.76] }` 从 Q 连到导线上的 M，再让 M 沿 OC 滑动。M 需在 `params.points` 预先声明，`range` 为沿 OC 的起止比例。参见 [圆锥侧面积与线面平行](../examples/math-shanghai-2025-cone.json)。
  - `rightAngle: { at: "Q", from: "P", to: "B1", size: 0.1 }` 在 Q 处画直角符号。`face` 按周界顺序指定三角形或凸四边形，从第一条边向相对顶点或对边填充。应先画完轮廓再触发填充。用 `arrow: ["P","N1"]` 和 `label: "n₁"` 绘制带标签的向量。
  - 单体可以用 `params.fold: { hinge: ["E","F"], from: "A", to: "P" }` 把三角形 AEF 绕 EF 旋转到 PEF。四点都定义在 `vertices`，折痕 EF 定义在 `edges`，活动三角形的其余边由翻折构件绘制。步骤用 `frame: { fold: 0 }` 或 `frame: { fold: 1 }` 恢复平放或翻折后的状态，可同时用 `keep` 恢复辅助构造。讲解段用 `to: { fold: 1 }` 开始翻折，`target: { object: "folding-flap" }` 跟随活动面。参见 [平面图形翻折与二面角](../examples/math-gaokao-2024-ii-17.json)。
- **plane-geometry**。用 `vertices` 定义纸面上的点，`polygon` 定义闭合图形，`segments` 定义原题独立线段，`auxLines` 定义构造线。示例 `"segments": [["A","B"],["B","D"]]`。二维顶点 `[x,y]` 按横向朝右、纵向朝上绘制，与原题 SVG 中的点位保持一致。
  - 平面图形的所有文字使用 `placeTag(..., { plane: 'xz' })` 固定在纸面上。`points` 的 `offset` 使用纸面坐标 `[dx,dy]`，分别向右和向上偏移。
  - `overlays` 为可按讲解步骤显隐的命名图层。每层可包含 `color`、`points`（点名 → `{at: [x,y], label?, offset?: [dx,dy]}`）、`lines`（格式同 `auxLines`）、`circles`（`[{center: "N", through: "D", color?}]`）或 `rightAngles`（`[{at: "D", from: "A", to: "B", color?, size?}]`）。连线、圆、直角标记和步骤 `target` 可引用各图层中的点名。首步用 `actions` 隐藏暂不讲解的图层，后续按需显隐。
- **function-graph**：`fn`=`quad|sin|line`，`eq`
- **analytic**：`rMath`（数学半径，默认 2）、`scale`（显示缩放）、`eq`；可见组 `line`/`points`/`distance`/`circle`
- **stats**：`values[]`
- **incline**：`angleDeg`，`length`，`blockT`；可见组：`forces`/`angleMark`/`decomp`
- **projectile**：`v0`，`angleDeg`，`g`
- **circuit**：可见组 `current`/`switch`/`wires`；`gate` 控制开关
- **optics**：可见组 `rays`/`image`/`object`/`lens`
- **electrolysis**：`bubbles`/`ions`（带动画）
- **membrane**：`gate`/`polarize`；可见 `ions`/`channel`/`driveForces`/`apCurve`
- **genetics**：`result`/`ratio`/`punnett`
- **molecule**：`atoms[]`，`bonds[]`
- **motion-graph**：`curves[]`（points:[[t,y],...]）、`xMin/xMax/yMin/yMax`、`xLabel/yLabel`、`options[]`
- **galvanic**：`anodeLabel`/`cathodeLabel`/`ionLabel`/`reactionLabel`；可见组 `electrons`/`ions`/`reaction`
- **pedigree**：`people[]`、`unions[]`、`links[]`；可见组 `note`/`mosaic`/`nodes`
- **plant-cell**：质壁分离等；可见组 `wall`/`membrane`/`vacuole`/`plasmolysis`/`waterFlow`
- **energy-profile**：反应历程；`eReact`/`eTS`/`eProd`；可见组 `curve`/`Ea`/`deltaH`
- **crystal**：晶胞；`a`、`showCenter`、`centerLabel`；可见组 `unitCell`/`bodyCenter`
- **function-graph**：另支持 `fn=coscombo`、`maxPoint`/`maxLabel`、`yScale`
- **motion-graph**：另支持 `xTicks`/`yTicks`、坐标轴单位标签

`solid-geometry` 统一使用书本坐标 `(x, y, z)`，引擎通过 `bookToThree` 转为 Three.js 坐标 `(x, z, -y)`。X 正向沿试卷横边向右，Y 正向沿纸面向后，Z 正向垂直纸面向上。顶点、辅助点、标签的书本坐标偏移和 `target.book` 按相同规则转换。显式 `world` 和 `threeOffset` 直接使用 Three.js 坐标。

按印刷原图确定各顶点的位置与次序。若正方体前棱 AB 在图中水平向右，棱长为 a，则底面依次为 `A=[0,0,0]`、`B=[a,0,0]`、`C=[a,a,0]`、`D=[0,a,0]`，上底面各点的高度改为 a。立体几何自动相机保持沿纸张中线俯视，`scene.camera.position` 的方位角不参与试卷朝向计算。

原题棱边使用 `edges` 或 `polygon` 表达。构造线写入 `auxLines`。现有的 `["A", "C"]` 渲染为蓝色实线发光线。使用 `{"from":"A","to":"C","dashed":true}` 表示橙红色虚线发光线，可选 `color` 覆盖颜色，支持十六进制字符串或整数。

### 二维透明亚克力线样

`paperStage` 的 `draw` 回调提供 `acrylic` 绘制器，用于白纸上的二维坐标图、函数、平面几何及示意图的主要数据线和辅助构造。统一线样由 [`acrylic-lines.js`](../engine/js/components/acrylic-lines.js) 中的 `ACRYLIC_LINE_STYLE` 定义。

- `acrylic.path(vertices, color, weight, progress, dash)` 按实际路径长度绘制实线或虚线。`vertices` 是画布坐标点列，`progress` 从 0 到 1，`dash` 可设为 `[26,16]`。
- `acrylic.arrow(a, b, color, progress, weight)` 逐渐延伸同材质的箭杆和箭头。`acrylic.circle(x,y,radius,color,weight,progress,dash)` 和 `acrylic.dot(x,y,radius,color,progress)` 用于圆形构造和交点标记。
- `color` 取 `teal`（170°）、`blue`（255°）、`amber`（65°）、`red`（24°）、`green`（145°）、`violet`（305°），也可直接给出色相角度。所有色相共用 OKLCH 主体明度 0.68、色度 0.13、不透明度 0.92 和固定截面透光渐变，参考线宽 12 个逻辑画布像素（画布宽 1000）。
- 新的二维演示统一选用 `acrylic`。普通 `path`、`arrow`、`dot` 仍适合表格格线、实验装置真实轮廓以及其他需要普通绘制笔触的细节。通用 `guided-sketch` 示例见 [音乐喷泉题](../examples/physics-musical-fountain.json)。

### 几何线样

`solid-geometry` 与旧版 `plane-geometry` 的木色火柴构件使用 [`GEOMETRY_LINE_STYLE`](../engine/js/components/geometry-lines.js) 中的默认值。单题可在 `scene.params.lineStyle` 中覆盖需要的字段。多图题也可在 `scene.params.figures.<图名>.lineStyle` 中覆盖单张图，圆锥底圈和翻折棱边沿用所属图形的木杆样式。新平面图按上方的二维透明亚克力线样绘制。

```json
{
  "lineStyle": {
    "matchstick": {"woodColor": "#f4cd97", "radius": 0.035, "headRadius": 0.052},
    "auxiliary": {"saturation": 0.88, "lightness": 0.52, "glowOpacity": 0.46}
  }
}
```

- `matchstick.woodColor` 是木杆色，`radius` 是粗细基准，方杆边宽为其 1.8 倍。`headRadius` 可直接指定。省略时根据 `headRadiusRatio` 计算，默认取 `radius × 1.976`。旧题的 `tubeRadius` 继续作为粗细基准，新旧字段同时存在时以 `lineStyle.matchstick.radius` 为准。
- `headColor`、`highlightHeadColor` 控制普通和高亮火柴头颜色，`headMetalness`、`headRoughness` 分别控制金属度和粗糙度，取值 0 到 1。
- `auxiliary.solidColor`、`dashedColor` 为默认色相。线条上的 `color` 可指定自己的色相，实线和虚线共用 `saturation`、`lightness` 和 `glowOpacity`（均为 0 到 1）。灰色沿用中性。需要改变光晕宽度时用 `glowScale` 指定外层半径相对线芯的倍数。

### 立体几何标签

内置 `solid-geometry` 对顶点、辅助点、长度和向量的空间标签自动排版。自定义立体几何构件使用同一规则时，在返回的根组设置 `root.userData.solidLabels = true`。平面标签仍用 `placeTag` 贴在纸面上。

- `placeLabel(group, name, position, { offset })` 的 `position` 是标签对应点在父组中的实际坐标。`offset` 是三维方向提示，布局时会在该点附近避开已绘出的点和线。镜头旋转时锚点直接跟着几何体投影，标签需要换位时会平滑调整相对偏移。动画更新位置时保留原始锚点和偏移，勿把上一帧避让距离累加进去。
- 大写字高按几何体投影较长边的 5.5% 计算，通常限制在 11–23 CSS 像素。缩小到很小的全卷图时逐步降至 8 像素。计入 Q 的下伸笔画、下标等后，单个标签的实际字形最高 24 像素。引擎还会限制长标签宽度。不同屏幕像素密度沿用同一组 CSS 尺寸。
- 优先省略 `labelScale`。旧题的 `scale` 或 `labelScale` 仅作为轻微缩小的提示，不会突破自适应上限。`size` 调节纹理分辨率。逐步绘制时用 `label.userData.reveal` 表示 0 到 1 的出现进度，最终字高由引擎计算。

### algorithm-trace

用于数组、变量、栈队列和小型状态表。`scene.params` 定义共享布局和完整快照。

- `columns` 和 `rows` 分别给出列标题和行标题。为使纸面可读，单个表格安排 1–7 列、1–6 行。
- `instructions` 可选，最多 8 条短指令。引擎给它们显示从 1 开始的行号，数据中的行索引从 0 开始。
- `states` 按执行顺序给出快照。`cells` 是与行列等大的二维数组，单元格可用字符串、数字或 `null`（空格）。可选 `activeLine` 是当前指令的 0 基索引，`marks` 是 `{row, column, label?}` 数组，`note` 是区间、变量或本次结果的简短文字。行列索引与题目下标独立，学生看到的下标来自列标题。
- 每步用 `frame: {"cursor": N}` 定位起始快照，讲解段用 `to: {"cursor": N+1}` 推进一格。动画先标出即将读写的位置，到达新快照时才提交新值。需要直接从远处开始时改该步的 `frame`。
- `target` 可用 `"cell-0-2"`（第 0 行第 2 列）、`"line-0"`（指令 0）、`"note"` 或 `"table"`。保持指向所谈位置。完整例题见 [二分找首个匹配](../examples/cs-binary-search-first.json)。

## parts[].steps[]

### 新题用 `beats` 组织讲解

每步提供 `id`、`label`、`subtitle`、`target`、起始状态和有序的 `beats`。以下例子在同一步内先标速度，再画重力箭头。

```json
{
  "id": "forces",
  "label": "最高点的方向",
  "subtitle": "速度水平，重力指向圆心。",
  "target": "top",
  "frame": {"travel": 2, "height": 1},
  "beats": [
    {"say": "看最高点的切线，速度沿它水平向左。", "write": "速度沿切线。", "to": {"speed": 1}, "drawMs": 720},
    {"say": "重力竖直向下，恰好指向圆心。", "write": "重力为 $mg$。", "to": {"weight": 1}, "target": "force"}
  ]
}
```

- 几何用 `keep` 列出继续可见的构造，空数组表示只保留原图。纸面动画和翻折用 `frame` 覆盖构件初值，空对象表示使用初值。其余构件用完整的 `actions` 和可选 `toggles`。
- 每段 `say` 是实际口语，`write` 可用单行、带 `content` 的板书对象或多行数组。讲稿由各段依次拼合，`subtitle` 是备用摘要。目标可在段内覆盖。作图、指出现象和解释原因可以分段。
- 正方体用 `show`、`hide` 指定单个构造名或数组。纸面动画用 `to` 指定要变到的数值，`drawMs` 控制绘制时长。也可在段内直接写 `actions`。不同时间才发生的动作要分段。
- `ms` 可指定静音时的本段讲解时长。缺省按句长计算。语音开启时按真实起读位置触发。引擎的 `components/beats.js` 统一产生 `narration`、`board`、`cues` 和总时长，避免手工重复维护。

### 知识点回顾与小纸条

每道新题在最后一个小问的解答步骤之后添加 `id: "knowledge-review"`、`label: "知识点回顾"` 的步骤。每个知识点对应一个 `beat`，口语写在 `say`，`write` 依次写标题、教材定义和本题应用。教材只介绍相关内容时使用「教材要点」。标签和正文之间留空格，方便引擎分行读取。

```json
{
  "say": "最后回顾勾股定理。两条直角边分别是三和四，所以斜边是五。",
  "write": [
    "勾股定理",
    "教材定义　直角三角形两条直角边的平方和等于斜边的平方。",
    "本题应用　两条直角边长为 3 和 4，由 $c^2=3^2+4^2$ 得斜边长为 5。"
  ]
}
```

引擎用同一组 `write` 生成板书回顾、解题步骤上方的「本题知识点」标题和小纸条弹窗。弹窗以独立小节显示教材定义或要点与本题应用。确认发布到较旧的线上引擎时，可在题目构件中用 `mountKnowledgePoints(window.__JIETI_PROBLEM__)` 挂载，并将 `engine/js/components/knowledge-points.js` 随构件提交。

### 已有题目兼容格式

没有 `beats` 的旧题继续使用 `label`、`subtitle`、`board` 和 `actions` 或 `toggles`。

可选字段包括 `target`（步骤连线目标）、`narration`（该步字幕与朗读共用的口语稿）和 `cues`（步内动画）。

```json
{
  "id": "break",
  "label": "破题",
  "subtitle": "步骤摘要，无板书时用于生成字幕与朗读",
  "duration": 5000,
  "board": [
    { "type": "text|formula|note|dim", "content": "...", "highlight": false }
  ],
  "actions": [
    { "op": "show|hide", "targets": ["plane","aux"] },
    { "op": "toggle", "map": { "plane": true } },
    { "op": "camera", "pos": [..], "lookAt": [..] },
    { "op": "slice", "d": 0 },
    { "op": "gate", "open": true },
    { "op": "polarize", "mode": "depolarize|repolarize|null" },
    { "op": "blockT", "t": 0.5 },
    { "op": "ballT", "t": 0.5 }
  ],
  "toggles": { "plane": true },
  "status": { "phase": "...", "vm": "..." }
}
```

### 步内动画 `cues`

同一步要依次展示多个构造或状态时，`actions` 和 `toggles` 定义初始场景，`cues` 按讲解顺序安排后续动作。每段复用 `actions` 的操作格式，纸面和黑板保持在当前编号步骤。

```json
"cues": [
  {
    "at": 2800,
    "whenSaying": "先描出两个中点",
    "actions": [{ "op": "show", "targets": ["midpoints"] }]
  },
  {
    "at": 6200,
    "whenSaying": "把这两个中点连起来",
    "actions": [{ "op": "show", "targets": ["diameter"] }]
  }
]
```

- `at` 是静音时从本步骤开始计算的毫秒数，按顺序递增，设在 `duration` 内对应板书开始讲解该构造的位置。
- `whenSaying` 使用朗读稿中原样出现的短句开头，顺序与 `at` 相同。朗读开启时按实际朗读进度触发。没有语音进度时按静音时点推进。
- `cues` 决定何时起笔，构件负责逐帧绘制。上例的 `show` 只控制对象显隐。制作这段动画时，须让两个中点依次由小到大形成，再让直径从第一个中点连续延伸到第二个中点。若构件只有显隐过渡，须补齐绘制过程。
- 初始场景要显式设置各段将改变的对象状态。这样重播、从别步跳回和重开朗读时都能从同一画面开始。动画通常沿用当前视角，配置 `camera` 动作时才在步内移动摄像机。

### 步骤连线目标 `target`（别名 `focus`）

演示时，字幕栏 `#sub-badge` 前的老师手持激光笔。细白光束从 `#teacher-tip` 直达纸面图形或立体模型中的 `target`，以白色光斑标注落点。换步或进入新讲解段时，手臂和手腕带动激光笔转向。拖动或缩放相机时光点跟随目标，滚动黑板不改变指向。`highlight` 只控制板书强调。点击字幕栏的老师图片可开关光束和光斑，口型仍由当前短句的朗读事件驱动。题目只需提供讲稿和目标。

| 写法 | 含义 |
|------|------|
| `"target": "E"` | 名为 `E` 的顶点（立体几何 / 平面几何的顶点表） |
| `"target": "figP2:A"` 或 `{ "point": "A", "figure": "figP2" }` | 多图形场景中指定图形里的顶点（不指定时取当前可见图形） |
| `{ "edge": ["A", "D"] }`（别名 `mid`） | 棱 / 线段 AD 的中点 |
| `{ "face": ["P", "B", "C"] }`（别名 `points`） | 若干顶点的中心（面心、截面中心、整体中心） |
| `{ "object": "circumsphere" }` 或 `"@circumsphere"` | 命名 3D 对象（`cube`、`plane`、`aux`、`block`、`channel`、`anode`…）的包围盒中心，忽略文字标签；运动物体会跟随 |
| `{ "world": [x, y, z] }` | 场景根节点坐标 |
| `{ "book": [x, y, z], "figure": "figP1" }` | 书本坐标（x, y 底面，z 高），相对指定图形 |
| 以上任意 + `"offset": [dx, dy, dz]` | 世界坐标偏移 |
| 省略 / `false` / `"none"` | 该步不画连线 |

示例（高考 2024 Ⅰ卷 17 题第 (1) 问结论步）：`"target": { "face": ["P", "B", "C"], "figure": "figP1" }`。

## 步骤过渡动画

自动讲解、点击步骤、切换小问、上一步 / 下一步和方向键共用同一套步骤过渡。

- **初始取景和主动重置**。按 `scene.camera` 和纸面范围取景，横边水平，左右透视对称。纸面 82°，空间 45°。空间题的首步 `target` 可辅助初始取景。
- **自动转向**。换步、切换小问、重播和步内 `camera` 动作只改变方位角与俯仰角。保持当前 `controls.target`、相机到它的距离、`camera.zoom` 和画面偏移。默认回到本题的阅读方向。需要特定观察角度时，`pos - lookAt` 只提供从观察中心指向相机的方向，向量长度不影响距离。各步 `target` 供连线定位，换步时不移动观察中心。
- **用户接管**。拖动、平移或缩放时立即停止自动转向，操作期间跳过新的镜头动作。下次转向从当前视角沿较短方向平滑过渡，全程保持相同半径，避免重新取景造成缩放跳变。
- **Canvas 2D 与 3D 图形**。讲解中新增的图形按 `SKILL.md` 的逐步绘制规则呈现。点从落笔处逐渐成形，线从起点沿路径画到终点，面先描边再逐步填充，其他图形按构造顺序绘制。文字标注可随对应图形淡入，退出的元素可淡出。数值状态 `slice` / `blockT` / `ballT` 在两步之间插值。
- **黑板**。开场只展示第一步。进入某步才按 `parts` 和 `steps` 的顺序插入板书，滚动时尽量按完整行对齐。已访问的步骤保留，未访问的步骤继续隐藏。重播或重置从当前小问的第一步重新展开。编号跨小问连续，单步题省略序号。桌面端底字号为 28px，窄屏自适应。分段题按 `beats`、旧题按 `duration` 推进。粉笔跟随落笔，KaTeX 公式按完整排版逐段显露。
- **字幕**。换步时立即显示新步骤的口语稿，长稿从第一行开始并可滚动查看。
- **步骤连线**：换步时不重新描画，终点和起点从上一步的位置平滑移动到新目标；新步骤没有 `target` 时连线淡出。
- 过渡中再次切换：从当前的相机位置、透明度、曲线位置继续过渡到新目标，不会跳回或叠加错乱。
- 进入演示时直接显示原题的初始图形。第一步新增的构造也要随讲解逐步绘制。
- 场景加载时会预编译所有材质的着色器（含隐藏对象、透明变体），减少第一次换步时的卡顿。

引擎自动处理步骤间的过渡。复杂步骤内部的分段时点通过 `cues` 配置。

## 上一步 / 下一步

黑板下方依次提供「上一步」「下一步」「重置」。用浏览器后退回到开场试卷。

右侧黑板只展示解题步骤。原题与题图只在试卷上呈现，禁止在黑板顶部或第一步重复排印原题。当 `parts` 有两项或更多时，在「解题步骤」标题下显示小问序号和前后导航。点击试卷进入演示会自动讲解，当前小问播完即停止，可通过「重播」重新开始。老师和字幕下方的 `#sub-progress` 只读显示当前步骤的讲解进度，朗读时依据词和短句位置，静音时依据本步 `duration`，无需另写字段。

进度条左侧的 `#btn-playback` 切换播放和暂停。暂停同时停住朗读、进度、板书、动画和自动换步。继续时保留暂停位置，语音从最近的词边界接读，没有词边界时从当前短句接读。

- 上一步 / 下一步按**步骤**切换，可跨小问：第 (1) 问最后一步的下一步进入第 (2) 问第一步，反之亦然。
- 全题第一步时「上一步」禁用，最后一步时「下一步」禁用。
- 手动切换会暂停自动播放。键盘 ← / → 等效。
- 「重置」回到本小问第一步并重建场景。按住 Shift 点击「重置」可单独重置视角。

## 语音朗读

用浏览器自带的 `speechSynthesis` 朗读当前步骤。试卷页和讲解页右上角共用 `#voice-select` 选择器。菜单按 `getVoices()` 返回的音色和 `localService` 分组，收到 `voiceschanged` 时更新。自动选择优先使用本地普通话，再选其他本地中文、在线中文。无中文可选时请求浏览器默认的 `zh-CN` 朗读。

- 音色偏好保存在当前浏览器的 `localStorage` 中。所选音色暂不可用时回退到自动选择。题目 JSON 无需指定具体音色。
- 选择音色与开关朗读相互独立。朗读中切换音色，从最近一次词边界接读，缺少词边界时从当前短句接读。保留原字幕偏移和已执行的动画，取消的语音回调不能触发后续动作。

- **默认开启**。支持语音的浏览器打开新题时默认启用朗读。停留在试卷页时不发声，点击试卷进入演示后自动朗读第一步。切换步骤时停止上一段并朗读新步骤，返回试卷页时停止。
- 老师头像上方的扬声器图标（`#btn-narrate`）开关朗读。手动关闭后，在本题换步、重播和重置时保留静音状态。再次点击图标从当前步骤开始。浏览器拦截自动发声时，可点击图标重试。无语音支持时保留字幕和按时点推进的动画。
- **字幕与朗读文本**。`#sub-text` 始终显示浏览器朗读所使用的文字。步骤里有 `narration` 字段就使用该口语稿。缺少口语稿时，按小问、整题中的步骤序号、`label` 和黑板各行生成，缺少板书时使用 `subtitle`。单问省略小问提示，单步题省略步骤序号。自动生成时，LaTeX 会转成中文读法。
- **字幕高亮**。短句开始发声时高亮该段。收到词边界后，高亮跟随当前词，并保留已读部分的颜色。长稿自动滚动到当前高亮。切换步骤或关闭朗读时清除高亮。
  - `$PA\perp$ 底面 $ABCD$` → 「PA垂直于底面 ABCD」
  - `$AD\parallel$ 平面 $PBC$` → 「AD平行于平面 PBC」
  - `$\dfrac{1}{2}$`、`$\dfrac{\sqrt{42}}{7}$` → 「2分之1」「7分之根号42」
  - `$\sqrt{3}$`、`$\sqrt{4-t^{2}}$` → 「根号3」「根号（4 减 t的平方）」
  - `$AB^{2}$` → 「AB的平方」；`$\triangle ABC$` → 「三角形 ABC」；`$\angle ACB$` → 「角 ACB」
  - `$AD\subset$ 底面 $ABCD$` → 「AD在底面 ABCD内」；`$AD\not\subset$ 平面 $PBC$` → 「AD不在平面 PBC内」
  - `$\overrightarrow{DB_1}$` → 「向量DB1」；`$\sin\theta$` → 「正弦西塔」；`$65^\circ$` → 「65度」
  - 化学：$2H_2O \xrightarrow{通电} 2H_2\uparrow + O_2\uparrow$ → 「2H2O在通电条件下生成 2H2 气体加 O2 气体」
- 自动生成的读法不完美时（复杂化学式、特殊记号），在该步写 `narration` 覆盖即可。
- **自动播放节奏**。朗读开启时，本步时长到了会等朗读结束再进入下一步，最长多等 45 秒。朗读关闭时按 `duration` 推进。

## 视觉约定（对照参考图）

- 桌面橡皮的「下载题库」链接由共享引擎提供，题目 JSON 无需配置。链接区域随橡皮模型投影更新，悬停变色，点击下载包含全部试题和演示的离线 HTML。单文件内的题目链接使用相对查询串，保留下载文件的实际文件名。

- **底面与试卷的深度间距**。以 `paper-base` 的实际世界高度为准。水平试卷上，模型放置后的最低点应满足 `minY >= paperWorldY + gap`。按场景尺度和相机深度精度选取足以防闪烁、又不会显得悬空的正间距 `gap`。计入底座厚度、杆件半径、父组变换和动画位移。整体平移模型组，保持内部尺寸和相对位置。桌面与试卷之间的 `PAPER_CLEARANCE` 只负责这两层的间距。
- **贴面绘制**。优先合并或移除重叠面。需要贴在纸上或模型表面的填色、线条和标签，沿对应表面法线分层偏移。对必须共面的贴花或填充面，可使用材质的 `polygonOffset` 做深度偏移，保留正常遮挡关系。
- 开场、扫描和讲解共用近白试卷、单面木桌和刻字橡皮。桌面窗光与纸上光影共用桌面坐标，避免随相机漂移。开场宽屏左题右图，讲解时原图归入题干下方，腾出右侧画图区。地板、桌面和试卷互相平行。构建器下移 `paperY` 时，桌面和地板同步下移。
- 立体几何主体用木质火柴棱，每个相交的顶点共用一个火柴头。辅助线用发光实线或虚线。空间标签用白字和深棕描边，纸面标注通过 `placeTag` 使用深字浅边，固定在图面上。
- 深绿黑板使用粉笔字，结论高亮用黄色，批注用红色。
- 学科色：数学金橙、物理蓝、化学绿、生物紫、编程与算法蓝绿


## 黑板 / 字幕安全

`board[].content` 经 HTML 转义后再交给 KaTeX。`#sub-text` 按纯文本显示字幕。`$0<x<\pi/6$` 中的 `<` 会作为公式符号处理。板书高亮用 `mark:"yellow"`。
