import { Ionicons } from '@expo/vector-icons';

export type IoniconName = keyof typeof Ionicons.glyphMap;

const ICON_KEYWORDS: [string, IoniconName][] = [
  ['restaurant', 'restaurant-outline'],
  ['dining', 'restaurant-outline'],
  ['coffee', 'cafe-outline'],
  ['cafe', 'cafe-outline'],
  ['food', 'restaurant-outline'],
  ['grocer', 'cart-outline'],
  ['supermarket', 'cart-outline'],
  ['transport', 'car-outline'],
  ['fuel', 'car-outline'],
  ['gas', 'car-outline'],
  ['car', 'car-outline'],
  ['travel', 'airplane-outline'],
  ['flight', 'airplane-outline'],
  ['shopping', 'bag-handle-outline'],
  ['retail', 'bag-handle-outline'],
  ['bill', 'receipt-outline'],
  ['utilit', 'receipt-outline'],
  ['rent', 'home-outline'],
  ['housing', 'home-outline'],
  ['health', 'medkit-outline'],
  ['medical', 'medkit-outline'],
  ['pharmacy', 'medkit-outline'],
  ['entertain', 'film-outline'],
  ['movie', 'film-outline'],
  ['stream', 'film-outline'],
  ['subscription', 'repeat-outline'],
  ['education', 'school-outline'],
  ['school', 'school-outline'],
  ['personal', 'person-outline'],
  ['fitness', 'barbell-outline'],
  ['gym', 'barbell-outline'],
  ['other', 'pricetag-outline'],
  ['uncategorized', 'pricetag-outline'],
  ['misc', 'pricetag-outline'],
];

const EXPLICIT_ICON_MAP: Record<string, IoniconName> = {
  restaurant: 'restaurant-outline',
  food: 'restaurant-outline',
  groceries: 'cart-outline',
  grocery: 'cart-outline',
  directions_car: 'car-outline',
  car: 'car-outline',
  transport: 'car-outline',
  shopping_bag: 'bag-handle-outline',
  shopping: 'bag-handle-outline',
  receipt: 'receipt-outline',
  bills: 'receipt-outline',
  utilities: 'receipt-outline',
  medical_services: 'medkit-outline',
  healthcare: 'medkit-outline',
  health: 'medkit-outline',
  movie: 'film-outline',
  entertainment: 'film-outline',
  flight: 'airplane-outline',
  travel: 'airplane-outline',
  category: 'pricetag-outline',
  other: 'pricetag-outline',
  home: 'home-outline',
  school: 'school-outline',
  fitness: 'barbell-outline',
  cafe: 'cafe-outline',
};

export function getCategoryIcon(
  name: string | null | undefined,
  explicitIcon?: string | null
): IoniconName {
  if (explicitIcon) {
    const normalized = explicitIcon.trim().toLowerCase().replace(/[\s-]+/g, '_');

    if (EXPLICIT_ICON_MAP[normalized]) {
      return EXPLICIT_ICON_MAP[normalized];
    }

    const firstWord = normalized.split('_')[0];

    if (firstWord && EXPLICIT_ICON_MAP[firstWord]) {
      return EXPLICIT_ICON_MAP[firstWord];
    }
  }

  const lower = (name ?? '').trim().toLowerCase();

  for (const [keyword, icon] of ICON_KEYWORDS) {
    if (lower.includes(keyword)) {
      return icon;
    }
  }

  return 'pricetag-outline';
}

export function getMerchantIcon(merchantName: string | null | undefined): IoniconName {
  const lower = (merchantName ?? '').toLowerCase();

  if (lower.includes('coffee') || lower.includes('cafe') || lower.includes('starbucks')) {
    return 'cafe-outline';
  }

  if (lower.includes('shell') || lower.includes('gas') || lower.includes('fuel') || lower.includes('petrol')) {
    return 'car-outline';
  }

  if (lower.includes('target') || lower.includes('walmart') || lower.includes('market') || lower.includes('store')) {
    return 'bag-handle-outline';
  }

  if (lower.includes('joe') || lower.includes('grocery') || lower.includes('grocer') || lower.includes('food')) {
    return 'cart-outline';
  }

  if (lower.includes('netflix') || lower.includes('spotify') || lower.includes('movie') || lower.includes('cinema')) {
    return 'film-outline';
  }

  return 'storefront-outline';
}
