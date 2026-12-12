CREATE TABLE exports_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_by INTEGER,
  scope TEXT NOT NULL,
  include_internal INTEGER NOT NULL DEFAULT 0,
  format TEXT NOT NULL,
  student_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE backup_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL,
  file_path TEXT,
  size_bytes INTEGER,
  trigger TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
