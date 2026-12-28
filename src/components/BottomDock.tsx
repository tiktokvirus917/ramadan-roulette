import { useState, useEffect, FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crown,
  List,
  Lock,
  Play,
  Plus,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  Locale,
  ParticipantRecord,
  RankedCompetitor,
  RouletteEntry,
  SeedingState,
  SpinPhase,
  TournamentState,
} from '../types';
import { containsArabic, formatWesternNumber, TRANSLATIONS } from '../i18n';
import { MAX_COMPETITORS } from '../tournament/bracketEngine';
import { countFilledInRange, StrengthTier } from '../tournament/seedingEngine';
import { PowerRankBadge } from './PowerRankBadge';

interface BottomDockProps {
  locale: Locale;
  entries: RouletteEntry[];
  rankedCompetitors: RankedCompetitor[];
  seeding: SeedingState;
  drawnPotCounts?: Record<number, number>;
  participants: ParticipantRecord[];
  tournament: TournamentState;
  spinPhase: SpinPhase;
  collapsed: boolean;
  trayOpen: boolean;
  onTrayOpenChange: (open: boolean) => void;
  isOwner: boolean;
  onOpenOwnerAuth: () => void;
  onOpenParticipants: () => void;
  onScrollToBracket: () => void;
  onToggleCollapse: () => void;
  onAddEntry: (name: string, tier?: StrengthTier) => boolean;
  onReplaceEntriesFromText: (multilineText: string) => void;
  onRemoveEntry: (id: string) => void;
  onRemoveRankedEntry: (rank: number) => void;
  onFillSample64: () => void;
  onShuffleEntries: () => void;
  onClearEntries: () => void;
  onSpin: () => void;
  feedbackNotice: string | null;
}

/**
 * Center Bottom Glossy Emerald-Gold Draw CTA + Power-Ranked Quick-Add Dock (TOP 1-3 / #1-64).
 */
