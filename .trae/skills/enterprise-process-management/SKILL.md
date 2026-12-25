---
name: "enterprise-process-management"
description: "基于 Gauzy 的企业流程管理(EPM)平台开发与运维指南：涵盖 Nx 单体仓库架构、核心业务模型、关键业务流程(时间跟踪/审批/项目任务/OKR/HR/财务/报表)、RBAC 权限、插件扩展、运行方法及中文汉化(i18n)。当需要理解、修改、运行、扩展 Gauzy/EPM 工程，或有中文页面本地化需求时调用。Enterprise Process Management (EPM) platform built on Gauzy."
---

# 企业流程管理 (EPM) Skill

本 Skill 沉淀自开源平台 **Gauzy/Ever Gauzy**，用于把「企业流程管理」平台的架构、业务模型、关键流程与二次开发约定提炼为可复用的工作指南。项目根目录示例：`/workspace/gauzy-epm`（源码：`github.com/ever-co/gauzy`）。

> 适用对象：需要在该平台上**理解 / 修改 / 运行 / 扩展 / 本地化**企业流程的开发者与运维人员。

---

## 何时调用本 Skill

- 需要理解 Gauzy/EPM 工程的目录结构、分层与运行方式。
- 需要新增、调整或排查某条企业流程（审批、时间跟踪、项目任务、OKR、HR、财务等）。
- 需要扩展后端插件或前端 UI 插件。
- 需要做中文本地化（汉化）、语言默认值、i18n 词条维护。
- 需要梳理角色/权限（RBAC）与多租户隔离。

---

## 1. 技术栈与仓库结构（Nx Monorepo）

- **构建体系**：Nx + Yarn workspaces（`nx.json`、`package.json`）。要求 Node `>=26`、Yarn `1.22`（见 `.nvmrc`、`package.json#engines`）。
- **应用层 `apps/`**
  - `apps/api` — NestJS 后端，入口 `apps/api/src/main.ts` → `@gauzy/core` 的 `bootstrap(pluginConfig)`；插件清单 `apps/api/src/plugins.ts`。
  - `apps/gauzy` — Angular Web 前端（主控制台）。启动 `apps/gauzy/src/app/bootstrap.module.ts`、`apps/gauzy/src/app/app.module.ts`；路由 `apps/gauzy/src/app/pages/pages.routes.ts`；UI 插件与语言配置 `apps/gauzy/src/plugin-ui.config.ts`。
  - `apps/worker` — 后台任务 Worker；`apps/mcp` — MCP 服务；`apps/desktop*` — Electron 桌面端。
- **共享库 `packages/`**
  - `packages/core` — 后端领域逻辑与实体（TypeORM/MikroORM 实体、服务、控制器、GraphQL）。
  - `packages/contracts` — DTO、枚举（`RolesEnum`、`PermissionsEnum`、`LanguagesEnum`）与接口。
  - `packages/ui-core` — Angular UI 核心（组件、i18n、主题、core 服务）。
  - `packages/plugin`、`packages/plugin-ui` — 后端/前端插件基础设施；`packages/plugins/*` — 具体插件（集成、AI、Docs、Chat、Task Views、Inbox 等）。
  - `packages/common`、`packages/config`、`packages/constants`、`packages/auth`、`packages/scheduler` 等。

后端与前端**都通过插件系统**做功能切分：后端在 `plugins.ts` 注册，前端在 `plugin-ui.config.ts` 注册。

---

## 2. 核心业务模型（多租户 + RBAC）

实体位于 `packages/core/src/lib/<module>/<name>.entity.ts`，枚举/契约位于 `packages/contracts/src/lib`。

- **租户与组织**：`Tenant` → `Organization` → `User`/`Employee`。多租户以 `tenantId` 隔离，组织以 `organizationId` 隔离。
- **权限模型**：`RolesEnum`（`SUPER_ADMIN/ADMIN/DATA_ENTRY/EMPLOYEE/CANDIDATE/MANAGER/VIEWER/INTERVIEWER`）+ `PermissionsEnum`（数百个细粒度权限），通过 `RolePermission` 关联。
- **关键实体一览**（路径均在 `packages/core/src/lib/` 下）：
  - 时间：`time-tracking/time-log`、`time-tracking/time-slot`、`time-tracking/timesheet`
  - 审批：`approval-policy`、`request-approval`、`time-off-request`、`time-off-policy`
  - 项目任务：`organization-project`、`tasks/task`、`pipeline`、`deal`
  - 目标：`goal`、`keyresult`、`goal-kpi`、`goal-time-frame`
  - HR：`employee`、`candidate`、`organization-department`、`organization-position`、`employee-level`、`organization-employment-type`、`organization-team`
  - 财务：`invoice`、`payment`、`expense`、`income`、`organization-vendors`、`contact`

---

## 3. 关键企业流程（本 Skill 的核心）

每条流程给出「页面 / 服务 / 实体」三要素，便于定位与修改。

