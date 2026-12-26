import { env } from "cloudflare:workers";
import { PrismaD1 } from "@prisma/adapter-d1";
import { PrismaClient } from "@/generated/prisma/client";

export type AppPrismaClient = PrismaClient;

/**
 * Instantiates a fresh per-request PrismaClient bound to Cloudflare D1.
 *
 * Per ADR 0002, Cloudflare Workers must never reuse a PrismaClient across
 * requests and must avoid interactive transactions on D1.
 */
export function createPrismaClient(db: D1Database): PrismaClient {
  const adapter = new PrismaD1(db);
  return new PrismaClient({ adapter });
}

/**
 * Returns the current Cloudflare Workers environment bindings.
 */
export function getCloudflareEnv(): Cloudflare.Env {
  return env;
}

/**
 * Convenience helper to create a per-request PrismaClient using the active
 * Cloudflare Workers `DB` binding.
 */
export function getPrisma(): PrismaClient {
  return createPrismaClient(env.DB);
}
