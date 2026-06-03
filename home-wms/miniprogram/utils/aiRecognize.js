function buildEmptyItemSuggestion() {
  return {
    itemName: '',
    categoryLevel1Name: '',
    categoryLevel2Name: '',
    suggestedUnit: '',
    canResellSuggestion: false,
    remarkSuggestion: ''
  };
}

function buildEmptyOrderSuggestion() {
  return {
    itemName: '',
    totalAmount: '',
    quantity: '',
    purchasePlatform: '',
    purchaseDate: '',
    estimatedUnitPrice: ''
  };
}

function mockDelay(data) {
  return new Promise((resolve) => {
    setTimeout(() => resolve(data), 280);
  });
}

async function recognizeItemFromImage(imageFileID) {
  if (!imageFileID) return mockDelay(buildEmptyItemSuggestion());
  return mockDelay({
    itemName: '待确认物品',
    categoryLevel1Name: '其他',
    categoryLevel2Name: '其他',
    suggestedUnit: '件',
    canResellSuggestion: false,
    remarkSuggestion: 'Mock 识别结果，可按需修改'
  });
}

async function recognizeOrderFromImage(imageFileID) {
  if (!imageFileID) return mockDelay(buildEmptyOrderSuggestion());
  return mockDelay({
    itemName: '待确认订单商品',
    totalAmount: 99,
    quantity: 1,
    purchasePlatform: '待确认平台',
    purchaseDate: new Date().toISOString().slice(0, 10),
    estimatedUnitPrice: 99
  });
}

module.exports = {
  recognizeItemFromImage,
  recognizeOrderFromImage
};
