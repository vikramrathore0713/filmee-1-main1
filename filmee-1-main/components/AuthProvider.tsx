import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from '../types';
import { mockDb } from '../mockDb';
import { Loader2 } from 'lucide-react';

interface AuthContextType {
  user: User | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, loading: true });

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      try {
        // This relies on mockDb's listener which now also checks cache first
        // But for a "Auth Provider", we want to wait for the definitive answer
        // mockDb.getMe() handles: cache -> wait for firebase -> return
        const currentUser = await mockDb.getMe();
        setUser(currentUser);
      } catch (e) {
        console.error("Auth init failed", e);
      } finally {
        setLoading(false);
      }
    };

    initAuth();

    // We could also subscribe to mockDb changes if mockDb exposed a listener,
    // but mockDb is currently designed as a singleton service.
    // However, for the purpose of the app, checking on mount is usually enough
    // combined with the fact that mockDb updates its internal state.
    // A better way is to listen to firebase directly here or make mockDb emit events.
    // For now, let's trust getMe() on mount + navigation guards.
    
    // IMPROVEMENT: Set up a listener to keep the context in sync
    // mockDb is a class, but it uses firebase auth under the hood.
    // The onAuthStateChanged in mockDb handles internal state.
    // We need to reflect that here.
    
    const unsubscribe = mockDb.onUserChange((updatedUser) => {
        setUser(updatedUser);
        setLoading(false);
    });
    
    return () => {
        unsubscribe();
    };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-950">
        <Loader2 className="w-8 h-8 text-yellow-500 animate-spin" />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  );
};
