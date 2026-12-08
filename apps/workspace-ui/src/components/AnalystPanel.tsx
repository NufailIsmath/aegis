'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api-client';
import { Markdown } from '../lib/markdown';
import type {
  AnalystStatus,
  ChatTurn,
  PatternAssessment,
  PatternMatch,
  PatternVerdict,
  WebSource,
} from '../lib/types';

interface AnalystPanelProps {
  caseId: string;
  open: boolean;
  onClose: () => void;
}

interface ChatMessage extends ChatTurn {
  sources?: WebSource[];
  webSearchCount?: number;
  refused?: boolean;
  error?: boolean;
}

type Tab = 'ask' | 'patterns';

const SUGGESTED_QUESTIONS = [
  'Summarise the flow of funds: where did the money come from and where did it end up?',
  'Which addresses should I investigate next, and why? Rank them.',
  'Are any counterparties likely exchanges, mixers, bridges or other services?',
  'Build a timeline of the key events in this case.',
  'What would I need to identify the person behind the main subject?',
];

const VERDICT_ORDER: PatternVerdict[] = ['strong', 'moderate', 'weak', 'insufficient_data', 'not_observed'];
const VERDICT_LABEL: Record<PatternVerdict, string> = {
  strong: 'Strong match',
  moderate: 'Moderate match',
  weak: 'Weak match',
  insufficient_data: 'Insufficient data',
  not_observed: 'Not observed',
};

/**
 * AI analyst drawer: grounded Q&A over the case facts plus typology
 * matching. Kept mounted while hidden (`open`) so a conversation survives
 * closing and reopening the panel. The client owns the thread; each request
 * sends the full history because the analyst service is stateless.
 */
