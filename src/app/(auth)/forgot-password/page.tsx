import Link from "next/link";
import { AuthForm } from "@/features/auth/components/auth-form";
import { AUTH_ROUTES } from "@/config/routes";

export const metadata = { title: "Reset password | NITR Campus Connect" };

export default function ForgotPasswordPage() {
  return <AuthForm mode="forgot" footer={<p>Remembered it? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={AUTH_ROUTES.LOGIN}>Back to sign in</Link></p>} />;
}
