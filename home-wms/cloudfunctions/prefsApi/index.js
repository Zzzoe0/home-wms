const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const CORE_COLLECTIONS = [
  'user_profiles',
  'family_members',
  'categories',
  'locations',
  'category_level1',
  'category_level2',
  'location_level1',
  'location_level2'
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

function isMissingCollection(error) {
  const message = String((error && (error.message || error.errMsg)) || '');
  return message.includes('-502005') || message.includes('collection not exists') || message.includes('Db or Table not exist');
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

async function ensureCollections(names = CORE_COLLECTIONS) {
  await Promise.all(names.map((name) => ensureCollection(name)));
}

const CATEGORY_TREE = [
  { name: '宠物用品', icon: '🐾', color: '#d8ead7', children: [{ name: '猫粮', icon: '🐱', color: '#d8ead7', safetyStock: 1, targetStock: 3, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }, { name: '猫砂', icon: '🧺', color: '#d8ead7', safetyStock: 1, targetStock: 2, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '食品', icon: '🍎', color: '#f6dca8', children: [{ name: '咖啡豆', icon: '☕', color: '#f6dca8', safetyStock: 0, targetStock: 2, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }, { name: '冷冻食品', icon: '❄️', color: '#dcecf2', safetyStock: 0, targetStock: 2, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }] },
  { name: '日化', icon: '🧴', color: '#d9e9ef', children: [{ name: '面霜', icon: '🧴', color: '#e8d9df', safetyStock: 0, targetStock: 1, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }, { name: '洗发水', icon: '🫧', color: '#d9e9ef', safetyStock: 1, targetStock: 2, expiryReminderEnabled: true, defaultExpiryReminderDays: 30 }] },
  { name: '电子产品', icon: '🔌', color: '#d6dfed', children: [{ name: '配件', icon: '🔌', color: '#d6dfed', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '滑雪用品', icon: '⛷️', color: '#dcecf2', children: [{ name: '装备', icon: '⛷️', color: '#dcecf2', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '家居用品', icon: '🏠', color: '#eadfcd', children: [{ name: '收纳', icon: '🗄️', color: '#eadfcd', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] },
  { name: '其他', icon: '📦', color: '#e4e0d8', children: [{ name: '其他', icon: '📦', color: '#e4e0d8', safetyStock: 0, targetStock: 1, expiryReminderEnabled: false, defaultExpiryReminderDays: 30 }] }
];

const LOCATION_TREE = [
  { name: '厨房', icon: '🍳', color: '#f2dec9', children: [{ name: '冰箱上层', icon: '🧊', color: '#dcecf2' }, { name: '冰箱冷冻层', icon: '❄️', color: '#d6dfed' }, { name: '橱柜', icon: '🗄️', color: '#f2dec9' }] },
  { name: '客厅', icon: '🏡', color: '#e8ddd8', children: [{ name: '电视柜', icon: '📺', color: '#e8ddd8' }] },
  { name: '卫生间', icon: '🫧', color: '#d9e9ef', children: [{ name: '洗漱柜', icon: '🧴', color: '#d9e9ef' }] },
  { name: '储物柜', icon: '🗄️', color: '#e4e0d8', children: [{ name: '第一层', icon: '📦', color: '#e4e0d8' }] },
  { name: '冰箱', icon: '🧊', color: '#dcecf2', children: [{ name: '冷藏区', icon: '🥛', color: '#dcecf2' }, { name: '冷冻区', icon: '❄️', color: '#d6dfed' }] },
  { name: '阳台', icon: '🌿', color: '#d8ead7', children: [{ name: '清洁区', icon: '🧹', color: '#d8ead7' }] },
  { name: '猫咪用品区', icon: '🐾', color: '#d8ead7', children: [{ name: '猫粮区', icon: '🐱', color: '#d8ead7' }] }
];

async function getMembership(openId) {
  await ensureCollections(['user_profiles', 'family_members']);
  const profileRes = await db.collection('user_profiles').where({ openId }).limit(1).get();
  const profile = profileRes.data[0];
  if (profile && profile.activeFamilyId) {
    const membership = await db.collection('family_members')
      .where({ openId, familyId: profile.activeFamilyId })
      .limit(1)
      .get();
    if (membership.data[0] && membership.data[0].status !== 'pending' && membership.data[0].status !== 'removed' && membership.data[0].status !== 'rejected') return membership.data[0];
  }
  const fallback = await db.collection('family_members').where({ openId }).limit(100).get();
  return (fallback.data || []).find((item) => item.status !== 'pending' && item.status !== 'removed' && item.status !== 'rejected') || null;
}

function collections(type) {
  return type === 'location'
    ? { parent: 'location_level1', child: 'location_level2' }
    : { parent: 'category_level1', child: 'category_level2' };
}

function defaults(type) {
  return type === 'location' ? LOCATION_TREE : CATEGORY_TREE;
}

function legacyCollection(type) {
  return type === 'location' ? 'location_options' : 'category_options';
}

function normalizeLocationFields(option = {}) {
  return {
    lengthCm: option.lengthCm === '' || option.lengthCm === undefined ? null : Number(option.lengthCm || 0),
    widthCm: option.widthCm === '' || option.widthCm === undefined ? null : Number(option.widthCm || 0),
    heightCm: option.heightCm === '' || option.heightCm === undefined ? null : Number(option.heightCm || 0),
    maxWeightKg: option.maxWeightKg === '' || option.maxWeightKg === undefined ? null : Number(option.maxWeightKg || 0),
    storageType: option.storageType || 'other',
    storageNote: option.storageNote || '',
    photoUrl: option.photoUrl || option.imageFileID || '',
    photoUrls: option.photoUrls || (option.photoUrl || option.imageFileID ? [option.photoUrl || option.imageFileID] : []),
    imageFileID: option.photoUrl || option.imageFileID || ''
  };
}

async function seedIfEmpty(type, familyId) {
  const names = collections(type);
  await ensureCollections([names.parent, names.child]);
  let existing;
  try {
    existing = await db.collection(names.parent).where({ familyId }).limit(1).get();
  } catch (error) {
    if (!isMissingCollection(error)) throw error;
    await ensureCollections([names.parent, names.child]);
    existing = { data: [] };
  }
  if (existing.data.length) return;

  for (let parentIndex = 0; parentIndex < defaults(type).length; parentIndex += 1) {
    const parent = defaults(type)[parentIndex];
    const parentRes = await db.collection(names.parent).add({
      data: {
        familyId,
        name: parent.name,
        icon: parent.icon || '📦',
        iconPath: parent.iconPath || '',
        color: parent.color || '#e4e0d8',
        ...normalizeLocationFields(parent),
        sort: parentIndex,
        enabled: true,
        remark: '',
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    });

    for (let childIndex = 0; childIndex < (parent.children || []).length; childIndex += 1) {
      const child = parent.children[childIndex];
      await db.collection(names.child).add({
        data: {
          familyId,
          parentId: parentRes._id,
          parentName: parent.name,
          name: child.name,
          icon: child.icon || parent.icon || '📦',
          iconPath: child.iconPath || parent.iconPath || '',
          color: child.color || parent.color || '#e4e0d8',
          ...normalizeLocationFields(child),
          sort: childIndex,
          enabled: true,
          remark: '',
          safetyStock: Number(child.safetyStock || 0),
          safetyStockQty: Number(child.safetyStockQty !== undefined ? child.safetyStockQty : child.safetyStock || 0),
          targetStock: Number(child.targetStock || 0),
          targetStockQty: Number(child.targetStockQty !== undefined ? child.targetStockQty : child.targetStock || 0),
          defaultUnit: child.defaultUnit || '件',
          expiryReminderEnabled: child.expiryReminderEnabled !== false,
          enableExpiryWarning: child.enableExpiryWarning !== undefined ? child.enableExpiryWarning !== false : child.expiryReminderEnabled !== false,
          defaultExpiryReminderDays: Number(child.defaultExpiryReminderDays || 30),
          defaultExpiryWarningDays: Number(child.defaultExpiryWarningDays || child.defaultExpiryReminderDays || 30),
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      });
    }
  }
}

async function list(type, familyId) {
  await seedIfEmpty(type, familyId);
  const names = collections(type);
  await ensureCollections([names.parent, names.child]);
  const parents = await db.collection(names.parent).where({ familyId, enabled: _.neq(false) }).orderBy('sort', 'asc').limit(100).get();
  const children = await db.collection(names.child).where({ familyId, enabled: _.neq(false) }).orderBy('sort', 'asc').limit(200).get();
  const parentMap = {};
  parents.data.forEach((item) => { parentMap[item._id] = item; });
  const data = children.data.map((item) => {
    const parent = parentMap[item.parentId] || {};
    return {
      ...item,
      level: 2,
      parentName: item.parentName || parent.name || '',
      room: type === 'location' ? item.parentName || parent.name || '' : '',
      hint: item.parentName || parent.name || ''
    };
  });
  return { data, parents: parents.data || [], tree: buildTree(parents.data || [], data) };
}

function buildTree(parents, children) {
  return parents.map((parent) => ({
    ...parent,
    children: children.filter((item) => item.parentId === parent._id)
  }));
}

async function saveParent(type, familyId, option = {}) {
  const names = collections(type);
  await ensureCollections([names.parent, names.child]);
  const name = String(option.name || '').trim();
  if (!name) return { error: '名称不能为空' };
  const data = {
    name,
    icon: option.icon || '📦',
    iconPath: option.iconPath || '',
    color: option.color || '#e4e0d8',
    ...normalizeLocationFields(option),
    sort: Number(option.sort || 0),
    enabled: option.enabled !== false,
    remark: option.remark || '',
    updatedAt: db.serverDate()
  };
  if (option._id || option.id) {
    await db.collection(names.parent).doc(option._id || option.id).update({ data });
  } else {
    await db.collection(names.parent).add({ data: { ...data, familyId, createdAt: db.serverDate() } });
  }
  return list(type, familyId);
}

async function saveChild(type, familyId, option = {}, oldName) {
  const names = collections(type);
  await ensureCollections([names.parent, names.child]);
  const name = String(option.name || '').trim();
  if (!name) return { error: '名称不能为空' };
  await seedIfEmpty(type, familyId);

  let parentId = option.parentId || '';
  let parentName = option.parentName || option.room || '';
  if (!parentId && parentName) {
    const parentRes = await db.collection(names.parent).where({ familyId, name: parentName }).limit(1).get();
    parentId = parentRes.data[0] ? parentRes.data[0]._id : '';
  }
  if (!parentId) {
    const parentRes = await db.collection(names.parent).where({ familyId }).orderBy('sort', 'asc').limit(1).get();
    parentId = parentRes.data[0] ? parentRes.data[0]._id : '';
    parentName = parentRes.data[0] ? parentRes.data[0].name : '';
  }
  const parentDoc = parentId ? await db.collection(names.parent).doc(parentId).get().then((res) => res.data).catch(() => null) : null;
  parentName = parentName || (parentDoc && parentDoc.name) || '';

  const data = {
    parentId,
    parentName,
    name,
    icon: option.icon || (parentDoc && parentDoc.icon) || '📦',
    iconPath: option.iconPath || (parentDoc && parentDoc.iconPath) || '',
    color: option.color || (parentDoc && parentDoc.color) || '#e4e0d8',
    ...normalizeLocationFields(option),
    sort: Number(option.sort || 0),
    enabled: option.enabled !== false,
    remark: option.remark || '',
    updatedAt: db.serverDate()
  };
  if (type === 'category') {
    data.safetyStock = Number(option.safetyStockQty !== undefined ? option.safetyStockQty : option.safetyStock || 0);
    data.safetyStockQty = data.safetyStock;
    data.targetStock = Number(option.targetStockQty !== undefined ? option.targetStockQty : option.targetStock || option.restockTarget || 0);
    data.targetStockQty = data.targetStock;
    data.defaultUnit = option.defaultUnit || '件';
    data.expiryReminderEnabled = option.enableExpiryWarning !== undefined ? option.enableExpiryWarning !== false : option.expiryReminderEnabled !== false;
    data.enableExpiryWarning = data.expiryReminderEnabled;
    data.defaultExpiryReminderDays = Number(option.defaultExpiryWarningDays || option.defaultExpiryReminderDays || 30);
    data.defaultExpiryWarningDays = data.defaultExpiryReminderDays;
  }

  const id = option._id || option.id;
  if (id) {
    await db.collection(names.child).doc(id).update({ data });
  } else {
    const targetName = oldName || name;
    const existing = await db.collection(names.child).where({ familyId, name: targetName }).limit(1).get();
    if (existing.data[0]) await db.collection(names.child).doc(existing.data[0]._id).update({ data });
    else await db.collection(names.child).add({ data: { ...data, familyId, createdAt: db.serverDate() } });
  }
  return list(type, familyId);
}

async function remove(type, familyId, option = {}) {
  const names = collections(type);
  await ensureCollections([names.parent, names.child]);
  const level = Number(option.level || 2);
  const id = option.id || option._id;
  if (level === 1) {
    const childCount = await db.collection(names.child).where({ familyId, parentId: id, enabled: _.neq(false) }).count();
    if (childCount.total) return { error: '请先删除或移动子项' };
    await db.collection(names.parent).doc(id).update({ data: { enabled: false, updatedAt: db.serverDate() } });
  } else if (id) {
    await db.collection(names.child).doc(id).update({ data: { enabled: false, updatedAt: db.serverDate() } });
  } else if (option.name) {
    const legacy = await db.collection(names.child).where({ familyId, name: option.name }).limit(1).get();
    if (legacy.data[0]) await db.collection(names.child).doc(legacy.data[0]._id).update({ data: { enabled: false, updatedAt: db.serverDate() } });
  }
  return list(type, familyId);
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  await ensureCollections();
  const membership = await getMembership(OPENID);
  if (!membership) return { error: 'NO_ACTIVE_FAMILY' };
  const familyId = membership.familyId;
  const type = event.type === 'location' ? 'location' : 'category';
  const level = Number(event.level || (event.option && event.option.level) || 2);

  if (event.action === 'list' || event.action === 'tree') return list(type, familyId);
  if (event.action === 'saveParent') return saveParent(type, familyId, event.option || {});
  if (event.action === 'saveChild' || event.action === 'save') {
    return level === 1
      ? saveParent(type, familyId, event.option || {})
      : saveChild(type, familyId, event.option || {}, event.oldName);
  }
  if (event.action === 'delete') return remove(type, familyId, event.option || { name: event.name, level });
  if (event.action === 'legacyCollection') return { collection: legacyCollection(type) };

  return { error: '未知配置操作' };
};
