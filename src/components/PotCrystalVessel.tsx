import { useId } from 'react';
import type { PotNumber } from '../types';

export interface PotCrystalVesselProps {
  pot: PotNumber;
  remainingPapers: number; // 0..8 undrawn slips inside this vessel
  active: boolean;
  done: boolean;
  locked?: boolean;
  interactive?: boolean;
  size?: 'showcase' | 'compact';
  onClick?: () => void;
  ariaLabel?: string;
}

interface VesselPalette {
  rimStroke: string;
  rimHighlight: string;
  glassTop: string;
  glassMid: string;
  glassDeep: string;
  pedestalMain: string;
  pedestalDark: string;
  glowRgba: string;
  metalAccent: string;
  vesselNameEn: string;
  vesselNameAr: string;
}

export const POT_VESSEL_PALETTES: Record<PotNumber, VesselPalette> = {
  1: {
    rimStroke: '#FFE89E',
    rimHighlight: '#FFFDF2',
    glassTop: 'rgba(255, 232, 158, 0.24)',
    glassMid: 'rgba(245, 196, 81, 0.14)',
    glassDeep: 'rgba(138, 92, 16, 0.28)',
    pedestalMain: '#E5B44B',
    pedestalDark: '#6A440B',
    glowRgba: 'rgba(245, 196, 81, 0.34)',
    metalAccent: '#FFE184',
    vesselNameEn: 'Imperial Crown Chalice',
    vesselNameAr: 'الكأس الملكي الإمبراطوري',
  },
  2: {
    rimStroke: '#FCA5A5',
    rimHighlight: '#FFF1F2',
    glassTop: 'rgba(252, 165, 165, 0.22)',
    glassMid: 'rgba(239, 68, 68, 0.15)',
    glassDeep: 'rgba(127, 29, 29, 0.30)',
    pedestalMain: '#DC4C4C',
    pedestalDark: '#591418',
    glowRgba: 'rgba(239, 68, 68, 0.32)',
    metalAccent: '#F87171',
    vesselNameEn: 'Crimson Tulip Urn',
    vesselNameAr: 'وعاء التوليب الياقوتي',
  },
  3: {
    rimStroke: '#93C5FD',
    rimHighlight: '#EFF6FF',
    glassTop: 'rgba(147, 197, 253, 0.24)',
    glassMid: 'rgba(59, 130, 246, 0.15)',
    glassDeep: 'rgba(30, 58, 138, 0.32)',
    pedestalMain: '#60A5FA',
    pedestalDark: '#172554',
    glowRgba: 'rgba(59, 130, 246, 0.32)',
    metalAccent: '#93C5FD',
    vesselNameEn: 'Sapphire Prism Amphora',
    vesselNameAr: 'أمفورة الياقوت الأزرق',
  },
  4: {
    rimStroke: '#6EE7B7',
    rimHighlight: '#ECFDF5',
    glassTop: 'rgba(110, 231, 183, 0.22)',
    glassMid: 'rgba(16, 185, 129, 0.14)',
    glassDeep: 'rgba(6, 78, 59, 0.30)',
    pedestalMain: '#34D399',
    pedestalDark: '#064E3B',
    glowRgba: 'rgba(16, 185, 129, 0.30)',
    metalAccent: '#6EE7B7',
    vesselNameEn: 'Emerald Octagon Vessel',
    vesselNameAr: 'الوعاء الزمردي الثماني',
  },
  5: {
    rimStroke: '#D8B4FE',
    rimHighlight: '#FAF5FF',
    glassTop: 'rgba(216, 180, 254, 0.22)',
    glassMid: 'rgba(168, 85, 247, 0.14)',
    glassDeep: 'rgba(88, 28, 135, 0.30)',
    pedestalMain: '#C084FC',
    pedestalDark: '#3B0764',
    glowRgba: 'rgba(168, 85, 247, 0.30)',
    metalAccent: '#D8B4FE',
    vesselNameEn: 'Amethyst Lotus Goblet',
    vesselNameAr: 'كأس اللوتس الأرجواني',
  },
  6: {
    rimStroke: '#67E8F9',
    rimHighlight: '#ECFEFF',
    glassTop: 'rgba(103, 232, 249, 0.24)',
    glassMid: 'rgba(6, 182, 212, 0.14)',
    glassDeep: 'rgba(22, 78, 99, 0.32)',
    pedestalMain: '#22D3EE',
    pedestalDark: '#083344',
    glowRgba: 'rgba(34, 211, 238, 0.30)',
    metalAccent: '#67E8F9',
    vesselNameEn: 'Aquamarine Spiral Sphere',
    vesselNameAr: 'كرة الكريستال المائية',
  },
  7: {
    rimStroke: '#FDBA74',
    rimHighlight: '#FFF7ED',
    glassTop: 'rgba(253, 186, 116, 0.20)',
    glassMid: 'rgba(249, 115, 22, 0.13)',
    glassDeep: 'rgba(124, 45, 18, 0.30)',
    pedestalMain: '#FB923C',
    pedestalDark: '#431407',
    glowRgba: 'rgba(249, 115, 22, 0.28)',
    metalAccent: '#FDBA74',
    vesselNameEn: 'Amber Smoke Decanter',
    vesselNameAr: 'وعاء الكهرمان الدخاني',
  },
  8: {
    rimStroke: '#E2E8F0',
    rimHighlight: '#FFFFFF',
    glassTop: 'rgba(226, 232, 240, 0.24)',
    glassMid: 'rgba(148, 163, 184, 0.15)',
    glassDeep: 'rgba(51, 65, 85, 0.32)',
    pedestalMain: '#CBD5E1',
    pedestalDark: '#1E293B',
    glowRgba: 'rgba(226, 232, 240, 0.26)',
    metalAccent: '#F1F5F9',
    vesselNameEn: 'Pearl Frost Ceremonial Bowl',
    vesselNameAr: 'وعاء الكريستال الجليدي',
  },
};

