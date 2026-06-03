function pad(num) {
  return String(num).padStart(2, '0');
}

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function daysBetween(dateString, baseDate) {
  if (!dateString) return null;
  const base = baseDate ? new Date(baseDate) : new Date();
  const target = new Date(`${dateString}T00:00:00`);
  const normalizedBase = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - normalizedBase.getTime()) / 86400000);
}

function moneyText(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `¥${num.toFixed(2)}`;
}

module.exports = {
  todayString,
  daysBetween,
  moneyText
};