### 3.1 时间跟踪（Time Tracking）
- 计时：`TimerService`（`packages/core/src/lib/time-tracking/timer/timer.service.ts`）start/stop，产生 `TimeLog` 与 `TimeSlot`（含截图/活动）。
- 时间表与审批：`Timesheet` 状态机 `DRAFT → SUBMITTED → APPROVED / REJECTED`（权限 `TIMESHEET_EDIT_TIME`、`CAN_APPROVE_TIMESHEET`）。
- 页面：`apps/gauzy/src/app/pages/employees/timesheet/*`（daily/weekly/calendar/approvals）。

### 3.2 审批流程（Approvals）
- 定义「审批策略」`ApprovalPolicy`（谁审批、审批几级），再生成「审批请求」`RequestApproval`（带状态与意见）。
- 常挂在业务对象上：休假（`TimeOffRequest`）、设备共享（`EquipmentSharing`）等。
- 服务/实体：`packages/core/src/lib/approval-policy/*`、`request-approval/*`。
- 页面：策略配置 `pages/approval-policy`，审批队列 `pages/approvals`。

### 3.3 项目与任务 / 销售管道
- `OrganizationProject` + `Task`（状态/优先级/负责人/所属项目）+ `TaskStatus`/`TaskPriority` 枚举。
- CRM：`Pipeline` + `Deal`（阶段式销售机会）。
- 页面：`pages/projects`、`pages/tasks`、`pages/pipelines`。

### 3.4 目标与 KPI（OKR）
- `Goal`（目标）+ `KeyResult`（关键结果）+ `GoalKPI`（量化指标）+ `GoalTimeFrame`（周期），支持目标模板 `goal-template`。
- 页面：`pages/goals`、`pages/goal-settings`（模板/KPI/时间框架配置）。

### 3.5 HR 与招聘
- 员工生命周期（`employee`）、招聘候选人（`candidate` + 面试）、组织架构（部门/职位/级别/雇佣类型/团队）。
- 页面：`pages/employees`、`pages/candidates`、`pages/departments`、`pages/positions`、`pages/teams`。

### 3.6 财务
- 发票/估价（`invoice`）、收付款（`payment`）、支出（`expense`，含周期性 `expense-recurring`）、收入（`income`）、供应商（`vendors`）、联系人（`contacts`）。
- 页面：`pages/invoices`、`pages/payments`、`pages/expenses`、`pages/income`、`pages/vendors`。

### 3.7 报表与集成
- 报表位于 `apps/gauzy/src/app/pages/reports/*`：时间活动、每周时间、手动时间、支出、回款、欠款、项目/客户预算、应用与网址等。
- 集成与设置：`pages/integrations`（GitHub/Jira/Asana/Trello/Linear 等按需加载）、`pages/settings/*`（角色权限、计费、功能开关等）。

---

## 4. 权限与路由守卫

- 前端路由按权限守卫：
  ```ts
  canActivate: [PermissionsGuard],
  data: { permissions: { only: [PermissionsEnum.ALL_ORG_VIEW, PermissionsEnum.TIME_OFF_VIEW], redirectTo: '/pages/dashboard' } }
  ```
- 后端守卫：`packages/core/src/lib/shared/guards/permission.guard.ts`（基于 `RequestContext` 的租户/角色校验）。
- 新增页面/功能时，务必同步声明所需 `PermissionsEnum` 并配置守卫，避免越权。

---

## 5. 运行与部署

```bash
# 依赖（注意：引擎要求 Node >=26；受限环境可用 --ignore-engines 绕过）
yarn install            # 项目自带 bootstrap: yarn install --ignore-scripts && yarn postinstall.manual

# 数据库：默认 PostgreSQL（也支持 SQLite）；迁移与种子
yarn migration:run
yarn seed               # 基础种子数据；yarn seed:ever 为 Ever 平台数据

# 运行
yarn start              # 同时启动 API + WebApp
yarn start:api          # 仅后端
yarn start:gauzy        # 仅前端（Angular，默认 4200）
```

**资源注意事项（重要）**：Gauzy 体量大。官方构建脚本默认申请 `--max-old-space-size=12288`（12GB 堆）。在小内存（如 <8GB）或磁盘受限的环境中，**完整 `install` + 前端/后端 `build` 会因 OOM 或 ENOSPC 失败**。此类环境建议：仅做源码级理解/改动与静态校验，构建/运行放到 CI 或配置齐全的机器。

---

## 6. 中文本地化（i18n / 汉化）

汉化分三层，缺一不可：

1. **主应用语言包**：`packages/ui-core/i18n/assets/i18n/*.json`（`en.json` 为基准，`zh.json` 为简体中文）。键为点分层级结构；**完整性要求**：`zh.json` 必须覆盖 `en.json` 全部叶子键。
   - 自检脚本（对比缺失键）：
     ```bash
     node -e 'const fs=require("fs");const d="packages/ui-core/i18n/assets/i18n/";
     const f=o=>{let r={};const w=(x,p="")=>{for(const k in x){const v=x[k];(v&&typeof v==="object"&&!Array.isArray(v))?w(v,p?p+"."+k:k):r[p?p+"."+k:k]=v}};w(o);return r};
     const e=f(JSON.parse(fs.readFileSync(d+"en.json"))),z=new Set(Object.keys(f(JSON.parse(fs.readFileSync(d+"zh.json")))));
     console.log("missing:",Object.keys(e).filter(k=>!z.has(k)))'
     ```
   - 写回时保持格式：本项目 JSON 采用 **Tab 缩进 + 末尾换行**，用 `JSON.stringify(obj,null,"\t")+"\n"` 精确还原。

