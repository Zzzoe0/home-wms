const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const CORE_COLLECTIONS = ['families', 'family_users', 'family_members', 'user_profiles', 'family_join_requests'];

function isMissingCollection(error) {
  const message = String((error && (error.message || error.errMsg)) || '');
  return message.includes('-502005') || message.includes('collection not exists') || message.includes('Db or Table not exist');
}

async function ensureCollection(name) {
  if (!db.createCollection) return;
  try {
    await db.createCollection(name);
  } catch (error) {
    const message = String((error && (error.message || error.errMsg)) || '');
    if (message.includes('already exists') || message.includes('collection already exists') || message.includes('-502004')) return;
    if (message.includes('ResourceExist') || message.includes('Table exist')) return;
    if (message.includes('ResourceAlreadyExists')) return;
  }
}

async function ensureCoreCollections() {
  await Promise.all(CORE_COLLECTIONS.map((name) => ensureCollection(name)));
}

function familyCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

async function getProfile(openId) {
  const res = await db.collection('user_profiles').where({ openId }).limit(1).get();
  return res.data[0] || null;
}

async function setProfile(openId, data) {
  const existing = await getProfile(openId);
  if (existing) {
    await db.collection('user_profiles').doc(existing._id).update({
      data: { ...data, updatedAt: db.serverDate() }
    });
    return existing._id;
  }
  const res = await db.collection('user_profiles').add({
    data: { openId, ...data, createdAt: db.serverDate(), updatedAt: db.serverDate() }
  });
  return res._id;
}

async function approvedMemberships(openId) {
  const res = await db.collection('family_members')
    .where({ openId })
    .limit(100)
    .get();
  return (res.data || []).filter((item) => item.status !== 'pending' && item.status !== 'removed' && item.status !== 'rejected');
}

async function getFamily(familyId) {
  const res = await db.collection('families').doc(familyId).get();
  return normalizeFamily(res.data);
}

function normalizeFamily(family) {
  if (!family) return null;
  return {
    ...family,
    name: family.familyName || family.name,
    familyName: family.familyName || family.name,
    inviteCode: family.familyCode || family.inviteCode,
    familyCode: family.familyCode || family.inviteCode,
    ownerOpenId: family.ownerOpenId || family.ownerUserId
  };
}

async function getMembers(familyId) {
  const res = await db.collection('family_members')
    .where({ familyId })
    .limit(100)
    .get();
  return (res.data || [])
    .filter((item) => item.status !== 'pending' && item.status !== 'removed' && item.status !== 'rejected')
    .map((item) => ({
    ...item,
    role: item.role === 'admin' || item.role === 'owner' ? 'admin' : 'member',
    displayName: item.displayName || item.nickname || '家庭成员',
    shortOpenId: String(item.openId || '').slice(-6)
  }));
}

async function getRequests(familyId) {
  try {
    const res = await db.collection('family_join_requests')
      .where({ familyId, status: 'pending' })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return res.data || [];
  } catch (error) {
    if (!isMissingCollection(error)) throw error;
    await ensureCollection('family_join_requests');
    return [];
  }
}

async function getMyRequests(openId) {
  try {
    const res = await db.collection('family_join_requests')
      .where({ openId, status: 'pending' })
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get();
    return res.data || [];
  } catch (error) {
    if (!isMissingCollection(error)) throw error;
    await ensureCollection('family_join_requests');
    return [];
  }
}

async function currentState(openId) {
  const memberships = await approvedMemberships(openId);
  const profile = await getProfile(openId);
  const myRequests = await getMyRequests(openId);

  if (!memberships.length) {
    return {
      needsFamily: true,
      openId,
      family: null,
      families: [],
      members: [],
      requests: [],
      myRequests,
      me: null,
      isAdmin: false
    };
  }

  const validIds = memberships.map((item) => item.familyId);
  const activeFamilyId = profile && validIds.includes(profile.activeFamilyId)
    ? profile.activeFamilyId
    : validIds[0];
  await setProfile(openId, { activeFamilyId });

  const family = await getFamily(activeFamilyId);
  const members = await getMembers(activeFamilyId);
  const me = members.find((item) => item.openId === openId);
  const families = [];
  for (const membership of memberships) {
    families.push({
      familyId: membership.familyId,
      family: await getFamily(membership.familyId),
      role: membership.role === 'owner' ? 'admin' : membership.role,
      displayName: membership.displayName || membership.nickname || '我',
      active: membership.familyId === activeFamilyId
    });
  }

  return {
    needsFamily: false,
    openId,
    family,
    families,
    members,
    requests: me && me.role === 'admin' ? await getRequests(activeFamilyId) : [],
    myRequests,
    me,
    isAdmin: Boolean(me && me.role === 'admin')
  };
}

