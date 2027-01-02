// 公布後的成績圖片：一張直的 PNG。字體在 fonts/，載不到就整張改用手機內建的字，照樣是完整的圖。
(function () {
  const W = 1080, L = 44, R = W - L;
  const INK = '#1b2620', GREEN = '#14382a', PAPER = '#f7f2e6', CAP = '#dcc58f', GOLD = '#a98a4e', RULE = '#d3c9ad', RED = '#9c2718';
  const WAIT = 6000, NONE = '還沒有差點，不排名';
  const sheets = {};
  // 載一份字體的清單（fonts/serif.css 或 fonts/sans.css）。清單很長，用到才載
  window.golfSheet = (name) => sheets[name] || (sheets[name] = new Promise((ok, no) => {
    const el = document.createElement('link');
    el.rel = 'stylesheet'; el.href = 'fonts/' + name + '.css?v=1'; el.onload = () => ok();
    el.onerror = () => { delete sheets[name]; el.remove(); no(new Error(name)); };
    document.head.append(el);
  }));

  // 圖片要用的字都載好是 true；太慢或載不到是 false。只抓這張圖真的有的字
  window.loadGolfFonts = function (r, nameOf, team, prizes) {
    const names = r.ranks.concat(r.unranked).map((x) => nameOf(x.id)).concat(prizes.flatMap((p) => p.people.map((x) => x[0]))).join('');
    const jobs = [
      ['700 90px "Golf Serif"', '總桿冠軍從缺特別獎年月成績 0123456789' + team + (r.champion ? nameOf(r.champion.id) : '')],
      ['700 60px "Golf Sans"', '冠亞季殿軍跳獎近洞老鷹博蒂淨桿次 0123456789BLucky' + names],
      ['500 50px "Golf Sans"', '名次姓總桿差點淨積分獎項今年拿過了改排， 0123456789' + r.skipped.map((x) => nameOf(x.id)).join('') + (r.unranked.length ? NONE : '')],
    ];
    const all = Promise.all([window.golfSheet('serif'), window.golfSheet('sans')]).then(() => Promise.all(jobs.map(([f, t]) => document.fonts.load(f, t))));
    return Promise.race([all.then(() => true, () => false), new Promise((k) => setTimeout(() => k(false), WAIT))]);
  };

  // r：computeAll 的一個月；nameOf(id)；pointsOf(id) 是算到這個月的積分；prizes：[{ award: '近洞獎', people: [[姓名, 次數], …] }, …]
  // ready：loadGolfFonts 的結果
  window.drawGolfPicture = function (r, nameOf, pointsOf, team, prizes, ready) {
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
    canvas.width = W; canvas.height = 100;
    const SERIF = (ready ? '"Golf Serif",' : '') + '"Songti TC","Noto Serif CJK TC",serif';
    const SANS = (ready ? '"Golf Sans",' : '') + '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
    const serif = (s) => { c.font = '700 ' + s + 'px ' + SERIF; }, sans = (s, w) => { c.font = (w || 500) + ' ' + s + 'px ' + SANS; };
    // 字距：逐字畫，iPhone 舊版沒有 letterSpacing
    const width = (t, tr) => [...t].reduce((n, ch) => n + c.measureText(ch).width + tr, 0) - tr;
    const spaced = (t, x, y, tr, align) => {
      let at = align === 'center' ? x - width(t, tr) / 2 : align === 'right' ? x - width(t, tr) : x;
      c.textAlign = 'left'; for (const ch of t) { c.fillText(ch, at, y); at += c.measureText(ch).width + tr; }
    };
    const fitted = (set, t, size, max) => { set(size); while (c.measureText(t).width > max && size > 30) set(size -= 2); return size; };
    const line = (x0, y, x1, color, h) => { c.fillStyle = color; c.fillRect(x0, y, x1 - x0, h || 2); };

    const has = !!r.champion, champ = has ? nameOf(r.champion.id) : '從缺', date = window.GolfLogic.dateText(r) + '成績';
    // 比例照第一張圖：標題、名字和桿數同一行、差點淨桿積分一行
    const gap = 56, strokes = has ? String(r.champion.g) : '';
    const champW = (z) => { serif(z); let w = width(champ, 6); if (has) { w += gap + width('桿', 0) + 16; serif(Math.round(z * 1.1)); w += c.measureText(strokes).width; } return w; };
    let big = 100; while (champW(big) > R - L - 20 && big > 40) big -= 2;
    const skip = r.skipped.map((x) => nameOf(x.id) + ' ' + x.g + ' 桿，今年拿過了，改排淨桿');
    sans(42); const skipLines = skip.flatMap((t) => { const out = []; let s = ''; for (const ch of t) { if (c.measureText(s + ch).width > R - L) { out.push(s); s = ''; } s += ch; } return out.concat(s); });

    // 位置都是字的基線
    const BAND = 204, labelY = BAND + 84, nameY = labelY + 118, statsY = nameY + 94;
    let y = has ? statsY : nameY; const skipY = y + 74; if (skipLines.length) y = skipY + (skipLines.length - 1) * 56;
    const top = y + 60;

    const ROW = 88, TH = 84, NX = 256, LINE = 84, GAP = 44;
    const cards = prizes.map(({ award, people }) => {
      const rows = [[]]; let at = 0;
      for (const [name, times] of people) {
        const more = times > 1 ? times + ' 次' : ''; const size = fitted((s) => sans(s, 700), name, 62, R - NX - (more ? 110 : 0)); const nw = c.measureText(name).width; sans(44, 500);
        const w = nw + (more ? 14 + c.measureText(more).width : 0);
        if (at && at + w > R - NX) { rows.push([]); at = 0; }
        rows[rows.length - 1].push({ name, more, size, x: NX + at, mx: NX + at + nw + 14 }); at += w + GAP;
      }
      return { award, rows, h: rows.length * LINE + 20 };
    });
    const pad = 8, tableY = top + pad + TH, endTable = tableY + (r.ranks.length + r.unranked.length) * ROW, PH = cards.length ? 160 + cards.reduce((n, k) => n + k.h, 0) : 0;
    canvas.height = endTable + PH + 56;

    c.fillStyle = PAPER; c.fillRect(0, 0, W, canvas.height); c.textBaseline = 'alphabetic';
    const mid = W / 2;
    c.fillStyle = GREEN; c.fillRect(0, BAND, W, top - BAND); contours();
    line(0, BAND, W, GOLD, 3);
    c.fillStyle = GREEN; fitted(serif, team, 46, R - L - 80); spaced(team, mid, 76, 5, 'center');
    serif(78); spaced(date, mid, 166, 2, 'center');
    c.fillStyle = CAP; serif(56); spaced('總桿冠軍', mid, labelY, 14, 'center');
    { // 名字和桿數
      let x = mid - champW(big) / 2; c.fillStyle = PAPER; serif(big); spaced(champ, x, nameY, 6);
      if (has) { x += width(champ, 6) + gap; const k = Math.round(big * 1.1); c.textAlign = 'left'; serif(k); c.fillText(strokes, x, nameY); x += c.measureText(strokes).width + 16; serif(big); c.fillText('桿', x, nameY); }
    }
    if (has) {
      c.fillStyle = PAPER; c.textAlign = 'center'; sans(56, 500);
      [['差點', r.champion.h], ['淨桿', r.champion.g - r.champion.h], ['積分', pointsOf(r.champion.id)]].forEach(([t, n], i) => c.fillText(t + ' ' + n, mid + (i - 1) * 300, statsY));
      for (const k of [-1, 1]) line(mid + k * 150 - 1, statsY - 44, mid + k * 150 + 1, GOLD, 50);
    }
    c.fillStyle = PAPER; sans(42); c.textAlign = 'center'; skipLines.forEach((t, i) => c.fillText(t, mid, skipY + i * 56));

    // 表格：數字靠右對齊
    const X = { rank: 104, name: 148, g: 452, h: 576, net: 713, pts: 837 };
    c.fillStyle = INK; sans(42, 500); const hy = top + pad + 58;
    c.textAlign = 'right'; c.fillText('總桿', X.g, hy); c.fillText('差點', X.h, hy); c.fillText('積分', X.pts, hy); c.fillText('獎項', R, hy);
    c.textAlign = 'left'; c.fillText('名次', L - 2, hy); c.fillText('姓名', X.name, hy);
    c.fillStyle = RED; c.textAlign = 'right'; sans(46, 700); c.fillText('淨桿', X.net, hy);
    line(L, tableY, R, GOLD, 3);
    r.ranks.forEach((p, i) => {
      const b = tableY + i * ROW + 62;
      c.fillStyle = INK; c.textAlign = 'right'; sans(50, 500); c.fillText(p.rank, X.rank, b); c.fillText(p.g, X.g, b); c.fillText(p.h, X.h, b); c.fillText(pointsOf(p.id), X.pts, b);
      c.fillStyle = RED; sans(60, 700); c.fillText(p.net, X.net, b + 2); c.fillStyle = INK;
      c.textAlign = 'left'; sans(50, 500); const gw = c.measureText(String(p.g)).width; fitted((s) => sans(s, 700), nameOf(p.id), 60, X.g - gw - 24 - X.name); c.fillText(nameOf(p.id), X.name, b + 5);
      if (p.award) { c.fillStyle = GREEN; c.textAlign = 'right'; sans(/[a-z]/.test(p.award) ? 44 : 48, 700); c.fillText(p.award, R, b + 2); }
      if (i < r.ranks.length + r.unranked.length - 1) line(L, tableY + (i + 1) * ROW, R, RULE, 2);
    });
    r.unranked.forEach((p, k) => { // 還沒有差點的人排在最後，只寫總桿
      const i = r.ranks.length + k, b = tableY + i * ROW + 62;
      c.fillStyle = INK; c.textAlign = 'right'; sans(50, 500); c.fillText(p.g, X.g, b); const gw = c.measureText(String(p.g)).width;
      sans(44, 500); c.fillText(NONE, R, b);
      c.textAlign = 'left'; fitted((s) => sans(s, 700), nameOf(p.id), 60, X.g - gw - 24 - X.name); c.fillText(nameOf(p.id), X.name, b + 5);
      if (k < r.unranked.length - 1) line(L, tableY + (i + 1) * ROW, R, RULE, 2);
    });
    line(L, endTable, R, GOLD, 3);

    if (cards.length) {
      let q = endTable + 104; c.fillStyle = GREEN; serif(60);
      spaced('特別獎', L, q, 12);
      q += 32; line(L, q, R, GOLD, 3);
      cards.forEach((k, n) => {
        c.fillStyle = GREEN; c.textAlign = 'left'; sans(54, 700); c.fillText(k.award, L, q + 74);
        k.rows.forEach((row, i) => row.forEach((p) => { c.fillStyle = INK; sans(p.size, 700); c.fillText(p.name, p.x, q + 74 + i * LINE); if (p.more) { sans(44, 500); c.fillText(p.more, p.mx, q + 74 + i * LINE); } }));
        q += k.h; line(L, q, R, n < cards.length - 1 ? RULE : GOLD, n < cards.length - 1 ? 2 : 3);
      });
    }
    return canvas;

    // 果嶺的等高線，很淡，只當紙紋
    function contours() {
      c.save(); c.beginPath(); c.rect(0, BAND, W, top - BAND); c.clip(); const fade = c.createLinearGradient(560, 0, W, 0); fade.addColorStop(0, 'rgba(247,242,230,0)'); fade.addColorStop(1, 'rgba(247,242,230,.15)'); c.strokeStyle = fade; c.lineWidth = 2;
      for (let k = 1; k < 15; k++) {
        c.beginPath();
        for (let a = 0; a <= 360; a += 3) { const t = a * Math.PI / 180, d = k * 62 * (1 + 0.16 * Math.sin(2 * t + 0.6) + 0.09 * Math.sin(3 * t + k * 0.12)); c.lineTo(W - 70 + Math.cos(t) * d * 1.15, BAND + 120 + Math.sin(t) * d * 0.9); }
        c.closePath(); c.stroke();
      }
      c.restore();
    }
  };
})();
