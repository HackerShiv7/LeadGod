import type { LucideIcon } from "lucide-react";
import { FileSpreadsheet, Activity, Bot, BarChart3, Building2, Compass, FileText, Fingerprint, Inbox, LayoutDashboard, ListChecks, Mail, MailCheck, Megaphone, MessageCircle, Plug, Wallet, Radar, Send, Settings, UserSearch, Users, Zap } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Workspace", items: [
    { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/app/pipeline", label: "Agent Pipeline", icon: Bot },
    { href: "/app/companies", label: "Companies", icon: Building2 },
    { href: "/app/profile", label: "Company Profiles", icon: Fingerprint },
    { href: "/app/briefs", label: "Lead Briefs", icon: ListChecks },
  ]},
  { group: "Pipeline", items: [
    { href: "/app/discovery", label: "Lead Discovery", icon: Compass },
    { href: "/app/leads", label: "Leads", icon: Users },
    { href: "/app/people", label: "People & Enrichment", icon: UserSearch },
    { href: "/app/signals", label: "Buying Signals", icon: Radar },
    { href: "/app/verification", label: "Email Verification", icon: MailCheck },
  ]},
  { group: "Outreach", items: [
    { href: "/app/campaigns", label: "Campaigns", icon: Megaphone },
    { href: "/app/outbox", label: "Email Outbox", icon: Send },
    { href: "/app/conversations", label: "Conversations", icon: Inbox },
    { href: "/app/whatsapp", label: "WhatsApp", icon: MessageCircle },
    { href: "/app/list", label: "Send to my list", icon: FileSpreadsheet },
  ]},
  { group: "Automation", items: [
    { href: "/app/autopilot", label: "Autopilot", icon: Zap },
    { href: "/app/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/app/reports", label: "Daily Reports", icon: FileText },
  ]},
  { group: "System", items: [
    { href: "/app/billing", label: "Balance", icon: Wallet },
    { href: "/app/integrations", label: "Integrations", icon: Plug },
    { href: "/app/settings", label: "Settings", icon: Settings },
  ]},
];

export const ALL_ITEMS = NAV.flatMap((g) => g.items);
export const ICONS = { Activity, FileText, Mail };
