import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { get, run, now, newId } from "./db";
import { seedDefaultSkills } from "./skills";

export const SESSION_COOKIE = "aca_session";
const TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 30);

export interface User {
  id: string;
  email: string;
  name: string;
  created_at: number;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createUser(email: string, name: string, password: string): Promise<User> {
  if (await get("SELECT id FROM users WHERE email = ?", email)) {
    throw new HttpError(409, "An account with this email already exists");
  }
  const id = newId();
  const hash = await bcrypt.hash(password, 12);
  await run(
    "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    id,
    email,
    name,
    hash,
    now(),
  );
  await seedDefaultSkills(id);
  return (await get<User>("SELECT id, email, name, created_at FROM users WHERE id = ?", id))!;
}

export async function verifyLogin(email: string, password: string): Promise<User> {
  const row = await get<User & { password_hash: string }>("SELECT * FROM users WHERE email = ?", email);
  // Always run bcrypt to keep timing similar whether or not the user exists.
  const ok = await bcrypt.compare(password, row?.password_hash ?? "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
  if (!row || !ok) throw new HttpError(401, "Invalid email or password");
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = now() + TTL_DAYS * 86_400_000;
  await run(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    sha256(token),
    userId,
    now(),
    expires,
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expires),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", sha256(token));
  jar.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = await get<User>(
    `SELECT u.id, u.email, u.name, u.created_at FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?`,
    sha256(token),
    now(),
  );
  return user ?? null;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Not signed in");
  return user;
}
