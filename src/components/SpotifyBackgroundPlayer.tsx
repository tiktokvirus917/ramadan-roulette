import { useEffect, useRef } from 'react';
import { ExternalLink, Minimize2, Music, Pause, Play, Repeat } from 'lucide-react';
import { Locale } from '../types';
import { TRANSLATIONS } from '../i18n';
import {
  backgroundMusic,
  SPOTIFY_TRACK_URI,
  SPOTIFY_TRACK_URL,
  type SpotifyEmbedController,
} from '../audio/backgroundMusic';

interface SpotifyIframeApi {
  createController: (
    element: HTMLElement,
    options: {
      uri: string;
      width?: string | number;
      height?: number;
      theme?: 'dark' | 'light';
    },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
    __spotifyIframeApi?: SpotifyIframeApi;
  }
}

interface SpotifyBackgroundPlayerProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  muted: boolean;
  musicPlaying: boolean;
  onTogglePlayPause: () => void;
}

let scriptInjected = false;
const readyListeners = new Set<(api: SpotifyIframeApi) => void>();

function ensureSpotifyIframeApi(onReady: (api: SpotifyIframeApi) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  if (window.__spotifyIframeApi) {
    onReady(window.__spotifyIframeApi);
    return () => {};
  }

  readyListeners.add(onReady);

  if (!window.onSpotifyIframeApiReady) {
    window.onSpotifyIframeApiReady = (api: SpotifyIframeApi) => {
      window.__spotifyIframeApi = api;
      for (const listener of readyListeners) {
        listener(api);
      }
      readyListeners.clear();
    };
  }

  if (!scriptInjected && !document.getElementById('spotify-embed-iframe-api')) {
    scriptInjected = true;
    const script = document.createElement('script');
    script.id = 'spotify-embed-iframe-api';
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.async = true;
    document.body.appendChild(script);
  }

  return () => {
    readyListeners.delete(onReady);
  };
}

/**
 * Keeps the official Spotify Embed player permanently mounted so full-track audio
 * continues playing and looping seamlessly even when minimized to the background.
 */
export function SpotifyBackgroundPlayer({
  open,
  onClose,
  locale,
  muted,
  musicPlaying,
  onTogglePlayPause,
}: SpotifyBackgroundPlayerProps) {
  const t = TRANSLATIONS[locale];
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SpotifyEmbedController | null>(null);

  useEffect(() => {
    let alive = true;
    const cancel = ensureSpotifyIframeApi((api) => {
      if (!alive || !hostRef.current || controllerRef.current) return;

      api.createController(
        hostRef.current,
        {
          uri: SPOTIFY_TRACK_URI,
          width: '100%',
          height: 152,
          theme: 'dark',
        },
        (controller) => {
          if (!alive) {
            try {
              controller.destroy();
            } catch {
              // Ignore
            }
            return;
          }
          controllerRef.current = controller;
          backgroundMusic.attachController(controller);

          controller.addListener('playback_update', (event) => {
            if (event?.data) {
              backgroundMusic.handlePlaybackUpdate(event.data);
            }
          });
        }
      );
    });

    return () => {
      alive = false;
      cancel();
      if (controllerRef.current) {
        try {
          controllerRef.current.destroy();
        } catch {
          // Ignore
        }
        controllerRef.current = null;
      }
      backgroundMusic.detachController();
    };
  }, []);

  return (
    <aside
      dir={t.dir}
      aria-label={t.bgMusicLabel}
      aria-hidden={!open}
      className={`fixed top-20 end-3 sm:end-6 z-40 w-[320px] sm:w-[356px] rounded-2xl bg-[#080B14]/98 border-2 border-[#E2B24E]/58 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden transition-opacity duration-200 ${
        open
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none -z-10'
      }`}
    >
      <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#FFE184] to-transparent" />

      <div className="px-3.5 py-2.5 border-b border-[#E2B24E]/22 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full bg-[#0D1220] border border-[#F5C451] flex items-center justify-center text-[#FFE184] shrink-0">
            <Music className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#FFF8E7] truncate">{t.bgMusicTrackTitle}</p>
            <p className="text-[11px] text-[#FFE184] flex items-center gap-1 font-medium">
              <Repeat className="w-3 h-3 shrink-0" />
              <span>{musicPlaying && !muted ? t.bgMusicOn : t.bgMusicOff}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={musicPlaying && !muted ? t.bgMusicOff : t.bgMusicOn}
            className="w-8 h-8 rounded-lg bg-[#0D1220] hover:bg-[#171E32] border border-[#E2B24E]/35 text-[#FFE184] flex items-center justify-center cursor-pointer transition-colors"
          >
            {musicPlaying && !muted ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </button>

          <a
            href={SPOTIFY_TRACK_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Spotify"
            aria-label="Open in Spotify"
            className="w-8 h-8 rounded-lg bg-[#0D1220] hover:bg-[#171E32] border border-[#E2B24E]/35 text-[#D4B46A] hover:text-[#FFE184] flex items-center justify-center transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <button
            type="button"
            onClick={onClose}
            title={t.bgMusicHidePlayer}
            aria-label={t.bgMusicHidePlayer}
            className="w-8 h-8 rounded-lg hover:bg-[#171E32] text-[#D4B46A] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Persistent Official Spotify Embed Container (never display:none so background loop keeps playing) */}
      <div className="p-2.5 bg-[#04060D]">
        <div
          ref={hostRef}
          className="w-full min-h-[152px] rounded-xl overflow-hidden bg-[#080B14]"
        />
        <p className="mt-2 px-1 text-[11px] leading-snug text-[#A7B9D9]">
          {t.bgMusicFullHint}
        </p>
      </div>
    </aside>
  );
}
