const { listItems } = require('../../utils/db');
const { buildReminderList } = require('../../utils/reminders');
const { getCategoryOptions } = require('../../utils/prefs');

function matchTab(reminder, tab) {
  if (tab === 'all') return true;
  if (tab === 'expiry') return ['expired', 'expiry_urgent', 'expiry_soon'].includes(reminder.type);
  if (tab === 'soon') return reminder.type === 'expiry_soon';
  if (tab === 'urgent') return reminder.type === 'expiry_urgent';
  if (tab === 'expired') return reminder.type === 'expired';
  if (tab === 'idle') return reminder.type === 'idle_second_hand';
  if (tab === 'stock') return reminder.type === 'stock_pause';
  if (tab === 'safety') return reminder.type === 'safety_stock';
  return true;
}

Page({
  data: {
    tab: 'all',
    reminders: [],
    filtered: [],
    loading: true
  },

  onLoad(options) {
    this.setData({ tab: options.tab || 'all' });
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(3);
    const targetTab = wx.getStorageSync('home_wms_reminder_tab');
    if (targetTab) {
      wx.removeStorageSync('home_wms_reminder_tab');
      this.setData({ tab: targetTab });
    }
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const items = await listItems(200);
      const categoryOptions = await getCategoryOptions();
      const reminders = buildReminderList(items, undefined, categoryOptions);
      this.setData({ reminders, loading: false });
      this.applyFilter();
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  switchTab(event) {
    this.setData({ tab: event.currentTarget.dataset.tab });
    this.applyFilter();
  },

  applyFilter() {
    this.setData({ filtered: this.data.reminders.filter((item) => matchTab(item, this.data.tab)) });
  },

  openItem(event) {
    if (!event.currentTarget.dataset.id) return;
    wx.navigateTo({ url: `/pages/item-detail/item-detail?id=${event.currentTarget.dataset.id}` });
  }
});
