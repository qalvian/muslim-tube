import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { validateEnv } from '@/lib/env';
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
  preloadDelayMs?: number;
  muted: boolean;
  loopSingle?: boolean;
  mode: SurfaceMode;
  onState: (state: VideoPlaybackState) => void;
  onReady?: () => void;
  onError: (code: number) => void;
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

export const VideoSurface = forwardRef<VideoSurfaceHandle, VideoSurfaceProps>(function VideoSurface(
  {
    youtubeId,
    active,
    preload = false,
    preloadDelayMs = 0,
    muted,
    loopSingle = true,
    mode,
    onState,
    onReady,
    onError,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const loadedIdRef = useRef<string>(youtubeId);
  const readyRef = useRef(false);
  const activeRef = useRef(active);
  const preloadRef = useRef(preload);
  const preloadDelayRef = useRef(preloadDelayMs);
  const preloadTimerRef = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  const loopSingleRef = useRef(loopSingle);
  const preloadingBufferRef = useRef(false);
  const preloadedIdRef = useRef<string | null>(null);

  activeRef.current = active;
  preloadRef.current = preload;
  preloadDelayRef.current = preloadDelayMs;
  mutedRef.current = muted;
  loopSingleRef.current = loopSingle;

  const clearPreloadTimer = useCallback(() => {
    if (preloadTimerRef.current !== null) {
      window.clearTimeout(preloadTimerRef.current);
      preloadTimerRef.current = null;
    }
  }, []);

  const scheduleSilentPreload = useCallback(
    (player: YTPlayerInstance, id: string, delayMs: number) => {
      clearPreloadTimer();
      const run = () => {
        if (activeRef.current || !preloadRef.current || loadedIdRef.current !== id) return;
        if (preloadedIdRef.current === id) return;
        preloadingBufferRef.current = true;
        preloadedIdRef.current = id;
        player.mute();
        player.loadVideoById(id);
      };
      if (delayMs > 0) {
        preloadTimerRef.current = window.setTimeout(run, delayMs);
      } else {
        run();
      }
    },
    [clearPreloadTimer],
  );

  const { env } = validateEnv();
  const hostedEmbedOrigin = env.publicBaseUrl || window.location.origin;

  const sendHostedCommand = (payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ target: 'muslimtube-embed', ...payload }, '*');
  };

  useImperativeHandle(ref, () => ({
    play() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'play' });
      } else if (ytPlayerRef.current && readyRef.current) {
        ytPlayerRef.current.playVideo();
      }
    },
    pause() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'pause' });
      } else if (ytPlayerRef.current && readyRef.current) {
        ytPlayerRef.current.pauseVideo();
      }
    },
    mute() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'mute' });
      } else if (ytPlayerRef.current && readyRef.current) {
        ytPlayerRef.current.mute();
      }
    },
    unmute() {
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'unmute' });
      } else if (ytPlayerRef.current && readyRef.current) {
        ytPlayerRef.current.unMute();
      }
    },
    load(id: string, autoplay: boolean) {
      loadedIdRef.current = id;
      if (mode === 'hosted-fallback') {
        sendHostedCommand({ type: 'load', videoId: id, autoplay });
      } else if (ytPlayerRef.current && readyRef.current) {
        if (autoplay) ytPlayerRef.current.loadVideoById(id);
        else ytPlayerRef.current.cueVideoById(id);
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
              if (cancelled) return;
              readyRef.current = true;
              try {
                const iframe = target.getIframe();
                iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
              } catch {
                // ignore attribute access errors
              }
              if (activeRef.current) {
                clearPreloadTimer();
                preloadingBufferRef.current = false;
                if (mutedRef.current) target.mute();
                else target.unMute();
                target.playVideo();
              } else if (preloadRef.current && preloadedIdRef.current !== loadedIdRef.current) {
                target.cueVideoById(loadedIdRef.current);
                scheduleSilentPreload(target, loadedIdRef.current, preloadDelayRef.current);
              } else {
                target.cueVideoById(loadedIdRef.current);
              }
              onReady?.();
            },
            onStateChange: ({ target, data }) => {
              if (cancelled) return;
              // Finish silent pre-buffering cleanly at 0:00 once playback pipeline initializes
              if (!activeRef.current && preloadingBufferRef.current) {
                if (data === YT.PlayerState.PLAYING) {
                  preloadingBufferRef.current = false;
                  target.pauseVideo();
                  target.seekTo(0, true);
                }
                return;
              }
              if (data === YT.PlayerState.ENDED) {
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
      clearPreloadTimer();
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
        onReady?.();
      } else if (msg.type === 'state' && typeof msg.state === 'number') {
        onState(mapYtState(msg.state));
      } else if (msg.type === 'error') {
        onError(typeof msg.code === 'number' ? msg.code : 153);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mode, onError, onReady, onState]);

  // Recycle videoId on existing player
  useEffect(() => {
    if (loadedIdRef.current === youtubeId) return;
    loadedIdRef.current = youtubeId;
    preloadedIdRef.current = null;
    preloadingBufferRef.current = false;
    if (!readyRef.current) return;
    if (mode === 'hosted-fallback') {
      sendHostedCommand({ type: 'load', videoId: youtubeId, autoplay: active });
    } else if (ytPlayerRef.current) {
      if (active) {
        clearPreloadTimer();
        if (muted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
        ytPlayerRef.current.loadVideoById(youtubeId);
      } else if (preload) {
        ytPlayerRef.current.cueVideoById(youtubeId);
        scheduleSilentPreload(ytPlayerRef.current, youtubeId, preloadDelayMs);
      } else {
        clearPreloadTimer();
        ytPlayerRef.current.cueVideoById(youtubeId);
      }
    }
  }, [youtubeId, active, preload, preloadDelayMs, muted, mode, clearPreloadTimer, scheduleSilentPreload]);

  // React to active / preload / mute changes
  useEffect(() => {
    if (!readyRef.current) return;
    if (mode === 'hosted-fallback') {
      sendHostedCommand({ type: muted ? 'mute' : 'unmute' });
      sendHostedCommand({ type: active ? 'play' : 'pause' });
    } else if (ytPlayerRef.current) {
      if (active) {
        clearPreloadTimer();
        preloadingBufferRef.current = false;
        if (muted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
        ytPlayerRef.current.playVideo();
      } else if (preload && preloadedIdRef.current !== loadedIdRef.current) {
        scheduleSilentPreload(ytPlayerRef.current, loadedIdRef.current, preloadDelayMs);
      } else if (!preload) {
        clearPreloadTimer();
        preloadingBufferRef.current = false;
        ytPlayerRef.current.pauseVideo();
      }
    }
  }, [active, preload, preloadDelayMs, muted, mode, clearPreloadTimer, scheduleSilentPreload]);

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
