function shouldUseCloud() {
  const app = typeof getApp === 'function' ? getApp() : null;
  return Boolean(app && app.globalData && app.globalData.useCloud && wx.cloud);
}

async function callCloud(name, data) {
  try {
    const res = await wx.cloud.callFunction({ name, data });
    if (res.result && res.result.error) {
      throw new Error(res.result.error);
    }
    return res.result || {};
  } catch (error) {
    const message = error && (error.errMsg || error.message) ? (error.errMsg || error.message) : '云函数调用失败';
    console.error(`[cloud] ${name} failed`, data, error);
    throw new Error(message);
  }
}

function shortError(error) {
  const message = error && error.message ? error.message : String(error || '');
  if (message.includes('function not found') || message.includes('-404011')) return '云函数未部署';
  if (message.includes('collection not exists') || message.includes('DATABASE_COLLECTION_NOT_EXIST')) return '数据库集合未创建';
  if (message.includes('env') || message.includes('Environment')) return '云环境未配置';
  if (message.includes('permission') || message.includes('PERMISSION')) return '数据库权限不足';
  return message.slice(0, 40) || '云端请求失败';
}

module.exports = {
  shouldUseCloud,
  callCloud,
  shortError
};
