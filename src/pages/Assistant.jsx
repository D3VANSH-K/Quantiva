import { useState } from 'react';
import { Link } from 'react-router';

import { Swatch } from '../components/Layer';
import OwnerHint from '../components/OwnerHint';
import { Title } from '../components/Page';
import Table from '../components/Table';
import { useApp, useData } from '../context/data';
import {
  clearChatHistory,
  getGeminiKey,
  loadChatHistory,
  saveChatHistory,
  setGeminiKey,
} from '../engine/assistant';
import { api } from '../lib/api';

function useSuggestions() {
  const { data } = useData('/overview');
  const category = data?.layers?.[0]?.name;
  return [
    'What should I reorder this week?',
    'Forecast the next 14 days',
    'Which month sold the most?',
    category ? `What sells best in ${category}?` : 'What sells best?',
    'Who are my biggest customers?',
    'Show products with stock less than 20',
  ];
}

export default function Assistant() {
  const { shop, user, isAdmin } = useApp();
  const suggestions = useSuggestions();
  const [text, setText] = useState('');
  const [history, setHistory] = useState(() => loadChatHistory(user?.email, shop.id));
  const [waiting, setWaiting] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [keyInput, setKeyInput] = useState(() => getGeminiKey());
  const [hasKey, setHasKey] = useState(() => Boolean(getGeminiKey()));

  const askedSet = new Set(history.map((h) => h.question));
  const left = suggestions.filter((q) => !askedSet.has(q));

  const ask = async (question) => {
    const clean = question.trim();
    if (!clean) return;
    setWaiting(true);
    const pending = [...history, { id: Date.now(), question: clean, answer: null }];
    setHistory(pending);
    scrollTo({ top: 0 });
    let answer;
    try {
      answer = await api.post('/assistant', { question: clean });
    } catch (error) {
      answer = { text: error.message, rows: [] };
    }
    const done = [...history, { id: Date.now(), question: clean, answer }].slice(-30);
    setHistory(done);
    saveChatHistory(user?.email, shop.id, done);
    setWaiting(false);
  };

  const submit = (event) => {
    event.preventDefault();
    const question = text.trim();
    if (!question || waiting) return;
    setText('');
    ask(question[0].toUpperCase() + question.slice(1));
  };

  const clear = () => {
    setHistory([]);
    clearChatHistory(user?.email, shop.id);
  };

  const saveKey = (e) => {
    e.preventDefault();
    setGeminiKey(keyInput);
    setHasKey(Boolean(keyInput.trim()));
    setShowKey(false);
  };

  const latest = history[history.length - 1];
  const earlier = history.slice(0, -1).reverse();

  return (
    <>
      <Title>Assistant</Title>
      <div className="assistant">
        <aside className="arrive">
          {left.length > 0 && <p className="quiet">{latest ? 'Ask next' : 'Try one of these'}</p>}
          {left.map((question) => (
            <button key={question} className="text-btn" onClick={() => ask(question)}>
              {question}
            </button>
          ))}
          <hr style={{ border: 0, borderTop: '1px solid var(--rule)', margin: '8px 0' }} />
          <button
            className="quiet text-btn"
            style={{ fontSize: 15 }}
            onClick={() => setShowKey((v) => !v)}
          >
            {hasKey ? 'Gemini connected (edit key)' : 'Connect Gemini key (optional)'}
          </button>
          {showKey && (
            <form onSubmit={saveKey} style={{ display: 'grid', gap: 8 }}>
              <input
                type="password"
                placeholder="Paste Gemini API key"
                aria-label="Gemini API key"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1.5px solid var(--rule)',
                  background: 'var(--pop)',
                  fontSize: 14,
                }}
              />
              <button className="btn-line" style={{ height: 36, fontSize: 14 }}>
                {keyInput.trim() ? 'Save on this device' : 'Disconnect'}
              </button>
            </form>
          )}
          {history.length > 0 && (
            <button className="quiet text-btn" style={{ fontSize: 15 }} onClick={clear}>
              Clear chat ({history.length})
            </button>
          )}
        </aside>
        <section aria-live="polite">
          <h1 className="arrive" key={`q-${latest?.id || 'start'}`} tabIndex={-1}>
            {latest?.question ?? 'What do you want to know?'}
          </h1>
          {!latest && (
            <p className="answer arrive late-1">
              Ask about stock, sales, customers, or forecasts. Answers come directly from your shop,
              and your chat history stays private on this device.
            </p>
          )}
          {isAdmin && !hasKey && (
            <OwnerHint id="assistant-gemini">
              Want smoother, more natural phrasing? Add your own free Gemini API key in the sidebar
              (numbers always come from your shop records).{' '}
              <button
                type="button"
                className="underlined"
                style={{ fontWeight: 600 }}
                onClick={() => setShowKey(true)}
              >
                Connect key
              </button>
            </OwnerHint>
          )}
          {latest && !latest.answer && (
            <p className="looking">
              Looking through your records
              <i style={{ background: 'var(--c0)' }} />
              <i style={{ background: 'var(--c1)' }} />
              <i style={{ background: 'var(--c2)' }} />
            </p>
          )}
          {latest?.answer && <Answer key={`a-${latest.id}`} answer={latest.answer} />}
          {earlier.length > 0 && (
            <div style={{ marginTop: 42, paddingTop: 22, borderTop: '1px solid var(--rule)' }}>
              <p className="quiet" style={{ marginBottom: 12, fontSize: 15 }}>
                Earlier in this chat
              </p>
              {earlier.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  style={{ padding: '10px 0', borderBottom: '1px solid var(--rule)' }}
                >
                  <p className="bold" style={{ fontSize: 16 }}>
                    {item.question}
                  </p>
                  <p className="quiet" style={{ fontSize: 15, marginTop: 2 }}>
                    {item.answer?.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <form className="ask-box" onSubmit={submit}>
        <input
          aria-label="Ask about your stock or sales"
          placeholder="Ask about stock, sales, or say hi"
          autoComplete="off"
          maxLength={300}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button className="btn-main" disabled={waiting}>
          Ask
        </button>
      </form>
    </>
  );
}

const IS_TEXT = new Set(['name', 'sku', 'category', 'supplier', 'product', 'customer', 'date']);
const heading = (column) => (column[0].toUpperCase() + column.slice(1)).replaceAll('_', ' ');

function Answer({ answer }) {
  const [explained, setExplained] = useState(false);
  return (
    <>
      <p className="answer arrive">{answer.text}</p>
      {answer.rows?.map((row, i) => (
        <div
          className="answer-row arrive"
          key={row.name + row.note + i}
          style={{ animationDelay: `${0.08 + i * 0.04}s` }}
        >
          <Swatch style={row.style} />
          <span className="fact-value">{row.name}</span>
          <span className="quiet note">{row.note}</span>
          <span className="right bold">{row.value}</span>
        </div>
      ))}
      {answer.table && (
        <div className="answer-table arrive">
          <Table
            label="What was found"
            columns={answer.table.columns.map(heading)}
            rows={answer.table.rows}
            text={answer.table.columns.flatMap((name, i) => (IS_TEXT.has(name) ? [i] : []))}
          />
        </div>
      )}
      <div className="answer-foot arrive">
        {answer.link && (
          <Link className="btn-line" to={answer.link.to}>
            {answer.link.label}
          </Link>
        )}
        {answer.how && (
          <button className="quiet link-btn" onClick={() => setExplained(!explained)}>
            How this was worked out
          </button>
        )}
      </div>
      {explained && answer.sql && <pre className="query">{answer.sql}</pre>}
      {explained && (
        <p className="quiet answer-how">
          {answer.how}
          {answer.understood_by === 'gemini' && ' Phrased smoothly using your Gemini key.'}
        </p>
      )}
    </>
  );
}
