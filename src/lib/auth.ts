import { env, waitUntil } from "cloudflare:workers";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { getCookieCache, getSessionCookie } from "better-auth/cookies";
import { seedNewUser } from "./defaults";
import type { BuiltEmailMessage } from "./email";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
  sendEmail,
} from "./email";
import { createPrismaClient } from "./prisma";
import { isGooglePhoto } from "./profile";

/** Skema alamat aplikasi Android, tujuan kembali setelah login Google. */
const ANDROID_APP_ORIGIN = "uangku://";
const MAX_NAME_LENGTH = 100;

/** Email dikirim setelah jawaban dikembalikan supaya pengguna tidak menunggu. */
function sendLater(to: string, message: BuiltEmailMessage): void {
  waitUntil(
    sendEmail(env, { to, ...message }).then((result) => {
      if (!(result.ok || result.skipped)) {
        console.warn("Email akun gagal dikirim:", result.code);
      }
    })
  );
}

/** Better Auth dibuat per permintaan karena klien D1 tidak boleh dipakai lintas permintaan (ADR 0003). */
export function createAuth(origin: string) {
  const db = env.DB;
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const sendWelcome = (user: { email: string; name: string }) =>
    sendLater(
      user.email,
      buildWelcomeEmail({ name: user.name, appUrl: `${origin}/dashboard` })
    );

  return betterAuth({
    appName: "UangKU",
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [ANDROID_APP_ORIGIN],
    plugins: [expo()],
    // Profil hanya diubah lewat /api/profile, yang memeriksa nama dan fotonya.
    disabledPaths: ["/update-user"],
    database: prismaAdapter(createPrismaClient(db), {
      provider: "sqlite",
      transaction: false,
    }),
    session: {
      cookieCache: { enabled: true, maxAge: 300, strategy: "compact" },
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 60,
      customRules: {
        // Hitungan Better Auth baru kembali ke nol setelah semenit tanpa permintaan.
        // Dengan batas di sini, pengguna yang berbagi alamat IP bisa dianggap keluar.
        "/get-session": false,
        "/sign-in/email": { window: 10, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
      },
    },
    ...(clientId && clientSecret
      ? { socialProviders: { google: { clientId, clientSecret } } }
      : {}),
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
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => {
        sendLater(
          user.email,
          buildPasswordResetEmail({ name: user.name, url })
        );
        return Promise.resolve();
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) => {
        sendLater(user.email, buildVerificationEmail({ name: user.name, url }));
        return Promise.resolve();
      },
      afterEmailVerification: (user) => {
        sendWelcome(user);
        return Promise.resolve();
      },
    },
    advanced: {
      backgroundTasks: { handler: waitUntil },
      // Satu-satunya header alamat IP yang tidak bisa dipalsukan klien di Cloudflare.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    databaseHooks: {
      user: {
        create: {
          before: ({ image, name, ...user }) =>
            Promise.resolve({
              data: {
                ...user,
                name: name.slice(0, MAX_NAME_LENGTH),
                image: image && isGooglePhoto(image) ? image : null,
              },
            }),
          after: async (user) => {
            await seedNewUser(db, user.id);
            if (user.emailVerified) {
              sendWelcome(user);
            }
          },
        },
      },
    },
  });
}

/** Sesi login dari sebuah permintaan, atau null bila belum masuk. */
export async function getSessionFromRequest(
  request: Request
): Promise<{ user: { email: string; id: string; name: string } } | null> {
  const { origin, protocol } = new URL(request.url);
  // Cookie sesi bertanda tangan dan berlaku 5 menit, jadi database tidak perlu dibaca.
  const cached =
    getSessionCookie(request) &&
    (await getCookieCache(request, {
      secret: env.BETTER_AUTH_SECRET,
      isSecure: protocol === "https:",
    }));
  if (cached) {
    return cached;
  }
  return createAuth(origin).api.getSession({ headers: request.headers });
}
