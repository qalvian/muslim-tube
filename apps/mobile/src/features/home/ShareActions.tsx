import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import type { PostRecord } from '@muslimtube/shared';
import { Icon } from '@/design/components';
import { validateEnv } from '@/lib/env';
import { haptics } from '@/lib/haptics';
import { useDialog } from '@/overlays';
import './home.css';

interface ShareActionsProps {
  post: PostRecord;
  compact?: boolean;
  dark?: boolean;
}

export function ShareActions({ post, compact = false, dark = false }: ShareActionsProps) {
  const { toast } = useDialog();
  const { env } = validateEnv();
  const base = env.publicBaseUrl || window.location.origin;
  const shareUrl = `${base.replace(/\/+$/, '')}/p/${encodeURIComponent(post.id)}`;

  const handleCopy = async () => {
    haptics.light();
    try {
      if (Capacitor.isNativePlatform()) {
        await Clipboard.write({ string: shareUrl });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        throw new Error('Clipboard unavailable');
      }
      toast({ message: 'Link copied', tone: 'success', icon: 'copy' });
    } catch {
      toast({ message: shareUrl, tone: 'info' });
    }
  };

  const handleShare = async () => {
    haptics.light();
    const title = `${post.authorName} on MuslimTube`;
    const text = post.caption || title;

    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title,
          text,
          url: shareUrl,
          dialogTitle: 'Share post',
        });
        return;
      }

      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text, url: shareUrl });
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('abort') || msg.includes('cancel')) return;
    }

    await handleCopy();
  };

  return (
    <div className="mt-post-card__action-group">
      <button
        type="button"
        aria-label="Share"
        className={['mt-action-pill', dark ? 'mt-action-pill--dark' : ''].filter(Boolean).join(' ')}
        onClick={() => void handleShare()}
      >
        <Icon name="share" size={18} />
        {!compact ? <span>Share</span> : null}
      </button>

      <button
        type="button"
        aria-label="Copy link"
        className={['mt-action-pill', dark ? 'mt-action-pill--dark' : ''].filter(Boolean).join(' ')}
        onClick={() => void handleCopy()}
      >
        <Icon name="copy" size={18} />
        {!compact ? <span>Copy link</span> : null}
      </button>
    </div>
  );
}
