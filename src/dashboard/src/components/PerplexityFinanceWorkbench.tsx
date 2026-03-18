import React, { FormEvent, ReactNode, useMemo, useState } from "react";
import { apiPost } from "../lib/api";
import type { PerplexityChatHistoryTurn, PerplexityFinanceAnswer } from "../types";

type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  text: string;
  payload?: PerplexityFinanceAnswer;
};

const SUGGESTED_QUESTIONS = [
  "What are the top market catalysts in the last 24h that could pressure monitored-institution liquidity risk?",
  "How does current sentiment on Canadian banks compare with U.S. money-center banks today?",
  "Which macro headlines are driving risk-off positioning in CAD funding markets this week?",
  "What are the most-cited concerns around anchor credit spreads and refinancing conditions right now?",
  "What signals would suggest sentiment is worsening toward an escalation-triggering state?",
];

type AnswerBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

const JSON_FIELD_MARKER_REGEX =
  /,\s*"(sentiment_label|sentiment_score|confidence|key_drivers|citations|model|recency|fallback_mode|configuration_hint|error_reason)"\s*:/g;

function labelFromScore(score: number): string {
  if (score > 0.15) {
    return "bullish";
  }
  if (score < -0.15) {
    return "bearish";
  }
  return "neutral";
}

function sanitizeErrorMessage(message: string): string {
  return message
    .replace("POST /perplexity-finance/query failed:", "Request failed:")
    .replaceAll("Perplexity", "external LLM")
    .replaceAll("Sonar", "LLM tool");
}

function extractAnswerPayload(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }

  const fenced = trimmed.startsWith("```")
    ? trimmed
        .split("\n")
        .slice(1, -1)
        .join("\n")
        .trim()
    : trimmed;

  const candidates = [fenced];
  const firstBrace = fenced.indexOf("{");
  const lastBrace = fenced.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(fenced.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Ignore invalid JSON and fall back to plain text rendering.
    }
  }

  const answerFieldIndex = fenced.indexOf('"answer"');
  if (answerFieldIndex >= 0) {
    const colonIndex = fenced.indexOf(":", answerFieldIndex);
    const valueStart = fenced.indexOf('"', colonIndex + 1);
    if (colonIndex >= 0 && valueStart >= 0) {
      JSON_FIELD_MARKER_REGEX.lastIndex = valueStart + 1;
      const markerMatch = JSON_FIELD_MARKER_REGEX.exec(fenced);
      const endIndex = markerMatch?.index ?? -1;
      if (endIndex > valueStart) {
        const rawAnswer = fenced.slice(valueStart + 1, endIndex).trim();
        return {
          answer: rawAnswer
            .replace(/\\"/g, '"')
            .replace(/\\n/g, "\n")
            .replace(/\\r/g, "\r")
            .replace(/\\t/g, "\t")
            .replace(/\\\\/g, "\\"),
        };
      }
    }
  }
  return null;
}

function normalizeAssistantBody(text: string): string {
  let output = text.trim();
  for (let depth = 0; depth < 2; depth += 1) {
    const payload = extractAnswerPayload(output);
    if (!payload) {
      break;
    }
    const nestedAnswer = payload.answer;
    if (typeof nestedAnswer !== "string" || !nestedAnswer.trim()) {
      break;
    }
    output = nestedAnswer.trim();
  }
  const normalized = output.replace(/\r/g, "").trim();
  const lines = normalized.split("\n");
  const rendered: string[] = [];
  let tableLines: string[] = [];

  const flushTable = (): void => {
    if (!tableLines.length) {
      return;
    }
    const trimmedRows = tableLines.map((line) => line.trim()).filter(Boolean);
    const headerCells = trimmedRows[0]
      ?.replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean);
    const bodyRows = trimmedRows
      .slice(1)
      .filter((row) => !/^[:\-\|\s]+$/.test(row))
      .map((row) =>
        row
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell) => cell.trim()),
      );

    if (headerCells?.length && bodyRows.length) {
      rendered.push("Table reformatted as bullet list:");
      for (const row of bodyRows) {
        const pairs = headerCells
          .map((header, idx) => {
            const value = row[idx] ?? "";
            return value ? `${header}: ${value}` : "";
          })
          .filter(Boolean);
        if (pairs.length) {
          rendered.push(`- ${pairs.join(" | ")}`);
        }
      }
    } else {
      rendered.push(...tableLines);
    }
    tableLines = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("|")) {
      tableLines.push(line);
      continue;
    }
    flushTable();
    rendered.push(line);
  }
  flushTable();

  return rendered.join("\n").trim();
}

