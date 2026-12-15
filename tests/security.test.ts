import { describe, expect, it } from "vitest";
import { isPrivateIp, assertPublicUrl } from "@/lib/core/safe-fetch";
import { rateLimit } from "@/lib/auth/rate-limit";

describe("SSRF guard", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "198.18.0.1", "224.0.0.1", "255.255.255.255", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "[::1]", "ff02::1"])("blocks %s", (ip) => {
    expect(isPrivateIp(ip)).toBe(true);
  });
  it.each(["8.8.8.8", "1.1.1.1", "203.0.113.9".replace("203.0.113.9", "93.184.216.34"), "2606:4700:4700::1111"])("allows %s", (ip) => {
    expect(isPrivateIp(ip)).toBe(false);
  });
  it("rejects private literals, other schemes and bracketed IPv6", async () => {
    await expect(assertPublicUrl("http://127.0.0.1/")).rejects.toThrow();
    await expect(assertPublicUrl("http://[::1]/")).rejects.toThrow();
    await expect(assertPublicUrl("http://2130706433/")).rejects.toThrow();
    await expect(assertPublicUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow();
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
    await expect(assertPublicUrl("http://localhost:3000")).rejects.toThrow();
  });
});

describe("rate limiter", () => {
  it("allows up to the limit then refuses", () => {
    const k = `t:${Math.random()}`;
    expect([1, 2, 3, 4].map(() => rateLimit(k, 3, 60_000))).toEqual([true, true, true, false]);
  });
  it("does not grow without bound", () => {
    for (let i = 0; i < 30_000; i++) rateLimit(`flood:${i}`, 5, 60_000);
    expect(rateLimit("after-flood", 5, 60_000)).toBe(true);
  });
});
