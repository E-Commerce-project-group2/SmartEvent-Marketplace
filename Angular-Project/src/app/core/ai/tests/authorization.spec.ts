// AI authorization tests. No AI server, no network: a stand-in model gateway scripts the replies.
// They prove the checks in front of the models and tools. They do NOT prove model behaviour, and they are
// browser-level checks (see docs/AUTHORIZATION.md), not server-side security.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Injector } from '@angular/core';
import { harness } from './harness.spec';
import { AiAuditService } from '../services/ai-audit.service';
import { AiAgentService } from '../services/ai-agent.service';
import type { AgentRun } from '../services/ai-agent.service';
import { AiGatewayService } from '../services/ai-gateway.service';
import { AiMemoryService } from '../services/ai-memory.service';
import { AiSecurityService } from '../services/ai-security.service';
import { AiError } from '../models/ai.models';
import type { AiContext, ChatMessage, ToolDefinition } from '../models/ai.models';

const ctx = (o: Partial<AiContext> = {}): AiContext => ({ userId: 'u1', role: 'customer', companyId: null, ...o });
const tool = (o: Partial<ToolDefinition> = {}, spy: { calls: number } = { calls: 0 }): ToolDefinition => ({
  name: 'look_up', description: 'x', parameters: { type: 'object', properties: {} }, roles: ['customer', 'company'], needsConfirm: false,
  execute: async () => { spy.calls++; return { data: { ok: true } }; }, ...o,
});

test('a tool needs the role and, when capabilities are present, the ai:use capability', () => {
  const security = new AiSecurityService();
  assert.equal(security.canUseTool(tool(), ctx()), true); // no capabilities (older caller): role only
  assert.equal(security.canUseTool(tool(), ctx({ capabilities: ['ai:use', 'catalog:browse'] })), true);
  assert.equal(security.canUseTool(tool(), ctx({ capabilities: ['catalog:browse'] })), false);
  assert.equal(security.canUseTool(tool(), ctx({ capabilities: [] })), false);
  assert.equal(security.canUseTool(tool({ roles: ['admin'] }), ctx({ capabilities: ['ai:use'] })), false); // wrong role
});

test('the assistant refuses accounts that are not active, before any model or tool is touched', async () => {
  const h = harness('customer');
  for (const status of ['suspended', 'rejected', 'pending']) {
    h.user.status = status;
    await assert.rejects(h.ai.chat('assistant', 'hello', { confirm: async () => true }), (e: unknown) => e instanceof AiError && e.code === 'input', status);
    await assert.rejects(h.ai.authorized(), (e: unknown) => e instanceof AiError && e.code === 'input', status);
    assert.throws(() => h.ai.context(), (e: unknown) => e instanceof AiError);
  }
});

test('the AI context comes from the authorization service and carries no uid, token or admin power', async () => {
  const h = harness('company');
  const c = await h.ai.authorized();
  assert.equal(c.userId, 'u1');
  assert.deepEqual(c.capabilities, ['ai:use']);
  const text = JSON.stringify(c);
  assert.ok(!/token|password|firebase|biometric|admin:/i.test(text), text);
});

test('conversations of another account are removed when the account changes or signs out', async () => {
  const h = harness('customer');
  const memory = h.injector.get(AiMemoryService);
  memory.append('u1', 'assistant', { role: 'user', content: 'my private question' });
  memory.append('u2', 'assistant', { role: 'user', content: 'someone else' });
  assert.equal(memory.history('u1', 'assistant').length, 1);
  await h.ai.authorized(); // account u1 is active: u2's saved conversation must go
  assert.equal(memory.history('u2', 'assistant').length, 0);
  assert.equal(memory.history('u1', 'assistant').length, 1);
  memory.keepOnly(''); // what signing out does
  assert.equal(memory.history('u1', 'assistant').length, 0);
});

// ---------- every tool call is authorized on its own ----------
function agent(replies: ChatMessage[]) {
  const queue = [...replies];
  const injector = Injector.create({
    providers: [
      { provide: AiGatewayService, useValue: { chat: async () => queue.shift() ?? { role: 'assistant', content: 'done' } } },
      { provide: AiSecurityService, useClass: AiSecurityService, deps: [] },
      { provide: AiAgentService, useClass: AiAgentService, deps: [] },
      { provide: AiAuditService, useValue: { record: () => undefined } },
    ],
  });
  return injector.get(AiAgentService);
}
const callsTool: ChatMessage = { role: 'assistant', content: '', tool_calls: [{ function: { name: 'look_up', arguments: {} } }] };
const run = (t: ToolDefinition, c: AiContext, extra: Partial<AgentRun> = {}): AgentRun => ({
  messages: [{ role: 'user', content: 'hi' }], tools: [t], ctx: c, confirm: async () => true, ...extra,
});

test('a tool runs when the account is still allowed', async () => {
  const spy = { calls: 0 };
  const reply = await agent([callsTool, { role: 'assistant', content: 'found it' }]).run(run(tool({}, spy), ctx({ capabilities: ['ai:use'] }), { revalidate: async () => true }));
  assert.equal(spy.calls, 1);
  assert.deepEqual(reply.toolsUsed, ['look_up']);
});

test('a tool is not offered or run for the wrong role or without ai:use', async () => {
  for (const [label, t, c] of [
    ['wrong role', tool({ roles: ['admin'] }), ctx({ capabilities: ['ai:use'] })],
    ['no ai:use', tool(), ctx({ capabilities: ['catalog:browse'] })],
  ] as const) {
    const spy = { calls: 0 };
    await agent([callsTool, { role: 'assistant', content: 'sorry' }]).run(run({ ...t, execute: async () => { spy.calls++; return { data: 1 }; } }, c));
    assert.equal(spy.calls, 0, label);
  }
});

test('an account that lost access while the model was thinking stops the run before the tool executes', async () => {
  const spy = { calls: 0 };
  await assert.rejects(
    agent([callsTool, { role: 'assistant', content: 'never reached' }]).run(run(tool({}, spy), ctx({ capabilities: ['ai:use'] }), { revalidate: async () => false })),
    (e: unknown) => e instanceof AiError && e.code === 'input',
  );
  assert.equal(spy.calls, 0);
});

test('a tool that asks for confirmation is not run when the user declines', async () => {
  const spy = { calls: 0 };
  await agent([callsTool, { role: 'assistant', content: 'ok, cancelled' }]).run(run(tool({ needsConfirm: true }, spy), ctx({ capabilities: ['ai:use'] }), { confirm: async () => false }));
  assert.equal(spy.calls, 0);
});
