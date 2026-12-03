import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import ProfilePicture from './ProfilePicture';
import QuickEstimateForm from './QuickEstimateForm';
import { markPopupDismissed } from '../lib/quickEstimate';
import { trackEvent } from '../lib/tracking';

/**
 * Pop-up « estimer / vendre mon bien » : bas de l'écran sur mobile,
 * centré sur ordinateur. Fermeture : croix, Échap ou clic à côté.
 */
export default function EstimatePopup({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const submittedRef = useRef(false);

  const close = () => {
    if (!submittedRef.current) {
      markPopupDismissed();
      trackEvent('estimate_popup_closed');
    }
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    trackEvent('estimate_popup_shown');
    // Focus sur la fenêtre (et non un champ) : pas de clavier imposé sur mobile.
    dialogRef.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-6">
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px] animate-fade-in"
        onClick={close}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="estimate-popup-title"
        tabIndex={-1}
        className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl outline-none animate-popup-in max-h-[92dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={close}
          aria-label="Fermer"
          className="absolute top-3 right-3 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="px-6 pt-7 pb-6 sm:px-8 sm:pt-8 sm:pb-7">
          <div className="flex items-center gap-4 mb-5 pr-8">
            <div className="relative shrink-0">
              <ProfilePicture
                sizes="64px"
                priority
                className="w-16 h-16 rounded-full object-cover object-top ring-4 ring-red-50"
              />
            </div>
            <div>
              <h2 id="estimate-popup-title" className="text-xl font-extrabold text-gray-900 leading-tight">
                {submitted ? 'À très vite !' : 'Vous souhaitez vendre ou estimer votre bien ?'}
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                Elise BUIL, votre conseillère en Guadeloupe
              </p>
            </div>
          </div>

          {!submitted && (
            <p className="text-sm text-gray-600 mb-4">
              Laissez vos coordonnées : je vous recontacte personnellement sous 24&nbsp;h.
            </p>
          )}

          <QuickEstimateForm
            form="estimation_popup"
            onSubmitted={() => {
              submittedRef.current = true;
              setSubmitted(true);
            }}
          />
        </div>
      </div>
    </div>
  );
}
