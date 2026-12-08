import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  CURRENT_APP_VERSION,
  SUPPORT_CONTACT_EMAIL,
  compareSemver,
  getIndianPhoneError,
  isSafeHttpUrl,
  normalizeIndianPhone,
} from '@muslimtube/shared';
import { Button, Chip, Icon, IconButton, Input, Toggle } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import type { LegalDocType } from '@/features/legal/LegalDocumentSheet';
import { apiRequest } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import { APP_ICON_OPTIONS } from '@/lib/appIcons';
import { getAdaptiveAppearanceSummary, usePerfTier, type NavStylePreference } from '@/lib/performance';
import { updateAppSettings, useAppSettings } from '@/lib/settings';
import { useAndroidBackHandler, useDialog } from '@/overlays';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenLegal: (docType: LegalDocType) => void;
}

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SettingToggleRow({ title, description, checked, onChange }: ToggleRowProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '14px',
        paddingBlock: '6px',
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--ink)' }}>{title}</div>
        <div style={{ fontSize: '12.5px', color: 'var(--text-dim)', lineHeight: 1.4 }}>{description}</div>
      </div>
      <Toggle
        checked={checked}
        onChange={(next) => {
          onChange(next);
          haptics.light();
        }}
        label={title}
      />
    </div>
  );
}

