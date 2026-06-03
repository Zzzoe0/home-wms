# 自动化测试指南

## 安装依赖

```bash
npm install
```

或只安装测试依赖：

```bash
npm install --save-dev jest miniprogram-automator
```

## 打开微信开发者工具自动化端口

先确认微信开发者工具 CLI 路径。不同安装位置可能不同，请以本机为准，例如：

```bash
export WECHAT_DEVTOOLS_CLI="/Applications/wechatwebdevtools.app/Contents/MacOS/cli"
export MINIPROGRAM_PROJECT_PATH="/Users/zhujing/Documents/家庭库存系统/home-wms"
```

如 CLI 需要先打开项目，可执行：

```bash
"$WECHAT_DEVTOOLS_CLI" open --project "$MINIPROGRAM_PROJECT_PATH"
```

## 执行测试

```bash
npm run test:e2e
```

生成当前缺口报告：

```bash
npm run report:e2e
```

## 数据策略

本轮优先采用 mock 数据层：测试启动后会将 `getApp().globalData.useCloud` 设置为 `false`，并向本地 storage 注入测试库存、分类、位置数据，避免污染真实云数据库。

所有测试数据使用 `自动化测试_` 前缀。若后续改为真实云数据库测试，需要在测试结束后删除该前缀的数据。

## 当前限制

- 微信原生 `ActionSheet` 和 `Modal` 的自动选择依赖开发者工具自动化能力，部分步骤目前只验证入口。
- picker 的选项选择还需要更多稳定选择器或测试专用辅助方法。
- 云函数真实写入逻辑未在本轮 e2e 中覆盖，后续建议补云函数单元测试。
