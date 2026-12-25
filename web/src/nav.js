// Top navigation for public pages.
export const PUBLIC_NAV = [
    { to: "/#try", label: "Try a clause" },
    { to: "/#how-it-works", label: "How it works" },
    { to: "/properties", label: "Find Homes", end: true },
];

// Sidebar groups per role in the signed-in workspace.
const RENTER_NAV = [
    {
        title: "Overview",
        items: [{ to: "/renter", label: "Dashboard" }],
    },
    {
        title: "Discovery & saved",
        items: [
            { to: "/saved", label: "My favorites" },
            { to: "/recommendations", label: "Smart recommendations" },
            { to: "/saved-searches", label: "Saved searches" },
        ],
    },
    {
        title: "Communications",
        items: [
            { to: "/inquiries", label: "Inquiries" },
            { to: "/viewings", label: "Viewing requests" },
        ],
    },
];
const LANDLORD_OVERVIEW_NAV = [
    {
        title: "Overview",
        items: [{ to: "/dashboard", label: "Dashboard" }],
    },
];
const LANDLORD_NAV = [
    {
        title: "Portfolio & assets",
        items: [
            { to: "/listings", label: "My properties", end: true },
            { to: "/listings/new", label: "Create property" },
            { to: "/listings/warnings", label: "Listing warnings" },
        ],
    },
    {
        title: "Tenants & engagement",
        items: [
            { to: "/inquiries", label: "Inquiries" },
            { to: "/listings/viewings", label: "Viewing management" },
        ],
    },
];
// ContractMind is Neve's core, so renters and landlords see it first. The
// contract steps (issues, revisions, approval) open from each agreement.
const PARTY_TENANCY_NAV = (invitationsLabel) => [
    {
        title: "ContractMind",
        items: [
            { to: "/agreements", label: "Contracts", end: true },
            { to: "/risk-sentinel", label: "Open issues" },
            { to: "/compliance", label: "Legal checks" },
            { to: "/invitations", label: invitationsLabel },
        ],
    },
    {
        title: "Legal help",
        items: [
            { to: "/copilot", label: "Legal Copilot" },
        ],
    },
];
const ADMIN_NAV = [
    {
        title: "Trust & safety",
        items: [
            { to: "/admin/moderation", label: "Moderation" },
            { to: "/admin/verifications", label: "Verification queue" },
        ],
    },
    {
        title: "People & content",
        items: [
            { to: "/admin/users", label: "Users" },
            { to: "/admin/appeals", label: "Account appeals" },
            { to: "/admin/legal-sources", label: "Legal sources" },
        ],
    },
    {
        title: "System governance",
        items: [
            { to: "/admin/governance", label: "AI governance" },
            { to: "/admin", label: "Platform health", end: true },
            { to: "/admin/audit-logs", label: "Audit trail" },
            { to: "/admin/security", label: "Security & incidents" },
            { to: "/admin/data-retention", label: "Data retention" },
            { to: "/admin/system", label: "System jobs & delivery" },
            { to: "/admin/system-errors", label: "System errors" },
            { to: "/admin/settings", label: "Platform settings" },
            { to: "/admin/ai-oversight", label: "AI oversight" },
            { to: "/admin/ai-evaluations", label: "AI evaluations" },
            // Hidden from the menu for now; the page still works at its address.
            // { to: "/admin/ai-usage", label: "AI usage & cost" },
        ],
    },
];

function accountNav(role) {
    const items = [{ to: "/notifications", label: "Notifications" }];
    if (["renter", "landlord"].includes(role)) items.push({ to: "/verification", label: "Verification" });
    items.push({ to: "/settings", label: "Settings" });
    return [{ title: "Account", items }];
}

export function workspaceNav(role) {
    return [...roleNav(role), ...accountNav(role)];
}

// The title of the group a page belongs to: the one with the closest matching
// link, so a contract's own pages still count as "Contracts".
export function navGroupOf(groups, pathname) {
    let closest = { to: "", title: null };
    for (const { title, items } of groups) {
        for (const { to } of items) {
            const matches = pathname === to || pathname.startsWith(`${to}/`);
            if (matches && to.length > closest.to.length) closest = { to, title };
        }
    }
    return closest.title;
}

function roleNav(role) {
    switch (role) {
        case "renter":
            return [RENTER_NAV[0], ...PARTY_TENANCY_NAV("Invitations"), ...RENTER_NAV.slice(1)];
        case "landlord":
            return [...LANDLORD_OVERVIEW_NAV, ...PARTY_TENANCY_NAV("Invite a renter"), ...LANDLORD_NAV];
        case "admin":
            return ADMIN_NAV;
        default:
            return [];
    }
}

export const ROLE_LABELS = {
    renter: "Renter workspace",
    landlord: "Landlord workspace",
    admin: "Admin console",
};
