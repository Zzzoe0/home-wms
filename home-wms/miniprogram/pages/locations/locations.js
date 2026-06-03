const { listItems } = require('../../utils/db');
const { getLocationOptions, findLocation } = require('../../utils/prefs');

function groupLocations(items, options) {
  const counts = {};
  const details = {};
  items.forEach((item) => {
    const name = item.locationLevel2Name || item.location || '未归位';
    counts[name] = (counts[name] || 0) + Number(item.quantity || 0);
    details[name] = details[name] || [];
    if (details[name].length < 3) details[name].push(item.categoryLevel2Name || item.category || '其他');
  });

  const names = Array.from(new Set(options.map((item) => item.name).concat(Object.keys(counts))));
  return names.map((name) => {
    const meta = findLocation(name, options);
    return {
      name,
      room: meta.room || meta.parentName || '储物间',
      icon: meta.icon,
      iconPath: meta.iconPath,
      photoUrl: meta.photoUrl,
      imageFileID: meta.imageFileID,
      color: meta.color || '#f6efe2',
      count: counts[name] || 0,
      hint: (details[name] || []).join(' / ') || meta.hint || '还没有库存'
    };
  }).sort((a, b) => b.count - a.count);
}

Page({
  data: {
    locations: [],
    loading: true
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const items = await listItems(500);
      const options = await getLocationOptions();
      this.setData({ locations: groupLocations(items, options), loading: false });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  openLocation(event) {
    wx.setStorageSync('home_wms_search_location', event.currentTarget.dataset.location || '');
    wx.switchTab({ url: '/pages/search/search' });
  },

  manage() {
    wx.navigateTo({ url: '/pages/settings/settings?tab=location' });
  }
});
