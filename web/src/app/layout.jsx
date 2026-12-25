import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import { AuthProvider } from "@/context/AuthContext";
import RevealObserver from "@/components/RevealObserver";
import "@/index.css";

const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const heading = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-heading", display: "swap" });

// Runs before first paint so scroll-reveal elements start hidden instead of
// flashing in. next/script injects it (React doesn't run a raw <script> tag
// rendered by a component, and warns about one).
const REVEAL_BOOT = `if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&"IntersectionObserver" in window)document.documentElement.classList.add("reveal-ready")`;

export const metadata = {
    title: { default: "Neve", template: "%s · Neve" },
    description: "Check a tenancy agreement against the rent law in Bangladesh, and agree fairer wording with the other party.",
};

export const viewport = {
    width: "device-width",
    initialScale: 1,
    themeColor: "#a39587",
};

// index.css makes in-page scrolling smooth; data-scroll-behavior tells Next.js
// to jump straight to the top on page changes instead of gliding there.
export default function RootLayout({ children }) {
    return (
        <html lang="en" className={`${body.variable} ${heading.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
            <body>
                <Script id="reveal-boot" strategy="beforeInteractive">
                    {REVEAL_BOOT}
                </Script>
                <AuthProvider>{children}</AuthProvider>
                <RevealObserver />
            </body>
        </html>
    );
}
