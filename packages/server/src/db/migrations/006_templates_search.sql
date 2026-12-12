CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('missing_info', 'status_update')),
  language TEXT NOT NULL CHECK (language IN ('en', 'ur')),
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE messages_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  language TEXT NOT NULL,
  prepared_text TEXT NOT NULL,
  prepared_by INTEGER,
  prepared_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_notified_log_id INTEGER,
  FOREIGN KEY (student_id) REFERENCES students(id),
  FOREIGN KEY (prepared_by) REFERENCES users(id)
);

CREATE INDEX idx_messages_log_student ON messages_log(student_id);

CREATE VIRTUAL TABLE student_search USING fts5(
  student_id UNINDEXED,
  name,
  phone,
  cnic,
  passport,
  email,
  university,
  applications
);

INSERT INTO templates(kind, language, name, body) VALUES
  ('missing_info', 'en', 'Missing information', 'Hello {{name}}, your profile {{ref_no}} is {{score}}% complete. Please provide: {{missing_groups}}'),
  ('missing_info', 'ur', 'غائب معلومات', 'السلام علیکم {{name}}، آپ کا پروفائل {{ref_no}} {{score}} فیصد مکمل ہے۔ براہ کرم ارسال کریں: {{missing_groups}}'),
  ('status_update', 'en', 'Status update', 'Hello {{name}}, application for {{university}} is now {{status}}. Ref: {{ref_no}}'),
  ('status_update', 'ur', 'اسٹیٹس اپ ڈیٹ', 'السلام علیکم {{name}}، {{university}} کی اپلکیشن کی حیثیت {{status}} ہے۔ حوالہ: {{ref_no}}');
