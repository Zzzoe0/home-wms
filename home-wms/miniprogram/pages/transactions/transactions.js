const { listTransactions, restoreConsume } = require('../../utils/db');
const { TRANSACTION_LABELS } = require('../../utils/constants');

const TYPE_COLOR = {
  stock_in: 'green',
  add: 'green',
  update: 'blue',
  consume: 'orange',
  consume_restore: 'green',
  abnormal_delete: 'red',
  delete: 'red',
  sell: 'purple',
  expire_dispose: 'red',
  adjust_qty: 'blue',
  quantity_adjust: 'blue',
  move: 'gray',
  status_change: 'gray'
};

function viewTransaction(item) {
  const type = item.transactionType || item.type || 'update';
  const operatorText = displayOperator(item);
  return {
    ...item,
    type,
    typeLabel: TRANSACTION_LABELS[type] || '异动',
    typeColor: TYPE_COLOR[type] || 'gray',
    timeText: String(item.transactionDate || item.transactionTime || item.createdAt || '').slice(0, 10),
    operatorText,
    operatorAvatar: displayOperatorAvatar(item, operatorText),
    quantityText: item.transactionQty || item.quantity ? `${Number(item.transactionQty || item.quantity)}` : '',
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
  if (/爸爸|老公|爸|爹/.test(name)) return '/assets/icons/avatar-dad.svg';
  if (/妈妈|老婆|妈|娘/.test(name)) return '/assets/icons/avatar-mom.svg';
  if (/奶奶|姥姥|外婆|婆婆/.test(name)) return '/assets/icons/avatar-grandma.svg';
  if (/宝贝|宝宝|孩子|小朋友/.test(name)) return '/assets/icons/avatar-baby.svg';
  return '/assets/icons/avatar-member.svg';
}

Page({
  data: {
    transactions: [],
    filtered: [],
    tab: 'all',
    keyword: '',
    date: '',
    memberKeyword: '',
    tabs: [
      { key: 'all', label: '全部' },
      { key: 'stock_in', label: '新增入库' },
      { key: 'consume', label: '领用' },
      { key: 'sell', label: '卖出' },
      { key: 'expire_dispose', label: '过期处理' },
      { key: 'consume_restore', label: '还原' }
    ],
    loading: true
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const transactions = (await listTransactions(100)).map(viewTransaction);
      this.setData({ transactions, loading: false });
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

  onKeyword(event) {
    this.setData({ keyword: event.detail.value });
    this.applyFilter();
  },

  onMemberKeyword(event) {
    this.setData({ memberKeyword: event.detail.value });
    this.applyFilter();
  },

  onDateChange(event) {
    this.setData({ date: event.detail.value });
    this.applyFilter();
  },

  clearDate() {
    this.setData({ date: '' });
    this.applyFilter();
  },

  applyFilter() {
    const tab = this.data.tab;
    const keyword = String(this.data.keyword || '').trim().toLowerCase();
    const memberKeyword = String(this.data.memberKeyword || '').trim().toLowerCase();
    const date = this.data.date;
    this.setData({
      filtered: this.data.transactions.filter((item) => {
        const matchesType = tab === 'all' || item.type === tab;
        const matchesDate = !date || String(item.timeText || '').slice(0, 10) === date;
        const itemText = `${item.itemName || ''} ${item.category || ''} ${item.location || ''}`.toLowerCase();
        const memberText = `${item.operatorText || item.transactionUserId || item.createdBy || ''}`.toLowerCase();
        return matchesType
          && matchesDate
          && (!keyword || itemText.includes(keyword))
          && (!memberKeyword || memberText.includes(memberKeyword));
      })
    });
  },

  openItem(event) {
    const itemId = event.currentTarget.dataset.itemId;
    if (!itemId) return;
    wx.navigateTo({ url: `/pages/item-detail/item-detail?id=${itemId}` });
  },

  restore(event) {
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
      title: '领用还原',
      content: '会把这次领用数量加回库存，并新增一笔领用还原流水。',
      confirmColor: '#5d8a60',
      success: async (res) => {
        if (!res.confirm) return;
        await restoreConsume(id, 'using');
        wx.showToast({ title: '已还原', icon: 'success' });
        this.loadData();
      }
    });
  }
});
