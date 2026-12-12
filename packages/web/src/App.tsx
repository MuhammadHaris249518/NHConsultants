import { useEffect, useState, type FormEvent, type ReactElement } from "react";
import { DynamicForm } from "./components/DynamicForm.js";
import type { StudentLevel } from "@nhec/shared";
import { ImagePicker } from "./components/ImagePicker.js";

interface User {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "member";
}

interface UserRow extends User {
  active: number | boolean;
  createdAt?: string;
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  const data = await response.json() as T;
  return { ok: response.ok, status: response.status, data };
}

export function App(): ReactElement {
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState<"dashboard" | "users" | "students" | "applications" | "import" | "messages" | "search" | "templates" | "export">("dashboard");

  useEffect(() => {
    void (async () => {
      const setup = await apiRequest<{ setupRequired: boolean }>("/api/setup/status");
      setSetupRequired(setup.data.setupRequired);
      if (!setup.data.setupRequired) {
        const me = await apiRequest<{ user?: User; error?: string }>("/api/auth/me");
        if (me.ok && me.data.user) {
          setUser(me.data.user);
        }
      }
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return <main className="page"><section className="card">Loading...</section></main>;
  }
  if (setupRequired) {
    return <SetupPage onComplete={setUser} />;
  }
  if (!user) {
    return <LoginPage onLogin={setUser} />;
  }
  return (
    <main className="app-shell">
      <nav className="topbar">
        <strong>NHEC Student Profiles</strong>
        <div>
          <button className="link-button" onClick={() => setPage("students")}>Students</button>
          <button className="link-button" onClick={() => setPage("applications")}>Applications</button>
          <button className="link-button" onClick={() => setPage("import")}>Import</button>
          <button className="link-button" onClick={() => setPage("dashboard")}>Dashboard</button>
          <button className="link-button" onClick={() => setPage("search")}>Search</button>
          <button className="link-button" onClick={() => setPage("messages")}>Messages</button>
          {user.role === "admin" && (
            <button className="link-button" onClick={() => setPage("templates")}>Templates</button>
          )}
          <button className="link-button" onClick={() => setPage("export")}>Export / Backup</button>
          {user.role === "admin" && (
            <button className="link-button" onClick={() => setPage(page === "users" ? "dashboard" : "users")}>
              {page === "users" ? "Dashboard" : "Users"}
            </button>
          )}
          <button className="link-button" onClick={async () => {
            await apiRequest("/api/auth/logout", { method: "POST" });
            setUser(null);
            setPage("dashboard");
          }}>Logout</button>
        </div>
      </nav>
      {page === "users" && user.role === "admin"
        ? <UsersPage />
        : page === "students"
          ? <StudentsPage />
          : page === "applications"
            ? <ApplicationsPage />
            : page === "import"
              ? <ImportPage />
            : page === "messages"
              ? <MessagesPage />
              : page === "search"
                ? <SearchPage />
                : page === "templates" && user.role === "admin"
                  ? <TemplatesPage />
                  : page === "export"
                    ? <ExportBackupPage />
                  : <DashboardPage user={user} />}
    </main>
  );
}

function SetupPage({ onComplete }: { onComplete: (user: User) => void }): ReactElement {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await apiRequest<{ user?: User; error?: string }>("/api/setup", {
      method: "POST",
      body: JSON.stringify({
        username: String(form.get("username") ?? ""),
        displayName: String(form.get("displayName") ?? ""),
        password: String(form.get("password") ?? ""),
      }),
    });
    if (!result.ok || !result.data.user) {
      setError(result.data.error ?? "Setup failed");
    } else {
      onComplete(result.data.user);
    }
    setBusy(false);
  }

  return (
    <main className="page">
      <form className="card form-card" onSubmit={(event) => void submit(event)}>
        <h1>First-run setup</h1>
        <p>Create the only initial administrator account.</p>
        <label>Username<input name="username" required minLength={3} autoComplete="username" /></label>
        <label>Display name<input name="displayName" required /></label>
        <label>Password<input name="password" type="password" required minLength={12} autoComplete="new-password" /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "Creating..." : "Create administrator"}</button>
      </form>
    </main>
  );
}

function LoginPage({ onLogin }: { onLogin: (user: User) => void }): ReactElement {
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await apiRequest<{ user?: User; error?: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: String(form.get("username") ?? ""),
        password: String(form.get("password") ?? ""),
      }),
    });
    if (!result.ok || !result.data.user) {
      setError(result.data.error ?? "Login failed");
    } else {
      onLogin(result.data.user);
    }
  }

  return (
    <main className="page">
      <form className="card form-card" onSubmit={(event) => void submit(event)}>
        <h1>NHEC Student Profiles</h1>
        <label>Username<input name="username" required autoComplete="username" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit">Login</button>
      </form>
    </main>
  );
}

