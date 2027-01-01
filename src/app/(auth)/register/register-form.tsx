"use client";

import { withNext } from "@/lib/site";
import { leaveTo, postAuth } from "../auth-api";
import type { AuthField } from "../auth-form";
import {
  AuthForm,
  EMAIL_FIELD,
  GoogleButton,
  NEW_PASSWORD_FIELD,
} from "../auth-form";
import { readUrlParam } from "../use-url-param";

const MAX_NAME_LENGTH = 100;

const FIELDS: AuthField[] = [
  {
    autoComplete: "given-name",
    label: "Nama panggilan",
    name: "name",
    placeholder: "Dinda",
    problem: (value) => {
      if (!value) {
        return "Isi nama panggilanmu.";
      }
      return value.length > MAX_NAME_LENGTH
        ? `Namanya paling panjang ${MAX_NAME_LENGTH} karakter.`
        : null;
    },
    type: "text",
  },
  EMAIL_FIELD,
  NEW_PASSWORD_FIELD,
];

export function RegisterForm() {
  return (
    <>
      <GoogleButton id="register" label="Daftar dengan Google" />
      <AuthForm
        fields={FIELDS}
        id="register"
        onSubmit={async (values) => {
          const { problem } = await postAuth("sign-up/email", {
            ...values,
            // Dibuka lewat tautan verifikasi di email.
            callbackURL: "/dashboard",
          });
          return problem ?? leaveTo(withNext("/mulai", readUrlParam("next")));
        }}
        submitLabel="Buat akun"
      />
    </>
  );
}
