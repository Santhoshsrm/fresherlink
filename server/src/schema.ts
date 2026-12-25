import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const ts = (name: string) =>
  integer(name, { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date());

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  passHash: text("pass_hash").notNull(),
  salt: text("salt").notNull(),
  headline: text("headline").notNull().default(""),
  college: text("college").notNull().default(""),
  degree: text("degree").notNull().default(""),
  gradYear: integer("grad_year").notNull().default(2026),
  city: text("city").notNull().default(""),
  skills: text("skills").notNull().default(""),
  about: text("about").notNull().default(""),
  status: text("status", { enum: ["final_year", "graduate"] }).notNull().default("final_year"),
  expYears: integer("exp_years").notNull().default(0),
  openToWork: integer("open_to_work").notNull().default(1),
  github: text("github").notNull().default(""),
  portfolio: text("portfolio").notNull().default(""),
  resumeUrl: text("resume_url").notNull().default(""),
  checklist: text("checklist").notNull().default("{}"),
  createdAt: ts("created_at"),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  token: text("token").notNull().unique(),
  createdAt: ts("created_at"),
});

export const posts = sqliteTable("posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  kind: text("kind", { enum: ["post", "achievement", "project"] }).notNull().default("post"),
  body: text("body").notNull(),
  createdAt: ts("created_at"),
});

export const comments = sqliteTable("comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  postId: integer("post_id").notNull(),
  userId: integer("user_id").notNull(),
  body: text("body").notNull(),
  createdAt: ts("created_at"),
});

export const likes = sqliteTable("likes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  postId: integer("post_id").notNull(),
  userId: integer("user_id").notNull(),
});

export const connections = sqliteTable("connections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  requesterId: integer("requester_id").notNull(),
  addresseeId: integer("addressee_id").notNull(),
  status: text("status", { enum: ["pending", "accepted"] }).notNull().default("pending"),
  createdAt: ts("created_at"),
});

export const jobs = sqliteTable("jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  posterId: integer("poster_id").notNull(),
  title: text("title").notNull(),
  company: text("company").notNull(),
  kind: text("kind", { enum: ["job", "internship"] }).notNull().default("job"),
  city: text("city").notNull().default(""),
  workMode: text("work_mode").notNull().default("On-site"),
  salary: text("salary").notNull().default(""),
  skills: text("skills").notNull().default(""),
  description: text("description").notNull().default(""),
  applyUrl: text("apply_url").notNull().default(""),
  createdAt: ts("created_at"),
});

export const applications = sqliteTable("applications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: integer("job_id").notNull(),
  userId: integer("user_id").notNull(),
  status: text("status", { enum: ["applied", "interviewing", "offer", "rejected"] }).notNull().default("applied"),
  createdAt: ts("created_at"),
});

export const savedJobs = sqliteTable("saved_jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: integer("job_id").notNull(),
  userId: integer("user_id").notNull(),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  senderId: integer("sender_id").notNull(),
  receiverId: integer("receiver_id").notNull(),
  body: text("body").notNull(),
  read: integer("read").notNull().default(0),
  createdAt: ts("created_at"),
});

export const notifications = sqliteTable("notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  text: text("text").notNull(),
  kind: text("kind").notNull().default("info"),
  read: integer("read").notNull().default(0),
  createdAt: ts("created_at"),
});

export const endorsements = sqliteTable("endorsements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  endorserId: integer("endorser_id").notNull(),
  skill: text("skill").notNull(),
});

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  link: text("link").notNull().default(""),
  createdAt: ts("created_at"),
});
