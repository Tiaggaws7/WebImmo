import React, { useState, useEffect, useRef } from 'react';
import { PlusIcon, PencilIcon, TrashIcon, LogOutIcon, ArrowRight, ImageIcon, Upload, Loader2, BarChart3, Building2, Inbox } from 'lucide-react';
import { Link } from "react-router-dom"
import { House } from '../types';
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  deleteField,
  getDoc,
  setDoc,
} from 'firebase/firestore';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'firebase/auth';
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import imageCompression from 'browser-image-compression';
import { warmImage } from '../lib/imageUrl';
import { prepareImages } from '../lib/prepareImages';

/**
 * Les fichiers portent un timestamp dans leur nom (jamais réécrits) : le
 * navigateur et le CDN peuvent les garder un an. Sans cela, Firebase Storage
 * sert « private, max-age=0 » et chaque visite retélécharge toutes les photos.
 */
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
import { db, auth } from '../firebase-config';
import { isThumbnailOf } from '../lib/coverImage';
import { invalidateHousesCache, invalidateSettingsCache } from '../lib/firestoreRest';
import AdminAnalytics from './adminAnalytics';
import AdminLeads from './adminLeads';


const AdminPanel: React.FC = () => {
  const [houses, setHouses] = useState<House[]>([]);
  const [editingHouse, setEditingHouse] = useState<House | null>(null);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<any>(null); // Stocke l'utilisateur Firebase
  const [error, setError] = useState('');
  const [newHouse, setNewHouse] = useState<House>({
    id: '',
    title: '',
    price: '0',
    size: '0',
    types: [],
    rooms: '0',
    bedrooms: '0',
    bathrooms: '0',
    wc: '0',
    amenities: [],
    location: '',
    images: [],
    videos: [],
    principalImage: '',
    description: '',
    condition: 'disponible',
    consomation: '',
    virtualTourUrl: '',
    isExclusive: false
  });
  const [tempAmenitiesInput, setTempAmenitiesInput] = React.useState<string>(''); // Temporary input state
  // Miniatures connues pendant la session d'édition : image principale -> thumbnailImage.
  // Évite de conserver une ancienne miniature quand la photo d'accroche change.
  const thumbnailsRef = useRef<Record<string, string>>({});
  const [heroImageUrl, setHeroImageUrl] = useState<string>('');
  const [isUploadingHero, setIsUploadingHero] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'houses' | 'analytics' | 'leads'>('houses');


  // Fetch houses from Firestore
  useEffect(() => {
    const fetchHouses = async () => {
      try {
        const houseCollection = collection(db, 'houses');
        const houseSnapshot = await getDocs(houseCollection);
        const houseList: House[] = houseSnapshot.docs.map((doc) => {
          const data = doc.data();
          return {
            id: doc.id,
            title: data.title || '',
            price: data.price || '0',
            size: data.size || '0',
            rooms: data.rooms || '0',
            bedrooms: data.bedrooms || '0',
            bathrooms: data.bathrooms || '0',
            wc: data.wc || '0',
            location: data.location || '',
            description: data.description || '',
            condition: data.condition || 'disponible',
            consomation: data.consomation || '',
            principalImage: data.principalImage || '',
            thumbnailImage: data.thumbnailImage || undefined,
            // On garantit que les tableaux ne sont jamais 'undefined'
            images: data.images || [],
            videos: data.videos || [],
            types: data.types || [],
            amenities: data.amenities || [],
            virtualTourUrl: data.virtualTourUrl || '',
            isExclusive: data.isExclusive || false,
            exclusivePosition: data.exclusivePosition || undefined,
          } as House;
        });
        setHouses(houseList);
      } catch (error) {
        console.error('Error fetching houses:', error);
      }
    };

    const fetchHeroImage = async () => {
      try {
        const settingsDoc = await getDoc(doc(db, 'settings', 'homepage'));
        if (settingsDoc.exists()) {
          const data = settingsDoc.data();
          if (data.heroImage) {
            setHeroImageUrl(data.heroImage);
          }
        }
      } catch (error) {
        console.error('Error fetching hero image setting:', error);
      }
    };

    fetchHouses();
    fetchHeroImage();
  }, []);

  useEffect(() => {
    if (editingHouse) {
      setTempAmenitiesInput(editingHouse.amenities.join(', '));
    } else {
      setTempAmenitiesInput(newHouse.amenities.join(', '));
    }
  }, [editingHouse, newHouse]);

  // Add a house to Firestore
  const addHouseToFirestore = async (house: House) => {
    try {
      const houseCollection = collection(db, "houses");
      const docRef = await addDoc(houseCollection, house);
      invalidateHousesCache();

      setHouses([...houses, { ...house, id: docRef.id }]);
      console.log("House added to Firestore with ID:", docRef.id);
    } catch (error) {
      console.error("Error adding house:", error);
    }
  };

  // Préparation des versions légères des photos (voir lib/prepareImages.ts) :
  // à la connexion (rattrape les photos anciennes) et après chaque enregistrement.
  const [imageStatus, setImageStatus] = useState('');
  const preparingRef = useRef(false);
  const prepareAgainRef = useRef(false);

  const preparePhotos = async () => {
    if (preparingRef.current) {
      prepareAgainRef.current = true;
      return;
    }
    preparingRef.current = true;
    try {
      do {
        prepareAgainRef.current = false;
        // Affiché tout de suite : la première réponse peut prendre 30 secondes.
        setImageStatus('Préparation des photos en cours. Gardez cette page ouverte.');
        await prepareImages((remaining) => {
          setImageStatus(`Préparation des photos : encore ${remaining}. Gardez cette page ouverte.`);
        });
      } while (prepareAgainRef.current);
      setImageStatus('Toutes les photos sont prêtes.');
    } catch (error) {
      console.error('Error preparing images:', error);
      setImageStatus('Certaines photos n\'ont pas pu être préparées. Le site les affiche quand même, plus lentement.');
    } finally {
      preparingRef.current = false;
    }
  };

  useEffect(() => {
    if (user) void preparePhotos();
  }, [user]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const files = Array.from(e.target.files);
      const storage = getStorage();

      const compressionOptions = {
        maxSizeMB: 1.5,
        maxWidthOrHeight: 1920,
        useWebWorker: true,
        fileType: "image/webp"
      };

      const thumbnailOptions = {
        maxSizeMB: 0.28,
        maxWidthOrHeight: 1200,
        useWebWorker: true,
        fileType: "image/jpeg"
      };

      try {
        const results = await Promise.all(
          files.map(async (file) => {
            // Compress full-size image
            const compressedFile = await imageCompression(file, compressionOptions);
            const timestamp = Date.now();
            let baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
            
            // SÉCURITÉ: WhatsApp casse sur les espaces et les accents dans les URLs OpenGraph
            baseName = baseName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_\-]/g, "_");
            
            const storageRef = ref(storage, `houses/${baseName}-${timestamp}.webp`);
            const snapshot = await uploadBytes(storageRef, compressedFile, { contentType: 'image/webp', cacheControl: IMMUTABLE_CACHE });
            const fullUrl = await getDownloadURL(snapshot.ref);

            // Create and upload thumbnail
            const thumbnailFile = await imageCompression(file, thumbnailOptions);
            const thumbRef = ref(storage, `houses/thumbnails/${baseName}-${timestamp}.jpeg`);
            const thumbSnapshot = await uploadBytes(thumbRef, thumbnailFile, { contentType: 'image/jpeg', cacheControl: IMMUTABLE_CACHE });
            const thumbUrl = await getDownloadURL(thumbSnapshot.ref);

            return { fullUrl, thumbUrl };
          })
        );

        const uploadedUrls = results.map(r => r.fullUrl);

        // On mémorise la miniature de chaque image pour pouvoir la réutiliser
        // lorsque l'utilisateur change la photo principale.
        results.forEach(({ fullUrl, thumbUrl }) => {
          thumbnailsRef.current[fullUrl] = thumbUrl;
        });

        const updateState = (prev: House) => {
          const principalImage = prev.principalImage || uploadedUrls[0];
          return {
            ...prev,
            images: [...prev.images, ...uploadedUrls],
            principalImage,
            // La miniature doit rester celle de l'image principale affichée.
            thumbnailImage: thumbnailsRef.current[principalImage] || prev.thumbnailImage,
          };
        };

        editingHouse
          ? setEditingHouse(prev => prev ? updateState(prev) : null)
          : setNewHouse(updateState);
      } catch (error) {
        console.error("Error uploading images:", error);
      }
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      const files = Array.from(e.target.files);
      const storage = getStorage();

      try {
        const uploadedUrls = await Promise.all(
          files.map(async (file) => {
            const storageRef = ref(storage, `houses/videos/${file.name}-${Date.now()}`);
            const snapshot = await uploadBytes(storageRef, file);
            return await getDownloadURL(snapshot.ref);
          })
        );

        const updateState = (prev: House) => ({
          ...prev,
          videos: [...prev.videos, ...uploadedUrls], // Append new video URLs
        });

        editingHouse
          ? setEditingHouse(prev => prev ? updateState(prev) : null)
          : setNewHouse(updateState);
      } catch (error) {
        console.error("Error uploading videos:", error);
      }
    }
  };



  const handleDeleteVideo = (index: number) => {
    const currentVideos = editingHouse ? [...editingHouse.videos] : [...newHouse.videos];
    currentVideos.splice(index, 1);

    const update = (prev: House) => ({
      ...prev,
      videos: currentVideos,
    });

    editingHouse
      ? setEditingHouse(prev => prev ? update(prev) : null)
      : setNewHouse(update);
  };


  // Handle input changes
  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    if (editingHouse) {
      setEditingHouse({ ...editingHouse, [name]: value } as House);
    } else {
      setNewHouse({ ...newHouse, [name]: value });
    }
  };

  // Handle amenities change
  const handleAmenitiesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setTempAmenitiesInput(e.target.value); // Update raw input value
  };

  const handleAmenitiesBlur = () => {
    const amenities = tempAmenitiesInput
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item); // Remove empty strings

    if (editingHouse) {
      setEditingHouse({ ...editingHouse, amenities });
    } else {
      setNewHouse({ ...newHouse, amenities });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      // Validate exclusive position
      const currentHouseData = editingHouse || newHouse;
      if (currentHouseData.isExclusive && !currentHouseData.exclusivePosition) {
        alert('Veuillez choisir une position (1, 2 ou 3) pour la sélection exclusive.');
        return;
      }

      // Validate images
      if (!currentHouseData.images?.length || !currentHouseData.principalImage) {
        alert('Veuillez télécharger au moins une image et sélectionner une image principale.');
        return;
      }

      if (editingHouse) {
        const houseDoc = doc(db, 'houses', editingHouse.id);
        const principalImage = editingHouse.principalImage;
        // La miniature n'est conservée que si elle correspond à la photo principale
        // (sinon les cartes des annonces afficheraient une ancienne photo).
        const thumbnailImage =
          thumbnailsRef.current[principalImage] ||
          (isThumbnailOf(editingHouse.thumbnailImage || '', principalImage)
            ? editingHouse.thumbnailImage
            : undefined);
        // Build update data, replacing undefined with deleteField()
        const updateData: Record<string, any> = {
          ...editingHouse,
          images: editingHouse.images,
          videos: editingHouse.videos || '',
          principalImage,
          thumbnailImage,
        };
        // Firebase does not accept undefined — use deleteField() instead
        Object.keys(updateData).forEach(key => {
          if (updateData[key] === undefined) {
            updateData[key] = deleteField();
          }
        });
        await updateDoc(houseDoc, updateData);
        invalidateHousesCache();
        setHouses(houses.map(h => h.id === editingHouse.id ? editingHouse : h));
        setEditingHouse(null);
      } else {
        const houseWithId = {
          ...newHouse,
          id: crypto.randomUUID(),
          // Ensure images array is properly structured
          images: newHouse.images,
          principalImage: newHouse.principalImage
        };
        await addHouseToFirestore(houseWithId);
      }
      void preparePhotos();

      // Reset state
      setIsFormVisible(false);
      thumbnailsRef.current = {};
      setNewHouse({
        id: '',
        title: '',
        price: '0',
        size: '0',
        types: [],
        rooms: '0',
        bedrooms: '0',
        bathrooms: '0',
        wc: '0',
        amenities: [],
        location: '',
        images: [],
        videos: [],
        principalImage: '',
        description: '',
        condition: 'disponible',
        consomation: '',
        virtualTourUrl: '',
        isExclusive: false
      });
    } catch (error) {
      console.error('Error submitting house:', error);
    }
  };

  // Edit house
  const handleEdit = (house: House) => {
    // On repart des miniatures réellement rattachées à ce bien : seule une
    // miniature cohérente avec la photo principale est réutilisée.
    thumbnailsRef.current = {};
    if (house.thumbnailImage && isThumbnailOf(house.thumbnailImage, house.principalImage)) {
      thumbnailsRef.current[house.principalImage] = house.thumbnailImage;
    }
    setEditingHouse(house);
    setIsFormVisible(true);
  };

  // Delete house
  const handleDelete = async (id: string) => {
    if (!window.confirm('Êtes-vous sûr de vouloir supprimer ce bien ? Cette action est irréversible.')) {
      return;
    }
    try {
      const houseDoc = doc(db, 'houses', id);
      await deleteDoc(houseDoc);
      invalidateHousesCache();
      setHouses(houses.filter((house) => house.id !== id));
    } catch (error) {
      console.error('Error deleting house:', error);
    }
  };

  const handleCancel = () => {
    setEditingHouse(null);
    thumbnailsRef.current = {};
    setNewHouse({
      id: '',
      title: '',
      price: '0',
      size: '0',
      types: [],
      rooms: '0',
      bedrooms: '0',
      bathrooms: '0',
      wc: '0',
      amenities: [],
      location: '',
      images: [],
      videos: [],
      principalImage: '',
      description: '',
      condition: 'disponible',
      consomation: '',
      virtualTourUrl: '',
      isExclusive: false
    });
    setIsFormVisible(false);
  };

  const handleDeleteImage = (index: number) => {
    const currentImages = editingHouse ? [...editingHouse.images] : [...newHouse.images];
    currentImages.splice(index, 1);

    const update = (prev: House) => {
      const newPrincipal = prev.principalImage === prev.images[index]
        ? currentImages[0] || ''
        : prev.principalImage;

      return {
        ...prev,
        images: currentImages,
        principalImage: newPrincipal,
        // Supprime la miniature si l'on ne connaît pas celle de la nouvelle photo principale.
        thumbnailImage: thumbnailsRef.current[newPrincipal],
      };
    };

    editingHouse
      ? setEditingHouse(prev => prev ? update(prev) : null)
      : setNewHouse(update);
  };

  const handleSetPrincipalImage = (url: string) => {
    const update = (prev: House) => ({
      ...prev,
      principalImage: url,
      // La miniature suit la photo principale (et disparaît si elle est inconnue).
      thumbnailImage: thumbnailsRef.current[url],
    });

    editingHouse
      ? setEditingHouse(prev => prev ? update(prev) : null)
      : setNewHouse(update);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await signInWithEmailAndPassword(auth, username, password);
      alert("Bienvenue !");
      // Navigate to the admin dashboard
    } catch (err: any) {
      setError("Problème d'email ou de mot de passe. Veuillez réessayer.");
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      console.log("Déconnexion réussie");
    } catch (err: any) {
      console.error("Erreur lors de la déconnexion :", err.message);
    }
  };

  // Vérifie l'état de connexion lors du chargement de l'application
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUser(user); // Stocke l'utilisateur connecté
      } else {
        setUser(null); // Réinitialise si déconnecté
      }
    });

    return () => unsubscribe();
  }, []);

  const handleHeroImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    const file = e.target.files[0];
    setIsUploadingHero(true);
    try {
      const storage = getStorage();
      const compressionOptions = {
        // L'original stocké est un « master » net : /api/img en dérive les
        // variantes AVIF/WebP légères (640 → 2000 px) servies aux visiteurs.
        maxSizeMB: 2.5,
        maxWidthOrHeight: 2400,
        initialQuality: 0.92,
        useWebWorker: true,
        fileType: 'image/webp',
      };
      const compressedFile = await imageCompression(file, compressionOptions);
      const storageRef = ref(storage, `settings/hero-image-${Date.now()}.webp`);
      const snapshot = await uploadBytes(storageRef, compressedFile, { contentType: 'image/webp', cacheControl: IMMUTABLE_CACHE });
      const downloadUrl = await getDownloadURL(snapshot.ref);
      warmImage(downloadUrl);

      // Save to Firestore settings
      await setDoc(doc(db, 'settings', 'homepage'), { heroImage: downloadUrl }, { merge: true });
      invalidateSettingsCache();
      setHeroImageUrl(downloadUrl);
      alert('Image d\'accueil mise à jour avec succès !');
    } catch (error) {
      console.error('Error uploading hero image:', error);
      alert('Erreur lors du téléchargement de l\'image.');
    } finally {
      setIsUploadingHero(false);
    }
  };

  interface PropertyTypeSelectorProps {
    selectedTypes: string[]
    onChange: (types: string[]) => void
  }

  function PropertyTypeSelector({ selectedTypes, onChange }: PropertyTypeSelectorProps) {
    const propertyTypes = ["appartement", "maison", "local commercial", "terrain"]

    const toggleType = (type: string) => {
      const newTypes = selectedTypes.includes(type) ? selectedTypes.filter((t) => t !== type) : [...selectedTypes, type]
      onChange(newTypes)
    }

    return (
      <div className="flex flex-wrap gap-2">
        {propertyTypes.map((type) => (
          <button
            key={type}
            onClick={() => toggleType(type)}
            className={`px-4 py-2 rounded-full text-sm font-medium transition-colors
              ${selectedTypes.includes(type) ? "bg-purple-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            type="button"
          >
            {type}
          </button>
        ))}
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8">
          <div>
            <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
              Interface d'administration
            </h2>
          </div>
          <form className="mt-8 space-y-6" onSubmit={handleLogin}>
            <input type="hidden" name="remember" value="true" />
            <div className="rounded-md shadow-sm -space-y-px">
              <div>
                <label htmlFor="username" className="sr-only">Identifiant</label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  required
                  className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-t-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm"
                  placeholder="Identifiant"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="password" className="sr-only">Mot de passe</label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-b-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm"
                  placeholder="Mot de passe"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <div>
              <button
                type="submit"
                className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                Valider
              </button>
            </div>
          </form>
          {error && <p style={{ color: "red" }}>{error}</p>}
          <Link
            to='/'
            className="flex items-center justify-between p-6 bg-white shadow-md rounded-lg hover:shadow-lg transition-shadow"
          >
            <div className="flex items-center">
              <span className="text-2xl mr-4">🏡</span>
              <span className="text-lg font-medium">Retour à l'accueil</span>
            </div>
            <ArrowRight className="h-5 w-5 text-gray-400" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col gap-4 lg:flex-row lg:justify-between lg:items-center mb-6">
          <h1 className="text-3xl font-bold text-gray-900">
            {activeTab === 'houses'
              ? "Gestion des biens"
              : activeTab === 'analytics'
                ? "Statistiques du site"
                : "Demandes reçues"}
          </h1>
          <div className="flex items-center gap-3">
            {activeTab === 'houses' && (
              <button
                onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                className={`p-2 rounded-md transition-colors flex items-center gap-2 border ${
                  isSettingsOpen
                  ? 'bg-gray-200 border-gray-300 text-gray-900'
                  : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
                title="Paramètres du site"
              >
                <ImageIcon className="w-5 h-5" />
                <span className="text-sm font-medium">Réglages</span>
              </button>
            )}
            <button
              onClick={handleLogout}
              className="bg-red-600 text-white px-4 py-2 rounded-md hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 flex items-center"
            >
              <LogOutIcon className="w-5 h-5 mr-2" />
              Se déconnecter
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1 mb-6 bg-white p-1 rounded-lg border border-gray-200 w-fit shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab('houses')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'houses' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Biens
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'analytics' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Statistiques
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'leads' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Inbox className="w-4 h-4" />
            Demandes
          </button>
        </div>

        {imageStatus && (
          <p role="status" className="mb-4 rounded-lg bg-blue-50 border border-blue-100 px-4 py-3 text-sm text-blue-900">
            {imageStatus}
          </p>
        )}

        {activeTab === 'houses' && (
          <>
        {/* Hero Image Management Section (Discrete/Collapsible) */}
        {isSettingsOpen && (
          <div className="bg-white border border-gray-200 shadow-sm rounded-lg p-4 mb-8 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-gray-900">Image de fond (Accueil)</h2>
              </div>
              <button 
                onClick={() => setIsSettingsOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <PlusIcon className="w-4 h-4 rotate-45" />
              </button>
            </div>
            
            <div className="flex flex-col sm:flex-row gap-4 items-center">
              {heroImageUrl && (
                <div className="relative w-32 h-20 rounded-lg overflow-hidden border border-gray-200 flex-shrink-0">
                  <img src={heroImageUrl} alt="Hero Preview" className="w-full h-full object-cover" />
                </div>
              )}
              
              <div className="flex-1 flex flex-col sm:flex-row gap-3 items-center">
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 text-gray-700 text-sm font-medium rounded-lg cursor-pointer hover:bg-gray-50 transition-colors shadow-sm">
                  {isUploadingHero ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {isUploadingHero ? 'Envoi...' : 'Remplacer l\'image'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleHeroImageUpload}
                    className="hidden"
                    disabled={isUploadingHero}
                  />
                </label>
                <p className="text-[10px] text-gray-400 italic">
                  Changement global de l'arrière-plan de la page d'accueil.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mb-6 flex justify-end">
          <button
            onClick={() => setIsFormVisible(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 flex items-center"
          >
            <PlusIcon className="w-5 h-5 mr-2" />
            Ajouter un nouveau bien
          </button>
        </div>

        {isFormVisible && (
          <div className="bg-white shadow-md rounded-lg p-6 mb-8">
            <h2 className="text-2xl font-semibold mb-6">{editingHouse ? 'Edit House' : 'Add New House'}</h2>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-1">Titre</label>
                <input
                  type="text"
                  id="title"
                  name="title"
                  value={editingHouse ? editingHouse.title : newHouse.title}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="price" className="block text-sm font-medium text-gray-700 mb-1">Prix</label>
                <input
                  type="number"
                  id="price"
                  name="price"
                  value={editingHouse ? editingHouse.price : newHouse.price}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="size" className="block text-sm font-medium text-gray-700 mb-1">Surface</label>
                <input
                  type="number"
                  id="size"
                  name="size"
                  value={editingHouse ? editingHouse.size : newHouse.size}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Type de Propriété</label>
                <PropertyTypeSelector
                  selectedTypes={editingHouse ? editingHouse.types : newHouse.types}
                  onChange={(types) => {
                    if (editingHouse) {
                      setEditingHouse({ ...editingHouse, types })
                    } else {
                      setNewHouse({ ...newHouse, types })
                    }
                  }}
                />
              </div>
              <div>
                <label htmlFor="rooms" className="block text-sm font-medium text-gray-700 mb-1">Pièces</label>
                <input
                  type="number"
                  id="rooms"
                  name="rooms"
                  value={editingHouse ? editingHouse.rooms : newHouse.rooms}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="bedrooms" className="block text-sm font-medium text-gray-700 mb-1">Chambres</label>
                <input
                  type="number"
                  id="bedrooms"
                  name="bedrooms"
                  value={editingHouse ? editingHouse.bedrooms : newHouse.bedrooms}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="bathrooms" className="block text-sm font-medium text-gray-700 mb-1">Salle de bains</label>
                <input
                  type="number"
                  id="bathrooms"
                  name="bathrooms"
                  value={editingHouse ? editingHouse.bathrooms : newHouse.bathrooms}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="wc" className="block text-sm font-medium text-gray-700 mb-1">
                  WC
                </label>
                <input
                  type="number"
                  id="wc"
                  name="wc"
                  value={editingHouse ? editingHouse.wc : newHouse.wc}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="consomation" className="block text-sm font-medium text-gray-700 mb-1">
                  Consommation énergétique
                </label>
                <select
                  id="consomation"
                  name="consomation"
                  value={editingHouse ? editingHouse.consomation : newHouse.consomation}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">Non renseigné</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                  <option value="E">E</option>
                  <option value="F">F</option>
                  <option value="G">G</option>
                </select>
              </div>
              <div>
                <label htmlFor="amenities" className="block text-sm font-medium text-gray-700 mb-1">
                  Annexes (séparées par une virgule)
                </label>
                <input
                  type="text"
                  id="amenities"
                  name="amenities"
                  value={tempAmenitiesInput} // Use the temporary input state
                  onChange={handleAmenitiesChange} // Update temp state
                  onBlur={handleAmenitiesBlur} // Process into amenities array on blur
                  placeholder="exemple: piscine,parking,ascenseur"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="location" className="block text-sm font-medium text-gray-700 mb-1">Localisation</label>
                <input
                  type="text"
                  id="location"
                  name="location"
                  value={editingHouse ? editingHouse.location : newHouse.location}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Images (Première image sera la principale par défaut)
                </label>
                <input
                  type="file"
                  multiple
                  onChange={handleImageUpload}
                  accept="image/*"
                  className="mb-4"
                />

                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Vidéo
                </label>
                <input
                  type="file"
                  multiple
                  onChange={handleVideoUpload}
                  accept="video/*"
                  className="mb-4"
                />

                <div className="grid grid-cols-3 gap-4">
                  {(editingHouse ? editingHouse.images : newHouse.images).map((url, index) => (
                    <div key={url} className="relative group">
                      <img
                        src={url}
                        alt={`House preview ${index}`}
                        className="h-32 w-full object-cover rounded-md"
                      />

                      <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleDeleteImage(index)}
                          className="text-white bg-red-500 p-1 rounded-full mr-2"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>

                        <label className="flex items-center text-white text-sm">
                          <input
                            type="radio"
                            name="principalImage"
                            checked={(editingHouse ? editingHouse.principalImage : newHouse.principalImage) === url}
                            onChange={() => handleSetPrincipalImage(url)}
                            className="mr-1"
                          />
                          Principale
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="md:col-span-2 mt-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Aperçu des vidéos
                </label>
                <div className="grid grid-cols-2 gap-4">
                  {(editingHouse ? editingHouse.videos : newHouse.videos).map((url, index) => (
                    <div key={url} className="relative group">
                      <video
                        src={url}
                        controls
                        className="h-48 w-full object-cover rounded-md"
                      />
                      <div className="absolute top-2 right-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteVideo(index)}
                          className="text-white bg-red-500 p-1 rounded-full opacity-50 group-hover:opacity-100 transition-opacity"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="md:col-span-2 mt-4">
                <label htmlFor="virtualTourUrl" className="block text-sm font-medium text-gray-700 mb-1">
                  Visite virtuelle (URL iframe)
                </label>
                <input
                  type="url"
                  id="virtualTourUrl"
                  name="virtualTourUrl"
                  value={editingHouse ? editingHouse.virtualTourUrl || '' : newHouse.virtualTourUrl || ''}
                  onChange={handleInputChange}
                  placeholder="https://przproduction.com/votre-visite/"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
                <p className="mt-1 text-sm text-gray-500">
                  Collez ici l'URL de la visite virtuelle fournie par le prestataire (optionnel)
                </p>
              </div>
              <div>
                <label htmlFor="condition" className="block text-sm font-medium text-gray-700 mb-1">État</label>
                <select
                  id="condition"
                  name="condition"
                  value={editingHouse ? editingHouse.condition : newHouse.condition}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">Selectionnez une condition</option>
                  <option value="vendu">Vendu</option>
                  <option value="disponible">Disponible</option>
                  <option value="sous compromis">sous compromis</option>
                  <option value="sous offre">sous offre</option>
                  <option value="en attente">en attente</option>

                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">Sélection Exclusive (Page d'accueil)</label>
                {(() => {
                  const currentHouse = editingHouse || newHouse;
                  const otherExclusiveHouses = houses.filter(h => h.isExclusive && h.id !== currentHouse.id);
                  const exclusiveCount = otherExclusiveHouses.length;
                  const isCurrentExclusive = currentHouse.isExclusive || false;
                  const canToggleOn = exclusiveCount < 3;
                  const takenPositions = otherExclusiveHouses.map(h => h.exclusivePosition).filter(Boolean);

                  return (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isCurrentExclusive && !canToggleOn) {
                            alert('Vous avez déjà 3 biens en sélection exclusive. Veuillez en retirer un avant d\'en ajouter un autre.');
                            return;
                          }
                          const update = (prev: House) => ({
                            ...prev,
                            isExclusive: !prev.isExclusive,
                            exclusivePosition: !prev.isExclusive ? undefined : undefined
                          });
                          editingHouse
                            ? setEditingHouse(prev => prev ? update(prev) : null)
                            : setNewHouse(update);
                        }}
                        className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 ${
                          isCurrentExclusive ? 'bg-purple-600' : 'bg-gray-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-300 ${
                            isCurrentExclusive ? 'translate-x-8' : 'translate-x-1'
                          }`}
                        />
                      </button>

                      {isCurrentExclusive && (
                        <div className="mt-3">
                          <label className="block text-sm font-medium text-gray-700 mb-1">Position sur la page d'accueil</label>
                          <div className="flex gap-2">
                            {[1, 2, 3].map(pos => {
                              const isTaken = takenPositions.includes(pos);
                              const isSelected = currentHouse.exclusivePosition === pos;
                              return (
                                <button
                                  key={pos}
                                  type="button"
                                  disabled={isTaken}
                                  onClick={() => {
                                    const update = (prev: House) => ({ ...prev, exclusivePosition: pos });
                                    editingHouse
                                      ? setEditingHouse(prev => prev ? update(prev) : null)
                                      : setNewHouse(update);
                                  }}
                                  className={`flex-1 py-2 px-3 rounded-lg text-sm font-semibold transition-all border-2 ${
                                    isSelected
                                      ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                                      : isTaken
                                        ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                                        : 'bg-white text-gray-700 border-gray-300 hover:border-purple-400 hover:bg-purple-50'
                                  }`}
                                  title={isTaken ? `Position prise par : ${otherExclusiveHouses.find(h => h.exclusivePosition === pos)?.title}` : ''}
                                >
                                  {pos === 1 ? '1ère (Grande)' : pos === 2 ? '2ème' : '3ème'}
                                </button>
                              );
                            })}
                          </div>
                          {!currentHouse.exclusivePosition && (
                            <p className="mt-1 text-xs text-orange-500 font-medium">⚠️ Veuillez choisir une position</p>
                          )}
                        </div>
                      )}

                      <p className="mt-2 text-sm text-gray-500">
                        {isCurrentExclusive
                          ? '✅ Ce bien apparaîtra dans la sélection exclusive de la page d\'accueil'
                          : `${exclusiveCount}/3 bien(s) en sélection exclusive`
                        }
                      </p>
                    </div>
                  );
                })()}
              </div>
              <div className="md:col-span-2">
                <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-1">
                  Description (Markdown supporté)
                </label>
                <textarea
                  id="description"
                  name="description"
                  value={editingHouse ? editingHouse.description : newHouse.description}
                  onChange={handleInputChange}
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Utilisez **gras**, *italique*, [liens](https://)..."
                ></textarea>                <p className="mt-1 text-sm text-gray-500">
                  Syntaxe supportée :
                </p>
                <ul className="mt-1 text-sm text-gray-500 list-disc list-inside">
                  <li><strong>Gras</strong> : <code>**texte**</code> ou <code>__texte__</code></li>
                  <li><em>Italique</em> : <code>*texte*</code> ou <code>_texte_</code></li>
                  <li><del>Barré</del> : <code>~~texte~~</code></li>
                  <li>En-têtes : <code># Titre 1</code> à <code>###### Titre 6</code></li>
                  <li>Listes non ordonnées : <code>- élément</code>, <code>* élément</code> ou <code>+ élément</code></li>
                  <li>Listes ordonnées : <code>1. élément</code>, <code>2. élément</code>, etc.</li>
                  <li>Liens : <code>[texte du lien](https://exemple.com)</code></li>
                  <li>Citations : <code> texte cité</code></li>
                  <li>Lignes horizontales : <code>---</code>, <code>***</code> ou <code>___</code></li>
                </ul>
              </div>

              <div className="md:col-span-2 flex justify-end space-x-4">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                  {editingHouse ? 'Update House' : 'Add House'}
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="bg-white shadow-md rounded-lg overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-24">ID</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Titre</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Prix</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Localisation</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">État</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Exclusive</th>
                <th scope="col" className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {houses.map(house => (
                <tr key={house.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-4 whitespace-nowrap text-xs font-mono text-gray-400">{house.id.slice(0, 8)}...</td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-gray-900 truncate max-w-[180px]">{house.title}</td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                    {(() => {
                      const cleanPrice = house.price.replace(/[^0-9.-]+/g, '');
                      const numericPrice = Number(cleanPrice);
                      return !isNaN(numericPrice)
                        ? numericPrice.toLocaleString('fr-FR', {
                          style: 'currency',
                          currency: 'EUR',
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 0,
                        })
                        : 'Prix invalide';
                    })()}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">{house.location}</td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                    <span className={`px-2 inline-flex text-[10px] leading-4 font-semibold rounded-full ${
                      house.condition === 'vendu' ? 'bg-red-100 text-red-800' :
                      house.condition === 'disponible' ? 'bg-green-100 text-green-800' :
                      house.condition === 'sous compromis' ? 'bg-orange-100 text-orange-800' :
                      house.condition === 'sous offre' ? 'bg-blue-100 text-blue-800' :
                      house.condition === 'en attente' ? 'bg-purple-100 text-purple-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {house.condition.charAt(0).toUpperCase() + house.condition.slice(1)}
                    </span>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500 text-center">
                    {house.isExclusive ? (
                      <span className="px-2 inline-flex text-[10px] leading-4 font-semibold rounded-full bg-purple-100 text-purple-800">⭐ Oui</span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <div className="flex justify-end space-x-3">
                      <button
                        onClick={() => handleEdit(house)}
                        className="text-blue-600 hover:text-blue-900 flex items-center"
                        title="Modifier"
                      >
                        <PencilIcon className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(house.id)}
                        className="text-red-600 hover:text-red-900 flex items-center"
                        title="Supprimer"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>

                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          </>
        )}

        {activeTab === 'analytics' && <AdminAnalytics houses={houses} />}
        {activeTab === 'leads' && <AdminLeads />}
      </div>
    </div>
  );
};

export default AdminPanel;