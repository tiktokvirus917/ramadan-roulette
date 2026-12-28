import { useEffect, useRef } from 'react';
import { FlightAnimationState, Locale } from '../types';
import { containsArabic, TRANSLATIONS } from '../i18n';
import { PowerRankBadge } from './PowerRankBadge';

interface FlyingPlaqueOverlayProps {
  flight: FlightAnimationState | null;
  locale: Locale;
  onComplete: () => void;
}

/**
 * Broadcast-grade 120fps GPU-composited flight plaque with 3-orb golden comet trail,
 * RANK badge, and clean destination group label (zero hashtags) morphing directly
 * into the zoomed-in destination bracket seat.
 */
export function FlyingPlaqueOverlay({
  flight,
  locale,
  onComplete,
}: FlyingPlaqueOverlayProps) {
  const plaqueRef = useRef<HTMLDivElement | null>(null);
  const trail1Ref = useRef<HTMLDivElement | null>(null);
  const trail2Ref = useRef<HTMLDivElement | null>(null);
  const trail3Ref = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!flight) return;

    const plaqueEl = plaqueRef.current;
    if (!plaqueEl) {
      onCompleteRef.current();
      return;
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      const timer = window.setTimeout(() => onCompleteRef.current(), 80);
      return () => window.clearTimeout(timer);
    }

    const durationMs = 780;
    const startTime = performance.now();

    const startCenterX = flight.startX;
    const startCenterY = flight.startY;
    const targetCenterX = flight.targetX + flight.targetWidth / 2;
    const targetCenterY = flight.targetY + flight.targetHeight / 2;

    const dx = targetCenterX - startCenterX;
    const dy = targetCenterY - startCenterY;
    const dist = Math.hypot(dx, dy);
    const arcLift = Math.min(165, Math.max(60, dist * 0.22));
    const ctrlX = startCenterX + dx * 0.42;
    const ctrlY = Math.min(startCenterY, targetCenterY) - arcLift;

    const initialWidth = Math.max(220, Math.min(300, Math.max(flight.targetWidth * 1.35, 240)));
    const initialHeight = Math.max(58, Math.min(76, Math.max(flight.targetHeight * 1.65, 62)));
    const endScaleX = flight.targetWidth / initialWidth;
    const endScaleY = flight.targetHeight / initialHeight;

    const evalPoint = (t: number) => {
      const inv = 1 - t;
      return {
        x: inv * inv * startCenterX + 2 * inv * t * ctrlX + t * t * targetCenterX,
        y: inv * inv * startCenterY + 2 * inv * t * ctrlY + t * t * targetCenterY,
      };
    };

    const trailEls = [trail1Ref.current, trail2Ref.current, trail3Ref.current];
    const trailLags = [0.055, 0.115, 0.185];
    const trailSizes = [52, 38, 24];

    let rafId = 0;

    const step = (now: number) => {
      const rawT = Math.min(1, (now - startTime) / durationMs);
      // Smooth broadcast ease-in-out quintic feel (swift launch, crisp magnetic dock!)
      const eased =
        rawT < 0.35
          ? 4 * rawT * rawT * rawT * 1.65
          : 1 - Math.pow(1 - rawT, 3.2) * 0.99;
      const t = Math.min(1, Math.max(0, rawT < 0.01 ? 0 : eased));

      const p = evalPoint(t);

      // Gentle pop-in scale then seamless shrink-morph into exact zoomed capsule size
      const popBoost = rawT < 0.18 ? 1 + Math.sin((rawT / 0.18) * Math.PI) * 0.09 : 1;
      const scaleX = (1 + (endScaleX - 1) * Math.pow(t, 1.35)) * popBoost;
      const scaleY = (1 + (endScaleY - 1) * Math.pow(t, 1.35)) * popBoost;
      const tiltDeg = Math.sin(t * Math.PI) * (dx >= 0 ? 5.2 : -5.2);

      plaqueEl.style.transform = `translate3d(${(p.x - initialWidth / 2).toFixed(2)}px, ${(p.y - initialHeight / 2).toFixed(2)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)}) rotate(${tiltDeg.toFixed(2)}deg)`;
      plaqueEl.style.opacity = rawT > 0.9 ? String(Math.max(0, 1 - (rawT - 0.9) / 0.1)) : '1';

      trailEls.forEach((el, idx) => {
        if (!el) return;
        const lagT = Math.max(0, t - trailLags[idx]);
        const tp = evalPoint(lagT);
        const sz = trailSizes[idx];
        const alpha = Math.sin(rawT * Math.PI) * (0.85 - idx * 0.22);
        const s = 1.15 - idx * 0.2 - t * 0.35;
        el.style.transform = `translate3d(${(tp.x - sz / 2).toFixed(2)}px, ${(tp.y - sz / 2).toFixed(2)}px, 0) scale(${Math.max(0.2, s).toFixed(3)})`;
        el.style.opacity = String(Math.max(0, alpha));
      });

      if (rawT < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        onCompleteRef.current();
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [flight]);

  if (!flight) return null;

  const t = TRANSLATIONS[locale];
  const isArabicName = containsArabic(flight.name);
  const initialWidth = Math.max(220, Math.min(300, Math.max(flight.targetWidth * 1.35, 240)));
  const initialHeight = Math.max(58, Math.min(76, Math.max(flight.targetHeight * 1.65, 62)));
  const groupLabel = flight.groupLetter
    ? locale === 'ar'
      ? `المجموعة ${flight.groupLetter}`
      : locale === 'fr'
        ? `Groupe ${flight.groupLetter}`
        : `Group ${flight.groupLetter}`
    : `${t.matchLabel} ${flight.matchIndex + 1}`;

  return (
    <div
      className="fixed inset-0 z-[70] pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {/* 3-Orb Golden Comet Light Trail */}
      <div
        ref={trail3Ref}
        style={{ width: 24, height: 24, opacity: 0 }}
        className="fixed top-0 left-0 rounded-full bg-[radial-gradient(circle,rgba(255,244,196,0.9)_0%,rgba(245,196,81,0.45)_55%,transparent_80%)] will-change-transform"
      />
      <div
        ref={trail2Ref}
        style={{ width: 38, height: 38, opacity: 0 }}
        className="fixed top-0 left-0 rounded-full bg-[radial-gradient(circle,rgba(255,230,145,0.9)_0%,rgba(226,178,78,0.4)_55%,transparent_80%)] will-change-transform"
      />
      <div
        ref={trail1Ref}
        style={{ width: 52, height: 52, opacity: 0 }}
        className="fixed top-0 left-0 rounded-full bg-[radial-gradient(circle,rgba(255,240,175,0.95)_0%,rgba(245,196,81,0.48)_50%,transparent_78%)] will-change-transform"
      />

      {/* Broadcast Gold-Framed Flying Name Plaque */}
      <div
        ref={plaqueRef}
        style={{
          width: initialWidth,
          height: initialHeight,
          transformOrigin: 'center center',
        }}
        className="fixed top-0 left-0 will-change-transform rounded-full bg-gradient-to-b from-[#1D2233] via-[#0B0F1A] to-[#04060C] border-2 border-[#FFE184] shadow-[0_0_38px_rgba(245,196,81,0.85),0_14px_34px_rgba(0,0,0,0.85)] flex flex-col items-center justify-center px-4"
      >
        <div className="flex items-center justify-center gap-2 max-w-full">
          {typeof flight.rank === 'number' && flight.rank <= 24 && (
            <PowerRankBadge rank={flight.rank} />
          )}
          <span
            dir={isArabicName ? 'rtl' : 'ltr'}
            className="text-base sm:text-lg font-black text-[#FFF8E7] truncate max-w-full leading-tight"
          >
            {flight.name}
          </span>
        </div>
        <span className="text-[10.5px] font-extrabold text-[#FFE184] leading-none mt-1 tracking-wide">
          {groupLabel}
        </span>
      </div>
    </div>
  );
}
