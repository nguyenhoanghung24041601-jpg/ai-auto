import { HttpTransport } from '../custom-source';
import { PlayableTrack } from '../player';
import {
  DiscoveryPlatform,
  LeaderboardInfo,
  PlatformInfo,
  SearchResultPage,
  SonglistSummary,
} from './types';

export const DISCOVERY_PLATFORMS: readonly PlatformInfo[] = [
  { id: 'kw', name: 'Kuwo (KW)', shortLabel: 'KW', accentColor: '#eab308' },
  { id: 'kg', name: 'Kugou (KG)', shortLabel: 'KG', accentColor: '#3b82f6' },
  { id: 'tx', name: 'QQ Music (TX)', shortLabel: 'TX', accentColor: '#10b981' },
  { id: 'wy', name: 'Netease (WY)', shortLabel: 'WY', accentColor: '#ef4444' },
  { id: 'mg', name: 'Migu (MG)', shortLabel: 'MG', accentColor: '#ec4899' },
];

export const LEADERBOARD_CATALOG: Readonly<Record<DiscoveryPlatform, readonly LeaderboardInfo[]>> = {
  kw: [
    { id: 'kw__93', bangId: '93', name: 'Tăng hạng 飙升榜', platform: 'kw', description: 'Tăng lượt nghe nhanh nhất tuần' },
    { id: 'kw__158', bangId: '158', name: 'Douyin 抖音热歌榜', platform: 'kw', description: 'Nhạc hot Douyin (có cả bài cũ viral lại)' },
    { id: 'kw__17', bangId: '17', name: 'Nhạc mới 新歌榜', platform: 'kw', description: 'Bài hát mới phát hành' },
    { id: 'kw__16', bangId: '16', name: 'Nhạc hot 热歌榜', platform: 'kw', description: 'Phổ biến nhất trên Kuwo' },
    { id: 'kw__153', bangId: '153', name: 'Mạng xã hội mới 网红新歌榜', platform: 'kw', description: 'Bài mới hot trên mạng' },
    { id: 'kw__176', bangId: '176', name: 'DJ 嗨歌榜', platform: 'kw', description: 'Bản DJ / remix' },
    { id: 'kw__284', bangId: '284', name: 'Bình luận hot 热评榜', platform: 'kw', description: 'Nhiều bình luận nhất' },
    { id: 'kw__187', bangId: '187', name: 'Xu hướng 流行趋势榜', platform: 'kw', description: 'Nhạc thịnh hành' },
    { id: 'kw__182', bangId: '182', name: 'Quảng Đông 粤语榜', platform: 'kw', description: 'Nhạc Quảng Đông' },
    { id: 'kw__22', bangId: '22', name: 'Âu Mỹ 欧美榜', platform: 'kw', description: 'Nhạc Âu Mỹ' },
    { id: 'kw__183', bangId: '183', name: 'Nhật 日语榜', platform: 'kw', description: 'Nhạc Nhật' },
    { id: 'kw__184', bangId: '184', name: 'Hàn 韩语榜', platform: 'kw', description: 'Nhạc Hàn' },
  ],
  kg: [
    { id: 'kg__8888', bangId: '8888', name: 'Kugou TOP 500', platform: 'kg', description: 'Top 500 bài nghe nhiều nhất' },
    { id: 'kg__6666', bangId: '6666', name: 'Kugou Bảng Tăng Hạng', platform: 'kg', description: 'Tăng trưởng nhanh nhất' },
    { id: 'kg__31308', bangId: '31308', name: 'Nhạc Hoa Mới', platform: 'kg', description: 'Phát hành mới' },
  ],
  tx: [
    { id: 'tx__26', bangId: '26', name: 'QQ Nhạc Hot', platform: 'tx', description: 'Top bảng xếp hạng QQ Music' },
    { id: 'tx__27', bangId: '27', name: 'QQ Nhạc Mới', platform: 'tx', description: 'Bài mới thịnh hành' },
    { id: 'tx__4', bangId: '4', name: 'QQ Chỉ Số Thịnh Hành', platform: 'tx', description: 'Xu hướng nghe hàng ngày' },
  ],
  wy: [
    { id: 'wy__19723756', bangId: '19723756', name: 'Netease Bảng Tăng Hạng', platform: 'wy', description: 'Cập nhật mỗi ngày' },
    { id: 'wy__3779629', bangId: '3779629', name: 'Netease Nhạc Mới', platform: 'wy', description: 'Mới phát hành' },
    { id: 'wy__3778678', bangId: '3778678', name: 'Netease Nhạc Hot', platform: 'wy', description: 'Top nghe nhiều nhất' },
  ],
  mg: [
    { id: 'mg__27553319', bangId: '27553319', name: 'Migu Nhạc Mới', platform: 'mg', description: 'Bảng nhạc mới Migu' },
    { id: 'mg__27186466', bangId: '27186466', name: 'Migu Nhạc Hot', platform: 'mg', description: 'Top phổ biến Migu' },
  ],
};

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asString(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return fallback;
}

function asNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

const defaultDiscoveryTransport: HttpTransport = async (req) => {
  const response = await fetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    signal: req.signal,
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const bodyText = await response.text();
  return { statusCode: response.status, headers, bodyText };
};

export interface MusicDiscoveryServiceOptions {
  readonly transport?: HttpTransport;
  readonly timeoutMs?: number;
}

export class MusicDiscoveryService {
  private readonly transport: HttpTransport;
  private readonly timeoutMs: number;

  constructor(options: MusicDiscoveryServiceOptions = {}) {
    this.transport = options.transport ?? defaultDiscoveryTransport;
    this.timeoutMs = options.timeoutMs ?? 12000;
  }

  getPlatforms(): readonly PlatformInfo[] {
    return DISCOVERY_PLATFORMS;
  }

  getLeaderboards(platform: DiscoveryPlatform): readonly LeaderboardInfo[] {
    return LEADERBOARD_CATALOG[platform] ?? [];
  }

  async searchTracks(params: {
    query: string;
    platform: DiscoveryPlatform;
    page?: number;
    limit?: number;
  }): Promise<SearchResultPage> {
    const query = params.query.trim();
    const page = Math.max(1, Math.trunc(params.page ?? 1));
    const limit = Math.min(50, Math.max(1, Math.trunc(params.limit ?? 20)));

    if (!query) {
      return { tracks: [], total: 0, page, limit, hasMore: false };
    }

    switch (params.platform) {
      case 'kw':
        return this.searchKuwo(query, page, limit);
      case 'kg':
        return this.searchKugou(query, page, limit);
      case 'wy':
        return this.searchNetease(query, page, limit);
      case 'tx':
        return this.searchQQ(query, page, limit);
      case 'mg':
        return this.searchMigu(query, page, limit);
    }
  }

  async getLeaderboardTracks(params: {
    platform: DiscoveryPlatform;
    bangId: string;
    page?: number;
    limit?: number;
  }): Promise<SearchResultPage> {
    const page = Math.max(1, Math.trunc(params.page ?? 1));
    const limit = Math.min(50, Math.max(1, Math.trunc(params.limit ?? 30)));

    switch (params.platform) {
      case 'kw':
        return this.fetchKuwoLeaderboard(params.bangId, page, limit);
      case 'wy':
        return this.fetchNeteasePlaylistTracks(params.bangId, page, limit);
      case 'kg':
        return this.fetchKugouLeaderboard(params.bangId, page, limit);
      case 'tx':
        return this.fetchQQLeaderboard(params.bangId, page, limit);
      case 'mg':
        return this.fetchMiguLeaderboard(params.bangId, page, limit);
    }
  }

