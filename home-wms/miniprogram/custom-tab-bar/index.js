Component({
  data: {
    selected: 0,
    list: [
      {
        pagePath: '/pages/home/home',
        text: '首页',
        iconPath: '/assets/icons/home.svg'
      },
      {
        pagePath: '/pages/search/search',
        text: '库存',
        iconPath: '/assets/icons/box.svg'
      },
      {
        pagePath: '/pages/add-entry/add-entry',
        text: '新增',
        iconPath: '/assets/icons/plus.svg',
        primary: true
      },
      {
        pagePath: '/pages/reminders/reminders',
        text: '提醒',
        iconPath: '/assets/icons/bell.svg'
      },
      {
        pagePath: '/pages/family/family',
        text: '我的',
        iconPath: '/assets/icons/user.svg'
      }
    ]
  },

  methods: {
    switchTab(event) {
      const index = Number(event.currentTarget.dataset.index);
      const item = this.data.list[index];
      if (!item) return;
      wx.switchTab({ url: item.pagePath });
    },

    setSelected(index) {
      this.setData({ selected: index });
    }
  }
});
