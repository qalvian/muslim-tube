import type { RichParagraph, TextDirection } from './richText.js';
import type {
  BroadcastArtworkKey,
  BroadcastButtonStyleKey,
  BroadcastFontKey,
  BroadcastPatternKey,
  FullScreenLayoutKey,
  MaintenanceDesignKey,
  PopupDesignKey,
  PromoSlideThemeKey,
  TopBannerDesignKey,
} from './broadcast.js';

export type Role = 'user' | 'admin' | 'superadmin';
export type StaffRole = 'admin' | 'superadmin';
export type PostType = 'image' | 'text';
export type PostStatus = 'pending' | 'approved' | 'rejected';
export type ReportStatus = 'open' | 'dismissed' | 'actioned';
export type AdminRequestStatus = 'pending' | 'approved' | 'rejected';

export interface UserProfile {
  uid: string;
  name: string;
  verifiedName?: string;
  email: string;
  photoURL: string | null;
  age: number;
  country: string;
  countryCode: string;
  createdAt: number;
  profileCompleted: boolean;
  acceptedTermsAt: number;
  suspended?: boolean;
}

export interface AdminPermissions {
  canModeratePosts: boolean;
  canModerateReels: boolean;
  canUploadReels: boolean;
  canCreatePosts: boolean;
  canDeletePosts: boolean;
  canDeleteReels: boolean;
  canResolveReports: boolean;
  canRequestAdmins: boolean;
  canViewUsers: boolean;
  canManagePopups: boolean;
}

export interface RoleRecord {
  uid: string;
  role: StaffRole;
  email: string;
  name: string;
  appointedBy: string;
  permissions?: Partial<AdminPermissions>;
  createdAt: number;
}

export type AdminHistoryAction =
  | 'appointed'
  | 'invited'
  | 'request_approved'
  | 'request_rejected'
  | 'revoked'
  | 'permissions_updated';

export interface AdminHistoryRecord {
  id: string;
  action: AdminHistoryAction;
  targetEmail: string;
  targetUid?: string;
  actorEmail: string;
  summary: string;
  createdAt: number;
}

export interface AppMaintenanceConfig {
  enabled: boolean;
  mode?: 'card' | 'strict_blank' | 'dark_notice';
  design?: MaintenanceDesignKey;
  font?: BroadcastFontKey;
  icon?: 'wrench' | 'sparkles' | 'crescent' | 'shield' | 'clock';
  artwork?: BroadcastArtworkKey;
  pattern?: BroadcastPatternKey;
  buttonStyle?: BroadcastButtonStyleKey;
  showButton?: boolean;
  buttonLabel?: string;
  sparkle?: boolean;
  title: string;
  message: string;
  etaText?: string;
}

export interface AppAnnouncementBanner {
  enabled: boolean;
  text: string;
  tone: 'info' | 'warning' | 'update' | 'success';
  design?: TopBannerDesignKey;
  font?: BroadcastFontKey;
  artwork?: BroadcastArtworkKey;
  pattern?: BroadcastPatternKey;
  buttonStyle?: BroadcastButtonStyleKey;
  sparkle?: boolean;
  badgeLabel?: string;
  actionLabel?: string;
  actionUrl?: string;
}

export interface AppPopupModal {
  enabled: boolean;
  id: string;
  kind: 'announcement' | 'maintenance_warning' | 'update' | 'welcome';
  design?: PopupDesignKey;
  font?: BroadcastFontKey;
  artwork?: BroadcastArtworkKey;
  pattern?: BroadcastPatternKey;
  buttonStyle?: BroadcastButtonStyleKey;
  sparkle?: boolean;
  badgeLabel?: string;
  title: string;
  message: string;
  ctaLabel?: string;
  ctaUrl?: string;
  dismissLabel?: string;
  dismissible: boolean;
}

export interface AppPromoSlide {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  theme: PromoSlideThemeKey;
  font?: BroadcastFontKey;
  artwork?: BroadcastArtworkKey;
  pattern?: BroadcastPatternKey;
  buttonStyle?: BroadcastButtonStyleKey;
  layout?: FullScreenLayoutKey;
  highlights?: string[];
  sparkle?: boolean;
  actionLabel?: string;
  actionUrl?: string;
}

