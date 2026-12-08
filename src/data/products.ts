import {
  CustomerPersona,
  GroceryCategory,
  InventoryStatus,
  Product,
  QuarantinedProductRecord,
  RawProductInput,
  RetailerListing,
} from '../types';
import { EXTENDED_PRODUCTS } from './extendedCatalog';

export const HERO_IMAGE_URL = '/src/assets/images/hero_groceries_1796708353209.jpg';

export const ALL_CATEGORIES: GroceryCategory[] = [
  'Fruits & Vegetables',
  'Dairy & Eggs',
  'Staples & Pantry',
  'Bakery',
  'Snacks',
  'Instant & Breakfast',
  'Beverages',
  'Meat & Frozen',
  'Personal Care',
  'Household',
  'Baby & Pet Care',
  'Home & Stationery',
];

const BASE_PRODUCTS: RawProductInput[] = [
  {
    id: 'greek-yogurt',
    name: 'Organic Strained Greek Yogurt',
    shortName: 'Organic Greek Yogurt',
    category: 'Dairy & Eggs',
    brand: 'Meadowbrook Creamery',
    weight: '500g',
    unitLabel: 'tub',
    price: 195,
    originalPrice: 239,
    discountLabel: '18% OFF',
    rating: 4.8,
    reviewCount: 214,
    stock: 28,
    isOrganic: true,
    tags: ['dairy', 'yogurt', 'curd', 'protein', 'breakfast', 'organic', 'probiotic'],
    aliases: ['yogurt', 'greek yogurt', 'dahi', 'curd', 'perugu'],
    description:
      'Thick, velvety organic Greek yogurt crafted from pasture-raised whole milk. Naturally rich in protein (18g per serving) with live active cultures and zero added sugar.',
    imageUrl: '/src/assets/images/prod_greek_yogurt_1796708352064.jpg',
    illustrationKey: 'yogurt',
    popularityScore: 95,
  },
  {
    id: 'toned-milk',
    name: 'Meadowbrook Fresh Toned Milk',
    shortName: 'Toned Milk (1L)',
    category: 'Dairy & Eggs',
    brand: 'Meadowbrook Creamery',
    weight: '1 L',
    unitLabel: 'litre',
    price: 64,
    rating: 4.8,
    reviewCount: 412,
    stock: 42,
    isOrganic: false,
    tags: ['dairy', 'milk', 'toned', 'low fat', 'daily', 'breakfast', 'calcium'],
    aliases: ['milk', 'toned milk', 'low fat milk', 'doodh', 'paalu'],
    description:
      'Farm-fresh pasteurised toned milk (3% milk fat) ideal for daily coffee, tea, smoothies, and light breakfast bowls.',
    illustrationKey: 'milk_toned',
    popularityScore: 98,
  },
  {
    id: 'full-cream-milk',
    name: 'Meadowbrook Full Cream Milk',
    shortName: 'Full Cream Milk (1L)',
    category: 'Dairy & Eggs',
    brand: 'Meadowbrook Creamery',
    weight: '1 L',
    unitLabel: 'litre',
    price: 76,
    rating: 4.9,
    reviewCount: 368,
    stock: 35,
    isOrganic: true,
    tags: ['dairy', 'milk', 'full cream', 'rich', 'whole milk', 'breakfast', 'organic'],
    aliases: ['milk', 'full cream milk', 'whole milk', 'malai milk', 'doodh', 'paalu'],
    description:
      'Rich, creamy pasture-raised full cream milk (6% milk fat) perfect for homemade curd, desserts, and velvety lattes.',
    illustrationKey: 'milk_full',
    popularityScore: 96,
  },
  {
    id: 'farm-eggs',
    name: 'Free-Range Brown Eggs',
    shortName: 'Brown Eggs (6 pack)',
    category: 'Dairy & Eggs',
    brand: 'Meadowbrook Creamery',
    weight: '6 pcs',
    unitLabel: 'pack',
    price: 72,
    rating: 4.8,
    reviewCount: 289,
    stock: 50,
    isOrganic: true,
    tags: ['eggs', 'protein', 'breakfast', 'free range', 'dairy'],
    aliases: ['eggs', 'egg', 'brown eggs', 'anda', 'ande', 'guddu', 'gudlu'],
    description:
      'Antibiotic-free, free-range brown eggs with golden yolks harvested daily from certified ethical farms.',
    illustrationKey: 'eggs',
    popularityScore: 94,
  },
  {
    id: 'butter',
    name: 'Grass-Fed Cultured Butter',
    shortName: 'Cultured Butter',
    category: 'Dairy & Eggs',
    brand: 'Meadowbrook Creamery',
    weight: '250g',
    unitLabel: 'pack',
    price: 215,
    rating: 4.9,
    reviewCount: 196,
    stock: 22,
    isOrganic: true,
    tags: ['dairy', 'butter', 'toast', 'breakfast', 'baking', 'cultured'],
    aliases: ['butter', 'salted butter', 'makkhan', 'venna'],
    description:
      'Slow-churned European-style cultured butter from grass-fed dairy cows, finished with flaky sea salt.',
    illustrationKey: 'butter',
    popularityScore: 89,
  },
  {
    id: 'paneer',
    name: 'Fresh Malai Organic Paneer',
    shortName: 'Fresh Malai Paneer',
    category: 'Dairy & Eggs',
    brand: 'Meadowbrook Creamery',
    weight: '200g',
    unitLabel: 'pack',
    price: 115,
    rating: 4.7,
    reviewCount: 174,
    stock: 19,
    isOrganic: true,
    isNewProduct: true,
    tags: ['dairy', 'paneer', 'protein', 'cooking', 'organic', 'indian'],
    aliases: ['paneer', 'cottage cheese', 'malai paneer'],
    description:
      'Ultra-soft, preservative-free malai paneer crafted from fresh organic milk for curries, grills, and protein salads.',
    illustrationKey: 'paneer',
    popularityScore: 84,
  },
  {
    id: 'avocados',
    name: 'Hass Organic Avocados',
    shortName: 'Hass Organic Avocados',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '3 pack',
    unitLabel: 'pack',
    price: 249,
    originalPrice: 295,
    discountLabel: '15% OFF',
    rating: 4.9,
    reviewCount: 340,
    stock: 18,
    isOrganic: true,
    tags: ['fruit', 'avocado', 'produce', 'organic', 'healthy fats', 'toast', 'salad'],
    aliases: ['avocado', 'avocados', 'hass avocado', 'butter fruit'],
    description:
      'Creamy, hand-harvested Hass organic avocados ripened for immediate slicing onto sourdough toast, grain bowls, and salads.',
    imageUrl: '/src/assets/images/prod_avocados_1796708352786.jpg',
    illustrationKey: 'avocados',
    popularityScore: 93,
  },
  {
    id: 'strawberries',
    name: 'Sweet Organic Strawberries',
    shortName: 'Organic Strawberries',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '250g',
    unitLabel: 'punnet',
    price: 189,
    rating: 4.9,
    reviewCount: 278,
    stock: 24,
    isOrganic: true,
    tags: ['fruit', 'berries', 'strawberries', 'organic', 'breakfast', 'yogurt topping'],
    aliases: ['strawberry', 'strawberries', 'berries'],
    description:
      'Sun-ripened organic strawberries picked at peak sweetness and packed in breathable compostable pulp punnets.',
    imageUrl: '/src/assets/images/prod_strawberries_1796708354722.jpg',
    illustrationKey: 'strawberries',
    popularityScore: 92,
  },
  {
    id: 'apples',
    name: 'Royal Gala Apples',
    shortName: 'Royal Gala Apples (1kg)',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '1 kg',
    unitLabel: 'kg',
    price: 198,
    originalPrice: 225,
    discountLabel: '12% OFF',
    rating: 4.8,
    reviewCount: 315,
    stock: 45,
    isOrganic: true,
    tags: ['fruit', 'apples', 'crisp', 'fresh', 'organic', 'snack'],
    aliases: ['apple', 'apples', 'royal gala', 'seb'],
    description:
      'Crisp, sweet Himalayan Royal Gala apples hand-sorted for crunch and natural juiciness.',
    illustrationKey: 'apples',
    popularityScore: 95,
  },
  {
    id: 'spinach',
    name: 'Organic Baby Spinach',
    shortName: 'Organic Baby Spinach',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '200g',
    unitLabel: 'pack',
    price: 89,
    originalPrice: 105,
    discountLabel: '15% OFF',
    rating: 4.7,
    reviewCount: 205,
    stock: 31,
    isOrganic: true,
    tags: ['vegetable', 'greens', 'spinach', 'salad', 'organic', 'iron'],
    aliases: ['spinach', 'baby spinach', 'palak', 'palakura', 'greens'],
    description:
      'Triple-washed, tender young organic spinach leaves harvested cool at dawn for crisp salads, smoothies, and sauteed greens.',
    illustrationKey: 'spinach',
    popularityScore: 87,
  },
  {
    id: 'tomatoes',
    name: 'Heirloom Cherry Tomatoes',
    shortName: 'Cherry Tomatoes',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '300g',
    unitLabel: 'punnet',
    price: 110,
    rating: 4.8,
    reviewCount: 141,
    stock: 26,
    isOrganic: true,
    tags: ['vegetable', 'tomatoes', 'salad', 'organic', 'cooking'],
    aliases: ['tomato', 'tomatoes', 'cherry tomatoes', 'tamatar'],
    description:
      'Sweet medley of vine-ripened heirloom cherry tomatoes bursting with natural sweetness and bright acidity.',
    illustrationKey: 'tomatoes',
    popularityScore: 82,
  },
  {
    id: 'bananas',
    name: 'Yelakki Organic Bananas',
    shortName: 'Yelakki Bananas (500g)',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '500g',
    unitLabel: 'bunch',
    price: 58,
    rating: 4.8,
    reviewCount: 260,
    stock: 60,
    isOrganic: true,
    tags: ['fruit', 'bananas', 'potassium', 'breakfast', 'smoothie', 'organic'],
    aliases: ['banana', 'bananas', 'kela', 'aratipandu'],
    description:
      'Naturally sweet, farm-ripened Yelakki bananas perfect for morning smoothies, oatmeal bowls, and quick energy.',
    illustrationKey: 'bananas',
    popularityScore: 91,
  },
  {
    id: 'whole-wheat-bread',
    name: 'Whole Wheat Sandwich Bread',
    shortName: 'Whole Wheat Bread',
    category: 'Bakery',
    brand: 'Hearth & Grain',
    weight: '400g',
    unitLabel: 'packet',
    price: 55,
    rating: 4.7,
    reviewCount: 342,
    stock: 38,
    isOrganic: false,
    tags: ['bakery', 'bread', 'whole wheat', 'toast', 'breakfast', 'sandwich'],
    aliases: ['bread', 'whole wheat bread', 'brown bread', 'sandwich bread', 'atta bread'],
    description:
      '100% stone-ground whole wheat sandwich loaf with zero maida and soft everyday slices ideal for toast and sandwiches.',
    illustrationKey: 'bread_wheat',
    popularityScore: 96,
  },
  {
    id: 'multigrain-bread',
    name: 'Seeded Multigrain Bread',
    shortName: 'Multigrain Bread',
    category: 'Bakery',
    brand: 'Hearth & Grain',
    weight: '400g',
    unitLabel: 'packet',
    price: 68,
    rating: 4.8,
    reviewCount: 184,
    stock: 20,
    isOrganic: true,
    tags: ['bakery', 'bread', 'multigrain', 'seeds', 'fibre', 'breakfast'],
    aliases: ['bread', 'multigrain bread', 'seeded bread', 'healthy bread'],
    description:
      'High-fibre loaf studded with flax, pumpkin, and sunflower seeds, slow-baked for rich nutty aroma.',
    illustrationKey: 'bread_multi',
    popularityScore: 86,
  },
  {
    id: 'sourdough',
    name: 'Artisan Sourdough Loaf',
    shortName: 'Artisan Sourdough',
    category: 'Bakery',
    brand: 'Hearth & Grain',
    weight: '650g',
    unitLabel: 'loaf',
    price: 220,
    rating: 4.9,
    reviewCount: 230,
    stock: 16,
    isOrganic: false,
    tags: ['bakery', 'bread', 'sourdough', 'artisan', 'toast', 'breakfast'],
    aliases: ['sourdough', 'artisan bread', 'sourdough loaf', 'bread'],
    description:
      '36-hour slow-fermented heritage wheat sourdough with a deeply blistered crust and tender open crumb.',
    illustrationKey: 'sourdough',
    popularityScore: 90,
  },
  {
    id: 'granola',
    name: 'Honey Almond Crunch Granola',
    shortName: 'Honey Almond Granola',
    category: 'Snacks',
    brand: 'Hearth & Grain',
    weight: '340g',
    unitLabel: 'pack',
    price: 289,
    originalPrice: 360,
    discountLabel: '20% OFF',
    rating: 4.8,
    reviewCount: 152,
    stock: 25,
    isOrganic: true,
    tags: ['snacks', 'granola', 'oats', 'almonds', 'breakfast', 'yogurt topping'],
    aliases: ['granola', 'muesli', 'almond granola', 'oats crunch'],
    description:
      'Small-batch baked rolled oats tossed with wildflower honey, toasted almonds, and pumpkin seeds for an irresistible crunch.',
    imageUrl: '/src/assets/images/prod_granola_1796708353000.jpg',
    illustrationKey: 'granola',
    popularityScore: 88,
  },
  {
    id: 'strawberry-jam',
    name: 'Wild Strawberry Fruit Jam',
    shortName: 'Wild Strawberry Jam',
    category: 'Snacks',
    brand: 'Hearth & Grain',
    weight: '280g',
    unitLabel: 'jar',
    price: 175,
    rating: 4.8,
    reviewCount: 138,
    stock: 30,
    isOrganic: true,
    tags: ['snacks', 'jam', 'spread', 'breakfast', 'bread pairing', 'strawberry'],
    aliases: ['jam', 'strawberry jam', 'fruit jam', 'spread'],
    description:
      'Kettle-cooked wild strawberries with organic cane sugar and fresh lemon juice for a bright, fruit-forward preserve.',
    illustrationKey: 'jam',
    popularityScore: 85,
  },
  {
    id: 'roasted-almonds',
    name: 'Himalayan Salted Roasted Almonds',
    shortName: 'Roasted Almonds',
    category: 'Snacks',
    brand: 'GreenValley Organic',
    weight: '200g',
    unitLabel: 'pack',
    price: 320,
    originalPrice: 365,
    discountLabel: '12% OFF',
    rating: 4.8,
    reviewCount: 162,
    stock: 22,
    isOrganic: true,
    tags: ['snacks', 'nuts', 'almonds', 'protein', 'healthy snack'],
    aliases: ['almonds', 'badam', 'nuts', 'roasted almonds'],
    description:
      'Dry-roasted California almonds lightly dusted with pink Himalayan salt. Zero oil, crisp everyday snacking.',
    illustrationKey: 'almonds',
    popularityScore: 83,
  },
  {
    id: 'dark-chocolate',
    name: '70% Single-Origin Dark Chocolate',
    shortName: '70% Dark Chocolate',
    category: 'Snacks',
    brand: 'Hearth & Grain',
    weight: '80g',
    unitLabel: 'bar',
    price: 165,
    rating: 4.9,
    reviewCount: 94,
    stock: 0, // Out of stock for availability guard validation
    isOrganic: true,
    tags: ['snacks', 'chocolate', 'cocoa', 'organic', 'dessert'],
    aliases: ['chocolate', 'dark chocolate'],
    description:
      'Stone-ground 70% Idukki cacao dark chocolate bar with subtle roasted coffee notes. Currently restocking.',
    illustrationKey: 'chocolate',
    popularityScore: 76,
  },
  {
    id: 'oat-milk',
    name: 'Barista Organic Oat Milk',
    shortName: 'Barista Oat Milk',
    category: 'Beverages',
    brand: 'Meadowbrook Creamery',
    weight: '946 ml',
    unitLabel: 'carton',
    price: 235,
    rating: 4.7,
    reviewCount: 189,
    stock: 32,
    isOrganic: true,
    tags: ['beverages', 'oat milk', 'plant based', 'vegan', 'coffee', 'dairy alternative'],
    aliases: ['oat milk', 'barista oat milk', 'vegan milk', 'plant milk'],
    description:
      'Silky micro-foamable organic oat milk crafted with whole rolled oats and zero gums or seed oils.',
    imageUrl: '/src/assets/images/prod_oat_milk_1796708354655.jpg',
    illustrationKey: 'oat_milk',
    popularityScore: 90,
  },
  {
    id: 'cold-brew',
    name: 'Artisan Cold Brew Coffee',
    shortName: 'Artisan Cold Brew',
    category: 'Beverages',
    brand: 'Hearth & Grain',
    weight: '750 ml',
    unitLabel: 'bottle',
    price: 260,
    rating: 4.7,
    reviewCount: 164,
    stock: 18,
    isOrganic: true,
    tags: ['beverages', 'coffee', 'cold brew', 'morning', 'caffeine'],
    aliases: ['coffee', 'cold brew', 'iced coffee'],
    description:
      '18-hour cold-steeped Chikmagalur single-estate Arabica with smooth dark chocolate and roasted hazelnut notes.',
    illustrationKey: 'cold_brew',
    popularityScore: 88,
  },
  {
    id: 'green-tea',
    name: 'Darjeeling Organic Green Tea',
    shortName: 'Organic Green Tea',
    category: 'Beverages',
    brand: 'GreenValley Organic',
    weight: '25 bags',
    unitLabel: 'box',
    price: 185,
    rating: 4.6,
    reviewCount: 128,
    stock: 40,
    isOrganic: true,
    isNewProduct: true,
    tags: ['beverages', 'tea', 'green tea', 'antioxidants', 'organic'],
    aliases: ['tea', 'green tea', 'chai'],
    description:
      'First-flush whole-leaf Darjeeling green tea in biodegradable pyramid bags with crisp floral notes.',
    illustrationKey: 'green_tea',
    popularityScore: 80,
  },
  {
    id: 'dish-soap',
    name: 'Botanical Citrus Dish Wash Gel',
    shortName: 'Citrus Dish Wash',
    category: 'Household',
    brand: 'PureLeaf Home',
    weight: '500 ml',
    unitLabel: 'bottle',
    price: 195,
    rating: 4.7,
    reviewCount: 112,
    stock: 34,
    isOrganic: true,
    tags: ['household', 'kitchen', 'dish soap', 'eco', 'cleaning'],
    aliases: ['dish soap', 'dish wash', 'utensil cleaner', 'soap'],
    description:
      'Plant-derived dishwashing liquid infused with organic sweet orange and basil essential oils. Gentle on hands, tough on grease.',
    illustrationKey: 'dish_soap',
    popularityScore: 78,
  },
  {
    id: 'laundry-liquid',
    name: 'Plant-Based Eco Laundry Liquid',
    shortName: 'Eco Laundry Liquid',
    category: 'Household',
    brand: 'PureLeaf Home',
    weight: '1 L',
    unitLabel: 'bottle',
    price: 345,
    originalPrice: 399,
    discountLabel: '14% OFF',
    rating: 4.8,
    reviewCount: 145,
    stock: 21,
    isOrganic: true,
    tags: ['household', 'laundry', 'detergent', 'eco', 'cleaning'],
    aliases: ['detergent', 'laundry liquid', 'washing liquid'],
    description:
      'Biodegradable coconut-based detergent formulated for front and top-load machines with natural lavender oil.',
    illustrationKey: 'laundry',
    popularityScore: 79,
  },
  {
    id: 'aloe-handwash',
    name: 'Organic Aloe & Tea Tree Hand Wash',
    shortName: 'Aloe Hand Wash',
    category: 'Personal Care',
    brand: 'PureLeaf Home',
    weight: '300 ml',
    unitLabel: 'pump',
    price: 149,
    rating: 4.8,
    reviewCount: 134,
    stock: 29,
    isOrganic: true,
    tags: ['personal care', 'hand wash', 'aloe', 'skincare', 'organic'],
    aliases: ['hand wash', 'handwash', 'liquid soap'],
    description:
      'Sulfate-free botanical hand wash enriched with cold-pressed aloe vera and purifying tea tree oil.',
    illustrationKey: 'handwash',
    popularityScore: 81,
  },
  {
    id: 'oat-body-lotion',
    name: 'Soothing Colloidal Oat Body Lotion',
    shortName: 'Oat Body Lotion',
    category: 'Personal Care',
    brand: 'PureLeaf Home',
    weight: '250 ml',
    unitLabel: 'bottle',
    price: 310,
    rating: 4.7,
    reviewCount: 92,
    stock: 15,
    isOrganic: true,
    isNewProduct: true,
    tags: ['personal care', 'lotion', 'moisturizer', 'oat', 'skincare'],
    aliases: ['lotion', 'body lotion', 'moisturizer', 'cream'],
    description:
      'Deeply hydrating lightweight body lotion with colloidal oatmeal and shea butter for sensitive skin.',
    illustrationKey: 'lotion',
    popularityScore: 75,
  },
  // Multi-brand Milk & Dairy Staples (for optimal brand-habit voice ordering)
  {
    id: 'amul-taaza-milk',
    name: 'Amul Taaza Toned Milk',
    shortName: 'Amul Taaza Milk (1L)',
    category: 'Dairy & Eggs',
    brand: 'Amul',
    weight: '1 L',
    unitLabel: 'litre',
    price: 56,
    rating: 4.9,
    reviewCount: 640,
    stock: 60,
    isOrganic: false,
    tags: ['dairy', 'milk', 'amul', 'toned', 'daily', 'breakfast', 'calcium'],
    aliases: ['milk', 'amul milk', 'amul taaza', 'toned milk', 'doodh', 'paalu', 'paal', 'haalu', 'दूध', 'పాలు', 'பால்', 'ಹಾಲು'],
    description:
      'Trusted Amul Taaza homogenised toned milk with 3% fat, UHT packed for everyday tea, coffee, and family nutrition.',
    illustrationKey: 'milk_toned',
    popularityScore: 99,
  },
  {
    id: 'nandini-milk',
    name: 'Nandini GoodLife Toned Milk',
    shortName: 'Nandini Milk (1L)',
    category: 'Dairy & Eggs',
    brand: 'Nandini',
    weight: '1 L',
    unitLabel: 'litre',
    price: 54,
    rating: 4.8,
    reviewCount: 520,
    stock: 55,
    isOrganic: false,
    tags: ['dairy', 'milk', 'nandini', 'toned', 'daily', 'karnataka', 'south'],
    aliases: ['milk', 'nandini milk', 'nandini goodlife', 'doodh', 'paalu', 'paal', 'haalu', 'दूध', 'పాలు', 'பால்', 'ಹಾಲು'],
    description:
      'Fresh Nandini GoodLife toned cow milk sourced from cooperative dairy farms with rich taste and consistent nutrition.',
    illustrationKey: 'milk_toned',
    popularityScore: 96,
  },
  {
    id: 'country-delight-milk',
    name: 'Country Delight Farm Fresh Cow Milk',
    shortName: 'Country Delight Milk (1L)',
    category: 'Dairy & Eggs',
    brand: 'Country Delight',
    weight: '1 L',
    unitLabel: 'litre',
    price: 78,
    rating: 4.9,
    reviewCount: 390,
    stock: 30,
    isOrganic: true,
    tags: ['dairy', 'milk', 'country delight', 'cow milk', 'farm fresh', 'organic'],
    aliases: ['milk', 'country delight', 'country delight milk', 'cow milk', 'doodh', 'paalu', 'paal', 'haalu'],
    description:
      'Unprocessed, preservative-free A2 farm-fresh cow milk delivered chilled straight from local farms.',
    illustrationKey: 'milk_full',
    popularityScore: 93,
  },
  {
    id: 'amul-masti-curd',
    name: 'Amul Masti Dahi (Fresh Curd)',
    shortName: 'Amul Masti Curd (400g)',
    category: 'Dairy & Eggs',
    brand: 'Amul',
    weight: '400g',
    unitLabel: 'tub',
    price: 36,
    rating: 4.8,
    reviewCount: 410,
    stock: 48,
    isOrganic: false,
    tags: ['dairy', 'curd', 'dahi', 'yogurt', 'amul', 'probiotic'],
    aliases: ['curd', 'dahi', 'amul curd', 'perugu', 'thayir', 'mosaru', 'दही', 'పెరుగు', 'தயிர்', 'ಮೊಸರು'],
    description:
      'Thick, creamy Amul Masti Dahi made from pasteurised toned milk with zero added preservatives.',
    illustrationKey: 'yogurt',
    popularityScore: 94,
  },
  // Multi-brand Bread
  {
    id: 'britannia-brown-bread',
    name: 'Britannia 100% Whole Wheat Bread',
    shortName: 'Britannia Brown Bread',
    category: 'Bakery',
    brand: 'Britannia',
    weight: '400g',
    unitLabel: 'packet',
    price: 52,
    rating: 4.8,
    reviewCount: 475,
    stock: 44,
    isOrganic: false,
    tags: ['bakery', 'bread', 'britannia', 'brown bread', 'whole wheat', 'breakfast'],
    aliases: ['bread', 'britannia bread', 'brown bread', 'whole wheat bread', 'ब्रेड', 'బ్రెడ్', 'பிரெட்', 'ಬ್ರೆಡ್'],
    description:
      'Soft Britannia 100% Whole Wheat slices rich in dietary fibre with zero maida.',
    illustrationKey: 'bread_wheat',
    popularityScore: 95,
  },
  // Everyday Produce & Pantry Staples (for complete grocery shopping lists)
  {
    id: 'red-onions',
    name: 'Fresh Nashik Red Onions',
    shortName: 'Red Onions (1kg)',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '1 kg',
    unitLabel: 'kg',
    price: 48,
    rating: 4.7,
    reviewCount: 380,
    stock: 75,
    isOrganic: false,
    tags: ['vegetable', 'onion', 'onions', 'cooking', 'staple', 'produce'],
    aliases: ['onion', 'onions', 'red onion', 'pyaaz', 'pyaz', 'ullipaya', 'vengayam', 'eerulli', 'प्याज', 'ఉల్లిపాయలు', 'வெங்காயம்', 'ಈರುಳ್ಳಿ'],
    description:
      'Crisp, aromatic Nashik red onions sorted for everyday Indian cooking, salads, and curries.',
    illustrationKey: 'onions',
    popularityScore: 97,
  },
  {
    id: 'farm-potatoes',
    name: 'Farm Fresh Agra Potatoes',
    shortName: 'Fresh Potatoes (1kg)',
    category: 'Fruits & Vegetables',
    brand: 'GreenValley Organic',
    weight: '1 kg',
    unitLabel: 'kg',
    price: 42,
    rating: 4.7,
    reviewCount: 345,
    stock: 80,
    isOrganic: false,
    tags: ['vegetable', 'potato', 'potatoes', 'cooking', 'staple', 'produce'],
    aliases: ['potato', 'potatoes', 'aloo', 'alu', 'bangaladumpa', 'urulaikizhangu', 'aalugadde', 'आलू', 'బంగాళదుంప', 'உருளைக்கிழங்கு', 'ಆಲೂಗಡ್ಡೆ'],
    description:
      'Washed, firm farm-fresh potatoes ideal for roasting, curries, parathas, and mash.',
    illustrationKey: 'potatoes',
    popularityScore: 96,
  },
  {
    id: 'daawat-basmati-rice',
    name: 'Daawat Rozana Gold Basmati Rice',
    shortName: 'Daawat Basmati Rice (1kg)',
    category: 'Staples & Pantry',
    brand: 'Daawat',
    weight: '1 kg',
    unitLabel: 'kg',
    price: 118,
    originalPrice: 135,
    discountLabel: '13% OFF',
    rating: 4.8,
    reviewCount: 510,
    stock: 40,
    isOrganic: false,
    tags: ['rice', 'basmati', 'daawat', 'grains', 'pantry', 'staple'],
    aliases: ['rice', 'basmati rice', 'daawat rice', 'chawal', 'biyyam', 'arisi', 'akki', 'चावल', 'బియ్యం', 'அரிசி', 'ಅಕ್ಕಿ'],
    description:
      'Aged slender-grain Daawat Rozana Basmati Rice that cooks fluffy and aromatic for daily meals and pulao.',
    illustrationKey: 'rice',
    popularityScore: 95,
  },
  {
    id: 'aashirvaad-atta',
    name: 'Aashirvaad Shudh Chakki Whole Wheat Atta',
    shortName: 'Aashirvaad Atta (5kg)',
    category: 'Staples & Pantry',
    brand: 'Aashirvaad',
    weight: '5 kg',
    unitLabel: 'pack',
    price: 265,
    originalPrice: 295,
    discountLabel: '10% OFF',
    rating: 4.9,
    reviewCount: 620,
    stock: 35,
    isOrganic: false,
    tags: ['atta', 'flour', 'wheat', 'aashirvaad', 'roti', 'staple'],
    aliases: ['atta', 'wheat flour', 'aashirvaad atta', 'chapati flour', 'aata', 'godhuma pindi', 'gothumai maavu', 'आटा', 'గోధుమ పిండి'],
    description:
      '100% MP Sharbati whole wheat chakki-ground atta that locks in natural fibre for soft rotis.',
    illustrationKey: 'atta',
    popularityScore: 97,
  },
  {
    id: 'fortune-sunflower-oil',
    name: 'Fortune Sunlite Refined Sunflower Oil',
    shortName: 'Fortune Sunflower Oil (1L)',
    category: 'Staples & Pantry',
    brand: 'Fortune',
    weight: '1 L',
    unitLabel: 'litre',
    price: 145,
    rating: 4.8,
    reviewCount: 430,
    stock: 45,
    isOrganic: false,
    tags: ['oil', 'cooking oil', 'sunflower oil', 'fortune', 'pantry', 'staple'],
    aliases: ['oil', 'cooking oil', 'sunflower oil', 'fortune oil', 'tel', 'nune', 'ennai', 'enne', 'तेल', 'నూనె', 'எண்ணெய்', 'ಎಣ್ಣೆ'],
    description:
      'Light, heart-friendly refined sunflower cooking oil fortified with Vitamins A and D.',
    illustrationKey: 'oil',
    popularityScore: 93,
  },
  {
    id: 'tata-toor-dal',
    name: 'Tata Sampann Unpolished Toor Dal',
    shortName: 'Tata Toor Dal (1kg)',
    category: 'Staples & Pantry',
    brand: 'Tata Sampann',
    weight: '1 kg',
    unitLabel: 'kg',
    price: 172,
    rating: 4.8,
    reviewCount: 395,
    stock: 38,
    isOrganic: true,
    tags: ['dal', 'toor dal', 'lentils', 'protein', 'tata', 'pantry', 'staple'],
    aliases: ['dal', 'toor dal', 'arhar dal', 'kandi pappu', 'tuvaram paruppu', 'togari bele', 'दाल', 'కందిపప్పు', 'துவரம் பருப்பு'],
    description:
      'Naturally protein-rich unpolished toor dal that retains authentic taste and cooks evenly for sambar and dal tadka.',
    illustrationKey: 'dal',
    popularityScore: 92,
  },
  {
    id: 'tata-salt',
    name: 'Tata Vacuum Evaporated Iodised Salt',
    shortName: 'Tata Salt (1kg)',
    category: 'Staples & Pantry',
    brand: 'Tata',
    weight: '1 kg',
    unitLabel: 'pack',
    price: 28,
    rating: 4.9,
    reviewCount: 710,
    stock: 95,
    isOrganic: false,
    tags: ['salt', 'tata', 'iodised', 'pantry', 'cooking', 'staple'],
    aliases: ['salt', 'tata salt', 'namak', 'uppu', 'नमक', 'ఉప్పు', 'உப்பு', 'ಉಪ್ಪು'],
    description:
      'Pure, free-flowing vacuum evaporated iodised salt for balanced everyday seasoning.',
    illustrationKey: 'salt',
    popularityScore: 98,
  },
  {
    id: 'taj-mahal-tea',
    name: 'Brooke Bond Taj Mahal Leaf Tea',
    shortName: 'Taj Mahal Tea (250g)',
    category: 'Beverages',
    brand: 'Brooke Bond',
    weight: '250g',
    unitLabel: 'pack',
    price: 168,
    rating: 4.8,
    reviewCount: 410,
    stock: 42,
    isOrganic: false,
    tags: ['tea', 'chai', 'taj mahal', 'brooke bond', 'beverages', 'morning'],
    aliases: ['tea', 'chai', 'tea powder', 'taj mahal tea', 'chai patti', 'tea podi', 'चाय', 'టీ', 'தேநீர்', 'ಚಹಾ'],
    description:
      'Rich Assam long-leaf tea blend prized for its bright liquor and unmistakable aroma.',
    illustrationKey: 'tea_black',
    popularityScore: 93,
  },
  {
    id: 'bru-instant-coffee',
    name: 'Bru Instant Coffee-Chicory Blend',
    shortName: 'Bru Instant Coffee (100g)',
    category: 'Beverages',
    brand: 'Bru',
    weight: '100g',
    unitLabel: 'jar',
    price: 195,
    rating: 4.7,
    reviewCount: 310,
    stock: 36,
    isOrganic: false,
    tags: ['coffee', 'instant coffee', 'bru', 'beverages', 'morning'],
    aliases: ['coffee', 'instant coffee', 'bru coffee', 'kaapi', 'कॉफी', 'కాఫీ', 'காபி', 'ಕಾಫಿ'],
    description:
      'Aromatic South Indian Arabica & Robusta roast blended with chicory for rich filter-style instant coffee.',
    illustrationKey: 'coffee_instant',
    popularityScore: 90,
  },
];

