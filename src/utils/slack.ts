export type SlackEventKey =
  | "trip_request_created"
  | "trip_request_confirmed"
  | "trip_request_cancelled"
  | "dispatch_created"
  | "dispatch_status_updated"
  | "dispatch_location_updated";

export const SLACK_EVENT_OPTIONS: { key: SlackEventKey; label: string; group: "Trip Requests" | "Dispatch Operations" }[] = [
  { key: "trip_request_created", label: "📥 New Trip Request Submitted", group: "Trip Requests" },
  { key: "trip_request_confirmed", label: "✅ Trip Request Confirmed", group: "Trip Requests" },
  { key: "trip_request_cancelled", label: "❌ Trip Request Cancelled", group: "Trip Requests" },
  { key: "dispatch_created", label: "🚛 Dispatch Order Issued", group: "Dispatch Operations" },
  { key: "dispatch_status_updated", label: "🔄 Dispatch Delivery Status Changed", group: "Dispatch Operations" },
  { key: "dispatch_location_updated", label: "📍 Live GPS Location Checkpoint Logged", group: "Dispatch Operations" },
];

export function getSlackEnabledEvents(): Record<SlackEventKey, boolean> {
  const defaults: Record<SlackEventKey, boolean> = {
    trip_request_created: true,
    trip_request_confirmed: true,
    trip_request_cancelled: true,
    dispatch_created: true,
    dispatch_status_updated: true,
    dispatch_location_updated: true,
  };
  try {
    const raw = localStorage.getItem("neutruck_slack_events");
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

async function postToSlack(webhookUrl: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl) return { ok: false, error: "Empty webhook URL" };

  // Try backend proxy first (needed for web browsers due to Slack CORS)
  try {
    const proxyRes = await fetch("/api/slack-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webhookUrl: cleanUrl, text }),
    });
    if (proxyRes.ok) {
      return { ok: true };
    }
    if (proxyRes.status !== 404) {
      const data = await proxyRes.json().catch(() => ({}));
      return { ok: false, error: data.error || `HTTP ${proxyRes.status}` };
    }
  } catch {
    // Fall through to direct fetch (e.g. Tauri desktop environment)
  }

  try {
    const res = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    return { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Network error" };
  }
}

export async function sendSlackTestMessage(webhookUrl: string): Promise<{ ok: boolean; error?: string }> {
  const companyName = localStorage.getItem("neutruck_company_name") || "NeuTruck";
  const text = `🔔 *${companyName}* — Slack Incoming Webhook test successful!\nConnected from Dev Settings at ${new Date().toLocaleString("en-PH")}.`;
  return postToSlack(webhookUrl, text);
}

export async function sendSlackNotification(
  eventKey: SlackEventKey,
  title: string,
  details: string[]
): Promise<boolean> {
  try {
    const enabled = localStorage.getItem("neutruck_slack_enabled") === "true";
    if (!enabled) return false;

    const webhookUrl = localStorage.getItem("neutruck_slack_webhook_url") || "";
    if (!webhookUrl.trim()) return false;

    const enabledEvents = getSlackEnabledEvents();
    if (!enabledEvents[eventKey]) return false;

    const companyName = localStorage.getItem("neutruck_company_name") || "NeuTruck";
    const text = [`*${title}* (${companyName})`, ...details.filter(Boolean)].join("\n");
    const result = await postToSlack(webhookUrl, text);
    return result.ok;
  } catch (err) {
    console.error(`[Slack] Failed to send "${eventKey}":`, err);
    return false;
  }
}

