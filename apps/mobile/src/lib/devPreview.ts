import type { CommentRecord, PostRecord, ReelRecord, SessionResponse, UserProfile } from '@muslimtube/shared';

function svgPlaceholderDataUrl(title: string, accent: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.22"/>
      </linearGradient>
    </defs>
    <rect width="800" height="1000" fill="url(#g)"/>
    <circle cx="620" cy="220" r="180" fill="${accent}" fill-opacity="0.14"/>
    <circle cx="180" cy="780" r="220" fill="#B98A2E" fill-opacity="0.12"/>
    <rect x="64" y="760" width="672" height="156" rx="28" fill="#FFFFFF" fill-opacity="0.86"/>
    <text x="96" y="832" font-family="system-ui, sans-serif" font-size="34" font-weight="700" fill="#0B1410">${title}</text>
    <text x="96" y="878" font-family="system-ui, sans-serif" font-size="22" font-weight="500" fill="#5D6C64">MuslimTube Dev Preview</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const now = Date.now();

export const MOCK_USER_PROFILE: UserProfile = {
  uid: 'preview-user-1',
  name: 'Amina Yusuf',
  verifiedName: 'Amina Yusuf (Google)',
  email: 'amina@example.com',
  photoURL: null,
  age: 24,
  country: 'United Kingdom',
  countryCode: 'GB',
  createdAt: now - 86_400_000 * 14,
  profileCompleted: true,
  acceptedTermsAt: now - 86_400_000 * 14,
  suspended: false,
};

let mockPosts: PostRecord[] = [
  {
    id: 'preview-post-1',
    authorId: 'u-tariq',
    authorName: 'Tariq Al-Mansoor',
    authorPhoto: null,
    authorRole: 'superadmin',
    caption: 'Morning stillness before Fajr at the courtyard.',
    imageUrl: svgPlaceholderDataUrl('Morning Stillness', '#0E9F72', '#EEF6F1'),
    publicId: 'muslimtube/posts/u-tariq/demo1',
    width: 800,
    height: 1000,
    bytes: 112_400,
    status: 'approved',
    commentCount: 2,
    createdAt: now - 5 * 60_000,
    approvedAt: now - 4 * 60_000,
  },
  {
    id: 'preview-post-2',
    authorId: 'u-zainab',
    authorName: 'Zainab Rahman',
    authorPhoto: null,
    caption: 'Weekend notes from our local community calligraphy workshop.',
    imageUrl: svgPlaceholderDataUrl('Calligraphy Workshop', '#0A7655', '#E3F5EC'),
    publicId: 'muslimtube/posts/u-zainab/demo2',
    width: 800,
    height: 920,
    bytes: 145_200,
    status: 'approved',
    commentCount: 1,
    createdAt: now - 3 * 3_600_000,
    approvedAt: now - 2.5 * 3_600_000,
  },
  {
    id: 'preview-post-3',
    authorId: 'preview-user-1',
    authorName: 'Amina Yusuf',
    authorPhoto: null,
    caption: 'Tea and tafsir reading in the garden.',
    imageUrl: svgPlaceholderDataUrl('Garden Reading', '#0E9F72', '#F5F9F6'),
    publicId: 'muslimtube/posts/preview-user-1/demo3',
    width: 800,
    height: 800,
    bytes: 98_500,
    status: 'pending',
    createdAt: now - 32 * 60_000,
  },
  {
    id: 'preview-text-1',
    postType: 'text',
    authorId: 'u-tariq',
    authorName: 'Tariq Al-Mansoor',
    authorPhoto: null,
    authorRole: 'superadmin',
    caption: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — Kindness and consistency are deeply loved.',
    textDirection: 'auto',
    textBlocks: [
      {
        dir: 'rtl',
        runs: [
          { text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', bold: true, highlight: true },
        ],
      },
      {
        dir: 'rtl',
        runs: [
          { text: 'دل کا سکون ', bold: false },
          { text: 'شکر گزاری', bold: true, underline: true },
          { text: ' اور صبر میں ہے۔', italic: true },
        ],
      },
      {
        dir: 'ltr',
        runs: [
          { text: 'छोटे-छोटे नेक अमल ', bold: false },
          { text: 'रोज़ाना की बरकत', highlight: true },
          { text: ' लेकर आते हैं।', bold: false },
        ],
      },
      {
        dir: 'ltr',
        runs: [
          { text: 'A short daily reflection in ', italic: false },
          { text: 'Arabic, Urdu, Hindi, and English', bold: true },
          { text: ' — readable, clean, and formatted naturally.', italic: true },
        ],
      },
    ],
    textContent:
      'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\nدل کا سکون شکر گزاری اور صبر میں ہے۔\nछोटे-छोटे नेक अमल रोज़ाना की बरकत लेकर आते हैं।\nA short daily reflection in Arabic, Urdu, Hindi, and English — readable, clean, and formatted naturally.',
    imageUrl: '',
    publicId: '',
    width: 0,
    height: 0,
    bytes: 0,
    status: 'approved',
    commentCount: 1,
    createdAt: now - 18 * 60_000,
    approvedAt: now - 16 * 60_000,
  },
];

export const MOCK_REELS: ReelRecord[] = [
  {
    id: 'reel-1',
    youtubeId: 'aqz-KE-bpKQ',
    title: 'Reflective Nature Short',
    channelTitle: 'MuslimTube Curated',
    thumbnailUrl: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    durationSec: 45,
    embeddable: true,
    active: true,
    createdAt: now - 3_600_000,
    createdBy: 'superadmin',
  },
  {
    id: 'reel-2',
    youtubeId: 'YE7VzlLtp-4',
    title: 'Calm Morning Reminder',
    channelTitle: 'MuslimTube Curated',
    thumbnailUrl: 'https://i.ytimg.com/vi/YE7VzlLtp-4/hqdefault.jpg',
    durationSec: 38,
    embeddable: true,
    active: true,
    createdAt: now - 7_200_000,
    createdBy: 'superadmin',
  },
  {
    id: 'reel-3',
    youtubeId: 'M7lc1UVf-VE',
    title: 'Community Highlights',
    channelTitle: 'MuslimTube Curated',
    thumbnailUrl: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
    durationSec: 52,
    embeddable: true,
    active: true,
    createdAt: now - 10_800_000,
    createdBy: 'superadmin',
  },
];

const mockLikes = new Map<string, { liked: boolean; count: number }>([
  ['preview-post-1', { liked: false, count: 14 }],
  ['preview-post-2', { liked: true, count: 29 }],
  ['preview-post-3', { liked: false, count: 0 }],
]);

let mockComments: CommentRecord[] = [
  {
    id: 'c-1',
    postId: 'preview-post-1',
    authorId: 'u-zainab',
    authorName: 'Zainab Rahman',
    authorPhoto: null,
    text: 'SubhanAllah, so peaceful. Fajr time at the masjid courtyard is unmatched.',
    parentId: null,
    replyToName: null,
    createdAt: now - 4 * 60_000,
  },
  {
    id: 'c-2',
    postId: 'preview-post-1',
    authorId: 'u-tariq',
    authorName: 'Tariq Al-Mansoor',
    authorPhoto: null,
    authorRole: 'superadmin',
    text: 'JazakAllahu khayran, truly brings stillness to the heart.',
    parentId: 'c-1',
    replyToName: 'Zainab Rahman',
    createdAt: now - 2 * 60_000,
  },
  {
    id: 'c-3',
    postId: 'preview-post-2',
    authorId: 'preview-user-1',
    authorName: 'Amina Yusuf',
    authorPhoto: null,
    text: 'Would love to join the next calligraphy session InshaAllah!',
    parentId: null,
    replyToName: null,
    createdAt: now - 90 * 60_000,
  },
];

export function getMockFeedPosts(): PostRecord[] {
  return mockPosts.filter((p) => p.status === 'approved');
}

export function getMockMyPosts(): PostRecord[] {
  return mockPosts.filter((p) => p.authorId === MOCK_USER_PROFILE.uid);
}

export function getMockPostById(id: string): PostRecord | null {
  return mockPosts.find((p) => p.id === id) ?? null;
}

export function getMockLikeState(postId: string) {
  return mockLikes.get(postId) ?? { liked: false, count: 0 };
}

export function toggleMockLike(postId: string, forceLike?: boolean) {
  const current = getMockLikeState(postId);
  const nextLiked = forceLike === true ? true : !current.liked;
  const delta = nextLiked === current.liked ? 0 : nextLiked ? 1 : -1;
  const next = { liked: nextLiked, count: Math.max(0, current.count + delta) };
  mockLikes.set(postId, next);
  return next;
}

export function addMockPost(post: PostRecord) {
  mockPosts = [post, ...mockPosts];
}

export function removeMockPost(id: string) {
  mockPosts = mockPosts.filter((p) => p.id !== id);
}

export async function mockApiRequest<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  await new Promise((r) => setTimeout(r, 180));

  if (method === 'POST' && path === '/api/session') {
    const res: SessionResponse = {
      uid: MOCK_USER_PROFILE.uid,
      email: MOCK_USER_PROFILE.email,
      role: 'user',
      roleUpdated: false,
      suspended: false,
      remainingToday: 2,
      dailyLimit: 2,
      nextAvailableAt: null,
      remainingTextToday: 5,
      dailyTextLimit: 5,
      nextTextAvailableAt: null,
      remainingReelsToday: 100,
      dailyReelLimit: 100,
      nextReelAvailableAt: null,
      adminRequestStatus: null,
      adminRequestPhone: null,
      streak: {
        current: 3,
        longest: 5,
        postedToday: true,
        weekDays: [false, true, false, false, true, true, true],
      },
    };
    return res as T;
  }

  if (method === 'POST' && path === '/api/posts/text') {
    const payload = (body ?? {}) as {
      textBlocks: PostRecord['textBlocks'];
      textDirection?: PostRecord['textDirection'];
    };
    const blocks = payload.textBlocks ?? [];
    const plainText = blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n').trim();
    const created: PostRecord = {
      id: `preview-text-${Date.now()}`,
      postType: 'text',
      authorId: MOCK_USER_PROFILE.uid,
      authorName: MOCK_USER_PROFILE.name,
      authorPhoto: MOCK_USER_PROFILE.photoURL,
      caption: plainText.slice(0, 120),
      textContent: plainText,
      textBlocks: blocks,
      textDirection: payload.textDirection ?? 'auto',
      imageUrl: '',
      publicId: '',
      width: 0,
      height: 0,
      bytes: 0,
      status: 'pending',
      commentCount: 0,
      createdAt: Date.now(),
    };
    addMockPost(created);
    return { id: created.id, status: created.status, createdAt: created.createdAt, post: created } as T;
  }

  if (method === 'POST' && path === '/api/likes/toggle') {
    const { postId } = (body ?? {}) as { postId: string };
    return toggleMockLike(postId) as T;
  }

  if (method === 'DELETE' && path.startsWith('/api/posts/')) {
    const commentMatch = /^\/api\/posts\/([^/]+)\/comments\/([^/]+)$/.exec(path);
    if (commentMatch) {
      const [, postId, commentId] = commentMatch;
      const toRemove = new Set([commentId]);
      mockComments.forEach((c) => {
        if (c.postId === postId && c.parentId === commentId) toRemove.add(c.id);
      });
      mockComments = mockComments.filter((c) => !toRemove.has(c.id));
      const count = mockComments.filter((c) => c.postId === postId).length;
      mockPosts = mockPosts.map((p) => (p.id === postId ? { ...p, commentCount: count } : p));
      return { deletedIds: Array.from(toRemove), commentCount: count } as T;
    }
    const id = path.replace('/api/posts/', '');
    removeMockPost(id);
    return { deleted: true, id } as T;
  }

  const commentsMatch = /^\/api\/posts\/([^/]+)\/comments$/.exec(path);
  if (commentsMatch) {
    const postId = decodeURIComponent(commentsMatch[1]);
    if (method === 'GET') {
      const comments = mockComments.filter((c) => c.postId === postId);
      return { comments, commentCount: comments.length } as T;
    }
    if (method === 'POST') {
      const { text, parentId } = (body ?? {}) as { text: string; parentId?: string | null };
      const parent = parentId ? mockComments.find((c) => c.id === parentId) : null;
      const resolvedParentId = parent ? (parent.parentId ?? parent.id) : null;
      const newComment: CommentRecord = {
        id: `c-${Date.now()}`,
        postId,
        authorId: MOCK_USER_PROFILE.uid,
        authorName: MOCK_USER_PROFILE.name,
        authorPhoto: MOCK_USER_PROFILE.photoURL,
        text: text.trim(),
        parentId: resolvedParentId,
        replyToName: parent?.authorName ?? null,
        createdAt: Date.now(),
      };
      mockComments = [...mockComments, newComment];
      const count = mockComments.filter((c) => c.postId === postId).length;
      mockPosts = mockPosts.map((p) => (p.id === postId ? { ...p, commentCount: count } : p));
      return { comment: newComment, commentCount: count } as T;
    }
  }

  return {} as T;
}
