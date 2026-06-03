const ACTIVE_STATUSES = ['unopened', 'using', 'idle', '未开封', '使用中', '闲置中'];

function normalizeStatus(item = {}) {
  return item.itemStatus || item.usageStatus || 'unopened';
}

function normalizeItem(item = {}) {
  return {
    ...item,
    itemId: item.itemId || item._id || '',
    itemName: item.itemName || item.name || '',
    name: item.itemName || item.name || '',
    photoUrl: item.photoUrl || item.imageFileID || '',
    photoUrls: item.photoUrls || (item.photoUrl || item.imageFileID ? [item.photoUrl || item.imageFileID] : []),
    imageFileID: item.photoUrl || item.imageFileID || '',
    categoryLevel1Name: item.categoryLevel1Name || item.categoryParentName || '',
    categoryLevel2Name: item.categoryLevel2Name || item.category || '',
    category: item.categoryLevel2Name || item.category || item.categoryLevel1Name || '其他',
    locationLevel1Name: item.locationLevel1Name || item.room || '',
    locationLevel2Name: item.locationLevel2Name || item.location || '',
    location: item.locationLevel2Name || item.location || item.locationLevel1Name || '',
    purchasePrice: item.purchasePrice !== undefined ? item.purchasePrice : item.price,
    price: item.purchasePrice !== undefined ? item.purchasePrice : item.price,
    canResell: item.canResell !== undefined ? item.canResell : Boolean(item.isSecondHandable),
    isSecondHandable: item.canResell !== undefined ? item.canResell : Boolean(item.isSecondHandable),
    itemStatus: normalizeStatus(item),
    usageStatus: normalizeStatus(item),
    remark: item.remark || item.note || '',
    note: item.remark || item.note || ''
  };
}

function normalizeInput(data = {}) {
  const itemName = String(data.itemName || data.name || '').trim();
  const categoryLevel2Name = data.categoryLevel2Name || data.category || '';
  const locationLevel2Name = data.locationLevel2Name || data.location || '';
  return {
    itemName,
    name: itemName,
    photoUrl: data.photoUrl || data.imageFileID || '',
    photoUrls: data.photoUrls || (data.photoUrl || data.imageFileID ? [data.photoUrl || data.imageFileID] : []),
    imageFileID: data.photoUrl || data.imageFileID || '',
    categoryLevel1Id: data.categoryLevel1Id || '',
    categoryLevel1Name: data.categoryLevel1Name || data.categoryParentName || '',
    categoryLevel2Id: data.categoryLevel2Id || '',
    categoryLevel2Name,
    category: categoryLevel2Name || data.categoryLevel1Name || data.category || '其他',
    locationLevel1Id: data.locationLevel1Id || '',
    locationLevel1Name: data.locationLevel1Name || data.room || '',
    locationLevel2Id: data.locationLevel2Id || '',
    locationLevel2Name,
    location: locationLevel2Name || data.locationLevel1Name || data.location || '',
    purchaseDate: data.purchaseDate || '',
    purchasePrice: data.purchasePrice === '' || data.price === '' ? null : Number(data.purchasePrice !== undefined ? data.purchasePrice : data.price || 0),
    price: data.purchasePrice === '' || data.price === '' ? null : Number(data.purchasePrice !== undefined ? data.purchasePrice : data.price || 0),
    totalAmount: data.totalAmount === '' || data.totalAmount === undefined ? null : Number(data.totalAmount || 0),
    priceInputMode: data.priceInputMode || 'total',
    quantity: Math.max(Number(data.quantity || 0), 0),
    unit: data.unit || '件',
    purchasePlatform: data.purchasePlatform || '',
    expiryDate: data.expiryDate || '',
    canResell: data.canResell !== undefined ? Boolean(data.canResell) : Boolean(data.isSecondHandable),
    isSecondHandable: data.canResell !== undefined ? Boolean(data.canResell) : Boolean(data.isSecondHandable),
    expectedResellPrice: data.expectedResellPrice === '' ? null : Number(data.expectedResellPrice || 0),
    actualResellPrice: data.actualResellPrice === '' ? null : Number(data.actualResellPrice || 0),
    itemStatus: data.itemStatus || data.usageStatus || 'unopened',
    usageStatus: data.itemStatus || data.usageStatus || 'unopened',
    secondHandStatus: data.secondHandStatus || (data.canResell || data.isSecondHandable ? 'todo' : 'none'),
    buyerUserId: data.buyerUserId || '',
    buyerName: data.buyerName || '',
    remark: data.remark || data.note || '',
    note: data.remark || data.note || ''
  };
}

