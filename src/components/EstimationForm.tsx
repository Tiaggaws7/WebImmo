'use client'

import { useState, useEffect } from 'react'
import { Helmet } from 'react-helmet-async';
import { MapPin, Home, Building, Map, Store, User, ChevronLeft, ArrowRight, Pencil, Info } from 'lucide-react'
import emailjs from 'emailjs-com';
import { trackEmailResult, trackFormStart, trackFormStep, trackFormSubmit } from '../lib/tracking'
import { submitLead, updateLeadStatus } from '../lib/leads'
import { checkMinimumContact } from '../lib/quickEstimate'

type FormData = {
  address: string
  propertyType: 'appartement' | 'maison' | 'terrain' | 'local commercial' | ''
  contact: {
    gender: 'monsieur' | 'madame' | ''
    firstName: string
    lastName: string
    email: string
    phone: string
  }
}

// Étapes : 1. le bien (adresse + type) · 2. coordonnées
const stepIcons = [Home, User]
const TOTAL_STEPS = stepIcons.length
const STEP_TITLES = ['Votre bien', 'Vos coordonnées']

const PROPERTY_LABELS: Record<Exclude<FormData['propertyType'], ''>, string> = {
  appartement: 'Appartement',
  maison: 'Maison',
  terrain: 'Terrain',
  'local commercial': 'Local commercial',
}

