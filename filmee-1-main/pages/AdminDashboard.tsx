import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { mockDb } from '../mockDb';
import { auth } from '../src/firebase';
import { User } from '../types';
import { GlassHeader } from '../components/GlassHeader';
import { FaUserShield, FaUsers, FaTrash, FaBan, FaCheck, FaChartBar, FaChevronDown, FaChevronUp, FaSync } from 'react-icons/fa';
import { showAppConfirm, showAppToast } from '../components/NetworkProvider';

interface TopReviewedMovie {
    movieId: string;
    movieTitle: string;
    moviePoster: string;
    reviewCount: number;
    ratingBreakdown: {
        terrible: number;
        oneTimeWatch: number;
        recommended: number;
        thisIsCinema: number;
    };
}

interface UserReviewAnalytics {
    userId: string;
    displayName: string;
    username: string;
    avatar: string;
    reviewCount: number;
    movies: {
        movieId: string;
        movieTitle: string;
        moviePoster: string;
        rating: number;
        ratingLabel: string;
        createdAt: string;
    }[];
}

const AdminDashboard: React.FC = () => {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState<'users' | 'content' | 'reports' | 'analytics'>('users');
    const [users, setUsers] = useState<User[]>([]);
    const [content, setContent] = useState<any[]>([]);
    const [reports, setReports] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [currentUser, setCurrentUser] = useState<User | null>(null);

    // Analytics state
    const [topMovies, setTopMovies] = useState<TopReviewedMovie[]>([]);
    const [analyticsLoading, setAnalyticsLoading] = useState(false);
    const [dateFilterMode, setDateFilterMode] = useState<'last7days' | 'custom'>('last7days');
    const [customStartDate, setCustomStartDate] = useState<string>(() => {
        const today = new Date();
        return today.toISOString().split('T')[0];
    });
    const [customEndDate, setCustomEndDate] = useState<string>('');

    // User reviews analytics state
    const [userReviewsData, setUserReviewsData] = useState<UserReviewAnalytics[]>([]);
    const [userReviewsLoading, setUserReviewsLoading] = useState(false);
    const [ratingFilter, setRatingFilter] = useState<'all' | 'terrible' | 'oneTimeWatch' | 'recommended' | 'thisIsCinema'>('all');
    const [expandedUsers, setExpandedUsers] = useState<Set<string>>(new Set());

    // Bulk sync state
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncProgress, setSyncProgress] = useState({ current: 0, total: 0, username: '' });

    useEffect(() => {
        const checkAuth = async () => {
            // Force fetch from server to ensure latest role
            const user = await mockDb.getMe();
            setCurrentUser(user);

            if (user && user.isAdmin) {
                fetchData();
            } else {
                setLoading(false);
            }
        };
        checkAuth();
    }, [navigate]);

    // Fetch analytics when tab becomes active or filter changes
    useEffect(() => {
        if (activeTab === 'analytics' && currentUser?.isAdmin) {
            fetchAnalytics();
        }
    }, [activeTab, dateFilterMode, customStartDate, customEndDate, currentUser]);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [fetchedUsers, fetchedContent, fetchedReports] = await Promise.all([
                mockDb.getAllUsers(),
                mockDb.getAllContent(),
                mockDb.getPendingReports()
            ]);
            setUsers(fetchedUsers);
            setContent(fetchedContent);
            setReports(fetchedReports);
        } catch (error) {
            console.error("Failed to fetch admin data", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchAnalytics = async () => {
        setAnalyticsLoading(true);
        try {
            let startDate: Date;
            let endDate: Date;

            if (dateFilterMode === 'last7days') {
                endDate = new Date();
                endDate.setHours(23, 59, 59, 999);
                startDate = new Date();
                startDate.setDate(startDate.getDate() - 7);
                startDate.setHours(0, 0, 0, 0);
            } else {
                // Custom range or single day
                startDate = new Date(customStartDate);
                startDate.setHours(0, 0, 0, 0);

                if (customEndDate) {
                    endDate = new Date(customEndDate);
                    endDate.setHours(23, 59, 59, 999);
                } else {
                    // Single day
                    endDate = new Date(customStartDate);
                    endDate.setHours(23, 59, 59, 999);
                }
            }

            const movies = await mockDb.getTopReviewedMovies(startDate, endDate);
            setTopMovies(movies);
        } catch (error) {
            console.error("Failed to fetch analytics", error);
        } finally {
            setAnalyticsLoading(false);
        }
    };

    // Fetch user reviews when filter changes
    useEffect(() => {
        if (activeTab === 'analytics' && currentUser?.isAdmin) {
            fetchUserReviews();
        }
    }, [activeTab, ratingFilter, dateFilterMode, customStartDate, customEndDate, currentUser]);

    const fetchUserReviews = async () => {
        setUserReviewsLoading(true);
        try {
            let startDate: Date;
            let endDate: Date;

            if (dateFilterMode === 'last7days') {
                endDate = new Date();
                endDate.setHours(23, 59, 59, 999);
                startDate = new Date();
                startDate.setDate(startDate.getDate() - 7);
                startDate.setHours(0, 0, 0, 0);
            } else {
                startDate = new Date(customStartDate);
                startDate.setHours(0, 0, 0, 0);

                if (customEndDate) {
                    endDate = new Date(customEndDate);
                    endDate.setHours(23, 59, 59, 999);
                } else {
                    endDate = new Date(customStartDate);
                    endDate.setHours(23, 59, 59, 999);
                }
            }

            const userData = await mockDb.getUserReviewsAnalytics(startDate, endDate, ratingFilter);
            setUserReviewsData(userData);
        } catch (error) {
            console.error("Failed to fetch user reviews analytics", error);
        } finally {
            setUserReviewsLoading(false);
        }
    };

    const toggleUserExpanded = (userId: string) => {
        setExpandedUsers(prev => {
            const newSet = new Set(prev);
            if (newSet.has(userId)) {
                newSet.delete(userId);
            } else {
                newSet.add(userId);
            }
            return newSet;
        });
    };

    const getRatingBadgeClass = (ratingLabel: string): string => {
        switch (ratingLabel) {
            case 'TERRIBLE': return 'bg-red-500 text-white';
            case 'ONE TIME WATCH': return 'bg-yellow-500 text-black';
            case 'RECOMMENDED': return 'bg-green-500 text-white';
            case 'THIS IS CINEMA': return 'bg-blue-600 text-white';
            default: return 'bg-gray-500 text-white';
        }
    };

    const handleSuspend = async (userId: string, currentStatus?: boolean) => {
        const action = currentStatus ? "unsuspend" : "suspend";
        if (!(await showAppConfirm({
            title: `${currentStatus ? 'Unsuspend' : 'Suspend'} user?`,
            message: `This will ${action} this Filmee account.`,
            confirmLabel: currentStatus ? 'Unsuspend' : 'Suspend',
            tone: currentStatus ? 'default' : 'destructive',
        }))) return;

        try {
            if (currentStatus) {
                await mockDb.unsuspendUser(userId);
            } else {
                await mockDb.suspendUser(userId);
            }
            // Refresh users locally
            setUsers(users.map(u => u.id === userId ? { ...u, isSuspended: !currentStatus } : u));
        } catch (error) {
            console.error("Failed to toggle suspend status", error);
        }
    };

    const handleUpdateBadge = async (userId: string, badge: string) => {
        try {
            // Convert empty string to null to remove badge
            const verificationBadge = badge === 'none' ? null : badge as 'bronze' | 'silver' | 'blue' | 'gold';
            await mockDb.updateUser(userId, { verificationBadge });
            // Refresh users locally
            setUsers(users.map(u => u.id === userId ? { ...u, verificationBadge } : u));
        } catch (error) {
            console.error("Failed to update badge", error);
            showAppToast('The badge could not be updated.', 'error');
        }
    };

    const handleDeleteContent = async (id: string, type: 'dialog' | 'review') => {
        if (!(await showAppConfirm({
            title: 'Delete content?',
            message: 'This permanently removes the selected content.',
            confirmLabel: 'Delete',
            tone: 'destructive',
        }))) return;
        try {
            await mockDb.deleteContent(id, type);
            setContent(content.filter(c => c.id !== id));
        } catch (error) {
            console.error("Failed to delete content", error);
        }
    };

    const handleResolveReport = async (reportId: string, action: 'keep' | 'delete_tweet' | 'ban_user') => {
        const actionLabel = action.replaceAll('_', ' ');
        if (!(await showAppConfirm({
            title: 'Resolve report?',
            message: `Apply the “${actionLabel}” moderation action?`,
            confirmLabel: 'Apply action',
            tone: action === 'keep' ? 'default' : 'destructive',
        }))) return;
        try {
            await mockDb.resolveReport(reportId, action);
            setReports(reports.filter(r => r.id !== reportId));

            // If content was deleted, remove from content list too if present
            if (action === 'delete_tweet' || action === 'ban_user') {
                // We might need to refresh content or optimistically remove if we know the ID
                // For now, just refreshing reports is enough for this tab
            }
        } catch (error) {
            console.error("Failed to resolve report", error);
            showAppToast('The report could not be resolved.', 'error');
        }
    };

    const handleSyncAllUsers = async () => {
        if (isSyncing) return;
        if (!(await showAppConfirm({
            title: 'Sync every user?',
            message: 'This updates usernames, avatars, and badges across existing posts and may take a while.',
            confirmLabel: 'Start sync',
        }))) return;

        setIsSyncing(true);
        setSyncProgress({ current: 0, total: 0, username: '' });

        try {
            const result = await mockDb.syncAllUsers((current, total, username) => {
                setSyncProgress({ current, total, username });
            });
            showAppToast(`Sync complete: ${result.synced} users, ${result.errors} errors.`, result.errors ? 'info' : 'success');
        } catch (error: any) {
            console.error('Sync failed', error);
            showAppToast('The user sync could not be completed.', 'error');
        } finally {
            setIsSyncing(false);
            setSyncProgress({ current: 0, total: 0, username: '' });
        }
    };

    if (loading) {
        return <div className="min-h-screen bg-black text-white flex items-center justify-center">Loading Admin Panel...</div>;
    }

    if (!currentUser || !currentUser.isAdmin) {
        const isLoggedOut = !auth.currentUser;

        return (
            <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center gap-4">
                <h1 className="text-2xl font-bold text-red-500">
                    {isLoggedOut ? 'Authentication Required' : 'Access Denied'}
                </h1>
                <p className="text-gray-400">
                    {isLoggedOut
                        ? 'You must be logged in to view this page.'
                        : 'You do not have permission to view this page.'}
                </p>

                <div className="bg-white/10 p-6 rounded-lg text-sm max-w-md w-full space-y-2">
                    <h3 className="font-bold border-b border-white/20 pb-2 mb-2">Debug Info</h3>

                    <div className="grid grid-cols-2 gap-2">
                        <span className="text-gray-400">Status:</span>
                        <span className={`font-mono ${isLoggedOut ? 'text-yellow-400' : 'text-red-400'}`}>
                            {isLoggedOut ? 'Not Logged In' : 'Unauthorized'}
                        </span>

                        <span className="text-gray-400">Current Email:</span>
                        <span className="font-mono">{auth.currentUser?.email || 'None'}</span>

                        <span className="text-gray-400">Required Email:</span>
                        <span className="font-mono text-green-400">harrykumar.ghai@gmail.com</span>
                    </div>

                    {!isLoggedOut && (
                        <div className="mt-4 p-2 bg-yellow-500/10 border border-yellow-500/20 rounded text-yellow-200 text-xs">
                            Note: If you are logged in with the correct email but still see this,
                            try logging out and logging back in to refresh your permissions.
                        </div>
                    )}
                </div>

                <div className="flex gap-4">
                    <button
                        onClick={() => navigate('/')}
                        className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
                    >
                        Return Home
                    </button>
                    <button
                        onClick={() => navigate('/login')}
                        className="px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors"
                    >
                        {isLoggedOut ? 'Log In Now' : 'Switch Account'}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-black text-white font-sans pb-20">
            <GlassHeader />
            <div className="pt-24 px-4 max-w-6xl mx-auto">
                <div className="flex items-center gap-3 mb-8">
                    <div className="text-4xl text-purple-500">
                        <FaUserShield />
                    </div>
                    <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-600">
                        Admin Dashboard
                    </h1>
                </div>

                {/* Tabs */}
                <div className="flex gap-4 mb-8 border-b border-white/10 overflow-x-auto">
                    <button
                        onClick={() => setActiveTab('users')}
                        className={`pb-3 px-4 text-lg font-medium transition-colors whitespace-nowrap ${activeTab === 'users'
                            ? 'text-purple-400 border-b-2 border-purple-400'
                            : 'text-gray-400 hover:text-white'
                            }`}
                    >
                        All Users
                    </button>
                    <button
                        onClick={() => setActiveTab('content')}
                        className={`pb-3 px-4 text-lg font-medium transition-colors whitespace-nowrap ${activeTab === 'content'
                            ? 'text-purple-400 border-b-2 border-purple-400'
                            : 'text-gray-400 hover:text-white'
                            }`}
                    >
                        All Content
                    </button>
                    <button
                        onClick={() => setActiveTab('reports')}
                        className={`pb-3 px-4 text-lg font-medium transition-colors whitespace-nowrap ${activeTab === 'reports'
                            ? 'text-purple-400 border-b-2 border-purple-400'
                            : 'text-gray-400 hover:text-white'
                            }`}
                    >
                        Reported Content
                    </button>
                    <button
                        onClick={() => setActiveTab('analytics')}
                        className={`pb-3 px-4 text-lg font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'analytics'
                            ? 'text-purple-400 border-b-2 border-purple-400'
                            : 'text-gray-400 hover:text-white'
                            }`}
                    >
                        <FaChartBar size={16} />
                        Analytics
                    </button>
                </div>

                {/* Content Area */}
                <div className="bg-white/5 backdrop-blur-lg rounded-2xl border border-white/10 p-6">
                    {activeTab === 'users' && (
                        <div className="space-y-4">
                            {/* Sync All Button */}
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-gradient-to-r from-purple-500/10 to-pink-500/10 rounded-xl border border-purple-500/20">
                                <div>
                                    <h3 className="font-semibold text-white flex items-center gap-2">
                                        <FaSync className={isSyncing ? 'animate-spin' : ''} />
                                        Sync All User Data
                                    </h3>
                                    <p className="text-sm text-gray-400 mt-1">
                                        Update usernames, avatars, and badges across all posts
                                    </p>
                                </div>
                                <button
                                    onClick={handleSyncAllUsers}
                                    disabled={isSyncing}
                                    className={`px-4 py-2 rounded-lg font-medium transition-all flex items-center gap-2 ${isSyncing
                                        ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
                                        : 'bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:opacity-90'
                                        }`}
                                >
                                    <FaSync className={isSyncing ? 'animate-spin' : ''} />
                                    {isSyncing ? `Syncing... ${syncProgress.current}/${syncProgress.total}` : 'Sync All Users'}
                                </button>
                            </div>
                            {isSyncing && syncProgress.username && (
                                <div className="text-sm text-gray-400 text-center">
                                    Currently syncing: @{syncProgress.username}
                                </div>
                            )}

                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead>
                                        <tr className="text-gray-400 border-b border-white/10">
                                            <th className="pb-4 pl-4">User</th>
                                            <th className="pb-4">Email</th>
                                            <th className="pb-4">Role</th>
                                            <th className="pb-4">Badge</th>
                                            <th className="pb-4">Status</th>
                                            <th className="pb-4 text-right pr-4">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {users.map((user) => (
                                            <tr key={user.id} className="hover:bg-white/5 transition-colors">
                                                <td className="py-4 pl-4 flex items-center gap-3">
                                                    <img
                                                        src={user.profileImageUrl}
                                                        alt={user.displayName}
                                                        className="w-10 h-10 rounded-full object-cover"
                                                    />
                                                    <div>
                                                        <div className="font-medium">{user.displayName}</div>
                                                        <div className="text-sm text-gray-400">@{user.username}</div>
                                                    </div>
                                                </td>
                                                <td className="py-4 text-gray-300">{user.email}</td>
                                                <td className="py-4">
                                                    {user.isAdmin ? (
                                                        <span className="px-2 py-1 bg-purple-500/20 text-purple-300 rounded text-xs font-bold">ADMIN</span>
                                                    ) : (
                                                        <span className="text-gray-400 text-sm">User</span>
                                                    )}
                                                </td>
                                                <td className="py-4">
                                                    <select
                                                        value={user.verificationBadge || 'none'}
                                                        onChange={(e) => handleUpdateBadge(user.id, e.target.value)}
                                                        className="bg-white/10 border border-white/20 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-purple-500"
                                                    >
                                                        <option value="none" className="bg-gray-900">None</option>
                                                        <option value="bronze" className="bg-gray-900">Bronze</option>
                                                        <option value="silver" className="bg-gray-900">Silver</option>
                                                        <option value="blue" className="bg-gray-900">Blue</option>
                                                        <option value="gold" className="bg-gray-900">Gold</option>
                                                    </select>
                                                </td>
                                                <td className="py-4">
                                                    {user.isSuspended ? (
                                                        <span className="px-2 py-1 bg-red-500/20 text-red-300 rounded text-xs font-bold">SUSPENDED</span>
                                                    ) : (
                                                        <span className="px-2 py-1 bg-green-500/20 text-green-300 rounded text-xs font-bold">ACTIVE</span>
                                                    )}
                                                </td>
                                                <td className="py-4 text-right pr-4">
                                                    {!user.isAdmin && (
                                                        <button
                                                            onClick={() => handleSuspend(user.id, user.isSuspended)}
                                                            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${user.isSuspended
                                                                ? 'bg-green-500/20 text-green-300 hover:bg-green-500/30'
                                                                : 'bg-red-500/20 text-red-300 hover:bg-red-500/30'
                                                                }`}
                                                        >
                                                            {user.isSuspended ? (
                                                                <span className="flex items-center gap-1"><FaCheck size={12} /> Unsuspend</span>
                                                            ) : (
                                                                <span className="flex items-center gap-1"><FaBan size={12} /> Suspend</span>
                                                            )}
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'content' && (
                        <div className="space-y-4">
                            {content.map((item) => (
                                <div key={item.id} className="flex items-start justify-between bg-white/5 p-4 rounded-xl border border-white/5 hover:border-white/10 transition-colors">
                                    <div className="flex gap-4">
                                        <img
                                            src={item.userAvatar || item.moviePoster} // Fallback for reviews if needed, though reviews have userAvatar
                                            alt="Avatar"
                                            className="w-12 h-12 rounded-full object-cover bg-gray-800"
                                        />
                                        <div>
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="font-bold text-white">{item.user || item.userDisplayName}</span>
                                                <span className="text-gray-400 text-sm">@{item.username || item.userUsername}</span>
                                                <span className="text-gray-500 text-xs">• {new Date(item.createdAt).toLocaleDateString()}</span>
                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${item.type === 'review' ? 'bg-blue-500/20 text-blue-300' : 'bg-pink-500/20 text-pink-300'
                                                    }`}>
                                                    {item.type}
                                                </span>
                                            </div>
                                            <p className="text-gray-200 text-sm line-clamp-2">{item.text}</p>
                                            {item.imageUrl && (
                                                <div className="mt-2">
                                                    <span className="text-xs text-purple-400">[Image Attached]</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => handleDeleteContent(item.id, item.type)}
                                        className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                                        title="Delete Content"
                                    >
                                        <FaTrash />
                                    </button>
                                </div>
                            ))}
                            {content.length === 0 && (
                                <div className="text-center py-12 text-gray-500">
                                    No content found.
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'reports' && (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead>
                                    <tr className="text-gray-400 border-b border-white/10">
                                        <th className="pb-4 pl-4 w-1/5">Reason</th>
                                        <th className="pb-4 w-1/5">Reporter</th>
                                        <th className="pb-4 w-2/5">Content</th>
                                        <th className="pb-4 text-right pr-4 w-1/5">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {reports.map((report) => (
                                        <tr key={report.id} className="hover:bg-white/5 transition-colors">
                                            <td className="py-4 pl-4 align-top">
                                                <span className="px-2 py-1 bg-yellow-500/20 text-yellow-300 rounded text-xs font-bold">
                                                    {report.reason}
                                                </span>
                                            </td>
                                            <td className="py-4 align-top text-gray-300">
                                                {report.reporterEmail}
                                            </td>
                                            <td className="py-4 align-top">
                                                <div className="p-3 bg-black/30 rounded-lg border border-white/5 text-sm text-gray-300">
                                                    {report.content}
                                                </div>
                                            </td>
                                            <td className="py-4 align-top text-right pr-4">
                                                <div className="flex flex-col gap-2 items-end">
                                                    <button
                                                        onClick={() => handleResolveReport(report.id, 'keep')}
                                                        className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-xs font-medium transition-colors w-24"
                                                    >
                                                        Keep
                                                    </button>
                                                    <button
                                                        onClick={() => handleResolveReport(report.id, 'delete_tweet')}
                                                        className="px-3 py-1.5 bg-red-500/20 text-red-300 hover:bg-red-500/30 rounded text-xs font-medium transition-colors w-24"
                                                    >
                                                        Delete Dialog
                                                    </button>
                                                    <button
                                                        onClick={() => handleResolveReport(report.id, 'ban_user')}
                                                        className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-medium transition-colors w-24"
                                                    >
                                                        Ban User
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {reports.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="text-center py-12 text-gray-500">
                                                No pending reports.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {activeTab === 'analytics' && (
                        <div className="space-y-6">
                            {/* Header with filter */}
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                <div>
                                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                                        <span className="text-purple-400"><FaChartBar /></span>
                                        Top 5 Movies by Reviews
                                    </h2>
                                    <p className="text-sm text-gray-400 mt-1">
                                        {dateFilterMode === 'last7days'
                                            ? 'Showing reviews from the last 7 days'
                                            : `Showing reviews from ${new Date(customStartDate).toLocaleDateString()} ${customEndDate ? `to ${new Date(customEndDate).toLocaleDateString()}` : ''}`
                                        }
                                    </p>
                                </div>

                                <select
                                    value={dateFilterMode}
                                    onChange={(e) => setDateFilterMode(e.target.value as 'last7days' | 'custom')}
                                    className="bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500 w-full sm:w-auto"
                                >
                                    <option value="last7days" className="bg-gray-900">Last 7 Days</option>
                                    <option value="custom" className="bg-gray-900">Custom Range</option>
                                </select>

                                {dateFilterMode === 'custom' && (
                                    <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                                        <input
                                            type="date"
                                            value={customStartDate}
                                            onChange={(e) => setCustomStartDate(e.target.value)}
                                            max={new Date().toISOString().split('T')[0]}
                                            className="bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500 w-full sm:w-auto"
                                            placeholder="Start Date"
                                        />
                                        <span className="text-gray-400 hidden sm:inline">-</span>
                                        <span className="text-gray-400 sm:hidden text-xs">to</span>
                                        <input
                                            type="date"
                                            value={customEndDate}
                                            onChange={(e) => setCustomEndDate(e.target.value)}
                                            max={new Date().toISOString().split('T')[0]}
                                            className="bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500 w-full sm:w-auto"
                                            placeholder="End Date"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Top Movies List */}
                            {analyticsLoading ? (
                                <div className="text-center py-12 text-gray-400">
                                    Loading analytics...
                                </div>
                            ) : topMovies.length === 0 ? (
                                <div className="text-center py-12 text-gray-500">
                                    No reviews found for this period.
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {topMovies.map((movie, index) => (
                                        <div
                                            key={movie.movieId}
                                            className="bg-gradient-to-r from-white/5 to-transparent p-4 rounded-xl border border-white/5 hover:border-white/10 transition-all"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                                                {/* Header Row on Mobile: Rank + Poster + Title + Reviews */}
                                                <div className="flex items-center gap-4 w-full sm:w-auto">
                                                    {/* Rank Badge */}
                                                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg shrink-0 ${index === 0 ? 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-black' :
                                                        index === 1 ? 'bg-gradient-to-br from-gray-300 to-gray-500 text-black' :
                                                            index === 2 ? 'bg-gradient-to-br from-amber-600 to-amber-800 text-white' :
                                                                'bg-white/10 text-gray-400'
                                                        }`}>
                                                        #{index + 1}
                                                    </div>

                                                    {/* Movie Poster */}
                                                    <div className="w-14 h-20 rounded-lg overflow-hidden bg-gray-800 shrink-0">
                                                        {movie.moviePoster ? (
                                                            <img
                                                                src={`https://image.tmdb.org/t/p/w92${movie.moviePoster}`}
                                                                alt={movie.movieTitle}
                                                                className="w-full h-full object-cover"
                                                            />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center text-gray-600">
                                                                🎬
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Mobile Title & Review Count Source */}
                                                    <div className="sm:hidden flex-1 min-w-0">
                                                        <h3 className="font-semibold text-white truncate text-lg">{movie.movieTitle}</h3>
                                                        <div className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500 mt-1">
                                                            {movie.reviewCount} <span className="text-xs text-gray-400 font-normal">reviews</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Desktop Title & Bubbles Container */}
                                                <div className="flex-1 min-w-0 w-full">
                                                    {/* Desktop Title */}
                                                    <h3 className="font-semibold text-white truncate hidden sm:block">{movie.movieTitle}</h3>

                                                    {/* Rating Breakdown Bubbles - Horizontal Scroll on Mobile */}
                                                    <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 mt-4 sm:mt-2 w-full">
                                                        {[
                                                            { label: 'TERRIBLE', count: movie.ratingBreakdown.terrible, className: 'bg-red-500 text-white' },
                                                            { label: 'ONE TIME WATCH', count: movie.ratingBreakdown.oneTimeWatch, className: 'bg-yellow-500 text-black' },
                                                            { label: 'RECOMMENDED', count: movie.ratingBreakdown.recommended, className: 'bg-green-500 text-white' },
                                                            { label: 'THIS IS CINEMA', count: movie.ratingBreakdown.thisIsCinema, className: 'bg-blue-600 text-white' }
                                                        ]
                                                            .sort((a, b) => b.count - a.count)
                                                            .map((rating) => rating.count > 0 && (
                                                                <span key={rating.label} className={`${rating.className} font-bold text-[10px] sm:text-xs px-2 sm:px-3 py-1 sm:py-1 rounded-full shadow-sm whitespace-nowrap shrink-0`}>
                                                                    {rating.label} ({rating.count})
                                                                </span>
                                                            ))}
                                                    </div>
                                                </div>

                                                {/* Desktop Review Count */}
                                                <div className="text-right shrink-0 hidden sm:block">
                                                    <div className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500">
                                                        {movie.reviewCount}
                                                    </div>
                                                    <div className="text-xs text-gray-400">
                                                        {movie.reviewCount === 1 ? 'review' : 'reviews'}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Divider */}
                            <hr className="border-white/10 my-8" />

                            {/* User Reviews Analytics Section */}
                            <div className="space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                    <div>
                                        <h2 className="text-xl font-bold text-white flex items-center gap-2">
                                            <span className="text-purple-400"><FaUsers /></span>
                                            User Reviews Activity
                                        </h2>
                                        <p className="text-sm text-gray-400 mt-1">
                                            Users who reviewed movies in the selected period
                                        </p>
                                    </div>

                                    {/* Rating Filter */}
                                    <select
                                        value={ratingFilter}
                                        onChange={(e) => setRatingFilter(e.target.value as any)}
                                        className="bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500 w-full sm:w-auto"
                                    >
                                        <option value="all" className="bg-gray-900">All Ratings</option>
                                        <option value="terrible" className="bg-gray-900">🔴 TERRIBLE</option>
                                        <option value="oneTimeWatch" className="bg-gray-900">🟡 ONE TIME WATCH</option>
                                        <option value="recommended" className="bg-gray-900">🟢 RECOMMENDED</option>
                                        <option value="thisIsCinema" className="bg-gray-900">🔵 THIS IS CINEMA</option>
                                    </select>
                                </div>

                                {/* User Reviews List */}
                                {userReviewsLoading ? (
                                    <div className="text-center py-12 text-gray-400">
                                        Loading user reviews...
                                    </div>
                                ) : userReviewsData.length === 0 ? (
                                    <div className="text-center py-12 text-gray-500">
                                        No user reviews found for this period{ratingFilter !== 'all' ? ' with the selected rating' : ''}.
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {userReviewsData.map((user) => (
                                            <div
                                                key={user.userId}
                                                className="bg-gradient-to-r from-white/5 to-transparent rounded-xl border border-white/5 hover:border-white/10 transition-all overflow-hidden"
                                            >
                                                {/* User Header - Clickable to expand */}
                                                <button
                                                    onClick={() => toggleUserExpanded(user.userId)}
                                                    className="w-full p-4 flex items-center justify-between hover:bg-white/5 transition-colors"
                                                >
                                                    <div className="flex items-center gap-4">
                                                        {/* User Avatar */}
                                                        <div className="w-12 h-12 rounded-full overflow-hidden bg-gray-800 shrink-0">
                                                            {user.avatar ? (
                                                                <img
                                                                    src={user.avatar}
                                                                    alt={user.displayName}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            ) : (
                                                                <div className="w-full h-full flex items-center justify-center text-gray-500 text-xl">
                                                                    👤
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* User Info */}
                                                        <div className="text-left">
                                                            <h3 className="font-semibold text-white">{user.displayName}</h3>
                                                            <p className="text-sm text-gray-400">@{user.username}</p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-4">
                                                        {/* Review Count Badge */}
                                                        <div className="text-right">
                                                            <div className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500">
                                                                {user.reviewCount}
                                                            </div>
                                                            <div className="text-xs text-gray-400">
                                                                {user.reviewCount === 1 ? 'review' : 'reviews'}
                                                            </div>
                                                        </div>

                                                        {/* Expand/Collapse Icon */}
                                                        <div className="text-gray-400">
                                                            {expandedUsers.has(user.userId) ? (
                                                                <FaChevronUp size={16} />
                                                            ) : (
                                                                <FaChevronDown size={16} />
                                                            )}
                                                        </div>
                                                    </div>
                                                </button>

                                                {/* Expanded Movies List */}
                                                {expandedUsers.has(user.userId) && (
                                                    <div className="border-t border-white/5 bg-black/20 p-4">
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                            {user.movies.map((movie, idx) => (
                                                                <div
                                                                    key={`${movie.movieId}-${idx}`}
                                                                    className="flex items-center gap-3 bg-white/5 rounded-lg p-3"
                                                                >
                                                                    {/* Movie Poster */}
                                                                    <div className="w-10 h-14 rounded overflow-hidden bg-gray-800 shrink-0">
                                                                        {movie.moviePoster ? (
                                                                            <img
                                                                                src={`https://image.tmdb.org/t/p/w92${movie.moviePoster}`}
                                                                                alt={movie.movieTitle}
                                                                                className="w-full h-full object-cover"
                                                                            />
                                                                        ) : (
                                                                            <div className="w-full h-full flex items-center justify-center text-gray-600 text-xs">
                                                                                🎬
                                                                            </div>
                                                                        )}
                                                                    </div>

                                                                    {/* Movie Info */}
                                                                    <div className="flex-1 min-w-0">
                                                                        <h4 className="text-sm font-medium text-white truncate">{movie.movieTitle}</h4>
                                                                        <span className={`${getRatingBadgeClass(movie.ratingLabel)} text-[10px] font-bold px-2 py-0.5 rounded-full inline-block mt-1`}>
                                                                            {movie.ratingLabel}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div >
    );
};

export default AdminDashboard;
