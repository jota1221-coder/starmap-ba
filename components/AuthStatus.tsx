import Link from "next/link";
import { auth } from "@/auth";
import { getProfile } from "@/lib/points";
import { reviewerName, isProfileComplete } from "@/lib/profile";
import Avatar from "@/components/Avatar";
import SignOutButton from "@/components/SignOutButton";

/**
 * Estado de sesión para el header. Server Component:
 * lee la sesión y muestra "Entrar", o el nombre del perfil + "Salir".
 * Si el perfil está incompleto, invita a completarlo.
 * En el celular no entra todo: queda solo el avatar y se sale desde /perfil.
 */
export default async function AuthStatus() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <Link
        href="/login"
        className="-my-3 py-3 text-sm text-fg-muted transition-colors duration-200 hover:text-accent"
      >
        Entrar
      </Link>
    );
  }

  const profile = await getProfile(session.user.id);

  return (
    <div className="flex items-center gap-3 text-sm">
      {profile && isProfileComplete(profile) ? (
        <Link
          href="/perfil"
          title="Tu perfil"
          className="-my-3 flex items-center gap-2 py-3 text-fg-muted transition-colors duration-200 hover:text-fg max-sm:-mx-2 max-sm:px-2"
        >
          <Avatar name={reviewerName(profile)} size={26} />
          <span className="max-w-[8rem] truncate max-sm:sr-only">
            {reviewerName(profile)}
          </span>
        </Link>
      ) : (
        <Link
          href="/perfil"
          className="-my-3 py-3 text-accent transition-colors duration-200 hover:text-accent-soft"
        >
          <span className="sm:hidden">Perfil</span>
          <span className="max-sm:hidden">Completá tu perfil</span>
        </Link>
      )}
      <div className="max-sm:hidden">
        <SignOutButton className="-my-3 py-3 text-fg-faint transition-colors duration-200 hover:text-night">
          Salir
        </SignOutButton>
      </div>
    </div>
  );
}
