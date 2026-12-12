// キメ友SNS: 新しいメッセージが届いたら Push 通知を送る Edge Function
// Database Webhook（INSERT）から呼び出される。
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

// 公開鍵は vapid-public.js と同じもの（公開してよい値）。2026-11-09 に作り直した（秘密鍵はパソコンの .secrets/vapid-2026-11.txt と Supabase の Secrets）
const VAPID_PUBLIC_KEY =
  "BNZZDlpyWHZWuZNH_SlA-MWtAA_1GFSdqpY6Czfgwj0j7zTFidsiEUuSGeXdLI6LQgwzBof9TQstDah5WsPwwSI";

// コピー時に紛れ込んだ空白・改行・引用符などを取り除く
const cleanKey = (v: string | undefined) => (v ?? "").replace(/[^A-Za-z0-9_-]/g, "");

webpush.setVapidDetails(
  (Deno.env.get("VAPID_SUBJECT") ?? "").trim(),
  VAPID_PUBLIC_KEY,
  cleanKey(Deno.env.get("VAPID_PRIVATE_KEY")),
);

// 設定の点検（秘密の値そのものは出さない）：秘密鍵が公開鍵と組になっているか・送り主の書き方が正しいか
import { createECDH, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
const VAPID_CHECK = (() => {
  try {
    const priv = cleanKey(Deno.env.get("VAPID_PRIVATE_KEY"));
    const e = createECDH("prime256v1");
    e.setPrivateKey(Buffer.from(priv.replace(/-/g, "+").replace(/_/g, "/"), "base64"));
    const pub = e.getPublicKey().toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const subject = (Deno.env.get("VAPID_SUBJECT") ?? "").trim();
    return {
      keyPairOk: pub === VAPID_PUBLIC_KEY,
      privLen: priv.length,
      subjectOk: /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject) || /^https:\/\//.test(subject),
    };
  } catch (e) {
    return { error: String(e) };
  }
})();

const WEBHOOK_SECRET = (Deno.env.get("WEBHOOK_SECRET") ?? "").trim();

const PUSH_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "updates-push.services.mozilla.com",
  "web.push.apple.com",
]);

function approvedPushEndpoint(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
  // Chromium の FCM 登録先。Google の他のパスは配信に使わない。
  if (url.hostname === "jmt17.google.com") {
    return /^\/fcm\/send\/[^/]+$/.test(url.pathname) && !url.search ? url.href : null;
  }
  if (!PUSH_HOSTS.has(url.hostname) && !/^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname)) return null;
  return url.href;
}

type Payload = {
  type: string;
  table: string;
  record: Record<string, unknown>;
};

async function senderName(userId: string): Promise<string> {
  const { data } = await sb
    .from("circle_profiles")
    .select("display_name")
    .eq("user_id", userId)
    .maybeSingle();
  return (data?.display_name as string) || "友達";
}

// ベル通知の種類ごとの文言と開くページ（本文はロック画面に出さない）
function describe(kind: string, name: string, actorId: string, refId: string) {
  if (kind === "chat") {
    return { body: `${name}さんがグループチャットに投稿しました`, url: "./?tab=chat" };
  }
  if (kind === "dm") {
    return { body: `${name}さんから個人チャットが届きました`, url: `./dm.html?to=${encodeURIComponent(actorId)}` };
  }
  if (kind === "reply") {
    return { body: `${name}さんがあなたのコメントに返信しました`, url: `./?post=${encodeURIComponent(refId)}` };
  }
  if (kind === "comment") {
    return { body: `${name}さんがあなたの投稿にコメントしました`, url: `./?post=${encodeURIComponent(refId)}` };
  }
  return null;
}

// 本人の通知設定（kimetomo_push_prefs。supabase/push_prefs.sql・push_discreet.sql）
// off: 「通知しない」にした種類か／discreet: ロック画面に名前を出さないか
async function prefsFor(userId: string, kind: string): Promise<{ off: boolean; discreet: boolean }> {
  const { data, error } = await sb
    .from("kimetomo_push_prefs")
    .select("off_kinds,discreet")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return {
    off: ((data?.off_kinds as string[] | null) ?? []).includes(kind),
    discreet: data?.discreet === true,
  };
}

const cors = {
  "Access-Control-Allow-Origin": "https://kimetomo.com",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const worker = "https://kimetomo-ai-chat.t08028149495.workers.dev";
const validId = (id: unknown) => typeof id === "string" && /^[1-9][0-9]{0,18}$/.test(id);
const constantMatch = (a: string, b: string) => !!a && !!b
  && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type Subscription = { id: number | string; endpoint: string; p256dh: string; auth: string };

async function push(subscription: Subscription, message: string, urgent: boolean, topic: string, ttl: number) {
  const endpoint = approvedPushEndpoint(subscription.endpoint);
  if (!endpoint) return "skipped";
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      message, { urgency: urgent ? "high" : "normal", TTL: ttl, topic, timeout: 5500 });
    return "sent";
  } catch (error) {
    const code = (error as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) {
      await sb.from("kimetomo_push_subscriptions").delete().eq("id", subscription.id).eq("endpoint", subscription.endpoint);
      return "expired";
    }
    console.error("push failed", code ?? "network", VAPID_CHECK.keyPairOk);
    return !code || code === 408 || code === 429 || code >= 500 ? "retry" : "skipped";
  }
}

async function bridgeKey() {
  const { data, error } = await sb.rpc("kimetomo_delivery_key");
  if (error) throw error;
  return typeof data === "string" ? data : "";
}

