import { describe, expect, it } from 'vitest';
import {
  createCustomSourceRuntime,
  CustomSourceError,
  decodeCustomSourceScript,
  encodeCustomSourceScriptGz,
  HttpTransport,
  isValidAudioUrl,
  parseScriptMetadata,
} from '@/core/custom-source';

describe('Truth Invariants: LX Music Custom Source Runtime', () => {
  it('parses banner metadata including Unicode names and handles missing tags', () => {
    const meta = parseScriptMetadata(`/*!
 * @name         星海音乐源
 * @description  GDAPI | 聚合
 * @version      v3.2.22
 * @author       万去了了
 * @homepage     https://zddyr.top/
 */`);
    expect(meta).toEqual({
      name: '星海音乐源',
      description: 'GDAPI | 聚合',
      version: 'v3.2.22',
      author: '万去了了',
      homepage: 'https://zddyr.top/',
    });

    const minimal = parseScriptMetadata('// no tags');
    expect(minimal.name).toBe('Unnamed Custom Source');
    expect(minimal.version).toBe('1.0.0');
  });

  it('round-trips gz_ compressed custom source scripts and rejects corrupt payloads', () => {
    const plain = `const { EVENT_NAMES, send } = globalThis.lx; send(EVENT_NAMES.inited, { status: true, sources: {} });`;
    const compressed = encodeCustomSourceScriptGz(plain);
    expect(compressed.startsWith('gz_')).toBe(true);
    expect(decodeCustomSourceScript(compressed)).toBe(plain);

    expect(() => decodeCustomSourceScript('')).toThrowError(CustomSourceError);
    expect(() => decodeCustomSourceScript('gz_')).toThrowError(CustomSourceError);
    expect(() => decodeCustomSourceScript('gz_!not-valid-base64!')).toThrowError(
      CustomSourceError
    );
  });

  it('runs a real-world XingHai-style script with globalThis.lx, utils.buffer, lx.request, and strips lyric action in v1', async () => {
    const seenRequests: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
    const transport: HttpTransport = async (req) => {
      seenRequests.push({ url: req.url, method: req.method, headers: req.headers });
      return {
        statusCode: 200,
        headers: { 'content-type': 'application/json' },
        bodyText: JSON.stringify({
          code: 0,
          url: 'http://stream.audio.test/kw/663520841.flac',
        }),
      };
    };

    const rawScript = encodeCustomSourceScriptGz(`/*!
 * @name         星海音乐源
 * @version      v3.2.22
 */
const { EVENT_NAMES, request, on, send, env } = globalThis.lx;
if (env !== 'mobile') throw new Error('Expected mobile env');

const buf = globalThis.lx.utils.buffer.from('Tiếng Việt & 中文', 'utf-8');
const b64 = globalThis.lx.utils.buffer.bufToString(buf, 'base64');
const decoded = globalThis.lx.utils.buffer.bufToString(
  globalThis.lx.utils.buffer.from(b64, 'base64'),
  'utf-8'
);
if (decoded !== 'Tiếng Việt & 中文') throw new Error('UTF-8 buffer round-trip failed');

on(EVENT_NAMES.request, async ({ action, source, info }) => {
  if (action === 'musicUrl') {
    return new Promise((resolve, reject) => {
      request('https://api.music.test/v1/url?id=' + info.musicInfo.songmid + '&q=' + info.type, {
        method: 'GET',
        timeout: 3000,
        headers: { 'User-Agent': 'lx-music', 'X-Source': source }
      }, (err, resp) => {
        if (err) return reject(err);
        if (resp.statusCode !== 200) return reject(new Error('HTTP ' + resp.statusCode));
        resolve(resp.body.url);
      });
    });
  }
  if (action === 'pic') return 'https://img.music.test/cover.jpg';
  return null;
});

send(EVENT_NAMES.updateAlert, { log: 'v3.2.22 ready' });
send(EVENT_NAMES.inited, {
  openDevMode: false,
  status: true,
  sources: {
    kw: {
      name: '酷我音乐',
      type: 'music',
      actions: ['musicUrl', 'lyric', 'pic'],
      qualitys: ['128k', '320k', 'flac']
    }
  }
});`);

    const alerts: string[] = [];
    const handle = await createCustomSourceRuntime(rawScript, {
      transport,
      onUpdateAlert: (a) => {
        if (a.log) alerts.push(a.log);
      },
    });

    expect(handle.metadata.name).toBe('星海音乐源');
    expect(alerts).toEqual(['v3.2.22 ready']);
    expect(handle.sources.kw.declaredActions).toEqual(['musicUrl', 'lyric', 'pic']);
    expect(handle.sources.kw.activeActions).toEqual(['musicUrl', 'pic']);

    const audioUrl = await handle.requestMusicUrl({
      source: 'kw',
      musicInfo: { songmid: '663520841', name: 'Như Một Người Rưng' },
      quality: 'flac',
    });
    expect(audioUrl).toBe('http://stream.audio.test/kw/663520841.flac');
    expect(seenRequests).toHaveLength(1);
    expect(seenRequests[0].headers['User-Agent']).toBe('lx-music');
    expect(seenRequests[0].headers['X-Source']).toBe('kw');

    const picUrl = await handle.requestPicUrl({
      source: 'kw',
      musicInfo: { songmid: '663520841' },
    });
    expect(picUrl).toBe('https://img.music.test/cover.jpg');
    handle.dispose();
  });

  it('supports window.lx alias and pure-JS crypto/zlib utilities', async () => {
    const script = `
const { EVENT_NAMES, on, send, utils } = window.lx;
const hash = utils.crypto.md5('lx-music-ios');
if (!/^[0-9a-f]{32}$/.test(hash)) throw new Error('Invalid md5');
on(EVENT_NAMES.request, async () => {
  const zipped = await utils.zlib.deflate(utils.buffer.from('ok', 'utf-8'));
  const unzipped = utils.buffer.bufToString(await utils.zlib.inflate(zipped), 'utf-8');
  return 'https://cdn.audio.test/' + unzipped + '/' + hash + '.mp3';
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: { tx: { type: 'music', qualitys: ['128k', 'flac24bit'] } }
});`;

    const handle = await createCustomSourceRuntime(script);
    const url = await handle.requestMusicUrl({
      source: 'tx',
      musicInfo: { id: 'tx_1' },
      quality: 'flac24bit',
    });
    expect(url).toMatch(/^https:\/\/cdn\.audio\.test\/ok\/[0-9a-f]{32}\.mp3$/);
    handle.dispose();
  });

  it('rejects invalid, empty, or unsafe audio URLs', async () => {
    expect(isValidAudioUrl('https://cdn.test/song.flac')).toBe(true);
    expect(isValidAudioUrl('http://127.0.0.1:8080/track.mp3')).toBe(true);
    expect(isValidAudioUrl('')).toBe(false);
    expect(isValidAudioUrl('   ')).toBe(false);
    expect(isValidAudioUrl(null)).toBe(false);
    expect(isValidAudioUrl('javascript:alert(1)')).toBe(false);
    expect(isValidAudioUrl('file:///etc/passwd')).toBe(false);
    expect(isValidAudioUrl('/relative/path.mp3')).toBe(false);

    const badReturns: unknown[] = [
      '',
      null,
      'javascript:alert(1)',
      'file:///var/mobile/a.mp3',
      '/local.mp3',
      { notUrl: true },
    ];

    for (const badVal of badReturns) {
      const script = `
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async () => (${JSON.stringify(badVal)}));
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', qualitys: ['320k'] } }
});`;
      const handle = await createCustomSourceRuntime(script);
      await expect(
        handle.requestMusicUrl({
          source: 'kw',
          musicInfo: { id: '1' },
          quality: '320k',
        })
      ).rejects.toMatchObject({ code: 'INVALID_AUDIO_URL' });
      handle.dispose();
    }
  });

  it('fails cleanly on init timeout, status=false, syntax errors, and network errors', async () => {
    await expect(
      createCustomSourceRuntime('const x = 1;', { timeoutMs: 80 })
    ).rejects.toMatchObject({ code: 'INIT_TIMEOUT' });

    await expect(
      createCustomSourceRuntime(
        `globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, { status: false });`
      )
    ).rejects.toMatchObject({ code: 'INIT_FAILED' });

    await expect(
      createCustomSourceRuntime('const broken = (;')
    ).rejects.toMatchObject({ code: 'RUNTIME_EVAL_ERROR' });

    const failingTransport: HttpTransport = async () => {
      throw new Error('Network unreachable');
    };
    const handle = await createCustomSourceRuntime(
      `
const { EVENT_NAMES, request, on, send } = globalThis.lx;
on(EVENT_NAMES.request, () => new Promise((resolve, reject) => {
  request('https://api.music.test/fail', (err) => {
    if (err) return reject(err);
    resolve('https://api.music.test/never.mp3');
  });
}));
send(EVENT_NAMES.inited, { status: true, sources: { wy: { type: 'music', qualitys: ['128k'] } } });`,
      { transport: failingTransport }
    );

    await expect(
      handle.requestMusicUrl({ source: 'wy', musicInfo: { id: 'wy_1' }, quality: '128k' })
    ).rejects.toThrow('Network unreachable');
    handle.dispose();
  });
});
