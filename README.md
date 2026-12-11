# 风控报告编辑台

编辑风控评估报告，标注风险指标阈值、处置措施与复核结论，生成风控台账。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/briefing/         生产简报诊断与维修交接领域状态机/持久化
│   ├── src/briefing-console/ 内部处置台页面（briefing.html 入口，亦挂 /briefing 路由）
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   ├── scripts/              release.mjs 出件、diagnose.mjs 行列诊断、场景夹具生成与 CLI 测试
│   ├── desk.html / desk.js / bulletin.js  公开「现场简报编辑台」页面
│   ├── briefing.html         内部「生产简报诊断与维修交接台」页面
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 报告编辑 | `report` | 报告编辑 | 报告标题、评估对象、报告编号 |
| 指标采集 | `indicator` | 指标采集 | 指标名称、当前数值、预警阈值 |
| 预警信号 | `alert` | 预警信号 | 指标名称、触发阈值、当前状态 |
| 处置措施 | `measure` | 处置措施 | 对应预警、措施内容、执行期限 |
| 复核结论 | `review` | 复核结论 | 报告编号、复核意见、复核日期 |
| 压力测试 | `stress` | 压力测试 | 测试场景、测试参数、模拟结果 |
| 风险分类 | `category` | 风险分类 | 分类名称、风险等级、影响范围 |
| 数据来源 | `source` | 数据来源 | 来源系统、接口地址、更新频率 |
| 阈值配置 | `threshold` | 阈值配置 | 指标名称、下限值、上限值 |
| 历史追溯 | `history` | 历史追溯 | 报告编号、追溯期间、数据快照 |
| 模板库 | `tpl` | 模板库 | 模板名称、适用领域、评价维度 |
| 法规映射 | `regulation` | 法规映射 | 法规名称、适用条款、合规要求 |
| 跟踪整改 | `track` | 跟踪整改 | 报告编号、整改事项、当前进展 |
| 报告发布 | `publish` | 报告发布 | 报告编号、发布范围、发布日期 |
| 归档规则 | `rule` | 归档规则 | 报告类型、保留年限、清除方式 |
| 任务交接 | `handover` | 任务交接 | 报告编号、交出分析师、接手分析师 |
| 管控看板 | `board` | 管控看板 | 看板名称、展示指标、刷新间隔 |
| 审计追踪 | `audit` | 审计追踪 | 追踪编号、操作记录、操作人员 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `risk-report-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 报告证据包

打开报告证据包，选择报告、证据类型及同报告来源。示例报告 REPO-0001 和 REPO-0002 各有配套记录。证据说明支持简单段落与重点。设为公开副本且经复核确认后可进入公开预览，签发生成编号副本，可下载独立 HTML 或归档。本地示例数据和草稿留在浏览器。报告证据包的报告来件登记提供两条示例，可检查并一起登记进复核材料。

## 构建发布与诊断

在 frontend 运行 `npm run release -- RISK-2026-01`。产物在 `frontend/.release/RISK-2026-01/`。部署时仅上传其中的 `public/`，`diagnostics/` 在内部保留。用 `npm run diagnose -- RISK-2026-01 assets/<脚本名>.js <行> <列>` 定位本项目该次构建的脚本位置，行列从 1 开始。生产发布产物与诊断映射应出自同一次命令。

诊断会先读取同一次发布 `public/<脚本名>` 的真实压缩脚本，按物理行与 UTF-16 列坐标校验输入列：`列号 > 该行实际长度`（或行号超出实际行数）时直接报错退出，不再调用 source map 的就近回退把越界列误报成源码位置；随后才用 `node:module` 的 `SourceMap` 查找候选，并核对映射与脚本的 sha256 与 `inventory.json` 一致。成功输出一行 JSON（`release/asset/source/line/column`），失败在 stderr 给出中文原因并以非零码退出。边界规则与回归测试见 `frontend/scripts/diagnose.mjs`、`frontend/scripts/diagnose.test.mjs`（`npm run test:cli`）。

### 生产简报两班出件演练场景

`frontend/briefing.html` 是内部「生产简报诊断与维修交接台」（也可经工作台导航进入，或访问 dev 下的 `/briefing` 路由），对应任务里的简报值班单、两条首报、新旧两班同名脚本出件、交接单唯一登记发布号、维修领单/原领取凭据、行检回件受理与退回、归属回填、重新领取、试办签结与整改审计。状态保存在浏览器 `localStorage` 的 `briefing-desk:v1`，页面内「重置演练数据」可回到初始场景；领域状态机在 `frontend/src/briefing/model.ts`，Vitest 覆盖在 `frontend/src/briefing/model.test.ts`（`npm test`）。

两套真实夹具发布目录由 `npm run scenario:fixtures` 生成（源码在 `frontend/scripts/scenario-src/`，生成器 `frontend/scripts/build-scenario-fixtures.mjs`，坐标矩阵摘要写到 `frontend/scripts/scenario-fixtures.summary.json`）：

- 旧班 `BRIEF-OLD-0910`：`public/assets/desk-brief.js` 单行 710 列；首报坐标 C1=142 命中 `brief-render.js:13:9` 故障，C2=734 越出行尾，`diagnose` 必须报错。
- 新班 `BRIEF-NEW-0911`：同名脚本单行 1170 列；C1=142 命中 `brief-render-fixed.js:9:40`，C2=734 仍有效（`desk-brief.js:19:19`），新班自身故障在 C=893 → `desk-brief.js:26:3`，责任组为新班现场接线二组。

`npm run release` 会把 `briefing.html` 及其入口产物（`assets/briefing-*.js/css`、懒加载 `BriefingConsole-*`）归类为 `internal` 保留在 `diagnostics/`，不进入上传的 `public/`；`public/` 中不含 source map、映射引用、私有源码位置或该演练的故障结果。公开的风控工作台（`/`）与现场简报页面（`/desk.html`，源码 `frontend/desk.html` + `frontend/desk.js` + `frontend/bulletin.js`）保持原有用法。
