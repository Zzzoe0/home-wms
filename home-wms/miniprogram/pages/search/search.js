const { listItems, removeItem, listTransactions } = require('../../utils/db');
const { ITEM_STATUS, SECOND_HAND_STATUS, TRANSACTION_LABELS } = require('../../utils/constants');
const { getCategoryNames, getLocationNames } = require('../../utils/prefs');
const { getExpiryReminder, isActiveStock } = require('../../utils/reminders');
const { resolveCloudImageUrl } = require('../../utils/image');

const secondHandMap = SECOND_HAND_STATUS.reduce((map, item) => ({ ...map, [item.value]: item.label }), {});
const statusMap = ITEM_STATUS.reduce((map, item) => ({ ...map, [item.value]: item.label }), {});
const SPECIAL_OPTIONS = [
  { value: 'expiry', label: '临期' },
  { value: 'expired', label: '已过期' },
  { value: 'resell', label: '可二手' },
  { value: 'safety', label: '需补货' }
];
const GROUP_OPTIONS = [
  { value: 'none', label: '不分组' },
  { value: 'location', label: '按位置分组' },
  { value: 'category', label: '按品类分组' },
  { value: 'buyer', label: '按购买人分组' },
  { value: 'platform', label: '按购买平台分组' }
];

function statusValue(item) {
  return item.itemStatus || item.usageStatus || 'unopened';
}

function enrich(item) {
  const expiry = getExpiryReminder(item);
  const rawPhoto = item.photoUrl || item.imageFileID || (item.photoUrls && item.photoUrls[0]) || '';
  return {
    ...item,
    rawPhoto,
    displayPhotoUrl: item.displayPhotoUrl || rawPhoto,
    category: item.categoryLevel2Name || item.category || item.categoryLevel1Name || '其他',
    location: item.locationLevel2Name || item.location || item.locationLevel1Name || '',
    categoryText: [item.categoryLevel1Name, item.categoryLevel2Name || item.category].filter(Boolean).join(' - ') || '其他',
    locationText: [item.locationLevel1Name, item.locationLevel2Name || item.location].filter(Boolean).join(' - ') || '未设置位置',
    usageStatusText: statusMap[statusValue(item)] || '',
    secondHandStatusText: item.isSecondHandable || item.canResell ? secondHandMap[item.secondHandStatus] || '可二手' : '',
    expiryTag: expiry ? expiry.title : ''
  };
}

async function enrichWithImage(item) {
  const viewItem = enrich(item);
  if (!viewItem.rawPhoto) return viewItem;
  return {
    ...viewItem,
    displayPhotoUrl: await resolveCloudImageUrl(viewItem.rawPhoto)
  };
}

function groupLabel(groupBy) {
  const option = GROUP_OPTIONS.find((item) => item.value === groupBy);
  return option ? option.label : '不分组';
}

function groupKey(item, groupBy) {
  if (groupBy === 'location') return item.locationText || item.locationLevel1Name || '未设置位置';
  if (groupBy === 'category') return item.categoryText || item.categoryLevel1Name || '未设置品类';
  if (groupBy === 'buyer') return item.buyerUserName || item.buyerName || '未填写购买人';
  if (groupBy === 'platform') return item.purchasePlatform || '未填写购买平台';
  return '';
}

function buildGroupedItems(list, groupBy) {
  if (groupBy === 'none') return [];
  const map = {};
  list.forEach((item) => {
    const key = groupKey(item, groupBy);
    map[key] = map[key] || [];
    map[key].push(item);
  });
  return Object.keys(map).map((key) => ({
    groupName: key,
    count: map[key].length,
    items: map[key]
  }));
}

