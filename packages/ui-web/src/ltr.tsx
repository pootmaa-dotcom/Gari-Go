import type { ReactNode } from "react";

/**
 * A Latin run inside Arabic text: a file name, a phone number, an email, a URL.
 *
 * `dir="ltr"` alone is not enough. Without `unicode-bidi: isolate` the run is
 * still ordered against the surrounding paragraph, so "cr.pdf" next to an
 * Arabic word can come out as "pdf.cr" or jump to the other end of the line.
 * Isolation also stops the Latin run from reordering the Arabic around it.
 */
export function Ltr({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={className} style={{ unicodeBidi: "isolate" }}>
      {children}
    </span>
  );
}
