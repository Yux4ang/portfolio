# Portfolio Dashboard

## 部分平仓

仓位管理中的“平仓”支持全部卖出、按数量卖出、按美元金额卖出。填写实际成交单价后，美元卖出金额会按该价格换算数量；例如持有 0.001 BTC、成交单价 100,000 USD 时，卖出 50 USD 对应 0.0005 BTC。确认前显示卖出数量、金额、剩余数量与成本及本次已实现盈亏。历史仓位只记录本次卖出的部分，剩余持仓保留原来的买入均价、平台和购买日期。全部卖完才移除当前仓位。现金账户仍独立管理，盈亏暂不包含手续费。运行 `npm run test:close` 验证部分平仓、重复卖出、精度边界和保存失败回滚。

## 仓位排序与布局

仓位管理支持按购买时间从新到旧、从旧到新排序，也保留按市值从高到低排序。未填写或无法识别的购买日期会使用建仓时间；两者都无效的记录排在最后。每行可选择 1、2、3 个仓位，窄屏自动减少列数。卡片显示日期、市值、盈亏与占比，保留编辑、删除和平仓入口。排序和布局偏好仅保存在当前浏览器，不改写仓位记录。运行 `npm run test:positions` 检查排序和偏好保存。

## 仓位与现金独立管理

新增仓位仅记录持仓，不再自动扣减现金，也不需要填写购买后实际余额。现金账户仍可在总览手动调整余额、查看变更记录。此前的现金余额和历史变更记录会保留，不会自动撤回过去的扣款。

更新代码不改变本地存储键和旧数据格式。原记录属于浏览器对应网址的本地数据，推送 GitHub 不会上传、覆盖或清除这些记录。请继续使用原网址和浏览器；更换网址、浏览器或设备时，使用“完整备份”恢复，或手动读取此前保存的云端数据。修改后云端仍需手动保存。

运行 `npm run test:records` 验证新增及编辑仓位不会修改现金余额和历史记录。

## Cloudflare 云端保存（新增）

总览页面新增“云端保存 / 完整备份”。支持手动保存和读取全部当前持仓、已平仓记录、现金账户及资产快照，保留日期与记录 ID，并支持恢复原网站控制台导出的完整备份。使用前需部署 Cloudflare Worker + D1，设置私密同步密钥；详见 [部署与迁移指南](server/portfolio-cloud/README.md)。未配置云端时，原本的本地记录方式仍可使用。

请注意：旧有“当前持仓导入 / 导出”仅处理当前持仓。要保留历史仓位和完整日期，请使用新增的“下载完整备份”。云端目前采用手动保存，修改后请点击“保存到云端”。

一个用于手动记录、追踪美股与加密货币持仓的个人投资组合仪表盘。支持实时价格（美股走 Alpaca，加密货币走 CoinGecko）、多平台汇总、CSV/JSON 导入导出，本地数据持久化（localStorage）。

## 技术栈

- React 19 + TypeScript + Vite
- Zustand（轻量状态管理）
- Tailwind CSS v4（CSS 原生变量做主题定制）
- Papa Parse（CSV 解析）

## 快速开始

```bash
npm install
npm run dev
```

默认打开 http://localhost:5173

### 配置实时价格（可选，不配置也能正常使用手动记录功能）

**加密货币价格**：无需任何配置，CoinGecko 公开接口直接可用。

**美股价格（Alpaca）**：因为 Alpaca API 需要密钥且不支持浏览器直接调用，需要部署一个轻量代理：

