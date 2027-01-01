import type { Metadata } from "next";
import { AuthPage } from "../auth-page";
import { CashForm } from "./cash-form";

export const metadata: Metadata = {
  title: "Uang tunaimu",
  robots: { index: false, follow: false },
};

/** Satu langkah setelah daftar, boleh dilewati. */
export default function StartPage() {
  return (
    <AuthPage
      lead="Kira-kira saja. Bisa diubah kapan pun."
      title="Uang tunaimu sekarang berapa?"
    >
      <CashForm />
    </AuthPage>
  );
}
