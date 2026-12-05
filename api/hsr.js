// Vercel のサーバー関数: /api/hsr?uid=8xxxxxxxx で、その UID の戦績を返す。
// Cookie は Vercel の環境変数に置き、ブラウザには絶対に渡さない。
// 必要な環境変数: HOYO_LTOKEN, HOYO_LTUID (任意: HOYO_LTMID)

import { buildCookie, fetchHsrRecord, fetchShowcaseRecord } from '../lib/hoyolab.js';

// このサイト以外から勝手に使われないように、呼び出し元を限定する
const ALLOWED_ORIGINS = ['https://tokageee.github.io'];

export default async function handler(req, res) {
    const origin = req.headers.origin;
    if (ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    }

    const uid = String(req.query.uid ?? '').trim();
    if (!/^[6-9]\d{8,9}$/.test(uid)) {
        return res.status(400).json({ error: 'UIDの形式が正しくありません (例: 800000000)' });
    }

    const { HOYO_LTOKEN, HOYO_LTUID, HOYO_LTMID } = process.env;
    if (!HOYO_LTOKEN || !HOYO_LTUID) {
        return res.status(500).json({ error: 'サーバーの設定 (Cookie) が足りません' });
    }

    try {
        const record = await fetchHsrRecord({
            uid,
            hoyolabId: HOYO_LTUID, // 自分のUIDのときは名前とレベルがここから取れる
            cookie: buildCookie({ ltoken: HOYO_LTOKEN, ltuid: HOYO_LTUID, ltmid: HOYO_LTMID }),
        });
        // 同じUIDは1時間 Vercel にキャッシュさせて、HoYoLAB に何度も聞きに行かない
        res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
        return res.status(200).json(record);
    } catch (e) {
        console.error(uid, e.message);
        // 失敗も少しだけキャッシュして、連打されても HoYoLAB に負担をかけない
        res.setHeader('Cache-Control', 's-maxage=300');
        if (e.retcode === 10102) {
            // HoYoLAB で見られないときは、ゲーム内プロフィール (サポートキャラ欄) に切り替える
            const showcase = await fetchShowcaseRecord(uid);
            if (showcase) {
                res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
                return res.status(200).json(showcase);
            }
            return res.status(404).json({ error: '戦績が非公開か、HoYoLABに登録されていないか、存在しないUIDです' });
        }
        if (e.retcode === 10101) return res.status(429).json({ error: '今日はもう調べられる上限に達しました。明日また試してください' });
        if (e.retcode === 1009 || e.retcode === -1) return res.status(404).json({ error: 'そのUIDのプレイヤーが見つかりません' });
        if (e.retcode === -100 || e.retcode === 10001) return res.status(500).json({ error: 'サーバーのCookieが期限切れです' });
        return res.status(500).json({ error: '戦績の取得に失敗しました' });
    }
}
