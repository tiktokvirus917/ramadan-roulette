import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Columns3,
  Crown,
  LayoutGrid,
  Lock,
  Maximize2,
  Move,
  RotateCcw,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Locale, MatchSlot, SeatSide, TournamentState } from '../types';
import { containsArabic, formatWesternNumber, TRANSLATIONS } from '../i18n';
import {
  countFilledSeats,
  makeMatchKey,
  makeSeatDomKey,
  RoundKey,
} from '../tournament/bracketEngine';
import { normalizeNameKey } from '../tournament/seedingEngine';
import { ChampionshipLogo, CHAMPIONSHIP_LOGO_SRC } from './ChampionshipLogo';
import { NanoIconBadge } from './NanoIconBadge';
import { PowerRankBadge } from './PowerRankBadge';

export interface TournamentBracket64Handle {
  focusSeatAndZoom: (
    matchIndex: number,
    seatSide: SeatSide,
    options?: {
      holdMs?: number;
      zoomRatio?: number;
      overrideContainerTop?: number;
      scrollDeltaY?: number;
      name?: string;
      rank?: number;
      groupLetter?: string;
    }
  ) => { left: number; top: number; width: number; height: number } | null;
  resetView: () => void;
}

interface SpotlightMeta {
  name: string;
  rank?: number;
  groupIdx: number;
  groupLetter: string;
  matchNumber: number;
  seatSide: SeatSide;
  wing: 'left' | 'right';
}

interface TournamentBracket64Props {
  tournament: TournamentState;
  locale: Locale;
  isOwner: boolean;
  recentlyLandedSeatKey: string | null;
  incomingSeatKey?: string | null;
  rankByName?: Record<string, number>;
  rankBySeatKey?: Record<string, number>;
  onAdvanceWinner: (matchKey: string, side: SeatSide) => void;
  onResetTournament: () => void;
  registerSeatElement: (seatKey: string, el: HTMLElement | null) => void;
}

const CANVAS_W = 1600;
const CANVAS_H = 1010;
const TOP_SLOT_Y = 192;
const SLOT_STEP = 23;
const GROUP_PITCH = 200;
const R64_H = 19;

const ROUND_ORDER: RoundKey[] = ['R64', 'R32', 'R16', 'QF', 'SF', 'FINAL'];
const ROUND_MATCH_COUNTS: Record<RoundKey, number> = {
  R64: 32,
  R32: 16,
  R16: 8,
  QF: 4,
  SF: 2,
  FINAL: 1,
};

interface PlaqueSpec {
  id: string;
  matchKey: string;
  round: RoundKey;
  matchIndex: number;
  side: SeatSide;
  x: number;
  y: number;
  w: number;
  h: number;
  wing: 'left' | 'right' | 'center';
  seatDomKey?: string;
}

interface ConnectorPath {
  id: string;
  matchId: string;
  d: string;
  nodeX?: number;
  nodeY?: number;
  bright?: boolean;
}

interface GroupFrameSpec {
  letter: string;
  wing: 'left' | 'right';
  topY: number;
  botY: number;
  centerY: number;
}

const GROUP_FRAMES: GroupFrameSpec[] = Array.from({ length: 8 }, (_, idx) => {
  const wing = idx < 4 ? 'left' : 'right';
  const groupInWing = idx % 4;
  const firstCenter = TOP_SLOT_Y + groupInWing * GROUP_PITCH;
  const lastCenter = firstCenter + 7 * SLOT_STEP;
  const topY = firstCenter - R64_H / 2 - 5;
  const botY = lastCenter + R64_H / 2 + 5;
  return {
    letter: String.fromCharCode(65 + idx),
    wing,
    topY,
    botY,
    centerY: (topY + botY) / 2,
  };
});

// Column X positions and capsule dimensions per round (mirrored symmetrically across CANVAS_W)
const LEFT_X: Record<Exclude<RoundKey, 'FINAL'>, { x: number; w: number; h: number }> = {
  R64: { x: 84, w: 114, h: R64_H },
  R32: { x: 222, w: 96, h: 23 },
  R16: { x: 342, w: 88, h: 26 },
  QF: { x: 454, w: 84, h: 28 },
  SF: { x: 562, w: 82, h: 30 },
};

const FINAL_LEFT = { x: 636, y: 572.5, w: 146, h: 42 };
const FINAL_RIGHT = { x: 818, y: 572.5, w: 146, h: 42 };

const BRACKET_GEOMETRY = (() => {
  const plaques: PlaqueSpec[] = [];
  const connectors: ConnectorPath[] = [];

  (['left', 'right'] as const).forEach((wing) => {
    const isLeft = wing === 'left';
    const xFor = (round: Exclude<RoundKey, 'FINAL'>) => {
      const cfg = LEFT_X[round];
      return isLeft ? cfg.x : CANVAS_W - cfg.x - cfg.w;
    };

    const rounds: Exclude<RoundKey, 'FINAL'>[] = ['R64', 'R32', 'R16', 'QF', 'SF'];
    const halfCounts: Record<Exclude<RoundKey, 'FINAL'>, number> = {
      R64: 16,
      R32: 8,
      R16: 4,
      QF: 2,
      SF: 1,
    };

    // Store match midpoints per round so every parent fork aligns cleanly with its group center
    const roundMatchCenters: Record<Exclude<RoundKey, 'FINAL'>, number[]> = {
      R64: [],
      R32: [],
      R16: [],
      QF: [],
      SF: [],
    };

    rounds.forEach((round, rIdx) => {
      const half = halfCounts[round];
      const offset = isLeft ? 0 : half;
      const cfg = LEFT_X[round];
      const colX = xFor(round);

      for (let local = 0; local < half; local++) {
        const matchIndex = offset + local;
        const matchKey = makeMatchKey(round, matchIndex);

        let yA: number;
        let yB: number;

        if (round === 'R64') {
          const groupInWing = Math.floor(local / 4);
          const matchInGroup = local % 4;
          const groupOrigin = TOP_SLOT_Y + groupInWing * GROUP_PITCH;
          yA = groupOrigin + matchInGroup * 2 * SLOT_STEP;
          yB = groupOrigin + (matchInGroup * 2 + 1) * SLOT_STEP;
        } else {
          const prevRound = rounds[rIdx - 1];
          const prevCenters = roundMatchCenters[prevRound];
          yA = prevCenters[local * 2];
          yB = prevCenters[local * 2 + 1];
        }

        const midY = (yA + yB) / 2;
        roundMatchCenters[round].push(midY);

        plaques.push({
          id: `${matchKey}_A`,
          matchKey,
          round,
          matchIndex,
          side: 'A',
          x: colX,
          y: yA,
          w: cfg.w,
          h: cfg.h,
          wing,
          seatDomKey: round === 'R64' ? makeSeatDomKey(matchIndex, 'A') : undefined,
        });

        plaques.push({
          id: `${matchKey}_B`,
          matchKey,
          round,
          matchIndex,
          side: 'B',
          x: colX,
          y: yB,
          w: cfg.w,
          h: cfg.h,
          wing,
          seatDomKey: round === 'R64' ? makeSeatDomKey(matchIndex, 'B') : undefined,
        });

        const edgeX = isLeft ? colX + cfg.w : colX;

        if (rIdx < rounds.length - 1) {
          const nextRound = rounds[rIdx + 1];
          const nextX = xFor(nextRound);
          const nextEdgeX = isLeft ? nextX : nextX + LEFT_X[nextRound].w;
          const midX = (edgeX + nextEdgeX) / 2;

          connectors.push({
            id: `conn_${matchKey}`,
            matchId: matchKey,
            d: `M ${edgeX} ${yA} H ${midX} V ${yB} H ${edgeX} M ${midX} ${midY} H ${nextEdgeX}`,
            nodeX: midX,
            nodeY: midY,
          });
        } else {
          // Connect SF straight horizontally then vertically into top/bottom center of FINAL capsule
          const finalBox = isLeft ? FINAL_LEFT : FINAL_RIGHT;
          const joinX = finalBox.x + finalBox.w / 2;
          connectors.push({
            id: `conn_${matchKey}_upper`,
            matchId: matchKey,
            d: `M ${edgeX} ${yA} H ${joinX} V ${finalBox.y - finalBox.h / 2}`,
            nodeX: edgeX,
            nodeY: yA,
          });
          connectors.push({
            id: `conn_${matchKey}_lower`,
            matchId: matchKey,
            d: `M ${edgeX} ${yB} H ${joinX} V ${finalBox.y + finalBox.h / 2}`,
            nodeX: edgeX,
            nodeY: yB,
          });
        }
      }
    });
  });

  plaques.push({
    id: 'FINAL_0_A',
    matchKey: 'FINAL_0',
    round: 'FINAL',
    matchIndex: 0,
    side: 'A',
    x: FINAL_LEFT.x,
    y: FINAL_LEFT.y,
    w: FINAL_LEFT.w,
    h: FINAL_LEFT.h,
    wing: 'center',
  });

  plaques.push({
    id: 'FINAL_0_B',
    matchKey: 'FINAL_0',
    round: 'FINAL',
    matchIndex: 0,
    side: 'B',
    x: FINAL_RIGHT.x,
    y: FINAL_RIGHT.y,
    w: FINAL_RIGHT.w,
    h: FINAL_RIGHT.h,
    wing: 'center',
  });

  const bridgeLeftX = FINAL_LEFT.x + FINAL_LEFT.w;
  const bridgeRightX = FINAL_RIGHT.x;
  const centerX = CANVAS_W / 2;
  const bridgeY = FINAL_LEFT.y;
  connectors.push({
    id: 'conn_FINAL_0',
    matchId: 'FINAL_0',
    d: `M ${bridgeLeftX} ${bridgeY} H ${bridgeRightX} M ${centerX} ${bridgeY} V 724`,
    nodeX: centerX,
    nodeY: bridgeY,
    bright: true,
  });

  return { plaques, connectors };
})();

