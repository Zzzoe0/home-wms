const { addItem, getItem, updateItem, uploadItemImage } = require('../../utils/db');
const { todayString } = require('../../utils/format');
const { getCategoryTree, getLocationTree, saveOption } = require('../../utils/prefs');
const { ITEM_STATUS, CATEGORY_TREE, LOCATION_TREE } = require('../../utils/constants');
const { recognizeItemFromImage, recognizeOrderFromImage } = require('../../utils/aiRecognize');

function blankForm() {
  return {
    photoUrl: '',
    photoUrls: [],
    imageFileID: '',
    itemName: '',
    name: '',
    categoryLevel1Id: '',
    categoryLevel1Name: '',
    categoryLevel2Id: '',
    categoryLevel2Name: '',
    category: '',
    locationLevel1Id: '',
    locationLevel1Name: '',
    locationLevel2Id: '',
    locationLevel2Name: '',
    location: '',
    purchaseDate: todayString(),
    purchasePrice: '',
    price: '',
    totalAmount: '',
    priceInputMode: 'total',
    quantity: 1,
    unit: '件',
    purchasePlatform: '',
    expiryDate: '',
    canResell: false,
    isSecondHandable: false,
    expectedResellPrice: '',
    actualResellPrice: '',
    itemStatus: 'unopened',
    usageStatus: 'unopened',
    buyerUserId: '',
    buyerName: '',
    remark: '',
    note: ''
  };
}

function childNames(parent) {
  return (parent && parent.children ? parent.children : []).map((item) => item.name);
}

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return Math.round(num * 100) / 100;
}

function calcPriceFields(form) {
  const quantity = Number(form.quantity || 0);
  const mode = form.priceInputMode || 'total';
  const next = { ...form, priceInputMode: mode };
  if (quantity <= 0) return next;
  if (mode === 'total') {
    const total = Number(form.totalAmount || 0);
    if (total > 0) {
      next.purchasePrice = roundMoney(total / quantity);
      next.price = next.purchasePrice;
    }
  } else {
    const unit = Number(form.purchasePrice || form.price || 0);
    if (unit > 0) next.totalAmount = roundMoney(unit * quantity);
    next.price = form.purchasePrice || form.price || '';
  }
  return next;
}

function priceSummary(form) {
  const quantity = Number(form.quantity || 0);
  if (quantity <= 0) return '';
  if ((form.priceInputMode || 'total') === 'total') {
    if (!form.totalAmount) return '';
    return `折算单价 ¥${Number(form.purchasePrice || 0).toFixed(2)} / ${form.unit || '件'}`;
  }
  if (!form.purchasePrice && !form.price) return '';
  return `合计 ¥${Number(form.totalAmount || 0).toFixed(2)}`;
}

function safeTrim(value) {
  return String(value || '').trim();
}

function findParent(tree = [], parentId = '', parentName = '', childName = '') {
  return tree.find((parent) => (
    parent._id === parentId
      || parent.name === parentName
      || (childName && (parent.children || []).some((child) => child.name === childName))
  )) || null;
}

function findChild(parent, childId = '', childName = '') {
  return (parent && parent.children ? parent.children : []).find((child) => (
    child._id === childId || child.name === childName
  )) || null;
}

function findChildAcrossTree(tree = [], childName = '', parentName = '') {
  const parent = parentName ? tree.find((item) => item.name === parentName) : tree.find((item) => (
    (item.children || []).some((child) => child.name === childName)
  ));
  if (!parent) return null;
  const child = (parent.children || []).find((item) => item.name === childName);
  if (!child) return null;
  return { parent, child };
}

function buildPickerMeta(kind) {
  const map = {
    categoryParent: { title: '选择一级分类', type: 'category', level: 1, label: '一级分类' },
    categoryChild: { title: '选择二级分类', type: 'category', level: 2, label: '二级分类' },
    locationParent: { title: '选择一级位置', type: 'location', level: 1, label: '一级位置' },
    locationChild: { title: '选择二级位置', type: 'location', level: 2, label: '二级位置' }
  };
  return map[kind] || map.categoryParent;
}

