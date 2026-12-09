type AiOperation =
  | "topic"
  | "report"
  | "room_verification"
  | "post"
  | "bug_report"
  | "dm"
  | "faq";

export async function measureAiCall<T>(
  operation: AiOperation,
  model: string,
  call: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now();
  let outcome: "ok" | "no_result" | "error" = "error";
  try {
    const result = await call();
    outcome = result == null ? "no_result" : "ok";
    return result;
  } finally {
    // 入出力や例外オブジェクトは記録せず、運用に必要な項目だけを残す。
    const event = JSON.stringify({
      event: "kimetomo_ai_call",
      operation,
      model,
      outcome,
      duration_ms: Math.round(performance.now() - startedAt),
    });
    if (outcome === "ok") console.log(event);
    else console.warn(event);
  }
}
