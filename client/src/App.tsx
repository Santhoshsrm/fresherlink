import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import heroImg from "./assets/hero.webp";

type Me = NonNullable<ApiResponse<typeof api, "bootstrap">["me"]>;
type FeedPost = ApiResponse<typeof api, "listFeed">["posts"][number];
type Job = ApiResponse<typeof api, "listJobs">["jobs"][number];
type View = "home" | "jobs" | "network" | "profile" | "messages" | "notifications";

const CHECKLIST: { key: string; label: string; emoji: string }[] = [
  { key: "profile", label: "Complete your profile", emoji: "👤" },
  { key: "resume", label: "Add your resume link", emoji: "📄" },
  { key: "projects", label: "Showcase 2+ projects", emoji: "🛠️" },
  { key: "skills", label: "Add 5+ skills", emoji: "🎯" },
  { key: "mock", label: "Do a mock interview", emoji: "🎤" },
  { key: "apply", label: "Apply to your first job", emoji: "💼" },
];
const SKILL_IDEAS = ["Python", "Java", "React", "JavaScript", "SQL", "Excel", "Communication", "Figma", "Data Analysis", "Accounting"];

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}
const AVATAR_COLORS = ["#0a66c2", "#16a34a", "#7c3aed", "#db2777", "#ea580c", "#0891b2", "#4d7c0f"];
function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const color = AVATAR_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length] ?? "#0a66c2";
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
}
function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}
function statusLabel(u: Me): string {
  return u.status === "final_year" ? `🎓 Final-year student · Class of ${u.gradYear}` : `🌱 Graduate ${u.gradYear} · ${u.expYears} yr experience`;
}
function strength(u: Me): number {
  const parts = [u.headline, u.college, u.degree, u.city, u.about, u.github || u.portfolio, u.resumeUrl];
  const filled = parts.filter(Boolean).length + Math.min(3, u.skills.length >= 5 ? 3 : u.skills.length >= 3 ? 2 : u.skills.length >= 1 ? 1 : 0);
  return Math.round((filled / 10) * 100);
}

