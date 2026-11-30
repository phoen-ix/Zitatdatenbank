/** Types an element's text out, a character at a time, behind a blinking cursor (the animated
 * themes). The whole text stays in the page from the start, the part not yet typed transparent: a
 * screen reader, the page search and a copy all get the full quote at once. Does nothing when the
 * visitor wants less motion, has paused it, or the text is long. */
export interface Typing {
  /** Milliseconds per character; 0 = off. */
  speed: number;
  cursor: string;
  /** Rest after a space, a comma and a full stop (the typewriter). */
  pauses: boolean;
}

const LONGEST = 600;

export function typing(node: HTMLElement, options: Typing) {
  if (!options.speed || document.documentElement.dataset.motion === 'off') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  const length = texts.reduce((sum, text) => sum + text.data.length, 0);
  if (!length || length > LONGEST) return;

  // Each run of text becomes: [typed so far][cursor][span.typing-rest: not yet typed].
  const runs = texts.map((text) => {
    const rest = document.createElement('span');
    rest.className = 'typing-rest';
    const typed = document.createTextNode('');
    text.replaceWith(typed, rest);
    rest.append(text);
    return { typed, rest, text };
  });
  const cursor = document.createElement('span');
  cursor.className = 'typing-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.textContent = options.cursor;

  let timer: ReturnType<typeof setTimeout>;
  let current = 0;

  function finish(keepCursor: boolean): void {
    clearTimeout(timer);
    for (const { typed, rest, text } of runs) {
      typed.data += text.data;
      rest.remove();
    }
    node.normalize();
    if (keepCursor) timer = setTimeout(() => cursor.remove(), 2000);
    else cursor.remove();
  }

  function step(): void {
    while (current < runs.length && !runs[current]!.text.data) current++;
    if (current === runs.length) {
      finish(true);
      return;
    }
    const { typed, rest, text } = runs[current]!;
    const character = text.data.charAt(0);
    text.data = text.data.slice(1);
    typed.data += character;
    rest.before(cursor);
    const rests = options.pauses && ' ,.'.includes(character) ? options.speed * 2 : 0;
    timer = setTimeout(step, options.speed + rests + Math.random() * options.speed * 0.5);
  }

  timer = setTimeout(step, 300);
  return { destroy: () => finish(false) };
}
