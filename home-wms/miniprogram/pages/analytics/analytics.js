const { listItems, listTransactions } = require('../../utils/db');
const { buildReminderList } = require('../../utils/reminders');
const { getCategoryOptions } = require('../../utils/prefs');

function money(value) {
  return `¥${Number(value || 0).toFixed(2)}`;
}

function dateKey(offset) {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return date.toISOString().slice(5, 10);
}

function buildBars(transactions) {
  const map = {};
  transactions.forEach((item) => {
    const key = String(item.transactionDate || item.transactionTime || item.createdAt || '').slice(5, 10);
    if (!key) return;
    map[key] = (map[key] || 0) + 1;
  });
  const rows = [6, 5, 4, 3, 2, 1, 0].map((offset) => {
    const day = dateKey(offset);
    return { day, value: map[day] || 0 };
  });
  const max = Math.max(1, ...rows.map((item) => item.value));
  return rows.map((item) => ({
    ...item,
    height: Math.max(12, Math.round((item.value / max) * 130))
  }));
}

Page({
  data: {
    stats: [],
    bars: [],
    totalValue: '¥0.00',
    loading: true
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const items = await listItems(500);
      const categoryOptions = await getCategoryOptions();
      const reminders = buildReminderList(items, undefined, categoryOptions);
      const transactions = await listTransactions(80);
      const today = new Date().toISOString().slice(0, 10);
      const todayTx = transactions.filter((item) => String(item.transactionDate || item.transactionTime || item.createdAt || '').slice(0, 10) === today).length;
      const totalValue = items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.purchasePrice !== undefined ? item.purchasePrice : item.price || 0), 0);
      this.setData({
        totalValue: money(totalValue),
        stats: [
          { label: '今日异动', value: todayTx, unit: '次', delta: '实时记录' },
          { label: '临期库存', value: reminders.filter((item) => ['expired', 'expiry_urgent', 'expiry_soon'].includes(item.type)).length, unit: '件', delta: '需优先处理' },
          { label: '需补货', value: reminders.filter((item) => item.type === 'safety_stock').length, unit: '类', delta: '低于安全库存' },
          { label: '闲置二手', value: reminders.filter((item) => item.type === 'idle_second_hand').length, unit: '件', delta: '可考虑上架' }
        ],
        bars: buildBars(transactions),
        loading: false
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  }
});
