'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { authApi } from '@/lib/auth';
import { EMAIL_VERIFICATION } from '@/lib/constants';
import { EMAIL_VERIFICATION_MESSAGES } from '@/lib/messages';
import { getVerifiedEmailMarkerKey, isEmailVerifiedLocally } from '@/lib/emailVerificationStatus';

const TICK_MS = 1000;

interface ResendVerificationButtonProps {
  email: string;
  /** Seconds to wait before the first resend, e.g. right after a mail was just sent. */
  initialCooldownSeconds?: number;
  disabled?: boolean;
}

export function ResendVerificationButton({
  email,
  initialCooldownSeconds = 0,
  disabled = false,
}: ResendVerificationButtonProps) {
  const [cooldown, setCooldown] = useState(initialCooldownSeconds);
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);
  const [verificationStatus, setVerificationStatus] = useState<'checking' | 'pending' | 'verified'>('checking');

  useEffect(() => {
    let active = true;
    let markerKey: string | undefined;

    const checkVerification = async () => {
      if (!email.trim()) {
        setVerificationStatus('pending');
        return;
      }

      setVerificationStatus('checking');
      try {
        markerKey = await getVerifiedEmailMarkerKey(email);
        const isVerified = await isEmailVerifiedLocally(email);
        if (active) setVerificationStatus(isVerified ? 'verified' : 'pending');
      } catch (error) {
        console.error('Unable to check local email verification status:', error);
        if (active) setVerificationStatus('pending');
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === markerKey) {
        setVerificationStatus(event.newValue ? 'verified' : 'pending');
      }
    };

    window.addEventListener('storage', handleStorage);
    void checkVerification();

    return () => {
      active = false;
      window.removeEventListener('storage', handleStorage);
    };
  }, [email]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleResend = async () => {
    setIsSending(true);
    setFeedback(null);
    try {
      await authApi.resendVerification(email.trim());
      setFeedback({ message: EMAIL_VERIFICATION_MESSAGES.RESEND_SUCCESS, isError: false });
      setCooldown(EMAIL_VERIFICATION.RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setFeedback({
        message: err instanceof Error ? err.message : EMAIL_VERIFICATION_MESSAGES.RESEND_FAILED,
        isError: true,
      });
    } finally {
      setIsSending(false);
    }
  };

  const label = isSending
    ? EMAIL_VERIFICATION_MESSAGES.RESEND_SENDING
    : cooldown > 0
      ? EMAIL_VERIFICATION_MESSAGES.RESEND_COOLDOWN(cooldown)
      : EMAIL_VERIFICATION_MESSAGES.RESEND_BUTTON;

  if (verificationStatus === 'verified') {
    return (
      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
        {EMAIL_VERIFICATION_MESSAGES.RESEND_ALREADY_VERIFIED}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        onClick={handleResend}
        disabled={disabled || verificationStatus === 'checking' || isSending || cooldown > 0 || !email.trim()}
        className="w-full rounded-xl bg-slate-900 py-2.5 text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {label}
      </Button>
      {feedback && (
        <p className={`text-sm ${feedback.isError ? 'text-red-600' : 'text-emerald-700'}`} role="status">
          {feedback.message}
        </p>
      )}
    </div>
  );
}
