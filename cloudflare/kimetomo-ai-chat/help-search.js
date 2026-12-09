import { KNOWLEDGE_REVISION } from './knowledge.js';

export const HELP_SEARCH_INSTRUCTION = `
公開ガイドや規約で確認できそうなキメ友の使い方・ルールについて、上の資料だけでは答えられないときは「HELP_SEARCH: 検索語」の1行だけを返してください。検索語は機能名と操作を表す一般的な日本語で60文字以内にし、人名、地名、連絡先、識別子、会話の引用は入れないでください。雑談、個別のアカウント確認、通報や個人的な相談にはこの形式を使わないでください。`;

export const HELP_UNAVAILABLE = 'その質問に答えられる案内を確認できませんでした。使い方ガイドを見るか、運営へお問い合わせください。';

export async function searchHelp(binding, query, revision = KNOWLEDGE_REVISION) {
  if (!binding || !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}a-zー・ ]{2,60}$/iu.test(query)) return [];
  const sources = {
    [`guide-${revision}.md`]: { title: 'キメ友の使い方ガイド', url: 'https://kimetomo.com/guide.html' },
    [`terms-${revision}.md`]: { title: 'キメ友の利用規約', url: 'https://kimetomo.com/terms.html' },
  };
  let timeout;
  try {
    const result = await Promise.race([
      binding.search({
        query,
        ai_search_options: {
          retrieval: { retrieval_type: 'vector', max_num_results: 4, filters: { filename: { $in: Object.keys(sources) } } },
          query_rewrite: { enabled: false },
          cache: { enabled: false },
        },
      }),
      new Promise(resolve => { timeout = setTimeout(() => resolve(null), 2500); }),
    ]);
    if (!Array.isArray(result?.chunks)) return [];
    return result.chunks.slice(0, 4).flatMap(chunk => {
      const key = chunk?.item?.key;
      return Object.hasOwn(sources, key) && typeof chunk.text === 'string' && chunk.text.trim()
        ? [{ source: sources[key], text: chunk.text.slice(0, 2200) }]
        : [];
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
