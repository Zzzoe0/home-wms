const { callCloud, shortError } = require('../../utils/cloud');

function presetAvatar(name = '') {
  if (/爸爸|老公|爸|爹/.test(name)) return '/assets/icons/avatar-dad.svg';
  if (/妈妈|老婆|妈|娘/.test(name)) return '/assets/icons/avatar-mom.svg';
  if (/奶奶|姥姥|外婆|婆婆/.test(name)) return '/assets/icons/avatar-grandma.svg';
  if (/宝贝|宝宝|孩子|小朋友/.test(name)) return '/assets/icons/avatar-baby.svg';
  return '/assets/icons/avatar-member.svg';
}

async function uploadAvatar(tempFilePath) {
  const suffix = tempFilePath.split('.').pop() || 'jpg';
  const cloudPath = `avatars/${Date.now()}-${Math.random().toString(36).slice(2)}.${suffix}`;
  const res = await wx.cloud.uploadFile({ cloudPath, filePath: tempFilePath });
  return res.fileID;
}

Page({
  data: {
    loading: true,
    family: null,
    members: [],
    requests: [],
    myRequests: [],
    families: [],
    me: null,
    isAdmin: false,
    inviteCode: '',
    displayName: '',
    familyName: '',
    required: false,
    avatarUploading: false,
    avatarPresets: [
      { label: '爸爸', path: '/assets/icons/avatar-dad.svg' },
      { label: '妈妈', path: '/assets/icons/avatar-mom.svg' },
      { label: '奶奶', path: '/assets/icons/avatar-grandma.svg' },
      { label: '宝贝', path: '/assets/icons/avatar-baby.svg' }
    ]
  },

  onLoad(options) {
    this.setData({ required: options.required === '1' });
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(4);
    this.loadFamily();
  },

  async loadFamily() {
    this.setData({ loading: true });
    try {
      const res = await callCloud('familyApi', { action: 'state' });
      this.setData({
        family: res.family,
        families: (res.families || []).map((entry) => ({
          ...entry,
          name: entry.family ? entry.family.name : '家庭',
          inviteCode: entry.family ? entry.family.inviteCode : ''
        })),
        members: (res.members || []).map((member) => ({
          ...member,
          shortOpenId: String(member.openId || '').slice(-6),
          avatarPreset: presetAvatar(member.displayName || member.nickname || '')
        })),
        requests: res.requests || [],
        myRequests: res.myRequests || [],
        me: res.me ? {
          ...res.me,
          avatarPreset: presetAvatar(res.me.displayName || res.me.nickname || '')
        } : null,
        isAdmin: Boolean(res.isAdmin || (res.me && (res.me.role === 'admin' || res.me.role === 'owner'))),
        loading: false
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: shortError(error), icon: 'none' });
    }
  },

  onInviteInput(event) {
    this.setData({ inviteCode: event.detail.value });
  },

  onNameInput(event) {
    this.setData({ displayName: event.detail.value });
  },

  onFamilyNameInput(event) {
    this.setData({ familyName: event.detail.value });
  },

  chooseMyAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        this.setData({ avatarUploading: true });
        try {
          const avatarUrl = await uploadAvatar(file.tempFilePath);
          const result = await callCloud('familyApi', {
            action: 'updateProfile',
            data: {
              avatarUrl,
              displayName: this.data.me ? this.data.me.displayName : this.data.displayName
            }
          });
          if (result.error) {
            wx.showToast({ title: result.error, icon: 'none' });
            return;
          }
          wx.showToast({ title: '头像已更新', icon: 'success' });
          this.loadFamily();
        } catch (error) {
          wx.showToast({ title: shortError(error), icon: 'none' });
        } finally {
          this.setData({ avatarUploading: false });
        }
      }
    });
  },

  async choosePresetAvatar(event) {
    const path = event.currentTarget.dataset.path;
    try {
      const result = await callCloud('familyApi', {
        action: 'updateProfile',
        data: {
          avatarUrl: path,
          displayName: this.data.me ? this.data.me.displayName : this.data.displayName
        }
      });
      if (result.error) {
        wx.showToast({ title: result.error, icon: 'none' });
        return;
      }
      wx.showToast({ title: '头像已更新', icon: 'success' });
      this.loadFamily();
    } catch (error) {
      wx.showToast({ title: shortError(error), icon: 'none' });
    }
  },

  async createFamily() {
    try {
      const res = await callCloud('familyApi', {
        action: 'create',
        name: this.data.familyName || '我的家庭',
        displayName: this.data.displayName || '我'
      });
      if (res.error) {
        wx.showToast({ title: res.error, icon: 'none' });
        return;
      }
      wx.showToast({ title: '已创建家庭', icon: 'success' });
      this.setData({ familyName: '' });
      this.loadFamily();
    } catch (error) {
      wx.showToast({ title: shortError(error), icon: 'none' });
    }
  },

  copyInviteCode() {
    if (!this.data.family || !this.data.family.inviteCode) return;
    wx.setClipboardData({ data: this.data.family.inviteCode });
  },

  async joinFamily() {
    if (!this.data.inviteCode.trim()) {
      wx.showToast({ title: '请输入邀请码', icon: 'none' });
      return;
    }
    try {
      const res = await callCloud('familyApi', {
        action: 'applyJoin',
        inviteCode: this.data.inviteCode,
        displayName: this.data.displayName
      });
      if (res.error) {
        wx.showToast({ title: res.error, icon: 'none' });
        return;
      }
      wx.showToast({ title: res.applied ? '已提交申请' : '已加入家庭', icon: 'success' });
      this.setData({ inviteCode: '' });
      this.loadFamily();
    } catch (error) {
      wx.showToast({ title: shortError(error), icon: 'none' });
    }
  },

  async switchFamily(event) {
    const familyId = event.currentTarget.dataset.familyId;
    try {
      const res = await callCloud('familyApi', { action: 'switch', familyId });
      if (res.error) {
        wx.showToast({ title: res.error, icon: 'none' });
        return;
      }
      wx.showToast({ title: '已切换家庭', icon: 'success' });
      this.loadFamily();
    } catch (error) {
      wx.showToast({ title: shortError(error), icon: 'none' });
    }
  },

  goHome() {
    if (!this.data.family) {
      wx.showToast({ title: '请先创建或加入家庭', icon: 'none' });
      return;
    }
    wx.switchTab({ url: '/pages/home/home' });
  },

  removeMember(event) {
    const memberOpenId = event.currentTarget.dataset.openid;
    wx.showModal({
      title: '移除成员',
      content: '移除后该成员将不能继续编辑这个家庭库存。',
      confirmColor: '#d9475a',
      success: async (res) => {
        if (!res.confirm) return;
        const result = await callCloud('familyApi', { action: 'removeMember', memberOpenId });
        if (result.error) {
          wx.showToast({ title: result.error, icon: 'none' });
          return;
        }
        this.loadFamily();
      }
    });
  },

  reviewRequest(event) {
    const requestId = event.currentTarget.dataset.id;
    const action = event.currentTarget.dataset.action;
    wx.showModal({
      title: action === 'approveJoin' ? '通过申请' : '拒绝申请',
      content: action === 'approveJoin' ? '通过后该成员可以查看和编辑家庭库存。' : '确定拒绝这条加入申请吗？',
      confirmColor: action === 'approveJoin' ? '#5d8a60' : '#d9475a',
      success: async (res) => {
        if (!res.confirm) return;
        const result = await callCloud('familyApi', { action, requestId });
        if (result.error) {
          wx.showToast({ title: result.error, icon: 'none' });
          return;
        }
        wx.showToast({ title: '已处理', icon: 'success' });
        this.loadFamily();
      }
    });
  }
});
