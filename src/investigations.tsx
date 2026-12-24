import { useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  FileCode2,
  FileText,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";
import { api, type Hit, type Site } from "./core";
import { Evidence } from "./structure";
import { Status, useRequest } from "./evolution";
import "./investigations.css";

type Note = {
  id: number;
  version: number;
  snapshot: number;
  title: string;
  question: string;
  findings: string;
  open_questions: string;
  links: number[];
  evidence: {
    file: number;
    path: string;
    label: string;
    span: Site["span"] | null;
  }[];
};

type Recap = {
  snapshot: number;
  findings: string;
  open_questions: string;
  sources: { citation: Note["evidence"][number]; verified: boolean }[];
};

function InvestigationRecap({ repo, note }: { repo: string; note: Note }) {
  const [expanded, show] = useState(false);
  const request = useRequest<Recap>(
    repo,
    "investigation_recap",
    expanded ? { id: note.id, version: note.version } : null,
  );
  const recap = request.value;
  return (
    <section className="note-card">
      <h2>Local recap</h2>
      <div className="recap-body">
        <button
          aria-expanded={expanded}
          onClick={() => {
            if (!expanded) request.reload();
            show(!expanded);
          }}
        >
          {expanded ? "Hide recap" : "Review recap and sources"}
        </button>
        <Status request={request} label="Checking pinned source citations…" />
        {recap && (
          <>
            <h3>Findings from your notes</h3>
            <p>{recap.findings || "No findings recorded."}</p>
            <h3>Open questions</h3>
            <p>{recap.open_questions || "No open questions recorded."}</p>
            <h3>Source citations · Snapshot #{recap.snapshot}</h3>
            {recap.sources.length ? (
              <ul>
                {recap.sources.map(({ citation, verified }, index) => (
                  <li key={index}>
                    {verified ? (
                      <Evidence
                        ctx={{ repo, snapshot: recap.snapshot }}
                        path={citation.path}
                        label={citation.label}
                        site={{
                          source: citation.file,
                          name: citation.label,
                          span: citation.span ?? undefined,
                          kind: "Citation",
                          rule: "Snapshot #" + recap.snapshot,
                          status: "Source verified",
                        }}
                      />
                    ) : (
                      <span>
                        {citation.path} · Source unavailable or changed
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No source citations to verify.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function Investigations({
  repo,
  snapshot,
  anchor,
}: {
  repo: string;
  snapshot?: number;
  anchor?: Hit;
}) {
  const [active, select] = useState<number>();
  const [editing, setEditing] = useState<Note>();
  const [showMatches, setMatches] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editor = useRef<HTMLDialogElement>(null);
  const removal = useRef<HTMLDialogElement>(null);
  const response = useRequest<Note[]>(repo, "investigations", {});
  const notes = response.value ?? [];
  const visible = showMatches
    ? notes.filter(
        (note) =>
          note.snapshot === snapshot &&
          note.evidence.some((entry) => entry.file === anchor?.file),
      )
    : notes;
  const note = visible.find((entry) => entry.id === active) ?? visible[0];
  const linked = notes.filter((row) => note?.links.includes(row.id));
  const backlinks = notes.filter((row) => row.links.includes(note?.id ?? -1));
  const localGraph = [
    ...new Map([...linked, ...backlinks].map((row) => [row.id, row])).values(),
  ];
  const open = (id: number) => {
    setMatches(false);
    select(id);
  };
  const edit = (existing?: Note) => {
    setError("");
    setEditing(existing);
    setEditorKey((key) => key + 1);
    editor.current?.showModal();
  };
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const id = await api<number>(repo, "save_investigation", {
        draft: {
          id: editing?.id ?? null,
          version: editing?.version ?? null,
          snapshot: editing?.snapshot ?? snapshot,
          title: data.get("title"),
          question: data.get("question"),
          findings: data.get("findings"),
          open_questions: data.get("open_questions"),
          links: data.getAll("links").map(Number),
          attach:
            data.has("attach") && anchor
              ? {
                  file: anchor.file,
                  entity: anchor.entity ?? null,
                  site: anchor.reference?.id ?? null,
                }
              : null,
        },
      });
      editor.current?.close();
      open(id);
      response.reload();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!note) return;
    setSaving(true);
    setError("");
    try {
      await api(repo, "delete_investigation", {
        id: note.id,
        version: note.version,
      });
      removal.current?.close();
      select(undefined);
      response.reload();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="investigations">
      <nav className="note-list" aria-label="Saved investigations">
        <h2>Saved investigations</h2>
        <button
          className="primary"
          disabled={!snapshot || response.loading}
          onClick={() => edit()}
        >
          <Plus /> New investigation
        </button>
        {anchor && (
          <button
            aria-pressed={showMatches}
            onClick={() => setMatches(!showMatches)}
          >
            <Link2 /> Citing selected file
          </button>
        )}
        <Status request={response} label="Loading investigations..." />
        {visible.map((row) => (
          <button
            key={row.id}
            aria-current={note?.id === row.id ? "page" : undefined}
            title={row.title}
            onClick={() => select(row.id)}
          >
            <FileText /> {row.title}
          </button>
        ))}
        {response.value && !visible.length && (
          <p>
            {showMatches
              ? "No investigations cite this file in the active snapshot."
              : "No saved investigations."}
          </p>
        )}
      </nav>
      <article className="note-document">
        {note ? (
          <>
            <div className="row note-actions">
              <span>Investigation · Snapshot #{note.snapshot}</span>
              <button onClick={() => edit(note)}>Edit</button>
              <button
                aria-label="Delete investigation"
                onClick={() => {
                  setError("");
                  removal.current?.showModal();
                }}
              >
                <Trash2 />
              </button>
            </div>
            <h1>{note.title}</h1>
            {snapshot !== note.snapshot && (
              <p className="warning">
                Pinned to a different snapshot. Older source may be unavailable.
              </p>
            )}
            <section className="note-card">
              <h2>Question</h2>
              <p>{note.question || "No question recorded."}</p>
            </section>
            <section className="note-card">
              <h2>Findings</h2>
              <p>{note.findings || "No findings recorded."}</p>
            </section>
            <section className="note-card">
              <h2>Open questions</h2>
              <p>{note.open_questions || "No open questions recorded."}</p>
            </section>
            <InvestigationRecap
              key={`${note.id}:${note.version}:${snapshot}`}
              repo={repo}
              note={note}
            />
          </>
        ) : (
          <section className="center">
            <FileText />
            <h1>Investigations</h1>
            <p>
              {snapshot
                ? "Save a question, findings, and source evidence from this snapshot."
                : "Scan the repository before starting an investigation."}
            </p>
          </section>
        )}
      </article>
      <section
        className="note-inspector"
        aria-label="Investigation evidence and links"
      >
        <h2>Backlinks</h2>
        {backlinks.length ? (
          backlinks.map((row) => (
            <button onClick={() => open(row.id)} key={row.id}>
              <ArrowLeft /> {row.title}
            </button>
          ))
        ) : (
          <p>No incoming note links.</p>
        )}
        <h2>Source references</h2>
        {note?.evidence.map((entry, index) => (
          <Evidence
            key={note.id + ":" + index}
            ctx={{ repo, snapshot: note.snapshot }}
            path={entry.path}
            label={entry.label}
            site={{
              source: entry.file,
              name: entry.label,
              span: entry.span ?? undefined,
              kind: "Citation",
              rule: "Snapshot #" + note.snapshot,
              status: "Saved source",
            }}
          />
        ))}
        {!note?.evidence.length && <p>No source citations.</p>}
        <h2>Note links</h2>
        {note && localGraph.length ? (
          <div className="note-graph" aria-label="User-authored note graph">
            <strong>{note.title}</strong>
            <div>
              {localGraph.map((row) => (
                <button key={row.id} onClick={() => open(row.id)}>
                  <Link2 /> {row.title}
                  <span>
                    {note.links.includes(row.id) && row.links.includes(note.id)
                      ? "Both directions"
                      : note.links.includes(row.id)
                        ? "Outgoing link"
                        : "Incoming link"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p>No linked notes.</p>
        )}
      </section>
      <dialog
        className="note-dialog"
        ref={editor}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
        aria-labelledby="note-editor-title"
      >
        <h2 id="note-editor-title">
          {editing ? "Edit investigation" : "New investigation"}
        </h2>
        <form key={editorKey} onSubmit={save}>
          <p>Snapshot #{editing?.snapshot ?? snapshot}</p>
          <label>
            Title{" "}
            <input
              autoFocus
              name="title"
              defaultValue={editing?.title}
              required
              maxLength={180}
            />
          </label>
          <label>
            Question{" "}
            <textarea
              name="question"
              defaultValue={editing?.question}
              maxLength={4000}
            />
          </label>
          <label>
            Findings{" "}
            <textarea
              name="findings"
              defaultValue={editing?.findings}
              maxLength={4000}
            />
          </label>
          <label>
            Open questions{" "}
            <textarea
              name="open_questions"
              defaultValue={editing?.open_questions}
              maxLength={4000}
            />
          </label>
          <fieldset>
            <legend>Link investigations</legend>
            {notes
              .filter((row) => row.id !== editing?.id)
              .map((row) => (
                <label key={row.id}>
                  <input
                    type="checkbox"
                    name="links"
                    value={row.id}
                    defaultChecked={editing?.links.includes(row.id)}
                  />
                  {row.title}
                </label>
              ))}
          </fieldset>
          {anchor && (editing?.snapshot ?? snapshot) === snapshot && (
            <label>
              <input type="checkbox" name="attach" /> <FileCode2 /> Attach{" "}
              {anchor.path}
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button
              type="button"
              disabled={saving}
              onClick={() => editor.current?.close()}
            >
              Cancel
            </button>
            <button className="primary" disabled={saving}>
              Save investigation
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        className="note-dialog"
        ref={removal}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
        aria-labelledby="note-removal-title"
      >
        <h2 id="note-removal-title">Delete investigation?</h2>
        <p>Remove {note?.title} and its note links from this repository.</p>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button
            autoFocus
            disabled={saving}
            onClick={() => removal.current?.close()}
          >
            Cancel
          </button>
          <button
            className="primary"
            disabled={saving}
            onClick={() => void remove()}
          >
            Delete
          </button>
        </div>
      </dialog>
    </div>
  );
}
