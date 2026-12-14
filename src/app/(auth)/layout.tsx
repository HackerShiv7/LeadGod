import { ParticleField } from "@/components/marketing/particle-field";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="marketing-body min-h-screen">
      <ParticleField />
      {children}
    </div>
  );
}
