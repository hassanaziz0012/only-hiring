import type { Metadata } from "next";
import { ResetPassword } from "@/components/account/ResetPassword";
import { SiteHeader } from "@/components/SiteHeader";
import { RESET_PASSWORD_PATH, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Choose a new password",
  description: `Set a new password for your ${SITE_NAME} account.`,
  alternates: { canonical: RESET_PASSWORD_PATH },
  robots: { index: false, follow: true },
};

// Where the link in the password reset email lands (worker/auth.ts).
export default function ResetPasswordPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">new password</h1>
        <ResetPassword />
      </main>
    </>
  );
}