const VALID_CATEGORY_SET = new Set<string>(ALL_CATEGORIES);
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{2,80}$/;
const CATALOG_LAST_UPDATED = '2026-12-07T08:00:00.000Z';

const SAMPLE_RETAILERS: Array<{ id: string; name: string; priceFactor: number }> = [
  { id: 'freshcart-demo-hub', name: 'FreshCart Express Hub (Demo)', priceFactor: 1.0 },
  { id: 'metro-mart-demo', name: 'Metro Fresh Partner (Demo)', priceFactor: 1.03 },
  { id: 'local-kirana-demo', name: 'Neighbourhood Kirana (Demo)', priceFactor: 0.98 },
];

function normalizeDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function normalizeBrandName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : 'FreshCart Select';
}

function inferSubcategory(raw: RawProductInput): string {
  if (raw.subcategory) return raw.subcategory;
  const key = raw.illustrationKey;
  if (['apples', 'bananas', 'avocados', 'strawberries', 'fruit_citrus', 'fruit_tropical', 'fruit_grapes', 'fruit_melon'].includes(key)) {
    return 'Fresh Fruits';
  }
  if (['spinach', 'tomatoes', 'onions', 'potatoes', 'veg_green', 'veg_root', 'veg_herb'].includes(key)) {
    return 'Fresh Vegetables';
  }
  if (['milk_toned', 'milk_full', 'dairy_drink'].includes(key)) return 'Milk & Dairy Drinks';
  if (['yogurt', 'butter', 'paneer', 'cheese', 'ghee'].includes(key)) return 'Curd, Butter & Cheese';
  if (key === 'eggs') return 'Farm Eggs';
  if (['rice', 'atta', 'flour'].includes(key)) return 'Rice & Flours';
  if (['dal', 'pulses'].includes(key)) return 'Dals & Pulses';
  if (['oil', 'spices', 'salt', 'sweetener'].includes(key)) return 'Oils & Spices';
  if (['bread_wheat', 'bread_multi', 'sourdough', 'bakery_treat'].includes(key)) return 'Breads & Bakes';
  if (['biscuits', 'chips', 'namkeen', 'almonds', 'chocolate', 'granola'].includes(key)) return 'Snacks & Treats';
  if (['noodles', 'cereal', 'jam', 'spread', 'sauce'].includes(key)) return 'Breakfast & Condiments';
  if (['tea_black', 'green_tea', 'coffee_instant', 'cold_brew', 'health_drink'].includes(key)) return 'Tea & Coffee';
  if (['soda', 'juice', 'water', 'oat_milk'].includes(key)) return 'Juices & Cold Drinks';
  if (['meat', 'seafood', 'frozen'].includes(key)) return 'Meat & Frozen';
  if (['soap', 'shampoo', 'skincare', 'oral_care', 'hygiene', 'handwash', 'lotion'].includes(key)) return 'Bath & Beauty';
  if (['dish_soap', 'laundry', 'detergent', 'cleaner', 'home_wrap'].includes(key)) return 'Home Care & Cleaning';
  if (['baby_care', 'pet_care'].includes(key)) return 'Baby & Pet Essentials';
  return 'Home & Utility';
}

