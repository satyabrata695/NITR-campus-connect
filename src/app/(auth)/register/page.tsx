import Link from "next/link";
import { AuthForm } from "@/features/auth/components/auth-form";
import { AUTH_ROUTES } from "@/config/routes";
import { redirectIfAuthenticated } from "@/features/auth/lib/server";

export const metadata = { title: "Create account | NITR Campus Connect" };

export default async function RegisterPage() {
  await redirectIfAuthenticated();
  return <AuthForm mode="register" footer={<p>Already have an account? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={AUTH_ROUTES.LOGIN}>Sign in</Link></p>} />;
}
