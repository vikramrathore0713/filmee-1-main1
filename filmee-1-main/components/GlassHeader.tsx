import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Logo } from "./Logo";
import { Input } from "./ui";
import { CloseIcon, PersonIcon, PosterIcon, SearchIcon } from "./CustomIcons";
import { TMDB_IMAGE_BASE } from "../mockDb";
import { User } from "../types";
import { navigatePrimaryTab } from '../utils/primaryNavigation';
import { profilePath } from '../utils/profileNavigation';
import { openTitle } from '../utils/titleNavigation';

interface GlassHeaderProps {
    searchQuery?: string;
    setSearchQuery?: (query: string) => void;
    performSearch?: (event: React.FormEvent) => void;
    searchResults?: any[];
    setSearchResults?: (results: any[]) => void;
    userSearchResults?: User[];
    setUserSearchResults?: (results: User[]) => void;
    celebritySearchResults?: any[];
    setCelebritySearchResults?: (results: any[]) => void;
    searchLeadingAction?: React.ReactNode;
    actionButton?: React.ReactNode;
    searchPresentation?: "inline" | "collapsible";
    compact?: boolean;
    pageTitle?: string;
}

export function GlassHeader({
    searchQuery,
    setSearchQuery,
    performSearch,
    searchResults = [],
    setSearchResults,
    userSearchResults = [],
    setUserSearchResults,
    celebritySearchResults = [],
    setCelebritySearchResults,
    searchLeadingAction,
    actionButton,
    searchPresentation = "inline",
    compact = false,
    pageTitle,
}: GlassHeaderProps) {
    const navigate = useNavigate();
    const location = useLocation();
    const [activeSuggestionIndex, setActiveSuggestionIndex] = React.useState(-1);
    const [isSearchOpen, setIsSearchOpen] = React.useState(searchPresentation === "inline");
    const searchRegionRef = React.useRef<HTMLDivElement>(null);
    const searchInputRef = React.useRef<HTMLInputElement>(null);
    const searchTriggerRef = React.useRef<HTMLButtonElement>(null);
    const isCollapsibleSearch = searchPresentation === "collapsible";
    const isSearchVisible = !isCollapsibleSearch || isSearchOpen;

    const clearAllResults = () => {
        setActiveSuggestionIndex(-1);
        setSearchResults?.([]);
        setUserSearchResults?.([]);
        setCelebritySearchResults?.([]);
        setSearchQuery?.("");
    };

    const closeSearch = (restoreFocus = true) => {
        clearAllResults();
        if (!isCollapsibleSearch) return;
        setIsSearchOpen(false);
        if (restoreFocus) {
            window.requestAnimationFrame(() => searchTriggerRef.current?.focus({ preventScroll: true }));
        }
    };

    React.useEffect(() => {
        if (!isCollapsibleSearch || !isSearchOpen) return;
        searchInputRef.current?.focus({ preventScroll: true });
    }, [isCollapsibleSearch, isSearchOpen]);

    React.useEffect(() => {
        if (!isCollapsibleSearch || !isSearchOpen) return;

        const handlePointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && !searchRegionRef.current?.contains(event.target)) {
                closeSearch();
            }
        };

        document.addEventListener("pointerdown", handlePointerDown);
        return () => document.removeEventListener("pointerdown", handlePointerDown);
    }, [isCollapsibleSearch, isSearchOpen]);

    const handleMovieClick = (movie: any) => {
        const isTv = movie.media_type === "tv" || (movie.first_air_date && !movie.release_date);
        openTitle(navigate, { id: String(movie.id), title: movie.title || movie.name,
            poster: movie.poster_path ? `${TMDB_IMAGE_BASE}${movie.poster_path}` : '',
            synopsis: movie.overview, release_date: isTv ? movie.first_air_date : movie.release_date,
            media_type: isTv ? 'tv' : 'movie' });
        clearAllResults();
        if (isCollapsibleSearch) setIsSearchOpen(false);
    };

    const handleUserClick = (user: User) => {
        navigate(profilePath(user.id, user.username));
        clearAllResults();
        if (isCollapsibleSearch) setIsSearchOpen(false);
    };

    const handleCelebrityClick = (celebrity: any) => {
        navigate(`/person/${celebrity.id}`);
        clearAllResults();
        if (isCollapsibleSearch) setIsSearchOpen(false);
    };

    const hasResults = searchResults.length > 0 || userSearchResults.length > 0 || celebritySearchResults.length > 0;
    const suggestionCount = userSearchResults.length + celebritySearchResults.length + searchResults.length;

    React.useEffect(() => {
        setActiveSuggestionIndex(-1);
    }, [searchQuery, searchResults.length, userSearchResults.length, celebritySearchResults.length]);

    const selectSuggestion = (index: number) => {
        if (index < userSearchResults.length) {
            handleUserClick(userSearchResults[index]);
            return;
        }

        const personIndex = index - userSearchResults.length;
        if (personIndex < celebritySearchResults.length) {
            handleCelebrityClick(celebritySearchResults[personIndex]);
            return;
        }

        const title = searchResults[personIndex - celebritySearchResults.length];
        if (title) handleMovieClick(title);
    };

    return (
        <header data-search-open={isSearchVisible} className={compact
            ? 'home-feed-header sticky top-0 z-50 border-b border-border bg-[color:var(--cinema-canvas,#08080a)] pt-[env(safe-area-inset-top)] text-foreground'
            : 'sticky top-0 z-50 border-b border-border/60 bg-background/92 pt-[env(safe-area-inset-top)] text-foreground backdrop-blur-xl'}>
            <div className={`mx-auto flex min-h-14 items-center gap-2 px-3 py-1.5 sm:gap-3 sm:px-6 lg:min-h-16 ${pageTitle ? 'relative' : ''} ${compact ? 'max-w-[74rem] lg:px-8' : 'max-w-6xl lg:px-8'}`}>
                <button
                    type="button"
                    onClick={() => navigatePrimaryTab(navigate, location.pathname, '/home')}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-[8px] px-1 text-inherit transition-[opacity,transform] duration-150 hover:opacity-75 active:scale-[0.96]"
                    aria-label="Go to Filmee home"
                >
                    {compact ? (
                        <span className="flex items-center gap-2">
                            <Logo size="h-7" compact />
                            <span data-header-wordmark className="text-[0.78rem] font-extrabold tracking-[0.18em] text-foreground">FILMEE</span>
                        </span>
                    ) : (
                        <>
                            <span className="md:hidden"><Logo size="h-8" compact /></span>
                            <span className="hidden md:block"><Logo size="h-8" /></span>
                        </>
                    )}
                </button>

                {pageTitle && (
                    <h1 data-header-page-title className="pointer-events-none absolute left-1/2 top-1/2 max-w-[calc(100%-8rem)] -translate-x-1/2 -translate-y-1/2 truncate text-center text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                        {pageTitle}
                    </h1>
                )}

                {searchLeadingAction && (
                    <div data-header-leading-actions className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
                        {searchLeadingAction}
                    </div>
                )}

                {performSearch && setSearchQuery && (
                    <div
                        ref={searchRegionRef}
                        data-home-tour-anchor="search"
                        className={`${searchLeadingAction ? '' : 'ml-auto '}${isSearchVisible ? 'relative min-w-0 flex-1 sm:max-w-lg' : 'relative shrink-0'}`}
                    >
                        {!isSearchVisible && (
                            <button
                                ref={searchTriggerRef}
                                type="button"
                                onClick={() => setIsSearchOpen(true)}
                                className={compact
                                    ? 'home-header-search'
                                    : 'grid h-11 w-11 place-items-center rounded-full border border-border/80 bg-surface/75 text-muted-foreground shadow-sm transition-[background-color,border-color,color,transform] duration-150 hover:border-foreground/15 hover:bg-muted/75 hover:text-foreground active:scale-[0.93] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background'}
                                aria-label="Search titles or people"
                                aria-controls="global-search"
                                aria-expanded={false}
                            >
                                <SearchIcon className={compact ? undefined : "h-[1.15rem] w-[1.15rem]"} />
                            </button>
                        )}

                        {isSearchVisible && <form onSubmit={performSearch} className="group relative" role="search">
                            <label htmlFor="global-search" className="sr-only">Search titles and actors, or type at sign before a member</label>
                            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 z-10 h-[1.05rem] w-[1.05rem] -translate-y-1/2 text-muted-foreground transition-[color,transform] duration-200 group-focus-within:scale-105 group-focus-within:text-foreground" />
                            <Input
                                ref={searchInputRef}
                                id="global-search"
                                type="search"
                                autoComplete="off"
                                enterKeyHint="search"
                                role="combobox"
                                aria-autocomplete="list"
                                aria-controls={hasResults ? "global-search-suggestions" : undefined}
                                aria-expanded={hasResults}
                                aria-activedescendant={activeSuggestionIndex >= 0 ? `global-search-option-${activeSuggestionIndex}` : undefined}
                                aria-label="Search titles and actors, or type at sign before a member"
                                placeholder="Titles, actors or @members"
                                className={compact
                                    ? 'h-11 w-full rounded-[8px] border-border bg-muted/45 pl-11 pr-11 text-[13px] font-medium text-foreground transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:border-primary/20 hover:bg-muted/60 focus-visible:border-[#a78bda]/50 focus-visible:bg-surface-raised focus-visible:ring-[3px] focus-visible:ring-[#a78bda]/10 sm:text-sm'
                                    : 'h-11 w-full rounded-full border-border/80 bg-muted/45 pl-11 pr-11 text-[13px] font-medium text-foreground shadow-[inset_0_1px_2px_rgba(0,0,0,0.035)] transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-muted-foreground/75 hover:border-foreground/15 hover:bg-muted/60 focus-visible:border-primary/35 focus-visible:bg-surface-raised focus-visible:ring-[3px] focus-visible:ring-primary/[0.08] sm:text-sm'}
                                value={searchQuery || ""}
                                onChange={event => setSearchQuery(event.target.value)}
                                onKeyDown={event => {
                                    if (event.key === "Escape") {
                                        event.preventDefault();
                                        if (isCollapsibleSearch) closeSearch();
                                        else clearAllResults();
                                        return;
                                    }
                                    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && suggestionCount > 0) {
                                        event.preventDefault();
                                        const direction = event.key === "ArrowDown" ? 1 : -1;
                                        setActiveSuggestionIndex((current) => {
                                            const next = current < 0
                                                ? direction > 0 ? 0 : suggestionCount - 1
                                                : (current + direction + suggestionCount) % suggestionCount;
                                            window.requestAnimationFrame(() => {
                                                document.getElementById(`global-search-option-${next}`)?.scrollIntoView({ block: "nearest" });
                                            });
                                            return next;
                                        });
                                    }
                                    if (event.key === "Enter" && activeSuggestionIndex >= 0) {
                                        event.preventDefault();
                                        selectSuggestion(activeSuggestionIndex);
                                    }
                                }}
                            />
                            {(isCollapsibleSearch || !!searchQuery) && (
                                <button
                                    type="button"
                                    onClick={() => isCollapsibleSearch ? closeSearch() : clearAllResults()}
                                    className="absolute right-0.5 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.92]"
                                    aria-label={isCollapsibleSearch ? "Close search" : "Clear search"}
                                >
                                    <CloseIcon className="h-4 w-4" />
                                </button>
                            )}
                        </form>}

                        {isSearchVisible && hasResults && (
                            <div
                                id="global-search-suggestions"
                                className={`fixed left-3 right-3 top-[calc(env(safe-area-inset-top)+3.75rem)] z-50 max-h-[calc(100dvh-env(safe-area-inset-top)-8rem)] overflow-y-auto rounded-[14px] border p-2 shadow-[0_20px_56px_rgba(0,0,0,0.3)] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[min(70vh,32rem)] sm:w-[min(28rem,calc(100vw-2rem))] ${compact ? 'border-border bg-[color:var(--cinema-card,#151419)] text-foreground' : 'border-border bg-popover/98 text-popover-foreground backdrop-blur-xl'}`}
                                role="listbox"
                                aria-label="Search suggestions"
                            >
                                {userSearchResults.length > 0 && (
                                    <section aria-labelledby="header-member-results">
                                        <div id="header-member-results" className="px-3 pb-1.5 pt-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Members</div>
                                        <div className="space-y-0.5">
                                            {userSearchResults.map((user, index) => (
                                                <button
                                                    type="button"
                                                    key={user.id}
                                                    id={`global-search-option-${index}`}
                                                    role="option"
                                                    aria-selected={activeSuggestionIndex === index}
                                                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl p-2.5 text-left transition-[background-color,color,transform] duration-150 hover:bg-muted active:scale-[0.99] ${activeSuggestionIndex === index ? "bg-muted" : ""}`}
                                                    onMouseEnter={() => setActiveSuggestionIndex(index)}
                                                    onClick={() => handleUserClick(user)}
                                                >
                                                    <img
                                                        src={user.profileImageUrl || `https://api.dicebear.com/7.x/thumbs/svg?seed=${user.username}`}
                                                        alt=""
                                                        className="h-10 w-10 rounded-full border border-border bg-muted object-cover"
                                                    />
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-bold text-foreground">{user.displayName}</span>
                                                        <span className="block truncate text-xs text-muted-foreground">@{user.username}</span>
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </section>
                                )}

                                {celebritySearchResults.length > 0 && (
                                    <section className="mt-1 border-t border-border/70 pt-1" aria-labelledby="header-person-results">
                                        <div id="header-person-results" className="px-3 pb-1.5 pt-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">People</div>
                                        <div className="space-y-0.5">
                                            {celebritySearchResults.map((celebrity, index) => {
                                                const optionIndex = userSearchResults.length + index;
                                                return (
                                                <button
                                                    type="button"
                                                    key={celebrity.id}
                                                    id={`global-search-option-${optionIndex}`}
                                                    role="option"
                                                    aria-selected={activeSuggestionIndex === optionIndex}
                                                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl p-2.5 text-left transition-[background-color,color,transform] duration-150 hover:bg-muted active:scale-[0.99] ${activeSuggestionIndex === optionIndex ? "bg-muted" : ""}`}
                                                    onMouseEnter={() => setActiveSuggestionIndex(optionIndex)}
                                                    onClick={() => handleCelebrityClick(celebrity)}
                                                >
                                                    {celebrity.profile_path ? (
                                                        <img src={`${TMDB_IMAGE_BASE}${celebrity.profile_path}`} alt="" className="h-10 w-10 rounded-full border border-border bg-muted object-cover" />
                                                    ) : (
                                                        <span className="grid h-10 w-10 place-items-center rounded-full border border-border bg-muted text-muted-foreground"><PersonIcon className="h-5 w-5" /></span>
                                                    )}
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-bold text-foreground">{celebrity.name}</span>
                                                        <span className="block truncate text-xs text-muted-foreground">{celebrity.known_for_department || "Film personality"}</span>
                                                    </span>
                                                </button>
                                                );
                                            })}
                                        </div>
                                    </section>
                                )}

                                {searchResults.length > 0 && (
                                    <section className="mt-1 border-t border-border/70 pt-1" aria-labelledby="header-title-results">
                                        <div id="header-title-results" className="px-3 pb-1.5 pt-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Titles</div>
                                        <div className="space-y-0.5">
                                            {searchResults.map((movie, index) => {
                                                const optionIndex = userSearchResults.length + celebritySearchResults.length + index;
                                                return (
                                                <button
                                                    type="button"
                                                    key={movie.id}
                                                    id={`global-search-option-${optionIndex}`}
                                                    role="option"
                                                    aria-selected={activeSuggestionIndex === optionIndex}
                                                    className={`flex min-h-16 w-full items-center gap-3 rounded-xl p-2.5 text-left transition-[background-color,color,transform] duration-150 hover:bg-muted ${activeSuggestionIndex === optionIndex ? "bg-muted" : ""}`}
                                                    onMouseEnter={() => setActiveSuggestionIndex(optionIndex)}
                                                    data-poster-pressable
                                                    onClick={() => handleMovieClick({
                                                        ...movie,
                                                        media_type: movie.media_type || (movie.first_air_date ? "tv" : "movie"),
                                                    })}
                                                >
                                                    {movie.poster_path ? (
                                                        <img src={`${TMDB_IMAGE_BASE}${movie.poster_path}`} alt="" className="h-14 w-10 rounded-md border border-border bg-muted object-cover" />
                                                    ) : (
                                                        <span className="grid h-14 w-10 place-items-center rounded-md border border-border bg-muted text-muted-foreground"><PosterIcon className="h-5 w-5" /></span>
                                                    )}
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-bold text-foreground">{movie.title || movie.name}</span>
                                                        <span className="block text-xs text-muted-foreground">
                                                            {movie.search_context_person
                                                                ? `With ${movie.search_context_person} · ${(movie.release_date || movie.first_air_date)?.split("-")[0] || "TBA"}`
                                                                : (movie.release_date || movie.first_air_date)?.split("-")[0] || "TBA"}
                                                        </span>
                                                    </span>
                                                </button>
                                                );
                                            })}
                                        </div>
                                    </section>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {actionButton && (
                    <div className={compact
                        ? `${performSearch ? "" : "ml-auto"} flex shrink-0 items-center gap-2`
                        : `${performSearch ? "" : "ml-auto"} flex shrink-0 items-center gap-2 [&>button]:!h-11 [&>button]:!w-11 [&>button]:!rounded-full [&>button]:!border-border/80 [&>button]:!bg-surface/75 [&>button]:!text-muted-foreground [&>button]:!shadow-sm [&>button:hover]:!border-foreground/15 [&>button:hover]:!bg-muted/75 [&>button:hover]:!text-foreground [&>button:focus-visible]:!ring-primary/30`}>
                        {actionButton}
                    </div>
                )}
            </div>
        </header>
    );
}
