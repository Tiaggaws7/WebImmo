import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { shouldShowEstimatePopup } from '../lib/quickEstimate';

const EstimatePopup = lazy(() => import('./EstimatePopup'));

/** Délai avant l'apparition du pop-up (temps passé sur le site). */
const POPUP_DELAY_MS = 12_000;
/** Pages où le pop-up ne doit pas apparaître (déjà un formulaire, ou admin). */
const EXCLUDED_PATHS = ['/Gestion', '/Estimation', '/Vendre'];

/**
 * Affiche le pop-up « estimer / vendre » une fois par visite, après
 * POPUP_DELAY_MS, sauf si le visiteur l'a fermé récemment, a déjà envoyé sa
 * demande, ou est en train de remplir un formulaire.
 */
export default function EstimatePopupTrigger() {
  const { pathname } = useLocation();
  const [delayElapsed, setDelayElapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDelayElapsed(true), POPUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!delayElapsed || open || done) return;
    if (EXCLUDED_PATHS.includes(pathname)) return;

    let timer = 0;
    const tryOpen = () => {
      if (!shouldShowEstimatePopup()) {
        setDone(true);
        return;
      }
      // Le visiteur écrit dans un champ (recherche, contact…) : on attend.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) {
        timer = window.setTimeout(tryOpen, 5000);
        return;
      }
      setOpen(true);
    };
    tryOpen();
    return () => window.clearTimeout(timer);
  }, [delayElapsed, open, done, pathname]);

  if (!open || done) return null;

  return (
    <Suspense fallback={null}>
      <EstimatePopup
        onClose={() => {
          setOpen(false);
          setDone(true);
        }}
      />
    </Suspense>
  );
}
