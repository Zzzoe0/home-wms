const path = require('path');

let automator;
let miniProgram;

const cliPath = process.env.WECHAT_DEVTOOLS_CLI;
const projectPath = process.env.MINIPROGRAM_PROJECT_PATH || path.resolve(__dirname, '../..');
const shouldRun = Boolean(cliPath) && process.env.E2E_DRY_RUN !== '1';

global.e2eEnabled = shouldRun;

async function seedMockStore(store) {
  if (!miniProgram) return;
  await miniProgram.evaluate((data) => {
    const app = getApp();
    if (app && app.globalData) app.globalData.useCloud = false;
    if (wx.cloud) {
      wx.cloud.callFunction = ({ name }) => {
        if (name === 'familyApi') return Promise.resolve({ result: data.familyState });
        return Promise.resolve({ result: { data: [] } });
      };
    }
    wx.clearStorageSync();
    wx.setStorageSync('home_wms_inventory_items', data.items || []);
    wx.setStorageSync('home_wms_inventory_transactions', data.transactions || []);
    wx.setStorageSync('home_wms_category_tree', data.categoryTree || []);
    wx.setStorageSync('home_wms_location_tree', data.locationTree || []);
  }, store);
}

async function currentPage() {
  const page = await miniProgram.currentPage();
  await page.waitFor(300);
  return page;
}

async function relaunch(route) {
  await miniProgram.reLaunch(route);
  return currentPage();
}

async function tap(page, selector) {
  const node = await page.$(selector);
  expect(node).toBeTruthy();
  await node.tap();
  await page.waitFor(300);
  return node;
}

async function input(page, selector, value) {
  const node = await page.$(selector);
  expect(node).toBeTruthy();
  await node.input(String(value));
  await page.waitFor(100);
  return node;
}

beforeAll(async () => {
  if (!shouldRun) return;
  automator = require('miniprogram-automator');
  miniProgram = await automator.launch({
    cliPath,
    projectPath
  });
  global.miniProgram = miniProgram;
  global.e2e = { seedMockStore, currentPage, relaunch, tap, input };
});

afterAll(async () => {
  if (miniProgram) await miniProgram.close();
});
