// Example skills added on first run. They show the format and can be edited
// or deleted. They are "only when I type it", so they don't add anything to
// conversations until the user asks for them.
import type { SkillDraft } from './format.ts';

export const STARTER_SKILLS: SkillDraft[] = [
  {
    name: 'my-tone',
    description: 'Write or rewrite text in my voice: plain, friendly and short',
    manualOnly: true,
    instructions: `When you write or rewrite text for me:

- Use short sentences and everyday words.
- Be friendly but direct; get to the point in the first sentence.
- Prefer active voice. Leave out filler like "I hope this finds you well".
- Keep my meaning. Don't add promises, facts or dates I didn't give you.
- If the request is unclear, write one version and say what you assumed.

This is an example skill. Edit it to describe how you write, or delete it.`,
    files: [],
  },
  {
    name: 'careful-forms',
    description: 'Fill in a web form carefully, checking each field before anything is sent',
    manualOnly: true,
    instructions: `Use this in browse mode when filling in a form for me.

1. Read the whole form first (read_page) and list the fields you will fill.
2. Use only the information I gave you. If a required field needs something
   I didn't give, stop and ask; don't invent names, numbers or addresses.
3. Fill the fields, then read the page again and check each value.
4. Don't press the final submit, send or pay button. Tell me the form is
   ready and summarize what you entered, so I can check and send it.

This is an example skill. Edit it or delete it.`,
    files: [],
  },
  {
    name: 'table',
    description: 'Turn a list of items on a page or in a file into a Markdown table',
    manualOnly: true,
    instructions: `Turn the items I point at (a product list, search results, a file I
attached) into one Markdown table.

- One row per item, in the order they appear.
- Pick the columns from what the items have in common. Name, price and a
  link are common; see reference/example.md for the layout.
- Leave a cell empty when an item has no value for that column; never guess.
- After the table, say how many items there are and if any were left out.

This is an example skill with a reference file. Edit it or delete it.`,
    files: [
      {
        path: 'reference/example.md',
        content: `# Example table

| Name        | Price  | In stock | Link                         |
| ----------- | ------ | -------- | ---------------------------- |
| River stone | $4.00  | Yes      | https://example.com/river    |
| Flat slate  | $12.00 | No       | https://example.com/slate    |

2 items. None left out.
`,
      },
    ],
  },
];
