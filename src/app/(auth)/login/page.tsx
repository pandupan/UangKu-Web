import { pageMetadata } from "@/lib/site";
import { SwitchLink } from "../auth-form";
import { AuthPage } from "../auth-page";
import { LoginForm } from "./login-form";

export const metadata = pageMetadata({
  title: "Masuk ke UangKU",
  description:
    "Masuk ke akun UangKU dengan email atau Google untuk melanjutkan catatan uangmu.",
  path: "/login",
});

export default function LoginPage() {
  return (
    <AuthPage backHref="/" title="Masuk ke UangKU">
      <LoginForm />
      <SwitchLink href="/register" testId="login-register-link">
        Belum punya akun? Daftar gratis
      </SwitchLink>
    </AuthPage>
  );
}
