const { listItems, removeItem, listTransactions, restoreConsume } = require('../../utils/db');
const { callCloud } = require('../../utils/cloud');
const { buildReminderList, effectiveItems } = require('../../utils/reminders');
const { getCategoryOptions, getLocationOptions, findCategory, findLocation } = require('../../utils/prefs');
const { TRANSACTION_LABELS } = require('../../utils/constants');

const HOME_VISIBLE_TYPES = ['stock_in', 'add', 'move', 'consume', 'consume_restore', 'sell'];

function categoryView(option) {
  return {
    name: option.name,
    parentName: option.parentName,
    icon: option.icon,
    iconPath: option.iconPath,
    color: option.color,
    hint: option.parentName || option.hint,
    safetyStock: option.safetyStock || 0,
    targetStock: option.targetStock || 0
  };
}

function itemView(item, categoryOptions) {
  const category = item.categoryLevel2Name || item.category || '其他';
  const location = item.locationLevel2Name || item.location || '';
  const meta = findCategory(category, categoryOptions);
  return {
    ...item,
    name: item.itemName || item.name,
    category,
    location,
    categoryIcon: meta.icon,
    categoryIconPath: meta.iconPath,
    categoryColor: meta.color
  };
}

function buildLocationCards(items, locationOptions) {
  const map = {};
  items.forEach((item) => {
    const location = item.location || '未归位';
    const category = item.category || '其他';
    if (!map[location]) {
      map[location] = {
        name: location,
        count: 0,
        categories: {}
      };
    }
    map[location].count += Number(item.quantity || 1);
    map[location].categories[category] = (map[location].categories[category] || 0) + Number(item.quantity || 1);
  });

  return Object.keys(map).map((name) => {
    const card = map[name];
    const topCategories = Object.keys(card.categories)
      .sort((a, b) => card.categories[b] - card.categories[a])
      .slice(0, 3)
      .join(' / ');
    const meta = findLocation(name, locationOptions);
    return {
      ...card,
      room: meta.room || '储物区',
      icon: meta.icon,
      iconPath: meta.iconPath,
      photoUrl: meta.photoUrl,
      imageFileID: meta.imageFileID,
      color: meta.color,
      topCategories
    };
  });
}

function buildLocationGroups(items, locationOptions) {
  const countMap = {};
  items.forEach((item) => {
    const location = item.location || '未归位';
    countMap[location] = (countMap[location] || 0) + Number(item.quantity || 1);
  });

  const groups = {};
  locationOptions.forEach((location) => {
    const room = location.room || '储物区';
    groups[room] = groups[room] || [];
    groups[room].push({
      ...location,
      count: countMap[location.name] || 0
    });
  });

  Object.keys(countMap).forEach((name) => {
    const exists = Object.keys(groups).some((room) => groups[room].some((item) => item.name === name));
    if (exists) return;
    const meta = findLocation(name, locationOptions);
    const room = meta.room || '储物区';
    groups[room] = groups[room] || [];
    groups[room].push({
      ...meta,
      name,
      count: countMap[name]
    });
  });

  return Object.keys(groups).map((room) => ({
    room,
    locations: groups[room]
  }));
}

const TX_META = {
  stock_in: { label: '入库', color: 'green' },
  add: { label: '入库', color: 'green' },
  move: { label: '移位', color: 'blue' },
  consume: { label: '领用', color: 'orange' },
  consume_restore: { label: '归还', color: 'green' },
  sell: { label: '卖出', color: 'purple' },
  quantity_adjust: { label: '盘点', color: 'blue' }
};

