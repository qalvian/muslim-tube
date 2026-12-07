const STORAGE_KEY = 'mt_content_prefs_v1';

interface StoredPrefs {
  savedPosts: string[];
  hiddenPosts: string[];
  savedReels: string[];
  hiddenReels: string[];
}

function readPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { savedPosts: [], hiddenPosts: [], savedReels: [], hiddenReels: [] };
    }
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
    return {
      savedPosts: Array.isArray(parsed.savedPosts) ? parsed.savedPosts.slice(-200) : [],
      hiddenPosts: Array.isArray(parsed.hiddenPosts) ? parsed.hiddenPosts.slice(-200) : [],
      savedReels: Array.isArray(parsed.savedReels) ? parsed.savedReels.slice(-200) : [],
      hiddenReels: Array.isArray(parsed.hiddenReels) ? parsed.hiddenReels.slice(-200) : [],
    };
  } catch {
    return { savedPosts: [], hiddenPosts: [], savedReels: [], hiddenReels: [] };
  }
}

function writePrefs(next: StoredPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function isPostSaved(postId: string): boolean {
  return readPrefs().savedPosts.includes(postId);
}

export function toggleSavedPost(postId: string): boolean {
  const prefs = readPrefs();
  const exists = prefs.savedPosts.includes(postId);
  const nextSaved = exists
    ? prefs.savedPosts.filter((id) => id !== postId)
    : [...prefs.savedPosts, postId];
  writePrefs({ ...prefs, savedPosts: nextSaved });
  return !exists;
}

export function getHiddenPostIds(): Set<string> {
  return new Set(readPrefs().hiddenPosts);
}

export function hidePostLocal(postId: string): void {
  const prefs = readPrefs();
  if (!prefs.hiddenPosts.includes(postId)) {
    writePrefs({ ...prefs, hiddenPosts: [...prefs.hiddenPosts, postId] });
  }
}

export function getSavedReelIds(): string[] {
  return readPrefs().savedReels;
}

export function isReelSaved(reelId: string): boolean {
  return readPrefs().savedReels.includes(reelId);
}

export function toggleSavedReel(reelId: string): boolean {
  const prefs = readPrefs();
  const exists = prefs.savedReels.includes(reelId);
  const nextSaved = exists
    ? prefs.savedReels.filter((id) => id !== reelId)
    : [...prefs.savedReels, reelId];
  writePrefs({ ...prefs, savedReels: nextSaved, hiddenReels: [] });
  window.dispatchEvent(new CustomEvent('muslimtube:saved-reels-changed'));
  return !exists;
}

export function clearHiddenReels(): void {
  const prefs = readPrefs();
  if (prefs.hiddenReels.length > 0) {
    writePrefs({ ...prefs, hiddenReels: [] });
  }
}
