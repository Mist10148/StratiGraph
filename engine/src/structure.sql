CREATE UNIQUE INDEX IF NOT EXISTS owned_file ON files(snapshot,id);
CREATE TABLE IF NOT EXISTS measurements(
 snapshot INTEGER NOT NULL, file INTEGER NOT NULL, metrics TEXT NOT NULL, errors INTEGER NOT NULL,
 PRIMARY KEY(snapshot,file),
 FOREIGN KEY(snapshot,file) REFERENCES files(snapshot,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS sites(
 snapshot INTEGER NOT NULL, id INTEGER NOT NULL, source INTEGER NOT NULL, target INTEGER,
 kind TEXT NOT NULL CHECK(kind IN ('Imports','Calls','Macro')), evidence TEXT NOT NULL,
 PRIMARY KEY(snapshot,id),
 FOREIGN KEY(snapshot,source) REFERENCES files(snapshot,id) ON DELETE CASCADE,
 FOREIGN KEY(snapshot,target) REFERENCES files(snapshot,id) ON DELETE CASCADE,
 CHECK(json_extract(evidence,'$.source') IS source AND json_extract(evidence,'$.target') IS target
 AND json_extract(evidence,'$.kind') IS kind AND json_extract(evidence,'$.id') IS id)
);
CREATE INDEX IF NOT EXISTS outgoing ON sites(snapshot,source,kind);
CREATE INDEX IF NOT EXISTS incoming ON sites(snapshot,target,kind);
CREATE TABLE IF NOT EXISTS suppressions(
 snapshot INTEGER NOT NULL REFERENCES snapshots ON DELETE CASCADE,
 finding TEXT NOT NULL, scope TEXT NOT NULL, reason TEXT NOT NULL,
 PRIMARY KEY(snapshot,finding)
);
CREATE TABLE IF NOT EXISTS structures(
 snapshot INTEGER PRIMARY KEY REFERENCES snapshots ON DELETE CASCADE, version TEXT NOT NULL
);
PRAGMA user_version=2;
