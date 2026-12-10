import { auth } from '../firebase-config';

/**
 * Demande à `/api/variants` de fabriquer les versions manquantes des photos des
 * annonces, jusqu'à ce qu'il n'en reste plus (voir `functions/src/variants.ts`).
 */
export async function prepareImages(onProgress: (remaining: number) => void): Promise<void> {
  let errors = 0;
  for (;;) {
    const user = auth.currentUser;
    if (!user) return;

    const response = await fetch('/api/variants', {
      method: 'POST',
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
    });
    if (!response.ok) {
      // Panne passagère (serveur occupé, redémarrage) : le travail déjà fait
      // est conservé, on réessaie quelques fois avant d'abandonner.
      if (response.status < 429 || ++errors > 3) {
        throw new Error(`/api/variants a répondu ${response.status}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
      continue;
    }
    errors = 0;

    const { prepared, failed, remaining } = (await response.json()) as {
      prepared: number;
      failed: number;
      remaining: number;
    };
    onProgress(remaining);
    // `prepared === 0` : plus rien n'avance, inutile de boucler.
    if (remaining === 0 || prepared === 0) {
      if (failed > 0 || remaining > 0) throw new Error(`${failed + remaining} photo(s) non préparée(s)`);
      return;
    }
  }
}
