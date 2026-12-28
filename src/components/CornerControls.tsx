import { useEffect, useRef, useState } from 'react';
import {
  Dices,
  ExternalLink,
  Globe,
  List,
  Lock,
  LogOut,
  Music,
  Settings,
  ShieldCheck,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Locale } from '../types';
import { formatWesternNumber, TRANSLATIONS } from '../i18n';
import { SPOTIFY_TRACK_URL } from '../audio/backgroundMusic';
import { ChampionshipLogo } from './ChampionshipLogo';
import { NanoIconBadge } from './NanoIconBadge';

interface CornerControlsProps {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  muted: boolean;
  onToggleMute: () => void;
  musicEnabled: boolean;
  musicPlaying: boolean;
  musicDrawerOpen: boolean;
  onToggleMusic: () => void;
  onToggleMusicDrawer: () => void;
  remainingCount: number;
  participantsCount: number;
  viewingBracket: boolean;
  isOwner: boolean;
  isSignedIn: boolean;
  onOpenParticipants: () => void;
  onToggleSectionScroll: () => void;
  onOpenOwnerAuth: () => void;
  onSignOut: () => void;
  onToggleEntriesDrawer?: () => void;
}

const LOCALES: Locale[] = ['en', 'fr', 'ar'];

/**
 * Full-width Midnight Sapphire & Burnished Gold Top Navigation Bar matching the reference style:
 * - Left: Golden Championship Crest + active wheel counter
 * - Center: Interactive architectural icon tabs (Roulette, Entries/Pool, 64 Bracket, Participants, Settings)
 * - Right: Owner Status / Sign In capsule
 */
