const {
  CATEGORY_TREE,
  LOCATION_TREE,
  ICON_OPTIONS,
  COLOR_OPTIONS
} = require('./constants');

const CATEGORY_KEY = 'home_wms_category_tree';
const LOCATION_KEY = 'home_wms_location_tree';
const { shouldUseCloud, callCloud } = require('./cloud');

function localId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function clone(data) {
  return JSON.parse(JSON.stringify(data));
}

function normalizeLocationFields(data = {}) {
  return {
    lengthCm: data.lengthCm === '' || data.lengthCm === undefined ? null : Number(data.lengthCm || 0),
    widthCm: data.widthCm === '' || data.widthCm === undefined ? null : Number(data.widthCm || 0),
    heightCm: data.heightCm === '' || data.heightCm === undefined ? null : Number(data.heightCm || 0),
    maxWeightKg: data.maxWeightKg === '' || data.maxWeightKg === undefined ? null : Number(data.maxWeightKg || 0),
    storageType: data.storageType || 'other',
    storageNote: data.storageNote || '',
    photoUrl: data.photoUrl || data.imageFileID || '',
    photoUrls: data.photoUrls || (data.photoUrl || data.imageFileID ? [data.photoUrl || data.imageFileID] : []),
    imageFileID: data.photoUrl || data.imageFileID || ''
  };
}

function normalizeParent(parent, index = 0) {
  const name = parent.name || '未命名';
  return {
    _id: parent._id || parent.id || localId('p'),
    name,
    icon: parent.icon || '📦',
    iconPath: parent.iconPath || iconPathFor('parent', name),
    color: parent.color || '#e4e0d8',
    photoUrl: parent.photoUrl || parent.imageFileID || '',
    photoUrls: parent.photoUrls || (parent.photoUrl || parent.imageFileID ? [parent.photoUrl || parent.imageFileID] : []),
    imageFileID: parent.photoUrl || parent.imageFileID || '',
    sort: Number(parent.sort || index),
    enabled: parent.enabled !== false,
    remark: parent.remark || '',
    ...normalizeLocationFields(parent)
  };
}

function normalizeChild(type, child, parent, index = 0) {
  const normalizedParent = normalizeParent(parent);
  const name = child.name || '未命名';
  return {
    _id: child._id || child.id || localId('c'),
    level: 2,
    parentId: child.parentId || normalizedParent._id,
    parentName: child.parentName || child.room || normalizedParent.name,
    room: type === 'location' ? child.parentName || child.room || normalizedParent.name : '',
    name,
    icon: child.icon || normalizedParent.icon || '📦',
    iconPath: child.iconPath || iconPathFor(type, name, normalizedParent.name),
    color: child.color || normalizedParent.color || '#e4e0d8',
    photoUrl: child.photoUrl || child.imageFileID || '',
    photoUrls: child.photoUrls || (child.photoUrl || child.imageFileID ? [child.photoUrl || child.imageFileID] : []),
    imageFileID: child.photoUrl || child.imageFileID || '',
    sort: Number(child.sort || index),
    enabled: child.enabled !== false,
    remark: child.remark || '',
    safetyStock: Number(child.safetyStock || 0),
    safetyStockQty: Number(child.safetyStockQty !== undefined ? child.safetyStockQty : child.safetyStock || 0),
    targetStock: Number(child.targetStock || child.restockTarget || 0),
    targetStockQty: Number(child.targetStockQty !== undefined ? child.targetStockQty : child.targetStock || child.restockTarget || 0),
    defaultUnit: child.defaultUnit || '件',
    expiryReminderEnabled: child.expiryReminderEnabled !== false,
    enableExpiryWarning: child.enableExpiryWarning !== undefined ? child.enableExpiryWarning !== false : child.expiryReminderEnabled !== false,
    defaultExpiryReminderDays: Number(child.defaultExpiryReminderDays || 30),
    defaultExpiryWarningDays: Number(child.defaultExpiryWarningDays || child.defaultExpiryReminderDays || 30),
    hint: child.parentName || child.room || normalizedParent.name,
    ...(type === 'location' ? normalizeLocationFields(child) : {})
  };
}

