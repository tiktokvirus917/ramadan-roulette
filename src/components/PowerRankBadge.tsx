import { Crown } from 'lucide-react';
import { formatWesternNumber } from '../i18n';

interface PowerRankBadgeProps {
  rank: number;
  variant?: 'standard' | 'compact';
  inverse?: boolean;
  normalLabel?: string;
  showSeat?: boolean;
}

/**
 * Unified Tier Badge mapped directly to the 8 Seeding Pots:
 * - Pot 1 (Ranks #1–#8):  ALL display Gold Crown `RANK 1`
 * - Pot 2 (Ranks #9–#16): ALL display Platinum Silver `RANK 2`
 * - Pot 3 (Ranks #17–#24): ALL display Burnished Bronze `RANK 3`
 * - Pots 4–8 (Ranks #25–#64): Normal participants (clean/neutral or seat # while editing)
 */
export function PowerRankBadge({
  rank,
  variant = 'standard',
  inverse = false,
  normalLabel,
  showSeat = false,
}: PowerRankBadgeProps) {
  const displayNum = formatWesternNumber(rank);
  const isRank1 = rank >= 1 && rank <= 8;
  const isRank2 = rank >= 9 && rank <= 16;
  const isRank3 = rank >= 17 && rank <= 24;

  if (variant === 'compact') {
    if (isRank1) {
      return (
        <span
          title="RANK 1"
          className="inline-flex items-center justify-center gap-0.5 px-1 h-[14px] rounded bg-gradient-to-b from-[#FFF3BA] via-[#F5C451] to-[#B45309] text-[#1A0D02] text-[8px] font-black leading-none shadow-[0_0_8px_rgba(245,196,81,0.55)] shrink-0 tabular-western"
        >
          <Crown className="w-2.5 h-2.5 fill-current shrink-0" />
          <span>1</span>
        </span>
      );
    }
    if (isRank2) {
      return (
        <span
          title="RANK 2"
          className="inline-flex items-center justify-center px-1.5 h-[14px] rounded bg-gradient-to-b from-[#F8FAFC] via-[#CBD5E1] to-[#64748B] text-[#0F172A] text-[8px] font-black leading-none shrink-0 tabular-western"
        >
          2
        </span>
      );
    }
    if (isRank3) {
      return (
        <span
          title="RANK 3"
          className="inline-flex items-center justify-center px-1.5 h-[14px] rounded bg-gradient-to-b from-[#FED7AA] via-[#EA580C] to-[#7C2D12] text-white text-[8px] font-black leading-none shrink-0 tabular-western"
        >
          3
        </span>
      );
    }
    if (showSeat) {
      return (
        <span
          className={`text-[8.5px] font-bold tabular-western shrink-0 ${
            inverse ? 'text-[#5E3704]/75' : 'text-white/50'
          }`}
        >
          #{displayNum}
        </span>
      );
    }
    return null;
  }

  // Standard Full-Detail Tier Badge
  if (isRank1) {
    return (
      <span className="inline-flex items-center gap-1 px-2 h-6 rounded-lg bg-gradient-to-b from-[#FFF3BA] via-[#F5C451] to-[#B45309] border border-[#FFF8DC] text-[#1A0D02] text-[10.5px] font-black shadow-[0_0_12px_rgba(245,196,81,0.4)] tabular-western shrink-0 whitespace-nowrap">
        <Crown className="w-3 h-3 fill-current shrink-0" />
        <span>RANK 1</span>
      </span>
    );
  }

  if (isRank2) {
    return (
      <span className="inline-flex items-center justify-center px-2 h-6 rounded-lg bg-gradient-to-b from-[#F8FAFC] via-[#CBD5E1] to-[#64748B] border border-white/80 text-[#0F172A] text-[10.5px] font-black shadow-sm tabular-western shrink-0 whitespace-nowrap">
        RANK 2
      </span>
    );
  }

  if (isRank3) {
    return (
      <span className="inline-flex items-center justify-center px-2 h-6 rounded-lg bg-gradient-to-b from-[#FED7AA] via-[#EA580C] to-[#7C2D12] border border-[#FDBA74]/80 text-white text-[10.5px] font-black shadow-sm tabular-western shrink-0 whitespace-nowrap">
        RANK 3
      </span>
    );
  }

  if (showSeat) {
    return (
      <span
        className={`inline-flex items-center justify-center min-w-[34px] px-1.5 h-6 rounded-lg border text-[11px] font-bold tabular-western shrink-0 whitespace-nowrap ${
          inverse
            ? 'bg-[#5E3704]/15 border-[#5E3704]/30 text-[#5E3704]'
            : 'bg-[#101524] border-white/15 text-[#9BB0CE]'
        }`}
      >
        #{displayNum}
      </span>
    );
  }

  if (normalLabel) {
    return (
      <span
        className={`inline-flex items-center justify-center px-2 h-6 rounded-lg border text-[10.5px] font-bold shrink-0 whitespace-nowrap ${
          inverse
            ? 'bg-[#5E3704]/15 border-[#5E3704]/30 text-[#5E3704]'
            : 'bg-[#0C111E] border-white/12 text-[#94A3B8]'
        }`}
      >
        {normalLabel}
      </span>
    );
  }

  return null;
}
