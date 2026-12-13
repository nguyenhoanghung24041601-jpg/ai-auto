import { describe, expect, it } from 'vitest';
import appJson from '../../app.json';
import pkg from '../../package.json';
import { APP_VERSION } from '../../src/appInfo';
import { CoverResolver, buildDirectCoverUrl } from '../../src/core/cover';
import { createCustomSourceManager } from '../../src/core/custom-source';
import {
  createHermesSafeFunctionToString,
  createLxUtils,
} from '../../src/core/custom-source/runtime';
import { MusicDiscoveryService } from '../../src/core/discovery';
import {
  pickAlternativeCandidates,
  scoreAlternativeCandidate,
} from '../../src/core/player';
import { PlayableTrack } from '../../src/core/player';

const t = (p: Partial<PlayableTrack> & { id: string; name: string; source: string }): PlayableTrack => ({
  singer: '',
  ...p,
});

describe('v0.1.5 regressions', () => {
  it('keeps APP_VERSION in sync with package.json and app.json', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toBe(appJson.expo.version);
  });

  it('uses song_duration for Kuwo leaderboard items (duration field is a bogus rank counter)', async () => {
    const service = new MusicDiscoveryService({
      transport: async () => ({
        statusCode: 200,
        headers: {},
        bodyText: JSON.stringify({
          musiclist: [
            { id: '162853', name: '难得有情人', artist: '关淑怡', duration: '1', song_duration: '226' },
          ],
        }),
      }),
    });
    const page = await service.getLeaderboardTracks({ platform: 'kw', bangId: '158' });
    expect(page.tracks[0].durationSec).toBe(226);
  });

  it('resolves missing Kuwo / Netease covers lazily and caches them', async () => {
    const calls: string[] = [];
    const resolver = new CoverResolver(async (req) => {
      calls.push(req.url);
      if (req.url.includes('artistpicserver.kuwo.cn')) {
        return { statusCode: 200, headers: {}, bodyText: 'http://img1.kwcdn.kuwo.cn/star/albumcover/500/a.jpg' };
      }
      return {
        statusCode: 200,
        headers: {},
        bodyText: JSON.stringify({ songs: [{ album: { picUrl: 'https://p2.music.126.net/x.jpg' } }] }),
      };
    });
    const kw = { id: 'kw_1', source: 'kw', songmid: '162853' };
    expect(await resolver.resolve(kw)).toBe('http://img1.kwcdn.kuwo.cn/star/albumcover/500/a.jpg');
    expect(await resolver.resolve(kw)).toBe('http://img1.kwcdn.kuwo.cn/star/albumcover/500/a.jpg');
    expect(await resolver.resolve({ id: 'wy_9', source: 'wy', songmid: '9' })).toBe('https://p2.music.126.net/x.jpg');
    expect(calls.length).toBe(2);
    expect(buildDirectCoverUrl({ id: 'tx_1', source: 'tx', meta: { albumMid: 'abc' } })).toContain('M000abc.jpg');
  });

  it('matches the same song on another platform like LX PC switch-source', () => {
    const original = t({ id: 'tx_1', name: '写故事的人', singer: '汪苏泷', source: 'tx', durationSec: 248 });
    const good = t({ id: 'kw_9', name: '写故事的人', singer: '汪苏泷', source: 'kw', durationSec: 249 });
    const live = t({ id: 'kw_8', name: '写故事的人 (Live)', singer: '汪苏泷', source: 'kw', durationSec: 250 });
    const other = t({ id: 'wy_7', name: '写故事的人', singer: '别的歌手', source: 'wy', durationSec: 248 });
    const wrongLength = t({ id: 'kg_6', name: '写故事的人', singer: '汪苏泷', source: 'kg', durationSec: 120 });
    expect(scoreAlternativeCandidate(original, good)).toBeGreaterThan(0);
    expect(pickAlternativeCandidates(original, [live, other, wrongLength, good]).map((x) => x.id)).toEqual(['kw_9']);
  });

  it('gives scripts a Node-like Buffer: toString(base64/hex) and rsaEncrypt exists', () => {
    const utils = createLxUtils();
    const buf = utils.buffer.from('hello', 'utf8');
    expect((buf as unknown as { toString(e: string): string }).toString('base64')).toBe('aGVsbG8=');
    expect((buf as unknown as { toString(e: string): string }).toString('hex')).toBe('68656c6c6f');
    expect(typeof utils.crypto.rsaEncrypt).toBe('function');
    const rnd = utils.crypto.randomBytes(8) as unknown as { toString(e: string): string };
    expect(rnd.toString('hex')).toHaveLength(16);
  });

  it('races all enabled sources in parallel so track A uses source 2 and track B uses source 1 without manual switching', async () => {
    const src1 = `/*!
 * @name Source 1 (has trackB, slow-fails trackA)
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, ({ info }) => new Promise((resolve, reject) => {
  if (info.musicInfo.songmid === 'trackB') {
    resolve('https://s1.test/trackB.mp3');
    return;
  }
  setTimeout(() => reject(new Error('所有音源均失败')), 250);
}));
send(EVENT_NAMES.inited, { status: true, sources: { kw: { type: 'music', qualitys: ['320k', '128k'] } } });`;

    const src2 = `/*!
 * @name Source 2 (has trackA, fails trackB)
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, ({ info }) => new Promise((resolve, reject) => {
  if (info.musicInfo.songmid === 'trackA') {
    setTimeout(() => resolve('https://s2.test/trackA.mp3'), 20);
    return;
  }
  reject(new Error('所有音源均失败'));
}));
send(EVENT_NAMES.inited, { status: true, sources: { kw: { type: 'music', qualitys: ['320k', '128k'] } } });`;

    const manager = createCustomSourceManager({ defaultQuality: 'auto' });
    await manager.addFromScript(src1, { id: 's1', setAsDefault: true });
    await manager.addFromScript(src2, { id: 's2' });

    const startA = Date.now();
    const resA = await manager.resolveMusicUrl({ platform: 'kw', musicInfo: { songmid: 'trackA' } });
    const elapsedA = Date.now() - startA;
    expect(resA.sourceId).toBe('s2');
    expect(resA.url).toBe('https://s2.test/trackA.mp3');
    // Must win via parallel race long before s1's 250ms failure!
    expect(elapsedA).toBeLessThan(180);

    const resB = await manager.resolveMusicUrl({ platform: 'kw', musicInfo: { songmid: 'trackB' } });
    expect(resB.sourceId).toBe('s1');
    expect(resB.url).toBe('https://s1.test/trackB.mp3');
    manager.disposeAll();
  });

  it('scopes source transport cooldown per platform so a kw failure does not penalize wy', async () => {
    let kwCalls = 0;
    let wyCalls = 0;
    const multiPlatform = `/*!
 * @name MultiPlatform Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send, request } = globalThis.lx;
on(EVENT_NAMES.request, ({ source }) => new Promise((resolve, reject) => {
  request('https://api.test/' + source, (err, resp) => {
    if (err || resp.statusCode !== 200) return reject(new Error('HTTP 503'));
    resolve(resp.body.url);
  });
}));
send(EVENT_NAMES.inited, {
  status: true,
  sources: {
    kw: { type: 'music', qualitys: ['320k'] },
    wy: { type: 'music', qualitys: ['320k'] }
  }
});`;
    const backupKw = `/*!
 * @name Backup KW
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async () => 'https://backup.test/kw.mp3');
send(EVENT_NAMES.inited, { status: true, sources: { kw: { type: 'music', qualitys: ['320k'] } } });`;

    const manager = createCustomSourceManager({
      defaultQuality: 'auto',
      transport: async (req) => {
        if (req.url.endsWith('/kw')) {
          kwCalls += 1;
          return { statusCode: 503, headers: {}, bodyText: '' };
        }
        wyCalls += 1;
        return { statusCode: 200, headers: {}, bodyText: JSON.stringify({ url: 'https://wy.test/ok.mp3' }) };
      },
    });
    await manager.addFromScript(multiPlatform, { id: 'mp', setAsDefault: true });
    await manager.addFromScript(backupKw, { id: 'bkw' });

    const r1 = await manager.resolveMusicUrl({ platform: 'kw', musicInfo: { songmid: '1' } });
    expect(r1.sourceId).toBe('bkw');
    expect(kwCalls).toBe(1);

    // wy must still work immediately via mp (not cooled down by kw)
    const rWy = await manager.resolveMusicUrl({ platform: 'wy', musicInfo: { songmid: '2' } });
    expect(rWy.sourceId).toBe('mp');
    expect(wyCalls).toBe(1);
    manager.disposeAll();
  });

  it('rejects dead 0ms URL-template sources via verifyResolvedUrl so live sources win the parallel race', async () => {
    let deadCalls = 0;
    const deadZeroMs = `/*!
 * @name Dead 0ms Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async ({ info }) => 'http://dead.example.test/' + info.musicInfo.songmid + '.mp3');
send(EVENT_NAMES.inited, { status: true, sources: { kw: { type: 'music', qualitys: ['320k'] } } });`;

    const liveSource = `/*!
 * @name Live Real Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, ({ info }) => new Promise((resolve) => {
  setTimeout(() => resolve('https://live.example.test/' + info.musicInfo.songmid + '.mp3'), 30);
}));
send(EVENT_NAMES.inited, { status: true, sources: { kw: { type: 'music', qualitys: ['320k'] } } });`;

    const manager = createCustomSourceManager({
      defaultQuality: 'auto',
      verifyResolvedUrl: async (url) => {
        if (url.includes('dead.example.test')) {
          deadCalls += 1;
          throw new Error('Audio URL unreachable (HTTP 521)');
        }
      },
    });
    await manager.addFromScript(deadZeroMs, { id: 'dead_src', setAsDefault: true });
    await manager.addFromScript(liveSource, { id: 'live_src' });

    const r1 = await manager.resolveMusicUrl({ platform: 'kw', musicInfo: { songmid: 'a' } });
    expect(r1.sourceId).toBe('live_src');
    expect(deadCalls).toBe(1);

    // Dead source is now in cooldown for kw, so song 2 skips it completely
    const r2 = await manager.resolveMusicUrl({ platform: 'kw', musicInfo: { songmid: 'b' } });
    expect(r2.sourceId).toBe('live_src');
    expect(deadCalls).toBe(1);
    manager.disposeAll();
  });

  it('matches parenthesized singer aliases like "en (王翊恩)" against "en" or "王翊恩"', () => {
    const original = t({
      id: 'tx_00018SPx2ybYmO',
      name: '如果爱忘了',
      singer: 'en (王翊恩)',
      source: 'tx',
      durationSec: 213,
    });
    const kwAlias = t({
      id: 'kw_1',
      name: '如果爱忘了',
      singer: 'en',
      source: 'kw',
      durationSec: 214,
    });
    const wyFull = t({
      id: 'wy_2',
      name: '如果爱忘了',
      singer: 'en（王翊恩）',
      source: 'wy',
      durationSec: 214,
    });
    expect(scoreAlternativeCandidate(original, kwAlias)).toBeGreaterThan(0);
    expect(scoreAlternativeCandidate(original, wyFull)).toBeGreaterThan(0);
  });

  it('normalizes Hermes [bytecode] Function.prototype.toString for selfDefending sources', () => {
    const wrappedMultiline = createHermesSafeFunctionToString(
      () => 'function () {\n    [bytecode]\n}'
    );
    const wrappedSingleLine = createHermesSafeFunctionToString(
      () => 'function () { [bytecode] }'
    );
    const dummyFn = () => undefined;

    const outMultiline = wrappedMultiline.call(dummyFn);
    const outSingleLine = wrappedSingleLine.call(dummyFn);

    expect(outMultiline).toBe("function(){return'x';}");
    expect(outSingleLine).toBe("function(){return'x';}");
    expect(outMultiline.search('(((.+)+)+)+$')).toBe(0);
    expect(new RegExp("\\w+ *\\(\\) *{\\w+ *['|\"].+['|\"];? *}").test(outMultiline)).toBe(true);
  });

  it('preserves native and normal Function.prototype.toString outputs', () => {
    const nativeStr = 'function fetch() { [native code] }';
    const v8Str = 'function foo() { return 1; }';
    const dummyFn = () => undefined;

    expect(createHermesSafeFunctionToString(() => nativeStr).call(dummyFn)).toBe(nativeStr);
    expect(createHermesSafeFunctionToString(() => v8Str).call(dummyFn)).toBe(v8Str);
  });
});
