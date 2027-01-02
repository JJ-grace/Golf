// 排名、獎項、差點的規則，照 TY 2027-01-01 給的最新版 Excel（原檔/vba3.txt）。這個檔案不碰畫面，也不碰存檔，換資料庫時不用改。
(function (root) {
  const AWARD_BY_RANK = { 1: '冠軍', 2: '亞軍', 3: '季軍', 4: '殿軍', 5: '跳獎', 7: 'Lucky 7', 10: '跳獎', 15: '跳獎' };
  const BB_MIN = 9;                                   // 淨桿排名要有 9 人以上（連冠軍 10 人參加）才有 BB
  const TARGET = 72;                                  // 淨桿低於這個，差點再扣
  // 差點分五段：9 以下、10 到 18、19 到 26、27 到 34、35 以上。用這個月打球時的差點來分段。
  const band = (h) => (h <= 9 ? 0 : h <= 18 ? 1 : h <= 26 ? 2 : h <= 34 ? 3 : 4);
  const CUT_BY_RANK = { 1: [1, 2, 3, 4, 5], 2: [0, 1, 2, 3, 4], 3: [0, 0, 1, 2, 3], 4: [0, 0, 0, 1, 2], 5: [0, 0, 0, 0, 1] };
  const CUT_PER_STROKE = [2, 4, 6, 8, 10];            // 每低 1 桿扣幾個 0.1
  const HAND = [
    { key: 'near', name: '近洞獎', max: 5 },
    { key: 'eagle', name: '老鷹獎', max: 3 },
    { key: 'birdie', name: '博蒂獎', max: 6 },
  ];
  // 年度的月份。存的是民國年度（115），畫面上都寫西元的實際年月：115 年度從 2026 年開始，它的 1 月是 2027 年 1 月。
  // ranges：{ 115: [開始月, 結束月] }。沒設過的年度照前一個設過的；最早的用 9 月到隔年 8 月（115 年度的紙本成績單）。
  const AD = 1911, FIRST_RANGE = [9, 8];
  const good = (r) => Array.isArray(r) && r.length === 2 && r.every((n) => Number.isInteger(n) && n >= 1 && n <= 12);
  let ranges = {};
  const useRanges = (r) => { ranges = Object.fromEntries(Object.entries(r || {}).filter(([, x]) => good(x))); };
  const rawRange = (year) => ranges[Math.max(...Object.keys(ranges).map(Number).filter((y) => y <= year))] || FIRST_RANGE;
  const at = (calendar, month) => calendar * 12 + month - 1;                        // 西元年月變成一個數字，好比先後
  const textOf = (n) => Math.floor(n / 12) + ' 年 ' + (n % 12 + 1) + ' 月';
  // 一個年度頭尾兩個月。下一個年度提早開始的話，這個年度就到它的前一個月
  function spanOf(year) {
    const [from, to] = rawRange(Number(year)), first = at(Number(year) + AD, from), next = ranges[Number(year) + 1];
    const last = first + (to - from + 12) % 12;
    return { first, last: next ? Math.min(last, at(Number(year) + 1 + AD, next[0]) - 1) : last };
  }
  const spanText = ({ first, last }) => textOf(first) + (last === first ? '' : '到 ' + (Math.floor(first / 12) === Math.floor(last / 12) ? (last % 12 + 1) + ' 月' : textOf(last)));
  const rangeText = (year) => spanText(spanOf(year));
  const monthsOf = (year) => { const { first, last } = spanOf(year); return Array.from({ length: last - first + 1 }, (_, i) => (first + i) % 12 + 1); };

  const monthId = (year, month) => year + '-' + String(month).padStart(2, '0');
  const yearOf = (m) => Number(m.year) + AD + (Number(m.month) < rawRange(Number(m.year))[0] ? 1 : 0);
  const orderOf = (m) => at(yearOf(m), Number(m.month));
  const dateText = (m) => yearOf(m) + ' 年 ' + Number(m.month) + ' 月';

  // 要把一個年度改成從 from 月開始。已經有成績的月份都要留在原來的年月，所以有的月份不能選。
  // 回傳 { why }（不能選的原因），或 { ends, limit }（可以選的結束月份，每個是 { n, month, year, why }；limit 是為什麼不到 12 個月）
  function rangeChoices(months, year, from) {
    const used = Object.values(months).filter((m) => m.published || Object.keys(m.entries || {}).length).map((m) => ({ year: Number(m.year), n: orderOf(m) })).sort((a, b) => a.n - b.n);
    const mine = used.filter((m) => m.year === year), first = at(year + AD, from), stay = `要留在 ${year + AD} 年度裡。`;
    const other = used.filter((m) => m.year < year && m.n >= first).pop();
    if (other) return { why: `${textOf(other.n)}已經有成績，算在 ${other.year + AD} 年度裡。` };
    if (mine.length && mine[0].n < first) return { why: `${textOf(mine[0].n)}已經有成績，${stay}` };
    const top = mine.length ? mine[mine.length - 1].n : first;
    if (top > first + 11) return { why: `${textOf(top)}已經有成績，${stay}一個年度最多 12 個月。` };
    // 後面的年度已經有成績或設過月份的，不能蓋過去
    const next = Object.keys(ranges).map(Number).concat(used.map((m) => m.year)).filter((y) => y > year).sort((a, b) => a - b)[0];
    const edge = next ? spanOf(next).first - 1 : Infinity, stop = Math.min(first + 11, edge);
    const limit = stop < first + 11 ? `${next + AD} 年度從 ${textOf(edge + 1)}開始，這裡最多到 ${textOf(edge)}` : '';
    return { limit, ends: Array.from({ length: stop - first + 1 }, (_, i) => first + i).map((n) => ({ n, month: n % 12 + 1, year: Math.floor(n / 12), why: n < top ? `${textOf(top)}已經有成績，${stay}` : '' })) };
  }
  // 改好之後要存的 ranges。後面有成績的年度原本是跟著這個年度的，先把它們現在的月份記下來，才不會跟著變
  function withRange(months, year, from, to) {
    const out = { ...ranges };
    for (const m of Object.values(months)) if (Number(m.year) > year && (m.published || Object.keys(m.entries || {}).length)) out[m.year] = rawRange(Number(m.year));
    out[year] = [from, to];
    return out;
  }
  const tieKey = (g, h) => g + '-' + h;

  // 下次的差點。rank 0：總桿冠軍或 BB，不照名次扣，只看低於 72 桿的部分。
  function nextHandicap(h, net, rank) {
    const b = band(h);
    let tenths = (h - (CUT_BY_RANK[rank] || [0, 0, 0, 0, 0])[b]) * 10;
    if (net < TARGET) tenths -= (TARGET - net) * CUT_PER_STROKE[b];
    return Math.max(0, Math.round(tenths / 10)); // 每次扣的都是 0.2 的倍數，不會剛好落在 .5
  }

  // 新人的第一個差點（章程第 11、15 條）：前三次總桿平均減 72，乘 0.8，四捨五入。第三次當場就用，所以那次就排名。
  // 前三次照月份先後算，不看先打哪個月；有過差點、後來被改回 0 的人，從那之後重新算三次。
  // month：這次是哪個月；g：這次的總桿。還不滿三次是 0。
  const before = (months, pid, month) => Object.values(months)
    .filter((m) => orderOf(m) < orderOf(month) && (m.entries || {})[pid])
    .sort((a, b) => orderOf(a) - orderOf(b))
    .map((m) => ({ g: Number(m.entries[pid].g), h: Number(m.entries[pid].h), published: !!m.published }));
  const newGames = (months, pid, month) => { const list = before(months, pid, month); return list.slice(list.findLastIndex((x) => x.h) + 1).map((x) => x.g); };
  function firstHandicap(months, pid, month, g) {
    const three = [...newGames(months, pid, month), Number(g)].slice(0, 3);
    return three.length < 3 || !(Number(g) > 0) ? 0 : Math.max(1, Math.round((three[0] + three[1] + three[2] - 3 * TARGET) * 4 / 15));
  }
  // 沒有差點的人，這次該用多少：滿三次就算出來；前一次剛算出來、還沒公布的，沿用那一個
  function startHandicap(months, pid, month, g) {
    const last = before(months, pid, month).pop();
    return firstHandicap(months, pid, month, g) || (last && last.h && !last.published ? last.h : 0);
  }
  // 一個月改了之後，後面還沒公布的月份裡，哪些自動算出來的差點要跟著換。人工改過的和公布過的不動。
  // 回傳 { 月份 id: { 球員 id: 差點 } }
  function followFirst(months, month) {
    const was = months[month.id] || {}, now = { ...months, [month.id]: month }, out = {};
    const same = (pid) => JSON.stringify((was.entries || {})[pid]) === JSON.stringify((month.entries || {})[pid]);
    const pids = Object.keys({ ...was.entries, ...month.entries }).filter((pid) => !same(pid));
    const later = Object.values(months).filter((m) => !m.published && orderOf(m) > orderOf(month)).sort((a, b) => orderOf(a) - orderOf(b));
    for (const pid of pids) for (const m of later) {
      const e = (m.entries || {})[pid];
      if (!e || (Number(e.h) && Number(e.h) !== startHandicap(months, pid, m, e.g))) continue;
      const h = startHandicap(now, pid, m, e.g);
      if (h === Number(e.h)) continue;
      now[m.id] = { ...now[m.id], entries: { ...now[m.id].entries, [pid]: { ...e, h } } };
      (out[m.id] ||= {})[pid] = h;
    }
    return out;
  }

  // data: { entries: {id: {g 總桿, h 差點}}, ties: {'總桿-差點': [id 依年紀先後]}, hand: {near:[id], ...} }
  // barred: 這個年度已經拿過總桿冠軍的 id
  function computeMonth(data, barred) {
    barred = barred || new Set();
    const ties = data.ties || {};
    const came = Object.entries(data.entries || {})
      .map(([id, e]) => ({ id, g: Number(e.g), h: Number(e.h), net: Number(e.g) - Number(e.h) }))
      .filter((x) => x.g > 0 && Number.isFinite(x.net));
    // 差點 0 是還沒有差點的新人：只列出總桿，不排名、不能當總桿冠軍，也不算進 BB 的人數
    const unranked = came.filter((x) => !x.h).sort((a, b) => a.g - b.g).map(({ id, g }) => ({ id, g }));
    const list = came.filter((x) => x.h);

    // 總桿和差點都一樣才算完全同分（淨桿和差點都一樣時，總桿也一定一樣），所以一組只要比一次年紀。
    const byKey = {};
    for (const x of list) (byKey[tieKey(x.g, x.h)] ||= []).push(x);
    const groups = [];
    const ageRank = {};
    for (const [key, xs] of Object.entries(byKey)) {
      if (xs.length < 2) continue;
      const saved = Array.isArray(ties[key]) ? ties[key] : [];
      const ids = xs.map((x) => x.id);
      const solved = ids.every((id) => saved.includes(id));
      if (solved) ids.forEach((id) => { ageRank[id] = saved.indexOf(id); });
      groups.push({ key, g: xs[0].g, h: xs[0].h, ids, order: solved ? saved.filter((id) => ids.includes(id)) : null });
    }
    const byAge = (a, b) => (ageRank[a.id] ?? 0) - (ageRank[b.id] ?? 0);

    const gross = [...list].sort((a, b) => a.g - b.g || b.h - a.h || byAge(a, b));
    const champIndex = gross.findIndex((x) => !barred.has(x.id));
    const champion = champIndex < 0 ? null : gross[champIndex];
    const skipped = champIndex < 0 ? gross : gross.slice(0, champIndex); // 桿數更好但今年拿過的人

    const ranks = list.filter((x) => x !== champion)
      .sort((a, b) => a.net - b.net || a.h - b.h || byAge(a, b));
    const n = ranks.length;
    ranks.forEach((x, i) => {
      x.rank = i + 1;
      x.award = AWARD_BY_RANK[x.rank] || '';
      if (x.rank >= 10 && x.rank * 4 > list.length * 3) x.award = ''; // 章程：跳獎看當天有差點的人數，名次要在 3/4 以內（第 10 名要 14 人，第 15 名要 20 人）
      if (n >= BB_MIN && x.rank === n - 1) x.award = 'BB'; // 只拿 BB，原本那個名次的獎從缺
      x.next = nextHandicap(x.h, x.net, x.award === 'BB' ? 0 : x.rank);
    });

    if (champion) champion.next = nextHandicap(champion.h, champion.net, 0);

    const here = new Set(came.map((x) => x.id));
    const hand = {};
    for (const { key } of HAND) hand[key] = ((data.hand || {})[key] || []).filter((id) => here.has(id));
    return { count: list.length, champion, skipped, ranks, unranked, groups, unsolved: groups.filter((x) => !x.order), hand };
  }

  // 依月份先後算每個已公布的月份，冠軍不重複要看同年度較早的月份。
  // draft：把其中一個月換成還沒公布的內容來試算。
  function computeAll(months, draft) {
    const list = Object.values(months)
      .map((m) => (draft && m.id === draft.id ? { id: m.id, year: m.year, month: m.month, data: draft.data }
        : m.published ? { id: m.id, year: m.year, month: m.month, data: m.published } : null))
      .filter(Boolean)
      .sort((a, b) => orderOf(a) - orderOf(b));
    const won = {};
    const out = {};
    for (const m of list) {
      const barred = (won[m.year] ||= new Set());
      const result = computeMonth(m.data, barred);
      out[m.id] = { ...result, id: m.id, year: Number(m.year), month: Number(m.month) };
      if (result.champion) barred.add(result.champion.id);
    }
    return { byId: out, order: list.map((m) => m.id) };
  }

  // 有排名的人（總桿冠軍和淨桿名次），不含還沒有差點的
  const everyone = (r) => (r.champion ? [r.champion, ...r.ranks] : r.ranks);

  // 公布（data）或收回（data = null）一個月時，要存哪些東西：
  //   next     { 月份 id: { 球員 id: 下次差點 } }，跟著那個月的公布內容一起存，之後才知道當時換成多少
  //   hcp      { 球員 id: 新的目前差點 }
  //   entries  { 還沒公布的後面月份 id: { 球員 id: 新差點 } }，先打好的成績跟著換
  // 只有一個人最近一次打球的那個月會決定他目前的差點；後面月份打球時用過的差點不改。
  // 人工改過的目前差點，除非這次算出來的結果和上次公布時不同，不然不動。
  function plan(months, id, data, players) {
    const rest = { ...months, [id]: { ...months[id], published: data } };
    const after = computeAll(rest);
    const out = { next: {}, hcp: {}, entries: {} };
    for (const mid of after.order) {
      const next = Object.fromEntries(everyone(after.byId[mid]).map((x) => [x.id, x.next]));
      const had = months[mid].published && months[mid].published.next;
      if (mid === id || (had && Object.keys(next).some((k) => next[k] !== had[k]))) out.next[mid] = next;
    }
    const isFirst = (pid, e) => !!e && Number(e.h) > 0 && Number(e.h) === firstHandicap(months, pid, months[id], e.g); // 這次剛算出來的第一個差點
    const published = Object.values(months).filter((m) => m.published).sort((a, b) => orderOf(b) - orderOf(a));
    for (const p of Object.values(players)) {
      const was = published.find((m) => m.published.entries[p.id]);
      const nowId = [...after.order].reverse().find((mid) => rest[mid].published.entries[p.id]);
      const applied = was && was.published.next ? was.published.next[p.id] : null;
      const now = nowId && everyone(after.byId[nowId]).find((x) => x.id === p.id);
      let to = null;
      if (was && was.id === id && nowId !== id) { if (p.hcp === applied) to = isFirst(p.id, was.published.entries[p.id]) ? 0 : Number(was.published.entries[p.id].h); } // 改成沒來，或整個月收回
      else if (now && was && was.id === nowId && applied != null) { if (now.next !== applied) to = now.next; }
      else if (now && nowId === id && (now.next !== now.h || p.hcp === 0 || isFirst(p.id, now))) to = now.next; // 原本沒有差點的，公布就有了
      if (to == null || to === p.hcp) continue;
      out.hcp[p.id] = to;
      for (const m of Object.values(months)) {
        const e = !m.published && m.id !== id && orderOf(m) > orderOf(months[id]) && (m.entries || {})[p.id];
        if (e && (Number(e.h) === p.hcp || (now && Number(e.h) === now.h && isFirst(p.id, now)))) (out.entries[m.id] ||= {})[p.id] = to;
      }
    }
    return out;
  }

  /* ---------- 存檔前算好要改哪些資料 ----------
     state 是 { players, months, … }，以下都不改原本的，回傳改好的一份 */
  const setH = (m, hs) => ({ ...m, entries: { ...m.entries, ...Object.fromEntries(Object.entries(hs).map(([pid, h]) => [pid, { ...m.entries[pid], h }])) } });

  // 改了一個月之後，後面還沒公布的月份，新人自動算的差點跟著換
  function follow(state, m) {
    const months = { ...state.months, [m.id]: m };
    for (const [id, hs] of Object.entries(followFirst(state.months, m))) months[id] = setH(months[id], hs);
    return { ...state, months };
  }

  // 有月份清掉、還沒救回來的時候，先記住清掉以前的差點，全部救回來就照著還原：
  //   還沒公布的每筆成績記 o（人工重打的那筆會換成新的，沒有 o，就不還原）
  //   每個球員記 o: { h 清掉以前, now 網站最後換成的 }，現在的差點和 now 不一樣就是人工改過，不還原
  // 中間又輸入或公布別的成績，這些就不準了，丟掉，救回來時照規則算
  const eachOpen = (months, change) => Object.fromEntries(Object.entries(months).map(([id, m]) => {
    const fix = (d) => { const e = Object.entries(d.entries || {}), n = e.map(([pid, x]) => [pid, change(x, pid)]); return n.some(([, x], i) => x !== e[i][1]) ? { ...d, entries: Object.fromEntries(n) } : d; };
    if (m.published) return [id, m];
    const x = fix(m), c = x.cleared && !x.cleared.published ? fix(x.cleared) : x.cleared;
    return [id, c === x.cleared ? x : { ...x, cleared: c }];
  }));
  const eachPlayer = (players, change) => Object.fromEntries(Object.entries(players).map(([pid, p]) => [pid, change(p)]));
  const without = (x) => { if (!('o' in x)) return x; const { o, ...rest } = x; return rest; };
  const missing = (s) => Object.values(s.months).some((m) => m.cleared);
  const remember = (s) => (missing(s) ? s : { ...s, months: eachOpen(s.months, (e) => ({ ...e, o: e.h })), players: eachPlayer(s.players, (p) => ({ ...p, o: { h: p.hcp, now: p.hcp } })) }); // 已經有清掉的，就用那時記的
  const forget = (s) => ({ ...s, months: eachOpen(s.months, without), players: eachPlayer(s.players, without) });
  const recall = (s) => ({ ...s, months: eachOpen(s.months, (e) => ('o' in e ? { ...without(e), h: e.o } : e)), players: eachPlayer(s.players, (p) => (p.o && p.hcp === p.o.now ? { ...without(p), hcp: p.o.h, ...(p.o.h === p.hcp ? {} : { auto: p.o.h }) } : without(p))) });
  const setHcp = (p, hcp) => ({ ...p, hcp, auto: hcp, ...(p.o && p.o.now === p.hcp ? { o: { ...p.o, now: hcp } } : {}) });

  // 改了誰來、打幾桿。清掉過的月份開始輸入新的，原本的就不留了
  function putScores(state, m) {
    const old = state.months[m.id] || {}, a = old.entries || {}, changed = new Set(Object.keys({ ...a, ...m.entries }).filter((pid) => JSON.stringify(a[pid]) !== JSON.stringify(m.entries[pid])));
    return follow(old.cleared ? forget(state) : { ...state, months: eachOpen(state.months, (e, pid) => (changed.has(pid) ? without(e) : e)) }, m);
  }

  // 公布或收回（data 是 null）一個月，同時換好大家下次的差點。球員的 auto：網站自己填的差點，用來分辨有沒有被人工改過
  const release = (state, m, data) => settle(forget(state), m, data);
  function settle(state, m, data) {
    const months = { ...state.months, [m.id]: m }, players = { ...state.players }, pl = plan(months, m.id, data, players);
    for (const [id, next] of Object.entries(pl.next)) if (id !== m.id) months[id] = { ...months[id], published: { ...months[id].published, next } };
    for (const [id, hs] of Object.entries(pl.entries)) months[id] = setH(months[id], hs);
    months[m.id] = { ...m, published: data && { ...data, next: pl.next[m.id] } };
    for (const [pid, hcp] of Object.entries(pl.hcp)) players[pid] = setHcp(players[pid], hcp);
    return { ...state, months, players };
  }

  const lastOf = (months, pid) => Object.values(months).filter((m) => m.published && m.published.entries[pid]).sort((a, b) => orderOf(b) - orderOf(a))[0];
  const nextOf = (m, pid) => (m && m.published && m.published.next ? m.published.next[pid] : undefined);

  // 清除整個月。原本的內容收在同一個月份的 cleared 裡（看的人讀不到），可以救回來；這個月再輸入新的成績就不留了
  // people：這個月的人，清掉時的差點、他最後公布的是哪個月、是不是人工改過、清掉後變多少
  function clearMonth(from, id) {
    const state = remember(from), m = state.months[id], { entries = {}, ties = {}, hand = {}, published = null } = m;
    const gone = { id, year: m.year, month: m.month, entries: {}, ties: {}, hand: { near: [], eagle: [], birdie: [] }, published };
    let now = follow(state, gone);
    if (published) now = settle(now, gone, null);
    const people = {};
    if (published) for (const p of Object.values(state.players)) {
      const last = lastOf(state.months, p.id), left = now.players[p.id].hcp, next = nextOf(last, p.id);
      if (last && (published.entries[p.id] || left !== p.hcp)) people[p.id] = { hcp: p.hcp, last: last.id, hand: next != null && next !== p.hcp, left };
    }
    now.months[id] = { ...now.months[id], cleared: { entries, ties, hand, published, at: orderOf(m), people } };
    return now;
  }
  // 年度的月份改過、這個月的年月不一樣了，就不能救回來
  const canRestore = (m) => !!m && !!m.cleared && m.cleared.at === orderOf(m);

  // 救回來：和清掉以前一樣。中間有人工改過的差點不動；中間別的月份有變的，照現在的月份重算
  function restoreMonth(state, id) {
    const m = state.months[id], c = m.cleared;
    const now = follow(state, { id, year: m.year, month: m.month, entries: c.entries, ties: c.ties, hand: c.hand, published: null });
    const done = (t) => (missing(t) ? t : recall(t));
    if (!c.published) return done(now);
    const months = now.months, players = { ...now.players };
    months[id] = { ...months[id], published: c.published };
    const all = computeAll(months);
    for (const mid of all.order) {
      const had = months[mid].published.next, next = Object.fromEntries(everyone(all.byId[mid]).map((x) => [x.id, x.next]));
      if (had && Object.keys(next).some((k) => next[k] !== had[k])) months[mid] = { ...months[mid], published: { ...months[mid].published, next } };
    }
    for (const p of Object.values(state.players)) {
      const last = lastOf(months, p.id), r = c.people[p.id];
      if (!last) continue;
      const had = nextOf(state.months[last.id], p.id), next = nextOf(last, p.id), mine = !!r && r.last === last.id;
      if (last.id !== id && !mine && next === had) continue;
      if (p.hcp !== p.auto && p.hcp !== (r ? r.left : had)) continue; // 中間人工改過
      const to = mine && (r.hand || next == null) ? r.hcp : next;
      if (to == null || to === p.hcp) continue;
      players[p.id] = setHcp(p, to);
      for (const x of Object.values(months)) {
        const e = !x.published && orderOf(x) > orderOf(m) && (x.entries || {})[p.id];
        if (e && Number(e.h) === p.hcp) months[x.id] = setH(months[x.id], { [p.id]: to });
      }
    }
    return done({ ...now, months, players });
  }

  const face = (r) => JSON.stringify([r.champion && r.champion.id, r.ranks.map((x) => [x.id, x.award])]);

  // 公布這個月之後，後面哪些已公布的月份會跟著變
  function laterChanges(months, draft) {
    const now = computeAll(months);
    const then = computeAll(months, draft);
    return then.order
      .filter((id) => id !== draft.id && now.byId[id] && face(now.byId[id]) !== face(then.byId[id]))
      .map((id) => ({ id, month: then.byId[id].month, year: then.byId[id].year, before: now.byId[id].champion, after: then.byId[id].champion }));
  }

  const clean = (d) => {
    const sort = (o) => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : 1)));
    const entries = {};
    for (const [id, e] of Object.entries(sort(d.entries))) entries[id] = { g: Number(e.g), h: Number(e.h) };
    // 只留還用得到的同分決定，免得舊的決定讓「有沒有改過」誤判
    const used = computeMonth(d).groups.filter((x) => x.order);
    const ties = sort(Object.fromEntries(used.map((x) => [x.key, x.order])));
    const hand = {};
    const came = (id) => id in entries;
    for (const { key } of HAND) hand[key] = ((d.hand || {})[key] || []).filter(came);
    return { entries, ties, hand };
  };
  const sameData = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

  root.GolfLogic = { HAND, AD, useRanges, spanOf, spanText, rangeText, monthsOf, rangeChoices, withRange, monthId, orderOf, yearOf, dateText, tieKey, nextHandicap, newGames, firstHandicap, startHandicap, followFirst, everyone, computeMonth, computeAll, plan, putScores, release, clearMonth, canRestore, restoreMonth, laterChanges, clean, sameData };
  if (typeof module !== 'undefined') module.exports = root.GolfLogic;
})(typeof window !== 'undefined' ? window : globalThis);
