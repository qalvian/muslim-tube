import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { SUPPORT_CONTACT_EMAIL } from '@muslimtube/shared';
import { IconButton } from '@/design/components';
import { useAndroidBackHandler } from '@/overlays';

export type LegalDocType = 'privacy' | 'terms';

interface LegalSection {
  heading: string;
  paragraphs: string[];
}

const EFFECTIVE_DATE = 'December 7, 2026';

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: '1. Overview & Commitment to Privacy',
    paragraphs: [
      'MuslimTube ("we", "our", "the platform") respects your privacy and handles personal data transparently and securely. This Privacy Policy describes what information we collect, how it is processed, how YouTube embeds operate without video re-hosting, and how you can exercise control over your account and content.',
    ],
  },
  {
    heading: '2. Information We Collect',
    paragraphs: [
      'Account & Identity Information: When you sign in via Google OAuth, we receive your verified Google account name, email address, unique Firebase UID, and optional profile avatar URL. During onboarding, we collect your age eligibility confirmation (18+) and country selection. If you apply for admin moderation access or submit an urgent support inquiry, we also collect the contact phone number, legal name, and message you provide.',
      'Community Content & Activity: We store photo posts (including compressed dimensions and public image URLs), rich-text posts, optional captions, YouTube Shorts metadata (title, channel title, thumbnail URL, duration, and public video ID — never downloaded video streams), comments/replies (up to 1,000 characters), likes, and content reports.',
      'Local Device Storage & Caching: App preferences (such as caption visibility, double-tap like, and haptic feedback) plus local feed/bookmark caches are stored strictly on your device to reduce data consumption and improve responsiveness.',
    ],
  },
  {
    heading: '3. How We Use Information',
    paragraphs: [
      'We use collected data strictly to authenticate users securely, enforce the 18+ age requirement, prevent automated spam and abuse, enforce rolling daily submission quotas, moderate community submissions prior to public display, maintain like counts and threaded discussions, and respond to legal, safety, or support inquiries.',
      'We do not sell, rent, or broker your personal information to third-party advertisers, data brokers, or behavioral tracking networks.',
    ],
  },
  {
    heading: '4. Sharing & Public Visibility',
    paragraphs: [
      'Approved posts are visible to signed-in MuslimTube members on the Home feed. When an approved post is shared using its public share link (/p/...), that post’s content and author display name may be viewed by recipients who open that link.',
      'Your email address, phone number, verified Google account name (when distinct from your nickname), pending/rejected moderation history, and private settings are never publicly displayed to other regular members.',
    ],
  },
  {
    heading: '5. Official YouTube Embedding & Third-Party Services',
    paragraphs: [
      'MuslimTube does NOT download, rip, copy, transcode, store, cache, or re-host YouTube video or audio files on any MuslimTube server. All Reels are streamed directly from YouTube’s servers through the official YouTube IFrame Player API with creator attribution preserved. Interactions with the embedded player are governed by Google’s Privacy Policy (https://policies.google.com/privacy) and YouTube’s Terms of Service (https://www.youtube.com/t/terms).',
      'Core infrastructure uses Google Firebase (Authentication, Cloud Firestore, Realtime Database) for account security and database persistence, and Cloudinary for approved community image delivery.',
    ],
  },
  {
    heading: '6. Security, Data Retention & Your Rights',
    paragraphs: [
      'All state-changing API routes require verified Firebase ID tokens, server-side schema validation, rate limiting, and strict database security rules. Moderators review community submissions before publication.',
      'You may permanently delete any of your own posts, comments, or replies at any time inside the app, or delete your account via Settings/Account controls. Deleting a post removes its database entry, associated Cloudinary photo asset, likes, and comment thread.',
    ],
  },
  {
    heading: '7. Legal Contact & Takedown Requests',
    paragraphs: [
      `For privacy questions, data deletion assistance, urgent safety reports, or copyright/DMCA notices, contact us directly at ${SUPPORT_CONTACT_EMAIL} or via the Urgent Contact form inside Settings. We respond promptly to verified requests.`,
    ],
  },
];

