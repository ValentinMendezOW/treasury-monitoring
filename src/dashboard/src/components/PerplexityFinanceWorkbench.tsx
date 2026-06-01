import React, { FormEvent, KeyboardEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { apiPost } from "../lib/api";
import { aliasSignalId, institutionName, institutionReference, presentText } from "../lib/presentation";
import { displaySignalLabel } from "../lib/thresholds";
import type { PerplexityChatHistoryTurn, PerplexityFinanceAnswer, PresentationConfig, SignalConfig, SignalSnapshot } from "../types";

type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  text: string;
  payload?: PerplexityFinanceAnswer;
};

function suggestedQuestions(presentationConfig: PresentationConfig): string[] {
  const institution = institutionName(presentationConfig);
  return [
    `What happens if oil prices go to USD 135 a barrel, and what happens to ${institution}'s 5 year CDS spread?`,
    `If oil prices go to USD 135 a barrel, which treasury and liquidity metrics for ${institution} will be impacted and by how much?`,
    `What are the impacted EWIs for ${institution} if oil prices go to USD 135 a barrel?`,
    "Which dashboard signals have shown the strongest recent relationship to Brent oil in the backtest window?",
    "If Brent spikes sharply, which dashboard indicators would likely move first and which would likely lag?",
  ];
}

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

type Props = {
  selectedSignalId: string;
  signals: SignalSnapshot[];
  signalConfigs: SignalConfig[];
  presentationConfig: PresentationConfig;
};