/**
 * Obsidian Geometric Arena Backdrop + Chamfered Crimson Group Enclosures (GROUP A-D & E-H).
 * Zero SVG blur filters for locked 120fps pan & zoom.
 */
const GroupBracketBackdropSvg = memo(function GroupBracketBackdropSvg() {
  return (
    <svg
      viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="arenaPitchBlack" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#020305" />
          <stop offset="50%" stopColor="#040508" />
          <stop offset="100%" stopColor="#020305" />
        </linearGradient>

        <linearGradient id="groupFillLeft" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#DC2626" stopOpacity="0.20" />
          <stop offset="62%" stopColor="#991B1B" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#7F1D1D" stopOpacity="0.0" />
        </linearGradient>

        <linearGradient id="groupFillRight" x1="100%" y1="0%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#DC2626" stopOpacity="0.20" />
          <stop offset="62%" stopColor="#991B1B" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#7F1D1D" stopOpacity="0.0" />
        </linearGradient>

        <linearGradient id="groupStrokeLeft" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#EF4444" stopOpacity="0.96" />
          <stop offset="72%" stopColor="#DC2626" stopOpacity="0.90" />
          <stop offset="100%" stopColor="#DC2626" stopOpacity="0.35" />
        </linearGradient>

        <linearGradient id="groupStrokeRight" x1="100%" y1="0%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#EF4444" stopOpacity="0.96" />
          <stop offset="72%" stopColor="#DC2626" stopOpacity="0.90" />
          <stop offset="100%" stopColor="#DC2626" stopOpacity="0.35" />
        </linearGradient>
      </defs>

      {/* Pure Obsidian Canvas */}
      <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill="url(#arenaPitchBlack)" />

      {/* Subtle Dark Angular Geometric Shards Inspired by the Championship Lion Crest */}
      <g fill="#0B0D12" opacity="0.88">
        <polygon points="820,210 1320,0 1600,0 1600,260 1120,420" />
        <polygon points="0,0 320,0 470,190 250,360 0,240" />
        <polygon points="560,540 800,350 960,480 710,740 530,680" />
        <polygon points="940,560 1290,390 1440,540 1070,790" />
        <polygon points="780,750 950,690 1050,860 850,940" />
      </g>
      <g fill="#0E1118" opacity="0.55">
        <polygon points="1030,120 1480,10 1560,150 1160,310" />
        <polygon points="340,380 570,290 620,440 390,560" />
        <polygon points="640,810 830,720 890,890 700,980" />
      </g>

      {/* Eight Chamfered Crimson Group Enclosures (GROUP A-D Left, GROUP E-H Right) */}
      {GROUP_FRAMES.map((gf) => {
        const bevel = 28;
        if (gf.wing === 'left') {
          const outerX = 18;
          const bevelX = outerX + bevel;
          const innerX = 198;
          const fillPath = `M ${innerX} ${gf.topY} H ${bevelX} L ${outerX} ${gf.topY + bevel} V ${gf.botY - bevel} L ${bevelX} ${gf.botY} H ${innerX} Z`;
          const strokePath = `M ${innerX} ${gf.topY} H ${bevelX} L ${outerX} ${gf.topY + bevel} V ${gf.botY - bevel} L ${bevelX} ${gf.botY} H ${innerX}`;
          const labelX = 50;

          return (
            <g key={`group-${gf.letter}`}>
              <path d={fillPath} fill="url(#groupFillLeft)" />
              <path
                d={strokePath}
                fill="none"
                stroke="#EF4444"
                strokeOpacity="0.24"
                strokeWidth="7"
                strokeLinejoin="miter"
              />
              <path
                d={strokePath}
                fill="none"
                stroke="url(#groupStrokeLeft)"
                strokeWidth="2.2"
                strokeLinejoin="miter"
              />
              <text
                x={labelX}
                y={gf.centerY - 12}
                textAnchor="middle"
                fill="#FFFFFF"
                fillOpacity="0.92"
                fontSize="11"
                fontWeight="700"
                letterSpacing="1.1"
              >
                GROUP
              </text>
              <text
                x={labelX}
                y={gf.centerY + 24}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="35"
                fontWeight="900"
                fontFamily="system-ui, -apple-system, sans-serif"
              >
                {gf.letter}
              </text>
            </g>
          );
        }

        const outerX = CANVAS_W - 18;
        const bevelX = outerX - bevel;
        const innerX = CANVAS_W - 198;
        const fillPath = `M ${innerX} ${gf.topY} H ${bevelX} L ${outerX} ${gf.topY + bevel} V ${gf.botY - bevel} L ${bevelX} ${gf.botY} H ${innerX} Z`;
        const strokePath = `M ${innerX} ${gf.topY} H ${bevelX} L ${outerX} ${gf.topY + bevel} V ${gf.botY - bevel} L ${bevelX} ${gf.botY} H ${innerX}`;
        const labelX = CANVAS_W - 50;

        return (
          <g key={`group-${gf.letter}`}>
            <path d={fillPath} fill="url(#groupFillRight)" />
            <path
              d={strokePath}
              fill="none"
              stroke="#EF4444"
              strokeOpacity="0.24"
              strokeWidth="7"
              strokeLinejoin="miter"
            />
            <path
              d={strokePath}
              fill="none"
              stroke="url(#groupStrokeRight)"
              strokeWidth="2.2"
              strokeLinejoin="miter"
            />
            <text
              x={labelX}
              y={gf.centerY - 12}
              textAnchor="middle"
              fill="#FFFFFF"
              fillOpacity="0.92"
              fontSize="11"
              fontWeight="700"
              letterSpacing="1.1"
            >
              GROUP
            </text>
            <text
              x={labelX}
              y={gf.centerY + 24}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="35"
              fontWeight="900"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {gf.letter}
            </text>
          </g>
        );
      })}
    </svg>
  );
});

/**
 * Top Center Official (5) Lion Starburst Emblem + Bilingual Ramadan Champions League Wordmark.
 */
const TopChampionshipCrest = memo(function TopChampionshipCrest() {
  return (
    <div className="flex flex-col items-center text-center select-none pointer-events-none">
      <img
        src={CHAMPIONSHIP_LOGO_SRC}
        alt="دوري أبطال رمضان"
        draggable={false}
        className="w-[104px] h-[104px] object-contain mix-blend-screen brightness-110 contrast-125"
      />
      <div
        dir="rtl"
        className="mt-1 text-[19px] font-extrabold text-white tracking-tight leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
      >
        دوري أبطال رمضان
      </div>
      <div className="my-1.5 flex items-center justify-center w-[156px]">
        <span className="h-[1px] flex-1 bg-white/75" />
        <span className="mx-1.5 w-[6px] h-[6px] border border-white rotate-45 inline-block shrink-0" />
        <span className="h-[1px] flex-1 bg-white/75" />
      </div>
      <div className="text-[9.5px] font-bold text-white/95 tracking-[0.22em] uppercase">
        RAMADAN CHAMPIONS LEAGUE
      </div>
    </div>
  );
});

