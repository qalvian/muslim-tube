import type { AdminPermissions } from '@muslimtube/shared';

export type RouteAccessLevel = 'public' | 'auth' | 'staff_enrollment' | 'staff_2fa' | 'superadmin_2fa';

export interface RoutePolicy {
  id: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Normalized exact path or segment pattern e.g. /posts/:id */
  pattern: string;
  access: RouteAccessLevel;
  permission?: keyof AdminPermissions;
  recentAuth?: boolean;
  description: string;
}

export const ROUTE_POLICIES: RoutePolicy[] = [
  { id: 'health', method: 'GET', pattern: '/health', access: 'public', description: 'Liveness probe' },
  { id: 'app_config_get', method: 'GET', pattern: '/app-config', access: 'public', description: 'Cached public app configuration' },
  { id: 'feed_public_get', method: 'GET', pattern: '/feed/public', access: 'public', description: 'Edge-cached page 1 approved Home feed posts' },
  { id: 'reels_public_get', method: 'GET', pattern: '/reels/public', access: 'public', description: 'Edge-cached page 1 active Reels' },
  { id: 'version_get', method: 'GET', pattern: '/version', access: 'public', description: 'Cached latest version check' },
  { id: 'session_post', method: 'POST', pattern: '/session', access: 'auth', description: 'Bootstrap session, sync verified claims & quotas' },
  { id: 'uploads_sign', method: 'POST', pattern: '/uploads/sign', access: 'auth', description: 'Sign Cloudinary photo upload within quota' },
  { id: 'posts_create', method: 'POST', pattern: '/posts', access: 'auth', description: 'Finalize image post after server Cloudinary check' },
  { id: 'posts_text_create', method: 'POST', pattern: '/posts/text', access: 'auth', description: 'Create formatted text post within quota' },
  { id: 'posts_bulk', method: 'POST', pattern: '/posts/bulk', access: 'staff_2fa', description: 'Bulk moderate or delete posts (per-action permission enforced)' },
  { id: 'posts_delete', method: 'DELETE', pattern: '/posts/:id', access: 'auth', permission: 'canDeletePosts', description: 'Delete own post OR staff cross-user delete with 2FA' },
  { id: 'posts_moderate', method: 'POST', pattern: '/posts/:id/moderate', access: 'staff_2fa', permission: 'canModeratePosts', description: 'Approve/reject post' },
  { id: 'posts_comments_get', method: 'GET', pattern: '/posts/:id/comments', access: 'auth', description: 'List comments (approved or author; unapproved staff read requires 2FA)' },
  { id: 'posts_comments_post', method: 'POST', pattern: '/posts/:id/comments', access: 'auth', description: 'Create comment (approved or author; unapproved staff comment requires 2FA)' },
  { id: 'posts_comments_delete', method: 'DELETE', pattern: '/posts/:id/comments/:cid', access: 'auth', description: 'Delete own/post comment OR staff delete with 2FA' },
  { id: 'likes_toggle', method: 'POST', pattern: '/likes/toggle', access: 'auth', description: 'Server fallback for RTDB like toggle' },
  { id: 'reels_mine', method: 'GET', pattern: '/reels/mine', access: 'auth', description: 'List user submitted Shorts (max 10/page)' },
  { id: 'reels_user_check', method: 'POST', pattern: '/reels/user-check', access: 'auth', description: 'Check YouTube Shorts eligibility' },
  { id: 'reels_user_submit', method: 'POST', pattern: '/reels/user-submit', access: 'auth', description: 'Submit YouTube Shorts within quota' },
  { id: 'reels_check', method: 'POST', pattern: '/reels/check', access: 'staff_2fa', permission: 'canUploadReels', description: 'Staff YouTube embed check' },
  { id: 'reels_create', method: 'POST', pattern: '/reels', access: 'staff_2fa', permission: 'canUploadReels', description: 'Staff direct Reels publish' },
  { id: 'reels_bulk', method: 'POST', pattern: '/reels/bulk', access: 'staff_2fa', description: 'Bulk moderate, hide/show, or delete Reels' },
  { id: 'reels_moderate', method: 'POST', pattern: '/reels/:id/moderate', access: 'staff_2fa', permission: 'canModerateReels', description: 'Approve/reject Short' },
  { id: 'reels_patch', method: 'PATCH', pattern: '/reels/:id', access: 'staff_2fa', permission: 'canModerateReels', description: 'Toggle Reel active state' },
  { id: 'reels_delete', method: 'DELETE', pattern: '/reels/:id', access: 'staff_2fa', permission: 'canDeleteReels', description: 'Delete Reel permanently' },
  { id: 'reports_create', method: 'POST', pattern: '/reports', access: 'auth', description: 'Report post or Reel' },
  { id: 'reports_bulk', method: 'POST', pattern: '/reports/bulk', access: 'staff_2fa', permission: 'canResolveReports', description: 'Bulk resolve/remove reported content' },
  { id: 'reports_resolve', method: 'POST', pattern: '/reports/:id/resolve', access: 'staff_2fa', permission: 'canResolveReports', description: 'Resolve single report' },
  { id: 'reel_error_post', method: 'POST', pattern: '/reels/error', access: 'auth', description: 'Log unplayable YouTube embed telemetry' },
  { id: 'staff_badges', method: 'GET', pattern: '/staff-badges', access: 'public', description: 'Edge-cached uid -> role map for verified ticks' },
  { id: 'contact_post', method: 'POST', pattern: '/contact', access: 'auth', description: 'Submit urgent support contact message' },
  { id: 'account_delete', method: 'DELETE', pattern: '/account', access: 'auth', recentAuth: true, description: 'Delete own active non-superadmin account' },
  { id: 'admin_user_request', method: 'POST', pattern: '/admin/user-request', access: 'auth', description: 'User requests admin role with phone verification' },
  { id: 'admin_requests_post', method: 'POST', pattern: '/admin/requests', access: 'staff_2fa', permission: 'canRequestAdmins', description: 'Admin nominates another admin' },
  { id: 'admin_requests_decision', method: 'POST', pattern: '/admin/requests/:id/decision', access: 'superadmin_2fa', recentAuth: true, description: 'Approve or reject admin request' },
  { id: 'admin_invites_get', method: 'GET', pattern: '/admin/invites', access: 'superadmin_2fa', description: 'List pending admin invites' },
  { id: 'admin_appoint', method: 'POST', pattern: '/admin/appoint', access: 'superadmin_2fa', recentAuth: true, description: 'Appoint or pre-approve admin' },
  { id: 'admin_revoke', method: 'POST', pattern: '/admin/revoke', access: 'superadmin_2fa', recentAuth: true, description: 'Revoke admin access & clear tokens/ticks' },
  { id: 'admin_permissions', method: 'POST', pattern: '/admin/permissions', access: 'superadmin_2fa', recentAuth: true, description: 'Update granular admin permissions' },
  { id: 'admin_history', method: 'GET', pattern: '/admin/history', access: 'superadmin_2fa', description: 'List admin appointment/revocation history' },
  { id: 'admin_users', method: 'GET', pattern: '/admin/users', access: 'staff_2fa', permission: 'canViewUsers', description: 'Paginated member directory' },
  { id: 'admin_user_suspend', method: 'POST', pattern: '/admin/users/:uid/suspend', access: 'superadmin_2fa', recentAuth: true, description: 'Suspend or unsuspend a user' },
  { id: 'admin_contacts', method: 'GET', pattern: '/admin/contacts', access: 'superadmin_2fa', description: 'List urgent user contact messages' },
  // Mandatory 2FA-enforced Admin Read Routes (eliminating direct Firestore 2FA bypasses)
  { id: 'admin_overview', method: 'GET', pattern: '/admin/overview', access: 'staff_2fa', description: 'Admin overview counts behind 2FA' },
  { id: 'admin_posts_list', method: 'GET', pattern: '/admin/posts', access: 'staff_2fa', description: 'Admin posts moderation queue behind 2FA' },
  { id: 'admin_reels_list', method: 'GET', pattern: '/admin/reels', access: 'staff_2fa', description: 'Admin reels moderation queue behind 2FA' },
  { id: 'admin_reports_list', method: 'GET', pattern: '/admin/reports', access: 'staff_2fa', permission: 'canResolveReports', description: 'Admin reports list behind 2FA' },
  { id: 'admin_reports_target_get', method: 'GET', pattern: '/admin/reports/target', access: 'staff_2fa', description: 'Inspect reported post or Reel details behind 2FA' },
  { id: 'admin_reel_errors_list', method: 'GET', pattern: '/admin/reel-errors', access: 'staff_2fa', description: 'Admin playback error summary behind 2FA' },
  { id: 'admin_roles_list', method: 'GET', pattern: '/admin/roles', access: 'superadmin_2fa', description: 'Superadmin staff roster behind 2FA' },
  { id: 'admin_requests_list', method: 'GET', pattern: '/admin/requests', access: 'staff_2fa', description: 'Admin requests list behind 2FA' },
  { id: 'admin_audit_log', method: 'GET', pattern: '/admin/audit-log', access: 'superadmin_2fa', description: 'Superadmin audit log behind 2FA' },
  // 2FA Setup, Enable, Verify, Disable, Superadmin Reset
  { id: 'admin_2fa_setup', method: 'POST', pattern: '/admin/2fa/setup', access: 'staff_enrollment', recentAuth: true, description: 'Initialize Google Authenticator secret' },
  { id: 'admin_2fa_enable', method: 'POST', pattern: '/admin/2fa/enable', access: 'staff_enrollment', recentAuth: true, description: 'Verify first OTP code, activate 2FA & issue hashed backup codes' },
  { id: 'admin_2fa_verify', method: 'POST', pattern: '/admin/2fa/verify', access: 'staff_enrollment', description: 'Verify OTP or one-time backup code for 2FA session proof' },
  { id: 'admin_2fa_logout', method: 'POST', pattern: '/admin/2fa/logout', access: 'public', description: 'Clear current device Admin 2FA cookie cleanly' },
  { id: 'admin_2fa_disable', method: 'POST', pattern: '/admin/2fa/disable', access: 'staff_2fa', recentAuth: true, description: 'Disable 2FA after valid 2FA + step-up OTP' },
  { id: 'admin_2fa_reset', method: 'POST', pattern: '/admin/2fa/reset', access: 'superadmin_2fa', recentAuth: true, description: 'Superadmin-assisted 2FA reset for locked-out admin' },
  // App Config & Pinning
  { id: 'admin_app_config_put', method: 'PUT', pattern: '/admin/app-config', access: 'staff_2fa', permission: 'canManagePopups', description: 'Overwrite full public broadcast configuration' },
  { id: 'admin_app_config_patch', method: 'PATCH', pattern: '/admin/app-config', access: 'staff_2fa', permission: 'canManagePopups', description: 'Patch individual public broadcast section' },
  { id: 'admin_pin', method: 'POST', pattern: '/admin/pin', access: 'staff_2fa', permission: 'canManagePopups', description: 'Pin, unpin, or reorder featured posts/Reels' },
  { id: 'notifications_register', method: 'POST', pattern: '/notifications/register', access: 'auth', description: 'Register or refresh authenticated device FCM push token' },
  { id: 'notifications_unregister', method: 'DELETE', pattern: '/notifications/register', access: 'auth', description: 'Remove device FCM push token on logout' },
];

export function matchRoutePolicy(method: string, segments: string[]): RoutePolicy | null {
  const m = method.toUpperCase();
  for (const policy of ROUTE_POLICIES) {
    if (policy.method !== m) continue;
    const pSegs = policy.pattern.replace(/^\/+/, '').split('/').filter(Boolean);
    if (pSegs.length !== segments.length) continue;
    let matches = true;
    for (let i = 0; i < pSegs.length; i++) {
      if (!pSegs[i].startsWith(':') && pSegs[i] !== segments[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return policy;
  }
  return null;
}
