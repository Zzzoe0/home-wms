const COLLECTION = 'inventory_items';
const LOCAL_KEY = 'home_wms_inventory_items';
const MIGRATED_KEY = 'home_wms_inventory_items_cloud_migrated';
const TRANSACTION_KEY = 'home_wms_inventory_transactions';
const { shouldUseCloud, callCloud } = require('./cloud');
const INVALID_STATUSES = ['sold', 'used_up', 'expired_disposed', 'deleted', '已出手', '已用完', '已过期处理', '已删除'];

function localNow() {
  return new Date().toISOString();
}

function localList() {
  return wx.getStorageSync(LOCAL_KEY) || [];
}

function localSave(items) {
  wx.setStorageSync(LOCAL_KEY, items);
}

function localId() {
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function localTransactions() {
  return wx.getStorageSync(TRANSACTION_KEY) || [];
}

function saveLocalTransactions(transactions) {
  wx.setStorageSync(TRANSACTION_KEY, transactions);
}

function addLocalTransaction(data) {
  const transaction = {
    _id: localId(),
    createdAt: localNow(),
    transactionTime: localNow(),
    transactionUserId: data.transactionUserId || 'local-user',
    transactionUserName: data.transactionUserName || '当前成员',
    transactionUserAvatar: data.transactionUserAvatar || '',
    transactionUserRole: data.transactionUserRole || 'member',
    restoredAt: '',
    ...data
  };
  saveLocalTransactions([transaction].concat(localTransactions()));
  return transaction;
}

async function listItems(limit = 100, options = {}) {
  if (!shouldUseCloud()) {
    return localList()
      .filter((item) => options.includeInactive || (Number(item.quantity || 0) > 0 && !INVALID_STATUSES.includes(item.itemStatus || item.usageStatus)))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, limit);
  }
  const res = await callCloud('inventoryApi', { action: 'list', limit, includeInactive: Boolean(options.includeInactive) });
  if (!wx.getStorageSync(MIGRATED_KEY) && localList().length) {
    const existing = res.data || [];
    if (!existing.length) {
      const localItems = localList();
      for (let index = localItems.length - 1; index >= 0; index -= 1) {
        const item = { ...localItems[index] };
        delete item._id;
        await callCloud('inventoryApi', { action: 'add', data: item });
      }
      wx.setStorageSync(MIGRATED_KEY, true);
      const migrated = await callCloud('inventoryApi', { action: 'list', limit });
      return migrated.data || [];
    }
    wx.setStorageSync(MIGRATED_KEY, true);
  }
  return res.data || [];
}

async function getItem(id) {
  if (!shouldUseCloud()) return localList().find((item) => item._id === id);
  const res = await callCloud('inventoryApi', { action: 'get', id });
  return res.data;
}

async function addItem(data) {
  if (!shouldUseCloud()) {
    const items = localList();
    const itemName = data.itemName || data.name;
    const item = {
      ...data,
      _id: localId(),
      itemName,
      name: itemName,
      photoUrl: data.photoUrl || data.imageFileID || '',
      imageFileID: data.photoUrl || data.imageFileID || '',
      category: data.categoryLevel2Name || data.category || '',
      location: data.locationLevel2Name || data.location || '',
      itemStatus: data.itemStatus || data.usageStatus || 'unopened',
      usageStatus: data.itemStatus || data.usageStatus || 'unopened',
      createdAt: localNow(),
      updatedAt: localNow()
    };
    localSave([item].concat(items));
    addLocalTransaction({
      transactionType: 'stock_in',
      type: 'stock_in',
      itemId: item._id,
      itemName: item.itemName,
      category: item.categoryLevel2Name || item.category,
      location: item.locationLevel2Name || item.location,
      transactionQty: Number(item.quantity || 0),
      beforeQty: 0,
      afterQty: Number(item.quantity || 0),
      reason: '新增入库',
      beforeSnapshot: null,
      afterSnapshot: item
    });
    return { _id: item._id };
  }
  return callCloud('inventoryApi', { action: 'add', data });
}

