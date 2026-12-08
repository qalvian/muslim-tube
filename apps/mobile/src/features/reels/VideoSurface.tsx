import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { validateEnv } from '@/lib/env';
import { getPerfTier } from '@/lib/performance';
import { loadYouTubeIframeApi, type YTPlayerInstance } from './youtubeApi';

export type SurfaceMode = 'direct' | 'hosted-fallback';
export type VideoPlaybackState = 'unstarted' | 'buffering' | 'playing' | 'paused' | 'ended' | 'cued';

export interface VideoSurfaceHandle {
  play: () => void;
  pause: () => void;
  mute: () => void;
  unmute: () => void;
  load: (youtubeId: string, autoplay: boolean) => void;
}

interface VideoSurfaceProps {
  youtubeId: string;
  active: boolean;
  preload?: boolean;
  targetBufferFraction?: number;
  muted: boolean;
  loopSingle?: boolean;
  mode: SurfaceMode;
  onState: (state: VideoPlaybackState) => void;
  onReady?: () => void;
  onPreloadComplete?: (youtubeId: string) => void;
  onError: (code: number) => void;
}

// Strict single-active player registry so two Reels can NEVER play audio/video simultaneously
let nextSurfaceInstanceId = 1;
const surfaceControllers = new Map<number, { isActive: () => boolean; forceStop: () => void }>();

export function pauseAllReelPlayers(): void {
  surfaceControllers.forEach((ctrl) => {
    ctrl.forceStop();
  });
}

function claimExclusivePlayback(ownerId: number): void {
  surfaceControllers.forEach((ctrl, id) => {
    if (id !== ownerId && !ctrl.isActive()) {
      ctrl.forceStop();
    }
  });
}

function isPlayerAttached(player: YTPlayerInstance | null | undefined): player is YTPlayerInstance {
  if (!player) return false;
  try {
    const iframe = player.getIframe?.();
    return Boolean(iframe && iframe.isConnected);
  } catch {
    return false;
  }
}

function mapYtState(data: number): VideoPlaybackState {
  switch (data) {
    case 1:
      return 'playing';
    case 2:
      return 'paused';
    case 3:
      return 'buffering';
    case 0:
      return 'ended';
    case 5:
      return 'cued';
    default:
      return 'unstarted';
  }
}

function getInitialQualityHint(): string {
  const tier = getPerfTier();
  if (tier === 'low') return 'medium'; // 360p fast start on low-end
  if (tier === 'mid') return 'large'; // 480p smooth start on mid
  return 'large'; // 480p fast start -> steps up to 720p/1080p once stable
}

function getUpgradeQualityHint(): string | null {
  const tier = getPerfTier();
  const navConn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (tier === 'low' || navConn?.saveData) return null;
  return tier === 'high' ? 'hd1080' : 'hd720';
}

