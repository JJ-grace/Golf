{
  const L = window.GolfLogic;
  const app = document.getElementById('app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

  const store = window.openGolfStore();
  let busy = false;              // 正在等資料庫回答，先不收按鍵
  let S = { players: {}, months: {}, settings: {} };
  let ui = { at: 'view' };       // 現在在哪個畫面，和那個畫面要記的東西
  let entryScroll = 0;
  let shownAt = 0;               // 這一頁什麼時候打開的
  let blockUntil = 0;            // 換畫面後短暫不收點按，免得連點兩下按到下一頁
  let shot = null;               // { id, url, blob, name }

  /* ---------- 資料 ---------- */
  const player = (id) => S.players[id] || { id, name: '（不在名單）', hcp: 0 };
  const nameOf = (id) => player(id).name;
  const roster = () => Object.values(S.players).sort((a, b) => a.order - b.order);
  const inOrder = (ids) => [...ids].sort((a, b) => (player(a).order ?? 999) - (player(b).order ?? 999));
  const team = () => S.settings.team || '高爾夫球隊';
  const year = () => Number(S.settings.year) || 115;
  const blankHand = () => ({ near: [], eagle: [], birdie: [] });
  const getMonth = (id) => {
    const [y, m] = id.split('-').map(Number);
    const d = S.months[id] || {};
    return { id, year: y, month: m, entries: { ...d.entries }, ties: { ...d.ties }, hand: { ...blankHand(), ...d.hand }, published: d.published || null };
  };
  const draftOf = (m) => L.clean({ entries: m.entries, ties: m.ties, hand: m.hand });
  const dirty = (m) => !!m.published && !L.sameData(m, m.published);
  const people = (m) => Object.keys(m.entries).length;
  const isAdmin = () => !!S.admin;
  // 有人拿的特別獎：[{ award, people: [[姓名, 次數], …] }]
  const prizesOf = (r) => L.HAND.filter((h) => r.hand[h.key].length).map((h) => ({ award: h.name, people: countEach(r.hand[h.key]).map(([id, k]) => [nameOf(id), k]) }));
  function countEach(ids) {
    const n = new Map();
    ids.forEach((id) => n.set(id, (n.get(id) || 0) + 1));
    return [...n];
  }
  function countNames(ids) {
    return countEach(ids).map(([id, k]) => nameOf(id) + (k > 1 ? ' ' + k + ' 次' : '')).join('、');
  }

  /* ---------- 小零件 ---------- */
  const btn = (act, text, cls, extra) => `<button class="btn ${cls || ''}" data-act="${act}" ${extra || ''}>${esc(text)}</button>`;
  // 把一個年度的月份照西元年分段，每段標上是哪一年
  const byYear = (y, draw) => [y + L.AD, y + L.AD + 1].map((cal) => [cal, L.monthsOf(y).filter((m) => L.yearOf({ year: y, month: m }) === cal)]).filter(([, list]) => list.length).map(([cal, list]) => `<h2 class="cal">${cal} 年</h2>` + draw(list)).join('');
  const back = (text) => btn('back', text || '回上一頁', 'back');
  // 一行一個的工具：左邊是要做的事，右邊可以多幾個字。left 要先 esc 過
  const tool = (act, left, { right, cls, extra } = {}) => `<button class="tool ${cls || ''}" data-act="${act}" ${extra || ''}><span>${left}</span>${right ? `<span class="r">${esc(right)}</span>` : ''}</button>`;
  const tools = (list, cls) => `<div class="tools ${cls || ''}">${list.join('')}</div>`;
  // 捲下去時釘在上面的那條。最下面不放要常按的按鈕，會被瀏覽器自己的按鈕擋住
  const pinBar = (buttons, words) => `<div class="pin">${words || ''}<div class="g">${buttons}</div></div>`;
  const saveText = () => ({ saving: '存檔中…', slow: '網路比較慢，還在存…', failed: '' }[S.saving] ?? '都存好了');
  const failNote = () => (S.saving === 'failed' ? `<div class="note"><p class="bad">還沒存到，先不要關掉。</p>${btn('retry', '再存一次')}</div>` : '');

  // 「2027 年 8 月」不要從中間換行
  const dates = (text) => esc(text).replace(/(到 )?(\d+ 年 )?\d+ 個?月|\d+ 年度?/g, '<span class="keep">$&</span>');
  const changes = (later) => later.map((x) => {
    const a = x.before && nameOf(x.before.id), b = x.after && nameOf(x.after.id);
    return `<p>${L.dateText(x)}：${a === b ? '名次會變' : `總桿冠軍從 ${esc(a || '從缺')} 變成 ${esc(b || '從缺')}`}</p>`;
  }).join('');
  const tileM = (act, m, on) => `<button class="tile pickone ${on ? 'on' : ''}" data-act="${act}" data-m="${m}">${m} 月${on ? '<i>現在</i>' : ''}</button>`;

  const NO_HCP = '還沒有差點';
  const hcpText = (h) => (Number(h) ? '差點 ' + esc(h) : NO_HCP);

  function resultList(r) {
    const why = r.skipped.length ? `<div class="why">${r.skipped.map((x) => esc(nameOf(x.id)) + ' ' + x.g + ' 桿，今年拿過了，改排淨桿').join('<br>')}</div>` : '';
    const champ = `<div class="champ">總桿冠軍<b>${r.champion ? esc(nameOf(r.champion.id)) : '從缺'}</b>${r.champion ? `${r.champion.g} 桿<div class="more"><span>差點 ${r.champion.h}</span><span>淨桿 ${r.champion.g - r.champion.h}</span></div>` : ''}${why}</div>`;
    const rows = r.ranks.map((x) => `<div class="row"><span class="k">${x.rank}</span><div class="who"><b>${esc(nameOf(x.id))}</b><span>總桿 ${x.g}<i>差點 ${x.h}</i></span></div>${x.award ? `<span class="tag">${esc(x.award)}</span>` : ''}<span class="net red">${x.net}</span></div>`).join('');
    const list = (r.ranks.length ? `<div class="head"><span>名次</span><span class="red">淨桿</span></div>${rows}` : '') + (r.unranked.length ? `<div class="head none"><span>${NO_HCP}，不排名</span></div>${r.unranked.map((x) => `<div class="row"><span class="k"></span><div class="who"><b>${esc(nameOf(x.id))}</b><span>總桿 ${x.g}</span></div></div>`).join('')}` : '');
    return { champ, list };
  }

  // 成績頁上面的總桿冠軍。名字和桿數同一行，名字長就縮小，再長就把桿數放下一行（--n 是名字大約幾個字寬）
  function champBand(r) {
    const k = r.champion, name = k ? nameOf(k.id) : '從缺';
    const wide = [...name].reduce((n, ch) => n + (ch.charCodeAt(0) < 256 ? 0.65 : 1.05), 0);
    return `<div class="band"><div class="cap">總桿冠軍</div><div class="nm" style="--n:${wide.toFixed(2)}"><span>${esc(name)}</span>${k ? ` <span class="st"><i>${k.g}</i> 桿</span>` : ''}</div>${k ? `<div class="sub"><span>差點 ${k.h}</span><span>淨桿 ${k.g - k.h}</span></div>` : ''}${r.skipped.length ? `<div class="why">${r.skipped.map((x) => esc(nameOf(x.id)) + ' ' + x.g + ' 桿，今年拿過了，改排淨桿').join('<br>')}</div>` : ''}</div>`;
  }

  function pad({ title, sub, value, old, code, msg, left, right, ok }) {
    const key = (n) => `<button data-act="key" data-n="${n}">${n}</button>`;
    return `<div class="ask"><div><h1>${esc(title)}</h1><p>${dates(sub)}</p></div><div class="big ${old ? 'old' : ''} ${code ? 'code' : ''}" aria-live="polite">${esc(value)}</div></div>
      <p class="msg bad" role="alert">${esc(msg)}</p>
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(key).join('')}<button class="w" data-act="clear">${left || '清掉'}</button>${key(0)}${right || '<span></span>'}</div>
      ${btn('ok', ok || '確定', 'go')}`;
  }

  /* ---------- 畫面 ---------- */
  const screens = {
    view() {
      const all = L.computeAll(S.months);
      const id = all.byId[ui.month] ? ui.month : all.order[all.order.length - 1];
      if (!id) return `<div class="top"><div class="team">${esc(team())}</div><h1>還沒有公布成績</h1><div class="acts">${btn('enter', '輸入成績', 'wide')}</div></div>`;
      const r = all.byId[id], { list } = resultList(r);
      const prizes = prizesOf(r), many = all.order.length > 1;
      // 看完名單不用拉回去：最上面的按鈕捲不見時，上面釘一條一樣的，多一個「回最上面」
      const acts = (many ? btn('choose', '選月份') : '') + btn('photo', '成績圖片', '', `data-id="${id}"`);
      return `<div class="top"><div class="team">${esc(team())}</div><h1>${L.dateText(r)}成績</h1><div class="acts">${acts}${btn('champs', '整年冠軍')}${btn('enter', '輸入成績', many ? '' : 'wide')}</div></div>${champBand(r)}
        ${list}${prizes.length ? '<h2 class="special">特別獎</h2>' : ''}${prizes.map((p) => `<div class="prize"><b>${p.award}</b><div>${p.people.map(([name, k]) => `<span>${esc(name)}${k > 1 ? `<i>${k} 次</i>` : ''}</span>`).join('')}</div></div>`).join('')}
        ${pinBar(acts + btn('top', '回最上面'))}`;
    },

    // 選月份：公布過的都列出來，最新的在最上面
    choose() {
      const all = L.computeAll(S.months), list = [...all.order].reverse().map((id) => all.byId[id]), now = all.byId[ui.month] ? ui.month : list[0] && list[0].id;
      const years = [...new Set(list.map(L.yearOf))];
      return `${back()}<h1>要看哪個月？</h1><p>名字是那個月的總桿冠軍</p>` + years.map((y) => `<h2 class="cal">${y} 年</h2><div class="pickm">${list.filter((r) => L.yearOf(r) === y).map((r) => `<button class="${r.id === now ? 'on' : ''}" data-act="month" data-id="${r.id}" ${r.id === now ? 'aria-current="true"' : ''}><span class="m">${r.month} 月</span><b>${r.champion ? esc(nameOf(r.champion.id)) : '從缺'}</b>${r.id === now ? '<i>正在看</i>' : ''}</button>`).join('')}</div>`).join('');
    },

    champs() {
      const all = L.computeAll(S.months);
      const y = ui.year;
      return `${back()}<h1>${y + L.AD} 年度總桿冠軍</h1><p>${dates(L.rangeText(y))}<br>一個人只能拿一次</p>` + byYear(y, (list) => list.map((m) => {
        const r = all.byId[L.monthId(y, m)];
        return `<div class="row"><span class="k" style="width:70px;text-align:left">${m} 月</span><div class="who">${r ? `<b>${r.champion ? esc(nameOf(r.champion.id)) : '從缺'}</b>` : '還沒公布'}</div>${r && r.champion ? `<span class="net" style="width:auto">${r.champion.g} 桿</span>` : ''}</div>`;
      }).join(''));
    },

    login() {
      return back() + pad({ title: '管理碼', sub: '6 個數字', value: ui.buf || '', code: true, msg: ui.msg, ok: busy ? '確認中…' : '' });
    },

    // 最上面是接下來要輸入的月份；下面是輸入過的，最新的在上面；最後是還沒輸入的
    months() {
      const list = L.monthsOf(year()).map((m) => getMonth(L.monthId(year(), m)));
      const last = list.reduce((k, m, i) => (m.published ? i : k), -1); // 最後公布的下一個月；都還沒公布就用今天的月份
      const now = new Date(), today = list.find((m) => L.dateText(m) === `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`);
      const next = last >= 0 ? list[last + 1] : today || list[0], n = next ? people(next) : 0;
      const top = next ? `<button class="now" data-act="open" data-id="${next.id}"><span class="cap">${n ? `輸入到一半，有 ${n} 個人` : '接下來要輸入'}</span><span class="what">${L.dateText(next)}</span><span class="press">${n ? '繼續輸入' : '開始輸入'}</span></button>`
        : `<button class="now" data-act="newyear"><span class="cap">都公布了</span><span class="what">${year() + L.AD} 年度</span><span class="press">換下一個年度</span></button>`;
      const row = (m) => {
        const k = people(m), st = m.published ? (dirty(m) ? '改過，還沒公布' : '') : `有 ${k} 人，還沒公布`;
        return `<button class="did ${st ? 'todo' : ''}" data-act="open" data-id="${m.id}"><b>${m.month} 月</b><span class="st">${st || '已公布'}</span>${st ? '<span class="r"></span>' : '<span class="r">修改</span>'}</button>`;
      };
      const rest = list.filter((m) => m !== next), did = rest.filter((m) => m.published || people(m)).reverse(), later = rest.filter((m) => !m.published && !people(m));
      const split = (part, title, draw) => [...new Set(part.map(L.yearOf))].map((cal) => `<h2 class="cal">${cal} 年${title}</h2>` + draw(part.filter((m) => L.yearOf(m) === cal))).join('');
      return `${back('回成績頁')}<h1>輸入成績</h1>${failNote()}${top}
        ${tools([tool('manage', '名單、網址和管理碼')], 'under')}
        ${split(did, '', (part) => part.map(row).join(''))}
        ${split(later, '，還沒輸入', (part) => `<div class="later">${part.map((m) => `<button data-act="open" data-id="${m.id}">${m.month} 月</button>`).join('')}${'<span></span>'.repeat((4 - part.length % 4) % 4)}</div>`)}`;
    },

    entry() {
      const m = getMonth(ui.id), n = people(m);
      const list = roster().filter((p) => p.active !== false || m.entries[p.id]);
      const done = btn('done', '都輸入好了', 'go'), words = `${failNote()}<p class="stat" role="status">${esc(ui.msg || `已輸入 ${n} 人`)}${(n || ui.msg) && saveText() ? '，' + saveText() : ''}</p>`;
      return `<div class="hd">${back('回月份')}${done}</div><h1>${L.dateText(m)}</h1><p>誰有來？點名字，再打桿數</p>${words}
        ${m.published ? '<div class="note">這個月公布過了。改完要再公布一次，大家才會看到。</div>' : ''}
        <div class="two" style="margin-top:12px">${list.map((p) => {
          const e = m.entries[p.id];
          return `<button class="tile ${e ? 'on' : ''}" data-act="who" data-id="${esc(p.id)}">${esc(p.name)}${e ? `<i>${Number(e.g)}</i>` : ''}</button>`;
        }).join('')}</div>
        ${n || m.published ? tools([tool('add', '加新球員'), tool('clear1', '清除這個月', { cls: 'danger' })]) : L.canRestore(S.months[m.id]) ? tools([tool('add', '加新球員'), tool('restore', '救回來<small>這個月清掉了，輸入新的成績以前都可以救</small>')]) : tools([tool('add', '加新球員')])}
        ${pinBar(btn('back', '回月份') + btn('done', '都輸入好了'), words)}`;
    },

    pad() {
      const m = getMonth(ui.id), p = player(ui.pid), e = m.entries[ui.pid], g = ui.buf ?? (e ? e.g : '');
      const { auto, h: own } = hcpFor(ui.pid, m, g), h = ui.h ?? own, games = L.newGames(S.months, ui.pid, m).length;
      const tip = auto && auto === h ? '前 3 次平均算出來的' : auto ? `照前 3 次算是 ${auto}` : h ? '' : games < 2 ? `第 ${games + 1} 次來，滿 3 次就有` : '打完桿數就會算出來';
      if (ui.mode === 'hcp') {
        return btn('hcpback', '回打桿數', 'back') + pad({ title: p.name, sub: '差點多少？', value: ui.hbuf ?? h, old: ui.hbuf == null, msg: ui.msg });
      }
      return back('回名單') + pad({
        title: p.name, sub: '總桿多少？', value: ui.buf ?? (e ? e.g : ''), old: ui.buf == null, msg: ui.msg,
        right: '<button class="w" data-act="absent">沒來</button>',
      }) + tools([tool('hcp', hcpText(h) + (tip ? `<small>${tip}</small>` : ''), { right: '改差點' })], 'near');
    },

    check() {
      const m = getMonth(ui.id), draft = { id: m.id, data: draftOf(m) };
      const r = L.computeAll({ ...S.months, [m.id]: m }, draft).byId[m.id];
      const later = L.laterChanges({ ...S.months, [m.id]: m }, draft);
      const ties = r.groups.map((g) => {
        const picked = g.order || (ui.tie && ui.tie.key === g.key ? ui.tie.ids : []);
        const more = g.ids.length > 2;
        const tip = g.order ? '排好了' : more ? `比年紀，請照先後點。現在點第 ${picked.length + 1} 位` : '比年紀，點贏的人';
        return `<div class="tie"><h2>${g.ids.length} 個人同分${g.order ? '' : '，誰贏？'}</h2><p>總桿 ${g.g}，差點 ${g.h}，都一樣</p><p><b>${tip}</b></p>
          <div class="two">${inOrder(g.ids).map((id) => {
            const k = picked.indexOf(id);
            return `<button class="tile ${k >= 0 ? 'on' : ''}" data-act="tie" data-key="${g.key}" data-id="${esc(id)}" ${g.order ? 'disabled' : ''}>${esc(nameOf(id))}${k >= 0 ? `<i class="t">第 ${k + 1}</i>` : ''}</button>`;
          }).join('')}</div>${picked.length ? `<div style="margin-top:10px">${btn('untie', '重選', '', `data-key="${g.key}"`)}</div>` : ''}</div>`;
      }).join('');
      const blocked = r.unsolved.length > 0;
      const { champ, list } = resultList(r);
      const same = m.published && !dirty(m);
      const cuts = L.everyone(r).filter((x) => x.next !== x.h);
      const played = L.computeAll(S.months).order.some((id) => L.orderOf(S.months[id]) > L.orderOf(m));
      const firsts = L.everyone(r).filter((x) => x.h === L.firstHandicap(S.months, x.id, m, x.g));
      const hcps = `${firsts.length ? `<h2>新人的差點</h2><p>打滿 3 次，這次開始排名</p>${firsts.map((x) => `<div class="row"><div class="who"><b>${esc(nameOf(x.id))}</b></div><span class="cut">差點 <b>${x.h}</b></span></div>`).join('')}` : ''}<h2>下次的差點</h2><p>${cuts.length ? (same ? '公布時已經換好，其他人不變' : '公布後會自動換，其他人不變') : '這次沒有人要換差點'}</p>
        ${cuts.map((x) => `<div class="row"><div class="who"><b>${esc(nameOf(x.id))}</b></div><span class="cut">${x.h} 變 <b>${x.next}</b></span></div>`).join('')}
        ${played && cuts.length && !same ? '<p>後面的月份已經用過的差點不會改</p>' : ''}`;
      const warn = later.length ? `<div class="note"><b>後面的月份也會跟著變：</b>${changes(later)}</div>` : '';
      const word = m.published ? '重新公布' : '公布成績', act = (cls) => (blocked ? btn('', word, cls, 'disabled') : same ? btn('photo', '看成績圖片', cls) : btn('publish', word, cls));
      return `${back('回去改成績')}<h1>${same ? L.dateText(m) + '已經公布' : '先檢查，再公布'}</h1><p>${same ? '大家現在看到的就是這樣' : '這些現在只有你看得到'}</p>${failNote()}
        <div style="margin-top:12px">${act('go')}</div>${blocked ? '<p class="small bad">下面同分的先選好，才能公布</p>' : ''}
        ${warn}${ties}
        <h2>其他獎項</h2><p>有人拿才選</p>
        ${L.HAND.map((h) => `<div class="pickrow"><div><b>${h.name}</b>${esc(countNames(r.hand[h.key])) || '還沒選'}</div>${btn('pick', '選人', '', `data-kind="${h.key}"`)}</div>`).join('')}
        ${blocked ? '' : champ + list + hcps}
        ${dirty(m) ? tools([tool('undo', '不改了，用原本公布的')]) : ''}
        ${pinBar(btn('back', '回去改成績') + act())}`;
    },

    pick() {
      const m = getMonth(ui.id), h = L.HAND.find((x) => x.key === ui.kind);
      const chosen = L.clean(m).hand[h.key], n = {};
      chosen.forEach((id) => { n[id] = (n[id] || 0) + 1; });
      const words = `<p class="stat ${ui.msg ? 'bad' : ''}" role="status">${esc(ui.msg || `選了 ${chosen.length} 個，最多 ${h.max} 個`)}</p>`;
      return `<div class="hd">${back()}${btn('back', '選好了', 'go')}</div><h1>${h.name}</h1><p>點得獎的人，同一人拿兩次就點兩下</p>${words}
        <div class="two" style="margin-top:12px">${inOrder(Object.keys(m.entries)).map((id) => `<button class="tile ${n[id] ? 'on' : ''}" data-act="award" data-id="${esc(id)}">${esc(nameOf(id))}${n[id] ? `<i class="t">${n[id]} 次</i>` : ''}</button>`).join('')}</div>
        ${chosen.length ? tools([tool('unaward', '清掉重選')]) : ''}
        ${pinBar(btn('back', '回上一頁') + btn('back', '選好了'), words)}`;
    },

    photo() {
      const r = L.computeAll(S.months).byId[ui.id];
      if (!r) return back() + '<p>這個月還沒公布</p>';
      const send = (cls) => (shot && shot.id === ui.id ? btn('share', '傳到群組', cls) : btn('', '圖片準備中…', cls, 'disabled'));
      return `${btn('home', '回成績頁', 'back')}<h1>${ui.just ? '公布好了' : L.dateText(r) + '成績圖片'}</h1><p>${ui.just ? '大家現在就看得到。也可以把圖片傳到群組：' : '可以傳到群組'}</p>
        ${send('go')}
        <p class="msg" role="status">${esc(ui.msg)}</p>
        ${shot && shot.id === ui.id ? `<img class="shot" src="${shot.url}" alt="${L.dateText(r)}成績圖片">` : '<div class="shot blank"></div>'}
        ${pinBar(btn('home', '回成績頁') + send())}`;
    },

    manage() {
      const row = (p) => tool('edit', `<b>${esc(p.name)}</b><small>${p.active === false ? '已拿掉' : hcpText(p.hcp)}</small>`, { right: p.active === false ? '放回來' : '修改', cls: 'person', extra: `data-id="${esc(p.id)}"` });
      const gone = roster().filter((p) => p.active === false);
      return `${back()}<h1>名單、網址和管理碼</h1>${failNote()}
        ${tools([tool('address', '給大家看的網址'), tool('newcode', '改管理碼'), tool('season', '年度和月份'), tool('add', '加新球員')], 'near')}
        <h2>名單，${roster().length - gone.length} 人</h2>${tools(roster().filter((p) => p.active !== false).map(row), 'close')}
        ${gone.length ? `<h2>拿掉的人</h2><p>以前的成績都還在</p>${tools(gone.map(row), 'close')}` : ''}`;
    },

    player() {
      const p = ui.pid ? player(ui.pid) : null;
      return `${back()}<h1>${p ? '修改球員' : '加新球員'}</h1>
        <label for="pname">姓名</label><input id="pname" autocomplete="off" maxlength="12" value="${esc(ui.name)}">
        <label for="phcp">差點，新人填 0</label><input id="phcp" inputmode="numeric" autocomplete="off" maxlength="2" value="${esc(ui.hcp)}">
        ${p ? '<p>改差點不會動到以前的成績</p>' : ''}
        <p class="msg bad" role="alert">${esc(ui.msg)}</p>
        <div class="stack" style="margin-top:8px">${btn('saveplayer', '存起來', 'go')}${p ? btn('drop', '從名單拿掉') : ''}</div>`;
    },

    code() {
      return back() + pad({ title: ui.first ? '再打一次' : '新的管理碼', sub: ui.first ? '確認沒有打錯' : '6 個數字', value: ui.buf || '', code: true, msg: ui.msg, ok: busy ? '換管理碼中…' : '' });
    },

    address() {
      return `${back()}<h1>給大家看的網址</h1><p>有這個網址的人都看得到成績，不用密碼</p>
        <p class="address">${esc(store.address())}</p>
        ${btn('copy', '複製網址', 'go')}<p class="msg" role="status">${esc(ui.msg)}</p>
        <div class="foot"><p>網址傳到外面去了，可以換一個新的。</p>${btn('askaddress', '換新網址')}</div>`;
    },

    // 年度：從哪個月到哪個月，和換年度
    season() {
      return `${back()}<h1>${year() + L.AD} 年度</h1><p class="span">${dates(L.rangeText(year()))}</p>${failNote()}
        ${tools([tool('range', '改開始和結束的月份'), tool('newyear', '換年度')], 'near')}`;
    },
    from() {
      const now = L.monthsOf(year())[0], cal = year() + L.AD;
      return `${back('不改了')}<h1>從哪個月開始？</h1><h2 class="cal">${cal} 年</h2><div class="three">${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => tileM('from', m, m === now)).join('')}</div>`;
    },
    to() {
      const { ends = [], limit } = L.rangeChoices(S.months, year(), ui.from), now = L.spanOf(year()).last;
      return `${back()}<h1>到哪個月結束？</h1><p>從 ${year() + L.AD} 年 ${ui.from} 月開始${limit ? '<br>' + dates(limit) : ''}</p>` + [...new Set(ends.map((e) => e.year))].map((cal) => `<h2 class="cal">${cal} 年</h2><div class="three">${ends.filter((e) => e.year === cal).map((e) => tileM('to', e.month, e.n === now)).join('')}</div>`).join('');
    },

    year() {
      const y = (ui.buf ?? year() + L.AD) - L.AD;
      return back() + pad({ title: '哪個年度？', sub: y >= 100 && y <= 199 ? L.rangeText(y) : '打開始的那一年', value: ui.buf ?? year() + L.AD, old: ui.buf == null, msg: ui.msg });
    },

    // 清除整個月：先說清楚會清掉什麼，再問一次
    clear() {
      const m = getMonth(ui.id), n = people(m), pub = m.published, later = pub ? changes(L.laterChanges(S.months, { id: m.id, data: { entries: {}, ties: {}, hand: blankHand() } })) : '';
      return `${back('不清除')}<h1>清除 ${dates(L.dateText(m))}？</h1>${failNote()}
        <ul class="tell"><li>${n ? `${n} 個人的桿數和特別獎都會清掉` : '特別獎會清掉'}</li><li>${pub ? '這個月已經公布。清掉以後，大家就看不到了' : '這個月還沒公布，大家本來就看不到'}</li>${pub ? `<li>差點會換回這個月以前的${Object.values(S.months).some((x) => x.published && L.orderOf(x) > L.orderOf(m)) ? '，後面月份用過的不改' : ''}</li>` : ''}<li>球員名單和別的月份打的桿數都不會動</li></ul>
        ${later ? `<div class="note"><b>後面的月份也會跟著變：</b>${later}</div>` : ''}
        <p>清掉以後還可以救回來，直到這個月輸入新的成績。</p>
        <div class="stack">${btn('wipe', '清除這個月', 'danger')}${btn('back', '不清除')}</div>`;
    },

    cleared() {
      const m = getMonth(ui.id);
      return `<div style="padding-top:40px"><h1>${dates(L.dateText(m))}清掉了</h1><p>要救回來的話，現在按「救回來」，或是之後到這個月的最下面按。</p>${failNote()}<div class="stack">${btn('tomonths', '好', 'go')}${btn('restore', '救回來')}</div></div>`;
    },

    ask() {
      return `<div style="padding-top:40px"><h1>${esc(ui.title)}</h1><p>${dates(ui.text)}</p><div class="stack">${ui.yes ? btn('yes', ui.yes, 'go') : ''}${btn('back', ui.no, ui.yes ? '' : 'go')}</div></div>`;
    },
  };

  const admin = new Set(['months', 'entry', 'clear', 'cleared', 'pad', 'check', 'pick', 'manage', 'player', 'code', 'address', 'season', 'from', 'to', 'year', 'ask']);

  const PROBLEM = { nokey: '請用球隊群組裡的完整網址打開，才看得到成績。', key: '這個網址已經不能用了。請到球隊群組找新的網址。' };

  function render() {
    document.body.classList.toggle('work', S.loaded && !S.problem && (admin.has(ui.at) || ui.at === 'login')); // 輸入的畫面
    if (S.problem) { app.innerHTML = `<div class="top"><h1>球隊成績</h1></div><p class="wait">${PROBLEM[S.problem]}</p>`; return; }
    if (!S.loaded) {
      app.innerHTML = `<p class="wait">${S.trouble ? '成績還讀不到，請看一下網路。' : '讀取成績中…'}</p>${S.trouble ? btn('retry', '再試一次', 'go') : ''}`;
      return;
    }
    if (admin.has(ui.at)) {
      if (!isAdmin()) ui = { at: 'login', prev: { at: 'view' } };
      else if (!S.fresh) { app.innerHTML = `${back('回成績頁')}<p class="wait">正在拿最新的資料…</p>`; return; }
    }
    const box = document.activeElement, keep = box && box.id && box.tagName === 'INPUT' ? [box.id, box.selectionStart] : null;
    app.innerHTML = (S.notice ? `<div class="note"><p>${esc(S.notice)}</p>${btn('gotit', '知道了')}</div>` : '') + (S.trouble ? '<div class="note">現在連不上，看到的可能不是最新的。</div>' : '') + screens[ui.at]();
    const top = app.querySelector('.back');
    if (top && !app.querySelector('.pin,.keys')) app.insertAdjacentHTML('beforeend', pinBar(btn(top.dataset.act, top.textContent))); // 每一頁捲下去都能回去；數字鍵那幾頁不用捲
    if (keep) { const el = document.getElementById(keep[0]); if (el) { el.focus(); try { el.setSelectionRange(keep[1], keep[1]); } catch { /* 不重要 */ } } }
    watchTop();
  }

  // 最上面的按鈕還看得到就不釘，捲過去才釘
  const pin = (on) => document.body.classList.toggle('pinned', on);
  const watch = new IntersectionObserver((list) => { const x = list[list.length - 1]; pin(!x.isIntersecting && x.boundingClientRect.bottom <= 0); });
  function watchTop() {
    const el = app.querySelector('.pin') && app.querySelector('.acts,.hd,.back');
    watch.disconnect();
    if (el) { pin(el.getBoundingClientRect().bottom <= 0); watch.observe(el); } else pin(false);
  }

  /* ---------- 換畫面 ---------- */
  function go(next, scroll) {
    if (ui.at === 'entry') entryScroll = window.scrollY;
    ui = next;
    shownAt = Date.now();
    if (ui.at !== 'view' && history.state !== 'in') history.pushState('in', ''); // 讓手機的返回手勢回上一頁，不會直接離開
    blockUntil = Date.now() + 350;
    render();
    window.scrollTo(0, scroll || 0);
    watchTop();
    if (ui.at === 'photo') makeShot();
  }
  const push = (next) => { if (ui.at === 'view') ui.y = window.scrollY; go({ ...next, prev: ui }); };
  const goBack = (msg) => {
    const p = ui.prev || { at: 'view' };
    go({ ...p, msg: msg || '' }, p.at === 'entry' ? entryScroll : ['view', 'check', 'manage'].includes(p.at) ? p.y : 0);
  };
  const stay = (change) => { Object.assign(ui, change); render(); };

  /* ---------- 圖片 ---------- */
  let making = ''; // 正在做哪個月的圖片
  async function makeShot() {
    const id = ui.id, first = L.computeAll(S.months).byId[id];
    if (!first) return;
    shot = null;
    if (making === id) return;
    making = id;
    const ready = await window.loadGolfFonts(first, nameOf, team(), prizesOf(first));
    if (making === id) making = '';
    const r = L.computeAll(S.months).byId[id];
    if (!r || ui.at !== 'photo' || ui.id !== id) return; // 等字體的時候已經離開了
    const canvas = window.drawGolfPicture(r, nameOf, team(), prizesOf(r), ready);
    const url = canvas.toDataURL('image/png');
    const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
    shot = { id, url, blob: new Blob([bytes], { type: 'image/png' }), name: `${L.dateText(r).replace(/ /g, '')}成績.png` };
    render();
  }

  const HOLD = '這裡不能直接傳。請按住下面的圖片，再選儲存，就能從群組傳照片。';

  const toTop = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  const tell = (msg) => { stay({ msg }); toTop(); }; // 這句話寫在最上面，從釘住的那條按的人要看得到

  async function share() {
    if (!shot) return;
    const file = new File([shot.blob], shot.name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    if (!/Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent)) { // 這些 app 裡的瀏覽器不能下載
      const a = document.createElement('a');
      a.href = shot.url; a.download = shot.name; a.click();
      tell('圖片已存到這台裝置，可以從群組傳照片');
      return;
    }
    tell(HOLD);
  }

  /* ---------- 動作 ---------- */
  const putMonth = (m) => store.saveMonth(m);
  // 把改好的一份存回去，只存有變的
  function commit(next) {
    const was = S;
    for (const [id, m] of Object.entries(next.months)) if (m !== was.months[id]) store.saveMonth(m);
    for (const [id, p] of Object.entries(next.players)) if (p !== was.players[id]) store.savePlayer(p);
  }
  const putScores = (m) => commit(L.putScores(S, m));
  // 這個人這個月用多少差點。auto：照前三次算的（0 是還不滿三次）；自動算的會跟著桿數變，人工改過的不變
  function hcpFor(pid, m, g) {
    const p = player(pid), e = m.entries[pid], auto = L.firstHandicap(S.months, pid, m, g);
    const mine = e && Number(e.h) && Number(e.h) !== L.startHandicap(S.months, pid, m, e.g) ? Number(e.h) : 0; // 平常的差點，或人工改過的
    return { auto, h: mine || (e ? 0 : Number(p.hcp)) || L.startHandicap(S.months, pid, m, g) };
  }
  const release = (m, data) => commit(L.release(S, m, data)); // 公布或收回（data 是 null）
  const digits = (cur, n, max) => { const t = (cur ?? '') + n; return t.length > max ? cur : t.replace(/^0+(?=\d)/, ''); };

  const acts = {
    back: () => goBack(),
    home: () => (ui.prev && ui.prev.at === 'view' ? goBack() : go({ at: 'view', month: ui.id })),
    top: toTop,
    retry: () => store.retry(),
    gotit: () => store.clearNotice(),
    month: (d) => go({ at: 'view', month: d.id }),
    choose: () => push({ at: 'choose', month: ui.month }),
    champs: () => {
      const all = L.computeAll(S.months);
      push({ at: 'champs', year: (all.byId[ui.month] || all.byId[all.order[all.order.length - 1]]).year });
    },
    enter: () => push({ at: isAdmin() ? 'months' : 'login' }),
    open: (d) => push({ at: 'entry', id: d.id }),
    who: (d) => { ui.msg = ''; push({ at: 'pad', id: ui.id, pid: d.id }); },
    manage: () => push({ at: 'manage' }),

    key(d) {
      if (ui.at === 'pad' && ui.mode === 'hcp') return stay({ hbuf: digits(ui.hbuf, d.n, 2), msg: '' });
      if (ui.at === 'login' || ui.at === 'code') return stay({ buf: ((ui.buf || '') + d.n).slice(0, 6), msg: '' });
      stay({ buf: digits(ui.buf, d.n, ui.at === 'year' ? 4 : 3), msg: '' });
    },
    clear: () => stay(ui.mode === 'hcp' ? { hbuf: '', msg: '' } : { buf: '', msg: '' }),
    hcp: () => stay({ mode: 'hcp', hbuf: null, msg: '' }),
    hcpback: () => { blockUntil = Date.now() + 350; stay({ mode: '', msg: '' }); },

    ok() {
      if (ui.at === 'login') {
        if ((ui.buf || '').length < 6) return stay({ msg: '管理碼是 6 個數字' });
        return ask(store.login(ui.buf), 'login', () => go({ at: 'months', prev: { at: 'view' } }));
      }
      if (ui.at === 'code') {
        if ((ui.buf || '').length < 6) return stay({ msg: '要打 6 個數字' });
        if (!ui.first) { blockUntil = Date.now() + 350; return stay({ first: ui.buf, buf: '', msg: '' }); }
        if (ui.first !== ui.buf) return stay({ first: null, buf: '', msg: '兩次不一樣，請重打' });
        return ask(store.changeCode(ui.buf), 'code', () => goBack());
      }
      if (ui.at === 'year') {
        const y = ui.buf == null ? year() : Number(ui.buf) - L.AD;
        if (y < 100 || y > 199) return stay({ msg: '請打 4 個數字，例如 2026' });
        store.saveSettings({ ...S.settings, year: y });
        return go({ at: 'months', prev: { at: 'view' } });
      }
      // 打桿數
      const m = getMonth(ui.id), p = player(ui.pid), e = m.entries[ui.pid];
      if (ui.mode === 'hcp') {
        const v = ui.hbuf ?? '';
        if (ui.hbuf != null && (v === '' || Number(v) > 54)) return stay({ msg: '差點要在 0 到 54 之間' });
        blockUntil = Date.now() + 350;
        return stay({ mode: '', h: ui.hbuf == null ? ui.h : Number(v), msg: '' });
      }
      const g = Number(ui.buf ?? (e ? e.g : ''));
      if (!g) return stay({ msg: '還沒打桿數' });
      if (g < 55 || g > 199) return stay({ buf: '', msg: `${g} 桿好像不對，再打一次` });
      const h = ui.h ?? hcpFor(ui.pid, m, g).h;
      m.entries[ui.pid] = { g, h };
      putScores(m);
      // 差點有改，目前的差點也跟著改。改公布過的月份時先不動，等重新公布再一起算
      const newer = Object.values(S.months).some((x) => L.orderOf(x) > L.orderOf(m) && (x.published || Object.keys(x.entries || {}).length));
      if (!m.published && ui.h != null && ui.h !== Number(p.hcp) && !newer && S.players[ui.pid]) store.savePlayer({ ...p, hcp: ui.h });
      goBack(`${p.name} ${g} 桿`);
    },
    absent() {
      const m = getMonth(ui.id), had = m.entries[ui.pid];
      if (had) { delete m.entries[ui.pid]; putScores(m); }
      goBack(had ? `${nameOf(ui.pid)} 改成沒來` : '');
    },

    done() {
      const m = getMonth(ui.id);
      if (people(m)) { ui.msg = ''; return push({ at: 'check', id: ui.id }); }
      if (!m.published) return stay({ msg: '還沒有輸入任何人' });
      push({ at: 'ask', what: 'unpublish', id: ui.id, title: `收回 ${L.dateText(m)}成績？`, text: '這個月已經沒有人。收回後，大家就看不到這個月了，差點也會換回來。' + (L.laterChanges(S.months, { id: m.id, data: draftOf(m) }).length ? '後面月份的總桿冠軍或名次也會跟著變。' : ''), yes: '收回', no: '不要' });
    },
    yes() {
      if (ui.what === 'unpublish') {
        const m = getMonth(ui.id);
        release({ ...m, entries: {}, ties: {}, hand: blankHand() }, null);
        return go({ at: 'months', prev: { at: 'view' } });
      }
      if (ui.what === 'undo') {
        const m = getMonth(ui.id);
        putScores({ ...m, ...L.clean(m.published) });
        return go({ at: 'months', prev: { at: 'view' } });
      }
      if (ui.what === 'range') {
        store.saveSettings({ ...S.settings, ranges: ui.ranges });
        return go({ at: 'season', prev: { at: 'manage', prev: { at: 'months', prev: { at: 'view' } } } });
      }
      if (ui.what === 'address') return ask(store.newAddress(), 'ask', () => goBack('換好了，請複製新網址傳到群組'), (msg) => goBack(msg));
      if (ui.what === 'drop') {
        store.savePlayer({ ...player(ui.pid), active: false });
        return go({ at: 'manage', prev: { at: 'months', prev: { at: 'view' } } });
      }
    },
    undo() { ui.y = window.scrollY; push({ at: 'ask', what: 'undo', id: ui.id, title: '不要這次的修改？', text: '會回到原本公布的成績。', yes: '不要這次的修改', no: '繼續改' }); },

    tie(d) {
      const m = getMonth(ui.id);
      const g = L.computeMonth(m).groups.find((x) => x.key === d.key);
      const ids = (ui.tie && ui.tie.key === d.key ? ui.tie.ids : []).filter((id) => g.ids.includes(id));
      if (ids.includes(d.id)) return;
      ids.push(d.id);
      const rest = g.ids.filter((id) => !ids.includes(id));
      if (rest.length > 1) return stay({ tie: { key: d.key, ids } });
      m.ties[d.key] = ids.concat(rest);
      ui.tie = null;
      putMonth(m);
    },
    untie(d) {
      const m = getMonth(ui.id);
      ui.tie = null;
      if (m.ties[d.key]) { delete m.ties[d.key]; putMonth(m); } else render();
    },

    pick(d) { ui.y = window.scrollY; push({ at: 'pick', id: ui.id, kind: d.kind }); },
    award(d) {
      const m = getMonth(ui.id), h = L.HAND.find((x) => x.key === ui.kind);
      const now = L.clean(m).hand[ui.kind];
      if (now.length >= h.max) return stay({ msg: `最多 ${h.max} 個，要換人請先清掉` });
      m.hand[ui.kind] = [...now, d.id];
      ui.msg = '';
      putMonth(m);
      blockUntil = Date.now() + 350;
    },
    unaward() { const m = getMonth(ui.id); m.hand[ui.kind] = []; ui.msg = ''; putMonth(m); },

    publish() {
      const m = getMonth(ui.id), data = draftOf(m);
      if (L.computeMonth(data).unsolved.length || !people(m)) return;
      release({ ...m, ...data }, data);
      go({ at: 'photo', id: m.id, just: true });
    },
    photo: (d) => push({ at: 'photo', id: d.id || ui.id }),
    share,

    add() { ui.y = window.scrollY; push({ at: 'player', pid: null, name: '', hcp: '' }); },
    edit(d) {
      const p = player(d.id);
      if (p.active === false) return store.savePlayer({ ...p, active: true });
      ui.y = window.scrollY;
      push({ at: 'player', pid: p.id, name: p.name, hcp: p.hcp });
    },
    saveplayer() {
      const name = String(ui.name || '').replace(/\s+/g, ''), raw = String(ui.hcp ?? '').trim();
      if (!name) return stay({ msg: '還沒打姓名' });
      const same = roster().find((p) => p.name === name && p.id !== ui.pid);
      if (same && (ui.pid || same.active !== false)) return stay({ msg: '名單上已經有這個名字' });
      if (!/^\d{1,2}$/.test(raw) || Number(raw) > 54) return stay({ msg: '差點要在 0 到 54 之間' });
      if (ui.pid) store.savePlayer({ ...player(ui.pid), name, hcp: Number(raw) });
      else if (same) store.savePlayer({ ...same, hcp: Number(raw), active: true }); // 以前拿掉的人，放回來就好，舊成績接得上
      else {
        const n = Math.max(0, ...roster().map((p) => Number(p.id.slice(1)) || 0)) + 1;
        const order = Math.max(0, ...roster().map((p) => Number(p.order) || 0)) + 1;
        store.savePlayer({ id: 'p' + String(n).padStart(2, '0'), name, hcp: Number(raw), order, active: true });
      }
      goBack(ui.pid ? '' : `${name} 加進名單了`);
    },
    drop() { push({ at: 'ask', what: 'drop', pid: ui.pid, title: `把 ${nameOf(ui.pid)} 從名單拿掉？`, text: '以前的成績會留著，之後也可以放回來。', yes: '拿掉', no: '不要' }); },
    clear1: () => push({ at: 'clear', id: ui.id }),
    wipe() {
      const m = getMonth(ui.id);
      if (!people(m) && !m.published) return goBack();
      commit(L.clearMonth(S, ui.id));
      go({ at: 'cleared', id: ui.id, prev: { at: 'months', prev: { at: 'view' } } });
    },
    tomonths: () => go({ at: 'months', prev: { at: 'view' } }),
    restore() {
      if (!L.canRestore(S.months[ui.id])) return render();
      commit(L.restoreMonth(S, ui.id));
      go({ at: 'entry', id: ui.id, msg: '救回來了', prev: { at: 'months', prev: { at: 'view' } } });
    },
    newcode: () => push({ at: 'code' }),
    address: () => push({ at: 'address' }),
    async copy() {
      try { await navigator.clipboard.writeText(store.address()); stay({ msg: '已經複製，可以貼到群組了' }); }
      catch { stay({ msg: '不能自動複製，請按住上面的網址來複製' }); }
    },
    askaddress: () => push({ at: 'ask', what: 'address', title: '換新網址？', text: '舊網址會馬上不能用，要把新網址再傳到群組。', yes: '換新網址', no: '不要' }),
    newyear: () => push({ at: 'year' }),
    season: () => push({ at: 'season' }),
    range: () => push({ at: 'from' }),
    from(d) {
      const { why } = L.rangeChoices(S.months, year(), Number(d.m));
      if (why) return push({ at: 'ask', title: `不能從 ${d.m} 月開始`, text: why, no: '知道了' });
      push({ at: 'to', from: Number(d.m) });
    },
    to(d) {
      const y = year(), e = (L.rangeChoices(S.months, y, ui.from).ends || []).find((x) => x.month === Number(d.m));
      if (!e) return goBack();
      if (e.why) return push({ at: 'ask', title: `不能到 ${d.m} 月結束`, text: e.why, no: '知道了' });
      const ranges = L.withRange(S.months, y, ui.from, e.month), before = L.rangeText(y - 1);
      L.useRanges(ranges);
      const text = L.rangeText(y), count = L.monthsOf(y).length, prev = L.rangeText(y - 1);
      L.useRanges(S.settings.ranges);
      const cut = prev !== before && Object.values(S.months).some((m) => Number(m.year) === y - 1);
      push({ at: 'ask', what: 'range', ranges, title: `${y + L.AD} 年度改成這樣？`, text: `${text}，一共 ${count} 個月。${cut ? `${y - 1 + L.AD} 年度會變成 ${prev}。` : ''}`, yes: '好，就這樣改', no: '回去改' });
    },
  };

  // 等資料庫回答。訊息是空字串代表成功；等的時候離開了那頁就不理它
  async function ask(answer, at, done, fail) {
    busy = true; render();
    const msg = await answer;
    busy = false;
    if (ui.at !== at) return render();
    if (!msg) return done();
    if (fail) return fail(msg);
    stay(msg.startsWith('網路') ? { msg } : { buf: '', msg }); // 網路斷的話，打好的數字留著
  }

  app.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || b.disabled || !b.dataset.act || busy || Date.now() < blockUntil) return;
    if (b.dataset.act === 'publish' && Date.now() < shownAt + 1000) return; // 「選好了」多點一下，不要變成公布
    acts[b.dataset.act]?.(b.dataset);
  });
  app.addEventListener('input', (ev) => {
    if (ev.target.id === 'pname') ui.name = ev.target.value;
    if (ev.target.id === 'phcp') ui.hcp = ev.target.value;
  });
  document.addEventListener('keydown', (ev) => { // 用電腦時可以直接打數字
    if (!['pad', 'login', 'code', 'year'].includes(ui.at) || busy || ev.ctrlKey || ev.metaKey) return;
    if (/^\d$/.test(ev.key)) acts.key({ n: ev.key });
    else if (ev.key === 'Backspace') acts.clear();
    else if (ev.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') acts.ok();
  });

  /* ---------- 開始 ---------- */
  window.addEventListener('popstate', () => {
    if (ui.at === 'view' || busy) return;
    goBack();
  });
  window.golfSheet('serif').catch(() => {}); // 冠軍的名字用的字體；載不到就用手機的
  store.start((s) => { if (s.notice && !S.notice) ui.msg = ''; S = s; L.useRanges(s.settings.ranges); render(); if (ui.at === 'photo' && !shot && S.loaded) makeShot(); });
}
