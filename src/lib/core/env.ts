import { z } from "zod";

/**
 * Server-only configuration. Never import this from a client component.
 * Every key is optional except the ones LeadGod can't run without; missing
 * provider keys switch that provider to clearly labeled demo / disabled mode.
 */
const schema = z.object({
  NODE_ENV: z.string().default("development"),
  APP_URL: z.string().default("http://localhost:3000"),
  PRODUCT_NAME: z.string().default("LeadGod"),
  DATABASE_URL: z.string().default("file:./data/leadpilot.db"),
  DATABASE_AUTH_TOKEN: z.string().optional(),
  ENCRYPTION_KEY: z.string().optional(),
  SESSION_SECRET: z.string().optional(),

  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().default("https://api.openai.com/v1"),
  OPENAI_MODEL: z.string().default("gpt-4.1-mini"),

  /** Optional second model (for example Llama on Groq), used automatically when the main one is rate-limited or failing. */
  LLAMA_API_KEY: z.string().optional(),
  LLAMA_BASE_URL: z.string().default("https://api.groq.com/openai/v1"),
  LLAMA_MODEL: z.string().default("openai/gpt-oss-120b"),
  // More free open-weight providers, tried in this order after the ones above. Each has its own daily quota.
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default("google/gemma-4-31b-it:free,nvidia/nemotron-3-ultra-550b-a55b:free,z-ai/glm-5.3:free,openrouter/free"),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_AI_TOKEN: z.string().optional(),
  CLOUDFLARE_AI_MODEL: z.string().default("@cf/meta/llama-3.3-70b-instruct-fp8-fast,@cf/openai/gpt-oss-120b,@cf/meta/llama-3.1-8b-instruct-fast"),
  // Your own model server (Ollama, vLLM, llama.cpp) on a private address, for example http://10.0.0.5:11434/v1. No key needed.
  NVIDIA_API_KEY: z.string().optional(),
  NVIDIA_MODEL: z.string().default("qwen/qwen4-35b-a3b,nvidia/nemotron-3.5-lightning-30b-a3b,mistralai/mistral-large-4-1t-a52b"),
  EXTRA_LLM_URL: z.string().optional(),
  EXTRA_LLM_KEY: z.string().optional(),
  EXTRA_LLM_MODEL: z.string().default(""),
  LOCAL_LLM_URL: z.string().optional(),
  LOCAL_LLM_MODEL: z.string().default("qwen3:14b"),
  LOCAL_LLM_KEY: z.string().optional(),

  /** Most the automatic worldwide top-up may spend on Exa per day, across all runs. */
  EXA_DAILY_CAP_CENTS: z.coerce.number().default(300),
  EXA_API_KEY: z.string().optional(),
  GEOAPIFY_API_KEY: z.string().optional(),
  GOOGLE_PLACES_API_KEY: z.string().optional(),
  /** Calls a month; never above Google's free 1,000. */
  GOOGLE_PLACES_MONTHLY_CAP: z.string().optional(),
  EXA_COST_PER_SEARCH_CENTS: z.coerce.number().default(1),
  OVERPASS_URL: z.string().default("https://overpass-api.de/api/interpreter"),
  WIKIDATA_URL: z.string().default("https://query.wikidata.org/sparql"),
  NOMINATIM_URL: z.string().default("https://nominatim.openstreetmap.org/search"),
  HTTP_USER_AGENT: z.string().default("LeadGod/0.1 (+https://localhost)"),

  /** Google-based web search (competitors, email and profile look-ups). Either one works; Serper is Google results behind a simple API. */
  SERPER_API_KEY: z.string().optional(),
  GOOGLE_CSE_API_KEY: z.string().optional(),
  GOOGLE_CSE_ID: z.string().optional(),

  /** Scrapling sidecar (see scraper/server.py). Set by docker-compose; leave empty to fetch pages directly. */
  SCRAPER_URL: z.string().optional(),
  /** fallback: try a direct fetch first, use Scrapling when the page is blocked or empty. always: Scrapling first. */
  SCRAPER_MODE: z.enum(["fallback", "always"]).default("fallback"),
  /** Firecrawl: JavaScript-rendered page scraping. */
  FIRECRAWL_API_KEY: z.string().optional(),

  /** Cashfree Payments (prepaid wallet top-ups). Both must be set to turn billing on. */
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  CASHFREE_APP_ID: z.string().optional(),
  CASHFREE_SECRET_KEY: z.string().optional(),
  CASHFREE_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  /** What each action costs, in paise (100 paise = 1 INR). */
  PRICE_EMAIL_PAISE: z.coerce.number().int().min(0).default(50),
  PRICE_WHATSAPP_PAISE: z.coerce.number().int().min(0).default(100),
  /** Demo pages: use <slug>.<DEMO_BASE_DOMAIN> links once a wildcard DNS record points here. Otherwise links are <APP_URL>/d/<slug>. */
  DEMO_BASE_DOMAIN: z.string().optional(),
  DEMO_SUBDOMAINS: z.enum(["on", "off"]).default("off"),
  GRAPH_API_VERSION: z.string().default("v21.0"),

  ZEROBOUNCE_API_KEY: z.string().optional(),
  ENABLE_SMTP_PROBE: z.enum(["true", "false"]).default("false"),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_TENANT: z.string().default("common"),

  /** Mailbox used to send digests (SMTP URL, e.g. smtps://user:pass@smtp.host:465). */
  DIGEST_SMTP_URL: z.string().optional(),
  DIGEST_FROM: z.string().optional(),
  DEMO_MODE: z.enum(["auto", "on", "off"]).default("auto"),
});

const parsed = schema.parse(process.env);

const DEV_FALLBACK_KEY = "leadpilot-dev-only-key-change-me-0000000000";
if (parsed.NODE_ENV === "production" && !parsed.ENCRYPTION_KEY) {
  console.warn("[leadpilot] ENCRYPTION_KEY is not set. Set it before storing real credentials.");
}

export const env = {
  ...parsed,
  ENCRYPTION_KEY: parsed.ENCRYPTION_KEY ?? DEV_FALLBACK_KEY,
  SESSION_SECRET: parsed.SESSION_SECRET ?? parsed.ENCRYPTION_KEY ?? DEV_FALLBACK_KEY,
  usingDevKey: !parsed.ENCRYPTION_KEY,
};

export const features = {
  ai: () => Boolean(env.OPENAI_API_KEY || env.LLAMA_API_KEY || env.OPENROUTER_API_KEY || env.NVIDIA_API_KEY || (env.EXTRA_LLM_URL && env.EXTRA_LLM_KEY) || (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_AI_TOKEN) || env.LOCAL_LLM_URL) && env.DEMO_MODE !== "on",
  exa: () => Boolean(env.EXA_API_KEY),
  geoapify: () => Boolean(env.GEOAPIFY_API_KEY),
  googlePlaces: () => Boolean(env.GOOGLE_PLACES_API_KEY),
  razorpay: () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
  cashfree: () => Boolean(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY),
  /** Razorpay is the first gateway; Cashfree is used only when Razorpay is not set up. */
  billing: () => Boolean((env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) || (env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY)),
  webSearch: () => Boolean(env.SERPER_API_KEY || (env.GOOGLE_CSE_API_KEY && env.GOOGLE_CSE_ID)),
  scraper: () => Boolean(env.SCRAPER_URL),
  firecrawl: () => Boolean(env.FIRECRAWL_API_KEY),
  gmail: () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  microsoft: () => Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
  digestMail: () => Boolean(env.DIGEST_SMTP_URL),
};