function generateSampleEan13(seedIndex: number): string {
  // Deterministic 890 (India GS1 prefix) sample barcode for demo packaged catalogue
  const base12 = `890105${String(100000 + seedIndex).slice(-6)}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

export function validateCatalogRecord(raw: RawProductInput): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!raw.id || !VALID_ID_REGEX.test(raw.id.trim())) {
    reasons.push('Invalid or missing product ID');
  }
  if (!raw.name || raw.name.trim().length < 2) {
    reasons.push('Invalid or missing product name');
  }
  if (!raw.brand || raw.brand.trim().length < 2) {
    reasons.push('Invalid or missing brand name');
  }
  if (!VALID_CATEGORY_SET.has(raw.category)) {
    reasons.push(`Unsupported category "${String(raw.category)}"`);
  }
  if (!Number.isFinite(raw.price) || raw.price <= 0 || raw.price > 100000) {
    reasons.push(`Invalid selling price: ${raw.price}`);
  }
  const mrp = raw.mrp ?? raw.originalPrice ?? raw.price;
  if (!Number.isFinite(mrp) || mrp < raw.price) {
    reasons.push(`MRP (${mrp}) cannot be lower than selling price (${raw.price})`);
  }
  if (!raw.weight || raw.weight.trim().length < 1 || !raw.unitLabel || raw.unitLabel.trim().length < 1) {
    reasons.push('Missing pack size or measurement unit');
  }
  if (!Number.isFinite(raw.stock) || raw.stock < 0) {
    reasons.push(`Negative or invalid stock: ${raw.stock}`);
  }
  if (!raw.illustrationKey && !raw.imageUrl) {
    reasons.push('Missing product image or visual mapping');
  }
  return { valid: reasons.length === 0, reasons };
}

export function normalizeAndValidateCatalog(rawList: RawProductInput[]): {
  products: Product[];
  quarantined: QuarantinedProductRecord[];
} {
  const seenIds = new Set<string>();
  const seenCanonicalKeys = new Set<string>();
  const products: Product[] = [];
  const quarantined: QuarantinedProductRecord[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i];
    const check = validateCatalogRecord(raw);
    if (!check.valid) {
      quarantined.push({
        rawId: String(raw?.id || `invalid_${i}`),
        rawName: String(raw?.name || 'Unnamed'),
        reasons: check.reasons,
        quarantinedAt: CATALOG_LAST_UPDATED,
      });
      continue;
    }

    const id = raw.id.trim();
    const normName = normalizeDisplayName(raw.name);
    const normBrand = normalizeBrandName(raw.brand);
    const canonicalKey = normName.toLowerCase();

    if (seenIds.has(id) || seenCanonicalKeys.has(canonicalKey)) {
      quarantined.push({
        rawId: id,
        rawName: normName,
        reasons: ['Duplicate canonical product identity'],
        quarantinedAt: CATALOG_LAST_UPDATED,
      });
      continue;
    }

    seenIds.add(id);
    seenCanonicalKeys.add(canonicalKey);

    const mrp = raw.mrp ?? raw.originalPrice ?? raw.price;
    const discountPercent =
      raw.discountPercent ?? (mrp > raw.price ? Math.round(((mrp - raw.price) / mrp) * 100) : 0);
    const inventoryStatus: InventoryStatus =
      raw.inventoryStatus ??
      (raw.stock <= 0 ? 'out_of_stock' : raw.stock <= 12 ? 'low_stock' : 'in_stock');
    const packSize = (raw.packSize || raw.weight).trim();
    const lastUpdatedAt = raw.lastUpdatedAt || CATALOG_LAST_UPDATED;

    // Separate canonical product identity from retailer-specific sample listings
    const retailerListings: RetailerListing[] =
      raw.retailerListings && raw.retailerListings.length > 0
        ? raw.retailerListings
        : SAMPLE_RETAILERS.map((r, rIdx) => {
            const listedPrice =
              rIdx === 0 ? raw.price : Math.max(1, Math.min(mrp, Math.round(raw.price * r.priceFactor)));
            return {
              retailerId: r.id,
              retailerName: r.name,
              price: listedPrice,
              mrp,
              inventoryStatus,
              isSampleData: true,
              lastUpdatedAt,
            };
          });

    products.push({
      ...raw,
      id,
      name: normName,
      shortName: normalizeDisplayName(raw.shortName),
      brand: normBrand,
      subcategory: inferSubcategory(raw),
      packSize,
      mrp,
      discountPercent,
      barcode: raw.barcode || (raw.category !== 'Fruits & Vegetables' ? generateSampleEan13(i + 1) : undefined),
      retailerId: raw.retailerId || SAMPLE_RETAILERS[0].id,
      retailerListings,
      inventoryStatus,
      status: raw.status || 'active',
      lastUpdatedAt,
      isSampleData: true,
    });
  }

  return { products, quarantined };
}

const VALIDATED_CATALOG = normalizeAndValidateCatalog([...BASE_PRODUCTS, ...EXTENDED_PRODUCTS]);

export const PRODUCTS: Product[] = VALIDATED_CATALOG.products;
export const QUARANTINED_PRODUCTS: QuarantinedProductRecord[] = VALIDATED_CATALOG.quarantined;
export const CATALOG_RETAILERS = SAMPLE_RETAILERS;

// Historical transaction baskets used by Collaborative Filtering & FP-Growth Association Mining
export const HISTORICAL_BASKETS: Array<{ userId: string; timestamp: number; items: string[] }> = [
  { userId: 'maya', timestamp: 1730000001, items: ['greek-yogurt', 'strawberries', 'granola', 'avocados'] },
  { userId: 'maya', timestamp: 1730500001, items: ['sourdough', 'butter', 'strawberry-jam', 'cold-brew'] },
  { userId: 'maya', timestamp: 1731000001, items: ['greek-yogurt', 'avocados', 'spinach', 'oat-milk'] },
  { userId: 'maya', timestamp: 1731500001, items: ['sourdough', 'butter', 'cold-brew', 'oat-milk'] },
  { userId: 'arjun', timestamp: 1730100001, items: ['toned-milk', 'whole-wheat-bread', 'farm-eggs', 'butter'] },
  { userId: 'arjun', timestamp: 1730600001, items: ['toned-milk', 'apples', 'bananas', 'paneer'] },
  { userId: 'arjun', timestamp: 1731100001, items: ['whole-wheat-bread', 'butter', 'strawberry-jam', 'farm-eggs'] },
  { userId: 'arjun', timestamp: 1731600001, items: ['toned-milk', 'paneer', 'tomatoes', 'spinach', 'dish-soap'] },
  { userId: 'u_101', timestamp: 1730200001, items: ['whole-wheat-bread', 'butter', 'strawberry-jam', 'toned-milk'] },
  { userId: 'u_102', timestamp: 1730300001, items: ['sourdough', 'butter', 'strawberry-jam', 'avocados'] },
  { userId: 'u_103', timestamp: 1730400001, items: ['greek-yogurt', 'granola', 'strawberries', 'bananas'] },
  { userId: 'u_104', timestamp: 1730700001, items: ['cold-brew', 'oat-milk', 'sourdough', 'avocados'] },
  { userId: 'u_105', timestamp: 1730800001, items: ['toned-milk', 'whole-wheat-bread', 'farm-eggs', 'strawberry-jam'] },
  { userId: 'u_106', timestamp: 1730900001, items: ['avocados', 'spinach', 'tomatoes', 'sourdough'] },
  { userId: 'u_107', timestamp: 1731200001, items: ['full-cream-milk', 'paneer', 'tomatoes', 'spinach'] },
  { userId: 'u_108', timestamp: 1731300001, items: ['greek-yogurt', 'granola', 'roasted-almonds', 'apples'] },
  { userId: 'u_109', timestamp: 1731400001, items: ['dish-soap', 'laundry-liquid', 'aloe-handwash', 'oat-body-lotion'] },
  { userId: 'u_110', timestamp: 1731700001, items: ['cold-brew', 'oat-milk', 'granola', 'greek-yogurt'] },
  { userId: 'u_111', timestamp: 1731800001, items: ['multigrain-bread', 'butter', 'strawberry-jam', 'farm-eggs'] },
  { userId: 'u_112', timestamp: 1731900001, items: ['apples', 'bananas', 'strawberries', 'greek-yogurt'] },
  { userId: 'u_113', timestamp: 1732000001, items: ['whole-wheat-bread', 'butter', 'farm-eggs', 'toned-milk', 'strawberry-jam'] },
  { userId: 'u_114', timestamp: 1732100001, items: ['sourdough', 'avocados', 'spinach', 'farm-eggs'] },
  { userId: 'u_115', timestamp: 1732200001, items: ['green-tea', 'roasted-almonds', 'apples', 'oat-milk'] },
  { userId: 'u_116', timestamp: 1732300001, items: ['aloe-handwash', 'dish-soap', 'laundry-liquid'] },
];

export const CUSTOMER_PERSONAS: CustomerPersona[] = [
  {
    id: 'maya',
    name: 'Maya Lin',
    email: 'maya.lin@freshcart.ai',
    badge: 'Organic & Dairy Enthusiast',
    location: 'Bengaluru, 560038',
    isColdStart: false,
    initialCart: [
      { productId: 'sourdough', quantity: 1, source: 'standard' },
      { productId: 'butter', quantity: 1, source: 'standard' },
      { productId: 'avocados', quantity: 1, source: 'ai-pick' },
    ],
    initialWishlist: ['greek-yogurt', 'strawberries'],
    initialColdStartAisles: ['Fruits & Vegetables', 'Dairy & Eggs'],
    initialPrefs: {
      collaborativeFiltering: true,
      prioritiseOrganic: true,
      showAiExplanations: true,
      favouriteCategories: ['Fruits & Vegetables', 'Dairy & Eggs'],
      hybridCfWeight: 60,
      preferredLanguage: 'en-IN',
    },
    initialOrders: [
      {
        id: '#FC-8492',
        date: 'Delivered Dec 4, 2026',
        status: 'Delivered',
        items: [
          { productId: 'greek-yogurt', name: 'Organic Greek Yogurt', quantity: 1, price: 195 },
          { productId: 'avocados', name: 'Hass Organic Avocados', quantity: 1, price: 249 },
          { productId: 'spinach', name: 'Organic Baby Spinach', quantity: 2, price: 89 },
        ],
        subtotal: 622,
        discount: 40,
        deliveryFee: 0,
        total: 582,
        deliveryLocation: 'Bengaluru, 560038',
      },
      {
        id: '#FC-8310',
        date: 'Delivered Nov 26, 2026',
        status: 'Delivered',
        items: [
          { productId: 'sourdough', name: 'Artisan Sourdough', quantity: 1, price: 220 },
          { productId: 'butter', name: 'Cultured Butter', quantity: 1, price: 215 },
          { productId: 'cold-brew', name: 'Artisan Cold Brew', quantity: 1, price: 260 },
        ],
        subtotal: 695,
        discount: 45,
        deliveryFee: 0,
        total: 650,
        deliveryLocation: 'Bengaluru, 560038',
      },
    ],
  },
  {
    id: 'arjun',
    name: 'Arjun Rao',
    email: 'arjun.rao@freshcart.ai',
    badge: 'Daily Kitchen & Essentials',
    location: 'Hyderabad, 500081',
    isColdStart: false,
    initialCart: [
      { productId: 'whole-wheat-bread', quantity: 1, source: 'standard' },
      { productId: 'butter', quantity: 1, source: 'standard' },
    ],
    initialWishlist: ['toned-milk', 'paneer', 'apples'],
    initialColdStartAisles: ['Dairy & Eggs', 'Bakery', 'Household'],
    initialPrefs: {
      collaborativeFiltering: true,
      prioritiseOrganic: false,
      showAiExplanations: true,
      favouriteCategories: ['Dairy & Eggs', 'Bakery', 'Household'],
      hybridCfWeight: 65,
      preferredLanguage: 'en-IN',
    },
    initialOrders: [
      {
        id: '#FC-8411',
        date: 'Delivered Dec 2, 2026',
        status: 'Delivered',
        items: [
          { productId: 'toned-milk', name: 'Toned Milk (1L)', quantity: 2, price: 64 },
          { productId: 'whole-wheat-bread', name: 'Whole Wheat Bread', quantity: 1, price: 55 },
          { productId: 'farm-eggs', name: 'Brown Eggs (6 pack)', quantity: 2, price: 72 },
        ],
        subtotal: 327,
        discount: 20,
        deliveryFee: 29,
        total: 336,
        deliveryLocation: 'Hyderabad, 500081',
      },
    ],
  },
  {
    id: 'priya',
    name: 'Priya Nair',
    email: 'priya.nair@freshcart.ai',
    badge: 'New Customer (Cold-Start)',
    location: 'Mumbai, 400050',
    isColdStart: true,
    initialCart: [],
    initialWishlist: [],
    initialColdStartAisles: ['Beverages', 'Snacks'],
    initialPrefs: {
      collaborativeFiltering: true,
      prioritiseOrganic: true,
      showAiExplanations: true,
      favouriteCategories: ['Beverages', 'Snacks'],
      hybridCfWeight: 50,
      preferredLanguage: 'en-IN',
    },
    initialOrders: [],
  },
];

export const BUNDLE_PRODUCT_IDS = ['sourdough', 'butter', 'strawberry-jam'];

export const FREE_DELIVERY_THRESHOLD = 499;
export const STANDARD_DELIVERY_FEE = 29;