/**
 * Bottom Center Matching (5) Lion Starburst Crest + Optional Champion Banner.
 */
const BottomChampionshipCrest = memo(function BottomChampionshipCrest({
  winnerLabel,
  championName,
}: {
  winnerLabel: string;
  championName: string;
}) {
  const isArabicChamp = containsArabic(championName);
  return (
    <div className="flex flex-col items-center text-center select-none pointer-events-none">
      <img
        src={CHAMPIONSHIP_LOGO_SRC}
        alt={winnerLabel}
        draggable={false}
        className="w-[116px] h-[116px] object-contain mix-blend-screen brightness-110 contrast-125"
      />
      {championName && (
        <div
          dir={isArabicChamp ? 'rtl' : 'ltr'}
          className="mt-2 px-4 py-1.5 rounded-full bg-gradient-to-b from-[#FFF3BA] via-[#F4C24D] to-[#C27D16] border-2 border-white shadow-[0_0_24px_rgba(245,196,81,0.5)] flex items-center gap-1.5 max-w-[240px]"
        >
          <Crown className="w-4 h-4 text-[#5E3704] shrink-0" />
          <span className="text-xs sm:text-sm font-black text-[#1A0D02] truncate">
            {championName}
          </span>
        </div>
      )}
    </div>
  );
});

/**
 * 120fps Crimson-Group & Pure-White Capsule 64-Participant Championship Bracket.
 * Styled directly after the official 8-Group (A-H) tournament diagram with smooth pan & zoom.
 */
