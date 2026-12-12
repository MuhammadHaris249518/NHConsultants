CREATE TABLE students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_no TEXT NOT NULL UNIQUE,
  level TEXT NOT NULL CHECK (level IN ('bachelor_diploma', 'master_phd')),
  intake TEXT,
  assigned_member INTEGER,
  status TEXT NOT NULL DEFAULT 'New',
  data TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (assigned_member) REFERENCES users(id)
);

CREATE INDEX idx_students_level ON students(level);
CREATE INDEX idx_students_deleted_at ON students(deleted_at);
CREATE INDEX idx_students_updated_at ON students(updated_at);
