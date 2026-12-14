import { Nav } from "@/components/marketing/nav";
import { Footer } from "@/components/marketing/footer";
import { ParticleField } from "@/components/marketing/particle-field";
import { ClickFx } from "@/components/marketing/click-fx";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  const name = process.env.PRODUCT_NAME ?? "LeadGod";
  return (
    <div className="marketing-body min-h-screen">
      {/* Apply the saved bright/dark choice before paint (same key as the app). Default is dark. */}
      <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem("lp-theme")==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}` }} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">Skip to content</a>
      <ParticleField />
      <ClickFx />
      <Nav name={name} />
      <main id="main" className="overflow-x-clip">{children}</main>
      <Footer name={name} />
    </div>
  );
}