const inputCls = "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
const labelCls = "block text-sm font-semibold text-[var(--text)] mb-1";
const cardCls = "rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm";
const btnPrimary = "rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50";
const btnGhost = "rounded-full border border-[var(--accent)] px-4 py-2 font-semibold text-[var(--accent)] disabled:opacity-50";
const btnSoft = "rounded-full bg-[var(--surface2)] px-4 py-2 font-semibold text-[var(--text)] disabled:opacity-50";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><span className={labelCls}>{label}</span>{children}</div>;
}
function Empty({ emoji, title, hint, action }: { emoji: string; title: string; hint: string; action?: ReactNode }) {
  return (
    <div className={`${cardCls} px-6 py-10 text-center`}>
      <div className="text-5xl" aria-hidden="true">{emoji}</div>
      <p className="font-display mt-3 text-lg font-bold text-[var(--text)]">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">{hint}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-label={title}>
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--text)]">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>(() => localStorage.getItem("fresherlink-token") ?? "");
  const [view, setView] = useState<View>("home");
  const [profileId, setProfileId] = useState<number | null>(null);
  const [chatId, setChatId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [showPost, setShowPost] = useState(false);

  const boot = useQuery({ queryKey: ["boot", token], queryFn: () => api.bootstrap({ token }) });
  const me = boot.data?.me ?? null;
  const invalidate = () => { void queryClient.invalidateQueries(); };
  const fail = (e: unknown) => setNotice(e instanceof Error ? e.message : "Something went wrong. Try again.");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const onAuthed = (newToken: string) => {
    localStorage.setItem("fresherlink-token", newToken);
    setToken(newToken);
    setView("home");
    invalidate();
  };
  const logout = useMutation({
    mutationFn: () => api.logout({ token }),
    onSettled: () => {
      localStorage.removeItem("fresherlink-token");
      setToken(""); setProfileId(null); setChatId(null); setView("home");
      queryClient.clear();
    },
  });

  if (boot.isPending) {
    return <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] text-[var(--dim)]">Loading FresherLink…</div>;
  }
  if (!me) {
    return (
      <div className="min-h-dvh bg-[var(--bg)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <AuthScreen memberCount={boot.data?.memberCount ?? 0} onAuthed={onAuthed} notice={notice} setNotice={setNotice} />
        {notice && <Toast text={notice} />}
      </div>
    );
  }

  const openProfile = (id: number) => { setProfileId(id); setView("profile"); window.scrollTo({ top: 0 }); };
  const go = (v: View) => { setView(v); if (v === "profile") setProfileId(me.id); window.scrollTo({ top: 0 }); };

  const navItems: { view: View; label: string; emoji: string; badge?: number }[] = [
    { view: "home", label: "Home", emoji: "🏠" },
    { view: "jobs", label: "Jobs", emoji: "💼" },
    { view: "network", label: "Network", emoji: "🤝" },
    { view: "messages", label: "Messages", emoji: "💬", badge: boot.data?.unreadMessages },
    { view: "notifications", label: "Alerts", emoji: "🔔", badge: boot.data?.unreadNotifications },
    { view: "profile", label: "Profile", emoji: "👤" },
  ];

  return (
    <div className="min-h-dvh bg-[var(--bg)] pb-24 md:pb-10">
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)] pt-safe">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <button type="button" onClick={() => go("home")} aria-label="FresherLink home" className="flex items-center gap-2">
            <span className="font-display flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent)] text-lg font-extrabold text-[var(--on-accent)]">f</span>
            <span className="font-display hidden text-lg font-extrabold text-[var(--text)] sm:block">Fresher<span className="text-[var(--green)]">Link</span></span>
          </button>
          <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
            {navItems.map((n) => (
              <button key={n.view} type="button" onClick={() => go(n.view)} aria-label={n.label}
                className={`relative flex flex-col items-center rounded-lg px-3 py-1 text-xs font-semibold ${view === n.view ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
                <span className="text-xl" aria-hidden="true">{n.emoji}</span>{n.label}
                {!!n.badge && <span className="absolute right-1 top-0 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{n.badge}</span>}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-2">
            <button type="button" aria-label="Notifications" onClick={() => go("notifications")} className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-lg md:hidden">
              🔔{!!boot.data?.unreadNotifications && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{boot.data.unreadNotifications}</span>}
            </button>
            <button type="button" aria-label="Messages" onClick={() => go("messages")} className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-lg md:hidden">
              💬{!!boot.data?.unreadMessages && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{boot.data.unreadMessages}</span>}
            </button>
            <button type="button" aria-label="Log out" onClick={() => logout.mutate()} className="rounded-full bg-[var(--surface2)] px-3 py-2 text-sm font-semibold text-[var(--text)]">Log out</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
        {view === "home" && (
          <HomeView token={token} me={me} memberCount={boot.data?.memberCount ?? 0}
            onPost={() => setShowPost(true)} openProfile={openProfile} go={go} fail={fail} setNotice={setNotice} />
        )}
        {view === "jobs" && <JobsView token={token} me={me} openProfile={openProfile} fail={fail} setNotice={setNotice} />}
        {view === "network" && (
          <NetworkView token={token} openProfile={openProfile} fail={fail} setNotice={setNotice}
            onMessage={(id) => { setChatId(id); setView("messages"); }} />
        )}
        {view === "profile" && (
          <ProfileView key={profileId ?? me.id} token={token} me={me} userId={profileId ?? me.id}
            openProfile={openProfile} fail={fail} setNotice={setNotice}
            onMessage={(id) => { setChatId(id); setView("messages"); }} />
        )}
        {view === "messages" && (
          <MessagesView token={token} chatId={chatId} setChatId={setChatId} openProfile={openProfile} fail={fail} go={go} />
        )}
        {view === "notifications" && <NotificationsView token={token} fail={fail} />}
      </main>

      {/* Mobile bottom menu: Home | Jobs | Post | Network | Profile */}
      <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)] pb-safe md:hidden">
        <div className="grid grid-cols-5">
          {([
            { view: "home" as View, label: "Home", emoji: "🏠" },
            { view: "jobs" as View, label: "Jobs", emoji: "💼" },
          ]).map((n) => (
            <button key={n.view} type="button" aria-label={n.label} onClick={() => go(n.view)}
              className={`flex flex-col items-center py-2 text-[11px] font-semibold ${view === n.view ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
              <span className="text-xl" aria-hidden="true">{n.emoji}</span>{n.label}
            </button>
          ))}
          <button type="button" aria-label="Create post" onClick={() => setShowPost(true)} className="flex flex-col items-center py-1 text-[11px] font-semibold text-[var(--dim)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--green)] text-xl font-bold text-white" aria-hidden="true">＋</span>Post
          </button>
          {([
            { view: "network" as View, label: "Network", emoji: "🤝" },
            { view: "profile" as View, label: "Profile", emoji: "👤" },
          ]).map((n) => (
            <button key={n.view} type="button" aria-label={n.label} onClick={() => go(n.view)}
              className={`flex flex-col items-center py-2 text-[11px] font-semibold ${view === n.view ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
              <span className="text-xl" aria-hidden="true">{n.emoji}</span>{n.label}
            </button>
          ))}
        </div>
      </nav>

      {showPost && <PostComposer token={token} me={me} onClose={() => setShowPost(false)} fail={fail} setNotice={setNotice} />}
      {notice && <Toast text={notice} />}
    </div>
  );
}

function Toast({ text }: { text: string }) {
  return (
    <div role="status" className="fixed inset-x-4 bottom-24 z-[60] mx-auto max-w-md rounded-xl bg-[#191919] px-4 py-3 text-center text-sm font-semibold text-white shadow-lg md:bottom-6">
      {text}
    </div>
  );
}

/* ---------------- Auth ---------------- */

function AuthScreen({ memberCount, onAuthed, notice, setNotice }: {
  memberCount: number; onAuthed: (t: string) => void; notice: string; setNotice: (s: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">(memberCount === 0 ? "signup" : "login");
  const [form, setForm] = useState({
    name: "", username: "", password: "", headline: "", college: "", degree: "",
    gradYear: "2026", city: "", skills: "", status: "final_year", expYears: "0",
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const signup = useMutation({
    mutationFn: () => api.signup({
      name: form.name.trim(), username: form.username.trim(), password: form.password,
      headline: form.headline.trim(), college: form.college.trim(), degree: form.degree.trim(),
      gradYear: Number(form.gradYear) || 2026, city: form.city.trim(), skills: form.skills.trim(),
      status: form.status === "graduate" ? "graduate" : "final_year",
      expYears: form.status === "graduate" ? Number(form.expYears) || 0 : 0,
    }),
    onSuccess: (r) => { setNotice(`Welcome to FresherLink, ${r.me.name.split(" ")[0]}! 🎉`); onAuthed(r.token); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Could not sign up."),
  });
  const login = useMutation({
    mutationFn: () => api.login({ username: form.username.trim(), password: form.password }),
    onSuccess: (r) => onAuthed(r.token),
    onError: (e) => setNotice(e instanceof Error ? e.message : "Could not log in."),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "signup") {
      if (!form.name.trim() || !form.username.trim()) { setNotice("Please add your name and choose a username."); return; }
      if (form.password.length < 6) { setNotice("Password needs at least 6 characters."); return; }
      signup.mutate();
    } else {
      if (!form.username.trim() || !form.password) { setNotice("Enter your username and password."); return; }
      login.mutate();
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 md:py-10">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section>
          <div className="flex items-center gap-2">
            <span className="font-display flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent)] text-2xl font-extrabold text-[var(--on-accent)]">f</span>
            <span className="font-display text-2xl font-extrabold text-[var(--text)]">Fresher<span className="text-[var(--green)]">Link</span></span>
          </div>
          <h1 className="font-display mt-4 text-3xl font-extrabold leading-tight text-[var(--text)] sm:text-4xl">
            Your first job network 🌱
          </h1>
          <p className="mt-2 max-w-lg text-base text-[var(--dim)]">
            A professional network <strong className="text-[var(--text)]">only for freshers</strong> — final-year students and
            graduates with 0–2 years of experience. No senior-only job posts, no “5+ years required”.
          </p>
          <img src={heroImg} alt="Illustration of fresh graduates collaborating with laptops and a graduation cap"
            className="mt-5 w-full rounded-3xl border border-[var(--border)] object-cover shadow-sm" />
          <ul className="mt-5 grid grid-cols-2 gap-3 text-sm font-semibold text-[var(--text)]">
            <li className={`${cardCls} p-3`}>🏠 Feed &amp; achievements</li>
            <li className={`${cardCls} p-3`}>💼 Fresher jobs &amp; internships</li>
            <li className={`${cardCls} p-3`}>🤝 Connect with peers</li>
            <li className={`${cardCls} p-3`}>🏆 First Job Ready checklist</li>
          </ul>
          {memberCount > 0 && <p className="mt-4 text-sm text-[var(--dim)]">🎓 {memberCount} fresher{memberCount === 1 ? "" : "s"} already here.</p>}
        </section>

        <section className={`${cardCls} p-5 sm:p-6`} aria-label={mode === "signup" ? "Create account" : "Log in"}>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="Login or sign up">
            <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}
              className={`rounded-full py-2 font-semibold ${mode === "login" ? "bg-[var(--surface)] text-[var(--accent)] shadow" : "text-[var(--dim)]"}`}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => setMode("signup")}
              className={`rounded-full py-2 font-semibold ${mode === "signup" ? "bg-[var(--surface)] text-[var(--accent)] shadow" : "text-[var(--dim)]"}`}>Join as fresher</button>
          </div>

          <form onSubmit={submit} className="mt-5 space-y-3">
            {mode === "signup" && (
              <>
                {memberCount === 0 && (
                  <p className="rounded-xl bg-[var(--green-bg)] px-3 py-2 text-sm font-semibold text-[var(--text)]">
                    👋 You&apos;re the first member — create your account to open FresherLink. Everyone else signs up with their own login after you.
                  </p>
                )}
                <Field label="Full name *"><input aria-label="Full name" {...FIELDS.signup.name} className={inputCls} value={form.name} onChange={set("name")} placeholder="e.g. Priya Sharma" autoComplete="name" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="I am a…">
                    <select aria-label="I am a" className={inputCls} value={form.status} onChange={set("status")}>
                      <option value="final_year">🎓 Final-year student</option>
                      <option value="graduate">🌱 Graduate (0–2 yrs exp)</option>
                    </select>
                  </Field>
                  {form.status === "graduate" ? (
                    <Field label="Experience">
                      <select aria-label="Years of experience" className={inputCls} value={form.expYears} onChange={set("expYears")}>
                        <option value="0">0 years</option><option value="1">1 year</option><option value="2">2 years</option>
                      </select>
                    </Field>
                  ) : (
                    <Field label="Graduation year">
                      <input aria-label="Graduation year" {...FIELDS.signup.gradYear} className={inputCls} type="number" value={form.gradYear} onChange={set("gradYear")} />
                    </Field>
                  )}
                </div>
                {form.status === "graduate" && (
                  <Field label="Graduation year">
                    <input aria-label="Graduation year" {...FIELDS.signup.gradYear} className={inputCls} type="number" value={form.gradYear} onChange={set("gradYear")} />
                  </Field>
                )}
                <Field label="Headline"><input aria-label="Headline" {...FIELDS.signup.headline} className={inputCls} value={form.headline} onChange={set("headline")} placeholder="Aspiring Data Analyst | Python, SQL" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="College"><input aria-label="College" {...FIELDS.signup.college} className={inputCls} value={form.college} onChange={set("college")} placeholder="Your college" /></Field>
                  <Field label="Degree"><input aria-label="Degree" {...FIELDS.signup.degree} className={inputCls} value={form.degree} onChange={set("degree")} placeholder="B.Tech CSE" /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="City"><input aria-label="City" {...FIELDS.signup.city} className={inputCls} value={form.city} onChange={set("city")} placeholder="Bengaluru" /></Field>
                  <Field label="Skills (comma separated)"><input aria-label="Skills" {...FIELDS.signup.skills} className={inputCls} value={form.skills} onChange={set("skills")} placeholder="Python, React, SQL" /></Field>
                </div>
                <div className="flex flex-wrap gap-1.5" aria-label="Skill ideas">
                  {SKILL_IDEAS.map((s) => (
                    <button key={s} type="button" aria-label={`Add skill ${s}`}
                      onClick={() => setForm((f) => ({ ...f, skills: f.skills.toLowerCase().includes(s.toLowerCase()) ? f.skills : [f.skills, s].filter(Boolean).join(", ") }))}
                      className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]">+ {s}</button>
                  ))}
                </div>
              </>
            )}
            <Field label="Username *">
              <input aria-label="Username" {...FIELDS.signup.username} className={inputCls} value={form.username} onChange={set("username")}
                placeholder="e.g. priya.sharma" autoComplete="username" autoCapitalize="none" />
            </Field>
            <Field label="Password *">
              <input aria-label="Password" {...FIELDS.signup.password} className={inputCls} type="password" value={form.password} onChange={set("password")}
                placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
                autoComplete={mode === "signup" ? "new-password" : "current-password"} />
            </Field>
            {notice && <p role="alert" className="text-sm font-semibold text-red-600">{notice}</p>}
            <button type="submit" disabled={signup.isPending || login.isPending} className={`${btnPrimary} w-full py-3 text-base`}>
              {mode === "signup" ? (signup.isPending ? "Creating…" : "🎉 Create my fresher account") : (login.isPending ? "Logging in…" : "Log in")}
            </button>
            <p className="text-center text-sm text-[var(--dim)]">
              {mode === "signup"
                ? <>Already a member? <button type="button" className="font-bold text-[var(--accent)]" onClick={() => setMode("login")}>Log in</button></>
                : <>New here? <button type="button" className="font-bold text-[var(--accent)]" onClick={() => setMode("signup")}>Join as a fresher</button></>}
            </p>
            <p className="text-center text-xs text-[var(--dim)]">Only final-year students &amp; graduates with 0–2 years of experience. Each person gets their own login.</p>
          </form>
        </section>
      </div>
    </main>
  );
}

/* ---------------- Home / Feed ---------------- */

function HomeView({ token, me, memberCount, onPost, openProfile, go, fail, setNotice }: {
  token: string; me: Me; memberCount: number; onPost: () => void;
  openProfile: (id: number) => void; go: (v: View) => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const feed = useQuery({ queryKey: ["feed", token], queryFn: () => api.listFeed({ token }) });
  const people = useQuery({ queryKey: ["people", token, ""], queryFn: () => api.listPeople({ token, query: "" }) });
  const suggestions = (people.data?.people ?? []).filter((p) => p.connection === "none").slice(0, 4);
  const pct = strength(me);

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr_300px]">
      {/* Left: mini profile */}
      <aside className="hidden lg:block">
        <div className={`${cardCls} overflow-hidden`}>
          <img src={heroImg} alt="" className="h-20 w-full object-cover" />
          <div className="p-4 text-center">
            <div className="-mt-10 flex justify-center"><Avatar name={me.name} size={64} /></div>
            <button type="button" onClick={() => openProfile(me.id)} className="font-display mt-2 text-lg font-bold text-[var(--text)]">{me.name}</button>
            <p className="text-sm text-[var(--dim)]">{me.headline || statusLabel(me)}</p>
            {me.openToWork && <span className="mt-2 inline-block rounded-full bg-[var(--green-bg)] px-3 py-1 text-xs font-bold text-[var(--green)]">🟢 Open to Work</span>}
            <div className="mt-4 text-left">
              <div className="flex justify-between text-xs font-semibold text-[var(--dim)]"><span>Profile strength</span><span>{pct}%</span></div>
              <div className="mt-1 h-2 rounded-full bg-[var(--surface2)]"><div className="h-2 rounded-full bg-[var(--green)]" style={{ width: `${pct}%` }} /></div>
            </div>
            <p className="mt-3 text-xs text-[var(--dim)]">🎓 {memberCount} fresher{memberCount === 1 ? "" : "s"} in the network</p>
          </div>
        </div>
        <div className={`${cardCls} mt-4 p-4`}>
          <h3 className="font-display font-bold text-[var(--text)]">🏆 First Job Ready</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-[var(--dim)]">
            {CHECKLIST.map((c) => (
              <li key={c.key}>{me.checklist[c.key] ? "✅" : "⬜"} {c.label}</li>
            ))}
          </ul>
          <button type="button" onClick={() => go("profile")} className="mt-3 text-sm font-bold text-[var(--accent)]">Update checklist →</button>
        </div>
      </aside>

      {/* Center: composer + feed */}
      <section className="min-w-0">
        <div className={`${cardCls} p-4`}>
          <div className="flex items-center gap-3">
            <Avatar name={me.name} />
            <button type="button" onClick={onPost} aria-label="Start a post"
              className="flex-1 rounded-full border border-[var(--border)] px-4 py-3 text-left text-sm font-semibold text-[var(--dim)]">
              Share a win, project or update, {me.name.split(" ")[0]}…
            </button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-sm font-semibold">
            <button type="button" onClick={onPost} className="rounded-lg py-2 text-[var(--accent)] hover:bg-[var(--surface2)]">📝 Post</button>
            <button type="button" onClick={onPost} className="rounded-lg py-2 text-[var(--green)] hover:bg-[var(--surface2)]">🏆 Achievement</button>
            <button type="button" onClick={() => go("jobs")} className="rounded-lg py-2 text-orange-600 hover:bg-[var(--surface2)]">💼 Find jobs</button>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {feed.isPending && <p className="py-8 text-center text-[var(--dim)]">Loading your feed…</p>}
          {feed.isError && <Empty emoji="⚠️" title="Couldn't load the feed" hint="Check your connection and try again."
            action={<button type="button" className={btnPrimary} onClick={() => void feed.refetch()}>Retry</button>} />}
          {feed.data?.posts.length === 0 && (
            <Empty emoji="🌱" title="Your feed is fresh and empty"
              hint="No posts yet — be the first! Share a project, an achievement, or what you're learning. Invite your classmates to join so the feed comes alive."
              action={<button type="button" className={btnPrimary} onClick={onPost}>📝 Write the first post</button>} />
          )}
          {feed.data?.posts.map((p) => (
            <PostCard key={p.id} post={p} token={token} me={me} openProfile={openProfile} fail={fail} setNotice={setNotice} />
          ))}
        </div>
      </section>

      {/* Right: suggestions */}
      <aside className="hidden lg:block">
        <div className={`${cardCls} p-4`}>
          <h3 className="font-display font-bold text-[var(--text)]">🤝 Freshers you may know</h3>
          {suggestions.length === 0
            ? <p className="mt-2 text-sm text-[var(--dim)]">No new suggestions yet. As more freshers join, they&apos;ll appear here.</p>
            : suggestions.map((p) => (
              <PersonRow key={p.user.id} user={p.user} connection={p.connection} token={token}
                openProfile={openProfile} fail={fail} setNotice={setNotice} compact />
            ))}
          <button type="button" onClick={() => go("network")} className="mt-3 text-sm font-bold text-[var(--accent)]">See your network →</button>
        </div>
        <div className={`${cardCls} mt-4 overflow-hidden`}>
          <img src={heroImg} alt="Fresh graduates collaborating" className="h-32 w-full object-cover" />
          <p className="p-4 text-sm font-semibold text-[var(--text)]">💡 Tip: posts about projects get the most replies from peers. Show your work!</p>
        </div>
      </aside>
    </div>
  );
}

function PostCard({ post, token, me, openProfile, fail, setNotice }: {
  post: FeedPost; token: string; me: Me; openProfile: (id: number) => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [showComments, setShowComments] = useState(false);
  const [draft, setDraft] = useState("");
  const invalidate = () => { void queryClient.invalidateQueries(); };
  const like = useMutation({ mutationFn: () => api.toggleLike({ token, postId: post.id }), onSuccess: invalidate, onError: fail });
  const del = useMutation({
    mutationFn: () => api.deletePost({ token, postId: post.id }),
    onSuccess: () => { setNotice("Post deleted."); invalidate(); }, onError: fail,
  });
  const comments = useQuery({
    queryKey: ["comments", token, post.id], queryFn: () => api.listComments({ token, postId: post.id }),
    enabled: showComments,
  });
  const addComment = useMutation({
    mutationFn: () => api.addComment({ token, postId: post.id, body: draft.trim() }),
    onSuccess: () => { setDraft(""); invalidate(); }, onError: fail,
  });
  const kindBadge = post.kind === "achievement" ? "🏆 Achievement" : post.kind === "project" ? "🛠️ Project showcase" : null;

  return (
    <article className={`${cardCls} p-4`}>
      <div className="flex items-start gap-3">
        <button type="button" aria-label={`View ${post.author.name}'s profile`} onClick={() => openProfile(post.author.id)}>
          <Avatar name={post.author.name} />
        </button>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => openProfile(post.author.id)} className="font-display font-bold text-[var(--text)]">{post.author.name}</button>
          {post.author.openToWork && <span className="ml-2 rounded-full bg-[var(--green-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--green)]">Open to Work</span>}
          <p className="truncate text-sm text-[var(--dim)]">{post.author.headline || statusLabel(post.author)}</p>
          <p className="text-xs text-[var(--dim)]">{timeAgo(post.createdAt)}{kindBadge ? ` · ${kindBadge}` : ""}</p>
        </div>
        {post.author.id === me.id && (
          <button type="button" aria-label="Delete post" onClick={() => del.mutate()} className="rounded-full px-2 py-1 text-sm text-[var(--dim)]">🗑️</button>
        )}
      </div>
      <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text)]">{post.body}</p>
      <div className="mt-3 flex items-center gap-4 border-t border-[var(--border)] pt-2 text-sm font-semibold">
        <button type="button" aria-label={post.likedByMe ? "Unlike post" : "Like post"} onClick={() => like.mutate()}
          className={`rounded-lg px-3 py-2 ${post.likedByMe ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
          {post.likedByMe ? "❤️" : "🤍"} Like{post.likeCount > 0 ? ` · ${post.likeCount}` : ""}
        </button>
        <button type="button" aria-label="Toggle comments" onClick={() => setShowComments((s) => !s)} className="rounded-lg px-3 py-2 text-[var(--dim)]">
          💬 Comment{post.commentCount > 0 ? ` · ${post.commentCount}` : ""}
        </button>
      </div>
      {showComments && (
        <div className="mt-2 space-y-3">
          {comments.isPending && <p className="text-sm text-[var(--dim)]">Loading comments…</p>}
          {comments.data?.comments.map((c) => (
            <div key={c.id} className="flex gap-2">
              <Avatar name={c.author.name} size={32} />
              <div className="rounded-xl bg-[var(--surface2)] px-3 py-2">
                <p className="text-sm font-bold text-[var(--text)]">{c.author.name} <span className="font-normal text-[var(--dim)]">· {timeAgo(c.createdAt)}</span></p>
                <p className="text-sm text-[var(--text)]">{c.body}</p>
              </div>
            </div>
          ))}
          {comments.data?.comments.length === 0 && <p className="text-sm text-[var(--dim)]">No comments yet — say something encouraging! 🌱</p>}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) addComment.mutate(); }}>
            <Avatar name={me.name} size={32} />
            <input aria-label="Write a comment" {...FIELDS.addComment.body} className={`${inputCls} rounded-full`} value={draft}
              onChange={(e) => setDraft(e.target.value)} placeholder="Add a comment…" />
            <button type="submit" disabled={!draft.trim() || addComment.isPending} className={btnPrimary}>Send</button>
          </form>
        </div>
      )}
    </article>
  );
}

function PostComposer({ token, me, onClose, fail, setNotice }: {
  token: string; me: Me; onClose: () => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<"post" | "achievement" | "project">("post");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const create = useMutation({
    mutationFn: () => api.createPost({ token, kind, body: body.trim() }),
    onSuccess: () => { setNotice("Posted to your feed 🎉"); void queryClient.invalidateQueries(); onClose(); },
    onError: fail,
  });
  const placeholders = {
    post: "What are you learning or working on?",
    achievement: "🏆 e.g. Got my first internship offer! / Cleared my certification…",
    project: "🛠️ e.g. Built a expense-tracker app with React + SQL. Link in comments…",
  };
  return (
    <Modal title="Create a post" onClose={onClose}>
      <div className="flex items-center gap-3">
        <Avatar name={me.name} />
        <div>
          <p className="font-display font-bold text-[var(--text)]">{me.name}</p>
          <p className="text-sm text-[var(--dim)]">{me.headline || statusLabel(me)}</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="Post type">
        {([["post", "📝 Post"], ["achievement", "🏆 Achievement"], ["project", "🛠️ Project"]] as const).map(([k, label]) => (
          <button key={k} type="button" aria-label={label} aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`rounded-full py-2 text-sm font-bold ${kind === k ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--text)]"}`}>{label}</button>
        ))}
      </div>
      <textarea aria-label="Post text" {...FIELDS.createPost.body} className={`${inputCls} mt-3 min-h-32`} value={body}
        onChange={(e) => { setBody(e.target.value); setError(""); }} placeholder={placeholders[kind]} />
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-red-600">{error}</p>}
      <button type="button" disabled={create.isPending} className={`${btnPrimary} mt-4 w-full py-3`}
        onClick={() => { if (!body.trim()) { setError("Write something first ✍️"); return; } create.mutate(); }}>
        {create.isPending ? "Posting…" : "Post"}
      </button>
    </Modal>
  );
}