interface Student {
  id: number;
  refNo: string;
  level: StudentLevel;
  intake: string | null;
  assignedMember: number | null;
  status: string;
  data: Record<string, unknown>;
  version: number;
  deletedAt: string | null;
}

interface DocumentItem {
  id: number;
  type: string;
  originalName: string;
  size: number;
  mimeType: string | null;
  internalOnly: boolean;
  version: number;
}

interface ChecklistItem {
  key: string;
  label: { en: string; ur: string };
  required: boolean;
  internalOnly: boolean;
  received: boolean;
  documents: DocumentItem[];
}

function StudentsPage(): ReactElement {
  const [students, setStudents] = useState<Student[]>([]);
  const [selected, setSelected] = useState<Student | null>(null);
  const [level, setLevel] = useState<StudentLevel>("bachelor_diploma");
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<Student | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);

  async function load(): Promise<void> {
    const result = await apiRequest<{ students?: Student[]; error?: string }>("/api/students");
    if (result.ok && result.data.students) {
      setStudents(result.data.students);
    } else {
      setError(result.data.error ?? "Could not load students");
    }
  }

  useEffect(() => {
    void load();
    const events = new EventSource("/api/events", { withCredentials: true });
    events.addEventListener("document", () => {
      void load();
    });
    events.addEventListener("change", () => {
      void load();
    });
    return () => events.close();
  }, []);

  useEffect(() => {
    if (selected) {
      void loadDocuments(selected.id);
    }
  }, [selected?.id]);

  async function createStudent(data: Record<string, unknown>): Promise<void> {
    setError("");
    const result = await apiRequest<{ student?: Student; error?: string }>("/api/students", {
      method: "POST",
      body: JSON.stringify({
        level,
        intake: typeof data.intake === "string" ? data.intake : null,
        status: "New",
        data,
      }),
    });
    if (!result.ok || !result.data.student) {
      setError(result.data.error ?? "Could not create student");
      return;
    }
    setSelected(result.data.student);
    setFormData(result.data.student.data);
    await loadDocuments(result.data.student.id);
  }

  async function saveStudent(data: Record<string, unknown>): Promise<void> {
    if (!selected) {
      await createStudent(data);
      return;
    }
    setError("");
    const result = await apiRequest<{ student?: Student; current?: Student; error?: string }>(
      `/api/students/${selected.id}`,
      {
        method: "PUT",
        body: JSON.stringify({
          version: selected.version,
          level: selected.level,
          intake: selected.intake,
          status: selected.status,
          data,
        }),
      },
    );
    if (result.status === 409 && result.data.current) {
      setConflict(result.data.current);
      return;
    }
    if (!result.ok || !result.data.student) {
      setError(result.data.error ?? "Could not save student");
      return;
    }
    setSelected(result.data.student);
    setFormData(result.data.student.data);
    await load();
  }

  function openStudent(student: Student): void {
    setSelected(student);
    setLevel(student.level);
    setFormData(student.data);
    setConflict(null);
    void loadDocuments(student.id);
  }

  async function loadDocuments(studentId: number): Promise<void> {
    const result = await apiRequest<{ documents?: DocumentItem[]; checklist?: ChecklistItem[]; error?: string }>(
      `/api/students/${studentId}/documents`,
    );
    if (result.ok) {
      setDocuments(result.data.documents ?? []);
      setChecklist(result.data.checklist ?? []);
    }
  }

  async function uploadDocument(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selected) {
      return;
    }
    const form = event.currentTarget;
    const formData = new FormData(form);
    const response = await fetch(`/api/students/${selected.id}/documents`, {
      method: "POST",
      body: formData,
      credentials: "same-origin",
    });
    const data = await response.json() as { error?: string };
    if (!response.ok) {
      setError(data.error ?? "Upload failed");
    } else {
      form.reset();
      await loadDocuments(selected.id);
    }
  }

  function masked(value: unknown): string {
    if (typeof value !== "string" || revealed) {
      return typeof value === "string" ? value : "";
    }
    return value.length <= 4 ? "****" : `${"*".repeat(Math.max(4, value.length - 4))}${value.slice(-4)}`;
  }

  return (
    <section className="content students-page">
      <h1>Student profiles</h1>
      {error && <p className="error">{error}</p>}
      {conflict && (
        <div className="conflict">
          <strong>Conflict:</strong> another browser changed this student (version {conflict.version}).
          <button type="button" onClick={() => openStudent(conflict)}>Reload current version</button>
        </div>
      )}
      <div className="student-layout">
        <aside>
          <button type="button" onClick={() => {
            setSelected(null);
            setLevel("bachelor_diploma");
            setFormData({});
            setConflict(null);
          }}>Add student</button>
          <ul className="student-list">
            {students.map((student) => (
              <li key={student.id}>
                <button type="button" onClick={() => openStudent(student)}>
                  <strong>{student.refNo}</strong>
                  <span>{typeof student.data.full_name === "string" ? student.data.full_name : "Unnamed student"}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <div>
          <label>
            Profile level
            <select
              value={level}
              disabled={selected !== null}
              onChange={(event) => setLevel(event.target.value as StudentLevel)}
            >
              <option value="bachelor_diploma">Bachelor / Diploma</option>
              <option value="master_phd">Master / PhD</option>
            </select>
          </label>
          {selected && (
            <p className="masked-values">
              CNIC: {masked(formData.cnic)}
              {"  "}Passport: {masked(formData.passport)}
              <button type="button" onClick={() => setRevealed(!revealed)}>
                {revealed ? "Mask" : "Reveal"}
              </button>
            </p>
          )}
          <DynamicForm
            level={level}
            value={formData}
            onChange={(next: Record<string, unknown>) => {
              setFormData(next);
              if (typeof window !== "undefined" && selected) {
                window.localStorage.setItem(`nhec-draft-${selected.id}`, JSON.stringify(next));
              }
            }}
            onSubmit={(next: Record<string, unknown>) => void saveStudent(next)}
            submitLabel={selected ? "Save profile" : "Create profile"}
          />
          {selected && (
            <section className="documents-panel">
              <h2>Documents</h2>
              <button type="button" onClick={() => void loadDocuments(selected.id)}>Refresh documents</button>
              <form className="document-upload" onSubmit={(event) => void uploadDocument(event)}>
                <input type="file" name="file" required />
                <select name="type" defaultValue="untagged">
                  <option value="untagged">Untagged</option>
                  {checklist.map((item) => (
                    <option key={item.key} value={item.key}>{item.label.en}</option>
                  ))}
                </select>
                <button type="submit">Upload document</button>
              </form>
              <ul className="document-checklist">
                {checklist.map((item) => (
                  <li key={item.key}>
                    <strong>{item.received ? "✓" : "○"} {item.label.en}</strong>
                    {item.required ? " (Required)" : ""}
                    {item.internalOnly ? " (Internal)" : ""}
                  </li>
                ))}
              </ul>
              <div className="document-grid">
                {documents.map((document) => (
                  <article key={document.id}>
                    <strong>{document.originalName}</strong>
                    <span>{document.type} · v{document.version} · {(document.size / 1024 / 1024).toFixed(1)} MB</span>
                    <a href={`/api/documents/${document.id}/content`} target="_blank" rel="noreferrer">View</a>
                  </article>
                ))}
              </div>
            </section>
          )}
          {selected && (
            <button
              type="button"
              className="danger"
              onClick={async () => {
                if (!window.confirm("Soft-delete this student?")) {
                  return;
                }
                const result = await apiRequest(`/api/students/${selected.id}`, { method: "DELETE" });
                if (result.ok) {
                  setSelected(null);
                  setFormData({});
                  await load();
                }
              }}
            >
              Soft delete
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

interface ApplicationRow {
  id: number;
  student_id: number;
  refNo: string;
  university: string;
  program: string;
  field_of_study: string | null;
  status: string;
  fee: string | null;
  remarks: string | null;
  deadline: string | null;
}

interface StatusRow {
  status: string;
  sortOrder: number;
  active: number;
}

function ApplicationsPage(): ReactElement {
  const [students, setStudents] = useState<Student[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [statuses, setStatuses] = useState<StatusRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [timeline, setTimeline] = useState<Array<Record<string, unknown>>>([]);
  const [filters, setFilters] = useState({ status: "", university: "", deadline: "" });
  const [images, setImages] = useState<File[]>([]);
  const [error, setError] = useState("");

  async function loadApplications(): Promise<void> {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.university) params.set("university", filters.university);
    if (filters.deadline) params.set("deadline", filters.deadline);
    const result = await apiRequest<{ applications?: ApplicationRow[]; error?: string }>(
      `/api/applications${params.size > 0 ? `?${params.toString()}` : ""}`,
    );
    if (result.ok) setApplications(result.data.applications ?? []);
  }

  async function loadDetail(id: number): Promise<void> {
    setSelectedId(id);
    const result = await apiRequest<{ timeline?: Array<Record<string, unknown>>; error?: string }>(
      `/api/applications/${id}`,
    );
    if (result.ok) setTimeline(result.data.timeline ?? []);
  }

  useEffect(() => {
    void (async () => {
      const [studentResult, statusResult] = await Promise.all([
        apiRequest<{ students?: Student[] }>("/api/students"),
        apiRequest<{ statuses?: StatusRow[] }>("/api/applications/statuses"),
      ]);
      if (studentResult.ok) setStudents(studentResult.data.students ?? []);
      if (statusResult.ok) setStatuses(statusResult.data.statuses ?? []);
      await loadApplications();
    })();
  }, []);

  async function createApplication(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await apiRequest<{ error?: string }>("/api/applications", {
      method: "POST",
      body: JSON.stringify({
        studentId: Number(form.get("studentId")),
        university: String(form.get("university") ?? ""),
        program: String(form.get("program") ?? ""),
        fieldOfStudy: String(form.get("fieldOfStudy") ?? "") || undefined,
        status: String(form.get("status") ?? "Not Yet Applied"),
        fee: String(form.get("fee") ?? "") || undefined,
        remarks: String(form.get("remarks") ?? "") || undefined,
        deadline: String(form.get("deadline") ?? "") || undefined,
      }),
    });
    if (!result.ok) {
      setError(result.data.error ?? "Could not create application");
      return;
    }
    event.currentTarget.reset();
    await loadApplications();
  }

  async function addStatus(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedId === null) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const status = String(form.get("status") ?? "");
    const reason = String(form.get("reason") ?? "");
    const remarks = String(form.get("remarks") ?? "");
    if (images.length === 0) {
      const result = await apiRequest<{ error?: string }>(`/api/applications/${selectedId}/status-updates`, {
        method: "POST",
        body: JSON.stringify({ status, reason: reason || undefined, remarks: remarks || undefined }),
      });
      if (!result.ok) setError(result.data.error ?? "Could not add status update");
      else {
        event.currentTarget.reset();
        await loadDetail(selectedId);
        await loadApplications();
      }
      return;
    }
    const multipart = new FormData();
    multipart.set("status", status);
    if (reason) multipart.set("reason", reason);
    if (remarks) multipart.set("remarks", remarks);
    for (const file of images) multipart.append("images", file, file.name);
    const response = await fetch(`/api/applications/${selectedId}/status-updates`, {
      method: "POST",
      body: multipart,
      credentials: "same-origin",
    });
    const data = await response.json() as { error?: string };
    if (!response.ok) setError(data.error ?? "Could not add status update");
    else {
      setImages([]);
      event.currentTarget.reset();
      await loadDetail(selectedId);
      await loadApplications();
    }
  }

  return (
    <section className="content applications-page">
      <h1>University applications</h1>
      {error && <p className="error">{error}</p>}
      <form className="application-form" onSubmit={(event) => void createApplication(event)}>
        <select name="studentId" required>
          <option value="">Select student</option>
          {students.map((student) => (
            <option key={student.id} value={student.id}>{student.refNo} - {String(student.data.full_name ?? "Unnamed")}</option>
          ))}
        </select>
        <input name="university" placeholder="University" required />
        <input name="program" placeholder="Program" required />
        <input name="fieldOfStudy" placeholder="Field" />
        <select name="status" defaultValue="Not Yet Applied">
          {statuses.map((status) => <option key={status.status} value={status.status}>{status.status}</option>)}
        </select>
        <input name="fee" placeholder="Application fee" />
        <input name="deadline" type="date" />
        <input name="remarks" placeholder="Remarks" />
        <button type="submit">Add application</button>
      </form>

      <div className="application-filters">
        <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
          <option value="">All statuses</option>
          {statuses.map((status) => <option key={status.status} value={status.status}>{status.status}</option>)}
        </select>
        <input value={filters.university} placeholder="University" onChange={(event) => setFilters({ ...filters, university: event.target.value })} />
        <input type="date" value={filters.deadline} onChange={(event) => setFilters({ ...filters, deadline: event.target.value })} />
        <button type="button" onClick={() => void loadApplications()}>Filter</button>
      </div>

      <div className="application-layout">
        <table>
          <thead><tr><th>Student</th><th>University</th><th>Program</th><th>Status</th><th>Deadline</th></tr></thead>
          <tbody>
            {applications.map((application) => (
              <tr key={application.id} onClick={() => void loadDetail(application.id)}>
                <td>{application.refNo}</td>
                <td>{application.university}</td>
                <td>{application.program}</td>
                <td>{application.status}</td>
                <td>{application.deadline ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {selectedId !== null && (
          <aside>
            <h2>Status update</h2>
            <form className="status-form" onSubmit={(event) => void addStatus(event)}>
              <select name="status" required>
                {statuses.map((status) => <option key={status.status} value={status.status}>{status.status}</option>)}
              </select>
              <input name="reason" placeholder="Rejected reason (required if rejected)" />
              <textarea name="remarks" placeholder="Remarks" />
              <ImagePicker files={images} onChange={setImages} />
              <button type="submit">Add update</button>
            </form>
            <h3>Timeline</h3>
            {timeline.map((item) => (
              <article className="timeline-item" key={String(item.id)}>
                <strong>{String(item.status)}</strong>
                <span>{String(item.createdAt)}</span>
                {item.reason ? <p>Reason: {String(item.reason)}</p> : null}
                {item.remarks ? <p>{String(item.remarks)}</p> : null}
                {Array.isArray(item.images) && item.images.length > 0 && (
                  <div className="status-images">
                    {item.images.map((image) => (
                      <a
                        key={String(image.id)}
                        href={`/api/status-update-images/${String(image.id)}/content`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {String(image.originalName)}
                      </a>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </aside>
        )}
      </div>
    </section>
  );
}

interface ImportRow {
  rowNumber: number;
  previewStatus: "valid" | "error" | "duplicate";
  data: Record<string, unknown>;
  errors: string[];
  duplicate_student_id: number | null;
  action: "new" | "update";
}

interface ImportPreview {
  batchId: number;
  fatalError: string | null;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  rows: ImportRow[];
}

function ImportPage(): ReactElement {
  const [level, setLevel] = useState<"bachelor_diploma" | "master_phd">("bachelor_diploma");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function previewImport(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File)) {
      setError("Select an Excel workbook");
      setBusy(false);
      return;
    }
    const upload = new FormData();
    upload.set("level", level);
    upload.set("file", file, file.name);
    const response = await fetch("/api/import/preview", {
      method: "POST",
      body: upload,
      credentials: "same-origin",
    });
    const data = await response.json() as ImportPreview & { error?: string };
    if (!response.ok) {
      setError(data.error ?? data.fatalError ?? "Import preview failed");
      setPreview(null);
    } else {
      setPreview({
        batchId: data.batchId,
        fatalError: data.fatalError,
        totalRows: data.totalRows,
        validRows: data.validRows,
        duplicateRows: data.duplicateRows,
        errorRows: data.errorRows,
        rows: data.rows,
      });
    }
    setBusy(false);
  }

  async function commitImport(): Promise<void> {
    if (!preview) return;
    setBusy(true);
    setError("");
    const result = await apiRequest<{ ok?: boolean; error?: string }>(
      `/api/import/batches/${preview.batchId}/commit`,
      { method: "POST", body: "{}" },
    );
    if (!result.ok) {
      setError(result.data.error ?? "Commit failed");
    } else {
      setPreview(null);
    }
    setBusy(false);
  }

  return (
    <section className="content import-page">
      <h1>Excel import</h1>
      {error && <p className="error">{error}</p>}
      <form className="import-form" onSubmit={(event) => void previewImport(event)}>
        <select value={level} onChange={(event) => setLevel(event.target.value as "bachelor_diploma" | "master_phd")}>
          <option value="bachelor_diploma">Bachelor / Diploma</option>
          <option value="master_phd">Master / PhD</option>
        </select>
        <input type="file" name="file" accept=".xlsx,.xls" required />
        <button type="submit" disabled={busy}>{busy ? "Checking..." : "Preview import"}</button>
        <a href={`/api/import/template?level=${level}`} target="_blank" rel="noreferrer">Download template</a>
      </form>
      {preview && (
        <>
          <p>
            Rows: {preview.totalRows} · Valid: {preview.validRows} ·
            Duplicates: {preview.duplicateRows} · Errors: {preview.errorRows}
          </p>
          {preview.errorRows > 0 && (
            <a href={`/api/import/batches/${preview.batchId}/errors`} target="_blank" rel="noreferrer">
              Download error report
            </a>
          )}
          <table>
            <thead><tr><th>Row</th><th>Action</th><th>Status</th><th>Errors</th></tr></thead>
            <tbody>
              {preview.rows.map((row) => (
                <tr key={row.rowNumber}>
                  <td>{row.rowNumber}</td>
                  <td>{row.action}</td>
                  <td>{row.previewStatus}</td>
                  <td>{row.errors.join("; ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" disabled={busy || preview.errorRows > 0 || preview.fatalError !== null} onClick={() => void commitImport()}>
            Confirm import
          </button>
        </>
      )}
    </section>
  );
}

function ExportBackupPage(): ReactElement {
  const [includeInternal, setIncludeInternal] = useState(false);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [message, setMessage] = useState("");

  async function loadStatus(): Promise<void> {
    const result = await apiRequest<Record<string, unknown>>("/api/backup/status");
    if (result.ok) setStatus(result.data);
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  async function backupNow(): Promise<void> {
    setMessage("");
    const result = await apiRequest<{ error?: string }>("/api/backup/now", {
      method: "POST",
      body: "{}",
    });
    if (!result.ok) setMessage(result.data.error ?? "Backup failed");
    else setMessage("Backup completed");
    await loadStatus();
  }

  async function exportZip(): Promise<void> {
    setMessage("");
    const response = await fetch("/api/export/zip", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "all", includeInternal }),
    });
    if (!response.ok) {
      setMessage("Export failed");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "NHEC-export.zip";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="content">
      <h1>Export and backup</h1>
      {message && <p>{message}</p>}
      <label>
        <input type="checkbox" checked={includeInternal} onChange={(event) => setIncludeInternal(event.target.checked)} />
        Include internal documents and Bank Statement
      </label>
      <div className="export-actions">
        <button type="button" onClick={() => void exportZip()}>Export all as ZIP</button>
        <a href="/api/export/applications.xlsx" target="_blank" rel="noreferrer">Download applications Excel</a>
        <button type="button" onClick={() => void backupNow()}>Backup now</button>
      </div>
      {status && (
        <>
          <h2>Backup status</h2>
          <p>Backup folder: {String(status.backupDir ?? "")}</p>
          <p>Latest: {String((status.latest as { status?: string } | null)?.status ?? "No backup")}</p>
          <h3>Available backups</h3>
          <ul>
            {Array.isArray(status.availableBackups) && status.availableBackups.map((entry) => (
              <li key={String((entry as { name: string }).name)}>{String((entry as { name: string }).name)}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function SearchPage(): ReactElement {
  const [q, setQ] = useState("");
  const [level, setLevel] = useState("");
  const [status, setStatus] = useState("");
  const [incomplete, setIncomplete] = useState("");
  const [students, setStudents] = useState<Array<{ id: number; refNo: string; level: string; status: string; data: Record<string, unknown> }>>([]);

  async function search(): Promise<void> {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (level) params.set("level", level);
    if (status) params.set("status", status);
    if (incomplete) params.set("incomplete", incomplete);
    const result = await apiRequest<{ students?: typeof students }>(`/api/search?${params.toString()}`);
    if (result.ok) setStudents(result.data.students ?? []);
  }

  useEffect(() => {
    void search();
  }, []);

  return (
    <section className="content">
      <h1>Search students</h1>
      <div className="search-filters">
        <input value={q} placeholder="Name, phone, CNIC, passport, university" onChange={(event) => setQ(event.target.value)} />
        <select value={level} onChange={(event) => setLevel(event.target.value)}>
          <option value="">All levels</option>
          <option value="bachelor_diploma">Bachelor / Diploma</option>
          <option value="master_phd">Master / PhD</option>
        </select>
        <input value={status} placeholder="Status" onChange={(event) => setStatus(event.target.value)} />
        <select value={incomplete} onChange={(event) => setIncomplete(event.target.value)}>
          <option value="">Any completeness</option>
          <option value="true">Incomplete</option>
        </select>
        <button type="button" onClick={() => void search()}>Search</button>
      </div>
      <table>
        <thead><tr><th>Ref</th><th>Name</th><th>Level</th><th>Status</th></tr></thead>
        <tbody>
          {students.map((student) => (
            <tr key={student.id}>
              <td>{student.refNo}</td>
              <td>{String(student.data.full_name ?? "")}</td>
              <td>{student.level}</td>
              <td>{student.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MessagesPage(): ReactElement {
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [preview, setPreview] = useState<{ text: string; score: number; whatChangedSinceLastMessage: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      const result = await apiRequest<{ students?: Student[] }>("/api/students");
      if (result.ok) setStudents(result.data.students ?? []);
    })();
  }, []);

  async function loadPreview(): Promise<void> {
    if (!studentId) return;
    setError("");
    const result = await apiRequest<{ text?: string; score?: number; whatChangedSinceLastMessage?: number; error?: string }>(
      `/api/students/${studentId}/message-preview?language=${language}`,
    );
    if (!result.ok) setError(result.data.error ?? "Could not prepare message");
    else setPreview({
      text: result.data.text ?? "",
      score: result.data.score ?? 0,
      whatChangedSinceLastMessage: result.data.whatChangedSinceLastMessage ?? 0,
    });
  }

  async function copyAndLog(): Promise<void> {
    if (!preview || !studentId) return;
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(preview.text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      const area = document.createElement("textarea");
      area.value = preview.text;
      document.body.appendChild(area);
      area.select();
      copied = document.execCommand("copy");
      area.remove();
    }
    await apiRequest(`/api/students/${studentId}/messages`, {
      method: "POST",
      body: JSON.stringify({ kind: "missing_info", language, text: preview.text }),
    });
  }

  return (
    <section className="content">
      <h1>Missing-information message</h1>
      {error && <p className="error">{error}</p>}
      <div className="search-filters">
        <select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
          <option value="">Select student</option>
          {students.map((student) => (
            <option key={student.id} value={student.id}>{student.refNo} - {String(student.data.full_name ?? "")}</option>
          ))}
        </select>
        <select value={language} onChange={(event) => setLanguage(event.target.value as "en" | "ur")}>
          <option value="en">English</option>
          <option value="ur">Urdu</option>
        </select>
        <button type="button" onClick={() => void loadPreview()}>Prepare</button>
      </div>
      {preview && (
        <>
          <p>Completeness: {preview.score}% · changes since last message: {preview.whatChangedSinceLastMessage}</p>
          <textarea className="message-text" value={preview.text} readOnly />
          <button type="button" onClick={() => void copyAndLog()}>Copy and log</button>
        </>
      )}
    </section>
  );
}

function TemplatesPage(): ReactElement {
  const [templates, setTemplates] = useState<Array<{ id: number; kind: string; language: string; name: string; body: string; active: number }>>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [name, setName] = useState("");

  async function load(): Promise<void> {
    const result = await apiRequest<{ templates?: typeof templates }>("/api/templates");
    if (result.ok) setTemplates(result.data.templates ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function save(): Promise<void> {
    if (selectedId === null) return;
    await apiRequest(`/api/templates/${selectedId}`, {
      method: "PUT",
      body: JSON.stringify({ name, body, active: true }),
    });
    await load();
  }

  return (
    <section className="content">
      <h1>Message templates</h1>
      <table>
        <thead><tr><th>Kind</th><th>Language</th><th>Name</th><th></th></tr></thead>
        <tbody>
          {templates.map((template) => (
            <tr key={template.id}>
              <td>{template.kind}</td><td>{template.language}</td><td>{template.name}</td>
              <td><button type="button" onClick={() => {
                setSelectedId(template.id);
                setName(template.name);
                setBody(template.body);
              }}>Edit</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {selectedId !== null && (
        <div className="template-editor">
          <input value={name} onChange={(event) => setName(event.target.value)} />
          <textarea value={body} onChange={(event) => setBody(event.target.value)} />
          <button type="button" onClick={() => void save()}>Save template</button>
        </div>
      )}
    </section>
  );
}

function DashboardPage({ user }: { user: User }): ReactElement {
  const [dashboard, setDashboard] = useState<{
    studentsByLevel: Array<{ level: string; count: number }>;
    studentsByStatus: Array<{ status: string; count: number }>;
    incomplete: number;
    expiringDocuments: Array<{ id: number; type: string; studentId: number; validity: string }>;
    upcomingDeadlines: Array<{ refNo: string; university: string; deadline: string }>;
    totalStudents: number;
  } | null>(null);

  useEffect(() => {
    void (async () => {
      const result = await apiRequest<{ totalStudents?: number; studentsByLevel?: Array<{ level: string; count: number }>; studentsByStatus?: Array<{ status: string; count: number }>; incomplete?: number; expiringDocuments?: Array<{ id: number; type: string; studentId: number; validity: string }>; upcomingDeadlines?: Array<{ refNo: string; university: string; deadline: string }> }>("/api/dashboard");
      if (result.ok) setDashboard({
        studentsByLevel: result.data.studentsByLevel ?? [],
        studentsByStatus: result.data.studentsByStatus ?? [],
        incomplete: result.data.incomplete ?? 0,
        expiringDocuments: result.data.expiringDocuments ?? [],
        upcomingDeadlines: result.data.upcomingDeadlines ?? [],
        totalStudents: result.data.totalStudents ?? 0,
      });
    })();
  }, []);

  return (
    <section className="content">
      <h1>Dashboard</h1>
      <p>Signed in as <strong>{user.displayName}</strong> ({user.role}).</p>
      {dashboard && (
        <>
          <p><strong>Total students:</strong> {dashboard.totalStudents} · <strong>Incomplete:</strong> {dashboard.incomplete}</p>
          <h2>Students by level</h2>
          <ul>{dashboard.studentsByLevel.map((row) => <li key={row.level}>{row.level}: {row.count}</li>)}</ul>
          <h2>Expiring documents</h2>
          <ul>{dashboard.expiringDocuments.map((row) => <li key={row.id}>{row.type}: {row.validity}</li>)}</ul>
          <h2>Upcoming deadlines</h2>
          <ul>{dashboard.upcomingDeadlines.map((row) => <li key={`${row.refNo}-${row.deadline}`}>{row.refNo} - {row.university}: {row.deadline}</li>)}</ul>
        </>
      )}
    </section>
  );
}

function UsersPage(): ReactElement {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState("");

  async function load(): Promise<void> {
    const result = await apiRequest<{ users?: UserRow[]; error?: string }>("/api/users");
    if (result.ok && result.data.users) {
      setUsers(result.data.users);
    } else {
      setError(result.data.error ?? "Could not load users");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await apiRequest<{ error?: string }>("/api/users", {
      method: "POST",
      body: JSON.stringify({
        username: String(form.get("username") ?? ""),
        displayName: String(form.get("displayName") ?? ""),
        password: String(form.get("password") ?? ""),
        role: String(form.get("role") ?? "member"),
      }),
    });
    if (!result.ok) {
      setError(result.data.error ?? "Could not create user");
    } else {
      event.currentTarget.reset();
      await load();
    }
  }

  return (
    <section className="content">
      <h1>User management</h1>
      {error && <p className="error">{error}</p>}
      <form className="inline-form" onSubmit={(event) => void create(event)}>
        <input name="username" placeholder="Username" required minLength={3} />
        <input name="displayName" placeholder="Display name" required />
        <input name="password" type="password" placeholder="Password (12+ chars)" required minLength={12} />
        <select name="role" defaultValue="member"><option value="member">Member</option><option value="admin">Admin</option></select>
        <button type="submit">Create user</button>
      </form>
      <table>
        <thead><tr><th>Username</th><th>Display name</th><th>Role</th><th>Active</th></tr></thead>
        <tbody>
          {users.map((row) => (
            <tr key={row.id}>
              <td>{row.username}</td><td>{row.displayName}</td><td>{row.role}</td>
              <td>{row.active === 1 || row.active === true ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
