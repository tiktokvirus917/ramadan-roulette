import {
  AuditLogEntry,
  DrawHistoryEntry,
  GroupLetter,
  ParticipantRecord,
  RankedCompetitor,
  SeatSide,
  SeedingSecretState,
  SeedingState,
  TournamentState,
} from '../types';
import { createEmptyTournamentState } from '../tournament/bracketEngine';
import { createEmptySeedingState } from '../tournament/seedingEngine';

export interface AuthStatusResponse {
  configured: boolean;
  authenticated: boolean;
  username: string | null;
}

export interface TournamentBundle {
  tournament: TournamentState;
  participants: ParticipantRecord[];
  seeding: SeedingState;
  drawLogs: DrawHistoryEntry[];
  auditLogs: AuditLogEntry[];
}

function createEmptyBundle(): TournamentBundle {
  return {
    tournament: createEmptyTournamentState(),
    participants: [],
    seeding: createEmptySeedingState('main'),
    drawLogs: [],
    auditLogs: [],
  };
}

function normalizeBundle(raw: Partial<TournamentBundle> | null | undefined): TournamentBundle {
  const base = createEmptyBundle();
  if (!raw || typeof raw !== 'object') return base;
  return {
    tournament: raw.tournament ?? base.tournament,
    participants: Array.isArray(raw.participants) ? raw.participants : base.participants,
    seeding: raw.seeding ?? base.seeding,
    drawLogs: Array.isArray(raw.drawLogs) ? raw.drawLogs : base.drawLogs,
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : base.auditLogs,
  };
}

function authHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchAuthStatus(token: string | null): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: token
      ? { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' }
      : { 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!res.ok) {
    return { configured: true, authenticated: false, username: null };
  }
  return (await res.json()) as AuthStatusResponse;
}

export async function setupOwnerCredentials(
  username: string,
  password: string
): Promise<{ token: string; username: string }> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(null),
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    username?: string;
    error?: string;
    code?: string;
  };
  if (res.status === 403 || data.code === 'ALREADY_CONFIGURED') {
    return loginOwnerCredentials(username, password);
  }
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Setup failed');
  }
  return { token: data.token, username: data.username || username };
}

export async function loginOwnerCredentials(
  username: string,
  password: string
): Promise<{ token: string; username: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(null),
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    username?: string;
    error?: string;
    code?: string;
  };
  if (res.status === 409 || data.code === 'NOT_CONFIGURED') {
    return setupOwnerCredentials(username, password);
  }
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Invalid credentials');
  }
  return { token: data.token, username: data.username || username };
}

export async function authenticateOwner(
  username: string,
  password: string,
  currentlyConfigured: boolean
): Promise<{ token: string; username: string }> {
  return currentlyConfigured
    ? loginOwnerCredentials(username, password)
    : setupOwnerCredentials(username, password);
}

export async function logoutOwnerSession(token: string | null): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
  }).catch(() => {});
}

export async function fetchTournamentBundle(): Promise<TournamentBundle> {
  const res = await fetch('/api/tournament', { cache: 'no-store' });
  if (!res.ok) {
    return createEmptyBundle();
  }
  const parsed = (await res.json().catch(() => null)) as Partial<TournamentBundle> | null;
  return normalizeBundle(parsed);
}

/**
 * Real-time public subscription to tournament bracket, smart seeding state, and participants roster via SSE.
 */
export function subscribeTournamentLive(
  onUpdate: (bundle: TournamentBundle) => void
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    source = new EventSource('/api/tournament/stream');
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as Partial<TournamentBundle>;
        if (parsed && parsed.tournament && Array.isArray(parsed.participants)) {
          onUpdate(normalizeBundle(parsed));
        }
      } catch {
        // Ignore malformed heartbeat frames
      }
    };
    source.onerror = () => {
      source?.close();
      source = null;
      if (!closed) {
        reconnectTimer = window.setTimeout(connect, 2500);
      }
    };
  };

  void fetchTournamentBundle().then((initial) => {
    if (!closed) onUpdate(initial);
  });
  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    source?.close();
  };
}

export async function apiSyncRoulettePool(
  token: string | null,
  pool: string[]
): Promise<TournamentBundle> {
  const res = await fetch('/api/tournament/pool', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ pool }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to update wheel entries');
  }
  return normalizeBundle((await res.json()) as Partial<TournamentBundle>);
}

