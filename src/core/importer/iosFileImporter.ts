import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { PlayableTrack } from '../player';
import {
  buildLocalPlayableTrack,
  isSupportedLocalAudioFile,
  sanitizeLocalFileName,
} from './localAudioParser';
import { LxIosPortableExport } from './types';

export async function pickBackupFileBytes(): Promise<{
  name: string;
  bytes: Uint8Array;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const file = new File(asset.uri);
  const bytes = await file.bytes();
  return {
    name: asset.name || 'backup.lxmc',
    bytes,
  };
}

export async function pickCustomSourceScriptText(): Promise<{
  name: string;
  content: string;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/javascript', 'application/javascript', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const file = new File(asset.uri);
  const content = await file.text();
  return {
    name: asset.name || 'custom-source.js',
    content,
  };
}

export function resolveIosLocalAudioUri(localFileName: string): string {
  return new File(Paths.document, 'local_audio', localFileName).uri;
}

export async function pickAndImportLocalAudioFiles(): Promise<{
  tracks: PlayableTrack[];
  skippedCount: number;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['audio/*', 'public.audio', '*/*'],
    copyToCacheDirectory: true,
    multiple: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const localDir = new Directory(Paths.document, 'local_audio');
  localDir.create({ idempotent: true, intermediates: true });

  const tracks: PlayableTrack[] = [];
  let skippedCount = 0;
  const batchStamp = Date.now();

  for (let idx = 0; idx < result.assets.length; idx += 1) {
    const asset = result.assets[idx];
    const fileName = asset.name || `track_${idx}.mp3`;
    if (!isSupportedLocalAudioFile(fileName, asset.mimeType)) {
      skippedCount += 1;
      continue;
    }

    const uniquePrefix = `${batchStamp}_${idx}`;
    const storedFileName = sanitizeLocalFileName(fileName, uniquePrefix);
    const sourceFile = new File(asset.uri);
    const bytes = await sourceFile.bytes();

    const destFile = new File(localDir, storedFileName);
    destFile.create({ overwrite: true });
    destFile.write(bytes);

    tracks.push(
      buildLocalPlayableTrack({
        id: `local_ios_${uniquePrefix}`,
        fileName,
        storedFileName,
        localUri: destFile.uri,
      })
    );
  }

  return { tracks, skippedCount };
}

export async function sharePortableBackupJson(
  backup: LxIosPortableExport
): Promise<string> {
  const fileName = `lx-music-ios-backup-${Date.now()}.json`;
  const target = new File(Paths.cache, fileName);
  target.create({ overwrite: true });
  target.write(JSON.stringify(backup, null, 2));

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Xuất dữ liệu LX Music iOS',
    });
  }
  return target.uri;
}

export async function sharePlayListV2Lxmc(bytes: Uint8Array): Promise<string> {
  const fileName = `lx_list_ios_${Date.now()}.lxmc`;
  const target = new File(Paths.cache, fileName);
  target.create({ overwrite: true });
  target.write(bytes);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target.uri, {
      mimeType: 'application/octet-stream',
      dialogTitle: 'Xuất danh sách .lxmc cho LX Music PC',
    });
  }
  return target.uri;
}
