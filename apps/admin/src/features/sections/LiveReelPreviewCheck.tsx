import { useEffect, useRef } from 'react';

interface YTPlayer {
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement,
        opts: {
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        },
      ) => YTPlayer;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<NonNullable<Window['YT']>> | null = null;

function ensureYtApi(): Promise<NonNullable<Window['YT']>> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube API timed out'));
    }, 8000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      prev?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube API failed'));
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => reject(new Error('Script load error'));
      document.head.appendChild(s);
    }
  });
  return ytApiPromise;
}

interface LiveReelPreviewCheckProps {
  youtubeId: string;
  onResult: (ok: boolean, reason?: string) => void;
}

export function LiveReelPreviewCheck({ youtubeId, onResult }: LiveReelPreviewCheckProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    doneRef.current = false;
    let player: YTPlayer | null = null;
    let cancelled = false;

    const finish = (ok: boolean, reason?: string) => {
      if (doneRef.current || cancelled) return;
      doneRef.current = true;
      onResult(ok, reason);
    };

    const timer = window.setTimeout(() => {
      finish(false, 'Preview timed out after 8 seconds.');
    }, 8000);

    void ensureYtApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        const inner = document.createElement('div');
        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(inner);

        player = new YT.Player(inner, {
          videoId: youtubeId,
          width: '100%',
          height: '100%',
          playerVars: {
            controls: 0,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            mute: 1,
            autoplay: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              // Ready alone does not guarantee region playback; wait briefly for PLAYING or CUED/BUFFERING
            },
            onStateChange: (e) => {
              if (e.data === 1 || e.data === 3 || e.data === 5) {
                window.clearTimeout(timer);
                finish(true);
              }
            },
            onError: (e) => {
              window.clearTimeout(timer);
              finish(false, `Embed error code ${e.data}`);
            },
          },
        });
      })
      .catch((err) => {
        window.clearTimeout(timer);
        finish(false, err instanceof Error ? err.message : 'Preview unavailable');
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        player?.destroy();
      } catch {
        // ignore
      }
    };
  }, [onResult, youtubeId]);

  return (
    <div
      ref={hostRef}
      style={{
        width: '120px',
        height: '180px',
        borderRadius: '16px',
        overflow: 'hidden',
        background: '#0B1410',
        flexShrink: 0,
      }}
    />
  );
}
