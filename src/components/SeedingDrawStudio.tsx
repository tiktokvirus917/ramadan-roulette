import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Crown,
  Dices,
  History,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import {
  AuditLogEntry,
  DrawHistoryEntry,
  GroupLetter,
  Locale,
  PotNumber,
  RankedCompetitor,
  SeedingSecretState,
  SeedingState,
} from '../types';
import { containsArabic, formatWesternNumber, TRANSLATIONS } from '../i18n';
import { MAX_COMPETITORS, sanitizeCompetitorName } from '../tournament/bracketEngine';
import {
  buildSampleRoster64,
  computeBalanceReport,
  countFilledInRange,
  findDuplicateNames,
  getAvailableGroupsForPot,
  GROUP_LETTERS,
  groupRosterIntoPots,
  insertCompetitorByTier,
  normalizeNameKey,
  POT_NUMBERS,
  potForRank,
  StrengthTier,
  validateRosterForDraw,
  verifyCryptographicFairness,
} from '../tournament/seedingEngine';
import { POT_VESSEL_PALETTES, PotCrystalVessel } from './PotCrystalVessel';
import { PowerRankBadge } from './PowerRankBadge';

interface SeedingDrawStudioProps {
  locale: Locale;
  isOwner: boolean;
  seeding: SeedingState;
  seedingSecret: SeedingSecretState;
  drawLogs: DrawHistoryEntry[];
  auditLogs: AuditLogEntry[];
  upperPoolLabels?: string[];
  drawnNames?: ReadonlyArray<string>;
  drawnPotCounts?: Record<number, number>;
  onJumpToUpperPot?: (pot: PotNumber) => void;
  onSaveRoster: (rosterByRank: Record<string, RankedCompetitor>) => Promise<void>;
  onCommitSeed: (rosterByRank: Record<string, RankedCompetitor>) => Promise<void>;
  onRecordSpin: (rank: number) => Promise<void>;
  onRedrawWithReason: (reason: string) => Promise<void>;
  onCertifyAndPublish: () => Promise<void>;
  onUnlockCertified: (reason: string) => Promise<void>;
  onOpenOwnerAuth: () => void;
  onScrollToBracket: () => void;
  onRegisterFlush?: (flushFn: () => Promise<Record<string, RankedCompetitor> | null>) => void;
}

type StudioTab = 'ranking' | 'draw' | 'fairplay' | 'history';

interface PotSeatInputProps {
  rank: number;
  value: string;
  placeholder: string;
  clearLabel: string;
  isInvalid?: boolean;
  onDirtyChange: (rank: number, rawValue: string) => void;
  onCommit: (rank: number, rawValue: string, advanceNext?: boolean) => boolean;
}

/**
 * Buffered per-seat input that preserves spaces, Arabic IME composition, and cursor position.
 * Never wipes typed text when pressing Enter, never double-commits on Enter->focus->blur,
 * and never gets clobbered by background SSE updates while focused or conflicted.
 */