export default function ModernRealEstateForm() {
  const [currentStep, setCurrentStep] = useState(1)
  const [formData, setFormData] = useState<FormData>({
    address: '',
    propertyType: '',
    contact: {
      gender: '',
      firstName: '',
      lastName: '',
      email: '',
      phone: ''
    }
  })
  const [showFinalMessage, setShowFinalMessage] = useState(false)
  const [isStepValid, setIsStepValid] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  // Passe à true au premier clic sur « Être recontacté » : on indique alors
  // ce qu'il manque, sans jamais verrouiller le bouton.
  const [showMissing, setShowMissing] = useState(false)
  const contactCheck = checkMinimumContact(formData.contact)

  const updateFormData = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const updateContactData = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      contact: {
        ...prev.contact,
        [field]: value
      }
    }))
  }

  const handleNext = () => {
    if (isStepValid) {
      setCurrentStep(prev => Math.min(prev + 1, TOTAL_STEPS))
      setIsStepValid(false)
    }
  }

  const handleBack = () => {
    setCurrentStep(prev => Math.max(prev - 1, 1))
    setIsStepValid(false)
  }

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!contactCheck.ok) {
      setShowMissing(true);
      return;
    }
    setIsSubmitting(true);
    setErrorMessage('');
    trackFormSubmit('estimation');

    const lead = await submitLead({
      type: 'estimation',
      contact: {
        name: `${formData.contact.firstName} ${formData.contact.lastName}`.trim(),
        email: formData.contact.email,
        phone: formData.contact.phone,
      },
      data: {
        address: formData.address,
        propertyType: formData.propertyType,
        gender: formData.contact.gender,
        firstName: formData.contact.firstName,
        lastName: formData.contact.lastName,
      },
    });

    // Prepare email data
    const templateParams = {
      address: formData.address,
      propertyType: formData.propertyType,
      contactGender: formData.contact.gender,
      contactFirstName: formData.contact.firstName,
      contactLastName: formData.contact.lastName,
      contactEmail: formData.contact.email,
      contactPhone: formData.contact.phone,
    };
    

    const serviceID = import.meta.env.VITE_EMAILJS_SERVICE_ID;
    const templateID = import.meta.env.VITE_EMAILJS_ESTIMATION_TEMPLATE_ID;
    const userID = import.meta.env.VITE_EMAILJS_USER_ID;

    try {
      emailjs.init(userID);
      await emailjs.send(
        serviceID,
        templateID,
        templateParams
      );
      trackEmailResult('estimation', true);
      updateLeadStatus(lead, 'email_sent');
      setShowFinalMessage(true);
    } catch (error) {
      console.error('Error sending email:', error);
      trackEmailResult('estimation', false);
      updateLeadStatus(lead, 'email_error', error instanceof Error ? error.message : 'Erreur EmailJS');
      setErrorMessage(
        lead
          ? "L'email n'a pas pu être envoyé, mais votre demande a bien été enregistrée. Nous vous recontacterons."
          : "L'envoi a échoué. Merci de réessayer ou de nous appeler directement.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const progressBar = document.querySelector('.progress-bar') as HTMLElement
    if (progressBar) {
      progressBar.style.width = `${((currentStep - 1) / (TOTAL_STEPS - 1)) * 100}%`
    }

    // Validate current step
    switch (currentStep) {
      // Adresse et type de bien sont facultatifs : on peut passer l'étape.
      case 1:
        setIsStepValid(true)
        break
      // Seul impératif : un moyen de recontacter la personne.
      case 2:
        setIsStepValid(checkMinimumContact(formData.contact).ok)
        break
      default:
        setIsStepValid(false)
    }
  }, [currentStep, formData])

  useEffect(() => {
    if (currentStep > 1) trackFormStep('estimation', currentStep)
  }, [currentStep])

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50 p-4 md:p-6">
      
      <Helmet>
        <title>Estimation Immobilière en Guadeloupe | Obtenez votre évaluation</title>
        <meta name="description" content="Obtenez une estimation précise de votre bien immobilier en Guadeloupe. Remplissez notre formulaire en ligne en quelques étapes." />
        <meta name="keywords" content="estimation immobilière, évaluation bien immobilier, estimation maison, estimation appartement, Guadeloupe" />
        <meta name="author" content="Elise Buil" />
        <link rel="canonical" href="https://elisebuilimmobilierguadeloupe.com/Estimation" />
      </Helmet>

      <div className="mx-auto max-w-4xl">
        <div className="mb-8">
          <div className="flex justify-between mb-2">
            {stepIcons.map((Icon, index) => {
              // Une étape déjà passée reste accessible d'un clic.
              const canGoBack = index + 1 < currentStep && !showFinalMessage && !isSubmitting
              return (
                <button
                  key={index}
                  type="button"
                  disabled={!canGoBack}
                  onClick={() => setCurrentStep(index + 1)}
                  aria-label={canGoBack ? `Revenir à l'étape : ${STEP_TITLES[index]}` : STEP_TITLES[index]}
                  title={canGoBack ? `Revenir à : ${STEP_TITLES[index]}` : undefined}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 disabled:cursor-default ${
                    index + 1 === currentStep
                      ? 'bg-primary text-white pulse'
                      : canGoBack
                      ? 'bg-white text-primary ring-2 ring-primary/30 hover:ring-primary hover:scale-105 cursor-pointer'
                      : 'bg-gray-200 text-primary'
                  }`}
                >
                  <Icon className="h-6 w-6" />
                </button>
              )
            })}
          </div>
          <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
            <div className="progress-bar h-full bg-primary transition-all duration-500 ease-out" style={{ width: '0%' }}></div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl bg-white p-6 shadow-lg shadow-primary" onFocusCapture={() => trackFormStart('estimation')}>
          <div className={`slide-in`} key={currentStep}>
            {/* Step 1: Le bien (adresse + type) */}
            {currentStep === 1 && (
              <div className="space-y-8">
                <h2 className="text-3xl font-bold text-gray-800 fade-in">
                  Votre bien à estimer
                </h2>
                <div className="space-y-3 fade-in">
                  <label htmlFor="address" className="block text-lg font-medium text-gray-700">
                    Où se situe votre bien ?
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-3 h-6 w-6 text-gray-400" />
                    <input
                      id="address"
                      type="text"
                      value={formData.address}
                      onChange={(e) => updateFormData('address', e.target.value)}
                      placeholder="Adresse ou commune (ex. Le Gosier)"
                      className="w-full rounded-lg border-2 border-gray-200 bg-gray-50 py-3 pl-12 pr-4 text-gray-800 placeholder-gray-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-blue-200 transition-all duration-300"
                    />
                  </div>
                </div>
                <div className="space-y-3 fade-in">
                  <p className="block text-lg font-medium text-gray-700">
                    De quel type de bien s'agit-il ?
                  </p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { id: 'appartement', label: 'Un appartement', icon: Building },
                      { id: 'maison', label: 'Une maison', icon: Home },
                      { id: 'terrain', label: 'Un terrain', icon: Map },
                      { id: 'local commercial', label: 'Un local commercial', icon: Store }
                    ].map((type) => (
                      <button
                        key={type.id}
                        type="button"
                        aria-pressed={formData.propertyType === type.id}
                        onClick={() => updateFormData('propertyType', formData.propertyType === type.id ? '' : type.id)}
                        className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 transition-all duration-300 ${
                          formData.propertyType === type.id
                            ? 'border-primary bg-red-50 text-primary'
                            : 'border-gray-200 text-gray-600 hover:border-red-300 hover:bg-red-50'
                        }`}
                      >
                        <type.icon className="mb-3 h-10 w-10" />
                        <span className="text-sm md:text-base font-medium text-center">{type.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Contact Information */}
            {currentStep === 2 && (
              <div className="space-y-6">
                {/* Récapitulatif du bien, modifiable en un clic */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 fade-in">
                  <div className="flex items-center gap-3 min-w-0 text-sm">
                    <Home className="h-5 w-5 text-primary shrink-0" />
                    {formData.propertyType || formData.address.trim() ? (
                      <span className="min-w-0 break-words text-gray-700">
                        {formData.propertyType && (
                          <strong className="font-semibold text-gray-900">{PROPERTY_LABELS[formData.propertyType]}</strong>
                        )}
                        {formData.propertyType && formData.address.trim() && ' · '}
                        {formData.address.trim()}
                      </span>
                    ) : (
                      <span className="text-gray-500">Adresse et type de bien non précisés</span>
                    )}
                  </div>
                  {!showFinalMessage && (
                    <button
                      type="button"
                      onClick={handleBack}
                      disabled={isSubmitting}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-primary hover:bg-red-50 transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                      {formData.propertyType || formData.address.trim() ? 'Modifier' : 'Compléter'}
                    </button>
                  )}
                </div>
                <div className="text-center fade-in">
                  <h2 className="text-3xl font-bold text-gray-800">
                    Votre estimation prend forme !
                  </h2>
                  <p className="mt-4 text-gray-700 leading-relaxed max-w-3xl mx-auto">
                    Nous disposons des premiers éléments pour débuter votre estimation. Renseignez vos coordonnées,
                    Élise Buil vous contactera sous 24&nbsp;h pour recueillir les informations complémentaires et
                    affiner la valeur de votre bien.
                  </p>
                </div>
                <hr className="border-gray-200" />
                <div className="space-y-4 fade-in">
                  <div className="flex justify-center gap-4">
                    {['monsieur', 'madame'].map((gender) => (
                      <button
                        key={gender}
                        onClick={() => updateContactData('gender', gender)}
                        className={`px-6 py-2 rounded-full text-lg transition-all duration-300 ${
                          formData.contact.gender === gender
                            ? 'bg-primary text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {gender.charAt(0).toUpperCase() + gender.slice(1)}
                      </button>
                    ))}
                  </div>
                  {[
                    { id: 'firstName', label: 'Prénom', placeholder: 'Caroline' },
                    { id: 'lastName', label: 'Nom', placeholder: 'Gomez' },
                    {
                      id: 'email',
                      label: 'Adresse mail',
                      placeholder: 'carolinegomez@gmail.com',
                      type: 'email'
                    },
                    {
                      id: 'phone',
                      label: 'Téléphone',
                      placeholder: '07 89 78 65 89',
                      type: 'tel'
                    }
                  ].map((field) => {
                    const highlight = showMissing && (
                      ((field.id === 'firstName' || field.id === 'lastName') && contactCheck.nameMissing) ||
                      ((field.id === 'email' || field.id === 'phone') && contactCheck.reachMissing) ||
                      (field.id === 'email' && contactCheck.emailInvalid)
                    )
                    return (
                    <div key={field.id} className="space-y-2">
                      <label htmlFor={field.id} className="block text-sm font-medium text-gray-700">
                        {field.label}
                      </label>
                      <input
                        id={field.id}
                        type={field.type || 'text'}
                        value={formData.contact[field.id as keyof typeof formData.contact]}
                        onChange={(e) => updateContactData(field.id, e.target.value)}
                        placeholder={field.placeholder}
                        className={`w-full rounded-lg border px-4 py-2 text-gray-800 placeholder-gray-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary transition-all duration-300 ${
                          highlight ? 'border-amber-400 bg-amber-50/60' : 'border-gray-200 bg-gray-50'
                        }`}
                      />
                    </div>
                    )
                  })}
                  <p className="text-xs text-gray-500">
                    Le minimum pour valider : votre prénom ou votre nom, et un email ou un téléphone.
                  </p>
                </div>
              </div>
            )}
          </div>

          {showFinalMessage && (
            <div className="mt-8 p-6 bg-green-50 border-2 border-green-500 rounded-xl text-center fade-in">
              <h2 className="text-2xl font-bold text-green-700 mb-4">Merci pour votre demande d'estimation !</h2>
              <p className="text-green-600">
                Nous avons bien reçu vos informations. Notre expert immobilier va étudier votre dossier et vous contactera dans les 48 heures avec une estimation détaillée de votre bien.
              </p>
            </div>
          )}

          {errorMessage && !showFinalMessage && (
            <div className="mt-8 p-6 bg-red-50 border-2 border-red-200 rounded-xl text-center fade-in">
              <h2 className="text-lg font-bold text-red-700 mb-2">L'envoi par email a échoué</h2>
              <p className="text-red-600">{errorMessage}</p>
            </div>
          )}

          {!showFinalMessage && currentStep < TOTAL_STEPS && (
            <div className="mt-8 flex justify-end fade-in">
              <button
                onClick={handleNext}
                className="flex items-center px-6 py-2 rounded-lg bg-primary text-white hover:bg-black transition-all duration-300"
              >
                {formData.address.trim() || formData.propertyType ? 'Étape suivante' : 'Passer cette étape'}
                <ArrowRight className="ml-2 h-5 w-5" />
              </button>
            </div>
          )}

          {!showFinalMessage && currentStep === TOTAL_STEPS && (
            <div className="mt-8 fade-in">
              {showMissing && !contactCheck.ok && (
                <p
                  role="alert"
                  className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                >
                  <Info className="h-4 w-4 mt-0.5 shrink-0" />
                  {contactCheck.message}
                </p>
              )}
              <button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 rounded-xl text-lg font-semibold bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-70 disabled:cursor-wait transition-all duration-300"
              >
                {isSubmitting ? 'Envoi en cours…' : 'Être recontacté pour mon estimation'}
              </button>
              <button
                onClick={handleBack}
                className="mt-4 mx-auto flex items-center text-sm text-gray-500 hover:text-gray-800 transition-colors"
              >
                <ChevronLeft className="mr-1 h-4 w-4" />
                Retour
              </button>
            </div>
          )}

          <p className="mt-6 text-center text-sm text-gray-500">
            Vos informations sont utilisées uniquement pour répondre à votre demande.
          </p>
        </div>
      </div>
    </div>
  )
}