  async getFeaturedSonglists(params: {
    platform: DiscoveryPlatform;
    page?: number;
    limit?: number;
  }): Promise<SonglistSummary[]> {
    const page = Math.max(1, Math.trunc(params.page ?? 1));
    const limit = Math.min(30, Math.max(1, Math.trunc(params.limit ?? 12)));

    if (params.platform === 'kw') {
      const url = `https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList?loginUid=0&loginSid=0&appUid=76039576&pn=${page}&rn=${limit}&order=hot`;
      const json = await this.fetchJson(url);
      const dataObj = isRecord(json) && isRecord(json.data) ? json.data : null;
      const list = dataObj && Array.isArray(dataObj.data) ? dataObj.data : [];
      return list.filter(isRecord).map((item) => ({
        id: asString(item.id),
        name: decodeHtmlEntities(asString(item.name, 'Playlist')),
        author: decodeHtmlEntities(asString(item.uname, 'Kuwo')),
        playCount: asString(item.listencnt, '0'),
        total: asNumber(item.total, 0),
        picUrl: asString(item.img),
        platform: 'kw',
        description: decodeHtmlEntities(asString(item.desc)),
      }));
    }

    if (params.platform === 'wy') {
      const offset = (page - 1) * limit;
      const url = `https://music.163.com/api/playlist/list?cat=all&order=hot&offset=${offset}&limit=${limit}`;
      const json = await this.fetchJson(url);
      const playlists = isRecord(json) && Array.isArray(json.playlists) ? json.playlists : [];
      return playlists.filter(isRecord).map((item) => {
        const creator = isRecord(item.creator) ? item.creator : null;
        return {
          id: asString(item.id),
          name: asString(item.name, 'Playlist'),
          author: creator ? asString(creator.nickname, 'Netease') : 'Netease',
          playCount: asString(item.playCount, '0'),
          total: asNumber(item.trackCount, 0),
          picUrl: asString(item.coverImgUrl),
          platform: 'wy',
          description: asString(item.description),
        };
      });
    }

    // Fallback: surface platform leaderboards as browsable playlists for kg/tx/mg
    return this.getLeaderboards(params.platform).map((lb) => ({
      id: lb.bangId,
      name: lb.name,
      author: params.platform.toUpperCase(),
      playCount: 'Hot',
      total: 30,
      picUrl: '',
      platform: params.platform,
      description: lb.description,
    }));
  }

  async getSonglistTracks(params: {
    platform: DiscoveryPlatform;
    songlistId: string;
    page?: number;
    limit?: number;
  }): Promise<SearchResultPage> {
    const page = Math.max(1, Math.trunc(params.page ?? 1));
    const limit = Math.min(50, Math.max(1, Math.trunc(params.limit ?? 30)));

    if (params.platform === 'kw') {
      const url = `https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=${encodeURIComponent(params.songlistId)}&pn=${page - 1}&rn=${limit}&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1`;
      const json = await this.fetchJson(url);
      const rawList = isRecord(json) && Array.isArray(json.musiclist) ? json.musiclist : [];
      const total = isRecord(json) ? asNumber(json.total, rawList.length) : rawList.length;
      const tracks = rawList.filter(isRecord).map((item) => this.parseKuwoTrack(item));
      return { tracks, total, page, limit, hasMore: page * limit < total };
    }

    if (params.platform === 'wy') {
      return this.fetchNeteasePlaylistTracks(params.songlistId, page, limit);
    }

    return this.getLeaderboardTracks({
      platform: params.platform,
      bangId: params.songlistId,
      page,
      limit,
    });
  }

  private async searchKuwo(
    query: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(query)}&pn=${page - 1}&rn=${limit}&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1`;
    const json = await this.fetchJson(url);
    const abslist = isRecord(json) && Array.isArray(json.abslist) ? json.abslist : [];
    const total = isRecord(json) ? asNumber(json.TOTAL, abslist.length) : abslist.length;
    const tracks = abslist.filter(isRecord).map((item) => this.parseKuwoTrack(item));
    return { tracks, total, page, limit, hasMore: page * limit < total };
  }

  private async searchKugou(
    query: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://songsearch.kugou.com/song_search_v2?keyword=${encodeURIComponent(query)}&page=${page}&pagesize=${limit}&userid=0&clientver=&platform=WebFilter&filter=2&iscorrection=1&privilege_filter=0`;
    const json = await this.fetchJson(url);
    const dataObj = isRecord(json) && isRecord(json.data) ? json.data : null;
    const list = dataObj && Array.isArray(dataObj.lists) ? dataObj.lists : [];
    const total = dataObj ? asNumber(dataObj.total, list.length) : list.length;

    const tracks: PlayableTrack[] = list.filter(isRecord).map((item) => {
      const hash = asString(item.FileHash || item.HQFileHash || item.SQFileHash);
      const songId = asString(item.Audioid || item.ID || hash);
      const albumAudioId = asString(item.MixSongID || item.AlbumAudioId);
      return {
        id: `${songId}_${hash}`,
        songmid: songId,
        hash,
        name: decodeHtmlEntities(asString(item.SongName, 'Unknown')),
        singer: decodeHtmlEntities(asString(item.SingerName)),
        albumName: decodeHtmlEntities(asString(item.AlbumName)),
        source: 'kg',
        durationSec: asNumber(item.Duration, 0),
        meta: {
          songId,
          hash,
          albumAudioId,
          albumName: decodeHtmlEntities(asString(item.AlbumName)),
        },
      };
    });

