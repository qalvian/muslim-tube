import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type TouchEvent,
  type WheelEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { m } from 'motion/react';
import { buildCloudinaryDeliveryUrl, formatRelativeTime, type PostRecord } from '@muslimtube/shared';
import logoUrl from '@/assets/muslimtube.png';
import { AuthorBadgeName, Avatar, Icon, IconButton } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { isDevPreviewEnabled, validateEnv } from '@/lib/env';
import { haptics } from '@/lib/haptics';
import { resolveAuthorBadgeRole, useStaffBadges } from '@/lib/staffBadges';
import { useAndroidBackHandler } from '@/overlays';
import { LikeButton } from './LikeButton';
import { RichTextRenderer } from './RichTextRenderer';
import { ShareActions } from './ShareActions';
import './home.css';

interface ImageViewerProps {
  post: PostRecord;
  onClose: () => void;
  onOpenComments: (post: PostRecord) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export default function ImageViewer({ post, onClose, onOpenComments }: ImageViewerProps) {
  const { user, session } = useAuth();
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragY, setDragY] = useState(0);
  const [isGesturing, setIsGesturing] = useState(false);

  const pinchRef = useRef<{ dist: number; startScale: number } | null>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; startX: number; startY: number } | null>(
    null,
  );
  const swipeCloseStartRef = useRef<{ y: number; t: number } | null>(null);
  const lastTapRef = useRef(0);

  useAndroidBackHandler(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const clampPan = useCallback((nextX: number, nextY: number, nextScale: number) => {
    if (nextScale <= 1.02) return { x: 0, y: 0 };
    const stage = stageRef.current;
    const maxX = stage ? ((stage.clientWidth * (nextScale - 1)) / 2) * 0.9 : 240 * (nextScale - 1);
    const maxY = stage ? ((stage.clientHeight * (nextScale - 1)) / 2) * 0.9 : 320 * (nextScale - 1);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }, []);

  const applyZoom = useCallback(
    (nextScaleRaw: number) => {
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(nextScaleRaw.toFixed(2))));
      setScale(nextScale);
      setPan((prev) => clampPan(prev.x, prev.y, nextScale));
      setDragY(0);
    },
    [clampPan],
  );

  const devPreview = isDevPreviewEnabled();
  const { badges: staffBadges, loaded: badgesLoaded } = useStaffBadges();
  const { env } = validateEnv();
  const isInline = !post.imageUrl || post.imageUrl.startsWith('data:');
  const hasPublicId = typeof post.publicId === 'string' && post.publicId.trim().length > 0 && !post.publicId.includes('..');
  let fullUrl = post.imageUrl || '';
  if (post.postType !== 'text' && !devPreview && !isInline && env.cloudinaryCloudName && hasPublicId) {
    try {
      fullUrl = buildCloudinaryDeliveryUrl(env.cloudinaryCloudName, post.publicId, 1440, false);
    } catch {
      fullUrl = post.imageUrl || '';
    }
  }

  const commentCount = typeof post.commentCount === 'number' ? post.commentCount : 0;
  const effectiveAuthorRole = resolveAuthorBadgeRole({
    authorId: post.authorId,
    fallbackRole: post.authorRole,
    badges: staffBadges,
    loaded: badgesLoaded,
    currentUid: user?.uid,
    currentRole: session?.role,
    devPreview,
  });

  if (post.postType === 'text') {
    return createPortal(
      <m.div
        role="dialog"
        aria-modal="true"
        aria-label={`Post by ${post.authorName}`}
        className="mt-text-reader"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 18 }}
        transition={{ duration: 0.18 }}
      >
        <header className="mt-text-reader__header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <Avatar
              src={effectiveAuthorRole === 'superadmin' ? logoUrl : post.authorPhoto}
              name={effectiveAuthorRole === 'superadmin' ? 'MuslimTube' : post.authorName}
              size={36}
            />
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                <AuthorBadgeName
                  name={post.authorName}
                  role={effectiveAuthorRole}
                  badgeSize={15}
                  nameStyle={{
                    fontWeight: 700,
                    fontSize: '14px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                />
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                {formatRelativeTime(post.createdAt)}
              </div>
            </div>
          </div>
          <IconButton icon="close" label="Close post reader" onClick={onClose} />
        </header>

        <div className="mt-text-reader__body no-scrollbar">
          <article className="mt-text-reader__card">
            <RichTextRenderer
              textBlocks={post.textBlocks}
              textContent={post.textContent ?? post.caption}
              textDirection={post.textDirection}
            />
          </article>
        </div>

        <footer className="mt-text-reader__footer">
          <div className="mt-text-reader__actions">
            <div className="mt-post-card__action-group">
              <LikeButton postId={post.id} visible />
              <button
                type="button"
                aria-label={`Comments, ${commentCount}`}
                className="mt-action-pill"
                onClick={() => onOpenComments(post)}
              >
                <Icon name="comment" size={18} />
                <span>{commentCount}</span>
              </button>
            </div>
            <ShareActions post={post} compact />
          </div>
        </footer>
      </m.div>,
      document.body,
    );
  }

  // Two-finger pinch-to-zoom
  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale: scale };
      panStartRef.current = null;
      swipeCloseStartRef.current = null;
      setIsGesturing(true);
    }
  };

  const onTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, pinchRef.current.startScale * (dist / Math.max(1, pinchRef.current.dist))),
      );
      setScale(nextScale);
      setPan((prev) => clampPan(prev.x, prev.y, nextScale));
    }
  };

  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2 && pinchRef.current) {
      pinchRef.current = null;
      setIsGesturing(false);
      if (scale < 1.05) {
        setScale(1);
        setPan({ x: 0, y: 0 });
      }
    }
  };

  // Single-finger drag-to-pan (when zoomed) or swipe-down-to-close (when at 1x)
  const onStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current) return;
    if ((e.target as HTMLElement).closest('button')) return;

    if (scale > 1.02) {
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        startX: pan.x,
        startY: pan.y,
      };
      setIsGesturing(true);
    } else {
      swipeCloseStartRef.current = { y: e.clientY, t: performance.now() };
      setIsGesturing(true);
    }
  };

  const onStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current) return;
    if (scale > 1.02 && panStartRef.current) {
      const nextX = panStartRef.current.startX + (e.clientX - panStartRef.current.clientX);
      const nextY = panStartRef.current.startY + (e.clientY - panStartRef.current.clientY);
      setPan(clampPan(nextX, nextY, scale));
      return;
    }

    if (swipeCloseStartRef.current && scale <= 1.02) {
      const dy = Math.max(0, e.clientY - swipeCloseStartRef.current.y);
      setDragY(dy);
    }
  };

  const onStagePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    setIsGesturing(false);

    if (panStartRef.current) {
      const moved = Math.hypot(
        e.clientX - panStartRef.current.clientX,
        e.clientY - panStartRef.current.clientY,
      );
      panStartRef.current = null;
      if (moved < 8) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          lastTapRef.current = 0;
          applyZoom(1);
        } else {
          lastTapRef.current = now;
        }
      }
      return;
    }

    if (swipeCloseStartRef.current) {
      const dy = Math.max(0, e.clientY - swipeCloseStartRef.current.y);
      const dt = Math.max(1, performance.now() - swipeCloseStartRef.current.t);
      const velocity = (dy / dt) * 1000;
      swipeCloseStartRef.current = null;

      if (dy > 110 || velocity > 520) {
        onClose();
        return;
      }

      setDragY(0);
      if (dy < 8) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          lastTapRef.current = 0;
          haptics.light();
          applyZoom(scale > 1.2 ? 1 : 2.3);
        } else {
          lastTapRef.current = now;
        }
      }
    }
  };

  const onStageWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 1) return;
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    applyZoom(scale * factor);
  };

  return createPortal(
    <m.div
      role="dialog"
      aria-modal="true"
      aria-label={`Image by ${post.authorName}`}
      className="mt-viewer-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      style={{
        transform: `translateY(${dragY}px)`,
      }}
    >
      {/* Top header with author, compact zoom pill, and close button */}
      <header className="mt-viewer-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <Avatar
            src={effectiveAuthorRole === 'superadmin' ? logoUrl : post.authorPhoto}
            name={effectiveAuthorRole === 'superadmin' ? 'MuslimTube' : post.authorName}
            size={36}
          />
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
              <AuthorBadgeName
                name={post.authorName}
                role={effectiveAuthorRole}
                badgeSize={15}
                nameStyle={{
                  fontWeight: 700,
                  fontSize: '14px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              />
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.68)' }}>
              {formatRelativeTime(post.createdAt)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <IconButton
            icon="close"
            label="Close image viewer"
            onClick={onClose}
            style={{ color: '#FFFFFF', background: 'rgba(255,255,255,0.14)' }}
          />
        </div>
      </header>

      {/* Full-bleed pinch / double-tap / drag-to-pan / wheel zoomable stage */}
      <div
        ref={stageRef}
        className="mt-viewer-stage"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        onWheel={onStageWheel}
      >
        <img
          src={fullUrl}
          alt={post.caption || `Post by ${post.authorName}`}
          draggable={false}
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            objectFit: 'contain',
            borderRadius: scale > 1.05 ? '4px' : '10px',
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
            transition: isGesturing ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform',
          }}
        />
      </div>

      {/* Elevated floating dock — comfortably lifted away from Android system gesture bar */}
      <footer className="mt-viewer-footer-wrap">
        <div className="mt-viewer-dock">
          {post.caption ? <p className="mt-viewer-caption">{post.caption}</p> : null}
          <div className="mt-viewer-dock__actions">
            <div className="mt-post-card__action-group">
              <LikeButton postId={post.id} visible dark />
              <button
                type="button"
                aria-label={`Comments, ${commentCount}`}
                className="mt-action-pill mt-action-pill--dark"
                onClick={() => onOpenComments(post)}
              >
                <Icon name="comment" size={18} />
                <span>{commentCount}</span>
              </button>
            </div>
            <ShareActions post={post} compact dark />
          </div>
        </div>
      </footer>
    </m.div>,
    document.body,
  );
}
