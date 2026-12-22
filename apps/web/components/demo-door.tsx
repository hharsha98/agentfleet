import { auth, signIn } from "@/auth";
import { DirectEntry } from "@/components/direct-entry";
import { insidePath } from "@/lib/inside-path";
import { publicConfigFromEnv } from "@/lib/public-config";

/**
 * Opens the open demo's links with one click (see DirectEntry). Renders nothing
 * for signed-in visitors and on private copies, where the sign-in page decides.
 */
export async function DemoDoor() {
  if (!publicConfigFromEnv().demoLogin) return null;
  const session = await auth();
  if (session?.user) return null;

  async function enter(form: FormData) {
    "use server";
    await signIn("demo", { redirectTo: insidePath(form.get("to")) });
  }
  return <DirectEntry enter={enter} />;
}
