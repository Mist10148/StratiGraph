import { useState } from "react";
import { Trash2 } from "lucide-react";
import { fileName, type Project } from "./core";
import { Title } from "./ui";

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
  const [confirm, ask] = useState(false);
  const [saved, notice] = useState(false);
  return (
    <section className="scroll">
      <small>Project settings</small>
      <Title>Settings</Title>
      <p>
        Rust scoped calls and imports. Syntax only for Python, JavaScript and
        TypeScript. No macro expansion, type resolution or build scripts. One
        background worker scans files in sequence.
      </p>
      <fieldset>
        <legend>Appearance</legend>
        <label className="row">
          Theme
          <select
            value={light ? "light" : "dark"}
            onChange={(e) => setLight(e.target.value === "light")}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="row">
          Density
          <select
            value={roomy ? "roomy" : "compact"}
            onChange={(e) => setRoomy(e.target.value === "roomy")}
          >
            <option value="compact">Compact</option>
            <option value="roomy">Roomier</option>
          </select>
        </label>
      </fieldset>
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
        {(["files", "bytes", "total"] as const).map((k, i) => (
          <label key={k}>
            {
              ["Candidate file limit", "Bytes per file", "Total source bytes"][
                i
              ]
            }
            <input
              required
              type="number"
              min="1"
              max={p.defaults[k]}
              value={cfg[k] || ""}
              onChange={(e) => edit({ ...cfg, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label>
          Excluded names · one per line
          <textarea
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
        <button disabled={disabled} className="primary">
          Save settings
        </button>{" "}
        {saved && JSON.stringify(cfg) === JSON.stringify(p.config)
          ? "Saved. Rescan to apply."
          : "Rescan after saving."}
      </form>
      <article>
        <h2>Local index</h2>
        <p>
          Remove saved search results and diagnostics for{" "}
          {p.remote?.label ?? fileName(p.root)}.{" "}
          {p.remote
            ? "Also disconnect GitHub and remove cached source from this device."
            : "Keep settings and all source files."}
        </p>
        {confirm ? (
          <div className="row">
            <button onClick={() => ask(false)}>Keep index</button>
            <button
              disabled={disabled}
              onClick={() => {
                void (p.remote
                  ? act("disconnect_github", { remove_cache: true })
                  : act("remove"));
                ask(false);
              }}
            >
              Confirm removal
            </button>
          </div>
        ) : (
          <button disabled={disabled || !p.snapshot} onClick={() => ask(true)}>
            <Trash2 />
            Remove index
          </button>
        )}
      </article>
      {p.remote && (
        <article>
          <h2>GitHub connection</h2>
          <p>
            {p.remote.label} · {p.remote.branch || "Default branch"}
          </p>
          <button
            disabled={disabled}
            onClick={() =>
              void act("disconnect_github", { remove_cache: false })
            }
          >
            Disconnect and keep cached index
          </button>
        </article>
      )}
    </section>
  );
}
