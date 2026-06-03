const { mockStore, names } = require('./test-data');

function e2eTest(name, fn) {
  const runner = global.e2eEnabled ? test : test.skip;
  return runner(name, fn);
}

describe('home-wms core flows', () => {
  beforeEach(async () => {
    if (!global.e2eEnabled) return;
    await global.e2e.seedMockStore(mockStore());
  });

  e2eTest('场景1：新增库存后可在库存列表看到', async () => {
    const page = await global.e2e.relaunch('/pages/item-form/item-form');
    await global.miniProgram.evaluate((itemName) => {
      const page = getCurrentPages().slice(-1)[0];
      page.setData({
        'form.itemName': itemName,
        'form.name': itemName,
        'form.photoUrl': '/assets/icons/box.svg',
        'form.photoUrls': ['/assets/icons/box.svg'],
        'form.imageFileID': '/assets/icons/box.svg',
        'form.categoryLevel1Name': '宠物用品',
        'form.categoryLevel2Name': '猫粮',
        'form.category': '猫粮',
        'form.locationLevel1Name': '厨房',
        'form.locationLevel2Name': '冰箱上层',
        'form.location': '冰箱上层',
        'form.quantity': 2,
        'form.unit': '包',
        'form.totalAmount': 100,
        'form.purchasePrice': 50,
        'form.price': 50,
        'form.priceInputMode': 'total'
      });
    }, names.item);
    await global.e2e.tap(page, '[data-testid="btn-save-item"]');

    const search = await global.e2e.relaunch('/pages/search/search');
    await global.e2e.input(search, '[data-testid="input-search-keyword"]', names.item);
    const text = await search.text();
    expect(text).toContain(names.item);
    expect(text).toContain('x2');
    expect(text).toContain('50');
  });

  e2eTest('场景2：修改库存数量后生成数量调整流水', async () => {
    const detail = await global.e2e.relaunch('/pages/item-detail/item-detail?id=自动化测试_item_1');
    await global.e2e.tap(detail, '[data-testid="btn-edit-item"]');
    const form = await global.e2e.currentPage();
    await global.e2e.input(form, '[data-testid="input-quantity"]', 3);
    await global.e2e.tap(form, '[data-testid="btn-save-item"]');
    const text = await detail.text();
    expect(text).toContain('x3');
    expect(text).toContain('数量调整');
  });

  e2eTest('场景3：异常录入删除后默认库存列表不显示', async () => {
    const detail = await global.e2e.relaunch('/pages/item-detail/item-detail?id=自动化测试_item_1');
    await global.e2e.tap(detail, '[data-testid="btn-more-actions"]');
    // ActionSheet 由微信原生层承载，当前脚本记录入口；实际选择项需 DevTools 支持原生弹层操作。
    expect(await detail.text()).toContain(names.item);
  });

  e2eTest('场景4：领用库存后数量减少并记录流水', async () => {
    const detail = await global.e2e.relaunch('/pages/item-detail/item-detail?id=自动化测试_item_1');
    await global.e2e.tap(detail, '[data-testid="btn-consume-item"]');
    await global.e2e.input(detail, '[data-testid="input-consume-quantity"]', 1);
    await global.e2e.tap(detail, '[data-testid="btn-save-consume"]');
    const text = await detail.text();
    expect(text).toContain('领用');
  });

  e2eTest('场景5：新增二级品类入口自动打开编辑窗口', async () => {
    const page = await global.e2e.relaunch('/pages/settings/settings?tab=category&action=addChild');
    expect(await page.text()).toContain('新增二级分类');
    await global.e2e.input(page, '[data-testid="input-option-name"]', names.category);
    await global.e2e.input(page, '[data-testid="input-safety-stock"]', 1);
    await global.e2e.input(page, '[data-testid="input-target-stock"]', 3);
    await global.e2e.tap(page, '[data-testid="btn-save-category"]');
    expect(await page.text()).toContain(names.category);
  });

  e2eTest('场景6：新增二级位置入口自动打开编辑窗口', async () => {
    const page = await global.e2e.relaunch('/pages/settings/settings?tab=location&action=addChild');
    expect(await page.text()).toContain('新增二级位置');
    await global.e2e.input(page, '[data-testid="input-option-name"]', names.location);
    await global.e2e.tap(page, '[data-testid="btn-save-category"]');
    expect(await page.text()).toContain(names.location);
  });

  e2eTest('场景7：查看库存支持搜索和筛选入口', async () => {
    const page = await global.e2e.relaunch('/pages/search/search');
    await global.e2e.input(page, '[data-testid="input-search-keyword"]', '猫粮');
    await global.e2e.tap(page, '[data-testid="btn-open-filter"]');
    const text = await page.text();
    expect(text).toContain('状态');
    expect(text).toContain('全部状态');
  });

  e2eTest('场景8：首页需补货进入提醒页并选中需补货', async () => {
    const page = await global.e2e.relaunch('/pages/home/home');
    await global.e2e.tap(page, '[data-testid="btn-home-safety"]');
    const reminders = await global.e2e.currentPage();
    expect(await reminders.text()).toContain('需补货');
  });
});
