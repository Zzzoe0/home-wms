const { getItem, updateItem, removeItem, consumeItem, sellItem, expireItem, adjustQuantity, adjustStatus, uploadItemImage, listItemTransactions, restoreConsume } = require('../../utils/db');
const { getExpiryReminder, getIdleReminder } = require('../../utils/reminders');
const { ITEM_STATUS, TRANSACTION_LABELS } = require('../../utils/constants');
const { moneyText, todayString } = require('../../utils/format');
const { resolveCloudImageUrl } = require('../../utils/image');

function statusLabel(value) {
  const status = ITEM_STATUS.find((item) => item.value === value);
  return status ? status.label : '未开封';
}

function moneyOrEmpty(value) {
  if (value === undefined || value === null || value === '') return '未填写';
  return moneyText(value);
}

function yesNo(value) {
  return value ? '是' : '否';
}

function buildDetailRows(item, currentStatusLabel) {
  return [
    { label: '物品名称', value: item.itemName || item.name || '未填写' },
    { label: '分类', value: item.categoryText || item.category || '未填写' },
    { label: '存放位置', value: item.locationText || item.location || '未填写' },
    { label: '当前数量', value: `${item.quantity || 0} ${item.unit || '件'}` },
    { label: '购买日期', value: item.purchaseDate || '未填写' },
    { label: '单价', value: moneyOrEmpty(item.purchasePrice !== undefined ? item.purchasePrice : item.price) },
    { label: '总金额', value: moneyOrEmpty(item.totalAmount) },
    { label: '价格方式', value: item.priceInputMode === 'unit' ? '按单价录入' : '按总价录入' },
    { label: '购买平台', value: item.purchasePlatform || '未填写' },
    { label: '购买人', value: item.buyerName || '未填写' },
    { label: '有效日期', value: item.expiryDate || '无' },
    { label: '物品状态', value: currentStatusLabel },
    { label: '可二手', value: yesNo(item.canResell || item.isSecondHandable) },
    { label: '预估二手价', value: moneyOrEmpty(item.expectedResellPrice) },
    { label: '实际售卖价', value: moneyOrEmpty(item.actualResellPrice) }
  ];
}

function zeroStatusWarning(item) {
  const status = item.itemStatus || item.usageStatus || 'unopened';
  if (Number(item.quantity || 0) !== 0) return '';
  if (!['unopened', 'using', 'idle', '未开封', '使用中', '闲置中'].includes(status)) return '';
  return '当前数量为 0，建议将状态调整为已用完/已出手/已过期处理。';
}