export const VideoSurface = forwardRef<VideoSurfaceHandle, VideoSurfaceProps>(function VideoSurface(
  {
    youtubeId,
    active,
    preload = false,
    targetBufferFraction = 0.35,
    muted,
    loopSingle = true,
    mode,
    onState,
    onReady,
    onPreloadComplete,
    onError,
  },
  ref,
) {
  const instanceIdRef = useRef<number | null>(null);
  if (instanceIdRef.current === null) {
    instanceIdRef.current = nextSurfaceInstanceId++;
  }
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const loadedIdRef = useRef<string>(youtubeId);
  const readyRef = useRef(false);
  const activeRef = useRef(active);
  const preloadRef = useRef(preload);
  const targetFracRef = useRef(targetBufferFraction);
  const mutedRef = useRef(muted);
  const loopSingleRef = useRef(loopSingle);
  const preloadingBufferRef = useRef(false);
  const preloadedIdRef = useRef<string | null>(null);
  const preloadMonitorRef = useRef<number | null>(null);
  const hdUpgradeTimerRef = useRef<number | null>(null);
  const onPreloadCompleteRef = useRef(onPreloadComplete);

  activeRef.current = active;
  preloadRef.current = preload;
  targetFracRef.current = targetBufferFraction;
  mutedRef.current = muted;
  loopSingleRef.current = loopSingle;
  onPreloadCompleteRef.current = onPreloadComplete;

  const { env } = validateEnv();
  const hostedEmbedOrigin = env.publicBaseUrl || window.location.origin;

  const sendHostedCommand = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ target: 'muslimtube-embed', ...payload }, '*');
  }, []);

  const clearPreloadMonitor = useCallback(() => {
    if (preloadMonitorRef.current !== null) {
      window.clearInterval(preloadMonitorRef.current);
      preloadMonitorRef.current = null;
    }
  }, []);

  const clearHdUpgradeTimer = useCallback(() => {
    if (hdUpgradeTimerRef.current !== null) {
      window.clearTimeout(hdUpgradeTimerRef.current);
      hdUpgradeTimerRef.current = null;
    }
  }, []);

  const finishSilentPreload = useCallback(
    (player: YTPlayerInstance, vidId: string) => {
      clearPreloadMonitor();
      preloadingBufferRef.current = false;
      preloadedIdRef.current = vidId;
      if (!activeRef.current && isPlayerAttached(player)) {
        try {
          player.mute();
          player.pauseVideo();
          player.seekTo(0, true);
        } catch {
          // ignore
        }
      }
      onPreloadCompleteRef.current?.(vidId);
    },
    [clearPreloadMonitor],
  );

  const forceStopPlayer = useCallback(() => {
    clearPreloadMonitor();
    clearHdUpgradeTimer();
    preloadingBufferRef.current = false;
    if (mode === 'hosted-fallback') {
      sendHostedCommand({ type: 'mute' });
      sendHostedCommand({ type: 'pause' });
      return;
    }
    const player = ytPlayerRef.current;
    if (readyRef.current && isPlayerAttached(player)) {
      try {
        player.mute();
        player.pauseVideo();
      } catch {
        // ignore
      }
    }
  }, [clearHdUpgradeTimer, clearPreloadMonitor, mode, sendHostedCommand]);

  // Register in global exclusive playback registry
  useEffect(() => {
    const id = instanceIdRef.current!;
    surfaceControllers.set(id, {
      isActive: () => activeRef.current,
      forceStop: forceStopPlayer,
    });
    return () => {
      surfaceControllers.delete(id);
    };
  }, [forceStopPlayer]);

  const startSilentPreload = useCallback(
    (player: YTPlayerInstance, vidId: string) => {
      if (
        activeRef.current ||
        !preloadRef.current ||
        loadedIdRef.current !== vidId ||
        !isPlayerAttached(player)
      ) {
        return;
      }
      if (preloadedIdRef.current === vidId) {
        onPreloadCompleteRef.current?.(vidId);
        return;
      }

      clearPreloadMonitor();
      preloadingBufferRef.current = true;
      const startedAt = Date.now();
      let hasSeenPlayOrBuffer = false;

      try {
        player.setPlaybackQuality?.(getInitialQualityHint());
        player.mute();
        player.loadVideoById({
          videoId: vidId,
          suggestedQuality: getInitialQualityHint(),
        });
      } catch {
        preloadingBufferRef.current = false;
        onPreloadCompleteRef.current?.(vidId);
        return;
      }

      preloadMonitorRef.current = window.setInterval(() => {
        if (
          activeRef.current ||
          !preloadRef.current ||
          loadedIdRef.current !== vidId ||
          !isPlayerAttached(player)
        ) {
          clearPreloadMonitor();
          preloadingBufferRef.current = false;
          return;
        }
        const elapsed = Date.now() - startedAt;
        let frac = 0;
        let ytState = -1;
        try {
          frac = player.getVideoLoadedFraction?.() ?? 0;
          ytState = player.getPlayerState?.() ?? -1;
        } catch {
          // ignore
        }
        if (ytState === 1 || ytState === 3) {
          hasSeenPlayOrBuffer = true;
        }
        const wantsInitialLead = targetFracRef.current >= 0.55;
        const reachedFraction = wantsInitialLead
          ? frac >= targetFracRef.current
          : frac >= Math.min(targetFracRef.current, 0.16);
        const reachedTimeBudget = wantsInitialLead
          ? (hasSeenPlayOrBuffer && elapsed >= 1500) || elapsed >= 2300
          : (hasSeenPlayOrBuffer && elapsed >= 650) || elapsed >= 1350;
        if (reachedFraction || reachedTimeBudget) {
          finishSilentPreload(player, vidId);
        }
      }, 220);
    },
    [clearPreloadMonitor, finishSilentPreload],
  );

  const scheduleGradualHdUpgrade = useCallback(
    (player: YTPlayerInstance) => {
      clearHdUpgradeTimer();
      const targetQuality = getUpgradeQualityHint();
      if (!targetQuality) return;
      hdUpgradeTimerRef.current = window.setTimeout(() => {
        if (!activeRef.current || !readyRef.current || !isPlayerAttached(player)) return;
        try {
          player.setPlaybackQuality?.(targetQuality);
        } catch {
          // ignore
        }
      }, 2600);
    },
    [clearHdUpgradeTimer],
  );

  useImperativeHandle(ref, () => ({
    play() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'play' });
      } else if (readyRef.current && isPlayerAttached(ytPlayerRef.current)) {
        ytPlayerRef.current.playVideo();
      }
    },
    pause() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'pause' });
      } else if (readyRef.current && isPlayerAttached(ytPlayerRef.current)) {
        ytPlayerRef.current.pauseVideo();
      }
    },
    mute() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'mute' });
      } else if (readyRef.current && isPlayerAttached(ytPlayerRef.current)) {
        ytPlayerRef.current.mute();
      }
    },
    unmute() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'unmute' });
      } else if (readyRef.current && isPlayerAttached(ytPlayerRef.current)) {
        ytPlayerRef.current.unMute();
      }
    },
    load(id: string, autoplay: boolean) {
      loadedIdRef.current = id;
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'load', videoId: id, autoplay });
      } else if (readyRef.current && isPlayerAttached(ytPlayerRef.current)) {
        if (autoplay) {
          ytPlayerRef.current.loadVideoById({
            videoId: id,
            suggestedQuality: getInitialQualityHint(),
          });
        } else {
          ytPlayerRef.current.cueVideoById({
            videoId: id,
            suggestedQuality: getInitialQualityHint(),
          });
        }
      }
    },
  }));

  // Direct YouTube IFrame API mode
  useEffect(() => {
    if (mode !== 'direct') return;
    let cancelled = false;
    readyRef.current = false;

    const mountHost = document.createElement('div');
    mountHost.style.width = '100%';
    mountHost.style.height = '100%';
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';
    container.appendChild(mountHost);

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !containerRef.current) return;

        const origin =
          Capacitor.isNativePlatform() && env.publicBaseUrl
            ? env.publicBaseUrl
            : window.location.origin;

        const player = new YT.Player(mountHost, {
          videoId: youtubeId,
          width: '100%',
          height: '100%',
          playerVars: {
            controls: 0,
            modestbranding: 1,
            rel: 0,
            fs: 0,
            iv_load_policy: 3,
            disablekb: 1,
            playsinline: 1,
            cc_load_policy: 0,
            enablejsapi: 1,
            origin,
            widget_referrer: origin,
          },
          events: {
            onReady: ({ target }) => {
              if (cancelled || !isPlayerAttached(target)) return;
              readyRef.current = true;
              try {
                const iframe = target.getIframe();
                iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
              } catch {
                // ignore attribute access errors
              }
              try {
                target.setPlaybackQuality?.(getInitialQualityHint());
              } catch {
                // ignore
              }
              if (activeRef.current) {
                claimExclusivePlayback(instanceIdRef.current!);
                clearPreloadMonitor();
                preloadingBufferRef.current = false;
                if (mutedRef.current) target.mute();
                else target.unMute();
                target.setPlaybackQuality?.(getInitialQualityHint());
                target.playVideo();
                scheduleGradualHdUpgrade(target);
              } else if (preloadRef.current && preloadedIdRef.current !== loadedIdRef.current) {
                target.cueVideoById({
                  videoId: loadedIdRef.current,
                  suggestedQuality: getInitialQualityHint(),
                });
                startSilentPreload(target, loadedIdRef.current);
              } else {
                target.mute();
                target.cueVideoById({
                  videoId: loadedIdRef.current,
                  suggestedQuality: getInitialQualityHint(),
                });
              }
              onReady?.();
            },
            onStateChange: ({ target, data }) => {
              if (cancelled || !isPlayerAttached(target)) return;

              // Silent background preloader: stay muted and pause gently as soon as target fraction (25-50%) buffers
              if (!activeRef.current && preloadingBufferRef.current) {
                try {
                  target.mute();
                } catch {
                  // ignore
                }
                if (data === YT.PlayerState.PLAYING) {
                  let frac = 0;
                  try {
                    frac = target.getVideoLoadedFraction?.() ?? 0;
                  } catch {
                    // ignore
                  }
                  if (frac >= targetFracRef.current) {
                    finishSilentPreload(target, loadedIdRef.current);
                  }
                }
                return;
              }

              // Ironclad inactive guard: if an inactive player ever tries to play/buffer, stop & mute immediately!
              if (!activeRef.current) {
                if (data === YT.PlayerState.PLAYING || data === YT.PlayerState.BUFFERING) {
                  clearPreloadMonitor();
                  clearHdUpgradeTimer();
                  try {
                    target.mute();
                    target.pauseVideo();
                  } catch {
                    // ignore
                  }
                }
                return;
              }

              if (data === YT.PlayerState.PLAYING) {
                scheduleGradualHdUpgrade(target);
              } else if (data === YT.PlayerState.BUFFERING) {
                clearHdUpgradeTimer();
              } else if (data === YT.PlayerState.ENDED) {
                if (loopSingleRef.current) {
                  target.seekTo(0, true);
                  target.playVideo();
                }
                onState('ended');
                return;
              }
              onState(mapYtState(data));
            },
            onError: ({ data }) => {
              if (cancelled) return;
              if (!activeRef.current && preloadingBufferRef.current) {
                clearPreloadMonitor();
                preloadingBufferRef.current = false;
                preloadedIdRef.current = loadedIdRef.current;
                onPreloadCompleteRef.current?.(loadedIdRef.current);
              }
              onError(data);
            },
          },
        });

        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) onError(153);
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      clearPreloadMonitor();
      clearHdUpgradeTimer();
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // ignore destroy failures
      }
      ytPlayerRef.current = null;
      if (container) container.innerHTML = '';
    };
    // Only re-create player if mode changes (recycled via loadVideoById/cueVideoById on youtubeId change)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Hosted embed.html fallback mode
  useEffect(() => {
    if (mode !== 'hosted-fallback') return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data as {
        source?: string;
        type?: string;
        state?: number;
        code?: number;
      };
      if (!msg || msg.source !== 'muslimtube-embed') return;

      if (msg.type === 'ready') {
        readyRef.current = true;
        sendHostedCommand({ type: mutedRef.current ? 'mute' : 'unmute' });
        if (activeRef.current) sendHostedCommand({ type: 'play' });
        else sendHostedCommand({ type: 'pause' });
        onReady?.();
      } else if (msg.type === 'state' && typeof msg.state === 'number') {
        if (!activeRef.current && (msg.state === 1 || msg.state === 3)) {
          sendHostedCommand({ type: 'mute' });
          sendHostedCommand({ type: 'pause' });
          return;
        }
        onState(mapYtState(msg.state));
      } else if (msg.type === 'error') {
        onError(typeof msg.code === 'number' ? msg.code : 153);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mode, onError, onReady, onState, sendHostedCommand]);

  // Recycle videoId on existing player
  useEffect(() => {
    if (loadedIdRef.current === youtubeId) return;
    loadedIdRef.current = youtubeId;
    preloadedIdRef.current = null;
    preloadingBufferRef.current = false;
    clearPreloadMonitor();
    clearHdUpgradeTimer();
    if (!readyRef.current) return;
    if (mode === 'hosted-fallback') {
      sendHostedCommand({ type: 'load', videoId: youtubeId, autoplay: active });
    } else if (isPlayerAttached(ytPlayerRef.current)) {
      try {
        ytPlayerRef.current.setPlaybackQuality?.(getInitialQualityHint());
      } catch {
        // ignore
      }
      if (active) {
        claimExclusivePlayback(instanceIdRef.current!);
        if (muted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
        ytPlayerRef.current.loadVideoById({
          videoId: youtubeId,
          suggestedQuality: getInitialQualityHint(),
        });
        scheduleGradualHdUpgrade(ytPlayerRef.current);
      } else if (preload) {
        ytPlayerRef.current.cueVideoById({
          videoId: youtubeId,
          suggestedQuality: getInitialQualityHint(),
        });
        startSilentPreload(ytPlayerRef.current, youtubeId);
      } else {
        ytPlayerRef.current.mute();
        ytPlayerRef.current.cueVideoById({
          videoId: youtubeId,
          suggestedQuality: getInitialQualityHint(),
        });
      }
    }
  }, [
    youtubeId,
    active,
    preload,
    muted,
    mode,
    clearPreloadMonitor,
    clearHdUpgradeTimer,
    scheduleGradualHdUpgrade,
    startSilentPreload,
    sendHostedCommand,
  ]);

  // React to active / preload / mute changes strictly
  useEffect(() => {
    if (!readyRef.current) return;
    if (mode === 'hosted-fallback') {
      if (active) {
        claimExclusivePlayback(instanceIdRef.current!);
        sendHostedCommand({ type: muted ? 'mute' : 'unmute' });
        sendHostedCommand({ type: 'play' });
      } else {
        sendHostedCommand({ type: 'mute' });
        sendHostedCommand({ type: 'pause' });
      }
      return;
    }

    const player = ytPlayerRef.current;
    if (!isPlayerAttached(player)) return;

    if (active) {
      claimExclusivePlayback(instanceIdRef.current!);
      clearPreloadMonitor();
      preloadingBufferRef.current = false;
      try {
        player.setPlaybackQuality?.(getInitialQualityHint());
      } catch {
        // ignore
      }
      if (muted) player.mute();
      else player.unMute();
      player.playVideo();
      scheduleGradualHdUpgrade(player);
    } else {
      // Becoming inactive ALWAYS stops audio/playback first!
      clearHdUpgradeTimer();
      if (preload && preloadedIdRef.current !== loadedIdRef.current) {
        startSilentPreload(player, loadedIdRef.current);
      } else {
        clearPreloadMonitor();
        preloadingBufferRef.current = false;
        try {
          player.mute();
          player.pauseVideo();
        } catch {
          // ignore
        }
      }
    }
  }, [
    active,
    preload,
    muted,
    mode,
    clearPreloadMonitor,
    clearHdUpgradeTimer,
    scheduleGradualHdUpgrade,
    startSilentPreload,
    sendHostedCommand,
  ]);

  if (mode === 'hosted-fallback') {
    return (
      <iframe
        ref={iframeRef}
        title={`Reel ${youtubeId}`}
        src={`${hostedEmbedOrigin}/embed.html`}
        referrerPolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; picture-in-picture"
        onLoad={() => {
          sendHostedCommand({
            type: 'load',
            videoId: youtubeId,
            autoplay: activeRef.current,
          });
        }}
        style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
      />
    );
  }

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
});
