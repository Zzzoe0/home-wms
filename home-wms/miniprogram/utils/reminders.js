const { DEFAULT_REMINDER_SETTINGS } = require('./constants');
const { daysBetween } = require('./format');

const INVALID_STATUSES = ['sold', 'used_up', 'expired_disposed', 'deleted', '已出手', '已用完', '已过期处理', '已删除'];
const ACTIVE_STATUSES = ['unopened', 'using', 'idle', '未开封', '使用中', '闲置中'];

function itemStatus(item) {
  return item.itemStatus || item.usageStatus || 'unopened';
}

function categoryName(item) {
  return item.categoryLevel2Name || item.category || item.categoryLevel1Name || '其他';
}

function quantity(item) {
  return Number(item.quantity || 0);
}

function isActiveStock(item) {
  return quantity(item) > 0 && ACTIVE_STATUSES.includes(itemStatus(item));
}

function effectiveItems(items) {
  return items.filter((item) => quantity(item) > 0 && !INVALID_STATUSES.includes(itemStatus(item)));
}

function getExpiryReminder(item, settings = DEFAULT_REMINDER_SETTINGS) {
  if (!isActiveStock(item)) return null;
  const days = daysBetween(item.expiryDate);
  if (days === null) return null;
  if (days < 0) return { type: 'expired', level: 'danger', title: '需要处理', message: `已过期 ${Math.abs(days)} 天` };
  if (days <= settings.expiryUrgentDays) return { type: 'expiry_urgent', level: 'danger', title: '紧急消耗', message: `${days} 天后过期` };
  if (days <= settings.expirySoonDays) return { type: 'expiry_soon', level: 'warning', title: '优先使用', message: `${days} 天后过期` };
  return null;
}

function getIdleReminder(item, settings = DEFAULT_REMINDER_SETTINGS) {
  if (!item.canResell && !item.isSecondHandable) return null;
  if (quantity(item) <= 0 || itemStatus(item) !== 'idle') return null;
  const baseDate = item.purchaseDate || item.createdAt;
  const idleDays = baseDate ? Math.abs(daysBetween(baseDate)) : 0;
  if (idleDays < settings.idleSecondHandDays) return null;
  return { type: 'idle_second_hand', level: 'info', title: '建议上架闲鱼', message: `闲置约 ${idleDays} 天` };
}

function getStockPauseReminders(items, settings = DEFAULT_REMINDER_SETTINGS) {
  const grouped = {};
  effectiveItems(items).forEach((item) => {
    if (itemStatus(item) !== 'unopened') return;
    const key = `${categoryName(item)}::${item.itemName || item.name}`;
    grouped[key] = grouped[key] || { item, quantity: 0 };
    grouped[key].quantity += quantity(item);
  });
  return Object.keys(grouped)
    .map((key) => grouped[key])
    .filter((group) => group.quantity > settings.stockPauseThreshold)
    .map((group) => ({
      item: group.item,
      type: 'stock_pause',
      level: 'warning',
      title: '暂停购买',
      message: `同类未开封 ${group.quantity} 个`
    }));
}

function getSafetyStockReminders(items, categoryOptions = []) {
  const grouped = {};
  effectiveItems(items).forEach((item) => {
    const category = categoryName(item);
    grouped[category] = grouped[category] || { quantity: 0, item };
    grouped[category].quantity += quantity(item);
  });

  return categoryOptions
    .filter((category) => Number(category.safetyStockQty !== undefined ? category.safetyStockQty : category.safetyStock || 0) > 0)
    .filter((category) => Number(grouped[category.name] ? grouped[category.name].quantity : 0) <= Number(category.safetyStockQty !== undefined ? category.safetyStockQty : category.safetyStock || 0))
    .map((category) => {
      const current = grouped[category.name] ? grouped[category.name].quantity : 0;
      const target = Number(category.targetStockQty !== undefined ? category.targetStockQty : category.targetStock || category.restockTarget || category.safetyStockQty || category.safetyStock || 0);
      const replenishQty = Math.max(target - current, 0);
      return {
        item: {
          _id: '',
          itemName: category.name,
          name: category.name,
          category: category.name,
          categoryLevel2Name: category.name,
          quantity: current
        },
        type: 'safety_stock',
        level: 'warning',
        title: '需补货',
        message: `当前 ${current}，建议补 ${replenishQty}`
      };
    });
}

function buildReminderList(items, settings = DEFAULT_REMINDER_SETTINGS, categoryOptions = []) {
  const reminders = [];
  items.forEach((item) => {
    const expiry = getExpiryReminder(item, settings);
    const idle = getIdleReminder(item, settings);
    if (expiry) reminders.push({ item, ...expiry });
    if (idle) reminders.push({ item, ...idle });
  });
  return reminders
    .concat(getStockPauseReminders(items, settings))
    .concat(getSafetyStockReminders(items, categoryOptions));
}

module.exports = {
  effectiveItems,
  isActiveStock,
  getExpiryReminder,
  getIdleReminder,
  getStockPauseReminders,
  getSafetyStockReminders,
  buildReminderList
};