/**
 *Deterministic positions for up to 8 crumpled/folded parchment slips resting inside a bowl cavity.
 */
const SLIP_LAYOUTS = [
  { cx: 74, cy: 106, rot: -26, w: 20, h: 12 },
  { cx: 102, cy: 112, rot: 19, w: 22, h: 13 },
  { cx: 128, cy: 105, rot: -14, w: 20, h: 12 },
  { cx: 88, cy: 96, rot: 34, w: 19, h: 11 },
  { cx: 114, cy: 97, rot: -32, w: 21, h: 12 },
  { cx: 66, cy: 91, rot: 12, w: 18, h: 11 },
  { cx: 134, cy: 92, rot: -21, w: 19, h: 11 },
  { cx: 100, cy: 84, rot: 8, w: 22, h: 12 },
] as const;

function CrumpledDrawSlips({
  count,
  accent,
  offsetY = 0,
}: {
  count: number;
  accent: string;
  offsetY?: number;
}) {
  const visibleCount = Math.max(0, Math.min(8, count));
  if (visibleCount === 0) return null;

  return (
    <g>
      {SLIP_LAYOUTS.slice(0, visibleCount).map((slip, idx) => {
        const cy = slip.cy + offsetY;
        const hw = slip.w / 2;
        const hh = slip.h / 2;
        return (
          <g
            key={idx}
            transform={`translate(${slip.cx} ${cy}) rotate(${slip.rot})`}
          >
            {/* Soft contact shadow */}
            <ellipse cx="0" cy={hh + 1.5} rx={hw * 0.9} ry="2.2" fill="rgba(0,0,0,0.42)" />
            {/* Crumpled diamond/folded parchment polygon */}
            <polygon
              points={`${-hw},${-hh + 2} ${-hw * 0.3},${-hh - 1.5} ${hw * 0.45},${-hh + 1} ${hw},${-hh * 0.2} ${hw * 0.75},${hh} ${-hw * 0.2},${hh + 1.5} ${-hw * 0.9},${hh * 0.55}`}
              fill="#F8EDD2"
              stroke="#C99A3B"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* Inner paper fold crease */}
            <path
              d={`M ${-hw * 0.65} ${-hh * 0.25} L ${0} ${hh * 0.2} L ${hw * 0.68} ${-hh * 0.3}`}
              fill="none"
              stroke="#B8872E"
              strokeWidth="0.75"
              opacity="0.75"
            />
            {/* Micro seal highlight */}
            <circle cx={hw * 0.25} cy={0} r="1.35" fill={accent} opacity="0.85" />
          </g>
        );
      })}
    </g>
  );
}

/**
 * 8 individually sculpted, high-craft crystal & glass draw vessels (Pot 1..Pot 8).
 * Each pot features a distinct silhouette, crystal cut geometry, metallic mount, pedestal,
 * optical glass refraction, and real crumpled parchment slips resting inside.
 */
