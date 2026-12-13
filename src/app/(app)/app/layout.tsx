import { redirect } from "next/navigation";
import { appContext, setActiveCompany } from "@/lib/app/context";
import { signOut } from "../../(auth)/actions";
import { Shell } from "@/components/app/topbar";
import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";

async function switchCompany(fd: FormData) {
  "use server";
  const ctx = await appContext();
  const id = String(fd.get("companyId") ?? "");
  if (ctx.companies.some((c) => c.id === id)) await setActiveCompany(id);
  redirect("/app");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { session, companies, company } = await appContext();
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem('lp-theme')==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}` }} />
      <Shell name={session.workspace.productName} companies={companies.map((c) => ({ id: c.id, name: c.name }))} activeId={company?.id ?? null}
        userName={session.user.name} isGuest={session.user.isGuest} switchCompany={switchCompany} signOut={signOut}>
        {children}
      </Shell>
    </>
  );
}
