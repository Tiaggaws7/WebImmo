import profilePicture400 from '../assets/profile_picture-400.webp';
import profilePicture800 from '../assets/profile_picture.jpg';
import profileAvatar from '../assets/profile_avatar.webp';

type ProfilePictureProps = {
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** 'avatar' : recadrage carré centré sur le visage, pour les pastilles rondes. */
  variant?: 'portrait' | 'avatar';
};

/**
 * Photo d'Elise BUIL en version responsive.
 *
 * - portrait : WebP 400 px (q90) + JPEG 800 px, photo en pied.
 * - avatar : carré 192 px centré sur le visage (pastilles rondes jusqu'à 96 px en 2x).
 */
export default function ProfilePicture({
  className = '',
  sizes = '(min-width: 1024px) 400px, 90vw',
  priority = false,
  variant = 'portrait',
}: ProfilePictureProps) {
  if (variant === 'avatar') {
    return (
      <img
        src={profileAvatar}
        width={192}
        height={192}
        alt="Elise BUIL"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        className={className}
      />
    );
  }

  return (
    <img
      src={profilePicture800}
      srcSet={`${profilePicture400} 400w, ${profilePicture800} 800w`}
      sizes={sizes}
      width={800}
      height={1170}
      alt="Elise BUIL"
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      className={className}
    />
  );
}
