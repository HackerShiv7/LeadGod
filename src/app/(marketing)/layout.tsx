import { Nav } from "@/components/marketing/nav";
import { Footer } from "@/components/marketing/footer";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  const name = process.env.PRODUCT_NAME ?? "LeadGod";
  return (
    <div className="marketing-body min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">Skip to content</a>
      <Nav name={name} />
      <main id="main" className="overflow-x-clip">{children}</main>
      <Footer name={name} />
    </div>
  );
}
