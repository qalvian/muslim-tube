import type {
  AdminRequestRecord,
  AuditLogRecord,
  PostRecord,
  ReelCheckItem,
  ReelRecord,
  ReportRecord,
  RoleRecord,
  SessionResponse,
  UserProfile,
} from '@muslimtube/shared';

const now = Date.now();

function makeMockSvg(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="#EEF6F1"/>
    <circle cx="640" cy="140" r="140" fill="${accent}" fill-opacity="0.16"/>
    <text x="56" y="310" font-family="system-ui, sans-serif" font-size="34" font-weight="700" fill="#0B1410">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const MOCK_ADMIN_SESSION: SessionResponse = {
  uid: 'superadmin-demo',
  email: 'officialhaadi81@gmail.com',
  role: 'superadmin',
  roleUpdated: false,
  suspended: false,
  remainingToday: 20,
  dailyLimit: 20,
  nextAvailableAt: null,
};

export let mockPosts: PostRecord[] = [
  {
    id: 'p-pending-1',
    authorId: 'u-1',
    authorName: 'Ibrahim Hasan',
    authorPhoto: null,
    caption: 'Sunset reflection after Asr prayer.',
    imageUrl: makeMockSvg('Sunset Reflection', '#0E9F72'),
    publicId: 'muslimtube/posts/u-1/sunset',
    width: 800,
    height: 600,
    bytes: 132_000,
    status: 'pending',
    createdAt: now - 14 * 60_000,
  },
  {
    id: 'p-pending-2',
    authorId: 'u-2',
    authorName: 'Maryam Noor',
    authorPhoto: null,
    caption: 'Community food drive volunteers ready for Saturday.',
    imageUrl: makeMockSvg('Community Drive', '#0A7655'),
    publicId: 'muslimtube/posts/u-2/drive',
    width: 800,
    height: 600,
    bytes: 148_000,
    status: 'pending',
    createdAt: now - 42 * 60_000,
  },
  {
    id: 'p-approved-1',
    authorId: 'u-3',
    authorName: 'Tariq Al-Mansoor',
    authorPhoto: null,
    caption: 'Morning stillness before Fajr at the courtyard.',
    imageUrl: makeMockSvg('Morning Stillness', '#0E9F72'),
    publicId: 'muslimtube/posts/u-3/morning',
    width: 800,
    height: 600,
    bytes: 112_000,
    status: 'approved',
    createdAt: now - 4 * 3_600_000,
    approvedAt: now - 3.5 * 3_600_000,
  },
];

export let mockReels: ReelRecord[] = [
  {
    id: 'r-1',
    youtubeId: 'aqz-KE-bpKQ',
    title: 'Reflective Nature Short',
    channelTitle: 'MuslimTube Curated',
    thumbnailUrl: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    durationSec: 45,
    embeddable: true,
    active: true,
    createdAt: now - 3_600_000,
    createdBy: 'superadmin-demo',
  },
];

export let mockReports: ReportRecord[] = [
  {
    id: 'rep-1',
    targetType: 'post',
    targetId: 'p-approved-1',
    reason: 'Spam or misleading',
    reporterId: 'u-4',
    createdAt: now - 25 * 60_000,
    status: 'open',
  },
];

export let mockRoles: RoleRecord[] = [
  {
    uid: 'superadmin-demo',
    role: 'superadmin',
    email: 'officialhaadi81@gmail.com',
    name: 'Haadi (Superadmin)',
    appointedBy: 'system',
    createdAt: now - 30 * 86_400_000,
  },
  {
    uid: 'admin-demo-1',
    role: 'admin',
    email: 'moderator@muslimtube.app',
    name: 'Fatima Moderator',
    appointedBy: 'superadmin-demo',
    createdAt: now - 7 * 86_400_000,
  },
];

export let mockInvites: Array<{ email: string; invitedBy: string; createdAt: number }> = [
  { email: 'pending.mod@example.com', invitedBy: 'superadmin-demo', createdAt: now - 86_400_000 },
];

export let mockAdminRequests: AdminRequestRecord[] = [
  {
    id: 'req-1',
    requestedBy: 'admin-demo-1',
    requestedByName: 'Fatima Moderator',
    targetEmail: 'yusuf.helper@example.com',
    note: 'Helps review morning uploads in UTC+0.',
    status: 'pending',
    createdAt: now - 2 * 3_600_000,
  },
];

export let mockUsers: UserProfile[] = [
  {
    uid: 'u-1',
    name: 'Ibrahim Hasan',
    email: 'ibrahim@example.com',
    photoURL: null,
    age: 26,
    country: 'Canada',
    countryCode: 'CA',
    createdAt: now - 10 * 86_400_000,
    profileCompleted: true,
    acceptedTermsAt: now - 10 * 86_400_000,
    suspended: false,
  },
  {
    uid: 'u-2',
    name: 'Maryam Noor',
    email: 'maryam@example.com',
    photoURL: null,
    age: 22,
    country: 'United Kingdom',
    countryCode: 'GB',
    createdAt: now - 5 * 86_400_000,
    profileCompleted: true,
    acceptedTermsAt: now - 5 * 86_400_000,
    suspended: false,
  },
];

export const mockAuditLog: AuditLogRecord[] = [
  {
    id: 'aud-1',
    actorId: 'superadmin-demo',
    actorEmail: 'officialhaadi81@gmail.com',
    action: 'admin_appointed',
    targetType: 'user',
    targetId: 'admin-demo-1',
    meta: { email: 'moderator@muslimtube.app' },
    createdAt: now - 7 * 86_400_000,
  },
];

export async function mockAdminApi<T>(path: string, method: string, body?: unknown): Promise<T> {
  await new Promise((r) => setTimeout(r, 180));

  if (method === 'POST' && path === '/api/session') return MOCK_ADMIN_SESSION as T;
  if (method === 'GET' && path === '/api/admin/overview') {
    return {
      pendingPosts: mockPosts.filter((p) => p.status === 'pending').length,
      pendingReels: mockReels.filter((r) => r.status === 'pending').length,
      openReports: mockReports.filter((r) => r.status === 'open').length,
      activeReels: mockReels.filter((r) => r.active).length,
    } as T;
  }
  if (method === 'GET' && path.startsWith('/api/admin/posts')) {
    return { posts: mockPosts, hasMore: false } as T;
  }
  if (method === 'GET' && path.startsWith('/api/admin/reels')) {
    return { reels: mockReels, hasMore: false } as T;
  }
  if (method === 'GET' && path.startsWith('/api/admin/reports')) {
    return { reports: mockReports, hasMore: false } as T;
  }
  if (method === 'GET' && path.startsWith('/api/admin/reel-errors')) {
    return { errors: [] } as T;
  }
  if (method === 'GET' && path === '/api/admin/roles') {
    return { roles: mockRoles } as T;
  }
  if (method === 'GET' && path.startsWith('/api/admin/requests')) {
    return { requests: mockAdminRequests, hasMore: false } as T;
  }
  if (method === 'GET' && path.startsWith('/api/admin/audit-log')) {
    return { audit: mockAuditLog, hasMore: false } as T;
  }
  if (method === 'POST' && path === '/api/admin/2fa/setup') {
    return {
      secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      otpauthUrl: 'otpauth://totp/MuslimTube%20Admin:superadmin@muslimtube.app?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=MuslimTube%20Admin',
    } as T;
  }
  if (method === 'POST' && path === '/api/admin/2fa/enable') {
    return {
      enabled: true,
      token: 'dev-preview-2fa-token',
      backupCodes: [
        'MT2A-89KP',
        'WN4C-31QR',
        'PL9X-77DF',
        'ZV5M-22GH',
        'KJ8B-64TY',
        'HR3N-15VW',
        'SX6D-90LM',
        'QP2Z-48NC',
      ],
    } as T;
  }
  if (method === 'POST' && path === '/api/admin/2fa/verify') {
    return { verified: true, token: 'dev-preview-2fa-token' } as T;
  }
  if (method === 'POST' && path === '/api/admin/2fa/reset') {
    return { reset: true, uid: (body as { uid?: string })?.uid ?? '' } as T;
  }
  if (method === 'GET' && path === '/api/admin/invites') return { invites: mockInvites } as T;

  if (method === 'POST' && path === '/api/reels/check') {
    const { youtubeIds } = (body ?? {}) as { youtubeIds: string[] };
    const items: ReelCheckItem[] = youtubeIds.map((id) => ({
      youtubeId: id,
      ok: !mockReels.some((r) => r.youtubeId === id),
      reason: mockReels.some((r) => r.youtubeId === id) ? 'Already added to Reels.' : undefined,
      title: `YouTube Short (${id})`,
      channelTitle: 'Preview Channel',
      thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      durationSec: 42,
      embeddable: true,
      privacyStatus: 'public',
      duplicate: mockReels.some((r) => r.youtubeId === id),
    }));
    return { items } as T;
  }

  if (method === 'POST' && path === '/api/reels') {
    const { youtubeIds } = (body ?? {}) as { youtubeIds: string[] };
    const createdIds: string[] = [];
    for (const id of youtubeIds) {
      const docId = `r-${Date.now()}-${id}`;
      mockReels = [
        {
          id: docId,
          youtubeId: id,
          title: `YouTube Short (${id})`,
          channelTitle: 'Preview Channel',
          thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          durationSec: 42,
          embeddable: true,
          active: true,
          createdAt: Date.now(),
          createdBy: MOCK_ADMIN_SESSION.uid,
        },
        ...mockReels,
      ];
      createdIds.push(docId);
    }
    return { createdIds, skipped: [] } as T;
  }

  if (method === 'PATCH' && path.startsWith('/api/reels/')) {
    const id = path.replace('/api/reels/', '');
    const { active } = (body ?? {}) as { active: boolean };
    mockReels = mockReels.map((r) => (r.id === id ? { ...r, active } : r));
    return { id, active } as T;
  }

  if (method === 'DELETE' && path.startsWith('/api/reels/')) {
    const id = path.replace('/api/reels/', '');
    mockReels = mockReels.filter((r) => r.id !== id);
    return { deleted: true, id } as T;
  }

  if (method === 'POST' && path.endsWith('/moderate')) {
    const id = path.split('/')[3];
    const { decision, reason } = (body ?? {}) as { decision: 'approved' | 'rejected'; reason?: string };
    mockPosts = mockPosts.map((p) =>
      p.id === id ? { ...p, status: decision, rejectReason: reason } : p,
    );
    return { id, status: decision } as T;
  }

  if (method === 'DELETE' && path.startsWith('/api/posts/')) {
    const id = path.replace('/api/posts/', '');
    mockPosts = mockPosts.filter((p) => p.id !== id);
    return { deleted: true, id } as T;
  }

  if (method === 'POST' && path.endsWith('/resolve')) {
    const id = path.split('/')[3];
    const { action } = (body ?? {}) as { action: 'dismiss' | 'remove_content' };
    const rep = mockReports.find((r) => r.id === id);
    if (action === 'remove_content' && rep?.targetType === 'post') {
      mockPosts = mockPosts.filter((p) => p.id !== rep.targetId);
    }
    mockReports = mockReports.map((r) =>
      r.id === id ? { ...r, status: action === 'dismiss' ? 'dismissed' : 'actioned' } : r,
    );
    return { id, status: action === 'dismiss' ? 'dismissed' : 'actioned' } as T;
  }

  if (method === 'POST' && path === '/api/admin/appoint') {
    const { email } = (body ?? {}) as { email: string };
    mockInvites = [{ email, invitedBy: MOCK_ADMIN_SESSION.uid, createdAt: Date.now() }, ...mockInvites];
    return { status: 'invited', email } as T;
  }

  if (method === 'POST' && path === '/api/admin/revoke') {
    const { uid } = (body ?? {}) as { uid: string };
    mockRoles = mockRoles.filter((r) => r.uid !== uid);
    return { revoked: true, uid } as T;
  }

  if (method === 'POST' && path === '/api/admin/requests') {
    const { targetEmail, note } = (body ?? {}) as { targetEmail: string; note: string };
    const id = `req-${Date.now()}`;
    mockAdminRequests = [
      {
        id,
        requestedBy: MOCK_ADMIN_SESSION.uid,
        requestedByName: 'Haadi',
        targetEmail,
        note,
        status: 'pending',
        createdAt: Date.now(),
      },
      ...mockAdminRequests,
    ];
    return { id, status: 'pending' } as T;
  }

  if (method === 'POST' && path.endsWith('/decision')) {
    const id = path.split('/')[4];
    const { decision } = (body ?? {}) as { decision: 'approved' | 'rejected' };
    mockAdminRequests = mockAdminRequests.map((r) => (r.id === id ? { ...r, status: decision } : r));
    return { id, status: decision } as T;
  }

  if (method === 'POST' && path.endsWith('/suspend')) {
    const uid = path.split('/')[4];
    const { suspended } = (body ?? {}) as { suspended: boolean };
    mockUsers = mockUsers.map((u) => (u.uid === uid ? { ...u, suspended } : u));
    return { uid, suspended } as T;
  }

  return {} as T;
}
