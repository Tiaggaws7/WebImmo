import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import WhatsAppIcon from './WhatsAppIcon';

const PHONE_NUMBER = '590690590565'; // +590 690 590 565 sans le +
const PHONE_LABEL = '+590 690 590 565';
const MESSAGE = 'Bonjour Elise, je vous contacte depuis votre site web.';
const WHATSAPP_URL = `https://wa.me/${PHONE_NUMBER}?text=${encodeURIComponent(MESSAGE)}`;
const PANEL_ID = 'whatsapp-qr-panel';

const loadPanel = () => import('./WhatsAppQrPanel');
const WhatsAppQrPanel = lazy(loadPanel);

/** Ordinateur = souris (survol + pointeur précis) ; téléphone et tablette = tactile. */
const DESKTOP_QUERY = '(hover: hover) and (pointer: fine)';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DESKTOP_QUERY).matches
      : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(DESKTOP_QUERY);
    const update = () => setIsDesktop(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return isDesktop;
}

/**
 * Bulle WhatsApp.
 * - Téléphone / tablette : ouvre directement la conversation WhatsApp.
 * - Ordinateur : WhatsApp Web demande d'être déjà connecté et fait abandonner
 *   beaucoup de visiteurs ; on affiche plutôt un QR code à scanner avec le
 *   téléphone et le numéro d'Elise.
 *
 * Statistiques (`whatsapp_click`, champ `method`) : `whatsapp` = application
 * ouverte, `qr` = QR code affiché, `web` = WhatsApp Web ouvert depuis le panneau.
 */
const WhatsAppBubble = () => {
  const isDesktop = useIsDesktop();
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const bubbleRef = useRef<HTMLAnchorElement>(null);
  const closePanel = useCallback(() => setIsPanelOpen(false), []);

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isDesktop) return; // lien normal : l'application WhatsApp s'ouvre
    event.preventDefault();
    setIsPanelOpen((open) => !open);
  };

  return (
    <>
      <a
        ref={bubbleRef}
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleClick}
        // Préchargement du panneau au survol : il s'affiche sans délai au clic.
        onMouseEnter={isDesktop ? () => void loadPanel() : undefined}
        aria-label="Contacter sur WhatsApp"
        aria-expanded={isDesktop ? isPanelOpen : undefined}
        aria-controls={isDesktop ? PANEL_ID : undefined}
        // Suivi explicite : application ouverte (mobile) ou QR code affiché
        // (ordinateur). Refermer le panneau n'est pas compté.
        data-track={isDesktop && isPanelOpen ? 'off' : 'whatsapp_click'}
        data-method={isDesktop ? 'qr' : 'whatsapp'}
        className="fixed bottom-5 right-5 z-50 group"
      >
        <div className="flex items-center justify-center w-16 h-16 rounded-full bg-green-500 shadow-[0_8px_30px_rgba(37,211,102,0.4)] hover:bg-green-600 hover:scale-105 active:scale-95 transition-all duration-300">
          <WhatsAppIcon className="w-8 h-8 text-white" />
        </div>
      </a>

      {isDesktop && isPanelOpen && (
        <Suspense fallback={null}>
          <WhatsAppQrPanel
            id={PANEL_ID}
            whatsappUrl={WHATSAPP_URL}
            phoneHref={`tel:+${PHONE_NUMBER}`}
            phoneLabel={PHONE_LABEL}
            onClose={closePanel}
            anchorRef={bubbleRef}
          />
        </Suspense>
      )}
    </>
  );
};

export default WhatsAppBubble;