export function PotCrystalVessel({
  pot,
  remainingPapers,
  active,
  done,
  locked = false,
  interactive = false,
  size = 'showcase',
  onClick,
  ariaLabel,
}: PotCrystalVesselProps) {
  const reactId = useId();
  const pal = POT_VESSEL_PALETTES[pot];
  const rim = done ? '#34D399' : pal.rimStroke;
  const glow = done ? 'rgba(52, 211, 153, 0.30)' : pal.glowRgba;
  const uid = `pot-vessel-${pot}-${reactId}`;

  const vesselSvg = (
    <svg
      viewBox="0 0 200 180"
      className={size === 'showcase' ? 'w-full h-[156px] sm:h-[168px]' : 'w-12 h-11'}
      aria-hidden="true"
    >
      <defs>
        {/* Radial stage spotlight behind glass body */}
        <radialGradient id={`${uid}-spot`} cx="50%" cy="48%" r="48%">
          <stop offset="0%" stopColor={glow} />
          <stop offset="65%" stopColor="rgba(10, 15, 30, 0.14)" />
          <stop offset="100%" stopColor="rgba(4, 6, 13, 0)" />
        </radialGradient>

        {/* Translucent glass body gradient */}
        <linearGradient id={`${uid}-glass`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.glassTop} />
          <stop offset="48%" stopColor={pal.glassMid} />
          <stop offset="100%" stopColor={pal.glassDeep} />
        </linearGradient>

        {/* Specular glass reflection sweep */}
        <linearGradient id={`${uid}-shine`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.62)" />
          <stop offset="45%" stopColor="rgba(255,255,255,0.12)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
        </linearGradient>

        {/* Metallic pedestal gradient */}
        <linearGradient id={`${uid}-metal`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={pal.pedestalDark} />
          <stop offset="35%" stopColor={pal.pedestalMain} />
          <stop offset="52%" stopColor={pal.rimHighlight} />
          <stop offset="72%" stopColor={pal.pedestalMain} />
          <stop offset="100%" stopColor={pal.pedestalDark} />
        </linearGradient>
      </defs>

      {/* Subtle ambient light focus under and behind vessel */}
      <ellipse cx="100" cy="96" rx="82" ry="62" fill={`url(#${uid}-spot)`} />
      <ellipse cx="100" cy="160" rx="58" ry="10" fill={glow} opacity={active ? 0.9 : 0.45} />

      {/* ================================================================
          POT 1: ROYAL IMPERIAL CHALICE (Wide Fluted Crown-Cut Gold Crystal)
         ================================================================ */}
      {pot === 1 && (
        <g>
          {/* Stepped imperial plinth & stem */}
          <path d="M 60 158 L 72 146 H 128 L 140 158 Z" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.2" />
          <rect x="86" y="130" width="28" height="16" rx="4" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.1" />
          <ellipse cx="100" cy="132" rx="22" ry="4.5" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />

          {/* Back glass chamber + rear bevel rim */}
          <ellipse cx="100" cy="46" rx="58" ry="13" fill="rgba(255,232,158,0.10)" stroke={rim} strokeWidth="1.4" />
          <path
            d="M 42 46 C 42 98 64 130 100 130 C 136 130 158 98 158 46 Z"
            fill={`url(#${uid}-glass)`}
          />

          {/* Folded slips resting inside crystal chalice */}
          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} />

          {/* Faceted diamond crystal ribs & front specular highlights */}
          <path
            d="M 42 46 C 42 98 64 130 100 130 C 136 130 158 98 158 46"
            fill="none"
            stroke={rim}
            strokeWidth="2"
          />
          <path d="M 62 54 C 66 94 78 118 100 128" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
          <path d="M 138 54 C 134 94 122 118 100 128" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
          <path d="M 54 60 C 56 84 64 102 74 113" fill="none" stroke={`url(#${uid}-shine)`} strokeWidth="5" strokeLinecap="round" />
          {/* Crown laurel rim */}
          <path d="M 42 46 A 58 13 0 0 0 158 46" fill="none" stroke={pal.rimHighlight} strokeWidth="2.4" />
          <circle cx="100" cy="59" r="3.2" fill={pal.rimHighlight} stroke={pal.pedestalDark} strokeWidth="0.9" />
        </g>
      )}

      {/* ================================================================
          POT 2: CRIMSON TULIP URN (Twin Sculpted Handles & Flared Lip)
         ================================================================ */}
      {pot === 2 && (
        <g>
          {/* Twin ornate glass/bronze side handles */}
          <path d="M 50 58 C 28 58 26 94 49 98" fill="none" stroke={`url(#${uid}-metal)`} strokeWidth="4" strokeLinecap="round" />
          <path d="M 150 58 C 172 58 174 94 151 98" fill="none" stroke={`url(#${uid}-metal)`} strokeWidth="4" strokeLinecap="round" />

          {/* Pedestal foot */}
          <path d="M 66 158 C 72 146 82 142 100 142 C 118 142 128 146 134 158 Z" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.1" />
          <path d="M 91 124 L 87 143 H 113 L 109 124 Z" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />

          {/* Tulip urn back silhouette */}
          <ellipse cx="100" cy="40" rx="49" ry="11" fill="rgba(252,165,165,0.10)" stroke={rim} strokeWidth="1.4" />
          <path
            d="M 51 40 C 56 60 44 82 52 102 C 60 120 80 128 100 128 C 120 128 140 120 148 102 C 156 82 144 60 149 40 Z"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} offsetY={-2} />

          {/* Vertical prism ribs + front crystal contours */}
          <path
            d="M 51 40 C 56 60 44 82 52 102 C 60 120 80 128 100 128 C 120 128 140 120 148 102 C 156 82 144 60 149 40"
            fill="none"
            stroke={rim}
            strokeWidth="2"
          />
          <path d="M 76 50 C 74 78 78 106 90 124" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.2" />
          <path d="M 100 51 V 126" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
          <path d="M 124 50 C 126 78 122 106 110 124" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.2" />
          <path d="M 59 54 C 55 76 57 95 65 109" fill="none" stroke={`url(#${uid}-shine)`} strokeWidth="4.2" strokeLinecap="round" />
          <path d="M 51 40 A 49 11 0 0 0 149 40" fill="none" stroke={pal.rimHighlight} strokeWidth="2.3" />
        </g>
      )}

      {/* ================================================================
          POT 3: SAPPHIRE PRISM AMPHORA (Diamond Cross-Cut Lattice & Collar)
         ================================================================ */}
      {pot === 3 && (
        <g>
          {/* Silver/Sapphire architectural ring pedestal */}
          <ellipse cx="100" cy="154" rx="34" ry="6" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.2" />
          <rect x="88" y="132" width="24" height="20" rx="3" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />

          {/* Amphora rim & curved body */}
          <ellipse cx="100" cy="42" rx="44" ry="10.5" fill="rgba(147,197,253,0.12)" stroke={rim} strokeWidth="1.5" />
          <path
            d="M 56 42 L 50 56 C 38 78 44 108 66 123 C 77 130 88 134 100 134 C 112 134 123 130 134 123 C 156 108 162 78 150 56 L 144 42 Z"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} offsetY={-1} />

          {/* Diamond facet lattice etched across crystal surface */}
          <g stroke="rgba(255,255,255,0.20)" strokeWidth="1" fill="none">
            <path d="M 54 74 L 78 98 L 100 72 L 122 98 L 146 74" />
            <path d="M 56 98 L 80 74 L 100 100 L 120 74 L 144 98" />
          </g>
          <path
            d="M 56 42 L 50 56 C 38 78 44 108 66 123 C 77 130 88 134 100 134 C 112 134 123 130 134 123 C 156 108 162 78 150 56 L 144 42"
            fill="none"
            stroke={rim}
            strokeWidth="2"
          />
          {/* Platinum neck collar ring */}
          <path d="M 50 56 Q 100 64 150 56" fill="none" stroke={`url(#${uid}-metal)`} strokeWidth="3.5" />
          <path d="M 56 42 A 44 10.5 0 0 0 144 42" fill="none" stroke={pal.rimHighlight} strokeWidth="2.2" />
          <path d="M 54 66 C 48 84 52 103 65 114" fill="none" stroke={`url(#${uid}-shine)`} strokeWidth="4.5" strokeLinecap="round" />
        </g>
      )}

      {/* ================================================================
          POT 4: EMERALD OCTAGON VESSEL (Sharp Geometric Crystal Facets)
         ================================================================ */}
      {pot === 4 && (
        <g>
          {/* Heavy stepped octagonal plinth */}
          <polygon points="62,158 72,144 128,144 138,158" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.2" />
          <polygon points="82,130 118,130 122,144 78,144" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />

          {/* Geometric octagonal crystal vessel */}
          <polygon
            points="44,44 70,34 130,34 156,44 130,54 70,54"
            fill="rgba(110,231,183,0.12)"
            stroke={rim}
            strokeWidth="1.4"
          />
          <polygon
            points="44,44 156,44 146,104 118,130 82,130 54,104"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} />

          {/* Vertical bevel facet planes */}
          <g stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" fill="none">
            <line x1="70" y1="54" x2="86" y2="130" />
            <line x1="130" y1="54" x2="114" y2="130" />
            <line x1="54" y1="104" x2="146" y2="104" opacity="0.5" />
          </g>
          <polygon
            points="44,44 54,104 82,130 118,130 146,104 156,44 130,54 70,54"
            fill="none"
            stroke={rim}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <polyline points="44,44 70,54 130,54 156,44" fill="none" stroke={pal.rimHighlight} strokeWidth="2.3" />
          <line x1="56" y1="58" x2="64" y2="100" stroke={`url(#${uid}-shine)`} strokeWidth="4.5" strokeLinecap="round" />
        </g>
      )}

      {/* ================================================================
          POT 5: AMETHYST LOTUS GOBLET (Scalloped Petal Rim & Slender Stem)
         ================================================================ */}
      {pot === 5 && (
        <g>
          {/* Slender sculpted chalice stem & base */}
          <ellipse cx="100" cy="156" rx="32" ry="6" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.2" />
          <path d="M 94 124 C 90 136 90 145 84 153 H 116 C 110 145 110 136 106 124 Z" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />
          <circle cx="100" cy="134" r="5" fill={pal.rimHighlight} stroke={pal.pedestalDark} strokeWidth="1" />

          {/* Scalloped lotus rim back */}
          <path
            d="M 44 46 Q 60 32 76 42 Q 100 28 124 42 Q 140 32 156 46 Q 134 58 100 58 Q 66 58 44 46 Z"
            fill="rgba(216,180,254,0.12)"
            stroke={rim}
            strokeWidth="1.4"
          />
          {/* Lotus bowl body */}
          <path
            d="M 44 46 C 46 92 66 124 100 124 C 134 124 154 92 156 46 Q 134 58 100 58 Q 66 58 44 46 Z"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} offsetY={-3} />

          {/* Fluted lotus petal arcs */}
          <g stroke="rgba(255,255,255,0.24)" strokeWidth="1.2" fill="none">
            <path d="M 68 54 C 70 92 84 114 100 124" />
            <path d="M 100 58 V 124" />
            <path d="M 132 54 C 130 92 116 114 100 124" />
          </g>
          <path
            d="M 44 46 C 46 92 66 124 100 124 C 134 124 154 92 156 46"
            fill="none"
            stroke={rim}
            strokeWidth="2"
          />
          <path
            d="M 44 46 Q 63 59 82 52 Q 100 62 118 52 Q 137 59 156 46"
            fill="none"
            stroke={pal.rimHighlight}
            strokeWidth="2.3"
          />
          <path d="M 55 58 C 56 80 62 98 73 109" fill="none" stroke={`url(#${uid}-shine)`} strokeWidth="4.2" strokeLinecap="round" />
        </g>
      )}

      {/* ================================================================
          POT 6: AQUAMARINE SPIRAL SPHERE (Blown-Glass Globe & Diagonal Wave Cuts)
         ================================================================ */}
      {pot === 6 && (
        <g>
          {/* Floating brushed ring cradle */}
          <ellipse cx="100" cy="148" rx="44" ry="8.5" fill="none" stroke={`url(#${uid}-metal)`} strokeWidth="6" />
          <ellipse cx="100" cy="148" rx="44" ry="8.5" fill="none" stroke={pal.rimHighlight} strokeWidth="1" opacity="0.65" />

          {/* Spherical fishbowl rim & glass sphere */}
          <ellipse cx="100" cy="40" rx="38" ry="9.5" fill="rgba(103,232,249,0.12)" stroke={rim} strokeWidth="1.5" />
          <path
            d="M 62 40 C 32 62 32 116 68 136 C 86 146 114 146 132 136 C 168 116 168 62 138 40 Z"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} offsetY={2} />

          {/* Diagonal spiral wave flutes */}
          <g stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none">
            <path d="M 52 72 Q 86 92 110 138" />
            <path d="M 76 52 Q 114 82 138 124" />
            <path d="M 114 48 Q 140 72 152 104" />
          </g>
          <path
            d="M 62 40 C 32 62 32 116 68 136 C 86 146 114 146 132 136 C 168 116 168 62 138 40"
            fill="none"
            stroke={rim}
            strokeWidth="2"
          />
          <path d="M 62 40 A 38 9.5 0 0 0 138 40" fill="none" stroke={pal.rimHighlight} strokeWidth="2.4" />
          <path d="M 48 76 C 45 96 52 114 66 125" fill="none" stroke={`url(#${uid}-shine)`} strokeWidth="5" strokeLinecap="round" />
        </g>
      )}

      {/* ================================================================
          POT 7: AMBER SMOKE DECANTER (Tapered Architectural Cylinder & Bands)
         ================================================================ */}
      {pot === 7 && (
        <g>
          {/* Heavy weighted base block */}
          <path d="M 58 156 H 142 L 135 138 H 65 Z" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.2" />
          <rect x="65" y="130" width="70" height="8" rx="2" fill="rgba(253,186,116,0.28)" stroke={rim} strokeWidth="1.1" />

          {/* Tapered cylindrical vessel */}
          <ellipse cx="100" cy="40" rx="52" ry="11" fill="rgba(253,186,116,0.10)" stroke={rim} strokeWidth="1.5" />
          <path
            d="M 48 40 L 62 130 H 138 L 152 40 Z"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} />

          {/* Horizontal architectural crystal rings */}
          <path d="M 53 72 Q 100 81 147 72" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.3" />
          <path d="M 58 102 Q 100 110 142 102" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.3" />
          <path d="M 48 40 L 62 130 H 138 L 152 40" fill="none" stroke={rim} strokeWidth="2" strokeLinejoin="round" />
          <path d="M 48 40 A 52 11 0 0 0 152 40" fill="none" stroke={pal.rimHighlight} strokeWidth="2.4" />
          <line x1="57" y1="53" x2="68" y2="120" stroke={`url(#${uid}-shine)`} strokeWidth="4.8" strokeLinecap="round" />
        </g>
      )}

      {/* ================================================================
          POT 8: PEARL FROST CEREMONIAL BOWL (Wide Shallow Frosted Dish)
         ================================================================ */}
      {pot === 8 && (
        <g>
          {/* Twin-ring silver-pearl pedestal */}
          <ellipse cx="100" cy="156" rx="40" ry="6.5" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1.2" />
          <ellipse cx="100" cy="142" rx="22" ry="5" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />
          <rect x="92" y="126" width="16" height="16" rx="3" fill={`url(#${uid}-metal)`} stroke={rim} strokeWidth="1" />

          {/* Wide shallow frosted bowl rim & dish */}
          <ellipse cx="100" cy="52" rx="64" ry="14" fill="rgba(226,232,240,0.12)" stroke={rim} strokeWidth="1.5" />
          <path
            d="M 36 52 C 38 96 62 126 100 126 C 138 126 162 96 164 52 Z"
            fill={`url(#${uid}-glass)`}
          />

          <CrumpledDrawSlips count={remainingPapers} accent={pal.metalAccent} offsetY={2} />

          {/* Starburst frosted flutes at bowl base */}
          <g stroke="rgba(255,255,255,0.26)" strokeWidth="1.15" fill="none">
            <path d="M 52 76 C 64 102 80 116 100 124" />
            <path d="M 76 66 C 82 96 90 114 100 124" />
            <path d="M 124 66 C 118 96 110 114 100 124" />
            <path d="M 148 76 C 136 102 120 116 100 124" />
          </g>
          <path d="M 36 52 C 38 96 62 126 100 126 C 138 126 162 96 164 52" fill="none" stroke={rim} strokeWidth="2" />
          <path d="M 36 52 A 64 14 0 0 0 164 52" fill="none" stroke={pal.rimHighlight} strokeWidth="2.4" />
          <path d="M 45 64 C 48 84 58 100 72 110" fill="none" stroke={`url(#${uid}-shine)`} strokeWidth="5" strokeLinecap="round" />
        </g>
      )}

      {/* Etched numeric seal medallion on pedestal base */}
      <g transform="translate(100 150)">
        <circle r="10.5" fill="#060811" stroke={rim} strokeWidth="1.4" />
        <text
          x="0"
          y="3.8"
          textAnchor="middle"
          fill={pal.rimHighlight}
          fontSize="11"
          fontWeight="900"
          fontFamily="system-ui, sans-serif"
        >
          {pot}
        </text>
      </g>
    </svg>
  );

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={`group relative w-full flex items-center justify-center rounded-xl py-1 transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFE184] ${
          locked ? 'opacity-75' : ''
        }`}
      >
        {vesselSvg}
      </button>
    );
  }

  return (
    <div
      className={`relative w-full flex items-center justify-center ${
        locked ? 'opacity-75' : ''
      }`}
    >
      {vesselSvg}
    </div>
  );
}
