import type { AppDatabase } from "../../db/connection.js";

export interface StudentRow {
  id: number;
  refNo: string;
  level: "bachelor_diploma" | "master_phd";
  intake: string | null;
  assignedMember: number | null;
  status: string;
  data: Record<string, unknown>;
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RawStudentRow {
  id: number;
  ref_no: string;
  level: "bachelor_diploma" | "master_phd";
  intake: string | null;
  assigned_member: number | null;
  status: string;
  data: string;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: RawStudentRow): StudentRow {
  return {
    id: row.id,
    refNo: row.ref_no,
    level: row.level,
    intake: row.intake,
    assignedMember: row.assigned_member,
    status: row.status,
    data: JSON.parse(row.data) as Record<string, unknown>,
    version: row.version,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listStudents(db: AppDatabase, includeDeleted = false): StudentRow[] {
  const sql = includeDeleted
    ? "SELECT * FROM students ORDER BY created_at DESC"
    : "SELECT * FROM students WHERE deleted_at IS NULL ORDER BY created_at DESC";
  return (db.prepare(sql).all() as RawStudentRow[]).map(mapRow);
}

export function getStudent(db: AppDatabase, id: number): StudentRow | null {
  const row = db.prepare("SELECT * FROM students WHERE id = ?").get(id) as RawStudentRow | undefined;
  return row ? mapRow(row) : null;
}

export function nextRefNo(db: AppDatabase, year: number): string {
  const maxRow = db.prepare(`
    SELECT ref_no FROM students
    WHERE ref_no LIKE ?
    ORDER BY ref_no DESC LIMIT 1
  `).get(`STU-${year}-%`) as { ref_no: string } | undefined;
  const next = maxRow ? Number(maxRow.ref_no.slice(-3)) + 1 : 1;
  return `STU-${year}-${String(next).padStart(3, "0")}`;
}

export function createStudent(
  db: AppDatabase,
  input: {
    level: "bachelor_diploma" | "master_phd";
    intake: string | null;
    assignedMember: number | null;
    status: string;
    data: Record<string, unknown>;
  },
): StudentRow {
  const refNo = nextRefNo(db, new Date().getFullYear());
  const result = db.prepare(`
    INSERT INTO students (ref_no, level, intake, assigned_member, status, data, version)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(refNo, input.level, input.intake, input.assignedMember, input.status, JSON.stringify(input.data));
  return getStudent(db, Number(result.lastInsertRowid)) as StudentRow;
}

export function updateStudent(
  db: AppDatabase,
  id: number,
  expectedVersion: number,
  input: {
    level?: "bachelor_diploma" | "master_phd";
    intake?: string | null;
    assignedMember?: number | null;
    status?: string;
    data: Record<string, unknown>;
  },
): { conflict: true; current: StudentRow } | { conflict: false; current: StudentRow } {
  const current = getStudent(db, id);
  if (!current) {
    throw new Error("Student not found");
  }
  if (current.version !== expectedVersion) {
    return { conflict: true, current };
  }
  db.prepare(`
    UPDATE students
    SET level = COALESCE(?, level),
        intake = COALESCE(?, intake),
        assigned_member = COALESCE(?, assigned_member),
        status = COALESCE(?, status),
        data = ?,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    input.level ?? null,
    input.intake ?? null,
    input.assignedMember ?? null,
    input.status ?? null,
    JSON.stringify(input.data),
    id,
  );
  return { conflict: false, current: getStudent(db, id) as StudentRow };
}

export function softDeleteStudent(db: AppDatabase, id: number): boolean {
  const result = db.prepare(`
    UPDATE students
    SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND deleted_at IS NULL
  `).run(id);
  return result.changes === 1;
}
