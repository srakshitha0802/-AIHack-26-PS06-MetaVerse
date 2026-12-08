import { GroceryCategory, Product, ProductIllustrationKey } from '../types';

export const STUDIO_PHOTOS = {
  heroGroceries: '/src/assets/images/hero_groceries_1796708353209.jpg',
  avocados: '/src/assets/images/prod_avocados_1796708352786.jpg',
  strawberries: '/src/assets/images/prod_strawberries_1796708354722.jpg',
  freshVegetables: '/src/assets/images/cat_fresh_vegetables_1796752732745.jpg',
  greekYogurt: '/src/assets/images/prod_greek_yogurt_1796708352064.jpg',
  oatMilk: '/src/assets/images/prod_oat_milk_1796708354655.jpg',
  dairyEggs: '/src/assets/images/cat_dairy_eggs_1796752735486.jpg',
  granola: '/src/assets/images/prod_granola_1796708353000.jpg',
  pantryStaples: '/src/assets/images/cat_pantry_staples_1796752735685.jpg',
  artisanBakery: '/src/assets/images/cat_artisan_bakery_1796752736283.jpg',
  beveragesCoffee: '/src/assets/images/cat_beverages_coffee_1796752735018.jpg',
  householdCare: '/src/assets/images/cat_household_care_1796752736640.jpg',
} as const;

export const ALL_LOCAL_IMAGE_PATHS: string[] = Object.values(STUDIO_PHOTOS);

export const CATEGORY_PHOTOS: Record<GroceryCategory, string> = {
  'Fruits & Vegetables': STUDIO_PHOTOS.freshVegetables,
  'Dairy & Eggs': STUDIO_PHOTOS.dairyEggs,
  'Staples & Pantry': STUDIO_PHOTOS.pantryStaples,
  Bakery: STUDIO_PHOTOS.artisanBakery,
  Snacks: STUDIO_PHOTOS.granola,
  'Instant & Breakfast': STUDIO_PHOTOS.granola,
  Beverages: STUDIO_PHOTOS.beveragesCoffee,
  'Meat & Frozen': STUDIO_PHOTOS.pantryStaples,
  'Personal Care': STUDIO_PHOTOS.householdCare,
  Household: STUDIO_PHOTOS.householdCare,
  'Baby & Pet Care': STUDIO_PHOTOS.householdCare,
  'Home & Stationery': STUDIO_PHOTOS.householdCare,
};