function PotSeatInput({
  rank,
  value,
  placeholder,
  clearLabel,
  isInvalid = false,
  onDirtyChange,
  onCommit,
}: PotSeatInputProps) {
  const [localValue, setLocalValue] = useState(value);
  const focusedRef = useRef(false);
  const composingRef = useRef(false);
  const skipNextBlurCommitRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current && !composingRef.current && !isInvalid) {
      setLocalValue(value);
    }
  }, [value, isInvalid]);

  return (
    <div className="flex-1 min-w-0 flex items-center gap-1">
      <input
        type="text"
        data-pot-seat={rank}
        dir="auto"
        aria-invalid={isInvalid || undefined}
        value={localValue}
        maxLength={80}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        onFocus={() => {
          focusedRef.current = true;
          skipNextBlurCommitRef.current = false;
        }}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={(e) => {
          composingRef.current = false;
          const next = e.currentTarget.value;
          setLocalValue(next);
          onDirtyChange(rank, next);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setLocalValue(next);
          onDirtyChange(rank, next);
        }}
        onBlur={(e) => {
          focusedRef.current = false;
          if (skipNextBlurCommitRef.current) {
            skipNextBlurCommitRef.current = false;
            return;
          }
          onCommit(rank, e.currentTarget.value, false);
        }}
        onKeyDown={(e) => {
          if (
            e.key === 'Enter' &&
            !composingRef.current &&
            !e.nativeEvent.isComposing
          ) {
            e.preventDefault();
            skipNextBlurCommitRef.current = true;
            const currentVal = e.currentTarget.value;
            const accepted = onCommit(rank, currentVal, true);
            if (!accepted) {
              skipNextBlurCommitRef.current = false;
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            skipNextBlurCommitRef.current = true;
            setLocalValue(value);
            onDirtyChange(rank, value);
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className="flex-1 min-w-0 h-7 bg-transparent text-xs sm:text-sm font-semibold text-white placeholder-[#475569] focus:outline-none"
      />
      {localValue.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={clearLabel}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            skipNextBlurCommitRef.current = false;
            setLocalValue('');
            onCommit(rank, '', false);
          }}
          className="w-5 h-5 rounded text-[#64748B] hover:text-[#FCA5A5] hover:bg-[#3A161F]/80 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

export function SeedingDrawStudio({
  locale,
  isOwner,
  seeding,
  seedingSecret,
  drawLogs,
  auditLogs,
  upperPoolLabels = [],
  drawnNames = [],
  drawnPotCounts,
  onJumpToUpperPot,
  onSaveRoster,
  onCommitSeed,
  onRecordSpin,
  onRedrawWithReason,
  onCertifyAndPublish,
  onUnlockCertified,
  onOpenOwnerAuth,
  onScrollToBracket,
  onRegisterFlush,
}: SeedingDrawStudioProps) {
  const t = TRANSLATIONS[locale];

  const [activeTab, setActiveTab] = useState<StudioTab>(() =>
    seeding.phase === 'ranking' ? 'ranking' : 'draw'
  );
  const [draftRoster, setDraftRoster] = useState<Record<string, RankedCompetitor>>(
    seeding.rosterByRank
  );
  const [bulkInput, setBulkInput] = useState('');
  const [singleNameInput, setSingleNameInput] = useState('');
  const [singleTierChoice, setSingleTierChoice] = useState<StrengthTier>('normal');
  const [selectedPotTab, setSelectedPotTab] = useState<PotNumber>(seeding.currentPot);
  const [potsViewMode, setPotsViewMode] = useState<'all' | 'focus'>('all');
  const [busyAction, setBusyAction] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [invalidSeatRanks, setInvalidSeatRanks] = useState<number[]>([]);

  // Redraw & Unlock modal/inline forms
  const [redrawOpen, setRedrawOpen] = useState(false);
  const [redrawReason, setRedrawReason] = useState('');
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');

  // Public SHA-256 verification state
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    verified: boolean;
    recomputedHash: string;
    solverMatched: boolean;
  } | null>(null);

  // Refs that prevent SSE echoes or out-of-order saves from erasing typed input
  const draftRosterRef = useRef<Record<string, RankedCompetitor>>(seeding.rosterByRank);
  const dirtyRanksRef = useRef<Map<number, string>>(new Map());
  const debounceTimerRef = useRef<number | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSaveCountRef = useRef(0);
  const saveFailedRef = useRef(false);

  const buildMergedRoster = useCallback(
    (base: Record<string, RankedCompetitor>): Record<string, RankedCompetitor> => {
      if (dirtyRanksRef.current.size === 0) return base;
      const merged: Record<string, RankedCompetitor> = { ...base };
      dirtyRanksRef.current.forEach((rawName, rank) => {
        const clean = sanitizeCompetitorName(rawName);
        if (clean) {
          merged[String(rank)] = { rank, name: clean, pot: potForRank(rank) };
        } else {
          delete merged[String(rank)];
        }
      });
      return merged;
    },
    []
  );

  const enqueueRosterSave = useCallback(
    (snapshot: Record<string, RankedCompetitor>): Promise<void> => {
      pendingSaveCountRef.current += 1;
      const run = saveChainRef.current.then(async () => {
        try {
          await onSaveRoster(snapshot);
          saveFailedRef.current = false;
        } catch (err) {
          saveFailedRef.current = true;
          setErrorBanner(err instanceof Error ? err.message : t.authGenericError);
        } finally {
          pendingSaveCountRef.current = Math.max(0, pendingSaveCountRef.current - 1);
        }
      });
      saveChainRef.current = run;
      return run;
    },
    [onSaveRoster, t.authGenericError]
  );

  const flushDirtyRoster = useCallback(async (): Promise<Record<string, RankedCompetitor> | null> => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (seeding.phase !== 'ranking' || !isOwner) return null;
    if (dirtyRanksRef.current.size === 0) {
      await saveChainRef.current;
      return draftRosterRef.current;
    }
    const next = buildMergedRoster(draftRosterRef.current);
    const dupCheck = findDuplicateNames(next, drawnNames);
    if (dupCheck.duplicates.length > 0) {
      setInvalidSeatRanks(dupCheck.duplicateRanks);
      setErrorBanner(t.duplicateNameBlocked);
      return draftRosterRef.current;
    }
    setInvalidSeatRanks([]);
    setErrorBanner(null);
    dirtyRanksRef.current.clear();
    draftRosterRef.current = next;
    setDraftRoster(next);
    await enqueueRosterSave(next);
    return next;
  }, [seeding.phase, isOwner, buildMergedRoster, enqueueRosterSave, drawnNames, t.duplicateNameBlocked]);

  useEffect(() => {
    if (!onRegisterFlush) return;
    onRegisterFlush(flushDirtyRoster);
  }, [onRegisterFlush, flushDirtyRoster]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  // Remove newly drawn competitors from local dirty/draft buffers so they never trigger zombie duplicate errors
  useEffect(() => {
    if (seeding.phase !== 'ranking' || drawnNames.length === 0) return;
    const drawnKeySet = new Set(drawnNames.map((n) => normalizeNameKey(n)));
    let dirtyChanged = false;
    dirtyRanksRef.current.forEach((rawName, rank) => {
      if (drawnKeySet.has(normalizeNameKey(rawName))) {
        dirtyRanksRef.current.delete(rank);
        dirtyChanged = true;
      }
    });
    let draftChanged = false;
    const nextDraft: Record<string, RankedCompetitor> = { ...draftRosterRef.current };
    for (const key of Object.keys(nextDraft)) {
      if (nextDraft[key] && drawnKeySet.has(normalizeNameKey(nextDraft[key].name))) {
        delete nextDraft[key];
        draftChanged = true;
      }
    }
    if (draftChanged) {
      draftRosterRef.current = nextDraft;
      setDraftRoster(nextDraft);
    }
    if (dirtyChanged || draftChanged) {
      saveFailedRef.current = false;
    }
  }, [drawnNames, seeding.phase]);

  // Sync draftRoster from persisted server state without clobbering any active unsaved or failed local edits
  useEffect(() => {
    if (seeding.phase !== 'ranking') {
      dirtyRanksRef.current.clear();
      saveFailedRef.current = false;
      setInvalidSeatRanks([]);
      draftRosterRef.current = seeding.rosterByRank;
      setDraftRoster(seeding.rosterByRank);
      return;
    }
    if (pendingSaveCountRef.current > 0 || dirtyRanksRef.current.size > 0 || saveFailedRef.current) {
      return;
    }
    const merged = buildMergedRoster(seeding.rosterByRank);
    draftRosterRef.current = merged;
    setDraftRoster(merged);
  }, [seeding.rosterByRank, seeding.phase, buildMergedRoster]);

  // Keep selected Pot aligned when active pot advances
  useEffect(() => {
    setSelectedPotTab(seeding.currentPot);
  }, [seeding.currentPot]);

  // Auto-switch tab to draw arena when draw commits
  useEffect(() => {
    if (seeding.phase === 'committed' && activeTab === 'ranking') {
      setActiveTab('draw');
    }
  }, [seeding.phase, activeTab]);

  // Clear stale verification banner if commitment changes
  useEffect(() => {
    setVerifyResult(null);
  }, [seeding.commitmentHash, seeding.revealedSeed]);

  const effectiveRoster = seeding.phase === 'ranking' ? draftRoster : seeding.rosterByRank;
  const validation = useMemo(() => validateRosterForDraw(effectiveRoster), [effectiveRoster]);
  const pots = useMemo(() => groupRosterIntoPots(effectiveRoster), [effectiveRoster]);
  const drawnSet = useMemo(() => new Set(seeding.drawnRanks), [seeding.drawnRanks]);
  const balanceReport = useMemo(() => computeBalanceReport(seeding.groups), [seeding.groups]);

  const availableGroupsInCurrentPot = useMemo(
    () => getAvailableGroupsForPot(seeding.groups, seeding.currentPot),
    [seeding.groups, seeding.currentPot]
  );

  const nextUndrawnInActivePot = useMemo(() => {
    const potPlayers = pots[seeding.currentPot] ?? [];
    return potPlayers.find((p) => !drawnSet.has(p.rank)) ?? null;
  }, [pots, seeding.currentPot, drawnSet]);

  const tierLabelForPot = (pot: PotNumber): string => {
    if (pot === 1) return t.eliteTierLabel;
    if (pot === 2) return t.strongTierLabel;
    if (pot === 3) return t.competitiveTierLabel;
    return t.standardTierLabel;
  };

  const handleDirtySeatChange = useCallback(
    (rank: number, rawName: string) => {
      if (!isOwner || seeding.phase !== 'ranking') return;
      dirtyRanksRef.current.set(rank, rawName);
      setInvalidSeatRanks((prev) => (prev.includes(rank) ? prev.filter((r) => r !== rank) : prev));
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        if (dirtyRanksRef.current.size === 0) return;
        const next = buildMergedRoster(draftRosterRef.current);
        const dupCheck = findDuplicateNames(next, drawnNames);
        if (dupCheck.duplicates.length > 0) {
          setInvalidSeatRanks(dupCheck.duplicateRanks);
          setErrorBanner(t.duplicateNameBlocked);
          return;
        }
        setInvalidSeatRanks([]);
        setErrorBanner(null);
        dirtyRanksRef.current.clear();
        draftRosterRef.current = next;
        setDraftRoster(next);
        void enqueueRosterSave(next);
      }, 650);
    },
    [isOwner, seeding.phase, buildMergedRoster, enqueueRosterSave, drawnNames, t.duplicateNameBlocked]
  );

  const handleCommitSeat = useCallback(
    (rank: number, rawName: string, advanceNext = false): boolean => {
      if (!isOwner || seeding.phase !== 'ranking') return true;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const prevClean = draftRosterRef.current[String(rank)]?.name ?? '';
      const nextClean = sanitizeCompetitorName(rawName);
      dirtyRanksRef.current.set(rank, rawName);

      // Build candidate roster including any other still-dirty seats
      const candidateRoster = buildMergedRoster(draftRosterRef.current);
      const dupCheck = findDuplicateNames(candidateRoster, drawnNames);
      if (nextClean && dupCheck.duplicates.length > 0 && dupCheck.duplicateRanks.includes(rank)) {
        // Keep the user's text intact so they can edit it instead of wiping it!
        setInvalidSeatRanks(dupCheck.duplicateRanks);
        setErrorBanner(t.duplicateNameBlocked);
        return false;
      }

      // If another unrelated dirty seat has a duplicate, still persist THIS valid seat so other pots are never blocked!
      if (dupCheck.duplicates.length > 0) {
        setInvalidSeatRanks(dupCheck.duplicateRanks);
        setErrorBanner(t.duplicateNameBlocked);
        const validNext: Record<string, RankedCompetitor> = { ...draftRosterRef.current };
        if (nextClean) {
          validNext[String(rank)] = { rank, name: nextClean, pot: potForRank(rank) };
        } else {
          delete validNext[String(rank)];
        }
        const validDupCheck = findDuplicateNames(validNext, drawnNames);
        draftRosterRef.current = validNext;
        setDraftRoster(validNext);
        dirtyRanksRef.current.delete(rank);
        if (validDupCheck.duplicates.length === 0 && nextClean !== prevClean) {
          void enqueueRosterSave(validNext);
        }
      } else {
        setInvalidSeatRanks([]);
        setErrorBanner(null);
        const prevKeys = Object.keys(draftRosterRef.current);
        const nextKeys = Object.keys(candidateRoster);
        const changed =
          nextClean !== prevClean ||
          nextKeys.length !== prevKeys.length ||
          nextKeys.some((k) => draftRosterRef.current[k]?.name !== candidateRoster[k]?.name);
        dirtyRanksRef.current.clear();
        if (changed) {
          draftRosterRef.current = candidateRoster;
          setDraftRoster(candidateRoster);
          void enqueueRosterSave(candidateRoster);
        }
      }

      if (advanceNext && rank < 64) {
        window.requestAnimationFrame(() => {
          const nextEl = document.querySelector<HTMLInputElement>(
            `input[data-pot-seat="${rank + 1}"]`
          );
          if (nextEl) {
            nextEl.focus();
            if (nextEl.value.length > 0) {
              nextEl.select();
            }
          }
        });
      }
      return true;
    },
    [isOwner, seeding.phase, buildMergedRoster, enqueueRosterSave, drawnNames, t.duplicateNameBlocked]
  );

  const handleSwapRanks = (r1: number, r2: number) => {
    if (!isOwner || seeding.phase !== 'ranking') return;
    if (r1 < 1 || r1 > 64 || r2 < 1 || r2 > 64 || r1 === r2) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const next = { ...buildMergedRoster(draftRosterRef.current) };
    dirtyRanksRef.current.clear();
    const a = next[String(r1)];
    const b = next[String(r2)];
    if (b) {
      next[String(r1)] = { rank: r1, name: b.name, pot: potForRank(r1) };
    } else {
      delete next[String(r1)];
    }
    if (a) {
      next[String(r2)] = { rank: r2, name: a.name, pot: potForRank(r2) };
    } else {
      delete next[String(r2)];
    }
    draftRosterRef.current = next;
    setDraftRoster(next);
    void enqueueRosterSave(next);
  };

  const handleQuickAddRanked = () => {
    if (!isOwner || seeding.phase !== 'ranking') return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const cleanNew = sanitizeCompetitorName(singleNameInput);
    if (cleanNew && drawnNames.some((n) => normalizeNameKey(n) === normalizeNameKey(cleanNew))) {
      setErrorBanner(t.duplicateNameBlocked);
      return;
    }
    const base = buildMergedRoster(draftRosterRef.current);
    const res = insertCompetitorByTier(base, singleNameInput, singleTierChoice);
    if (res.error === 'duplicate') {
      setErrorBanner(t.duplicateNameBlocked);
      return;
    }
    if (res.error === 'tier_full') {
      setErrorBanner(t.tierFullBlocked);
      return;
    }
    if (res.error === 'full') {
      setErrorBanner(t.poolCapReached);
      return;
    }
    if (res.error) return;
    dirtyRanksRef.current.clear();
    draftRosterRef.current = res.roster;
    setDraftRoster(res.roster);
    setSingleNameInput('');
    setErrorBanner(null);
    void enqueueRosterSave(res.roster);
  };

  const handleApplyBulkRoster = () => {
    if (!isOwner || seeding.phase !== 'ranking') return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const seen = new Set<string>(drawnNames.map((n) => normalizeNameKey(n)));
    let skippedDuplicates = 0;
    const uniqueLines: string[] = [];

    for (const raw of bulkInput.split(/\r?\n/)) {
      const clean = sanitizeCompetitorName(raw);
      if (!clean) continue;
      const key = normalizeNameKey(clean);
      if (seen.has(key)) {
        skippedDuplicates++;
        continue;
      }
      seen.add(key);
      uniqueLines.push(clean);
      if (uniqueLines.length >= MAX_COMPETITORS) break;
    }

    const next: Record<string, RankedCompetitor> = {};
    uniqueLines.forEach((name, idx) => {
      const rank = idx + 1;
      next[String(rank)] = { rank, name, pot: potForRank(rank) };
    });
    dirtyRanksRef.current.clear();
    draftRosterRef.current = next;
    setDraftRoster(next);
    setErrorBanner(skippedDuplicates > 0 ? t.rosterDuplicatesError : null);
    void enqueueRosterSave(next);
  };

  const handleFillSample64 = () => {
    if (!isOwner || seeding.phase !== 'ranking') return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const sample = buildSampleRoster64(locale);
    const next: Record<string, RankedCompetitor> = {};
    for (const item of sample) {
      next[String(item.rank)] = item;
    }
    dirtyRanksRef.current.clear();
    draftRosterRef.current = next;
    setDraftRoster(next);
    setBulkInput(sample.map((s) => s.name).join('\n'));
    setErrorBanner(null);
    void enqueueRosterSave(next);
  };

  const handleImportUpperBowl = () => {
    if (!isOwner || seeding.phase !== 'ranking' || upperPoolLabels.length === 0) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const seen = new Set<string>(drawnNames.map((n) => normalizeNameKey(n)));
    let skippedDuplicates = 0;
    const uniqueLines: string[] = [];

    for (const raw of upperPoolLabels) {
      const clean = sanitizeCompetitorName(raw);
      if (!clean) continue;
      const key = normalizeNameKey(clean);
      if (seen.has(key)) {
        skippedDuplicates++;
        continue;
      }
      seen.add(key);
      uniqueLines.push(clean);
      if (uniqueLines.length >= MAX_COMPETITORS) break;
    }

    const next: Record<string, RankedCompetitor> = {};
    uniqueLines.forEach((name, idx) => {
      const rank = idx + 1;
      next[String(rank)] = { rank, name, pot: potForRank(rank) };
    });
    dirtyRanksRef.current.clear();
    draftRosterRef.current = next;
    setDraftRoster(next);
    setBulkInput(uniqueLines.join('\n'));
    setErrorBanner(skippedDuplicates > 0 ? t.rosterDuplicatesError : null);
    void enqueueRosterSave(next);
  };

  const handleCommitSeed = async () => {
    if (!isOwner) {
      onOpenOwnerAuth();
      return;
    }
    if (busyAction) return;
    const latest = (await flushDirtyRoster()) ?? draftRosterRef.current;
    const latestValidation = validateRosterForDraw(latest);
    if (!latestValidation.valid) return;
    setBusyAction(true);
    setErrorBanner(null);
    try {
      await onCommitSeed(latest);
      setActiveTab('draw');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : t.authGenericError);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmRedraw = async () => {
    if (!isOwner || !redrawReason.trim() || busyAction) return;
    setBusyAction(true);
    setErrorBanner(null);
    try {
      await onRedrawWithReason(redrawReason);
      setRedrawOpen(false);
      setRedrawReason('');
      setActiveTab('ranking');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : t.authGenericError);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCertifyAndPublish = async () => {
    if (!isOwner || seeding.phase !== 'completed' || busyAction) return;
    setBusyAction(true);
    setErrorBanner(null);
    try {
      await onCertifyAndPublish();
      onScrollToBracket();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : t.authGenericError);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmUnlock = async () => {
    if (!isOwner || !unlockReason.trim() || busyAction) return;
    setBusyAction(true);
    setErrorBanner(null);
    try {
      await onUnlockCertified(unlockReason);
      setUnlockOpen(false);
      setUnlockReason('');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : t.authGenericError);
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyIntegrity = () => {
    if (!seeding.revealedSeed || !seeding.commitmentHash) return;
    const res = verifyCryptographicFairness({
      seedHex: seeding.revealedSeed,
      commitmentHash: seeding.commitmentHash,
      rosterByRank: seeding.rosterByRank,
      groups: seeding.groups,
    });
    setVerifyResult({
      checked: true,
      verified: res.verified,
      recomputedHash: res.recomputedHash,
      solverMatched: res.solverMatched,
    });
  };

  const phaseBadge = (() => {
    switch (seeding.phase) {
      case 'ranking':
        return {
          text: t.phaseRanking,
          cls: 'bg-[#161C2E] border-[#94A3B8]/40 text-[#E2E8F0]',
        };
      case 'committed':
        return {
          text: `${t.phaseCommitted} · ${t.potLabel} ${formatWesternNumber(seeding.currentPot)}/8`,
          cls: 'bg-[#2C1318] border-[#EF4444]/65 text-[#FCA5A5]',
        };
      case 'completed':
        return {
          text: t.phaseCompleted,
          cls: 'bg-[#241B08] border-[#F5C451]/75 text-[#FFE184]',
        };
      case 'certified':
        return {
          text: t.phaseCertified,
          cls: 'bg-[#0C291E] border-[#34D399]/70 text-[#A7F3D0]',
        };
    }
  })();

  const progressPct = Math.round((seeding.drawnRanks.length / 64) * 100);
  const visiblePotNumbers: readonly PotNumber[] =
    potsViewMode === 'focus' ? [selectedPotTab] : POT_NUMBERS;

  return (
    <section
      id="seeding-studio"
      dir={t.dir}
      className="relative w-full bg-[#04060D] border-t border-[#E2B24E]/35 py-5 sm:py-6 px-3 sm:px-6"
    >
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* Studio Header & Lifecycle Actions */}
        <div className="rounded-2xl bg-[#080B14] border border-[#E2B24E]/40 p-4 sm:p-6 shadow-[0_20px_60px_rgba(0,0,0,0.75)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFE184] to-[#C6811E] text-[#1A0E03] flex items-center justify-center shadow-md shrink-0">
                  <Dices className="w-5 h-5" />
                </span>
                <h2 className="text-lg sm:text-2xl font-extrabold text-[#FFF8E7] tracking-tight">
                  {t.smartDrawTitle}
                </h2>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-bold ${phaseBadge.cls}`}
                >
                  {phaseBadge.text}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#9BB0CE]">{t.smartDrawSubtitle}</p>
            </div>

            {/* Owner Lifecycle Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {seeding.phase === 'ranking' && isOwner && (
                <button
                  type="button"
                  disabled={!validation.valid || busyAction}
                  onClick={() => void handleCommitSeed()}
                  className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#4ADE80] via-[#16A34A] to-[#14532D] hover:from-[#86EFAC] hover:to-[#166534] border border-[#FFE184] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-lg"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{t.lockAndCommitSeed}</span>
                </button>
              )}

              {(seeding.phase === 'committed' || seeding.phase === 'completed') && isOwner && (
                <button
                  type="button"
                  onClick={() => setRedrawOpen((v) => !v)}
                  className="h-10 px-3.5 rounded-xl bg-[#241016] hover:bg-[#361620] border border-[#EF4444]/50 text-[#FCA5A5] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.redrawBtn}</span>
                </button>
              )}

              {seeding.phase === 'completed' && isOwner && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCertifyAndPublish()}
                  className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#FFE184] via-[#F5C451] to-[#C6811E] hover:brightness-105 border border-white text-[#1A0E03] text-xs sm:text-sm font-black flex items-center gap-2 cursor-pointer shadow-[0_0_24px_rgba(245,196,81,0.4)]"
                >
                  <Award className="w-4 h-4" />
                  <span>{t.certifyAndPublishBtn}</span>
                </button>
              )}

              {seeding.phase === 'certified' && isOwner && (
                <button
                  type="button"
                  onClick={() => setUnlockOpen((v) => !v)}
                  className="h-10 px-3.5 rounded-xl bg-[#161B2A] hover:bg-[#20273D] border border-white/25 text-white/85 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5 text-[#F5C451]" />
                  <span>{t.adminUnlockBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Draw Progress Bar & Pre-Draw SHA-256 Commitment Fingerprint */}
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-7 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#E5D4B3]">
                  {t.potLabel} {formatWesternNumber(seeding.currentPot)} / 8
                </span>
                <span className="text-[#FFE184] tabular-western">
                  {formatWesternNumber(seeding.drawnRanks.length)} / 64 ({formatWesternNumber(progressPct)}%)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#04060D] border border-white/15 overflow-hidden">
                <div
                  style={{ width: `${progressPct}%` }}
                  className="h-full bg-gradient-to-r from-[#DC2626] via-[#F5C451] to-[#34D399] transition-all duration-300"
                />
              </div>
            </div>

            <div className="lg:col-span-5 px-3.5 py-2 rounded-xl bg-[#04060D] border border-[#E2B24E]/28 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#9BB0CE] shrink-0">
                SHA-256:
              </span>
              <span
                dir="ltr"
                className="font-mono text-[11px] text-[#FFE184] truncate"
                title={seeding.commitmentHash || 'Pending'}
              >
                {seeding.commitmentHash || '—'}
              </span>
            </div>
          </div>

          {/* Audited Re-Draw Form (Pre-Certification Only) */}
          {redrawOpen && isOwner && seeding.phase !== 'certified' && (
            <div className="mt-4 p-4 rounded-xl bg-[#1C0D12] border border-[#EF4444]/55 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#FCA5A5]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t.redrawReasonPlaceholder}</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={redrawReason}
                  onChange={(e) => setRedrawReason(e.target.value)}
                  maxLength={300}
                  placeholder={t.redrawReasonPlaceholder}
                  className="flex-1 h-10 px-3 rounded-xl bg-[#05070D] border border-[#EF4444]/40 text-sm text-white placeholder-[#94A3B8] focus:outline-none focus:border-[#FCA5A5]"
                />
                <button
                  type="button"
                  disabled={!redrawReason.trim() || busyAction}
                  onClick={() => void handleConfirmRedraw()}
                  className="h-10 px-4 rounded-xl bg-[#DC2626] hover:bg-[#EF4444] text-white text-xs font-extrabold cursor-pointer disabled:opacity-45"
                >
                  {t.confirmRedrawBtn}
                </button>
              </div>
            </div>
          )}

          {/* Administrative Unlock Form (Post-Certification Only) */}
          {unlockOpen && isOwner && seeding.phase === 'certified' && (
            <div className="mt-4 p-4 rounded-xl bg-[#1B1609] border border-[#F5C451]/60 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#FFE184]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>{t.unlockReasonPlaceholder}</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  maxLength={300}
                  placeholder={t.unlockReasonPlaceholder}
                  className="flex-1 h-10 px-3 rounded-xl bg-[#05070D] border border-[#F5C451]/45 text-sm text-white placeholder-[#94A3B8] focus:outline-none focus:border-[#FFE184]"
                />
                <button
                  type="button"
                  disabled={!unlockReason.trim() || busyAction}
                  onClick={() => void handleConfirmUnlock()}
                  className="h-10 px-4 rounded-xl bg-[#F5C451] hover:bg-[#FFE184] text-[#1A0E03] text-xs font-extrabold cursor-pointer disabled:opacity-45"
                >
                  {t.confirmUnlockBtn}
                </button>
              </div>
            </div>
          )}

          {errorBanner && (
            <div className="mt-3 px-4 py-2.5 rounded-xl bg-[#2C1018] border border-[#F43F5E]/60 text-xs font-bold text-[#FECDD3] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                aria-label={t.cancel}
                onClick={() => {
                  saveFailedRef.current = false;
                  setErrorBanner(null);
                }}
                className="w-6 h-6 rounded-lg hover:bg-white/10 text-[#FECDD3] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto royal-scroll pb-1">
          {[
            { id: 'ranking' as const, label: t.tabRanking, icon: Sparkles },
            { id: 'draw' as const, label: t.tabDrawArena, icon: Dices },
            { id: 'fairplay' as const, label: t.tabFairPlay, icon: Scale },
            { id: 'history' as const, label: t.tabHistory, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-11 px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] border-white text-[#1A0E03] shadow-[0_6px_20px_rgba(245,196,81,0.35)]'
                    : 'bg-[#080B14] border-[#E2B24E]/30 text-[#D8B970] hover:text-white hover:border-[#E2B24E]/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* ================================================================
            TAB 1: POWER RANKING MANAGER (#1 .. #64)
           ================================================================ */}
        {activeTab === 'ranking' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Bulk Setup & Validation Status */}
            <div className="xl:col-span-4 rounded-2xl bg-[#080B14] border border-[#E2B24E]/35 p-4 sm:p-5 space-y-4 h-fit">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-extrabold tabular-western ${
                    validation.valid
                      ? 'bg-[#0C291E] border-[#34D399]/65 text-[#A7F3D0]'
                      : 'bg-[#291A08] border-[#F5C451]/60 text-[#FFE184]'
                  }`}
                >
                  {validation.valid
                    ? t.rosterValidBadge
                    : `${formatWesternNumber(validation.filledCount)} / 64 · ${formatWesternNumber(
                        validation.missingRanks.length
                      )} ${t.rosterMissingBadge}`}
                </span>
              </div>

              {validation.duplicateNames.length > 0 && (
                <div className="p-3 rounded-xl bg-[#2A1016] border border-[#EF4444]/60 text-xs text-[#FCA5A5] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.rosterDuplicatesError}</span>
                  </div>
                  <div className="truncate font-semibold">
                    {validation.duplicateNames.join(', ')}
                  </div>
                </div>
              )}

              {isOwner && seeding.phase === 'ranking' ? (
                <>
                  {/* Direct Tier Entry: Pot 1 (RANK 1) / Pot 2 (RANK 2) / Pot 3 (RANK 3) / Pots 4–8 (Normal) */}
                  <div className="p-3 rounded-xl bg-[#04060D] border border-[#E2B24E]/28 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#FFE8A3]">
                      <span>{t.powerStrengthLabel}</span>
                      <span className="text-[#9BB0CE] font-medium">
                        {singleTierChoice === 'rank1'
                          ? t.pot1TierHint
                          : singleTierChoice === 'rank2'
                            ? t.pot2TierHint
                            : singleTierChoice === 'rank3'
                              ? t.pot3TierHint
                              : t.normalPotsHint}
                      </span>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={singleNameInput}
                        onChange={(e) => setSingleNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            handleQuickAddRanked();
                          }
                        }}
                        maxLength={80}
                        placeholder={t.inputPlaceholder}
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080B14] border border-[#E2B24E]/30 text-xs sm:text-sm text-white placeholder-[#6B7E9E] focus:outline-none focus:border-[#FFE184]"
                      />
                      <button
                        type="button"
                        disabled={!singleNameInput.trim()}
                        onClick={handleQuickAddRanked}
                        className="h-9 px-3 rounded-lg bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03] text-xs font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t.add}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSingleTierChoice('rank1')}
                        className={`h-8 px-2 rounded-lg text-[10.5px] font-black flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap tabular-western ${
                          singleTierChoice === 'rank1'
                            ? 'bg-gradient-to-b from-[#FFF3BA] via-[#F5C451] to-[#B45309] text-[#1A0D02]'
                            : 'bg-[#0C101C] border border-[#F5C451]/40 text-[#FFE184] hover:border-[#FFE184]'
                        }`}
                      >
                        <Crown className="w-3 h-3 shrink-0" />
                        <span>RANK 1</span>
                        <span className="opacity-75 text-[9.5px]">
                          {formatWesternNumber(
                            countFilledInRange(draftRoster, 1, 8) + (drawnPotCounts?.[1] ?? 0)
                          )}
                          /8
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSingleTierChoice('rank2')}
                        className={`h-8 px-2 rounded-lg text-[10.5px] font-black flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap tabular-western ${
                          singleTierChoice === 'rank2'
                            ? 'bg-gradient-to-b from-[#F8FAFC] via-[#CBD5E1] to-[#64748B] text-[#0F172A]'
                            : 'bg-[#0C101C] border border-white/25 text-[#E2E8F0] hover:border-white/50'
                        }`}
                      >
                        <span>RANK 2</span>
                        <span className="opacity-75 text-[9.5px]">
                          {formatWesternNumber(
                            countFilledInRange(draftRoster, 9, 16) + (drawnPotCounts?.[2] ?? 0)
                          )}
                          /8
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSingleTierChoice('rank3')}
                        className={`h-8 px-2 rounded-lg text-[10.5px] font-black flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap tabular-western ${
                          singleTierChoice === 'rank3'
                            ? 'bg-gradient-to-b from-[#FED7AA] via-[#EA580C] to-[#7C2D12] text-white'
                            : 'bg-[#0C101C] border border-[#EA580C]/45 text-[#FDBA74] hover:border-[#FDBA74]'
                        }`}
                      >
                        <span>RANK 3</span>
                        <span className="opacity-75 text-[9.5px]">
                          {formatWesternNumber(
                            countFilledInRange(draftRoster, 17, 24) + (drawnPotCounts?.[3] ?? 0)
                          )}
                          /8
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSingleTierChoice('normal')}
                        className={`h-8 px-2 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap tabular-western ${
                          singleTierChoice === 'normal'
                            ? 'bg-[#1E293B] border border-white/30 text-white'
                            : 'bg-[#0C101C] border border-white/15 text-[#94A3B8] hover:border-white/30'
                        }`}
                      >
                        <span>{t.normalTierShort}</span>
                        <span className="opacity-75 text-[9.5px]">
                          {formatWesternNumber(
                            countFilledInRange(draftRoster, 25, 64) +
                              (drawnPotCounts?.[4] ?? 0) +
                              (drawnPotCounts?.[5] ?? 0) +
                              (drawnPotCounts?.[6] ?? 0) +
                              (drawnPotCounts?.[7] ?? 0) +
                              (drawnPotCounts?.[8] ?? 0)
                          )}
                          /40
                        </span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    value={bulkInput}
                    onChange={(e) => setBulkInput(e.target.value)}
                    placeholder={t.paste64Names}
                    rows={8}
                    className="w-full resize-y rounded-xl bg-[#04060D] border border-[#E2B24E]/30 px-3.5 py-2.5 text-sm text-white placeholder-[#6B7E9E] focus:outline-none focus:border-[#FFE184] royal-scroll"
                  />
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={handleApplyBulkRoster}
                        className="flex-1 h-10 px-4 rounded-xl bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03] text-xs font-extrabold cursor-pointer"
                      >
                        {t.applyRoster64}
                      </button>
                      <button
                        type="button"
                        onClick={handleFillSample64}
                        className="h-10 px-3.5 rounded-xl bg-[#111728] hover:bg-[#19223B] border border-[#E2B24E]/35 text-[#FFE184] text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        {t.fillSample64}
                      </button>
                    </div>
                    {upperPoolLabels.length > 0 && (
                      <button
                        type="button"
                        onClick={handleImportUpperBowl}
                        className="w-full h-9 px-3.5 rounded-xl bg-[#0D1426] hover:bg-[#15203B] border border-[#60A5FA]/45 text-[#93C5FD] text-xs font-bold cursor-pointer"
                      >
                        {t.importFromUpperBowl} ({formatWesternNumber(upperPoolLabels.length)})
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-4 rounded-xl bg-[#04060D] border border-white/10 text-xs text-[#9BB0CE] leading-relaxed flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#F5C451] shrink-0" />
                  <span>
                    {seeding.phase === 'ranking' ? t.visitorReadOnlyHint : phaseBadge.text}
                  </span>
                </div>
              )}
            </div>

            {/* Ranked 64 Competitors Grid Grouped by Seeding Pots 1..8 */}
            <div className="xl:col-span-8 space-y-4">
              {POT_NUMBERS.map((pot) => {
                const startRank = (pot - 1) * 8 + 1;
                const potColor =
                  pot === 1
                    ? 'border-[#F5C451]/65 bg-[#120E04]'
                    : pot === 2
                      ? 'border-[#CBD5E1]/50 bg-[#0D111A]'
                      : pot === 3
                        ? 'border-[#EA580C]/50 bg-[#140B07]'
                        : 'border-white/15 bg-[#080B14]';

                const filledInPot = countFilledInRange(effectiveRoster, startRank, startRank + 7);
                const drawnInPot = drawnPotCounts?.[pot] ?? 0;

                return (
                  <div key={pot} className={`rounded-2xl border p-4 ${potColor}`}>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="shrink-0">
                          <PotCrystalVessel
                            pot={pot}
                            remainingPapers={filledInPot}
                            active={filledInPot > 0}
                            done={filledInPot + drawnInPot >= 8}
                            size="compact"
                          />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-[#FFE184] tabular-western">
                            {t.potLabel} {formatWesternNumber(pot)}
                          </span>
                          <PowerRankBadge rank={startRank} normalLabel={t.normalTierShort} />
                          <span
                            className={`text-[11px] font-black tabular-western ${
                              filledInPot === 0 && drawnInPot === 0
                                ? 'text-[#64748B]'
                                : filledInPot + drawnInPot >= 8
                                  ? 'text-[#34D399]'
                                  : 'text-[#FFE8A3]'
                            }`}
                          >
                            {formatWesternNumber(filledInPot + drawnInPot)}/8
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#9BB0CE] tabular-western">
                        #{formatWesternNumber(startRank)} – #{formatWesternNumber(startRank + 7)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {Array.from({ length: 8 }, (_, offset) => {
                        const rank = startRank + offset;
                        const entry = effectiveRoster[String(rank)];
                        const val = entry?.name ?? '';
                        const editable = isOwner && seeding.phase === 'ranking';
                        const isArabic = containsArabic(val);

                        const isInvalidSeat = invalidSeatRanks.includes(rank);

                        return (
                          <div
                            key={rank}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#04060D]/90 border transition-colors ${
                              isInvalidSeat
                                ? 'border-[#F43F5E]/85 shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                                : 'border-white/12'
                            }`}
                          >
                            <PowerRankBadge rank={rank} normalLabel={t.normalTierShort} showSeat={pot >= 4} />

                            {editable ? (
                              <PotSeatInput
                                rank={rank}
                                value={val}
                                placeholder={`#${formatWesternNumber(rank)}`}
                                clearLabel={t.removeEntry}
                                isInvalid={isInvalidSeat}
                                onDirtyChange={handleDirtySeatChange}
                                onCommit={handleCommitSeat}
                              />
                            ) : (
                              <span
                                dir={isArabic ? 'rtl' : 'ltr'}
                                className="flex-1 min-w-0 text-xs sm:text-sm font-semibold text-white truncate"
                              >
                                {val || '—'}
                              </span>
                            )}

                            {editable && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={rank === 1}
                                  onClick={() => handleSwapRanks(rank, rank - 1)}
                                  className="w-6 h-6 rounded bg-[#111728] hover:bg-[#1E293B] text-white/75 flex items-center justify-center cursor-pointer disabled:opacity-25"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={rank === 64}
                                  onClick={() => handleSwapRanks(rank, rank + 1)}
                                  className="w-6 h-6 rounded bg-[#111728] hover:bg-[#1E293B] text-white/75 flex items-center justify-center cursor-pointer disabled:opacity-25"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 2: ALL 8 SEEDING POTS (Pot 1: 1-8 .. Pot 8: 57-64) + ROULETTE + GROUPS
           ================================================================ */}
        {activeTab === 'draw' && (
          <div className="space-y-6">
            {/* 8 Seeding Pots Control Header + Active Pot Selector */}
            <div className="rounded-2xl bg-[#080B14] border border-[#E2B24E]/40 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-3 py-1 rounded-lg bg-[#1A1305] border border-[#F5C451]/60 text-xs font-extrabold text-[#FFE184]">
                    {t.exact8PerPotHint}
                  </span>

                  {/* Toggle: View All 8 Pots Together vs Focus Single Pot */}
                  <div className="flex items-center p-1 rounded-xl bg-[#04060D] border border-white/15">
                    <button
                      type="button"
                      onClick={() => setPotsViewMode('all')}
                      className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        potsViewMode === 'all'
                          ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03]'
                          : 'text-[#9BB0CE] hover:text-white'
                      }`}
                    >
                      {t.allPotsViewLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPotsViewMode('focus')}
                      className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        potsViewMode === 'focus'
                          ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03]'
                          : 'text-[#9BB0CE] hover:text-white'
                      }`}
                    >
                      {t.activePotOnlyLabel}
                    </button>
                  </div>
                </div>

                {isOwner && seeding.phase === 'committed' && nextUndrawnInActivePot && (
                  <button
                    type="button"
                    onClick={() => onJumpToUpperPot?.(seeding.currentPot)}
                    className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#4ADE80] via-[#16A34A] to-[#14532D] hover:from-[#86EFAC] hover:to-[#166534] border border-[#FFE184] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer shadow-lg shrink-0"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>
                      {t.drawNextInPot} {formatWesternNumber(seeding.currentPot)}
                    </span>
                  </button>
                )}
              </div>

              {/* Pot Quick-Jump Pills (Always displaying exact Rank 1–8 .. 57–64 ranges) */}
              <div className="flex items-center gap-2 overflow-x-auto royal-scroll pb-1">
                {POT_NUMBERS.map((pot) => {
                  const startRank = (pot - 1) * 8 + 1;
                  const endRank = startRank + 7;
                  const potPlayers = pots[pot] ?? [];
                  const potDrawnCount = potPlayers.filter((p) => drawnSet.has(p.rank)).length;
                  const isPotDone = potPlayers.length === 8 && potDrawnCount === 8;
                  const isCurrentActive =
                    seeding.phase === 'committed' && pot === seeding.currentPot;
                  const isSelected = potsViewMode === 'focus' && selectedPotTab === pot;

                  return (
                    <button
                      key={pot}
                      type="button"
                      onClick={() => {
                        setSelectedPotTab(pot);
                        if (potsViewMode === 'focus') setSelectedPotTab(pot);
                      }}
                      className={`h-10 px-3 rounded-xl border text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        isSelected || isCurrentActive
                          ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] border-white text-[#1A0E03] shadow-[0_0_16px_rgba(245,196,81,0.35)]'
                          : isPotDone
                            ? 'bg-[#0C291E] border-[#34D399]/55 text-[#A7F3D0]'
                            : 'bg-[#0E1322] border-white/15 text-white/85 hover:border-[#E2B24E]/60'
                      }`}
                    >
                      <span>
                        {t.potLabel} {formatWesternNumber(pot)}
                      </span>
                      <span className="text-[10px] opacity-85 tabular-western">
                        ({formatWesternNumber(startRank)}–{formatWesternNumber(endRank)})
                      </span>
                      {isPotDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>

              {/* Eligible vs Completed Groups in Active Pot */}
              {seeding.phase === 'committed' && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#04060D] border border-white/10 text-xs">
                  <span className="text-[#9BB0CE] font-semibold">
                    {t.availableGroupsLabel} ({t.potLabel}{' '}
                    {formatWesternNumber(seeding.currentPot)}):
                  </span>
                  <div className="flex items-center gap-1.5" dir="ltr">
                    {GROUP_LETTERS.map((letter) => {
                      const open = availableGroupsInCurrentPot.includes(letter);
                      return (
                        <span
                          key={letter}
                          className={`w-7 h-7 rounded-lg border text-xs font-black flex items-center justify-center ${
                            open
                              ? 'bg-[#111728] border-[#E2B24E]/60 text-[#FFE184]'
                              : 'bg-[#07090F] border-white/10 text-white/25 line-through'
                          }`}
                        >
                          {letter}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ALL 8 SEEDING POTS VESSEL GRID (Pot 1: Rank 1-8 .. Pot 8: Rank 57-64, exact 8 seats each) */}
              <div
                className={`grid gap-4 ${
                  potsViewMode === 'focus'
                    ? 'grid-cols-1'
                    : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
                }`}
              >
                {visiblePotNumbers.map((pot) => {
                  const startRank = (pot - 1) * 8 + 1;
                  const endRank = startRank + 7;
                  const potPlayers = pots[pot] ?? [];
                  const potDrawnCount = potPlayers.filter((p) => drawnSet.has(p.rank)).length;
                  const isPotDone = potPlayers.length === 8 && potDrawnCount === 8;
                  const isActivePot =
                    seeding.phase === 'committed' && pot === seeding.currentPot;
                  const isLockedFuturePot =
                    seeding.phase === 'committed' && pot > seeding.currentPot;

                  const remainingPapers = Math.max(0, potPlayers.length - potDrawnCount);
                  const nextInThisPot = potPlayers.find((p) => !drawnSet.has(p.rank)) ?? null;
                  const canSpinVesselDirectly =
                    isOwner &&
                    ((seeding.phase === 'committed' && pot === seeding.currentPot && Boolean(nextInThisPot)) ||
                      (seeding.phase === 'ranking' && remainingPapers > 0 && Boolean(onJumpToUpperPot)));
                  const vesselPalette = POT_VESSEL_PALETTES[pot];
                  const vesselTitle =
                    locale === 'ar' ? vesselPalette.vesselNameAr : vesselPalette.vesselNameEn;

                  const vesselBorder = isActivePot
                    ? 'border-[#FFE184] bg-gradient-to-b from-[#171206] to-[#080B14] shadow-[0_0_28px_rgba(245,196,81,0.24)]'
                    : isPotDone
                      ? 'border-[#34D399]/55 bg-[#07120E]'
                      : 'border-white/15 bg-[#060912]';

                  return (
                    <div
                      key={pot}
                      className={`rounded-2xl border p-4 flex flex-col gap-3.5 transition-all ${vesselBorder} ${
                        isLockedFuturePot ? 'opacity-80' : ''
                      }`}
                    >
                      {/* Top Clean Metadata Header (Zero-Pill Discipline) */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-black text-white">
                            <span>
                              {t.potLabel} {formatWesternNumber(pot)}
                            </span>
                            <PowerRankBadge rank={startRank} normalLabel={t.normalTierShort} />
                          </div>
                          <div className="text-[11px] font-medium text-[#9BB0CE] truncate mt-0.5">
                            {vesselTitle} · #{formatWesternNumber(startRank)}–#{formatWesternNumber(endRank)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-xs font-black tabular-western ${
                              remainingPapers === 0 && !isPotDone ? 'text-[#64748B]' : 'text-[#FFE184]'
                            }`}
                          >
                            {formatWesternNumber(remainingPapers)}/{formatWesternNumber(potPlayers.length)}
                          </span>
                          {isLockedFuturePot && (
                            <span title={t.potLockedHint} className="text-[#94A3B8]">
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {isPotDone && (
                            <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                          )}
                        </div>
                      </div>

                      {/* Bespoke Crystal Glass Vessel Display Pedestal */}
                      <div className="relative rounded-xl bg-[#03050B] border border-white/8 px-2 pt-2 pb-1 flex flex-col items-center">
                        <PotCrystalVessel
                          pot={pot}
                          remainingPapers={remainingPapers}
                          active={isActivePot || (seeding.phase === 'ranking' && remainingPapers > 0)}
                          done={isPotDone}
                          locked={isLockedFuturePot}
                          interactive={canSpinVesselDirectly}
                          size="showcase"
                          onClick={
                            onJumpToUpperPot ? () => onJumpToUpperPot(pot) : undefined
                          }
                          ariaLabel={
                            seeding.phase === 'committed' && canSpinVesselDirectly && nextInThisPot
                              ? `${t.spinGroupRoulette}: ${nextInThisPot.name}`
                              : seeding.phase === 'ranking' && remainingPapers > 0
                                ? `${t.potLabel} ${formatWesternNumber(pot)}`
                                : undefined
                          }
                        />
                        {isActivePot && (
                          <div className="pb-1.5 text-[11px] font-bold text-[#86EFAC]">
                            {t.activePotNowLabel}
                          </div>
                        )}
                        {seeding.phase === 'ranking' && remainingPapers === 0 && (
                          <div className="pb-1.5 text-[11px] font-semibold text-[#64748B]">
                            {t.potEmptyLabel}
                          </div>
                        )}
                      </div>

                      {/* Exact 8 Ranked Seats inside this Pot */}
                      <div
                        className={`grid gap-1.5 ${
                          potsViewMode === 'focus'
                            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                            : 'grid-cols-1'
                        }`}
                      >
                        {Array.from({ length: 8 }, (_, offset) => {
                          const rank = startRank + offset;
                          const player = effectiveRoster[String(rank)];
                          const isDrawn = drawnSet.has(rank);
                          const assignedGroup = player
                            ? GROUP_LETTERS.find((letter) =>
                                (seeding.groups[letter] ?? []).some((slot) => slot.rank === rank)
                              )
                            : undefined;
                          const canSpinThis =
                            Boolean(player) &&
                            isOwner &&
                            seeding.phase === 'committed' &&
                            pot === seeding.currentPot &&
                            !isDrawn;
                          const isArabic = player ? containsArabic(player.name) : false;

                          return (
                            <div
                              key={rank}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-all ${
                                isDrawn
                                  ? 'bg-[#0C2118] border-[#34D399]/55 text-white'
                                  : canSpinThis
                                    ? 'bg-[#12192E] border-[#FFE184]/60 text-white shadow-sm'
                                    : player
                                      ? 'bg-[#04060C] border-white/14 text-white/90'
                                      : 'bg-[#030408] border-white/8 text-white/35'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PowerRankBadge rank={rank} normalLabel={t.normalTierShort} />
                                {player ? (
                                  <span
                                    dir={isArabic ? 'rtl' : 'ltr'}
                                    className="font-bold truncate"
                                  >
                                    {player.name}
                                  </span>
                                ) : (
                                  <span className="text-[11px] italic">—</span>
                                )}
                              </div>

                              {isDrawn && assignedGroup ? (
                                <span className="px-2 py-0.5 rounded-md bg-[#05120D] border border-[#34D399]/60 text-[10px] font-black text-[#A7F3D0] shrink-0">
                                  {assignedGroup}
                                </span>
                              ) : canSpinThis && player ? (
                                <button
                                  type="button"
                                  onClick={() => onJumpToUpperPot?.(pot)}
                                  className="px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#FFE184] to-[#D49422] hover:brightness-105 text-[#1A0E03] text-[10px] font-black flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Dices className="w-3 h-3" />
                                  <span>{t.potLabel} {formatWesternNumber(pot)}</span>
                                </button>
                              ) : pot === 1 && player ? (
                                <Crown className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live 8 Groups Board (GROUP A .. GROUP H) */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4" dir="ltr">
              {GROUP_LETTERS.map((letter) => {
                const slots = [...(seeding.groups[letter] ?? [])].sort((a, b) => a.pot - b.pot);
                const metric = balanceReport.groupMetrics.find((m) => m.group === letter);
                const slotByPot = new Map(slots.map((s) => [s.pot, s]));

                const isLeftWingGroup =
                  letter === 'A' || letter === 'B' || letter === 'C' || letter === 'D';

                return (
                  <div
                    key={letter}
                    className="rounded-2xl bg-[#07090F] border border-[#EF4444]/55 shadow-[0_14px_38px_rgba(0,0,0,0.72)] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-gradient-to-r from-[#7F1D1D]/65 via-[#991B1B]/35 to-[#080B14] border-b border-[#EF4444]/40 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-black text-white tracking-wider">
                            GROUP {letter}
                          </span>
                          <span className="text-[11px] font-bold text-[#FCA5A5] tabular-western">
                            {formatWesternNumber(slots.length)}/8
                          </span>
                        </div>
                        <div className="text-[10px] font-semibold text-[#9BB0CE] truncate">
                          {isLeftWingGroup ? t.leftWingProtected : t.rightWingProtected}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-black/50 border border-white/15 text-[11px] font-bold text-[#FFE184] tabular-western shrink-0">
                        Σ {formatWesternNumber(metric?.rankSum ?? 0)}
                      </span>
                    </div>

                    <div className="p-2.5 space-y-1.5">
                      {POT_NUMBERS.map((pot) => {
                        const assigned = slotByPot.get(pot);
                        const isArabic = assigned ? containsArabic(assigned.name) : false;

                        return (
                          <div
                            key={pot}
                            className={`h-8 px-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                              assigned
                                ? pot === 1
                                  ? 'bg-[#171204] border-[#F5C451]/60 text-white'
                                  : 'bg-[#0C101B] border-white/20 text-white'
                                : 'bg-[#04060A] border-white/8 text-white/30'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-bold text-[#94A3B8] tabular-western shrink-0">
                                P{pot}
                              </span>
                              {assigned ? (
                                <span
                                  dir={isArabic ? 'rtl' : 'ltr'}
                                  className="font-bold truncate"
                                >
                                  {assigned.name}
                                </span>
                              ) : (
                                <span className="text-[11px] italic">—</span>
                              )}
                            </div>

                            {assigned && (
                              <PowerRankBadge rank={assigned.rank} normalLabel={t.normalTierShort} />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 3: GROUP BALANCE REPORT & SHA-256 CRYPTOGRAPHIC AUDIT
           ================================================================ */}
        {activeTab === 'fairplay' && (
          <div className="space-y-6">
            {/* Cryptographic Seed Commitment & Public Verifier */}
            <div className="rounded-2xl bg-[#080B14] border border-[#E2B24E]/45 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-[#FFF8E7]">
                  <ShieldCheck className="w-5 h-5 text-[#34D399]" />
                  <span>SHA-256 Fair Play & Verifiable Draw Audit</span>
                </div>
                {seeding.revealedSeed && (
                  <button
                    type="button"
                    onClick={handleVerifyIntegrity}
                    className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#4ADE80] to-[#15803D] border border-[#FFE184] text-white text-xs font-extrabold cursor-pointer shadow"
                  >
                    {t.verifyIntegrityBtn}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#04060D] border border-white/15 space-y-1">
                  <div className="font-bold text-[#9BB0CE]">{t.sha256CommitmentLabel}</div>
                  <div dir="ltr" className="font-mono text-[#FFE184] break-all">
                    {seeding.commitmentHash || '—'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#04060D] border border-white/15 space-y-1">
                  <div className="font-bold text-[#9BB0CE]">{t.revealedSeedLabel}</div>
                  <div dir="ltr" className="font-mono text-[#A7F3D0] break-all">
                    {seeding.revealedSeed || t.seedSealedHint}
                  </div>
                </div>
              </div>

              {verifyResult?.checked && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    verifyResult.verified
                      ? 'bg-[#0C291E] border-[#34D399]/70 text-[#A7F3D0]'
                      : 'bg-[#2C1018] border-[#EF4444]/70 text-[#FCA5A5]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {verifyResult.verified ? t.integrityVerifiedMsg : t.integrityFailedMsg}
                  </span>
                </div>
              )}
            </div>

            {/* Multi-Objective Balance Metrics & Group Table */}
            <div className="rounded-2xl bg-[#080B14] border border-[#E2B24E]/35 p-5 space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#04060D] border border-white/12">
                  <div className="text-[11px] font-semibold text-[#9BB0CE]">
                    {t.balanceScoreLabel}
                  </div>
                  <div className="text-xl font-black text-[#34D399] tabular-western mt-0.5">
                    {formatWesternNumber(balanceReport.balanceScore)}%
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#04060D] border border-white/12">
                  <div className="text-[11px] font-semibold text-[#9BB0CE]">
                    {t.idealSumLabel}
                  </div>
                  <div className="text-xl font-black text-[#FFE184] tabular-western mt-0.5">
                    {formatWesternNumber(balanceReport.idealSum)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#04060D] border border-white/12">
                  <div className="text-[11px] font-semibold text-[#9BB0CE]">
                    {t.spreadLabel}
                  </div>
                  <div className="text-xl font-black text-white tabular-western mt-0.5">
                    {formatWesternNumber(balanceReport.spread)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#04060D] border border-white/12">
                  <div className="text-[11px] font-semibold text-[#9BB0CE]">Std Dev</div>
                  <div className="text-xl font-black text-white tabular-western mt-0.5">
                    {formatWesternNumber(balanceReport.stdDev)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto royal-scroll">
                <table className="w-full text-xs sm:text-sm text-start">
                  <thead>
                    <tr className="border-b border-white/15 text-[#9BB0CE]">
                      <th className="py-2.5 px-3 text-start">{t.groupLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.topSeedLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.topFourLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.rankSumLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.avgRankLabel}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {balanceReport.groupMetrics.map((m) => (
                      <tr key={m.group} className="hover:bg-white/5">
                        <td className="py-2.5 px-3 font-black text-white">GROUP {m.group}</td>
                        <td className="py-2.5 px-3 font-bold text-[#FFE184] tabular-western">
                          {m.topSeedRank ? (
                            <PowerRankBadge rank={m.topSeedRank} normalLabel={t.normalTierShort} />
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#E2E8F0] tabular-western">
                          {formatWesternNumber(m.topFourSum)}
                        </td>
                        <td className="py-2.5 px-3 font-extrabold text-white tabular-western">
                          {formatWesternNumber(m.rankSum)}
                        </td>
                        <td className="py-2.5 px-3 text-[#9BB0CE] tabular-western">
                          {formatWesternNumber(m.avgRank)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Immutable Audit Log */}
            <div className="rounded-2xl bg-[#080B14] border border-[#E2B24E]/35 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#FFE8A3]">{t.auditLogTitle}</h3>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">—</p>
              ) : (
                <div className="space-y-2">
                  {auditLogs.map((log) => {
                    const actionLabel =
                      log.action === 'commit'
                        ? t.actionCommit
                        : log.action === 'redraw'
                          ? t.actionRedraw
                          : log.action === 'certify'
                            ? t.actionCertify
                            : t.actionUnlock;
                    return (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl bg-[#04060D] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <span className="font-extrabold text-[#FFE184]">{actionLabel}</span>
                          <p className="text-white/90">{log.reason}</p>
                        </div>
                        <span className="text-[11px] text-[#94A3B8] tabular-western">
                          {log.createdAtMs ? new Date(log.createdAtMs).toLocaleString() : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 4: SEQUENTIAL DRAW HISTORY (1 .. 64)
           ================================================================ */}
        {activeTab === 'history' && (
          <div className="rounded-2xl bg-[#080B14] border border-[#E2B24E]/35 p-5">
            {drawLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#94A3B8]">
                {t.drawHistoryEmpty}
              </div>
            ) : (
              <div className="overflow-x-auto royal-scroll max-h-[540px]">
                <table className="w-full text-xs sm:text-sm text-start">
                  <thead>
                    <tr className="border-b border-white/15 text-[#9BB0CE]">
                      <th className="py-2.5 px-3 text-start">{t.sequenceCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.potLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.powerRankLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.participantCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.groupLabel}</th>
                      <th className="py-2.5 px-3 text-start">{t.timeCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {drawLogs.map((entry) => {
                      const isArabic = containsArabic(entry.name);
                      return (
                        <tr key={entry.id} className="hover:bg-white/5">
                          <td className="py-2 px-3 font-bold text-[#94A3B8] tabular-western">
                            {formatWesternNumber(entry.sequence)}
                          </td>
                          <td className="py-2 px-3 font-bold text-[#FCA5A5] tabular-western">
                            {t.potLabel} {formatWesternNumber(entry.pot)}
                          </td>
                          <td className="py-2 px-3 font-black text-[#FFE184] tabular-western">
                            <PowerRankBadge rank={entry.rank} normalLabel={t.normalTierShort} />
                          </td>
                          <td
                            dir={isArabic ? 'rtl' : 'ltr'}
                            className="py-2 px-3 font-bold text-white"
                          >
                            {entry.name}
                          </td>
                          <td className="py-2 px-3 font-black text-[#34D399]">
                            GROUP {entry.group}
                          </td>
                          <td className="py-2 px-3 text-xs text-[#9BB0CE] tabular-western">
                            {entry.drawnAtMs ? new Date(entry.drawnAtMs).toLocaleTimeString() : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

    </section>
  );
}
