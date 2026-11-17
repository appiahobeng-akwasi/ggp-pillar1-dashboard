// Decision 131: the word "pathway" ("parcours" in French) lights up under the pointer. The word
// comes from the text catalogues as plain text, so this wraps each one it finds in a span that
// motion.css styles. Nothing depends on it: without JavaScript the text is simply not lit.
const WORD = /\b(pathways?|parcours)\b/i;
const SKIP = 'script, style, select, textarea, title, svg, [contenteditable]';

const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
const found: Text[] = [];
for (let node = walker.nextNode(); node; node = walker.nextNode()) {
  if (WORD.test(node.nodeValue ?? '') && !node.parentElement?.closest(SKIP)) found.push(node as Text);
}
for (const node of found) {
  let rest: Text | null = node;
  for (let match = WORD.exec(rest.data); match; match = rest ? WORD.exec(rest.data) : null) {
    const word: Text = rest.splitText(match.index);
    rest = word.splitText(match[0].length);
    const span = document.createElement('span');
    span.className = 'pw';
    word.replaceWith(span);
    span.append(word);
  }
}