const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: '1. Acceptance of Terms',
    paragraphs: [
      'By accessing or using MuslimTube, you agree to be legally bound by these Terms & Conditions, our Privacy Policy, and all applicable laws. If you do not agree to every provision herein, you must immediately cease using the app and sign out.',
    ],
  },
  {
    heading: '2. Eligibility (Strict 18+ Community)',
    paragraphs: [
      'MuslimTube is intended strictly for individuals aged 18 years or older. By completing onboarding, you represent and warrant that you are at least 18 years old and that all registration details you submit are truthful and accurate.',
    ],
  },
  {
    heading: '3. Community Standards & Prohibited Conduct',
    paragraphs: [
      'MuslimTube exists for beneficial, respectful, and lawful community sharing. You agree NOT to post, upload, comment, link, or submit any material that:',
      '• Contains hate speech, harassment, threats, defamation, impersonation, or incitement to violence.',
      '• Depicts nudity, sexually explicit content, graphic violence, illegal acts, or extremist propaganda.',
      '• Includes spam, phishing links, fake phone numbers, automated scraping, or hashtags (#) inside captions.',
      '• Infringes any copyright, trademark, privacy, publicity, or intellectual property right of any third party.',
    ],
  },
  {
    heading: '4. YouTube Content Policy Compliance & Non-Rehosting Guarantee',
    paragraphs: [
      'MuslimTube strictly respects YouTube’s Terms of Service, YouTube API Services Terms, and creator rights. MuslimTube functions solely as an index of publicly available YouTube Shorts played exclusively through the official YouTube IFrame Embed Player (`youtube.com/embed/...`).',
      'MuslimTube NEVER downloads, extracts, mirrors, re-encodes, alters, bypasses region/embed restrictions on, or re-hosts YouTube videos or audio on its own servers. Video playback and hosting remain 100% with YouTube. Any YouTube video marked unembeddable, private, non-Short, or restricted by its creator is automatically blocked prior to submission.',
    ],
  },
  {
    heading: '5. User Submissions, Moderation & Quotas',
    paragraphs: [
      'Uploads are governed by rolling 24-hour quotas (up to 5 text posts, 2 photos, and 100 embeddable Shorts per 24 hours for members). Member submissions remain in a moderation queue until approved by authorized moderators. MuslimTube reserves the absolute right, at its sole discretion and without prior notice or liability, to reject, hide, remove any content, or suspend/terminate any account.',
    ],
  },
  {
    heading: '6. Intellectual Property, Safe Harbor & DMCA Takedowns',
    paragraphs: [
      'You retain ownership of original photos and text you author, and grant MuslimTube a worldwide, non-exclusive, royalty-free license solely to store, display, compress, and distribute your approved submissions within MuslimTube (including public /p/... share previews).',
      `MuslimTube complies with applicable copyright safe-harbor frameworks (including DMCA principles). If you believe any post or embedded link infringes your rights, email ${SUPPORT_CONTACT_EMAIL} with the post link or video ID and ownership details for expeditious review and removal.`,
    ],
  },
  {
    heading: '7. User Responsibility & Indemnification',
    paragraphs: [
      'Community members bear sole legal responsibility for all text, images, comments, and links they submit. To the fullest extent permitted by law, you agree to indemnify and hold harmless MuslimTube, Qurevo Technologies, and its administrators from any claims, damages, liabilities, or expenses arising from your content or breach of these Terms.',
    ],
  },
  {
    heading: '8. Disclaimer of Warranties, Limitation of Liability & Severability',
    paragraphs: [
      'MuslimTube is provided on an "AS IS" and "AS AVAILABLE" basis without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, uptime, or non-infringement. Views expressed by users belong solely to their respective authors and do not reflect MuslimTube’s endorsement.',
      `To the maximum extent permitted by applicable law, MuslimTube and its operators shall not be liable for any indirect, incidental, consequential, special, or punitive damages, or loss of data arising from use of the app. If any provision of these Terms is held unenforceable, the remaining provisions shall remain in full force and effect. Official notices may be sent to ${SUPPORT_CONTACT_EMAIL}.`,
    ],
  },
];

interface LegalDocumentSheetProps {
  docType: LegalDocType | null;
  onClose: () => void;
}

export function LegalDocumentSheet({ docType, onClose }: LegalDocumentSheetProps) {
  useAndroidBackHandler(Boolean(docType), onClose);

  useEffect(() => {
    if (!docType) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docType, onClose]);

  const title = docType === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions';
  const sections = docType === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS;

  return createPortal(
    <AnimatePresence>
      {docType ? (
        <m.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 940,
            background: 'var(--bg-soft)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <header
            style={{
              paddingTop: 'calc(12px + var(--sat))',
              paddingInline: '16px',
              paddingBottom: '12px',
              background: 'var(--surface)',
              borderBottom: '1px solid var(--stroke)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <IconButton icon="arrow-left" label={`Close ${title}`} onClick={onClose} />
              <div>
                <h1 style={{ fontSize: '18px', fontWeight: 800 }}>{title}</h1>
                <p style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                  Effective {EFFECTIVE_DATE}
                </p>
              </div>
            </div>
          </header>

          <div
            className="no-scrollbar"
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '18px 16px',
              paddingBottom: 'calc(36px + var(--sab))',
            }}
          >
            <div
              style={{
                maxWidth: '560px',
                marginInline: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              {sections.map((sec) => (
                <section
                  key={sec.heading}
                  className="mt-card"
                  style={{ gap: '8px', padding: '16px 18px' }}
                >
                  <h2 style={{ fontSize: '15.5px', fontWeight: 700, color: 'var(--ink)' }}>
                    {sec.heading}
                  </h2>
                  {sec.paragraphs.map((p, idx) => (
                    <p
                      key={idx}
                      style={{
                        fontSize: '14px',
                        lineHeight: 1.6,
                        color: 'var(--text-dim)',
                      }}
                    >
                      {p}
                    </p>
                  ))}
                </section>
              ))}
            </div>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
