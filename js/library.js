// Which sight files there are, and under which name each account has them.
// Names are compared without case, because Windows does not tell "A.blk" from "a.blk".

const low = (s) => s.toLowerCase();
function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Adds a sight file and returns its name in the list. The same file under the same name is kept once.
 * A different file with a taken name gets a new one: "name_2", or "name_<post>" for a post.
 */
export function addSight(sights, name, bytes, { post = '', reserved = new Set() } = {}) {
  const base = low(name), taken = new Set([...sights.keys()].map(low));
  for (const s of sights.values()) if (s.base === base && same(s.bytes, bytes)) return s.name;
  const next = post ? `${name}_${post}` : name;
  let free = name;
  for (let i = post ? 1 : 2; taken.has(low(free)) || reserved.has(free); i++) free = i === 1 ? next : `${next}_${i}`;
  sights.set(free, { name: free, base, bytes, live: !!post });
  return free;
}

/** The file name an account uses for a listed sight. own: file name -> name in the list. Never a name that holds another sight. */
export function fileFor(own, name) {
  for (const [file, listed] of own) if (listed === name) return { file, copy: false };
  const taken = new Set([...own.keys()].map(low));
  let file = name;
  for (let i = 2; taken.has(low(file)); i++) file = `${name}_${i}`;
  return { file, copy: true };
}

/** A name that can stand between quotes in the settings file. */
export const usableName = (name) => !/["~\x00-\x1f]/.test(name);
