import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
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
