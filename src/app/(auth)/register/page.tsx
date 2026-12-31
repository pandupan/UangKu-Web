import { pageMetadata } from "@/lib/site";
import { SwitchLink } from "../auth-form";
import { AuthPage } from "../auth-page";
import { RegisterForm } from "./register-form";

export const metadata = pageMetadata({
  title: "Daftar UangKU gratis",
  description:
    "Buat akun UangKU gratis dengan email atau Google. Dompet Tunai dan 11 kategori sudah siap, jadi kamu bisa langsung mencatat.",
  path: "/register",
});

export default function RegisterPage() {
  return (
    <AuthPage backHref="/" title="Kenalan dulu, yuk">
      <RegisterForm />
      <SwitchLink href="/login" testId="register-login-link">
        Sudah punya akun? Masuk
      </SwitchLink>
    </AuthPage>
  );
}
