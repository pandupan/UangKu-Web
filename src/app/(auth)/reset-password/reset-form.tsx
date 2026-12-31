"use client";

import { useState } from "react";
import { postAuth } from "../auth-api";
import { AuthForm, NEW_PASSWORD_FIELD } from "../auth-form";
import { useUrlParam } from "../use-url-param";

const FIELDS = [{ ...NEW_PASSWORD_FIELD, label: "Kata sandi baru" }];

export function ResetForm() {
  const token = useUrlParam("token");
  const [saved, setSaved] = useState(false);

  if (saved) {
    return (
      <div className="space-y-5" data-testid="reset-success" role="status">
        <p className="bg-mint text-ink rounded-2xl px-4 py-3 font-semibold">
          Kata sandi barumu sudah tersimpan.
        </p>
        <a className="btn btn-primary w-full" href="/login">
          Masuk
        </a>
      </div>
    );
  }

  if (token === undefined) {
    return <div className="skeleton h-32" />;
  }

  if (!token) {
    return (
      <div className="space-y-5" data-testid="reset-invalid-token" role="alert">
        <p className="bg-bata text-ink rounded-2xl px-4 py-3 font-semibold">
          Tautan ini sudah tidak berlaku.
        </p>
        <NewLink primary />
      </div>
    );
  }

  return (
    <>
      <AuthForm
        fields={FIELDS}
        id="reset"
        onSubmit={async ({ password = "" }) => {
          const { problem } = await postAuth("reset-password", {
            newPassword: password,
            token,
          });
          setSaved(!problem);
          return problem;
        }}
        submitLabel="Simpan"
      />
      <NewLink />
    </>
  );
}

function NewLink({ primary = false }: { primary?: boolean }) {
  return (
    <a
      className={
        primary ? "btn btn-primary w-full" : "text-link w-full justify-center"
      }
      data-testid="reset-new-link"
      href="/forgot-password"
    >
      Minta tautan baru
    </a>
  );
}
