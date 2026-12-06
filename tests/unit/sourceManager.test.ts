import { describe, expect, it } from 'vitest';
import {
  buildQualityFallbackChain,
  createCustomSourceManager,
  CustomSourceError,
  encodeCustomSourceScriptGz,
  HttpTransport,
} from '@/core/custom-source';

const MAKE_SOURCE_SCRIPT = (opts: {
  name: string;
  platform: string;
  qualities: string[];
  failQualities?: string[];
  baseUrl: string;
}) => `/*!
 * @name ${opts.name}
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send, currentScript } = globalThis.lx;
if (currentScript.name !== ${JSON.stringify(opts.name)}) {
  throw new Error('currentScript alias mismatch');
}
on(EVENT_NAMES.request, async ({ action, info }) => {
  if (action !== 'musicUrl') return null;
  const failList = ${JSON.stringify(opts.failQualities ?? [])};
  if (failList.includes(info.type)) {
    throw new Error('Quality unavailable: ' + info.type);
  }
  return ${JSON.stringify(opts.baseUrl)} + '/' + info.musicInfo.songmid + '_' + info.type + '.flac';
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: {
    ${opts.platform}: {
      name: ${JSON.stringify(opts.name)},
      type: 'music',
      actions: ['musicUrl', 'lyric', 'pic'],
      qualitys: ${JSON.stringify(opts.qualities)}
    }
  }
});`;