function greetingText() {
  const hour = new Date().getHours();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function isInventoryCheckTransaction(item = {}) {
  return (item.transactionType || item.type) === 'quantity_adjust' && /盘点/.test(String(item.reason || ''));
}

function shouldShowOnHome(item = {}) {
  if (item.isSystemCorrection) return false;
  const type = item.transactionType || item.type || 'update';
  if (HOME_VISIBLE_TYPES.includes(type)) return true;
  return isInventoryCheckTransaction(item);
}

function shouldCountToday(item = {}) {
  return !item.isSystemCorrection;
}

function transactionView(item) {
  const type = item.transactionType || item.type || 'update';
  const meta = TX_META[type] || { label: TRANSACTION_LABELS[type] || '异动', color: 'gray' };
  const operatorText = displayOperator(item);

  return {
    ...item,
    typeLabel: meta.label,
    typeColor: meta.color,
    timeText: String(item.transactionDate || item.createdAt || '').slice(0, 10),
    operatorText,
    operatorAvatar: displayOperatorAvatar(item, operatorText),
    restoredText: item.restoredByTransactionId || item.restoredAt ? '已还原' : ''
  };
}

function displayOperator(item = {}) {
  const name = String(item.transactionUserName || '').trim();
  if (name && !/^ov[A-Za-z0-9_-]{10,}/.test(name)) return name;
  return '未知成员';
}

function displayOperatorAvatar(item = {}, name = '') {
  const uploaded = item.transactionUserAvatar || item.operatorAvatar || item.avatarUrl || '';
  if (uploaded) return uploaded;
  if (/爸爸|老公|父亲/.test(name)) return '/assets/icons/avatar-dad.svg';
  if (/妈妈|老婆|母亲/.test(name)) return '/assets/icons/avatar-mom.svg';
  if (/奶奶|姥姥|外婆|婆婆/.test(name)) return '/assets/icons/avatar-grandma.svg';
  if (/宝贝|宝宝|孩子|小朋友/.test(name)) return '/assets/icons/avatar-baby.svg';
  return '/assets/icons/avatar-member.svg';
}

Page({
  data: {
    items: [],
    recentItems: [],
    todayReminders: [],
    recentTransactions: [],
    categoryCards: [],
    locationGroups: [],
    locationCards: [],
    todayTxCount: 0,
    totalValueText: '¥0.00',
    expiryCount: 0,
    idleCount: 0,
    safetyCount: 0,
    familyName: '',
    greeting: greetingText(),
    families: [],
    loading: true
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(0);
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const familyState = await callCloud('familyApi', { action: 'state' });
      if (familyState.needsFamily) {
        this.setData({ loading: false });
        wx.switchTab({ url: '/pages/family/family' });
        return;
      }
      const familyName = familyState.family ? familyState.family.name : '未选择家庭';
      const families = familyState.families || [];

      const [categoryOptions, locationOptions, items, rawTransactions] = await Promise.all([
        getCategoryOptions(),
        getLocationOptions(),
        listItems(100),
        listTransactions(50)
      ]);
      const categoryCards = categoryOptions.map(categoryView);
      const transactions = rawTransactions.map(transactionView);
      const reminders = buildReminderList(items, undefined, categoryOptions);
      const activeItems = effectiveItems(items);
      const viewItems = items.map((item) => itemView(item, categoryOptions));
      const today = new Date().toISOString().slice(0, 10);
      const homeTransactions = transactions.filter(shouldShowOnHome);
      const todayTxCount = transactions.filter((item) => shouldCountToday(item) && String(item.timeText || '').slice(0, 10) === today).length;
      const totalValue = activeItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.purchasePrice !== undefined ? item.purchasePrice : item.price || 0), 0);
      this.setData({
        items: viewItems,
        recentItems: viewItems.slice(0, 6),
        todayReminders: reminders.slice(0, 4),
        recentTransactions: homeTransactions.slice(0, 5),
        categoryCards,
        locationGroups: buildLocationGroups(activeItems, locationOptions),
        locationCards: buildLocationCards(activeItems, locationOptions),
        todayTxCount,
        totalValueText: `¥${totalValue.toFixed(2)}`,
        expiryCount: reminders.filter((item) => ['expired', 'expiry_urgent', 'expiry_soon'].includes(item.type)).length,
        idleCount: reminders.filter((item) => item.type === 'idle_second_hand').length,
        safetyCount: reminders.filter((item) => item.type === 'safety_stock').length,
        familyName,
        greeting: greetingText(),
        families,
        loading: false
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/item-form/item-form' });
  },

  goExpiry() {
    this.goReminderTab('soon');
  },

  goIdle() {
    this.goReminderTab('idle');
  },

  goSafety() {
    this.goReminderTab('safety');
  },

  goReminderTab(tab) {
    wx.setStorageSync('home_wms_reminder_tab', tab);
    wx.switchTab({ url: '/pages/reminders/reminders' });
  },

  goSearch() {
    wx.setStorageSync('home_wms_focus_search', true);
    wx.switchTab({ url: '/pages/search/search' });
  },

  goTransactions() {
    wx.setStorageSync('home_wms_inventory_view', { mode: 'transactionsToday' });
    wx.switchTab({ url: '/pages/search/search' });
  },

  goLocations() {
    wx.navigateTo({ url: '/pages/locations/locations' });
  },

  goAnalytics() {
    wx.setStorageSync('home_wms_inventory_view', { mode: 'all', groupBy: 'none' });
    wx.switchTab({ url: '/pages/search/search' });
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },

  goFamily() {
    wx.switchTab({ url: '/pages/family/family' });
  },

  switchFamily() {
    if (!this.data.families.length) {
      wx.switchTab({ url: '/pages/family/family' });
      return;
    }
    const names = this.data.families.map((item) => `${item.active ? '当前 · ' : ''}${item.family ? item.family.name : '家庭'}`);
    wx.showActionSheet({
      itemList: names.concat(['管理家庭']),
      success: async (res) => {
        if (res.tapIndex === names.length) {
          wx.switchTab({ url: '/pages/family/family' });
          return;
        }
        const target = this.data.families[res.tapIndex];
        if (!target || target.active) return;
        await callCloud('familyApi', { action: 'switch', familyId: target.familyId });
        wx.showToast({ title: '已切换家庭', icon: 'success' });
        this.loadData();
      }
    });
  },

  addCategory() {
    wx.navigateTo({ url: '/pages/settings/settings?tab=category&action=chooseAdd' });
  },

  addLocation() {
    wx.navigateTo({ url: '/pages/settings/settings?tab=location&action=chooseAdd' });
  },

  openLocation(event) {
    wx.setStorageSync('home_wms_search_location', event.currentTarget.dataset.location || '');
    wx.switchTab({ url: '/pages/search/search' });
  },

  addByLocation(event) {
    wx.navigateTo({ url: `/pages/item-form/item-form?location=${encodeURIComponent(event.currentTarget.dataset.location)}` });
  },

  addByCategory(event) {
    wx.navigateTo({ url: `/pages/item-form/item-form?category=${encodeURIComponent(event.currentTarget.dataset.category)}` });
  },

  manageCategory(event) {
    const name = event.currentTarget.dataset.category;
    this.openManageMenu('category', name);
  },

  manageLocation(event) {
    const name = event.currentTarget.dataset.location;
    this.openManageMenu('location', name);
  },

  openManageMenu(type, name) {
    const tab = type === 'location' ? 'location' : 'category';
    const label = type === 'location' ? '位置' : '品类';
    wx.showActionSheet({
      itemList: [`修改${label}`, `删除${label}`],
      success: (res) => {
        const action = res.tapIndex === 0 ? 'edit' : 'delete';
        wx.navigateTo({
          url: `/pages/settings/settings?tab=${tab}&action=${action}&name=${encodeURIComponent(name)}`
        });
      }
    });
  },

  openItem(event) {
    wx.navigateTo({ url: `/pages/item-detail/item-detail?id=${event.currentTarget.dataset.id}` });
  },

  quickDeleteItem(event) {
    const id = event.currentTarget.dataset.id;
    const name = event.currentTarget.dataset.name;
    wx.showModal({
      title: '脏数据处理',
      content: `确定将「${name}」标记为脏数据吗？适用于录错、测试或重复数据，不会再进入首页异动。`,
      confirmColor: '#c24132',
      success: async (res) => {
        if (!res.confirm) return;
        await removeItem(id);
        wx.showToast({ title: '已处理', icon: 'success' });
        this.loadData();
      }
    });
  },

  restoreTransaction(event) {
    const id = event.currentTarget.dataset.id;
    const type = event.currentTarget.dataset.type;
    const restored = event.currentTarget.dataset.restored;
    if (type !== 'consume') {
      wx.showToast({ title: '目前仅支持领用还原', icon: 'none' });
      return;
    }
    if (restored) {
      wx.showToast({ title: '已经还原过', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '异动还原',
      content: '会把库存恢复到这次异动前的状态，确定还原吗？',
      confirmColor: '#637b72',
      success: async (res) => {
        if (!res.confirm) return;
        await restoreConsume(id, 'using');
        wx.showToast({ title: '已还原', icon: 'success' });
        this.loadData();
      }
    });
  }
});
