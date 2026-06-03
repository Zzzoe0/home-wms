# home-wms

个人家庭库存管理系统，第一阶段为微信小程序。

## 当前模式

默认使用云开发家庭共享模式：

```js
globalData: {
  envId: '',
  useCloud: true
}
```

第一次使用时会自动创建“我的家庭”，库存、品类、位置都会按 `familyId` 存到云数据库。家庭成员可通过邀请码加入同一个家庭，共享编辑同一套库存。

## 打开方式

用微信开发者工具打开外层目录：

```text
/Users/zhujing/Documents/家庭库存系统
```

不要只打开 `home-wms/miniprogram`。

## 云开发部署

拿到真实小程序 AppID 并开通 CloudBase 后，修改：

```text
home-wms/miniprogram/app.js
```

把 `envId` 填成云环境 ID，或保持空字符串使用开发者工具当前云环境。

需要创建 collections：

```text
families
family_members
user_profiles
inventory_items
inventory_transactions
category_options
location_options
```

需要上传并部署云函数：

```text
familyApi
inventoryApi
prefsApi
recomputeReminders
```

建议在开发阶段先用云函数读写，数据库权限可设为“仅云函数可读写”。生产阶段再补精细安全规则。

如果家庭页提示加载失败或创建失败，优先检查：

1. `miniprogram/app.js` 的 `envId` 是否填了当前云环境 ID。
2. `familyApi` 是否已右键上传并部署，建议选择“云端安装依赖”。
3. 是否已创建 `families`、`family_members`、`user_profiles` 三个集合。
4. 数据库权限是否允许云函数读写。开发阶段建议集合权限设为“仅云函数可读写”。
