export const checkoutReturnPath = id => typeof id === 'string' && /^cs_(?:test|live)_[A-Za-z0-9_]{1,220}$/.test(id)
  ? `/api/pay/return?session_id=${id}` : null;