export interface AppFullScreenShowcaseConfig {
  enabled: boolean;
  campaignId: string;
  showEveryOpen?: boolean;
  allowSkip?: boolean;
  finishLabel?: string;
  slides: AppPromoSlide[];
}

export interface AppPublicConfig {
  maintenance: AppMaintenanceConfig;
  topBanner: AppAnnouncementBanner;
  popupModal: AppPopupModal;
  promoSlides: AppPromoSlide[];
  promoSlidesEnabled: boolean;
  fullScreenShowcase?: AppFullScreenShowcaseConfig;
  pinnedPostId: string | null;
  pinnedReelId: string | null;
  pinnedPostIds?: string[];
  pinnedReelIds?: string[];
  latestVersion: string;
  forceUpdate: boolean;
  updateUrl: string;
  releaseNotes: string;
  updatedAt: number;
}

export interface AdminRequestRecord {
  id: string;
  requestedBy: string;
  requestedByName: string;
  targetEmail: string;
  targetUid?: string;
  targetName?: string;
  targetVerifiedName?: string;
  phone?: string;
  source?: 'staff' | 'user';
  note: string;
  status: AdminRequestStatus;
  decidedBy?: string;
  decidedAt?: number;
  revokedAt?: number;
  revokedBy?: string;
  createdAt: number;
}

export interface ContactMessageRecord {
  id: string;
  uid: string;
  legalName: string;
  phone: string;
  email: string;
  message: string;
  status: 'new' | 'resolved';
  createdAt: number;
}

export interface PostRecord {
  id: string;
  postType?: PostType;
  authorId: string;
  authorName: string;
  authorPhoto: string | null;
  authorRole?: Role;
  authorEmail?: string;
  authorVerifiedName?: string;
  caption: string;
  textContent?: string;
  textBlocks?: RichParagraph[];
  textDirection?: TextDirection;
  imageUrl: string;
  publicId: string;
  width: number;
  height: number;
  bytes: number;
  status: PostStatus;
  rejectReason?: string;
  commentCount?: number;
  createdAt: number;
  approvedAt?: number;
  approvedBy?: string;
}

export interface CommentRecord {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorPhoto: string | null;
  authorRole?: Role;
  text: string;
  parentId: string | null;
  replyToName?: string | null;
  createdAt: number;
}

export interface ReelRecord {
  id: string;
  youtubeId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSec: number;
  embeddable: boolean;
  active: boolean;
  status?: PostStatus;
  caption?: string;
  submittedBy?: string;
  submittedByName?: string;
  submittedByVerifiedName?: string;
  submittedByEmail?: string;
  submittedByRole?: Role;
  approvedAt?: number;
  approvedBy?: string;
  rejectReason?: string;
  randKey?: number;
  createdAt: number;
  createdBy: string;
}

export interface ReportRecord {
  id: string;
  targetType: 'post' | 'reel';
  targetId: string;
  reason: string;
  reporterId: string;
  createdAt: number;
  status: ReportStatus;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  meta?: Record<string, unknown>;
  createdAt: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    nextAvailableAt?: number;
  };
}

export interface DailyStreakSummary {
  current: number;
  longest: number;
  postedToday: boolean;
  weekDays: boolean[];
}

export interface SessionResponse {
  uid: string;
  email: string;
  role: Role;
  roleUpdated: boolean;
  suspended: boolean;
  remainingToday: number;
  dailyLimit: number;
  nextAvailableAt: number | null;
  remainingTextToday?: number;
  dailyTextLimit?: number;
  nextTextAvailableAt?: number | null;
  remainingReelsToday?: number;
  dailyReelLimit?: number;
  nextReelAvailableAt?: number | null;
  adminRequestStatus?: AdminRequestStatus | null;
  adminRequestPhone?: string | null;
  totpEnabled?: boolean;
  totpVerified?: boolean;
  permissions?: AdminPermissions;
  streak?: DailyStreakSummary;
}

export interface UploadSignResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  transformation: string;
  allowedFormats: string;
  remainingToday: number;
  dailyLimit: number;
}

export interface ReelCheckItem {
  youtubeId: string;
  ok: boolean;
  reason?: string;
  title?: string;
  channelTitle?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  embeddable?: boolean;
  privacyStatus?: string;
  duplicate?: boolean;
}
