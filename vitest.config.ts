import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node", include: ["tests/**/*.test.ts"], testTimeout: 30000, fileParallelism: false,
    env: { DATABASE_URL: "file:./data/test.db", DEMO_MODE: "on", OPENAI_API_KEY: "", EXA_API_KEY: "", CASHFREE_SECRET_KEY: "test-secret", RAZORPAY_KEY_ID: "rzp_test_unit", RAZORPAY_KEY_SECRET: "rzp-test-secret", RAZORPAY_WEBHOOK_SECRET: "rzp-hook-secret", ENCRYPTION_KEY: "test-key-test-key-test-key-test-key", SESSION_SECRET: "test-session-secret", NOMINATIM_URL: "http://127.0.0.1:9/none", OVERPASS_URL: "http://127.0.0.1:9/none", WIKIDATA_URL: "http://127.0.0.1:9/none" },
    globalSetup: ["tests/global-setup.ts"],
  },
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/empty-server-only.ts") } },
});
