// GitHub Actions から定期的に実行して、自分の戦績を data/hsr.json に保存する。
// 必要な Secrets:
//   HOYO_UID    … スターレイルのゲーム内UID (ゲームの画面左下に出ている数字)
//   HOYO_LTUID  … HoYoLAB の Cookie の ltuid_v2 (= HoYoLAB のアカウントID)
//   HOYO_LTOKEN … HoYoLAB の Cookie の ltoken_v2
//   HOYO_LTMID  … (任意) HoYoLAB の Cookie の ltmid_v2。エラーになるときは追加する

import { mkdir, writeFile } from 'node:fs/promises';
import { buildCookie, fetchHsrRecord } from './lib/hoyolab.js';

const { HOYO_UID, HOYO_LTUID, HOYO_LTOKEN, HOYO_LTMID } = process.env;

if (!HOYO_UID || !HOYO_LTUID || !HOYO_LTOKEN) {
    console.error('必要な設定 (HOYO_UID, HOYO_LTUID, HOYO_LTOKEN) が不足しています。');
    process.exit(1);
}

try {
    const record = await fetchHsrRecord({
        uid: HOYO_UID,
        hoyolabId: HOYO_LTUID,
        cookie: buildCookie({ ltoken: HOYO_LTOKEN, ltuid: HOYO_LTUID, ltmid: HOYO_LTMID }),
    });

    await mkdir('data', { recursive: true });
    await writeFile('data/hsr.json', JSON.stringify(record, null, 2) + '\n');
    console.log(`更新しました: ${record.nickname ?? '(名前不明)'} Lv.${record.level ?? '?'} / キャラ${record.characters.length}体`);
} catch (e) {
    console.error('戦績の取得に失敗しました:', e.message);
    if (e.retcode === -100 || e.retcode === 10001) {
        console.error('→ Cookie が期限切れか不足しています。HOYO_LTOKEN を取り直すか、HOYO_LTMID を追加してください。');
    }
    if (e.retcode === 10102) {
        console.error('→ 戦績が非公開です。HoYoLAB の「戦績」設定で公開にしてください。');
    }
    process.exit(1);
}
