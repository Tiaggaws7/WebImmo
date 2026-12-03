/**
 * Validation des coordonnées partagée par les formulaires de demande
 * (« Estimer mon bien » et l'encart de la page d'accueil).
 */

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
