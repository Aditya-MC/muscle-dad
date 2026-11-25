import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LoginBodySchema, RegisterBodySchema, type LoginBody } from '@muscle-dad/shared';
import { useAuth } from '../../auth/AuthProvider';
import { postAuthRedirect } from '../../auth/redirect';
import { Mascot } from '../../components/Mascot';
import { Button, TextField } from '../../components/ui';
import { ApiError, NetworkError } from '../../lib/api';
import { useCopy } from '../../lib/copy';

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'rate_limited') return 'Too many attempts. Wait a minute and try again.';
    return err.message;
  }
  if (err instanceof NetworkError)
    return 'Can’t reach the server. Check your connection and try again.';
  return 'Something went wrong. Try again.';
}

function detectTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

function AuthLayout({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 pb-safe pt-safe">
      <div className="flex items-center gap-3 pt-6">
        <Mascot className="h-20 w-20 shrink-0" />
        <div>
          <p className="font-display text-xl font-semibold text-muted">Muscle Dad</p>
          <h1 className="text-3xl">{title}</h1>
        </div>
      </div>
      <p className="text-muted">{intro}</p>
      {children}
    </main>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const copy = useCopy();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginBody>({ resolver: zodResolver(LoginBodySchema) });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const from = (location.state as { from?: string } | null)?.from;
      postAuthRedirect.set(from && from !== '/login' ? from : '/today');
      await login(values);
      // Inside the app router, GuestOnly redirects; standalone (tests) we navigate ourselves.
      navigate(postAuthRedirect.peek() ?? '/today', { replace: true });
    } catch (err) {
      setServerError(describeError(err));
    }
  });

  return (
    <AuthLayout title={copy.loginTitle} intro={copy.onboardingIntro}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        {serverError && (
          <p role="alert" className="rounded-[10px] bg-bad-bg p-3 font-medium text-bad-ink">
            {serverError}
          </p>
        )}
        <Button type="submit" variant="primary" block disabled={isSubmitting}>
          {isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="text-center">
        New here?{' '}
        <Link
          to="/register"
          className="inline-block min-h-11 py-2.5 font-semibold text-accent underline"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}

const RegisterFormSchema = RegisterBodySchema.omit({ timezone: true });
type RegisterForm = { email: string; password: string };

export function RegisterPage() {
  const { register: signUp } = useAuth();
  const copy = useCopy();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({ resolver: zodResolver(RegisterFormSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const timezone = detectTimeZone();
      postAuthRedirect.set('/plan');
      await signUp({ ...values, ...(timezone ? { timezone } : {}) });
      navigate(postAuthRedirect.peek() ?? '/today', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_taken') {
        setError('email', {
          message: 'An account with this email already exists. Log in instead?',
        });
      } else {
        setServerError(describeError(err));
      }
    }
  });

  return (
    <AuthLayout title={copy.registerTitle} intro={copy.onboardingIntro}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password?.message}
          {...register('password')}
        />
        {serverError && (
          <p role="alert" className="rounded-[10px] bg-bad-bg p-3 font-medium text-bad-ink">
            {serverError}
          </p>
        )}
        <Button type="submit" variant="primary" block disabled={isSubmitting}>
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="text-center">
        Already have an account?{' '}
        <Link
          to="/login"
          className="inline-block min-h-11 py-2.5 font-semibold text-accent underline"
        >
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