export interface ServerPlacementResult {
  participantId: string;
  name: string;
  matchIndex: number;
  seatSide: SeatSide;
  groupIndex: number;
  groupLetter: GroupLetter;
  nextPendingMatchIndex: number;
  drawOrder: number;
  rank?: number;
  pot?: number;
}

export interface PlaceParticipantResponse extends TournamentBundle {
  placement: ServerPlacementResult;
}

export async function apiPlaceParticipant(
  token: string | null,
  payload: {
    name: string;
    updatedPoolLabels?: string[];
    rank?: number;
    pot?: number;
  }
): Promise<PlaceParticipantResponse> {
  const res = await fetch('/api/tournament/place', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to place participant');
  }
  const raw = (await res.json()) as Partial<PlaceParticipantResponse>;
  return {
    ...normalizeBundle(raw),
    placement: raw.placement as ServerPlacementResult,
  };
}

export async function apiAdvanceWinner(
  token: string | null,
  matchKey: string,
  side: SeatSide
): Promise<TournamentBundle> {
  const res = await fetch('/api/tournament/advance', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ matchKey, side }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to advance winner');
  }
  return normalizeBundle((await res.json()) as Partial<TournamentBundle>);
}

export async function apiResetTournament(token: string | null): Promise<TournamentBundle> {
  const res = await fetch('/api/tournament/reset', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to reset tournament');
  }
  return normalizeBundle((await res.json()) as Partial<TournamentBundle>);
}

// ---------------------------------------------------------------------------
// Smart Seeding, 8 Pots & SHA-256 Draw API Clients
// ---------------------------------------------------------------------------

export async function apiFetchSeedingSecret(
  token: string | null
): Promise<SeedingSecretState> {
  const res = await fetch('/api/seeding/secret', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: authHeaders(token),
  });
  if (!res.ok) {
    return {
      exists: false,
      tournamentId: 'main',
      seedHex: '',
      commitmentHash: '',
      allocationPlan: {},
      ownerUid: '',
    };
  }
  return (await res.json()) as SeedingSecretState;
}

export async function apiSaveSeedingRoster(
  token: string | null,
  rosterByRank: Record<string, RankedCompetitor>
): Promise<TournamentBundle> {
  const res = await fetch('/api/seeding/roster', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ rosterByRank }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to save ranked roster');
  }
  return normalizeBundle((await res.json()) as Partial<TournamentBundle>);
}

export async function apiCommitSeedingDraw(
  token: string | null,
  rosterByRank: Record<string, RankedCompetitor>
): Promise<TournamentBundle & { seedingSecret: SeedingSecretState }> {
  const res = await fetch('/api/seeding/commit', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ rosterByRank }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to commit seeding draw');
  }
  const raw = (await res.json()) as Partial<TournamentBundle> & {
    seedingSecret: SeedingSecretState;
  };
  return {
    ...normalizeBundle(raw),
    seedingSecret: raw.seedingSecret,
  };
}

export async function apiRecordSeedingSpin(
  token: string | null,
  rank: number
): Promise<
  TournamentBundle & {
    assignedGroup: GroupLetter;
    isComplete: boolean;
    sequence: number;
  }
> {
  const res = await fetch('/api/seeding/spin', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ rank }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to record roulette draw');
  }
  const raw = (await res.json()) as Partial<TournamentBundle> & {
    assignedGroup: GroupLetter;
    isComplete: boolean;
    sequence: number;
  };
  return {
    ...normalizeBundle(raw),
    assignedGroup: raw.assignedGroup,
    isComplete: raw.isComplete,
    sequence: raw.sequence,
  };
}

export async function apiRedrawSeedingWithReason(
  token: string | null,
  reason: string
): Promise<TournamentBundle & { seedingSecret: SeedingSecretState }> {
  const res = await fetch('/api/seeding/redraw', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to reset seeding draw');
  }
  const raw = (await res.json()) as Partial<TournamentBundle> & {
    seedingSecret: SeedingSecretState;
  };
  return {
    ...normalizeBundle(raw),
    seedingSecret: raw.seedingSecret,
  };
}

export async function apiCertifySeeding(token: string | null): Promise<TournamentBundle> {
  const res = await fetch('/api/seeding/certify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to certify seeding draw');
  }
  return normalizeBundle((await res.json()) as Partial<TournamentBundle>);
}

export async function apiUnlockSeeding(
  token: string | null,
  reason: string
): Promise<TournamentBundle> {
  const res = await fetch('/api/seeding/unlock', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(token),
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to unlock certified draw');
  }
  return normalizeBundle((await res.json()) as Partial<TournamentBundle>);
}
