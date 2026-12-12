# 更新记录（详细）

按提交合并顺序整理。简短摘要见 [README.md](README.md) 的「更新记录」。

---

## 2026-12-11 合并 GTNH 2.9 适配分支（6 条）

### 1. 源质（Essentia）支持 — `fix/gtnh29-essentia`

GTNH 2.9 把源质从“伪装成流体的库存”改成独立的 AE 栈类型（`essentia`），本分支打通端到端：

- **客户端 `client/plugins/ae.lua`**
  - 新增 `ESSENTIA_STACK = "essentia"`
  - `getAllItems` / `getAllSilempleItems` 在物品、流体之后追加源质并显式打标签
  - `getAllEssentia(filter)` 支持字符串或 detail 表过滤，旧客户端无接口时返回可读提示
  - 新增 `ae.requestEssentia(name, amount, cpuName)`，按要素标签（如 `aer`）下单
  - `getAllCraftables` 识别源质条目，避免被当作流体下单
- **服务端**
  - `server/action.py`：`stack_type="essentia"` 生成 `return ae.requestEssentia(...)`
  - `server/config.py`：触发器/定时任务的 `stack_type` 说明补充 `essentia`
- **前端**
  - `items.js` 新增 `isEssentia`，`isItem` 排除源质
  - `task.js` 支持源质下单；`Items.vue` 增加“源质”筛选；`ItemSelect.vue` 类型支持 `essentia`；`Automate.vue` 保存可读 label
- **性能修复**（合并前单独提交）
  - `getAllCraftables` 原先对每条流体条目调用 `me.getCraftable(..., "essentia")` 判断类型，条目多时会卡住数分钟
  - 改为一次性 `fetchEssentia()` 构造成员集合后查表；测试新增“分类期间不得调用 getCraftable”断言

### 2. 流体下单校验与错误处理 — `fix/gtnh29-fluid-validation`

修复三个真实缺陷：

- **小数被静默截断**：基线只校验 `Number.isFinite && > 0`，`1.5` 会通过，服务端 `int()` 后实际下单 1 mB
  - 新增 `website/src/utils/validation.js`：流体必须为正整数，物品必须为正数
  - `task.js` 校验失败返回 `false`；`Items.vue` 复位按钮、保留弹窗
- **无效流体名抛未捕获异常**：基线直接调用 `me.getCraftable`，AE 抛错后前端只看到 traceback
  - 客户端改为 `queryCraftable()` 用 `pcall` 包裹，返回 `查询合成配方失败：<原因>`
- **客户端参数加固**：空/非字符串流体名、物品数量 `<= 0` 一律返回可读错误

### 3. 未收录物品 metadata 修复 — `fix/gtnh29-item-mapping`

- 基线 `getItem` 找不到 metadata 时会回退到 `items[name]["0"]`，GTNH 升级后新 metadata 会显示成**另一个物品的中文名和图标**，存在按错名下单的风险
- 新增 `website/src/utils/itemLookup.mjs`：按真实 metadata 精确匹配，未收录返回 `null`
- `getName` 优先使用客户端上报的真实 label，缺失时回落 `name:damage`
- 同时修正 `npm test` 脚本在 Node 24 下把目录当模块路径导致的 `MODULE_NOT_FOUND`（改为 `tests/*.test.mjs`）

### 4. 资源数据版本可配置 — `fix/gtnh29-asset-version`

- 新增 `website/src/utils/assetVersion.js`：解析版本号（`2.9.0` → `290`）或直接给 key（`GTNH290`），校验非法字符
- 设置页新增「数据文件版本」，默认 `2.8.0`（对应仓库内置的 `items_GTNH280.json`；随 2.9.2 数据加入后默认值已改为 `2.9.2`）
- items/fluids 加载统一走 `loadAsset`，加载失败的错误提示会显示**实际请求的 URL**
- 说明：该功能刚加入时仓库只内置 GTNH280；现在同时内置 GTNH292 与 GTNH280，填写其他版本但未自备文件时仍会加载失败

### 5. CPU 原生流体图标与占位图 — `fix/gtnh29-fluid-ui`

- `Cpus.vue` 新增 `getItemImage`：流体走 `isFluid` + `getFluidIcon`，修复 CPU 详情/最终输出中流体退化成占位图
- 原兜底路径 `img/default.png` 实际不存在，改为仓库已有的 `img/items/betterquesting/placeholder~0.png`
- 新增 `website/scripts/check-cpus-fluid-icons.mjs`（`npm run check:fluid-icons`）做静态检查

### 6. 随附 GTNH 2.9.2 物品/流体数据 — `feat/gtnh-292-assets`

- 使用 `gtnh-dataset-exporter` 0.2.1 在 stable GTNH 2.9.2 导出：239586 个物品变体、239586 条图标、1474 种流体
- 按 `registryName + metadata` 归并为 63285 条物品记录，物品图标写入 `img/items/292/`；新增 `items_GTNH292.json(.gz)` / `fluids_GTNH292.json(.gz)`
- 合并 `ShadowTheAge/nesql-exporter` 2.9.2 导出：为 61933 个物品补充 tooltip，为 1474 种流体补充图标与温度/密度/亮度/粘度，并补充 48 个 NESQL 独有物品
- 默认数据版本切换为 `2.9.2`（`GTNH292`），保留 `GTNH280` 数据以便回退
- 对 1,139 类耐久/充能物品、368 类流体容器和 4 类有限子类型（药水/刷怪蛋等）增加 `__fallback__`：缺失 damage 时使用最近/基础变体图标，名称交给客户端实时 label
- 新增 `website/scripts/build_gtnh_assets.py`、`merge_nesql_assets.py` 和 `add_icon_fallback.py` 复现数据
- 已知限制：gtnh-dataset-exporter 独有的 1400 个物品暂无 tooltip；5 种流体缺少渲染图标；通用「未知…」和技术名改为留空，由 OC 客户端实时 label 兜底

---

## 2026-12-10 公共改动（合并前已在 main）

### 仓库整理

- `.gitignore` 忽略本地代理运行状态目录
- 纳入 `AGENTS.md` 仓库协作与命令约定

### 服务端地址留空即同源

- 新增 `website/src/utils/backend.js`：留空返回空串（同源），填写时去掉末尾斜杠
- 移除 `task.js`（3 处）、`Info.vue`（2 处）、`Automate.vue`（1 处）的「请先设置后端地址」拦截
- 后端 `docs_url` / `redoc_url` / `openapi_url` 调整为 `/api/docs`、`/api/redoc`、`/api/openapi.json`，站点只反代 `/api/` 时同源也能打开文档
- `Info.vue` 接口文档链接改由 `getDocsUrl()` 生成

### 客户端支持 AE2FC `fluid_interface`

- `ae.lua` 设备探测顺序：`env.aeAddress` → `me_controller` → `me_interface` → `fluid_interface`
- AE2FC 的二合一/流体接口同样提供 `getItemsInNetwork`、`getFluidsInNetwork`、`getEssentiaInNetwork`，可作为 AE 访问入口

---



## 已知限制

- 仓库已随附 GTNH 2.9.2 与 2.8.0 物品/流体数据及物品图标；2.9.2 导出不含 tooltip 与流体图标，新增流体可能显示占位图
- 原生流体与 `ae2fc:fluid_drop` 可能同时出现
- 心跳误报问题尚未修复
