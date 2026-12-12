import { readFileSync } from 'node:fs';
import { buildPageMap, formatPageMap, searchLines } from '../../src/browser/page-map.ts';
import { expect, test } from './fixtures.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');

test('outlines interactive elements with stable refs', async ({ context, llm }) => {
  llm.setPage('/shop', shop);
  const page = await context.newPage();
  await page.goto(`${llm.url}/shop`);

  const map = await page.evaluate(buildPageMap, {
    filter: 'interactive' as const,
    maxChars: 10_000,
  });
  const text = formatPageMap(map);
  expect(text).toContain('Page: Otter Supplies');
  expect(map.lines).toEqual([
    '[e1] link "Home" href=/',
    '[e2] link "About us" href=/about',
    'heading 1 "Otter Supplies"',
    '[e3] searchbox "Search products"',
    '[e4] checkbox "In stock only" checked',
    '[e5] combobox "Sort by" selected="Rating" options=["Price", "Rating"]',
    '[e6] textbox "Password" value=(hidden)',
    '[e7] button "Search"',
    '[e8] button "Add smooth river rock to cart"',
    '[e9] button "Sold out" disabled',
  ]);

  // Refs stay the same on the next call, and "all" adds text and images.
  const all = await page.evaluate(buildPageMap, { filter: 'all' as const, maxChars: 10_000 });
  expect(all.lines).toContain('[e8] button "Add smooth river rock to cart"');
  expect(all.lines).toContain('text "Hand-picked rocks for cracking shellfish."');
  expect(all.lines).toContain('img "An otter holding a rock"');
  expect(all.lines.join('\n')).not.toContain('Hidden button');

  expect(searchLines(all.lines, 'add river rock cart')[0]).toBe(
    '[e8] button "Add smooth river rock to cart"',
  );

  const small = await page.evaluate(buildPageMap, { filter: 'interactive' as const, maxChars: 60 });
  expect(small.truncated).toBe(true);
  expect(formatPageMap(small)).toContain('Outline cut to fit');
});

test('names a field by its label without the text of controls inside the label', async ({
  context,
  llm,
}) => {
  llm.setPage(
    '/nested',
    `<!doctype html><title>Nested</title>
    <label>Topic <select><option>General</option><option>Orders</option></select></label>
    <label>Note <textarea>hello</textarea></label>`,
  );
  const page = await context.newPage();
  await page.goto(`${llm.url}/nested`);
  const map = await page.evaluate(buildPageMap, {
    filter: 'interactive' as const,
    maxChars: 10_000,
  });
  expect(map.lines).toEqual([
    '[e1] combobox "Topic" selected="General" options=["General", "Orders"]',
    '[e2] textbox "Note" value="hello"',
  ]);
});