function buildRecognitionDialog(mode, suggestion) {
  if (mode === 'order') {
    return {
      mode,
      title: '识别订单信息',
      suggestion,
      selectedKeys: {
        itemName: true,
        quantity: true,
        totalAmount: true,
        purchasePlatform: true,
        purchaseDate: true
      },
      fields: [
        { key: 'itemName', label: '物品名称', value: suggestion.itemName || '未识别' },
        { key: 'quantity', label: '数量', value: suggestion.quantity || '未识别' },
        { key: 'totalAmount', label: '订单总价', value: suggestion.totalAmount || '未识别' },
        { key: 'purchasePlatform', label: '购买平台', value: suggestion.purchasePlatform || '未识别' },
        { key: 'purchaseDate', label: '购买日期', value: suggestion.purchaseDate || '未识别' }
      ]
    };
  }

  return {
    mode,
    title: '识别物品信息',
    suggestion,
    selectedKeys: {
      itemName: true,
      categoryLevel1Name: true,
      categoryLevel2Name: true,
      suggestedUnit: true,
      canResellSuggestion: true,
      remarkSuggestion: true
    },
    fields: [
      { key: 'itemName', label: '物品名称', value: suggestion.itemName || '未识别' },
      { key: 'categoryLevel1Name', label: '一级分类', value: suggestion.categoryLevel1Name || '未识别' },
      { key: 'categoryLevel2Name', label: '二级分类', value: suggestion.categoryLevel2Name || '未识别' },
      { key: 'suggestedUnit', label: '建议单位', value: suggestion.suggestedUnit || '未识别' },
      { key: 'canResellSuggestion', label: '可转卖', value: suggestion.canResellSuggestion ? '是' : '否' },
      { key: 'remarkSuggestion', label: '备注建议', value: suggestion.remarkSuggestion || '未识别' }
    ]
  };
}