export function AnalystPanel({ caseId, open, onClose }: AnalystPanelProps) {
  const [status, setStatus] = useState<AnalystStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('ask');
  const [webResearch, setWebResearch] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [dataGaps, setDataGaps] = useState<string[]>([]);

  const [assessment, setAssessment] = useState<PatternAssessment | null>(null);
  const [assessing, setAssessing] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open || status) return;
    api
      .analystStatus()
      .then((s) => {
        setStatus(s);
        setWebResearch(s.webResearchAvailable);
      })
      .catch((err) => setStatusError(err instanceof Error ? err.message : 'Could not reach the analyst'));
  }, [open, status]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, asking]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const send = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || asking) return;
    // Failed turns stay visible but aren't replayed to the model.
    const history: ChatTurn[] = [
      ...messages.filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
      { role: 'user', content: trimmed },
    ];
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setAsking(true);
    try {
      const res = await api.askAnalyst(caseId, history, webResearch);
      setDataGaps(res.dataGaps);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          sources: res.sources,
          webSearchCount: res.webSearchCount,
          refused: res.refused,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err instanceof Error ? err.message : 'The analyst request failed.', error: true },
      ]);
    } finally {
      setAsking(false);
      inputRef.current?.focus();
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  const onInputKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  const runAssessment = async () => {
    setAssessing(true);
    setAssessError(null);
    try {
      setAssessment(await api.assessPatterns(caseId, webResearch));
    } catch (err) {
      setAssessError(err instanceof Error ? err.message : 'Assessment failed');
    } finally {
      setAssessing(false);
    }
  };

  const askAbout = (match: PatternMatch) => {
    setTab('ask');
    setInput(
      `Explain the "${match.name}" assessment (${VERDICT_LABEL[match.verdict].toLowerCase()}) in detail: ` +
        'walk through the evidence transaction by transaction, and tell me exactly what to collect to confirm or rule it out.',
    );
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const disabled = status != null && !status.enabled;

  return createPortal(
    <div className="analyst-backdrop" hidden={!open} onClick={onClose}>
      <aside
        className="analyst-panel"
        role="dialog"
        aria-modal="true"
        aria-label="AI analyst"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="analyst-header">
          <div>
            <strong>AI analyst</strong>
            {status?.model && <span className="analyst-model">{status.model}</span>}
          </div>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="analyst-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'ask'} className={tab === 'ask' ? 'active' : ''} onClick={() => setTab('ask')}>
            Ask
          </button>
          <button
            role="tab"
            aria-selected={tab === 'patterns'}
            className={tab === 'patterns' ? 'active' : ''}
            onClick={() => setTab('patterns')}
          >
            Pattern match
          </button>
          <label className="analyst-toggle" title={status?.webResearchAvailable ? '' : 'Not available for this provider'}>
            <input
              type="checkbox"
              checked={webResearch}
              disabled={!status?.webResearchAvailable}
              onChange={(e) => setWebResearch(e.target.checked)}
            />
            Web research
          </label>
        </div>

        {statusError && <div className="analyst-notice analyst-notice-error">{statusError}</div>}
        {disabled && (
          <div className="analyst-notice analyst-notice-error">
            The AI analyst is disabled on this deployment (ANALYST_LLM_PROVIDER=none).
          </div>
        )}
        {status?.externalEgress && (
          <div className="analyst-notice">
            Case data (addresses, transfers, labels and notes) is sent to <strong>{status.provider}</strong> for
            analysis.{webResearch && ' Web searches run on the provider’s servers.'}
          </div>
        )}

        {tab === 'ask' ? (
          <>
            <div className="analyst-thread" ref={threadRef}>
              {messages.length === 0 && (
                <div className="analyst-empty">
                  <p>
                    Ask anything about this case. Answers are grounded in the traced transfers, subjects, labels and
                    notes, and say clearly what data is missing.
                  </p>
                  <div className="analyst-suggestions">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button key={q} onClick={() => send(q)} disabled={asking || disabled}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} className={`analyst-msg analyst-msg-${m.role}${m.error ? ' analyst-msg-error' : ''}`}>
                  {m.role === 'assistant' && !m.error ? <Markdown text={m.content} /> : <p>{m.content}</p>}
                  {m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
                  {m.role === 'assistant' && !m.error && (m.webSearchCount ?? 0) > 0 && (
                    <div className="analyst-meta">{m.webSearchCount} web search(es) run</div>
                  )}
                </div>
              ))}

              {asking && (
                <div className="analyst-msg analyst-msg-assistant analyst-thinking">
                  Analysing the case{webResearch ? ' and researching' : ''}… this can take a minute.
                </div>
              )}
            </div>

            {dataGaps.length > 0 && (
              <details className="analyst-gaps">
                <summary>Known data gaps ({dataGaps.length})</summary>
                <ul>
                  {dataGaps.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </details>
            )}

            <form className="analyst-input" onSubmit={onSubmit}>
              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onInputKey}
                placeholder="Ask about flows, leads, counterparties… (Enter to send, Shift+Enter for a new line)"
                disabled={disabled}
              />
              <button className="primary" type="submit" disabled={asking || !input.trim() || disabled}>
                {asking ? '…' : 'Send'}
              </button>
            </form>
          </>
        ) : (
          <div className="analyst-thread">
            <div className="analyst-pattern-intro">
              <p>
                Compares this case against a library of known crypto attack and laundering typologies, such as peel
                chains, mixers, bridge hopping, drainers, pig-butchering and exchange cash-out
                {webResearch ? ', and researches recent incidents on the web' : ''}.
              </p>
              <button className="primary" onClick={runAssessment} disabled={assessing || disabled}>
                {assessing ? 'Assessing… (up to a few minutes)' : assessment ? 'Re-run assessment' : 'Run pattern assessment'}
              </button>
            </div>

            {assessError && <div className="analyst-notice analyst-notice-error">{assessError}</div>}
            {assessment && <AssessmentView assessment={assessment} onAskAbout={askAbout} />}
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

function Sources({ sources }: { sources: WebSource[] }) {
  return (
    <div className="analyst-sources">
      <div className="analyst-sources-title">Sources</div>
      <ol>
        {sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer noopener">
              {s.title || s.url}
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AssessmentView({
  assessment,
  onAskAbout,
}: {
  assessment: PatternAssessment;
  onAskAbout: (m: PatternMatch) => void;
}) {
  const sorted = [...assessment.matches].sort(
    (a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) || b.confidence - a.confidence,
  );
  const shown = sorted.filter((m) => m.verdict === 'strong' || m.verdict === 'moderate' || m.verdict === 'weak');
  const rest = sorted.filter((m) => !shown.includes(m));

  return (
    <div className="analyst-assessment">
      <section>
        <h4>Summary</h4>
        <p>{assessment.overallSummary}</p>
        <div className="analyst-meta">
          {assessment.stats.transfers} transfers · {assessment.stats.addresses} addresses · {assessment.stats.flagged}{' '}
          flagged
          {assessment.webSearchCount > 0 && ` · ${assessment.webSearchCount} web search(es)`} · {assessment.model}
        </div>
      </section>

      {shown.length === 0 && <p className="dossier-empty">No typology matched even weakly.</p>}
      {shown.map((m) => (
        <PatternCard key={`${m.typologyId}-${m.name}`} match={m} onAskAbout={onAskAbout} />
      ))}

      {rest.length > 0 && (
        <details className="analyst-rest">
          <summary>
            {rest.length} pattern(s) not observed or not assessable with this data
          </summary>
          {rest.map((m) => (
            <PatternCard key={`${m.typologyId}-${m.name}`} match={m} onAskAbout={onAskAbout} />
          ))}
        </details>
      )}

      {assessment.recommendedNextSteps.length > 0 && (
        <section>
          <h4>Recommended next steps</h4>
          <ol>
            {assessment.recommendedNextSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>
      )}

      {assessment.dataGaps.length > 0 && (
        <section>
          <h4>What’s missing</h4>
          <ul>
            {assessment.dataGaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </section>
      )}

      {assessment.sources.length > 0 && <Sources sources={assessment.sources} />}
    </div>
  );
}

function PatternCard({ match, onAskAbout }: { match: PatternMatch; onAskAbout: (m: PatternMatch) => void }) {
  return (
    <div className={`pattern-card pattern-${match.verdict}`}>
      <div className="pattern-card-head">
        <strong>{match.name}</strong>
        <span className={`pattern-badge pattern-badge-${match.verdict}`}>
          {VERDICT_LABEL[match.verdict]} · {Math.round(match.confidence * 100)}%
        </span>
      </div>
      {match.evidence.length > 0 && (
        <>
          <div className="pattern-label">Evidence in the case</div>
          <ul>
            {match.evidence.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </>
      )}
      {match.missingData.length > 0 && (
        <>
          <div className="pattern-label">Missing to confirm</div>
          <ul>
            {match.missingData.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </>
      )}
      {match.references.length > 0 && (
        <div className="pattern-refs">
          {match.references.map((r) => (
            <a key={r.url} href={r.url} target="_blank" rel="noreferrer noopener">
              {r.title || r.url}
            </a>
          ))}
        </div>
      )}
      <button className="ghost pattern-ask" onClick={() => onAskAbout(match)}>
        Ask about this →
      </button>
    </div>
  );
}
