/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuditLogEntry,
  DrawHistoryEntry,
  FlightAnimationState,
  Locale,
  ParticipantRecord,
  PotBowlSlot,
  PotNumber,
  RankedCompetitor,
  RouletteEntry,
  SeatSide,
  SeedingSecretState,
  SeedingState,
  SpinPhase,
  TournamentState,
  WinnerReveal,
} from './types';
import { formatWesternNumber, TRANSLATIONS } from './i18n';
import { soundEngine } from './audio/soundEngine';
import { backgroundMusic } from './audio/backgroundMusic';
import {
  apiAdvanceWinner,
  apiCertifySeeding,
  apiCommitSeedingDraw,
  apiFetchSeedingSecret,
  apiPlaceParticipant,
  apiRecordSeedingSpin,
  apiRedrawSeedingWithReason,
  apiResetTournament,
  apiSaveSeedingRoster,
  apiSyncRoulettePool,
  apiUnlockSeeding,
  fetchAuthStatus,
  logoutOwnerSession,
  subscribeTournamentLive,
  TournamentBundle,
} from './services/tournamentApi';
import {
  countFilledSeats,
  createEmptyTournamentState,
  makeMatchKey,
  makeSeatDomKey,
  MAX_COMPETITORS,
  normalizeMatches,
  sanitizeCompetitorName,
  sanitizeRoulettePool,
} from './tournament/bracketEngine';
import {
  buildSampleRoster64,
  createEmptySeedingState,
  findDuplicateNames,
  GROUP_LETTERS,
  insertCompetitorByTier,
  normalizeNameKey,
  POT_NUMBERS,
  potForRank,
  rosterArrayToMap,
  rosterMapToSortedArray,
  StrengthTier,
  validateRosterForDraw,
} from './tournament/seedingEngine';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RouletteCanvas, RouletteCanvasHandle } from './components/RouletteCanvas';
import { CornerControls } from './components/CornerControls';
import { BottomDock } from './components/BottomDock';
import { WinnerModal } from './components/WinnerModal';
import { SeedingDrawStudio } from './components/SeedingDrawStudio';
import {
  TournamentBracket64,
  TournamentBracket64Handle,
} from './components/TournamentBracket64';
import { FlyingPlaqueOverlay } from './components/FlyingPlaqueOverlay';
import { ParticipantsModal } from './components/ParticipantsModal';
import { OwnerAuthModal } from './components/OwnerAuthModal';
import { SpotifyBackgroundPlayer } from './components/SpotifyBackgroundPlayer';

const LOCALE_STORAGE_KEY = 'royal_lion_roulette_locale_v1';
const BRACKET_CACHE_KEY = 'royal_lion_bracket_snapshot_v1';
const SEEDING_CACHE_KEY = 'royal_lion_seeding_snapshot_v1';
const TOURNAMENT_ID = 'main';

function loadInitialLocale(): Locale {
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'ar' || raw === 'fr' || raw === 'en') return raw;
  } catch {
    // Ignore restricted storage environments
  }
  return 'en';
}

function loadCachedTournament(): TournamentState {
  try {
    const raw = window.localStorage.getItem(BRACKET_CACHE_KEY);
    if (!raw) return createEmptyTournamentState();
    const parsed = JSON.parse(raw) as { tournament?: Partial<TournamentState> };
    if (parsed?.tournament && typeof parsed.tournament === 'object') {
      const matches = normalizeMatches(parsed.tournament.matches);
      const pool = Array.isArray(parsed.tournament.roulettePool)
        ? sanitizeRoulettePool(
            parsed.tournament.roulettePool.filter((v): v is string => typeof v === 'string')
          )
        : [];
      return {
        exists: Boolean(parsed.tournament.exists),
        status:
          parsed.tournament.status === 'draft' ||
          parsed.tournament.status === 'drawing' ||
          parsed.tournament.status === 'active' ||
          parsed.tournament.status === 'completed'
            ? parsed.tournament.status
            : 'draft',
        pendingMatchIndex:
          typeof parsed.tournament.pendingMatchIndex === 'number' &&
          parsed.tournament.pendingMatchIndex >= -1 &&
          parsed.tournament.pendingMatchIndex <= 31
            ? parsed.tournament.pendingMatchIndex
            : -1,
        matches,
        champion: typeof parsed.tournament.champion === 'string' ? parsed.tournament.champion : '',
        roulettePool: pool,
        drawCount:
          typeof parsed.tournament.drawCount === 'number'
            ? parsed.tournament.drawCount
            : countFilledSeats(matches),
        ownerUid: typeof parsed.tournament.ownerUid === 'string' ? parsed.tournament.ownerUid : '',
      };
    }
  } catch {
    // Ignore corrupt local cache
  }
  return createEmptyTournamentState();
}

