import "server-only";
import { env } from "@/lib/core/env";

const url = (id: string, path: string) => `https://graph.facebook.com/${env.GRAPH_API_VERSION}/${id}${path}`;

/** Checks the credentials and returns the number's display name, without sending anything. */
export async function checkAccount(phoneNumberId: string, token: string): Promise<{ display: string }> {
  const res = await fetch(url(phoneNumberId, "?fields=display_phone_number,verified_name"), { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  const j = (await res.json().catch(() => ({}))) as { display_phone_number?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(j.error?.message?.slice(0, 200) ?? `WhatsApp refused the credentials (${res.status}).`);
  return { display: j.display_phone_number ?? "" };
}

/** Business-started conversations are allowed only with a template Meta has approved, so only templates are sent. */
export async function sendTemplate(o: { phoneNumberId: string; token: string; to: string; template: string; lang: string; params: string[] }): Promise<{ id: string }> {
  const res = await fetch(url(o.phoneNumberId, "/messages"), {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${o.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: o.to, type: "template",
      template: { name: o.template, language: { code: o.lang }, ...(o.params.length ? { components: [{ type: "body", parameters: o.params.map((text) => ({ type: "text", text })) }] } : {}) },
    }),
  });
  const j = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
  if (!res.ok || !j.messages?.[0]) throw new Error(j.error?.message?.slice(0, 240) ?? `WhatsApp send failed (${res.status}).`);
  return { id: j.messages[0].id };
}