export const TournamentBracket64 = memo(
  forwardRef<TournamentBracket64Handle, TournamentBracket64Props>(
    function TournamentBracket64(
      {
        tournament,
        locale,
        isOwner,
        recentlyLandedSeatKey,
        incomingSeatKey = null,
        rankByName,
        rankBySeatKey,
        onAdvanceWinner,
        onResetTournament,
        registerSeatElement,
      },
      ref
    ) {
  const t = TRANSLATIONS[locale];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageTransformRef = useRef<HTMLDivElement | null>(null);
  const autoResetTimerRef = useRef<number | null>(null);

  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>({
    w: CANVAS_W,
    h: CANVAS_H,
  });
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isZoomedIn, setIsZoomedIn] = useState(false);
  const [isDraggingUI, setIsDraggingUI] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [viewMode, setViewMode] = useState<'tree' | 'rounds'>('tree');
  const [activeRound, setActiveRound] = useState<RoundKey>('R64');
  const [spotlightGroupIdx, setSpotlightGroupIdx] = useState<number | null>(null);
  const [spotlightSeatKey, setSpotlightSeatKey] = useState<string | null>(null);
  const [spotlightMeta, setSpotlightMeta] = useState<SpotlightMeta | null>(null);

  // High-frequency 120fps camera state in mutable refs (zero React re-render during pan/zoom!)
  const camRef = useRef({
    curX: 0,
    curY: 0,
    curScale: 1,
    tgtX: 0,
    tgtY: 0,
    tgtScale: 1,
    vx: 0,
    vy: 0,
    fitScale: 1,
    minScale: 1,
    maxScale: 3.0,
    vw: CANVAS_W,
    vh: CANVAS_H,
    initialized: false,
  });

  const gestureRef = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    isDragging: false,
    didPan: false,
    suppressNextClick: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
    pinchMidX: 0,
    pinchMidY: 0,
  });

  const filledCount = useMemo(
    () => countFilledSeats(tournament.matches),
    [tournament.matches]
  );

  const clampCamera = useCallback((x: number, y: number, scale: number) => {
    const cam = camRef.current;
    const contentW = CANVAS_W * scale;
    const contentH = CANVAS_H * scale;

    const clampedX =
      contentW <= cam.vw
        ? (cam.vw - contentW) * 0.5
        : Math.max(cam.vw - contentW, Math.min(0, x));
    const clampedY =
      contentH <= cam.vh
        ? (cam.vh - contentH) * 0.5
        : Math.max(cam.vh - contentH, Math.min(0, y));

    return { x: clampedX, y: clampedY };
  }, []);

  const syncZoomIndicator = useCallback((scale: number, baseFit: number) => {
    const ratio = scale / Math.max(0.01, baseFit);
    const pct = Math.round(ratio * 100);
    setZoomPercent((prev) => (prev !== pct ? pct : prev));
    const zoomed = ratio > 1.03;
    setIsZoomedIn((prev) => (prev !== zoomed ? zoomed : prev));
  }, []);

  // Measure viewport container and compute crisp responsive fitScale
  useEffect(() => {
    const el = containerRef.current;
    if (!el || viewMode !== 'tree') return;

    const updateBounds = () => {
      const vw = Math.max(280, el.clientWidth);
      const computedFit = Math.min(1, vw / CANVAS_W);
      const naturalH = Math.ceil(CANVAS_H * computedFit);
      const vh = vw < 640 ? Math.max(360, naturalH) : naturalH;

      setViewportDims((prev) => (prev.w === vw && prev.h === vh ? prev : { w: vw, h: vh }));

      const cam = camRef.current;
      const wasAtFit = !cam.initialized || cam.tgtScale <= cam.fitScale * 1.03;
      cam.fitScale = computedFit;
      cam.minScale = computedFit;
      cam.maxScale = Math.max(2.6, computedFit * 3.2);
      cam.vw = vw;
      cam.vh = vh;

      if (wasAtFit) {
        const centered = clampCamera(0, 0, computedFit);
        cam.tgtScale = computedFit;
        cam.tgtX = centered.x;
        cam.tgtY = centered.y;
        if (!cam.initialized) {
          cam.curScale = computedFit;
          cam.curX = centered.x;
          cam.curY = centered.y;
          cam.initialized = true;
          if (stageTransformRef.current) {
            stageTransformRef.current.style.transform = `translate3d(${cam.curX}px, ${cam.curY}px, 0) scale(${cam.curScale})`;
          }
        }
        syncZoomIndicator(computedFit, computedFit);
      } else {
        cam.tgtScale = Math.max(cam.minScale, Math.min(cam.maxScale, cam.tgtScale));
        const clamped = clampCamera(cam.tgtX, cam.tgtY, cam.tgtScale);
        cam.tgtX = clamped.x;
        cam.tgtY = clamped.y;
        syncZoomIndicator(cam.tgtScale, computedFit);
      }
    };

    updateBounds();
    const ro = new ResizeObserver(updateBounds);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode, clampCamera, syncZoomIndicator]);

  // 120fps Spring + Inertial Momentum Camera Loop
  useEffect(() => {
    if (viewMode !== 'tree') return;
    let rafId = 0;
    let lastNow = performance.now();
    let uiSyncAccum = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const cam = camRef.current;
      const g = gestureRef.current;

      // Apply smooth inertial glide after pointer drag release
      if (!g.isDragging && g.pointers.size < 2 && (Math.abs(cam.vx) > 4 || Math.abs(cam.vy) > 4)) {
        const nextX = cam.tgtX + cam.vx * dt;
        const nextY = cam.tgtY + cam.vy * dt;
        const clamped = clampCamera(nextX, nextY, cam.tgtScale);

        // Dampen velocity along edges cleanly
        if (Math.abs(clamped.x - nextX) > 0.5) cam.vx = 0;
        if (Math.abs(clamped.y - nextY) > 0.5) cam.vy = 0;

        cam.tgtX = clamped.x;
        cam.tgtY = clamped.y;
        const friction = Math.pow(0.015, dt);
        cam.vx *= friction;
        cam.vy *= friction;
        if (Math.hypot(cam.vx, cam.vy) < 10) {
          cam.vx = 0;
          cam.vy = 0;
        }
      }

      const spring = 1 - Math.exp((g.isDragging || g.pointers.size >= 2 ? -34 : -15) * dt);
      cam.curX += (cam.tgtX - cam.curX) * spring;
      cam.curY += (cam.tgtY - cam.curY) * spring;
      cam.curScale += (cam.tgtScale - cam.curScale) * spring;

      // Snap tiny sub-pixel remainder cleanly
      if (
        !g.isDragging &&
        Math.abs(cam.tgtX - cam.curX) < 0.08 &&
        Math.abs(cam.tgtY - cam.curY) < 0.08 &&
        Math.abs(cam.tgtScale - cam.curScale) < 0.0004
      ) {
        cam.curX = cam.tgtX;
        cam.curY = cam.tgtY;
        cam.curScale = cam.tgtScale;
      }

      if (stageTransformRef.current) {
        stageTransformRef.current.style.transform = `translate3d(${cam.curX.toFixed(2)}px, ${cam.curY.toFixed(2)}px, 0) scale(${cam.curScale.toFixed(5)})`;
      }

      uiSyncAccum += dt;
      if (uiSyncAccum >= 0.08) {
        uiSyncAccum = 0;
        syncZoomIndicator(cam.tgtScale, cam.fitScale);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [viewMode, clampCamera, syncZoomIndicator]);

  const zoomToFocalPoint = useCallback(
    (nextRawScale: number, viewX?: number, viewY?: number) => {
      const cam = camRef.current;
      cam.vx = 0;
      cam.vy = 0;
      const fx = viewX ?? cam.vw * 0.5;
      const fy = viewY ?? cam.vh * 0.5;

      const worldX = (fx - cam.tgtX) / Math.max(0.01, cam.tgtScale);
      const worldY = (fy - cam.tgtY) / Math.max(0.01, cam.tgtScale);

      const nextScale = Math.max(cam.minScale, Math.min(cam.maxScale, nextRawScale));
      const clamped = clampCamera(
        fx - worldX * nextScale,
        fy - worldY * nextScale,
        nextScale
      );

      cam.tgtScale = nextScale;
      cam.tgtX = clamped.x;
      cam.tgtY = clamped.y;
      syncZoomIndicator(nextScale, cam.fitScale);
    },
    [clampCamera, syncZoomIndicator]
  );

  const focusWorldRegion = useCallback(
    (worldX: number, worldY: number, zoomRatio: number) => {
      const cam = camRef.current;
      cam.vx = 0;
      cam.vy = 0;
      const nextScale = Math.max(
        cam.minScale,
        Math.min(cam.maxScale, cam.fitScale * zoomRatio)
      );
      const rawX = cam.vw * 0.5 - worldX * nextScale;
      const rawY = cam.vh * 0.5 - worldY * nextScale;
      const clamped = clampCamera(rawX, rawY, nextScale);
      cam.tgtScale = nextScale;
      cam.tgtX = clamped.x;
      cam.tgtY = clamped.y;
      syncZoomIndicator(nextScale, cam.fitScale);
    },
    [clampCamera, syncZoomIndicator]
  );

  const clearSpotlightAndAutoReset = useCallback(() => {
    if (autoResetTimerRef.current !== null) {
      window.clearTimeout(autoResetTimerRef.current);
      autoResetTimerRef.current = null;
    }
    setSpotlightGroupIdx(null);
    setSpotlightSeatKey(null);
    setSpotlightMeta(null);
  }, []);

  useEffect(() => {
    return () => {
      if (autoResetTimerRef.current !== null) {
        window.clearTimeout(autoResetTimerRef.current);
        autoResetTimerRef.current = null;
      }
    };
  }, []);

  const resetCameraToFit = useCallback(() => {
    const cam = camRef.current;
    cam.vx = 0;
    cam.vy = 0;
    const clamped = clampCamera(0, 0, cam.fitScale);
    cam.tgtScale = cam.fitScale;
    cam.tgtX = clamped.x;
    cam.tgtY = clamped.y;
    syncZoomIndicator(cam.fitScale, cam.fitScale);
  }, [clampCamera, syncZoomIndicator]);

  useImperativeHandle(
    ref,
    () => ({
      focusSeatAndZoom: (matchIndex, seatSide, options) => {
        if (viewMode !== 'tree') {
          setViewMode('tree');
          return null;
        }
        const el = containerRef.current;
        if (!el) return null;

        const targetSeatKey = makeSeatDomKey(matchIndex, seatSide);
        const spec = BRACKET_GEOMETRY.plaques.find((p) => p.seatDomKey === targetSeatKey);
        if (!spec) return null;

        const cam = camRef.current;
        const rect = el.getBoundingClientRect();
        const vw = Math.max(280, rect.width || cam.vw || CANVAS_W);
        const baseFit = cam.initialized ? cam.fitScale : Math.min(1, vw / CANVAS_W);
        const vh = cam.initialized ? cam.vh : Math.ceil(CANVAS_H * baseFit);
        const minScale = cam.initialized ? cam.minScale : baseFit;
        const maxScale = cam.initialized ? cam.maxScale : Math.max(2.6, baseFit * 3.2);

        cam.vx = 0;
        cam.vy = 0;
        cam.fitScale = baseFit;
        cam.minScale = minScale;
        cam.maxScale = maxScale;
        cam.vw = vw;
        cam.vh = vh;

        const nextScale = Math.max(
          minScale,
          Math.min(maxScale, baseFit * (options?.zoomRatio ?? 2.15))
        );
        const worldX = spec.x + spec.w * 0.5;
        const worldY = spec.y;
        const rawX = vw * 0.5 - worldX * nextScale;
        const rawY = vh * 0.5 - worldY * nextScale;
        const clamped = clampCamera(rawX, rawY, nextScale);

        cam.tgtScale = nextScale;
        cam.tgtX = clamped.x;
        cam.tgtY = clamped.y;
        syncZoomIndicator(nextScale, baseFit);

        if (autoResetTimerRef.current !== null) {
          window.clearTimeout(autoResetTimerRef.current);
          autoResetTimerRef.current = null;
        }

        const groupIdx = Math.floor(matchIndex / 4);
        const groupLetter = options?.groupLetter ?? GROUP_FRAMES[groupIdx]?.letter ?? 'A';
        const matchObj = tournament.matches[spec.matchKey];
        const fallbackName = matchObj ? (seatSide === 'A' ? matchObj.slotA : matchObj.slotB) : '';
        const resolvedName = options?.name ?? fallbackName;
        const resolvedRank =
          typeof options?.rank === 'number'
            ? options.rank
            : rankBySeatKey?.[targetSeatKey] ??
              (resolvedName && rankByName ? rankByName[normalizeNameKey(resolvedName)] : undefined);

        setSpotlightSeatKey(targetSeatKey);
        setSpotlightGroupIdx(groupIdx);
        setSpotlightMeta({
          name: resolvedName,
          ...(typeof resolvedRank === 'number' ? { rank: resolvedRank } : {}),
          groupIdx,
          groupLetter,
          matchNumber: matchIndex + 1,
          seatSide,
          wing: spec.wing === 'right' ? 'right' : 'left',
        });

        const holdMs = options?.holdMs ?? 3900;
        autoResetTimerRef.current = window.setTimeout(() => {
          autoResetTimerRef.current = null;
          setSpotlightGroupIdx(null);
          setSpotlightSeatKey(null);
          setSpotlightMeta(null);
          resetCameraToFit();
        }, holdMs);

        const finalContainerTop =
          options?.overrideContainerTop ?? rect.top - (options?.scrollDeltaY ?? 0);
        return {
          left: rect.left + clamped.x + spec.x * nextScale,
          top: finalContainerTop + clamped.y + (spec.y - spec.h / 2) * nextScale,
          width: spec.w * nextScale,
          height: spec.h * nextScale,
        };
      },
      resetView: () => {
        clearSpotlightAndAutoReset();
        resetCameraToFit();
      },
    }),
    [
      viewMode,
      tournament.matches,
      rankBySeatKey,
      rankByName,
      clampCamera,
      syncZoomIndicator,
      clearSpotlightAndAutoReset,
      resetCameraToFit,
    ]
  );

  // Ctrl/Cmd + Wheel (and Trackpad Pinch) Cursor-Centered Zoom; Normal Wheel Scrolls Page at Fit
  useEffect(() => {
    const el = containerRef.current;
    if (!el || viewMode !== 'tree') return;

    const onWheel = (e: WheelEvent) => {
      const cam = camRef.current;
      const zoomedIn = cam.tgtScale > cam.fitScale * 1.03;

      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        clearSpotlightAndAutoReset();
        const rect = el.getBoundingClientRect();
        const vx = e.clientX - rect.left;
        const vy = e.clientY - rect.top;
        const factor = Math.exp(-e.deltaY * 0.0045);
        zoomToFocalPoint(cam.tgtScale * factor, vx, vy);
        return;
      }

      // Allow smooth horizontal/panning inside zoomed bracket via trackpad two-finger swipe without trapping normal vertical scroll at fit
      if (zoomedIn && (Math.abs(e.deltaX) > 1 || e.shiftKey)) {
        e.preventDefault();
        clearSpotlightAndAutoReset();
        cam.vx = 0;
        cam.vy = 0;
        const dx = e.shiftKey ? -e.deltaY : -e.deltaX;
        const dy = e.shiftKey ? 0 : -e.deltaY;
        const clamped = clampCamera(cam.tgtX + dx, cam.tgtY + dy, cam.tgtScale);
        cam.tgtX = clamped.x;
        cam.tgtY = clamped.y;
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewMode, zoomToFocalPoint, clampCamera, clearSpotlightAndAutoReset]);

  const handlePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const el = containerRef.current;
    if (!el) return;

    clearSpotlightAndAutoReset();

    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const g = gestureRef.current;
    const cam = camRef.current;

    g.pointers.set(e.pointerId, { x: px, y: py });
    cam.vx = 0;
    cam.vy = 0;

    if (g.pointers.size === 1) {
      g.isDragging = true;
      g.didPan = false;
      g.startX = px;
      g.startY = py;
      g.lastX = px;
      g.lastY = py;
      g.lastTime = performance.now();
    } else if (g.pointers.size === 2) {
      const pts = Array.from(g.pointers.values());
      g.isDragging = false;
      g.pinchStartDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      g.pinchStartScale = cam.tgtScale;
      g.pinchMidX = (pts[0].x + pts[1].x) * 0.5;
      g.pinchMidY = (pts[0].y + pts[1].y) * 0.5;
    }
  };

  const handlePointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    const g = gestureRef.current;
    if (!el || !g.pointers.has(e.pointerId)) return;

    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    g.pointers.set(e.pointerId, { x: px, y: py });

    const cam = camRef.current;

    if (g.pointers.size === 2) {
      const pts = Array.from(g.pointers.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      const worldX = (g.pinchMidX - cam.tgtX) / Math.max(0.01, cam.tgtScale);
      const worldY = (g.pinchMidY - cam.tgtY) / Math.max(0.01, cam.tgtScale);

      const nextScale = Math.max(
        cam.minScale,
        Math.min(cam.maxScale, g.pinchStartScale * (dist / g.pinchStartDist))
      );
      const clamped = clampCamera(
        midX - worldX * nextScale,
        midY - worldY * nextScale,
        nextScale
      );

      cam.tgtScale = nextScale;
      cam.tgtX = clamped.x;
      cam.tgtY = clamped.y;
      g.pinchMidX = midX;
      g.pinchMidY = midY;
      g.didPan = true;
      return;
    }

    if (g.isDragging && g.pointers.size === 1) {
      const totalMoved = Math.hypot(px - g.startX, py - g.startY);
      if (!g.didPan && totalMoved >= 6) {
        g.didPan = true;
        setIsDraggingUI(true);
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      }

      if (g.didPan) {
        const now = performance.now();
        const dt = Math.max(0.004, (now - g.lastTime) / 1000);
        const dx = px - g.lastX;
        const dy = py - g.lastY;

        const clamped = clampCamera(cam.tgtX + dx, cam.tgtY + dy, cam.tgtScale);
        cam.tgtX = clamped.x;
        cam.tgtY = clamped.y;

        // Smoothed instantaneous velocity for silky release inertia
        cam.vx = cam.vx * 0.35 + (dx / dt) * 0.65;
        cam.vy = cam.vy * 0.35 + (dy / dt) * 0.65;

        g.lastX = px;
        g.lastY = py;
        g.lastTime = now;
      }
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.didPan) {
      g.suppressNextClick = true;
      window.setTimeout(() => {
        g.suppressNextClick = false;
      }, 60);
    }
    g.pointers.delete(e.pointerId);
    if (g.pointers.size === 0) {
      g.isDragging = false;
      g.didPan = false;
      setIsDraggingUI(false);
    }
    const el = containerRef.current;
    if (el && el.hasPointerCapture?.(e.pointerId)) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (gestureRef.current.suppressNextClick) {
      e.preventDefault();
      e.stopPropagation();
      gestureRef.current.suppressNextClick = false;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Ignore double-click on interactive participant buttons so advancing isn't disturbed
    if ((e.target as HTMLElement).closest('button')) return;
    const el = containerRef.current;
    if (!el) return;
    const cam = camRef.current;
    if (cam.tgtScale > cam.fitScale * 1.15) {
      resetCameraToFit();
    } else {
      const rect = el.getBoundingClientRect();
      zoomToFocalPoint(
        Math.min(cam.maxScale, cam.fitScale * 2.05),
        e.clientX - rect.left,
        e.clientY - rect.top
      );
    }
  };

  const getSlotText = (spec: PlaqueSpec): string => {
    const m: MatchSlot | undefined = tournament.matches[spec.matchKey];
    if (!m) return '';
    return spec.side === 'A' ? m.slotA : m.slotB;
  };

  const isSlotWinner = (spec: PlaqueSpec): boolean => {
    const m = tournament.matches[spec.matchKey];
    return Boolean(m && m.winner === spec.side);
  };

  const isAwaitingOpponentSeat = (spec: PlaqueSpec): boolean => {
    return (
      spec.round === 'R64' &&
      spec.side === 'B' &&
      tournament.pendingMatchIndex === spec.matchIndex &&
      !getSlotText(spec)
    );
  };

  const roundLabelFor = (round: RoundKey): string => {
    switch (round) {
      case 'R64':
        return t.roundOf64;
      case 'R32':
        return t.roundOf32;
      case 'R16':
        return t.roundOf16;
      case 'QF':
        return t.quarterfinals;
      case 'SF':
        return t.semifinals;
      case 'FINAL':
        return t.grandFinal;
    }
  };

  const activeRoundMatches = useMemo(() => {
    const total = ROUND_MATCH_COUNTS[activeRound];
    const items: Array<{ index: number; matchKey: string; match: MatchSlot }> = [];
    for (let i = 0; i < total; i++) {
      const matchKey = makeMatchKey(activeRound, i);
      const m = tournament.matches[matchKey] ?? { slotA: '', slotB: '', winner: '' };
      items.push({ index: i, matchKey, match: m });
    }
    return items;
  }, [activeRound, tournament.matches]);

  return (
    <section
      id="tournament-arena"
      dir={t.dir}
      style={{ contain: 'layout style' }}
      className="relative w-full min-h-screen bg-[#020305] border-t border-white/15 py-8 px-2 sm:px-5"
    >
      {/* Top Arena Header & View Switch Controls */}
      <div className="max-w-[1600px] mx-auto mb-5 flex flex-wrap items-center justify-between gap-4 px-2">
        <div className="flex items-center gap-3.5 min-w-0">
          <NanoIconBadge variant="trophy" size="sm" />
          <ChampionshipLogo size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#FFF8E7] tracking-tight font-display">
                {t.arenaTitle}
              </h2>
              <span className="text-sm font-bold text-[#FFE184] tabular-western">
                {formatWesternNumber(filledCount)} / 64
              </span>
            </div>
            {locale !== 'ar' && (
              <p dir="rtl" className="text-xs font-bold text-[#F5C451] mt-0.5">
                بطولة دوري أبطال رمضان · النسخة الخامسة
              </p>
            )}
            <p className="text-xs text-[#A5B8D9] mt-0.5 flex items-center gap-2">
              {!isOwner && <Lock className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />}
              <span>{isOwner ? t.ownerAdvanceHint : t.visitorReadOnlyHint}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center p-1 rounded-xl bg-[#080B14] border border-[#F5C451]/38"
            role="group"
            aria-label="Bracket Layout"
          >
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'tree'
                  ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03]'
                  : 'text-[#D8B970] hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t.bracketTreeView}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('rounds')}
              className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'rounds'
                  ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03]'
                  : 'text-[#D8B970] hover:text-white'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>{t.bracketRoundView}</span>
            </button>
          </div>

          {viewMode === 'tree' && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080B14] border border-[#F5C451]/38">
              <button
                type="button"
                onClick={() => zoomToFocalPoint(camRef.current.tgtScale / 1.28)}
                title="-"
                aria-label="Zoom Out"
                className="w-8 h-8 rounded-lg hover:bg-[#141B2E] text-[#FFE184] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={resetCameraToFit}
                className="h-8 px-2.5 rounded-lg hover:bg-[#141B2E] text-xs font-bold text-[#FFE8A3] tabular-western transition-colors whitespace-nowrap cursor-pointer"
              >
                {t.zoomFit} · {formatWesternNumber(zoomPercent)}%
              </button>
              <button
                type="button"
                onClick={() => zoomToFocalPoint(camRef.current.tgtScale * 1.28)}
                title="+"
                aria-label="Zoom In"
                className="w-8 h-8 rounded-lg hover:bg-[#141B2E] text-[#FFE184] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          )}

          {isOwner && filledCount > 0 && (
            confirmingReset ? (
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#291018] border border-[#F43F5E]/50">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingReset(false);
                    onResetTournament();
                  }}
                  className="h-8 px-3 rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {t.confirmResetBracket}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="h-8 px-2.5 rounded-lg text-xs font-medium text-[#E2D4DC] hover:text-white whitespace-nowrap cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="h-10 px-3.5 rounded-xl bg-[#1A1016] hover:bg-[#2C1822] border border-[#F5C451]/30 text-xs font-semibold text-[#F8B4B4] hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.resetBracket}</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* MODE 1: Responsive Round-by-Round Cards */}
      {viewMode === 'rounds' && (
        <div
          style={{
            backgroundImage:
              'radial-gradient(ellipse 75% 48% at 50% 18%, rgba(220, 38, 38, 0.10) 0%, rgba(8, 11, 16, 0.96) 70%, #020305 100%)',
          }}
          className="max-w-[1320px] mx-auto rounded-2xl border border-white/25 p-4 sm:p-6 space-y-6 shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
        >
          <div className="flex items-center gap-2 overflow-x-auto royal-scroll pb-2">
            {ROUND_ORDER.map((r) => {
              const active = activeRound === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setActiveRound(r)}
                  className={`h-11 px-4 rounded-full text-xs sm:text-sm font-bold border-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-gradient-to-b from-[#FFE58F] via-[#F5C451] to-[#C6811E] border-[#FFF5C8] text-[#1A0E03] shadow-[0_6px_18px_rgba(245,196,81,0.38)]'
                      : 'bg-[#080B14] border-white/30 text-[#E5E7EB] hover:border-white hover:text-white'
                  }`}
                >
                  {roundLabelFor(r)}
                </button>
              );
            })}
          </div>

          {(activeRound === 'FINAL' || tournament.champion) && (
            <div className="flex justify-center py-2">
              <BottomChampionshipCrest
                winnerLabel={t.winnerHeading}
                championName={tournament.champion}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {activeRoundMatches.map(({ index, matchKey, match }) => {
              const awaitingB =
                activeRound === 'R64' &&
                tournament.pendingMatchIndex === index &&
                !match.slotB;
              const groupLetter =
                activeRound === 'R64'
                  ? String.fromCharCode(65 + Math.floor(index / 4))
                  : null;

              const renderSeatButton = (side: SeatSide, name: string, awaiting: boolean) => {
                const winner = match.winner === side;
                const canAdvance = isOwner && Boolean(name);
                const isArabic = containsArabic(name);
                const seatDomKey = activeRound === 'R64' ? makeSeatDomKey(index, side) : undefined;
                const seatRank =
                  seatDomKey && rankBySeatKey && rankBySeatKey[seatDomKey] !== undefined
                    ? rankBySeatKey[seatDomKey]
                    : name && rankByName
                      ? rankByName[normalizeNameKey(name)]
                      : undefined;
                const justLanded = Boolean(seatDomKey && recentlyLandedSeatKey === seatDomKey);

                return (
                  <button
                    key={side}
                    type="button"
                    ref={seatDomKey ? (el) => registerSeatElement(seatDomKey, el) : undefined}
                    disabled={!canAdvance}
                    onClick={() => {
                      if (canAdvance) onAdvanceWinner(matchKey, side);
                    }}
                    className={`w-full min-h-[44px] px-3 py-1.5 rounded-full border-2 text-start flex items-center justify-between gap-2 transition-all ${
                      winner
                        ? 'bg-gradient-to-b from-[#FFF3BC] via-[#F2C34E] to-[#C7851B] border-white text-[#1A0D02] shadow-[0_0_16px_rgba(245,196,81,0.4)]'
                        : name
                          ? 'bg-[#090B10] border-white text-white hover:bg-[#141824]'
                          : awaiting
                            ? 'bg-[#171923] border-[#FFE082] text-[#FFE184]'
                            : 'bg-[#050608] border-white/50 text-white/45'
                    } ${canAdvance ? 'cursor-pointer' : 'cursor-default'} ${
                      justLanded ? 'seat-land-flash' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                          winner
                            ? 'bg-[#5E3704] border-[#FFF3BA] text-[#FFE899]'
                            : 'bg-[#05070B] border-white/75 text-white/85'
                        }`}
                      >
                        <User className="w-3.5 h-3.5" />
                      </span>
                      {seatRank !== undefined && (
                        <PowerRankBadge rank={seatRank} normalLabel={t.normalTierShort} />
                      )}
                      <span
                        dir={isArabic ? 'rtl' : 'ltr'}
                        className="text-sm font-bold truncate"
                      >
                        {name || (awaiting ? `${t.vsLabel} ?` : '—')}
                      </span>
                    </span>
                    {winner && <Crown className="w-4 h-4 text-[#5E3704] shrink-0 mr-1" />}
                  </button>
                );
              };

              return (
                <div
                  key={matchKey}
                  className="rounded-2xl bg-[#07090E] border border-white/20 p-3.5 space-y-2 shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-white/80 px-1">
                    <span className="tabular-western">
                      {t.matchLabel} #{formatWesternNumber(index + 1)}
                    </span>
                    {groupLetter && (
                      <span
                        dir="ltr"
                        className="px-2 py-0.5 rounded bg-[#DC2626]/20 border border-[#EF4444]/65 text-[10px] font-extrabold text-white tracking-wider"
                      >
                        GROUP {groupLetter}
                      </span>
                    )}
                  </div>
                  {renderSeatButton('A', match.slotA, false)}
                  {renderSeatButton('B', match.slotB, awaitingB)}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODE 2: Full Symmetrical 8-Group 64-Participant Championship Bracket with 120fps Pan & Zoom */}
      {viewMode === 'tree' && (
        <div className="relative w-full max-w-[1616px] mx-auto">
          <div
            ref={containerRef}
            dir="ltr"
            onPointerDownCapture={handlePointerDownCapture}
            onPointerMoveCapture={handlePointerMoveCapture}
            onPointerUpCapture={handlePointerUpOrCancel}
            onPointerCancelCapture={handlePointerUpOrCancel}
            onClickCapture={handleClickCapture}
            onDoubleClick={handleDoubleClick}
            style={{
              height: viewportDims.h,
              touchAction: isZoomedIn ? 'none' : 'pan-y pinch-zoom',
              contain: 'layout style paint',
            }}
            className={`relative w-full rounded-2xl overflow-hidden border border-white/30 bg-[#020305] shadow-[0_28px_80px_rgba(0,0,0,0.85)] select-none ${
              isZoomedIn
                ? isDraggingUI
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : 'cursor-default'
            }`}
          >
            {/* Floating Broadcast Placement Callout Banner (NO # prefix) */}
            {spotlightMeta && spotlightMeta.name && (
              <div
                dir={t.dir}
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute top-3.5 left-1/2 z-50 max-w-[92%] spotlight-banner-in"
              >
                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 px-4 py-2 rounded-2xl bg-[#0B0904]/95 border-2 border-[#FFE184] shadow-[0_12px_36px_rgba(0,0,0,0.85),0_0_28px_rgba(245,196,81,0.52)]">
                  {typeof spotlightMeta.rank === 'number' && (
                    <PowerRankBadge rank={spotlightMeta.rank} normalLabel={t.normalTierShort} />
                  )}
                  <span
                    dir={containsArabic(spotlightMeta.name) ? 'rtl' : 'ltr'}
                    className="text-sm sm:text-base font-black text-[#FFF8E7] tracking-tight truncate max-w-[220px] sm:max-w-[300px]"
                  >
                    {spotlightMeta.name}
                  </span>
                  <span className="h-4 w-px bg-[#FFE184]/40 hidden sm:inline-block" aria-hidden="true" />
                  <span className="px-2.5 py-0.5 rounded-lg bg-gradient-to-b from-[#FFE596] to-[#C88416] text-[#1A0D02] text-xs font-black tracking-wide whitespace-nowrap">
                    {t.groupLabel} {spotlightMeta.groupLetter}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-[#1A2234] border border-[#FFE184]/45 text-[#FFE8A3] text-xs font-extrabold tabular-western whitespace-nowrap">
                    {t.matchLabel} {formatWesternNumber(spotlightMeta.matchNumber)}
                  </span>
                </div>
              </div>
            )}
            <div
              ref={stageTransformRef}
              style={{
                width: CANVAS_W,
                height: CANVAS_H,
                transformOrigin: 'top left',
                willChange: 'transform',
              }}
              className="relative"
            >
              {/* Layer 0: Pitch-Black Geometric Backdrop & 8 Crimson Group Enclosures */}
              <GroupBracketBackdropSvg />

              {/* Layer 1: Crisp White Bracket Connectors & Circular Junction Nodes */}
              <svg
                width={CANVAS_W}
                height={CANVAS_H}
                viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                className="absolute inset-0 pointer-events-none z-10"
                aria-hidden="true"
              >
                {BRACKET_GEOMETRY.connectors.map((c) => {
                  const m = tournament.matches[c.matchId];
                  const isActive = Boolean(m && (m.winner || (m.slotA && m.slotB)));
                  return (
                    <g key={c.id}>
                      {(c.bright || isActive) && (
                        <path
                          d={c.d}
                          fill="none"
                          stroke={isActive ? '#F5C451' : '#FFFFFF'}
                          strokeWidth={c.bright ? 6 : 4.5}
                          strokeOpacity={c.bright ? 0.25 : 0.24}
                          strokeLinejoin="miter"
                        />
                      )}
                      <path
                        d={c.d}
                        fill="none"
                        stroke={isActive ? '#FFE082' : '#FFFFFF'}
                        strokeWidth={c.bright ? 2.6 : 2}
                        strokeOpacity={isActive ? 1 : 0.96}
                        strokeLinejoin="miter"
                      />
                      {c.nodeX !== undefined && c.nodeY !== undefined && (
                        <circle
                          cx={c.nodeX}
                          cy={c.nodeY}
                          r={c.bright ? 5.2 : 3.7}
                          fill={isActive ? '#FFE082' : '#FFFFFF'}
                        />
                      )}
                    </g>
                  );
                })}
                {spotlightGroupIdx !== null && GROUP_FRAMES[spotlightGroupIdx] && (() => {
                  const frame = GROUP_FRAMES[spotlightGroupIdx];
                  const isLeftWing = frame.wing === 'left';
                  const gx = isLeftWing ? 18 : 1388;
                  const gw = 194;
                  const gy = frame.topY - 8;
                  const gh = frame.botY - frame.topY + 16;
                  const badgeX = isLeftWing ? 74 : 1396;
                  const badgeW = 128;
                  const badgeY = gy - 14;
                  return (
                    <g className="group-spotlight-pulse">
                      <rect
                        x={gx}
                        y={gy}
                        width={gw}
                        height={gh}
                        rx={14}
                        fill="rgba(245, 196, 81, 0.11)"
                        stroke="#F5C451"
                        strokeWidth={12}
                        strokeOpacity={0.28}
                      />
                      <rect
                        x={gx}
                        y={gy}
                        width={gw}
                        height={gh}
                        rx={14}
                        fill="none"
                        stroke="#FFF3B8"
                        strokeWidth={3.6}
                      />
                      <rect
                        x={badgeX}
                        y={badgeY}
                        width={badgeW}
                        height={24}
                        rx={8}
                        fill="#1A1203"
                        stroke="#FFE184"
                        strokeWidth={2}
                      />
                      <text
                        x={badgeX + badgeW / 2}
                        y={badgeY + 16}
                        textAnchor="middle"
                        fill="#FFF3B8"
                        fontSize="12"
                        fontWeight="900"
                        letterSpacing="0.8"
                      >
                        {`${t.groupLabel} ${frame.letter}`}
                      </text>
                    </g>
                  );
                })()}
              </svg>

              {/* Layer 2: Top Center Official (5) Lion Starburst Crest & Ramadan Champions League Wordmark */}
              <div
                style={{ left: CANVAS_W / 2 - 135, top: 18, width: 270 }}
                className="absolute z-20 flex justify-center"
              >
                <TopChampionshipCrest />
              </div>

              {/* Layer 3: Bottom Center Matching (5) Lion Crest & Optional Champion Plaque */}
              <div
                style={{ left: CANVAS_W / 2 - 125, top: 734, width: 250 }}
                className="absolute z-20 flex justify-center"
              >
                <BottomChampionshipCrest
                  winnerLabel={t.winnerHeading}
                  championName={tournament.champion}
                />
              </div>

              {/* Layer 4: All 126 Crisp White-Outlined Capsule Plaques */}
              {BRACKET_GEOMETRY.plaques.map((spec) => {
                const name = getSlotText(spec);
                const winner = isSlotWinner(spec);
                const awaiting = isAwaitingOpponentSeat(spec);
                const isIncoming = Boolean(
                  spec.seatDomKey && incomingSeatKey === spec.seatDomKey
                );
                const isJustLanded = Boolean(
                  spec.seatDomKey && recentlyLandedSeatKey === spec.seatDomKey
                );
                const isSpotlightSeat = Boolean(
                  spec.seatDomKey && spotlightSeatKey === spec.seatDomKey
                );
                const isFinal = spec.round === 'FINAL';
                const isR64 = spec.round === 'R64';
                const plaqueGroupIdx = isR64 ? Math.floor(spec.matchIndex / 4) : -1;
                const isDimmedBySpotlight =
                  spotlightGroupIdx !== null && plaqueGroupIdx !== spotlightGroupIdx;
                const displayName = isIncoming ? '' : name;
                const isArabic = containsArabic(displayName);
                const canAdvance = isOwner && Boolean(displayName);

                const seatNumber = isR64
                  ? spec.matchIndex * 2 + (spec.side === 'A' ? 1 : 2)
                  : null;
                const slotRank =
                  !isIncoming &&
                  spec.seatDomKey &&
                  rankBySeatKey &&
                  rankBySeatKey[spec.seatDomKey] !== undefined
                    ? rankBySeatKey[spec.seatDomKey]
                    : displayName && rankByName
                      ? rankByName[normalizeNameKey(displayName)]
                      : undefined;

                const baseSurface = isIncoming
                  ? 'bg-[#211A09] border-[#FFE184] border-dashed text-[#FFE184] shadow-[0_0_20px_rgba(255,225,132,0.58)]'
                  : winner
                    ? 'bg-gradient-to-b from-[#FFF3BA] via-[#F4C24D] to-[#C27D16] border-[#FFFFFF] text-[#1A0D02] shadow-[0_0_16px_rgba(245,196,81,0.52)]'
                    : displayName
                      ? isSpotlightSeat || isJustLanded
                        ? 'bg-[#211805] border-[#FFF7CC] border-[2.6px] text-[#FFFFFF] shadow-[0_0_24px_rgba(255,233,148,0.95),0_0_54px_rgba(245,196,81,0.72),inset_0_0_12px_rgba(255,225,132,0.35)]'
                        : 'bg-[#090B10] border-[#FFFFFF] text-[#FFFFFF] shadow-[0_2px_10px_rgba(0,0,0,0.9)]'
                      : awaiting
                        ? 'bg-[#171B26] border-[#FFE082] text-[#FFE082] shadow-[0_0_12px_rgba(255,224,130,0.35)]'
                        : 'bg-[#040508] border-[#F8FAFC] text-[#FFFFFF]/40';

                return (
                  <div key={spec.id} className="contents">
                    {(isSpotlightSeat || isJustLanded || isIncoming) && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: spec.x - 10,
                          top: spec.y - spec.h / 2 - 8,
                          width: spec.w + 20,
                          height: spec.h + 16,
                          background:
                            'radial-gradient(ellipse at center, rgba(255,236,158,0.78) 0%, rgba(245,196,81,0.42) 48%, rgba(245,196,81,0) 76%)',
                        }}
                        className="absolute z-[24] rounded-full pointer-events-none seat-radiant-aura"
                      />
                    )}
                    {isIncoming && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: spec.x,
                          top: spec.y - spec.h / 2,
                          width: spec.w,
                          height: spec.h,
                        }}
                        className="absolute z-[25] rounded-full border-2 border-[#FFE184] pointer-events-none seat-target-beacon shadow-[0_0_24px_rgba(245,196,81,0.9)]"
                      />
                    )}
                    {isJustLanded && (
                      <>
                        <div
                          aria-hidden="true"
                          style={{
                            left: spec.x,
                            top: spec.y - spec.h / 2,
                            width: spec.w,
                            height: spec.h,
                          }}
                          className="absolute z-[28] rounded-full border-[2.5px] border-[#FFF5C0] pointer-events-none seat-impact-wave shadow-[0_0_28px_rgba(245,196,81,0.95)]"
                        />
                        <div
                          aria-hidden="true"
                          style={{
                            left: spec.x,
                            top: spec.y - spec.h / 2,
                            width: spec.w,
                            height: spec.h,
                          }}
                          className="absolute z-[27] rounded-full border-[2px] border-[#F5C451] pointer-events-none seat-impact-wave-outer shadow-[0_0_32px_rgba(245,196,81,0.75)]"
                        />
                      </>
                    )}
                    <button
                      type="button"
                      ref={
                        spec.seatDomKey
                          ? (el) => registerSeatElement(spec.seatDomKey!, el)
                          : undefined
                      }
                      disabled={!canAdvance}
                      onClick={() => {
                        if (canAdvance) {
                          onAdvanceWinner(spec.matchKey, spec.side);
                        }
                      }}
                      title={
                        displayName
                          ? `${
                              slotRank !== undefined && slotRank <= 8
                                ? 'RANK 1 · '
                                : slotRank !== undefined && slotRank <= 16
                                  ? 'RANK 2 · '
                                  : slotRank !== undefined && slotRank <= 24
                                    ? 'RANK 3 · '
                                    : ''
                            }${displayName}${isOwner ? ` — ${t.ownerAdvanceHint}` : ''}`
                          : isR64
                            ? `${t.matchLabel} #${formatWesternNumber(spec.matchIndex + 1)} (${spec.side})`
                            : undefined
                      }
                      style={{
                        left: spec.x,
                        top: spec.y - spec.h / 2,
                        width: spec.w,
                        height: spec.h,
                      }}
                      className={`absolute z-20 rounded-full border-[1.9px] flex items-center overflow-hidden transition-[transform,opacity,border-color,box-shadow] duration-300 px-1.5 gap-1 ${baseSurface} ${
                        canAdvance
                          ? 'cursor-pointer hover:brightness-110 hover:scale-[1.03]'
                          : 'cursor-default'
                      } ${isDimmedBySpotlight ? 'opacity-30' : 'opacity-100'} ${
                        isJustLanded ? 'seat-land-flash z-40' : ''
                      } ${isSpotlightSeat ? 'scale-[1.08] z-40' : isIncoming ? 'z-30' : ''}`}
                    >
                      {slotRank !== undefined && (
                        <PowerRankBadge rank={slotRank} variant="compact" inverse={winner} />
                      )}
                      <span
                        dir={isArabic ? 'rtl' : 'ltr'}
                        className={`truncate flex-1 text-center leading-none ${
                          isFinal
                            ? 'text-[13px] font-extrabold'
                            : isR64
                              ? 'text-[10px] font-bold'
                              : 'text-[10.5px] font-bold'
                        }`}
                      >
                        {displayName ||
                          (isIncoming
                            ? '•••'
                            : awaiting
                              ? `${t.vsLabel} ?`
                              : seatNumber !== null
                                ? formatWesternNumber(seatNumber)
                                : '')}
                      </span>

                      {winner && (
                        <Crown
                          className={`shrink-0 ${
                            isFinal ? 'w-4 h-4 text-[#5E3704]' : 'w-2.5 h-2.5 text-[#5E3704]'
                          }`}
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Royal Camera Navigation & Smooth Zoom Control Bar */}
          <div
            dir={t.dir}
            className="mt-3.5 px-3.5 py-2.5 rounded-xl bg-[#07090F]/95 border border-white/25 shadow-[0_14px_36px_rgba(0,0,0,0.72)] flex flex-wrap items-center justify-between gap-3"
          >
            {/* Quick Focus Region Jumpers */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  clearSpotlightAndAutoReset();
                  focusWorldRegion(310, 570, 1.95);
                }}
                className="h-8 px-3 rounded-lg bg-[#0E121B] hover:bg-[#171E2E] border border-white/20 text-xs font-bold text-[#F3F4F6] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.leftWing}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearSpotlightAndAutoReset();
                  focusWorldRegion(800, 565, 1.75);
                }}
                className="h-8 px-3 rounded-lg bg-[#0E121B] hover:bg-[#171E2E] border border-white/20 text-xs font-bold text-[#F3F4F6] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.finalists}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearSpotlightAndAutoReset();
                  focusWorldRegion(1290, 570, 1.95);
                }}
                className="h-8 px-3 rounded-lg bg-[#0E121B] hover:bg-[#171E2E] border border-white/20 text-xs font-bold text-[#F3F4F6] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.rightWing}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearSpotlightAndAutoReset();
                  resetCameraToFit();
                }}
                className={`h-8 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  !isZoomedIn
                    ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] border-[#FFF3C4] text-[#1A0E03]'
                    : 'bg-[#0E121B] hover:bg-[#171E2E] border-white/30 text-[#FFE184]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{t.resetViewLabel}</span>
              </button>
            </div>

            {/* Pan/Zoom Gesture Hint */}
            <div className="hidden xl:flex items-center gap-2 text-[11px] font-medium text-[#9BB0CE]">
              <Move className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />
              <span>{t.panZoomHint}</span>
            </div>

            {/* Precision Continuous Zoom Slider + Stepper */}
            <div className="flex items-center gap-2 ms-auto" dir="ltr">
              <button
                type="button"
                onClick={() => {
                  clearSpotlightAndAutoReset();
                  zoomToFocalPoint(camRef.current.tgtScale / 1.25);
                }}
                aria-label="Zoom Out"
                className="w-8 h-8 rounded-lg bg-[#0E1322] hover:bg-[#182038] border border-[#E2B24E]/30 text-[#FFE184] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={100}
                max={320}
                step={5}
                value={Math.min(320, Math.max(100, zoomPercent))}
                onChange={(e) => {
                  clearSpotlightAndAutoReset();
                  const pct = Number(e.target.value);
                  zoomToFocalPoint(camRef.current.fitScale * (pct / 100));
                }}
                aria-label={t.zoomFit}
                className="w-24 sm:w-32 accent-[#F5C451] cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  clearSpotlightAndAutoReset();
                  zoomToFocalPoint(camRef.current.tgtScale * 1.25);
                }}
                aria-label="Zoom In"
                className="w-8 h-8 rounded-lg bg-[#0E1322] hover:bg-[#182038] border border-[#E2B24E]/30 text-[#FFE184] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-[46px] text-end text-xs font-extrabold text-[#FFE8A3] tabular-western">
                {formatWesternNumber(zoomPercent)}%
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
    }
  )
);