export function CornerControls({
  locale,
  onLocaleChange,
  muted,
  onToggleMute,
  musicEnabled,
  musicPlaying,
  musicDrawerOpen,
  onToggleMusic,
  onToggleMusicDrawer,
  remainingCount,
  participantsCount,
  viewingBracket,
  isOwner,
  isSignedIn,
  onOpenParticipants,
  onToggleSectionScroll,
  onOpenOwnerAuth,
  onSignOut,
  onToggleEntriesDrawer,
}: CornerControlsProps) {
  const t = TRANSLATIONS[locale];
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        settingsBoxRef.current &&
        !settingsBoxRef.current.contains(e.target as Node)
      ) {
        setSettingsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [settingsOpen]);

  const scrollToRoulette = () => {
    document.getElementById('roulette-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToSmartDraw = () => {
    document.getElementById('seeding-studio')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToBracket = () => {
    document.getElementById('tournament-arena')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <header
      className="fixed top-0 inset-x-0 z-40 h-16 px-3 sm:px-6 bg-[#05070E]/94 border-b border-[#E2B24E]/38 shadow-[0_8px_32px_rgba(0,0,0,0.72)] flex items-center justify-between gap-2"
      dir="ltr"
    >
      {/* Left Crest + Wheel Count */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={scrollToRoulette}
          className="flex items-center gap-2.5 cursor-pointer group"
          title={t.rouletteNav}
        >
          <ChampionshipLogo size="xs" className="group-hover:scale-105 transition-transform" />
          <div className="hidden md:flex items-center gap-1.5 text-xs font-bold text-[#F5C451] tabular-western">
            <span>{formatWesternNumber(remainingCount)}</span>
            <span className="text-[#94A3B8] font-medium">/ 64</span>
          </div>
        </button>
      </div>

      {/* Center Architectural Navigation with Nano Banana 3 Medallions */}
      <nav
        className="flex items-center gap-1.5 sm:gap-2.5"
        aria-label="Primary Navigation"
      >
        <button
          type="button"
          onClick={scrollToRoulette}
          title={t.rouletteNav}
          aria-label={t.rouletteNav}
          className={`h-10 px-2.5 sm:px-3.5 rounded-xl border flex items-center gap-2 transition-all cursor-pointer ${
            !viewingBracket
              ? 'bg-gradient-to-b from-[#9A6012]/80 to-[#4C2C07]/90 border-[#FFE184] text-[#FFF8E7] shadow-[0_0_18px_rgba(245,196,81,0.3)]'
              : 'bg-[#0B0F1A] border-[#E2B24E]/28 text-[#D4B46A] hover:text-[#FFE184] hover:border-[#E2B24E]/60'
          }`}
        >
          <NanoIconBadge variant="bowl" size="xs" />
          <span className="hidden lg:inline text-xs font-semibold whitespace-nowrap">
            {t.rouletteNav}
          </span>
        </button>

        {isOwner && onToggleEntriesDrawer && (
          <button
            type="button"
            onClick={() => {
              scrollToRoulette();
              onToggleEntriesDrawer();
            }}
            title={t.entries}
            aria-label={t.entries}
            className="h-10 px-3 sm:px-3.5 rounded-xl bg-[#0B0F1A] border border-[#E2B24E]/28 text-[#D4B46A] hover:text-[#FFE184] hover:border-[#E2B24E]/60 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <List className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline text-xs font-semibold whitespace-nowrap">
              {t.entries}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={scrollToSmartDraw}
          title={t.smartDrawNav}
          aria-label={t.smartDrawNav}
          className="h-10 px-2.5 sm:px-3.5 rounded-xl bg-[#0B0F1A] border border-[#E2B24E]/28 text-[#FFE184] hover:border-[#FFE184]/75 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
        >
          <Dices className="w-4 h-4 text-[#F5C451] shrink-0" />
          <span className="hidden lg:inline text-xs font-semibold whitespace-nowrap">
            {t.smartDrawNav}
          </span>
        </button>

        <button
          type="button"
          onClick={viewingBracket ? onToggleSectionScroll : scrollToBracket}
          title={t.bracketNav}
          aria-label={t.bracketNav}
          className={`h-10 px-2.5 sm:px-3.5 rounded-xl border flex items-center gap-2 transition-all cursor-pointer ${
            viewingBracket
              ? 'bg-gradient-to-b from-[#9A6012]/80 to-[#4C2C07]/90 border-[#FFE184] text-[#FFF8E7] shadow-[0_0_18px_rgba(245,196,81,0.3)]'
              : 'bg-[#0B0F1A] border-[#E2B24E]/28 text-[#D4B46A] hover:text-[#FFE184] hover:border-[#E2B24E]/60'
          }`}
        >
          <NanoIconBadge variant="trophy" size="xs" />
          <span className="hidden lg:inline text-xs font-semibold whitespace-nowrap">
            {t.bracketNav}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenParticipants}
          title={t.participants}
          aria-label={t.participants}
          className="h-10 px-2.5 sm:px-3.5 rounded-xl bg-[#0B0F1A] border border-[#E2B24E]/35 hover:border-[#FFE184]/75 text-[#FFF2CE] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <NanoIconBadge variant="participants" size="xs" />
          <span className="hidden sm:inline text-xs font-semibold">{t.participants}</span>
          <span className="text-xs font-bold text-[#FFE184] tabular-western">
            {formatWesternNumber(participantsCount)}
          </span>
        </button>

        {/* Background Music Drawer Toggle (Spotify Full Track: Bounce — Rema) */}
        <button
          type="button"
          onClick={onToggleMusicDrawer}
          aria-expanded={musicDrawerOpen}
          aria-pressed={musicPlaying && !muted}
          title={`${t.bgMusicLabel}: ${t.bgMusicTrackTitle}`}
          aria-label={t.bgMusicLabel}
          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            musicDrawerOpen || (musicPlaying && !muted)
              ? 'bg-gradient-to-b from-[#9A6012]/80 to-[#4C2C07]/90 border-[#FFE184] text-[#FFF8E7] shadow-[0_0_14px_rgba(245,196,81,0.28)]'
              : 'bg-[#0B0F1A] border-[#E2B24E]/28 text-[#D4B46A] hover:text-[#FFE184] hover:border-[#E2B24E]/60'
          }`}
        >
          <Music className="w-4 h-4" />
        </button>

        {/* Settings Popover Button (Language + Sound + Counter) */}
        <div ref={settingsBoxRef} className="relative">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-expanded={settingsOpen}
            aria-label={t.settings}
            title={t.settings}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              settingsOpen
                ? 'bg-[#F5C451] border-[#FFF2B5] text-[#1C1003]'
                : 'bg-[#0B0F1A] border-[#E2B24E]/28 text-[#D4B46A] hover:text-[#FFE184] hover:border-[#E2B24E]/60'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {settingsOpen && (
            <div
              dir={t.dir}
              className="absolute right-0 mt-3 w-[280px] rounded-2xl bg-[#080B14] border-2 border-[#E2B24E]/50 shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden modal-reveal"
            >
              <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#FFE184] to-transparent" />

              <div className="px-4 py-3 border-b border-[#E2B24E]/20 flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-[#FFF8E7]">
                  {t.settings}
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label={t.close}
                  className="w-7 h-7 rounded-lg hover:bg-[#161D2F] text-[#D4B46A] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between text-xs px-3 py-2.5 rounded-xl bg-[#0E1322] border border-[#E2B24E]/24">
                  <span className="text-[#E5D4B3] font-medium">{t.wheelCountLabel}</span>
                  <span className="text-sm font-bold text-[#FFE184] tabular-western">
                    {formatWesternNumber(remainingCount)} / 64
                  </span>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#D4B46A] mb-2">
                    <Globe className="w-3.5 h-3.5" />
                    <span>{t.languageLabel}</span>
                  </div>
                  <div
                    className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#05070D] border border-[#E2B24E]/24"
                    role="group"
                    aria-label={t.languageLabel}
                  >
                    {LOCALES.map((code) => {
                      const active = locale === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => onLocaleChange(code)}
                          className={`h-8 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                            active
                              ? 'bg-gradient-to-b from-[#FFE184] to-[#D49422] text-[#1A0E03]'
                              : 'text-[#C5D1E3] hover:text-white hover:bg-[#141A2B]'
                          }`}
                        >
                          {TRANSLATIONS[code].langName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleMute}
                  className="w-full h-10 px-3 rounded-xl bg-[#0E1322] hover:bg-[#161D33] border border-[#E2B24E]/26 flex items-center justify-between text-xs font-semibold text-[#FFF8E7] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-[#8DA0BD]" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-[#F5C451]" />
                    )}
                    <span>{t.soundLabel}</span>
                  </span>
                  <span className={muted ? 'text-[#8DA0BD]' : 'text-[#FFE184]'}>
                    {muted ? t.soundOff : t.soundOn}
                  </span>
                </button>

                <div className="rounded-xl bg-[#0E1322] border border-[#E2B24E]/26 overflow-hidden">
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    aria-pressed={musicEnabled && !muted}
                    className="w-full h-10 px-3 hover:bg-[#161D33] flex items-center justify-between text-xs font-semibold text-[#FFF8E7] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Music
                        className={`w-4 h-4 ${
                          musicPlaying && !muted ? 'text-[#F5C451]' : 'text-[#8DA0BD]'
                        }`}
                      />
                      <span>{t.bgMusicLabel}</span>
                    </span>
                    <span className={musicPlaying && !muted ? 'text-[#FFE184]' : 'text-[#8DA0BD]'}>
                      {musicPlaying && !muted ? t.bgMusicOn : t.bgMusicOff}
                    </span>
                  </button>
                  <a
                    href={SPOTIFY_TRACK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 border-t border-[#E2B24E]/15 flex items-center justify-between text-[11px] text-[#B8C7E0] hover:text-[#FFE184] hover:bg-[#141A2D] transition-colors"
                  >
                    <span className="truncate">{t.bgMusicTrackTitle}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* Right Owner Account Capsule */}
      <div className="flex items-center shrink-0" dir={t.dir}>
        {isOwner ? (
          <div className="h-10 flex items-center gap-2 ps-1.5 pe-2.5 rounded-full bg-[#0B0F1A] border-2 border-[#34D399]/60 shadow-[0_0_16px_rgba(52,211,153,0.18)]">
            <div className="w-7 h-7 rounded-full bg-[#11332A] border border-[#34D399] flex items-center justify-center text-[#6EE7B7]">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
            <span className="hidden md:inline text-xs font-bold text-[#A7F3D0] whitespace-nowrap">
              {t.ownerMode}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title={t.signOut}
              aria-label={t.signOut}
              className="w-7 h-7 rounded-full hover:bg-[#194539] text-[#A7F3D0] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenOwnerAuth}
            className="h-10 flex items-center gap-2 ps-1.5 pe-3.5 rounded-full bg-[#0B0F1A] hover:bg-[#141B2D] border-2 border-[#E2B24E]/65 text-xs font-bold text-[#FFE8A3] transition-colors cursor-pointer whitespace-nowrap"
          >
            <div className="w-7 h-7 rounded-full bg-[#161E31] border border-[#F5C451] flex items-center justify-center text-[#FFE184]">
              <User className="w-3.5 h-3.5" />
            </div>
            <span className="hidden sm:inline">{isSignedIn ? t.readOnlyMode : t.ownerLogin}</span>
            <Lock className="w-3 h-3 sm:hidden text-[#F5C451]" />
          </button>
        )}
      </div>
    </header>
  );
}
