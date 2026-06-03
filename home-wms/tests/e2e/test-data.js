const today = '2026-06-03';

const names = {
  item: '自动化测试_猫粮',
  category: '自动化测试_分类',
  location: '自动化测试_位置'
};

const categoryTree = [
  {
    _id: 'cat_parent_pet',
    name: '宠物用品',
    iconPath: '/assets/icons/paw.svg',
    color: '#d8ead7',
    children: [
      {
        _id: 'cat_child_food',
        parentId: 'cat_parent_pet',
        parentName: '宠物用品',
        name: '猫粮',
        safetyStock: 1,
        safetyStockQty: 1,
        targetStock: 3,
        targetStockQty: 3,
        defaultUnit: '包',
        iconPath: '/assets/icons/paw.svg',
        color: '#d8ead7'
      }
    ]
  }
];

const locationTree = [
  {
    _id: 'loc_parent_kitchen',
    name: '厨房',
    iconPath: '/assets/icons/home.svg',
    color: '#f2dec9',
    children: [
      {
        _id: 'loc_child_fridge_top',
        parentId: 'loc_parent_kitchen',
        parentName: '厨房',
        room: '厨房',
        name: '冰箱上层',
        iconPath: '/assets/icons/fridge.svg',
        color: '#dcecf2'
      }
    ]
  }
];

function mockStore() {
  return {
    items: [
      {
        _id: '自动化测试_item_1',
        itemId: '自动化测试_item_1',
        itemName: names.item,
        name: names.item,
        photoUrl: '/assets/icons/box.svg',
        photoUrls: ['/assets/icons/box.svg'],
        imageFileID: '/assets/icons/box.svg',
        categoryLevel1Name: '宠物用品',
        categoryLevel2Name: '猫粮',
        category: '猫粮',
        locationLevel1Name: '厨房',
        locationLevel2Name: '冰箱上层',
        location: '冰箱上层',
        purchaseDate: today,
        quantity: 2,
        unit: '包',
        purchasePrice: 50,
        price: 50,
        totalAmount: 100,
        priceInputMode: 'total',
        itemStatus: 'unopened',
        usageStatus: 'unopened',
        createdAt: `${today} 10:00:00`,
        updatedAt: `${today} 10:00:00`
      }
    ],
    transactions: [],
    categoryTree,
    locationTree,
    familyState: {
      family: { name: '自动化测试_家庭' },
      families: [],
      needsFamily: false
    },
    today
  };
}

module.exports = {
  names,
  categoryTree,
  locationTree,
  mockStore
};
