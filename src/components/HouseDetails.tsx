import type React from "react"
import ReactMarkdown from 'react-markdown';
import { useEffect, useState, useRef } from "react"
import { useParams, Link } from "react-router-dom"
import {
  ChevronLeft, ChevronRight, MapPin,
  Ruler, Bed, Bath, DoorOpen, Mail, X, Grid,
  Share2, Facebook, Twitter, Linkedin, Instagram, MessageCircle, Download, Link as LinkIcon, Home as HomeIcon
} from "lucide-react"
import { QRCodeCanvas } from 'qrcode.react';
import { fetchHouse, fetchHouses } from "../lib/firestoreRest"
import type { House } from "../types"
import { getListingCoverImage } from "../lib/coverImage"
import { trackEvent } from "../lib/tracking"
import ProfilePicture from './ProfilePicture'
import SmartImage from './SmartImage'
import { preferredAvifSrcSet, storagePathOf } from '../lib/imageUrl'
import { Helmet } from "react-helmet-async"

const HouseDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const [house, setHouse] = useState<House | null>(null)
  const [similarHouses, setSimilarHouses] = useState<House[]>([])

  // Lightbox & Image states
  const [activeImageIndex, setActiveImageIndex] = useState(0)
  const [isGalleryOpen, setIsGalleryOpen] = useState(false)
  const preloadedRef = useRef<Set<string>>(new Set())
  const trackedHouseRef = useRef<string>('')

  // Swipe states
  const [touchStart, setTouchStart] = useState<number | null>(null)
  const [touchEnd, setTouchEnd] = useState<number | null>(null)
  const minSwipeDistance = 50

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null)
    setTouchStart(e.targetTouches[0].clientX)
  }

  const onTouchMove = (e: React.TouchEvent) => setTouchEnd(e.targetTouches[0].clientX)

  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return
    const distance = touchStart - touchEnd
    const isLeftSwipe = distance > minSwipeDistance
    const isRightSwipe = distance < -minSwipeDistance
    if (isLeftSwipe) {
      handleNextImage()
    }
    if (isRightSwipe) {
      handlePrevImage()
    }
  }

  // Share states
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)
  const [copySuccessMessage, setCopySuccessMessage] = useState("")

  useEffect(() => {
    const fetchHouseData = async () => {
      if (!id) return
      window.scrollTo(0, 0);
      const houseData = await fetchHouse(id)

      if (houseData) {
        setHouse(houseData)
        if (trackedHouseRef.current !== id) {
          trackedHouseRef.current = id
          trackEvent('listing_view', {
            houseId: id,
            houseTitle: houseData.title,
            price: houseData.price,
            location: houseData.location,
          })
        }
        // Trouver l'index de l'image principale
        const principalIndex = houseData.images.indexOf(houseData.principalImage)
        setActiveImageIndex(principalIndex >= 0 ? principalIndex : 0)

        // Fetch similar properties (same location or just recent)
        const similarData = (await fetchHouses())
          .filter(h => h.id !== id && ['disponible', 'sous offre'].includes(h.condition))
          .slice(0, 3)
        setSimilarHouses(similarData)
      } else {
        setHouse(null)
      }
    }

    fetchHouseData()
  }, [id])

  // Galerie plein écran : on précharge seulement les 2 photos suivantes, dans la
  // variante optimisée que <SmartImage> demandera (même srcset/sizes). Avant, TOUTES
  // les photos d'origine (jusqu'à 1,4 Mo chacune) étaient téléchargées dès l'ouverture
  // de la fiche, en concurrence avec la photo principale (LCP) et sur mobile.
  useEffect(() => {
    if (!house || !isGalleryOpen || house.images.length <= 1) return;

    let cancelled = false;
    const total = house.images.length;

    const preloadNext = async () => {
      for (let offset = 1; offset <= Math.min(2, total - 1); offset++) {
        if (cancelled) break;
        const url = house.images[(activeImageIndex + offset) % total];
        if (preloadedRef.current.has(url)) continue;
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => { preloadedRef.current.add(url); resolve(); };
          img.onerror = () => resolve();
          const path = storagePathOf(url);
          if (path) {
            img.sizes = '100vw';
            img.srcset = preferredAvifSrcSet(path);
          }
          img.src = url;
        });
      }
    };

    void preloadNext();
    return () => { cancelled = true; };
  }, [house, activeImageIndex, isGalleryOpen])

  const handleNextImage = () => {
    if (house) setActiveImageIndex((prev) => (prev + 1) % house.images.length)
  }

  const handlePrevImage = () => {
    if (house) setActiveImageIndex((prev) => (prev - 1 + house.images.length) % house.images.length)
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isGalleryOpen) return;
      if (e.key === 'Escape') closeGallery();
      if (e.key === 'ArrowRight') handleNextImage();
      if (e.key === 'ArrowLeft') handlePrevImage();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGalleryOpen, house]);

  const openGallery = (index: number) => {
    trackEvent('gallery_open', { houseId: id, imageIndex: index })
    setActiveImageIndex(index)
    setIsGalleryOpen(true)
    document.body.style.overflow = 'hidden'
  }

  const closeGallery = () => {
    setIsGalleryOpen(false)
    document.body.style.overflow = 'auto'
  }

  const generateShareText = () => {
    if (!house) return window.location.href;
    const priceText = (() => {
      const cleanPrice = house.price.replace(/[^0-9.-]+/g, "")
      const numericPrice = Number(cleanPrice)
      return !isNaN(numericPrice) ? numericPrice.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 0 }) : house.price
    })();
    // On enlève l'URL du texte généré car le système l'ajoute automatiquement après, ce qui causait le doublon.
    return `🏡 À Vendre : ${house.title}\n📍 ${house.location}\n📏 ${house.size}m² - 🛏️ ${house.bedrooms} ch\n💰 ${priceText}`;
  }

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareTitle = house ? `${house.title} | Immobilier Guadeloupe` : 'Découvrez ce bien';

    if (navigator.share) {
      trackEvent('share', { houseId: id, method: 'native' })
      try {
        await navigator.share({
          title: shareTitle,
          // Un texte très court permet au téléphone (WhatsApp/iMessage) de générer la vraie "Rich Card" visuelle !
          text: `Découvrez cette propriété à ${house?.location} 👇`,
          url: shareUrl
        });
      } catch (err) {
        console.log("Erreur lors du partage (ou partage annulé):", err);
      }
      // Sur mobile, on ne montre jamais le modal custom (le système natif suffit)
      return;
    }

    // Fallback: Open modal
    trackEvent('share', { houseId: id, method: 'modal' })
    setIsShareModalOpen(true);
    document.body.style.overflow = 'hidden';
  }

  const closeShareModal = () => {
    setIsShareModalOpen(false);
    setCopySuccessMessage("");
    document.body.style.overflow = 'auto';
  }

  const copyToClipboard = (text: string, platform: string) => {
    navigator.clipboard.writeText(text).then(() => {
      trackEvent('share', { houseId: id, method: platform })
      setCopySuccessMessage(`Lien copié pour ${platform} !`);
      setTimeout(() => setCopySuccessMessage(""), 3000);
    }).catch(err => {
      console.error('Failed to copy: ', err);
    });
  }

  const handleDownloadQR = () => {
    const canvas = document.getElementById("qr-code-canvas") as HTMLCanvasElement;
    if (canvas) {
      trackEvent('qr_download', { houseId: id })
      const pngUrl = canvas.toDataURL("image/png").replace("image/png", "image/octet-stream");
      const downloadLink = document.createElement("a");
      downloadLink.href = pngUrl;
      downloadLink.download = `QR_${house?.title.replace(/\s+/g, '_') || 'Propriété'}.png`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
    }
  };

  if (!house) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-8">
        <div className="max-w-7xl mx-auto animate-pulse">
          {/* Top Bar Skeleton */}
          <div className="flex justify-between items-center mb-6">
            <div className="h-6 bg-slate-200 rounded-lg w-32" />
            <div className="h-10 bg-slate-200 rounded-xl w-40" />
          </div>

          {/* Hero Gallery Image Skeleton */}
          <div className="w-full h-[350px] md:h-[550px] bg-slate-900/90 rounded-2xl mb-8 flex items-center justify-center relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-tr from-slate-900 via-slate-800 to-slate-900" />
            <HomeIcon className="w-16 h-16 text-slate-700/50 relative z-10" />
          </div>

          {/* Details Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <div className="h-10 bg-slate-200 rounded-xl w-3/4" />
              <div className="h-6 bg-slate-200 rounded-lg w-1/2" />
              <div className="grid grid-cols-3 gap-4 pt-4">
                <div className="h-20 bg-slate-200 rounded-xl" />
                <div className="h-20 bg-slate-200 rounded-xl" />
                <div className="h-20 bg-slate-200 rounded-xl" />
              </div>
              <div className="space-y-3 pt-6">
                <div className="h-4 bg-slate-200 rounded w-full" />
                <div className="h-4 bg-slate-200 rounded w-5/6" />
                <div className="h-4 bg-slate-200 rounded w-4/6" />
              </div>
            </div>
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 h-96 space-y-4">
              <div className="h-8 bg-slate-200 rounded-lg w-2/3" />
              <div className="h-12 bg-slate-200 rounded-xl w-full" />
              <div className="h-12 bg-slate-200 rounded-xl w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 p-4 md:p-8">
      <Helmet>
        <title>{house ? `${house.title} | Maison à vendre en Guadeloupe` : "Détails du bien | Immobilier Guadeloupe"}</title>
        <meta name="description" content={house ? `Découvrez cette propriété à ${house.location} : ${house.size} m², ${house.rooms} pièces, ${house.bedrooms} chambres. Prix : ${house.price}. Contactez-nous pour plus d'infos !` : "Trouvez la maison de vos rêves en Guadeloupe avec nos annonces immobilières exclusives."} />
        <meta name="keywords" content="maison à vendre Guadeloupe, immobilier Guadeloupe, achat maison, maison avec piscine, annonces immobilières" />
        <meta name="author" content="Elise Buil" />
        <link rel="canonical" href={house ? `https://elisebuilimmobilierguadeloupe.com/Acheter/${house.id}` : "https://elisebuilimmobilierguadeloupe.com/Acheter"} />
      </Helmet>
      {/* Lightbox Gallery Modal */}
      {isGalleryOpen && house && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col">
          <div className="p-4 flex justify-between items-center text-white">
            <span className="text-sm font-medium">{activeImageIndex + 1} / {house.images.length}</span>
            <button onClick={closeGallery} className="p-2 hover:bg-white/10 rounded-full transition-colors">
              <X className="w-8 h-8" />
            </button>
          </div>

          <div
            className="flex-1 relative flex items-center justify-center p-4 min-h-0"
            onClick={closeGallery}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            <button
              onClick={(e) => { e.stopPropagation(); handlePrevImage(); }}
              className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 text-white p-3 hover:bg-white/10 rounded-full transition-all z-10"
            >
              <ChevronLeft className="w-10 h-10" />
            </button>

            <SmartImage
              key={activeImageIndex}
              src={house.images[activeImageIndex]}
              sizes="100vw"
              alt={`${house.title} - Image ${activeImageIndex + 1}`}
              className="max-w-full max-h-full object-contain pointer-events-none select-none"
              onClick={(e) => e.stopPropagation()}
            />

            <button
              onClick={(e) => { e.stopPropagation(); handleNextImage(); }}
              className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 text-white p-3 hover:bg-white/10 rounded-full transition-all z-10"
            >
              <ChevronRight className="w-10 h-10" />
            </button>
          </div>

          {/* Thumbnails strip - Minimalist flow without overlap */}
          <div className="py-2 px-4 flex justify-center bg-black/20 group/miniatures border-t border-white/5">
            <div className="flex gap-2 overflow-x-auto no-scrollbar py-1 max-w-full">
              {house.images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`relative flex-shrink-0 w-12 md:w-16 h-8 md:h-12 rounded-sm overflow-hidden transition-all duration-300 ${idx === activeImageIndex
                    ? 'ring-1 ring-white/60 opacity-100 scale-105'
                    : 'opacity-20 group-hover/miniatures:opacity-40 hover:!opacity-100'
                    }`}
                >
                  <SmartImage src={img} sizes="64px" widths={[320]} alt={`Thumbnail ${idx + 1}`} width={64} height={48} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {isShareModalOpen && house && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden relative" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <Share2 className="w-5 h-5 text-primary" />
                Partager ce bien
              </h3>
              <button onClick={closeShareModal} className="p-2 text-gray-400 hover:text-red-500 hover:bg-gray-100 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {copySuccessMessage && (
                <div className="mb-4 p-3 bg-green-50 text-green-700 text-sm font-semibold rounded-lg flex items-center justify-center animate-in fade-in slide-in-from-top-2">
                  {copySuccessMessage}
                </div>
              )}

              <div className="grid grid-cols-4 gap-4 mb-6">
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex flex-col items-center gap-2 text-blue-600 hover:text-blue-700 hover:scale-105 transition-all group"
                  title="Partager sur Facebook"
                >
                  <div className="p-3 bg-blue-50 rounded-full group-hover:bg-blue-100 transition-colors"><Facebook className="w-6 h-6" /></div>
                  <span className="text-xs font-medium text-gray-600">Facebook</span>
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent('Découvrez ce bien exceptionnel : ' + house.title)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex flex-col items-center gap-2 text-sky-500 hover:text-sky-600 hover:scale-105 transition-all group"
                  title="Partager sur Twitter"
                >
                  <div className="p-3 bg-sky-50 rounded-full group-hover:bg-sky-100 transition-colors"><Twitter className="w-6 h-6" /></div>
                  <span className="text-xs font-medium text-gray-600">X</span>
                </a>
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent('Découvrez cette propriété 👇\n' + window.location.href)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex flex-col items-center gap-2 text-green-500 hover:text-green-600 hover:scale-105 transition-all group"
                  title="Partager sur WhatsApp"
                >
                  <div className="p-3 bg-green-50 rounded-full group-hover:bg-green-100 transition-colors"><MessageCircle className="w-6 h-6" /></div>
                  <span className="text-xs font-medium text-gray-600">WhatsApp</span>
                </a>
                <a
                  href={`https://www.linkedin.com/shareArticle?mini=true&url=${encodeURIComponent(window.location.href)}&title=${encodeURIComponent(house.title)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex flex-col items-center gap-2 text-blue-700 hover:text-blue-800 hover:scale-105 transition-all group"
                  title="Partager sur LinkedIn"
                >
                  <div className="p-3 bg-blue-50 rounded-full group-hover:bg-blue-100 transition-colors"><Linkedin className="w-6 h-6" /></div>
                  <span className="text-xs font-medium text-gray-600">LinkedIn</span>
                </a>

                <button
                  onClick={() => copyToClipboard(generateShareText(), 'Instagram')}
                  className="flex flex-col items-center gap-2 text-pink-600 hover:text-pink-700 hover:scale-105 transition-all group"
                  title="Copier le texte complet pour Instagram"
                >
                  <div className="p-3 bg-pink-50 rounded-full group-hover:bg-pink-100 transition-colors"><Instagram className="w-6 h-6" /></div>
                  <span className="text-xs font-medium text-gray-600">Instagram</span>
                </button>
                <a
                  href={`mailto:?subject=${encodeURIComponent('Propriété intéressante : ' + house.title)}&body=${encodeURIComponent(generateShareText())}`}
                  className="flex flex-col items-center gap-2 text-gray-600 hover:text-gray-800 hover:scale-105 transition-all group"
                  title="Partager par Email"
                >
                  <div className="p-3 bg-gray-100 rounded-full group-hover:bg-gray-200 transition-colors"><Mail className="w-6 h-6" /></div>
                  <span className="text-xs font-medium text-gray-600">Email</span>
                </a>
                <button
                  onClick={() => copyToClipboard(generateShareText() + '\n\n' + window.location.href, 'votre presse-papiers')}
                  className="flex flex-col items-center gap-2 text-gray-500 hover:text-gray-700 hover:scale-105 transition-all group col-span-2 place-self-center"
                  title="Copier le texte et le lien"
                >
                  <div className="p-3 bg-gray-100 rounded-full group-hover:bg-gray-200 transition-colors flex items-center justify-center w-full"><LinkIcon className="w-6 h-6 mx-4" /></div>
                  <span className="text-xs font-medium text-gray-600">Copier le texte & le lien</span>
                </button>
              </div>

              <div className="pt-6 border-t border-gray-100 flex flex-col items-center">
                <span className="text-sm font-semibold text-gray-700 mb-3 text-center">Partager via QR Code</span>
                <div className="p-3 bg-white border border-gray-200 rounded-xl shadow-sm mb-4">
                  <QRCodeCanvas
                    id="qr-code-canvas"
                    value={window.location.href}
                    size={160}
                    level={"H"}
                    includeMargin={true}
                  />
                </div>
                <button
                  onClick={handleDownloadQR}
                  className="flex items-center gap-2 px-4 py-2 bg-gray-900 hover:bg-black text-white rounded-lg text-sm font-semibold transition-colors shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Télécharger le QR Code
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Start of New Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Breadcrumb & Header */}
        <div className="mb-6">
          <nav className="flex text-sm text-gray-600 mb-6 uppercase tracking-wider font-semibold">
            <Link to="/" className="hover:text-black hover:underline transition-colors shrink-0">Accueil</Link>
            <span className="mx-2 text-gray-300">›</span>
            <Link to="/Acheter" className="hover:text-black hover:underline transition-colors shrink-0">Propriétés</Link>
            <span className="mx-2 text-gray-300">›</span>
            <span className="text-black truncate">{house.title}</span>
          </nav>

          <div className="flex flex-col md:flex-row md:justify-between md:items-start gap-4">
            <div>
              <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-2">{house.title}</h1>
              <div className="flex items-center text-gray-600">
                <MapPin className="w-5 h-5 mr-2 text-primary" />
                <span className="text-lg">{house.location}</span>
              </div>
            </div>
            <div className="text-left md:text-right flex flex-col items-start md:items-end gap-3">
              <div className="text-3xl md:text-4xl font-bold text-primary inline-flex shrink-0">
                {(() => {
                  const cleanPrice = house.price.replace(/[^0-9.-]+/g, "")
                  const numericPrice = Number(cleanPrice)
                  return !isNaN(numericPrice)
                    ? numericPrice.toLocaleString("fr-FR", {
                      style: "currency",
                      currency: "EUR",
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 0,
                    })
                    : "Invalid price"
                })()}
              </div>
              <button
                onClick={handleShare}
                className="flex items-center gap-2 px-4 py-2 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow"
              >
                <Share2 className="w-4 h-4" />
                Partager
              </button>
            </div>
          </div>
        </div>

        {/* New Image Grid */}
        <div className="relative group rounded-2xl overflow-hidden bg-slate-900 mb-8 max-h-[600px] flex shadow-lg">
          {house.images.length === 0 ? (
            <div className="w-full h-[400px] flex items-center justify-center text-gray-400">Aucune photo</div>
          ) : house.images.length === 1 || house.images.length === 2 ? (
            // Fallback for 1 or 2 images
            <div className={`grid gap-2 w-full h-full ${house.images.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {house.images.slice(0, 2).map((img, idx) => (
                <DetailGalleryImage
                  key={idx}
                  src={img}
                  alt={house.title}
                  sizes={house.images.length === 2 ? '(min-width: 1280px) 640px, 50vw' : '(min-width: 1280px) 1280px, 100vw'}
                  priority={idx === 0}
                  onClick={() => openGallery(idx)}
                />
              ))}
            </div>
          ) : (
            // Desktop Grid: 1 large on left, 2 stacked on right
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 w-full h-[400px] md:h-[600px]">
              <div className="md:col-span-2 h-full">
                <DetailGalleryImage
                  src={house.images[0]}
                  alt={house.title}
                  sizes="(min-width: 1280px) 850px, (min-width: 768px) 66vw, 100vw"
                  priority
                  onClick={() => openGallery(0)}
                  className="h-full"
                />
              </div>
              <div className="hidden md:grid grid-rows-2 gap-2 h-full">
                <DetailGalleryImage
                  src={house.images[1]}
                  sizes="(min-width: 1280px) 430px, 33vw"
                  alt={`${house.title} 2`}
                  onClick={() => openGallery(1)}
                  className="h-full"
                />
                <div className="relative w-full h-full">
                  <DetailGalleryImage
                    src={house.images[2]}
                    sizes="(min-width: 1280px) 430px, 33vw"
                    alt={`${house.title} 3`}
                    onClick={() => openGallery(2)}
                    className="h-full"
                  />
                  <div
                    className="absolute inset-0 bg-black/20 hover:bg-black/40 transition-colors cursor-pointer"
                    onClick={() => openGallery(2)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* View All Photos Button */}
          {house.images.length > 0 && (
            <button
              onClick={() => openGallery(0)}
              className="absolute bottom-4 right-4 bg-white hover:bg-gray-100 text-black font-semibold py-2 px-4 rounded-lg shadow-lg flex items-center gap-2 transition-colors z-10"
            >
              <Grid className="w-5 h-5" />
              <span className="hidden sm:inline">Voir toutes les photos</span>
              <span className="sm:hidden">Photo{house.images.length > 1 ? 's' : ''}</span>
            </button>
          )}
        </div>

        {/* Key Metrics Bar */}
        <div className="bg-gray-50 border-y border-gray-200 py-6 mb-12">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 divide-x divide-gray-200 text-center">
            <div className="flex flex-col items-center justify-center">
              <Ruler className="w-8 h-8 text-primary mb-2" strokeWidth={1.5} />
              <span className="text-2xl font-bold text-gray-900">{house.size} m²</span>
              <span className="text-xs text-gray-500 uppercase tracking-widest mt-1">Surface Habitable</span>
            </div>
            <div className="flex flex-col items-center justify-center">
              <Bed className="w-8 h-8 text-primary mb-2" strokeWidth={1.5} />
              <span className="text-2xl font-bold text-gray-900">{house.bedrooms}</span>
              <span className="text-xs text-gray-500 uppercase tracking-widest mt-1">Chambre{Number(house.bedrooms) > 1 ? 's' : ''}</span>
            </div>
            <div className="flex flex-col items-center justify-center">
              <Bath className="w-8 h-8 text-primary mb-2" strokeWidth={1.5} />
              <span className="text-2xl font-bold text-gray-900">{house.bathrooms}</span>
              <span className="text-xs text-gray-500 uppercase tracking-widest mt-1">Salle{Number(house.bathrooms) > 1 ? 's' : ''} de bain</span>
            </div>
            <div className="flex flex-col items-center justify-center">
              <DoorOpen className="w-8 h-8 text-primary mb-2" strokeWidth={1.5} />
              <span className="text-2xl font-bold text-gray-900">{house.rooms}</span>
              <span className="text-xs text-gray-500 uppercase tracking-widest mt-1">Pièce{Number(house.rooms) > 1 ? 's' : ''}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
          {/* Main Content (Left) */}
          <div className="lg:w-2/3 flex flex-col gap-10">

            {/* Description */}
            <section>
              <div className="prose max-w-none text-gray-600 leading-relaxed space-y-4">
                <ReactMarkdown>{house.description}</ReactMarkdown>
              </div>
            </section>

            {/* Caractéristiques Techniques */}
            <section className="bg-gray-50 border border-gray-100 rounded-xl p-6 md:p-8">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Caractéristiques Techniques</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-y-4 gap-x-8 text-sm">
                {house.types.length > 0 && (
                  <div className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-500 uppercase tracking-wide text-xs">Type</span>
                    <span className="font-semibold text-gray-900 text-right">{house.types.join(", ")}</span>
                  </div>
                )}
                {house.condition && (
                  <div className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-500 uppercase tracking-wide text-xs">Condition</span>
                    <span className="font-semibold text-gray-900 text-right capitalize">{house.condition}</span>
                  </div>
                )}
                {house.wc && (
                  <div className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-500 uppercase tracking-wide text-xs">WC</span>
                    <span className="font-semibold text-gray-900 text-right">{house.wc}</span>
                  </div>
                )}
                {house.consomation && (
                  <div className="flex justify-between py-2 border-b border-gray-200 items-center">
                    <span className="text-gray-500 uppercase tracking-wide text-xs">Diagnostic Énergétique</span>
                    <span className="inline-flex items-center justify-center px-2 py-1 bg-green-100 text-green-800 text-xs font-bold rounded">
                      Classe {house.consomation}
                    </span>
                  </div>
                )}
                {/* Annexes / Amenities mapped as features */}
                {house.amenities.map((amenity, index) => (
                  <div key={index} className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-500 uppercase tracking-wide text-xs">Annexe</span>
                    <span className="font-semibold text-gray-900 text-right">{amenity}</span>
                  </div>
                ))}
                {/* Additional stats if needed to pad */}
                {house.rooms && (
                  <div className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-500 uppercase tracking-wide text-xs">Pièces Total</span>
                    <span className="font-semibold text-gray-900 text-right">{house.rooms}</span>
                  </div>
                )}
              </div>
            </section>

            {/* Vidéos */}
            {house.videos && house.videos.length > 0 && (
              <section>
                <h2 className="text-xl font-bold text-gray-900 mb-6">Vidéos</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {house.videos.map((videoUrl, index) => (
                    <div key={index} className="aspect-w-16 aspect-h-9 rounded-xl overflow-hidden shadow-sm">
                      <video src={videoUrl} controls className="w-full h-full object-cover bg-black">
                        Votre navigateur ne supporte pas la lecture de vidéos.
                      </video>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Visite virtuelle */}
            {house.virtualTourUrl && (
              <section>
                <h2 className="text-xl font-bold text-gray-900 mb-6">Visite Virtuelle</h2>
                <div className="rounded-xl overflow-hidden shadow-sm">
                  <div style={{ position: 'relative', height: 0, paddingTop: '60%' }}>
                    <iframe
                      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
                      src={house.virtualTourUrl}
                      title="Visite virtuelle"
                      onLoad={() => trackEvent('virtual_tour_open', { houseId: id })}
                      frameBorder="0"
                      allowFullScreen
                      allow="fullscreen; accelerometer; gyroscope; magnetometer; vr; xr; xr-spatial-tracking; autoplay; camera; microphone"
                    />
                  </div>
                </div>
              </section>
            )}

          </div>

          {/* Sticky Sidebar (Right) */}
          <div className="lg:w-1/3">
            <div className="sticky top-24">
              {/* Agent Card */}
              <div className="bg-white border border-gray-100 rounded-2xl shadow-lg p-6 flex flex-col items-center text-center">
                <div className="w-24 h-24 rounded-full overflow-hidden mb-4 ring-4 ring-gray-50 shadow-inner bg-slate-100 flex items-center justify-center">
                  <ProfilePicture variant="avatar" className="w-full h-full object-cover" />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Elise BUIL</h3>
                <p className="text-[11px] text-gray-500 uppercase tracking-widest font-semibold mb-6">Accompagnement Commercial, Administratif et Juridique</p>

                <Link
                  to="/EliseBUIL"
                  className="w-full bg-primary hover:bg-red-700 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 mb-6 transition-all shadow-md hover:shadow-lg text-center"
                >
                  <Mail className="w-5 h-5" />
                  Contacter Elise Buil
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Section Propriétés Similaires */}
        {similarHouses.length > 0 && (
          <div className="mt-20 border-t border-gray-100 pt-16">
            <h2 className="text-3xl font-bold text-gray-900 mb-8">Découvrir nos autres propriétés</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {similarHouses.map(similar => (
                <SimilarHouseCard key={similar.id} house={similar} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const DetailGalleryImage = ({
  src,
  alt,
  onClick,
  className = "",
  sizes,
  priority = false
}: {
  src: string;
  alt: string;
  onClick?: () => void;
  className?: string;
  /** Largeur d'affichage (attribut `sizes`) pour choisir la bonne variante. */
  sizes: string;
  /** Première photo de la page : élément LCP, chargée immédiatement. */
  priority?: boolean;
}) => {
  const [isLoaded, setIsLoaded] = useState(false);

  return (
    <div className={`relative overflow-hidden bg-slate-900 w-full ${className}`} onClick={onClick}>
      {!isLoaded && (
        <div className="absolute inset-0 bg-gradient-to-tr from-slate-900 via-slate-800 to-slate-900 animate-pulse flex items-center justify-center">
          <HomeIcon className="w-12 h-12 text-slate-700/50" />
        </div>
      )}
      <SmartImage
        src={src}
        sizes={sizes}
        alt={alt}
        width={1600}
        height={1200}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        className={`w-full h-full object-cover cursor-pointer hover:opacity-95 transition-all duration-700 ease-out ${
          isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-105'
        }`}
        decoding="async"
        onLoad={() => setIsLoaded(true)}
      />
    </div>
  );
};

const SimilarHouseCard = ({ house }: { house: House }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const imageUrl = house.images && house.images.length > 0 ? house.images[0] : getListingCoverImage(house);

  return (
    <Link
      to={`/house/${house.id}`}
      className="group flex flex-col bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 border border-gray-100 hover:border-gray-200"
    >
      <div className="aspect-w-16 aspect-h-10 relative overflow-hidden bg-slate-100 h-64">
        {!isLoaded && (
          <div className="absolute inset-0 bg-gradient-to-tr from-slate-100 via-slate-200/70 to-slate-100 animate-pulse flex items-center justify-center">
            <HomeIcon className="w-8 h-8 text-slate-300" />
          </div>
        )}
        {imageUrl ? (
          <SmartImage
            src={imageUrl}
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            alt={house.title}
            width={1200}
            height={800}
            className={`w-full h-full object-cover group-hover:scale-105 transition-all duration-700 ease-out ${
              isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-105'
            }`}
            loading="lazy"
            decoding="async"
            onLoad={() => setIsLoaded(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">
            Aucune photo
          </div>
        )}
      </div>
      <div className="p-6 flex flex-col flex-grow">
        <div className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
          {house.location || "Guadeloupe"}
        </div>
        <h3 className="text-lg font-bold text-gray-900 mb-4 line-clamp-2 leading-tight group-hover:text-primary transition-colors">
          {house.title}
        </h3>
        <div className="mt-auto text-primary font-bold text-xl">
          {(() => {
            const cleanPrice = (house.price || (house as any).prix || '').toString().replace(/[^0-9.-]+/g, "");
            const numericPrice = Number(cleanPrice);
            return !isNaN(numericPrice) && numericPrice > 0
              ? numericPrice.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 0 })
              : (house.price || "Sur demande");
          })()}
        </div>
      </div>
    </Link>
  );
};

export default HouseDetails

