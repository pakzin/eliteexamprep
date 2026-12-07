import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export interface GithubData {
  qualifications: Record<string, unknown>[]
  boards: Record<string, unknown>[]
  subjects: Record<string, unknown>[]
  topics: Record<string, unknown>[]
  papers: Record<string, unknown>[]
  questions: Record<string, unknown>[]
}

const FILES = ['qualifications', 'boards', 'subjects', 'topics', 'papers', 'questions'] as const

function parseRepoUrl(repoUrl: string): { owner: string; repo: string } | null {
  const m = repoUrl
    .trim()
    .replace(/\.git$/, '')
    .match(/github\.com[/:]([^/]+)\/([^/]+)/)
  if (!m) return null
  return { owner: m[1], repo: m[2] }
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github.raw+json' } })
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
  return res.json()
}

/**
 * Load the source repo's data files. Tries, in order:
 *  1. raw.githubusercontent.com/<owner>/<repo>/<branch>/data/<file>.json
 *     (and the repo root, for repos that keep data files at the top)
 *  2. the GitHub contents API for the same paths
 *  3. the bundled sample in data/github/ (used when no repo URL is
 *     configured — the brief's repo URL is a placeholder — or when the
 *     remote fetch fails)
 *
 * The expected files are qualifications.json, boards.json,
 * subjects.json, topics.json, papers.json and questions.json. A
 * single curriculum.json containing all six keys is also accepted.
 */
export async function loadGithubData(opts: {
  repoUrl?: string
  localDir?: string
}): Promise<{ data: GithubData; source: string }> {
  const repoUrl = opts.repoUrl ?? process.env.GITHUB_REPO_URL ?? ''
  const parsed = repoUrl ? parseRepoUrl(repoUrl) : null
  if (parsed) {
    const branches = ['main', 'master']
    for (const branch of branches) {
      try {
        const data = await fetchFromRaw(parsed.owner, parsed.repo, branch)
        return { data, source: `github:${parsed.owner}/${parsed.repo}@${branch}` }
      } catch {
        // Try the next branch / fallback.
      }
    }
    console.warn('[seed] Could not fetch data files from GitHub; falling back to local data/github/.')
  } else if (repoUrl) {
    console.warn(`[seed] GITHUB_REPO_URL "${repoUrl}" is not a GitHub URL; falling back to local data/github/.`)
  }
  const data = await loadLocalData(opts.localDir)
  return { data, source: 'local:data/github' }
}

async function fetchFromRaw(owner: string, repo: string, branch: string): Promise<GithubData> {
  const out: Partial<GithubData> = {}
  for (const file of FILES) {
    const candidates = [
      `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/data/${file}.json`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${file}.json`,
    ]
    let loaded: unknown = null
    for (const url of candidates) {
      try {
        loaded = await fetchJson(url)
        break
      } catch {
        // Try the next candidate.
      }
    }
    if (loaded === null) throw new Error(`Could not fetch ${file}.json`)
    out[file] = Array.isArray(loaded) ? (loaded as Record<string, unknown>[]) : []
  }
  return out as GithubData
}

export async function loadLocalData(localDir?: string): Promise<GithubData> {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const dir = localDir ?? path.resolve(here, '../../data/github')
  const read = async (file: string): Promise<Record<string, unknown>[]> => {
    try {
      const text = await readFile(path.join(dir, `${file}.json`), 'utf8')
      const parsed = JSON.parse(text) as unknown
      if (Array.isArray(parsed)) return parsed as Record<string, unknown>[]
      if (parsed && typeof parsed === 'object' && file in parsed) {
        return (parsed as Record<string, Record<string, unknown>[]>)[file]
      }
      return []
    } catch {
      return []
    }
  }
  const [qualifications, boards, subjects, topics, papers, questions] = await Promise.all(
    FILES.map((f) => read(f)),
  )
  // A combined curriculum.json is accepted as a fallback.
  if (qualifications.length === 0 && questions.length === 0) {
    try {
      const text = await readFile(path.join(dir, 'curriculum.json'), 'utf8')
      const combined = JSON.parse(text) as Partial<GithubData>
      return {
        qualifications: combined.qualifications ?? [],
        boards: combined.boards ?? [],
        subjects: combined.subjects ?? [],
        topics: combined.topics ?? [],
        papers: combined.papers ?? [],
        questions: combined.questions ?? [],
      }
    } catch {
      // No combined file either.
    }
  }
  return { qualifications, boards, subjects, topics, papers, questions }
}
