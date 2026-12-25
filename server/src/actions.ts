import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, or } from "drizzle-orm";
import * as schema from "./schema";

type User = typeof schema.users.$inferSelect;

async function hashPw(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function rand(n = 24): string {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const publicUser = z.object({
  id: z.number(), name: z.string(), username: z.string(), headline: z.string(),
  college: z.string(), degree: z.string(), gradYear: z.number(), city: z.string(),
  skills: z.array(z.string()), about: z.string(), status: z.string(), expYears: z.number(),
  openToWork: z.boolean(), github: z.string(), portfolio: z.string(), resumeUrl: z.string(),
  checklist: z.record(z.string(), z.boolean()),
});
function pub(u: User): z.infer<typeof publicUser> {
  let checklist: Record<string, boolean> = {};
  try { checklist = JSON.parse(u.checklist) as Record<string, boolean>; } catch { checklist = {}; }
  return {
    id: u.id, name: u.name, username: u.username, headline: u.headline, college: u.college,
    degree: u.degree, gradYear: u.gradYear, city: u.city,
    skills: u.skills.split(",").map((s) => s.trim()).filter(Boolean),
    about: u.about, status: u.status, expYears: u.expYears, openToWork: u.openToWork === 1,
    github: u.github, portfolio: u.portfolio, resumeUrl: u.resumeUrl, checklist,
  };
}

async function me(ctx: Ctx, token: string): Promise<User> {
  const db = ctx.db<typeof schema>();
  const [s] = await db.select().from(schema.sessions).where(eq(schema.sessions.token, token));
  if (!s) throw new Error("Please log in again.");
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, s.userId));
  if (!u) throw new Error("Please log in again.");
  return u;
}
async function notify(ctx: Ctx, userId: number, text: string, kind = "info") {
  await ctx.db<typeof schema>().insert(schema.notifications).values({ userId, text, kind });
}
async function newSession(ctx: Ctx, userId: number): Promise<string> {
  const token = rand(32);
  await ctx.db<typeof schema>().insert(schema.sessions).values({ userId, token });
  return token;
}

const tokenArg = { token: z.string().min(1) };
const ok = z.object({ ok: z.boolean() });

const profileFields = {
  name: z.string().trim().min(1).max(80),
  headline: z.string().trim().max(160).default(""),
  college: z.string().trim().max(160).default(""),
  degree: z.string().trim().max(120).default(""),
  gradYear: z.number().int().min(2018).max(2035),
  city: z.string().trim().max(80).default(""),
  skills: z.string().trim().max(400).default(""),
  status: z.enum(["final_year", "graduate"]),
  expYears: z.number().int().min(0).max(2),
};