function stripSystemFields(item) {
  if (!item) return null;
  const clone = normalizeItem(item);
  delete clone._openid;
  return clone;
}

async function assertItem(db, familyId, id, includeDeleted = false) {
  const res = await db.collection('inventory_items').doc(id).get();
  if (!res.data || res.data.familyId !== familyId) throw new Error('无权访问该库存');
  const item = normalizeItem(res.data);
  if (!includeDeleted && item.itemStatus === 'deleted') throw new Error('库存已删除');
  return item;
}

async function logTransaction(db, familyId, openId, data, operator = {}) {
  return db.collection('inventory_transactions').add({
    data: {
      familyId,
      transactionId: data.transactionId || '',
      transactionUserId: operator.userId || operator.openId || openId,
      transactionUserName: operator.nickname || operator.name || '未知成员',
      transactionUserAvatar: operator.avatarUrl || '',
      transactionUserRole: operator.role || 'member',
      createdBy: openId,
      transactionTime: data.transactionTime || db.serverDate(),
      createdAt: db.serverDate(),
      ...data
    }
  });
}

function transactionType(kind) {
  const map = {
    stockIn: 'stock_in',
    consume: 'consume',
    consumeRestore: 'consume_restore',
    abnormalDelete: 'abnormal_delete',
    sell: 'sell',
    expireDispose: 'expire_dispose',
    adjustQty: 'adjust_qty',
    move: 'move',
    statusChange: 'status_change',
    update: 'update'
  };
  return map[kind] || kind;
}

