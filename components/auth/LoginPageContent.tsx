'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useAuthStore } from '@/store/useAuthStore';
import { AuthApiError, authApi } from '@/lib/auth';
import { API_CODES, EMAIL_VERIFICATION, ROUTES, USER_ROLES } from '@/lib/constants';
import { EMAIL_VERIFICATION_MESSAGES } from '@/lib/messages';
import { Business, LoginRequest } from '@/lib/api';
import { resolveAssetUrl } from '@/lib/assets/assetUrl';
import { toast } from 'sonner';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
  password: z
    .string()
    .min(1, 'Password is required')
    .min(6, 'Password must be at least 6 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginPageContent({ businessSlug }: { businessSlug?: string }) {
  const [isLoading, setIsLoading] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [business, setBusiness] = useState<Business | null>(null);
  const [isBusinessLoading, setIsBusinessLoading] = useState(Boolean(businessSlug));
  const [businessError, setBusinessError] = useState<string | null>(null);
  const router = useRouter();
  // useSearchParams can cause prerender/suspense issues during SSR; use a client-only fallback
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams('');
  const { login, setProfile } = useAuthStore();

  useEffect(() => {
    if (!businessSlug) return;

    let active = true;
    setBusiness(null);
    setBusinessError(null);
    setIsBusinessLoading(true);
    authApi.getBusinessBySlug(businessSlug)
      .then((result) => {
        if (active) setBusiness(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setBusinessError(err instanceof Error ? err.message : 'Unable to load institute details');
        }
      })
      .finally(() => {
        if (active) setIsBusinessLoading(false);
      });

    return () => {
      active = false;
    };
  }, [businessSlug]);

  useEffect(() => {
    const reason = searchParams.get('reason');
    if (reason) setError(reason);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });
  // ttrack from where the user is coming from to redirect them back after login
  const getSafeNextPath = (): string | null => {
    const nextPath = searchParams.get('next');
    if (!nextPath) return null;
    if (!nextPath.startsWith('/')) return null;
    if (nextPath.startsWith('//')) return null;
    return nextPath;
  };

  const onSubmit = async (data: LoginFormData) => {
    if (isLoading || isRedirecting) return;
    setIsLoading(true);
    setError(null);
    setUnverifiedEmail(null);
    const payloadEmail = data.email.trim();

    try {
      const payload: LoginRequest & { businessSlug?: string } = {
        ...data,
        email: payloadEmail,
        ...(businessSlug ? { businessSlug } : {}),
      };

      const response = await authApi.login(payload);
      console.log('Login response:', response);
      if (response.user) {
        login(response.user, null);

        const profile = await authApi.getProfile();
        if (profile) {
          setProfile(profile);
        }

        const safeNextPath = getSafeNextPath();
        let redirectPath: string;
        if (profile?.role === USER_ROLES.SUPERADMIN) {
          const isSuperAdminNextPath = safeNextPath?.startsWith(ROUTES.SUPERADMIN.ROOT);
          redirectPath = isSuperAdminNextPath ? safeNextPath! : ROUTES.SUPERADMIN.BUSINESSES;
        } else if (profile?.business?.slug) {
          redirectPath = safeNextPath || `/${profile.business.slug}/dashboard`;
        } else {
          redirectPath = safeNextPath || ROUTES.DASHBOARD;
        }
        setIsRedirecting(true);
        toast.success('Login successful');
        router.push(redirectPath);
      } else {
        setError('Invalid response from server');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
      // The backend message says to verify first; keep the email so the user can request a new link.
      setUnverifiedEmail(
        err instanceof AuthApiError && err.apiCode === API_CODES.EMAIL_NOT_VERIFIED
          ? (err.email ?? payloadEmail)
          : null,
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (businessSlug && isBusinessLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50" role="status">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (businessSlug && (businessError || !business)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {businessError || 'Institute not found'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      {isRedirecting && (
        <div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-white/95"
          role="status"
          aria-live="polite"
          aria-label="Signing in and redirecting"
        >
          <LoadingSpinner size="lg" />
          <p className="text-sm font-medium text-slate-700">Login successful. Redirecting...</p>
        </div>
      )}
      <div
        className={`mx-auto grid w-full gap-8 lg:items-center ${
          businessSlug
            ? 'max-w-6xl lg:grid-cols-[1.05fr_0.95fr] lg:gap-12'
            : 'max-w-5xl lg:grid-cols-2'
        }`}
      >
        <section className="mb-8 lg:mb-0">
          {businessSlug ? (
            <div className="flex flex-col items-start">
              <Image
                src={resolveAssetUrl(business?.logo) ?? '/logo.png'}
                alt={`${business?.instituteName ?? 'Institute'} logo`}
                width={180}
                height={100}
                unoptimized
                className="h-24 w-auto shrink-0 object-contain"
              />
              <h1 className="mt-3 max-w-xl break-words text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl">
                {business?.instituteName || 'Sign in to your institute'}
              </h1>
              {business?.tagline && (
                <p className="mt-1 max-w-lg text-sm leading-6 text-slate-600 sm:text-base">{business.tagline}</p>
              )}
            </div>
          ) : (
            <div>
              <Image
                src="/logo.png"
                alt="Logo"
                width={180}
                height={100}
                className="h-16 w-auto"
                priority
              />
              <h1 className="mt-4 text-4xl font-bold leading-tight text-slate-900">
                Login and Continue Manage Your Pathway of Growth.
              </h1>
            </div>
          )}
        </section>

        <div
          className={`w-full p-6 sm:p-8 ${
            businessSlug
              ? 'rounded-3xl border border-white bg-white/95 shadow-xl shadow-slate-200/60 lg:p-10'
              : 'rounded-2xl border border-slate-200 bg-white shadow-sm'
          }`}
        >
          <div className="mb-6">
            <h2 className={`text-2xl font-semibold text-slate-900 ${businessSlug ? 'tracking-tight' : ''}`}>Sign in</h2>
            {businessSlug && (
              <p className="mt-1 text-sm text-slate-600">Use your institute account to continue.</p>
            )}
            {!businessSlug && (
              <p className="mt-1 text-sm text-slate-600">
                New here?{' '}
                <Link href={ROUTES.REGISTER} className="font-semibold text-cyan-700 hover:text-cyan-800">
                  Register Your Coaching Institute
                </Link>
              </p>
            )}
          </div>

          <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
                {unverifiedEmail && (
                  <Link
                    href={`${ROUTES.RESEND_VERIFICATION}?${EMAIL_VERIFICATION.EMAIL_QUERY_PARAM}=${encodeURIComponent(unverifiedEmail)}`}
                    className="mt-2 block font-semibold text-cyan-700 hover:text-cyan-800"
                  >
                    {EMAIL_VERIFICATION_MESSAGES.LOGIN_RESEND_LINK}
                  </Link>
                )}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Email address
                </label>
                <input
                  {...register('email', {
                    setValueAs: (value) => (typeof value === 'string' ? value.trim() : value),
                  })}
                  id="email"
                  type="email"
                  autoComplete="email"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                  placeholder="you@example.com"
                />
                {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>}
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    {...register('password')}
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 pr-12 text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="h-4 w-4"
                      >
                        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.08-6.32" />
                        <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.77 21.77 0 0 1-3.1 4.26" />
                        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        <path d="M1 1l22 22" />
                      </svg>
                    ) : (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="h-4 w-4"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>
                )}
              </div>
            </div>

            <Button
              type="submit"
              disabled={isLoading || isRedirecting}
              aria-busy={isLoading || isRedirecting}
              className={`w-full rounded-xl py-3 text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
                businessSlug ? 'bg-cyan-700 hover:bg-cyan-800' : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {isLoading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
