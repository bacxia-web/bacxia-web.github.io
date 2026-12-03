import { answerQuestion } from './engine.mjs';
import { refreshPolicyDocuments } from './policies.mjs';
import * as runtime from './runtime.mjs';
import { resolveSemanticQuestion } from './semantic.mjs';
import { containsPrivateIdentifier } from './semantic-privacy.mjs';

export async function replyToQuestion(question, history = [], options = {}) {
  await refreshPolicyDocuments();
  const userTurns = history.filter(turn => turn?.role === 'user' && typeof turn.content === 'string');
  const ruleHistory = userTurns.map(turn => ({ role: 'user', content: turn.semanticQuestion || turn.content }));
  const local = answerQuestion(question, ruleHistory, options);
  if (!local.needsSemantic || !runtime.understandingEndpoint || question.length > 1200) return local;

  // Keep the original user wording as evidence. Derived facts and assistant answers stay on this device.
  const recent = userTurns.slice(-5).map(({content}) => ({role:'user', content}));
  if (containsPrivateIdentifier(question) || recent.some(turn => turn.content.length > 1200 || containsPrivateIdentifier(turn.content))) return local;

  try {
    const response = await fetch(runtime.understandingEndpoint, {
      method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, mode: options.mode === 'agent' ? 'agent' : 'citizen', history: recent }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return local;
    const parsed = await response.json();
    if (parsed?.model !== 'glm-5.3') return local;
    // A gateway can propose an interpretation, but only the local policy engine can produce a reply.
    return resolveSemanticQuestion(question, ruleHistory, options, parsed.understanding) || local;
  } catch {
    return local;
  }
}
