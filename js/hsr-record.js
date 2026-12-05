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
    if (d.signature) who.append(el('p', 'record-meta', `「${d.signature}」`));
    profile.append(who);
    root.append(profile);

    if (d.source === 'showcase') {
        root.append(el('p', 'record-note', 'HoYoLABの戦績が非公開のため、ゲーム内プロフィールの情報を表示しています'));
    }

    // ▼ 数字のまとめ
    const stats = el('div', 'record-stats');
    const items = [
        ['活動日数', d.stats.activeDays],
        ['解放キャラ', d.stats.characters],
        ['達成した実績', d.stats.achievements],
        ['光円錐', d.stats.lightCones],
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
    const charaTitle = d.source === 'showcase' ? 'サポートキャラ' : 'キャラクター';
    root.append(el('h2', null, `${charaTitle} (${d.characters.length})`));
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
    const from = d.source === 'showcase' ? 'ゲーム内プロフィールより取得' : 'HoYoLABより自動取得';
    root.append(el('p', 'small-text record-updated', `最終更新: ${updated} (${from})`));
}

// 他人のUIDを調べる Vercel のAPI。Vercel上で開いたときは同じサイト内のAPIを使う
const VERCEL_URL = 'https://website-create-seven.vercel.app';
const API_URL = location.hostname.endsWith('vercel.app') ? '/api/hsr' : `${VERCEL_URL}/api/hsr`;

async function loadRecord(root, url, fallbackMessage) {
    root.replaceChildren(el('p', null, '読み込み中...'));
    try {
        const res = await fetch(url, { cache: 'no-cache' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? fallbackMessage);
        renderRecord(root, data);
    } catch (e) {
        // ネットワークエラーなどは英語のメッセージになるので、用意した文に置き換える
        const message = e instanceof TypeError ? fallbackMessage : e.message;
        root.replaceChildren(el('p', 'record-error', `${message}😢`));
        console.warn('戦績の読み込みに失敗:', e);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('record');
    const input = document.getElementById('uidInput');
    if (!root) return;

    const showMine = () => loadRecord(root, 'data/hsr.json', 'まだ戦績データがありません');
    const showUid = (uid) => {
        uid = uid.trim();
        if (!/^[6-9]\d{8,9}$/.test(uid)) {
            root.replaceChildren(el('p', 'record-error', 'UIDは9〜10桁の数字で入力してください😢'));
            return;
        }
        // URLに ?uid= を付けておくと、そのままリンクを共有できる
        history.replaceState(null, '', `?uid=${uid}#戦績`);
        loadRecord(root, `${API_URL}?uid=${uid}`, '戦績の取得に失敗しました');
    };

    document.getElementById('uidBtn').addEventListener('click', () => showUid(input.value));
    input.addEventListener('keypress', (e) => { if (e.key === 'Enter') showUid(input.value); });
    document.getElementById('uidMineBtn').addEventListener('click', () => {
        input.value = '';
        history.replaceState(null, '', location.pathname + '#戦績');
        showMine();
    });

    const sharedUid = new URLSearchParams(location.search).get('uid');
    if (sharedUid) {
        input.value = sharedUid;
        showUid(sharedUid);
    } else {
        showMine();
    }
});