export function PerplexityFinanceWorkbench({ selectedSignalId, signals, signalConfigs, presentationConfig }: Props) {
  const [openWhy, setOpenWhy] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [input, setInput] = useState("");
  const [recency, setRecency] = useState("day");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const signalConfigMap = useMemo(
    () => new Map(signalConfigs.map((config) => [config.id, config])),
    [signalConfigs],
  );
  const institution = institutionName(presentationConfig);
  const institutionRef = institutionReference(presentationConfig);
  const questions = useMemo(() => suggestedQuestions(presentationConfig), [presentationConfig]);
  const selectedSignalName = selectedSignalId ? displaySignalLabel(signalConfigMap.get(selectedSignalId) ?? null, selectedSignalId) : "";
  const stressedSignals = useMemo(
    () =>
      signals
        .filter((signal) => signal.level !== "green")
        .slice(0, 4)
        .map((signal) => ({
          id: signal.signal_id,
          level: signal.level.toUpperCase(),
          delta: `${signal.change >= 0 ? "+" : ""}${signal.change.toFixed(2)}`,
        })),
    [signals],
  );
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "seed",
      role: "assistant",
      text: `Ask the LLM tool for cited, dashboard-aware market context tied to ${institutionRef} treasury and liquidity signals. Hypotheticals should reference the live EWIs and recent backtesting relationships when available.`,
    },
  ]);

  useEffect(() => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id === "seed"
          ? {
              ...turn,
              text: `Ask the LLM tool for cited, dashboard-aware market context tied to ${institutionRef} treasury and liquidity signals. Hypotheticals should reference the live EWIs and recent backtesting relationships when available.`,
            }
          : turn,
      ),
    );
  }, [institutionRef]);

  useEffect(() => {
    const inputEl = inputRef.current;
    if (!inputEl) {
      return;
    }
    inputEl.style.height = "0px";
    inputEl.style.height = `${Math.min(inputEl.scrollHeight, 220)}px`;
  }, [input]);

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
    setShowSuggestions(false);
    setLoading(true);
    setError("");
    setInput("");

    try {
      const result = await apiPost<PerplexityFinanceAnswer>("/perplexity-finance/query", {
        query: trimmed,
        recency,
        history,
        selected_signal_id: selectedSignalId || null,
      });
      const displayResult: PerplexityFinanceAnswer = {
        ...result,
        answer: presentText(result.answer, presentationConfig),
        key_drivers: result.key_drivers.map((driver) => presentText(driver, presentationConfig)),
        configuration_hint: result.configuration_hint ? presentText(result.configuration_hint, presentationConfig) : result.configuration_hint,
        error_reason: result.error_reason ? presentText(result.error_reason, presentationConfig) : result.error_reason,
      };
      const assistantTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: normalizeAssistantBody(displayResult.answer),
        payload: displayResult,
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

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(input);
    }
  };

  return (
    <section className="panel collapsible-panel sonar-workbench">
      <div className="section-head">
        <h2>LLM Market Context Tool</h2>
        <div className="section-head-actions">
          <span>
            Each answer combines external web evidence with the current dashboard state: focus signal, current non-green EWIs, escalation level, recent signal relationships, and chat history.
          </span>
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
              <li>Injects live dashboard state and recent signal relationships into the prompt so the answer is tied to {institutionRef}, not a generic market summary.</li>
              <li>Improves demo credibility by showing how operators can probe drivers in real time.</li>
              <li>Keeps risk controls: sentiment score still mapped into the same threshold framework.</li>
            </ul>
          </article>
        </div>
      ) : null}

      <div className={`sonar-grid ${showSuggestions ? "" : "sonar-grid-chat-only"}`}>
        {showSuggestions ? (
          <article className="sonar-card">
            <div className="sonar-side-head">
              <div>
                <h3>Suggested Questions for the LLM Tool</h3>
                <small>Click to ask instantly</small>
              </div>
              <button className="collapse-toggle" onClick={() => setShowSuggestions(false)}>
                Hide
              </button>
            </div>
            <div className="sonar-question-list">
              {questions.map((question) => (
                <button key={question} className="sonar-question-btn" onClick={() => void ask(question)} disabled={loading}>
                  {question}
                </button>
              ))}
            </div>
          </article>
        ) : null}

        <article className="sonar-card">
          <div className="sonar-chat-head">
            <div>
              <h3>Chatbot</h3>
              <small>The backend passes live dashboard state and recent signal relationships into the prompt before querying the external model.</small>
            </div>
            <label>
              Web Evidence Window
              <select value={recency} onChange={(event) => setRecency(event.target.value)}>
                <option value="day">day</option>
                <option value="week">week</option>
                <option value="month">month</option>
              </select>
            </label>
          </div>

          <div className="sonar-explainer">
            <p><strong>How answers are built:</strong> the tool sends your question together with the current escalation level, selected signal, live non-green watchlist, recent cross-indicator / backtesting context, and prior chat turns; the model then searches fresh web sources within the evidence window above and returns a cited answer.</p>
          </div>

          <div className="sonar-context-strip">
            {selectedSignalName ? (
              <span className="sonar-context-pill">
                Focus: <strong>{selectedSignalName}</strong>
              </span>
            ) : null}
            {stressedSignals.length ? (
              <span className="sonar-context-pill">
                Live watchlist:
                {" "}
                {stressedSignals.map((signal) => `${aliasSignalId(signal.id, presentationConfig)} ${signal.level} ${signal.delta}`).join(" • ")}
              </span>
            ) : (
              <span className="sonar-context-pill">Live watchlist: no non-green signals</span>
            )}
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

          <form className={`sonar-chat-form ${showSuggestions ? "standard" : "with-toggle"}`} onSubmit={onSubmit}>
            {!showSuggestions ? (
              <button className="collapse-toggle" type="button" onClick={() => setShowSuggestions(true)}>
                Show Suggested Questions
              </button>
            ) : null}
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onInputKeyDown}
              rows={1}
              placeholder={`Ask the LLM tool about oil shocks, spreads, rates, FX, or which ${institution} EWIs move next...`}
            />
            <button className="btn-strong" type="submit" disabled={loading || input.trim().length < 8}>
              {loading ? "Asking..." : "Ask LLM Tool"}
            </button>
          </form>
          {error ? <small className="sonar-error">{error}</small> : null}
          <small className="sonar-footnote">Web Evidence Window changes the freshness filter for external market sources; it does not change the internal dashboard history window.</small>
          {latestAnswer?.confidence != null ? (
            <small className="sonar-footnote">Latest confidence: {(latestAnswer.confidence * 100).toFixed(0)}%</small>
          ) : null}
        </article>
      </div>
    </section>
  );
}
