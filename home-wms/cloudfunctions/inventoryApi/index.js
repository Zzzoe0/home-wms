const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const transactionService = require('./inventoryTransactionService');

const INVALID_STATUSES = ['sold', 'used_up', 'expired_disposed', 'deleted', '已出手', '已用完', '已过期处理', '已删除'];
const CORE_COLLECTIONS = [
  'families',
  'family_users',
  'family_members',
  'user_profiles',
  'categories',
  'locations',
  'inventory_items',
  'inventory_transactions'
];

function isCollectionExistsError(error) {
  const message = String((error && (error.message || error.errMsg)) || '');
  return message.includes('already exists')
    || message.includes('ResourceAlreadyExists')
    || message.includes('ResourceExist')
    || message.includes('Table exist')
    || message.includes('collection already exists')
    || message.includes('-502004');
}

async function ensureCollection(name) {
  if (!db.createCollection) return;
  try {
    await db.createCollection(name);
  } catch (error) {
    if (isCollectionExistsError(error)) return;
    throw error;
  }
}

async function ensureCollections() {
  await Promise.all(CORE_COLLECTIONS.map((name) => ensureCollection(name)));
}

async function getMembership(openId) {
  const profileRes = await db.collection('user_profiles').where({ openId }).limit(1).get();
  const profile = profileRes.data[0];
  if (profile && profile.activeFamilyId) {
    const membership = await db.collection('family_members')
      .where({ openId, familyId: profile.activeFamilyId })
      .limit(1)
      .get();
    if (membership.data[0] && membership.data[0].status !== 'pending' && membership.data[0].status !== 'removed' && membership.data[0].status !== 'rejected') return membership.data[0];
  }
  const fallback = await db.collection('family_members')
    .where({ openId })
    .limit(100)
    .get();
  return (fallback.data || []).find((item) => item.status !== 'pending' && item.status !== 'removed' && item.status !== 'rejected') || null;
}

async function requireMembership(openId) {
  const membership = await getMembership(openId);
  if (!membership) throw new Error('NO_ACTIVE_FAMILY');
  return membership;
}

function operatorFromMembership(membership, openId) {
  return {
    userId: membership.userId || membership.openId || openId,
    openId,
    nickname: membership.displayName || membership.nickname || membership.name || membership.memberName || '',
    avatarUrl: membership.avatarUrl || membership.avatar || '',
    role: membership.role || 'member'
  };
}

async function assertItem(familyId, id, includeDeleted = false) {
  return transactionService.assertItem(db, familyId, id, includeDeleted);
}

function normalizeStatus(item = {}) {
  return item.itemStatus || item.usageStatus || 'unopened';
}

function normalizeItem(item = {}) {
  return transactionService.normalizeItem(item);
}

function stripSystemFields(item) {
  if (!item) return null;
  const clone = normalizeItem(item);
  delete clone._openid;
  return clone;
}

function normalizeInput(data = {}) {
  return transactionService.normalizeInput(data);
}

async function logTransaction(familyId, openId, data) {
  return db.collection('inventory_transactions').add({
    data: {
      familyId,
      transactionUserId: openId,
      createdBy: openId,
      transactionTime: data.transactionTime || db.serverDate(),
      createdAt: db.serverDate(),
      ...data
    }
  });
}

function txType(type) {
  const map = {
    add: 'stock_in',
    delete: 'abnormal_delete',
    consume: 'consume',
    update: 'update'
  };
  return map[type] || type;
}

async function list(familyId, event) {
  if (event.includeInactive) {
    const allRes = await db.collection('inventory_items')
      .where({ familyId })
      .orderBy('createdAt', 'desc')
      .limit(event.limit || 100)
      .get();
    return { data: (allRes.data || []).map(normalizeItem) };
  }
  const res = await db.collection('inventory_items')
    .where({ familyId, itemStatus: _.nin(INVALID_STATUSES), quantity: _.gt(0) })
    .orderBy('createdAt', 'desc')
    .limit(event.limit || 100)
    .get();
  return { data: (res.data || []).map(normalizeItem) };
}

