import { useEffect, useRef, useState, type FormEvent } from "react";
import { FileCheck, Pencil, Plus, Trash2 } from "lucide-react";
import {
  api,
  count,
  fileName,
  useKept,
  useRequest,
  type Hit,
  type Site,
} from "./core";
import { PaneTabs, Splitter } from "./panes";
import { Evidence } from "./source";
import { Caution, Empty, Problem, Status, Title } from "./ui";
import "./explorer.css";
import "./notes.css";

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
  sources: { citation: Note["evidence"][number]; verified: boolean }[];
};

const panes = [
  ["results", "Notes"],
  ["source", "Note"],
  ["uses", "Sources"],
] as const;
type Pane = (typeof panes)[number][0];

export function Notes({
  repo,
  snapshot,
  anchor,
  compose,
  composed,
}: {
  repo: string;
  snapshot?: number;
  anchor?: Hit;
  /** Open the editor for a new note about the selection. */
  compose: boolean;
  composed: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<Pane>("source");
  const [active, select] = useKept<number | undefined>(
    "note:" + repo,
    undefined,
  );
  const [editing, setEditing] = useState<Note>();
  const [attach, setAttach] = useState(false);
  const [showMatches, setMatches] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editor = useRef<HTMLDialogElement>(null);
  const removal = useRef<HTMLDialogElement>(null);
  const response = useRequest<Note[]>(repo, "investigations", {});
  const notes = response.value ?? [];
  const visible =
    showMatches && anchor
      ? notes.filter(
          (note) =>
            note.snapshot === snapshot &&
            note.evidence.some((entry) => entry.file === anchor.file),
        )
      : notes;
  const note = visible.find((entry) => entry.id === active) ?? visible[0];
  const backlinks = notes.filter((row) => row.links.includes(note?.id ?? -1));
  const linked = notes.filter(
    (row) => note?.links.includes(row.id) || backlinks.includes(row),
  );
  const open = (id: number) => {
    setMatches(false);
    select(id);
    setPane("source");
  };
  const edit = (existing?: Note, withSource = false) => {
    setError("");
    setEditing(existing);
    setAttach(withSource);
    setEditorKey((key) => key + 1);
    editor.current?.showModal();
  };
  const start = useRef(edit);
  useEffect(() => {
    if (!compose) return;
    start.current(undefined, true);
    composed();
  }, [compose, composed]);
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
  const add = (
    <button
      className="primary"
      disabled={!snapshot || response.loading}
      onClick={() => edit()}
    >
      <Plus aria-hidden="true" /> New note
    </button>
  );
  const target = anchor?.symbol?.qualified ?? anchor?.path;
  return (
    <div className="explorer notes" data-pane={pane} ref={frame}>
      <PaneTabs panes={panes} value={pane} onChange={setPane} />
      <nav className="results" aria-label="Notes">
        {add}
        {anchor && (
          <button
            className="quiet"
            aria-pressed={showMatches}
            onClick={() => setMatches(!showMatches)}
          >
            Only notes about {fileName(anchor.path)}
          </button>
        )}
        <Status request={response} label="Opening your notes…" />
        <div className="note-list">
          {visible.map((row) => (
            <button
              key={row.id}
              className="quiet result"
              aria-current={note?.id === row.id ? "true" : undefined}
              onClick={() => {
                select(row.id);
                setPane("source");
              }}
            >
              <b>{row.title}</b>
              <span className="muted">
                Snapshot #{row.snapshot}
                {!!row.evidence.length &&
                  `, ${count(row.evidence.length)} ${row.evidence.length === 1 ? "source" : "sources"}`}
              </span>
            </button>
          ))}
        </div>
        {response.value && !visible.length && showMatches && (
          <p className="none">No note uses this file as a source.</p>
        )}
      </nav>
      <Splitter
        label="Width of the list of notes"
        name="note-list"
        frame={frame}
        side="left"
        initial={232}
        min={180}
        max={420}
      />
      <section className="reader note-page" aria-label="Note">
        {note ? (
          <>
            <Title>{note.title}</Title>
            <div className="row note-actions">
              <span className="muted">Snapshot #{note.snapshot}</span>
              <span className="spacer" />
              <button onClick={() => edit(note)}>
                <Pencil aria-hidden="true" /> Edit
              </button>
              <button
                onClick={() => {
                  setError("");
                  removal.current?.showModal();
                }}
              >
                <Trash2 aria-hidden="true" /> Delete…
              </button>
            </div>
            {snapshot !== note.snapshot && (
              <Caution title="This note is about another scan.">
                Its source may no longer be available.
              </Caution>
            )}
            {(
              [
                ["Question", note.question],
                ["Findings", note.findings],
                ["Open questions", note.open_questions],
              ] as const
            ).map(([name, text]) => (
              <section key={name}>
                <h2>{name}</h2>
                <p className={text ? "note-text" : "muted"}>
                  {text || "Nothing written yet."}
                </p>
              </section>
            ))}
          </>
        ) : (
          response.value &&
          !showMatches && (
            <>
              <Title hidden>Notes</Title>
              <Empty title="No notes yet">
                {snapshot
                  ? "Write down a question and what you find. Select code first, and the note can keep its exact source."
                  : "Scan the project before you write a note."}
              </Empty>
            </>
          )
        )}
      </section>
      <Splitter
        label="Width of sources and links"
        name="note-links"
        frame={frame}
        side="right"
        initial={280}
        min={220}
        max={520}
      />
      <aside className="dependents" aria-label="Sources and linked notes">
        {note && (
          <>
            <Sources
              key={`${note.id}:${note.version}:${snapshot}`}
              repo={repo}
              note={note}
            />
            <section>
              <h2>Linked notes</h2>
              {linked.length ? (
                <>
                  <p className="muted">
                    Links you made yourself. They say nothing about the code.
                  </p>
                  {linked.map((row) => (
                    <button
                      key={row.id}
                      className="quiet result"
                      onClick={() => open(row.id)}
                    >
                      <b>{row.title}</b>
                      <span className="muted">
                        {!note.links.includes(row.id)
                          ? "Links to this note"
                          : backlinks.includes(row)
                            ? "Linked both ways"
                            : "Linked from this note"}
                      </span>
                    </button>
                  ))}
                </>
              ) : (
                <p className="muted">
                  None. You can link notes when you edit one.
                </p>
              )}
            </section>
          </>
        )}
      </aside>
      <dialog
        ref={editor}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
        aria-labelledby="note-editor-title"
      >
        <h2 id="note-editor-title">{editing ? "Edit note" : "New note"}</h2>
        <form key={editorKey} className="note-form" onSubmit={save}>
          <p className="muted">
            Kept on this computer, for snapshot #{editing?.snapshot ?? snapshot}
            .
          </p>
          <label className="field">
            Title
            <input
              autoFocus
              name="title"
              defaultValue={editing?.title}
              required
              maxLength={180}
            />
          </label>
          {(
            [
              ["question", "Question"],
              ["findings", "Findings"],
              ["open_questions", "Open questions"],
            ] as const
          ).map(([name, label]) => (
            <label className="field" key={name}>
              {label}
              <textarea
                name={name}
                rows={3}
                defaultValue={editing?.[name]}
                maxLength={4000}
              />
            </label>
          ))}
          {anchor && (editing?.snapshot ?? snapshot) === snapshot && (
            <label className="check">
              <input type="checkbox" name="attach" defaultChecked={attach} />
              <span>
                Keep <b>{target}</b> as a source
              </span>
            </label>
          )}
          {notes.some((row) => row.id !== editing?.id) && (
            <fieldset>
              <legend>Link to other notes</legend>
              {notes
                .filter((row) => row.id !== editing?.id)
                .map((row) => (
                  <label className="check" key={row.id}>
                    <input
                      type="checkbox"
                      name="links"
                      value={row.id}
                      defaultChecked={editing?.links.includes(row.id)}
                    />
                    <span>{row.title}</span>
                  </label>
                ))}
            </fieldset>
          )}
          {error && <Problem error={error} />}
          <div className="row dialog-actions">
            <button
              type="button"
              disabled={saving}
              onClick={() => editor.current?.close()}
            >
              Cancel
            </button>
            <button className="primary" disabled={saving}>
              Save note
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        className="small-dialog"
        ref={removal}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
        aria-labelledby="note-removal-title"
      >
        <h2 id="note-removal-title">Delete this note?</h2>
        <p>
          “{note?.title}” and its links to other notes will be gone for good.
          Your code is not touched.
        </p>
        {error && <Problem error={error} />}
        <div className="row dialog-actions">
          <button
            autoFocus
            disabled={saving}
            onClick={() => removal.current?.close()}
          >
            Keep note
          </button>
          <button
            className="danger"
            disabled={saving}
            onClick={() => void remove()}
          >
            Delete note
          </button>
        </div>
      </dialog>
    </div>
  );
}

/** Saved places in the code, with a check that they still read the same. */
function Sources({ repo, note }: { repo: string; note: Note }) {
  const [checked, check] = useState(false);
  const request = useRequest<Recap>(
    repo,
    "investigation_recap",
    checked ? { id: note.id, version: note.version } : null,
  );
  const rows: { citation: Note["evidence"][number]; verified?: boolean }[] =
    request.value?.sources ?? note.evidence.map((citation) => ({ citation }));
  return (
    <section>
      <h2>Sources</h2>
      {!rows.length && (
        <p className="muted">
          None. Select code in Explorer, then edit this note to add it.
        </p>
      )}
      <ul className="note-sources">
        {rows.map(({ citation, verified }, index) => (
          <li key={index}>
            {verified === false ? (
              <>
                <b>{citation.label}</b>
                <div className="muted">{citation.path}</div>
                <Caution>Not available, or changed since the scan.</Caution>
              </>
            ) : (
              <>
                <Evidence
                  ctx={{ repo, snapshot: note.snapshot }}
                  path={citation.path}
                  label={citation.label}
                  site={{
                    source: citation.file,
                    name: citation.label,
                    span: citation.span ?? undefined,
                    kind: "Citation",
                    rule: "Snapshot #" + note.snapshot,
                    status: verified ? "Source verified" : "Saved source",
                  }}
                />
                {citation.label !== citation.path && (
                  <div className="muted">{citation.path}</div>
                )}
                {verified && (
                  <span className="tag observed">
                    <FileCheck aria-hidden="true" /> Still the same
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {!!rows.length && !request.value && (
        <button disabled={request.loading} onClick={() => check(true)}>
          Check if they changed
        </button>
      )}
      <Status request={request} label="Checking the files…" />
    </section>
  );
}
