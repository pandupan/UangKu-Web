import type { Metadata } from "next";
import { AuthPage } from "../auth-page";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Kata sandi baru",
  robots: { index: false, follow: false },
  // Alamat halaman ini berisi token, jangan sampai terbawa ke mana pun.
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return (
    <AuthPage backHref="/login" title="Buat kata sandi baru">
      <ResetForm />
    </AuthPage>
  );
}
