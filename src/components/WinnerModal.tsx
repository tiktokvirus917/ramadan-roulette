import { useEffect } from 'react';
import { ArrowDownRight, ShieldCheck } from 'lucide-react';
import { Locale, WinnerReveal } from '../types';
import { containsArabic, formatWesternNumber, TRANSLATIONS } from '../i18n';
import { ChampionshipLogo } from './ChampionshipLogo';
import { NanoIconBadge } from './NanoIconBadge';

interface WinnerModalProps {
  winner: WinnerReveal | null;
  locale: Locale;
  hasBracketSpace: boolean;
  pendingOpponentName?: string;
  onConfirmPlace: () => void;
  onKeepName: () => void;
}

/**
 * Ceremonial Midnight Sapphire & Royal Gold Winner Reveal Overlay.
 */
export function WinnerModal({
  winner,
  locale,
  hasBracketSpace,
  pendingOpponentName,
  onConfirmPlace,
  onKeepName,
}: WinnerModalProps) {
  const t = TRANSLATIONS[locale];

  useEffect(() => {
    if (!winner) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onConfirmPlace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onKeepName();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [winner, onConfirmPlace, onKeepName]);

  if (!winner) return null;

  const isArabicName = containsArabic(winner.entry.label);
  const isArabicOpp = Boolean(pendingOpponentName && containsArabic(pendingOpponentName));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[#020308]/88"
      dir={t.dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-reveal-title"
    >
      <div className="relative w-full max-w-[520px] rounded-2xl bg-[#080B14] border-2 border-[#E2B24E]/60 shadow-[0_32px_90px_rgba(0,0,0,0.92)] overflow-hidden modal-reveal">
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#FFE184] to-transparent" />

        <div className="px-7 pt-8 pb-7 flex flex-col items-center text-center">
          <div className="flex items-center justify-center gap-3 mb-3">
            <ChampionshipLogo size="lg" />
            <NanoIconBadge variant="trophy" size="md" />
          </div>

          <p className="text-[11px] font-bold tracking-wide text-[#F5C451] mb-2">
            {t.tournamentFullTitle}
          </p>

          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#E5C885] mb-3">
            <span className="tabular-western text-[#FFE497]">
              {t.roundPrefix} {formatWesternNumber(winner.round)}
            </span>
            <span aria-hidden="true" className="text-[#E2B24E]">
              ·
            </span>
            <span>
              {winner.isFinalSurvivor ? t.finalChampionLabel : t.selectedLabel}
            </span>
          </div>

          <div className="flex items-center justify-center gap-3 w-full max-w-[240px] mb-5">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#F5C451]/70" />
            <span className="w-2 h-2 rotate-45 bg-[#FFE184]" />
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#F5C451]/70" />
          </div>

          <h2
            id="winner-reveal-title"
            dir={isArabicName ? 'rtl' : 'ltr'}
            style={{ textWrap: 'balance' }}
            className={`text-4xl sm:text-5xl font-bold text-[#FFF8E7] tracking-tight leading-tight break-words max-w-full mb-4 drop-shadow-[0_4px_20px_rgba(245,196,81,0.32)] ${
              isArabicName ? '' : 'font-display'
            }`}
          >
            {winner.entry.label}
          </h2>

          {hasBracketSpace && pendingOpponentName && (
            <p className="text-xs text-[#E5D4B3] mb-6 flex items-center gap-2">
              <span className="font-bold text-[#F5C451]">{t.vsLabel}</span>
              <span
                dir={isArabicOpp ? 'rtl' : 'ltr'}
                className="font-semibold text-[#FFF8E7]"
              >
                {pendingOpponentName}
              </span>
            </p>
          )}
          {(!hasBracketSpace || !pendingOpponentName) && <div className="mb-4" />}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full">
            <button
              type="button"
              onClick={onConfirmPlace}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-b from-[#34D399] via-[#16A34A] to-[#15803D] hover:from-[#4ADE80] hover:to-[#16A34A] border-2 border-[#F5C451] text-white text-sm font-extrabold shadow-[0_8px_24px_rgba(22,163,74,0.42)] flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer"
            >
              <ArrowDownRight className="w-4 h-4" />
              <span>{hasBracketSpace ? t.placeInBracket : t.removeAndContinue}</span>
            </button>
            <button
              type="button"
              onClick={onKeepName}
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#0E1322] hover:bg-[#161E34] border border-[#E2B24E]/40 text-[#F5E6C8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#F5C451]" />
              <span>{t.keepName}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
