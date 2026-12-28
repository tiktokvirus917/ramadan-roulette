import { useEffect, useMemo, useState } from 'react';
import { Crown, Lock, Search, Trophy, X } from 'lucide-react';
import { Locale, ParticipantRecord, TournamentState } from '../types';
import { containsArabic, formatWesternNumber, TRANSLATIONS } from '../i18n';
import { hasParticipantAdvanced, makeMatchKey } from '../tournament/bracketEngine';
import { normalizeNameKey } from '../tournament/seedingEngine';
import { ChampionshipLogo } from './ChampionshipLogo';
import { NanoIconBadge } from './NanoIconBadge';
import { PowerRankBadge } from './PowerRankBadge';

interface ParticipantsModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  participants: ParticipantRecord[];
  tournament: TournamentState;
  isOwner: boolean;
  rankByName?: Record<string, number>;
}

/**
 * Permanently stored Participants directory modal ("المشاركين") in Midnight Sapphire Navy & Royal Gold.
 * Responsive across all screen sizes: sleek card layout on mobile, structured table on desktop.
 */
export function ParticipantsModal({
  open,
  onClose,
  locale,
  participants,
  tournament,
  isOwner,
  rankByName,
}: ParticipantsModalProps) {
  const t = TRANSLATIONS[locale];
  const [queryText, setQueryText] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const rows = useMemo(() => {
    return participants.map((p) => {
      const match = tournament.matches[makeMatchKey('R64', p.matchIndex)];
      const opponent = p.seatSide === 'A' ? match?.slotB ?? '' : match?.slotA ?? '';
      const isChampion = Boolean(tournament.champion && tournament.champion === p.name);
      const advanced = hasParticipantAdvanced(tournament.matches, p.matchIndex, p.seatSide);
      const wing = p.matchIndex < 16 ? t.leftWing : t.rightWing;
      return {
        ...p,
        opponent,
        isChampion,
        advanced,
        wing,
      };
    });
  }, [participants, tournament, t.leftWing, t.rightWing]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.opponent.toLowerCase().includes(q) ||
        String(r.matchIndex + 1).includes(q) ||
        String(r.drawOrder).includes(q)
    );
  }, [rows, queryText]);

  if (!open) return null;

  const renderStatus = (row: (typeof rows)[number]) => {
    if (row.isChampion) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#FFE184]">
          <Crown className="w-3.5 h-3.5 text-[#F5C451]" />
          {t.statusChampion}
        </span>
      );
    }
    if (row.advanced) {
      return (
        <span className="text-xs font-semibold text-[#6EE7B7]">
          {t.statusAdvanced}
        </span>
      );
    }
    if (row.opponent) {
      return (
        <span className="text-xs font-medium text-[#CBD5E1]">
          {t.statusPaired}
        </span>
      );
    }
    return (
      <span className="text-xs font-medium text-[#F5C451]">
        {t.statusAwaiting}
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#020308]/88"
      dir={t.dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="participants-directory-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#080B14] border-2 border-[#E2B24E]/50 shadow-[0_32px_90px_rgba(0,0,0,0.92)] overflow-hidden modal-reveal">
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#FFE184] to-transparent" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-[#E2B24E]/22">
          <div className="flex items-center gap-3.5 min-w-0">
            <NanoIconBadge variant="participants" size="sm" />
            <ChampionshipLogo size="sm" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#F5C451] mb-0.5 truncate">
                {t.tournamentFullTitle}
              </p>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2
                  id="participants-directory-title"
                  className="text-lg sm:text-xl font-bold text-[#FFF8E7] tracking-tight"
                >
                  {t.participantsTitle}
                </h2>
                <span className="text-sm font-bold text-[#FFE184] tabular-western">
                  {formatWesternNumber(participants.length)} / 64
                </span>
              </div>
              <p className="text-xs text-[#B6C5DC] mt-1 flex items-center gap-1.5">
                {!isOwner && <Lock className="w-3 h-3 text-[#F5C451]" />}
                <span>{t.participantsSubtitle}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-9 h-9 rounded-xl bg-[#0D1220] hover:bg-[#171E32] border border-[#E2B24E]/30 text-[#E5D4B3] hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Toolbar */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-[#E2B24E]/15 bg-[#05070E]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#9BB0CE] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={t.searchParticipants}
              className="w-full h-10 ps-10 pe-4 rounded-xl bg-[#0D1220] border border-[#E2B24E]/28 text-sm text-[#FFF8E7] placeholder-[#6B7E9E] focus:outline-none focus:border-[#FFE184]"
            />
          </div>
        </div>

        {/* Responsive Content */}
        <div className="flex-1 overflow-y-auto royal-scroll px-4 sm:px-6 py-4">
          {filtered.length === 0 ? (
            <div className="py-16 text-center flex flex-col items-center gap-3">
              <Trophy className="w-9 h-9 text-[#E2B24E]/45" />
              <p className="text-sm text-[#95A8C4] max-w-sm">
                {t.noParticipantsYet}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile & Small Tablet Cards (< md) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 md:hidden">
                {filtered.map((row) => {
                  const nameArabic = containsArabic(row.name);
                  const oppArabic = containsArabic(row.opponent);
                  const seatRank =
                    typeof row.rank === 'number'
                      ? row.rank
                      : rankByName
                        ? rankByName[normalizeNameKey(row.name)]
                        : undefined;
                  return (
                    <div
                      key={row.id}
                      className="rounded-xl bg-[#0D1220] border border-[#E2B24E]/30 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#FFE184] tabular-western">
                          #{formatWesternNumber(row.drawOrder)} · {t.matchLabel} #
                          {formatWesternNumber(row.matchIndex + 1)}
                        </span>
                        {renderStatus(row)}
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        {seatRank !== undefined && (
                          <PowerRankBadge rank={seatRank} normalLabel={t.normalTierShort} />
                        )}
                        <div
                          dir={nameArabic ? 'rtl' : 'ltr'}
                          className="text-sm font-bold text-[#FFF8E7] truncate"
                        >
                          {row.name}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#B6C5DC]">
                        <span className="truncate">
                          {t.opponentCol}:{' '}
                          {row.opponent ? (
                            <span
                              dir={oppArabic ? 'rtl' : 'ltr'}
                              className="text-[#FFF8E7] font-medium"
                            >
                              {row.opponent}
                            </span>
                          ) : (
                            <span className="italic text-[#7C91B0]">{t.awaitingOpponent}</span>
                          )}
                        </span>
                        <span className="text-[11px] text-[#95A8C4] shrink-0">
                          {row.wing}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Structured Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2B24E]/22 text-[11px] font-semibold uppercase tracking-wider text-[#D4B46A]">
                      <th className="py-2.5 px-2 text-start w-12">{t.drawOrderCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.participantCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.matchupCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.opponentCol}</th>
                      <th className="py-2.5 px-3 text-end">{t.statusCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2B24E]/12">
                    {filtered.map((row) => {
                      const nameArabic = containsArabic(row.name);
                      const oppArabic = containsArabic(row.opponent);
                      const seatRank =
                        typeof row.rank === 'number'
                          ? row.rank
                          : rankByName
                            ? rankByName[normalizeNameKey(row.name)]
                            : undefined;
                      return (
                        <tr
                          key={row.id}
                          className="hover:bg-[#0E1424]/90 transition-colors"
                        >
                          <td className="py-2.5 px-2 font-bold text-[#FFE184] tabular-western">
                            #{formatWesternNumber(row.drawOrder)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2 min-w-0">
                              {seatRank !== undefined && (
                                <PowerRankBadge rank={seatRank} normalLabel={t.normalTierShort} />
                              )}
                              <span
                                dir={nameArabic ? 'rtl' : 'ltr'}
                                className="font-semibold text-[#FFF8E7]"
                              >
                                {row.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#E2CEAA] whitespace-nowrap">
                            <span className="tabular-western font-medium text-[#FFE184]">
                              {t.matchLabel} #{formatWesternNumber(row.matchIndex + 1)}
                            </span>
                            <span className="text-[#6B7E9E] mx-1.5">·</span>
                            <span className="text-xs text-[#A5B6CF]">{row.wing}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            {row.opponent ? (
                              <span
                                dir={oppArabic ? 'rtl' : 'ltr'}
                                className="text-[#FFF2CE]"
                              >
                                {row.opponent}
                              </span>
                            ) : (
                              <span className="text-xs text-[#7C91B0] italic">
                                {t.awaitingOpponent}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-end whitespace-nowrap">
                            {renderStatus(row)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
