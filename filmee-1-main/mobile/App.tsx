import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import { missingConfig } from "./src/config";
import {
  FeedPost,
  FilmeeUser,
  createDialog,
  login,
  logout,
  deleteAccount,
  resetPassword,
  signup,
  subscribeAuth,
  subscribeFeed,
  sendSignupVerification,
  refreshSignupVerification,
  verificationCooldown
} from "./src/firebase";
import { TmdbMedia, fetchTMDB, mapTmdbItem } from "./src/tmdb";

type Tab = "home" | "search" | "compose" | "profile";
type AuthMode = "login" | "signup";

const colors = {
  bg: "#050507",
  panel: "#111116",
  panel2: "#181821",
  text: "#f7f7fb",
  muted: "#9b9baa",
  line: "#292936",
  accent: "#f6c745",
  cyan: "#53d9e6",
  danger: "#ff6b6b"
};

const TMDB_WEBSITE_URL = "https://www.themoviedb.org";
const TMDB_LOGO_URL = "https://upload.wikimedia.org/wikipedia/commons/thumb/8/89/Tmdb.new.logo.svg/330px-Tmdb.new.logo.svg.png";

const reviewVerdictLabels: Readonly<Record<1 | 2 | 3 | 4, string>> = {
  1: "Terrible",
  2: "One-time watch",
  3: "Recommended",
  4: "This is cinema"
};

function reviewVerdictLabel(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 4) return null;
  return reviewVerdictLabels[value as 1 | 2 | 3 | 4];
}