async function sendTest(req: Request, endpoint: unknown) {
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ status: "unauthorized" }, 401);
  const { data: { user }, error } = await sb.auth.getUser(token);
  if (error || !user || user.is_anonymous) return json({ status: "unauthorized" }, 401);
  const member = await sb.from("circle_profiles").select("status").eq("user_id", user.id).maybeSingle();
  if (member.error) throw member.error;
  if (member.data?.status !== "approved") return json({ status: "forbidden" }, 403);
  if (typeof endpoint !== "string" || !approvedPushEndpoint(endpoint)) return json({ status: "unregistered" }, 404);

  const { data, error: subError } = await sb.from("kimetomo_push_subscriptions")
    .select("id,endpoint,p256dh,auth").eq("user_id", user.id).eq("endpoint", endpoint).maybeSingle();
  if (subError) throw subError;
  if (!data) return json({ status: "unregistered" }, 404);
  const claim = await sb.rpc("kimetomo_claim_push_test", { p_user_id: user.id });
  if (claim.error) throw claim.error;
  if (!claim.data) return json({ status: "rate_limit" }, 429);

  const prefs = await prefsFor(user.id, "test");
  const status = await push(data, JSON.stringify({
    title: prefs.discreet ? "お知らせ" : "キメ友SNS",
    body: "この端末へのテスト通知です。", url: "./", tag: "kimetomo-push-test",
  }), true, "kimetomo-push-test", 60);
  return json({ status }, status === "sent" ? 200 : status === "expired" ? 410 : 503);
}

async function notify(record: Record<string, unknown>, retrySubscription?: string) {
  const recipientId = record.recipient_id as string;
  const actorId = (record.actor_id as string) ?? "";
  const kind = String(record.kind ?? "");
  if (!recipientId) return json({ sent: 0 });
  const subscriptions = sb.from("kimetomo_push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", recipientId);
  if (retrySubscription) subscriptions.eq("id", retrySubscription);
  const [name, prefs, subs, admin] = await Promise.all([
    actorId && !record.push_text ? senderName(actorId) : Promise.resolve("友達"),
    prefsFor(recipientId, kind), subscriptions,
    sb.from("circle_profiles").select("is_admin").eq("user_id", recipientId).maybeSingle(),
  ]);
  if (subs.error || admin.error) throw subs.error || admin.error;
  const info = record.push_text
    ? { body: String(record.push_text), url: String(record.url ?? "./") }
    : describe(kind, name, actorId, String(record.ref_id ?? ""));
  if (!info || prefs.off) return json({ sent: 0 });

  const noticeId = String(record.id ?? "");
  const topic = validId(noticeId) ? "km-" + noticeId : "km-" + crypto.randomUUID().slice(0, 20);
  const message = JSON.stringify({
    title: prefs.discreet ? "お知らせ" : "キメ友SNS",
    body: prefs.discreet ? "新しいお知らせがあります" : info.body,
    url: info.url, tag: topic,
  });
  const list = subs.data ?? [];
  const urgent = admin.data?.is_admin === true || kind === "dm";
  const results = await Promise.all(list.map(sub => push(sub, message, urgent, topic, 86400)));
  const sent = results.filter(status => status === "sent").length;
  const failed = list.filter((_, index) => results[index] === "retry");
  if (retrySubscription) return json({ sent }, failed.length ? 503 : 200);

  if (failed.length && validId(noticeId)) {
    try {
      const secret = await bridgeKey();
      if (!secret) throw new Error("delivery key missing");
      const queued = await Promise.allSettled(failed.map(async sub => {
        const response = await fetch(worker + "/delivery/push", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-kimetomo-delivery-key": secret },
          body: JSON.stringify({ noticeId, subscriptionId: String(sub.id) }),
          signal: AbortSignal.timeout(6000),
        });
        if (response.status !== 202) throw new Error("queue rejected");
      }));
      if (queued.some(result => result.status === "rejected")) console.error("push retry enqueue failed");
    } catch {
      console.error("push retry enqueue failed");
    }
  }
  return json({ sent });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ status: "method_not_allowed" }, 405);

  try {
    const webhook = constantMatch(WEBHOOK_SECRET, req.headers.get("x-webhook-secret")?.trim() ?? "");
    const key = req.headers.get("x-kimetomo-delivery-key");
    if (!webhook && !key && !req.headers.has("authorization")) return json({ status: "unauthorized" }, 401);
    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== "object") return json({ status: "invalid" }, 400);
    if (webhook) {
      const event = payload as Payload;
      if (event.type !== "INSERT" || event.table !== "kimetomo_bell_notifications" || !event.record) return json({ sent: 0 });
      return await notify(event.record);
    }
    if (key) {
      if (!constantMatch(await bridgeKey(), key)) return json({ status: "forbidden" }, 403);
      if (!validId(payload.noticeId) || !validId(payload.subscriptionId)) return json({ status: "invalid" }, 400);
      const { data, error } = await sb.from("kimetomo_bell_notifications").select("*")
        .eq("id", payload.noticeId).is("read_at", null).gt("created_at", new Date(Date.now() - 3600_000).toISOString()).maybeSingle();
      if (error) throw error;
      return data ? await notify({ ...data, id: payload.noticeId }, payload.subscriptionId) : json({ sent: 0 });
    }
    if (payload.action === "test") return await sendTest(req, payload.endpoint);
    return json({ status: "forbidden" }, 403);
  } catch {
    console.error("push request failed");
    return json({ status: "unavailable" }, 503);
  }
});
