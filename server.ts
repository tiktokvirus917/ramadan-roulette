import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  applyMatchWinner,
  countFilledSeats,
  createEmptyMatches,
  makeMatchKey,
  normalizeMatches,
  pickProtectedDrawTarget,
  sanitizeCompetitorName,
  sanitizeRoulettePool,
  validateBracketInvariants,
} from './src/tournament/bracketEngine.ts';
import {
  computeBalancedAllocation,
  computeSeedingCommitmentHash,
  createEmptyGroupsMap,
  createEmptySeedingState,
  findDuplicateNames,
  GROUP_LETTERS,
  mapCertifiedGroupsToBracket,
  normalizeNameKey,
  potForRank,
  resolveActivePot,
  validateRosterForDraw,
} from './src/tournament/seedingEngine.ts';
import type {
  AuditActionType,
  AuditLogEntry,
  DrawHistoryEntry,
  GroupAssignmentSlot,
  GroupLetter,
  ParticipantRecord,
  PotNumber,
  RankedCompetitor,
  SeatSide,
  SeedingPhase,
  SeedingSecretState,
  SeedingState,
  TournamentState,
  TournamentStatus,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'tournament-store.json');
const SECRET_PATH = path.join(DATA_DIR, '.session-secret');
const SESSION_COOKIE_NAME = 'rl_owner_session';

function loadOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  try {
    if (fs.existsSync(SECRET_PATH)) {
      const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface StoredOwnerAuth {
  username: string;
  passwordSalt: string;
  passwordHash: string;
  claimedAtMs: number;
}

interface PersistedStore {
  ownerAuth: StoredOwnerAuth | null;
  tournament: TournamentState;
  participants: ParticipantRecord[];
  seeding: SeedingState;
  seedingSecret: SeedingSecretState;
  drawLogs: DrawHistoryEntry[];
  auditLogs: AuditLogEntry[];
}

function createEmptySecretState(): SeedingSecretState {
  return {
    exists: false,
    tournamentId: 'main',
    seedHex: '',
    commitmentHash: '',
    allocationPlan: {},
    ownerUid: 'owner',
  };
}

function normalizeSeedingGroups(
  raw: unknown
): Record<GroupLetter, GroupAssignmentSlot[]> {
  const base = createEmptyGroupsMap();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  for (const letter of GROUP_LETTERS) {
    const arr = obj[letter];
    if (Array.isArray(arr)) {
      base[letter] = arr
        .filter((item): item is GroupAssignmentSlot => {
          return (
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as GroupAssignmentSlot).rank === 'number' &&
            typeof (item as GroupAssignmentSlot).name === 'string'
          );
        })
        .slice(0, 8)
        .map((item) => ({
          rank: item.rank,
          name: sanitizeCompetitorName(item.name),
          pot: potForRank(item.rank),
          drawOrder: typeof item.drawOrder === 'number' ? item.drawOrder : item.rank,
          drawnAtMs: typeof item.drawnAtMs === 'number' ? item.drawnAtMs : 0,
        }));
    }
  }
  return base;
}

function normalizeRosterByRank(
  raw: unknown
): Record<string, RankedCompetitor> {
  const map: Record<string, RankedCompetitor> = {};
  if (!raw || typeof raw !== 'object') return map;
  const obj = raw as Record<string, unknown>;
  for (let r = 1; r <= 64; r++) {
    const key = String(r);
    const item = obj[key];
    if (item && typeof item === 'object') {
      const candidate = item as Partial<RankedCompetitor>;
      const clean =
        typeof candidate.name === 'string' ? sanitizeCompetitorName(candidate.name) : '';
      if (clean) {
        map[key] = {
          rank: r,
          name: clean,
          pot: potForRank(r),
        };
      }
    }
  }
  return map;
}

function createInitialStore(): PersistedStore {
  return {
    ownerAuth: null,
    tournament: {
      exists: true,
      status: 'draft',
      pendingMatchIndex: -1,
      matches: createEmptyMatches(),
      champion: '',
      roulettePool: [],
      drawCount: 0,
      ownerUid: 'owner',
    },
    participants: [],
    seeding: createEmptySeedingState('main'),
    seedingSecret: createEmptySecretState(),
    drawLogs: [],
    auditLogs: [],
  };
}

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      const base = createInitialStore();

      if (parsed.ownerAuth && typeof parsed.ownerAuth.username === 'string') {
        base.ownerAuth = parsed.ownerAuth;
      }

      if (parsed.tournament && typeof parsed.tournament === 'object') {
        const matches = normalizeMatches(parsed.tournament.matches);
        const pool = Array.isArray(parsed.tournament.roulettePool)
          ? sanitizeRoulettePool(
              parsed.tournament.roulettePool.filter((v): v is string => typeof v === 'string')
            )
          : [];
        const status: TournamentStatus =
          parsed.tournament.status === 'draft' ||
          parsed.tournament.status === 'drawing' ||
          parsed.tournament.status === 'active' ||
          parsed.tournament.status === 'completed'
            ? parsed.tournament.status
            : 'draft';

        base.tournament = {
          exists: true,
          status,
          pendingMatchIndex:
            typeof parsed.tournament.pendingMatchIndex === 'number' &&
            parsed.tournament.pendingMatchIndex >= -1 &&
            parsed.tournament.pendingMatchIndex <= 31
              ? parsed.tournament.pendingMatchIndex
              : -1,
          matches,
          champion:
            typeof parsed.tournament.champion === 'string'
              ? parsed.tournament.champion.slice(0, 80)
              : '',
          roulettePool: pool,
          drawCount:
            typeof parsed.tournament.drawCount === 'number'
              ? Math.max(0, Math.min(64, parsed.tournament.drawCount))
              : countFilledSeats(matches),
          ownerUid: 'owner',
        };
      }

      if (Array.isArray(parsed.participants)) {
        base.participants = parsed.participants
          .filter((p): p is ParticipantRecord => Boolean(p && typeof p.name === 'string'))
          .slice(0, 64)
          .sort((a, b) => a.drawOrder - b.drawOrder);
      }

      if (parsed.seeding && typeof parsed.seeding === 'object') {
        const s = parsed.seeding;
        const phase: SeedingPhase =
          s.phase === 'ranking' ||
          s.phase === 'committed' ||
          s.phase === 'completed' ||
          s.phase === 'certified'
            ? s.phase
            : 'ranking';
        const drawnRanks = Array.isArray(s.drawnRanks)
          ? s.drawnRanks.filter((v): v is number => typeof v === 'number' && v >= 1 && v <= 64)
          : [];
        const currentPot: PotNumber =
          typeof s.currentPot === 'number' && s.currentPot >= 1 && s.currentPot <= 8
            ? (s.currentPot as PotNumber)
            : resolveActivePot(drawnRanks);
        base.seeding = {
          exists: Boolean(s.exists),
          tournamentId: 'main',
          phase,
          rosterByRank: normalizeRosterByRank(s.rosterByRank),
          currentPot,
          drawnRanks,
          groups: normalizeSeedingGroups(s.groups),
          commitmentHash: typeof s.commitmentHash === 'string' ? s.commitmentHash : '',
          revealedSeed: typeof s.revealedSeed === 'string' ? s.revealedSeed : '',
          ownerUid: 'owner',
          updatedAtMs: typeof s.updatedAtMs === 'number' ? s.updatedAtMs : 0,
        };
      }

      if (parsed.seedingSecret && typeof parsed.seedingSecret === 'object') {
        const sec = parsed.seedingSecret;
        const cleanPlan: Record<string, GroupLetter> = {};
        if (sec.allocationPlan && typeof sec.allocationPlan === 'object') {
          for (const [k, v] of Object.entries(sec.allocationPlan)) {
            if (GROUP_LETTERS.includes(v as GroupLetter)) {
              cleanPlan[k] = v as GroupLetter;
            }
          }
        }
        base.seedingSecret = {
          exists: Boolean(sec.exists),
          tournamentId: 'main',
          seedHex: typeof sec.seedHex === 'string' ? sec.seedHex : '',
          commitmentHash: typeof sec.commitmentHash === 'string' ? sec.commitmentHash : '',
          allocationPlan: cleanPlan,
          ownerUid: 'owner',
        };
      }

      if (Array.isArray(parsed.drawLogs)) {
        base.drawLogs = parsed.drawLogs
          .filter((d): d is DrawHistoryEntry => Boolean(d && typeof d.name === 'string'))
          .slice(0, 64)
          .sort((a, b) => a.sequence - b.sequence);
      }

      if (Array.isArray(parsed.auditLogs)) {
        base.auditLogs = parsed.auditLogs
          .filter((a): a is AuditLogEntry => Boolean(a && typeof a.action === 'string'))
          .slice(0, 100)
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
      }

      return base;
    }
  } catch (err) {
    console.error('Failed to read tournament store; starting fresh:', err);
  }
  return createInitialStore();
}