describe('CustomSourceManager (Phase 2)', () => {
  it('builds smart quality fallback chains from preferred quality downward', () => {
    expect(buildQualityFallbackChain('auto', ['128k', '320k', 'flac'])).toEqual([
      '320k',
      '128k',
      'flac',
    ]);
    expect(buildQualityFallbackChain('flac24bit', ['128k', '320k', 'flac'])).toEqual([
      'flac',
      '320k',
      '128k',
    ]);
    expect(
      buildQualityFallbackChain('flac', ['128k', '320k', 'flac', 'flac24bit'])
    ).toEqual(['flac', '320k', '128k', 'flac24bit']);
    expect(buildQualityFallbackChain('128k', ['320k', 'flac'])).toEqual([
      '320k',
      'flac',
    ]);
  });

  it('aborts remaining quality retries on the same source when server token/network fails', async () => {
    let attempts = 0;
    const tokenFailScript = `/*!
 * @name Token Fail Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send, request } = globalThis.lx;
on(EVENT_NAMES.request, async () => {
  return new Promise((_, reject) => {
    request('https://api.test/token', (err) => {
      reject(err || new Error('酷我取链失败: 获取服务器令牌失败，请检查网络后重试'));
    });
  });
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] } }
});`;

    const manager = createCustomSourceManager({
      defaultQuality: 'auto',
      transport: async () => {
        attempts += 1;
        return { statusCode: 500, headers: {}, bodyText: '' };
      },
    });
    await manager.addFromScript(tokenFailScript, { id: 'src_token_fail' });

    await expect(
      manager.resolveMusicUrl({ platform: 'kw', musicInfo: { songmid: '99' } })
    ).rejects.toThrow('获取服务器令牌失败');
    expect(attempts).toBe(1);
    manager.disposeAll();
  });

  it('adds sources from script (plain & gz_) and URL, reports init status, and toggles enable/default', async () => {
    const remoteScript = MAKE_SOURCE_SCRIPT({
      name: 'Remote Source',
      platform: 'tx',
      qualities: ['128k', '320k'],
      baseUrl: 'https://remote.audio.test',
    });

    const transport: HttpTransport = async (req) => {
      if (req.url === 'https://scripts.test/remote.js') {
        return {
          statusCode: 200,
          headers: { 'content-type': 'application/javascript' },
          bodyText: remoteScript,
        };
      }
      const emptyHeaders: Record<string, string> = {};
      return { statusCode: 404, headers: emptyHeaders, bodyText: 'Not found' };
    };

    const manager = createCustomSourceManager({
      defaultQuality: 'flac24bit',
      transport,
    });

    const s1 = await manager.addFromScript(
      encodeCustomSourceScriptGz(
        MAKE_SOURCE_SCRIPT({
          name: 'Local Gz Source',
          platform: 'kw',
          qualities: ['128k', '320k', 'flac', 'flac24bit'],
          baseUrl: 'https://primary.audio.test',
        })
      ),
      { id: 'src_primary' }
    );
    expect(s1.initStatus).toBe('ready');
    expect(s1.isDefault).toBe(true);
    expect(s1.supportedPlatforms).toEqual(['kw']);

    const s2 = await manager.addFromUrl('https://scripts.test/remote.js', {
      id: 'src_remote',
      setAsDefault: true,
    });
    expect(s2.initStatus).toBe('ready');
    expect(s2.isDefault).toBe(true);
    expect(s2.originUrl).toBe('https://scripts.test/remote.js');

    const bad = await manager.addFromScript('const broken = (;', { id: 'src_bad' });
    expect(bad.initStatus).toBe('failed');
    expect(bad.initError).toBeTruthy();

    await expect(manager.addFromUrl('javascript:alert(1)')).rejects.toThrowError(
      CustomSourceError
    );

    const disabled = await manager.setSourceEnabled('src_remote', false);
    expect(disabled.enabled).toBe(false);
    expect(disabled.initStatus).toBe('idle');
    expect(manager.getDefaultSourceId()).toBe('src_primary');

    manager.disposeAll();
  });

  it('falls back across qualities and across backup sources seamlessly', async () => {
    const manager = createCustomSourceManager({ defaultQuality: 'flac24bit' });

    await manager.addFromScript(
      MAKE_SOURCE_SCRIPT({
        name: 'Primary Flaky',
        platform: 'kw',
        qualities: ['128k', '320k', 'flac', 'flac24bit'],
        failQualities: ['flac24bit', 'flac'],
        baseUrl: 'https://primary.audio.test',
      }),
      { id: 'primary', setAsDefault: true }
    );

    const resolved1 = await manager.resolveMusicUrl({
      platform: 'kw',
      musicInfo: { songmid: '1001' },
    });
    expect(resolved1.quality).toBe('320k');
    expect(resolved1.sourceId).toBe('primary');
    expect(resolved1.url).toBe('https://primary.audio.test/1001_320k.flac');

    // Add a backup source and make primary fail all qualities
    await manager.addFromScript(
      MAKE_SOURCE_SCRIPT({
        name: 'Primary All Fail',
        platform: 'kw',
        qualities: ['128k', '320k'],
        failQualities: ['128k', '320k'],
        baseUrl: 'https://primary.audio.test',
      }),
      { id: 'primary', setAsDefault: true }
    );
    await manager.addFromScript(
      MAKE_SOURCE_SCRIPT({
        name: 'Backup Stable',
        platform: 'kw',
        qualities: ['128k', 'flac'],
        baseUrl: 'https://backup.audio.test',
      }),
      { id: 'backup' }
    );

    const resolved2 = await manager.resolveMusicUrl({
      platform: 'kw',
      musicInfo: { songmid: '2002' },
    });
    expect(resolved2.sourceId).toBe('backup');
    expect(resolved2.quality).toBe('flac');
    expect(resolved2.url).toBe('https://backup.audio.test/2002_flac.flac');

    manager.disposeAll();
  });

  it('never overwrites hydrated custom_source_1 when adding more sources and auto-demotes failing primary source', async () => {
    let primaryAttempts = 0;
    const failingPrimary = `/*!
 * @name Primary Token Down
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send, request } = globalThis.lx;
on(EVENT_NAMES.request, async () => {
  return new Promise((_, reject) => {
    request('https://primary.down/token', (err) => {
      reject(err || new Error('酷我取链失败: 获取服务器令牌失败，请检查网络后重试'));
    });
  });
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } }
});`;

    const healthyBackup = MAKE_SOURCE_SCRIPT({
      name: 'Backup Fast Source',
      platform: 'kw',
      qualities: ['128k', '320k'],
      baseUrl: 'https://fast-backup.audio.test',
    });

    const manager = createCustomSourceManager({
      defaultQuality: 'auto',
      transport: async () => {
        primaryAttempts += 1;
        return { statusCode: 503, headers: {}, bodyText: '' };
      },
    });

    // Simulate app restart hydration restoring explicit custom_source_1
    await manager.addFromScript(failingPrimary, {
      id: 'custom_source_1',
      setAsDefault: true,
    });
    // Now user imports a 2nd source with NO explicit id -> must allocate custom_source_2, NOT overwrite custom_source_1!
    const added2 = await manager.addFromScript(healthyBackup);
    const added3 = await manager.addFromScript(healthyBackup);

    expect(added2.id).toBe('custom_source_2');
    expect(added3.id).toBe('custom_source_3');
    expect(manager.listSources()).toHaveLength(3);

    // Song 1 tries primary (fails once -> enters cooldown) then falls back to custom_source_2
    const song1 = await manager.resolveMusicUrl({
      platform: 'kw',
      musicInfo: { songmid: 's1' },
    });
    expect(song1.sourceId).toBe('custom_source_2');
    expect(primaryAttempts).toBe(1);

    // Song 2 immediately uses healthy custom_source_2 without wasting time hitting cooling-down primary!
    const song2 = await manager.resolveMusicUrl({
      platform: 'kw',
      musicInfo: { songmid: 's2' },
    });
    expect(song2.sourceId).toBe('custom_source_2');
    expect(primaryAttempts).toBe(1);

    manager.disposeAll();
  });
});