function iconPathFor(type, name, parentName = '') {
  const text = `${parentName} ${name}`;
  if (type === 'location') {
    if (/冰箱|冷冻|冷藏/.test(text)) return '/assets/icons/fridge.svg';
    if (/卫生|洗漱|浴/.test(text)) return '/assets/icons/bath.svg';
    if (/厨房/.test(text)) return '/assets/icons/home.svg';
    if (/柜|储物|橱柜|电视柜/.test(text)) return '/assets/icons/cabinet.svg';
    if (/阳台|清洁/.test(text)) return '/assets/icons/cleaning.svg';
    if (/猫/.test(text)) return '/assets/icons/paw.svg';
    return '/assets/icons/location.svg';
  }
  if (/猫|宠物/.test(text)) return '/assets/icons/paw.svg';
  if (/食品|咖啡|冷冻|粮|豆|罐头/.test(text)) return '/assets/icons/food.svg';
  if (/日化|面霜|洗发|清洁|洗/.test(text)) return '/assets/icons/cleaning.svg';
  if (/电子|配件|电|线|耳机/.test(text)) return '/assets/icons/electronics.svg';
  if (/滑雪|雪|装备/.test(text)) return '/assets/icons/ski.svg';
  if (/家居|收纳|柜/.test(text)) return '/assets/icons/cabinet.svg';
  return '/assets/icons/box.svg';
}

function defaultTree(type) {
  return clone(type === 'location' ? LOCATION_TREE : CATEGORY_TREE).map((parent, parentIndex) => {
    const normalizedParent = normalizeParent(parent, parentIndex);
    return {
      ...normalizedParent,
      children: (parent.children || []).map((child, childIndex) => normalizeChild(type, child, normalizedParent, childIndex))
    };
  });
}

function flattenTree(type, tree) {
  const list = [];
  tree.forEach((parent) => {
    (parent.children || []).forEach((child, index) => {
      list.push(normalizeChild(type, child, parent, index));
    });
  });
  return list;
}

function readTree(type) {
  const key = type === 'location' ? LOCATION_KEY : CATEGORY_KEY;
  const saved = wx.getStorageSync(key);
  if (Array.isArray(saved) && saved.length) return saved;
  const seeded = defaultTree(type);
  wx.setStorageSync(key, seeded);
  return seeded;
}

function saveTree(type, tree) {
  wx.setStorageSync(type === 'location' ? LOCATION_KEY : CATEGORY_KEY, tree);
}

async function cloudTree(type) {
  try {
    const res = await callCloud('prefsApi', { action: 'tree', type });
    return {
      tree: res.tree || [],
      data: res.data || [],
      parents: res.parents || []
    };
  } catch (error) {
    const message = error && error.message ? error.message : '';
    if (message.includes('未知配置操作')) {
      try {
        const legacy = await callCloud('prefsApi', { action: 'list', type });
        const tree = legacyTree(type, legacy.data || []);
        return { tree, data: flattenTree(type, tree), parents: tree.map((item) => normalizeParent(item)) };
      } catch (legacyError) {
        console.warn('[prefs] legacy fallback failed', legacyError);
      }
    } else {
      console.warn('[prefs] cloud tree fallback to local defaults', error);
    }
    const tree = defaultTree(type);
    return { tree, data: flattenTree(type, tree), parents: tree.map((item) => normalizeParent(item)) };
  }
}

function inferCategoryParent(name) {
  if (['食品', '日化', '电子产品', '滑雪用品', '家居用品', '其他'].includes(name)) return name;
  if (/猫|宠物/.test(name)) return '宠物用品';
  if (/衣|化妆|面霜|洗发|日化/.test(name)) return '日化';
  return '其他';
}

function legacyTree(type, options) {
  if (!Array.isArray(options) || !options.length) return defaultTree(type);
  const parents = {};
  options.forEach((option, index) => {
    const parentName = type === 'location'
      ? option.parentName || option.room || '储物柜'
      : option.parentName || inferCategoryParent(option.name || '其他');
    if (!parents[parentName]) {
      parents[parentName] = normalizeParent({
        name: parentName,
        icon: option.icon,
        color: option.color,
        sort: index
      }, index);
      parents[parentName].children = [];
    }
    parents[parentName].children.push(normalizeChild(type, {
      ...option,
      parentId: parents[parentName]._id,
      parentName,
      room: type === 'location' ? parentName : ''
    }, parents[parentName], parents[parentName].children.length));
  });
  return Object.keys(parents).map((name) => parents[name]);
}

async function getCategoryTree() {
  if (shouldUseCloud()) return (await cloudTree('category')).tree;
  return readTree('category');
}

async function getLocationTree() {
  if (shouldUseCloud()) return (await cloudTree('location')).tree;
  return readTree('location');
}

