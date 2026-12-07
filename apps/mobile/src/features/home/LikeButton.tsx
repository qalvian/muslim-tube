import { useCallback, useEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import { Icon } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { apiRequest } from '@/lib/api';
import { getMockLikeState, toggleMockLike } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { haptics } from '@/lib/haptics';
import { subscribePostLike, togglePostLikeAtomic } from '@/lib/rtdb';
import { useDialog } from '@/overlays';
import './home.css';

interface LikeButtonProps {
  postId: string;
  visible: boolean;
  externalTriggerLikeSeq?: number;
  dark?: boolean;
}

export function LikeButton({
  postId,
  visible,
  externalTriggerLikeSeq = 0,
  dark = false,
}: LikeButtonProps) {
  const { user, session } = useAuth();
  const { alert } = useDialog();
  const devPreview = isDevPreviewEnabled();

  const [liked, setLiked] = useState(() => (devPreview ? getMockLikeState(postId).liked : false));
  const [count, setCount] = useState(() => (devPreview ? getMockLikeState(postId).count : 0));
  const [popKey, setPopKey] = useState(0);
  const busyRef = useRef(false);
  const lastTriggerSeq = useRef(externalTriggerLikeSeq);

  useEffect(() => {
    if (devPreview || !visible || !user) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;

    void subscribePostLike(postId, user.uid, (next) => {
      if (!disposed) {
        setLiked(next.liked);
        setCount(next.count);
      }
    }).then((unsub) => {
      if (disposed) unsub();
      else cleanup = unsub;
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [devPreview, postId, user, visible]);

  const applyToggle = useCallback(
    async (forceLikeOnly: boolean) => {
      if (!user) return;
      if (session?.suspended) {
        await alert({
          title: 'Account suspended',
          message: 'Suspended accounts cannot like posts.',
        });
        return;
      }

      if (forceLikeOnly && liked) {
        setPopKey((k) => k + 1);
        return;
      }

      if (busyRef.current) return;
      busyRef.current = true;

      const nextLiked = forceLikeOnly ? true : !liked;
      const prevLiked = liked;
      const prevCount = count;

      haptics.light();
      setPopKey((k) => k + 1);
      setLiked(nextLiked);
      setCount(Math.max(0, prevCount + (nextLiked ? 1 : -1)));

      try {
        if (devPreview) {
          const updated = toggleMockLike(postId, forceLikeOnly ? true : undefined);
          setLiked(updated.liked);
          setCount(updated.count);
        } else {
          await togglePostLikeAtomic(postId, user.uid, nextLiked, () =>
            apiRequest<{ liked: boolean; count: number }>('/api/likes/toggle', {
              method: 'POST',
              body: { postId },
            }),
          );
        }
      } catch {
        setLiked(prevLiked);
        setCount(prevCount);
      } finally {
        busyRef.current = false;
      }
    },
    [alert, count, devPreview, liked, postId, session?.suspended, user],
  );

  // Double-tap on image triggers like-only
  useEffect(() => {
    if (externalTriggerLikeSeq !== lastTriggerSeq.current) {
      lastTriggerSeq.current = externalTriggerLikeSeq;
      void applyToggle(true);
    }
  }, [applyToggle, externalTriggerLikeSeq]);

  return (
    <button
      type="button"
      aria-label={liked ? `Unlike post, ${count} likes` : `Like post, ${count} likes`}
      aria-pressed={liked}
      onClick={() => void applyToggle(false)}
      className={[
        'mt-action-pill',
        dark ? 'mt-action-pill--dark' : '',
        liked ? 'mt-action-pill--liked' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <m.span
        key={popKey}
        initial={popKey > 0 ? { scale: 0.72 } : false}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
        style={{ display: 'inline-flex', alignItems: 'center' }}
      >
        <Icon name="heart" size={19} filled={liked} />
      </m.span>
      <span>{count}</span>
    </button>
  );
}
