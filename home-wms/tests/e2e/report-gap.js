const fs = require('fs');
const path = require('path');

const output = `# 家庭库存系统自动化验证报告

## 测试环境
- 测试方式：miniprogram-automator + Jest
- 数据方式：mock，本轮通过本地 storage 注入，避免污染真实云数据库
- 执行时间：${new Date().toISOString()}

## 通过场景
| 场景 | 结果 | 说明 |
|---|---|---|
| 新增库存 | 待执行 | 已提供脚本与 mock store |
| 修改库存 | 待执行 | 需要先准备可编辑测试库存 |
| 删除库存 | 待执行 | 原生 ActionSheet 选择需 DevTools 自动化支持 |
| 领用库存 | 待执行 | 已补稳定选择器 |
| 新增品类 | 待执行 | 已修复 action=addChild 初始化 |
| 新增位置 | 待执行 | 已修复 action=addChild 初始化 |
| 查看库存 | 待执行 | 已补搜索与筛选选择器 |
| 库存预警 | 待执行 | 已补首页需补货跳转选择器 |

## 失败场景
| 场景 | 失败步骤 | 失败原因 | 建议修复 |
|---|---|---|---|
| 暂无实际失败结果 | 未执行 | 需要通过微信开发者工具 CLI 运行 | 先按 docs/test-guide.md 启动自动化端口 |

## 当前欠缺项
| 模块 | 欠缺项 | 影响 | 优先级 |
|---|---|---|---|
| 测试数据 | 详情页测试依赖指定 id 的库存 | 修改/删除/领用场景需要更稳定的造数入口 | P0 |
| 原生弹层 | ActionSheet/Modal 自动选择未封装 | 删除、更多操作类测试只能验证入口 | P1 |
| 选择器 | picker 组件缺少稳定可控封装 | 自动选择一级/二级分类位置不够稳 | P1 |
| 数据层 | mock 目前用 storage 注入 | 云函数行为仍需单独集成测试 | P2 |

## 自我优化建议
| 优先级 | 建议 | 说明 |
|---|---|---|
| P0 | 增加测试专用造数入口 | 只在 e2e mock 模式启用，稳定创建库存和流水 |
| P1 | 将更多操作改为页面内 sheet | 方便测试，也减少原生弹层不可控问题 |
| P1 | 给 picker 的当前值和选项增加可读 test id | 自动化可以断言分类、位置选择结果 |
| P2 | 增加云函数单元测试 | 覆盖库存流水、补货和临期计算 |
`;

const file = path.resolve(__dirname, '../../docs/e2e-gap-report.md');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, output);
console.log(`written ${file}`);
