export function parseWorkersAiResponse(result) {
  const message = result?.choices?.[0]?.message;
  const candidates = [
    result?.response,
    message?.parsed,
    result?.result?.response,
    result?.output,
    result
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate) &&
        (typeof candidate.summary === "string" || typeof candidate.riskLevel === "string" || typeof candidate.confidence === "string")) {
      return candidate;
    }
  }
  const content = Array.isArray(message?.content)
    ? message.content.map(part => part?.text || "").join("")
    : message?.content;
  const raw = typeof result === "string" ? result
    : typeof result?.response === "string" ? result.response
    : typeof content === "string" ? content
    : typeof result?.result?.response === "string" ? result.result.response
    : typeof result?.text === "string" ? result.text
    : "";
  const cleaned = String(raw).replace(/^\s*\x60\x60\x60(?:json)?/i, "").replace(/\x60\x60\x60\s*$/, "").trim();
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Model did not return structured JSON");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Model JSON response was not an object");
  return parsed;
}
