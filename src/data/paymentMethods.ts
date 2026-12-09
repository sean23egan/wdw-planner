export const PAYMENT_METHODS = [
  '💳 Credit card',
  '🏰 Disney Visa',
  '🏦 Debit card',
  '💵 Cash',
  '🎁 Gift card',
  '⭐ Rewards / points',
  '📱 Venmo / PayPal',
  'Other',
];

export const isGiftCard = (method?: string) => !!method && method.toLowerCase().includes('gift card');
