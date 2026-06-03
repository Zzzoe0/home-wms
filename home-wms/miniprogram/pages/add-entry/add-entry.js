Page({
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(2);
  },

  goQuickAdd() {
    wx.navigateTo({ url: '/pages/item-form/item-form' });
  },

  goCameraAdd() {
    wx.navigateTo({ url: '/pages/item-form/item-form?camera=1' });
  },

  goCategory() {
    wx.navigateTo({ url: '/pages/settings/settings?tab=category&action=chooseAdd' });
  },

  goLocation() {
    wx.navigateTo({ url: '/pages/settings/settings?tab=location&action=chooseAdd' });
  }
});
