const {
  COLOR_OPTIONS,
  getCategoryOptions,
  getLocationOptions,
  getCategoryParents,
  getLocationParents,
  getRooms,
  saveOption,
  deleteOption
} = require('../../utils/prefs');
const { listItems, updateItemsByField, uploadLocationImage } = require('../../utils/db');

const DRAWN_ICONS = [
  { label: '库存', icon: 'box', path: '/assets/icons/box.svg' },
  { label: '宠物', icon: 'paw', path: '/assets/icons/paw.svg' },
  { label: '食品', icon: 'food', path: '/assets/icons/food.svg' },
  { label: '日化', icon: 'clean', path: '/assets/icons/cleaning.svg' },
  { label: '电子', icon: 'elec', path: '/assets/icons/electronics.svg' },
  { label: '滑雪', icon: 'ski', path: '/assets/icons/ski.svg' },
  { label: '家庭', icon: 'home', path: '/assets/icons/home.svg' },
  { label: '冰箱', icon: 'fridge', path: '/assets/icons/fridge.svg' },
  { label: '柜子', icon: 'cabinet', path: '/assets/icons/cabinet.svg' },
  { label: '卫浴', icon: 'bath', path: '/assets/icons/bath.svg' },
  { label: '位置', icon: 'loc', path: '/assets/icons/location.svg' },
  { label: '成员', icon: 'family', path: '/assets/icons/family.svg' }
];

const STORAGE_TYPES = [
  { value: 'drawer', label: '抽屉' },
  { value: 'cabinet', label: '柜子' },
  { value: 'fridge', label: '冰箱' },
  { value: 'shelf', label: '层架' },
  { value: 'box', label: '收纳箱' },
  { value: 'other', label: '其他' }
];

function blankDraft(type, level = 2) {
  return {
    _id: '',
    level,
    oldName: '',
    name: '',
    parentName: level === 1 ? '' : (type === 'location' ? '厨房' : '其他'),
    room: level === 1 ? '' : (type === 'location' ? '厨房' : ''),
    icon: type === 'location' ? 'loc' : 'box',
    iconPath: type === 'location' ? '/assets/icons/location.svg' : '/assets/icons/box.svg',
    color: '#f6dca8',
    photoUrl: '',
    photoUrls: [],
    imageFileID: '',
    lengthCm: '',
    widthCm: '',
    heightCm: '',
    maxWeightKg: '',
    storageType: 'other',
    storageNote: '',
    safetyStock: 0,
    safetyStockQty: 0,
    targetStock: 0,
    targetStockQty: 0,
    defaultUnit: '件',
    expiryReminderEnabled: true,
    enableExpiryWarning: true,
    defaultExpiryReminderDays: 30,
    defaultExpiryWarningDays: 30
  };
}

function parentNames(tab, categoryParents, locationParents) {
  return (tab === 'location' ? locationParents : categoryParents).map((item) => item.name);
}

