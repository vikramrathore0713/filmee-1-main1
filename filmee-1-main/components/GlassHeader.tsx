import React from "react";
import { useNavigate } from "react-router-dom";
import { Logo } from "./Logo";
import { Input } from "./ui";
import { CloseIcon, PersonIcon, PosterIcon, SearchIcon } from "./CustomIcons";
import { TMDB_IMAGE_BASE } from "../mockDb";
import { User } from "../types";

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
    actionButton?: React.ReactNode;
    searchPresentation?: "inline" | "collapsible";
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
    actionButton,
    searchPresentation = "inline",
}: GlassHeaderProps) {
    const navigate = useNavigate();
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
        navigate(`/${isTv ? "tv" : "movie"}/${movie.id}`);
        clearAllResults();
        if (isCollapsibleSearch) setIsSearchOpen(false);
    };

    const handleUserClick = (user: User) => {
        navigate(`/profile/${user.username}`);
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
        <header className="sticky top-0 z-50 border-b border-border/60 bg-background/92 pt-[env(safe-area-inset-top)] text-foreground backdrop-blur-xl">
            <div className="mx-auto flex min-h-14 max-w-6xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-6 lg:min-h-16 lg:px-8">
                <button
                    type="button"
                    onClick={() => navigate("/home")}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] p-1 text-foreground transition-[opacity,transform] duration-150 hover:opacity-75 active:scale-[0.96]"
                    aria-label="Go to Filmee home"
                >
                    <span className="md:hidden"><Logo size="h-8" compact /></span>
                    <span className="hidden md:block"><Logo size="h-8" /></span>
                </button>

                {performSearch && setSearchQuery && (
                    <div
                        ref={searchRegionRef}
                        data-home-tour-anchor="search"
                        className={isSearchVisible ? "relative ml-auto min-w-0 flex-1 sm:max-w-lg" : "relative ml-auto shrink-0"}
                    >
                        {!isSearchVisible && (
                            <button
                                ref={searchTriggerRef}
                                type="button"
                                onClick={() => setIsSearchOpen(true)}
                                className="grid h-11 w-11 place-items-center rounded-[10px] border border-transparent bg-transparent text-muted-foreground shadow-none transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                aria-label="Search titles or people"
                                aria-controls="global-search"
                                aria-expanded={false}
                            >
                                <SearchIcon className="h-5 w-5" />
                            </button>
                        )}

                        {isSearchVisible && <form onSubmit={performSearch} className="group relative" role="search">
                            <label htmlFor="global-search" className="sr-only">Search titles, or type at sign before a person or member</label>
                            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-[1.05rem] w-[1.05rem] -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-foreground" />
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
                                aria-label="Search titles, or type at sign before a person or member"
                                placeholder="Search titles or @people"
                                className="h-11 w-full rounded-[10px] border-border/70 bg-surface/80 pl-10 pr-11 text-[13px] font-medium text-foreground shadow-none transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-muted-foreground/80 focus-visible:border-primary/35 focus-visible:bg-surface-raised focus-visible:ring-2 focus-visible:ring-primary/[0.14] sm:text-sm"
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
                                    className="absolute right-0 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-[10px] text-muted-foreground transition-[color,transform] duration-150 hover:text-foreground active:scale-[0.94]"
                                    aria-label={isCollapsibleSearch ? "Close search" : "Clear search"}
                                >
                                    <CloseIcon className="h-4 w-4" />
                                </button>
                            )}
                        </form>}

                        {isSearchVisible && hasResults && (
                            <div
                                id="global-search-suggestions"
                                className="fixed left-3 right-3 top-[calc(env(safe-area-inset-top)+3.75rem)] z-50 max-h-[calc(100dvh-env(safe-area-inset-top)-8rem)] overflow-y-auto rounded-[18px] border border-border bg-popover p-2 shadow-[0_18px_50px_rgba(0,0,0,0.22)] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[min(70vh,32rem)] sm:w-[min(28rem,calc(100vw-2rem))]"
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
                                                    className={`flex min-h-12 w-full items-center gap-3 rounded-[10px] p-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.99] ${activeSuggestionIndex === index ? "bg-muted" : ""}`}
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
                                                    className={`flex min-h-12 w-full items-center gap-3 rounded-[10px] p-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.99] ${activeSuggestionIndex === optionIndex ? "bg-muted" : ""}`}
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
                                                    className={`flex min-h-16 w-full items-center gap-3 rounded-[10px] p-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.99] ${activeSuggestionIndex === optionIndex ? "bg-muted" : ""}`}
                                                    onMouseEnter={() => setActiveSuggestionIndex(optionIndex)}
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
                    <div className={`${performSearch ? "" : "ml-auto"} shrink-0 [&>button]:!h-11 [&>button]:!w-11 [&>button]:!rounded-[10px] [&>button]:!border-transparent [&>button]:!bg-transparent [&>button]:!text-muted-foreground [&>button:hover]:!bg-muted [&>button:hover]:!text-foreground`}>
                        {actionButton}
                    </div>
                )}
            </div>
        </header>
    );
}
