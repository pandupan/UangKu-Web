"use client";

import { createAuthClient } from "better-auth/react";

/** Hanya untuk halaman aplikasi. Halaman masuk dan daftar memakai `(auth)/auth-api.ts` yang jauh lebih ringan. */
export const authClient = createAuthClient();

export const { linkSocial, sendVerificationEmail, signOut } = authClient;
