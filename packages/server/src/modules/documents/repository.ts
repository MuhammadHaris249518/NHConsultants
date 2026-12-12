import type { AppDatabase } from "../../db/connection.js";

export interface DocumentRow {
  id: number;
  studentId: number;
  type: string;
  originalName: string;
  storedName: string;
  relativePath: string;
  sha256: string;
  size: number;
  mimeType: string | null;
  internalOnly: boolean;
  status: string;
  version: number;
  issuedAt: string | null;
  expiresAt: string | null;
}

interface RawDocumentRow {
  id: number;
  student_id: number;
  type: string;
  original_name: string;
  stored_name: string;
  relative_path: string;
  sha256: string;
  size: number;
  mime_type: string | null;
  internal_only: number;
  status: string;
  version: number;
  issued_at: string | null;
  expires_at: string | null;
}

function mapRow(row: RawDocumentRow): DocumentRow {
  return {
    id: row.id,
    studentId: row.student_id,
    type: row.type,
    originalName: row.original_name,
    storedName: row.stored_name,
    relativePath: row.relative_path,
    sha256: row.sha256,
    size: row.size,
    mimeType: row.mime_type,
    internalOnly: row.internal_only === 1,
    status: row.status,
    version: row.version,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
  };
}

export function listDocuments(db: AppDatabase, studentId: number): DocumentRow[] {
  return (db.prepare(`
    SELECT * FROM documents
    WHERE student_id = ? AND deleted_at IS NULL
    ORDER BY created_at DESC
  `).all(studentId) as RawDocumentRow[]).map(mapRow);
}

export function getDocument(db: AppDatabase, id: number): DocumentRow | null {
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as RawDocumentRow | undefined;
  return row ? mapRow(row) : null;
}

export function replaceDocument(
  db: AppDatabase,
  documentId: number,
  input: {
    originalName: string;
    storedName: string;
    relativePath: string;
    sha256: string;
    size: number;
    mimeType: string;
  },
): DocumentRow {
  const current = getDocument(db, documentId);
  if (!current) {
    throw new Error("Document not found");
  }
  db.prepare(`
    INSERT INTO document_versions (
      document_id, version, original_name, stored_name, relative_path, sha256, size
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    documentId,
    current.version,
    current.originalName,
    current.storedName,
    current.relativePath,
    current.sha256,
    current.size,
  );
  db.prepare(`
    UPDATE documents
    SET original_name = ?, stored_name = ?, relative_path = ?, sha256 = ?, size = ?,
        mime_type = ?, version = version + 1, status = 'received', updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    input.originalName,
    input.storedName,
    input.relativePath,
    input.sha256,
    input.size,
    input.mimeType,
    documentId,
  );
  return getDocument(db, documentId) as DocumentRow;
}

export function createDocument(
  db: AppDatabase,
  input: {
    studentId: number;
    type: string;
    originalName: string;
    storedName: string;
    relativePath: string;
    sha256: string;
    size: number;
    mimeType: string;
    internalOnly: boolean;
  },
): DocumentRow {
  const result = db.prepare(`
    INSERT INTO documents (
      student_id, type, original_name, stored_name, relative_path, sha256, size,
      mime_type, internal_only, status, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', 1)
  `).run(
    input.studentId,
    input.type,
    input.originalName,
    input.storedName,
    input.relativePath,
    input.sha256,
    input.size,
    input.mimeType,
    input.internalOnly ? 1 : 0,
  );
  return getDocument(db, Number(result.lastInsertRowid)) as DocumentRow;
}
