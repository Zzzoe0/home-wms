const CATEGORIES = ['宠物用品', '食品', '日化', '电子产品', '滑雪用品', '家居用品', '其他'];
const LOCATIONS = ['冰箱上层', '冰箱冷冻层', '电视柜', '洗漱柜', '第一层', '猫粮区'];
const ROOMS = ['厨房', '客厅', '卫生间', '储物柜', '冰箱', '阳台', '猫咪用品区'];

const CATEGORY_TREE = [
  {
    name: '宠物用品',
    icon: '🐾',
    color: '#d8ead7',
    children: [
      { name: '猫粮', icon: '🐱', color: '#d8ead7', safetyStock: 1, targetStock: 3, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 },
      { name: '猫砂', icon: '🧺', color: '#d8ead7', safetyStock: 1, targetStock: 2, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }
    ]
  },
  {
    name: '食品',
    icon: '🍎',
    color: '#f6dca8',
    children: [
      { name: '咖啡豆', icon: '☕', color: '#f6dca8', safetyStock: 0, targetStock: 2, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 },
      { name: '冷冻食品', icon: '❄️', color: '#dcecf2', safetyStock: 0, targetStock: 2, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }
    ]
  },
  {
    name: '日化',
    icon: '🧴',
    color: '#d9e9ef',
    children: [
      { name: '面霜', icon: '🧴', color: '#e8d9df', safetyStock: 0, targetStock: 1, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 },
      { name: '洗发水', icon: '🫧', color: '#d9e9ef', safetyStock: 1, targetStock: 2, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }
    ]
  },
  { name: '电子产品', icon: '🔌', color: '#d6dfed', children: [{ name: '配件', icon: '🔌', color: '#d6dfed', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '滑雪用品', icon: '⛷️', color: '#dcecf2', children: [{ name: '装备', icon: '⛷️', color: '#dcecf2', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '家居用品', icon: '🏠', color: '#eadfcd', children: [{ name: '收纳', icon: '🗄️', color: '#eadfcd', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '其他', icon: '📦', color: '#e4e0d8', children: [{ name: '其他', icon: '📦', color: '#e4e0d8', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] }
];

const LOCATION_TREE = [
  { name: '厨房', icon: '🍳', color: '#f2dec9', children: [{ name: '冰箱上层', icon: '🧊', color: '#dcecf2' }, { name: '冰箱冷冻层', icon: '❄️', color: '#d6dfed' }, { name: '橱柜', icon: '🗄️', color: '#f2dec9' }] },
  { name: '客厅', icon: '🏡', color: '#e8ddd8', children: [{ name: '电视柜', icon: '📺', color: '#e8ddd8' }] },
  { name: '卫生间', icon: '🫧', color: '#d9e9ef', children: [{ name: '洗漱柜', icon: '🧴', color: '#d9e9ef' }] },
  { name: '储物柜', icon: '🗄️', color: '#e4e0d8', children: [{ name: '第一层', icon: '📦', color: '#e4e0d8' }] },
  { name: '冰箱', icon: '🧊', color: '#dcecf2', children: [{ name: '冷藏区', icon: '🥛', color: '#dcecf2' }, { name: '冷冻区', icon: '❄️', color: '#d6dfed' }] },
  { name: '阳台', icon: '🌿', color: '#d8ead7', children: [{ name: '清洁区', icon: '🧹', color: '#d8ead7' }] },
  { name: '猫咪用品区', icon: '🐾', color: '#d8ead7', children: [{ name: '猫粮区', icon: '🐱', color: '#d8ead7' }] }
];

const CATEGORY_META = CATEGORY_TREE.reduce((map, parent) => {
  map[parent.name] = { icon: parent.icon, color: parent.color, hint: `${parent.children.length} 个子类` };
  parent.children.forEach((child) => {
    map[child.name] = {
      icon: child.icon || parent.icon,
      color: child.color || parent.color,
      hint: parent.name,
      safetyStock: child.safetyStock || 0,
      targetStock: child.targetStock || 0
    };
  });
  return map;
}, {});

const LOCATION_META = LOCATION_TREE.reduce((map, parent) => {
  map[parent.name] = { icon: parent.icon, color: parent.color };
  parent.children.forEach((child) => {
    map[child.name] = { icon: child.icon || parent.icon, color: child.color || parent.color, room: parent.name };
  });
  return map;
}, {});

const DEFAULT_LOCATION_ROOMS = LOCATION_TREE.reduce((map, parent) => {
  parent.children.forEach((child) => { map[child.name] = parent.name; });
  return map;
}, {});

const ICON_OPTIONS = ['☀️', '🌙', '🐾', '🐱', '🧺', '🍎', '🥕', '🥚', '🥛', '🍟', '🍺', '☕', '🧴', '🪥', '🫧', '💊', '🔌', '🎧', '📷', '❄️', '⛷️', '🎨', '📚', '📦', '🗄️', '🏠', '🏡', '🧊', '🍳', '🌿', '✨', '⭐'];

const COLOR_OPTIONS = ['#f6dca8', '#f4b8b1', '#ef8f7f', '#d95362', '#e7a2a5', '#e86e78', '#e8b8bd', '#ef7868', '#f08058', '#f7c8ad', '#a87be8', '#967ab3', '#b98bd0', '#c9bfdd', '#d9e9ef', '#dcecf2', '#d8ead7', '#e4e0d8'];

const ITEM_STATUS = [
  { value: 'unopened', label: '未开封' },
  { value: 'using', label: '使用中' },
  { value: 'idle', label: '闲置中' },
  { value: 'sold', label: '已出手' },
  { value: 'used_up', label: '已用完' },
  { value: 'expired_disposed', label: '已过期处理' },
  { value: 'deleted', label: '已删除' }
];

const USAGE_STATUS = ITEM_STATUS;

const SECOND_HAND_STATUS = [
  { value: 'none', label: '不处理' },
  { value: 'todo', label: '待上架' },
  { value: 'listed', label: '已上架' },
  { value: 'sold', label: '已卖出' }
];

const TRANSACTION_TYPES = {
  STOCK_IN: 'stock_in',
  CONSUME: 'consume',
  CONSUME_RESTORE: 'consume_restore',
  ABNORMAL_DELETE: 'abnormal_delete',
  SELL: 'sell',
  EXPIRE_DISPOSE: 'expire_dispose',
  ADJUST_QTY: 'quantity_adjust',
  MOVE: 'move',
  STATUS_CHANGE: 'status_change',
  UPDATE: 'update'
};

const TRANSACTION_LABELS = {
  stock_in: '新增入库',
  add: '新增入库',
  consume: '领用',
  consume_restore: '领用还原',
  abnormal_delete: '异常删除',
  delete: '异常删除',
  sell: '卖出',
  expire_dispose: '过期处理',
  adjust_qty: '数量调整',
  quantity_adjust: '数量调整',
  move: '位置调整',
  status_change: '状态调整',
  update: '资料修改'
};

const DEFAULT_REMINDER_SETTINGS = {
  expirySoonDays: 30,
  expiryUrgentDays: 7,
  idleSecondHandDays: 60,
  stockPauseThreshold: 3
};

module.exports = {
  CATEGORIES,
  CATEGORY_TREE,
  CATEGORY_META,
  LOCATIONS,
  LOCATION_TREE,
  ROOMS,
  LOCATION_META,
  DEFAULT_LOCATION_ROOMS,
  ICON_OPTIONS,
  COLOR_OPTIONS,
  ITEM_STATUS,
  USAGE_STATUS,
  SECOND_HAND_STATUS,
  TRANSACTION_TYPES,
  TRANSACTION_LABELS,
  DEFAULT_REMINDER_SETTINGS
};