/* ---------------- Jobs ---------------- */

function JobsView({ token, me, openProfile, fail, setNotice }: {
  token: string; me: Me; openProfile: (id: number) => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [tab, setTab] = useState<"browse" | "saved" | "tracker">("browse");
  const [showForm, setShowForm] = useState(false);
  const jobs = useQuery({ queryKey: ["jobs", token, query, kind], queryFn: () => api.listJobs({ token, query, kind }) });
  const apps = useQuery({ queryKey: ["apps", token], queryFn: () => api.myApplications({ token }) });
  const list = (jobs.data?.jobs ?? []).filter((j) => tab !== "saved" || j.savedByMe);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h2 className="font-display text-2xl font-extrabold text-[var(--text)]">💼 Fresher jobs &amp; internships</h2>
          <p className="text-sm text-[var(--dim)]">Only entry-level openings — 0–2 years experience. No senior roles.</p>
        </div>
        <button type="button" className={btnPrimary} onClick={() => setShowForm(true)}>＋ Post a job</button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input aria-label="Search jobs by skill, city or company" {...FIELDS.listJobs.query} className={`${inputCls} flex-1`} value={query}
          onChange={(e) => setQuery(e.target.value)} placeholder="🔍 Search skill, city or company…" />
        <div className="grid grid-cols-3 gap-1 rounded-full bg-[var(--surface2)] p-1" role="group" aria-label="Job type filter">
          {[["all", "All"], ["job", "Jobs"], ["internship", "Internships"]].map(([k, label]) => (
            <button key={k} type="button" aria-label={`Show ${label}`} aria-pressed={kind === k} onClick={() => setKind(k ?? "all")}
              className={`rounded-full px-3 py-1.5 text-sm font-bold ${kind === k ? "bg-[var(--surface)] text-[var(--accent)] shadow" : "text-[var(--dim)]"}`}>{label}</button>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-[var(--surface)] p-1 shadow-sm" role="tablist" aria-label="Jobs tabs">
        {([["browse", "🔎 Browse"], ["saved", "🔖 Saved"], ["tracker", `📋 Tracker${apps.data ? ` (${apps.data.applications.length})` : ""}`]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} aria-label={label} onClick={() => setTab(k)}
            className={`rounded-full py-2 text-sm font-bold ${tab === k ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>{label}</button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {tab === "tracker" ? (
          <Tracker token={token} fail={fail} setNotice={setNotice} />
        ) : (
          <>
            {jobs.isPending && <p className="py-8 text-center text-[var(--dim)]">Loading openings…</p>}
            {jobs.isError && <Empty emoji="⚠️" title="Couldn't load jobs" hint="Try again in a moment."
              action={<button type="button" className={btnPrimary} onClick={() => void jobs.refetch()}>Retry</button>} />}
            {jobs.data && list.length === 0 && (
              tab === "saved"
                ? <Empty emoji="🔖" title="No saved jobs yet" hint="Tap Save on any opening and it will wait for you here." />
                : <Empty emoji="💼" title={query ? "No openings match your search" : "No openings posted yet"}
                    hint={query ? "Try a different skill or city." : "Know a company hiring freshers? Post the opening — or check back as the community grows."}
                    action={<button type="button" className={btnPrimary} onClick={() => setShowForm(true)}>＋ Post a job / internship</button>} />
            )}
            {list.map((j) => <JobCard key={j.id} job={j} token={token} me={me} openProfile={openProfile} fail={fail} setNotice={setNotice} />)}
          </>
        )}
      </div>

      {showForm && <JobForm token={token} onClose={() => setShowForm(false)} fail={fail} setNotice={setNotice} />}
    </div>
  );
}

function JobCard({ job, token, me, openProfile, fail, setNotice }: {
  job: Job; token: string; me: Me; openProfile: (id: number) => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const invalidate = () => { void queryClient.invalidateQueries(); };
  const save = useMutation({ mutationFn: () => api.toggleSaveJob({ token, jobId: job.id }), onSuccess: invalidate, onError: fail });
  const apply = useMutation({
    mutationFn: () => api.applyJob({ token, jobId: job.id }),
    onSuccess: () => { setNotice(`Applied to ${job.title} at ${job.company} 🎉 Track it in the Tracker tab.`); invalidate(); },
    onError: fail,
  });
  const del = useMutation({
    mutationFn: () => api.deleteJob({ token, jobId: job.id }),
    onSuccess: () => { setNotice("Opening deleted."); invalidate(); }, onError: fail,
  });
  const match = job.skills.filter((s) => me.skills.some((m) => m.toLowerCase() === s.toLowerCase())).length;

  return (
    <article className={`${cardCls} p-4`}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-2xl">
          {job.kind === "internship" ? "🎓" : "💼"}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-bold leading-snug text-[var(--text)]">{job.title}</h3>
          <p className="font-semibold text-[var(--dim)]">{job.company}</p>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            📍 {job.city || "Location flexible"} · {job.workMode}{job.salary ? ` · 💰 ${job.salary}` : ""} · {timeAgo(job.createdAt)}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${job.kind === "internship" ? "bg-purple-100 text-purple-700" : "bg-[var(--green-bg)] text-[var(--green)]"}`}>
          {job.kind === "internship" ? "Internship" : "Fresher job"}
        </span>
      </div>
      {job.skills.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {job.skills.map((s) => (
            <span key={s} className={`rounded-full px-2.5 py-1 text-xs font-bold ${me.skills.some((m) => m.toLowerCase() === s.toLowerCase()) ? "bg-[var(--green-bg)] text-[var(--green)]" : "bg-[var(--surface2)] text-[var(--text)]"}`}>{s}</span>
          ))}
          {match > 0 && <span className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-bold text-[var(--on-accent)]">🎯 {match} skill match</span>}
        </div>
      )}
      {job.description && (
        <>
          <p className={`mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)] ${expanded ? "" : "line-clamp-3"}`}>{job.description}</p>
          {job.description.length > 180 && (
            <button type="button" aria-label={expanded ? "Show less" : "Read full description"} onClick={() => setExpanded((x) => !x)} className="text-sm font-bold text-[var(--accent)]">
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
        </>
      )}
      <p className="mt-2 text-xs text-[var(--dim)]">
        Posted by <button type="button" className="font-bold text-[var(--accent)]" onClick={() => openProfile(job.poster.id)}>{job.poster.name}</button>
        {job.applicantCount > 0 ? ` · ${job.applicantCount} applied` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {job.appliedByMe ? (
          <span className="rounded-full bg-[var(--green-bg)] px-5 py-2.5 font-bold text-[var(--green)]">✅ Applied</span>
        ) : (
          <button type="button" aria-label={`Apply to ${job.title}`} disabled={apply.isPending} onClick={() => apply.mutate()} className={btnPrimary}>
            {apply.isPending ? "Applying…" : "⚡ 1-tap Apply"}
          </button>
        )}
        <button type="button" aria-label={job.savedByMe ? "Unsave job" : "Save job"} onClick={() => save.mutate()} className={btnSoft}>
          {job.savedByMe ? "🔖 Saved" : "🔖 Save"}
        </button>
        {job.applyUrl && (
          <a href={job.applyUrl.startsWith("http") ? job.applyUrl : `https://${job.applyUrl}`} target="_blank" rel="noreferrer"
            aria-label="Open company application page" className={`${btnGhost} inline-flex items-center`}>Company page ↗</a>
        )}
        {job.poster.id === me.id && (
          <button type="button" aria-label="Delete this opening" onClick={() => del.mutate()} className="rounded-full px-3 py-2 text-sm font-semibold text-red-600">🗑️ Delete</button>
        )}
      </div>
    </article>
  );
}

function Tracker({ token, fail, setNotice }: { token: string; fail: (e: unknown) => void; setNotice: (s: string) => void }) {
  const queryClient = useQueryClient();
  const apps = useQuery({ queryKey: ["apps", token], queryFn: () => api.myApplications({ token }) });
  const update = useMutation({
    mutationFn: (args: { applicationId: number; status: "applied" | "interviewing" | "offer" | "rejected" | "withdrawn" }) =>
      api.updateApplication({ token, ...args }),
    onSuccess: () => { setNotice("Tracker updated 📋"); void queryClient.invalidateQueries(); },
    onError: fail,
  });
  if (apps.isPending) return <p className="py-8 text-center text-[var(--dim)]">Loading your applications…</p>;
  if (!apps.data || apps.data.applications.length === 0) {
    return <Empty emoji="📋" title="No applications yet" hint="When you 1-tap apply to a job or internship, it lands here so you can track interviews and offers." />;
  }
  const badge: Record<string, string> = {
    applied: "📨 Applied", interviewing: "🎤 Interviewing", offer: "🎉 Offer!", rejected: "💪 Not this time",
  };
  return (
    <div className="space-y-3">
      {apps.data.applications.map((a) => (
        <div key={a.id} className={`${cardCls} p-4`}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-display font-bold text-[var(--text)]">{a.kind === "internship" ? "🎓" : "💼"} {a.title}</p>
              <p className="text-sm text-[var(--dim)]">{a.company}{a.city ? ` · 📍 ${a.city}` : ""} · applied {timeAgo(a.createdAt)}</p>
            </div>
            <span className="rounded-full bg-[var(--surface2)] px-3 py-1 text-sm font-bold text-[var(--text)]">{badge[a.status] ?? a.status}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="text-sm font-semibold text-[var(--dim)]" htmlFor={`status-${a.id}`}>Status</label>
            <select id={`status-${a.id}`} aria-label={`Status for ${a.title}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm font-semibold text-[var(--text)]"
              value={a.status}
              onChange={(e) => update.mutate({ applicationId: a.id, status: e.target.value as "applied" | "interviewing" | "offer" | "rejected" })}>
              <option value="applied">📨 Applied</option>
              <option value="interviewing">🎤 Interviewing</option>
              <option value="offer">🎉 Offer received</option>
              <option value="rejected">💪 Rejected — keep going</option>
            </select>
            <button type="button" aria-label={`Withdraw application for ${a.title}`}
              onClick={() => update.mutate({ applicationId: a.id, status: "withdrawn" })}
              className="text-sm font-semibold text-red-600">Withdraw</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function JobForm({ token, onClose, fail, setNotice }: {
  token: string; onClose: () => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [f, setF] = useState({ title: "", company: "", kind: "job", city: "", workMode: "On-site", salary: "", skills: "", description: "", applyUrl: "" });
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const create = useMutation({
    mutationFn: () => api.createJob({
      token, title: f.title.trim(), company: f.company.trim(),
      kind: f.kind === "internship" ? "internship" : "job", city: f.city.trim(), workMode: f.workMode,
      salary: f.salary.trim(), skills: f.skills.trim(), description: f.description.trim(), applyUrl: f.applyUrl.trim(),
    }),
    onSuccess: () => { setNotice("Opening posted for freshers 💼"); void queryClient.invalidateQueries(); onClose(); },
    onError: fail,
  });
  return (
    <Modal title="Post a fresher opening" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (!f.title.trim() || !f.company.trim()) { setError("Job title and company are required."); return; }
        create.mutate();
      }}>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Opening type">
          {([["job", "💼 Fresher job"], ["internship", "🎓 Internship"]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-label={label} aria-pressed={f.kind === k} onClick={() => setF((x) => ({ ...x, kind: k }))}
              className={`rounded-full py-2 font-bold ${f.kind === k ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--text)]"}`}>{label}</button>
          ))}
        </div>
        <Field label="Job title *"><input aria-label="Job title" {...FIELDS.createJob.title} className={inputCls} value={f.title} onChange={set("title")} placeholder="Junior Software Developer" /></Field>
        <Field label="Company *"><input aria-label="Company" {...FIELDS.createJob.company} className={inputCls} value={f.company} onChange={set("company")} placeholder="Company name" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City"><input aria-label="Job city" {...FIELDS.createJob.city} className={inputCls} value={f.city} onChange={set("city")} placeholder="Chennai / Remote" /></Field>
          <Field label="Work mode">
            <select aria-label="Work mode" className={inputCls} value={f.workMode} onChange={set("workMode")}>
              <option>On-site</option><option>Remote</option><option>Hybrid</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Salary / stipend"><input aria-label="Salary or stipend" {...FIELDS.createJob.salary} className={inputCls} value={f.salary} onChange={set("salary")} placeholder="₹3–4 LPA / ₹15k/mo" /></Field>
          <Field label="Skills needed"><input aria-label="Skills needed" {...FIELDS.createJob.skills} className={inputCls} value={f.skills} onChange={set("skills")} placeholder="Python, SQL" /></Field>
        </div>
        <Field label="Description">
          <textarea aria-label="Job description" {...FIELDS.createJob.description} className={`${inputCls} min-h-28`} value={f.description} onChange={set("description")}
            placeholder="Who can apply (final-year / 0–2 yrs), what they'll do, perks…" />
        </Field>
        <Field label="Company apply link (optional)"><input aria-label="Company apply link" {...FIELDS.createJob.applyUrl} className={inputCls} value={f.applyUrl} onChange={set("applyUrl")} placeholder="https://…" /></Field>
        {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
        <button type="submit" disabled={create.isPending} className={`${btnPrimary} w-full py-3`}>
          {create.isPending ? "Posting…" : "Post opening"}
        </button>
      </form>
    </Modal>
  );
}

/* ---------------- Network ---------------- */

function PersonRow({ user, connection, token, openProfile, fail, setNotice, compact = false, onMessage }: {
  user: Me; connection: string; token: string; openProfile: (id: number) => void;
  fail: (e: unknown) => void; setNotice: (s: string) => void; compact?: boolean; onMessage?: (id: number) => void;
}) {
  const queryClient = useQueryClient();
  const act = useMutation({
    mutationFn: (action: "send" | "accept" | "decline" | "remove") => api.connectAction({ token, userId: user.id, action }),
    onSuccess: (_r, action) => {
      setNotice(action === "send" ? `Connection request sent to ${user.name} 🤝` : action === "accept" ? `You and ${user.name} are connected 🎉` : "Updated.");
      void queryClient.invalidateQueries();
    },
    onError: fail,
  });
  return (
    <div className={`flex items-center gap-3 ${compact ? "py-2.5" : `${cardCls} p-4`}`}>
      <button type="button" aria-label={`View ${user.name}'s profile`} onClick={() => openProfile(user.id)}><Avatar name={user.name} size={compact ? 40 : 52} /></button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => openProfile(user.id)} className="font-display block truncate text-left font-bold text-[var(--text)]">
          {user.name} {user.openToWork && <span className="text-xs text-[var(--green)]">🟢</span>}
        </button>
        <p className="truncate text-sm text-[var(--dim)]">{user.headline || statusLabel(user)}</p>
        {!compact && <p className="truncate text-xs text-[var(--dim)]">{[user.college, user.city].filter(Boolean).join(" · ")}</p>}
        {!compact && user.skills.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {user.skills.slice(0, 4).map((s) => <span key={s} className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--text)]">{s}</span>)}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        {connection === "none" && (
          <button type="button" aria-label={`Connect with ${user.name}`} disabled={act.isPending} onClick={() => act.mutate("send")} className={btnGhost}>＋ Connect</button>
        )}
        {connection === "pending_sent" && <span className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold text-[var(--dim)]">⏳ Pending</span>}
        {connection === "pending_received" && (
          <button type="button" aria-label={`Accept ${user.name}`} disabled={act.isPending} onClick={() => act.mutate("accept")} className={btnPrimary}>Accept</button>
        )}
        {connection === "connected" && (
          <>
            <span className="rounded-full bg-[var(--green-bg)] px-4 py-1.5 text-center text-sm font-bold text-[var(--green)]">✅ Connected</span>
            {onMessage && <button type="button" aria-label={`Message ${user.name}`} onClick={() => onMessage(user.id)} className={btnSoft}>💬 Message</button>}
          </>
        )}
      </div>
    </div>
  );
}

function NetworkView({ token, openProfile, fail, setNotice, onMessage }: {
  token: string; openProfile: (id: number) => void; fail: (e: unknown) => void; setNotice: (s: string) => void; onMessage: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const people = useQuery({ queryKey: ["people", token, query], queryFn: () => api.listPeople({ token, query }) });
  const queryClient = useQueryClient();
  const act = useMutation({
    mutationFn: (args: { userId: number; action: "accept" | "decline" }) => api.connectAction({ token, ...args }),
    onSuccess: () => { void queryClient.invalidateQueries(); },
    onError: fail,
  });

  return (
    <div className="mx-auto max-w-3xl">
      <h2 className="font-display text-2xl font-extrabold text-[var(--text)]">🤝 Your network</h2>
      <p className="text-sm text-[var(--dim)]">Connect with freshers from your college, city and skills.</p>
      <input aria-label="Search freshers by skill, college or city" {...FIELDS.listPeople.query} className={`${inputCls} mt-4`} value={query}
        onChange={(e) => setQuery(e.target.value)} placeholder="🔍 Search by name, skill, college or city…" />

      {people.isPending && <p className="py-8 text-center text-[var(--dim)]">Loading freshers…</p>}
      {people.isError && <div className="mt-4"><Empty emoji="⚠️" title="Couldn't load people" hint="Try again."
        action={<button type="button" className={btnPrimary} onClick={() => void people.refetch()}>Retry</button>} /></div>}

      {people.data && people.data.incoming.length > 0 && (
        <section className="mt-5" aria-label="Connection requests">
          <h3 className="font-display font-bold text-[var(--text)]">📩 Invitations ({people.data.incoming.length})</h3>
          <div className="mt-2 space-y-3">
            {people.data.incoming.map((inv) => (
              <div key={inv.connectionId} className={`${cardCls} flex items-center gap-3 p-4`}>
                <button type="button" aria-label={`View ${inv.user.name}'s profile`} onClick={() => openProfile(inv.user.id)}><Avatar name={inv.user.name} size={52} /></button>
                <div className="min-w-0 flex-1">
                  <p className="font-display truncate font-bold text-[var(--text)]">{inv.user.name}</p>
                  <p className="truncate text-sm text-[var(--dim)]">{inv.user.headline || statusLabel(inv.user)}</p>
                </div>
                <button type="button" aria-label={`Accept ${inv.user.name}`} className={btnPrimary}
                  onClick={() => act.mutate({ userId: inv.user.id, action: "accept" })}>Accept</button>
                <button type="button" aria-label={`Decline ${inv.user.name}`} className={btnSoft}
                  onClick={() => act.mutate({ userId: inv.user.id, action: "decline" })}>Ignore</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {people.data && people.data.connections.length > 0 && !query && (
        <section className="mt-5" aria-label="My connections">
          <h3 className="font-display font-bold text-[var(--text)]">✅ My connections ({people.data.connections.length})</h3>
          <div className="mt-2 space-y-3">
            {people.data.connections.map((u) => (
              <PersonRow key={u.id} user={u} connection="connected" token={token} openProfile={openProfile} fail={fail} setNotice={setNotice} onMessage={onMessage} />
            ))}
          </div>
        </section>
      )}

      <section className="mt-5" aria-label="People you may know">
        <h3 className="font-display font-bold text-[var(--text)]">{query ? "🔍 Search results" : "🌱 People you may know"}</h3>
        <div className="mt-2 space-y-3">
          {people.data?.people.filter((p) => p.connection !== "connected").map((p) => (
            <PersonRow key={p.user.id} user={p.user} connection={p.connection} token={token}
              openProfile={openProfile} fail={fail} setNotice={setNotice} onMessage={onMessage} />
          ))}
          {people.data && people.data.people.filter((p) => p.connection !== "connected").length === 0 && (
            <Empty emoji="🤝" title={query ? "No freshers match that search" : "No other freshers yet"}
              hint={query ? "Try a skill like Python, or a city name." : "You're early! Invite your classmates to join FresherLink with their own login, and they'll appear here to connect."} />
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------------- Profile ---------------- */

function ProfileView({ token, me, userId, openProfile, fail, setNotice, onMessage }: {
  token: string; me: Me; userId: number; openProfile: (id: number) => void;
  fail: (e: unknown) => void; setNotice: (s: string) => void; onMessage: (id: number) => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [showProject, setShowProject] = useState(false);
  const profile = useQuery({ queryKey: ["profile", token, userId], queryFn: () => api.getProfile({ token, userId }) });
  const invalidate = () => { void queryClient.invalidateQueries(); };
  const act = useMutation({
    mutationFn: (action: "send" | "accept" | "decline" | "remove") => api.connectAction({ token, userId, action }),
    onSuccess: () => invalidate(), onError: fail,
  });
  const endorse = useMutation({
    mutationFn: (skill: string) => api.endorseSkill({ token, userId, skill }),
    onSuccess: () => invalidate(), onError: fail,
  });
  const delProject = useMutation({
    mutationFn: (projectId: number) => api.deleteProject({ token, projectId }),
    onSuccess: () => { setNotice("Project removed."); invalidate(); }, onError: fail,
  });

  if (profile.isPending) return <p className="py-10 text-center text-[var(--dim)]">Loading profile…</p>;
  if (profile.isError || !profile.data) {
    return <Empty emoji="⚠️" title="Couldn't load this profile" hint="Try again."
      action={<button type="button" className={btnPrimary} onClick={() => void profile.refetch()}>Retry</button>} />;
  }
  const { user, connection, connectionCount, projects, endorsements, posts } = profile.data;
  const isSelf = user.id === me.id;
  const pct = strength(user);
  const doneCount = CHECKLIST.filter((c) => user.checklist[c.key]).length;

  const toggleChecklist = async (key: string, value: boolean) => {
    try {
      await api.updateProfile({
        token, name: me.name, headline: me.headline, college: me.college, degree: me.degree,
        gradYear: me.gradYear, city: me.city, skills: me.skills.join(", "),
        status: me.status === "graduate" ? "graduate" : "final_year", expYears: me.expYears,
        about: me.about, openToWork: me.openToWork, github: me.github, portfolio: me.portfolio,
        resumeUrl: me.resumeUrl, checklist: { ...me.checklist, [key]: value },
      });
      invalidate();
    } catch (e) { fail(e); }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className={`${cardCls} overflow-hidden`}>
        <img src={heroImg} alt="" className="h-28 w-full object-cover sm:h-36" />
        <div className="p-5">
          <div className="-mt-14 flex items-end justify-between">
            <span className="rounded-full border-4 border-[var(--surface)]"><Avatar name={user.name} size={96} /></span>
            {user.openToWork && <span className="mb-2 rounded-full bg-[var(--green-bg)] px-3 py-1.5 text-sm font-bold text-[var(--green)]">🟢 Open to Work</span>}
          </div>
          <h2 className="font-display mt-2 text-2xl font-extrabold text-[var(--text)]">{user.name}</h2>
          <p className="text-[15px] font-semibold text-[var(--text)]">{user.headline || statusLabel(user)}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {statusLabel(user)}
            {user.college ? ` · 🏫 ${user.college}` : ""}{user.degree ? ` · ${user.degree}` : ""}
            {user.city ? ` · 📍 ${user.city}` : ""} · 🤝 {connectionCount} connection{connectionCount === 1 ? "" : "s"}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {isSelf ? (
              <>
                <button type="button" className={btnPrimary} onClick={() => setEditing(true)}>✏️ Edit profile</button>
                <button type="button" className={btnSoft} onClick={() => setShowProject(true)}>＋ Add project</button>
              </>
            ) : (
              <>
                {connection === "none" && <button type="button" aria-label={`Connect with ${user.name}`} className={btnPrimary} onClick={() => act.mutate("send")}>＋ Connect</button>}
                {connection === "pending_sent" && <span className="rounded-full bg-[var(--surface2)] px-5 py-2.5 font-bold text-[var(--dim)]">⏳ Request pending</span>}
                {connection === "pending_received" && <button type="button" aria-label="Accept connection" className={btnPrimary} onClick={() => act.mutate("accept")}>Accept connection</button>}
                {connection === "connected" && (
                  <>
                    <button type="button" aria-label={`Message ${user.name}`} className={btnPrimary} onClick={() => onMessage(user.id)}>💬 Message</button>
                    <button type="button" aria-label="Remove connection" className={btnSoft} onClick={() => act.mutate("remove")}>Remove connection</button>
                  </>
                )}
              </>
            )}
            {user.resumeUrl && <a className={`${btnGhost} inline-flex items-center`} target="_blank" rel="noreferrer" aria-label="View resume"
              href={user.resumeUrl.startsWith("http") ? user.resumeUrl : `https://${user.resumeUrl}`}>📄 Resume</a>}
            {user.github && <a className={`${btnSoft} inline-flex items-center`} target="_blank" rel="noreferrer" aria-label="View GitHub"
              href={user.github.startsWith("http") ? user.github : `https://${user.github}`}>🐙 GitHub</a>}
            {user.portfolio && <a className={`${btnSoft} inline-flex items-center`} target="_blank" rel="noreferrer" aria-label="View portfolio"
              href={user.portfolio.startsWith("http") ? user.portfolio : `https://${user.portfolio}`}>🎨 Portfolio</a>}
          </div>

          {isSelf && (
            <div className="mt-5 rounded-2xl bg-[var(--surface2)] p-4">
              <div className="flex justify-between text-sm font-bold text-[var(--text)]"><span>📈 Profile strength</span><span>{pct}%</span></div>
              <div className="mt-1.5 h-2.5 rounded-full bg-[var(--surface)]"><div className="h-2.5 rounded-full bg-[var(--green)]" style={{ width: `${pct}%` }} /></div>
              <p className="mt-1.5 text-xs text-[var(--dim)]">
                {pct >= 90 ? "All-star profile 🌟 Recruiters love this." : "Add headline, college, skills, about and links to reach 100%."}
              </p>
            </div>
          )}
        </div>
      </section>

      {user.about && (
        <section className={`${cardCls} p-5`} aria-label="About">
          <h3 className="font-display text-lg font-bold text-[var(--text)]">About</h3>
          <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text)]">{user.about}</p>
        </section>
      )}

      <section className={`${cardCls} p-5`} aria-label="Skills" {...FIELDS.signup.skills}>
        <h3 className="font-display text-lg font-bold text-[var(--text)]">🎯 Skills{!isSelf && user.skills.length > 0 ? " — tap 👍 to endorse" : ""}</h3>
        {user.skills.length === 0
          ? <p className="mt-1 text-sm text-[var(--dim)]">{isSelf ? "No skills yet — edit your profile to add Python, Excel, communication…" : "No skills added yet."}</p>
          : (
            <div className="mt-3 flex flex-wrap gap-2">
              {endorsements.map((e) => (
                <span key={e.skill} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] py-1.5 pl-3 pr-1.5 text-sm font-bold text-[var(--text)]">
                  {e.skill}{e.count > 0 ? ` · ${e.count}` : ""}
                  {!isSelf && (
                    <button type="button" aria-label={`Endorse ${e.skill}`} onClick={() => endorse.mutate(e.skill)}
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${e.endorsedByMe ? "bg-[var(--green)] text-white" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
                      👍{e.endorsedByMe ? " Endorsed" : ""}
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
      </section>

      {isSelf && (
        <section className={`${cardCls} p-5`} aria-label="First Job Ready checklist">
          <h3 className="font-display text-lg font-bold text-[var(--text)]">🏆 First Job Ready checklist <span className="text-sm text-[var(--dim)]">({doneCount}/{CHECKLIST.length})</span></h3>
          <div className="mt-2 h-2.5 rounded-full bg-[var(--surface2)]">
            <div className="h-2.5 rounded-full bg-[var(--green)]" style={{ width: `${(doneCount / CHECKLIST.length) * 100}%` }} />
          </div>
          <ul className="mt-3 space-y-2">
            {CHECKLIST.map((c) => (
              <li key={c.key}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-[var(--surface2)] px-3 py-2.5 font-semibold text-[var(--text)]">
                  <input type="checkbox" aria-label={c.label} className="h-5 w-5 accent-[#16a34a]"
                    checked={!!user.checklist[c.key]} onChange={(e) => void toggleChecklist(c.key, e.target.checked)} />
                  <span className={user.checklist[c.key] ? "line-through opacity-60" : ""}>{c.emoji} {c.label}</span>
                </label>
              </li>
            ))}
          </ul>
          {doneCount === CHECKLIST.length && <p className="mt-3 font-bold text-[var(--green)]">🎉 You&apos;re First Job Ready! Go apply with confidence.</p>}
        </section>
      )}

      <section className={`${cardCls} p-5`} aria-label="Projects">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-[var(--text)]">🛠️ Projects</h3>
          {isSelf && <button type="button" className="text-sm font-bold text-[var(--accent)]" onClick={() => setShowProject(true)}>＋ Add</button>}
        </div>
        {projects.length === 0
          ? <p className="mt-1 text-sm text-[var(--dim)]">{isSelf ? "Showcase your college / personal projects here — they matter more than marks for freshers." : "No projects showcased yet."}</p>
          : (
            <div className="mt-3 space-y-3">
              {projects.map((p) => (
                <div key={p.id} className="rounded-2xl bg-[var(--surface2)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-display font-bold text-[var(--text)]">{p.title}</p>
                    {isSelf && <button type="button" aria-label={`Delete project ${p.title}`} onClick={() => delProject.mutate(p.id)} className="text-sm">🗑️</button>}
                  </div>
                  {p.description && <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]">{p.description}</p>}
                  {p.link && <a className="mt-1 inline-block text-sm font-bold text-[var(--accent)]" target="_blank" rel="noreferrer"
                    href={p.link.startsWith("http") ? p.link : `https://${p.link}`}>View project ↗</a>}
                </div>
              ))}
            </div>
          )}
      </section>

      <section className={`${cardCls} p-5`} aria-label="Activity">
        <h3 className="font-display text-lg font-bold text-[var(--text)]">📝 Activity</h3>
        {posts.length === 0
          ? <p className="mt-1 text-sm text-[var(--dim)]">No posts yet.</p>
          : posts.map((p) => (
            <div key={p.id} className="border-b border-[var(--border)] py-3 last:border-0">
              <p className="text-xs font-bold text-[var(--dim)]">
                {p.kind === "achievement" ? "🏆 Achievement" : p.kind === "project" ? "🛠️ Project" : "📝 Post"} · {timeAgo(p.createdAt)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-[15px] text-[var(--text)]">{p.body}</p>
            </div>
          ))}
        {!isSelf && (
          <button type="button" className="mt-2 text-sm font-bold text-[var(--accent)]" onClick={() => openProfile(me.id)}>← Back to my profile</button>
        )}
      </section>

      {editing && <EditProfile token={token} me={me} onClose={() => setEditing(false)} fail={fail} setNotice={setNotice} />}
      {showProject && <ProjectForm token={token} onClose={() => setShowProject(false)} fail={fail} setNotice={setNotice} />}
    </div>
  );
}

function EditProfile({ token, me, onClose, fail, setNotice }: {
  token: string; me: Me; onClose: () => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [f, setF] = useState({
    name: me.name, headline: me.headline, college: me.college, degree: me.degree,
    gradYear: String(me.gradYear), city: me.city, skills: me.skills.join(", "),
    status: me.status, expYears: String(me.expYears), about: me.about,
    github: me.github, portfolio: me.portfolio, resumeUrl: me.resumeUrl,
  });
  const [openToWork, setOpenToWork] = useState(me.openToWork);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => api.updateProfile({
      token, name: f.name.trim(), headline: f.headline.trim(), college: f.college.trim(), degree: f.degree.trim(),
      gradYear: Number(f.gradYear) || me.gradYear, city: f.city.trim(), skills: f.skills.trim(),
      status: f.status === "graduate" ? "graduate" : "final_year",
      expYears: f.status === "graduate" ? Number(f.expYears) || 0 : 0,
      about: f.about.trim(), openToWork, github: f.github.trim(), portfolio: f.portfolio.trim(),
      resumeUrl: f.resumeUrl.trim(), checklist: me.checklist,
    }),
    onSuccess: () => { setNotice("Profile updated ✨"); void queryClient.invalidateQueries(); onClose(); },
    onError: fail,
  });
  return (
    <Modal title="Edit profile" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (f.name.trim()) save.mutate(); }}>
        <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-[var(--green-bg)] px-4 py-3 font-bold text-[var(--text)]">
          🟢 Open to Work badge
          <input type="checkbox" aria-label="Open to Work" className="h-6 w-6 accent-[#16a34a]" checked={openToWork} onChange={(e) => setOpenToWork(e.target.checked)} />
        </label>
        <Field label="Full name *"><input aria-label="Full name" {...FIELDS.signup.name} className={inputCls} value={f.name} onChange={set("name")} /></Field>
        <Field label="Headline"><input aria-label="Headline" {...FIELDS.signup.headline} className={inputCls} value={f.headline} onChange={set("headline")} placeholder="Aspiring Frontend Developer | React, JavaScript" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="I am a…">
            <select aria-label="I am a" className={inputCls} value={f.status} onChange={set("status")}>
              <option value="final_year">🎓 Final-year student</option>
              <option value="graduate">🌱 Graduate (0–2 yrs)</option>
            </select>
          </Field>
          <Field label="Graduation year"><input aria-label="Graduation year" {...FIELDS.signup.gradYear} className={inputCls} type="number" value={f.gradYear} onChange={set("gradYear")} /></Field>
        </div>
        {f.status === "graduate" && (
          <Field label="Experience">
            <select aria-label="Years of experience" className={inputCls} value={f.expYears} onChange={set("expYears")}>
              <option value="0">0 years</option><option value="1">1 year</option><option value="2">2 years</option>
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="College"><input aria-label="College" {...FIELDS.signup.college} className={inputCls} value={f.college} onChange={set("college")} /></Field>
          <Field label="Degree"><input aria-label="Degree" {...FIELDS.signup.degree} className={inputCls} value={f.degree} onChange={set("degree")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City"><input aria-label="City" {...FIELDS.signup.city} className={inputCls} value={f.city} onChange={set("city")} /></Field>
          <Field label="Skills (comma separated)"><input aria-label="Skills" {...FIELDS.signup.skills} className={inputCls} value={f.skills} onChange={set("skills")} placeholder="Python, React, SQL" /></Field>
        </div>
        <Field label="About you">
          <textarea aria-label="About you" {...FIELDS.updateProfile.about} className={`${inputCls} min-h-24`} value={f.about} onChange={set("about")}
            placeholder="What you're studying, what roles you want, what you've built…" />
        </Field>
        <Field label="Resume link"><input aria-label="Resume link" {...FIELDS.updateProfile.resumeUrl} className={inputCls} value={f.resumeUrl} onChange={set("resumeUrl")} placeholder="https://drive.google.com/…" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="GitHub"><input aria-label="GitHub link" {...FIELDS.updateProfile.github} className={inputCls} value={f.github} onChange={set("github")} placeholder="github.com/you" /></Field>
          <Field label="Portfolio"><input aria-label="Portfolio link" {...FIELDS.updateProfile.portfolio} className={inputCls} value={f.portfolio} onChange={set("portfolio")} placeholder="your-site.com" /></Field>
        </div>
        <button type="submit" disabled={save.isPending || !f.name.trim()} className={`${btnPrimary} w-full py-3`}>
          {save.isPending ? "Saving…" : "Save profile"}
        </button>
      </form>
    </Modal>
  );
}

function ProjectForm({ token, onClose, fail, setNotice }: {
  token: string; onClose: () => void; fail: (e: unknown) => void; setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addProject({ token, title: title.trim(), description: description.trim(), link: link.trim() }),
    onSuccess: () => { setNotice("Project added to your profile 🛠️"); void queryClient.invalidateQueries(); onClose(); },
    onError: fail,
  });
  return (
    <Modal title="Add a project" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) { setError("Give your project a title."); return; }
        add.mutate();
      }}>
        <Field label="Project title *"><input aria-label="Project title" {...FIELDS.addProject.title} className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Expense Tracker App" /></Field>
        <Field label="What did you build?">
          <textarea aria-label="Project description" {...FIELDS.addProject.description} className={`${inputCls} min-h-24`} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="Built with React + SQL. Tracks daily expenses with charts. Learned…" />
        </Field>
        <Field label="Link (GitHub / live demo)"><input aria-label="Project link" {...FIELDS.addProject.link} className={inputCls} value={link} onChange={(e) => setLink(e.target.value)} placeholder="github.com/you/project" /></Field>
        {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
        <button type="submit" disabled={add.isPending} className={`${btnPrimary} w-full py-3`}>{add.isPending ? "Adding…" : "Add project"}</button>
      </form>
    </Modal>
  );
}

/* ---------------- Messages ---------------- */

function MessagesView({ token, chatId, setChatId, openProfile, fail, go }: {
  token: string; chatId: number | null; setChatId: (id: number | null) => void;
  openProfile: (id: number) => void; fail: (e: unknown) => void; go: (v: View) => void;
}) {
  const convs = useQuery({ queryKey: ["convs", token], queryFn: () => api.listConversations({ token }) });
  const people = useQuery({ queryKey: ["people", token, ""], queryFn: () => api.listPeople({ token, query: "" }) });
  const connections = people.data?.connections ?? [];

  if (chatId !== null) {
    return <ChatThread key={chatId} token={token} userId={chatId} back={() => setChatId(null)} openProfile={openProfile} fail={fail} />;
  }
  return (
    <div className="mx-auto max-w-3xl">
      <h2 className="font-display text-2xl font-extrabold text-[var(--text)]">💬 Messages</h2>
      <p className="text-sm text-[var(--dim)]">Chat with your connections — ask about referrals, interviews and prep.</p>
      <div className="mt-4 space-y-3">
        {convs.isPending && <p className="py-8 text-center text-[var(--dim)]">Loading conversations…</p>}
        {convs.data?.conversations.map((c) => (
          <button key={c.user.id} type="button" aria-label={`Open chat with ${c.user.name}`} onClick={() => setChatId(c.user.id)}
            className={`${cardCls} flex w-full items-center gap-3 p-4 text-left`}>
            <Avatar name={c.user.name} size={52} />
            <span className="min-w-0 flex-1">
              <span className="font-display block truncate font-bold text-[var(--text)]">{c.user.name}</span>
              <span className="block truncate text-sm text-[var(--dim)]">{c.lastBody}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-xs text-[var(--dim)]">{timeAgo(c.lastAt)}</span>
              {c.unread > 0 && <span className="mt-1 inline-block rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{c.unread}</span>}
            </span>
          </button>
        ))}
        {convs.data?.conversations.length === 0 && (
          connections.length > 0 ? (
            <>
              <p className="font-display font-bold text-[var(--text)]">Start a chat with a connection:</p>
              {connections.map((u) => (
                <button key={u.id} type="button" aria-label={`Message ${u.name}`} onClick={() => setChatId(u.id)}
                  className={`${cardCls} flex w-full items-center gap-3 p-4 text-left`}>
                  <Avatar name={u.name} size={52} />
                  <span className="min-w-0 flex-1">
                    <span className="font-display block truncate font-bold text-[var(--text)]">{u.name}</span>
                    <span className="block truncate text-sm text-[var(--dim)]">{u.headline || statusLabel(u)}</span>
                  </span>
                  <span aria-hidden="true">💬</span>
                </button>
              ))}
            </>
          ) : (
            <Empty emoji="💬" title="No messages yet"
              hint="Connect with other freshers first — then you can message them here."
              action={<button type="button" className={btnPrimary} onClick={() => go("network")}>🤝 Find freshers to connect</button>} />
          )
        )}
      </div>
    </div>
  );
}

function ChatThread({ token, userId, back, openProfile, fail }: {
  token: string; userId: number; back: () => void; openProfile: (id: number) => void; fail: (e: unknown) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const thread = useQuery({
    queryKey: ["thread", token, userId], queryFn: () => api.listMessages({ token, userId }),
    refetchInterval: 15000,
  });
  const send = useMutation({
    mutationFn: () => api.sendMessage({ token, userId, body: draft.trim() }),
    onSuccess: () => { setDraft(""); void queryClient.invalidateQueries(); },
    onError: fail,
  });
  const count = thread.data?.messages.length ?? 0;
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [count]);

  return (
    <div className="mx-auto max-w-3xl">
      <div className={`${cardCls} flex items-center gap-3 p-3`}>
        <button type="button" aria-label="Back to messages" onClick={back} className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--text)]">←</button>
        {thread.data && (
          <>
            <button type="button" aria-label={`View ${thread.data.user.name}'s profile`} onClick={() => openProfile(userId)}>
              <Avatar name={thread.data.user.name} size={44} />
            </button>
            <div className="min-w-0">
              <p className="font-display truncate font-bold text-[var(--text)]">{thread.data.user.name}</p>
              <p className="truncate text-sm text-[var(--dim)]">{thread.data.user.headline || statusLabel(thread.data.user)}</p>
            </div>
          </>
        )}
      </div>
      <div className="mt-3 space-y-2 pb-2">
        {thread.isPending && <p className="py-8 text-center text-[var(--dim)]">Loading messages…</p>}
        {thread.isError && <Empty emoji="⚠️" title="Couldn't load this chat" hint="Go back and try again." />}
        {thread.data?.messages.length === 0 && (
          <Empty emoji="👋" title="Say hello!" hint="Introduce yourself — your college, skills, and what you're looking for." />
        )}
        {thread.data?.messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${m.mine ? "rounded-br-md bg-[var(--accent)] text-[var(--on-accent)]" : "rounded-bl-md bg-[var(--surface)] text-[var(--text)] shadow-sm"}`}>
              <p className="whitespace-pre-wrap text-[15px]">{m.body}</p>
              <p className={`mt-0.5 text-right text-[11px] ${m.mine ? "opacity-80" : "text-[var(--dim)]"}`}>{timeAgo(m.createdAt)}</p>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <form className="sticky bottom-20 flex gap-2 md:bottom-4" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) send.mutate(); }}>
        <input aria-label="Write a message" {...FIELDS.sendMessage.body} className={`${inputCls} rounded-full shadow`} value={draft}
          onChange={(e) => setDraft(e.target.value)} placeholder="Write a message…" />
        <button type="submit" aria-label="Send message" disabled={!draft.trim() || send.isPending} className={`${btnPrimary} shrink-0`}>
          {send.isPending ? "…" : "Send ➤"}
        </button>
      </form>
    </div>
  );
}

/* ---------------- Notifications ---------------- */

function NotificationsView({ token, fail }: { token: string; fail: (e: unknown) => void }) {
  const queryClient = useQueryClient();
  const notifs = useQuery({ queryKey: ["notifs", token], queryFn: () => api.listNotifications({ token }) });
  const markRead = useMutation({
    mutationFn: () => api.markNotificationsRead({ token }),
    onSuccess: () => { void queryClient.invalidateQueries(); },
    onError: fail,
  });
  const hasUnread = (notifs.data?.notifications ?? []).some((n) => !n.read);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-[var(--text)]">🔔 Notifications</h2>
          <p className="text-sm text-[var(--dim)]">Likes, comments, connections, applications and messages.</p>
        </div>
        {hasUnread && (
          <button type="button" className={btnSoft} disabled={markRead.isPending} onClick={() => markRead.mutate()}>Mark all read</button>
        )}
      </div>
      <div className="mt-4 space-y-2">
        {notifs.isPending && <p className="py-8 text-center text-[var(--dim)]">Loading notifications…</p>}
        {notifs.isError && <Empty emoji="⚠️" title="Couldn't load notifications" hint="Try again."
          action={<button type="button" className={btnPrimary} onClick={() => void notifs.refetch()}>Retry</button>} />}
        {notifs.data?.notifications.length === 0 && (
          <Empty emoji="🔔" title="All quiet here" hint="When freshers like your posts, connect with you or message you, it shows up here." />
        )}
        {notifs.data?.notifications.map((n) => (
          <div key={n.id} className={`${cardCls} flex items-center gap-3 p-4 ${n.read ? "opacity-70" : ""}`}>
            <span aria-hidden="true" className="text-xl">
              {n.kind === "like" ? "❤️" : n.kind === "comment" || n.kind === "message" ? "💬" : n.kind === "connection" ? "🤝" : n.kind === "application" ? "📄" : n.kind === "endorsement" ? "🏅" : "🎉"}
            </span>
            <p className="flex-1 text-[15px] font-semibold text-[var(--text)]">{n.text}</p>
            <span className="shrink-0 text-xs text-[var(--dim)]">{timeAgo(n.createdAt)}</span>
            {!n.read && <span aria-label="Unread" className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)]" />}
          </div>
        ))}
      </div>
    </div>
  );
}
