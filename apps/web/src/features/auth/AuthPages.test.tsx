import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import { LoginPage, RegisterPage } from './AuthPages';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(String(input), init)),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

function renderAt(path: string) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/today" element={<p>Today screen</p>} />
            <Route path="/plan" element={<p>Plan screen</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const user = {
  id: '3b241101-e2bb-4255-8caf-4136c566a962',
  email: 'a@b.co',
  timezone: 'UTC',
  createdAt: '',
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('LoginPage', () => {
  it('shows field validation messages', async () => {
    mockFetch(() => json(401, { error: { code: 'unauthorized', message: 'No session' } }));
    renderAt('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the server error for wrong credentials', async () => {
    mockFetch((url) =>
      url.endsWith('/auth/login')
        ? json(401, {
            error: { code: 'invalid_credentials', message: 'Email or password is incorrect' },
          })
        : json(401, { error: { code: 'unauthorized', message: 'No session' } }),
    );
    renderAt('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
  });

  it('logs in and navigates to today', async () => {
    const fetchMock = mockFetch((url) =>
      url.endsWith('/auth/login')
        ? json(200, { accessToken: 't', expiresIn: 900, user })
        : json(401, { error: { code: 'unauthorized', message: 'No session' } }),
    );
    renderAt('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'A@B.co');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Today screen')).toBeInTheDocument();
    const loginCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/auth/login'));
    expect(JSON.parse(String(loginCall?.[1]?.body))).toEqual({
      email: 'a@b.co',
      password: 'correct horse',
    });
  });
});

describe('RegisterPage', () => {
  it('maps email_taken onto the email field', async () => {
    mockFetch((url) =>
      url.endsWith('/auth/register')
        ? json(409, { error: { code: 'email_taken', message: 'taken' } })
        : json(401, { error: { code: 'unauthorized', message: 'No session' } }),
    );
    renderAt('/register');
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'long enough');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByText(/already exists/)).toBeInTheDocument());
  });
});
