import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The owner's phone, 1 Dec 2026: inside ghostchat.tech/reader, Ask Pip with "_OceanofPDF.com_Confidential_-_John_nolan.pdf"
// open was shifted left and cut off. The title block in the chat's header is a flex item, and a flex item never shrinks
// below its content unless it has min-width:0, so the long file name (one line, no spaces) pushed the panel wider than
// the screen. With min-width:0 the name is shortened with "…" instead.
test('Ask Pip header: the title block may shrink, so a long file name is shortened instead of widening the panel', () => {
  const css = readFileSync('src/components/pip-chat.css', 'utf8');
  const rule = css.match(/\.pip-chat-head > div\s*\{([^}]*)\}/);
  assert.ok(rule, '.pip-chat-head > div rule is missing');
  assert.match(rule[1], /min-width:\s*0/, '.pip-chat-head > div needs min-width: 0');
  const doc = css.match(/\.pip-chat-doc\s*\{([^}]*)\}/);
  assert.ok(doc, '.pip-chat-doc rule is missing');
  for (const want of [/overflow:\s*hidden/, /text-overflow:\s*ellipsis/, /white-space:\s*nowrap/]) {
    assert.match(doc[1], want, `.pip-chat-doc must keep ${want}`);
  }
});

// Review, 2 Dec 2026: a question or answer with a long link (no spaces) ran out of its bubble and made the chat slide
// sideways on a 390 px phone. The bubbles must break such words.
test('Ask Pip bubbles break long words and links instead of running out of the bubble', () => {
  const css = readFileSync('src/components/pip-chat.css', 'utf8');
  const bubble = css.match(/\.chat-bubble\s*\{([^}]*)\}/);
  assert.ok(bubble, '.chat-bubble rule is missing');
  assert.match(bubble[1], /overflow-wrap:\s*anywhere/, '.chat-bubble needs overflow-wrap: anywhere');
});
