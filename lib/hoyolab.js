// HoYoLAB からスターレイルの戦績を取ってきて、サイト用の形に整える共通処理。
// GitHub Actions(update_data.js) からも、将来のサーバー(他人のUID検索)からも使う。
// ※ Cookie を使うので、ブラウザ側のJSからは絶対に読み込まないこと。

import { createHash } from 'node:crypto';

const BBS_API = 'https://bbs-api-os.hoyolab.com';
const DS_SALT = '6s25p5ox5y14umn1p61aqyyvbvvl3lrt';

// UIDの先頭の数字でサーバーが決まる
const SERVERS = {
    '6': { id: 'prod_official_usa', name: 'America' },
    '7': { id: 'prod_official_eur', name: 'Europe' },
    '8': { id: 'prod_official_asia', name: 'Asia' },
    '9': { id: 'prod_official_cht', name: 'TW, HK, MO' },
};

export class HoyolabError extends Error {
    constructor(message, retcode, endpoint) {
        super(`${message} (retcode: ${retcode}, ${endpoint})`);
        this.retcode = retcode;
    }
}

export function serverOf(uid) {
    const server = SERVERS[String(uid).trim()[0]];
    if (!/^\d{9,10}$/.test(String(uid).trim()) || !server) {
        throw new HoyolabError(`UID「${uid}」の形式が正しくありません`, -1, 'serverOf');
    }
    return server;
}

export function buildCookie({ ltoken, ltuid, ltmid }) {
    const parts = [`ltoken_v2=${ltoken}`, `ltuid_v2=${ltuid}`];
    if (ltmid) parts.push(`ltmid_v2=${ltmid}`);
    return parts.join('; ');
}

function generateDS() {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const t = Math.floor(Date.now() / 1000);
    let r = '';
    for (let i = 0; i < 6; i++) r += chars[Math.floor(Math.random() * chars.length)];
    const hash = createHash('md5').update(`salt=${DS_SALT}&t=${t}&r=${r}`).digest('hex');
    return `${t},${r},${hash}`;
}

