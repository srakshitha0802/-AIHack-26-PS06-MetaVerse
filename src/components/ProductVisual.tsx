import React, { useState } from 'react';
import { Package } from 'lucide-react';
import { Product } from '../types';
import { resolveProductPhoto } from '../data/productPhotos';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({ product, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const photoSrc = resolveProductPhoto(product);

  if (imgFailed) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-bg-light text-text-muted p-4 text-center ${className}`}
      >
        <Package className="w-7 h-7 text-fresh-green/60 mb-1.5" />
        <span className="text-xs font-semibold text-text-primary line-clamp-2">
          {product.shortName}
        </span>
        <span className="text-[11px] text-text-muted mt-0.5">{product.category}</span>
      </div>
    );
  }

  return (
    <img
      src={photoSrc}
      alt={product.name}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};