const ILLUSTRATION_KEY_PHOTOS: Record<ProductIllustrationKey, string> = {
  // Produce & Fruits
  avocados: STUDIO_PHOTOS.avocados,
  strawberries: STUDIO_PHOTOS.strawberries,
  apples: STUDIO_PHOTOS.strawberries,
  bananas: STUDIO_PHOTOS.heroGroceries,
  fruit_citrus: STUDIO_PHOTOS.strawberries,
  fruit_tropical: STUDIO_PHOTOS.avocados,
  fruit_grapes: STUDIO_PHOTOS.strawberries,
  fruit_melon: STUDIO_PHOTOS.avocados,
  tomatoes: STUDIO_PHOTOS.freshVegetables,
  spinach: STUDIO_PHOTOS.freshVegetables,
  onions: STUDIO_PHOTOS.freshVegetables,
  potatoes: STUDIO_PHOTOS.freshVegetables,
  veg_green: STUDIO_PHOTOS.freshVegetables,
  veg_root: STUDIO_PHOTOS.freshVegetables,
  veg_herb: STUDIO_PHOTOS.freshVegetables,

  // Dairy & Eggs
  yogurt: STUDIO_PHOTOS.greekYogurt,
  oat_milk: STUDIO_PHOTOS.oatMilk,
  milk_toned: STUDIO_PHOTOS.oatMilk,
  milk_full: STUDIO_PHOTOS.dairyEggs,
  dairy_drink: STUDIO_PHOTOS.oatMilk,
  eggs: STUDIO_PHOTOS.dairyEggs,
  butter: STUDIO_PHOTOS.dairyEggs,
  paneer: STUDIO_PHOTOS.greekYogurt,
  cheese: STUDIO_PHOTOS.dairyEggs,
  ghee: STUDIO_PHOTOS.dairyEggs,

  // Bakery
  sourdough: STUDIO_PHOTOS.artisanBakery,
  bread_wheat: STUDIO_PHOTOS.artisanBakery,
  bread_multi: STUDIO_PHOTOS.artisanBakery,
  bakery_treat: STUDIO_PHOTOS.artisanBakery,

  // Breakfast, Granola, Snacks & Spreads
  granola: STUDIO_PHOTOS.granola,
  cereal: STUDIO_PHOTOS.granola,
  almonds: STUDIO_PHOTOS.granola,
  biscuits: STUDIO_PHOTOS.granola,
  chips: STUDIO_PHOTOS.granola,
  namkeen: STUDIO_PHOTOS.granola,
  chocolate: STUDIO_PHOTOS.granola,
  jam: STUDIO_PHOTOS.strawberries,
  spread: STUDIO_PHOTOS.granola,
  noodles: STUDIO_PHOTOS.pantryStaples,

  // Staples & Pantry
  rice: STUDIO_PHOTOS.pantryStaples,
  atta: STUDIO_PHOTOS.pantryStaples,
  flour: STUDIO_PHOTOS.pantryStaples,
  dal: STUDIO_PHOTOS.pantryStaples,
  pulses: STUDIO_PHOTOS.pantryStaples,
  oil: STUDIO_PHOTOS.pantryStaples,
  spices: STUDIO_PHOTOS.pantryStaples,
  salt: STUDIO_PHOTOS.pantryStaples,
  sweetener: STUDIO_PHOTOS.pantryStaples,
  sauce: STUDIO_PHOTOS.pantryStaples,

  // Beverages
  cold_brew: STUDIO_PHOTOS.beveragesCoffee,
  coffee_instant: STUDIO_PHOTOS.beveragesCoffee,
  green_tea: STUDIO_PHOTOS.beveragesCoffee,
  tea_black: STUDIO_PHOTOS.beveragesCoffee,
  juice: STUDIO_PHOTOS.beveragesCoffee,
  soda: STUDIO_PHOTOS.beveragesCoffee,
  water: STUDIO_PHOTOS.beveragesCoffee,
  health_drink: STUDIO_PHOTOS.beveragesCoffee,

  // Meat & Frozen
  meat: STUDIO_PHOTOS.pantryStaples,
  seafood: STUDIO_PHOTOS.pantryStaples,
  frozen: STUDIO_PHOTOS.freshVegetables,

  // Personal Care, Household, Baby & Home
  dish_soap: STUDIO_PHOTOS.householdCare,
  laundry: STUDIO_PHOTOS.householdCare,
  detergent: STUDIO_PHOTOS.householdCare,
  cleaner: STUDIO_PHOTOS.householdCare,
  handwash: STUDIO_PHOTOS.householdCare,
  lotion: STUDIO_PHOTOS.householdCare,
  soap: STUDIO_PHOTOS.householdCare,
  shampoo: STUDIO_PHOTOS.householdCare,
  skincare: STUDIO_PHOTOS.householdCare,
  oral_care: STUDIO_PHOTOS.householdCare,
  hygiene: STUDIO_PHOTOS.householdCare,
  home_wrap: STUDIO_PHOTOS.householdCare,
  baby_care: STUDIO_PHOTOS.householdCare,
  pet_care: STUDIO_PHOTOS.householdCare,
  stationery: STUDIO_PHOTOS.householdCare,
  electrical: STUDIO_PHOTOS.householdCare,
  kitchenware: STUDIO_PHOTOS.householdCare,
};

export function resolveProductPhoto(
  product: Pick<Product, 'imageUrl' | 'illustrationKey' | 'category'>
): string {
  if (product.imageUrl && product.imageUrl.trim().length > 0) {
    return product.imageUrl;
  }
  if (product.illustrationKey && ILLUSTRATION_KEY_PHOTOS[product.illustrationKey]) {
    return ILLUSTRATION_KEY_PHOTOS[product.illustrationKey];
  }
  return CATEGORY_PHOTOS[product.category] || STUDIO_PHOTOS.heroGroceries;
}
