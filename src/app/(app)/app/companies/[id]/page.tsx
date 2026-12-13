import { redirect } from "next/navigation";
export default async function CompanyRedirect() {
  redirect("/app/profile?ok=" + encodeURIComponent("Welcome! Fill in your profile so the AI knows what you sell and who to find."));
}
