// Decides what pressing a link does. Web and mail links leave the app; markdown files open as
// tabs; everything else does nothing.
//
// A file link is resolved against the folder of the file that contains it, using that tab's path as
// it was opened. A relative tab therefore yields a relative path, so the daemon's workspace check
// applies to it as it does to a typed path. Leading `..` segments are kept for the daemon to refuse.

export type LinkTarget = { kind: "external"; url: string } | { kind: "file"; path: string } | null;

const EXTERNAL = /^(https?|mailto):/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const MARKDOWN = /\.(md|markdown|mdx)$/i;
// Wikilinks usually omit `.md`, and note names may contain dots, so only these count as other files.
const ASSET = /\.(avif|bmp|canvas|csv|gif|jpe?g|json|m4a|mov|mp3|mp4|pdf|png|svg|txt|wav|webm|webp|zip)$/i;
const DRIVE = /^[a-z]:[\\/]/i;

export function linkTarget(href: string, fromPath: string): LinkTarget {
  const trimmed = href.replace(/^<|>$/g, "");
  if (EXTERNAL.test(trimmed)) return { kind: "external", url: trimmed };
  if (SCHEME.test(trimmed) || trimmed.startsWith("//")) return null;
  const file = decode(trimmed.replace(/[?#].*$/, ""));
  return MARKDOWN.test(file) ? { kind: "file", path: resolveFrom(fromPath, file) } : null;
}

export function wikilinkTarget(target: string, fromPath: string): LinkTarget {
  const name = target.replace(/[#^].*$/, "").trim();
  if (!name || ASSET.test(name)) return null;
  return { kind: "file", path: resolveFrom(fromPath, MARKDOWN.test(name) ? name : `${name}.md`) };
}

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const isRooted = (path: string) => path.startsWith("/") || path.startsWith("~/") || DRIVE.test(path);

function resolveFrom(fromPath: string, file: string) {
  if (isRooted(file)) return file;
  const from = DRIVE.test(fromPath) ? fromPath.replace(/\\/g, "/") : fromPath;
  const joined = normalize(from.slice(0, from.lastIndexOf("/") + 1) + file);
  // `..` segments must not turn a relative result into one the daemon reads as home or absolute.
  return !isRooted(from) && /^(~|\\|[a-z]:)/i.test(joined) ? `./${joined}` : joined;
}

// Collapses `.` and `..` so one file does not open as two tabs. `~` and a drive letter are never
// removed by `..`.
function normalize(path: string) {
  const absolute = path.startsWith("/");
  const segments = path.split("/").reduce<string[]>((done, segment) => {
    if (segment === "" || segment === ".") return done;
    if (segment !== "..") return [...done, segment];
    const last = done[done.length - 1];
    const fixed = done.length === 1 && (last === "~" || /^[a-z]:$/i.test(last));
    if (last !== undefined && last !== ".." && !fixed) return done.slice(0, -1);
    return absolute && last === undefined ? done : [...done, segment];
  }, []);
  return (absolute ? "/" : "") + segments.join("/");
}
