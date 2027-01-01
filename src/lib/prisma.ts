import { PrismaD1 } from "@prisma/adapter-d1";
import { PrismaClient } from "@/generated/prisma/client";

export type AppPrismaClient = PrismaClient;

/**
 * Klien Prisma baru per permintaan. Di Cloudflare Workers klien tidak boleh
 * dipakai lintas permintaan, dan D1 tidak mendukung transaksi interaktif (ADR 0002).
 */
export function createPrismaClient(db: D1Database): PrismaClient {
  return new PrismaClient({ adapter: new PrismaD1(db) });
}