function loadCachedParticipants(): ParticipantRecord[] {
  try {
    const raw = window.localStorage.getItem(BRACKET_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { participants?: ParticipantRecord[] };
    if (Array.isArray(parsed?.participants)) {
      return parsed.participants.filter((p) => p && typeof p.name === 'string').slice(0, 64);
    }
  } catch {
    // Ignore corrupt local cache
  }
  return [];
}

function loadCachedSeeding(): SeedingState {
  try {
    const raw = window.localStorage.getItem(SEEDING_CACHE_KEY);
    if (!raw) return createEmptySeedingState(TOURNAMENT_ID);
    const parsed = JSON.parse(raw) as Partial<SeedingState>;
    if (parsed && typeof parsed === 'object' && parsed.exists) {
      return {
        ...createEmptySeedingState(TOURNAMENT_ID),
        ...parsed,
        exists: true,
      };
    }
  } catch {
    // Ignore corrupt cache
  }
  return createEmptySeedingState(TOURNAMENT_ID);
}

interface PendingLandingEffect {
  seatKey: string;
}

function RoyalRouletteArena() {
  const [locale, setLocale] = useState<Locale>(loadInitialLocale);
  const [muted, setMuted] = useState(false);
  const [musicState, setMusicState] = useState(() => backgroundMusic.getState());
  const [musicDrawerOpen, setMusicDrawerOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [spinPhase, setSpinPhase] = useState<SpinPhase>('idle');
  const [activeWinner, setActiveWinner] = useState<WinnerReveal | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Username + Password Owner Auth State (in-memory Bearer token + server HttpOnly session cookie)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isOwner, setIsOwner] = useState(false);

  // Live Persistent Server Tournament, Participants & Smart Seeding State
  const [tournament, setTournament] = useState<TournamentState>(loadCachedTournament);
  const [participants, setParticipants] = useState<ParticipantRecord[]>(loadCachedParticipants);
  const [seeding, setSeeding] = useState<SeedingState>(loadCachedSeeding);
  const [seedingSecret, setSeedingSecret] = useState<SeedingSecretState>({
    exists: false,
    tournamentId: TOURNAMENT_ID,
    seedHex: '',
    commitmentHash: '',
    allocationPlan: {},
    ownerUid: '',
  });
  const [drawLogs, setDrawLogs] = useState<DrawHistoryEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const tournamentRef = useRef<TournamentState>(tournament);
  tournamentRef.current = tournament;

  const participantsRef = useRef<ParticipantRecord[]>(participants);
  participantsRef.current = participants;

  const seedingRef = useRef<SeedingState>(seeding);
  seedingRef.current = seeding;

  const flushStudioEditsRef = useRef<
    (() => Promise<Record<string, RankedCompetitor> | null>) | null
  >(null);

  const placeChainRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightPlaceCountRef = useRef(0);
  const inFlightRosterSaveCountRef = useRef(0);

  // Modal & Flight Animation State
  const [participantsModalOpen, setParticipantsModalOpen] = useState(false);
  const [ownerAuthModalOpen, setOwnerAuthModalOpen] = useState(false);
  const [flightState, setFlightState] = useState<FlightAnimationState | null>(null);
  const [recentlyLandedSeatKey, setRecentlyLandedSeatKey] = useState<string | null>(null);
  const [viewingBracket, setViewingBracket] = useState(false);
  const [activeUpperPot, setActiveUpperPot] = useState<PotNumber>(1);

  const canvasRef = useRef<RouletteCanvasHandle | null>(null);
  const bracketRef = useRef<TournamentBracket64Handle | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const landedTimerRef = useRef<number | null>(null);
  const seatElementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const pendingLandingRef = useRef<PendingLandingEffect | null>(null);
  const viewingBracketRef = useRef(false);

  const applyBundle = useCallback((bundle: TournamentBundle) => {
    setTournament(bundle.tournament);
    setParticipants(bundle.participants);
    setSeeding(bundle.seeding);
    setDrawLogs(bundle.drawLogs);
    setAuditLogs(bundle.auditLogs);
  }, []);

  const entries: RouletteEntry[] = useMemo(
    () =>
      tournament.roulettePool.map((label, idx) => ({
        id: `pool-${idx}-${label}`,
        label,
      })),
    [tournament.roulettePool]
  );

  const rankedCompetitors: RankedCompetitor[] = useMemo(
    () => rosterMapToSortedArray(seeding.rosterByRank),
    [seeding.rosterByRank]
  );

  const hasSeedingRoster = rankedCompetitors.length > 0;

  const useSeedingBowlsTop =
    seeding.phase !== 'ranking' || hasSeedingRoster || entries.length === 0;

  const upperEightPots: PotBowlSlot[] = useMemo(() => {
    if (useSeedingBowlsTop) {
      const drawnSet = new Set(seeding.drawnRanks);
      return POT_NUMBERS.map((pot) => {
        const startRank = (pot - 1) * 8 + 1;
        const potPlayers: RankedCompetitor[] = [];
        for (let offset = 0; offset < 8; offset++) {
          const item = seeding.rosterByRank[String(startRank + offset)];
          if (item && item.name) potPlayers.push(item);
        }
        const undrawn = potPlayers
          .filter((p) => !drawnSet.has(p.rank))
          .map<RouletteEntry>((p) => ({
            id: `seed-rank-${p.rank}`,
            label: p.name,
            rank: p.rank,
            pot,
          }));
        return {
          pot,
          entries: undrawn,
          totalCount: potPlayers.length,
          done: potPlayers.length === 8 && undrawn.length === 0,
          locked: seeding.phase === 'committed' && pot > seeding.currentPot,
        };
      });
    }

    return POT_NUMBERS.map((pot, idx) => {
      const chunk = entries.slice(idx * 8, (idx + 1) * 8);
      return {
        pot,
        entries: chunk,
        totalCount: chunk.length,
      };
    });
  }, [useSeedingBowlsTop, seeding.rosterByRank, seeding.drawnRanks, seeding.phase, seeding.currentPot, entries]);

  useEffect(() => {
    if (seeding.phase === 'committed') {
      setActiveUpperPot(seeding.currentPot);
    }
  }, [seeding.phase, seeding.currentPot]);

  const resolvedActiveUpperPot: PotNumber =
    seeding.phase === 'committed' ? seeding.currentPot : activeUpperPot;

  const filledSeatsCount = useMemo(
    () => countFilledSeats(tournament.matches),
    [tournament.matches]
  );

  const pendingOpponentName = useMemo(() => {
    if (tournament.pendingMatchIndex < 0) return undefined;
    const match = tournament.matches[makeMatchKey('R64', tournament.pendingMatchIndex)];
    return match?.slotA && !match?.slotB ? match.slotA : undefined;
  }, [tournament.matches, tournament.pendingMatchIndex]);

  // Startup auth verification (via server HttpOnly cookie if already signed in) and music subscription
  useEffect(() => {
    const unsubMusic = backgroundMusic.subscribe(setMusicState);
    let cancelled = false;
    void fetchAuthStatus(null)
      .then((status) => {
        if (cancelled) return;
        setAuthConfigured(status.configured);
        setIsOwner(status.authenticated);
        setAuthReady(true);
      })
      .catch(() => {
        if (!cancelled) setAuthReady(true);
      });
    return () => {
      cancelled = true;
      unsubMusic();
    };
  }, []);

  // Sync HTML lang, dir & tournament document title with active locale
  useEffect(() => {
    const t = TRANSLATIONS[locale];
    document.documentElement.lang = locale;
    document.documentElement.dir = t.dir;
    document.title = t.tournamentFullTitle;
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors
    }
  }, [locale]);

  const drawnPotCounts = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
    for (const p of participants) {
      const pot =
        typeof p.pot === 'number' && p.pot >= 1 && p.pot <= 8
          ? p.pot
          : typeof p.rank === 'number'
            ? potForRank(p.rank)
            : null;
      if (pot !== null) {
        counts[pot] = (counts[pot] ?? 0) + 1;
      }
    }
    return counts;
  }, [participants]);

  const rankBySeatKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of participants) {
      if (p && typeof p.rank === 'number') {
        map[makeSeatDomKey(p.matchIndex, p.seatSide)] = p.rank;
      }
    }
    return map;
  }, [participants]);

  const rankByName = useMemo(() => {
    const map: Record<string, number> = {};
    // Populate from rosterByRank first, keeping strongest (lowest) rank if duplicates exist
    for (const key of Object.keys(seeding.rosterByRank)) {
      const item = seeding.rosterByRank[key];
      if (item && item.name) {
        const nk = normalizeNameKey(item.name);
        if (map[nk] === undefined || item.rank < map[nk]) {
          map[nk] = item.rank;
        }
      }
    }
    // Drawn participants take precedence with their actual drawn seat rank
    for (const p of participants) {
      if (p && p.name && typeof p.rank === 'number') {
        const nk = normalizeNameKey(p.name);
        if (map[nk] === undefined || p.rank < map[nk]) {
          map[nk] = p.rank;
        }
      }
    }
    return map;
  }, [participants, seeding.rosterByRank]);

  // Persist instant-paint local cache cleanly whenever live server state updates
  useEffect(() => {
    if (!tournament.exists && participants.length === 0) return;
    try {
      window.localStorage.setItem(
        BRACKET_CACHE_KEY,
        JSON.stringify({ tournament, participants })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [tournament, participants]);

  useEffect(() => {
    if (!seeding.exists) return;
    try {
      window.localStorage.setItem(SEEDING_CACHE_KEY, JSON.stringify(seeding));
    } catch {
      // Ignore storage quota errors
    }
  }, [seeding]);

  // Subscribe to real-time persistent server state via SSE (/api/tournament/stream)
  useEffect(() => {
    const unsub = subscribeTournamentLive((bundle) => {
      if (inFlightPlaceCountRef.current > 0 || inFlightRosterSaveCountRef.current > 0) {
        return;
      }
      applyBundle(bundle);
      if (!bundle.tournament.exists) {
        try {
          window.localStorage.removeItem(BRACKET_CACHE_KEY);
        } catch {
          // Ignore storage cleanup errors
        }
      }
      if (!bundle.seeding.exists) {
        try {
          window.localStorage.removeItem(SEEDING_CACHE_KEY);
        } catch {
          // Ignore
        }
      }
    });
    return unsub;
  }, [applyBundle]);

  // Fetch owner-only sealed allocation secret whenever owner is verified
  useEffect(() => {
    if (!authReady || !isOwner) {
      setSeedingSecret({
        exists: false,
        tournamentId: TOURNAMENT_ID,
        seedHex: '',
        commitmentHash: '',
        allocationPlan: {},
        ownerUid: '',
      });
      return;
    }
    let cancelled = false;
    void apiFetchSeedingSecret(authToken)
      .then((secret) => {
        if (!cancelled) setSeedingSecret(secret);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, isOwner, authToken, seeding.commitmentHash]);

  const showNotice = useCallback((message: string) => {
    setFeedbackNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setFeedbackNotice(null);
      noticeTimerRef.current = null;
    }, 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (landedTimerRef.current !== null) window.clearTimeout(landedTimerRef.current);
    };
  }, []);

  const registerSeatElement = useCallback((seatKey: string, el: HTMLElement | null) => {
    if (el) {
      seatElementsRef.current.set(seatKey, el);
    } else {
      seatElementsRef.current.delete(seatKey);
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      backgroundMusic.setGlobalMuted(next);
      return next;
    });
  }, []);

  const handleToggleMusic = useCallback(() => {
    if (muted) {
      setMuted(false);
      soundEngine.setMuted(false);
      backgroundMusic.setGlobalMuted(false);
      backgroundMusic.playOrResume();
      return;
    }
    backgroundMusic.togglePlayPause();
  }, [muted]);

  const handleToggleMusicDrawer = useCallback(() => {
    setMusicDrawerOpen((prev) => {
      const next = !prev;
      if (next && !muted && !backgroundMusic.getState().playing) {
        backgroundMusic.playOrResume();
      }
      return next;
    });
  }, [muted]);

  const handleAuthenticated = useCallback(
    (session: { token: string; username: string }) => {
      setAuthToken(session.token);
      setIsOwner(true);
      setDockCollapsed(false);
      showNotice(
        locale === 'ar'
          ? 'تم الدخول إلى وضع المالك وحفظ البيانات تلقائياً'
          : locale === 'fr'
          ? 'Accès propriétaire activé · Sauvegarde permanente active'
          : 'Owner mode unlocked · Persistent storage active'
      );
    },
    [locale, showNotice]
  );

  const handleSignOut = useCallback(async () => {
    const token = authToken;
    setIsOwner(false);
    setAuthToken(null);
    await logoutOwnerSession(token);
  }, [authToken]);

  // Threshold-guarded scroll listener (zero unnecessary React re-renders during 120fps scrolling!)
  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 360;
      if (next !== viewingBracketRef.current) {
        viewingBracketRef.current = next;
        setViewingBracket(next);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleToggleSectionScroll = useCallback(() => {
    if (viewingBracketRef.current) {
      document.getElementById('roulette-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      document.getElementById('tournament-arena')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('authentication')) {
        setIsOwner(false);
        setAuthToken(null);
        setOwnerAuthModalOpen(true);
      }
      showNotice(msg || TRANSLATIONS[locale].authGenericError);
    },
    [locale, showNotice]
  );

  // Persist roulette pool mutations directly to server (Owner-only)
  const commitPoolUpdate = useCallback(
    (nextLabels: string[]) => {
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        return;
      }
      const cleaned = sanitizeRoulettePool(nextLabels);
      setTournament((prev) => ({ ...prev, roulettePool: cleaned }));
      void apiSyncRoulettePool(authToken, cleaned)
        .then(applyBundle)
        .catch(handleAuthError);
    },
    [isOwner, authToken, applyBundle, handleAuthError]
  );

  const persistRankedRoster = useCallback(
    (nextRoster: Record<string, RankedCompetitor>) => {
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        return;
      }
      setSeeding((prev) => ({
        ...prev,
        exists: true,
        rosterByRank: nextRoster,
      }));
      inFlightRosterSaveCountRef.current += 1;
      void apiSaveSeedingRoster(authToken, nextRoster)
        .then(applyBundle)
        .catch(handleAuthError)
        .finally(() => {
          inFlightRosterSaveCountRef.current = Math.max(
            0,
            inFlightRosterSaveCountRef.current - 1
          );
        });
    },
    [isOwner, authToken, applyBundle, handleAuthError]
  );

  const handleAddEntry = useCallback(
    (name: string, tier: StrengthTier = 'normal'): boolean => {
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        return false;
      }
      const t = TRANSLATIONS[locale];
      if (seeding.phase !== 'ranking') {
        showNotice(t.phaseCertified);
        return false;
      }

      // Migrate any legacy unranked roulettePool entries seamlessly before inserting
      let baseRoster = seedingRef.current.rosterByRank;
      if (Object.keys(baseRoster).length === 0 && tournamentRef.current.roulettePool.length > 0) {
        baseRoster = rosterArrayToMap(
          tournamentRef.current.roulettePool.slice(0, MAX_COMPETITORS).map((label, idx) => ({
            rank: idx + 1,
            name: sanitizeCompetitorName(label),
            pot: potForRank(idx + 1),
          }))
        );
      }

      const normalizedNew = normalizeNameKey(name);
      if (participantsRef.current.some((p) => normalizeNameKey(p.name) === normalizedNew)) {
        showNotice(t.duplicateNameBlocked);
        return false;
      }

      const res = insertCompetitorByTier(baseRoster, name, tier);
      if (res.error === 'duplicate') {
        showNotice(t.duplicateNameBlocked);
        return false;
      }
      if (res.error === 'tier_full') {
        showNotice(t.tierFullBlocked);
        return false;
      }
      if (res.error === 'full') {
        showNotice(t.poolCapReached);
        return false;
      }
      if (res.error || !res.pot) return false;

      // Prevent adding a 9th competitor into a seeded pot when partial draws already placed some
      if (res.pot <= 3 && (drawnPotCounts[res.pot] ?? 0) + Object.values(res.roster).filter((r) => r.pot === res.pot).length > 8) {
        showNotice(t.tierFullBlocked);
        return false;
      }

      setActiveUpperPot(res.pot);
      persistRankedRoster(res.roster);
      return true;
    },
    [isOwner, locale, seeding.phase, drawnPotCounts, persistRankedRoster, showNotice]
  );

  const handleReplaceEntriesFromText = useCallback(
    (multilineText: string) => {
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        return;
      }
      if (seeding.phase !== 'ranking') return;
      const t = TRANSLATIONS[locale];
      const seen = new Set<string>(
        participantsRef.current.map((p) => normalizeNameKey(p.name))
      );
      const uniqueLines: string[] = [];
      let hadDuplicates = false;

      for (const raw of multilineText.split(/\r?\n/)) {
        const clean = sanitizeCompetitorName(raw);
        if (!clean) continue;
        const key = normalizeNameKey(clean);
        if (seen.has(key)) {
          hadDuplicates = true;
          continue;
        }
        seen.add(key);
        uniqueLines.push(clean);
        if (uniqueLines.length >= MAX_COMPETITORS) break;
      }

      if (hadDuplicates) {
        showNotice(t.rosterDuplicatesError);
      }

      const nextRoster = rosterArrayToMap(
        uniqueLines.map((label, idx) => ({
          rank: idx + 1,
          name: label,
          pot: potForRank(idx + 1),
        }))
      );
      persistRankedRoster(nextRoster);
    },
    [isOwner, seeding.phase, locale, persistRankedRoster, showNotice]
  );

  const handleRemoveEntry = useCallback(
    (id: string) => {
      const idx = entries.findIndex((e) => e.id === id);
      if (idx === -1) return;
      const next = [...tournament.roulettePool];
      next.splice(idx, 1);
      commitPoolUpdate(next);
    },
    [entries, tournament.roulettePool, commitPoolUpdate]
  );

  const handleRemoveRankedEntry = useCallback(
    (rank: number) => {
      if (!isOwner || seeding.phase !== 'ranking') return;
      const next = { ...seedingRef.current.rosterByRank };
      delete next[String(rank)];
      persistRankedRoster(next);
    },
    [isOwner, seeding.phase, persistRankedRoster]
  );

  const handleFillSample64 = useCallback(() => {
    if (!isOwner || seeding.phase !== 'ranking') return;
    const sample = buildSampleRoster64(locale);
    persistRankedRoster(rosterArrayToMap(sample));
    setActiveUpperPot(1);
  }, [isOwner, seeding.phase, locale, persistRankedRoster]);

  const handleShuffleEntries = useCallback(() => {
    if (seeding.phase === 'ranking' && hasSeedingRoster) {
      const filled = [...rankedCompetitors];
      const names = filled.map((c) => c.name);
      for (let i = names.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [names[i], names[j]] = [names[j], names[i]];
      }
      const nextRoster: Record<string, RankedCompetitor> = {};
      filled.forEach((slot, idx) => {
        nextRoster[String(slot.rank)] = {
          rank: slot.rank,
          name: names[idx],
          pot: slot.pot,
        };
      });
      persistRankedRoster(nextRoster);
      return;
    }

    const next = [...tournament.roulettePool];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    commitPoolUpdate(next);
  }, [
    seeding.phase,
    hasSeedingRoster,
    rankedCompetitors,
    tournament.roulettePool,
    persistRankedRoster,
    commitPoolUpdate,
  ]);

  const handleClearEntries = useCallback(() => {
    if (seeding.phase === 'ranking' && hasSeedingRoster) {
      persistRankedRoster({});
    }
    if (tournament.roulettePool.length > 0) {
      commitPoolUpdate([]);
    }
  }, [
    seeding.phase,
    hasSeedingRoster,
    tournament.roulettePool.length,
    persistRankedRoster,
    commitPoolUpdate,
  ]);

  const handleSelectUpperPot = useCallback(
    (pot: PotNumber) => {
      if (seeding.phase === 'committed') {
        if (pot === seeding.currentPot) {
          // Clicking active seeded pot when already highlighted triggers draw below via onCanvasSpinRequest
          return;
        }
        showNotice(
          `${TRANSLATIONS[locale].potLabel} ${seeding.currentPot} — ${TRANSLATIONS[locale].activePotNowLabel}`
        );
        return;
      }
      setActiveUpperPot(pot);
    },
    [seeding.phase, seeding.currentPot, locale, showNotice]
  );

  const handleSpin = useCallback(
    async (requestedPot?: PotNumber) => {
      const t = TRANSLATIONS[locale];
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        showNotice(t.ownerControlPrompt);
        return;
      }
      if (activeWinner) {
        showNotice(t.spinBusyNotice);
        return;
      }
      if (flightState) return;

      if (spinPhase === 'anticipation' || spinPhase === 'spinning') return;

      const buildPotEntries = (
        roster: Record<string, RankedCompetitor>,
        pot: PotNumber,
        drawnSet: Set<number>
      ): RouletteEntry[] => {
        const start = (pot - 1) * 8 + 1;
        const list: RouletteEntry[] = [];
        for (let off = 0; off < 8; off++) {
          const r = start + off;
          const item = roster[String(r)];
          if (item && item.name && !drawnSet.has(r)) {
            list.push({
              id: `seed-rank-${r}`,
              label: item.name,
              rank: r,
              pot,
            });
          }
        }
        return list;
      };

      if (seeding.phase === 'committed') {
        const slot = upperEightPots[seeding.currentPot - 1];
        if (!slot || slot.entries.length === 0) {
          showNotice(t.needMoreEntries);
          return;
        }
        setActiveUpperPot(seeding.currentPot);
        const started = canvasRef.current?.spin(seeding.currentPot, slot.entries);
        if (!started) {
          showNotice(t.needMoreEntries);
        }
        return;
      }

      if (seeding.phase === 'completed') {
        showNotice(t.phaseCompleted);
        document
          .getElementById('seeding-studio')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      if (seeding.phase === 'certified') {
        showNotice(t.phaseCertified);
        document
          .getElementById('tournament-arena')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      if (seeding.phase === 'ranking') {
        const flushed = flushStudioEditsRef.current
          ? await flushStudioEditsRef.current()
          : null;
        const latestRoster = flushed ?? seedingRef.current.rosterByRank;

        const dupCheck = findDuplicateNames(
          latestRoster,
          participantsRef.current.map((p) => p.name)
        );
        if (dupCheck.duplicates.length > 0) {
          showNotice(`${t.duplicateNameBlocked} (${dupCheck.duplicates.slice(0, 3).join(', ')})`);
          return;
        }

        const rosterValidation = validateRosterForDraw(latestRoster);
        if (rosterValidation.valid && participantsRef.current.length === 0) {
          try {
            const res = await apiCommitSeedingDraw(authToken, latestRoster);
            applyBundle(res);
            setSeedingSecret(res.seedingSecret);
            setActiveUpperPot(1);
            const pot1Entries = buildPotEntries(res.seeding.rosterByRank, 1, new Set());
            const started = canvasRef.current?.spin(1, pot1Entries);
            if (!started) {
              showNotice(t.needMoreEntries);
            }
          } catch (err) {
            handleAuthError(err);
          }
          return;
        }

        if (rosterValidation.filledCount > 0) {
          const drawnSet = new Set(seedingRef.current.drawnRanks);
          const wantedPot: PotNumber = requestedPot ?? resolvedActiveUpperPot;
          let targetPot: PotNumber = wantedPot;
          let targetEntries = buildPotEntries(latestRoster, targetPot, drawnSet);

          if (targetEntries.length === 0) {
            const firstNonEmpty = POT_NUMBERS.find(
              (p) => buildPotEntries(latestRoster, p, drawnSet).length > 0
            );
            if (!firstNonEmpty) {
              showNotice(t.needMoreEntries);
              if (dockCollapsed) setDockCollapsed(false);
              return;
            }
            targetPot = firstNonEmpty;
            targetEntries = buildPotEntries(latestRoster, targetPot, drawnSet);
            showNotice(
              `${t.potEmptySwitchedLabel} ${formatWesternNumber(targetPot)}`
            );
          }

          if (targetPot !== activeUpperPot) {
            setActiveUpperPot(targetPot);
          }

          setSeeding((prev) => ({ ...prev, exists: true, rosterByRank: latestRoster }));
          const started = canvasRef.current?.spin(targetPot, targetEntries);
          if (!started) {
            showNotice(t.needMoreEntries);
          }
          return;
        }
      }

      if (entries.length === 0) {
        showNotice(t.needMoreEntries);
        if (dockCollapsed) setDockCollapsed(false);
        return;
      }

      let targetPot: PotNumber = requestedPot ?? resolvedActiveUpperPot;
      let targetEntries = upperEightPots[targetPot - 1]?.entries ?? [];
      if (targetEntries.length === 0) {
        const firstNonEmpty = upperEightPots.find((p) => p.entries.length > 0);
        if (!firstNonEmpty) {
          showNotice(t.needMoreEntries);
          return;
        }
        targetPot = firstNonEmpty.pot;
        targetEntries = firstNonEmpty.entries;
        showNotice(
          `${t.potEmptySwitchedLabel} ${formatWesternNumber(targetPot)}`
        );
      }
      if (targetPot !== activeUpperPot) {
        setActiveUpperPot(targetPot);
      }

      const started = canvasRef.current?.spin(targetPot, targetEntries);
      if (!started) {
        showNotice(t.needMoreEntries);
      }
    },
    [
      isOwner,
      activeWinner,
      flightState,
      seedingSecret.allocationPlan,
      spinPhase,
      seeding.phase,
      seeding.currentPot,
      authToken,
      applyBundle,
      handleAuthError,
      upperEightPots,
      entries.length,
      resolvedActiveUpperPot,
      activeUpperPot,
      locale,
      dockCollapsed,
      showNotice,
    ]
  );

  const handleSpinComplete = useCallback(
    (winner: RouletteEntry) => {
      const remainingTopCount = useSeedingBowlsTop
        ? Math.max(0, rankedCompetitors.length - seeding.drawnRanks.length)
        : entries.length;
      setActiveWinner({
        entry: winner,
        round: filledSeatsCount + 1,
        isFinalSurvivor: remainingTopCount <= 1,
      });
    },
    [
      seeding.phase,
      seeding.drawnRanks.length,
      useSeedingBowlsTop,
      rankedCompetitors.length,
      filledSeatsCount,
      entries.length,
    ]
  );

  const triggerSeatLandingEffect = useCallback((seatKey: string) => {
    soundEngine.playPlacementChime();
    setRecentlyLandedSeatKey(seatKey);
    if (landedTimerRef.current !== null) {
      window.clearTimeout(landedTimerRef.current);
    }
    landedTimerRef.current = window.setTimeout(() => {
      setRecentlyLandedSeatKey(null);
      landedTimerRef.current = null;
    }, 3400);
  }, []);

  const handleFlightComplete = useCallback(() => {
    setFlightState(null);
    const pending = pendingLandingRef.current;
    pendingLandingRef.current = null;
    if (pending) {
      triggerSeatLandingEffect(pending.seatKey);
    }
  }, [triggerSeatLandingEffect]);

  const handleConfirmPlaceWinner = useCallback(() => {
    if (!activeWinner || !isOwner) return;

    const { entry } = activeWinner;
    const entryPot: PotNumber | undefined =
      entry.pot ?? (typeof entry.rank === 'number' ? potForRank(entry.rank) : undefined);

    const snapshot = tournamentRef.current;
    const updatedPool = [...snapshot.roulettePool];
    const removeIdx = entries.findIndex((item) => item.id === entry.id);
    if (removeIdx !== -1 && seedingRef.current.phase !== 'ranking') {
      updatedPool.splice(removeIdx, 1);
    }

    setActiveWinner(null);
    canvasRef.current?.resetToIdle();

    inFlightPlaceCountRef.current += 1;
    placeChainRef.current = placeChainRef.current.then(async () => {
      try {
        const response = await apiPlaceParticipant(authToken, {
          name: entry.label,
          updatedPoolLabels: updatedPool,
          ...(typeof entry.rank === 'number' ? { rank: entry.rank } : {}),
          ...(entryPot !== undefined ? { pot: entryPot } : {}),
        });

        applyBundle(response);

        const placement = response.placement;
        if (!placement) return;

        // Auto-advance the 3D circular carousel when the current pot empties in quick/partial draw mode
        if (response.seeding.phase !== 'committed') {
          const nextRoster = response.seeding.rosterByRank;
          const hasAnyInRoster = Object.keys(nextRoster).length > 0;
          if (hasAnyInRoster) {
            const countInPot = (pot: PotNumber): number => {
              const start = (pot - 1) * 8 + 1;
              let count = 0;
              for (let off = 0; off < 8; off++) {
                if (nextRoster[String(start + off)]?.name) count++;
              }
              return count;
            };
            if (countInPot(activeUpperPot) === 0) {
              for (let step = 1; step <= 8; step++) {
                const candidate = (((activeUpperPot - 1 + step) % 8) + 1) as PotNumber;
                if (countInPot(candidate) > 0) {
                  setActiveUpperPot(candidate);
                  break;
                }
              }
            }
          } else if (response.tournament.roulettePool.length > 0) {
            const currentStart = (activeUpperPot - 1) * 8;
            if (response.tournament.roulettePool.length <= currentStart) {
              for (let step = 1; step <= 8; step++) {
                const candidate = (((activeUpperPot - 1 + step) % 8) + 1) as PotNumber;
                if (response.tournament.roulettePool.length > (candidate - 1) * 8) {
                  setActiveUpperPot(candidate);
                  break;
                }
              }
            }
          }
        }

        const seatKey = makeSeatDomKey(placement.matchIndex, placement.seatSide);
        const assignedGroupLetter = placement.groupLetter ?? GROUP_LETTERS[placement.groupIndex] ?? 'A';
        showNotice(
          locale === 'ar'
            ? `${entry.label} → المجموعة ${assignedGroupLetter}`
            : locale === 'fr'
              ? `${entry.label} → Groupe ${assignedGroupLetter}`
              : `${entry.label} → Group ${assignedGroupLetter}`
        );

        // Smooth-scroll bracket arena to center and zoom straight onto the exact server-assigned seat
        let scrollDeltaY = 0;
        const arenaEl = document.getElementById('tournament-arena');
        if (arenaEl) {
          const aRect = arenaEl.getBoundingClientRect();
          const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          const desiredScrollY = Math.max(
            0,
            Math.min(
              maxScroll,
              window.scrollY + aRect.top - Math.max(12, (window.innerHeight - aRect.height) * 0.5)
            )
          );
          scrollDeltaY = desiredScrollY - window.scrollY;
          if (Math.abs(scrollDeltaY) > 6) {
            window.scrollTo({ top: desiredScrollY, behavior: 'smooth' });
          }
        }

        const targetRect = bracketRef.current?.focusSeatAndZoom(
          placement.matchIndex,
          placement.seatSide,
          {
            holdMs: 3900,
            zoomRatio: 2.15,
            scrollDeltaY,
            name: placement.name,
            ...(typeof placement.rank === 'number' ? { rank: placement.rank } : {}),
            groupLetter: assignedGroupLetter,
          }
        );

        if (targetRect) {
          pendingLandingRef.current = { seatKey };
          setFlightState({
            name: placement.name,
            matchIndex: placement.matchIndex,
            seatSide: placement.seatSide,
            drawOrder: placement.drawOrder,
            seatKey,
            ...(typeof placement.rank === 'number' ? { rank: placement.rank } : {}),
            groupLetter: assignedGroupLetter,
            startX: window.innerWidth * 0.5,
            startY: Math.max(92, window.innerHeight * 0.16),
            targetX: targetRect.left,
            targetY: targetRect.top,
            targetWidth: targetRect.width,
            targetHeight: targetRect.height,
          });
        } else {
          setFlightState(null);
          pendingLandingRef.current = null;
          triggerSeatLandingEffect(seatKey);
          const seatEl = seatElementsRef.current.get(seatKey);
          if (seatEl) {
            window.requestAnimationFrame(() => {
              seatEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            });
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (message) showNotice(message);
        handleAuthError(err);
      } finally {
        inFlightPlaceCountRef.current = Math.max(0, inFlightPlaceCountRef.current - 1);
      }
    });
  }, [
    activeWinner,
    isOwner,
    authToken,
    entries,
    activeUpperPot,
    locale,
    showNotice,
    applyBundle,
    handleAuthError,
    triggerSeatLandingEffect,
  ]);

  const handleKeepWinner = useCallback(() => {
    setActiveWinner(null);
    canvasRef.current?.resetToIdle();
  }, []);

  const handleAdvanceWinner = useCallback(
    (matchKey: string, side: SeatSide) => {
      if (!isOwner) return;
      soundEngine.unlock();
      if (matchKey === 'FINAL_0') {
        const currentMatch = tournament.matches[matchKey];
        if (currentMatch && currentMatch.winner !== side) {
          soundEngine.playWinnerFanfare();
        } else {
          soundEngine.playAdvanceClick();
        }
      } else {
        soundEngine.playAdvanceClick();
      }
      void apiAdvanceWinner(authToken, matchKey, side)
        .then(applyBundle)
        .catch(handleAuthError);
    },
    [isOwner, authToken, tournament.matches, applyBundle, handleAuthError]
  );

  const handleResetTournament = useCallback(() => {
    if (!isOwner) return;
    soundEngine.playConfirmRemove();
    try {
      window.localStorage.removeItem(BRACKET_CACHE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
    void apiResetTournament(authToken).then(applyBundle).catch(handleAuthError);
  }, [isOwner, authToken, applyBundle, handleAuthError]);

  const handleRegisterStudioFlush = useCallback(
    (flushFn: () => Promise<Record<string, RankedCompetitor> | null>) => {
      flushStudioEditsRef.current = flushFn;
    },
    []
  );

  // Smart Seeding & Balanced 64-Draw Studio Callbacks
  const handleSaveSeedingRoster = useCallback(
    async (rosterByRank: Record<string, RankedCompetitor>) => {
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        throw new Error(TRANSLATIONS[locale].ownerControlPrompt);
      }
      inFlightRosterSaveCountRef.current += 1;
      try {
        const bundle = await apiSaveSeedingRoster(authToken, rosterByRank);
        applyBundle(bundle);
      } catch (err) {
        handleAuthError(err);
        throw err;
      } finally {
        inFlightRosterSaveCountRef.current = Math.max(
          0,
          inFlightRosterSaveCountRef.current - 1
        );
      }
    },
    [isOwner, authToken, locale, applyBundle, handleAuthError]
  );

  const handleCommitSeeding = useCallback(
    async (rosterByRank: Record<string, RankedCompetitor>) => {
      if (!isOwner) {
        setOwnerAuthModalOpen(true);
        return;
      }
      const res = await apiCommitSeedingDraw(authToken, rosterByRank);
      applyBundle(res);
      setSeedingSecret(res.seedingSecret);
    },
    [isOwner, authToken, applyBundle]
  );

  const handleRecordSeedingSpin = useCallback(
    async (rank: number) => {
      if (!isOwner) return;
      const res = await apiRecordSeedingSpin(authToken, rank);
      applyBundle(res);
    },
    [isOwner, authToken, applyBundle]
  );

  const handleRedrawSeedingWithReason = useCallback(
    async (reason: string) => {
      if (!isOwner) return;
      const res = await apiRedrawSeedingWithReason(authToken, reason);
      applyBundle(res);
      setSeedingSecret(res.seedingSecret);
    },
    [isOwner, authToken, applyBundle]
  );

  const handleCertifyAndPublishSeeding = useCallback(async () => {
    if (!isOwner) return;
    const bundle = await apiCertifySeeding(authToken);
    applyBundle(bundle);
    soundEngine.playWinnerFanfare();
    showNotice(TRANSLATIONS[locale].phaseCertified);
  }, [isOwner, authToken, applyBundle, locale, showNotice]);

  const handleUnlockCertifiedSeeding = useCallback(
    async (reason: string) => {
      if (!isOwner) return;
      const bundle = await apiUnlockSeeding(authToken, reason);
      applyBundle(bundle);
    },
    [isOwner, authToken, applyBundle]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (activeWinner || participantsModalOpen || ownerAuthModalOpen || flightState) return;

      if (e.code === 'Space' && isOwner) {
        e.preventDefault();
        void handleSpin();
      } else if ((e.key === 'h' || e.key === 'H') && isOwner) {
        e.preventDefault();
        setDockCollapsed((c) => !c);
      } else if (
        (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
        spinPhase === 'idle' &&
        seeding.phase !== 'committed'
      ) {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        setActiveUpperPot((prev) => (((prev - 1 + dir + 8) % 8) + 1) as PotNumber);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleSpin,
    activeWinner,
    participantsModalOpen,
    ownerAuthModalOpen,
    flightState,
    isOwner,
    spinPhase,
    seeding.phase,
  ]);

  return (
    <main className="relative w-full min-h-screen bg-[#04060D]">
      {/* Global Floating Feedback Toast (always visible from every scroll position & dock state) */}
      {feedbackNotice && (
        <div
          dir={TRANSLATIONS[locale].dir}
          role="status"
          aria-live="polite"
          className="fixed top-[74px] left-1/2 -translate-x-1/2 z-[70] max-w-[min(560px,92vw)] px-5 py-2.5 rounded-2xl bg-[#0B0904]/96 border-2 border-[#FFE184]/80 text-xs sm:text-sm font-bold text-[#FFF3BA] shadow-[0_14px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(245,196,81,0.35)] text-center pointer-events-none modal-reveal"
        >
          {feedbackNotice}
        </div>
      )}

      <CornerControls
        locale={locale}
        onLocaleChange={setLocale}
        muted={muted}
        onToggleMute={handleToggleMute}
        musicEnabled={musicState.enabled}
        musicPlaying={musicState.playing}
        musicDrawerOpen={musicDrawerOpen}
        onToggleMusic={handleToggleMusic}
        onToggleMusicDrawer={handleToggleMusicDrawer}
        remainingCount={
          useSeedingBowlsTop
            ? Math.max(0, rankedCompetitors.length - seeding.drawnRanks.length)
            : entries.length
        }
        participantsCount={participants.length}
        viewingBracket={viewingBracket}
        isOwner={isOwner}
        isSignedIn={isOwner}
        onOpenParticipants={() => setParticipantsModalOpen(true)}
        onToggleSectionScroll={handleToggleSectionScroll}
        onOpenOwnerAuth={() => setOwnerAuthModalOpen(true)}
        onSignOut={handleSignOut}
        onToggleEntriesDrawer={() => {
          setDockCollapsed(false);
          setTrayOpen((v) => !v);
        }}
      />

      {/* UPPER SECTION: Lion Eyes Obsidian Draw Arena with 8 Cut-Crystal Bowls (120fps 2D Canvas) */}
      <section
        id="roulette-stage"
        className="relative w-full h-[clamp(620px,92vh,840px)] pt-16 overflow-hidden bg-[#04060D] border-b border-[#E2B24E]/35"
      >
        <RouletteCanvas
          ref={canvasRef}
          entries={entries}
          pots={upperEightPots}
          activePot={resolvedActiveUpperPot}
          onSelectPot={handleSelectUpperPot}
          onPhaseChange={setSpinPhase}
          onSpinComplete={handleSpinComplete}
          onCanvasSpinRequest={(pot) => void handleSpin(pot)}
        />

        <BottomDock
          locale={locale}
          entries={entries}
          rankedCompetitors={rankedCompetitors}
          seeding={seeding}
          drawnPotCounts={drawnPotCounts}
          participants={participants}
          tournament={tournament}
          spinPhase={spinPhase}
          collapsed={dockCollapsed}
          trayOpen={trayOpen}
          onTrayOpenChange={setTrayOpen}
          isOwner={isOwner}
          onOpenOwnerAuth={() => setOwnerAuthModalOpen(true)}
          onOpenParticipants={() => setParticipantsModalOpen(true)}
          onScrollToBracket={() =>
            document
              .getElementById('tournament-arena')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          onAddEntry={handleAddEntry}
          onReplaceEntriesFromText={handleReplaceEntriesFromText}
          onRemoveEntry={handleRemoveEntry}
          onRemoveRankedEntry={handleRemoveRankedEntry}
          onFillSample64={handleFillSample64}
          onShuffleEntries={handleShuffleEntries}
          onClearEntries={handleClearEntries}
          onSpin={() => void handleSpin()}
          feedbackNotice={feedbackNotice}
        />
      </section>

      {/* SECOND SECTION: 120fps 64-Participant Championship Tournament Bracket Arena */}
      <TournamentBracket64
        ref={bracketRef}
        tournament={tournament}
        locale={locale}
        isOwner={isOwner}
        recentlyLandedSeatKey={recentlyLandedSeatKey}
        incomingSeatKey={flightState?.seatKey ?? null}
        rankByName={rankByName}
        rankBySeatKey={rankBySeatKey}
        onAdvanceWinner={handleAdvanceWinner}
        onResetTournament={handleResetTournament}
        registerSeatElement={registerSeatElement}
      />

      {/* THIRD SECTION: Smart Seeding, 8 Pots & Individual Group Roulette Studio */}
      <SeedingDrawStudio
        locale={locale}
        isOwner={isOwner}
        seeding={seeding}
        seedingSecret={seedingSecret}
        drawLogs={drawLogs}
        auditLogs={auditLogs}
        upperPoolLabels={tournament.roulettePool}
        drawnNames={participants.map((p) => p.name)}
        drawnPotCounts={drawnPotCounts}
        onJumpToUpperPot={(pot) => {
          setActiveUpperPot(pot);
          document
            .getElementById('roulette-stage')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        onSaveRoster={handleSaveSeedingRoster}
        onCommitSeed={handleCommitSeeding}
        onRecordSpin={handleRecordSeedingSpin}
        onRedrawWithReason={handleRedrawSeedingWithReason}
        onCertifyAndPublish={handleCertifyAndPublishSeeding}
        onUnlockCertified={handleUnlockCertifiedSeeding}
        onOpenOwnerAuth={() => setOwnerAuthModalOpen(true)}
        onScrollToBracket={() =>
          document
            .getElementById('tournament-arena')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
        onRegisterFlush={handleRegisterStudioFlush}
      />

      <WinnerModal
        winner={activeWinner}
        locale={locale}
        hasBracketSpace={filledSeatsCount < MAX_COMPETITORS}
        pendingOpponentName={pendingOpponentName}
        onConfirmPlace={handleConfirmPlaceWinner}
        onKeepName={handleKeepWinner}
      />

      <FlyingPlaqueOverlay
        flight={flightState}
        locale={locale}
        onComplete={handleFlightComplete}
      />

      <ParticipantsModal
        open={participantsModalOpen}
        onClose={() => setParticipantsModalOpen(false)}
        locale={locale}
        participants={participants}
        tournament={tournament}
        isOwner={isOwner}
        rankByName={rankByName}
      />

      <OwnerAuthModal
        open={ownerAuthModalOpen}
        onClose={() => setOwnerAuthModalOpen(false)}
        locale={locale}
        configured={authConfigured}
        onConfiguredChange={setAuthConfigured}
        onAuthenticated={handleAuthenticated}
      />

      <SpotifyBackgroundPlayer
        open={musicDrawerOpen}
        onClose={() => setMusicDrawerOpen(false)}
        locale={locale}
        muted={muted}
        musicPlaying={musicState.playing}
        onTogglePlayPause={handleToggleMusic}
      />
    </main>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RoyalRouletteArena />
    </ErrorBoundary>
  );
}