export function BottomDock({
  locale,
  entries,
  rankedCompetitors,
  seeding,
  drawnPotCounts,
  spinPhase,
  collapsed,
  trayOpen,
  onTrayOpenChange,
  isOwner,
  onOpenOwnerAuth,
  onToggleCollapse,
  onAddEntry,
  onReplaceEntriesFromText,
  onRemoveEntry,
  onRemoveRankedEntry,
  onFillSample64,
  onShuffleEntries,
  onClearEntries,
  onSpin,
  feedbackNotice,
}: BottomDockProps) {
  const t = TRANSLATIONS[locale];
  const [quickInput, setQuickInput] = useState('');
  const [selectedTier, setSelectedTier] = useState<StrengthTier>('normal');
  const [bulkDraft, setBulkDraft] = useState('');

  const isBusy = spinPhase === 'anticipation' || spinPhase === 'spinning';
  const isRosterEditable = seeding.phase === 'ranking';
  const usesRankedRoster = rankedCompetitors.length > 0 || seeding.phase !== 'ranking';
  const totalDisplayed = usesRankedRoster ? rankedCompetitors.length : entries.length;
  const readyFor64Commit = isRosterEditable && rankedCompetitors.length === MAX_COMPETITORS;

  const drawnNormalCount =
    (drawnPotCounts?.[4] ?? 0) +
    (drawnPotCounts?.[5] ?? 0) +
    (drawnPotCounts?.[6] ?? 0) +
    (drawnPotCounts?.[7] ?? 0) +
    (drawnPotCounts?.[8] ?? 0);
  const r1Count = countFilledInRange(seeding.rosterByRank, 1, 8) + (drawnPotCounts?.[1] ?? 0);
  const r2Count = countFilledInRange(seeding.rosterByRank, 9, 16) + (drawnPotCounts?.[2] ?? 0);
  const r3Count = countFilledInRange(seeding.rosterByRank, 17, 24) + (drawnPotCounts?.[3] ?? 0);
  const normalCount = countFilledInRange(seeding.rosterByRank, 25, 64) + drawnNormalCount;

  const activeTierHint =
    selectedTier === 'rank1'
      ? `${t.pot1TierHint} (${formatWesternNumber(r1Count)}/8)`
      : selectedTier === 'rank2'
        ? `${t.pot2TierHint} (${formatWesternNumber(r2Count)}/8)`
        : selectedTier === 'rank3'
          ? `${t.pot3TierHint} (${formatWesternNumber(r3Count)}/8)`
          : `${t.normalPotsHint} (${formatWesternNumber(normalCount)}/40)`;

  useEffect(() => {
    if (isBusy || collapsed || !isOwner) {
      onTrayOpenChange(false);
    }
  }, [isBusy, collapsed, isOwner, onTrayOpenChange]);

  useEffect(() => {
    if (trayOpen) {
      const list = usesRankedRoster
        ? rankedCompetitors.map((c) => c.name)
        : entries.map((e) => e.label);
      setBulkDraft(list.join('\n'));
    }
  }, [trayOpen, usesRankedRoster, rankedCompetitors, entries]);

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isRosterEditable || isBusy) return;
    const cleaned = quickInput.trim();
    if (!cleaned) return;
    const accepted = onAddEntry(cleaned, selectedTier);
    if (accepted) {
      setQuickInput('');
    }
  };

  const handleApplyBulk = () => {
    if (!isRosterEditable) return;
    onReplaceEntriesFromText(bulkDraft);
    onTrayOpenChange(false);
  };

  const ctaLabel = isBusy
    ? t.spinning
    : readyFor64Commit
      ? t.startSeededDrawBtn
      : seeding.phase === 'committed'
        ? `${t.spin} · ${t.potLabel} ${formatWesternNumber(seeding.currentPot)}`
        : t.spin;

  return (
    <>
      {/* CENTER BOTTOM GLOSSY EMERALD-GOLD DRAW CTA + POWER-RANKED OWNER DOCK */}
      <div
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(820px,96vw)] flex flex-col items-center pointer-events-none"
        dir={t.dir}
      >
        {/* Expandable 64-Entry & Bulk-Paste Tray (Owner Only) */}
        {isOwner && trayOpen && !collapsed && (
          <div className="pointer-events-auto w-full mb-2.5 rounded-2xl bg-[#080B14]/96 border-2 border-[#E2B24E]/45 shadow-[0_24px_64px_rgba(0,0,0,0.88)] overflow-hidden modal-reveal">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#E2B24E]/20">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#FFE8A3]">
                <span>{t.entries}</span>
                <span className="tabular-western text-[#F5C451]">
                  {formatWesternNumber(totalDisplayed)} / {formatWesternNumber(MAX_COMPETITORS)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {isRosterEditable && rankedCompetitors.length < MAX_COMPETITORS && (
                  <button
                    type="button"
                    onClick={onFillSample64}
                    className="px-2.5 py-1.5 rounded-lg bg-[#141C32] hover:bg-[#1E2A4A] border border-[#E2B24E]/35 text-xs font-bold text-[#FFE184] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t.fillSample64}</span>
                  </button>
                )}
                {isRosterEditable && totalDisplayed > 1 && (
                  <button
                    type="button"
                    onClick={onShuffleEntries}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#E5D4B3] hover:text-[#FFE184] hover:bg-[#16254A] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>{t.shuffle}</span>
                  </button>
                )}
                {isRosterEditable && totalDisplayed > 0 && (
                  <button
                    type="button"
                    onClick={onClearEntries}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#FCA5A5] hover:text-white hover:bg-[#3A161F] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.clearAll}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTrayOpenChange(false)}
                  aria-label={t.close}
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-[#D4B46A] hover:text-white hover:bg-[#16254A] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E2B24E]/15">
              <div className="p-4 flex flex-col gap-3">
                <textarea
                  value={bulkDraft}
                  disabled={!isRosterEditable}
                  onChange={(e) => setBulkDraft(e.target.value)}
                  placeholder={t.paste64Names}
                  rows={6}
                  className="w-full h-40 resize-none rounded-xl bg-[#04060D] border border-[#E2B24E]/30 px-3.5 py-2.5 text-sm text-[#FFF8E7] placeholder-[#6B7E9E] focus:outline-none focus:border-[#FFE184] royal-scroll leading-relaxed disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={!isRosterEditable}
                  onClick={handleApplyBulk}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-b from-[#FFE184] via-[#F5C451] to-[#C6811E] hover:from-[#FFF0AA] hover:to-[#D99126] text-[#1A0E03] text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {t.applyRoster64}
                </button>
              </div>

              <div className="p-4 flex flex-col max-h-56 overflow-y-auto royal-scroll">
                {usesRankedRoster ? (
                  rankedCompetitors.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-xs text-[#8DA0BD] text-center py-8">
                      {t.emptyEntries}
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {rankedCompetitors.map((item) => {
                        const isAr = containsArabic(item.name);
                        return (
                          <li
                            key={item.rank}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0D1220] hover:bg-[#151D31] transition-colors text-sm"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <PowerRankBadge rank={item.rank} normalLabel={t.normalTierShort} />
                              <span
                                dir={isAr ? 'rtl' : 'ltr'}
                                className="text-[#FFF8E7] font-semibold truncate"
                              >
                                {item.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-bold text-[#9BB0CE] tabular-western">
                                P{formatWesternNumber(item.pot)}
                              </span>
                              {isRosterEditable && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveRankedEntry(item.rank)}
                                  aria-label={t.removeEntry}
                                  className="p-1 rounded-md text-[#8DA0BD] hover:text-[#FCA5A5] hover:bg-[#3A161F] transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : entries.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#8DA0BD] text-center py-8">
                    {t.emptyEntries}
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {entries.map((item, idx) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#0D1220] hover:bg-[#151D31] transition-colors text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[11px] font-bold text-[#F5C451] tabular-western w-5 shrink-0">
                            {formatWesternNumber(idx + 1)}
                          </span>
                          <span className="text-[#FFF8E7] truncate">{item.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveEntry(item.id)}
                          aria-label={t.removeEntry}
                          className="p-1 rounded-md text-[#8DA0BD] hover:text-[#FCA5A5] hover:bg-[#3A161F] transition-colors shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Signature Glossy Emerald-Green & Burnished-Gold Draw Button */}
        {isOwner ? (
          <div className="pointer-events-auto flex flex-col items-center w-full gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onSpin}
              className="relative h-12 sm:h-13 min-w-[216px] sm:min-w-[260px] px-8 rounded-full bg-gradient-to-b from-[#4ADE80] via-[#16A34A] to-[#14532D] hover:from-[#86EFAC] hover:via-[#22C55E] hover:to-[#166534] active:scale-[0.97] border-[3px] border-[#F5C451] shadow-[0_10px_30px_rgba(0,0,0,0.72),0_0_24px_rgba(34,197,94,0.38)] flex items-center justify-center gap-2.5 text-white font-extrabold text-sm sm:text-base transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <span
                aria-hidden="true"
                className="absolute -left-2.5 w-3.5 h-3.5 rotate-45 bg-[#FFE184] border border-[#78350F]"
              />
              <span
                aria-hidden="true"
                className="absolute -right-2.5 w-3.5 h-3.5 rotate-45 bg-[#FFE184] border border-[#78350F]"
              />
              {isBusy ? (
                <RotateCw className="w-5 h-5 animate-spin fill-current/10" />
              ) : (
                <Play className="w-5 h-5 fill-white text-white" />
              )}
              <span>{ctaLabel}</span>
            </button>

            {/* Quick-Add Ranked Entry + Drawer Collapse Bar */}
            <div className="w-full flex flex-col items-center">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={collapsed ? t.showDock : t.hideDock}
                className="flex items-center gap-1 px-3 py-0.5 rounded-t-lg bg-[#080B14]/94 border border-b-0 border-[#E2B24E]/35 text-[10px] font-semibold text-[#D4B46A] hover:text-[#FFE184] cursor-pointer"
              >
                {collapsed ? (
                  <>
                    <ChevronUp className="w-3 h-3" />
                    <span>{t.showDock}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3 h-3" />
                    <span>{t.hideDock}</span>
                  </>
                )}
              </button>

              <div
                className={`w-full rounded-2xl bg-[#080B14]/95 border border-[#E2B24E]/38 shadow-[0_14px_38px_rgba(0,0,0,0.82)] transition-all duration-200 origin-bottom ${
                  collapsed
                    ? 'opacity-0 translate-y-12 pointer-events-none h-0 overflow-hidden border-0 py-0'
                    : 'opacity-100 translate-y-0 p-2'
                }`}
              >
                {isRosterEditable ? (
                  <div className="space-y-1.5">
                    <form
                      onSubmit={handleQuickSubmit}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-1.5"
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onTrayOpenChange(!trayOpen)}
                        className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
                          trayOpen
                            ? 'bg-[#171E31] border-[#FFE184] text-white'
                            : 'bg-[#0D1220] border-[#E2B24E]/28 text-[#E5D4B3] hover:border-[#FFE184]/60'
                        }`}
                      >
                        <List className="w-4 h-4 text-[#F5C451]" />
                        <span className="text-[#FFE184] font-bold tabular-western">
                          {formatWesternNumber(totalDisplayed)}/64
                        </span>
                      </button>

                      <input
                        type="text"
                        value={quickInput}
                        disabled={isBusy}
                        onChange={(e) => setQuickInput(e.target.value)}
                        placeholder={t.inputPlaceholder}
                        maxLength={80}
                        className="flex-1 min-w-[140px] h-10 px-3 rounded-xl bg-[#04060D] border border-[#E2B24E]/28 text-sm text-[#FFF8E7] placeholder-[#6B7E9E] focus:outline-none focus:border-[#FFE184] disabled:opacity-50"
                      />

                      {/* Segmented RANK 1 (Pot 1) / RANK 2 (Pot 2) / RANK 3 (Pot 3) / Normal (Pots 4-8) */}
                      <div
                        className="flex items-center gap-1 p-1 rounded-xl bg-[#04060D] border border-[#E2B24E]/28 shrink-0"
                        role="group"
                        aria-label={t.powerStrengthLabel}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedTier('rank1')}
                          className={`h-8 px-2 rounded-lg text-[10.5px] font-black flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap tabular-western ${
                            selectedTier === 'rank1'
                              ? 'bg-gradient-to-b from-[#FFF3BA] via-[#F5C451] to-[#B45309] text-[#1A0D02] shadow-sm'
                              : 'text-[#FFE184] hover:bg-[#171204]'
                          }`}
                          title={t.pot1TierHint}
                        >
                          <Crown className="w-3 h-3 shrink-0" />
                          <span>R1</span>
                          <span className="opacity-75 text-[9.5px]">
                            {formatWesternNumber(r1Count)}/8
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTier('rank2')}
                          className={`h-8 px-2 rounded-lg text-[10.5px] font-black flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap tabular-western ${
                            selectedTier === 'rank2'
                              ? 'bg-gradient-to-b from-[#F8FAFC] via-[#CBD5E1] to-[#64748B] text-[#0F172A] shadow-sm'
                              : 'text-[#CBD5E1] hover:bg-[#141A29]'
                          }`}
                          title={t.pot2TierHint}
                        >
                          <span>R2</span>
                          <span className="opacity-75 text-[9.5px]">
                            {formatWesternNumber(r2Count)}/8
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTier('rank3')}
                          className={`h-8 px-2 rounded-lg text-[10.5px] font-black flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap tabular-western ${
                            selectedTier === 'rank3'
                              ? 'bg-gradient-to-b from-[#FED7AA] via-[#EA580C] to-[#7C2D12] text-white shadow-sm'
                              : 'text-[#FDBA74] hover:bg-[#221208]'
                          }`}
                          title={t.pot3TierHint}
                        >
                          <span>R3</span>
                          <span className="opacity-75 text-[9.5px]">
                            {formatWesternNumber(r3Count)}/8
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTier('normal')}
                          className={`h-8 px-2 rounded-lg text-[10.5px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap tabular-western ${
                            selectedTier === 'normal'
                              ? 'bg-[#1E293B] border border-white/30 text-white'
                              : 'text-[#94A3B8] hover:bg-[#101624]'
                          }`}
                          title={t.normalPotsHint}
                        >
                          <span>{t.normalTierShort}</span>
                          <span className="opacity-75 text-[9.5px]">
                            {formatWesternNumber(normalCount)}/40
                          </span>
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={isBusy || !quickInput.trim()}
                        aria-label={t.add}
                        className="h-10 px-3.5 rounded-xl bg-gradient-to-b from-[#FFE184] to-[#D49422] hover:from-[#FFF0AA] hover:to-[#E5A42E] text-[#1A0E03] text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" />
                        <span className="hidden sm:inline">{t.add}</span>
                      </button>
                    </form>

                    {/* Clean Unboxed Strength Placement Metadata */}
                    <div className="px-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9BB0CE]">
                      <span className="truncate font-semibold text-[#FFE8A3] tabular-western">
                        {activeTierHint}
                      </span>
                      {rankedCompetitors.length < MAX_COMPETITORS && (
                        <button
                          type="button"
                          onClick={onFillSample64}
                          className="text-[11px] font-bold text-[#F5C451] hover:text-[#FFF0AA] underline underline-offset-2 cursor-pointer whitespace-nowrap"
                        >
                          {t.fillSample64}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 text-[#FFE8A3] font-bold">
                      <Lock className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />
                      <span>
                        {t.potLabel} {formatWesternNumber(seeding.currentPot)} / 8
                      </span>
                      <span aria-hidden="true" className="text-white/30">
                        ·
                      </span>
                      <span className="tabular-western text-[#86EFAC]">
                        {formatWesternNumber(seeding.drawnRanks.length)} / 64
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTrayOpenChange(!trayOpen)}
                      className="h-8 px-3 rounded-lg bg-[#0D1220] border border-[#E2B24E]/35 text-xs font-bold text-[#FFE184] hover:border-[#FFE184] cursor-pointer whitespace-nowrap"
                    >
                      {t.entries} ({formatWesternNumber(rankedCompetitors.length)})
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-full bg-[#080B14]/94 border-2 border-[#E2B24E]/55 shadow-[0_14px_40px_rgba(0,0,0,0.82)]">
            <div className="flex items-center gap-2 text-xs text-[#E5D4B3]">
              <Lock className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />
              <span className="whitespace-nowrap">{t.ownerControlPrompt}</span>
            </div>
            <button
              type="button"
              onClick={onOpenOwnerAuth}
              className="h-8 px-4 rounded-full bg-gradient-to-b from-[#4ADE80] via-[#16A34A] to-[#15803D] border border-[#FFE184] text-white text-xs font-extrabold whitespace-nowrap cursor-pointer shadow-[0_4px_14px_rgba(22,163,74,0.4)] transition-all"
            >
              {t.unlockToControl}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

