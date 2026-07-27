import React, { useState, useMemo, useEffect } from "react";
import { Table, Search, Download, Plus, RefreshCw, X, Trash2, Edit2, AlertCircle, LogOut, CheckCircle, Database, FileSpreadsheet, ArrowUpRight, ArrowDownLeft, Cloud, Check, Loader2, GitBranch, ExternalLink } from "lucide-react";
import { Complaint, Officer, Manager, ActivityLog } from "../types";
import { createDatabaseSpreadsheet, syncToGoogleSheets, loadFromGoogleSheets, verifyAndSetupSheets } from "../lib/googleSheets";
import { pushToGitHubGist, pullFromGitHubGist, pushToGitHubRepo, pullFromGitHubRepo } from "../lib/githubSync";

// Local Auth Helpers (since Firebase Auth was removed)
function initAuth(onLogin: (user: any, token: string | null) => void, onLogout: () => void) {
  const savedUser = localStorage.getItem("GS_USER");
  const savedToken = localStorage.getItem("GS_TOKEN");
  if (savedUser && savedToken) {
    try {
      onLogin(JSON.parse(savedUser), savedToken);
    } catch {
      onLogout();
    }
  } else {
    onLogout();
  }
  return () => {};
}

async function googleSignIn(): Promise<{ user: any; accessToken: string | null } | null> {
  const demoUser = {
    displayName: "Admin Palembang",
    email: "admin.bpn.palembang@gmail.com",
    photoURL: ""
  };
  const token = localStorage.getItem("GS_TOKEN") || "DEMO_ACCESS_TOKEN";
  localStorage.setItem("GS_USER", JSON.stringify(demoUser));
  localStorage.setItem("GS_TOKEN", token);
  return { user: demoUser, accessToken: token };
}

async function googleLogout(): Promise<void> {
  localStorage.removeItem("GS_USER");
  localStorage.removeItem("GS_TOKEN");
}

interface SpreadsheetViewProps {
  complaints: Complaint[];
  officers: Officer[];
  managers: Manager[];
  logs: ActivityLog[];
  onUpdateOfficers: (officers: Officer[]) => void;
  onUpdateManagers: (managers: Manager[]) => void;
  onUpdateComplaints: (complaints: Complaint[]) => void;
  onUpdateLogs: (logs: ActivityLog[]) => void;
  onResetDatabase: () => void;
}

type ActiveSheet = "DATA_PENGADUAN" | "MASTER_PETUGAS" | "MASTER_MANAGER" | "LOG_AKTIVITAS";

