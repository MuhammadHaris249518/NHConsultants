CREATE TABLE import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT NOT NULL CHECK (level IN ('bachelor_diploma', 'master_phd')),
  original_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'staged',
  fatal_error TEXT,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  committed_at TEXT,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE import_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  row_number INTEGER NOT NULL,
  data TEXT NOT NULL,
  errors TEXT NOT NULL DEFAULT '[]',
  duplicate_student_id INTEGER,
  action TEXT NOT NULL DEFAULT 'new',
  preview_status TEXT NOT NULL DEFAULT 'pending',
  FOREIGN KEY (batch_id) REFERENCES import_batches(id) ON DELETE CASCADE,
  FOREIGN KEY (duplicate_student_id) REFERENCES students(id)
);

CREATE INDEX idx_import_rows_batch_id ON import_rows(batch_id);
