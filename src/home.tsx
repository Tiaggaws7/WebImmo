import { useState, useEffect, useRef } from 'react'
import { Helmet } from "react-helmet-async";
import { Link, useNavigate } from 'react-router-dom'
import { House } from './types'
import { getListingCoverImage } from './lib/coverImage'
import { fetchHouses, fetchHomepageSettings, getEarlyHeroImage } from './lib/firestoreRest'
import ProfilePicture from './components/ProfilePicture'
import GoogleReviews from './components/GoogleReviews';
import { MapPin, Search, Phone, CheckCircle2, ChevronDown, ArrowRight, Home as HomeIcon, Star } from 'lucide-react'
import reviewsData from "./data/reviews.json";
import heroManifest from './lib/heroManifest.json'
import SmartImage from './components/SmartImage'
import QuickEstimateForm from './components/QuickEstimateForm'

/**
 * Le hero actuel est également disponible en local, en AVIF et WebP
 * (src/lib/heroManifest.json, voir scripts/images/build-hero.mjs). On l'utilise à
 * la place du fichier Firebase Storage d'origine tant que l'administrateur n'a
 * pas téléversé une nouvelle photo. Dès que l'URL change, la nouvelle image
 * distante est utilisée normalement (via /api/img, voir SmartImage).
 */
const OPTIMIZED_HERO_MARKER = 'settings%2Fhero-image-1791818766770'

/** '' = hero local. */
function preferredHeroImage(url: string): string {
  return url && !url.includes(OPTIMIZED_HERO_MARKER) ? url : ''
}

const srcSetOf = (variants: { url: string; width: number }[]) =>
  variants.map((variant) => `${variant.url} ${variant.width}w`).join(', ')
const HERO_AVIF_SRCSET = srcSetOf(heroManifest.avif)
const HERO_WEBP_SRCSET = srcSetOf(heroManifest.webp)
const HERO_WEBP_DEFAULT = (heroManifest.webp.find((variant) => variant.width >= 1280) ?? heroManifest.webp[0]).url