function renderInlineMarkdown(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={`md-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={`md-${idx}`}>{part}</React.Fragment>;
  });
}

function buildAnswerBlocks(text: string): AnswerBlock[] {
  const lines = normalizeAssistantBody(text).split("\n");
  const blocks: AnswerBlock[] = [];
  let paragraph: string[] = [];
  let bullets: string[] = [];

  const flushParagraph = (): void => {
    if (!paragraph.length) {
      return;
    }
    blocks.push({
      type: "paragraph",
      text: paragraph.join(" ").replace(/\s+/g, " ").trim(),
    });
    paragraph = [];
  };

  const flushBullets = (): void => {
    if (!bullets.length) {
      return;
    }
    blocks.push({ type: "list", items: bullets });
    bullets = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      flushBullets();
      continue;
    }

    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushBullets();
      blocks.push({ type: "heading", text: headingMatch[1].trim() });
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      bullets.push(bulletMatch[1].trim());
      continue;
    }

    flushBullets();
    paragraph.push(line);
  }

  flushParagraph();
  flushBullets();
  return blocks;
}

function renderAssistantText(text: string): ReactNode {
  const rows = buildAnswerBlocks(text);

  if (!rows.length) {
    return <p className="sonar-text-line">{normalizeAssistantBody(text)}</p>;
  }

  return (
    <div className="sonar-answer">
      {rows.map((row, idx) => {
        if (row.type === "heading") {
          return (
            <h4 key={`heading-${idx}`} className="sonar-heading-line">
              {renderInlineMarkdown(row.text)}
            </h4>
          );
        }
        if (row.type === "list") {
          return (
            <ul key={`list-${idx}`} className="sonar-inline-list">
              {row.items.map((item, itemIdx) => (
                <li key={`item-${idx}-${itemIdx}`}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={`paragraph-${idx}`} className="sonar-text-line">
            {renderInlineMarkdown(row.text)}
          </p>
        );
      })}
    </div>
  );
}

function citationLabel(citation: string, index: number): string {
  try {
    const host = new URL(citation).hostname.replace(/^www\./, "");
    return `${index + 1}. ${host}`;
  } catch {
    return `Source ${index + 1}`;
  }
}

export function PerplexityFinanceWorkbench() {
  const [openWhy, setOpenWhy] = useState(false);
  const [input, setInput] = useState("");
  const [recency, setRecency] = useState("day");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "seed",
      role: "assistant",
      text: "Ask the external LLM tool for live, source-backed market context tied to the monitored treasury risk signals.",
    },
  ]);

  const ask = async (question: string): Promise<void> => {
    const trimmed = question.trim();
    if (!trimmed || loading) {
      return;
    }

    const history: PerplexityChatHistoryTurn[] = turns
      .filter((turn) => turn.id !== "seed")
      .map((turn) => ({
        role: turn.role,
        content: turn.text,
      }))
      .slice(-12);

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setTurns((prev) => [...prev, userTurn]);
    setLoading(true);
    setError("");
    setInput("");

    try {
      const result = await apiPost<PerplexityFinanceAnswer>("/perplexity-finance/query", {
        query: trimmed,
        recency,
        history,
      });
      const assistantTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: normalizeAssistantBody(result.answer),
        payload: result,
      };
      setTurns((prev) => [...prev, assistantTurn]);
    } catch (err) {
      const message = sanitizeErrorMessage(err instanceof Error ? err.message : "Failed to query the external LLM tool.");
      setError(message);
      setTurns((prev) => [
        ...prev,
        {
          id: `aerr-${Date.now()}`,
          role: "assistant",
          text: `Request failed: ${message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const latestAnswer = useMemo(() => {
    for (let idx = turns.length - 1; idx >= 0; idx -= 1) {
      const turn = turns[idx];
      if (turn.role === "assistant" && turn.payload) {
        return turn.payload;
      }
    }
    return null;
  }, [turns]);

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void ask(input);
  };

  return (
    <section className="panel collapsible-panel sonar-workbench">
      <div className="section-head">
        <h2>LLM Market Context Tool</h2>
        <div className="section-head-actions">
          <span>Direct chatbot queries against the external finance LLM for monitored-institution market intelligence</span>
          <button className="collapse-toggle" onClick={() => setOpenWhy((v) => !v)}>
            {openWhy ? "Hide Why This Is Good" : "Why This Is Good"}
          </button>
        </div>
      </div>

      {openWhy ? (
        <div className="sonar-why">
          <article>
            <h3>Why this is good</h3>
            <ul>
              <li>Transforms static dashboard review into interactive, analyst-style interrogation of live context.</li>
              <li>Supports escalation decisions with cited web evidence, not just internal signal math.</li>
              <li>Improves demo credibility by showing how operators can probe drivers in real time.</li>
              <li>Keeps risk controls: sentiment score still mapped into the same threshold framework.</li>
            </ul>
          </article>
        </div>
      ) : null}

      <div className="sonar-grid">
        <article className="sonar-card">
          <h3>Suggested Questions for the LLM Tool</h3>
          <small>Click to ask instantly</small>
          <div className="sonar-question-list">
            {SUGGESTED_QUESTIONS.map((question) => (
              <button key={question} className="sonar-question-btn" onClick={() => void ask(question)} disabled={loading}>
                {question}
              </button>
            ))}
          </div>
        </article>

        <article className="sonar-card">
          <div className="sonar-chat-head">
            <h3>Chatbot</h3>
            <label>
              Recency
              <select value={recency} onChange={(event) => setRecency(event.target.value)}>
                <option value="day">day</option>
                <option value="week">week</option>
                <option value="month">month</option>
              </select>
            </label>
          </div>

          <div className="sonar-chat-log">
            {turns.map((turn) => (
              <div key={turn.id} className={`sonar-turn ${turn.role === "assistant" ? "assistant" : "user"}`}>
                <strong>{turn.role === "assistant" ? "LLM Tool" : "You"}</strong>
                {turn.role === "assistant" ? (
                  renderAssistantText(turn.text)
                ) : (
                  <p className="sonar-text-line">{turn.text}</p>
                )}

                {turn.payload ? (
                  <div className="sonar-result-meta">
                    <span className={`sonar-pill ${labelFromScore(turn.payload.sentiment_score)}`}>
                      {turn.payload.sentiment_label.toUpperCase()} {turn.payload.sentiment_score >= 0 ? "+" : ""}
                      {turn.payload.sentiment_score.toFixed(2)}
                    </span>
                    <span className="sonar-model">
                      model: {turn.payload.model} | recency: {turn.payload.recency}
                    </span>
                  </div>
                ) : null}

                {turn.payload?.configuration_hint ? (
                  <small className="sonar-config-hint">{turn.payload.configuration_hint}</small>
                ) : null}

                {turn.payload?.key_drivers?.length ? (
                  <ul className="sonar-driver-list">
                    {turn.payload.key_drivers.slice(0, 4).map((driver) => (
                      <li key={driver}>{driver}</li>
                    ))}
                  </ul>
                ) : null}

                {turn.payload?.citations?.length ? (
                  <div className="sonar-citations">
                    {turn.payload.citations.slice(0, 4).map((citation, idx) => (
                      <a key={citation} href={citation} target="_blank" rel="noreferrer">
                        {citationLabel(citation, idx)}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <form className="sonar-chat-form" onSubmit={onSubmit}>
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask the LLM tool about risk drivers, spreads, rates, or market sentiment..."
            />
            <button className="btn-strong" type="submit" disabled={loading || input.trim().length < 8}>
              {loading ? "Asking..." : "Ask LLM Tool"}
            </button>
          </form>
          {error ? <small className="sonar-error">{error}</small> : null}
          {latestAnswer?.confidence != null ? (
            <small className="sonar-footnote">Latest confidence: {(latestAnswer.confidence * 100).toFixed(0)}%</small>
          ) : null}
        </article>
      </div>
    </section>
  );
}
