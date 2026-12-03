/**
 * Demande rapide « estimer / vendre mon bien ».
 *
 * Partagé par le pop-up (après quelques secondes sur le site) et l'encart de
 * la page d'accueil : mêmes champs, même email, même mémoire « déjà envoyé /
 * fermé » pour ne pas solliciter deux fois le visiteur.
 */

export type QuickEstimateIntent = 'estimer' | 'vendre';

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/** Au moins 8 chiffres : numéro local (0690…) ou international (+590…). */
export function isValidPhone(phone: string): boolean {
  return phone.replace(/\D/g, '').length >= 8;
}

export type ContactCheck = {
  ok: boolean;
  /** Ce qu'il manque, formulé comme une consigne ; vide si tout va bien. */
  message: string;
  nameMissing: boolean;
  reachMissing: boolean;
  emailInvalid: boolean;
};

/**
 * Minimum pour valider une demande (estimation, pop-up, encart) :
 * un prénom ou un nom, et un email ou un téléphone valide.
 */
export function checkMinimumContact(contact: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}): ContactCheck {
  const hasName = Boolean(contact.firstName.trim() || contact.lastName.trim());
  const email = contact.email.trim();
  const emailInvalid = Boolean(email) && !isValidEmail(email);
  const hasReach = (Boolean(email) && !emailInvalid) || isValidPhone(contact.phone);

  let message = '';
  if (emailInvalid) {
    message = 'Votre adresse mail semble incomplète : vérifiez-la, ou laissez-la vide et indiquez un téléphone.';
  } else if (!hasName && !hasReach) {
    message = 'Pour valider votre demande, indiquez votre prénom ou votre nom, ainsi qu’un email ou un téléphone.';
  } else if (!hasName) {
    message = 'Pour valider votre demande, indiquez aussi votre prénom ou votre nom.';
  } else if (!hasReach) {
    message = 'Pour valider votre demande, indiquez aussi un email ou un téléphone pour que nous puissions vous joindre.';
  }

  return {
    ok: !message,
    message,
    nameMissing: !hasName,
    reachMissing: !hasReach && !emailInvalid,
    emailInvalid,
  };
}

// ---------------------------------------------------------------------------
// Mémoire du pop-up (jamais bloquante si le stockage est indisponible)
//
// - Fermé : il ne revient pas pendant la visite en cours (même après un
//   rechargement), mais réapparaît à chaque nouvelle ouverture du site
//   (nouvel onglet / nouvelle fenêtre) → sessionStorage.
// - Demande envoyée : il ne revient plus sur ce navigateur → localStorage.
// ---------------------------------------------------------------------------

const SUBMITTED_KEY = 'quick_estimate_submitted_at';
const DISMISSED_KEY = 'quick_estimate_popup_dismissed_at';

function readTimestamp(storage: () => Storage, key: string): number {
  try {
    return Number(storage().getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(storage: () => Storage, key: string): void {
  try {
    storage().setItem(key, String(Date.now()));
  } catch {
    /* navigation privée / stockage bloqué : sans conséquence */
  }
}

const local = () => window.localStorage;
const session = () => window.sessionStorage;

let dismissedThisSession = false;

export function markQuickEstimateSubmitted(): void {
  writeTimestamp(local, SUBMITTED_KEY);
}

export function markPopupDismissed(): void {
  dismissedThisSession = true;
  writeTimestamp(session, DISMISSED_KEY);
}

export function shouldShowEstimatePopup(): boolean {
  if (dismissedThisSession) return false;
  if (readTimestamp(local, SUBMITTED_KEY)) return false;
  return !readTimestamp(session, DISMISSED_KEY);
}