function Home() {
  const [houses, setHouses] = useState<House[]>([])
  const [heroImage, setHeroImage] = useState<string>(() => {
    // URL connue avant le rendu React (préchargée par index.html) : elle est
    // déjà dans le cache, ce qui évite la découverte tardive qui pénalisait le LCP.
    return preferredHeroImage(
      getEarlyHeroImage()
        || localStorage.getItem('home_hero_bg')
        || '',
    )
  })
  const [isLoadingHouses, setIsLoadingHouses] = useState(true)
  // Le hero (LCP) est rendu seul d'abord ; le reste n'est monté qu'une fois la
  // photo affichée (ou après 2,5 s au plus). Sinon les premières photos des
  // annonces se disputent la bande passante avec l'image LCP.
  const [heroLoaded, setHeroLoaded] = useState(false)
  const [showBelowFold, setShowBelowFold] = useState(false)
  const [isHovered, setIsHovered] = useState<number | null>(null)
  const [searchLocation, setSearchLocation] = useState('')
  const [searchType, setSearchType] = useState('')
  const [isLocationOpen, setIsLocationOpen] = useState(false)
  const [isTypeOpen, setIsTypeOpen] = useState(false)
  const navigate = useNavigate()
  const locationRef = useRef<HTMLDivElement>(null)
  const typeRef = useRef<HTMLDivElement>(null)
  const reviewsRef = useRef<HTMLElement>(null)

  const availableLocations = Array.from(new Set(houses.map(h => h.location).filter(Boolean))).sort() as string[]

  useEffect(() => {
    if (showBelowFold) return
    if (heroLoaded) {
      let second = 0
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setShowBelowFold(true))
      })
      return () => {
        cancelAnimationFrame(first)
        cancelAnimationFrame(second)
      }
    }
    const timer = window.setTimeout(() => setShowBelowFold(true), 2500)
    return () => window.clearTimeout(timer)
  }, [heroLoaded, showBelowFold])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (locationRef.current && !locationRef.current.contains(event.target as Node)) {
        setIsLocationOpen(false)
      }
      if (typeRef.current && !typeRef.current.contains(event.target as Node)) {
        setIsTypeOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const handleLocationSelect = (e: React.MouseEvent, loc: string) => {
    e.stopPropagation()
    setSearchLocation(loc)
    setIsLocationOpen(false)
  }

  const handleTypeSelect = (e: React.MouseEvent, type: string) => {
    e.stopPropagation()
    setSearchType(type)
    setIsTypeOpen(false)
  }

  const handleSearch = () => {
    const params = new URLSearchParams()
    if (searchLocation) params.append('location', searchLocation)
    if (searchType) params.append('type', searchType)
    navigate(`/Acheter?${params.toString()}`)
  }

  const scrollToReviews = () => {
    reviewsRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const [exclusiveHouses, setExclusiveHouses] = useState<House[]>([])

  // Récupération de l'image hero. L'URL a déjà été préchargée par index.html
  // (localStorage ou API REST) : on ne fait ici que confirmer la valeur.
  useEffect(() => {
    let cancelled = false;

    const loadHero = async () => {
      const cached = localStorage.getItem('home_hero_bg');
      if (cached) setHeroImage(preferredHeroImage(cached));

      try {
        const settings = await fetchHomepageSettings();
        if (cancelled) return;

        if (settings.heroImage) {
          setHeroImage(preferredHeroImage(settings.heroImage));
          localStorage.setItem('home_hero_bg', settings.heroImage);
          return;
        }
      } catch {
        // silencieux : on garde le cache local / l'image de secours
      }

      // Fallback : première maison disponible
      try {
        if (cancelled) return;
        const allHouses = await fetchHouses();
        const fallback = allHouses.find((house) => house.condition === 'disponible')?.principalImage;
        if (fallback && !cancelled) {
          setHeroImage(fallback);
          localStorage.setItem('home_hero_bg', fallback);
        }
      } catch {
        // silencieux
      }
    };

    loadHero();
    return () => { cancelled = true; };
  }, [])

  // Récupération des maisons
  useEffect(() => {
    const loadHouses = async () => {
      try {
        setIsLoadingHouses(true)
        const allHouses = await fetchHouses()

        // Houses available for general display
        const data = allHouses
          .filter(house => house.condition === 'disponible')
          .sort((a, b) => {
            const getPrice = (h: any) => {
              const priceStr = h.price?.toString().replace(/[^0-9.]/g, '') || h.prix?.toString().replace(/[^0-9.]/g, '') || "0";
              return parseFloat(priceStr) || 0;
            };
            return getPrice(b) - getPrice(a);
          })
          .slice(0, 24)

        setHouses(data)

        // Determine exclusive houses from ALL houses (not just 'disponible')
        // Only exclude sold houses from the exclusive selection
        const adminExclusive = allHouses
          .filter(h => h.isExclusive && h.condition !== 'vendu')
          .sort((a, b) => (a.exclusivePosition || 99) - (b.exclusivePosition || 99))
        setExclusiveHouses(adminExclusive.length > 0 ? adminExclusive.slice(0, 3) : data.slice(0, 3))
      } catch (error) {
        console.error('Erreur lors de la récupération des données :', error)
      } finally {
        setIsLoadingHouses(false)
      }
    }
    loadHouses()
  }, [])

  return (
    <div className="flex flex-col min-h-screen bg-[#fafafa]">
      <Helmet>
        <title>Accueil | Elise Buil Immobilier Guadeloupe</title>
        <meta name="description" content="Découvrez les meilleures offres immobilières en Guadeloupe avec Elise Buil. Achat, vente et estimation de biens immobiliers." />
        <meta name="keywords" content="Immobilier Guadeloupe, Achat maison Guadeloupe, Vente appartement, Annonces immobilières" />
        <meta name="author" content="Elise Buil" />

        {/* Open Graph for Facebook & Social Media */}
        <meta property="og:title" content="Accueil | Elise Buil Immobilier Guadeloupe" />
        <meta property="og:description" content="Découvrez les meilleures offres immobilières en Guadeloupe avec Elise Buil." />
        <meta property="og:url" content="https://elisebuilimmobilierguadeloupe.com/" />
        <meta property="og:type" content="website" />
        {/* Canonical URL (SEO best practice) */}
        <link rel="canonical" href="https://elisebuilimmobilierguadeloupe.com/" />
      </Helmet>

      <main className="flex-grow">
        {/* Hero Section */}
        <section className="relative min-h-[100dvh] md:min-h-[max(600px,80vh)] flex items-center pt-32 pb-16 md:pt-20 md:pb-10 bg-slate-900">
          {/* Background Image Container */}
          <div
            className="absolute inset-0 z-0 bg-slate-900"
            // Placeholder instantané : couleur moyenne + miniature floue (212 octets)
            // visibles pendant le téléchargement de la photo.
            style={{
              backgroundColor: heroManifest.color,
              backgroundImage: `url(${heroManifest.lqip})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          >
            {heroImage ? (
              <SmartImage
                src={heroImage}
                sizes="100vw"
                width={1600}
                height={1200}
                alt=""
                className="w-full h-full object-cover"
                fetchPriority="high"
                decoding="async"
                onLoad={() => setHeroLoaded(true)}
                onError={() => setHeroLoaded(true)}
              />
            ) : (
              <picture className="contents">
                <source type="image/avif" srcSet={HERO_AVIF_SRCSET} sizes="100vw" />
                <img
                  src={HERO_WEBP_DEFAULT}
                  srcSet={HERO_WEBP_SRCSET}
                  sizes="100vw"
                  width={heroManifest.width}
                  height={heroManifest.height}
                  alt=""
                  className="w-full h-full object-cover"
                  fetchPriority="high"
                  decoding="async"
                  onLoad={() => setHeroLoaded(true)}
                  onError={() => setHeroLoaded(true)}
                />
              </picture>
            )}
            {/* Light, luminous overlay preserving vibrant natural daylight */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/25 to-black/20" />
          </div>

          <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 xl:gap-14 lg:items-center">
            <div className="max-w-3xl min-w-0">
              {/* Reviews Widget */}
              <div
                onClick={scrollToReviews}
                className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/20 px-4 py-2 rounded-full mb-8 cursor-pointer hover:bg-white/20 transition-all group animate-in fade-in slide-in-from-bottom-4 duration-1000"
              >
                <span className="text-white text-sm font-medium flex items-center gap-2">
                  Avis <span className="inline-flex"><span className="text-[#4285F4]">G</span><span className="text-[#EA4335]">o</span><span className="text-[#FBBC05]">o</span><span className="text-[#4285F4]">g</span><span className="text-[#34A853]">l</span><span className="text-[#EA4335]">e</span></span> {Math.round(reviewsData.statistics.averageRating)}/5
                  <Star className="w-4 h-4 fill-yellow-400 text-yellow-400 -mt-0.5" />
                  {reviewsData.statistics.totalReviews} avis
                </span>
                <ChevronDown className="w-4 h-4 text-white/60 group-hover:text-white transition-colors group-hover:translate-y-0.5 transition-transform" />
              </div>

              <h1 className="text-5xl md:text-6xl font-extrabold text-white leading-tight mb-6 drop-shadow-2xl">
                L'immobilier<br />autrement en<br />
                <span className="text-primary">Guadeloupe.</span>
              </h1>
              <p className="text-xl text-white/95 mb-10 max-w-xl font-light drop-shadow-lg">
                Un accompagnement sur mesure pour vos projets de vente et d'acquisition sur l'archipel.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 mb-16">
                <Link to="/Acheter" className="bg-white text-gray-900 font-bold py-4 px-10 rounded-xl text-center hover:bg-gray-100 transition duration-300 shadow-xl hover:shadow-2xl hover:-translate-y-1 transform">
                  Voir nos biens
                </Link>
                <Link to="/EliseBUIL" className="bg-transparent border-2 border-white/60 text-white font-bold py-4 px-10 rounded-xl text-center hover:bg-white/10 transition duration-300 shadow-xl hover:-translate-y-1 transform">
                  Me contacter
                </Link>
              </div>

              {/* Search Bar - Functional */}
              <div className="relative z-30 bg-white rounded-[1.5rem] shadow-xl md:shadow-2xl p-3 flex flex-col lg:flex-row gap-2 items-center max-w-4xl border border-gray-100 mt-8 lg:mt-0">

                {/* Location Dropdown */}
                <div
                  ref={locationRef}
                  className="flex-1 lg:flex-[1.6] min-w-0 flex items-center gap-4 lg:gap-3 px-6 lg:px-4 py-4 border-b lg:border-b-0 lg:border-r border-gray-100 w-full hover:bg-gray-50 rounded-xl transition duration-200 relative cursor-pointer"
                  onClick={() => setIsLocationOpen(!isLocationOpen)}
                >
                  <div className="bg-red-50 p-2 rounded-full hidden sm:block">
                    <MapPin className="text-primary w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0 w-full flex justify-between items-center text-gray-700 font-medium">
                    <span className={`truncate ${!searchLocation ? 'text-gray-600' : 'text-gray-700'}`}>
                      {searchLocation || "Localisation en Guadeloupe..."}
                    </span>
                    <ChevronDown className={`w-5 h-5 text-gray-300 transition-transform duration-300 ${isLocationOpen ? 'rotate-180' : ''}`} />
                  </div>

                  {isLocationOpen && (
                    <div className="absolute top-full left-0 mt-3 w-full bg-white rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.15)] border border-gray-100 py-3 z-50 overflow-hidden transform opacity-100 scale-100 transition-all origin-top">
                      <div
                        className="px-6 py-3 hover:bg-red-50 hover:text-primary transition-colors cursor-pointer text-gray-600 font-medium flex items-center justify-between group"
                        onClick={(e) => handleLocationSelect(e, "")}
                      >
                        Toutes localisations
                      </div>
                      {availableLocations.map(loc => (
                        <div
                          key={loc}
                          className="px-6 py-3 hover:bg-red-50 hover:text-primary transition-colors cursor-pointer text-gray-700 font-medium flex items-center justify-between group"
                          onClick={(e) => handleLocationSelect(e, loc)}
                        >
                          {loc}
                          {searchLocation === loc && <CheckCircle2 className="w-4 h-4 text-primary" />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Type Dropdown */}
                <div
                  ref={typeRef}
                  className="flex-1 min-w-0 flex items-center gap-4 lg:gap-3 px-6 lg:px-4 py-4 w-full hover:bg-gray-50 rounded-xl transition duration-200 relative cursor-pointer"
                  onClick={() => setIsTypeOpen(!isTypeOpen)}
                >
                  <div className="bg-red-50 p-2 rounded-full hidden sm:block">
                    <HomeIcon className="text-primary w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0 w-full flex justify-between items-center text-gray-700 font-medium">
                    <span className={`truncate ${!searchType ? 'text-gray-600' : 'text-gray-700'}`}>
                      {searchType === "appartement" ? "Appartement" :
                        searchType === "maison" ? "Maison" :
                          searchType === "local commercial" ? "Local commercial" :
                            searchType === "terrain" ? "Terrain" :
                              "Type de bien"}
                    </span>
                    <ChevronDown className={`w-5 h-5 text-gray-300 transition-transform duration-300 ${isTypeOpen ? 'rotate-180' : ''}`} />
                  </div>

                  {isTypeOpen && (
                    <div className="absolute top-full left-0 mt-3 w-full bg-white rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.15)] border border-gray-100 py-3 z-50 overflow-hidden transform opacity-100 scale-100 transition-all origin-top">
                      <div
                        className="px-6 py-3 hover:bg-red-50 hover:text-primary transition-colors cursor-pointer text-gray-600 font-medium flex items-center justify-between group"
                        onClick={(e) => handleTypeSelect(e, "")}
                      >
                        Tous types
                      </div>
                      {[
                        { label: "Appartement", value: "appartement" },
                        { label: "Maison", value: "maison" },
                        { label: "Local commercial", value: "local commercial" },
                        { label: "Terrain", value: "terrain" }
                      ].map(type => (
                        <div
                          key={type.value}
                          className="px-6 py-3 hover:bg-red-50 hover:text-primary transition-colors cursor-pointer text-gray-700 font-medium flex items-center justify-between group"
                          onClick={(e) => handleTypeSelect(e, type.value)}
                        >
                          {type.label}
                          {searchType === type.value && <CheckCircle2 className="w-4 h-4 text-primary" />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Submmit Button */}
                <button
                  onClick={handleSearch}
                  className="bg-primary text-white font-bold py-4 px-8 rounded-xl w-full lg:w-auto flex items-center justify-center gap-3 hover:bg-red-700 transition duration-300 shadow-[0_8px_30px_rgb(217,1,21,0.3)] hover:shadow-[0_8px_30px_rgb(217,1,21,0.5)] lg:transform lg:hover:-translate-y-0.5 lg:m-1 mt-2 lg:mt-0"
                >
                  <Search className="w-5 h-5" />
                  <span>Rechercher</span>
                </button>
              </div>
            </div>

            {/* Encart estimation : à droite sur ordinateur, sous la recherche sur mobile */}
            <aside
              aria-labelledby="hero-estimate-title"
              className="mt-10 lg:mt-0 bg-white/95 backdrop-blur-md rounded-[1.5rem] shadow-2xl border border-white/60 p-6 xl:p-7"
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="relative shrink-0">
                  <ProfilePicture
                    variant="avatar"
                    className="w-14 h-14 rounded-full object-cover ring-4 ring-red-50"
                  />
                </div>
                <div className="min-w-0">
                  <h2 id="hero-estimate-title" className="text-lg font-extrabold text-gray-900 leading-snug">
                    Vous souhaitez vendre votre bien ou connaître sa valeur&nbsp;?
                  </h2>
                </div>
              </div>
              <p className="text-sm font-semibold text-gray-800 mb-1">
                Échangeons sur votre projet, sans engagement.
              </p>
              <p className="text-sm text-gray-600 mb-4">
                Laissez vos coordonnées, je vous recontacte personnellement sous 24&nbsp;h.
              </p>
              <QuickEstimateForm />
            </aside>
          </div>
        </section>

        {showBelowFold && (
          <>
        {/* Sélection Exclusive Section */}
        <section className="defer-render pt-16 md:pt-24 pb-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-end mb-12">
            <div>
              <h2 className="text-4xl font-extrabold text-gray-900 mb-4 tracking-tight">Sélection Exclusive</h2>
              <p className="text-gray-500 max-w-2xl text-lg font-light">
                Découvrez nos dernières opportunités immobilières soigneusement sélectionnées pour leur caractère et leur emplacement privilégié.
              </p>
            </div>
            <Link to="/Acheter" className="hidden md:flex items-center text-primary font-bold hover:text-red-700 transition gap-2 group text-lg border-b-2 border-transparent hover:border-red-700 pb-1">
              Voir tout le catalogue <ArrowRight className="w-5 h-5 transform group-hover:translate-x-2 transition-transform duration-300" />
            </Link>
          </div>

          {isLoadingHouses ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
              <div className="lg:col-span-2 rounded-3xl bg-slate-200/80 min-h-[450px] relative overflow-hidden flex flex-col justify-end p-8 shadow-sm animate-pulse">
                <div className="h-8 bg-slate-300 rounded-lg w-2/3 mb-4"></div>
                <div className="h-5 bg-slate-300 rounded-lg w-1/3 mb-4"></div>
                <div className="h-10 bg-slate-300 rounded-xl w-36"></div>
              </div>
              <div className="flex flex-col gap-8">
                {[1, 2].map((i) => (
                  <div key={i} className="rounded-3xl bg-slate-200/80 h-56 p-6 flex flex-col justify-end shadow-sm animate-pulse">
                    <div className="h-6 bg-slate-300 rounded w-3/4 mb-3"></div>
                    <div className="h-4 bg-slate-300 rounded w-1/2 mb-4"></div>
                    <div className="h-8 bg-slate-300 rounded w-28"></div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
              {exclusiveHouses.length > 0 && (
                <ExclusiveMainCard
                  house={exclusiveHouses[0]}
                  isHovered={isHovered === 0}
                  onMouseEnter={() => setIsHovered(0)}
                  onMouseLeave={() => setIsHovered(null)}
                />
              )}

              <div className="flex flex-col gap-8">
                {exclusiveHouses.slice(1, 3).map((house, idx) => (
                  <ExclusiveSideCard
                    key={house.id}
                    house={house}
                    isHovered={isHovered === idx + 1}
                    onMouseEnter={() => setIsHovered(idx + 1)}
                    onMouseLeave={() => setIsHovered(null)}
                  />
                ))}
              </div>
            </div>
          )}
          <div className="mt-12 flex justify-center md:hidden">
            <Link to="/Acheter" className="inline-flex items-center text-primary font-bold hover:text-red-700 transition gap-2 group text-lg bg-red-50 px-6 py-3 rounded-xl">
              Voir tout le catalogue <ArrowRight className="w-5 h-5 transform group-hover:translate-x-2 transition-transform duration-300" />
            </Link>
          </div>
        </section>

        {/* Avis Google Section */}
        <section ref={reviewsRef} className="defer-render bg-[#f5f5f5] py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <GoogleReviews />
          </div>
        </section>

        {/* À propos Section */}
        <section className="defer-render bg-white py-32">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col lg:flex-row gap-20 items-center">

              <div className="lg:w-5/12 relative flex justify-center mt-8 lg:mt-0">
                <div className="relative rounded-3xl overflow-hidden shadow-2xl group w-full max-w-[400px] aspect-[4/5]">
                  <ProfilePicture className="w-full h-full object-cover object-top transition-transform duration-1000 group-hover:scale-105" sizes="(min-width: 1024px) 400px, 90vw" />
                </div>

                <div className="absolute bottom-8 right-0 lg:-right-10 bg-white p-4 pr-6 rounded-2xl shadow-xl flex items-center gap-4 z-10">
                  <div className="bg-primary/10 p-3 rounded-full text-primary flex-shrink-0">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <p className="text-2xl font-extrabold text-gray-900 leading-none mb-1">100%</p>
                    <p className="text-sm text-gray-600 font-bold uppercase tracking-wider">À votre écoute</p>
                  </div>
                </div>
              </div>

              <div className="lg:w-7/12">
                <h2 className="text-4xl md:text-5xl lg:text-6xl font-extrabold text-gray-900 mb-10 tracking-tight">À propos d'Elise BUIL</h2>

                <div className="text-gray-600 space-y-6 text-lg mb-12 leading-relaxed font-light">
                  <p className="text-2xl font-semibold text-gray-900 leading-snug">
                    Bien plus qu'un métier, une véritable passion!
                  </p>
                  <p>
                    Riche d’une forte expérience dans le secteur de l’immobilier, je mets mon expertise à votre service pour vous accompagner dans toutes vos démarches liées à la vente de votre bien. Je mets un point d’honneur à développer une véritable relation basée sur l’écoute et le respect de vos besoins.
                  </p>
                  <p>
                    Forte d’une formation juridique en droit immobilier, je vous propose un accompagnement personnalisé et spécialisé à chaque étape de votre projet. Mon expertise me permet de vous apporter des conseils juridiques éclairés, de vous accompagner dans vos démarches et d’assurer une coordination étroite avec votre notaire, afin de faciliter et de sécuriser votre transaction immobilière en toute sérénité.
                  </p>
                  <p>
                    Mon service de vente immobilière se distingue par une approche unique alliant expertise juridique et authentique relation d’échanges.
                  </p>
                  <p>
                    N'hésitez pas à prendre contact avec moi pour échanger sur vos projets, je me ferai un plaisir de pouvoir répondre à vos questions.
                    <br /> Ensemble, construisons une relation solide et fiable pour mener à bien votre vente immobilière en toute sécurité!
                  </p>
                  <p className="font-medium text-gray-800">
                    Au plaisir de vous rencontrer,
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-6 items-center mb-4">
                  <Link to="/EliseBUIL" className="bg-primary text-white font-bold py-4 px-10 rounded-xl text-center hover:bg-red-700 transition-all duration-300 shadow-[0_8px_30px_rgb(217,1,21,0.3)] hover:shadow-[0_8px_30px_rgb(217,1,21,0.5)] w-full sm:w-auto transform hover:-translate-y-1 text-lg">
                    Découvrir mon parcours
                  </Link>
                  <div className="flex items-center gap-5 w-full sm:w-auto group bg-white border border-gray-100 py-3.5 px-6 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                    <Phone className="w-6 h-6 text-primary" />
                    <div>
                      <p className="text-[10px] text-gray-600 uppercase font-bold tracking-widest mb-0.5">Contact direct</p>
                      <a href="tel:+590690590565" className="font-extrabold text-gray-800 text-lg tracking-tight hover:text-primary transition-colors">
                        +590 690 590 565
                      </a>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* Vendre Section */}
        <section className="defer-render py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto -mt-16 relative z-10">
          <div className="bg-primary rounded-[3rem] overflow-hidden shadow-2xl relative">
            <div className="absolute top-0 right-0 w-2/3 h-full bg-gradient-to-l from-red-900/80 via-red-900/30 to-transparent pointer-events-none"></div>

            <div className="flex flex-col p-12 md:p-20 lg:p-24 gap-12 items-center text-center relative z-10">
              <div className="max-w-4xl text-white">
                <h2 className="text-5xl md:text-6xl lg:text-7xl font-extrabold mb-8 leading-[1.1] tracking-tight">
                  Vous souhaitez<br />vendre votre<br />bien ?
                </h2>
                <p className="text-white/90 text-xl lg:text-2xl mb-12 max-w-2xl mx-auto font-light leading-relaxed">
                  Valorisez votre bien et vendez dans des conditions idéales grâce à une estimation offerte dès aujourd’hui
                </p>
                <div className="flex flex-col md:flex-row justify-center gap-8 mb-16">
                  <div className="flex items-center gap-4 text-lg">
                    <CheckCircle2 className="w-7 h-7 text-white bg-white/20 rounded-full p-1 flex-shrink-0" />
                    <span className="font-medium">Étude comparative de marché</span>
                  </div>
                  <div className="flex items-center gap-4 text-lg">
                    <CheckCircle2 className="w-7 h-7 text-white bg-white/20 rounded-full p-1 flex-shrink-0" />
                    <span className="font-medium">Analyse des tendances locales</span>
                  </div>
                  <div className="flex items-center gap-4 text-lg">
                    <CheckCircle2 className="w-7 h-7 text-white bg-white/20 rounded-full p-1 flex-shrink-0" />
                    <span className="font-medium">Rapport d'expertise complet</span>
                  </div>
                </div>
                <Link to="/Estimation" className="inline-block bg-white text-primary font-extrabold py-5 px-12 rounded-2xl shadow-[0_15px_40px_rgb(0,0,0,0.2)] hover:bg-gray-50 hover:shadow-[0_20px_50px_rgb(0,0,0,0.3)] transition-all duration-300 transform hover:-translate-y-1.5 text-xl w-full sm:w-auto text-center">
                  Estimer mon bien
                </Link>
              </div>
            </div>
          </div>
        </section>
          </>
        )}
      </main>

      {/* Adding custom animations */}
      <style>{`
        @keyframes fade-in-up {
          from {
            opacity: 0;
            transform: translateY(1rem);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-in {
          animation: fade-in-up 1s ease-out forwards;
        }
      `}</style>
    </div>
  );
}

const ExclusiveMainCard = ({
  house,
  isHovered,
  onMouseEnter,
  onMouseLeave
}: {
  house: House;
  isHovered: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const imageUrl = getListingCoverImage(house);

  return (
    <div
      className="lg:col-span-2 group rounded-3xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-500 cursor-pointer bg-slate-900 relative"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <Link to={`/house/${house.id}`} className="block relative h-full min-h-[450px]">
        {/* Placeholder / Shimmer while loading */}
        {!isLoaded && (
          <div className="absolute inset-0 bg-gradient-to-tr from-slate-900 via-slate-800 to-slate-900 animate-pulse" />
        )}

        {imageUrl && (
          <SmartImage
            src={imageUrl}
            sizes="(min-width: 1024px) 66vw, 100vw"
            alt={house.title || "Maison principale"}
            width={1200}
            height={800}
            className={`w-full h-full object-cover transition-all duration-1000 ${
              isHovered ? 'scale-110' : 'scale-100'
            } ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
            loading="lazy"
            decoding="async"
            onLoad={() => setIsLoaded(true)}
          />
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-gray-900 via-gray-900/80 to-transparent pt-32 pb-8 px-8 z-10">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
            <div>
              <h3 className="text-white text-3xl font-extrabold mb-3 group-hover:text-primary transition-colors duration-300">
                {house.title || `Maison ${house.id}`}
              </h3>
              <p className="text-gray-300 flex items-center gap-2 text-base font-medium">
                <MapPin className="w-5 h-5 text-gray-400" /> {house.location || "Guadeloupe"}
              </p>
            </div>
            <span className="text-primary text-3xl font-extrabold bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 whitespace-nowrap">
              {(() => {
                const cleanPrice = (house.price || (house as any).prix || '').toString().replace(/[^0-9.-]+/g, '');
                const numericPrice = Number(cleanPrice);
                return !isNaN(numericPrice) && numericPrice > 0
                  ? numericPrice.toLocaleString('fr-FR') + ' €'
                  : 'Sur demande';
              })()}
            </span>
          </div>
          {/* Tags */}
          <div className="flex gap-6 mt-6 pt-6 border-t border-white/20 text-white/90 text-sm font-semibold tracking-wide">
            {house.size && (
              <span className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-primary"></div>
                {house.size} m²
              </span>
            )}
            {house.rooms && (
              <span className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-primary"></div>
                {house.rooms} pièces
              </span>
            )}
          </div>
        </div>
      </Link>
    </div>
  );
};

const ExclusiveSideCard = ({
  house,
  isHovered,
  onMouseEnter,
  onMouseLeave
}: {
  house: House;
  isHovered: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const imageUrl = getListingCoverImage(house);

  return (
    <div
      className="rounded-3xl overflow-hidden shadow-md hover:shadow-2xl transition-all duration-500 cursor-pointer group bg-white border border-gray-100 flex flex-col"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <Link to={`/house/${house.id}`} className="flex flex-col h-full">
        <div className="relative h-48 overflow-hidden flex-shrink-0 bg-slate-100">
          {!isLoaded && (
            <div className="absolute inset-0 bg-gradient-to-tr from-slate-100 via-slate-200/70 to-slate-100 animate-pulse flex items-center justify-center">
              <HomeIcon className="w-8 h-8 text-slate-300" />
            </div>
          )}

          {imageUrl && (
            <SmartImage
              src={imageUrl}
              sizes="(min-width: 1024px) 33vw, 100vw"
              alt={house.title || `Maison ${house.id}`}
              width={1200}
              height={800}
              className={`w-full h-full object-cover transition-all duration-1000 ${
                isHovered ? 'scale-110' : 'scale-100'
              } ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
              loading="lazy"
              decoding="async"
              onLoad={() => setIsLoaded(true)}
            />
          )}
        </div>
        <div className="p-6 flex flex-col gap-4">
          <div>
            <h3 className="text-gray-900 text-xl font-extrabold mb-2 group-hover:text-primary transition-colors duration-300 line-clamp-1">
              {house.title || `Propriété ${house.id}`}
            </h3>
            <p className="text-gray-500 flex items-center gap-2 text-sm font-medium mb-4">
              <MapPin className="w-4 h-4 text-gray-400" /> {house.location || "Guadeloupe"}
            </p>
          </div>
          <span className="text-primary text-2xl font-extrabold">
            {(() => {
              const cleanPrice = (house.price || (house as any).prix || '').toString().replace(/[^0-9.-]+/g, '');
              const numericPrice = Number(cleanPrice);
              return !isNaN(numericPrice) && numericPrice > 0
                ? numericPrice.toLocaleString('fr-FR') + ' €'
                : 'Sur demande';
            })()}
          </span>
        </div>
      </Link>
    </div>
  );
};

export default Home;
