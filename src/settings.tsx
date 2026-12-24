import { useRef, useState } from "react";
import { count, fileName, type Project } from "./core";
import { Title } from "./ui";
import "./overview.css";
import "./notes.css";

const limits = [
  ["files", "Most files to read"],
  ["bytes", "Largest file, in bytes"],
  ["total", "Most source in total, in bytes"],
] as const;
const size = (bytes: number) =>
  bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1).replace(".0", "")} MB`
    : `${Math.round(bytes / 1024)} KB`;

export function Settings({
  p,
  disabled,
  act,
  light,
  setLight,
  roomy,
  setRoomy,
}: {
  light: boolean;
  setLight: (light: boolean) => void;
  roomy: boolean;
  setRoomy: (roomy: boolean) => void;
  p: Project;
  disabled: boolean;
  act: (op: string, data?: object) => Promise<boolean>;
}) {
  const [cfg, edit] = useState(p.config);
  const removal = useRef<HTMLDialogElement>(null);
  const [saved, notice] = useState(false);
  const name = p.remote?.label ?? fileName(p.root);
  const choice = (
    label: string,
    value: boolean,
    set: (value: boolean) => void,
    options: readonly [string, string],
  ) => (
    <div className="setting">
      <span id={"set-" + label}>{label}</span>
      <div className="segments" role="group" aria-labelledby={"set-" + label}>
        {[true, false].map((on) => (
          <button
            key={String(on)}
            type="button"
            aria-pressed={value === on}
            onClick={() => set(on)}
          >
            {options[on ? 0 : 1]}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="page settings">
      <Title>Settings</Title>
      <section>
        <h2>Appearance</h2>
        {choice("Colors", light, setLight, ["Light", "Dark"])}
        {choice("Spacing", !roomy, (compact) => setRoomy(!compact), [
          "Compact",
          "Roomier",
        ])}
      </section>
      <section>
        <h2>What to scan in {name}</h2>
        <p className="muted">
          Rust is read with calls and imports. Python, JavaScript and TypeScript
          are read for syntax only. Nothing in the project is run or changed.
        </p>
        <form
          onChange={() => notice(false)}
          onSubmit={async (e) => {
            e.preventDefault();
            const config = {
              ...cfg,
              exclude: cfg.exclude.map((s) => s.trim()).filter(Boolean),
            };
            edit(config);
            notice(await act("save", { config }));
          }}
        >
          {limits.map(([key, label]) => (
            <label className="field" key={key}>
              {label}
              <input
                required
                type="number"
                min="1"
                max={p.defaults[key]}
                value={cfg[key] || ""}
                aria-describedby={"hint-" + key}
                onChange={(e) =>
                  edit({ ...cfg, [key]: Number(e.target.value) })
                }
              />
              <span id={"hint-" + key} className="muted">
                {key === "files"
                  ? `Up to ${count(p.defaults.files)}`
                  : `${cfg[key] ? size(cfg[key]) : "Empty"}, up to ${count(p.defaults[key])} bytes (${size(p.defaults[key])})`}
              </span>
            </label>
          ))}
          <label className="field">
            Files and folders to leave out, one name per line
            <textarea
              rows={4}
              placeholder={"vendor\nexamples"}
              value={cfg.exclude.join("\n")}
              onChange={(e) =>
                edit({
                  ...cfg,
                  exclude: e.target.value ? e.target.value.split("\n") : [],
                })
              }
            />
          </label>
          <div className="row">
            <button disabled={disabled} className="primary">
              Save settings
            </button>
            <span className="muted" role="status">
              {saved && JSON.stringify(cfg) === JSON.stringify(p.config)
                ? "Saved. Rescan to use them."
                : "They are used the next time you scan."}
            </span>
          </div>
        </form>
      </section>
      {p.remote && (
        <section>
          <h2>GitHub</h2>
          <p>
            Connected to {p.remote.label},{" "}
            {p.remote.branch
              ? `branch ${p.remote.branch}`
              : "on its default branch"}
            .
          </p>
          <button
            disabled={disabled}
            onClick={() =>
              void act("disconnect_github", { remove_cache: false })
            }
          >
            Disconnect and keep the results
          </button>
        </section>
      )}
      <section>
        <h2>Saved results</h2>
        <p>
          The scan of {name} is kept on this computer, outside the project
          folder.
        </p>
        <button
          disabled={disabled || !p.snapshot}
          onClick={() => removal.current?.showModal()}
        >
          Remove saved results…
        </button>
      </section>
      <dialog
        ref={removal}
        className="small-dialog"
        aria-labelledby="remove-results"
      >
        <h2 id="remove-results">Remove the results for {name}?</h2>
        <p>
          The saved scan is deleted.{" "}
          {p.remote
            ? "GitHub is disconnected and the downloaded source is removed from this computer."
            : "Your source files and settings stay as they are, and you can scan again."}
        </p>
        <div className="row dialog-actions">
          <button autoFocus onClick={() => removal.current?.close()}>
            Keep results
          </button>
          <button
            className="danger"
            disabled={disabled}
            onClick={() => {
              removal.current?.close();
              void (p.remote
                ? act("disconnect_github", { remove_cache: true })
                : act("remove"));
            }}
          >
            Remove results
          </button>
        </div>
      </dialog>
    </div>
  );
}
