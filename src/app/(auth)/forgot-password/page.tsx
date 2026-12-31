import { pageMetadata } from "@/lib/site";
import { AuthPage } from "../auth-page";
import { ForgotForm } from "./forgot-form";

// Tidak diindeks: halaman ini hanya berguna bagi yang sudah punya akun, dan dibuka dari halaman masuk.
export const metadata = pageMetadata({
  title: "Lupa kata sandi UangKU",
  description: "Minta tautan untuk membuat kata sandi UangKU yang baru.",
  index: false,
  path: "/forgot-password",
});

export default function ForgotPasswordPage() {
  return (
    <AuthPage
      backHref="/login"
      lead="Kami kirim tautannya ke emailmu."
      title="Buat kata sandi baru"
    >
      <ForgotForm />
    </AuthPage>
  );
}
