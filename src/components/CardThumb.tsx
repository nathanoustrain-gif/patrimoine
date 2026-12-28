import { useState, type ReactNode } from "react";

/** Vignette : affiche l'icône de repli si l'image manque ou ne charge pas. */
export default function CardThumb({
  src,
  alt,
  fallback,
}: {
  src?: string;
  alt: string;
  fallback: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <>{fallback}</>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setBroken(src)} />;
}
