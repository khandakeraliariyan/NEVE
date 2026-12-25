"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Whether `href` is the current page. `end` makes the match exact; otherwise
// nested paths also count.
export const isActivePath = (pathname, href, end = false) => pathname === href || (!end && pathname.startsWith(`${href}/`));

// next/link with active-state styling, like React Router's NavLink.
// `end` makes the match exact; otherwise nested paths also count as active.
export default function NavLink({ href, end = false, className, children, ...props }) {
    const pathname = usePathname();
    const isActive = isActivePath(pathname, href, end);
    return (
        <Link
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={typeof className === "function" ? className({ isActive }) : className}
            {...props}
        >
            {children}
        </Link>
    );
}
