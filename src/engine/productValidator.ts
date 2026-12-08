import {
  Product,
  ProductValidationCheck,
  ProductValidationInput,
  ProductValidationResult,
} from '../types';
import { PRODUCTS } from '../data/products';

export const MAX_ORDER_QUANTITY_PER_SKU = 50;
const PRODUCT_ID_REGEX = /^[a-zA-Z0-9_-]{2,80}$/;

function normalizeToken(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findAlternatives(target: Product, limit = 3): Product[] {
  return PRODUCTS.filter(
    (p) =>
      p.id !== target.id &&
      p.status === 'active' &&
      p.stock > 0 &&
      (p.subcategory === target.subcategory || p.category === target.category)
  )
    .sort((a, b) => {
      const sameSubA = a.subcategory === target.subcategory ? 1 : 0;
      const sameSubB = b.subcategory === target.subcategory ? 1 : 0;
      if (sameSubA !== sameSubB) return sameSubB - sameSubA;
      return Math.abs(a.price - target.price) - Math.abs(b.price - target.price);
    })
    .slice(0, limit);
}

/**
 * Centralized Product Validation Engine (Part 7).
 * Every AI-recommended, voice-extracted, visual-search-matched, or direct cart
 * product operation must pass through this validator before cart mutation.
 */
export function validateProductOperation(
  input: ProductValidationInput,
  catalogue: Product[] = PRODUCTS
): ProductValidationResult {
  const checks: ProductValidationCheck[] = [];

  // 1. Validate Product ID format
  const rawId = typeof input.productId === 'string' ? input.productId.trim() : '';
  if (!rawId || !PRODUCT_ID_REGEX.test(rawId)) {
    checks.push({
      check: 'product_id_format',
      passed: false,
      detail: `Invalid product ID format: "${rawId || '(empty)'}"`,
    });
    return {
      ok: false,
      code: 'INVALID_ID',
      error: 'Product identifier is missing or malformed.',
      checks,
    };
  }
  checks.push({ check: 'product_id_format', passed: true, detail: `Valid ID "${rawId}"` });

  // 2. Validate Product Identity exists in authoritative catalogue
  const product = catalogue.find((p) => p.id === rawId);
  if (!product) {
    checks.push({
      check: 'catalogue_identity',
      passed: false,
      detail: `Product "${rawId}" does not exist in the authoritative catalogue.`,
    });
    return {
      ok: false,
      code: 'NOT_FOUND',
      error: `Product "${rawId}" was not found in the FreshCart catalogue.`,
      checks,
    };
  }
  checks.push({
    check: 'catalogue_identity',
    passed: true,
    detail: `Verified canonical SKU "${product.name}"`,
  });

  // 3. Validate Active Product Status (reject inactive / quarantined products)
  if (product.status !== 'active') {
    checks.push({
      check: 'active_status',
      passed: false,
      detail: `Product status is "${product.status}" (must be "active").`,
    });
    return {
      ok: false,
      code: 'INACTIVE_PRODUCT',
      error: `${product.name} is currently inactive and unavailable for purchase.`,
      product,
      checks,
      alternatives: findAlternatives(product),
    };
  }
  checks.push({ check: 'active_status', passed: true, detail: 'Product status is active' });

  // 4. Validate Brand Consistency (when caller specifies an expected brand)
  if (input.expectedBrand && input.expectedBrand.trim().length > 0) {
    const exp = normalizeToken(input.expectedBrand);
    const actual = normalizeToken(product.brand);
    const matches = actual.includes(exp) || exp.includes(actual);
    checks.push({
      check: 'brand_consistency',
      passed: matches,
      detail: matches
        ? `Brand "${product.brand}" matches expected "${input.expectedBrand}"`
        : `Expected brand "${input.expectedBrand}", but SKU brand is "${product.brand}"`,
    });
    if (!matches) {
      return {
        ok: false,
        code: 'BRAND_MISMATCH',
        error: `Brand mismatch: expected "${input.expectedBrand}" but matched "${product.brand}".`,
        product,
        checks,
        alternatives: catalogue
          .filter(
            (p) =>
              p.status === 'active' &&
              p.stock > 0 &&
              normalizeToken(p.brand).includes(exp)
          )
          .slice(0, 3),
      };
    }
  }

  // 5. Validate Pack Size / Weight Consistency (when caller specifies an expected pack size)
  if (input.expectedPackSize && input.expectedPackSize.trim().length > 0) {
    const exp = normalizeToken(input.expectedPackSize).replace(/\s+/g, '');
    const actualW = normalizeToken(product.weight).replace(/\s+/g, '');
    const actualP = normalizeToken(product.packSize).replace(/\s+/g, '');
    const matches =
      actualW === exp ||
      actualP === exp ||
      actualW.includes(exp) ||
      exp.includes(actualW);
    checks.push({
      check: 'pack_size_consistency',
      passed: matches,
      detail: matches
        ? `Pack size "${product.packSize}" matches "${input.expectedPackSize}"`
        : `Expected pack size "${input.expectedPackSize}", but SKU is "${product.packSize}"`,
    });
    if (!matches) {
      return {
        ok: false,
        code: 'PACK_SIZE_MISMATCH',
        error: `Pack size mismatch: requested "${input.expectedPackSize}", SKU is "${product.packSize}".`,
        product,
        checks,
        alternatives: findAlternatives(product),
      };
    }
  }

  // 6. Validate Variant Consistency (optional)
  if (input.expectedVariant && input.expectedVariant.trim().length > 0) {
    const exp = normalizeToken(input.expectedVariant);
    const haystack = normalizeToken(
      `${product.name} ${product.shortName} ${product.subcategory} ${product.tags.join(' ')}`
    );
    const matches = exp.split(' ').every((tok) => haystack.includes(tok));
    checks.push({
      check: 'variant_consistency',
      passed: matches,
      detail: matches
        ? `Variant "${input.expectedVariant}" verified on SKU`
        : `Variant "${input.expectedVariant}" did not match "${product.name}"`,
    });
    if (!matches) {
      return {
        ok: false,
        code: 'BRAND_MISMATCH',
        error: `Variant "${input.expectedVariant}" does not match ${product.name}.`,
        product,
        checks,
        alternatives: findAlternatives(product),
      };
    }
  }

  // 7. Validate Authoritative Price & Price Drift Protection
  if (!Number.isFinite(product.price) || product.price <= 0 || product.price > product.mrp) {
    checks.push({
      check: 'price_integrity',
      passed: false,
      detail: `Authoritative price ₹${product.price} failed integrity check against MRP ₹${product.mrp}.`,
    });
    return {
      ok: false,
      code: 'PRICE_MISMATCH',
      error: `Pricing for ${product.name} is temporarily being verified.`,
      product,
      checks,
      alternatives: findAlternatives(product),
    };
  }
  if (typeof input.expectedPrice === 'number' && Number.isFinite(input.expectedPrice)) {
    const drift = Math.abs(product.price - input.expectedPrice);
    if (drift > 0.01) {
      checks.push({
        check: 'price_drift',
        passed: false,
        detail: `Client expected ₹${input.expectedPrice}, authoritative price is ₹${product.price}.`,
      });
      return {
        ok: false,
        code: 'PRICE_MISMATCH',
        error: `Price updated for ${product.name}: current authoritative price is ₹${product.price} (was ₹${input.expectedPrice}).`,
        product,
        authoritativePrice: product.price,
        checks,
      };
    }
  }
  checks.push({
    check: 'price_integrity',
    passed: true,
    detail: `Authoritative price ₹${product.price} (MRP ₹${product.mrp}) verified`,
  });

  // 8. Validate Customer Eligibility (basic ID sanity check)
  if (input.customerId !== undefined) {
    const cleanCust = String(input.customerId).trim();
    if (!cleanCust || cleanCust.length > 128) {
      checks.push({
        check: 'customer_eligibility',
        passed: false,
        detail: 'Invalid customer identifier.',
      });
      return {
        ok: false,
        code: 'CUSTOMER_INELIGIBLE',
        error: 'Customer session could not be verified.',
        product,
        checks,
      };
    }
  }
  checks.push({ check: 'customer_eligibility', passed: true, detail: 'Customer eligible' });

  // 9. Validate Inventory Status & Availability
  if (product.stock <= 0 || product.inventoryStatus === 'out_of_stock') {
    checks.push({
      check: 'inventory_availability',
      passed: false,
      detail: `${product.name} is out of stock (stock=${product.stock}).`,
    });
    return {
      ok: false,
      code: 'OUT_OF_STOCK',
      error: `${product.name} is currently out of stock and cannot be added to your cart.`,
      product,
      authoritativePrice: product.price,
      checks,
      alternatives: findAlternatives(product),
    };
  }
  checks.push({
    check: 'inventory_availability',
    passed: true,
    detail: `Inventory "${product.inventoryStatus}" (${product.stock} available)`,
  });

  // 10. Validate Quantity & Per-SKU Quantity Caps
  const requestedRaw = input.requestedQuantity ?? 1;
  const qty = Math.floor(Number(requestedRaw));
  if (!Number.isFinite(Number(requestedRaw)) || qty < 1 || Number(requestedRaw) !== qty) {
    checks.push({
      check: 'quantity_validity',
      passed: false,
      detail: `Quantity "${requestedRaw}" must be a positive integer >= 1.`,
    });
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      error: `Invalid quantity (${requestedRaw}). Quantity must be a whole number of at least 1.`,
      product,
      authoritativePrice: product.price,
      checks,
    };
  }

  const existingQty = Math.max(0, Math.floor(Number(input.existingCartQuantity || 0)));
  const totalQty = existingQty + qty;

  if (totalQty > MAX_ORDER_QUANTITY_PER_SKU) {
    checks.push({
      check: 'quantity_limit',
      passed: false,
      detail: `Requested total ${totalQty} exceeds per-SKU order limit (${MAX_ORDER_QUANTITY_PER_SKU}).`,
    });
    return {
      ok: false,
      code: 'QUANTITY_LIMIT_EXCEEDED',
      error: `Maximum ${MAX_ORDER_QUANTITY_PER_SKU} units per item allowed per order for ${product.name}.`,
      product,
      authoritativePrice: product.price,
      checks,
    };
  }

  if (totalQty > product.stock) {
    checks.push({
      check: 'stock_sufficiency',
      passed: false,
      detail: `Requested total ${totalQty} exceeds available stock ${product.stock}.`,
    });
    return {
      ok: false,
      code: 'INSUFFICIENT_STOCK',
      error: `Only ${product.stock} unit(s) of ${product.name} are available in stock (requested total: ${totalQty}).`,
      product,
      authoritativePrice: product.price,
      checks,
      alternatives: findAlternatives(product),
    };
  }

  checks.push({
    check: 'quantity_and_stock',
    passed: true,
    detail: `Quantity ${qty} (cart total ${totalQty}) within stock ${product.stock} & cap ${MAX_ORDER_QUANTITY_PER_SKU}`,
  });

  return {
    ok: true,
    code: 'VALID',
    product,
    authoritativePrice: product.price,
    validatedQuantity: qty,
    checks,
  };
}
