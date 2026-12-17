import type { User } from '@/services/api/types';
import { useProtectedImage } from '@/hooks/useProtectedImage';
import { cx } from '@/components/ui';

export const DEFAULT_AVATAR_URL = '/default-avatar.svg';

const SIZES = { sm: 'h-9 w-9', md: 'h-10 w-10', xl: 'h-20 w-20' } as const;

/** Default circular profile picture shown when a user has not uploaded a photo yet. */
export function DefaultAvatar({ size = 'md', className, alt = '' }: { size?: keyof typeof SIZES; className?: string; alt?: string }) {
  return (
    <img
      src={DEFAULT_AVATAR_URL}
      alt={alt}
      className={cx('shrink-0 rounded-full border border-line object-cover', SIZES[size], className)}
    />
  );
}

/** The signed-in user's profile photo (loaded with the login), or the default profile picture. */
export function UserAvatar({ user, size = 'md', className }: { user: User; size?: keyof typeof SIZES; className?: string }) {
  const img = useProtectedImage(user.photo_url ?? null);
  const box = cx('shrink-0 rounded-full border border-line object-cover', SIZES[size], className);
  if (user.photo_url && img.url) return <img src={img.url} alt="" className={box} data-testid="user-avatar-photo" />;
  return <img src={DEFAULT_AVATAR_URL} alt="" className={box} data-testid="user-avatar-default" />;
}
