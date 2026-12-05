import { describe, expect, it } from 'vitest';
import { HttpTransport } from '@/core/custom-source';
import { createMusicDiscoveryService } from '@/core/discovery';

describe('MusicDiscoveryService (Phase 3)', () => {
  it('parses search results across kw, kg, wy, tx, and mg platforms', async () => {
    const transport: HttpTransport = async (req) => {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (req.url.includes('search.kuwo.cn')) {
        return {
          statusCode: 200,
          headers,
          bodyText: JSON.stringify({
            TOTAL: '1',
            abslist: [
              {
                MUSICRID: 'MUSIC_663520841',
                SONGNAME: 'Như Một Người Rưng &amp; Mix',
                ARTIST: 'Osad',
                ALBUM: 'Single',
                DURATION: '177',
                web_albumpic_short: '120/44/3072492171.jpg',
              },
            ],
          }),
        };
      }
      if (req.url.includes('songsearch.kugou.com')) {
        return {
          statusCode: 200,
          headers,
          bodyText: JSON.stringify({
            data: {
              total: 1,
              lists: [
                {
                  Audioid: 272385404,
                  FileHash: 'A62A1BEB13F9543BE8FF83A5C007CF94',
                  SongName: '我看过',
                  SingerName: 'KG Artist',
                  AlbumName: 'KG Album',
                  Duration: 156,
                },
              ],
            },
          }),
        };
      }
      if (req.url.includes('music.163.com')) {
        return {
          statusCode: 200,
          headers,
          bodyText: JSON.stringify({
            result: {
              songCount: 1,
              songs: [
                {
                  id: 3317929676,
                  name: 'Netease Song',
                  ar: [{ name: 'WY Artist' }],
                  al: { name: 'WY Album', picUrl: 'https://p2.music.126.net/1.jpg' },
                  dt: 250000,
                },
              ],
            },
          }),
        };
      }
      if (req.url.includes('u.y.qq.com')) {
        return {
          statusCode: 200,
          headers,
          bodyText: JSON.stringify({
            req: {
              data: {
                meta: { sum: 1 },
                body: {
                  song: {
                    list: [
                      {
                        mid: '0028t0n12nBn9U',
                        name: 'QQ Song',
                        singer: [{ name: 'TX Artist' }],
                        album: { mid: '000A1M903iHvyT', name: 'TX Album' },
                        interval: 248,
                      },
                    ],
                  },
                },
              },
            },
          }),
        };
      }
      return {
        statusCode: 200,
        headers,
        bodyText: JSON.stringify({
          pgt: 1,
          musics: [
            {
              copyrightId: '60054701934',
              songName: 'Migu Song',
              singerName: 'MG Artist',
              albumName: 'MG Album',
              cover: 'https://img.migu.cn/1.jpg',
            },
          ],
        }),
      };
    };

    const service = createMusicDiscoveryService({ transport });

    const kw = await service.searchTracks({ query: 'osad', platform: 'kw' });
    expect(kw.tracks[0].id).toBe('kw_663520841');
    expect(kw.tracks[0].name).toBe('Như Một Người Rưng & Mix');

    const kg = await service.searchTracks({ query: 'kg', platform: 'kg' });
    expect(kg.tracks[0].hash).toBe('A62A1BEB13F9543BE8FF83A5C007CF94');

    const wy = await service.searchTracks({ query: 'wy', platform: 'wy' });
    expect(wy.tracks[0].id).toBe('wy_3317929676');
    expect(wy.tracks[0].durationSec).toBe(250);

    const tx = await service.searchTracks({ query: 'tx', platform: 'tx' });
    expect(tx.tracks[0].id).toBe('tx_0028t0n12nBn9U');
    expect(tx.tracks[0].picUrl).toContain('000A1M903iHvyT');

    const mg = await service.searchTracks({ query: 'mg', platform: 'mg' });
    expect(mg.tracks[0].id).toBe('mg_60054701934');
  });

  it('fetches Kuwo leaderboard and featured songlists', async () => {
    const transport: HttpTransport = async (req) => {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (req.url.includes('kbangserver.kuwo.cn')) {
        return {
          statusCode: 200,
          headers,
          bodyText: JSON.stringify({
            num: '1',
            musiclist: [{ id: '999', name: 'Top 1 Song', artist: 'Top Artist', duration: '200' }],
          }),
        };
      }
      return {
        statusCode: 200,
        headers,
        bodyText: JSON.stringify({
          data: {
            data: [{ id: 'pl_9', name: 'Hot List', uname: 'Editor', listencnt: '12000', total: 20, img: '' }],
          },
        }),
      };
    };

    const service = createMusicDiscoveryService({ transport });
    const lb = await service.getLeaderboardTracks({ platform: 'kw', bangId: '16' });
    expect(lb.tracks).toHaveLength(1);
    expect(lb.tracks[0].id).toBe('kw_999');

    const lists = await service.getFeaturedSonglists({ platform: 'kw' });
    expect(lists[0].name).toBe('Hot List');
  });
});
