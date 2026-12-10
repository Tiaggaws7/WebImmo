import { useState } from 'react';
import type { ImgHTMLAttributes } from 'react';
import {
  IMAGE_WIDTHS,
  hasVariants,
  optimizedSrcSet,
  optimizedUrl,
  storagePathOf,
  variantSrcSet,
} from '../lib/imageUrl';

type SmartImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'srcSet' | 'sizes'> & {
  src: string;
  alt: string;
  /** Largeur d'affichage réelle (même syntaxe que l'attribut `sizes`). */
  sizes: string;
  /** Largeurs générées ; par défaut toutes les largeurs de `/api/img`. */
  widths?: readonly number[];
};

/**
 * Image responsive AVIF → WebP → original pour les photos Firebase Storage.
 *
 * - `<picture className="contents">` : le navigateur choisit AVIF s'il le supporte, sinon WebP, et
 *   la bonne largeur d'après `sizes` (aucun octet de trop sur mobile).
 * - Photos d'annonces : la variante AVIF déjà stockée est servie directement.
 * - Replis automatiques en cas d'erreur : variante pas encore préparée →
 *   `/api/img` → URL d'origine. L'image s'affiche toujours.
 * - Les images qui ne viennent pas de Firebase Storage restent de simples <img>.
 */
export default function SmartImage({
  src,
  alt,
  sizes,
  widths = IMAGE_WIDTHS,
  onError,
  ...rest
}: SmartImageProps) {
  // Nombre d'échecs pour cette photo : repart de zéro quand `src` change.
  const [failure, setFailure] = useState({ src, count: 0 });
  const failures = failure.src === src ? failure.count : 0;
  const path = storagePathOf(src);
  const useVariants = path !== null && failures === 0 && hasVariants(path);
  const useOriginal = !path || failures >= (hasVariants(path) ? 2 : 1);

  if (useOriginal) {
    return <img src={src} alt={alt} onError={onError} {...rest} />;
  }

  // Largeur intermédiaire : valeur de repli pour les navigateurs sans `srcset`.
  const fallbackWidth = widths[Math.min(2, widths.length - 1)];

  return (
    <picture className="contents" key={`${src}-${failures}`}>
      <source
        type="image/avif"
        srcSet={useVariants ? variantSrcSet(path, widths) : optimizedSrcSet(path, 'avif', widths)}
        sizes={sizes}
      />
      <img
        src={optimizedUrl(path, fallbackWidth, 'webp')}
        srcSet={optimizedSrcSet(path, 'webp', widths)}
        sizes={sizes}
        alt={alt}
        onError={() => setFailure({ src, count: failures + 1 })}
        {...rest}
      />
    </picture>
  );
}
