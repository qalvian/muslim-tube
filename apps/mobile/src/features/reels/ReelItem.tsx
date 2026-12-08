import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReelRecord } from '@muslimtube/shared';
import logoUrl from '@/assets/muslimtube.png';
import { AuthorBadgeName, Icon, VerifiedBadge } from '@/design/components';
import { haptics } from '@/lib/haptics';
import { resolveAuthorBadgeRole, useStaffBadges } from '@/lib/staffBadges';
import { VideoSurface, type SurfaceMode, type VideoPlaybackState, type VideoSurfaceHandle } from './VideoSurface';
import './reels.css';

interface ReelItemProps {
  reel: ReelRecord;
  isPinned?: boolean;
  slotIndex: number;
  shouldMountPlayer: boolean;
  isActive: boolean;
  preload: boolean;
  targetBufferFraction?: number;
  muted: boolean;
  loopSingle: boolean;
  surfaceMode: SurfaceMode;
  onReady?: (slotIndex: number) => void;
  onEnded: (slotIndex: number) => void;
  onPreloadComplete?: (youtubeId: string) => void;
  onReport: (reel: ReelRecord) => void;
  onPlaybackError: (reel: ReelRecord, code: number) => void;
}

export function ReelItem({
  reel,
  isPinned = false,
  slotIndex,
  shouldMountPlayer,
  isActive,
  preload,
  targetBufferFraction = 0.35,
  muted,
  loopSingle,
  surfaceMode,
  onReady,
  onEnded,
  onPreloadComplete,
  onReport,
  onPlaybackError,
}: ReelItemProps) {
  const slotRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<VideoSurfaceHandle>(null);
  const [playedReelId, setPlayedReelId] = useState<string | null>(null);
  const [pausedForId, setPausedForId] = useState<string | null>(null);

  const gestureStartRef = useRef<{ x: number; y: number; cancelled: boolean } | null>(null);
  const lastBecameActiveRef = useRef(0);
  const lastScrollAtRef = useRef(0);

  const { badges: staffBadges, loaded: badgesLoaded } = useStaffBadges();
  const submitterUid = reel.submittedBy || reel.createdBy || '';
  const submitterRole = resolveAuthorBadgeRole({
    authorId: submitterUid,
    fallbackRole: reel.submittedByRole,
    badges: staffBadges,
    loaded: badgesLoaded,
  });

  const pausedByUser = isActive && pausedForId === reel.id;
  const hasPlayed = isActive && playedReelId === reel.id;

  useEffect(() => {
    if (isActive) {
      lastBecameActiveRef.current = performance.now();
    }
  }, [isActive]);

  // Any scroll on the Reels stage immediately blocks accidental tap-to-pause triggers
  useEffect(() => {
    const stage = slotRef.current?.closest('.mt-reels-stage');
    if (!stage) return;
    const onScroll = () => {
      lastScrollAtRef.current = performance.now();
      if (gestureStartRef.current) {
        gestureStartRef.current.cancelled = true;
      }
    };
    stage.addEventListener('scroll', onScroll, { passive: true });
    return () => stage.removeEventListener('scroll', onScroll);
  }, []);

  const handleState = useCallback(
    (state: VideoPlaybackState) => {
      if (state === 'playing') {
        setPlayedReelId(reel.id);
        onReady?.(slotIndex);
      } else if (state === 'ended' && isActive) {
        onEnded(slotIndex);
      }
    },
    [isActive, onEnded, onReady, reel.id, slotIndex],
  );

  const handleError = useCallback(
    (code: number) => {
      onPlaybackError(reel, code);
    },
    [onPlaybackError, reel],
  );

  const beginGesture = (x: number, y: number) => {
    gestureStartRef.current = { x, y, cancelled: false };
  };

  const trackGesture = (x: number, y: number) => {
    const start = gestureStartRef.current;
    if (!start || start.cancelled) return;
    if (Math.hypot(x - start.x, y - start.y) > 5) {
      start.cancelled = true;
    }
  };

  const cancelGesture = () => {
    if (gestureStartRef.current) {
      gestureStartRef.current.cancelled = true;
    }
  };

  const handleTap = () => {
    const start = gestureStartRef.current;
    gestureStartRef.current = null;
    if (!isActive || start?.cancelled) return;

    const now = performance.now();
    if (now - lastBecameActiveRef.current < 450) return;
    if (now - lastScrollAtRef.current < 450) return;

    haptics.light();
    if (pausedByUser) {
      setPausedForId(null);
      playerRef.current?.play();
    } else {
      setPausedForId(reel.id);
      playerRef.current?.pause();
    }
  };

  const posterSrc = reel.thumbnailUrl || `https://i.ytimg.com/vi/${reel.youtubeId}/hqdefault.jpg`;
  const uploaderName =
    submitterRole === 'superadmin'
      ? 'MuslimTube'
      : reel.submittedByName?.trim() || 'MuslimTube Member';
  const uploaderInitial = (uploaderName[0] || 'M').toUpperCase();

  return (
    <div ref={slotRef} className="mt-reel-slot" data-reel-index={slotIndex}>
      <div className="mt-reel-frame">
        <div className="mt-reel-frame__inner">
          {shouldMountPlayer ? (
            <div className="mt-reel-player-wrap">
              <VideoSurface
                ref={playerRef}
                youtubeId={reel.youtubeId}
                active={isActive && !pausedByUser}
                preload={preload}
                targetBufferFraction={targetBufferFraction}
                muted={muted}
                loopSingle={loopSingle}
                mode={surfaceMode}
                onState={handleState}
                onReady={() => onReady?.(slotIndex)}
                onPreloadComplete={onPreloadComplete}
                onError={handleError}
              />
            </div>
          ) : null}

          <img
            src={posterSrc}
            alt={reel.title}
            loading={shouldMountPlayer ? 'eager' : 'lazy'}
            decoding="async"
            className={['mt-reel-poster', hasPlayed ? 'mt-reel-poster--hidden' : ''].join(' ')}
          />

          {/* Scroll-safe transparent tap layer (zero dim or Play/Pause icon flash on scroll) */}
          <button
            type="button"
            aria-label={pausedByUser ? 'Play reel' : 'Pause reel'}
            className="mt-reel-shield"
            onPointerDown={(e) => beginGesture(e.clientX, e.clientY)}
            onPointerMove={(e) => trackGesture(e.clientX, e.clientY)}
            onPointerCancel={cancelGesture}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) beginGesture(t.clientX, t.clientY);
            }}
            onTouchMove={(e) => {
              const t = e.touches[0];
              if (t) trackGesture(t.clientX, t.clientY);
            }}
            onTouchCancel={cancelGesture}
            onClick={handleTap}
          />

          {/* Top-left pinned marker */}
          {isPinned ? (
            <div
              style={{
                position: 'absolute',
                top: 12,
                insetInlineStart: 12,
                zIndex: 8,
                pointerEvents: 'none',
              }}
            >
              <span className="mt-pinned-chip">Pinned</span>
            </div>
          ) : null}

          {/* Top-right Reel options menu */}
          <div className="mt-reel-top-actions">
            <button
              type="button"
              aria-label="Reel options"
              className="mt-reel-pill-btn"
              style={{ paddingInline: 0 }}
              onClick={() => onReport(reel)}
            >
              <Icon name="more" size={20} />
            </button>
          </div>

          {/* Bottom-left Uploader Identity + Tappable Badge Info + Caption */}
          <div className="mt-reel-uploader-bar">
            <div className="mt-reel-uploader-row">
              {submitterRole === 'superadmin' ? (
                <>
                  <div
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '999px',
                      background: '#ffffff',
                      border: '2px solid rgba(250, 204, 21, 0.92)',
                      boxShadow: '0 4px 14px rgba(0, 0, 0, 0.42)',
                      padding: '4px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={logoUrl}
                      alt="MuslimTube"
                      width={28}
                      height={28}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                      }}
                    />
                  </div>
                  <AuthorBadgeName
                    name="MuslimTube"
                    role="superadmin"
                    badgeSize={18}
                  />
                </>
              ) : (
                <>
                  <span
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '999px',
                      background:
                        submitterRole === 'admin'
                          ? 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)'
                          : 'linear-gradient(135deg, #0d9468 0%, #065f46 100%)',
                      border: '2px solid rgba(255, 255, 255, 0.88)',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.38)',
                      color: '#ffffff',
                      fontSize: '15px',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                    aria-hidden="true"
                  >
                    {uploaderInitial}
                  </span>
                  <div className="mt-reel-uploader-chip">
                    <span className="mt-reel-uploader-name">{uploaderName}</span>
                    {submitterRole === 'admin' ? (
                      <VerifiedBadge role="admin" size={18} />
                    ) : null}
                  </div>
                </>
              )}
            </div>

            {reel.caption ? <p className="mt-reel-caption">{reel.caption}</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
