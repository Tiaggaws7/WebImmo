/**
 * URLs d'images optimisées.
 *
 * Les photos des annonces vivent dans Firebase Storage, qui ne sait ni
 * redimensionner ni convertir et les sert en `private, max-age=0` (jusqu'à
 * 1,4 Mo en JPEG pour une carte de 400 px). La fonction `/api/img` (voir
 * `functions/src/img.ts`) reprend le contrat de l'API d'images de Contentful :
 * `?w=` largeur, `?fm=` format, `?q=` qualité, avec un cache immuable d'un an.
 *
 * Les URL qui ne viennent pas de Firebase Storage (images locales, autre CDN)
 * sont renvoyées telles quelles.
 */

export type ImageFormat = 'avif' | 'webp' | 'jpeg';

/** Doit rester identique à `ALLOWED_WIDTHS` dans `functions/src/img.ts`. */
export const IMAGE_WIDTHS = [320, 480, 640, 800, 960, 1280, 1600, 2000] as const;

const STORAGE_URL = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?#]+)/;

/** Chemin Storage (`houses/…`) d'une URL de téléchargement, ou `null`. */
export function storagePathOf(url: string): string | null {
  const match = STORAGE_URL.exec(url);
  if (!match) return null;
  try {
    const path = decodeURIComponent(match[1]);
    // Seuls ces dossiers sont servis par `/api/img`.
    return path.startsWith('houses/') || path.startsWith('settings/') ? path : null;
  } catch {
    return null;
  }
}

export function optimizedUrl(path: string, width: number, format: ImageFormat, quality?: number): string {
  const params = new URLSearchParams({ p: path, w: String(width), fm: format });
  if (quality) params.set('q', String(quality));
  return `/api/img?${params.toString()}`;
}

/** `srcset` d'un format pour les largeurs demandées. */
export function optimizedSrcSet(
  path: string,
  format: ImageFormat,
  widths: readonly number[] = IMAGE_WIDTHS,
): string {
  return widths.map((width) => `${optimizedUrl(path, width, format)} ${width}w`).join(', ');
}

/**
 * Variantes AVIF des photos d'annonces, fabriquées une fois pour toutes dans
 * Storage (voir `functions/src/variants.ts`) : aucune conversion à attendre.
 * Les largeurs et le chemin doivent rester identiques à ceux de la fonction.
 */
export const VARIANT_WIDTHS = [320, 640, 960, 1280, 1600] as const;

const VARIANT_BASE = 'https://firebasestorage.googleapis.com/v0/b/webimmo-6189a.firebasestorage.app/o/';

export function hasVariants(path: string): boolean {
  return path.startsWith('houses/') && !path.startsWith('houses/variants/');
}

export function variantPath(path: string, width: number): string {
  return `houses/variants/${path.slice('houses/'.length)}/${width}.avif`;
}

/** `srcset` des variantes stockées, limité aux largeurs voulues quand c'est possible. */
export function variantSrcSet(path: string, widths: readonly number[] = VARIANT_WIDTHS): string {
  const wanted = VARIANT_WIDTHS.filter((width) => widths.includes(width));
  // Demande précise (miniatures) : on la respecte ; sinon toutes les variantes.
  const list = widths.every((width) => (VARIANT_WIDTHS as readonly number[]).includes(width))
    ? wanted
    : VARIANT_WIDTHS;
  return list
    .map((width) => `${VARIANT_BASE}${encodeURIComponent(variantPath(path, width))}?alt=media ${width}w`)
    .join(', ');
}

/** `srcset` AVIF que `<SmartImage>` demandera en premier (pour les préchargements). */
export function preferredAvifSrcSet(path: string): string {
  return hasVariants(path) ? variantSrcSet(path) : optimizedSrcSet(path, 'avif');
}

/** Largeurs réellement demandées par les cartes et la fiche selon l'écran. */
const WARM_WIDTHS = [480, 640, 800, 960, 1280] as const;

/**
 * Préchauffe le cache de `/api/img` pour une photo qui n'a pas de variantes
 * stockées (image d'accueil). À appeler juste après un téléversement depuis l'administration (sans attendre).
 */
export function warmImage(url: string): void {
  const path = storagePathOf(url);
  if (!path) return;
  for (const width of WARM_WIDTHS) {
    void fetch(optimizedUrl(path, width, 'avif'), { priority: 'low' } as RequestInit).catch(() => {});
  }
}
