// 戦績セクションの表示。data/hsr.json (GitHub Actions が自動更新) を読んで描画する。
// 将来、他人のUIDを調べるときは loadRecord() に渡すURLをサーバーのものに変えるだけでOK。

const ELEMENTS = {
    physical: '物理', fire: '炎', ice: '氷', lightning: '雷',
    wind: '風', quantum: '量子', imaginary: '虚数',
};

// 要素を作る小さな関数 (名前などは textContent で入れるので安全)
function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
}

function img(src, className, alt) {
    const e = el('img', className);
    e.src = src;
    e.alt = alt;
    e.loading = 'lazy';
    e.referrerPolicy = 'no-referrer';
    return e;
}

function renderRecord(root, d) {
    root.replaceChildren();

    // ▼ プロフィール
    const profile = el('div', 'record-profile');
    if (d.headIcon) profile.append(img(d.headIcon, 'record-head', 'アイコン'));
    const who = el('div');
    who.append(el('h2', null, d.nickname ?? '開拓者'));
    const meta = [d.level != null ? `開拓レベル ${d.level}` : null, `UID ${d.uid}`, d.region].filter(Boolean);
    who.append(el('p', 'record-meta', meta.join(' / ')));
    profile.append(who);
    root.append(profile);

    // ▼ 数字のまとめ
    const stats = el('div', 'record-stats');
    const items = [
        ['活動日数', d.stats.activeDays],
        ['解放キャラ', d.stats.characters],
        ['達成した実績', d.stats.achievements],
        ['宝箱', d.stats.chests],
        ['忘却の庭', d.stats.abyss],
    ];
    for (const [label, value] of items) {
        if (value == null || value === '') continue;
        const box = el('div', 'record-stat');
        box.append(el('strong', null, String(value)), el('span', null, label));
        stats.append(box);
    }
    root.append(stats);

    // ▼ キャラ一覧
    root.append(el('h2', null, `キャラクター (${d.characters.length})`));
    const grid = el('div', 'record-grid');
    for (const c of d.characters) {
        const card = el('div', `record-chara rarity-${c.rarity}`);
        card.append(img(c.icon, null, c.name));
        if (c.rank > 0) card.append(el('span', 'record-rank', `${c.rank}凸`));
        card.append(el('strong', null, c.name));
        card.append(el('p', null, `Lv.${c.level} ・ ${ELEMENTS[c.element] ?? c.element}`));
        if (c.lightCone) {
            card.append(el('p', 'record-lc', `${c.lightCone.name} (重畳${c.lightCone.rank})`));
        }
        grid.append(card);
    }
    root.append(grid);

    const updated = new Date(d.updatedAt).toLocaleString('ja-JP');
    root.append(el('p', 'small-text record-updated', `最終更新: ${updated} (HoYoLABより自動取得)`));
}

async function loadRecord(root, url) {
    root.replaceChildren(el('p', null, '読み込み中...'));
    try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        renderRecord(root, await res.json());
    } catch (e) {
        root.replaceChildren(el('p', null, 'まだ戦績データがありません😢'));
        console.warn('戦績の読み込みに失敗:', e);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('record');
    if (root) loadRecord(root, 'data/hsr.json');
});
