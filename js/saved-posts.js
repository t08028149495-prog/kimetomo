(() => {
  const table = 'kimetomo_saved_posts';
  const normalize = text => text.normalize('NFKC').toLowerCase();
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;

  function query(message) {
    const command = /保存した[、,\s]*(.*)投稿(?:を)?(?:もう一度)?(?:探して|開いて|見せて|見たい|ある|一覧)?[。！!？?]*$/u.exec(message.trim());
    return command?.[1].replace(/^[「『]|[」』]$/g, '').replace(/(?:の話)?の$/u, '').trim();
  }

  function broadcast(owner, postId, saved) {
    for (const control of document.querySelectorAll('[data-saved-post-id]')) {
      if (control.dataset.savedPostId === postId && control.dataset.savedPostOwner === owner) {
        control.dispatchEvent(new CustomEvent('km-saved-state', { detail: saved }));
      }
    }
  }

  async function remove(client, owner, postId) {
    const { error } = await client.from(table).delete().eq('user_id', owner).eq('post_id', postId);
    if (error) throw error;
    broadcast(owner, postId, false);
  }

  function button(postId, owner, client, saved) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'ghost';
    const paint = value => {
      saved = value;
      control.textContent = saved ? '保存済み' : '保存';
      control.setAttribute('aria-pressed', String(saved));
      control.title = saved ? '投稿の保存を外す' : '自分用に投稿を保存';
    };
    paint(saved);
    control.addEventListener('click', async () => {
      if (window.current?.id !== owner) return;
      control.disabled = true;
      try {
        if (saved) {
          await remove(client, owner, postId);
          paint(false);
        } else {
          const { error } = await client.from(table).upsert({ user_id: owner, post_id: postId },
            { onConflict: 'user_id,post_id', ignoreDuplicates: true });
          if (error) throw error;
          paint(true);
          broadcast(owner, postId, true);
        }
      } catch {
        control.textContent = 'もう一度試す';
      } finally {
        control.disabled = false;
      }
    });
    control.dataset.savedPostId = postId;
    control.dataset.savedPostOwner = owner;
    control.addEventListener('km-saved-state', event => paint(event.detail));
    return control;
  }

  async function ids(client, owner, posts) {
    if (!posts.length) return new Set();
    const { data, error } = await client.from(table).select('post_id').eq('user_id', owner).in('post_id', posts);
    if (error) throw error;
    return new Set(data.map(row => row.post_id));
  }

  async function find(client, owner, phrase) {
    const text = normalize(phrase);
    const words = segmenter ? [...segmenter.segment(text)].filter(part => part.isWordLike).map(part => part.segment) : text.split(/\s+/);
    const terms = [...new Set(words.filter(word => Array.from(word).length > 1 && !/^(できる|こと|ところ|もう|一度|たい)$/u.test(word)))];
    const score = body => {
      if (!text) return 1;
      const value = normalize(body);
      if (value.includes(text)) return 100;
      const matched = terms.filter(word => value.includes(word));
      return matched.length >= Math.max(1, Math.ceil(terms.length / 2)) ? matched.length : 0;
    };
    const matches = [];
    const timestamp = new Date().toISOString();
    for (let from = 0; ; from += 100) {
      const { data, error } = await client.from(table)
        .select('post:kimetomo_timeline_posts!inner(id,body,author_id,expires_at)')
        .eq('user_id', owner).or('expires_at.is.null,expires_at.gt.' + timestamp, { referencedTable: 'post' })
        .order('saved_at', { ascending: false }).order('post_id').range(from, from + 99);
      if (error) throw error;
      if (window.current?.id !== owner) return [];
      for (const { post } of data) {
        if (!post || window.kmIsBlocked?.(post.author_id) || window.kmIsMuted?.(post.author_id)) continue;
        const rank = score(post.body);
        if (rank) matches.push({ post, rank });
      }
      if (data.length < 100 || (!text && matches.length >= 30)) break;
    }
    return matches.sort((a, b) => b.rank - a.rank).slice(0, text ? 8 : 30).map(item => item.post);
  }

  window.kmSavedPosts = { button, ids, find, query, remove };
})();