export const Actions = {
  bootstrap: defineAction({
    description: "Returns the logged-in fresher (if any) and total member count.",
    request: z.object({ token: z.string().default("") }),
    response: z.object({ me: publicUser.nullable(), memberCount: z.number(), unreadNotifications: z.number(), unreadMessages: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const all = await db.select({ id: schema.users.id }).from(schema.users);
      if (!args.token) return { me: null, memberCount: all.length, unreadNotifications: 0, unreadMessages: 0 };
      try {
        const u = await me(ctx, args.token);
        const notifs = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, u.id), eq(schema.notifications.read, 0)));
        const msgs = await db.select().from(schema.messages).where(and(eq(schema.messages.receiverId, u.id), eq(schema.messages.read, 0)));
        return { me: pub(u), memberCount: all.length, unreadNotifications: notifs.length, unreadMessages: msgs.length };
      } catch {
        return { me: null, memberCount: all.length, unreadNotifications: 0, unreadMessages: 0 };
      }
    },
  }),

  signup: defineAction({
    description: "Creates a fresher account (final-year student or graduate with 0-2 years experience) and logs in.",
    request: z.object({
      ...profileFields,
      username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.]+$/, "Use letters, numbers, dot or underscore"),
      password: z.string().min(6).max(100),
    }),
    response: z.object({ token: z.string(), me: publicUser }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const username = args.username.toLowerCase();
      const [exists] = await db.select().from(schema.users).where(eq(schema.users.username, username));
      if (exists) throw new Error("That username is taken. Try another.");
      const salt = rand(16);
      const [u] = await db.insert(schema.users).values({
        name: args.name, username, salt, passHash: await hashPw(args.password, salt),
        headline: args.headline, college: args.college, degree: args.degree, gradYear: args.gradYear,
        city: args.city, skills: args.skills, status: args.status, expYears: args.expYears,
      }).returning();
      if (!u) throw new Error("Could not create account.");
      await notify(ctx, u.id, "🎉 Welcome to FresherLink! Complete your profile to get noticed.", "welcome");
      ctx.invalidateQueries();
      return { token: await newSession(ctx, u.id), me: pub(u) };
    },
  }),

  login: defineAction({
    description: "Logs in with username and password.",
    request: z.object({ username: z.string().trim().min(1).max(40), password: z.string().min(1).max(100) }),
    response: z.object({ token: z.string(), me: publicUser }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [u] = await db.select().from(schema.users).where(eq(schema.users.username, args.username.toLowerCase()));
      if (!u || (await hashPw(args.password, u.salt)) !== u.passHash) throw new Error("Wrong username or password.");
      return { token: await newSession(ctx, u.id), me: pub(u) };
    },
  }),

  logout: defineAction({
    description: "Logs out the current session.",
    request: z.object(tokenArg), response: ok,
    async handler(ctx, args) {
      await ctx.db<typeof schema>().delete(schema.sessions).where(eq(schema.sessions.token, args.token));
      return { ok: true };
    },
  }),

  updateProfile: defineAction({
    description: "Updates the logged-in fresher's profile, links, Open to Work badge and checklist.",
    request: z.object({
      ...tokenArg, ...profileFields,
      about: z.string().trim().max(1500).default(""),
      openToWork: z.boolean(),
      github: z.string().trim().max(300).default(""),
      portfolio: z.string().trim().max(300).default(""),
      resumeUrl: z.string().trim().max(300).default(""),
      checklist: z.record(z.string(), z.boolean()).default({}),
    }),
    response: z.object({ me: publicUser }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [updated] = await db.update(schema.users).set({
        name: args.name, headline: args.headline, college: args.college, degree: args.degree,
        gradYear: args.gradYear, city: args.city, skills: args.skills, status: args.status,
        expYears: args.expYears, about: args.about, openToWork: args.openToWork ? 1 : 0,
        github: args.github, portfolio: args.portfolio, resumeUrl: args.resumeUrl,
        checklist: JSON.stringify(args.checklist),
      }).where(eq(schema.users.id, u.id)).returning();
      ctx.invalidateQueries();
      return { me: pub(updated ?? u) };
    },
  }),

  listFeed: defineAction({
    description: "Lists feed posts with author, like and comment counts.",
    request: z.object({ ...tokenArg }),
    response: z.object({
      posts: z.array(z.object({
        id: z.number(), kind: z.string(), body: z.string(), createdAt: z.string(),
        author: publicUser, likeCount: z.number(), likedByMe: z.boolean(), commentCount: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [rows, users, likes, comments] = await Promise.all([
        db.select().from(schema.posts).orderBy(desc(schema.posts.id)).limit(100),
        db.select().from(schema.users),
        db.select().from(schema.likes),
        db.select().from(schema.comments),
      ]);
      const byId = new Map(users.map((x) => [x.id, x]));
      return {
        posts: rows.flatMap((p) => {
          const author = byId.get(p.userId);
          if (!author) return [];
          return [{
            id: p.id, kind: p.kind, body: p.body, createdAt: p.createdAt.toISOString(), author: pub(author),
            likeCount: likes.filter((l) => l.postId === p.id).length,
            likedByMe: likes.some((l) => l.postId === p.id && l.userId === u.id),
            commentCount: comments.filter((c) => c.postId === p.id).length,
          }];
        }),
      };
    },
  }),

  createPost: defineAction({
    description: "Publishes a feed post, achievement or project showcase.",
    request: z.object({ ...tokenArg, kind: z.enum(["post", "achievement", "project"]), body: z.string().trim().min(1).max(2000) }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      await ctx.db<typeof schema>().insert(schema.posts).values({ userId: u.id, kind: args.kind, body: args.body });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deletePost: defineAction({
    description: "Deletes your own post.",
    request: z.object({ ...tokenArg, postId: z.number().int() }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [post] = await db.select().from(schema.posts).where(eq(schema.posts.id, args.postId));
      if (!post || post.userId !== u.id) throw new Error("You can only delete your own post.");
      await db.batch([
        db.delete(schema.posts).where(and(eq(schema.posts.id, args.postId), eq(schema.posts.userId, u.id))),
        db.delete(schema.comments).where(eq(schema.comments.postId, args.postId)),
        db.delete(schema.likes).where(eq(schema.likes.postId, args.postId)),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleLike: defineAction({
    description: "Likes or unlikes a post.",
    request: z.object({ ...tokenArg, postId: z.number().int() }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.likes).where(and(eq(schema.likes.postId, args.postId), eq(schema.likes.userId, u.id)));
      if (existing) {
        await db.delete(schema.likes).where(eq(schema.likes.id, existing.id));
      } else {
        await db.insert(schema.likes).values({ postId: args.postId, userId: u.id });
        const [post] = await db.select().from(schema.posts).where(eq(schema.posts.id, args.postId));
        if (post && post.userId !== u.id) await notify(ctx, post.userId, `❤️ ${u.name} liked your post.`, "like");
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listComments: defineAction({
    description: "Lists comments on a post.",
    request: z.object({ ...tokenArg, postId: z.number().int() }),
    response: z.object({ comments: z.array(z.object({ id: z.number(), body: z.string(), createdAt: z.string(), author: publicUser })) }),
    async handler(ctx, args) {
      await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [rows, users] = await Promise.all([
        db.select().from(schema.comments).where(eq(schema.comments.postId, args.postId)).orderBy(asc(schema.comments.id)),
        db.select().from(schema.users),
      ]);
      const byId = new Map(users.map((x) => [x.id, x]));
      return { comments: rows.flatMap((c) => { const a = byId.get(c.userId); return a ? [{ id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), author: pub(a) }] : []; }) };
    },
  }),

  addComment: defineAction({
    description: "Adds a comment to a post.",
    request: z.object({ ...tokenArg, postId: z.number().int(), body: z.string().trim().min(1).max(1000) }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.insert(schema.comments).values({ postId: args.postId, userId: u.id, body: args.body });
      const [post] = await db.select().from(schema.posts).where(eq(schema.posts.id, args.postId));
      if (post && post.userId !== u.id) await notify(ctx, post.userId, `💬 ${u.name} commented on your post.`, "comment");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listJobs: defineAction({
    description: "Lists fresher jobs and internships with saved/applied state for you.",
    request: z.object({ ...tokenArg, query: z.string().trim().max(100).default(""), kind: z.string().max(20).default("all") }),
    response: z.object({
      jobs: z.array(z.object({
        id: z.number(), title: z.string(), company: z.string(), kind: z.string(), city: z.string(),
        workMode: z.string(), salary: z.string(), skills: z.array(z.string()), description: z.string(),
        applyUrl: z.string(), createdAt: z.string(), poster: publicUser,
        savedByMe: z.boolean(), appliedByMe: z.boolean(), applicantCount: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [rows, users, saved, apps] = await Promise.all([
        db.select().from(schema.jobs).orderBy(desc(schema.jobs.id)).limit(200),
        db.select().from(schema.users),
        db.select().from(schema.savedJobs),
        db.select().from(schema.applications),
      ]);
      const byId = new Map(users.map((x) => [x.id, x]));
      const q = args.query.toLowerCase();
      return {
        jobs: rows
          .filter((j) => args.kind === "all" || j.kind === args.kind)
          .filter((j) => !q || [j.title, j.company, j.city, j.skills].join(" ").toLowerCase().includes(q))
          .flatMap((j) => {
            const poster = byId.get(j.posterId);
            if (!poster) return [];
            return [{
              id: j.id, title: j.title, company: j.company, kind: j.kind, city: j.city, workMode: j.workMode,
              salary: j.salary, skills: j.skills.split(",").map((s) => s.trim()).filter(Boolean),
              description: j.description, applyUrl: j.applyUrl, createdAt: j.createdAt.toISOString(), poster: pub(poster),
              savedByMe: saved.some((s) => s.jobId === j.id && s.userId === u.id),
              appliedByMe: apps.some((a) => a.jobId === j.id && a.userId === u.id),
              applicantCount: apps.filter((a) => a.jobId === j.id).length,
            }];
          }),
      };
    },
  }),

  createJob: defineAction({
    description: "Posts a fresher job or internship opening.",
    request: z.object({
      ...tokenArg,
      title: z.string().trim().min(1).max(140), company: z.string().trim().min(1).max(140),
      kind: z.enum(["job", "internship"]), city: z.string().trim().max(80).default(""),
      workMode: z.string().trim().max(40).default("On-site"), salary: z.string().trim().max(80).default(""),
      skills: z.string().trim().max(400).default(""), description: z.string().trim().max(3000).default(""),
      applyUrl: z.string().trim().max(400).default(""),
    }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.insert(schema.jobs).values({
        posterId: u.id, title: args.title, company: args.company, kind: args.kind, city: args.city,
        workMode: args.workMode, salary: args.salary, skills: args.skills, description: args.description, applyUrl: args.applyUrl,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteJob: defineAction({
    description: "Deletes a job you posted.",
    request: z.object({ ...tokenArg, jobId: z.number().int() }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, args.jobId));
      if (!job || job.posterId !== u.id) throw new Error("You can only delete an opening you posted.");
      await db.batch([
        db.delete(schema.jobs).where(and(eq(schema.jobs.id, args.jobId), eq(schema.jobs.posterId, u.id))),
        db.delete(schema.applications).where(eq(schema.applications.jobId, args.jobId)),
        db.delete(schema.savedJobs).where(eq(schema.savedJobs.jobId, args.jobId)),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleSaveJob: defineAction({
    description: "Saves or unsaves a job.",
    request: z.object({ ...tokenArg, jobId: z.number().int() }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.savedJobs).where(and(eq(schema.savedJobs.jobId, args.jobId), eq(schema.savedJobs.userId, u.id)));
      if (existing) await db.delete(schema.savedJobs).where(eq(schema.savedJobs.id, existing.id));
      else await db.insert(schema.savedJobs).values({ jobId: args.jobId, userId: u.id });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  applyJob: defineAction({
    description: "Applies to a job in one tap and adds it to your tracker.",
    request: z.object({ ...tokenArg, jobId: z.number().int() }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.applications).where(and(eq(schema.applications.jobId, args.jobId), eq(schema.applications.userId, u.id)));
      if (existing) throw new Error("You already applied to this opening.");
      await db.insert(schema.applications).values({ jobId: args.jobId, userId: u.id });
      const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, args.jobId));
      if (job && job.posterId !== u.id) await notify(ctx, job.posterId, `📄 ${u.name} applied for ${job.title} at ${job.company}.`, "application");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  myApplications: defineAction({
    description: "Lists your job applications for the tracker.",
    request: z.object({ ...tokenArg }),
    response: z.object({
      applications: z.array(z.object({
        id: z.number(), status: z.string(), createdAt: z.string(),
        jobId: z.number(), title: z.string(), company: z.string(), kind: z.string(), city: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [apps, jobs] = await Promise.all([
        db.select().from(schema.applications).where(eq(schema.applications.userId, u.id)).orderBy(desc(schema.applications.id)),
        db.select().from(schema.jobs),
      ]);
      const byId = new Map(jobs.map((j) => [j.id, j]));
      return {
        applications: apps.flatMap((a) => {
          const j = byId.get(a.jobId);
          return j ? [{ id: a.id, status: a.status, createdAt: a.createdAt.toISOString(), jobId: j.id, title: j.title, company: j.company, kind: j.kind, city: j.city }] : [];
        }),
      };
    },
  }),

  updateApplication: defineAction({
    description: "Updates an application's tracker status, or withdraws it.",
    request: z.object({ ...tokenArg, applicationId: z.number().int(), status: z.enum(["applied", "interviewing", "offer", "rejected", "withdrawn"]) }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      if (args.status === "withdrawn") {
        await db.delete(schema.applications).where(and(eq(schema.applications.id, args.applicationId), eq(schema.applications.userId, u.id)));
      } else {
        await db.update(schema.applications).set({ status: args.status })
          .where(and(eq(schema.applications.id, args.applicationId), eq(schema.applications.userId, u.id)));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listPeople: defineAction({
    description: "Lists freshers to connect with, searchable by name, skill, college or city, with connection state.",
    request: z.object({ ...tokenArg, query: z.string().trim().max(100).default("") }),
    response: z.object({
      people: z.array(z.object({ user: publicUser, connection: z.string() })),
      incoming: z.array(z.object({ connectionId: z.number(), user: publicUser })),
      connections: z.array(publicUser),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [users, conns] = await Promise.all([
        db.select().from(schema.users).orderBy(desc(schema.users.id)),
        db.select().from(schema.connections).where(or(eq(schema.connections.requesterId, u.id), eq(schema.connections.addresseeId, u.id))),
      ]);
      const byId = new Map(users.map((x) => [x.id, x]));
      const stateFor = (otherId: number): string => {
        const c = conns.find((x) => x.requesterId === otherId || x.addresseeId === otherId);
        if (!c) return "none";
        if (c.status === "accepted") return "connected";
        return c.requesterId === u.id ? "pending_sent" : "pending_received";
      };
      const q = args.query.toLowerCase();
      return {
        people: users.filter((x) => x.id !== u.id)
          .filter((x) => !q || [x.name, x.skills, x.college, x.city, x.headline].join(" ").toLowerCase().includes(q))
          .map((x) => ({ user: pub(x), connection: stateFor(x.id) })),
        incoming: conns.filter((c) => c.status === "pending" && c.addresseeId === u.id)
          .flatMap((c) => { const x = byId.get(c.requesterId); return x ? [{ connectionId: c.id, user: pub(x) }] : []; }),
        connections: conns.filter((c) => c.status === "accepted")
          .flatMap((c) => { const x = byId.get(c.requesterId === u.id ? c.addresseeId : c.requesterId); return x ? [pub(x)] : []; }),
      };
    },
  }),

  connectAction: defineAction({
    description: "Sends, accepts, declines or removes a connection.",
    request: z.object({ ...tokenArg, userId: z.number().int(), action: z.enum(["send", "accept", "decline", "remove"]) }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      if (args.userId === u.id) throw new Error("You can't connect with yourself.");
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.connections).where(or(
        and(eq(schema.connections.requesterId, u.id), eq(schema.connections.addresseeId, args.userId)),
        and(eq(schema.connections.requesterId, args.userId), eq(schema.connections.addresseeId, u.id)),
      ));
      if (args.action === "send") {
        if (existing) throw new Error("Connection already exists or is pending.");
        await db.insert(schema.connections).values({ requesterId: u.id, addresseeId: args.userId });
        await notify(ctx, args.userId, `🤝 ${u.name} wants to connect with you.`, "connection");
      } else if (args.action === "accept") {
        if (!existing || existing.addresseeId !== u.id) throw new Error("No pending request from this person.");
        await db.update(schema.connections).set({ status: "accepted" }).where(eq(schema.connections.id, existing.id));
        await notify(ctx, args.userId, `🎉 ${u.name} accepted your connection request.`, "connection");
      } else {
        if (existing) await db.delete(schema.connections).where(eq(schema.connections.id, existing.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getProfile: defineAction({
    description: "Gets a fresher's full profile with projects, endorsements and connection state.",
    request: z.object({ ...tokenArg, userId: z.number().int() }),
    response: z.object({
      user: publicUser, connection: z.string(), connectionCount: z.number(),
      projects: z.array(z.object({ id: z.number(), title: z.string(), description: z.string(), link: z.string() })),
      endorsements: z.array(z.object({ skill: z.string(), count: z.number(), endorsedByMe: z.boolean() })),
      posts: z.array(z.object({ id: z.number(), kind: z.string(), body: z.string(), createdAt: z.string() })),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (!target) throw new Error("Profile not found.");
      const [projects, endors, conns, posts] = await Promise.all([
        db.select().from(schema.projects).where(eq(schema.projects.userId, target.id)).orderBy(desc(schema.projects.id)),
        db.select().from(schema.endorsements).where(eq(schema.endorsements.userId, target.id)),
        db.select().from(schema.connections).where(or(eq(schema.connections.requesterId, target.id), eq(schema.connections.addresseeId, target.id))),
        db.select().from(schema.posts).where(eq(schema.posts.userId, target.id)).orderBy(desc(schema.posts.id)).limit(20),
      ]);
      const mine = conns.find((c) =>
        (c.requesterId === u.id && c.addresseeId === target.id) || (c.requesterId === target.id && c.addresseeId === u.id));
      const connection = target.id === u.id ? "self" : !mine ? "none" : mine.status === "accepted" ? "connected" : mine.requesterId === u.id ? "pending_sent" : "pending_received";
      const skills = target.skills.split(",").map((s) => s.trim()).filter(Boolean);
      return {
        user: pub(target), connection,
        connectionCount: conns.filter((c) => c.status === "accepted").length,
        projects: projects.map((p) => ({ id: p.id, title: p.title, description: p.description, link: p.link })),
        endorsements: skills.map((skill) => ({
          skill,
          count: endors.filter((e) => e.skill.toLowerCase() === skill.toLowerCase()).length,
          endorsedByMe: endors.some((e) => e.skill.toLowerCase() === skill.toLowerCase() && e.endorserId === u.id),
        })),
        posts: posts.map((p) => ({ id: p.id, kind: p.kind, body: p.body, createdAt: p.createdAt.toISOString() })),
      };
    },
  }),

  endorseSkill: defineAction({
    description: "Endorses (or removes your endorsement of) a fresher's skill.",
    request: z.object({ ...tokenArg, userId: z.number().int(), skill: z.string().trim().min(1).max(80) }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      if (args.userId === u.id) throw new Error("You can't endorse your own skill.");
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.endorsements).where(and(
        eq(schema.endorsements.userId, args.userId), eq(schema.endorsements.endorserId, u.id), eq(schema.endorsements.skill, args.skill)));
      if (existing) await db.delete(schema.endorsements).where(eq(schema.endorsements.id, existing.id));
      else {
        await db.insert(schema.endorsements).values({ userId: args.userId, endorserId: u.id, skill: args.skill });
        await notify(ctx, args.userId, `🏅 ${u.name} endorsed your ${args.skill} skill.`, "endorsement");
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addProject: defineAction({
    description: "Adds a project to your profile.",
    request: z.object({ ...tokenArg, title: z.string().trim().min(1).max(140), description: z.string().trim().max(1000).default(""), link: z.string().trim().max(400).default("") }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      await ctx.db<typeof schema>().insert(schema.projects).values({ userId: u.id, title: args.title, description: args.description, link: args.link });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteProject: defineAction({
    description: "Deletes one of your projects.",
    request: z.object({ ...tokenArg, projectId: z.number().int() }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      await ctx.db<typeof schema>().delete(schema.projects).where(and(eq(schema.projects.id, args.projectId), eq(schema.projects.userId, u.id)));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listConversations: defineAction({
    description: "Lists your message conversations with last message and unread count.",
    request: z.object({ ...tokenArg }),
    response: z.object({
      conversations: z.array(z.object({ user: publicUser, lastBody: z.string(), lastAt: z.string(), unread: z.number() })),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [msgs, users] = await Promise.all([
        db.select().from(schema.messages).where(or(eq(schema.messages.senderId, u.id), eq(schema.messages.receiverId, u.id))).orderBy(desc(schema.messages.id)),
        db.select().from(schema.users),
      ]);
      const byId = new Map(users.map((x) => [x.id, x]));
      const seen = new Map<number, { user: z.infer<typeof publicUser>; lastBody: string; lastAt: string; unread: number }>();
      for (const m of msgs) {
        const otherId = m.senderId === u.id ? m.receiverId : m.senderId;
        const other = byId.get(otherId);
        if (!other) continue;
        const entry = seen.get(otherId) ?? { user: pub(other), lastBody: m.body, lastAt: m.createdAt.toISOString(), unread: 0 };
        if (m.receiverId === u.id && m.read === 0) entry.unread += 1;
        seen.set(otherId, entry);
      }
      return { conversations: [...seen.values()] };
    },
  }),

  listMessages: defineAction({
    description: "Lists messages with one person and marks theirs as read.",
    request: z.object({ ...tokenArg, userId: z.number().int() }),
    response: z.object({
      user: publicUser,
      messages: z.array(z.object({ id: z.number(), mine: z.boolean(), body: z.string(), createdAt: z.string() })),
    }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [other] = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (!other) throw new Error("Person not found.");
      const rows = await db.select().from(schema.messages).where(or(
        and(eq(schema.messages.senderId, u.id), eq(schema.messages.receiverId, other.id)),
        and(eq(schema.messages.senderId, other.id), eq(schema.messages.receiverId, u.id)),
      )).orderBy(asc(schema.messages.id)).limit(300);
      await db.update(schema.messages).set({ read: 1 })
        .where(and(eq(schema.messages.senderId, other.id), eq(schema.messages.receiverId, u.id)));
      ctx.invalidateQueries();
      return {
        user: pub(other),
        messages: rows.map((m) => ({ id: m.id, mine: m.senderId === u.id, body: m.body, createdAt: m.createdAt.toISOString() })),
      };
    },
  }),

  sendMessage: defineAction({
    description: "Sends a message to a connection.",
    request: z.object({ ...tokenArg, userId: z.number().int(), body: z.string().trim().min(1).max(2000) }),
    response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [conn] = await db.select().from(schema.connections).where(and(
        eq(schema.connections.status, "accepted"),
        or(
          and(eq(schema.connections.requesterId, u.id), eq(schema.connections.addresseeId, args.userId)),
          and(eq(schema.connections.requesterId, args.userId), eq(schema.connections.addresseeId, u.id)),
        ),
      ));
      if (!conn) throw new Error("Connect with this person first, then you can message them.");
      await db.insert(schema.messages).values({ senderId: u.id, receiverId: args.userId, body: args.body });
      await notify(ctx, args.userId, `💬 ${u.name} sent you a message.`, "message");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listNotifications: defineAction({
    description: "Lists your notifications, newest first.",
    request: z.object({ ...tokenArg }),
    response: z.object({ notifications: z.array(z.object({ id: z.number(), text: z.string(), kind: z.string(), read: z.boolean(), createdAt: z.string() })) }),
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      const rows = await ctx.db<typeof schema>().select().from(schema.notifications)
        .where(eq(schema.notifications.userId, u.id)).orderBy(desc(schema.notifications.id)).limit(100);
      return { notifications: rows.map((n) => ({ id: n.id, text: n.text, kind: n.kind, read: n.read === 1, createdAt: n.createdAt.toISOString() })) };
    },
  }),

  markNotificationsRead: defineAction({
    description: "Marks all your notifications as read.",
    request: z.object({ ...tokenArg }), response: ok,
    async handler(ctx, args) {
      const u = await me(ctx, args.token);
      await ctx.db<typeof schema>().update(schema.notifications).set({ read: 1 }).where(eq(schema.notifications.userId, u.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