function viewTransaction(item) {
  const type = item.transactionType || item.type;
  const originalQty = Number(item.transactionQty || item.quantity || 0);
  const restoredQty = Number(item.restoredQty || (item.restoredByTransactionId ? originalQty : 0));
  const availableRestoreQty = type === 'consume' ? Math.max(originalQty - restoredQty, 0) : 0;
  const operatorText = displayOperator(item);
  return {
    ...item,
    typeLabel: TRANSACTION_LABELS[type] || '异动',
    timeText: String(item.transactionDate || item.transactionTime || item.createdAt || '').slice(0, 10),
    qtyText: item.transactionQty || item.quantity ? `${Number(item.transactionQty || item.quantity)} ${item.unit || ''}` : '',
    operatorText,
    operatorAvatar: displayOperatorAvatar(item, operatorText),
    restoredQty,
    availableRestoreQty,
    restoredText: type === 'consume' && restoredQty > 0
      ? (availableRestoreQty > 0 ? `已还原 ${restoredQty}，剩余可还原 ${availableRestoreQty}` : '已还原')
      : ''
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
    id: '',
    item: {},
    reminders: [],
    transactions: [],
    statusLabels: ITEM_STATUS.map((item) => item.label),
    statusIndex: 0,
    statusLabel: '',
    detailRows: [],
    zeroStatusWarning: '',
    showConsume: false,
    showRestoreList: false,
    showRestoreForm: false,
    showSellForm: false,
    showExpireForm: false,
    showAdjustQtyForm: false,
    restoreCandidates: [],
    restoreForm: {
      transactionId: '',
      originalQty: 0,
      restoredQty: 0,
      availableQty: 0,
      quantity: 1,
      reason: ''
    },
    consumeForm: {
      quantity: 1,
      transactionDate: todayString(),
      reason: '',
      note: ''
    },
    sellForm: {
      quantity: 1,
      actualResellPrice: '',
      remark: ''
    },
    expireForm: {
      quantity: 1,
      reason: ''
    },
    adjustQtyForm: {
      currentQty: 0,
      afterQty: 0,
      reason: ''
    },
    consumeAfterQty: 0,
    consumeUser: '当前成员',
    consuming: false,
    imageUploading: false
  },

  onLoad(options) {
    this.setData({ id: options.id || '' });
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    if (!this.data.id) return;
    try {
      const item = await getItem(this.data.id);
      if (!item) {
        wx.showToast({ title: '库存不存在', icon: 'none' });
        return;
      }
      const status = item.itemStatus || item.usageStatus || 'unopened';
      const statusIndex = Math.max(ITEM_STATUS.findIndex((entry) => entry.value === status), 0);
      const currentStatusLabel = statusLabel(status);
      const expiry = getExpiryReminder(item);
      const idle = getIdleReminder(item);
      const transactions = (await listItemTransactions(this.data.id, 20)).map(viewTransaction);
      const rawPhoto = item.photoUrl || item.imageFileID || (item.photoUrls && item.photoUrls[0]) || '';
      const displayPhotoUrl = await resolveCloudImageUrl(rawPhoto);
      const viewItem = {
        ...item,
        priceText: moneyText(item.purchasePrice !== undefined ? item.purchasePrice : item.price),
        totalAmountText: moneyOrEmpty(item.totalAmount),
        itemName: item.itemName || item.name,
        photoUrl: item.photoUrl || item.imageFileID || '',
        displayPhotoUrl,
        categoryText: [item.categoryLevel1Name, item.categoryLevel2Name || item.category].filter(Boolean).join(' > '),
        locationText: [item.locationLevel1Name, item.locationLevel2Name || item.location].filter(Boolean).join(' > ')
      };
      this.setData({
        item: viewItem,
        reminders: [expiry, idle].filter(Boolean),
        transactions,
        statusIndex,
        statusLabel: currentStatusLabel,
        detailRows: buildDetailRows(viewItem, currentStatusLabel),
        zeroStatusWarning: zeroStatusWarning(viewItem)
      });
    } catch (error) {
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  async changeStatus(event) {
    const index = Number(event.detail.value);
    const status = ITEM_STATUS[index];
    await adjustStatus(this.data.id, { itemStatus: status.value, reason: '状态调整' });
    this.loadData();
  },

  edit() {
    wx.navigateTo({ url: `/pages/item-form/item-form?id=${this.data.id}` });
  },

  openConsume() {
    if (Number(this.data.item.quantity || 0) <= 0) {
      wx.showToast({ title: '库存为 0，不能领用', icon: 'none' });
      return;
    }
    this.setData({
      showConsume: true,
      consumeAfterQty: Math.max(Number(this.data.item.quantity || 0) - 1, 0),
      consumeForm: {
        quantity: 1,
        transactionDate: todayString(),
        reason: '',
        note: ''
      }
    });
  },

  closeConsume() {
    this.setData({ showConsume: false });
  },

  onConsumeInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`consumeForm.${field}`]: event.detail.value });
    if (field === 'quantity') {
      const quantity = Math.max(Number(event.detail.value || 1), 1);
      this.setData({ consumeAfterQty: Math.max(Number(this.data.item.quantity || 0) - quantity, 0) });
    }
  },

  onConsumeDate(event) {
    this.setData({ 'consumeForm.transactionDate': event.detail.value });
  },

  async saveConsume() {
    const form = this.data.consumeForm;
    const quantity = Math.max(Number(form.quantity || 1), 1);
    if (quantity > Number(this.data.item.quantity || 0)) {
      wx.showToast({ title: '数量超过库存', icon: 'none' });
      return;
    }

    this.setData({ consuming: true });
    try {
      const afterQty = Number(this.data.item.quantity || 0) - quantity;
      const doConsume = async (nextStatus) => {
        await consumeItem(this.data.id, {
          quantity,
          transactionDate: form.transactionDate,
          reason: form.reason,
          note: form.note,
          nextStatus
        });
      };
      if (afterQty === 0) {
        wx.showModal({
          title: '库存将变为 0',
          content: '这次领用后库存为 0，是否将状态改为“已用完”？',
          confirmText: '改为已用完',
          cancelText: '保持状态',
          confirmColor: '#5d8a60',
          success: async (res) => {
            try {
              await doConsume(res.confirm ? 'used_up' : this.data.item.itemStatus);
              wx.showToast({ title: '已领用', icon: 'success' });
              this.setData({ showConsume: false });
              this.loadData();
            } catch (error) {
              wx.showToast({ title: '记录失败', icon: 'none' });
            } finally {
              this.setData({ consuming: false });
            }
          }
        });
        return;
      }
      await consumeItem(this.data.id, {
        quantity,
        transactionDate: form.transactionDate,
        reason: form.reason,
        note: form.note
      });
      wx.showToast({ title: '已领用', icon: 'success' });
      this.setData({ showConsume: false });
      this.loadData();
    } catch (error) {
      wx.showToast({ title: '记录失败', icon: 'none' });
    } finally {
      this.setData({ consuming: false });
    }
  },

  chooseDetailPhoto() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        this.setData({ imageUploading: true });
        try {
          const url = await uploadItemImage(file.tempFilePath);
          await updateItem(this.data.id, {
            photoUrl: url,
            imageFileID: url,
            photoUrls: [url].concat(this.data.item.photoUrls || []).slice(0, 6)
          });
          wx.showToast({ title: '图片已更新', icon: 'success' });
          this.loadData();
        } catch (error) {
          wx.showToast({ title: '上传失败', icon: 'none' });
        } finally {
          this.setData({ imageUploading: false });
        }
      }
    });
  },

  moreActions() {
    wx.showActionSheet({
      itemList: ['领用还原', '卖出', '过期处理', '数量调整', '位置调整', '状态调整', '异常录入删除'],
      success: (res) => {
        if (res.tapIndex === 0) this.promptRestoreLastConsume();
        if (res.tapIndex === 1) this.promptSell();
        if (res.tapIndex === 2) this.promptExpire();
        if (res.tapIndex === 3) this.promptAdjustQty();
        if (res.tapIndex === 4) this.edit();
        if (res.tapIndex === 5) this.promptStatus();
        if (res.tapIndex === 6) this.remove();
      }
    });
  },

  promptRestoreLastConsume() {
    const restoreCandidates = this.data.transactions.filter((item) => item.transactionType === 'consume' && Number(item.availableRestoreQty || 0) > 0);
    if (!restoreCandidates.length) {
      wx.showToast({ title: '没有可还原的领用流水', icon: 'none' });
      return;
    }
    this.setData({ showRestoreList: true, restoreCandidates });
  },

  closeRestoreList() {
    this.setData({ showRestoreList: false });
  },

  closeRestoreForm() {
    this.setData({ showRestoreForm: false });
  },

  openRestoreForm(event) {
    const id = event.currentTarget.dataset.id;
    const tx = this.data.transactions.find((item) => item._id === id);
    if (!tx || Number(tx.availableRestoreQty || 0) <= 0) return;
    this.setData({
      showRestoreList: false,
      showRestoreForm: true,
      restoreForm: {
        transactionId: tx._id,
        originalQty: Number(tx.transactionQty || tx.quantity || 0),
        restoredQty: Number(tx.restoredQty || 0),
        availableQty: Number(tx.availableRestoreQty || 0),
        quantity: Number(tx.availableRestoreQty || 0),
        reason: '领用还原'
      }
    });
  },

  onRestoreInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`restoreForm.${field}`]: event.detail.value });
  },

  async submitRestore() {
    const form = this.data.restoreForm;
    const quantity = Number(form.quantity || 0);
    if (quantity <= 0) {
      wx.showToast({ title: '还原数量必须大于 0', icon: 'none' });
      return;
    }
    if (quantity > Number(form.availableQty || 0)) {
      wx.showToast({ title: '超过可还原数量', icon: 'none' });
      return;
    }
    try {
      await restoreConsume(form.transactionId, 'using', { quantity, reason: form.reason || '领用还原' });
      wx.showToast({ title: '已还原', icon: 'success' });
      this.setData({ showRestoreForm: false });
      this.loadData();
    } catch (error) {
      wx.showToast({ title: error.message || '还原失败', icon: 'none' });
    }
  },

  promptSell() {
    if (!this.data.item.canResell && !this.data.item.isSecondHandable) {
      wx.showToast({ title: '该物品未开启二手售卖', icon: 'none' });
      return;
    }
    if (Number(this.data.item.quantity || 0) <= 0) {
      wx.showToast({ title: '库存为 0，不能卖出', icon: 'none' });
      return;
    }
    this.setData({
      showSellForm: true,
      sellForm: {
        quantity: 1,
        actualResellPrice: this.data.item.expectedResellPrice || '',
        remark: ''
      }
    });
  },

  promptExpire() {
    if (Number(this.data.item.quantity || 0) <= 0) {
      wx.showToast({ title: '库存为 0，不能处理', icon: 'none' });
      return;
    }
    this.setData({
      showExpireForm: true,
      expireForm: {
        quantity: 1,
        reason: ''
      }
    });
  },

  promptAdjustQty() {
    const currentQty = Number(this.data.item.quantity || 0);
    this.setData({
      showAdjustQtyForm: true,
      adjustQtyForm: {
        currentQty,
        afterQty: currentQty,
        reason: ''
      }
    });
  },

  closeSellForm() {
    this.setData({ showSellForm: false });
  },

  closeExpireForm() {
    this.setData({ showExpireForm: false });
  },

  closeAdjustQtyForm() {
    this.setData({ showAdjustQtyForm: false });
  },

  onSellInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`sellForm.${field}`]: event.detail.value });
  },

  onExpireInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`expireForm.${field}`]: event.detail.value });
  },

  onAdjustQtyInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`adjustQtyForm.${field}`]: event.detail.value });
  },

  async submitSell() {
    const form = this.data.sellForm;
    const quantity = Number(form.quantity || 0);
    if (quantity <= 0) {
      wx.showToast({ title: '请填写卖出数量', icon: 'none' });
      return;
    }
    if (quantity > Number(this.data.item.quantity || 0)) {
      wx.showToast({ title: '卖出数量超过库存', icon: 'none' });
      return;
    }
    const result = await sellItem(this.data.id, {
      quantity,
      actualResellPrice: Number(form.actualResellPrice || 0),
      reason: '卖出',
      remark: form.remark || ''
    });
    if (result.error) wx.showToast({ title: result.error, icon: 'none' });
    else {
      wx.showToast({ title: '已记录卖出', icon: 'success' });
      this.setData({ showSellForm: false });
      this.loadData();
    }
  },

  async submitExpire() {
    const form = this.data.expireForm;
    const quantity = Number(form.quantity || 0);
    if (quantity <= 0) {
      wx.showToast({ title: '请填写处理数量', icon: 'none' });
      return;
    }
    if (quantity > Number(this.data.item.quantity || 0)) {
      wx.showToast({ title: '处理数量超过库存', icon: 'none' });
      return;
    }
    if (!String(form.reason || '').trim()) {
      wx.showToast({ title: '请填写处理原因', icon: 'none' });
      return;
    }
    const result = await expireItem(this.data.id, {
      quantity,
      reason: form.reason
    });
    if (result.error) wx.showToast({ title: result.error, icon: 'none' });
    else {
      wx.showToast({ title: '已处理', icon: 'success' });
      this.setData({ showExpireForm: false });
      this.loadData();
    }
  },

  async submitAdjustQty() {
    const form = this.data.adjustQtyForm;
    const afterQty = Number(form.afterQty);
    if (Number.isNaN(afterQty) || afterQty < 0) {
      wx.showToast({ title: '请填写正确数量', icon: 'none' });
      return;
    }
    if (!String(form.reason || '').trim()) {
      wx.showToast({ title: '请填写调整原因', icon: 'none' });
      return;
    }
    const result = await adjustQuantity(this.data.id, {
      afterQty,
      reason: form.reason
    });
    if (result.error) wx.showToast({ title: result.error, icon: 'none' });
    else {
      wx.showToast({ title: '已调整', icon: 'success' });
      this.setData({ showAdjustQtyForm: false });
      this.loadData();
    }
  },

  promptStatus() {
    wx.showActionSheet({
      itemList: this.data.statusLabels,
      success: async (res) => {
        const status = ITEM_STATUS[res.tapIndex];
        if (!status) return;
        const result = await adjustStatus(this.data.id, { itemStatus: status.value, reason: '状态调整' });
        if (result.error) wx.showToast({ title: result.error, icon: 'none' });
        else {
          wx.showToast({ title: '状态已调整', icon: 'success' });
          this.loadData();
        }
      }
    });
  },

  restoreConsume(event) {
    const transactionId = event.currentTarget.dataset.id;
    this.openRestoreForm({ currentTarget: { dataset: { id: transactionId } } });
  },

  remove() {
    wx.showModal({
      title: '异常录入删除',
      content: '不会物理删除数据，会把状态改为已删除，并记录异常删除流水。',
      confirmColor: '#c24132',
      success: async (res) => {
        if (!res.confirm) return;
        await removeItem(this.data.id);
        wx.showToast({ title: '已删除', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 400);
      }
    });
  }
});