export function SettingsSheet({ open, onClose, onOpenLegal }: SettingsSheetProps) {
  const settings = useAppSettings();
  usePerfTier();
  const adaptiveSummary = getAdaptiveAppearanceSummary();
  const { session, refreshSession } = useAuth();
  const { confirm, toast, alert } = useDialog();

  const [phoneInput, setPhoneInput] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [pendingOverridePhone, setPendingOverridePhone] = useState<string | null>(null);

  const [contactOpen, setContactOpen] = useState(false);
  const [contactLegalName, setContactLegalName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmailDraft, setContactEmailDraft] = useState<string | null>(null);
  const [contactMessage, setContactMessage] = useState('');
  const [sendingContact, setSendingContact] = useState(false);

  const contactEmail = contactEmailDraft ?? session?.email ?? '';

  useAndroidBackHandler(open, onClose);

  useEffect(() => {
    if (!open) return;
    if (session?.role === 'user') {
      void refreshSession().catch(() => {});
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open, refreshSession, session?.role]);

  const isStaff = session?.role === 'admin' || session?.role === 'superadmin';
  const adminRequestStatus = pendingOverridePhone ? 'pending' : (session?.adminRequestStatus ?? null);
  // Hide only for users who currently hold admin or superadmin privileges
  const hideAdminRequestCard = isStaff;
  const wasRevoked = !isStaff && adminRequestStatus === 'approved';
  const pendingPhoneDisplay = pendingOverridePhone || session?.adminRequestPhone || '';

  const normalizedPhone = normalizeIndianPhone(phoneInput);
  const phoneError = normalizedPhone.length > 0 ? getIndianPhoneError(normalizedPhone) : null;

  const normalizedContactPhone = normalizeIndianPhone(contactPhone);
  const contactPhoneError =
    normalizedContactPhone.length > 0 ? getIndianPhoneError(normalizedContactPhone) : null;

  const handleSendContact = async () => {
    const cleanName = contactLegalName.trim();
    const cleanEmail = contactEmail.trim().toLowerCase();
    const cleanMsg = contactMessage.trim();
    const phoneErr = getIndianPhoneError(contactPhone);

    if (cleanName.length < 2 || cleanName.length > 100) {
      await alert({ title: 'Legal name required', message: 'Please enter your full legal name (2 to 100 characters).' });
      return;
    }
    if (phoneErr) {
      await alert({ title: 'Valid phone required', message: phoneErr });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      await alert({ title: 'Valid email required', message: 'Please enter a valid email address.' });
      return;
    }
    if (cleanMsg.length < 10) {
      await alert({ title: 'Message too short', message: 'Please write at least 10 characters explaining your urgent inquiry.' });
      return;
    }

    setSendingContact(true);
    try {
      await apiRequest('/api/contact', {
        method: 'POST',
        body: {
          legalName: cleanName,
          phone: normalizedContactPhone,
          email: cleanEmail,
          message: cleanMsg,
        },
      });
      haptics.success();
      setContactMessage('');
      setContactOpen(false);
      toast({ message: 'Urgent message sent to support team', tone: 'success' });
    } catch (err) {
      haptics.error();
      await alert({
        title: 'Could not send message',
        message: err instanceof Error ? err.message : `Please email ${SUPPORT_CONTACT_EMAIL} directly.`,
      });
    } finally {
      setSendingContact(false);
    }
  };

  const handleRequestAdmin = async () => {
    setPhoneTouched(true);
    const err = getIndianPhoneError(phoneInput);
    if (err) {
      haptics.error();
      return;
    }

    setSubmittingRequest(true);
    try {
      const res = await apiRequest<{ status: 'pending'; phone: string }>('/api/admin/user-request', {
        method: 'POST',
        body: { phone: normalizedPhone },
      });
      setPendingOverridePhone(res.phone || normalizedPhone);
      setPhoneInput('');
      setPhoneTouched(false);
      void refreshSession().catch(() => {});
      haptics.success();
      toast({ message: 'Admin request submitted for review', tone: 'success' });
    } catch (e) {
      haptics.error();
      await alert({
        title: 'Request not submitted',
        message: e instanceof Error ? e.message : 'Please check your mobile number and try again.',
      });
    } finally {
      setSubmittingRequest(false);
    }
  };

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckInfo, setUpdateCheckInfo] = useState<{
    status: 'latest' | 'available';
    latestVersion: string;
    updateUrl?: string;
    releaseNotes?: string;
  } | null>(null);

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    haptics.light();
    try {
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }

      const res = await apiRequest<{
        latestVersion: string;
        updateUrl?: string;
        releaseNotes?: string;
      }>('/api/version', { requireAuth: false });

      const latest = (res.latestVersion || CURRENT_APP_VERSION).replace(/^v/i, '');
      const hasNewer = compareSemver(CURRENT_APP_VERSION, latest) < 0;

      if (hasNewer) {
        const safeUpdateUrl = res.updateUrl && isSafeHttpUrl(res.updateUrl) ? res.updateUrl : undefined;
        setUpdateCheckInfo({
          status: 'available',
          latestVersion: latest,
          updateUrl: safeUpdateUrl,
          releaseNotes: res.releaseNotes,
        });
        haptics.success();
        const go = await confirm({
          title: `Update available (v${latest})`,
          message:
            res.releaseNotes ||
            `A newer release of MuslimTube (v${latest}) is ready. Current version: v${CURRENT_APP_VERSION}.`,
          confirmText: safeUpdateUrl ? 'Update now' : 'Reload app',
          cancelText: 'Later',
        });
        if (go) {
          if (safeUpdateUrl) {
            window.open(safeUpdateUrl, '_blank', 'noopener,noreferrer');
          } else {
            window.location.reload();
          }
        }
      } else {
        setUpdateCheckInfo({
          status: 'latest',
          latestVersion: latest,
        });
        haptics.success();
        toast({ message: `You're on the latest version (v${CURRENT_APP_VERSION})`, tone: 'success' });
      }
    } catch (err) {
      haptics.error();
      await alert({
        title: 'Update check failed',
        message: err instanceof Error ? err.message : 'Unable to reach update server right now.',
      });
    } finally {
      setCheckingUpdate(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <m.div
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 865,
            background: 'var(--bg-soft)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <header
            style={{
              paddingTop: 'calc(12px + var(--sat))',
              paddingInline: '14px',
              paddingBottom: '12px',
              background: 'var(--surface)',
              borderBottom: '1px solid var(--stroke)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <IconButton icon="arrow-left" label="Back to Profile" onClick={onClose} />
            <h1 style={{ fontSize: '19px', fontWeight: 800 }}>Settings</h1>
          </header>

          <div
            className="no-scrollbar"
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '16px 14px',
              paddingBottom: 'calc(40px + var(--sab))',
            }}
          >
            <div
              style={{
                maxWidth: '560px',
                marginInline: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {/* Essential Preferences */}
              <section className="mt-card">
                <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--emerald-deep)' }}>
                  Preferences
                </h2>
                <SettingToggleRow
                  title="Double-tap photo to like"
                  description="Tap twice quickly on any post photo to like it."
                  checked={settings.doubleTapToLike}
                  onChange={(val) => updateAppSettings({ doubleTapToLike: val })}
                />
                <SettingToggleRow
                  title="Show captions in feed"
                  description="Display post captions directly under each photo."
                  checked={settings.showCaptions}
                  onChange={(val) => updateAppSettings({ showCaptions: val })}
                />
                <SettingToggleRow
                  title="Haptic feedback"
                  description="Subtle vibration feedback on likes and taps."
                  checked={settings.hapticFeedback}
                  onChange={(val) => updateAppSettings({ hapticFeedback: val })}
                />
                <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--ink)' }}>
                        Navigation &amp; Glass style
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                        {adaptiveSummary.detail}
                      </div>
                    </div>
                    <Chip tone="emerald">{adaptiveSummary.label}</Chip>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}>
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'liquid', label: 'Liquid' },
                        { id: 'glass', label: 'Glass' },
                        { id: 'solid', label: 'Solid' },
                      ] as const
                    ).map((opt) => {
                      const active = settings.navStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            haptics.light();
                            updateAppSettings({ navStyle: opt.id as NavStylePreference });
                          }}
                          style={{
                            minHeight: '40px',
                            borderRadius: '11px',
                            border: active ? '1.5px solid var(--emerald)' : '1px solid var(--stroke)',
                            background: active ? 'var(--mint)' : 'var(--surface-tint)',
                            color: active ? 'var(--emerald-deep)' : 'var(--ink)',
                            fontSize: '12.5px',
                            fontWeight: active ? 800 : 600,
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* App Icon Switcher */}
                <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--ink)' }}>
                      App icon
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                      Choose a signature icon for your home screen &amp; app bar.
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '8px' }}>
                    {APP_ICON_OPTIONS.map((iconOpt) => {
                      const active = settings.appIconId === iconOpt.id;
                      return (
                        <button
                          key={iconOpt.id}
                          type="button"
                          onClick={() => {
                            haptics.light();
                            updateAppSettings({ appIconId: iconOpt.id });
                            toast({ message: `App icon set to ${iconOpt.label}`, tone: 'success' });
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 4px',
                            borderRadius: '14px',
                            border: active ? '1.5px solid var(--emerald)' : '1px solid var(--stroke)',
                            background: active ? 'var(--emerald-soft)' : 'var(--surface-tint)',
                          }}
                        >
                          <img
                            src={iconOpt.previewUrl}
                            alt={iconOpt.label}
                            width={42}
                            height={42}
                            style={{
                              borderRadius: '11px',
                              objectFit: 'cover',
                              boxShadow: '0 2px 6px rgba(10, 20, 16, 0.14)',
                            }}
                          />
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: active ? 800 : 600,
                              color: active ? 'var(--emerald-deep)' : 'var(--ink)',
                              lineHeight: 1.15,
                              textAlign: 'center',
                            }}
                          >
                            {iconOpt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Request to be Admin (visible to all non-admin users, including previously revoked admins) */}
              {!hideAdminRequestCard ? (
                <section className="mt-card" style={{ gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--emerald-deep)' }}>
                      Request to be admin
                    </h2>
                    {adminRequestStatus === 'pending' ? (
                      <Chip tone="warning">Pending review</Chip>
                    ) : wasRevoked ? (
                      <Chip tone="danger">Access revoked</Chip>
                    ) : adminRequestStatus === 'rejected' ? (
                      <Chip tone="danger">Previously rejected</Chip>
                    ) : null}
                  </div>

                  {adminRequestStatus === 'pending' ? (
                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '12px',
                        background: 'var(--surface-tint)',
                        border: '1px solid var(--stroke)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                      }}
                    >
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--ink)' }}>
                        Your request is under review
                        {pendingPhoneDisplay ? ` (+91 ${pendingPhoneDisplay})` : ''}.
                      </div>
                      <p style={{ fontSize: '12.5px', color: 'var(--text-dim)', lineHeight: 1.45 }}>
                        You can submit another request only after the superadmin accepts or rejects this one.
                      </p>
                    </div>
                  ) : (
                    <>
                      <p style={{ fontSize: '12.5px', color: 'var(--text-dim)', lineHeight: 1.45 }}>
                        Enter your real 10-digit Indian mobile number so the team can verify and contact you.
                      </p>

                      <div className="mt-field" style={{ gap: '6px' }}>
                        <label htmlFor="mt-admin-phone" className="mt-field__label">
                          Indian mobile number
                        </label>
                        <div style={{ display: 'flex', alignItems: 'stretch', gap: '8px' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              paddingInline: '12px',
                              borderRadius: '12px',
                              background: 'var(--surface-tint)',
                              border: '1px solid var(--stroke-strong)',
                              fontWeight: 700,
                              fontSize: '14px',
                              color: 'var(--ink)',
                            }}
                          >
                            +91
                          </span>
                          <input
                            id="mt-admin-phone"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={phoneInput}
                            disabled={submittingRequest}
                            onChange={(e) => {
                              const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                              setPhoneInput(digitsOnly);
                            }}
                            onBlur={() => setPhoneTouched(true)}
                            placeholder="e.g. 9820145632"
                            className={[
                              'mt-input',
                              (phoneTouched || normalizedPhone.length === 10) && phoneError
                                ? 'mt-input--error'
                                : '',
                            ].join(' ')}
                            style={{ flex: 1 }}
                          />
                        </div>
                        {(phoneTouched || normalizedPhone.length === 10) && phoneError ? (
                          <span role="alert" className="mt-field__error">
                            {phoneError}
                          </span>
                        ) : null}
                      </div>

                      <Button
                        variant="primary"
                        fullWidth
                        loading={submittingRequest}
                        disabled={normalizedPhone.length !== 10 || Boolean(phoneError)}
                        onClick={() => void handleRequestAdmin()}
                      >
                        Request admin access
                      </Button>
                    </>
                  )}
                </section>
              ) : null}

              {/* Contact & Urgent Support */}
              <section className="mt-card" style={{ gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--emerald-deep)' }}>
                    Contact &amp; Urgent Support
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(SUPPORT_CONTACT_EMAIL).then(() => {
                        haptics.light();
                        toast({ message: 'Support email copied', tone: 'info' });
                      });
                    }}
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: 'var(--emerald-deep)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <Icon name="copy" size={14} />
                    <span>Copy</span>
                  </button>
                </div>

                <a
                  href={`mailto:${SUPPORT_CONTACT_EMAIL}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--stroke)',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    color: 'var(--ink)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    textDecoration: 'none',
                  }}
                >
                  <span>{SUPPORT_CONTACT_EMAIL}</span>
                  <Icon name="chevron-right" size={16} style={{ color: 'var(--text-dim)' }} />
                </a>

                <Button
                  variant={contactOpen ? 'ghost' : 'secondary'}
                  size="sm"
                  fullWidth
                  onClick={() => setContactOpen((v) => !v)}
                >
                  {contactOpen ? 'Hide urgent contact form' : 'Send urgent message'}
                </Button>

                {contactOpen ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '4px' }}>
                    <Input
                      label="Full legal name"
                      value={contactLegalName}
                      onChange={(e) => setContactLegalName(e.target.value)}
                      placeholder="Your full legal name"
                      maxLength={100}
                      disabled={sendingContact}
                    />

                    <div className="mt-field" style={{ gap: '6px' }}>
                      <label htmlFor="mt-contact-phone" className="mt-field__label">
                        Phone number
                      </label>
                      <div style={{ display: 'flex', alignItems: 'stretch', gap: '8px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            paddingInline: '12px',
                            borderRadius: '12px',
                            background: 'var(--surface-tint)',
                            border: '1px solid var(--stroke-strong)',
                            fontWeight: 700,
                            fontSize: '14px',
                            color: 'var(--ink)',
                          }}
                        >
                          +91
                        </span>
                        <input
                          id="mt-contact-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={contactPhone}
                          disabled={sendingContact}
                          onChange={(e) =>
                            setContactPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          placeholder="10-digit mobile number"
                          className={[
                            'mt-input',
                            normalizedContactPhone.length === 10 && contactPhoneError
                              ? 'mt-input--error'
                              : '',
                          ].join(' ')}
                          style={{ flex: 1 }}
                        />
                      </div>
                      {normalizedContactPhone.length === 10 && contactPhoneError ? (
                        <span className="mt-field__error">{contactPhoneError}</span>
                      ) : null}
                    </div>

                    <Input
                      label="Email address"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmailDraft(e.target.value)}
                      placeholder="you@example.com"
                      maxLength={254}
                      disabled={sendingContact}
                    />

                    <div className="mt-field">
                      <label htmlFor="mt-contact-msg" className="mt-field__label">
                        Urgent message
                      </label>
                      <textarea
                        id="mt-contact-msg"
                        rows={4}
                        value={contactMessage}
                        disabled={sendingContact}
                        onChange={(e) => setContactMessage(e.target.value)}
                        placeholder="Describe your urgent issue in detail (min 10 characters)…"
                        maxLength={2000}
                        className="mt-input"
                        style={{ minHeight: '96px', resize: 'vertical' }}
                      />
                    </div>

                    <Button
                      variant="primary"
                      fullWidth
                      loading={sendingContact}
                      onClick={() => void handleSendContact()}
                    >
                      Send urgent message
                    </Button>
                  </div>
                ) : null}
              </section>

              {/* Legal & Policies */}
              <section className="mt-card">
                <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--emerald-deep)' }}>
                  Legal &amp; About
                </h2>

                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  style={{
                    minHeight: '46px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    paddingInline: '2px',
                    borderBottom: '1px solid var(--stroke-hairline)',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '10px',
                      fontSize: '14.5px',
                      fontWeight: 600,
                    }}
                  >
                    <Icon name="file-text" size={18} style={{ color: 'var(--emerald-deep)' }} />
                    <span>Privacy Policy</span>
                  </span>
                  <Icon name="chevron-right" size={18} style={{ color: 'var(--text-dim)' }} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    haptics.light();
                    onClose();
                    window.dispatchEvent(new Event('mt-open-welcome-guide'));
                  }}
                  style={{
                    minHeight: '46px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    paddingInline: '2px',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '10px',
                      fontSize: '14.5px',
                      fontWeight: 600,
                    }}
                  >
                    <Icon name="reels" size={18} style={{ color: 'var(--emerald-deep)' }} />
                    <span>Welcome &amp; Contribution Guide</span>
                  </span>
                  <Icon name="chevron-right" size={18} style={{ color: 'var(--text-dim)' }} />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  style={{
                    minHeight: '46px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    paddingInline: '2px',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '10px',
                      fontSize: '14.5px',
                      fontWeight: 600,
                    }}
                  >
                    <Icon name="shield" size={18} style={{ color: 'var(--emerald-deep)' }} />
                    <span>Terms &amp; Conditions</span>
                  </span>
                  <Icon name="chevron-right" size={18} style={{ color: 'var(--text-dim)' }} />
                </button>
              </section>

              {/* App Updates (compare installed vs latest release) */}
              <section className="mt-card" style={{ gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div>
                    <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--emerald-deep)' }}>
                      App Updates
                    </h2>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-dim)', marginTop: '2px' }}>
                      Installed version: <strong>v{CURRENT_APP_VERSION}</strong>
                    </div>
                  </div>
                  {updateCheckInfo?.status === 'available' ? (
                    <Chip tone="emerald">v{updateCheckInfo.latestVersion} available</Chip>
                  ) : updateCheckInfo?.status === 'latest' ? (
                    <Chip tone="emerald">Up to date</Chip>
                  ) : null}
                </div>

                <Button
                  variant="secondary"
                  fullWidth
                  loading={checkingUpdate}
                  onClick={() => void handleCheckForUpdates()}
                >
                  <Icon name="refresh" size={16} />
                  Check for app updates
                </Button>
              </section>

              <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-faint)' }}>
                MuslimTube · v{CURRENT_APP_VERSION}
              </p>
            </div>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
