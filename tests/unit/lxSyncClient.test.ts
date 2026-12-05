import { createMsg2call } from 'message2call';
import { describe, expect, it } from 'vitest';
import { bytesToBase64, HttpTransport, utf8ToBytes } from '@/core/custom-source';
import {
  decodeSyncWireMessage,
  deriveAuthCodeKey,
  encodeSyncWireMessage,
  generateSyncRsaKeyPair,
  LX_SYNC_CODE,
  parseSyncServerUrl,
  rsaDecryptOaep,
  rsaEncryptOaepWithPublicBody,
  syncAesDecrypt,
  syncAesEncrypt,
  SyncListAction,
  SyncListData,
  SyncWebSocketLike,
} from '@/core/sync';
import { createAppStore } from '@/store/useAppStore';

describe('LX Music Official Wi-Fi Sync Protocol v4', () => {
  it('round-trips AES-128-ECB, RSA-OAEP, cg_ wire compression, and URL parsing', () => {
    const key = deriveAuthCodeKey('123456');
    const cipher = syncAesEncrypt('lx-music connect', key);
    expect(syncAesDecrypt(cipher, key)).toBe('lx-music connect');

    const { publicKeyBody, privateKeyPem } = generateSyncRsaKeyPair(1024);
    const secretJson = JSON.stringify({ clientId: 'c1', key, serverName: 'MyPC' });
    const rsaCipher = rsaEncryptOaepWithPublicBody(secretJson, publicKeyBody);
    expect(rsaDecryptOaep(rsaCipher, privateKeyPem)).toBe(secretJson);

    const shortMsg = JSON.stringify({ ok: true });
    expect(encodeSyncWireMessage(shortMsg)).toBe(shortMsg);

    const longMsg = JSON.stringify({ data: 'x'.repeat(2000) });
    const encodedLong = encodeSyncWireMessage(longMsg);
    expect(encodedLong.startsWith('cg_')).toBe(true);
    expect(decodeSyncWireMessage(encodedLong)).toBe(longMsg);

    expect(parseSyncServerUrl('192.168.1.20:23332')).toEqual({
      httpProtocol: 'http:',
      wsProtocol: 'ws:',
      hostPath: '192.168.1.20:23332',
      normalizedUrl: 'http://192.168.1.20:23332',
    });
  });

  it('completes full pairing handshake, initial PC->iPhone sync, bidirectional live actions, and key reconnect', async () => {
    const serverId = 'pc_server_001';
    const authCode = '654321';
    const issuedClientId = 'ios_client_001';
    const issuedKey = bytesToBase64(utf8ToBytes('0123456789abcdef'));
    const serverReceivedActions: SyncListAction[] = [];

    const transport: HttpTransport = async (req) => {
      const headers: Record<string, string> = {};
      if (req.url.endsWith('/hello')) {
        return { statusCode: 200, headers, bodyText: LX_SYNC_CODE.helloMsg };
      }
      if (req.url.endsWith('/id')) {
        return { statusCode: 200, headers, bodyText: `${LX_SYNC_CODE.idPrefix}${serverId}` };
      }
      if (req.url.endsWith('/ah')) {
        if (req.headers.i) {
          const decrypted = syncAesDecrypt(req.headers.m, issuedKey);
          expect(decrypted.startsWith(LX_SYNC_CODE.authMsg)).toBe(true);
          return {
            statusCode: 200,
            headers,
            bodyText: syncAesEncrypt(LX_SYNC_CODE.helloMsg, issuedKey),
          };
        }
        const codeKey = deriveAuthCodeKey(authCode);
        const plain = syncAesDecrypt(req.headers.m, codeKey);
        const parts = plain.split('\n');
        expect(parts[0]).toBe(LX_SYNC_CODE.authMsg);
        expect(parts[3]).toBe('lx_music_mobile');
        const reply = rsaEncryptOaepWithPublicBody(
          JSON.stringify({
            clientId: issuedClientId,
            key: issuedKey,
            serverName: 'ADMIN-PC',
          }),
          parts[1]
        );
        return { statusCode: 200, headers, bodyText: reply };
      }
      return { statusCode: 404, headers, bodyText: 'not found' };
    };

    const pcListSnapshot: SyncListData = {
      defaultList: [
        {
          id: 'kw_500',
          name: 'PC Song Default',
          singer: 'PC Singer',
          source: 'kw',
          interval: '03:20',
          meta: { songId: '500', albumName: 'PC Album', picUrl: '' },
        },
      ],
      loveList: [
        {
          id: 'tx_600',
          name: 'PC Loved Song',
          singer: 'TX Singer',
          source: 'tx',
          interval: '04:05',
          meta: { songId: '600', strMediaMid: '600', albumName: '', picUrl: '' },
        },
      ],
      userList: [
        {
          id: 'default__1793339778574',
          name: 'Sad',
          source: null,
          sourceListId: null,
          locationUpdateTime: null,
          list: [
            {
              id: 'kg_700',
              name: 'Sad Song',
              singer: 'KG Singer',
              source: 'kg',
              interval: '02:50',
              meta: { songId: '700', hash: 'HASH700', albumName: '', picUrl: '' },
            },
          ],
        },
      ],
    };

    let serverRemotePush:
      | ((action: SyncListAction) => Promise<void>)
      | null = null;

    const webSocketFactory = (wsUrl: string): SyncWebSocketLike => {
      const parsed = new URL(wsUrl);
      expect(parsed.searchParams.get('i')).toBe(issuedClientId);
      expect(syncAesDecrypt(parsed.searchParams.get('t') ?? '', issuedKey)).toBe(
        LX_SYNC_CODE.msgConnect
      );

      const sock: SyncWebSocketLike = {
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
        send(wire: string) {
          const decoded = JSON.parse(decodeSyncWireMessage(wire)) as Record<string, unknown>;
          serverM2c.message(decoded);
        },
        close(code = 1000) {
          sock.onclose?.({ code });
        },
      };

      const serverM2c = createMsg2call<{
        getEnabledFeatures(
          serverType: string,
          supported: Record<string, number>
        ): Promise<Record<string, { skipSnapshot: boolean }>>;
        list_sync_get_md5(): Promise<string>;
        list_sync_get_sync_mode(): Promise<string>;
        list_sync_get_list_data(): Promise<SyncListData>;
        list_sync_set_list_data(data: SyncListData): Promise<void>;
        list_sync_finished(): Promise<void>;
        onListSyncAction(action: SyncListAction): Promise<void>;
        finished(): Promise<void>;
      }>({
        funcsObj: {
          onListSyncAction: async (action: SyncListAction) => {
            serverReceivedActions.push(action);
          },
        },
        sendMessage(data: Record<string, unknown>) {
          const wire = encodeSyncWireMessage(JSON.stringify(data));
          setTimeout(() => sock.onmessage?.({ data: wire }), 0);
        },
      });

      serverRemotePush = (action) => serverM2c.remote.onListSyncAction(action);

      setTimeout(async () => {
        sock.onopen?.({});
        const features = await serverM2c.remote.getEnabledFeatures('desktop-app', {
          list: 1,
          dislike: 1,
        });
        expect(features.list).toEqual({ skipSnapshot: false });
        const mode = await serverM2c.remote.list_sync_get_sync_mode();
        expect(mode).toBe('overwrite_remote_local');
        await serverM2c.remote.list_sync_set_list_data(pcListSnapshot);
        await serverM2c.remote.list_sync_finished();
        await serverM2c.remote.finished();
      }, 5);

      return sock;
    };

    const store = createAppStore({
      syncTransport: transport,
      syncWebSocketFactory: webSocketFactory,
      syncRsaKeyBits: 1024,
    });

    // 1. Pair with 6-digit authCode and sync initial PC library
    await store.getState().connectSyncServer({
      serverUrl: '192.168.1.50:23332',
      authCode,
      mode: 'overwrite_remote_local',
    });

    expect(store.getState().syncStatus).toBe('connected');
    expect(store.getState().syncServerName).toBe('ADMIN-PC');
    expect(store.getState().defaultList[0]?.id).toBe('kw_500');
    expect(store.getState().loveList[0]?.id).toBe('tx_600');
    expect(store.getState().userLists[0]?.name).toBe('Sad');
    expect(store.getState().syncKeysByServerId[serverId]?.clientId).toBe(issuedClientId);

    // 2. Live PC -> iPhone push: PC adds a new song to 'Sad'
    await serverRemotePush!({
      action: 'list_music_add',
      data: {
        id: 'default__1793339778574',
        musicInfos: [
          {
            id: 'wy_888',
            name: 'Live Added From PC',
            singer: 'PC Live',
            source: 'wy',
            interval: '03:00',
            meta: { songId: '888', albumName: '', picUrl: '' },
          },
        ],
        addMusicLocationType: 'top',
      },
    });
    expect(store.getState().userLists[0]?.tracks[0]?.id).toBe('wy_888');

    // 3. Live iPhone -> PC push: user favorites a song on iPhone
    store.getState().toggleFavorite({
      id: 'kw_999',
      songmid: '999',
      name: 'Fav From iPhone',
      singer: 'iOS Singer',
      source: 'kw',
    });
    await new Promise((r) => setTimeout(r, 25));
    expect(serverReceivedActions.some((a) => a.action === 'list_music_add')).toBe(true);

    // 4. Disconnect and reconnect WITHOUT authCode using persisted keyInfo
    store.getState().disconnectSyncServer();
    expect(store.getState().syncStatus).toBe('disconnected');

    await store.getState().connectSyncServer({
      serverUrl: 'http://192.168.1.50:23332',
      mode: 'overwrite_remote_local',
    });
    expect(store.getState().syncStatus).toBe('connected');
    store.getState().disconnectSyncServer();
  });
});
