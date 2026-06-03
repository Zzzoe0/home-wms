App({
  globalData: {
    envId: 'cloud1-d3gemlevof7b822f7',
    useCloud: true
  },

  onLaunch() {
    if (!this.globalData.useCloud) return;
    if (!wx.cloud) {
      wx.showToast({ title: '请使用新版微信', icon: 'none' });
      return;
    }
    wx.cloud.init({
      env: this.globalData.envId || undefined,
      traceUser: true
    });
  }
});