export default function SpreadsheetView({
  complaints,
  officers,
  managers,
  logs,
  onUpdateOfficers,
  onUpdateManagers,
  onUpdateComplaints,
  onUpdateLogs,
  onResetDatabase
}: SpreadsheetViewProps) {
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>("DATA_PENGADUAN");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddOfficerModal, setShowAddOfficerModal] = useState(false);
  const [showAddManagerModal, setShowAddManagerModal] = useState(false);

  // Google Sheets Integration States
  const [user, setUser] = useState<any>(null);
  const [token, setToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sheetConfig, setSheetConfig] = useState<{ spreadsheetId: string; url: string; name: string } | null>(() => {
    const saved = localStorage.getItem("GOOGLE_SHEETS_CONFIG");
    return saved ? JSON.parse(saved) : null;
  });
  const [manualSpreadsheetId, setManualSpreadsheetId] = useState("");
  const [showManualInput, setShowManualInput] = useState(false);
  const [sheetsError, setSheetsError] = useState("");
  const [sheetsSuccess, setSheetsSuccess] = useState("");

  // Initialize auth state
  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setUser(user);
        setToken(token);
        setNeedsAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    setIsSyncing(true);
    setSheetsError("");
    setSheetsSuccess("");
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setSheetsSuccess("Berhasil masuk menggunakan akun Google!");
        setTimeout(() => setSheetsSuccess(""), 4000);
      }
    } catch (err: any) {
      console.error(err);
      setSheetsError("Gagal login: " + (err.message || err));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogout = async () => {
    try {
      await googleLogout();
      setUser(null);
      setToken(null);
      setNeedsAuth(true);
      setSheetsSuccess("Berhasil keluar.");
      setTimeout(() => setSheetsSuccess(""), 3000);
    } catch (err: any) {
      console.error(err);
    }
  };

  const handleCreateNewSheet = async () => {
    if (!token) return;
    setIsSyncing(true);
    setSheetsError("");
    setSheetsSuccess("");
    try {
      const result = await createDatabaseSpreadsheet(token);
      const config = {
        spreadsheetId: result.spreadsheetId,
        url: result.url,
        name: "Database Pengaduan Pertanahan BPN Palembang"
      };
      setSheetConfig(config);
      localStorage.setItem("GOOGLE_SHEETS_CONFIG", JSON.stringify(config));
      
      // Initial push
      await syncToGoogleSheets(token, result.spreadsheetId, {
        complaints,
        officers,
        managers,
        logs
      });

      setSheetsSuccess("Spreadsheet baru berhasil dibuat dan dikonfigurasi di Google Drive Anda!");
      setTimeout(() => setSheetsSuccess(""), 5000);
    } catch (err: any) {
      console.error(err);
      setSheetsError(err.message || "Gagal membuat spreadsheet baru.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLinkManualSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !manualSpreadsheetId.trim()) return;
    setIsSyncing(true);
    setSheetsError("");
    setSheetsSuccess("");
    try {
      const cleanId = manualSpreadsheetId.trim();
      await verifyAndSetupSheets(token, cleanId);
      
      const config = {
        spreadsheetId: cleanId,
        url: `https://docs.google.com/spreadsheets/d/${cleanId}/edit`,
        name: "Spreadsheet Terhubung (Manual)"
      };
      setSheetConfig(config);
      localStorage.setItem("GOOGLE_SHEETS_CONFIG", JSON.stringify(config));
      setShowManualInput(false);
      setManualSpreadsheetId("");
      setSheetsSuccess("Berhasil terhubung ke Google Sheet Anda!");
      setTimeout(() => setSheetsSuccess(""), 5000);
    } catch (err: any) {
      console.error(err);
      setSheetsError(err.message || "Gagal menghubungkan spreadsheet manual. Cek ID dan akses file Anda.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePushData = async () => {
    if (!token || !sheetConfig) return;
    if (!confirm("Menyinkronkan ke Google Sheets akan menimpa data yang ada di Spreadsheet Anda dengan data lokal saat ini. Lanjutkan?")) return;
    setIsSyncing(true);
    setSheetsError("");
    setSheetsSuccess("");
    try {
      await syncToGoogleSheets(token, sheetConfig.spreadsheetId, {
        complaints,
        officers,
        managers,
        logs
      });
      setSheetsSuccess("Data berhasil disinkronkan ke Google Sheets!");
      setTimeout(() => setSheetsSuccess(""), 5000);
    } catch (err: any) {
      console.error(err);
      setSheetsError(err.message || "Gagal mengirim data ke Google Sheets.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullData = async () => {
    if (!token || !sheetConfig) return;
    if (!confirm("Menarik data dari Google Sheets akan menimpa SELURUH data lokal di browser Anda saat ini. Lanjutkan?")) return;
    setIsSyncing(true);
    setSheetsError("");
    setSheetsSuccess("");
    try {
      const remoteData = await loadFromGoogleSheets(token, sheetConfig.spreadsheetId);
      
      onUpdateComplaints(remoteData.complaints);
      onUpdateOfficers(remoteData.officers);
      onUpdateManagers(remoteData.managers);
      onUpdateLogs(remoteData.logs);

      setSheetsSuccess("Data berhasil ditarik dari Google Sheets ke database lokal!");
      setTimeout(() => setSheetsSuccess(""), 5000);
    } catch (err: any) {
      console.error(err);
      setSheetsError(err.message || "Gagal menarik data dari Google Sheets.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnectSheet = () => {
    if (confirm("Apakah Anda yakin ingin memutuskan koneksi dengan Google Sheets saat ini? Data lokal Anda tidak akan terhapus.")) {
      setSheetConfig(null);
      localStorage.removeItem("GOOGLE_SHEETS_CONFIG");
      setSheetsSuccess("Koneksi spreadsheet diputuskan.");
      setTimeout(() => setSheetsSuccess(""), 3000);
    }
  };

  // GitHub Integration States
  const [ghMode, setGhMode] = useState<"gist" | "repo">(() => {
    const saved = localStorage.getItem("GITHUB_SYNC_CONFIG");
    return saved ? JSON.parse(saved).mode || "gist" : "gist";
  });
  const [ghToken, setGhToken] = useState<string>(() => {
    const saved = localStorage.getItem("GITHUB_SYNC_CONFIG");
    return saved ? JSON.parse(saved).token || "" : "";
  });
  const [ghGistId, setGhGistId] = useState<string>(() => {
    const saved = localStorage.getItem("GITHUB_SYNC_CONFIG");
    return saved ? JSON.parse(saved).gistId || "" : "";
  });
  const [ghRepo, setGhRepo] = useState<string>(() => {
    const saved = localStorage.getItem("GITHUB_SYNC_CONFIG");
    return saved ? JSON.parse(saved).repo || "" : "";
  });
  const [ghFilePath, setGhFilePath] = useState<string>(() => {
    const saved = localStorage.getItem("GITHUB_SYNC_CONFIG");
    return saved ? JSON.parse(saved).filePath || "data/bpn_database.json" : "data/bpn_database.json";
  });
  const [ghLastUrl, setGhLastUrl] = useState<string>(() => {
    const saved = localStorage.getItem("GITHUB_SYNC_CONFIG");
    return saved ? JSON.parse(saved).lastSyncedUrl || "" : "";
  });

  const ghConfigured = Boolean(ghToken || ghGistId || (ghRepo && ghFilePath));

  const [isGhSyncing, setIsGhSyncing] = useState(false);
  const [ghError, setGhError] = useState("");
  const [ghSuccess, setGhSuccess] = useState("");

  const saveGhConfigToStorage = (updates?: any) => {
    const cfg = {
      mode: ghMode,
      token: ghToken,
      gistId: ghGistId,
      repo: ghRepo,
      filePath: ghFilePath,
      lastSyncedUrl: ghLastUrl,
      ...updates
    };
    localStorage.setItem("GITHUB_SYNC_CONFIG", JSON.stringify(cfg));
  };

  const handleGitHubPush = async () => {
    setIsGhSyncing(true);
    setGhError("");
    setGhSuccess("");
    try {
      if (ghMode === "gist") {
        const result = await pushToGitHubGist(ghToken, ghGistId || undefined, {
          complaints,
          officers,
          managers,
          logs
        });
        setGhGistId(result.gistId);
        setGhLastUrl(result.htmlUrl);
        saveGhConfigToStorage({ gistId: result.gistId, lastSyncedUrl: result.htmlUrl });
        setGhSuccess("Berhasil membackup database ke GitHub Gist!");
      } else {
        if (!ghToken) throw new Error("GitHub Access Token (PAT) wajib diisi untuk push ke Repository.");
        if (!ghRepo) throw new Error("Nama repository (owner/repo) wajib diisi.");
        const result = await pushToGitHubRepo(ghToken, ghRepo, ghFilePath || "data/bpn_database.json", {
          complaints,
          officers,
          managers,
          logs
        });
        setGhLastUrl(result.commitUrl);
        saveGhConfigToStorage({ lastSyncedUrl: result.commitUrl });
        setGhSuccess("Berhasil commit backup database ke GitHub Repository!");
      }
      setTimeout(() => setGhSuccess(""), 5000);
    } catch (err: any) {
      console.error(err);
      setGhError("Gagal push ke GitHub: " + (err.message || err));
    } finally {
      setIsGhSyncing(false);
    }
  };

  const handleGitHubPull = async () => {
    if (!confirm("Menarik data dari GitHub akan menimpa SELURUH data lokal di browser Anda saat ini. Lanjutkan?")) return;
    setIsGhSyncing(true);
    setGhError("");
    setGhSuccess("");
    try {
      let data;
      if (ghMode === "gist") {
        if (!ghGistId) throw new Error("Masukkan Gist ID untuk menarik data dari Gist.");
        data = await pullFromGitHubGist(ghGistId, ghToken || undefined);
      } else {
        if (!ghRepo) throw new Error("Masukkan nama repository (owner/repo) untuk menarik data.");
        data = await pullFromGitHubRepo(ghToken, ghRepo, ghFilePath || "data/bpn_database.json");
      }

      onUpdateComplaints(data.complaints);
      onUpdateOfficers(data.officers);
      onUpdateManagers(data.managers);
      onUpdateLogs(data.logs);
      saveGhConfigToStorage();

      setGhSuccess("Data berhasil ditarik dari GitHub dan diperbarui ke lokal!");
      setTimeout(() => setGhSuccess(""), 5000);
    } catch (err: any) {
      console.error(err);
      setGhError("Gagal menarik data dari GitHub: " + (err.message || err));
    } finally {
      setIsGhSyncing(false);
    }
  };


  // Form states for new Officer
  const [newOfficer, setNewOfficer] = useState({
    ID_PETUGAS: "",
    NAMA_PETUGAS: "",
    JABATAN: "",
    UNIT_KERJA: "Seksi Survei dan Pemetaan",
    EMAIL: "",
    STATUS: "Aktif" as "Aktif" | "Cuti" | "Non-Aktif"
  });

  // Form states for new Manager
  const [newManager, setNewManager] = useState({
    ID_MANAGER: "",
    NAMA_MANAGER: "",
    EMAIL: "",
    JABATAN: ""
  });

  const [modalError, setModalError] = useState("");

  const exportToCSV = () => {
    let headers: string[] = [];
    let rows: string[][] = [];
    let filename = `${activeSheet}.csv`;

    if (activeSheet === "DATA_PENGADUAN") {
      headers = [
        "ID_PENGADUAN", "TGL_PENGADUAN", "NAMA_PELAPOR", "HP", "NO_BERKAS", "PETUGAS_LAPANGAN",
        "JENIS_LAYANAN", "KATEGORI", "URAIAN", "FOTO_BUKTI", "STATUS", "MANAGER_VERIFIKASI",
        "TGL_VERIFIKASI", "PETUGAS_PENANGGUNG_JAWAB", "TGL_TINDAKLANJUT", "KENDALA", "ANALISIS",
        "TINDAKAN", "TARGET_SELESAI", "BUKTI_TINDAKLANJUT", "HASIL_PENYELESAIAN", "TGL_SELESAI"
      ];
      rows = complaints.map((c) => [
        c.ID_PENGADUAN, c.TGL_PENGADUAN, c.NAMA_PELAPOR, c.HP, c.NO_BERKAS, c.PETUGAS_LAPANGAN || "",
        c.JENIS_LAYANAN, c.KATEGORI, c.URAIAN, c.FOTO_BUKTI || "", c.STATUS, c.MANAGER_VERIFIKASI || "",
        c.TGL_VERIFIKASI || "", c.PETUGAS_PENANGGUNG_JAWAB || "", c.TGL_TINDAKLANJUT || "", c.KENDALA || "",
        c.ANALISIS || "", c.TINDAKAN || "", c.TARGET_SELESAI || "", c.BUKTI_TINDAKLANJUT || "",
        c.HASIL_PENYELESAIAN || "", c.TGL_SELESAI || ""
      ]);
    } else if (activeSheet === "MASTER_PETUGAS") {
      headers = ["ID_PETUGAS", "NAMA_PETUGAS", "JABATAN", "UNIT_KERJA", "EMAIL", "STATUS"];
      rows = officers.map((o) => [o.ID_PETUGAS, o.NAMA_PETUGAS, o.JABATAN, o.UNIT_KERJA, o.EMAIL, o.STATUS]);
    } else if (activeSheet === "MASTER_MANAGER") {
      headers = ["ID_MANAGER", "NAMA_MANAGER", "EMAIL", "JABATAN"];
      rows = managers.map((m) => [m.ID_MANAGER, m.NAMA_MANAGER, m.EMAIL, m.JABATAN]);
    } else {
      headers = ["TANGGAL", "USER", "AKTIVITAS", "ID_PENGADUAN", "KETERANGAN"];
      rows = logs.map((l) => [l.TANGGAL, l.USER, l.AKTIVITAS, l.ID_PENGADUAN, l.KETERANGAN]);
    }

    const csvContent = [
      headers.join(","),
      ...rows.map((row) => row.map((val) => `"${(val || "").replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Search filter
  const filteredData = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) {
      if (activeSheet === "DATA_PENGADUAN") return complaints;
      if (activeSheet === "MASTER_PETUGAS") return officers;
      if (activeSheet === "MASTER_MANAGER") return managers;
      return logs;
    }

    if (activeSheet === "DATA_PENGADUAN") {
      return complaints.filter((c) => 
        c.ID_PENGADUAN.toLowerCase().includes(query) ||
        c.NAMA_PELAPOR.toLowerCase().includes(query) ||
        c.HP.includes(query) ||
        c.NO_BERKAS.toLowerCase().includes(query) ||
        c.STATUS.toLowerCase().includes(query)
      );
    } else if (activeSheet === "MASTER_PETUGAS") {
      return officers.filter((o) => 
        o.ID_PETUGAS.toLowerCase().includes(query) ||
        o.NAMA_PETUGAS.toLowerCase().includes(query) ||
        o.JABATAN.toLowerCase().includes(query) ||
        o.UNIT_KERJA.toLowerCase().includes(query)
      );
    } else if (activeSheet === "MASTER_MANAGER") {
      return managers.filter((m) => 
        m.ID_MANAGER.toLowerCase().includes(query) ||
        m.NAMA_MANAGER.toLowerCase().includes(query) ||
        m.JABATAN.toLowerCase().includes(query)
      );
    } else {
      return logs.filter((l) => 
        l.USER.toLowerCase().includes(query) ||
        l.AKTIVITAS.toLowerCase().includes(query) ||
        l.ID_PENGADUAN.toLowerCase().includes(query) ||
        l.KETERANGAN.toLowerCase().includes(query)
      );
    }
  }, [activeSheet, searchQuery, complaints, officers, managers, logs]);

  const handleAddOfficer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOfficer.ID_PETUGAS.trim() || !newOfficer.NAMA_PETUGAS.trim() || !newOfficer.JABATAN.trim() || !newOfficer.EMAIL.trim()) {
      setModalError("Semua field wajib diisi");
      return;
    }
    if (officers.some((o) => o.ID_PETUGAS.toUpperCase() === newOfficer.ID_PETUGAS.toUpperCase())) {
      setModalError("ID Petugas sudah ada dalam database");
      return;
    }

    onUpdateOfficers([...officers, { ...newOfficer, ID_PETUGAS: newOfficer.ID_PETUGAS.toUpperCase() }]);
    setShowAddOfficerModal(false);
    setNewOfficer({
      ID_PETUGAS: "",
      NAMA_PETUGAS: "",
      JABATAN: "",
      UNIT_KERJA: "Seksi Survei dan Pemetaan",
      EMAIL: "",
      STATUS: "Aktif"
    });
    setModalError("");
  };

  const handleAddManager = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newManager.ID_MANAGER.trim() || !newManager.NAMA_MANAGER.trim() || !newManager.EMAIL.trim() || !newManager.JABATAN.trim()) {
      setModalError("Semua field wajib diisi");
      return;
    }
    if (managers.some((m) => m.ID_MANAGER.toUpperCase() === newManager.ID_MANAGER.toUpperCase())) {
      setModalError("ID Manager sudah ada dalam database");
      return;
    }

    onUpdateManagers([...managers, { ...newManager, ID_MANAGER: newManager.ID_MANAGER.toUpperCase() }]);
    setShowAddManagerModal(false);
    setNewManager({
      ID_MANAGER: "",
      NAMA_MANAGER: "",
      EMAIL: "",
      JABATAN: ""
    });
    setModalError("");
  };

  const deleteOfficer = (id: string) => {
    if (confirm(`Hapus petugas dengan ID ${id}?`)) {
      onUpdateOfficers(officers.filter((o) => o.ID_PETUGAS !== id));
    }
  };

  const deleteManager = (id: string) => {
    if (confirm(`Hapus manager dengan ID ${id}?`)) {
      onUpdateManagers(managers.filter((m) => m.ID_MANAGER !== id));
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      
      {/* Top Controller */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b-2 border-slate-950 dark:border-slate-800 pb-5">
        <div>
          <h3 className="font-display text-base font-black text-slate-900 dark:text-white flex items-center gap-2 uppercase tracking-wider">
            <Table className="w-5 h-5 text-slate-950 dark:text-yellow-400 shrink-0 stroke-[3]" />
            Integrasi Spreadsheet Database
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5">Melihat data realtime tersinkronisasi otomatis dengan database sheet virtual</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={onResetDatabase}
            className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border-2 border-slate-950 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-black uppercase tracking-widest rounded-xl px-4 py-2.5 text-[10px] flex items-center gap-1.5 transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-none hover:shadow-none cursor-pointer"
            title="Kembalikan database ke kondisi awal pabrik"
          >
            <RefreshCw className="w-3.5 h-3.5 stroke-[3]" />
            <span>Reset Database Virtual</span>
          </button>
          
          <button 
            onClick={exportToCSV}
            className="bg-yellow-400 hover:bg-yellow-500 border-2 border-slate-950 dark:border-slate-700 text-slate-900 font-black uppercase tracking-widest rounded-xl px-4 py-2.5 text-[10px] flex items-center gap-1.5 transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-none hover:shadow-none cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 stroke-[3]" />
            <span>Ekspor (.CSV)</span>
          </button>
        </div>
      </div>

      {/* Google Sheets Integration Card */}
      <div className="bg-white dark:bg-slate-900 border-4 border-slate-950 dark:border-slate-800 p-6 rounded-3xl shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] dark:shadow-[8px_8px_0px_0px_rgba(255,255,255,0.05)] space-y-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 dark:bg-emerald-950/60 border-2 border-slate-950 dark:border-emerald-500/50 rounded-2xl text-emerald-800 dark:text-emerald-400 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-none">
              <FileSpreadsheet className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <h4 className="font-display text-sm font-black text-slate-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
                Koneksi Google Sheets Resmi
                {!needsAuth && (
                  <span className="inline-block bg-emerald-400 text-slate-950 text-[9px] font-black px-2 py-0.5 rounded-md border border-slate-950 uppercase tracking-wider">
                    AKTIF
                  </span>
                )}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">Sinkronisasi data pengaduan BPN Palembang langsung dengan file Google Spreadsheet Anda.</p>
            </div>
          </div>

          {/* Login or user status */}
          <div className="flex items-center gap-3 w-full md:w-auto justify-end">
            {needsAuth ? (
              <button
                onClick={handleLogin}
                disabled={isSyncing}
                className="gsi-material-button w-full sm:w-auto"
                style={{
                  height: "40px",
                  padding: "0 16px",
                  borderRadius: "12px",
                  border: "2px solid #0f172a",
                  backgroundColor: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "10px",
                  cursor: isSyncing ? "default" : "pointer",
                  boxShadow: "4px 4px 0px 0px #000",
                  transition: "all 0.15s ease",
                  fontFamily: '"Inter", sans-serif',
                  fontSize: "12px",
                  fontWeight: "900",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                <div className="gsi-material-button-icon" style={{ display: "flex", alignItems: "center" }}>
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: "block", width: "20px", height: "20px" }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                  </svg>
                </div>
                <span className="gsi-material-button-contents" style={{ color: "#000" }}>
                  {isSyncing ? "Menghubungkan..." : "Masuk dengan Google"}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-3 w-full sm:w-auto bg-slate-50 border-2 border-slate-950 p-2.5 rounded-2xl shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
                <div className="flex items-center gap-2">
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt={user.displayName} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full border-2 border-slate-950" />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-slate-900 text-white font-black text-[10px] flex items-center justify-center border-2 border-slate-950">
                      GS
                    </div>
                  )}
                  <div className="text-left">
                    <div className="text-[10px] font-black text-slate-900 leading-none truncate max-w-[120px]">{user?.displayName || "Google User"}</div>
                    <div className="text-[8px] font-bold text-slate-500 leading-none truncate max-w-[120px] mt-0.5">{user?.email}</div>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="w-full sm:w-auto p-1.5 hover:bg-rose-100 border border-transparent hover:border-slate-950 text-slate-600 hover:text-rose-600 rounded-lg transition-all"
                  title="Keluar akun Google"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Message Alert states */}
        {sheetsError && (
          <div className="bg-rose-100 border-2 border-slate-950 text-rose-950 px-4 py-3 rounded-2xl flex items-center gap-2.5 text-xs font-bold">
            <AlertCircle className="w-4.5 h-4.5 text-rose-600 shrink-0 stroke-[3]" />
            <span>{sheetsError}</span>
          </div>
        )}
        {sheetsSuccess && (
          <div className="bg-emerald-100 border-2 border-slate-950 text-emerald-950 px-4 py-3 rounded-2xl flex items-center gap-2.5 text-xs font-bold">
            <CheckCircle className="w-4.5 h-4.5 text-emerald-600 shrink-0 stroke-[3]" />
            <span>{sheetsSuccess}</span>
          </div>
        )}

        {/* Sync Controls Section */}
        {!needsAuth && (
          <div className="border-t-2 border-dashed border-slate-200 pt-4 mt-1 space-y-4">
            {!sheetConfig ? (
              // Not connected to a sheet yet
              <div className="flex flex-col gap-3">
                <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">Langkah Berikutnya: Pilih atau buat file Spreadsheet database Anda</p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={handleCreateNewSheet}
                    disabled={isSyncing}
                    className="flex-1 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-55 border-2 border-slate-950 text-slate-950 font-black uppercase tracking-widest rounded-2xl px-5 py-3 text-xs flex items-center justify-center gap-2 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
                  >
                    {isSyncing ? <RefreshCw className="w-4 h-4 animate-spin stroke-[3]" /> : <FileSpreadsheet className="w-4 h-4 stroke-[3]" />}
                    <span>Buat Spreadsheet Database Baru</span>
                  </button>

                  <button
                    onClick={() => { setShowManualInput(!showManualInput); setSheetsError(""); }}
                    disabled={isSyncing}
                    className="flex-1 bg-white hover:bg-slate-50 disabled:opacity-55 border-2 border-slate-950 text-slate-900 font-black uppercase tracking-widest rounded-2xl px-5 py-3 text-xs flex items-center justify-center gap-2 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
                  >
                    <Database className="w-4 h-4 stroke-[3]" />
                    <span>Hubungkan Spreadsheet ID Manual</span>
                  </button>
                </div>

                {showManualInput && (
                  <form onSubmit={handleLinkManualSheet} className="mt-2 border-2 border-slate-950 p-4 rounded-2xl bg-slate-50 flex flex-col sm:flex-row gap-2.5 items-end">
                    <div className="flex-1 text-left">
                      <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1.5">Masukkan Spreadsheet ID Anda</label>
                      <input
                        type="text"
                        required
                        placeholder="Contoh: 1BxiMVs0XRA5nFMdKvBdBZjgpFDJuE..."
                        value={manualSpreadsheetId}
                        onChange={(e) => setManualSpreadsheetId(e.target.value)}
                        className="w-full bg-white border-2 border-slate-950 rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSyncing}
                      className="w-full sm:w-auto bg-slate-950 hover:bg-slate-800 disabled:opacity-55 text-white border-2 border-slate-950 font-black uppercase tracking-widest rounded-xl px-5 py-3 text-[10px] cursor-pointer"
                    >
                      Hubungkan File
                    </button>
                  </form>
                )}
              </div>
            ) : (
              // Already connected to a sheet
              <div className="flex flex-col gap-4">
                <div className="bg-yellow-50/50 border-2 border-slate-950 p-4 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="text-left space-y-1">
                    <span className="text-[9px] font-black text-yellow-600 uppercase tracking-widest bg-yellow-100 border border-yellow-300 px-2 py-0.5 rounded-md">Spreadsheet Terkoneksi</span>
                    <h5 className="font-display text-sm font-black text-slate-900 uppercase tracking-tight truncate max-w-md">{sheetConfig.name}</h5>
                    <p className="text-[10px] text-slate-500 font-mono font-black select-all truncate max-w-sm sm:max-w-md">ID: {sheetConfig.spreadsheetId}</p>
                  </div>
                  <div className="flex gap-2 w-full sm:w-auto justify-end">
                    <a
                      href={sheetConfig.url}
                      target="_blank"
                      rel="noreferrer"
                      className="bg-white hover:bg-slate-100 border-2 border-slate-950 text-slate-900 font-black uppercase tracking-widest rounded-xl px-3 py-2 text-[9px] flex items-center gap-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none"
                    >
                      <span>Buka Google Sheet</span>
                      <ArrowUpRight className="w-3.5 h-3.5 stroke-[3]" />
                    </a>
                    <button
                      onClick={handleDisconnectSheet}
                      disabled={isSyncing}
                      className="bg-rose-100 hover:bg-rose-200 border-2 border-slate-950 text-rose-950 font-black uppercase tracking-widest rounded-xl px-3 py-2 text-[9px] shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
                    >
                      Putuskan Koneksi
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={handlePushData}
                    disabled={isSyncing}
                    className="flex-1 bg-emerald-400 hover:bg-emerald-500 disabled:opacity-55 border-2 border-slate-950 text-slate-950 font-black uppercase tracking-widest rounded-2xl px-5 py-3.5 text-xs flex items-center justify-center gap-2 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
                  >
                    {isSyncing ? <RefreshCw className="w-4 h-4 animate-spin stroke-[3]" /> : <ArrowUpRight className="w-4 h-4 stroke-[3]" />}
                    <span>Kirim Data Lokal ke Google Sheets (Push)</span>
                  </button>

                  <button
                    onClick={handlePullData}
                    disabled={isSyncing}
                    className="flex-1 bg-cyan-400 hover:bg-cyan-500 disabled:opacity-55 border-2 border-slate-950 text-slate-950 font-black uppercase tracking-widest rounded-2xl px-5 py-3.5 text-xs flex items-center justify-center gap-2 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
                  >
                    {isSyncing ? <RefreshCw className="w-4 h-4 animate-spin stroke-[3]" /> : <ArrowDownLeft className="w-4 h-4 stroke-[3]" />}
                    <span>Tarik Data dari Google Sheets ke Lokal (Pull)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* GitHub Database Sync & Backup Card */}
      <div className="bg-white border-4 border-slate-950 p-6 rounded-3xl shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] space-y-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-slate-950 border-2 border-slate-950 rounded-2xl text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
              <GitBranch className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <h4 className="font-display text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-2">
                Koneksi GitHub Cloud Backup & Sync
                <span className={`inline-block text-[9px] font-black px-2 py-0.5 rounded-md border border-slate-950 uppercase tracking-wider ${
                  ghConfigured ? "bg-emerald-400 text-slate-950" : "bg-slate-200 text-slate-700"
                }`}>
                  {ghConfigured ? "TERHUBUNG" : "SIAP DIGUNAKAN"}
                </span>
              </h4>
              <p className="text-[11px] text-slate-500 font-bold">Cadangkan & sinkronkan database pengaduan BPN Palembang langsung ke GitHub Gist atau Repository file secara aman.</p>
            </div>
          </div>
        </div>

        {/* GitHub message alerts */}
        {ghError && (
          <div className="bg-rose-100 border-2 border-slate-950 text-rose-950 px-4 py-3 rounded-2xl flex items-center gap-2.5 text-xs font-bold">
            <AlertCircle className="w-4.5 h-4.5 text-rose-600 shrink-0 stroke-[3]" />
            <span>{ghError}</span>
          </div>
        )}
        {ghSuccess && (
          <div className="bg-emerald-100 border-2 border-slate-950 text-emerald-950 px-4 py-3 rounded-2xl flex items-center gap-2.5 text-xs font-bold">
            <CheckCircle className="w-4.5 h-4.5 text-emerald-600 shrink-0 stroke-[3]" />
            <span>{ghSuccess}</span>
          </div>
        )}

        <div className="border-t-2 border-dashed border-slate-200 pt-4 mt-1 space-y-4">
          <div className="bg-slate-50 border-2 border-slate-950 p-4 rounded-2xl space-y-3">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <div className="text-left space-y-0.5">
                <span className="text-[9px] font-black text-slate-600 uppercase tracking-widest bg-slate-200 border border-slate-300 px-2 py-0.5 rounded-md">
                  Mode Sync: {ghMode === "gist" ? "GitHub Gist (Rekomendasi Cepat)" : "GitHub Repository File"}
                </span>
                <h5 className="font-display text-xs font-black text-slate-900 uppercase tracking-tight">Pengaturan Akses GitHub</h5>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setGhMode("gist"); saveGhConfigToStorage({ mode: "gist" }); }}
                  className={`px-3 py-1.5 text-[10px] font-black uppercase rounded-lg border border-slate-950 cursor-pointer ${ghMode === "gist" ? "bg-slate-950 text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]" : "bg-white text-slate-700"}`}
                >
                  Gist
                </button>
                <button
                  type="button"
                  onClick={() => { setGhMode("repo"); saveGhConfigToStorage({ mode: "repo" }); }}
                  className={`px-3 py-1.5 text-[10px] font-black uppercase rounded-lg border border-slate-950 cursor-pointer ${ghMode === "repo" ? "bg-slate-950 text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]" : "bg-white text-slate-700"}`}
                >
                  Repository
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-left">
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase mb-1">GitHub Personal Access Token (PAT):</label>
                <input
                  type="password"
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx (opsional untuk Gist publik)"
                  value={ghToken}
                  onChange={(e) => {
                    setGhToken(e.target.value);
                    saveGhConfigToStorage({ token: e.target.value });
                  }}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>

              {ghMode === "gist" ? (
                <div>
                  <label className="block text-[9px] font-black text-slate-600 uppercase mb-1">Gist ID (Kosongkan jika ingin buat Gist baru):</label>
                  <input
                    type="text"
                    placeholder="Contoh: a1b2c3d4e5f6..."
                    value={ghGistId}
                    onChange={(e) => {
                      setGhGistId(e.target.value);
                      saveGhConfigToStorage({ gistId: e.target.value });
                    }}
                    className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[9px] font-black text-slate-600 uppercase mb-1">Repo (owner/repo):</label>
                    <input
                      type="text"
                      placeholder="username/repository"
                      value={ghRepo}
                      onChange={(e) => {
                        setGhRepo(e.target.value);
                        saveGhConfigToStorage({ repo: e.target.value });
                      }}
                      className="w-full bg-white border-2 border-slate-950 rounded-xl px-2.5 py-2 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-black text-slate-600 uppercase mb-1">Path File:</label>
                    <input
                      type="text"
                      placeholder="data/bpn_database.json"
                      value={ghFilePath}
                      onChange={(e) => {
                        setGhFilePath(e.target.value);
                        saveGhConfigToStorage({ filePath: e.target.value });
                      }}
                      className="w-full bg-white border-2 border-slate-950 rounded-xl px-2.5 py-2 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                    />
                  </div>
                </div>
              )}
            </div>

            {ghLastUrl && (
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 bg-white border-2 border-slate-950 p-2.5 rounded-xl">
                <span className="truncate max-w-xs sm:max-w-md">Tautan Backup: <a href={ghLastUrl} target="_blank" rel="noreferrer" className="text-blue-600 underline font-mono font-bold">{ghLastUrl}</a></span>
                <a href={ghLastUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 bg-yellow-300 hover:bg-yellow-400 text-slate-950 font-black px-2.5 py-1 rounded-lg border border-slate-950 shrink-0 text-[9px]">
                  <span>Buka GitHub</span>
                  <ExternalLink className="w-3 h-3 stroke-[3]" />
                </a>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleGitHubPush}
              disabled={isGhSyncing}
              className="flex-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-55 border-2 border-slate-950 text-white font-black uppercase tracking-widest rounded-2xl px-5 py-3.5 text-xs flex items-center justify-center gap-2 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
            >
              {isGhSyncing ? <Loader2 className="w-4 h-4 animate-spin stroke-[3]" /> : <ArrowUpRight className="w-4 h-4 stroke-[3]" />}
              <span>Backup Database ke GitHub (Push)</span>
            </button>

            <button
              type="button"
              onClick={handleGitHubPull}
              disabled={isGhSyncing}
              className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 border-2 border-slate-950 text-white font-black uppercase tracking-widest rounded-2xl px-5 py-3.5 text-xs flex items-center justify-center gap-2 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none cursor-pointer"
            >
              {isGhSyncing ? <Loader2 className="w-4 h-4 animate-spin stroke-[3]" /> : <ArrowDownLeft className="w-4 h-4 stroke-[3]" />}
              <span>Tarik Backup dari GitHub ke Lokal (Pull)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sheet Tabs */}
      <div className="flex border-b-2 border-slate-950 overflow-x-auto gap-1">
        {(["DATA_PENGADUAN", "MASTER_PETUGAS", "MASTER_MANAGER", "LOG_AKTIVITAS"] as ActiveSheet[]).map((tab) => {
          const isActive = activeSheet === tab;
          return (
            <button
              key={tab}
              onClick={() => {
                setActiveSheet(tab);
                setSearchQuery("");
              }}
              className={`px-5 py-3.5 font-mono text-xs font-black border-b-4 whitespace-nowrap transition-all uppercase tracking-wider ${isActive ? 'border-slate-950 text-slate-900 bg-yellow-400/90' : 'border-transparent text-slate-500 hover:text-slate-900 hover:border-slate-400'}`}
            >
              📊 {tab.replace("_", " ")}
            </button>
          );
        })}
      </div>

      {/* Table Utility Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-3">
        <div className="relative w-full sm:max-w-xs">
          <input 
            type="text"
            placeholder={`Cari dalam ${activeSheet.replace("_", " ")}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white border-2 border-slate-950 rounded-xl pl-9 pr-4 py-2.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
          />
          <Search className="w-4 h-4 text-slate-950 absolute left-3 top-3.5 stroke-[3]" />
        </div>

        {/* Dynamic Plus Button for Masters */}
        {activeSheet === "MASTER_PETUGAS" && (
          <button 
            onClick={() => { setShowAddOfficerModal(true); setModalError(""); }}
            className="bg-yellow-400 hover:bg-yellow-500 border-2 border-slate-950 text-slate-900 font-black rounded-xl px-4 py-2.5 text-[10px] uppercase tracking-widest flex items-center gap-1.5 shrink-0 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none transition-all"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Tambah Master Petugas</span>
          </button>
        )}

        {activeSheet === "MASTER_MANAGER" && (
          <button 
            onClick={() => { setShowAddManagerModal(true); setModalError(""); }}
            className="bg-yellow-400 hover:bg-yellow-500 border-2 border-slate-950 text-slate-900 font-black rounded-xl px-4 py-2.5 text-[10px] uppercase tracking-widest flex items-center gap-1.5 shrink-0 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none transition-all"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Tambah Master Manager</span>
          </button>
        )}
      </div>

      {/* Table View */}
      <div className="bg-white border-2 border-slate-950 rounded-3xl overflow-hidden shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
        <div className="overflow-x-auto max-h-[500px]">
          <table className="w-full border-collapse text-left text-xs text-slate-700">
            <thead className="bg-slate-900 text-[10px] font-black text-white uppercase tracking-wider sticky top-0 z-10 border-b-2 border-slate-950">
              {activeSheet === "DATA_PENGADUAN" && (
                <tr>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">ID_PENGADUAN</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">TGL_PENGADUAN</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">NAMA_PELAPOR</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">HP</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">NO_BERKAS</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">PETUGAS_LAPANGAN</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">JENIS_LAYANAN</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">KATEGORI</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">STATUS</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">MANAGER_VERIFIKASI</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">PETUGAS_PJ</th>
                  <th className="p-3.5 bg-slate-900 text-white">TARGET_SELESAI</th>
                </tr>
              )}
              {activeSheet === "MASTER_PETUGAS" && (
                <tr>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">ID_PETUGAS</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">NAMA_PETUGAS</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">JABATAN</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">UNIT_KERJA</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">EMAIL</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">STATUS</th>
                  <th className="p-3.5 bg-slate-900 text-white text-right">AKSI</th>
                </tr>
              )}
              {activeSheet === "MASTER_MANAGER" && (
                <tr>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">ID_MANAGER</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">NAMA_MANAGER</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">EMAIL</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">JABATAN</th>
                  <th className="p-3.5 bg-slate-900 text-white text-right">AKSI</th>
                </tr>
              )}
              {activeSheet === "LOG_AKTIVITAS" && (
                <tr>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">TANGGAL</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">USER</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">AKTIVITAS</th>
                  <th className="p-3.5 bg-slate-900 text-white border-r border-slate-800">ID_PENGADUAN</th>
                  <th className="p-3.5 bg-slate-900 text-white">KETERANGAN</th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y-2 divide-slate-950">
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan={12} className="p-8 text-center text-slate-400 font-bold uppercase tracking-widest text-xs">
                    Tidak ada baris data yang cocok dengan kriteria pencarian
                  </td>
                </tr>
              ) : (
                filteredData.map((row: any, index) => {
                  if (activeSheet === "DATA_PENGADUAN") {
                    return (
                      <tr key={row.ID_PENGADUAN} className="hover:bg-slate-50 transition-colors bg-white">
                        <td className="p-3.5 font-mono font-black text-slate-900 whitespace-nowrap border-r border-slate-200">{row.ID_PENGADUAN}</td>
                        <td className="p-3.5 whitespace-nowrap font-bold border-r border-slate-200">{row.TGL_PENGADUAN}</td>
                        <td className="p-3.5 font-black text-slate-900 whitespace-nowrap border-r border-slate-200">{row.NAMA_PELAPOR}</td>
                        <td className="p-3.5 font-mono font-bold border-r border-slate-200">{row.HP}</td>
                        <td className="p-3.5 font-mono font-bold whitespace-nowrap border-r border-slate-200">{row.NO_BERKAS}</td>
                        <td className="p-3.5 font-bold truncate max-w-[120px] border-r border-slate-200">{row.PETUGAS_LAPANGAN}</td>
                        <td className="p-3.5 text-slate-900 font-black whitespace-nowrap border-r border-slate-200">{row.JENIS_LAYANAN}</td>
                        <td className="p-3.5 text-slate-900 font-black whitespace-nowrap border-r border-slate-200">{row.KATEGORI}</td>
                        <td className="p-3.5 whitespace-nowrap border-r border-slate-200">
                          <span className={`inline-block px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider border-2 border-slate-950 ${
                            row.STATUS === "Selesai" ? "bg-emerald-400 text-slate-950" : 
                            row.STATUS === "Ditolak" ? "bg-rose-400 text-slate-950" : "bg-yellow-400 text-slate-950"
                          }`}>{row.STATUS}</span>
                        </td>
                        <td className="p-3.5 font-bold truncate max-w-[120px] border-r border-slate-200">{row.MANAGER_VERIFIKASI || "-"}</td>
                        <td className="p-3.5 font-bold truncate max-w-[120px] text-slate-900 border-r border-slate-200">{row.PETUGAS_PENANGGUNG_JAWAB || "-"}</td>
                        <td className="p-3.5 text-slate-900 font-mono font-black whitespace-nowrap">{row.TARGET_SELESAI || "-"}</td>
                      </tr>
                    );
                  } else if (activeSheet === "MASTER_PETUGAS") {
                    return (
                      <tr key={row.ID_PETUGAS} className="hover:bg-slate-50 transition-colors bg-white">
                        <td className="p-3.5 font-mono font-black text-slate-900 border-r border-slate-200">{row.ID_PETUGAS}</td>
                        <td className="p-3.5 font-black text-slate-900 border-r border-slate-200">{row.NAMA_PETUGAS}</td>
                        <td className="p-3.5 font-bold border-r border-slate-200">{row.JABATAN}</td>
                        <td className="p-3.5 font-bold border-r border-slate-200">{row.UNIT_KERJA}</td>
                        <td className="p-3.5 font-mono font-semibold border-r border-slate-200">{row.EMAIL}</td>
                        <td className="p-3.5 border-r border-slate-200">
                          <span className={`inline-block px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider border-2 border-slate-950 ${row.STATUS === "Aktif" ? "bg-emerald-400 text-slate-950" : "bg-slate-200 text-slate-600"}`}>{row.STATUS}</span>
                        </td>
                        <td className="p-3.5 text-right">
                          <button onClick={() => deleteOfficer(row.ID_PETUGAS)} className="p-1.5 hover:bg-rose-100 text-slate-600 hover:text-rose-600 rounded-lg border-2 border-transparent hover:border-slate-950 transition-all" title="Hapus Petugas">
                            <Trash2 className="w-4 h-4 stroke-[3]" />
                          </button>
                        </td>
                      </tr>
                    );
                  } else if (activeSheet === "MASTER_MANAGER") {
                    return (
                      <tr key={row.ID_MANAGER} className="hover:bg-slate-50 transition-colors bg-white">
                        <td className="p-3.5 font-mono font-black text-slate-900 border-r border-slate-200">{row.ID_MANAGER}</td>
                        <td className="p-3.5 font-black text-slate-900 border-r border-slate-200">{row.NAMA_MANAGER}</td>
                        <td className="p-3.5 font-mono font-semibold border-r border-slate-200">{row.EMAIL}</td>
                        <td className="p-3.5 font-bold border-r border-slate-200">{row.JABATAN}</td>
                        <td className="p-3.5 text-right">
                          <button onClick={() => deleteManager(row.ID_MANAGER)} className="p-1.5 hover:bg-rose-100 text-slate-600 hover:text-rose-600 rounded-lg border-2 border-transparent hover:border-slate-950 transition-all" title="Hapus Manager">
                            <Trash2 className="w-4 h-4 stroke-[3]" />
                          </button>
                        </td>
                      </tr>
                    );
                  } else {
                    return (
                      <tr key={index} className="hover:bg-slate-50 transition-colors bg-white">
                        <td className="p-3.5 font-mono text-[10px] whitespace-nowrap border-r border-slate-200 font-bold">{row.TANGGAL}</td>
                        <td className="p-3.5 font-black text-slate-900 whitespace-nowrap border-r border-slate-200">{row.USER}</td>
                        <td className="p-3.5 text-slate-900 font-bold whitespace-nowrap border-r border-slate-200">{row.AKTIVITAS}</td>
                        <td className="p-3.5 font-mono font-black whitespace-nowrap text-slate-900 border-r border-slate-200">{row.ID_PENGADUAN}</td>
                        <td className="p-3.5 text-slate-700 font-semibold">{row.KETERANGAN}</td>
                      </tr>
                    );
                  }
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Officer Modal */}
      {showAddOfficerModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-6 border-4 border-slate-950 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] max-w-md w-full relative">
            <button onClick={() => setShowAddOfficerModal(false)} className="p-1.5 bg-slate-50 hover:bg-slate-100 border-2 border-slate-950 rounded-xl text-slate-950 absolute right-4 top-4 transition-colors">
              <X className="w-5 h-5 stroke-[3]" />
            </button>
            <h4 className="font-display text-sm font-black text-slate-900 uppercase tracking-wider mb-4">Tambah Master Petugas</h4>
            
            {modalError && (
              <div className="mb-4 bg-rose-100 border-2 border-slate-950 text-rose-950 p-3 rounded-xl text-xs flex items-center gap-2 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 stroke-[3]" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleAddOfficer} className="space-y-4 text-xs">
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">ID_PETUGAS (Unik, misal PTG-006)</label>
                <input 
                  type="text"
                  placeholder="PTG-XXX"
                  value={newOfficer.ID_PETUGAS}
                  onChange={(e) => setNewOfficer(prev => ({ ...prev, ID_PETUGAS: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Nama Petugas Lapangan</label>
                <input 
                  type="text"
                  placeholder="Nama Lengkap & Gelar"
                  value={newOfficer.NAMA_PETUGAS}
                  onChange={(e) => setNewOfficer(prev => ({ ...prev, NAMA_PETUGAS: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Jabatan Fungsional</label>
                <input 
                  type="text"
                  placeholder="Jabatan"
                  value={newOfficer.JABATAN}
                  onChange={(e) => setNewOfficer(prev => ({ ...prev, JABATAN: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Unit Kerja / Seksi</label>
                <select 
                  value={newOfficer.UNIT_KERJA}
                  onChange={(e) => setNewOfficer(prev => ({ ...prev, UNIT_KERJA: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400 cursor-pointer"
                >
                  <option value="Seksi Survei dan Pemetaan">Seksi Survei dan Pemetaan</option>
                  <option value="Seksi Penetapan Hak dan Pendaftaran">Seksi Penetapan Hak dan Pendaftaran</option>
                  <option value="Seksi Hubungan Hukum Pertanahan">Seksi Hubungan Hukum Pertanahan</option>
                </select>
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Email Dinas</label>
                <input 
                  type="email"
                  placeholder="contoh@bpn.go.id"
                  value={newOfficer.EMAIL}
                  onChange={(e) => setNewOfficer(prev => ({ ...prev, EMAIL: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div className="pt-4 border-t-2 border-slate-950 flex justify-end gap-3">
                <button type="button" onClick={() => setShowAddOfficerModal(false)} className="border-2 border-slate-950 hover:bg-slate-50 text-slate-900 font-black uppercase tracking-widest rounded-xl px-4 py-2 text-[10px]">Batal</button>
                <button type="submit" className="bg-yellow-400 hover:bg-yellow-500 text-slate-950 border-2 border-slate-950 font-black uppercase tracking-widest rounded-xl px-4 py-2.5 text-[10px] shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none transition-all">Simpan Petugas</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Manager Modal */}
      {showAddManagerModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-6 border-4 border-slate-950 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] max-w-md w-full relative">
            <button onClick={() => setShowAddManagerModal(false)} className="p-1.5 bg-slate-50 hover:bg-slate-100 border-2 border-slate-950 rounded-xl text-slate-950 absolute right-4 top-4 transition-colors">
              <X className="w-5 h-5 stroke-[3]" />
            </button>
            <h4 className="font-display text-sm font-black text-slate-900 uppercase tracking-wider mb-4">Tambah Master Manager</h4>
            
            {modalError && (
              <div className="mb-4 bg-rose-100 border-2 border-slate-950 text-rose-950 p-3 rounded-xl text-xs flex items-center gap-2 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 stroke-[3]" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleAddManager} className="space-y-4 text-xs">
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">ID_MANAGER (Unik, misal MGR-004)</label>
                <input 
                  type="text"
                  placeholder="MGR-XXX"
                  value={newManager.ID_MANAGER}
                  onChange={(e) => setNewManager(prev => ({ ...prev, ID_MANAGER: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Nama Lengkap Manager</label>
                <input 
                  type="text"
                  placeholder="Nama Lengkap & Gelar"
                  value={newManager.NAMA_MANAGER}
                  onChange={(e) => setNewManager(prev => ({ ...prev, NAMA_MANAGER: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Email Dinas</label>
                <input 
                  type="email"
                  placeholder="contoh@bpn.go.id"
                  value={newManager.EMAIL}
                  onChange={(e) => setNewManager(prev => ({ ...prev, EMAIL: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1">Jabatan Dinas</label>
                <input 
                  type="text"
                  placeholder="Kepala Seksi / Koordinator..."
                  value={newManager.JABATAN}
                  onChange={(e) => setNewManager(prev => ({ ...prev, JABATAN: e.target.value }))}
                  className="w-full bg-white border-2 border-slate-950 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
              <div className="pt-4 border-t-2 border-slate-950 flex justify-end gap-3">
                <button type="button" onClick={() => setShowAddManagerModal(false)} className="border-2 border-slate-950 hover:bg-slate-50 text-slate-900 font-black uppercase tracking-widest rounded-xl px-4 py-2 text-[10px]">Batal</button>
                <button type="submit" className="bg-yellow-400 hover:bg-yellow-500 text-slate-950 border-2 border-slate-950 font-black uppercase tracking-widest rounded-xl px-4 py-2.5 text-[10px] shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none transition-all">Simpan Manager</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
