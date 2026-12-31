"use client";

import { safeNextPath } from "@/lib/site";
import { leaveTo, postAuth } from "../auth-api";
import type { AuthField } from "../auth-form";
import { AuthForm, EMAIL_FIELD, GoogleButton } from "../auth-form";
import { readUrlParam } from "../use-url-param";

const FIELDS: AuthField[] = [
  { ...EMAIL_FIELD, autoComplete: "username" },
  {
    autoComplete: "current-password",
    label: "Kata sandi",
    name: "password",
    placeholder: "Kata sandimu",
    problem: (value) => (value ? null : "Isi kata sandimu."),
    type: "password",
  },
];

export function LoginForm() {
  return (
    <>
      <GoogleButton id="login" label="Masuk dengan Google" />
      <AuthForm
        fields={FIELDS}
        id="login"
        onSubmit={async (values) => {
          const { problem } = await postAuth("sign-in/email", values);
          return problem ?? leaveTo(safeNextPath(readUrlParam("next")));
        }}
        submitLabel="Masuk"
      >
        <a
          className="text-link"
          data-testid="login-forgot-link"
          href="/forgot-password"
        >
          Lupa kata sandi?
        </a>
      </AuthForm>
    </>
  );
}