async function updateItem(id, data) {
  if (!shouldUseCloud()) {
    const before = localList().find((item) => item._id === id);
    const safeData = { ...data };
    const hasQuantity = safeData.quantity !== undefined && safeData.quantity !== null && safeData.quantity !== '';
    const oldQty = before ? Number(before.quantity || 0) : 0;
    const newQty = hasQuantity ? Math.max(Number(safeData.quantity || 0), 0) : oldQty;
    delete safeData.quantity;
    const after = before ? { ...before, ...safeData, updatedAt: localNow() } : null;
    localSave(localList().map((item) => (item._id === id ? after : item)));
    if (before && after) {
      addLocalTransaction({
        type: 'update',
        itemId: id,
        itemName: after.name,
        category: after.category,
        location: after.location,
        beforeSnapshot: before,
        afterSnapshot: after
      });
    }
    if (before && hasQuantity && oldQty !== newQty) {
      await adjustQuantity(id, {
        afterQty: newQty,
        reason: data.quantityChangeReason || '编辑库存数量',
        nextStatus: data.nextStatus
      });
    }
    return { updated: 1 };
  }
  return callCloud('inventoryApi', { action: 'update', id, data });
}

async function quantityAction(id, action, data = {}) {
  if (!shouldUseCloud()) {
    if (action === 'sell') return consumeItem(id, { ...data, reason: data.reason || '卖出' });
    if (action === 'expireHandle') return consumeItem(id, { ...data, reason: data.reason || '过期处理' });
    if (action === 'adjustQuantity') {
      const items = localList();
      const item = items.find((entry) => entry._id === id);
      if (!item) throw new Error('item not found');
      const beforeQty = Number(item.quantity || 0);
      const afterQty = Math.max(Number(data.afterQty || 0), 0);
      if (!data.reason) throw new Error('请填写调整原因');
      const nextStatus = afterQty === 0 ? (data.nextStatus || 'used_up') : (item.itemStatus || item.usageStatus || 'using');
      const afterItem = { ...item, quantity: afterQty, itemStatus: nextStatus, usageStatus: nextStatus, updatedAt: localNow() };
      addLocalTransaction({
        itemId: id,
        itemName: item.itemName || item.name,
        category: item.categoryLevel2Name || item.category,
        location: item.locationLevel2Name || item.location,
        transactionType: 'quantity_adjust',
        type: 'quantity_adjust',
        transactionQty: afterQty - beforeQty,
        beforeQty,
        afterQty,
        reason: data.reason,
        beforeSnapshot: item,
        afterSnapshot: afterItem
      });
      localSave(items.map((entry) => (entry._id === id ? afterItem : entry)));
      return { updated: 1, afterQty };
    }
  }
  return callCloud('inventoryApi', { action, id, data });
}

async function sellItem(id, data) {
  return quantityAction(id, 'sell', data);
}

async function expireItem(id, data) {
  return quantityAction(id, 'expireHandle', data);
}

async function adjustQuantity(id, data) {
  return quantityAction(id, 'adjustQuantity', data);
}

async function adjustStatus(id, data) {
  if (!shouldUseCloud()) return updateItem(id, { itemStatus: data.itemStatus, usageStatus: data.itemStatus });
  return callCloud('inventoryApi', { action: 'adjustStatus', id, data });
}

async function adjustLocation(id, data) {
  if (!shouldUseCloud()) return updateItem(id, data);
  return callCloud('inventoryApi', { action: 'adjustLocation', id, data });
}

async function updateItemsByField(field, fromValue, toValue) {
  if (!shouldUseCloud()) {
    let updated = 0;
    const items = localList().map((item) => {
      if (item[field] !== fromValue) return item;
      updated += 1;
      return {
        ...item,
        [field]: toValue,
        updatedAt: localNow()
      };
    });
    localSave(items);
    return { updated };
  }

  return callCloud('inventoryApi', { action: 'updateByField', field, fromValue, toValue });
}

