import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function savePortfolioFile(csv: string, filename: string): Promise<'download' | 'share'> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    try {
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    return 'download';
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Saving or sharing a CSV is not available on this device.');
  }
  // Keep a device-local CSV even if the user dismisses the share sheet.
  const directory = new Directory(Paths.document, 'portfolio-exports');
  directory.create({ idempotent: true, intermediates: true });
  const file = new File(directory, filename);
  file.create();
  file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle: 'Save or share portfolio CSV',
  });
  return 'share';
}