function relativeDate(value?: string) {
  if (!value) return "now";
  const date = new Date(value);
  const seconds = Math.max(1, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function posterPlaceholder(title: string) {
  return `https://dummyimage.com/500x750/181821/f7f7fb.png&text=${encodeURIComponent(title.slice(0, 18))}`;
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.primaryButton, disabled && styles.disabled]}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      if (mode === "login") {
        await login(identifier, password);
      } else {
        await signup(displayName, username, email, password);
      }
    } catch (error: any) {
      Alert.alert("Sign in failed", error.message ?? "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const sendReset = async () => {
    const target = identifier.includes("@") ? identifier : email;
    if (!target) {
      Alert.alert("Email needed", "Enter your email address first.");
      return;
    }

    setBusy(true);
    try {
      await resetPassword(target);
      Alert.alert("Reset sent", "Check your inbox for a password reset link.");
    } catch (error: any) {
      Alert.alert("Reset failed", error.message ?? "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.authWrap}>
        <View style={styles.brandMark}>
          <Text style={styles.brandF}>F</Text>
        </View>
        <Text style={styles.authTitle}>Filmee</Text>
        <Text style={styles.authSubtitle}>Movies, reviews, and film chatter in your pocket.</Text>

        <View style={styles.segment}>
          <Chip label="Sign in" active={mode === "login"} onPress={() => setMode("login")} />
          <Chip label="Create account" active={mode === "signup"} onPress={() => setMode("signup")} />
        </View>

        {mode === "signup" && (
          <>
            <TextInput
              placeholder="Display name"
              placeholderTextColor={colors.muted}
              value={displayName}
              onChangeText={setDisplayName}
              style={styles.input}
            />
            <TextInput
              placeholder="Username"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
              style={styles.input}
            />
            <TextInput
              placeholder="Email"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
            />
          </>
        )}

        {mode === "login" && (
          <TextInput
            placeholder="Email or username"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            value={identifier}
            onChangeText={setIdentifier}
            style={styles.input}
          />
        )}

        <TextInput
          placeholder="Password"
          placeholderTextColor={colors.muted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          style={styles.input}
        />

        <PrimaryButton label={busy ? "Working..." : mode === "login" ? "Sign in" : "Join Filmee"} onPress={submit} disabled={busy} />

        {mode === "login" && (
          <Pressable onPress={sendReset} style={styles.textButton}>
            <Text style={styles.linkText}>Forgot password?</Text>
          </Pressable>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MediaCard({ item, onPress }: { item: TmdbMedia; onPress: (item: TmdbMedia) => void }) {
  return (
    <Pressable style={styles.mediaCard} onPress={() => onPress(item)}>
      <Image source={{ uri: item.poster ?? item.backdrop ?? posterPlaceholder(item.title) }} style={styles.mediaPoster} />
      <View style={styles.mediaBody}>
        <Text numberOfLines={2} style={styles.mediaTitle}>{item.title}</Text>
        <Text style={styles.mediaMeta}>
          {item.mediaType.toUpperCase()} {item.year ? `- ${item.year}` : ""} {item.rating ? `- ${item.rating}/10` : ""}
        </Text>
        <Text numberOfLines={3} style={styles.mediaOverview}>{item.overview}</Text>
      </View>
    </Pressable>
  );
}

function FeedCard({ post }: { post: FeedPost }) {
  const verdictLabel = reviewVerdictLabel(post.rating);

  return (
    <View style={styles.feedCard}>
      <View style={styles.feedHeader}>
        <Image source={{ uri: post.userAvatar ?? posterPlaceholder(post.userDisplayName) }} style={styles.avatar} />
        <View style={styles.feedHeaderText}>
          <Text style={styles.feedName}>{post.userDisplayName}</Text>
          <Text style={styles.feedUser}>@{post.username ?? "filmee"} - {relativeDate(post.createdAt)}</Text>
        </View>
        <Text style={styles.postType}>{post.type === "review" ? "Review" : "Dialog"}</Text>
      </View>

      {post.movieTitle && (
        <View style={styles.reviewMovie}>
          {post.moviePoster && <Image source={{ uri: post.moviePoster }} style={styles.reviewPoster} />}
          <View style={styles.reviewMovieText}>
            <Text style={styles.reviewMovieTitle}>{post.movieTitle}</Text>
            {verdictLabel && <Text style={styles.mediaMeta}>{verdictLabel}</Text>}
          </View>
        </View>
      )}

      <Text style={styles.feedText}>{post.text}</Text>
      <Text style={styles.feedStats}>{post.likes ?? 0} likes   {post.comments ?? 0} replies   {post.reposts ?? 0} reposts</Text>
    </View>
  );
}

function HomeScreen({ user, onOpenMedia }: { user: FilmeeUser; onOpenMedia: (item: TmdbMedia) => void }) {
  const [trending, setTrending] = useState<TmdbMedia[]>([]);
  const [feed, setFeed] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadTrending = async () => {
    try {
      const data = await fetchTMDB("/trending/all/day");
      setTrending((data.results ?? []).map(mapTmdbItem).filter(Boolean).slice(0, 12));
      setError("");
    } catch (err: any) {
      setError(err.message ?? "Could not load TMDB.");
    }
  };

  useEffect(() => {
    loadTrending().finally(() => setLoading(false));
    return subscribeFeed(setFeed, (err) => setError(err.message));
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    await loadTrending();
    setRefreshing(false);
  };

  return (
    <FlatList
      data={feed}
      keyExtractor={(item) => `${item.type}-${item.id}`}
      renderItem={({ item }) => <FeedCard post={item} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      ListHeaderComponent={
        <View>
          <Text style={styles.kicker}>Hello, {user.displayName}</Text>
          <Text style={styles.screenTitle}>What film world is talking about</Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {loading ? (
            <ActivityIndicator color={colors.accent} style={styles.loader} />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trendingRow}>
              {trending.map((item) => (
                <Pressable key={`${item.mediaType}-${item.id}`} style={styles.trendingCard} onPress={() => onOpenMedia(item)}>
                  <Image source={{ uri: item.poster ?? posterPlaceholder(item.title) }} style={styles.trendingPoster} />
                  <Text numberOfLines={2} style={styles.trendingTitle}>{item.title}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Latest feed</Text>
            <Text style={styles.sectionMeta}>{feed.length} posts</Text>
          </View>
        </View>
      }
      ListEmptyComponent={!loading ? <Text style={styles.empty}>No posts yet. Start the conversation from Compose.</Text> : null}
      contentContainerStyle={styles.content}
    />
  );
}

function SearchScreen({ onOpenMedia }: { onOpenMedia: (item: TmdbMedia) => void }) {
  const [queryText, setQueryText] = useState("");
  const [results, setResults] = useState<TmdbMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const search = async () => {
    if (!queryText.trim()) return;
    setBusy(true);
    try {
      const data = await fetchTMDB("/search/multi", { query: queryText.trim() });
      setResults((data.results ?? []).map(mapTmdbItem).filter(Boolean).slice(0, 30));
      setError("");
    } catch (err: any) {
      setError(err.message ?? "Search failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.content}>
      <Text style={styles.screenTitle}>Search</Text>
      <View style={styles.searchBox}>
        <TextInput
          placeholder="Movies, series, people"
          placeholderTextColor={colors.muted}
          value={queryText}
          onChangeText={setQueryText}
          onSubmitEditing={search}
          returnKeyType="search"
          style={styles.searchInput}
        />
        <Pressable onPress={search} style={styles.searchButton}>
          <Text style={styles.searchButtonText}>Go</Text>
        </Pressable>
      </View>
      {busy && <ActivityIndicator color={colors.accent} style={styles.loader} />}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <FlatList
        data={results}
        keyExtractor={(item) => `${item.mediaType}-${item.id}`}
        renderItem={({ item }) => <MediaCard item={item} onPress={onOpenMedia} />}
        contentContainerStyle={styles.listGap}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

function ComposeScreen({ user, onPosted }: { user: FilmeeUser; onPosted: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const post = async () => {
    setBusy(true);
    try {
      await createDialog(user, text);
      setText("");
      onPosted();
    } catch (error: any) {
      Alert.alert("Post failed", error.message ?? "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.content}>
      <Text style={styles.screenTitle}>Compose</Text>
      <Text style={styles.kicker}>Post a dialog as @{user.username}</Text>
      <TextInput
        placeholder="Share a movie thought..."
        placeholderTextColor={colors.muted}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={280}
        style={styles.composer}
      />
      <Text style={styles.counter}>{text.length}/280</Text>
      <PrimaryButton label={busy ? "Posting..." : "Post dialog"} onPress={post} disabled={busy || !text.trim()} />
    </KeyboardAvoidingView>
  );
}

function ProfileScreen({ user }: { user: FilmeeUser }) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.screenTitle}>Profile</Text>
      <View style={styles.profileCard}>
        <Image source={{ uri: user.profileImageUrl ?? posterPlaceholder(user.displayName) }} style={styles.profileAvatar} />
        <Text style={styles.profileName}>{user.displayName}</Text>
        <Text style={styles.feedUser}>@{user.username}</Text>
        <Text style={styles.profileBio}>{user.bio || "No bio yet."}</Text>
      </View>
      <PrimaryButton label="Sign out" onPress={() => logout().catch((error) => Alert.alert("Sign out failed", error.message))} />

      <View style={styles.creditsCard} accessibilityLabel="Filmee data credits">
        <Text style={styles.creditsEyebrow}>FILMEE · DATA CREDITS</Text>
        <Pressable
          onPress={() => void Linking.openURL(TMDB_WEBSITE_URL)}
          accessibilityRole="link"
          accessibilityLabel="Visit The Movie Database website"
          style={styles.tmdbLogoLink}
        >
          <Image source={{ uri: TMDB_LOGO_URL }} style={styles.tmdbLogo} resizeMode="contain" accessibilityLabel="TMDB" />
        </Pressable>
      </View>
    </ScrollView>
  );
}

function DetailOverlay({ item, onClose }: { item: TmdbMedia | null; onClose: () => void }) {
  if (!item) return null;

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.overlayBackdrop} onPress={onClose} />
      <View style={styles.detailSheet}>
        <Image source={{ uri: item.backdrop ?? item.poster ?? posterPlaceholder(item.title) }} style={styles.detailBackdrop} />
        <Text style={styles.detailTitle}>{item.title}</Text>
        <Text style={styles.mediaMeta}>
          {item.mediaType.toUpperCase()} {item.year ? `- ${item.year}` : ""} {item.rating ? `- ${item.rating}/10` : ""}
        </Text>
        <Text style={styles.detailText}>{item.overview}</Text>
        <PrimaryButton label="Close" onPress={onClose} />
      </View>
    </View>
  );
}

function TabBar({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) {
  const tabs: { id: Tab; label: string }[] = [
    { id: "home", label: "Home" },
    { id: "search", label: "Search" },
    { id: "compose", label: "Compose" },
    { id: "profile", label: "Profile" }
  ];

  return (
    <View style={styles.tabBar}>
      {tabs.map((tab) => (
        <Pressable key={tab.id} onPress={() => onChange(tab.id)} style={styles.tabItem}>
          <Text style={[styles.tabLabel, active === tab.id && styles.tabLabelActive]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Shell({ user }: { user: FilmeeUser }) {
  const [tab, setTab] = useState<Tab>("home");
  const [detail, setDetail] = useState<TmdbMedia | null>(null);

  const screen = useMemo(() => {
    if (tab === "search") return <SearchScreen onOpenMedia={setDetail} />;
    if (tab === "compose") return <ComposeScreen user={user} onPosted={() => setTab("home")} />;
    if (tab === "profile") return <ProfileScreen user={user} />;
    return <HomeScreen user={user} onOpenMedia={setDetail} />;
  }, [tab, user]);

  return (
    <SafeAreaView style={styles.safe}>
      {screen}
      <TabBar active={tab} onChange={setTab} />
      <DetailOverlay item={detail} onClose={() => setDetail(null)} />
    </SafeAreaView>
  );
}

function VerifyEmailScreen({ user }: { user: FilmeeUser }) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [remaining, setRemaining] = useState(verificationCooldown);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setRemaining(verificationCooldown()), 1000);
    return () => clearInterval(timer);
  }, []);
  const act = async (mode: 'check' | 'send' | 'logout' | 'delete') => {
    if (pending.current) return;
    pending.current = true; setBusy(true);
    try {
      if (mode === 'delete') {
        const credential = password; setPassword('');
        await deleteAccount(credential);
      } else if (mode === 'logout') await logout();
      else if (mode === 'check') {
        if (!(await refreshSignupVerification())) Alert.alert('Not verified yet', 'Open the verification link in your email, then try again.');
      } else {
        await sendSignupVerification(); setRemaining(verificationCooldown());
        Alert.alert('Email sent', 'Check your inbox and spam folder for the verification link.');
      }
    } catch (error: any) { Alert.alert('Please try again', error.message ?? 'We could not complete that request.'); }
    finally { pending.current = false; setBusy(false); }
  };
  return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.screenTitle}>{user.accountDeletionPending ? 'Finish deleting your account' : 'Verify your email'}</Text>
    {user.accountDeletionPending ? <Text style={styles.profileBio}>Your deletion started but did not finish. Confirm your password again to complete it. Data already removed cannot be restored.</Text> : <>
    <Text style={styles.profileBio}>Verify {user.email} to continue. Open the link in your email, then return here. Check your spam folder if you do not see it.</Text>
    <PrimaryButton label={busy ? 'Please wait…' : 'I have verified my email'} onPress={() => void act('check')} disabled={busy} />
    <PrimaryButton label={remaining ? `Resend in ${remaining}s` : 'Send verification email'} onPress={() => void act('send')} disabled={busy || remaining > 0} />
    </>}
    <PrimaryButton label="Sign out" onPress={() => void act('logout')} disabled={busy} />
    {deleting ? <View>
      <Text style={styles.profileBio}>Permanently delete your account? This cannot be undone.</Text>
      <TextInput accessibilityLabel="Confirm your password" placeholder="Confirm your password" placeholderTextColor={colors.muted} secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} editable={!busy} style={styles.input} />
      <PrimaryButton label="Permanently delete account" onPress={() => void act('delete')} disabled={busy || !password} />
      <PrimaryButton label="Cancel" onPress={() => setDeleting(false)} disabled={busy} />
    </View> : <PrimaryButton label="Delete account" onPress={() => setDeleting(true)} disabled={busy} />}
  </ScrollView></SafeAreaView>;
}

export default function App() {
  const [user, setUser] = useState<FilmeeUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  if (missingConfig.length) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.content}>
          <Text style={styles.screenTitle}>Config needed</Text>
          <Text style={styles.errorText}>Missing {missingConfig.join(", ")} in mobile/.env.local.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <>
      <StatusBar barStyle="light-content" />
      <ExpoStatusBar style="light" />
      {!authReady ? (
        <SafeAreaView style={styles.safeCenter}>
          <ActivityIndicator color={colors.accent} />
        </SafeAreaView>
      ) : user ? (
        user.accountDeletionPending || (user.requiresEmailVerification && !user.emailVerified) ? <VerifyEmailScreen user={user} /> : <Shell user={user} />
      ) : (
        <AuthScreen />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg
  },
  safeCenter: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center"
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 96,
    backgroundColor: colors.bg
  },
  authWrap: {
    flex: 1,
    justifyContent: "center",
    padding: 22,
    backgroundColor: colors.bg
  },
  brandMark: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 18
  },
  brandF: {
    color: "#111",
    fontSize: 42,
    fontWeight: "900"
  },
  authTitle: {
    color: colors.text,
    fontSize: 38,
    fontWeight: "900",
    textAlign: "center"
  },
  authSubtitle: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 24
  },
  segment: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.panel
  },
  chipActive: {
    backgroundColor: colors.text,
    borderColor: colors.text
  },
  chipText: {
    color: colors.muted,
    fontWeight: "700"
  },
  chipTextActive: {
    color: colors.bg
  },
  input: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    color: colors.text,
    paddingHorizontal: 14,
    marginBottom: 12,
    fontSize: 16
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
    marginTop: 8
  },
  disabled: {
    opacity: 0.45
  },
  primaryButtonText: {
    color: "#17130a",
    fontWeight: "900",
    fontSize: 16
  },
  textButton: {
    alignItems: "center",
    padding: 16
  },
  linkText: {
    color: colors.cyan,
    fontWeight: "700"
  },
  kicker: {
    color: colors.accent,
    fontWeight: "800",
    fontSize: 13,
    textTransform: "uppercase",
    letterSpacing: 0,
    marginBottom: 8
  },
  screenTitle: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "900",
    lineHeight: 36,
    marginBottom: 16
  },
  errorText: {
    color: colors.danger,
    lineHeight: 20,
    marginBottom: 12
  },
  loader: {
    marginVertical: 20
  },
  trendingRow: {
    gap: 12,
    paddingRight: 18,
    paddingBottom: 18
  },
  trendingCard: {
    width: 128
  },
  trendingPoster: {
    width: 128,
    height: 188,
    borderRadius: 8,
    backgroundColor: colors.panel
  },
  trendingTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 17,
    marginTop: 8
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
    marginBottom: 12
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "900"
  },
  sectionMeta: {
    color: colors.muted,
    fontSize: 13
  },
  feedCard: {
    backgroundColor: colors.panel,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12
  },
  feedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.panel2
  },
  feedHeaderText: {
    flex: 1
  },
  feedName: {
    color: colors.text,
    fontWeight: "900"
  },
  feedUser: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2
  },
  postType: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase"
  },
  feedText: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 23
  },
  feedStats: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 12
  },
  reviewMovie: {
    flexDirection: "row",
    gap: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.panel2,
    marginBottom: 12
  },
  reviewPoster: {
    width: 44,
    height: 64,
    borderRadius: 6
  },
  reviewMovieText: {
    flex: 1,
    justifyContent: "center"
  },
  reviewMovieTitle: {
    color: colors.text,
    fontWeight: "900",
    fontSize: 15
  },
  empty: {
    color: colors.muted,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 28
  },
  searchBox: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14
  },
  searchInput: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    color: colors.text,
    paddingHorizontal: 14,
    fontSize: 16
  },
  searchButton: {
    width: 58,
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center"
  },
  searchButtonText: {
    color: "#111",
    fontWeight: "900"
  },
  listGap: {
    gap: 12,
    paddingBottom: 120
  },
  mediaCard: {
    flexDirection: "row",
    gap: 12,
    padding: 12,
    backgroundColor: colors.panel,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line
  },
  mediaPoster: {
    width: 92,
    height: 138,
    borderRadius: 8,
    backgroundColor: colors.panel2
  },
  mediaBody: {
    flex: 1,
    paddingVertical: 4
  },
  mediaTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 23
  },
  mediaMeta: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 6
  },
  mediaOverview: {
    color: colors.muted,
    lineHeight: 20,
    marginTop: 10
  },
  composer: {
    minHeight: 190,
    borderRadius: 8,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    color: colors.text,
    padding: 14,
    fontSize: 18,
    lineHeight: 25,
    textAlignVertical: "top"
  },
  counter: {
    color: colors.muted,
    textAlign: "right",
    marginTop: 8
  },
  profileCard: {
    alignItems: "center",
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 8,
    padding: 24,
    marginBottom: 14
  },
  profileAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.panel2,
    marginBottom: 14
  },
  profileName: {
    color: colors.text,
    fontWeight: "900",
    fontSize: 24
  },
  profileBio: {
    color: colors.muted,
    textAlign: "center",
    lineHeight: 22,
    marginTop: 12
  },
  creditsCard: {
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 8,
    padding: 16,
    marginTop: 18
  },
  creditsEyebrow: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.2
  },
  tmdbLogoLink: {
    alignSelf: "flex-start",
    minHeight: 48,
    justifyContent: "center",
    marginTop: 8
  },
  tmdbLogo: {
    width: 92,
    height: 66
  },
  tabBar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    minHeight: 64,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#111116ee",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 8
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center"
  },
  tabLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "800"
  },
  tabLabelActive: {
    color: colors.accent
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end"
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#00000099"
  },
  detailSheet: {
    maxHeight: "82%",
    backgroundColor: colors.panel,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 18,
    borderColor: colors.line,
    borderWidth: 1
  },
  detailBackdrop: {
    width: "100%",
    height: 180,
    borderRadius: 8,
    backgroundColor: colors.panel2,
    marginBottom: 16
  },
  detailTitle: {
    color: colors.text,
    fontWeight: "900",
    fontSize: 26,
    lineHeight: 32
  },
  detailText: {
    color: colors.text,
    lineHeight: 23,
    fontSize: 15,
    marginTop: 14,
    marginBottom: 10
  }
});