async function callApi(path, params, cookie) {
    const url = new URL(BBS_API + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

    const res = await fetch(url, {
        headers: {
            Cookie: cookie,
            DS: generateDS(),
            'x-rpc-app_version': '1.5.0',
            'x-rpc-client_type': '5',
            'x-rpc-language': 'ja-jp',
            Accept: 'application/json',
            Origin: 'https://act.hoyolab.com',
            Referer: 'https://act.hoyolab.com/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
        },
    });
    const body = await res.json();
    if (body.retcode !== 0) throw new HoyolabError(body.message, body.retcode, path);
    return body.data;
}

/**
 * スターレイルの戦績を取得する。
 * @param {object} o
 * @param {string} o.uid         ゲーム内UID (例: 800000000)
 * @param {string} o.cookie      buildCookie() で作った Cookie
 * @param {string} [o.hoyolabId] HoYoLAB のアカウントID。分かれば名前とレベルも取れる
 */
export async function fetchHsrRecord({ uid, cookie, hoyolabId }) {
    uid = String(uid).trim();
    const server = serverOf(uid);

    // 1. 戦績トップ (活動日数・キャラ数・実績…とキャラ一覧)
    const index = await callApi('/game_record/hkrpg/api/index', { server: server.id, role_id: uid }, cookie);

    // 2. 名前と開拓レベル (HoYoLAB の戦績カード。取れなくても続行)
    let card = null;
    if (hoyolabId) {
        try {
            const data = await callApi('/game_record/card/wapi/getGameRecordCard', { uid: hoyolabId }, cookie);
            card = data.list.find(g => g.game_id === 6 && String(g.game_role_id) === uid) ?? null;
        } catch (e) {
            console.warn('戦績カードの取得に失敗 (名前・レベルなしで続行):', e.message);
        }
    }

    // 2'. 他人のUIDだと戦績カードが取れないので、ゲーム内プロフィールから名前とレベルだけ補う
    const showcase = card ? null : (await fetchShowcase(uid))?.player;

    // 3. キャラの装備中の光円錐 (取れなくても続行)
    const equipById = new Map();
    try {
        const info = await callApi('/game_record/hkrpg/api/avatar/info', { server: server.id, role_id: uid, need_wiki: 'false' }, cookie);
        for (const a of info.avatar_list ?? []) if (a.equip) equipById.set(a.id, a.equip);
    } catch (e) {
        console.warn('光円錐の取得に失敗 (光円錐なしで続行):', e.message);
    }

    const s = index.stats ?? {};
    const characters = (index.avatar_list ?? []).map(a => {
        const eq = equipById.get(a.id);
        return {
            id: a.id,
            name: a.name,
            level: a.level,
            element: a.element,
            rarity: a.rarity,
            rank: a.rank, // 星魂
            icon: a.icon,
            lightCone: eq ? { name: eq.name, level: eq.level, rank: eq.rank, icon: eq.icon } : null,
        };
    }).sort((a, b) => b.rarity - a.rarity || b.level - a.level || b.rank - a.rank);

    return {
        source: 'hoyolab',
        uid,
        nickname: card?.nickname ?? showcase?.nickname ?? null,
        level: card?.level ?? showcase?.level ?? null,
        region: card?.region_name ?? server.name,
        headIcon: index.cur_head_icon_url || null,
        stats: {
            activeDays: s.active_days ?? null,
            characters: s.avatar_num ?? null,
            achievements: s.achievement_num ?? null,
            chests: s.chest_num ?? null,
            abyss: s.abyss_process ?? null,
        },
        characters,
        updatedAt: new Date().toISOString(),
    };
}

// ---------------------------------------------------------------
// ゲーム内プロフィール (サポートキャラ欄) を公開API (Mihomo) から取る。
// Cookie 不要で、HoYoLAB の戦績が非公開の人でも見られる。
// ---------------------------------------------------------------

const MIHOMO_API = 'https://api.mihomo.me/sr_info_parsed';
const MIHOMO_ASSETS = 'https://raw.githubusercontent.com/Mar-7th/StarRailRes/master/';

// Mihomo の属性名 → HoYoLAB と同じ名前にそろえる
const MIHOMO_ELEMENTS = { Thunder: 'lightning' };

/** 生のデータを返す。見つからない・失敗したときは null */
async function fetchShowcase(uid) {
    try {
        const res = await fetch(`${MIHOMO_API}/${uid}?lang=jp`, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) return null;
        const data = await res.json();
        return data.player ? data : null;
    } catch (e) {
        console.warn('ゲーム内プロフィールの取得に失敗:', e.message);
        return null;
    }
}

/** ゲーム内プロフィールを fetchHsrRecord() と同じ形で返す。見つからなければ null */
export async function fetchShowcaseRecord(uid) {
    uid = String(uid).trim();
    const server = serverOf(uid);
    const data = await fetchShowcase(uid);
    if (!data) return null;

    const p = data.player;
    const space = p.space_info ?? {};
    const asset = (path) => (path ? MIHOMO_ASSETS + path : null);

    return {
        source: 'showcase',
        uid,
        nickname: p.nickname ?? null,
        level: p.level ?? null,
        region: server.name,
        headIcon: asset(p.avatar?.icon),
        signature: p.signature || null,
        stats: {
            activeDays: null,
            characters: space.avatar_count ?? null,
            achievements: space.achievement_count ?? null,
            chests: null,
            abyss: null,
            lightCones: space.light_cone_count ?? null,
        },
        characters: (data.characters ?? []).map(c => ({
            id: Number(c.id),
            name: c.name,
            level: c.level,
            element: MIHOMO_ELEMENTS[c.element?.id] ?? c.element?.id?.toLowerCase(),
            rarity: c.rarity,
            rank: c.rank,
            icon: asset(c.icon),
            lightCone: c.light_cone
                ? { name: c.light_cone.name, level: c.light_cone.level, rank: c.light_cone.rank, icon: asset(c.light_cone.icon) }
                : null,
        })),
        updatedAt: new Date().toISOString(),
    };
}
