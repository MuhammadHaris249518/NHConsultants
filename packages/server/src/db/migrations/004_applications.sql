CREATE TABLE applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  university TEXT NOT NULL,
  program TEXT NOT NULL,
  field_of_study TEXT,
  status TEXT NOT NULL,
  fee TEXT,
  remarks TEXT,
  deadline TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE status_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  remarks TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE status_update_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status_update_id INTEGER NOT NULL,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (status_update_id) REFERENCES status_updates(id) ON DELETE CASCADE
);

CREATE TABLE application_statuses (
  status TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

INSERT INTO application_statuses(status, sort_order, active) VALUES
  ('Not Yet Applied', 1, 1),
  ('Pending', 2, 1),
  ('Application Fee Paid', 3, 1),
  ('Under Academic Review', 4, 1),
  ('Interview Scheduled', 5, 1),
  ('Acceptance Letter Received', 6, 1),
  ('Rejected', 7, 1);

CREATE INDEX idx_applications_student_id ON applications(student_id);
CREATE INDEX idx_applications_status ON applications(status);
CREATE INDEX idx_status_updates_application_id ON status_updates(application_id);