async function consumeItem(id, data) {
  const quantity = Math.max(Number(data.quantity || 1), 1);
  if (!shouldUseCloud()) {
    const items = localList();
    const item = items.find((entry) => entry._id === id);
    if (!item) throw new Error('item not found');

    const beforeQuantity = Number(item.quantity || 0);
    const afterQuantity = Math.max(beforeQuantity - quantity, 0);
    const afterItem = {
      ...item,
      quantity: afterQuantity,
      itemStatus: afterQuantity <= 0 ? 'used_up' : (item.itemStatus || item.usageStatus),
      usageStatus: afterQuantity <= 0 ? 'used_up' : (item.itemStatus || item.usageStatus),
      lastUsedDate: data.transactionDate,
      updatedAt: localNow()
    };
    const transaction = addLocalTransaction({
      itemId: id,
      itemName: item.itemName || item.name,
      category: item.categoryLevel2Name || item.category,
      location: item.locationLevel2Name || item.location,
      transactionType: 'consume',
      type: 'consume',
      quantity,
      transactionQty: quantity,
      beforeQuantity,
      beforeQty: beforeQuantity,
      afterQuantity,
      afterQty: afterQuantity,
      transactionDate: data.transactionDate,
      reason: data.reason || data.note || '',
      note: data.note || data.reason || '',
      beforeSnapshot: item,
      afterSnapshot: afterItem
    });

    localSave(items.map((entry) => (
      entry._id === id
        ? afterItem
        : entry
    )));
    return { transaction, afterQuantity };
  }

  return callCloud('inventoryApi', { action: 'consume', id, data: { ...data, quantity } });
}

async function removeItem(id) {
  if (!shouldUseCloud()) {
    const before = localList().find((item) => item._id === id);
    localSave(localList().map((item) => (
      item._id === id
        ? { ...item, itemStatus: 'deleted', usageStatus: 'deleted', updatedAt: localNow() }
        : item
    )));
    if (before) {
      addLocalTransaction({
        transactionType: 'abnormal_delete',
        type: 'abnormal_delete',
        itemId: id,
        itemName: before.itemName || before.name,
        category: before.categoryLevel2Name || before.category,
        location: before.locationLevel2Name || before.location,
        transactionQty: Number(before.quantity || 0),
        beforeQty: Number(before.quantity || 0),
        afterQty: 0,
        reason: '异常录入删除',
        beforeSnapshot: before,
        isSystemCorrection: true,
        correctionReason: 'abnormal_delete',
        afterSnapshot: { ...before, itemStatus: 'deleted', usageStatus: 'deleted' }
      });
    }
    return { deleted: 1 };
  }
  return callCloud('inventoryApi', { action: 'remove', id });
}

async function restoreConsume(transactionId, nextStatus = 'using', data = {}) {
  if (!shouldUseCloud()) {
    const transaction = localTransactions().find((item) => item._id === transactionId);
    if (!transaction) return { restored: 0 };
    const originalQty = Number(transaction.transactionQty || transaction.quantity || 0);
    const restoredQty = Number(transaction.restoredQty || (transaction.restoredByTransactionId ? originalQty : 0));
    const availableQty = Math.max(originalQty - restoredQty, 0);
    const quantity = Math.max(Number(data.quantity || availableQty), 0);
    if (quantity <= 0 || quantity > availableQty) throw new Error('还原数量不正确');
    const items = localList();
    const item = items.find((entry) => entry._id === transaction.itemId);
    if (!item) throw new Error('item not found');
    const beforeQty = Number(item.quantity || 0);
    const afterQty = beforeQty + quantity;
    const afterItem = {
      ...item,
      quantity: afterQty,
      itemStatus: nextStatus,
      usageStatus: nextStatus,
      updatedAt: localNow()
    };
    const restoreTx = addLocalTransaction({
      itemId: transaction.itemId,
      itemName: transaction.itemName,
      category: transaction.category,
      location: transaction.location,
      transactionType: 'consume_restore',
      type: 'consume_restore',
      transactionQty: quantity,
      quantity,
      beforeQty,
      afterQty,
      reason: data.reason || '领用还原',
      relatedTransactionId: transactionId,
      beforeSnapshot: item,
      afterSnapshot: afterItem
    });
    localSave(items.map((entry) => (entry._id === item._id ? afterItem : entry)));
    const nextRestoredQty = restoredQty + quantity;
    saveLocalTransactions(localTransactions().map((entry) => (
      entry._id === transactionId
        ? {
          ...entry,
          restoredQty: nextRestoredQty,
          restoredByTransactionIds: (entry.restoredByTransactionIds || []).concat(restoreTx._id),
          restoredByTransactionId: nextRestoredQty >= originalQty ? restoreTx._id : entry.restoredByTransactionId,
          restoredAt: nextRestoredQty >= originalQty ? localNow() : entry.restoredAt
        }
        : entry
    )));
    return { restored: 1, transactionId: restoreTx._id };
  }
  return callCloud('inventoryApi', { action: 'restoreConsume', transactionId, nextStatus, data: { ...data, nextStatus } });
}