Page({
  data: {
    tab: 'category',
    categories: [],
    locations: [],
    rooms: [],
    categoryParents: [],
    locationParents: [],
    parentNames: [],
    roomIndex: 0,
    icons: DRAWN_ICONS,
    storageTypes: STORAGE_TYPES,
    storageTypeLabels: STORAGE_TYPES.map((item) => item.label),
    storageTypeIndex: Math.max(STORAGE_TYPES.findIndex((item) => item.value === 'other'), 0),
    colors: COLOR_OPTIONS,
    items: [],
    categoryCounts: {},
    locationCounts: {},
    showEditor: false,
    showSpaceInfo: true,
    editorTitle: '新增二级分类',
    draft: blankDraft('category'),
    showMerge: false,
    mergeAction: '',
    mergeSource: '',
    mergeTarget: '',
    mergeTargets: [],
    mergeTargetIndex: 0
  },

  async onLoad(options) {
    const tab = options.tab || 'category';
    this.setData({ tab, draft: blankDraft(tab) });
    await this.loadOptions();
    const action = options.action || '';
    if (action === 'addParent') {
      this.addParent();
      return;
    }
    if (action === 'addChild') {
      this.addChild();
      return;
    }
    if (action === 'chooseAdd') {
      // 进入维护页后，页面顶部已有“新增一级/新增二级”明确入口，不再自动弹二次选择。
      return;
    }
    if (action === 'edit' && options.name) {
      this.openEditorByName(decodeURIComponent(options.name));
      return;
    }
    if (action === 'delete' && options.name) {
      this.requestRemove(decodeURIComponent(options.name));
    }
  },

  onShow() {
    this.loadOptions();
  },

  async loadOptions() {
    const items = await listItems(1000);
    const categoryParents = await getCategoryParents();
    const locationParents = await getLocationParents();
    const categories = await getCategoryOptions();
    const locations = await getLocationOptions();
    const categoryCounts = {};
    const locationCounts = {};
    items.forEach((item) => {
      const category = item.categoryLevel2Name || item.category || '其他';
      const location = item.locationLevel2Name || item.location || '';
      categoryCounts[category] = (categoryCounts[category] || 0) + 1;
      if (location) locationCounts[location] = (locationCounts[location] || 0) + 1;
    });

    this.setData({
      categories,
      locations,
      rooms: await getRooms(),
      categoryParents,
      locationParents,
      parentNames: parentNames(this.data.tab, categoryParents, locationParents),
      items,
      categoryCounts,
      locationCounts
    });
  },

  switchTab(event) {
    const tab = event.currentTarget.dataset.tab;
    this.setData({
      tab,
      showEditor: false,
      draft: blankDraft(tab),
      parentNames: parentNames(tab, this.data.categoryParents, this.data.locationParents)
    });
  },

  addOption() {
    this.addChild();
  },

  openAddTypeChooser() {
    const isCategory = this.data.tab === 'category';
    wx.showActionSheet({
      itemList: isCategory
        ? ['新增一级分类', '新增二级分类']
        : ['新增一级位置', '新增二级位置'],
      success: (res) => {
        if (res.tapIndex === 0) this.addParent();
        if (res.tapIndex === 1) this.addChild();
      }
    });
  },

  addParent() {
    const draft = blankDraft(this.data.tab, 1);
    this.setData({
      showEditor: true,
      editorTitle: this.data.tab === 'category' ? '新增一级分类' : '新增一级位置',
      draft,
      roomIndex: 0,
      showSpaceInfo: true,
      storageTypeIndex: Math.max(STORAGE_TYPES.findIndex((item) => item.value === draft.storageType), 0)
    });
  },

  addChild() {
    const draft = blankDraft(this.data.tab, 2);
    const names = parentNames(this.data.tab, this.data.categoryParents, this.data.locationParents);
    if (!names.length) {
      wx.showToast({
        title: this.data.tab === 'category' ? '请先新增一级分类' : '请先新增一级位置',
        icon: 'none'
      });
      return;
    }
    draft.parentName = names[0] || draft.parentName;
    if (this.data.tab === 'location') draft.room = draft.parentName;
    this.setData({
      showEditor: true,
      editorTitle: this.data.tab === 'category' ? '新增二级分类' : '新增二级位置',
      draft,
      parentNames: names,
      roomIndex: 0,
      showSpaceInfo: true,
      storageTypeIndex: Math.max(STORAGE_TYPES.findIndex((item) => item.value === draft.storageType), 0)
    });
  },

  editParent(event) {
    this.openEditor({ ...event.currentTarget.dataset, level: 1 });
  },

  editOption(event) {
    this.openEditor({ ...event.currentTarget.dataset, level: 2 });
  },

  openEditorByName(name) {
    const options = this.data.tab === 'location' ? this.data.locations : this.data.categories;
    const option = options.find((item) => item.name === name);
    if (!option) {
      wx.showToast({ title: '没有找到配置', icon: 'none' });
      return;
    }
    this.openEditor({ ...option, level: 2 });
  },

  openEditor(option) {
    const level = Number(option.level || 2);
    const safetyStock = option.safetyStockQty !== undefined ? option.safetyStockQty : (option.safetyStock !== undefined ? option.safetyStock : option.safetystock);
    const targetStock = option.targetStockQty !== undefined ? option.targetStockQty : (option.targetStock || option.restockTarget || 0);
    const names = parentNames(this.data.tab, this.data.categoryParents, this.data.locationParents);
    const draft = {
      ...blankDraft(this.data.tab, level),
      _id: option.id || option._id || '',
      oldName: option.name || '',
      name: option.name || '',
      parentName: level === 1 ? '' : (option.parentName || option.room || names[0] || ''),
      parentId: option.parentId || '',
      room: level === 1 ? '' : (option.parentName || option.room || names[0] || ''),
      icon: option.icon || (this.data.tab === 'location' ? 'loc' : 'box'),
      iconPath: option.iconPath || option.iconpath || (this.data.tab === 'location' ? '/assets/icons/location.svg' : '/assets/icons/box.svg'),
      color: option.color || '#f6dca8',
      photoUrl: option.photoUrl || option.imageFileID || option.imageFileId || '',
      photoUrls: option.photoUrls || (option.photoUrl || option.imageFileID || option.imageFileId ? [option.photoUrl || option.imageFileID || option.imageFileId] : []),
      imageFileID: option.photoUrl || option.imageFileID || option.imageFileId || '',
      lengthCm: option.lengthCm === null || option.lengthCm === undefined ? '' : option.lengthCm,
      widthCm: option.widthCm === null || option.widthCm === undefined ? '' : option.widthCm,
      heightCm: option.heightCm === null || option.heightCm === undefined ? '' : option.heightCm,
      maxWeightKg: option.maxWeightKg === null || option.maxWeightKg === undefined ? '' : option.maxWeightKg,
      storageType: option.storageType || 'other',
      storageNote: option.storageNote || '',
      safetyStock: Number(safetyStock || 0),
      safetyStockQty: Number(safetyStock || 0),
      targetStock: Number(targetStock || 0),
      targetStockQty: Number(targetStock || 0),
      defaultUnit: option.defaultUnit || option.defaultunit || '件',
      expiryReminderEnabled: option.enableExpiryWarning !== undefined ? option.enableExpiryWarning !== false : (option.enableexpirywarning !== undefined ? option.enableexpirywarning !== 'false' : option.expiryReminderEnabled !== false),
      enableExpiryWarning: option.enableExpiryWarning !== undefined ? option.enableExpiryWarning !== false : (option.enableexpirywarning !== undefined ? option.enableexpirywarning !== 'false' : option.expiryReminderEnabled !== false),
      defaultExpiryReminderDays: Number(option.defaultExpiryWarningDays || option.defaultexpirywarningdays || option.defaultExpiryReminderDays || 30),
      defaultExpiryWarningDays: Number(option.defaultExpiryWarningDays || option.defaultexpirywarningdays || option.defaultExpiryReminderDays || 30)
    };
    this.setData({
      showEditor: true,
      editorTitle: level === 1
        ? (this.data.tab === 'category' ? '编辑一级分类' : '编辑一级位置')
        : (this.data.tab === 'category' ? '编辑二级分类' : '编辑二级位置'),
      parentNames: names,
      draft,
      roomIndex: Math.max(names.indexOf(draft.parentName), 0),
      showSpaceInfo: true,
      storageTypeIndex: Math.max(STORAGE_TYPES.findIndex((item) => item.value === draft.storageType), 0)
    });
  },

  onNameInput(event) {
    this.setData({ 'draft.name': event.detail.value });
  },

  onDraftInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`draft.${field}`]: event.detail.value });
  },

  onRoomChange(event) {
    const index = Number(event.detail.value);
    const name = this.data.parentNames[index];
    this.setData({
      roomIndex: index,
      'draft.parentName': name,
      'draft.room': name
    });
  },

  onSafetyStockInput(event) {
    this.setData({ 'draft.safetyStock': event.detail.value, 'draft.safetyStockQty': event.detail.value });
  },

  onTargetStockInput(event) {
    this.setData({ 'draft.targetStock': event.detail.value, 'draft.targetStockQty': event.detail.value });
  },

  onDefaultUnitInput(event) {
    this.setData({ 'draft.defaultUnit': event.detail.value });
  },

  onExpiryDaysInput(event) {
    this.setData({ 'draft.defaultExpiryReminderDays': event.detail.value, 'draft.defaultExpiryWarningDays': event.detail.value });
  },

  onExpiryWarningSwitch(event) {
    this.setData({ 'draft.expiryReminderEnabled': event.detail.value, 'draft.enableExpiryWarning': event.detail.value });
  },

  onStorageTypeChange(event) {
    const index = Number(event.detail.value);
    const target = STORAGE_TYPES[index] || STORAGE_TYPES[STORAGE_TYPES.length - 1];
    this.setData({
      storageTypeIndex: index,
      'draft.storageType': target.value
    });
  },

  toggleSpaceSection() {
    this.setData({ showSpaceInfo: !this.data.showSpaceInfo });
  },

  chooseIcon(event) {
    this.setData({
      'draft.icon': event.currentTarget.dataset.icon,
      'draft.iconPath': event.currentTarget.dataset.path
    });
  },

  chooseColor(event) {
    this.setData({ 'draft.color': event.currentTarget.dataset.color });
  },

  chooseLocationPhoto() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      success: async (res) => {
        const path = res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath;
        if (!path) return;
        wx.showLoading({ title: '上传中' });
        try {
          const fileId = await uploadLocationImage(path);
          this.setData({
            'draft.photoUrl': fileId,
            'draft.imageFileID': fileId,
            'draft.photoUrls': [fileId]
          });
        } catch (error) {
          wx.showToast({ title: '上传失败', icon: 'none' });
        } finally {
          wx.hideLoading();
        }
      }
    });
  },

  removeLocationPhoto() {
    this.setData({
      'draft.photoUrl': '',
      'draft.imageFileID': '',
      'draft.photoUrls': []
    });
  },

  cancelEditor() {
    this.setData({ showEditor: false });
  },

  async saveDraft() {
    try {
      const draft = this.data.draft;
      const type = this.data.tab;
      const field = type === 'location' ? 'location' : 'category';
      const counts = type === 'location' ? this.data.locationCounts : this.data.categoryCounts;
      if (draft.level !== 1 && draft.oldName && draft.oldName !== draft.name && counts[draft.oldName]) {
        this.openMerge({ action: 'rename', source: draft.oldName, target: draft.name, field });
        return;
      }
      await saveOption(type, draft, draft.oldName);
      this.setData({ showEditor: false });
      await this.loadOptions();
      wx.showToast({ title: '已保存', icon: 'success' });
    } catch (error) {
      wx.showToast({ title: '请填写名称', icon: 'none' });
    }
  },

  removeOption(event) {
    this.requestRemove(event.currentTarget.dataset.name);
  },

  requestRemove(name) {
    const field = this.data.tab === 'location' ? 'location' : 'category';
    const counts = this.data.tab === 'location' ? this.data.locationCounts : this.data.categoryCounts;
    if (counts[name]) {
      this.openMerge({ action: 'delete', source: name, target: '', field });
      return;
    }
    wx.showModal({
      title: '删除自定义项',
      content: `确定删除「${name}」吗？`,
      confirmColor: '#d9475a',
      success: async (res) => {
        if (!res.confirm) return;
        await deleteOption(this.data.tab, name);
        await this.loadOptions();
      }
    });
  },

  openMerge({ action, source, target, field }) {
    const options = field === 'location' ? this.data.locations : this.data.categories;
    const targets = options.map((item) => item.name).filter((name) => name !== source);
    if (!targets.length && action === 'delete') {
      wx.showToast({ title: '请先新增一个目标', icon: 'none' });
      return;
    }
    this.setData({
      showMerge: true,
      mergeAction: action,
      mergeSource: source,
      mergeTarget: target || targets[0] || '',
      mergeTargets: targets,
      mergeTargetIndex: 0
    });
  },

  onMergeTargetChange(event) {
    const index = Number(event.detail.value);
    this.setData({ mergeTargetIndex: index, mergeTarget: this.data.mergeTargets[index] });
  },

  cancelMerge() {
    this.setData({ showMerge: false });
  },

  async confirmMerge() {
    const type = this.data.tab;
    const field = type === 'location' ? 'location' : 'category';
    const source = this.data.mergeSource;
    const target = this.data.mergeTarget;
    if (!target) {
      wx.showToast({ title: '请先选择目标', icon: 'none' });
      return;
    }
    if (this.data.mergeAction === 'rename') {
      await saveOption(type, this.data.draft, this.data.draft.oldName);
      await updateItemsByField(field, source, target);
      this.setData({ showEditor: false, showMerge: false });
    } else {
      await updateItemsByField(field, source, target);
      await deleteOption(type, source);
      this.setData({ showMerge: false });
    }
    await this.loadOptions();
    wx.showToast({ title: '已调整库存', icon: 'success' });
  }
});