async function createFamily(openId, name, displayName) {
  const profileId = await setProfile(openId, {
    nickname: displayName || '我',
    avatarUrl: ''
  });
  const code = familyCode();
  const res = await db.collection('families').add({
    data: {
      familyId: '',
      familyName: name || '我的家庭',
      name: name || '我的家庭',
      familyCode: code,
      inviteCode: code,
      ownerUserId: openId,
      ownerOpenId: openId,
      enabled: true,
      status: 'active',
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  });
  await db.collection('families').doc(res._id).update({ data: { familyId: res._id } });
  const memberData = {
      familyId: res._id,
      userId: profileId,
      openid: openId,
      openId,
      nickname: displayName || '我',
      displayName: displayName || '我',
      avatarUrl: '',
      role: 'admin',
      status: 'approved',
      createdAt: db.serverDate(),
      approvedAt: db.serverDate()
  };
  await db.collection('family_members').add({ data: memberData });
  await db.collection('family_users').add({ data: memberData });
  await setProfile(openId, { activeFamilyId: res._id });
  return currentState(openId);
}

async function applyJoin(openId, code, displayName) {
  const normalizedCode = String(code || '').trim().toUpperCase();
  let familyRes = await db.collection('families')
    .where({ familyCode: normalizedCode, enabled: _.neq(false) })
    .limit(1)
    .get();
  if (!familyRes.data[0]) {
    familyRes = await db.collection('families')
      .where({ inviteCode: normalizedCode })
      .limit(1)
      .get();
  }
  const family = familyRes.data[0];
  if (!family) return { error: '家庭码不存在' };

  const memberRes = await db.collection('family_members').where({
    familyId: family._id,
    openId
  }).limit(1).get();
  if (memberRes.data[0] && memberRes.data[0].status !== 'pending' && memberRes.data[0].status !== 'removed' && memberRes.data[0].status !== 'rejected') {
    await setProfile(openId, { activeFamilyId: family._id });
    return currentState(openId);
  }

  await ensureCollection('family_join_requests');
  const existing = await db.collection('family_join_requests').where({
    familyId: family._id,
    openId,
    status: 'pending'
  }).limit(1).get();
  if (!existing.data[0]) {
    await db.collection('family_join_requests').add({
      data: {
        familyId: family._id,
        familyCode: normalizedCode,
        openId,
        nickname: displayName || '家庭成员',
        displayName: displayName || '家庭成员',
        avatarUrl: '',
        status: 'pending',
        createdAt: db.serverDate(),
        remark: ''
      }
    });
  }
  await setProfile(openId, { nickname: displayName || '家庭成员' });
  return { applied: true, familyName: family.familyName || family.name };
}

async function assertAdmin(openId, familyId) {
  const res = await db.collection('family_members')
    .where({ familyId, openId, role: _.in(['admin', 'owner']) })
    .limit(1)
    .get();
  const membership = (res.data || []).find((item) => item.status !== 'pending' && item.status !== 'removed' && item.status !== 'rejected');
  if (!membership) throw new Error('只有管理员可以操作');
  return membership;
}

async function approve(openId, requestId) {
  const req = await db.collection('family_join_requests').doc(requestId).get().then((res) => res.data);
  if (!req || req.status !== 'pending') return { error: '申请不存在或已处理' };
  await assertAdmin(openId, req.familyId);
  const profileId = await setProfile(req.openId, {
    nickname: req.nickname || req.displayName || '家庭成员',
    activeFamilyId: req.familyId
  });
  const memberRes = await db.collection('family_members').where({ familyId: req.familyId, openId: req.openId }).limit(1).get();
  const data = {
    userId: profileId,
    openid: req.openId,
    openId: req.openId,
    nickname: req.nickname || req.displayName || '家庭成员',
    displayName: req.nickname || req.displayName || '家庭成员',
    avatarUrl: req.avatarUrl || '',
    role: 'member',
    status: 'approved',
    approvedAt: db.serverDate()
  };
  if (memberRes.data[0]) await db.collection('family_members').doc(memberRes.data[0]._id).update({ data });
  else await db.collection('family_members').add({ data: { ...data, familyId: req.familyId, createdAt: db.serverDate() } });
  const familyUserRes = await db.collection('family_users').where({ familyId: req.familyId, openId: req.openId }).limit(1).get();
  if (familyUserRes.data[0]) await db.collection('family_users').doc(familyUserRes.data[0]._id).update({ data });
  else await db.collection('family_users').add({ data: { ...data, familyId: req.familyId, createdAt: db.serverDate() } });
  await db.collection('family_join_requests').doc(requestId).update({
    data: { status: 'approved', reviewedBy: openId, reviewedAt: db.serverDate() }
  });
  return currentState(openId);
}

async function reject(openId, requestId) {
  const req = await db.collection('family_join_requests').doc(requestId).get().then((res) => res.data);
  if (!req || req.status !== 'pending') return { error: '申请不存在或已处理' };
  await assertAdmin(openId, req.familyId);
  await db.collection('family_join_requests').doc(requestId).update({
    data: { status: 'rejected', reviewedBy: openId, reviewedAt: db.serverDate() }
  });
  return currentState(openId);
}

async function switchFamily(openId, familyId) {
  const res = await db.collection('family_members')
    .where({ familyId, openId })
    .limit(1)
    .get();
  const membership = (res.data || []).find((item) => item.status !== 'pending' && item.status !== 'removed' && item.status !== 'rejected');
  if (!membership) return { error: '你还不是这个家庭的成员' };
  await setProfile(openId, { activeFamilyId: familyId });
  return currentState(openId);
}

async function removeMember(openId, memberOpenId) {
  const state = await currentState(openId);
  if (!state.family) return { error: '请先创建或加入家庭' };
  await assertAdmin(openId, state.family._id);
  if (memberOpenId === openId) return { error: '不能移除自己' };
  await db.collection('family_members').where({
    familyId: state.family._id,
    openId: memberOpenId
  }).update({
    data: { status: 'removed', removedAt: db.serverDate(), updatedAt: db.serverDate() }
  });
  await db.collection('family_users').where({
    familyId: state.family._id,
    openId: memberOpenId
  }).update({
    data: { status: 'removed', removedAt: db.serverDate(), updatedAt: db.serverDate() }
  });
  return currentState(openId);
}

async function updateProfile(openId, data = {}) {
  const profileData = {
    nickname: data.displayName || data.nickname || '',
    avatarUrl: data.avatarUrl || ''
  };
  Object.keys(profileData).forEach((key) => {
    if (!profileData[key]) delete profileData[key];
  });
  await setProfile(openId, profileData);
  const state = await currentState(openId);
  if (state.family) {
    const updateData = {
      updatedAt: db.serverDate()
    };
    if (data.displayName || data.nickname) {
      updateData.displayName = data.displayName || data.nickname;
      updateData.nickname = data.displayName || data.nickname;
    }
    if (data.avatarUrl) updateData.avatarUrl = data.avatarUrl;
    await db.collection('family_members').where({
      familyId: state.family._id,
      openId
    }).update({ data: updateData });
  }
  return currentState(openId);
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const action = event.action || 'state';

  try {
    await ensureCoreCollections();
    if (action === 'state') return currentState(OPENID);
    if (action === 'create') return createFamily(OPENID, event.name || event.familyName || '我的家庭', event.displayName || event.nickname || '我');
    if (action === 'join' || action === 'applyJoin') return applyJoin(OPENID, event.inviteCode || event.familyCode, event.displayName || event.nickname);
    if (action === 'approveJoin') return approve(OPENID, event.requestId);
    if (action === 'rejectJoin') return reject(OPENID, event.requestId);
    if (action === 'switch') return switchFamily(OPENID, event.familyId);
    if (action === 'removeMember') return removeMember(OPENID, event.memberOpenId);
    if (action === 'updateProfile') return updateProfile(OPENID, event.data || {});
    return { error: '未知家庭操作' };
  } catch (error) {
    return { error: error.message || '家庭操作失败' };
  }
};
