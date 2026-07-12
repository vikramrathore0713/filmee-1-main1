import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { mockDb } from '../mockDb';

type Theme = 'dark' | 'light';

interface ThemeContextType {
    theme: Theme;
    setTheme: (theme: Theme) => Promise<void>;
    toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { user } = useAuth();
    const [theme, setThemeState] = useState<Theme>('dark'); // Default to dark

    // Initialize theme from user profile or local storage
    useEffect(() => {
        if (user?.theme) {
            setThemeState(user.theme);
        } else {
            // Fallback to local storage if user not logged in or theme not set
            try {
                const savedTheme = localStorage.getItem('theme') as Theme;
                if (savedTheme === 'dark' || savedTheme === 'light') {
                    setThemeState(savedTheme);
                }
            } catch {
                // Some browser privacy modes block storage; the in-memory default still works.
            }
        }
    }, [user]);

    // Update html class when theme changes
    useEffect(() => {
        const root = window.document.documentElement;
        root.classList.remove('light', 'dark');
        root.classList.add(theme);
    }, [theme]);

    const setTheme = async (newTheme: Theme) => {
        setThemeState(newTheme);
        localStorage.setItem('theme', newTheme);

        if (user) {
            void mockDb.updateUserTheme(user.id, newTheme).catch((error) => {
                console.error("Failed to sync theme to backend", error);
            });
        }
    };

    const toggleTheme = () => {
        void setTheme(theme === 'dark' ? 'light' : 'dark');
    };

    return (
        <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};
