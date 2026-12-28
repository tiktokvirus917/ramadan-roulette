export const SPOTIFY_TRACK_URL =
  'https://open.spotify.com/intl-ar/track/0N83qk5axJe71xNDXeViFQ?si=15d97a7bc9d24f26';

export const SPOTIFY_TRACK_URI = 'spotify:track:0N83qk5axJe71xNDXeViFQ';

export interface SpotifyPlaybackUpdateData {
  isPaused: boolean;
  isBuffering: boolean;
  duration: number;
  position: number;
}

export interface SpotifyEmbedController {
  play: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  destroy: () => void;
  addListener: (
    event: 'ready' | 'playback_started' | 'playback_update' | 'error',
    cb: (event: { data: SpotifyPlaybackUpdateData }) => void
  ) => void;
}

type MusicStateListener = (state: {
  enabled: boolean;
  playing: boolean;
  ready: boolean;
}) => void;

/**
 * Coordinates the official Spotify Embed IFrame controller so the full track
 * loops continuously in the background and respects the app's mute/music toggles.
 */
class SpotifyBackgroundController {
  private controller: SpotifyEmbedController | null = null;
  private enabled = true;
  private globalMuted = false;
  private playing = false;
  private ready = false;
  private maxPosReached = 0;
  private lastLoopAt = 0;
  private gestureHooked = false;
  private listeners = new Set<MusicStateListener>();

  private notify(): void {
    const snapshot = this.getState();
    for (const cb of this.listeners) {
      cb(snapshot);
    }
  }

  public attachController(controller: SpotifyEmbedController): void {
    this.controller = controller;
    this.ready = true;
    this.notify();
    this.attachFirstGestureAttempt();
  }

  public detachController(): void {
    this.controller = null;
    this.ready = false;
    this.playing = false;
    this.notify();
  }

  public handlePlaybackUpdate(data: SpotifyPlaybackUpdateData): void {
    const isPlayingNow = !data.isPaused;
    if (isPlayingNow !== this.playing) {
      this.playing = isPlayingNow;
      this.notify();
    }

    if (isPlayingNow && data.position > this.maxPosReached) {
      this.maxPosReached = data.position;
    }

    // Auto-loop full track seamlessly when playback reaches the end
    const nearEnd =
      data.duration > 4000 &&
      (data.position >= data.duration - 650 ||
        (data.isPaused &&
          data.position < 500 &&
          this.maxPosReached >= data.duration - 3500));

    if (
      nearEnd &&
      this.enabled &&
      !this.globalMuted &&
      this.controller &&
      Date.now() - this.lastLoopAt > 1800
    ) {
      this.lastLoopAt = Date.now();
      this.maxPosReached = 0;
      this.controller.restart();
    }
  }

  private attachFirstGestureAttempt(): void {
    if (this.gestureHooked || typeof window === 'undefined') return;
    this.gestureHooked = true;

    const onFirstGesture = () => {
      detach();
      if (this.enabled && !this.globalMuted && !this.playing) {
        try {
          this.controller?.play();
        } catch {
          // Ignore if browser/iframe requires clicking inside Spotify Embed
        }
      }
    };

    const detach = () => {
      this.gestureHooked = false;
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };

    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  }

  public playOrResume(): void {
    if (!this.controller || this.globalMuted) return;
    this.enabled = true;
    try {
      this.controller.play();
    } catch {
      // Ignore
    }
    this.notify();
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (!next) {
      try {
        this.controller?.pause();
      } catch {
        // Ignore
      }
    } else if (!this.globalMuted) {
      try {
        this.controller?.play();
      } catch {
        // Ignore
      }
    }
    this.notify();
  }

  public togglePlayPause(): void {
    if (!this.controller) return;
    if (this.playing) {
      this.enabled = false;
      this.controller.pause();
    } else {
      this.enabled = true;
      if (!this.globalMuted) {
        this.controller.play();
      }
    }
    this.notify();
  }

  public setGlobalMuted(muted: boolean): void {
    this.globalMuted = muted;
    if (!this.controller) {
      this.notify();
      return;
    }
    if (muted) {
      if (this.playing) {
        this.controller.pause();
      }
    } else if (this.enabled) {
      this.controller.resume();
    }
    this.notify();
  }

  public getState(): { enabled: boolean; playing: boolean; ready: boolean } {
    return { enabled: this.enabled, playing: this.playing, ready: this.ready };
  }

  public subscribe(listener: MusicStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const backgroundMusic = new SpotifyBackgroundController();