1. 注册 [Alpaca](https://alpaca.markets/) 账号，获取 API Key/Secret（免费版即可，用于 Market Data）
2. 参考 `server/alpaca-proxy/README.md` 部署代理（默认用 Cloudflare Worker，几分钟即可完成）
3. 把代理地址填入项目根目录的 `.env.local`（复制 `.env.example` 改名即可）

不配置代理的情况下，股票仓位会一直显示价格加载失败，但仓位的增删改查、导入导出等功能不受影响。

## 项目结构

```
src/
├── components/          # UI 组件，按功能域分文件夹
│   ├── common/           # 通用基础组件（按钮、卡片、弹窗、图标）
│   ├── layout/           # 布局组件（顶部导航）
│   ├── positions/         # 仓位管理相关组件（表单、列表、单行）
│   └── overview/          # 总览页面相关组件（统计卡片、平台汇总、图表）
├── hooks/                # 自定义 Hook（组合数据、价格拉取）
│   ├── usePriceFeed.ts     # 价格拉取与自动刷新
│   └── usePortfolioData.ts # 组合 store + 价格 + 计算逻辑，UI 组件的主要数据来源
├── store/                # Zustand 全局状态（仓位增删改查 + 持久化）
├── services/
│   ├── pricing/           # 价格数据源（Alpaca / CoinGecko），策略模式，易于扩展新数据源
│   └── storage/           # localStorage 持久化 + CSV/JSON 导入导出
├── utils/
│   ├── calculations.ts    # 核心计算逻辑（市值/盈亏/占比），纯函数，全站计算口径统一
│   └── formatters.ts      # 展示格式化（金额/百分比/相对时间）
├── types/                # TypeScript 类型定义（数据模型）
└── config/               # 全局可调配置（刷新频率、精度、预置平台列表）

server/alpaca-proxy/     # 独立的 Cloudflare Worker，代理 Alpaca API 请求（保护密钥）
```

## 如何修改美术风格

**改全局配色 / 圆角 / 字体**：只需要编辑 `src/index.css` 里的 `@theme` 块。例如把主题色从紫色系换成蓝色系，只改 `--color-brand-*` 这一组变量，全站所有用到 `bg-brand-500`、`text-brand-500` 的地方会自动联动更新。

**改卡片的"玻璃感"强弱**：编辑 `src/index.css` 里的 `.glass-panel` class（调整 `backdrop-filter: blur(20px)` 的模糊值、背景透明度）。

**改按钮样式**：编辑 `src/components/common/Button.tsx` 里的 `VARIANT_CLASSES`。

## 如何修改/扩展功能

**新增一个仓位字段**（比如"买入日期"）：
1. 在 `src/types/position.ts` 的 `Position` 接口里加字段
2. 在 `src/components/positions/PositionForm.tsx` 里加对应的表单输入框
3. 如果需要导入导出支持，在 `src/services/storage/csvIO.ts` 的 `CSV_COLUMNS` 和 `normalizeRow` 里补充

**新增一个价格数据源**：
1. 在 `src/services/pricing/` 下新建一个文件，实现 `PriceProvider` 接口（见 `types.ts`）
2. 在 `src/services/pricing/index.ts` 的 `PROVIDER_MAP` 里把某个资产类型指向新数据源

**新增一个统计维度**（比如"按币种/股票类型分组"）：
在 `src/utils/calculations.ts` 里仿照 `groupByPlatform` 写一个新函数，然后在 `usePortfolioData.ts` 里暴露出去，最后在总览页面加一个展示组件。

**改自动刷新频率 / 数字精度**：编辑 `src/config/app.ts`。

## 数据存储说明

默认数据保存在浏览器的 localStorage 里（key 见 `src/config/app.ts`）。配置云端服务并点击“保存到云端”后，全部记录会保存至你自己的 Cloudflare D1 数据库。未上传的数据在清除浏览器网站数据后无法自动恢复，请定期使用“下载完整备份”，并在修改后手动保存到云端。

## CSV 导入格式

```csv
symbol,assetType,costPrice,quantity,platform,note
AAPL,stock,150.5,10,IBKR,
BTC,crypto,45000,0.05,Binance,长期持有
```

- `assetType` 必须是 `stock` 或 `crypto`
- `note` 列可留空
"# portfolio-kimi" 
