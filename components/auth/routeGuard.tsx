"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import type { RouteGuardProps } from "@/utils/types/types";
import { auth } from "@/utils/firebase";
import {
  confirmEmailVerified,
  getRoleHome,
  loadSignedInAccount,
} from "@/utils/userProfile";

export default function RouteGuard({
  children,
  allowedRoles,
}: RouteGuardProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [pendingApproval, setPendingApproval] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    let authCheck = 0;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        const currentCheck = ++authCheck;
        const isLatestCheck = () => isCurrent && currentCheck === authCheck;

        setIsAuthorized(false);
        setPendingApproval(false);
        setError(null);

        if (!firebaseUser) {
          router.replace("/auth/login");
          return;
        }

        if (!(await confirmEmailVerified(firebaseUser))) {
          router.replace("/auth/login");
          return;
        }

        try {
          const { role, profile } = await loadSignedInAccount(firebaseUser);

          if (allowedRoles && !allowedRoles.includes(role)) {
            if (isLatestCheck()) router.replace(getRoleHome(role));
            return;
          }

          if (profile.authorized === false) {
            if (isLatestCheck()) setPendingApproval(true);
            return;
          }

          if (isLatestCheck()) setIsAuthorized(true);
        } catch (caughtError: unknown) {
          if (isLatestCheck()) {
            console.error("Could not verify access to this page.", caughtError);
            setError("We couldn't verify your account access.");
          }
        }
      },
      (authError) => {
        if (isCurrent) {
          console.error("Could not verify the signed-in user.", authError);
          setError("We couldn't verify your account access.");
        }
      },
    );

    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [allowedRoles, router]);

  if (error) {
    return (
      <main className="loadingState" role="alert">
        <p>{error}</p>
        <Link href="/">Return to home</Link>
      </main>
    );
  }

  if (pendingApproval) {
    return (
      <main className="loadingState" aria-labelledby="approval-title">
        <h1 id="approval-title">Account approval pending</h1>
        <p>
          Your email is verified, but a Cedar Shop administrator must authorize
          your account before you can use this workspace.
        </p>
        <Link href="/">Return to the storefront</Link>
      </main>
    );
  }

  if (!isAuthorized) {
    return (
      <main className="loadingState" aria-label="Verifying account access">
        <div className="loadingSpinner" />
      </main>
    );
  }

  return children;
}