let store: PersistedStore = loadStore();
const revokedTokens = new Set<string>();
const sseClients = new Set<Response>();

// Per-IP login rate limiting (max 12 attempts per 5 minutes)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist tournament store:', err);
  }
}

function getPublicPayload() {
  return {
    tournament: store.tournament,
    participants: store.participants,
    seeding: store.seeding,
    drawLogs: store.drawLogs,
    auditLogs: store.auditLogs,
  };
}

function broadcastUpdate(): void {
  const payload = `data: ${JSON.stringify(getPublicPayload())}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function normalizeNumerals(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeUsername(raw: string): string {
  return normalizeNumerals(raw).trim().toLowerCase();
}

function normalizePassword(raw: string): string {
  return normalizeNumerals(raw).trim();
}

function hasEnvCredentials(): boolean {
  const envUser = cleanEnvValue(process.env.OWNER_USERNAME);
  const envPass = cleanEnvValue(process.env.OWNER_PASSWORD);
  return envUser.length > 0 && envPass.length > 0;
}

function isAuthConfigured(): boolean {
  return hasEnvCredentials() || store.ownerAuth !== null;
}

function verifyOwnerCredentials(username: string, password: string): boolean {
  const cleanUser = normalizeUsername(username);
  const cleanPass = normalizePassword(password);
  if (!cleanUser || !cleanPass) return false;

  if (hasEnvCredentials()) {
    const envUser = normalizeUsername(cleanEnvValue(process.env.OWNER_USERNAME));
    const envPass = normalizePassword(cleanEnvValue(process.env.OWNER_PASSWORD));
    const userOk = timingSafeCompareStrings(cleanUser, envUser);
    const passOk = timingSafeCompareStrings(cleanPass, envPass);
    return userOk && passOk;
  }

  if (!store.ownerAuth) return false;
  const userOk = timingSafeCompareStrings(cleanUser, normalizeUsername(store.ownerAuth.username));
  const derivedHex = hashPasswordScrypt(cleanPass, store.ownerAuth.passwordSalt);
  const expectedBuf = Buffer.from(store.ownerAuth.passwordHash, 'hex');
  const actualBuf = Buffer.from(derivedHex, 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;
  return userOk && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function signSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      role: 'owner',
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = part.slice(idx + 1).trim();
      return val ? decodeURIComponent(val) : null;
    }
  }
  return null;
}

function verifyTokenString(token: string | null | undefined): { valid: boolean; username?: string } {
  if (!token || revokedTokens.has(token)) return { valid: false };

  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sigB64] = parts;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeCompareStrings(sigB64, expectedSig)) return { valid: false };

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (
      parsed.role !== 'owner' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return { valid: false };
    }
    return { valid: true, username: parsed.sub };
  } catch {
    return { valid: false };
  }
}

function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = req.headers['x-forwarded-proto'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function verifySameOriginOrHeader(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const expectedHost =
    (typeof req.headers['x-forwarded-host'] === 'string' &&
      req.headers['x-forwarded-host'].split(',')[0].trim()) ||
    req.headers.host;
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === expectedHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function verifyRequestSession(req: Request): {
  valid: boolean;
  username?: string;
  viaBearer: boolean;
} {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = verifyTokenString(authHeader.slice(7).trim());
    if (bearer.valid) {
      return { valid: true, username: bearer.username, viaBearer: true };
    }
  }
  const cookieToken = parseCookieToken(req.headers.cookie);
  const cookieCheck = verifyTokenString(cookieToken);
  if (cookieCheck.valid) {
    return { valid: true, username: cookieCheck.username, viaBearer: false };
  }
  return { valid: false, viaBearer: false };
}

function requireOwner(req: Request, res: Response, next: NextFunction): void {
  const session = verifyRequestSession(req);
  if (!session.valid) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }
  // Enforce CSRF check on cookie-authenticated mutations when no Bearer token was sent
  if (
    !session.viaBearer &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    !verifySameOriginOrHeader(req)
  ) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  next();
}

function appendAuditEntry(
  action: AuditActionType,
  reason: string,
  commitmentHash: string,
  actorUid: string
): void {
  const entry: AuditLogEntry = {
    id: `audit_${Date.now()}_${action}_${crypto.randomBytes(3).toString('hex')}`,
    tournamentId: 'main',
    action,
    reason: reason.trim().slice(0, 300),
    commitmentHash,
    actorUid,
    createdAtMs: Date.now(),
  };
  store.auditLogs = [entry, ...store.auditLogs].slice(0, 100);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Health check for Cloud Run / production probes
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Authentication Routes (Username + Password only — zero Google / Gmail)
  // ---------------------------------------------------------------------------
  app.get('/api/auth/status', (req, res) => {
    const session = verifyRequestSession(req);
    res.json({
      configured: isAuthConfigured(),
      authenticated: session.valid,
      username: session.username ?? null,
    });
  });

  // One-time atomic first-run owner claim when process.env credentials are unset
  app.post('/api/auth/setup', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
      return;
    }

    if (isAuthConfigured()) {
      res.status(403).json({
        error: 'Owner credentials are already configured.',
        code: 'ALREADY_CONFIGURED',
      });
      return;
    }

    const username =
      typeof req.body?.username === 'string' ? normalizeUsername(req.body.username) : '';
    const password =
      typeof req.body?.password === 'string' ? normalizePassword(req.body.password) : '';

    if (username.length < 3 || username.length > 64) {
      res.status(400).json({ error: 'Username must be between 3 and 64 characters.' });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);

    store.ownerAuth = {
      username,
      passwordSalt: salt,
      passwordHash: hash,
      claimedAtMs: Date.now(),
    };
    persistStore();
    loginAttempts.delete(ip);

    const token = signSessionToken(username);
    setSessionCookie(req, res, token);
    res.status(201).json({ token, username, configured: true });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    if (!isAuthConfigured()) {
      res.status(409).json({
        error: 'Owner credentials not configured yet.',
        code: 'NOT_CONFIGURED',
      });
      return;
    }

    const rawUsername = typeof req.body?.username === 'string' ? req.body.username : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername.trim() || !rawPassword.trim() || !verifyOwnerCredentials(rawUsername, rawPassword)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    loginAttempts.delete(ip);
    const cleanUser = normalizeUsername(rawUsername);
    const token = signSessionToken(cleanUser);
    setSessionCookie(req, res, token);
    res.json({ token, username: cleanUser, configured: true });
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      revokedTokens.add(authHeader.slice(7).trim());
    }
    const cookieToken = parseCookieToken(req.headers.cookie);
    if (cookieToken) {
      revokedTokens.add(cookieToken);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Public Read-Only Tournament, Seeding & Persistent Participants Routes
  // ---------------------------------------------------------------------------
  app.get('/api/tournament', (_req, res) => {
    res.json(getPublicPayload());
  });

  app.get('/api/tournament/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(getPublicPayload())}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // ---------------------------------------------------------------------------
  // Owner-Only Protected Tournament & Bracket Mutation Routes
  // ---------------------------------------------------------------------------
  app.put('/api/tournament/pool', requireOwner, (req, res) => {
    const rawPool = req.body?.pool;
    if (!Array.isArray(rawPool)) {
      res.status(400).json({ error: 'Invalid roulette pool.' });
      return;
    }
    const cleanPool = sanitizeRoulettePool(
      rawPool.filter((v: unknown): v is string => typeof v === 'string')
    );

    const seen = new Set<string>(store.participants.map((p) => normalizeNameKey(p.name)));
    const duplicates: string[] = [];
    for (const label of cleanPool) {
      const key = normalizeNameKey(label);
      if (seen.has(key)) {
        duplicates.push(label);
      } else {
        seen.add(key);
      }
    }
    if (duplicates.length > 0) {
      res.status(400).json({
        error: 'Duplicate names are not allowed across pots or drawn seats.',
        code: 'DUPLICATE_NAME',
        duplicates,
      });
      return;
    }

    store.tournament = {
      ...store.tournament,
      roulettePool: cleanPool,
    };
    persistStore();
    broadcastUpdate();
    res.json(getPublicPayload());
  });

  app.post('/api/tournament/place', requireOwner, (req, res) => {
    const name = sanitizeCompetitorName(
      typeof req.body?.name === 'string' ? req.body.name : ''
    );
    if (!name) {
      res.status(400).json({ error: 'Competitor name is required.' });
      return;
    }

    const nameKey = normalizeNameKey(name);
    if (store.participants.some((p) => normalizeNameKey(p.name) === nameKey)) {
      res.status(409).json({
        error: 'Duplicate name — participant already placed on the bracket.',
        code: 'DUPLICATE_NAME',
      });
      return;
    }

    const rawRank = Number(req.body?.rank);
    const validRank =
      Number.isInteger(rawRank) && rawRank >= 1 && rawRank <= 64 ? rawRank : undefined;
    const rawPot = Number(req.body?.pot);
    const validPot: PotNumber | undefined =
      Number.isInteger(rawPot) && rawPot >= 1 && rawPot <= 8
        ? (rawPot as PotNumber)
        : validRank !== undefined
          ? potForRank(validRank)
          : undefined;

    const currentMatches = normalizeMatches(store.tournament.matches);
    const drawTarget = pickProtectedDrawTarget(
      currentMatches,
      validPot,
      store.participants
    );
    if (!drawTarget) {
      res.status(409).json({
        error: 'No eligible bracket slot available for this competitor pot.',
        code: 'NO_SLOT_AVAILABLE',
      });
      return;
    }

    const { matchIndex, seatSide, nextPendingMatchIndex } = drawTarget;
    const matchKey = makeMatchKey('R64', matchIndex);
    const nextMatches = {
      ...currentMatches,
      [matchKey]: {
        ...currentMatches[matchKey],
        slotA: seatSide === 'A' ? name : currentMatches[matchKey].slotA,
        slotB: seatSide === 'B' ? name : currentMatches[matchKey].slotB,
      },
    };

    const nextDrawCount = Math.min(64, countFilledSeats(nextMatches));
    const nextStatus: TournamentStatus = nextDrawCount >= 64 ? 'active' : 'drawing';

    const rawPool = Array.isArray(req.body?.updatedPoolLabels)
      ? req.body.updatedPoolLabels
      : store.tournament.roulettePool;
    const cleanPool = sanitizeRoulettePool(
      rawPool.filter((v: unknown): v is string => typeof v === 'string')
    ).filter((label) => normalizeNameKey(label) !== nameKey);

    const participantId = `seat_${matchIndex}_${seatSide}`;
    const existingIdx = store.participants.findIndex((p) => p.id === participantId);
    const record: ParticipantRecord = {
      id: participantId,
      tournamentId: 'main',
      name,
      drawOrder:
        existingIdx >= 0
          ? store.participants[existingIdx].drawOrder
          : Math.max(1, nextDrawCount),
      matchIndex,
      seatSide,
      ...(validRank !== undefined ? { rank: validRank } : {}),
      ...(validPot !== undefined ? { pot: validPot } : {}),
      ownerUid: 'owner',
      createdAtMs: Date.now(),
    };

    const nextParticipants = [...store.participants];
    if (existingIdx >= 0) {
      nextParticipants[existingIdx] = record;
    } else {
      nextParticipants.push(record);
    }
    nextParticipants.sort((a, b) => a.drawOrder - b.drawOrder);

    const invariantCheck = validateBracketInvariants(nextMatches, nextParticipants);
    if (!invariantCheck.valid) {
      res.status(409).json({
        error: `Bracket rule violation prevented: ${invariantCheck.violations[0]}`,
        code: 'BRACKET_INVARIANT_VIOLATION',
      });
      return;
    }

    // Atomically remove the drawn competitor from the live seeding roster inside the same transaction
    if (store.seeding.phase === 'ranking' && validRank !== undefined) {
      const nextRoster = { ...store.seeding.rosterByRank };
      const rankedEntry = nextRoster[String(validRank)];
      if (rankedEntry && normalizeNameKey(rankedEntry.name) === nameKey) {
        delete nextRoster[String(validRank)];
      } else {
        for (const key of Object.keys(nextRoster)) {
          if (nextRoster[key] && normalizeNameKey(nextRoster[key].name) === nameKey) {
            delete nextRoster[key];
          }
        }
      }
      store.seeding = {
        ...store.seeding,
        exists: true,
        rosterByRank: nextRoster,
        updatedAtMs: Date.now(),
      };
    }

    store.participants = nextParticipants;
    store.tournament = {
      ...store.tournament,
      exists: true,
      status: nextStatus,
      pendingMatchIndex: nextPendingMatchIndex,
      matches: nextMatches,
      roulettePool: cleanPool,
      drawCount: nextDrawCount,
    };

    const groupIndex = drawTarget.groupIndex ?? Math.floor(matchIndex / 4);
    const groupLetter = GROUP_LETTERS[groupIndex] ?? 'A';

    persistStore();
    broadcastUpdate();
    res.json({
      ...getPublicPayload(),
      placement: {
        participantId,
        name,
        matchIndex,
        seatSide,
        groupIndex,
        groupLetter,
        nextPendingMatchIndex,
        drawOrder: record.drawOrder,
        ...(validRank !== undefined ? { rank: validRank } : {}),
        ...(validPot !== undefined ? { pot: validPot } : {}),
      },
    });
  });

  app.post('/api/tournament/advance', requireOwner, (req, res) => {
    const matchKey = typeof req.body?.matchKey === 'string' ? req.body.matchKey : '';
    const side: SeatSide | null =
      req.body?.side === 'A' || req.body?.side === 'B' ? req.body.side : null;

    if (!matchKey || !side) {
      res.status(400).json({ error: 'Invalid match advancement payload.' });
      return;
    }

    const result = applyMatchWinner(
      store.tournament.matches,
      store.tournament.champion,
      matchKey,
      side
    );
    if (!result) {
      res.status(400).json({ error: 'Cannot advance empty or unknown match slot.' });
      return;
    }

    store.tournament = {
      ...store.tournament,
      status: result.status,
      matches: result.matches,
      champion: result.champion,
    };

    persistStore();
    broadcastUpdate();
    res.json(getPublicPayload());
  });

  app.post('/api/tournament/reset', requireOwner, (_req, res) => {
    store.tournament = {
      exists: true,
      status: 'draft',
      pendingMatchIndex: -1,
      matches: createEmptyMatches(),
      champion: '',
      roulettePool: [],
      drawCount: 0,
      ownerUid: 'owner',
    };
    store.participants = [];
    store.seeding = {
      ...store.seeding,
      exists: true,
      phase: 'ranking',
      currentPot: 1,
      drawnRanks: [],
      groups: createEmptyGroupsMap(),
      commitmentHash: '',
      revealedSeed: '',
      updatedAtMs: Date.now(),
    };
    store.seedingSecret = createEmptySecretState();
    store.drawLogs = [];
    persistStore();
    broadcastUpdate();
    res.json(getPublicPayload());
  });

  // ---------------------------------------------------------------------------
  // Owner-Only Smart Seeding, 8 Pots & SHA-256 Verifiable Draw Routes
  // ---------------------------------------------------------------------------
  app.get('/api/seeding/secret', requireOwner, (_req, res) => {
    res.json(store.seedingSecret);
  });

  app.put('/api/seeding/roster', requireOwner, (req, res) => {
    if (store.seeding.exists && store.seeding.phase !== 'ranking') {
      res.status(409).json({ error: 'Roster is locked once draw seed is committed.' });
      return;
    }
    const cleanRoster = normalizeRosterByRank(req.body?.rosterByRank);
    const dupCheck = findDuplicateNames(
      cleanRoster,
      store.participants.map((p) => p.name)
    );
    if (dupCheck.duplicates.length > 0) {
      res.status(400).json({
        error: `Duplicate names are not allowed: ${dupCheck.duplicates.join(', ')}`,
        code: 'DUPLICATE_NAME',
        duplicates: dupCheck.duplicates,
      });
      return;
    }
    store.seeding = {
      ...store.seeding,
      exists: true,
      tournamentId: 'main',
      phase: 'ranking',
      rosterByRank: cleanRoster,
      ownerUid: 'owner',
      updatedAtMs: Date.now(),
    };
    persistStore();
    broadcastUpdate();
    res.json(getPublicPayload());
  });

  app.post('/api/seeding/commit', requireOwner, (req, res) => {
    if (store.seeding.exists && store.seeding.phase === 'certified') {
      res.status(409).json({ error: 'Certified draw is locked. Admin unlock required.' });
      return;
    }
    if (store.participants.length > 0) {
      res.status(409).json({
        error: 'Reset the current bracket before committing a new 64-player seeded draw.',
        code: 'BRACKET_NOT_EMPTY',
      });
      return;
    }

    const cleanRoster = normalizeRosterByRank(req.body?.rosterByRank);
    const validation = validateRosterForDraw(cleanRoster);
    if (!validation.valid) {
      res.status(400).json({ error: '64 unique ranked competitors are required before committing.' });
      return;
    }

    const seedHex = crypto.randomBytes(32).toString('hex');
    const allocationPlan = computeBalancedAllocation(seedHex, cleanRoster);
    const commitmentHash = computeSeedingCommitmentHash(seedHex, cleanRoster, allocationPlan);

    const session = verifyRequestSession(req);
    const actor = session.username || 'owner';

    store.seeding = {
      exists: true,
      tournamentId: 'main',
      phase: 'committed',
      rosterByRank: cleanRoster,
      currentPot: 1,
      drawnRanks: [],
      groups: createEmptyGroupsMap(),
      commitmentHash,
      revealedSeed: '',
      ownerUid: actor,
      updatedAtMs: Date.now(),
    };
    store.seedingSecret = {
      exists: true,
      tournamentId: 'main',
      seedHex,
      commitmentHash,
      allocationPlan,
      ownerUid: actor,
    };
    store.drawLogs = [];
    appendAuditEntry(
      'commit',
      '64-player power rankings locked; SHA-256 cryptographic seed committed.',
      commitmentHash,
      actor
    );

    persistStore();
    broadcastUpdate();
    res.json({
      ...getPublicPayload(),
      seedingSecret: store.seedingSecret,
    });
  });

  app.post('/api/seeding/spin', requireOwner, (req, res) => {
    if (store.seeding.phase !== 'committed') {
      res.status(409).json({ error: 'Draw is not in active committed phase.' });
      return;
    }
    const rank = Number(req.body?.rank);
    if (!Number.isInteger(rank) || rank < 1 || rank > 64) {
      res.status(400).json({ error: 'Invalid competitor rank.' });
      return;
    }
    if (store.seeding.drawnRanks.includes(rank)) {
      res.status(409).json({ error: 'Competitor already drawn.' });
      return;
    }

    const competitor = store.seeding.rosterByRank[String(rank)];
    const assignedGroup = store.seedingSecret.allocationPlan[String(rank)];
    if (!competitor || !assignedGroup) {
      res.status(400).json({ error: 'Missing competitor or sealed group assignment.' });
      return;
    }

    const nextDrawnRanks = [...store.seeding.drawnRanks, rank];
    const sequence = nextDrawnRanks.length;
    const nowMs = Date.now();
    const pot = potForRank(rank);

    const nextGroups = normalizeSeedingGroups(store.seeding.groups);
    const groupSlots = [...nextGroups[assignedGroup]];
    groupSlots.push({
      rank,
      name: competitor.name,
      pot,
      drawOrder: sequence,
      drawnAtMs: nowMs,
    });
    nextGroups[assignedGroup] = groupSlots;

    const isComplete = sequence >= 64;
    const nextCurrentPot = resolveActivePot(nextDrawnRanks);
    const nextPhase: SeedingPhase = isComplete ? 'completed' : 'committed';
    const nextRevealedSeed = isComplete ? store.seedingSecret.seedHex : '';

    store.seeding = {
      ...store.seeding,
      phase: nextPhase,
      currentPot: nextCurrentPot,
      drawnRanks: nextDrawnRanks,
      groups: nextGroups,
      revealedSeed: nextRevealedSeed,
      updatedAtMs: nowMs,
    };

    const logEntry: DrawHistoryEntry = {
      id: `seq_${String(sequence).padStart(2, '0')}`,
      tournamentId: 'main',
      sequence,
      pot,
      rank,
      name: competitor.name,
      group: assignedGroup,
      seatInGroup: groupSlots.length,
      drawnAtMs: nowMs,
    };
    store.drawLogs = [...store.drawLogs, logEntry].sort((a, b) => a.sequence - b.sequence);

    persistStore();
    broadcastUpdate();
    res.json({
      ...getPublicPayload(),
      assignedGroup,
      isComplete,
      sequence,
    });
  });

  app.post('/api/seeding/redraw', requireOwner, (req, res) => {
    const cleanReason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    if (!cleanReason) {
      res.status(400).json({ error: 'Audit reason is required to perform a re-draw.' });
      return;
    }
    if (store.seeding.phase === 'certified') {
      res.status(409).json({
        error: 'Certified draws are locked. Administrative unlock is required first.',
      });
      return;
    }

    const session = verifyRequestSession(req);
    const actor = session.username || 'owner';
    const prevHash = store.seeding.commitmentHash;

    store.seeding = {
      ...store.seeding,
      exists: true,
      phase: 'ranking',
      currentPot: 1,
      drawnRanks: [],
      groups: createEmptyGroupsMap(),
      commitmentHash: '',
      revealedSeed: '',
      updatedAtMs: Date.now(),
    };
    store.seedingSecret = createEmptySecretState();
    store.drawLogs = [];
    appendAuditEntry('redraw', cleanReason, prevHash, actor);

    persistStore();
    broadcastUpdate();
    res.json({
      ...getPublicPayload(),
      seedingSecret: store.seedingSecret,
    });
  });

  app.post('/api/seeding/certify', requireOwner, (req, res) => {
    if (store.seeding.phase !== 'completed' || store.seeding.drawnRanks.length !== 64) {
      res.status(409).json({ error: 'All 64 draws must finish before certification.' });
      return;
    }

    const matches = mapCertifiedGroupsToBracket(
      store.seeding.groups,
      store.seeding.revealedSeed || undefined
    );
    const nowMs = Date.now();
    const session = verifyRequestSession(req);
    const actor = session.username || 'owner';

    const rankPotByGroupAndName = new Map<string, { rank: number; pot: PotNumber }>();
    GROUP_LETTERS.forEach((letter, gIdx) => {
      for (const slot of store.seeding.groups[letter] ?? []) {
        if (slot && slot.name) {
          rankPotByGroupAndName.set(`${gIdx}:${normalizeNameKey(slot.name)}`, {
            rank: slot.rank,
            pot: potForRank(slot.rank),
          });
        }
      }
    });

    const participants: ParticipantRecord[] = [];
    let drawOrderCounter = 1;
    for (let mIdx = 0; mIdx < 32; mIdx++) {
      const match = matches[makeMatchKey('R64', mIdx)];
      const gIdx = Math.floor(mIdx / 4);
      (['A', 'B'] as SeatSide[]).forEach((side) => {
        const name = side === 'A' ? match.slotA : match.slotB;
        if (name) {
          const meta = rankPotByGroupAndName.get(`${gIdx}:${normalizeNameKey(name)}`);
          participants.push({
            id: `seat_${mIdx}_${side}`,
            tournamentId: 'main',
            name,
            drawOrder: drawOrderCounter++,
            matchIndex: mIdx,
            seatSide: side,
            ...(meta ? { rank: meta.rank, pot: meta.pot } : {}),
            ownerUid: actor,
            createdAtMs: nowMs,
          });
        }
      });
    }

    const invariantCheck = validateBracketInvariants(matches, participants);
    if (!invariantCheck.valid) {
      res.status(409).json({
        error: `Certification failed bracket verification: ${invariantCheck.violations[0]}`,
        code: 'BRACKET_INVARIANT_VIOLATION',
      });
      return;
    }

    store.seeding = {
      ...store.seeding,
      phase: 'certified',
      updatedAtMs: nowMs,
    };
    store.tournament = {
      exists: true,
      status: 'active',
      pendingMatchIndex: -1,
      matches,
      champion: '',
      roulettePool: [],
      drawCount: 64,
      ownerUid: actor,
    };
    store.participants = participants;
    appendAuditEntry(
      'certify',
      '64-player 8-group draw certified, locked, and published to official bracket.',
      store.seeding.commitmentHash,
      actor
    );

    persistStore();
    broadcastUpdate();
    res.json(getPublicPayload());
  });

  app.post('/api/seeding/unlock', requireOwner, (req, res) => {
    const cleanReason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    if (!cleanReason) {
      res.status(400).json({ error: 'Administrative unlock reason is required.' });
      return;
    }
    if (store.seeding.phase !== 'certified') {
      res.status(409).json({ error: 'Draw is not currently certified.' });
      return;
    }

    const session = verifyRequestSession(req);
    const actor = session.username || 'owner';

    store.seeding = {
      ...store.seeding,
      phase: 'completed',
      updatedAtMs: Date.now(),
    };
    appendAuditEntry('unlock', cleanReason, store.seeding.commitmentHash, actor);

    persistStore();
    broadcastUpdate();
    res.json(getPublicPayload());
  });

  // ---------------------------------------------------------------------------
  // Frontend Asset Serving (Vite middleware in Dev / dist static in Production)
  // ---------------------------------------------------------------------------
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Royal Lion Roulette server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
