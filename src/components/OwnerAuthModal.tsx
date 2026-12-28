import { FormEvent, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogIn, ShieldCheck, User, UserPlus, X } from 'lucide-react';
import { Locale } from '../types';
import { TRANSLATIONS } from '../i18n';
import { authenticateOwner, fetchAuthStatus } from '../services/tournamentApi';

interface OwnerAuthModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  configured: boolean;
  onConfiguredChange: (configured: boolean) => void;
  onAuthenticated: (session: { token: string; username: string }) => void;
}

/**
 * Username & Password Owner Authentication Modal in Midnight Sapphire Navy & Burnished Gold.
 * Supports first-run owner claim (when no credentials exist yet) and standard owner sign-in.
 */
export function OwnerAuthModal({
  open,
  onClose,
  locale,
  configured,
  onConfiguredChange,
  onAuthenticated,
}: OwnerAuthModalProps) {
  const t = TRANSLATIONS[locale];
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<'login' | 'setup'>(() => (configured ? 'login' : 'setup'));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMode(configured ? 'login' : 'setup');
  }, [configured]);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setPassword('');
      return;
    }
    let cancelled = false;
    void fetchAuthStatus(null).then((status) => {
      if (!cancelled) {
        onConfiguredChange(status.configured);
        setMode(status.configured ? 'login' : 'setup');
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, onConfiguredChange]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    const cleanPass = password.trim();
    if (!cleanUser || !cleanPass) {
      setErrorMsg(t.authInvalidCredentials);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await authenticateOwner(
        cleanUser,
        cleanPass,
        mode === 'login' ? true : configured
      );
      onConfiguredChange(true);
      onAuthenticated({ token: result.token, username: result.username });
      setPassword('');
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.toLowerCase().includes('invalid')) {
        setErrorMsg(t.authInvalidCredentials);
      } else if (message) {
        setErrorMsg(message);
      } else {
        setErrorMsg(t.authGenericError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#020308]/88"
      dir={t.dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#080B14] border-2 border-[#E2B24E]/55 shadow-[0_30px_80px_rgba(0,0,0,0.92)] overflow-hidden modal-reveal">
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#FFE184] to-transparent" />

        <form onSubmit={handleSubmit} className="p-6">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0D1220] border border-[#F5C451]/50 flex items-center justify-center text-[#FFE184] shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 id="owner-auth-title" className="text-lg font-bold text-[#FFF8E7]">
                  {t.ownerAuthTitle}
                </h2>
                <p className="text-xs text-[#B6C5DC] mt-0.5 leading-relaxed">
                  {t.ownerAuthSubtitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="w-8 h-8 rounded-lg bg-[#0D1220] hover:bg-[#171E32] text-[#D8E2F2] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!configured && mode === 'setup' && (
            <div className="mb-4 p-3 rounded-xl bg-[#11233D]/70 border border-[#F5C451]/40 text-xs text-[#FFE8A3] leading-relaxed flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-[#FFE184] shrink-0 mt-0.5" />
              <span>
                {locale === 'ar'
                  ? 'هذه هي المرة الأولى: اختر اسم مستخدم وكلمة مرور لحساب المالك وسيتم حفظهما بشكل مشفّر لتسجيل الدخول لاحقاً.'
                  : locale === 'fr'
                  ? 'Première configuration : choisissez le nom d’utilisateur et le mot de passe du propriétaire.'
                  : 'First-time setup: choose your owner username and password to claim access.'}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-[#2E1118] border border-[#F43F5E]/45 text-xs text-[#FECDD3] leading-relaxed">
              {errorMsg}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label
                htmlFor="owner-username-input"
                className="block text-xs font-semibold text-[#E5D4B3] mb-1.5"
              >
                {t.emailOrUserLabel}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#D4B46A] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  id="owner-username-input"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  required
                  minLength={3}
                  maxLength={64}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.emailOrUserPlaceholder}
                  className="w-full h-11 ps-10 pe-3.5 rounded-xl bg-[#04060D] border border-[#E2B24E]/40 focus:border-[#FFE184] text-sm text-[#FFF8E7] placeholder-[#64748B] outline-none transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="owner-password-input"
                className="block text-xs font-semibold text-[#E5D4B3] mb-1.5"
              >
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#D4B46A] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  id="owner-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                  required
                  minLength={4}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full h-11 ps-10 pe-11 rounded-xl bg-[#04060D] border border-[#E2B24E]/40 focus:border-[#FFE184] text-sm text-[#FFF8E7] placeholder-[#64748B] outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 -translate-y-1/2 end-2 w-8 h-8 rounded-lg hover:bg-[#141A2D] text-[#94A3B8] hover:text-[#FFE184] flex items-center justify-center cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 px-4 rounded-xl bg-gradient-to-b from-[#FFE184] via-[#F5C451] to-[#C6811E] hover:from-[#FFF0AA] hover:to-[#D99126] text-[#1D1103] text-sm font-extrabold shadow-[0_6px_20px_rgba(245,196,81,0.35)] flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-55"
            >
              {mode === 'setup' ? (
                <UserPlus className="w-4 h-4 shrink-0" />
              ) : (
                <LogIn className="w-4 h-4 shrink-0" />
              )}
              <span>{mode === 'setup' ? t.createOwnerBtn : t.signInBtn}</span>
            </button>

            {!configured && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setMode((prev) => (prev === 'setup' ? 'login' : 'setup'));
                }}
                className="w-full py-2 text-xs font-semibold text-[#D4B46A] hover:text-[#FFE184] transition-colors cursor-pointer"
              >
                {mode === 'setup' ? t.switchToSignIn : t.switchToCreate}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
