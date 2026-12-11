import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "../_content/site";

// The company lockup used in the website header and footer: the red 3D "H" brand mark (same artwork as public/logo.png,
// with its white background cut out so it sits on the dark theme too) plus the name set in two lines.
export function BrandLogo({ priority = false }: { priority?: boolean }) {
  return (
    <Link href="/site" className="hs-logo" aria-label={`${COMPANY} home`}>
      <Image src="/site/images/hifi-mark.png" alt="" width={116} height={128} className="hs-logo-mark" priority={priority} />
      <span className="hs-logo-text" aria-hidden="true">
        <span className="hs-logo-name">HIFI</span>
        <span className="hs-logo-tag">Marketing &amp; Technologies</span>
      </span>
    </Link>
  );
}
