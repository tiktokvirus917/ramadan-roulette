import drawBowlIconUrl from '../assets/images/icon_draw_bowl_badge_1798389738104.jpg';
import trophyCrestIconUrl from '../assets/images/icon_royal_trophy_crest_1798389738382.jpg';
import participantsCrestIconUrl from '../assets/images/icon_participants_crest_1798389738994.jpg';

export type NanoIconVariant = 'bowl' | 'trophy' | 'participants';

interface NanoIconBadgeProps {
  variant: NanoIconVariant;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const ICON_SRC: Record<NanoIconVariant, string> = {
  bowl: drawBowlIconUrl,
  trophy: trophyCrestIconUrl,
  participants: participantsCrestIconUrl,
};

const SIZE_CLASSES: Record<NonNullable<NanoIconBadgeProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

/**
 * Circular burnished-gold framed UI medallion displaying bespoke Nano Banana 3 iconography.
 */
export function NanoIconBadge({
  variant,
  size = 'sm',
  className = '',
}: NanoIconBadgeProps) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center rounded-full overflow-hidden bg-[#060911] border border-[#E6B84C]/75 shadow-[0_0_14px_rgba(245,196,81,0.28)] shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={ICON_SRC[variant]}
        alt=""
        draggable={false}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover scale-[1.16] select-none pointer-events-none"
      />
    </span>
  );
}
