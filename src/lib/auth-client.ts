"use client";

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export const {
  linkSocial,
  sendVerificationEmail,
  signIn,
  signOut,
  signUp,
  useSession,
} = authClient;
