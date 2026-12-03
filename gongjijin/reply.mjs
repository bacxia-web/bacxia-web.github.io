import { answerQuestion } from './engine.mjs';
import { answerEndpoint } from './runtime.mjs';
import { refreshPolicyDocuments } from './policies.mjs';

export async function replyToQuestion(question, history = [], options = {}) {
  await refreshPolicyDocuments();
  const local = answerQuestion(question, history, options);
  if (!answerEndpoint || !local.canUseModel) return local;

  try {
    const response = await fetch(answerEndpoint, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        mode: options.mode === 'agent' ? 'agent' : 'citizen',
        history: history.filter(m => m.role === 'user').slice(-5).map(m => ({
          role: 'user', content: String(m.content ?? m.text ?? '').slice(0, 1200),
        })),
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return local;
    const reply = await response.json();
    if (typeof reply.text === 'string' && reply.text && Array.isArray(reply.sources)) return reply;
  } catch {
    // 即使模型服务离线，同一份政策与计算规则仍能给出答案。
  }
  return local;
}
