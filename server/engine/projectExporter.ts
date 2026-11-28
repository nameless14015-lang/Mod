import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

const ROOT_FILES_ALLOWLIST = [
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'metadata.json',
  '.env.example',
  '.gitignore',
  '.dockerignore',
  'Dockerfile',
  'README.md',
  'server.ts'
];

const SOURCE_DIRS_ALLOWLIST = ['src', 'server'];

async function addDirectoryToZip(
  zip: JSZip,
  projectRoot: string,
  relDir: string
): Promise<void> {
  const absDir = path.resolve(projectRoot, relDir);
  if (!absDir.startsWith(projectRoot + path.sep)) return;

  let entries;
  try {
    entries = await fs.readdir(absDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.env')) {
      continue;
    }
    const relPath = path.posix.join(relDir.replace(/\\/g, '/'), entry.name);
    const absPath = path.resolve(absDir, entry.name);
    if (!absPath.startsWith(projectRoot + path.sep)) continue;

    if (entry.isDirectory()) {
      await addDirectoryToZip(zip, projectRoot, relPath);
    } else if (entry.isFile()) {
      const content = await fs.readFile(absPath);
      zip.file(relPath, content);
    }
  }
}

export async function buildProjectExportZip(): Promise<Buffer> {
  const projectRoot = path.resolve(process.cwd());
  const zip = new JSZip();

  for (const fileName of ROOT_FILES_ALLOWLIST) {
    const absPath = path.resolve(projectRoot, fileName);
    if (!absPath.startsWith(projectRoot + path.sep)) continue;
    try {
      const stat = await fs.lstat(absPath);
      if (stat.isFile() && !stat.isSymbolicLink()) {
        zip.file(fileName, await fs.readFile(absPath));
      }
    } catch {
      // Optional root file missing; skip
    }
  }

  for (const dirName of SOURCE_DIRS_ALLOWLIST) {
    await addDirectoryToZip(zip, projectRoot, dirName);
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
}