    return { tracks, total, page, limit, hasMore: page * limit < total };
  }

  private async searchNetease(
    query: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const offset = (page - 1) * limit;
    const url = `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(query)}&type=1&offset=${offset}&limit=${limit}`;
    const json = await this.fetchJson(url, {
      Referer: 'https://music.163.com/',
    });
    const result = isRecord(json) && isRecord(json.result) ? json.result : null;
    const songs = result && Array.isArray(result.songs) ? result.songs : [];
    const total = result ? asNumber(result.songCount, songs.length) : songs.length;

    const tracks = songs.filter(isRecord).map((song) => this.parseNeteaseTrack(song));
    return { tracks, total, page, limit, hasMore: page * limit < total };
  }

  private async searchQQ(
    query: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
    const body = JSON.stringify({
      comm: { ct: '19', cv: '1859', uin: '0' },
      req: {
        method: 'DoSearchForQQMusicDesktop',
        module: 'music.search.SearchCgiService',
        param: {
          grp: 1,
          num_per_page: limit,
          page_num: page,
          query,
          search_type: 0,
        },
      },
    });
    const json = await this.fetchJson(
      url,
      {
        'Content-Type': 'application/json',
        Referer: 'https://y.qq.com/',
      },
      'POST',
      body
    );

    const reqObj = isRecord(json) && isRecord(json.req) ? json.req : null;
    const dataObj = reqObj && isRecord(reqObj.data) ? reqObj.data : null;
    const bodyObj = dataObj && isRecord(dataObj.body) ? dataObj.body : null;
    const songObj = bodyObj && isRecord(bodyObj.song) ? bodyObj.song : null;
    const list = songObj && Array.isArray(songObj.list) ? songObj.list : [];
    const metaObj = dataObj && isRecord(dataObj.meta) ? dataObj.meta : null;
    const total = metaObj ? asNumber(metaObj.sum, list.length) : list.length;

    const tracks: PlayableTrack[] = list.filter(isRecord).map((item) => {
      const mid = asString(item.mid || item.songmid);
      const album = isRecord(item.album) ? item.album : null;
      const albumMid = album ? asString(album.mid) : '';
      const albumName = album ? asString(album.name) : '';
      const singers = Array.isArray(item.singer)
        ? item.singer
            .filter(isRecord)
            .map((s) => asString(s.name))
            .filter(Boolean)
            .join('、')
        : '';
      const picUrl = albumMid
        ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`
        : '';
      return {
        id: `tx_${mid}`,
        songmid: mid,
        name: asString(item.name || item.title, 'Unknown'),
        singer: singers,
        albumName,
        picUrl,
        source: 'tx',
        durationSec: asNumber(item.interval, 0),
        meta: {
          songId: mid,
          strMediaMid: mid,
          albumMid,
          albumName,
          picUrl,
        },
      };
    });

    return { tracks, total, page, limit, hasMore: page * limit < total };
  }

  private async searchMigu(
    query: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://m.music.migu.cn/migu/remoting/scr_search_tag?keyword=${encodeURIComponent(query)}&type=2&rows=${limit}&pgc=${page}`;
    const json = await this.fetchJson(url, {
      Referer: 'https://m.music.migu.cn/',
    });
    const list = isRecord(json) && Array.isArray(json.musics) ? json.musics : [];
    const total = isRecord(json) ? asNumber(json.pgt, list.length) * limit : list.length;

    const tracks: PlayableTrack[] = list.filter(isRecord).map((item) => {
      const copyrightId = asString(item.copyrightId || item.id);
      const picUrl = asString(item.cover);
      return {
        id: `mg_${copyrightId}`,
        songmid: copyrightId,
        name: asString(item.songName || item.title, 'Unknown'),
        singer: asString(item.singerName),
        albumName: asString(item.albumName),
        picUrl,
        source: 'mg',
        meta: {
          songId: copyrightId,
          albumName: asString(item.albumName),
          picUrl,
        },
      };
    });

    return { tracks, total, page, limit, hasMore: list.length >= limit };
  }

  private async fetchKuwoLeaderboard(
    bangId: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&pn=${page - 1}&rn=${limit}&type=bang&data=content&id=${encodeURIComponent(bangId)}&show_copyright_off=0&pcmp4=1&isbang=1`;
    const json = await this.fetchJson(url);
    const list = isRecord(json) && Array.isArray(json.musiclist) ? json.musiclist : [];
    const total = isRecord(json) ? asNumber(json.num, list.length) : list.length;
    const tracks = list.filter(isRecord).map((item) => this.parseKuwoTrack(item));
    return { tracks, total, page, limit, hasMore: page * limit < total };
  }

  private async fetchNeteasePlaylistTracks(
    playlistId: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlistId)}&n=100`;
    const json = await this.fetchJson(url, {
      Referer: 'https://music.163.com/',
    });
    const playlist = isRecord(json) && isRecord(json.playlist) ? json.playlist : null;
    const allTracks = playlist && Array.isArray(playlist.tracks) ? playlist.tracks : [];
    const total = allTracks.length;
    const start = (page - 1) * limit;
    const sliced = allTracks.slice(start, start + limit);
    const tracks = sliced.filter(isRecord).map((song) => this.parseNeteaseTrack(song));
    return { tracks, total, page, limit, hasMore: start + limit < total };
  }

  private async fetchKugouLeaderboard(
    bangId: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://m.kugou.com/rank/info/?rankid=${encodeURIComponent(bangId)}&page=${page}&pagesize=${limit}&json=true`;
    const json = await this.fetchJson(url);
    const songsObj = isRecord(json) && isRecord(json.songs) ? json.songs : null;
    const list = songsObj && Array.isArray(songsObj.list) ? songsObj.list : [];
    const total = songsObj ? asNumber(songsObj.total, list.length) : list.length;

    const tracks: PlayableTrack[] = list.filter(isRecord).map((item) => {
      const hash = asString(item.hash);
      const songId = asString(item.audio_id || hash);
      const filename = asString(item.filename, 'Unknown');
      const [singerPart, titlePart] = filename.includes(' - ')
        ? filename.split(' - ', 2)
        : ['', filename];
      return {
        id: `${songId}_${hash}`,
        songmid: songId,
        hash,
        name: titlePart || filename,
        singer: singerPart,
        source: 'kg',
        durationSec: asNumber(item.duration, 0),
        meta: { songId, hash, albumAudioId: asString(item.album_audio_id) },
      };
    });

    return { tracks, total, page, limit, hasMore: page * limit < total };
  }

  private async fetchQQLeaderboard(
    bangId: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const offset = (page - 1) * limit;
    const url = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
    const body = JSON.stringify({
      detail: {
        module: 'musicToplist.ToplistInfoServer',
        method: 'GetDetail',
        param: {
          topId: Number(bangId) || 26,
          offset,
          num: limit,
        },
      },
    });
    const json = await this.fetchJson(
      url,
      { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/' },
      'POST',
      body
    );
    const detail = isRecord(json) && isRecord(json.detail) ? json.detail : null;
    const dataObj = detail && isRecord(detail.data) ? detail.data : null;
    const list = dataObj && Array.isArray(dataObj.songInfoList) ? dataObj.songInfoList : [];
    const total = list.length;

    const tracks: PlayableTrack[] = list.filter(isRecord).map((item) => {
      const mid = asString(item.mid);
      const album = isRecord(item.album) ? item.album : null;
      const albumMid = album ? asString(album.mid) : '';
      const singers = Array.isArray(item.singer)
        ? item.singer
            .filter(isRecord)
            .map((s) => asString(s.name))
            .filter(Boolean)
            .join('、')
        : '';
      const picUrl = albumMid
        ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`
        : '';
      return {
        id: `tx_${mid}`,
        songmid: mid,
        name: asString(item.name, 'Unknown'),
        singer: singers,
        albumName: album ? asString(album.name) : '',
        picUrl,
        source: 'tx',
        durationSec: asNumber(item.interval, 0),
        meta: { songId: mid, strMediaMid: mid, albumMid, picUrl },
      };
    });

    return { tracks, total, page, limit, hasMore: list.length >= limit };
  }

  private async fetchMiguLeaderboard(
    bangId: string,
    page: number,
    limit: number
  ): Promise<SearchResultPage> {
    const url = `https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/querycontentbyId.do?columnId=${encodeURIComponent(bangId)}&needAll=0`;
    const json = await this.fetchJson(url);
    const columnInfo = isRecord(json) && isRecord(json.columnInfo) ? json.columnInfo : null;
    const contents = columnInfo && Array.isArray(columnInfo.contents) ? columnInfo.contents : [];
    const start = (page - 1) * limit;
    const sliced = contents.slice(start, start + limit);

    const tracks: PlayableTrack[] = sliced
      .filter(isRecord)
      .map((entry) => (isRecord(entry.objectInfo) ? entry.objectInfo : entry))
      .map((item) => {
        const songId = asString(item.copyrightId || item.songId);
        return {
          id: `mg_${songId}`,
          songmid: songId,
          name: asString(item.songName, 'Unknown'),
          singer: asString(item.singer),
          albumName: asString(item.album),
          source: 'mg',
          meta: { songId, albumName: asString(item.album) },
        };
      });

    return {
      tracks,
      total: contents.length,
      page,
      limit,
      hasMore: start + limit < contents.length,
    };
  }

  private parseKuwoTrack(item: Record<string, unknown>): PlayableTrack {
    const rawRid = asString(item.MUSICRID || item.id);
    const songId = rawRid.replace(/^MUSIC_/, '');
    const picRaw = asString(item.web_albumpic_short || item.hts_MVPIC || item.pic);
    const picUrl = picRaw
      ? picRaw.startsWith('http')
        ? picRaw
        : `https://img1.kuwo.cn/star/albumcover/${picRaw.replace(/^120\//, '500/')}`
      : '';

    return {
      id: `kw_${songId}`,
      songmid: songId,
      name: decodeHtmlEntities(asString(item.SONGNAME || item.name, 'Unknown')),
      singer: decodeHtmlEntities(asString(item.ARTIST || item.artist)),
      albumName: decodeHtmlEntities(asString(item.ALBUM || item.album)),
      picUrl,
      source: 'kw',
      // Kuwo leaderboard items carry a bogus `duration` (rank counter); the real
      // length lives in `song_duration`. Search/playlist items use DURATION / duration.
      durationSec: asNumber(item.song_duration || item.DURATION || item.duration, 0),
      meta: {
        songId,
        albumName: decodeHtmlEntities(asString(item.ALBUM || item.album)),
        picUrl,
      },
    };
  }

  private parseNeteaseTrack(song: Record<string, unknown>): PlayableTrack {
    const songId = asString(song.id);
    const artists = Array.isArray(song.ar)
      ? song.ar
          .filter(isRecord)
          .map((a) => asString(a.name))
          .filter(Boolean)
          .join('、')
      : '';
    const album = isRecord(song.al) ? song.al : null;
    const albumName = album ? asString(album.name) : '';
    const picUrl = album ? asString(album.picUrl) : '';
    const durationMs = asNumber(song.dt, 0);

    return {
      id: `wy_${songId}`,
      songmid: songId,
      name: asString(song.name, 'Unknown'),
      singer: artists,
      albumName,
      picUrl,
      source: 'wy',
      durationSec: Math.round(durationMs / 1000),
      meta: {
        songId,
        albumName,
        picUrl,
      },
    };
  }

  private async fetchJson(
    url: string,
    extraHeaders: Record<string, string> = {},
    method: 'GET' | 'POST' = 'GET',
    body?: string
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.transport({
        url,
        method,
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
          ...extraHeaders,
        },
        body,
        timeoutMs: this.timeoutMs,
        signal: controller.signal,
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new Error(`HTTP ${response.statusCode}`);
      }
      const trimmed = response.bodyText.trim();
      // Kuwo occasionally returns single-quoted JSON keys
      try {
        return JSON.parse(trimmed) as unknown;
      } catch {
        return JSON.parse(trimmed.replace(/'/g, '"')) as unknown;
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createMusicDiscoveryService(
  options: MusicDiscoveryServiceOptions = {}
): MusicDiscoveryService {
  return new MusicDiscoveryService(options);
}
