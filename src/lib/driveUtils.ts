export const DEFAULT_DRIVE_FOLDER_ID = "1z2CqoCwvn6sDdnFly1Q26KkCNjzopcGb";
export const DEFAULT_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DEFAULT_DRIVE_FOLDER_ID}`;
export const DEFAULT_DRIVE_FOLDER_NAME = "Folder Google Drive Tujuan";

export function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match URLs like https://drive.google.com/drive/folders/<ID>?usp=sharing or /drive/u/0/folders/<ID>
  const foldersMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (foldersMatch?.[1]) {
    return foldersMatch[1];
  }

  // Match URLs like https://drive.google.com/open?id=<ID>
  const idQueryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idQueryMatch?.[1]) {
    return idQueryMatch[1];
  }

  // Match raw Google Drive folder ID
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}
