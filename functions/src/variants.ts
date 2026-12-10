import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import sharp from "sharp";
import { transform } from "./img";

/**
 * Variantes d'images fabriquées une seule fois et stockées dans Storage.
 *
 * `/api/img` convertit à la demande : tant qu'une variante n'est pas dans le
 * cache du CDN (propre à chaque point du réseau, vidé à chaque déploiement), le
 * visiteur attend 1 à 3 s par photo. Ici, chaque photo d'annonce est déclinée
 * en AVIF une fois pour toutes dans `houses/variants/`, et le site charge ces
 * fichiers directement (voir `src/lib/imageUrl.ts`).
 *
 *   POST /api/variants  (jeton Firebase de l'administration obligatoire)
 *
 * Le panneau d'administration l'appelle à la connexion et après chaque
 * enregistrement d'un bien. La fonction ne reçoit aucun chemin : elle ne traite
 * que les photos des annonces, et seulement les variantes manquantes. Elle
 * s'arrête avant l'expiration et indique ce qu'il reste : on la rappelle.
 */

const BUCKET = "webimmo-6189a.firebasestorage.app";
/** Doit rester identique à `VARIANT_WIDTHS` dans `src/lib/imageUrl.ts`. */
export const VARIANT_WIDTHS = [320, 640, 960, 1280, 1600];
const SOURCE_PREFIX = "houses/";
const VARIANT_PREFIX = "houses/variants/";
/** Laisse de la marge sous les 60 s accordées par Firebase Hosting à une requête. */
const TIME_BUDGET_MS = 30_000;

/** Doit rester identique à `variantPath` dans `src/lib/imageUrl.ts`. */
export function variantPath(sourcePath: string, width: number): string {
  return `${VARIANT_PREFIX}${sourcePath.slice(SOURCE_PREFIX.length)}/${width}.avif`;
}

/** Chemin Storage d'une URL de téléchargement d'une photo d'annonce, ou `null`. */
export function sourcePathOf(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const match = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?#]+)/.exec(url);
  if (!match) return null;
  try {
    const path = decodeURIComponent(match[1]);
    return path.startsWith(SOURCE_PREFIX) && !path.startsWith(VARIANT_PREFIX) ? path : null;
  } catch {
    return null;
  }
}

/** Toutes les photos référencées par les annonces (galerie, principale, miniature). */
async function listingPhotoPaths(): Promise<string[]> {
  const snapshot = await admin.firestore().collection("houses").get();
  const paths = new Set<string>();
  for (const document of snapshot.docs) {
    const data = document.data();
    const images: unknown[] = Array.isArray(data.images) ? data.images : [];
    for (const url of [...images, data.principalImage, data.thumbnailImage]) {
      const path = sourcePathOf(url);
      if (path) paths.add(path);
    }
  }
  return [...paths];
}

type Bucket = ReturnType<ReturnType<typeof admin.storage>["bucket"]>;

/** Fabrique et enregistre les variantes manquantes d'une photo. */
async function buildVariants(bucket: Bucket, path: string, widths: number[]): Promise<void> {
  const [source] = await bucket.file(path).download();
  for (const width of widths) {
    const output = await transform(source, width, "avif", 60);
    await bucket.file(variantPath(path, width)).save(output, {
      resumable: false,
      metadata: { contentType: "image/avif", cacheControl: "public, max-age=31536000, immutable" },
    });
  }
}

export async function prepareMissingVariants(
  bucket: Bucket,
  paths: string[],
  deadline: number,
): Promise<{ total: number; prepared: number; failed: number; remaining: number }> {
  const [files] = await bucket.getFiles({ prefix: VARIANT_PREFIX });
  const existing = new Set(files.map((file) => file.name));
  const queue = paths
    .map((path) => ({
      path,
      widths: VARIANT_WIDTHS.filter((width) => !existing.has(variantPath(path, width))),
    }))
    .filter((job) => job.widths.length > 0);

  let prepared = 0;
  let failed = 0;
  // Une photo à la fois : l'encodage AVIF est gourmand en mémoire.
  for (const job of queue) {
    if (Date.now() >= deadline) break;
    try {
      await buildVariants(bucket, job.path, job.widths);
      prepared++;
    } catch (error) {
      failed++;
      logger.error("variants: photo non préparée", { path: job.path, error });
    }
  }

  return { total: paths.length, prepared, failed, remaining: queue.length - prepared - failed };
}

export const prepareVariants = onRequest(
  {
    region: "us-central1",
    memory: "2GiB",
    cpu: 2,
    concurrency: 1,
    maxInstances: 2,
    timeoutSeconds: 120,
    cors: false,
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.set("Allow", "POST");
      res.status(405).json({ error: "Méthode non autorisée" });
      return;
    }

    const tokenMatch = /^Bearer\s+(.+)$/i.exec(req.get("authorization") || "");
    if (!tokenMatch) {
      res.status(401).json({ error: "Authentification requise" });
      return;
    }

    try {
      const decoded = await admin.auth().verifyIdToken(tokenMatch[1]);
      const allowedEmails = (process.env.ADMIN_EMAILS || "")
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean);
      if (allowedEmails.length > 0 && !allowedEmails.includes((decoded.email || "").toLowerCase())) {
        res.status(403).json({ error: "Accès réservé à l'administration" });
        return;
      }
    } catch {
      res.status(401).json({ error: "Session expirée" });
      return;
    }

    try {
      // Sans cela, libvips garde des images en mémoire d'une photo à l'autre.
      sharp.cache(false);
      const result = await prepareMissingVariants(
        admin.storage().bucket(BUCKET),
        await listingPhotoPaths(),
        Date.now() + TIME_BUDGET_MS,
      );
      res.set("Cache-Control", "no-store");
      res.status(200).json(result);
    } catch (error) {
      logger.error("variants: échec", { error });
      res.status(500).json({ error: "Erreur de traitement" });
    }
  },
);
