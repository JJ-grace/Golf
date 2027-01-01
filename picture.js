// 公布後的成績圖片：一張直的 PNG，不靠任何外部檔案。
(function () {
  const FONT = '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
  const W = 1080, PAD = 36;

  // r：computeAll 的一個月；nameOf(id)；pointsOf(id) 是算到這個月的積分；prizes：[{ award: '近洞獎', people: [[姓名, 次數], …] }, …]
  window.drawGolfPicture = function (r, nameOf, pointsOf, team, prizes) {
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d');
    const font = (size, weight) => { c.font = (weight || 500) + ' ' + size + 'px ' + FONT; };
    const fit = (text, size, weight, max) => { do { font(size, weight); size -= 2; } while (c.measureText(text).width > max && size > 24); };
    const wrap = (text, max) => {
      const out = []; let line = '';
      for (const ch of text) { if (c.measureText(line + ch).width > max) { out.push(line); line = '　'; } line += ch; }
      return out.concat(line);
    };

    const skip = r.skipped.map((x) => nameOf(x.id) + ' ' + x.g + ' 桿，今年拿過了，改排淨桿');
    font(38, 500);
    const skipLines = skip.flatMap((t) => wrap(t, W - PAD * 2 - 40));
    const ROW = 88, HEAD = 250, CH = 324 + (skipLines.length ? 14 + skipLines.length * 52 : 0), TH = 80;
    // 特別獎：左邊深綠色塊寫獎項，右邊放名字。名字整個一起換行，短的名字對齊成三欄
    const LABEL = 224, NX = PAD + LABEL + 32, NW = W - PAD - 20 - NX, LINE = 88, GAP = 18;
    const cards = prizes.map(({ award, people }) => {
      const rows = [[]]; let at = 0;
      for (const [name, times] of people) {
        const more = times > 1 ? times + ' 次' : '';
        fit(name, 66, 700, NW - (more ? 120 : 0));
        const f = c.font, nw = c.measureText(name).width;
        font(46, 700);
        const w = Math.max(218, nw + (more ? 32 + c.measureText(more).width : 0));
        if (at && at + w > NW) { rows.push([]); at = 0; }
        rows[rows.length - 1].push({ name, more, f, x: NX + at, mx: NX + at + nw + 16 });
        at += w + 24;
      }
      return { award, rows, h: rows.length * LINE + 28 };
    });
    const PRIZE = cards.length ? 132 + cards.reduce((n, k) => n + k.h + GAP, 0) - GAP : 0;
    const H = HEAD + CH + TH + r.ranks.length * ROW + PRIZE + 44;
    canvas.width = W; canvas.height = H;

    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    c.textBaseline = 'middle'; c.textAlign = 'center';
    c.fillStyle = '#0b4a2f'; c.fillRect(0, 0, W, HEAD + CH - 20);
    c.fillStyle = '#fff';
    fit(team, 50, 500, W - PAD * 2); c.fillText(team, W / 2, 72);
    font(84, 700); c.fillText(window.GolfLogic.dateText(r) + '成績', W / 2, 168);

    c.fillStyle = '#fff'; c.beginPath();
    if (c.roundRect) c.roundRect(PAD, HEAD, W - PAD * 2, CH - 56, 28); else c.rect(PAD, HEAD, W - PAD * 2, CH - 56);
    c.fill();
    c.fillStyle = '#0b4a2f'; font(48, 700); c.fillText('總桿冠軍', W / 2, HEAD + 50);
    const champ = r.champion ? nameOf(r.champion.id) + '　' + r.champion.g + ' 桿' : '從缺';
    fit(champ, 86, 700, W - PAD * 2 - 40); c.fillText(champ, W / 2, HEAD + 134);
    if (r.champion) { // 差點、淨桿、積分平均排成三欄
      font(58, 700);
      ['差點 ' + r.champion.h, '淨桿 ' + (r.champion.g - r.champion.h), '積分 ' + pointsOf(r.champion.id)].forEach((t, i) => c.fillText(t, W / 2 + (i - 1) * 290, HEAD + 222));
    }
    c.fillStyle = '#222'; font(38, 500);
    skipLines.forEach((t, i) => c.fillText(t, W / 2, HEAD + 292 + i * 52));

    // 名次 姓名 總桿 差點 淨桿 積分 獎項
    const x = [PAD + 44, PAD + 98, 412, 530, 652, 784, 950];
    let y = HEAD + CH;
    c.fillStyle = '#222'; font(42, 700);
    ['名次', '姓名', '總桿', '差點', '淨桿', '積分', '獎項'].forEach((t, i) => { c.textAlign = i === 1 ? 'left' : 'center'; c.fillText(t, x[i], y + TH / 2); });
    y += TH;
    c.fillRect(PAD, y - 3, W - PAD * 2, 4);
    r.ranks.forEach((p, i) => {
      const m = y + ROW / 2;
      if (i % 2) { c.fillStyle = '#eef5f0'; c.fillRect(PAD, y + 1, W - PAD * 2, ROW - 1); }
      c.fillStyle = '#111'; c.textAlign = 'center';
      font(50, 500); c.fillText(p.rank, x[0], m); c.fillText(p.g, x[2], m); c.fillText(p.h, x[3], m);
      c.fillText(pointsOf(p.id), x[5], m);
      font(58, 700); c.fillText(p.net, x[4], m);
      c.textAlign = 'left'; fit(nameOf(p.id), 60, 700, 214); c.fillText(nameOf(p.id), x[1], m);
      c.textAlign = 'center'; c.fillStyle = '#07542f'; fit(p.award, 48, 700, 184); c.fillText(p.award, x[6], m);
      c.fillStyle = '#b9c4bd'; c.fillRect(PAD, y + ROW - 1, W - PAD * 2, 2);
      y += ROW;
    });
    if (cards.length) {
      const box = (bx, by, w, h, corners) => { c.beginPath(); if (c.roundRect) c.roundRect(bx, by, w, h, corners); else c.rect(bx, by, w, h); c.fill(); };
      c.fillStyle = '#0b4a2f'; c.textAlign = 'center'; font(60, 700); c.fillText('特別獎', W / 2, y + 80);
      y += 132;
      for (const k of cards) {
        c.fillStyle = '#dcefe3'; box(PAD, y, W - PAD * 2, k.h, 20);
        c.fillStyle = '#0b4a2f'; box(PAD, y, LABEL, k.h, [20, 0, 0, 20]);
        c.fillStyle = '#fff'; c.textAlign = 'center'; font(60, 700); c.fillText(k.award, PAD + LABEL / 2, y + k.h / 2);
        c.fillStyle = '#111'; c.textAlign = 'left';
        k.rows.forEach((row, i) => row.forEach((p) => {
          const m = y + 14 + LINE * i + LINE / 2;
          c.font = p.f; c.fillText(p.name, p.x, m);
          if (p.more) { font(46, 700); c.fillText(p.more, p.mx, m + 4); }
        }));
        y += k.h + GAP;
      }
    }
    return canvas;
  };
})();