Page({
  data: {
    id: '',
    form: blankForm(),
    categoryTree: [],
    locationTree: [],
    categoryParents: [],
    categoryChildren: [],
    locationParents: [],
    locationChildren: [],
    categoryParentIndex: 0,
    categoryChildIndex: 0,
    locationParentIndex: 0,
    locationChildIndex: 0,
    statusLabels: ITEM_STATUS.map((item) => item.label),
    statusIndex: 0,
    tempImagePaths: [],
    priceSummary: '',
    saving: false,
    loading: true,
    loadError: '',
    pickerSheet: {
      visible: false,
      kind: '',
      title: '',
      keyword: '',
      options: [],
      emptyText: ''
    },
    recognizing: false,
    recognitionDialog: null
  },

  async onLoad(options) {
    this.setData({ loading: true, loadError: '', id: options.id || '' });
    try {
      await this.reloadTrees();

      if (options.id) {
        wx.setNavigationBarTitle({ title: '编辑库存' });
        const item = await getItem(options.id);
        if (!item) {
          this.setData({ loading: false, loadError: '没有找到这条库存' });
          wx.showToast({ title: '库存不存在', icon: 'none' });
          return;
        }
        const photoUrls = item.photoUrls || (item.photoUrl || item.imageFileID ? [item.photoUrl || item.imageFileID] : []);
        const merged = calcPriceFields({
          ...blankForm(),
          ...item,
          photoUrls,
          priceInputMode: item.priceInputMode || (item.totalAmount ? 'total' : 'unit')
        });
        this.setData({ id: options.id, form: merged, priceSummary: priceSummary(merged) });
        this.syncIndexesFromForm();
        this.setData({ loading: false });
        return;
      }

      const category = options.category ? decodeURIComponent(options.category) : '';
      const location = options.location ? decodeURIComponent(options.location) : '';
      this.initializeDefaultSelections(category, location);
      if (options.camera === '1') this.chooseImage();
      this.setData({ loading: false });
    } catch (error) {
      this.setData({ loading: false, loadError: error.message || '页面加载失败' });
      wx.showToast({ title: '表单加载失败', icon: 'none' });
    }
  },

  async reloadTrees() {
    let categoryTree = [];
    let locationTree = [];
    try {
      [categoryTree, locationTree] = await Promise.all([getCategoryTree(), getLocationTree()]);
    } catch (error) {
      categoryTree = CATEGORY_TREE;
      locationTree = LOCATION_TREE;
      this.setData({ loadError: '基础资料暂时使用本地预置' });
    }
    categoryTree = Array.isArray(categoryTree) && categoryTree.length ? categoryTree : CATEGORY_TREE;
    locationTree = Array.isArray(locationTree) && locationTree.length ? locationTree : LOCATION_TREE;
    this.setData({
      categoryTree,
      locationTree,
      categoryParents: categoryTree.map((item) => item.name),
      locationParents: locationTree.map((item) => item.name)
    });
  },

  initializeDefaultSelections(categoryName = '', locationName = '') {
    const form = { ...this.data.form };
    if (categoryName) {
      const match = findChildAcrossTree(this.data.categoryTree, categoryName);
      if (match) {
        form.categoryLevel1Id = match.parent._id || '';
        form.categoryLevel1Name = match.parent.name || '';
        form.categoryLevel2Id = match.child._id || '';
        form.categoryLevel2Name = match.child.name || '';
        form.category = match.child.name || '';
      }
    } else if (!form.categoryLevel1Name && this.data.categoryTree[0]) {
      const parent = this.data.categoryTree[0];
      const child = (parent.children || [])[0];
      form.categoryLevel1Id = parent._id || '';
      form.categoryLevel1Name = parent.name || '';
      form.categoryLevel2Id = child ? child._id || '' : '';
      form.categoryLevel2Name = child ? child.name || '' : '';
      form.category = child ? child.name || '' : '';
    }

    if (locationName) {
      const match = findChildAcrossTree(this.data.locationTree, locationName);
      if (match) {
        form.locationLevel1Id = match.parent._id || '';
        form.locationLevel1Name = match.parent.name || '';
        form.locationLevel2Id = match.child._id || '';
        form.locationLevel2Name = match.child.name || '';
        form.location = match.child.name || '';
      }
    } else if (!form.locationLevel1Name && this.data.locationTree[0]) {
      const parent = this.data.locationTree[0];
      const child = (parent.children || [])[0];
      form.locationLevel1Id = parent._id || '';
      form.locationLevel1Name = parent.name || '';
      form.locationLevel2Id = child ? child._id || '' : '';
      form.locationLevel2Name = child ? child.name || '' : '';
      form.location = child ? child.name || '' : '';
    }

    const nextForm = calcPriceFields(form);
    this.setData({ form: nextForm, priceSummary: priceSummary(nextForm) });
    this.syncIndexesFromForm();
  },

  syncIndexesFromForm() {
    const { form, categoryTree, locationTree } = this.data;
    const categoryParent = findParent(categoryTree, form.categoryLevel1Id, form.categoryLevel1Name, form.categoryLevel2Name || form.category);
    const locationParent = findParent(locationTree, form.locationLevel1Id, form.locationLevel1Name, form.locationLevel2Name || form.location);
    const categoryParentIndex = Math.max(categoryTree.findIndex((item) => categoryParent && item._id === categoryParent._id), 0);
    const locationParentIndex = Math.max(locationTree.findIndex((item) => locationParent && item._id === locationParent._id), 0);
    const categoryChildren = childNames(categoryTree[categoryParentIndex]);
    const locationChildren = childNames(locationTree[locationParentIndex]);
    const categoryChild = findChild(categoryTree[categoryParentIndex], form.categoryLevel2Id, form.categoryLevel2Name || form.category);
    const locationChild = findChild(locationTree[locationParentIndex], form.locationLevel2Id, form.locationLevel2Name || form.location);
    const categoryChildIndex = Math.max(categoryChildren.indexOf(categoryChild ? categoryChild.name : (form.categoryLevel2Name || form.category)), 0);
    const locationChildIndex = Math.max(locationChildren.indexOf(locationChild ? locationChild.name : (form.locationLevel2Name || form.location)), 0);
    const statusIndex = Math.max(ITEM_STATUS.findIndex((item) => item.value === (form.itemStatus || form.usageStatus)), 0);

    this.setData({
      categoryParentIndex,
      categoryChildIndex,
      categoryChildren,
      locationParentIndex,
      locationChildIndex,
      locationChildren,
      statusIndex
    });
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: event.detail.value });
    if (field === 'itemName') this.setData({ 'form.name': event.detail.value });
    if (field === 'remark') this.setData({ 'form.note': event.detail.value });
    if (['quantity', 'purchasePrice', 'price', 'totalAmount', 'unit'].includes(field)) this.syncPriceFields();
  },

  setPriceInputMode(event) {
    this.setData({ 'form.priceInputMode': event.currentTarget.dataset.mode || 'total' });
    this.syncPriceFields();
  },

  syncPriceFields() {
    const nextForm = calcPriceFields(this.data.form);
    this.setData({ form: nextForm, priceSummary: priceSummary(nextForm) });
  },

  onStatusChange(event) {
    const index = Number(event.detail.value);
    const status = ITEM_STATUS[index];
    this.setData({
      statusIndex: index,
      'form.itemStatus': status.value,
      'form.usageStatus': status.value
    });
  },

  onDateChange(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onSecondHandSwitch(event) {
    this.setData({
      'form.canResell': event.detail.value,
      'form.isSecondHandable': event.detail.value,
      'form.secondHandStatus': event.detail.value ? 'todo' : 'none'
    });
  },

  buildPickerOptions(kind, keyword = '') {
    const meta = buildPickerMeta(kind);
    const normalizedKeyword = safeTrim(keyword).toLowerCase();
    let options = [];
    const { form } = this.data;

    if (kind === 'categoryParent') {
      options = this.data.categoryTree.map((item) => ({
        id: item._id || '',
        name: item.name,
        hint: `${(item.children || []).length} 个二级分类`
      }));
    }
    if (kind === 'categoryChild') {
      const parent = findParent(this.data.categoryTree, form.categoryLevel1Id, form.categoryLevel1Name);
      options = (parent && parent.children ? parent.children : []).map((item) => ({
        id: item._id || '',
        name: item.name,
        hint: parent ? parent.name : ''
      }));
    }
    if (kind === 'locationParent') {
      options = this.data.locationTree.map((item) => ({
        id: item._id || '',
        name: item.name,
        hint: `${(item.children || []).length} 个二级位置`
      }));
    }
    if (kind === 'locationChild') {
      const parent = findParent(this.data.locationTree, form.locationLevel1Id, form.locationLevel1Name);
      options = (parent && parent.children ? parent.children : []).map((item) => ({
        id: item._id || '',
        name: item.name,
        hint: parent ? parent.name : ''
      }));
    }

    const filtered = normalizedKeyword
      ? options.filter((item) => item.name.toLowerCase().includes(normalizedKeyword))
      : options;
    const hasExact = options.some((item) => item.name === safeTrim(keyword));

    return {
      visible: true,
      kind,
      title: meta.title,
      keyword,
      options: filtered,
      emptyText: filtered.length ? '' : '没有匹配项',
      canCreate: Boolean(safeTrim(keyword) && !hasExact),
      createLabel: safeTrim(keyword) ? `新增${meta.label}：${safeTrim(keyword)}` : ''
    };
  },

  openPicker(event) {
    const kind = event.currentTarget.dataset.kind;
    if ((kind === 'categoryChild') && !this.data.form.categoryLevel1Name) {
      wx.showToast({ title: '请先选择一级分类', icon: 'none' });
      return;
    }
    if ((kind === 'locationChild') && !this.data.form.locationLevel1Name) {
      wx.showToast({ title: '请先选择一级位置', icon: 'none' });
      return;
    }
    this.setData({ pickerSheet: this.buildPickerOptions(kind) });
  },

  closePicker() {
    this.setData({
      pickerSheet: {
        visible: false,
        kind: '',
        title: '',
        keyword: '',
        options: [],
        emptyText: ''
      }
    });
  },

  onPickerKeyword(event) {
    const keyword = event.detail.value;
    this.setData({ pickerSheet: this.buildPickerOptions(this.data.pickerSheet.kind, keyword) });
  },

  selectPickerOption(event) {
    const { kind } = this.data.pickerSheet;
    const id = event.currentTarget.dataset.id;
    const name = event.currentTarget.dataset.name;
    const formPatch = {};

    if (kind === 'categoryParent') {
      const parent = findParent(this.data.categoryTree, id, name);
      formPatch['form.categoryLevel1Id'] = parent ? parent._id || '' : '';
      formPatch['form.categoryLevel1Name'] = parent ? parent.name || '' : '';
      formPatch['form.categoryLevel2Id'] = '';
      formPatch['form.categoryLevel2Name'] = '';
      formPatch['form.category'] = '';
      this.setData(formPatch);
    }

    if (kind === 'categoryChild') {
      const parent = findParent(this.data.categoryTree, this.data.form.categoryLevel1Id, this.data.form.categoryLevel1Name);
      const child = findChild(parent, id, name);
      formPatch['form.categoryLevel1Id'] = parent ? parent._id || '' : '';
      formPatch['form.categoryLevel1Name'] = parent ? parent.name || '' : '';
      formPatch['form.categoryLevel2Id'] = child ? child._id || '' : '';
      formPatch['form.categoryLevel2Name'] = child ? child.name || '' : '';
      formPatch['form.category'] = child ? child.name || '' : '';
      this.setData(formPatch);
    }

    if (kind === 'locationParent') {
      const parent = findParent(this.data.locationTree, id, name);
      formPatch['form.locationLevel1Id'] = parent ? parent._id || '' : '';
      formPatch['form.locationLevel1Name'] = parent ? parent.name || '' : '';
      formPatch['form.locationLevel2Id'] = '';
      formPatch['form.locationLevel2Name'] = '';
      formPatch['form.location'] = '';
      this.setData(formPatch);
    }

    if (kind === 'locationChild') {
      const parent = findParent(this.data.locationTree, this.data.form.locationLevel1Id, this.data.form.locationLevel1Name);
      const child = findChild(parent, id, name);
      formPatch['form.locationLevel1Id'] = parent ? parent._id || '' : '';
      formPatch['form.locationLevel1Name'] = parent ? parent.name || '' : '';
      formPatch['form.locationLevel2Id'] = child ? child._id || '' : '';
      formPatch['form.locationLevel2Name'] = child ? child.name || '' : '';
      formPatch['form.location'] = child ? child.name || '' : '';
      this.setData(formPatch);
    }

    this.syncIndexesFromForm();
    this.closePicker();
  },

  async createPickerOption() {
    const { kind, keyword } = this.data.pickerSheet;
    const name = safeTrim(keyword);
    if (!name) return;

    try {
      if (kind === 'categoryParent') {
        await saveOption('category', { level: 1, name });
        await this.reloadTrees();
        const parent = findParent(this.data.categoryTree, '', name);
        this.setData({
          'form.categoryLevel1Id': parent ? parent._id || '' : '',
          'form.categoryLevel1Name': name,
          'form.categoryLevel2Id': '',
          'form.categoryLevel2Name': '',
          'form.category': ''
        });
      }

      if (kind === 'categoryChild') {
        await saveOption('category', {
          level: 2,
          name,
          parentId: this.data.form.categoryLevel1Id,
          parentName: this.data.form.categoryLevel1Name,
          defaultUnit: '件',
          enableExpiryWarning: true,
          defaultExpiryWarningDays: 30
        });
        await this.reloadTrees();
        const parent = findParent(this.data.categoryTree, this.data.form.categoryLevel1Id, this.data.form.categoryLevel1Name);
        const child = findChild(parent, '', name);
        this.setData({
          'form.categoryLevel2Id': child ? child._id || '' : '',
          'form.categoryLevel2Name': name,
          'form.category': name
        });
      }

      if (kind === 'locationParent') {
        await saveOption('location', { level: 1, name });
        await this.reloadTrees();
        const parent = findParent(this.data.locationTree, '', name);
        this.setData({
          'form.locationLevel1Id': parent ? parent._id || '' : '',
          'form.locationLevel1Name': name,
          'form.locationLevel2Id': '',
          'form.locationLevel2Name': '',
          'form.location': ''
        });
      }

      if (kind === 'locationChild') {
        await saveOption('location', {
          level: 2,
          name,
          parentId: this.data.form.locationLevel1Id,
          parentName: this.data.form.locationLevel1Name,
          room: this.data.form.locationLevel1Name
        });
        await this.reloadTrees();
        const parent = findParent(this.data.locationTree, this.data.form.locationLevel1Id, this.data.form.locationLevel1Name);
        const child = findChild(parent, '', name);
        this.setData({
          'form.locationLevel2Id': child ? child._id || '' : '',
          'form.locationLevel2Name': name,
          'form.location': name
        });
      }

      this.syncIndexesFromForm();
      this.closePicker();
      wx.showToast({ title: '已新增并选中', icon: 'success' });
    } catch (error) {
      wx.showToast({ title: '新增失败，请重试', icon: 'none' });
    }
  },

  chooseImage() {
    const currentCount = (this.data.form.photoUrls || []).length + this.data.tempImagePaths.length;
    wx.chooseMedia({
      count: Math.max(6 - currentCount, 1),
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      success: (res) => {
        const paths = (res.tempFiles || []).map((file) => file.tempFilePath).filter(Boolean);
        this.setData({ tempImagePaths: this.data.tempImagePaths.concat(paths).slice(0, 6) });
      }
    });
  },

  removeTempPhoto(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ tempImagePaths: this.data.tempImagePaths.filter((_, itemIndex) => itemIndex !== index) });
  },

  removeSavedPhoto(event) {
    const index = Number(event.currentTarget.dataset.index);
    const photoUrls = (this.data.form.photoUrls || []).filter((_, itemIndex) => itemIndex !== index);
    this.setData({
      'form.photoUrls': photoUrls,
      'form.photoUrl': photoUrls[0] || '',
      'form.imageFileID': photoUrls[0] || ''
    });
  },

  getRecognizeImageSource() {
    return this.data.tempImagePaths[0] || (this.data.form.photoUrls || [])[0] || this.data.form.photoUrl || this.data.form.imageFileID || '';
  },

  async startRecognize(event) {
    const mode = event.currentTarget.dataset.mode;
    const imageFileID = this.getRecognizeImageSource();
    if (!imageFileID) {
      wx.showToast({ title: '请先上传图片', icon: 'none' });
      return;
    }

    this.setData({ recognizing: true });
    try {
      const suggestion = mode === 'order'
        ? await recognizeOrderFromImage(imageFileID)
        : await recognizeItemFromImage(imageFileID);
      this.setData({ recognitionDialog: buildRecognitionDialog(mode, suggestion) });
    } catch (error) {
      wx.showToast({ title: '识别失败，请稍后再试', icon: 'none' });
    } finally {
      this.setData({ recognizing: false });
    }
  },

  closeRecognitionDialog() {
    this.setData({ recognitionDialog: null });
  },

  toggleRecognizeField(event) {
    const key = event.currentTarget.dataset.key;
    const dialog = this.data.recognitionDialog;
    if (!dialog) return;
    this.setData({
      [`recognitionDialog.selectedKeys.${key}`]: !dialog.selectedKeys[key]
    });
  },

  applyRecognitionResult() {
    const dialog = this.data.recognitionDialog;
    if (!dialog) return;
    const selected = dialog.selectedKeys || {};
    const suggestion = dialog.suggestion || {};
    const nextForm = { ...this.data.form };

    if (dialog.mode === 'order') {
      if (selected.itemName && suggestion.itemName) {
        nextForm.itemName = suggestion.itemName;
        nextForm.name = suggestion.itemName;
      }
      if (selected.quantity && suggestion.quantity !== '') nextForm.quantity = Number(suggestion.quantity || 0) || '';
      if (selected.totalAmount && suggestion.totalAmount !== '') nextForm.totalAmount = suggestion.totalAmount;
      if (selected.purchasePlatform && suggestion.purchasePlatform) nextForm.purchasePlatform = suggestion.purchasePlatform;
      if (selected.purchaseDate && suggestion.purchaseDate) nextForm.purchaseDate = suggestion.purchaseDate;
      if (selected.quantity || selected.totalAmount) {
        nextForm.priceInputMode = 'total';
      }
    } else {
      if (selected.itemName && suggestion.itemName) {
        nextForm.itemName = suggestion.itemName;
        nextForm.name = suggestion.itemName;
      }
      if (selected.categoryLevel1Name || selected.categoryLevel2Name) {
        const match = findChildAcrossTree(
          this.data.categoryTree,
          suggestion.categoryLevel2Name,
          suggestion.categoryLevel1Name
        );
        if (match) {
          nextForm.categoryLevel1Id = match.parent._id || '';
          nextForm.categoryLevel1Name = match.parent.name || '';
          nextForm.categoryLevel2Id = match.child._id || '';
          nextForm.categoryLevel2Name = match.child.name || '';
          nextForm.category = match.child.name || '';
        } else if (selected.categoryLevel1Name && suggestion.categoryLevel1Name) {
          const parent = findParent(this.data.categoryTree, '', suggestion.categoryLevel1Name);
          nextForm.categoryLevel1Id = parent ? parent._id || '' : '';
          nextForm.categoryLevel1Name = suggestion.categoryLevel1Name;
        }
      }
      if (selected.suggestedUnit && suggestion.suggestedUnit) nextForm.unit = suggestion.suggestedUnit;
      if (selected.canResellSuggestion) {
        nextForm.canResell = Boolean(suggestion.canResellSuggestion);
        nextForm.isSecondHandable = Boolean(suggestion.canResellSuggestion);
      }
      if (selected.remarkSuggestion && suggestion.remarkSuggestion) {
        nextForm.remark = suggestion.remarkSuggestion;
        nextForm.note = suggestion.remarkSuggestion;
      }
    }

    const pricedForm = calcPriceFields(nextForm);
    this.setData({ form: pricedForm, priceSummary: priceSummary(pricedForm), recognitionDialog: null });
    this.syncIndexesFromForm();
  },

  normalizeForm() {
    const form = this.data.form;
    const pricedForm = calcPriceFields(form);
    const quantity = Math.max(Number(pricedForm.quantity || 0), 0);
    const purchasePrice = pricedForm.purchasePrice === '' && pricedForm.price === '' ? null : Number(pricedForm.purchasePrice || pricedForm.price || 0);
    const totalAmount = pricedForm.totalAmount === '' ? (purchasePrice === null ? null : roundMoney(purchasePrice * quantity)) : Number(pricedForm.totalAmount || 0);
    return {
      ...pricedForm,
      itemName: safeTrim(pricedForm.itemName || pricedForm.name),
      name: safeTrim(pricedForm.itemName || pricedForm.name),
      purchasePrice,
      price: purchasePrice,
      totalAmount,
      priceInputMode: pricedForm.priceInputMode || 'total',
      expectedResellPrice: pricedForm.expectedResellPrice === '' ? null : Number(pricedForm.expectedResellPrice || 0),
      actualResellPrice: pricedForm.actualResellPrice === '' ? null : Number(pricedForm.actualResellPrice || 0),
      quantity,
      quantityChangeReason: '编辑库存数量'
    };
  },

  async save() {
    const data = this.normalizeForm();
    if (!data.itemName) {
      wx.showToast({ title: '先填物品名称', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    try {
      const uploaded = [];
      for (const path of this.data.tempImagePaths) {
        uploaded.push(await uploadItemImage(path));
      }
      data.photoUrls = (data.photoUrls || []).concat(uploaded).slice(0, 6);
      data.photoUrl = data.photoUrls[0] || data.photoUrl || data.imageFileID || '';
      data.imageFileID = data.photoUrl;
      if (this.data.id) await updateItem(this.data.id, data);
      else await addItem(data);
      wx.showToast({ title: '已保存', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 400);
    } catch (error) {
      wx.showToast({ title: '保存失败', icon: 'none' });
    } finally {
      this.setData({ saving: false });
    }
  }
});
