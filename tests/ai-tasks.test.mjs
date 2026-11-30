// What Pip's AI can do (src/lib/ai-tasks.ts), and which tasks are free (the owner, 29 Nov 2026: 10 free light
// questions a day; heavy tasks use the Ghost Chat balance, or give a short free preview without it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, LIGHT_TASKS, taskFor } from '../src/lib/ai-tasks.ts';

test('the light (free) tasks are exactly the ones Ghost Chat treats as light', () => {
  assert.deepEqual([...LIGHT_TASKS].sort(), ['ask', 'explain', 'hard-words', 'my-language', 'simple']);
});

test('the actions include the new reading helpers, each with its own instructions', () => {
  const ids = ACTIONS.map((a) => a.id);
  for (const id of ['simple', 'my-language', 'hard-words', 'deadlines', 'duties', 'reply', 'flashcards', 'quiz', 'study-guide', 'outline', 'translate', 'key-info']) assert.ok(ids.includes(id), id);
  for (const a of ACTIONS) assert.ok(a.label && a.prompt.length > 20, a.id);
  for (const a of ACTIONS.filter((x) => x.language)) assert.match(a.prompt, /\{language\}/, a.id);
});

test('an action is found by its id, light or heavy as Ghost Chat decides', () => {
  assert.equal(taskFor('simple').light, true);
  assert.equal(taskFor('flashcards').light, false);
  assert.equal(taskFor('nope'), undefined);
});