async function createStockIn({ db, familyId, openId, operator, data }) {
  const normalized = normalizeInput(data);
  if (!normalized.itemName) return { error: '物品名称不能为空' };
  if (Number(normalized.quantity || 0) <= 0) return { error: '入库数量必须大于 0' };
  const res = await db.collection('inventory_items').add({
    data: {
      ...normalized,
      familyId,
      itemId: '',
      createdBy: openId,
      updatedBy: openId,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  });
  await db.collection('inventory_items').doc(res._id).update({ data: { itemId: res._id } });
  const item = await assertItem(db, familyId, res._id, true);
  const tx = await logTransaction(db, familyId, openId, {
    itemId: res._id,
    transactionType: 'stock_in',
    type: 'stock_in',
    itemName: item.itemName,
    category: item.category,
    location: item.location,
    transactionQty: Number(item.quantity || 0),
    quantity: Number(item.quantity || 0),
    beforeQty: 0,
    afterQty: Number(item.quantity || 0),
    reason: '新增入库',
    remark: item.remark || '',
    beforeSnapshot: null,
    afterSnapshot: stripSystemFields(item)
  }, operator);
  await db.collection('inventory_transactions').doc(tx._id).update({ data: { transactionId: tx._id } });
  return { _id: res._id, transactionId: tx._id };
}

async function updateBaseInfo({ db, familyId, openId, operator, id, data }) {
  const before = await assertItem(db, familyId, id);
  const hasQuantity = data.quantity !== undefined && data.quantity !== null && data.quantity !== '';
  const oldQty = Number(before.quantity || 0);
  const newQty = hasQuantity ? Math.max(Number(data.quantity || 0), 0) : oldQty;
  const normalized = normalizeInput({ ...before, ...data });
  delete normalized.quantity;
  await db.collection('inventory_items').doc(id).update({
    data: {
      ...normalized,
      updatedBy: openId,
      updatedAt: db.serverDate()
    }
  });
  const after = await assertItem(db, familyId, id, true);
  await logTransaction(db, familyId, openId, {
    itemId: id,
    transactionType: 'update',
    type: 'update',
    itemName: after.itemName,
    category: after.category,
    location: after.location,
    transactionQty: 0,
    beforeQty: Number(before.quantity || 0),
    afterQty: Number(after.quantity || 0),
    reason: '资料修改',
    remark: data.remark || data.note || '',
    beforeSnapshot: stripSystemFields(before),
    afterSnapshot: stripSystemFields(after)
  }, operator);
  if (hasQuantity && oldQty !== newQty) {
    return quantityChange({
      db,
      familyId,
      openId,
      operator,
      id,
      kind: 'adjust_qty',
      data: {
        afterQty: newQty,
        reason: data.quantityChangeReason || '编辑库存数量',
        nextStatus: data.nextStatus
      }
    });
  }
  return { updated: 1 };
}

async function quantityChange({ db, familyId, openId, operator, id, kind, data = {} }) {
  const item = await assertItem(db, familyId, id);
  const beforeQty = Number(item.quantity || 0);
  const type = transactionType(kind);
  if (beforeQty <= 0 && ['consume', 'sell', 'expire_dispose'].includes(type)) return { error: '当前库存为 0，不能继续操作' };
  let transactionQty = Math.max(Number(data.quantity || data.transactionQty || 0), 0);
  let afterQty = beforeQty;
  let nextStatus = item.itemStatus;

  if (['consume', 'sell', 'expire_dispose'].includes(type)) {
    if (transactionQty <= 0) return { error: '数量必须大于 0' };
    afterQty = beforeQty - transactionQty;
    if (afterQty < 0) return { error: '数量超过库存' };
    if (type === 'sell' && !item.canResell) return { error: '该物品未开启二手售卖' };
    if (type === 'expire_dispose' && !String(data.reason || '').trim()) return { error: '请填写处理原因' };
    if (afterQty === 0 && type === 'consume') nextStatus = data.nextStatus || 'used_up';
    if (afterQty === 0 && type === 'sell') nextStatus = 'sold';
    if (afterQty === 0 && type === 'expire_dispose') nextStatus = 'expired_disposed';
  }

  if (type === 'adjust_qty') {
    if (!String(data.reason || '').trim()) return { error: '请填写调整原因' };
    afterQty = Math.max(Number(data.afterQty), 0);
    transactionQty = afterQty - beforeQty;
    if (afterQty === 0 && ACTIVE_STATUSES.includes(nextStatus)) nextStatus = data.nextStatus || 'used_up';
  }

  if (type === 'consume_restore') {
    if (!data.relatedTransactionId) return { error: '缺少原领用流水' };
    transactionQty = Math.max(transactionQty, 0);
    afterQty = beforeQty + transactionQty;
    nextStatus = data.nextStatus || (item.itemStatus === 'used_up' ? 'using' : item.itemStatus);
  }

  const updateData = {
    quantity: afterQty,
    itemStatus: nextStatus,
    usageStatus: nextStatus,
    updatedBy: openId,
    updatedAt: db.serverDate()
  };
  if (type === 'sell') updateData.actualResellPrice = Number(data.actualResellPrice || item.actualResellPrice || 0);
  await db.collection('inventory_items').doc(id).update({ data: updateData });
  const after = await assertItem(db, familyId, id, true);
  const tx = await logTransaction(db, familyId, openId, {
    itemId: id,
    transactionType: type === 'adjust_qty' ? 'quantity_adjust' : type,
    type: type === 'adjust_qty' ? 'quantity_adjust' : type,
    itemName: item.itemName,
    category: item.category,
    location: item.location,
    transactionQty,
    quantity: transactionQty,
    beforeQty,
    beforeQuantity: beforeQty,
    afterQty,
    afterQuantity: afterQty,
    transactionDate: data.transactionDate || new Date().toISOString().slice(0, 10),
    reason: data.reason || '',
    relatedTransactionId: data.relatedTransactionId || '',
    remark: data.remark || data.note || '',
    note: data.remark || data.note || '',
    beforeSnapshot: stripSystemFields(item),
    afterSnapshot: stripSystemFields(after)
  }, operator);
  await db.collection('inventory_transactions').doc(tx._id).update({ data: { transactionId: tx._id } });
  return { transactionId: tx._id, afterQty, afterQuantity: afterQty, suggestedStatus: nextStatus };
}

async function restoreConsume({ db, familyId, openId, operator, transactionId, quantity, nextStatus, reason }) {
  const tx = await db.collection('inventory_transactions').doc(transactionId).get().then((res) => res.data);
  if (!tx || tx.familyId !== familyId) return { error: '无权访问该异动' };
  if (!['consume', '领用'].includes(tx.transactionType || tx.type)) return { error: '只能还原领用流水' };
  const originalQty = Number(tx.transactionQty || tx.quantity || 0);
  const restoredQty = Number(tx.restoredQty || (tx.restoredByTransactionId ? originalQty : 0));
  const availableQty = Math.max(originalQty - restoredQty, 0);
  const restoreQty = Math.max(Number(quantity || availableQty), 0);
  if (availableQty <= 0) return { error: '这笔领用已经全部还原' };
  if (restoreQty <= 0) return { error: '还原数量必须大于 0' };
  if (restoreQty > availableQty) return { error: '还原数量超过可还原数量' };
  const result = await quantityChange({
    db,
    familyId,
    openId,
    operator,
    id: tx.itemId,
    kind: 'consume_restore',
    data: {
      quantity: restoreQty,
      relatedTransactionId: transactionId,
      nextStatus,
      reason: reason || '领用还原'
    }
  });
  if (result.error) return result;
  const nextRestoredQty = restoredQty + restoreQty;
  const ids = Array.isArray(tx.restoredByTransactionIds) ? tx.restoredByTransactionIds.slice() : [];
  ids.push(result.transactionId);
  const updateData = {
    restoredQty: nextRestoredQty,
    restoredByTransactionIds: ids,
    restoredBy: openId,
    updatedAt: db.serverDate()
  };
  if (nextRestoredQty >= originalQty) {
    updateData.restoredByTransactionId = result.transactionId;
    updateData.restoredAt = db.serverDate();
  }
  await db.collection('inventory_transactions').doc(transactionId).update({
    data: updateData
  });
  return result;
}

async function abnormalDelete({ db, familyId, openId, operator, id, reason }) {
  const before = await assertItem(db, familyId, id);
  await db.collection('inventory_items').doc(id).update({
    data: {
      itemStatus: 'deleted',
      usageStatus: 'deleted',
      updatedBy: openId,
      updatedAt: db.serverDate()
    }
  });
  const tx = await logTransaction(db, familyId, openId, {
    itemId: id,
    transactionType: 'abnormal_delete',
    type: 'abnormal_delete',
    itemName: before.itemName,
    category: before.category,
    location: before.location,
    transactionQty: Number(before.quantity || 0),
    beforeQty: Number(before.quantity || 0),
    afterQty: 0,
    reason: reason || '异常录入删除',
    beforeSnapshot: stripSystemFields(before),
    isSystemCorrection: true,
    correctionReason: 'abnormal_delete',
    afterSnapshot: { ...stripSystemFields(before), itemStatus: 'deleted', usageStatus: 'deleted' }
  }, operator);
  await db.collection('inventory_transactions').doc(tx._id).update({ data: { transactionId: tx._id } });
  return { deleted: 1, transactionId: tx._id };
}

async function moveItem({ db, familyId, openId, operator, id, data = {} }) {
  const before = await assertItem(db, familyId, id);
  const updateData = {
    locationLevel1Id: data.locationLevel1Id || '',
    locationLevel1Name: data.locationLevel1Name || data.room || '',
    locationLevel2Id: data.locationLevel2Id || '',
    locationLevel2Name: data.locationLevel2Name || data.location || '',
    location: data.locationLevel2Name || data.location || '',
    updatedBy: openId,
    updatedAt: db.serverDate()
  };
  await db.collection('inventory_items').doc(id).update({ data: updateData });
  const after = await assertItem(db, familyId, id, true);
  await logTransaction(db, familyId, openId, {
    itemId: id,
    transactionType: 'move',
    type: 'move',
    itemName: before.itemName,
    category: after.category,
    location: after.location,
    transactionQty: 0,
    beforeQty: Number(before.quantity || 0),
    afterQty: Number(after.quantity || 0),
    reason: data.reason || '位置调整',
    remark: data.remark || '',
    beforeSnapshot: stripSystemFields(before),
    afterSnapshot: stripSystemFields(after)
  }, operator);
  return { updated: 1 };
}

async function changeStatus({ db, familyId, openId, operator, id, data = {} }) {
  const before = await assertItem(db, familyId, id, true);
  const status = data.itemStatus || data.usageStatus || before.itemStatus;
  await db.collection('inventory_items').doc(id).update({
    data: {
      itemStatus: status,
      usageStatus: status,
      updatedBy: openId,
      updatedAt: db.serverDate()
    }
  });
  const after = await assertItem(db, familyId, id, true);
  await logTransaction(db, familyId, openId, {
    itemId: id,
    transactionType: 'status_change',
    type: 'status_change',
    itemName: before.itemName,
    category: after.category,
    location: after.location,
    transactionQty: 0,
    beforeQty: Number(before.quantity || 0),
    afterQty: Number(after.quantity || 0),
    reason: data.reason || '状态调整',
    remark: data.remark || '',
    beforeSnapshot: stripSystemFields(before),
    afterSnapshot: stripSystemFields(after)
  }, operator);
  return { updated: 1 };
}

module.exports = {
  normalizeItem,
  normalizeInput,
  assertItem,
  createStockIn,
  updateBaseInfo,
  quantityChange,
  restoreConsume,
  abnormalDelete,
  moveItem,
  changeStatus
};
