import { memo } from 'react';

export const CHAMPIONSHIP_LOGO_SRC =
  '/assets/aistudio/__________________84__990af425.png';

interface ChampionshipLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<ChampionshipLogoProps['size']>, string> = {
  xs: 'w-9 h-9 p-1',
  sm: 'w-11 h-11 p-1.5',
  md: 'w-16 h-16 p-2',
  lg: 'w-20 h-20 p-2.5',
  xl: 'w-28 h-28 p-3',
};

/**
 * Crisp Midnight Sapphire & Burnished Royal Gold Medallion framing the official Championship Crest.
 * Converts the white crest strokes into gleaming royal gold while `mix-blend-screen` cleanly drops black pixels.
 */
export const ChampionshipLogo = memo(function ChampionshipLogo({
  size = 'md',
  className = '',
  alt = 'Championship Crest',
}: ChampionshipLogoProps) {
  return (
    <div
      className={`relative rounded-full overflow-hidden shrink-0 flex items-center justify-center border-2 border-[#F5C451]/75 shadow-[0_0_24px_rgba(245,196,81,0.34)] select-none ${SIZE_CLASSES[size]} ${className}`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, rgba(34, 58, 120, 0.85) 0%, rgba(12, 22, 49, 0.96) 62%, #050917 100%)',
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[3px] rounded-full border border-[#FFF1B5]/35"
      />
      <img
        src={CHAMPIONSHIP_LOGO_SRC}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        style={{
          filter: 'sepia(1) saturate(3.2) hue-rotate(6deg) brightness(1.04)',
        }}
        className="relative z-10 w-full h-full object-contain mix-blend-screen pointer-events-none"
      />
    </div>
  );
});
