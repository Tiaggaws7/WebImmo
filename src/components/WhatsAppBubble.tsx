import WhatsAppIcon from './WhatsAppIcon';

const WhatsAppBubble = () => {
  const phoneNumber = "590690590565"; // +590 690 590 565 sans le +
  const message = "Bonjour Elise, je vous contacte depuis votre site web.";
  const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={whatsappUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Contacter sur WhatsApp"
      className="fixed bottom-5 right-5 z-50 group"
    >
      <div className="flex items-center justify-center w-16 h-16 rounded-full bg-green-500 shadow-[0_8px_30px_rgba(37,211,102,0.4)] hover:bg-green-600 hover:scale-105 active:scale-95 transition-all duration-300">
          <WhatsAppIcon className="w-8 h-8 text-white" />
      </div>
    </a>
  );
};

export default WhatsAppBubble;
