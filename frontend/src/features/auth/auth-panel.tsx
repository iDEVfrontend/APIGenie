'use client';

import { FormEvent, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { setSession } from '@/lib/storage';
import { User } from '@/lib/types';
import { login, register } from '@/services/auth.service';

export function AuthPanel({ onAuthenticated }: { onAuthenticated: (user: User, mode: 'login' | 'register') => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response =
        mode === 'login'
          ? await login({ email, password })
          : await register({ email, password, fullName: fullName || undefined });
      setSession(response);
      onAuthenticated(response.user, mode);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4">
      <section className="w-full max-w-md rounded-lg border border-border bg-white p-6 shadow-soft">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-teal-50 text-accent">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 className="text-xl font-semibold">APIGenie</h1>
            <p className="text-sm text-muted">API QA and security validation</p>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-md border border-border bg-surface p-1">
          <Button type="button" variant={mode === 'login' ? 'primary' : 'ghost'} onClick={() => setMode('login')}>
            Login
          </Button>
          <Button type="button" variant={mode === 'register' ? 'primary' : 'ghost'} onClick={() => setMode('register')}>
            Register
          </Button>
        </div>

        <form className="space-y-3" onSubmit={submit}>
          {mode === 'register' && (
            <label className="block text-sm font-medium">
              Full name
              <Input className="mt-1" value={fullName} onChange={(event) => setFullName(event.target.value)} />
            </label>
          )}
          <label className="block text-sm font-medium">
            Email
            <Input
              className="mt-1"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <Input
              className="mt-1"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </label>
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}
          <Button className="w-full" disabled={loading}>
            {loading ? 'Working...' : mode === 'login' ? 'Login' : 'Create account'}
          </Button>
        </form>
      </section>
    </main>
  );
}
