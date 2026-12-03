import { useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Phone, X } from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';

type WhatsAppQrPanelProps = {
  id: string;
  whatsappUrl: string;
  phoneHref: string;
  phoneLabel: string;
  onClose: () => void;
  /** Bulle WhatsApp : un clic dessus ne doit pas compter comme « clic à côté ». */
  anchorRef: React.RefObject<HTMLElement>;
};

/**
 * Panneau affiché sur ordinateur à la place de WhatsApp Web (souvent non
 * connecté) : QR code à scanner avec le téléphone + numéro d'Elise.
 * Chargé à la demande pour ne pas alourdir le site (lib QR code).
 */
export default function WhatsAppQrPanel({
  id,
  whatsappUrl,
  phoneHref,
  phoneLabel,
  onClose,
  anchorRef,
}: WhatsAppQrPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onClose, anchorRef]);

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      className="fixed bottom-24 right-5 z-50 w-[300px] bg-white rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.25)] border border-gray-100 p-5 outline-none animate-card-in"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <h2 id={`${id}-title`} className="flex items-center gap-2 text-base font-bold text-gray-900">
          <WhatsAppIcon className="w-5 h-5 text-[#25D366]" />
          Écrivez-moi sur WhatsApp
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="-mt-1 -mr-1 p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-sm text-gray-600 mb-4">
        Scannez ce QR code avec l’appareil photo de votre téléphone : la conversation s’ouvre directement
        dans WhatsApp.
      </p>

      <div className="flex justify-center mb-4">
        <div className="p-3 bg-white border border-gray-200 rounded-xl">
          <QRCodeSVG value={whatsappUrl} size={168} level="M" aria-label="QR code WhatsApp" />
        </div>
      </div>

      <div className="border-t border-gray-100 pt-3 text-center">
        <p className="text-xs text-gray-500">Ou appelez-moi au</p>
        <a
          href={phoneHref}
          className="inline-flex items-center gap-1.5 mt-0.5 text-lg font-extrabold text-gray-900 hover:text-primary transition-colors"
        >
          <Phone className="w-4 h-4" />
          {phoneLabel}
        </a>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-track="whatsapp_click"
          data-method="web"
          className="block mt-2 text-xs text-gray-400 hover:text-gray-700 underline underline-offset-2"
        >
          Ouvrir WhatsApp sur cet ordinateur
        </a>
      </div>
    </div>
  );
}
