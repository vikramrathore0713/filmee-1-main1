import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';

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
        root.dataset.theme = theme;
        root.style.colorScheme = theme;

        const themeColor = theme === 'dark' ? '#080d18' : '#f6f7fb';
        let themeColorTags = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
        if (themeColorTags.length === 0) {
            const themeColorTag = document.createElement('meta');
            themeColorTag.name = 'theme-color';
            document.head.appendChild(themeColorTag);
            themeColorTags = [themeColorTag];
        }
        themeColorTags.forEach((tag) => tag.setAttribute('content', themeColor));

        let statusBarTag = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-status-bar-style"]');
        if (!statusBarTag) {
            statusBarTag = document.createElement('meta');
            statusBarTag.name = 'apple-mobile-web-app-status-bar-style';
            document.head.appendChild(statusBarTag);
        }
        statusBarTag.content = theme === 'dark' ? 'black-translucent' : 'default';
    }, [theme]);

    const setTheme = async (newTheme: Theme) => {
        setThemeState(newTheme);
        try {
            localStorage.setItem('theme', newTheme);
        } catch {
            // The selected theme still applies for this session when storage is restricted.
        }

        if (user && navigator.onLine) {
            void import('../mockDb')
                .then(({ mockDb }) => mockDb.updateUserTheme(user.id, newTheme))
                .catch((error) => {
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