2. **前端插件语言包**：各插件的 `packages/plugins/<plugin>/src/i18n/en.json` 通过插件注册项 `translations` 在运行时注入。汉化步骤：新增同目录 `zh.json`（结构与 en.json 完全一致，Tab 缩进+末尾换行），在 `src/lib/<plugin>.plugin.ts` 中 `import zh from '../i18n/zh.json'`，并把 `translations: { en }` 扩展为 `translations: { en, zh }`。
   - 已汉化插件（16 个，en=zh 叶子键）：`docs-ui`、`inbox-ui`、`chat-ui`、`integration-ever-works-ui`、`ever-connect-ui`、`task-views-ui`、`task-automations-ui`、`integration-jira-ui`、`integration-asana-ui`、`integration-linear-ui`、`integration-trello-ui`、`ai-chat-react-ui`、`auth-zitadel-ui`、`ever-stats-ui`、`dashboard-time-track-react-ui`、`dashboard-time-track-angular-ui`。
   - 其余渲染文案的插件（admin-console、integration-github/zapier/upwork/hubstaff/make-com/activepieces/sim/ai/ever-async-ui、job-* 等）**复用主应用共享键**，无需单独语言包（其键均存在于 `ui-core` 的 `zh.json`）。

3. **后端语言包（nestjs-i18n）**：`packages/core/src/lib/i18n/<lang>/*.json`（导出/PDF/邮件模板等后端文案），按语言分目录（`bg/en/he/ru/zh`…）。汉化需新增 `zh/` 目录并镜像 `en/` 下的文件（如 `TIME_TRACKING.json`、`USER_ORGANIZATION.json`）。加载配置见 `packages/core/src/lib/app/app.module.ts` 与 `packages/core/src/lib/core/seeds/seeder.module.ts` 的 `I18nModule.forRoot({ loaderOptions })`。

**默认语言设置**：
- `apps/gauzy/src/plugin-ui.config.ts`：`defaultLanguage: LanguagesEnum.CHINESE`、`defaultLocale: 'zh-CN'`、`fallbackLocale: LanguagesEnum.ENGLISH`，且 `availableLanguages/availableLocales` 含 `zh`/`zh-CN`。
- `apps/gauzy/src/app/app.component.ts`：浏览器语言不在可用列表时回退到 `LanguagesEnum.CHINESE`。
- 语言切换由 `packages/ui-core/i18n/src/lib/i18n.service.ts` 的 `setLanguage()` 驱动（ngx-translate v17）。注意：该服务不改动 Angular `LOCALE_ID`/`registerLocaleData`，日期/数字本地化沿用上游方式（未注册 Angular locale 数据），如需 Angular 管道本地化可另行注册 `zh-Hans`。

维护约定：新增文案优先复用既有键；新增键必须同步补齐 `zh.json`（以及其它语言，可选）。

---

## 7. 扩展点（新增企业流程/功能）

1. **后端**：在 `packages/core/src/lib/<module>` 下新增实体/服务/控制器（或放入独立插件），并在 `apps/api/src/plugins.ts`（或 core 模块）注册。
2. **前端**：在 `apps/gauzy/src/app/pages/<feature>` 新增 Angular 页面与路由，声明权限守卫；或封装为 UI 插件并在 `plugin-ui.config.ts` 注册。
3. **i18n**：为新增页面在 `en.json` 与 `zh.json` 同步补键；插件的补 `src/i18n/zh.json` 并接线。
4. **权限**：在 `packages/contracts` 声明所需 `PermissionsEnum` 并为路由/接口加守卫。
5. **校验**：`yarn nx run-many -t lint,test`（资源充足时）验证改动。

---

## 8. 快速定位速查

| 关注点 | 位置 |
| --- | --- |
| 后端入口/插件 | `apps/api/src/main.ts` · `apps/api/src/plugins.ts` |
| 前端入口/路由 | `apps/gauzy/src/app/app.module.ts` · `apps/gauzy/src/app/pages/pages.routes.ts` |
| 语言/插件配置 | `apps/gauzy/src/plugin-ui.config.ts` |
| 领域实体 | `packages/core/src/lib/<module>/<name>.entity.ts` |
| 枚举/契约 | `packages/contracts/src/lib/{role,role-permission,user}.model.ts` |
| 主应用中文语言包 | `packages/ui-core/i18n/assets/i18n/zh.json` |
| 后端中文语言包 | `packages/core/src/lib/i18n/zh/*.json` |
| 插件中文语言包 | `packages/plugins/<plugin>/src/i18n/zh.json` |
| i18n 服务 | `packages/ui-core/i18n/src/lib/i18n.service.ts` |
| 权限守卫 | `packages/core/src/lib/shared/guards/permission.guard.ts` |
