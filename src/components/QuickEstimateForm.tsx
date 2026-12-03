import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import emailjs from 'emailjs-com';
import { ArrowRight, CheckCircle2, Info, Lock } from 'lucide-react';
import { submitLead, updateLeadStatus } from '../lib/leads';
import { trackEmailResult, trackFormStart, trackFormSubmit } from '../lib/tracking';
import {
  checkMinimumContact,
  markQuickEstimateSubmitted,
  type QuickEstimateIntent,
} from '../lib/quickEstimate';

type QuickEstimateFormProps = {
  /** Nom du formulaire dans les statistiques (/Gestion → Analytics). */
  form: 'estimation_popup' | 'estimation_accueil';
  onSubmitted?: () => void;
};

const INTENTS: { value: QuickEstimateIntent; label: string }[] = [
  { value: 'estimer', label: 'Estimer mon bien' },
  { value: 'vendre', label: 'Vendre mon bien' },
];

const SOURCE_LABEL: Record<QuickEstimateFormProps['form'], string> = {
  estimation_popup: 'pop-up',
  estimation_accueil: 'encart accueil',
};

const inputClass = (highlight: boolean) =>
  `w-full min-w-0 px-4 py-3 rounded-xl border text-base text-gray-900 placeholder:text-gray-400 outline-none transition focus:bg-white focus:border-gray-400 focus:ring-2 focus:ring-gray-900/10 ${
    highlight ? 'border-amber-400 bg-amber-50/60' : 'border-gray-200 bg-gray-50'
  }`;

/**
 * Mini-formulaire « estimer / vendre » : on récupère seulement les
 * coordonnées. La demande est enregistrée dans /Gestion → Demandes, puis
 * envoyée par email (EmailJS), comme les autres formulaires du site.
 */
export default function QuickEstimateForm({ form, onSubmitted }: QuickEstimateFormProps) {
  const id = useId();
  const [intent, setIntent] = useState<QuickEstimateIntent>('estimer');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);
  // Passe à true au premier clic : on indique alors ce qu'il manque (sans
  // jamais verrouiller le bouton) et le message se met à jour en direct.
  const [showMissing, setShowMissing] = useState(false);
  const check = checkMinimumContact({ firstName, lastName, email, phone });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (!check.ok) {
      setShowMissing(true);
      return;
    }

    const first = firstName.trim();
    const last = lastName.trim();
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();

    setError('');
    setIsSubmitting(true);
    trackFormSubmit(form);

    const fullName = `${first} ${last}`.trim();
    const project = `${intent === 'vendre' ? 'Vendre mon bien' : 'Estimer mon bien'} (demande rapide, ${SOURCE_LABEL[form]})`;

    const lead = await submitLead({
      type: intent === 'vendre' ? 'vendre' : 'estimation',
      contact: { name: fullName, email: cleanEmail, phone: cleanPhone },
      data: { firstName: first, lastName: last, project },
    });

    try {
      await emailjs.send(
        import.meta.env.VITE_EMAILJS_SERVICE_ID,
        import.meta.env.VITE_EMAILJS_VENDRE_TEMPLATE_ID,
        {
          name: first,
          surname: last,
          phone: cleanPhone,
          email: cleanEmail,
          project,
          availability: '',
        },
        import.meta.env.VITE_EMAILJS_USER_ID,
      );
      trackEmailResult(form, true);
      updateLeadStatus(lead, 'email_sent');
    } catch (sendError) {
      trackEmailResult(form, false);
      updateLeadStatus(lead, 'email_error', sendError instanceof Error ? sendError.message : 'Erreur EmailJS');
      if (!lead) {
        // Ni email ni enregistrement : la demande serait perdue.
        setError('L’envoi a échoué. Merci de réessayer ou d’appeler le 0690 59 05 65.');
        setIsSubmitting(false);
        return;
      }
    }

    markQuickEstimateSubmitted();
    setIsSubmitting(false);
    setIsSent(true);
    onSubmitted?.();
  };

  if (isSent) {
    return (
      <div className="text-center py-4" role="status">
        <CheckCircle2 className="mx-auto w-11 h-11 text-primary mb-3" />
        <p className="text-lg font-bold text-gray-900">
          Merci{firstName.trim() ? ` ${firstName.trim()}` : ''} !
        </p>
        <p className="text-sm text-gray-500 mt-1">
          Votre demande est bien reçue. Je vous recontacte sous 24&nbsp;h.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} onFocusCapture={() => trackFormStart(form)} noValidate className="space-y-3">
      <div role="radiogroup" aria-label="Votre projet" className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
        {INTENTS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={intent === option.value}
            onClick={() => setIntent(option.value)}
            className={`py-2.5 px-2 rounded-lg text-sm font-semibold transition-all ${
              intent === option.value
                ? 'bg-white text-primary shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${id}-first`} className="sr-only">Prénom</label>
          <input
            id={`${id}-first`}
            type="text"
            autoComplete="given-name"
            placeholder="Prénom"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className={inputClass(showMissing && check.nameMissing)}
          />
        </div>
        <div>
          <label htmlFor={`${id}-last`} className="sr-only">Nom</label>
          <input
            id={`${id}-last`}
            type="text"
            autoComplete="family-name"
            placeholder="Nom"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className={inputClass(showMissing && check.nameMissing)}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-phone`} className="sr-only">Téléphone</label>
        <input
          id={`${id}-phone`}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="Téléphone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className={inputClass(showMissing && check.reachMissing)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-email`} className="sr-only">Email</label>
        <input
          id={`${id}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass(showMissing && (check.reachMissing || check.emailInvalid))}
        />
      </div>

      {showMissing && !check.ok && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
        >
          <Info className="h-4 w-4 mt-0.5 shrink-0" />
          {check.message}
        </p>
      )}
      {error && (
        <p className="text-sm text-primary font-medium" role="alert">{error}</p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="group w-full flex items-center justify-center gap-2 bg-gray-900 hover:bg-black disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3.5 px-4 rounded-xl transition-colors"
      >
        {isSubmitting
          ? 'Envoi en cours…'
          : intent === 'vendre'
          ? 'Être recontacté'
          : 'Recevoir mon estimation'}
        {!isSubmitting && <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />}
      </button>

      <p className="flex items-center justify-center gap-1.5 text-xs text-gray-400">
        <Lock className="w-3 h-3" />
        Réponse sous 24&nbsp;h · Gratuit et sans engagement
      </p>
    </form>
  );
}
