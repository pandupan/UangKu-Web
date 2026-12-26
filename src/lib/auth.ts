import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { DEFAULT_CATEGORIES, DEFAULT_WALLET } from "./defaults";
import type { EmailRuntimeEnv } from "./email";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
  sendEmail,
} from "./email";
import type { AppPrismaClient } from "./prisma";
import { createPrismaClient } from "./prisma";

export interface AuthRuntimeEnv extends EmailRuntimeEnv {
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

/**
 * Idempotently seeds default UangKU data for a newly registered user (PRD 3.1):
 * - 1 default personal wallet: "Tunai" (Rp 0, CASH, private)
 * - 11 default Indonesian categories (7 EXPENSE + 4 INCOME)
 *
 * Uses sequential statements (no interactive transactions) for Cloudflare D1 compatibility.
 */
export async function seedUserDefaults(
  prisma: AppPrismaClient,
  userId: string
): Promise<void> {
  const existingWalletCount = await prisma.wallet.count({
    where: { userId },
  });

  if (existingWalletCount === 0) {
    await prisma.wallet.create({
      data: {
        userId,
        name: DEFAULT_WALLET.name,
        type: DEFAULT_WALLET.type,
        balance: DEFAULT_WALLET.balance,
        color: DEFAULT_WALLET.color,
        icon: DEFAULT_WALLET.icon,
        isSharedWithPartner: DEFAULT_WALLET.isSharedWithPartner,
      },
    });
  }

  const existingCategoryCount = await prisma.category.count({
    where: { userId },
  });

  if (existingCategoryCount === 0) {
    await Promise.all(
      DEFAULT_CATEGORIES.map((category) =>
        prisma.category.upsert({
          where: {
            userId_name_kind: {
              userId,
              name: category.name,
              kind: category.kind,
            },
          },
          update: {},
          create: {
            userId,
            name: category.name,
            kind: category.kind,
            icon: category.icon,
            color: category.color,
            isDefault: true,
          },
        })
      )
    );
  }
}

function buildTrustedOrigins(
  configuredUrl?: string,
  requestOrigin?: string
): string[] {
  const origins = new Set<string>([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8787",
    "http://127.0.0.1:8787",
  ]);

  if (configuredUrl) {
    try {
      origins.add(new URL(configuredUrl).origin);
    } catch {
      // Ignore malformed URL values
    }
  }

  if (requestOrigin) {
    try {
      origins.add(new URL(requestOrigin).origin);
    } catch {
      // Ignore malformed origin values
    }
  }

  return Array.from(origins);
}

/**
 * Instantiates Better Auth per request against Cloudflare D1 (ADR 0003).
 *
 * Supports Email/Password, Google OAuth, account linking, email verification,
 * and password reset while explicitly disabling database transactions for D1.
 */
export function createAuth(
  db: D1Database,
  runtimeEnv: AuthRuntimeEnv = {},
  requestOrigin?: string
) {
  const prisma = createPrismaClient(db);
  const baseURL =
    requestOrigin || runtimeEnv.BETTER_AUTH_URL || "http://localhost:5173";

  const googleClientId = runtimeEnv.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = runtimeEnv.GOOGLE_CLIENT_SECRET?.trim();
  const socialProviders =
    googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : undefined;

  return betterAuth({
    appName: "UangKU",
    baseURL,
    secret: runtimeEnv.BETTER_AUTH_SECRET,
    trustedOrigins: buildTrustedOrigins(
      runtimeEnv.BETTER_AUTH_URL,
      requestOrigin
    ),
    database: prismaAdapter(prisma, {
      provider: "sqlite",
      transaction: false,
    }),
    ...(socialProviders ? { socialProviders } : {}),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
        allowDifferentEmails: false,
      },
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      requireEmailVerification: false,
      sendResetPassword: async ({ user, url }) => {
        const message = buildPasswordResetEmail({
          name: user.name || "Teman UangKU",
          url,
        });
        await sendEmail(runtimeEnv, {
          to: user.email,
          ...message,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        const message = buildVerificationEmail({
          name: user.name || "Teman UangKU",
          url,
        });
        await sendEmail(runtimeEnv, {
          to: user.email,
          ...message,
        });
      },
      afterEmailVerification: async (user) => {
        const message = buildWelcomeEmail({
          name: user.name || "Teman UangKU",
          appUrl: `${baseURL}/dashboard`,
        });
        await sendEmail(runtimeEnv, {
          to: user.email,
          ...message,
        });
      },
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await seedUserDefaults(prisma, user.id);
            if (user.emailVerified) {
              const message = buildWelcomeEmail({
                name: user.name || "Teman UangKU",
                appUrl: `${baseURL}/dashboard`,
              });
              await sendEmail(runtimeEnv, {
                to: user.email,
                ...message,
              });
            }
          },
        },
      },
    },
  });
}

/**
 * Resolves the authenticated Better Auth session from an incoming Request.
 */
export function getSessionFromRequest(request: Request) {
  const requestOrigin = new URL(request.url).origin;
  const auth = createAuth(env.DB, env, requestOrigin);
  return auth.api.getSession({
    headers: request.headers,
  });
}
