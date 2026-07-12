import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Film, Sparkles, Users, Star } from 'lucide-react';
import { Button } from './ui';

interface SignupCTAProps {
    variant?: 'inline' | 'locked';
    message?: string;
}

export function SignupCTA({ variant = 'inline', message }: SignupCTAProps) {
    const navigate = useNavigate();

    if (variant === 'locked') {
        // Full-width locked state for Followers tab
        return (
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-center py-12 px-6"
            >
                <div className="relative mx-auto w-20 h-20 mb-6">
                    <div className="absolute inset-0 bg-gradient-to-br from-purple-500/30 to-cyan-500/30 rounded-full blur-xl" />
                    <div className="relative w-full h-full bg-card border border-border rounded-full flex items-center justify-center">
                        <Users className="w-8 h-8 text-muted-foreground" />
                    </div>
                </div>
                <h3 className="text-lg font-bold text-foreground mb-2">
                    {message || 'Sign up to see followers'}
                </h3>
                <p className="text-muted-foreground text-sm mb-6 max-w-xs mx-auto">
                    Join Filmee to connect with movie lovers and see who's following this profile.
                </p>
                <Button
                    onClick={() => navigate('/signup')}
                    className="bg-gradient-to-r from-purple-500 to-cyan-500 hover:from-purple-600 hover:to-cyan-600 text-white border-0 px-6"
                >
                    <Sparkles className="w-4 h-4 mr-2" />
                    Join Filmee
                </Button>
            </motion.div>
        );
    }

    // Inline CTA after content
    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 mb-4"
        >
            <div className="relative overflow-hidden rounded-2xl">
                {/* Gradient background */}
                <div className="absolute inset-0 bg-gradient-to-r from-purple-600/90 via-pink-500/90 to-cyan-500/90" />

                {/* Decorative elements */}
                <div className="absolute top-2 right-4 opacity-20">
                    <Film className="w-24 h-24 text-white" />
                </div>
                <div className="absolute bottom-2 left-4 opacity-20">
                    <Star className="w-16 h-16 text-white" />
                </div>

                {/* Content */}
                <div className="relative p-5 text-center">
                    <h3 className="text-white font-bold text-lg mb-1">
                        {message || 'Want to see more?'}
                    </h3>
                    <p className="text-white/80 text-sm mb-4">
                        Join Filmee to explore full profiles and connect with movie lovers!
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2 justify-center">
                        <Button
                            onClick={() => navigate('/signup')}
                            className="bg-white text-purple-600 hover:bg-white/90 border-0 font-semibold px-5"
                        >
                            Sign up free 🎬
                        </Button>
                        <Button
                            onClick={() => navigate('/login')}
                            variant="outline"
                            className="border-white/50 text-white hover:bg-white/10"
                        >
                            Already have an account?
                        </Button>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
