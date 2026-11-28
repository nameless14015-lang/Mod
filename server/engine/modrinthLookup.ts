import type {
  ModInspectionResult,
  ModLoader,
  ModrinthLookupResult,
  ModrinthOfficialVersion
} from '../../src/types/mod.ts';

const MODRINTH_API_BASE = 'https://api.modrinth.com/v2';
const REQUEST_TIMEOUT_MS = 6000;
const USER_AGENT = 'ONICK-MOD-CONVERTER/1.0 (https://onick-mod-converter.local)';

interface ModrinthVersionApiFile {
  url: string;
  filename: string;
  primary: boolean;
  size: number;
}

interface ModrinthVersionApiItem {
  id: string;
  project_id: string;
  name: string;
  version_number: string;
  game_versions: string[];
  loaders: string[];
  date_published: string;
  files: ModrinthVersionApiFile[];
}

interface ModrinthProjectApi {
  id: string;
  slug: string;
  title: string;
  game_versions?: string[];
  loaders?: string[];
}

interface ModrinthSearchResponse {
  hits?: Array<{
    project_id: string;
    slug: string;
    title: string;
    versions?: string[];
    categories?: string[];
  }>;
}

async function fetchModrinthJson<T>(pathAndQuery: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MODRINTH_API_BASE}${pathAndQuery}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function mapVersionToResult(v: ModrinthVersionApiItem): ModrinthOfficialVersion | null {
  const primaryFile = v.files.find((f) => f.primary) || v.files[0];
  if (!primaryFile || !primaryFile.url.startsWith('https://')) return null;
  return {
    versionId: v.id,
    versionNumber: v.version_number,
    name: v.name,
    gameVersions: v.game_versions,
    loaders: v.loaders,
    downloadUrl: primaryFile.url,
    fileName: primaryFile.filename,
    fileSize: primaryFile.size,
    datePublished: v.date_published
  };
}

export async function lookupOfficialModrinthBuilds(
  inspection: ModInspectionResult,
  targetVersion: string,
  targetLoader: ModLoader
): Promise<ModrinthLookupResult> {
  let projectId: string | null = null;
  let matchType: ModrinthLookupResult['matchType'] = 'none';

  // 1. Try exact SHA-512 file hash match on Modrinth
  if (inspection.sha512) {
    const hashHit = await fetchModrinthJson<ModrinthVersionApiItem>(
      `/version_file/${encodeURIComponent(inspection.sha512)}?algorithm=sha512`
    );
    if (hashHit?.project_id) {
      projectId = hashHit.project_id;
      matchType = 'exact_hash';
    }
  }

  // 2. Fallback: search Modrinth by modName or modId if hash didn't match
  if (!projectId) {
    const rawQuery = (inspection.modName || inspection.modId || '').trim();
    if (rawQuery.length >= 2) {
      const facets = encodeURIComponent(JSON.stringify([['project_type:mod']]));
      const searchRes = await fetchModrinthJson<ModrinthSearchResponse>(
        `/search?query=${encodeURIComponent(rawQuery)}&limit=5&facets=${facets}`
      );
      const hits = searchRes?.hits ?? [];
      const normalizedId = (inspection.modId || '').toLowerCase().replace(/[_-]/g, '');
      const normalizedName = (inspection.modName || '').toLowerCase().replace(/[^a-z0-9]/g, '');

      const bestHit = hits.find((h) => {
        const slugNorm = h.slug.toLowerCase().replace(/[_-]/g, '');
        const titleNorm = h.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        return (
          (normalizedId && (slugNorm === normalizedId || titleNorm === normalizedId)) ||
          (normalizedName && titleNorm === normalizedName)
        );
      });

      if (bestHit) {
        projectId = bestHit.project_id;
        matchType = 'search_match';
      }
    }
  }

  if (!projectId) {
    return {
      found: false,
      matchType: 'none',
      targetMatches: [],
      availableGameVersions: [],
      availableLoaders: [],
      note: 'No exact project match found on Modrinth for this JAR (it may be custom-built, private, or hosted exclusively on CurseForge/GitHub).'
    };
  }

  const project = await fetchModrinthJson<ModrinthProjectApi>(`/project/${encodeURIComponent(projectId)}`);
  const versions = await fetchModrinthJson<ModrinthVersionApiItem[]>(
    `/project/${encodeURIComponent(projectId)}/version`
  );

  if (!project || !Array.isArray(versions)) {
    return {
      found: false,
      matchType: 'none',
      targetMatches: [],
      availableGameVersions: [],
      availableLoaders: [],
      note: 'Unable to retrieve version list from Modrinth right now.'
    };
  }

  const targetMatches = versions
    .filter(
      (v) =>
        v.game_versions.includes(targetVersion) &&
        v.loaders.map((l) => l.toLowerCase()).includes(targetLoader)
    )
    .map(mapVersionToResult)
    .filter((v): v is ModrinthOfficialVersion => v !== null)
    .slice(0, 3);

  const availableGameVersions = Array.from(
    new Set(versions.flatMap((v) => v.game_versions))
  ).slice(0, 14);
  const availableLoaders = Array.from(
    new Set(versions.flatMap((v) => v.loaders))
  );

  const projectUrl = `https://modrinth.com/mod/${project.slug}`;
  const note =
    targetMatches.length > 0
      ? matchType === 'exact_hash'
        ? `Exact SHA-512 match on Modrinth: official ${targetVersion} (${targetLoader}) build(s) are available for download.`
        : `Matched "${project.title}" on Modrinth: official ${targetVersion} (${targetLoader}) build(s) found.`
      : `Matched "${project.title}" on Modrinth, but no official ${targetVersion} (${targetLoader}) build has been published by the author yet.`;

  return {
    found: true,
    matchType,
    projectId: project.id,
    slug: project.slug,
    title: project.title,
    projectUrl,
    targetMatches,
    availableGameVersions,
    availableLoaders,
    note
  };
}
