import { ipAddress } from "@vercel/functions";
import { userAgent } from "next/server";
import { IP_BOTS, IP_RANGES_BOTS, REFERRER_BOTS, UA_BOTS } from "./bots-list";
import { isIpInRange } from "./is-ip-in-range";

// Pre-compile bot detection regexes once at module load to avoid per-request
// RegExp construction overhead (UA_BOTS list has ~100 entries).
const COMPILED_UA_BOTS = UA_BOTS.map((bot) => new RegExp(bot, "i"));
const COMPILED_REFERRER_BOTS = REFERRER_BOTS.map(
  (bot) => new RegExp(bot, "i"),
);

// UA fragments that look like a bot pattern but aren't – e.g. Instagram's
// in-app webview on Pixel devices appends "Google/google" in its device
// descriptor, which would otherwise trip the generic "google" entry in UA_BOTS
const UA_FALSE_POSITIVES = [/Google\/google\b/];

export const detectBot = (req: Request) => {
  const searchParams = new URL(req.url).searchParams;

  if (searchParams.get("bot")) {
    return true;
  }

  // HEAD requests are generally from bots, real users will always use GET requests
  if (req.method === "HEAD") {
    return true;
  }

  // Check ua
  const ua = userAgent(req);

  if (ua && ua.ua) {
    const isKnownFalsePositive = UA_FALSE_POSITIVES.some((pattern) =>
      pattern.test(ua.ua),
    );
    const sanitizedUa = UA_FALSE_POSITIVES.reduce(
      (s, pattern) => s.replace(pattern, ""),
      ua.ua,
    );
    return (
      (!isKnownFalsePositive && ua.isBot) ||
      COMPILED_UA_BOTS.some((botRegex) => botRegex.test(sanitizedUa))
    );
  }

  // Check referer
  const referer = req.headers.get("referer");
  if (referer && COMPILED_REFERRER_BOTS.some((botRegex) => botRegex.test(referer))) {
    return true;
  }

  // Check ip
  let ip = ipAddress(req);

  if (!ip) {
    return false;
  }

  // Check exact IP matches
  if (IP_BOTS.includes(ip)) {
    return true;
  }

  // Check CIDR ranges
  return IP_RANGES_BOTS.some((range) => isIpInRange(ip, range));
};
