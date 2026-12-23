import type { ReactNode } from "react";
import { signOut } from "@/auth";

/** Cierra la sesión y vuelve al inicio. Lo usan el header y /perfil. */
export default function SignOutButton({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/" });
      }}
    >
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  );
}
