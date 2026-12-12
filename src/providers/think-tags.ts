// Some servers return a model's thinking inline, wrapped in <think>...</think>
// tags in the answer text, instead of in a separate reasoning field. This
// splitter separates the two while text streams in, including tags that are
// split across chunks.

const OPEN = '<think>';
const CLOSE = '</think>';

export interface SplitText {
  reasoning: string;
  content: string;
}

export class ThinkTagSplitter {
  private inThink = false;
  private pending = '';
  private seenContent = false;

  push(text: string): SplitText {
    let input = this.pending + text;
    this.pending = '';
    const out: SplitText = { reasoning: '', content: '' };

    while (input.length > 0) {
      const tag = this.inThink ? CLOSE : OPEN;
      const at = input.indexOf(tag);
      if (at !== -1) {
        this.emit(out, input.slice(0, at));
        input = input.slice(at + tag.length);
        this.inThink = !this.inThink;
        continue;
      }
      // Hold back a suffix that could be the start of a tag.
      const keep = partialTagSuffix(input, tag);
      this.emit(out, input.slice(0, input.length - keep));
      this.pending = input.slice(input.length - keep);
      break;
    }
    return out;
  }

  /** Releases any held-back text at the end of the stream. */
  flush(): SplitText {
    const out: SplitText = { reasoning: '', content: '' };
    this.emit(out, this.pending);
    this.pending = '';
    return out;
  }

  private emit(out: SplitText, text: string) {
    if (!text) return;
    if (this.inThink) {
      out.reasoning += text;
    } else {
      // Drop the blank lines models put between </think> and the answer.
      const t = this.seenContent ? text : text.replace(/^\s+/, '');
      if (t) this.seenContent = true;
      out.content += t;
    }
  }
}

function partialTagSuffix(text: string, tag: string): number {
  for (let n = Math.min(tag.length - 1, text.length); n > 0; n--) {
    if (text.endsWith(tag.slice(0, n))) return n;
  }
  return 0;
}
