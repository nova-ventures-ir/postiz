import { existsSync } from 'fs';
import { resolve, sep } from 'path';

// The API and the Next server start in different folders. A relative fallback
// would store a file in one and read it from the other.
export function uploadDirectory() {
  const configured = process.env.UPLOAD_DIRECTORY?.trim();
  if (configured) {
    return configured;
  }

  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    if (existsSync(resolve(dir, 'pnpm-workspace.yaml'))) {
      return resolve(dir, 'uploads');
    }
    const parent = resolve(dir, '..');
    if (parent === dir) {
      break;
    }
    dir = parent;
  }

  return resolve(process.cwd(), 'uploads');
}

// Public media URLs always start with /uploads, whatever folder the bytes
// live in. A path that is already inside that folder is kept as it is.
export function storedUploadPath(path: string) {
  const base = resolve(uploadDirectory());
  const relative = path.startsWith('/uploads/')
    ? path.slice('/uploads/'.length)
    : path.startsWith('uploads/')
      ? path.slice('uploads/'.length)
      : path;
  const filePath = resolve(base, relative);
  if (!filePath.startsWith(base + sep)) {
    return '';
  }
  return filePath;
}
