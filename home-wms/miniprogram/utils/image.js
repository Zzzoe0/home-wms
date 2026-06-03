async function resolveCloudImageUrl(fileId) {
  const raw = Array.isArray(fileId) ? fileId.find(Boolean) : fileId;
  if (!raw) return '';
  if (/^(https?:|wxfile:|data:|\/)/.test(raw)) return raw;
  if (!String(raw).startsWith('cloud://') || !wx.cloud) return raw;
  try {
    const res = await wx.cloud.getTempFileURL({ fileList: [raw] });
    const file = res.fileList && res.fileList[0];
    return (file && file.tempFileURL) || raw;
  } catch (error) {
    console.warn('[image] resolve cloud image failed', error);
    return raw;
  }
}

module.exports = {
  resolveCloudImageUrl
};
