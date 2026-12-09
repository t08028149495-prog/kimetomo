const pages = [
  { name: 'guide', url: 'https://kimetomo.com/guide.html', probe: '通知 プッシュ通知' },
  { name: 'terms', url: 'https://kimetomo.com/terms.html', probe: '著作権の侵害 無断で載せる' },
];

async function readPage(page) {
  const response = await fetch(page.url, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) throw new Error('Public page unavailable');
  const html = await response.text();
  const main = html.length < 250000 ? html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] : null;
  if (!main) throw new Error('Public page content missing');
  const stripped = await new HTMLRewriter()
    .on('script,style,noscript,template,[hidden]', { element(node) { node.remove(); } })
    .on('p,li,h1,h2,h3,summary,br', { element(node) { node.before('\n'); } })
    .transform(new Response(main)).text();
  let text = '';
  await new HTMLRewriter().onDocument({ text(chunk) { text += chunk.text; } })
    .transform(new Response(stripped)).arrayBuffer();
  text = text.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  if (text.length < 600 || text.length > 24000 || !text.includes('キメ友')) throw new Error('Unexpected public page content');
  return { source: page.url, text };
}

export async function refreshKnowledge(index, previous) {
  const docs = await Promise.all(pages.map(readPage));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(docs)));
  const revision = Array.from(new Uint8Array(digest).slice(0, 12), byte => byte.toString(16).padStart(2, '0')).join('');
  if (revision === previous) return;
  for (const [i, page] of pages.entries()) {
    const key = `${page.name}-${revision}.md`;
    const { result } = await index.items.list({ search: key, source: 'builtin' });
    const item = result.find(entry => entry.key === key);
    if (!item) {
      await index.items.upload(key, docs[i].text);
      return;
    }
    if (item.status === 'error') {
      await index.items.delete(item.id);
      await index.items.upload(key, docs[i].text);
      return;
    }
  }
  for (const page of pages) {
    const key = `${page.name}-${revision}.md`;
    const result = await index.search({
      query: page.probe,
      ai_search_options: {
        retrieval: { retrieval_type: 'vector', max_num_results: 1, match_threshold: 0, filters: { filename: key } },
        query_rewrite: { enabled: false },
        cache: { enabled: false },
      },
    });
    if (!result.chunks?.some(chunk => chunk.item?.key === key && chunk.text)) return;
  }
  return { revision, docs };
}