async function getCategoryOptions() {
  if (shouldUseCloud()) return (await cloudTree('category')).data.map((item) => normalizeChild('category', item, { _id: item.parentId, name: item.parentName, icon: item.icon, color: item.color }));
  return flattenTree('category', readTree('category'));
}

async function getLocationOptions() {
  if (shouldUseCloud()) return (await cloudTree('location')).data.map((item) => normalizeChild('location', item, { _id: item.parentId, name: item.parentName || item.room, icon: item.icon, color: item.color }));
  return flattenTree('location', readTree('location'));
}

async function getCategoryParents() {
  const tree = await getCategoryTree();
  return tree.map((item) => normalizeParent(item));
}

async function getLocationParents() {
  const tree = await getLocationTree();
  return tree.map((item) => normalizeParent(item));
}

async function getCategoryNames() {
  return (await getCategoryOptions()).map((item) => item.name);
}

async function getLocationNames() {
  return (await getLocationOptions()).map((item) => item.name);
}

async function getRooms() {
  return (await getLocationParents()).map((item) => item.name);
}

function findCategory(name, options = []) {
  return options.find((item) => item.name === name || item._id === name) || {
    name: name || '其他',
    parentName: '其他',
    icon: '📦',
    iconPath: iconPathFor('category', name || '其他'),
    color: '#e4e0d8',
    safetyStock: 0,
    safetyStockQty: 0,
    targetStock: 0,
    targetStockQty: 0,
    defaultUnit: '件',
    defaultExpiryWarningDays: 30,
    enableExpiryWarning: true
  };
}

function findLocation(name, options = []) {
  return options.find((item) => item.name === name || item._id === name) || {
    name: name || '未归位',
    parentName: '储物柜',
    room: '储物柜',
    icon: '📦',
    iconPath: iconPathFor('location', name || '未归位', '储物柜'),
    color: '#e4e0d8',
    photoUrl: '',
    photoUrls: [],
    imageFileID: ''
  };
}

async function saveOption(type, option, oldName) {
  if (shouldUseCloud()) {
    const res = await callCloud('prefsApi', {
      action: option.level === 1 ? 'saveParent' : 'saveChild',
      type,
      level: option.level || 2,
      option,
      oldName
    });
    return res.data || [];
  }

  const tree = readTree(type);
  if (option.level === 1) {
    const id = option._id || localId('p');
    const index = tree.findIndex((item) => item._id === id || item.name === oldName || item.name === option.name);
    const parent = { ...normalizeParent(option), _id: id, children: index >= 0 ? tree[index].children || [] : [] };
    if (index >= 0) tree[index] = parent;
    else tree.push(parent);
  } else {
    const parent = tree.find((item) => item._id === option.parentId || item.name === option.parentName || item.name === option.room) || tree[0];
    const id = option._id || localId('c');
    const children = parent.children || [];
    const index = children.findIndex((item) => item._id === id || item.name === oldName || item.name === option.name);
    const child = normalizeChild(type, { ...option, _id: id, parentId: parent._id, parentName: parent.name }, parent);
    if (index >= 0) children[index] = child;
    else children.push(child);
    parent.children = children;
  }
  saveTree(type, tree);
  return flattenTree(type, tree);
}

async function deleteOption(type, optionOrName) {
  const option = typeof optionOrName === 'string' ? { name: optionOrName, level: 2 } : optionOrName;
  if (shouldUseCloud()) {
    const res = await callCloud('prefsApi', { action: 'delete', type, level: option.level || 2, option });
    return res.data || [];
  }

  const tree = readTree(type);
  if (Number(option.level || 2) === 1) {
    const index = tree.findIndex((item) => item._id === option._id || item.name === option.name);
    if (index >= 0 && !(tree[index].children || []).length) tree.splice(index, 1);
  } else {
    tree.forEach((parent) => {
      parent.children = (parent.children || []).filter((child) => child._id !== option._id && child.name !== option.name);
    });
  }
  saveTree(type, tree);
  return flattenTree(type, tree);
}

module.exports = {
  ICON_OPTIONS,
  COLOR_OPTIONS,
  getCategoryTree,
  getLocationTree,
  getCategoryParents,
  getLocationParents,
  getCategoryOptions,
  getLocationOptions,
  getCategoryNames,
  getLocationNames,
  getRooms,
  findCategory,
  findLocation,
  saveOption,
  deleteOption
};
