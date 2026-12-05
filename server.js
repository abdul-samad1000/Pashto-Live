import express from "express";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

// minimal .env loader (no extra dependency)
try {
  for (const l of fs.readFileSync(".env", "utf8").split("\n")) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}

const KEY = process.env.GROQ_API_KEY;
const CODE = process.env.ACCESS_CODE || "";
const STT = process.env.STT_MODEL || "whisper-large-v3";
const LLM = process.env.LLM_MODEL || "llama-3.3-70b-versatile";
const GROQ = "https://api.groq.com/openai/v1";
const here = path.dirname(fileURLToPath(import.meta.url));

if (!KEY) console.error("WARNING: GROQ_API_KEY is not set. Copy .env.example to .env and add it.");

const app = express();
const pub = (f) => (_q, res) => res.sendFile(path.join(here, f));
app.get("/", pub("index.html"));
for (const f of ["manifest.json", "icon.svg"]) app.get("/" + f, pub(f));
app.use((req, res, next) => {
  if (req.path.startsWith("/api/") && CODE && req.get("x-code") !== CODE)
    return res.status(401).json({ error: "Wrong or missing access code." });
  next();
});

const fail = (res, status, error) => res.status(status).json({ error });
const upstreamError = async (res, r) => {
  let detail = "";
  try { detail = (await r.json())?.error?.message || ""; } catch {}
  if (r.status === 429) return fail(res, 429, "Free-tier rate limit reached. Wait a minute or pause listening.");
  if (r.status === 401) return fail(res, 502, "Server API key is invalid.");
  return fail(res, 502, `Service error (${r.status}). ${detail}`.trim());
};

app.get("/api/health", (_q, res) => res.json({ ok: !!KEY, needsCode: !!CODE }));

app.post("/api/transcribe", express.raw({ type: () => true, limit: "8mb" }), async (req, res) => {
  if (!KEY) return fail(res, 500, "Server has no GROQ_API_KEY.");
  if (!req.body?.length) return fail(res, 400, "Empty audio.");
  const type = (req.get("content-type") || "audio/webm").split(";")[0];
  const ext = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  const form = new FormData();
  form.append("file", new Blob([req.body], { type }), `chunk.${ext}`);
  form.append("model", STT);
  form.append("language", "ps");
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  try {
    const r = await fetch(`${GROQ}/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form,
    });
    if (!r.ok) return upstreamError(res, r);
    const j = await r.json();
    // drop segments Whisper itself flags as likely silence/noise (limits hallucination)
    const kept = (j.segments || []).filter(
      (s) => s.no_speech_prob < 0.6 && s.avg_logprob > -1.2 && s.compression_ratio < 2.4
    );
    const text = kept.map((s) => s.text.trim()).join(" ").trim();
    res.json({ text });
  } catch (e) {
    fail(res, 502, "Could not reach the speech service.");
  }
});

app.post("/api/translate", express.json({ limit: "100kb" }), async (req, res) => {
  if (!KEY) return fail(res, 500, "Server has no GROQ_API_KEY.");
  const { text, lang, context = [] } = req.body || {};
  if (!text) return fail(res, 400, "No text.");
  const target = lang === "en"
    ? "natural, clear English"
    : "natural, conversational Pakistani Roman Urdu written in Latin letters (e.g. 'Tum kaise ho?'). Never use Urdu/Arabic script";
  const system =
`You are a live interpreter for Pashto speech (mostly Pakistani Pashto, informal). The input is automatic speech recognition output and may contain errors or cut-off sentences.
Translate the meaning (not word by word) into ${target}.
Rules: keep names, places and numbers exactly; use earlier lines only as context; if a word is unclear write [unclear] instead of guessing; never add information; output ONLY the translation, no notes.`;
  const msgs = [{ role: "system", content: system }];
  for (const c of context.slice(-4)) {
    msgs.push({ role: "user", content: String(c.ps).slice(0, 500) });
    msgs.push({ role: "assistant", content: String(c.out).slice(0, 500) });
  }
  msgs.push({ role: "user", content: String(text).slice(0, 1000) });
  try {
    const r = await fetch(`${GROQ}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: LLM, messages: msgs, temperature: 0.2, max_tokens: 300 }),
    });
    if (!r.ok) return upstreamError(res, r);
    const j = await r.json();
    res.json({ translation: (j.choices?.[0]?.message?.content || "").trim() });
  } catch {
    fail(res, 502, "Could not reach the translation service.");
  }
});

app.listen(process.env.PORT || 3000, () => console.log("Pashto Live running on port " + (process.env.PORT || 3000)));