function transactionView(item) {
  const operatorText = displayOperator(item);
  return {
    ...item,
    typeLabel: TRANSACTION_LABELS[item.transactionType || item.type] || item.transactionType || item.type || '异动',
    operatorText,
    operatorAvatar: displayOperatorAvatar(item, operatorText),
    timeText: String(item.transactionDate || item.transactionTime || item.createdAt || '').slice(0, 10)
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
  if (/爸爸|老公|爸|爹/.test(name)) return '/assets/icons/avatar-dad.svg';
  if (/妈妈|老婆|妈|娘/.test(name)) return '/assets/icons/avatar-mom.svg';
  if (/奶奶|姥姥|外婆|婆婆/.test(name)) return '/assets/icons/avatar-grandma.svg';
  if (/宝贝|宝宝|孩子|小朋友/.test(name)) return '/assets/icons/avatar-baby.svg';
  return '/assets/icons/avatar-member.svg';
}

function includesText(item, keyword) {
  if (!keyword) return true;
  const text = [
    item.itemName,
    item.name,
    item.category,
    item.categoryLevel1Name,
    item.categoryLevel2Name,
    item.location,
    item.locationLevel1Name,
    item.locationLevel2Name,
    item.remark,
    item.note,
    item.purchasePlatform
  ].join(' ').toLowerCase();
  return text.includes(keyword);
}

Page({
  data: {
    categories: [],
    locations: [],
    statusOptions: [{ value: '', label: '全部状态' }].concat(ITEM_STATUS),
    specialOptions: SPECIAL_OPTIONS,
    items: [],
    filtered: [],
    groupedItems: [],
    recentTransactions: [],
    activeFilters: [],
    keyword: '',
    searchFocus: false,
    category: '',
    location: '',
    status: '',
    specialFilters: [],
    showFilterPanel: false,
    inventoryMode: 'all',
    modeNotice: '',
    groupOptions: GROUP_OPTIONS,
    groupBy: 'none',
    groupByText: '不分组',
    loading: true
  },

  async onLoad(options) {
    this.setData({
      categories: await getCategoryNames(),
      locations: await getLocationNames(),
      category: options.category ? decodeURIComponent(options.category) : '',
      location: options.location ? decodeURIComponent(options.location) : '',
      groupBy: wx.getStorageSync('home_wms_inventory_group_by') || 'none',
      groupByText: groupLabel(wx.getStorageSync('home_wms_inventory_group_by') || 'none')
    });
    this.updateActiveFilters();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(1);
    const shouldFocus = wx.getStorageSync('home_wms_focus_search');
    if (shouldFocus) {
      wx.removeStorageSync('home_wms_focus_search');
      this.setData({ searchFocus: true });
    }
    const targetLocation = wx.getStorageSync('home_wms_search_location');
    if (targetLocation) {
      wx.removeStorageSync('home_wms_search_location');
      this.setData({ location: targetLocation });
      this.updateActiveFilters();
    }
    const view = wx.getStorageSync('home_wms_inventory_view');
    if (view) {
      wx.removeStorageSync('home_wms_inventory_view');
      this.setData({
        inventoryMode: view.mode || 'all',
        modeNotice: view.mode === 'transactionsToday' ? '今日异动入口暂未完成，先显示最近异动' : '',
        groupBy: view.groupBy || this.data.groupBy,
        groupByText: groupLabel(view.groupBy || this.data.groupBy)
      });
      if (view.groupBy) wx.setStorageSync('home_wms_inventory_group_by', view.groupBy);
    }
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const [items, transactions] = await Promise.all([
        listItems(500, { includeInactive: true }),
        listTransactions(20)
      ]);
      const viewItems = await Promise.all(items.map(enrichWithImage));
      this.setData({
        items: viewItems,
        recentTransactions: transactions.map(transactionView).slice(0, 5),
        loading: false
      });
      this.applyFilter();
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  onKeyword(event) {
    this.setData({ keyword: event.detail.value });
    this.applyFilter();
  },

  openFilterPanel() {
    this.setData({ showFilterPanel: true });
  },

  closeFilterPanel() {
    this.setData({ showFilterPanel: false });
  },

  chooseGroupBy() {
    wx.showActionSheet({
      itemList: GROUP_OPTIONS.map((item) => item.label),
      success: (res) => {
        const option = GROUP_OPTIONS[res.tapIndex] || GROUP_OPTIONS[0];
        wx.setStorageSync('home_wms_inventory_group_by', option.value);
        this.setData({ groupBy: option.value, groupByText: option.label });
        this.applyFilter();
      }
    });
  },

  setCategory(event) {
    this.setData({ category: event.currentTarget.dataset.category || '' });
    this.applyFilter();
  },

  setLocation(event) {
    this.setData({ location: event.currentTarget.dataset.location || '' });
    this.applyFilter();
  },

  setStatus(event) {
    this.setData({ status: event.currentTarget.dataset.status || '' });
    this.applyFilter();
  },

  toggleSpecialFilter(event) {
    const value = event.currentTarget.dataset.value;
    if (value === 'safety') {
      wx.setStorageSync('home_wms_reminder_tab', 'safety');
      wx.switchTab({ url: '/pages/reminders/reminders' });
      return;
    }
    const current = this.data.specialFilters;
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : current.concat(value);
    this.setData({ specialFilters: next });
    this.applyFilter();
  },

  removeFilter(event) {
    const type = event.currentTarget.dataset.type;
    const value = event.currentTarget.dataset.value;
    if (type === 'category') this.setData({ category: '' });
    if (type === 'location') this.setData({ location: '' });
    if (type === 'status') this.setData({ status: '' });
    if (type === 'special') this.setData({ specialFilters: this.data.specialFilters.filter((item) => item !== value) });
    this.applyFilter();
  },

  resetFilters() {
    this.setData({
      category: '',
      location: '',
      status: '',
      specialFilters: [],
      keyword: ''
    });
    this.applyFilter();
  },

  updateActiveFilters() {
    const filters = [];
    if (this.data.category) filters.push({ type: 'category', value: this.data.category, label: `分类：${this.data.category}` });
    if (this.data.location) filters.push({ type: 'location', value: this.data.location, label: `位置：${this.data.location}` });
    if (this.data.status) filters.push({ type: 'status', value: this.data.status, label: `状态：${statusMap[this.data.status] || this.data.status}` });
    this.data.specialFilters.forEach((value) => {
      const option = SPECIAL_OPTIONS.find((item) => item.value === value);
      filters.push({ type: 'special', value, label: option ? option.label : value });
    });
    this.setData({ activeFilters: filters });
  },

  applyFilter() {
    const keyword = String(this.data.keyword || '').trim().toLowerCase();
    const { category, location, status, specialFilters } = this.data;
    const filtered = this.data.items.filter((item) => {
      const matchesDefault = status ? true : isActiveStock(item);
      const matchesCategory = !category || [item.category, item.categoryLevel1Name, item.categoryLevel2Name].includes(category);
      const matchesLocation = !location || [item.location, item.locationLevel1Name, item.locationLevel2Name].includes(location);
      const matchesStatus = !status || statusValue(item) === status;
      const expiry = getExpiryReminder(item);
      const matchesSpecial = specialFilters.every((filter) => {
        if (filter === 'expiry') return expiry && ['expiry_soon', 'expiry_urgent'].includes(expiry.type);
        if (filter === 'expired') return expiry && expiry.type === 'expired';
        if (filter === 'resell') return Boolean(item.canResell || item.isSecondHandable);
        return true;
      });
      return matchesDefault
        && matchesCategory
        && matchesLocation
        && matchesStatus
        && matchesSpecial
        && includesText(item, keyword);
    });
    this.setData({
      filtered,
      groupedItems: buildGroupedItems(filtered, this.data.groupBy)
    });
    this.updateActiveFilters();
  },

  openItem(event) {
    wx.navigateTo({ url: `/pages/item-detail/item-detail?id=${event.currentTarget.dataset.id}` });
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/home' });
  },

  quickDelete(event) {
    const id = event.currentTarget.dataset.id;
    const name = event.currentTarget.dataset.name;
    wx.showModal({
      title: '删除库存记录',
      content: `确定删除「${name}」吗？适用于录错或重复录入，会写入异常删除流水。`,
      confirmColor: '#c24132',
      success: async (res) => {
        if (!res.confirm) return;
        await removeItem(id);
        wx.showToast({ title: '已删除', icon: 'success' });
        this.loadData();
      }
    });
  }
});