async function listItemTransactions(itemId, limit = 50) {
  if (!shouldUseCloud()) return localTransactions().filter((item) => item.itemId === itemId).slice(0, limit);
  const res = await callCloud('inventoryApi', { action: 'listTransactions', itemId, limit });
  return res.data || [];
}

async function listTransactions(limit = 20) {
  if (!shouldUseCloud()) return localTransactions().slice(0, limit);
  try {
    const res = await callCloud('inventoryApi', { action: 'listTransactions', limit });
    return res.data || [];
  } catch (error) {
    const message = error && error.message ? error.message : '';
    if (message.includes('未知库存操作')) return [];
    throw error;
  }
}

async function restoreTransaction(id) {
  if (!shouldUseCloud()) {
    const transaction = localTransactions().find((item) => item._id === id);
    if (!transaction || transaction.restoredAt) return { restored: 0 };
    let items = localList();
    if (transaction.type === 'add') {
      items = items.filter((item) => item._id !== transaction.itemId);
    } else if (transaction.beforeSnapshot) {
      const exists = items.some((item) => item._id === transaction.itemId);
      items = exists
        ? items.map((item) => (item._id === transaction.itemId ? transaction.beforeSnapshot : item))
        : [transaction.beforeSnapshot].concat(items);
    }
    localSave(items);
    saveLocalTransactions(localTransactions().map((item) => (
      item._id === id ? { ...item, restoredAt: localNow() } : item
    )));
    return { restored: 1 };
  }
  return callCloud('inventoryApi', { action: 'restoreTransaction', id });
}

async function uploadItemImage(tempFilePath) {
  if (!shouldUseCloud()) return tempFilePath;
  const suffix = tempFilePath.split('.').pop() || 'jpg';
  const cloudPath = `items/${Date.now()}-${Math.random().toString(36).slice(2)}.${suffix}`;
  const res = await wx.cloud.uploadFile({ cloudPath, filePath: tempFilePath });
  return res.fileID;
}

async function uploadLocationImage(tempFilePath) {
  if (!shouldUseCloud()) return tempFilePath;
  const suffix = tempFilePath.split('.').pop() || 'jpg';
  const cloudPath = `locations/${Date.now()}-${Math.random().toString(36).slice(2)}.${suffix}`;
  const res = await wx.cloud.uploadFile({ cloudPath, filePath: tempFilePath });
  return res.fileID;
}

module.exports = {
  COLLECTION,
  listItems,
  getItem,
  addItem,
  updateItem,
  updateItemsByField,
  consumeItem,
  sellItem,
  expireItem,
  adjustQuantity,
  adjustStatus,
  adjustLocation,
  removeItem,
  listTransactions,
  listItemTransactions,
  restoreTransaction,
  restoreConsume,
  uploadItemImage,
  uploadLocationImage
};
