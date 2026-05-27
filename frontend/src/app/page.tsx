'use client';

import { useEffect, useState } from 'react';
import { AuthPanel } from '@/features/auth/auth-panel';
import { Dashboard } from '@/features/dashboard/dashboard';
import { getStoredUser } from '@/lib/storage';
import { User } from '@/lib/types';

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [showCreateProjectFirst, setShowCreateProjectFirst] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setUser(getStoredUser<User>());
    setReady(true);
  }, []);

  if (!ready) {
    return <main className="min-h-screen bg-surface" />;
  }

  if (!user) {
    return (
      <AuthPanel
        onAuthenticated={(authenticatedUser, mode) => {
          setUser(authenticatedUser);
          setShowCreateProjectFirst(mode === 'register');
        }}
      />
    );
  }

  return (
    <Dashboard
      user={user}
      startOnCreateProject={showCreateProjectFirst}
      onLogout={() => {
        setUser(null);
        setShowCreateProjectFirst(false);
      }}
    />
  );
}
