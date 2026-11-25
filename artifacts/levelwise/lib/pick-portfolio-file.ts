import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

export const MAX_CSV_BYTES = 1024 * 1024;

export type PickResult = { kind: 'cancel' } | { kind: 'ok'; name: string; text: string };

// Must be called synchronously from a press handler so web keeps user activation.
export async function pickPortfolioFile(): Promise<PickResult> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return { kind: 'cancel' };
  const asset = res.assets[0];
  const name = asset.name ?? 'portfolio.csv';
  if (/\.(xlsx|xls|numbers|ods)$/i.test(name)) throw new Error(`${name} is a spreadsheet file. Export it as CSV UTF-8 first.`);
  if (typeof asset.size === 'number' && asset.size > MAX_CSV_BYTES) throw new Error(`${name} is larger than 1 MB. Split it or remove unrelated rows.`);
  let text: string;
  if (Platform.OS === 'web') {
    if (!asset.file) throw new Error('The browser did not provide the selected file. Paste the CSV text instead.');
    text = await asset.file.text();
  } else {
    text = await new File(asset.uri).text();
  }
  if (text.length > MAX_CSV_BYTES) throw new Error(`${name} is larger than 1 MB. Split it or remove unrelated rows.`);
  return { kind: 'ok', name, text };
}
