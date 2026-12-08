import { useMemo, useState, type FormEvent } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Button, Icon, Input } from '@/design/components';
import { LegalDocumentSheet, type LegalDocType } from '@/features/legal/LegalDocumentSheet';
import { COUNTRIES, type CountryItem } from '@/lib/countries';
import { isDevPreviewEnabled } from '@/lib/env';
import { getFirebaseDb } from '@/lib/firebase';
import { haptics } from '@/lib/haptics';
import { BottomSheet, useDialog } from '@/overlays';
import { useAuth } from './authContext';
import { markWelcomeWalkthroughPending } from './WelcomeWalkthrough';

export default function OnboardingScreen() {
  const { user, setProfile, signOut, refreshSession } = useAuth();
  const { alert, toast } = useDialog();

  const [name, setName] = useState(user?.displayName ?? '');
  const [ageInput, setAgeInput] = useState('');
  const [country, setCountry] = useState<CountryItem | null>(null);
  const [accepted, setAccepted] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [errors, setErrors] = useState<{
    name?: string;
    age?: string;
    country?: string;
    terms?: string;
  }>({});

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    );
  }, [countryQuery]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanName = name.trim();
    const parsedAge = Number.parseInt(ageInput.trim(), 10);
    const nextErrors: typeof errors = {};

    if (!cleanName || cleanName.length < 2) {
      nextErrors.name = 'Please enter your full name.';
    } else if (cleanName.length > 80) {
      nextErrors.name = 'Name must be 80 characters or fewer.';
    }

    if (!ageInput.trim() || !Number.isInteger(parsedAge) || Number.isNaN(parsedAge)) {
      nextErrors.age = 'Please enter your age.';
    } else if (parsedAge < 18) {
      await alert({
        title: '18+ only',
        message: 'MuslimTube is only available for people aged 18 and older.',
        buttonText: 'OK',
      });
      await signOut();
      return;
    } else if (parsedAge > 120) {
      nextErrors.age = 'Please enter a valid age.';
    }

    if (!country) {
      nextErrors.country = 'Please choose your country.';
    }

    if (!accepted) {
      nextErrors.terms = 'Please accept the Terms and Privacy Policy.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !country) {
      return;
    }

    setSaving(true);
    try {
      const now = Date.now();
      const profileData = {
        name: cleanName,
        email: user.email,
        photoURL: user.photoURL,
        age: parsedAge,
        country: country.name,
        countryCode: country.code,
        createdAt: now,
        profileCompleted: true,
        acceptedTermsAt: now,
      };

      if (!isDevPreviewEnabled()) {
        await setDoc(doc(getFirebaseDb(), 'users', user.uid), profileData);
      }

      haptics.success();
      markWelcomeWalkthroughPending(user.uid);
      setProfile({ uid: user.uid, ...profileData, verifiedName: user.displayName ?? cleanName });
      void refreshSession().catch(() => {});
      toast({ message: 'Welcome to MuslimTube', tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Could not save profile',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main
      style={{
        position: 'relative',
        zIndex: 1,
        minHeight: '100dvh',
        padding: '24px',
        paddingTop: 'calc(28px + var(--sat))',
        paddingBottom: 'calc(28px + var(--sab))',
        maxWidth: '460px',
        marginInline: 'auto',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          borderRadius: 'var(--r-card-lg)',
          boxShadow: 'var(--shadow-md)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        <div>
          <h1 style={{ fontSize: 'var(--text-xl)' }}>Complete your profile</h1>
          <p style={{ marginTop: '4px', fontSize: 'var(--text-sm)', color: 'var(--text-dim)' }}>
            One quick step before entering MuslimTube.
          </p>
        </div>

        <Input
          label="Full name"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          error={errors.name}
          autoComplete="name"
        />

        <Input
          label="Age (18+)"
          placeholder="e.g. 24"
          inputMode="numeric"
          pattern="[0-9]*"
          value={ageInput}
          onChange={(e) => setAgeInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
          error={errors.age}
        />

        <div className="mt-field">
          <span className="mt-field__label">Country</span>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className={['mt-input', errors.country ? 'mt-input--error' : ''].join(' ')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              textAlign: 'start',
            }}
          >
            <span style={{ color: country ? 'var(--ink)' : 'var(--text-faint)' }}>
              {country ? `${country.flag} ${country.name} (${country.code})` : 'Select country'}
            </span>
            <Icon name="chevron-right" size={18} style={{ color: 'var(--text-dim)' }} />
          </button>
          {errors.country ? (
            <span role="alert" className="mt-field__error">
              {errors.country}
            </span>
          ) : null}
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            minHeight: '44px',
            cursor: 'pointer',
            fontSize: 'var(--text-sm)',
            color: 'var(--text-dim)',
          }}
        >
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            style={{
              width: '20px',
              height: '20px',
              marginTop: '2px',
              accentColor: 'var(--emerald)',
              flexShrink: 0,
            }}
          />
          <span>
            I accept the{' '}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setLegalDoc('terms');
              }}
              style={{
                color: 'var(--emerald-deep)',
                fontWeight: 700,
                textDecoration: 'underline',
              }}
            >
              Terms &amp; Conditions
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setLegalDoc('privacy');
              }}
              style={{
                color: 'var(--emerald-deep)',
                fontWeight: 700,
                textDecoration: 'underline',
              }}
            >
              Privacy Policy
            </button>{' '}
            (including that approved posts shared by link are publicly viewable).
          </span>
        </label>
        {errors.terms ? (
          <span role="alert" className="mt-field__error">
            {errors.terms}
          </span>
        ) : null}

        <Button type="submit" variant="primary" fullWidth loading={saving}>
          Continue
        </Button>

        <Button type="button" variant="ghost" size="sm" onClick={() => void signOut()}>
          Sign out
        </Button>
      </form>

      <BottomSheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Select country">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Input
            placeholder="Search country or code"
            value={countryQuery}
            onChange={(e) => setCountryQuery(e.target.value)}
            autoFocus
          />

          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '48dvh', overflowY: 'auto' }}>
            {filteredCountries.map((item) => {
              const selected = country?.code === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    haptics.light();
                    setCountry(item);
                    setErrors((prev) => ({ ...prev, country: undefined }));
                    setPickerOpen(false);
                  }}
                  style={{
                    minHeight: '48px',
                    paddingInline: '12px',
                    borderRadius: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: selected ? 'var(--mint)' : 'transparent',
                    color: selected ? 'var(--emerald-deep)' : 'var(--ink)',
                    fontWeight: selected ? 700 : 500,
                    fontSize: 'var(--text-md)',
                  }}
                >
                  <span>
                    {item.flag} {item.name}
                  </span>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-dim)' }}>
                    {item.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </BottomSheet>

      <LegalDocumentSheet docType={legalDoc} onClose={() => setLegalDoc(null)} />
    </main>
  );
}
