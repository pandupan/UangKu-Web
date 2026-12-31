"use client";

import type { ReactNode } from "react";
import { useActionState, useEffect, useRef, useState } from "react";
import { safeNextPath, withNext } from "@/lib/site";
import type { AuthProblem } from "./auth-api";
import { leaveTo, postAuth } from "./auth-api";
import { readUrlParam, useUrlParam } from "./use-url-param";

const EMAIL_REGEX = /^\S+@\S+\.\S+$/u;

export interface AuthField {
  autoComplete: string;
  label: string;
  name: string;
  placeholder: string;
  /** Pesan bila isinya belum benar, atau `null`. */
  problem: (value: string) => string | null;
  type: "email" | "password" | "text";
}

export const EMAIL_FIELD: AuthField = {
  autoComplete: "email",
  label: "Email",
  name: "email",
  placeholder: "nama@email.com",
  problem: (value) =>
    EMAIL_REGEX.test(value)
      ? null
      : "Isi alamat emailmu, misalnya nama@email.com.",
  type: "email",
};

export const NEW_PASSWORD_FIELD: AuthField = {
  autoComplete: "new-password",
  label: "Kata sandi",
  name: "password",
  placeholder: "Minimal 8 karakter",
  problem: (value) =>
    value.length < 8 ? "Kata sandinya minimal 8 karakter." : null,
  type: "password",
};

type Values = Record<string, string>;

/**
 * Formulir akun. Memakai `action` bawaan React, jadi tombolnya sudah bisa ditekan
 * sebelum JavaScript siap: React mengirim ulang begitu siap.
 */
export function AuthForm({
  children,
  fields,
  id,
  onSubmit,
  submitLabel,
}: {
  /** Isi di antara kolom terakhir dan tombol. */
  children?: ReactNode;
  fields: readonly AuthField[];
  /** Awalan `id` dan `data-testid`. */
  id: string;
  onSubmit: (values: Values) => Promise<AuthProblem | undefined>;
  submitLabel: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(
    async (
      _previous: Partial<AuthProblem> & { values: Values },
      form: FormData
    ) => {
      const values: Values = {};
      for (const { name, type } of fields) {
        const value = String(form.get(name) ?? "");
        values[name] = type === "password" ? value : value.trim();
      }
      for (const field of fields) {
        const message = field.problem(values[field.name] ?? "");
        if (message) {
          return { field: field.name, message, values };
        }
      }
      return { ...(await onSubmit(values)), values };
    },
    { values: {} }
  );

  useEffect(() => {
    if (state.field) {
      const input = formRef.current?.elements.namedItem(state.field);
      (input as HTMLInputElement | null)?.focus();
    }
  }, [state]);

  const errorId = `${id}-error`;
  const submitText = pending ? "Sebentar…" : submitLabel;
  return (
    <form action={action} className="space-y-5" noValidate ref={formRef}>
      {fields.map((field) => {
        const invalid = state.field === field.name;
        return (
          <div key={field.name}>
            <label className="field-label" htmlFor={`${id}-${field.name}`}>
              {field.label}
            </label>
            <FieldInput
              describedBy={invalid ? errorId : undefined}
              field={field}
              id={`${id}-${field.name}`}
              value={state.values[field.name]}
            />
            {invalid ? (
              <p
                className="text-coral mt-1.5 font-semibold"
                data-testid={errorId}
                id={errorId}
                role="alert"
              >
                {state.message}
              </p>
            ) : null}
          </div>
        );
      })}
      {children}
      {state.message && !state.field ? (
        <Problem testId={errorId}>{state.message}</Problem>
      ) : null}
      <button
        className="btn btn-primary w-full"
        data-testid={`${id}-submit`}
        disabled={pending}
        type="submit"
      >
        {submitText}
      </button>
    </form>
  );
}

function FieldInput({
  describedBy,
  field,
  id,
  value,
}: {
  describedBy?: string;
  field: AuthField;
  id: string;
  value?: string;
}) {
  const [shown, setShown] = useState(false);
  const isPassword = field.type === "password";
  const input = (
    <input
      aria-describedby={describedBy}
      aria-invalid={describedBy ? true : undefined}
      autoCapitalize={field.type === "text" ? "words" : "none"}
      autoComplete={field.autoComplete}
      className={`field ${isPassword ? "pr-32" : ""}`}
      data-testid={id}
      defaultValue={value}
      id={id}
      name={field.name}
      placeholder={field.placeholder}
      required
      type={shown ? "text" : field.type}
    />
  );
  if (!isPassword) {
    return input;
  }
  return (
    <div className="relative">
      {input}
      <button
        aria-label={shown ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
        className="text-link absolute inset-y-0 right-4"
        data-testid={`${id}-toggle`}
        onClick={() => setShown(!shown)}
        type="button"
      >
        {shown ? "Sembunyikan" : "Lihat"}
      </button>
    </div>
  );
}

/** Sama dengan `Notice`, tetapi tanpa ikut memuat isi `controls.tsx` di halaman ringan ini. */
function Problem({
  children,
  testId,
}: {
  children: ReactNode;
  testId: string;
}) {
  return (
    <p
      className="bg-bata text-ink rounded-2xl px-4 py-3 text-[15px] font-semibold"
      data-testid={testId}
      id={testId}
      role="alert"
    >
      {children}
    </p>
  );
}

/** Tombol Google beserta pemisah ke formulir email. */
export function GoogleButton({ id, label }: { id: string; label: string }) {
  const failedAtGoogle = useUrlParam("error")
    ? "Masuk dengan Google belum berhasil. Coba lagi, atau pakai email."
    : null;
  const [state, action, pending] = useActionState(
    async (): Promise<AuthProblem | undefined> => {
      const next = readUrlParam("next");
      const { problem, url } = await postAuth("sign-in/social", {
        provider: "google",
        callbackURL: safeNextPath(next),
        errorCallbackURL: withNext("/login", next),
        newUserCallbackURL: withNext("/mulai", next),
      });
      return url ? leaveTo(url) : problem;
    },
    undefined
  );
  const message = state ? state.message : failedAtGoogle;
  const text = pending ? "Membuka Google…" : label;
  return (
    <form action={action} className="space-y-5">
      <button
        className="btn btn-white w-full"
        data-testid={`${id}-google-btn`}
        disabled={pending}
        type="submit"
      >
        <GoogleLogo />
        {text}
      </button>
      {message ? (
        <Problem testId={`${id}-google-error`}>{message}</Problem>
      ) : null}
      <p className="text-muted before:bg-line after:bg-line flex items-center gap-3 text-sm before:h-px before:flex-1 after:h-px after:flex-1">
        atau pakai email
      </p>
    </form>
  );
}

/** Pindah antara Masuk dan Daftar tanpa kehilangan tujuan awal, misalnya tautan undangan. */
export function SwitchLink({
  children,
  href,
  testId,
}: {
  children: ReactNode;
  href: string;
  testId: string;
}) {
  const next = useUrlParam("next");
  return (
    <a
      className="text-link w-full justify-center"
      data-testid={testId}
      href={withNext(href, next)}
    >
      {children}
    </a>
  );
}

function GoogleLogo() {
  return (
    <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}