async function add(familyId, openId, operator, data) {
  return transactionService.createStockIn({ db, familyId, openId, operator, data });
}

async function updateBase(familyId, openId, operator, id, data) {
  return transactionService.updateBaseInfo({ db, familyId, openId, operator, id, data });
}

async function quantityTransaction(familyId, openId, operator, id, options) {
  return transactionService.quantityChange({ db, familyId, openId, operator, id, kind: options.kind, data: options });
}

async function abnormalDelete(familyId, openId, operator, id, reason) {
  return transactionService.abnormalDelete({ db, familyId, openId, operator, id, reason });
}

async function moveOrStatus(familyId, openId, operator, id, kind, data = {}) {
  return kind === 'move'
    ? transactionService.moveItem({ db, familyId, openId, operator, id, data })
    : transactionService.changeStatus({ db, familyId, openId, operator, id, data });
}

async function restoreConsume(familyId, openId, operator, txId, data = {}) {
  return transactionService.restoreConsume({
    db,
    familyId,
    openId,
    operator,
    transactionId: txId,
    quantity: data.quantity,
    nextStatus: data.nextStatus,
    reason: data.reason
  });
}

async function listTransactions(familyId, event) {
  const where = { familyId };
  if (event.itemId) where.itemId = event.itemId;
  if (event.transactionType) where.transactionType = txType(event.transactionType);
  const res = await db.collection('inventory_transactions')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(event.limit || 50)
    .get();
  return { data: res.data || [] };
}

async function updateByField(familyId, openId, field, fromValue, toValue) {
  const fieldMap = {
    category: 'categoryLevel2Name',
    location: 'locationLevel2Name'
  };
  const targetField = fieldMap[field] || field;
  const res = await db.collection('inventory_items').where({ familyId, [targetField]: fromValue }).update({
    data: {
      [targetField]: toValue,
      [field]: toValue,
      updatedBy: openId,
      updatedAt: db.serverDate()
    }
  });
  return { updated: res.stats ? res.stats.updated : 0 };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    if (event.action === 'initCollections') {
      await ensureCollections();
      return { ok: true };
    }
    const membership = await requireMembership(OPENID);
    const familyId = membership.familyId;
    const operator = operatorFromMembership(membership, OPENID);
    const action = event.action || 'list';

    if (action === 'list') return list(familyId, event);
    if (action === 'get' || action === 'detail') return { data: await assertItem(familyId, event.id, true) };
    if (action === 'add' || action === 'createItem') return add(familyId, OPENID, operator, event.data || {});
    if (action === 'update' || action === 'updateBaseInfo') return updateBase(familyId, OPENID, operator, event.id, event.data || {});
    if (action === 'remove' || action === 'abnormalDelete') return abnormalDelete(familyId, OPENID, operator, event.id, event.reason);
    if (action === 'consume') return quantityTransaction(familyId, OPENID, operator, event.id, { kind: 'consume', ...(event.data || {}) });
    if (action === 'restoreConsume') return restoreConsume(familyId, OPENID, operator, event.relatedTransactionId || event.transactionId || event.id, event.data || event);
    if (action === 'sell') return quantityTransaction(familyId, OPENID, operator, event.id, { kind: 'sell', ...(event.data || {}) });
    if (action === 'expireHandle') return quantityTransaction(familyId, OPENID, operator, event.id, { kind: 'expire_dispose', ...(event.data || {}) });
    if (action === 'adjustQuantity') return quantityTransaction(familyId, OPENID, operator, event.id, { kind: 'adjust_qty', ...(event.data || {}) });
    if (action === 'adjustLocation') return moveOrStatus(familyId, OPENID, operator, event.id, 'move', event.data || {});
    if (action === 'adjustStatus') return moveOrStatus(familyId, OPENID, operator, event.id, 'status_change', event.data || {});
    if (action === 'listTransactions') return listTransactions(familyId, event);
    if (action === 'updateByField') return updateByField(familyId, OPENID, event.field, event.fromValue, event.toValue);

    return { error: '未知库存操作' };
  } catch (error) {
    return { error: error.message || '库存操作失败' };
  }
};
