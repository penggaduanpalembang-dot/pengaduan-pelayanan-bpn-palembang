import { Complaint, Officer, Manager, ActivityLog } from "../types";

export interface GitHubSyncConfig {
  mode: "gist" | "repo";
  token: string;
  gistId?: string;
  repo?: string; // owner/repo
  filePath?: string; // path in repo, e.g. "data/bpn_database.json"
  lastSyncedUrl?: string;
}

export interface AppDatabaseState {
  complaints: Complaint[];
  officers: Officer[];
  managers: Manager[];
  logs: ActivityLog[];
  lastUpdated?: string;
}

// Push to GitHub Gist
export async function pushToGitHubGist(
  token: string,
  gistId: string | undefined,
  data: AppDatabaseState
): Promise<{ gistId: string; htmlUrl: string }> {
  const content = JSON.stringify({ ...data, lastUpdated: new Date().toISOString() }, null, 2);
  const payload = {
    description: "Backup Database Pengaduan Pertanahan BPN Kota Palembang",
    public: false,
    files: {
      "bpn_palembang_database.json": { content }
    }
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/vnd.github.v3+json"
  };
  if (token) {
    headers["Authorization"] = `token ${token}`;
  }

  let url = "https://api.github.com/gists";
  let method = "POST";

  if (gistId) {
    url = `https://api.github.com/gists/${gistId}`;
    method = "PATCH";
  }

  const res = await fetch(url, {
    method,
    headers,
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Gagal menyimpan ke GitHub Gist (${res.status})`);
  }

  const resData = await res.json();
  return {
    gistId: resData.id,
    htmlUrl: resData.html_url
  };
}

// Pull from GitHub Gist
export async function pullFromGitHubGist(
  gistId: string,
  token?: string
): Promise<AppDatabaseState> {
  const headers: Record<string, string> = {
    "Accept": "application/vnd.github.v3+json"
  };
  if (token) {
    headers["Authorization"] = `token ${token}`;
  }

  const res = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Gagal mengambil data dari GitHub Gist (${res.status})`);
  }

  const gist = await res.json();
  const fileKey = Object.keys(gist.files || {}).find(k => k.endsWith(".json")) || Object.keys(gist.files || {})[0];
  if (!fileKey || !gist.files[fileKey]?.content) {
    throw new Error("File JSON tidak ditemukan di dalam Gist tersebut.");
  }

  const rawContent = gist.files[fileKey].content;
  const parsed = JSON.parse(rawContent);

  return {
    complaints: Array.isArray(parsed.complaints) ? parsed.complaints : [],
    officers: Array.isArray(parsed.officers) ? parsed.officers : [],
    managers: Array.isArray(parsed.managers) ? parsed.managers : [],
    logs: Array.isArray(parsed.logs) ? parsed.logs : []
  };
}

// Push to GitHub Repository
export async function pushToGitHubRepo(
  token: string,
  repo: string,
  filePath: string,
  data: AppDatabaseState
): Promise<{ commitUrl: string; sha: string }> {
  const cleanRepo = repo.replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "");
  const cleanPath = filePath.replace(/^\//, "");
  const contentStr = JSON.stringify({ ...data, lastUpdated: new Date().toISOString() }, null, 2);
  const contentBase64 = btoa(unescape(encodeURIComponent(contentStr)));

  const headers = {
    "Authorization": `token ${token}`,
    "Accept": "application/vnd.github.v3+json",
    "Content-Type": "application/json"
  };

  // Get current file sha if exists
  let sha: string | undefined = undefined;
  const getRes = await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${cleanPath}`, { headers });
  if (getRes.ok) {
    const fileInfo = await getRes.json();
    sha = fileInfo.sha;
  }

  const putBody: any = {
    message: `Backup Database BPN Palembang (${new Date().toLocaleDateString("id-ID")})`,
    content: contentBase64
  };
  if (sha) putBody.sha = sha;

  const putRes = await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${cleanPath}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(putBody)
  });

  if (!putRes.ok) {
    const err = await putRes.json().catch(() => ({}));
    throw new Error(err.message || `Gagal commit file ke repository GitHub (${putRes.status})`);
  }

  const result = await putRes.json();
  return {
    commitUrl: result.commit?.html_url || `https://github.com/${cleanRepo}`,
    sha: result.content?.sha || ""
  };
}

// Pull from GitHub Repository
export async function pullFromGitHubRepo(
  token: string,
  repo: string,
  filePath: string
): Promise<AppDatabaseState> {
  const cleanRepo = repo.replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "");
  const cleanPath = filePath.replace(/^\//, "");

  const headers: Record<string, string> = {
    "Accept": "application/vnd.github.v3+json"
  };
  if (token) {
    headers["Authorization"] = `token ${token}`;
  }

  const res = await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${cleanPath}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Gagal membaca file dari GitHub repository (${res.status})`);
  }

  const fileData = await res.json();
  let jsonString = "";
  if (fileData.encoding === "base64" && fileData.content) {
    jsonString = decodeURIComponent(escape(atob(fileData.content.replace(/\n/g, ""))));
  } else if (fileData.download_url) {
    const rawRes = await fetch(fileData.download_url);
    jsonString = await rawRes.text();
  }

  const parsed = JSON.parse(jsonString);

  return {
    complaints: Array.isArray(parsed.complaints) ? parsed.complaints : [],
    officers: Array.isArray(parsed.officers) ? parsed.officers : [],
    managers: Array.isArray(parsed.managers) ? parsed.managers : [],
    logs: Array.isArray(parsed.logs) ? parsed.logs : []
  };
}
